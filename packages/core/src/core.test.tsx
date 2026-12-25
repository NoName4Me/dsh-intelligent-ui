import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import {
  compileSystemPrompt,
  evaluateSafe,
  exposeSafeFn,
  IntelligentUiRenderer,
  PackRegistry,
  parseIntelligentUi,
  sanitizeUrl,
} from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'

describe('parseIntelligentUi', () => {
  it('parses useState declarations, nested JSX, string/expr/bool attrs', () => {
    const src = `
      const [n, setN] = useState(10)
      const [region, setRegion] = useState("华东")
      <Card title="Demo" subtitle={region}>
        <Metric label="Total" value={n * 2} />
        <Table searchable columns={["a", "b"]} rows={[{ a: 1, b: 2 }]} />
      </Card>
    `
    const doc = parseIntelligentUi(src)
    expect(doc.stateDecls).toHaveLength(2)
    expect(doc.stateDecls[0]).toEqual({ name: 'n', setter: 'setN', initialExpr: '10' })
    expect(doc.root).toHaveLength(1)
    const card = doc.root[0]
    expect(card.kind).toBe('element')
    if (card.kind === 'element') {
      expect(card.tag).toBe('Card')
      expect(card.children).toHaveLength(2)
      expect(card.children[1].kind === 'element' && card.children[1].attrs.searchable).toEqual({
        kind: 'bool',
        value: true,
      })
    }
  })

  it('survives arbitrary streaming prefix slices without throwing', () => {
    const full = `const [region, setRegion] = useState("全部")
<Stack gap="md">
  <FilterBar filters={[{ key: "r", label: "大区", value: region, options: ["全部", "华东"], onChange: (v) => setRegion(v) }]} />
  <KpiGrid items={[{ label: "GMV", value: 128000, format: "currency", delta: "+12%", trend: "up", sparkline: [1, 2, 3] }]} />
  <Chart type="bar" title="营收" xKey="name" series={[{ key: "v", label: "金额" }]} data={[{ name: "华东", v: 42 }]} />
</Stack>`

    for (let i = 1; i <= full.length; i += 7) {
      const prefix = full.slice(0, i)
      expect(() => parseIntelligentUi(prefix)).not.toThrow()
    }
    const finalDoc = parseIntelligentUi(full)
    expect(finalDoc.incompleteTail).toBe(false)
    expect(finalDoc.root).toHaveLength(1)
  })
})

describe('evaluateSafe security & expressions', () => {
  it('evaluates arithmetic, ternaries, template strings, and array pipelines', () => {
    const rows = [
      { region: '华东', val: 100 },
      { region: '华南', val: 50 },
      { region: '华东', val: 200 },
    ]
    expect(evaluateSafe('1 + 2 * 3', {})).toBe(7)
    expect(evaluateSafe('typeof x === "number"', { x: 42 })).toBe(true)
    expect(evaluateSafe('typeof missing', {})).toBe('undefined')
    expect(evaluateSafe('a > 5 ? "high" : "low"', { a: 8 })).toBe('high')
    expect(evaluateSafe('`¥${Math.round(val * 1.15)}`', { val: 100 })).toBe('¥115')
    expect(
      evaluateSafe(
        'rows.filter(r => r.region === "华东").reduce((acc, r) => acc + r.val, 0)',
        { rows },
      ),
    ).toBe(300)
    // sort must be pure (not mutate source array)
    const nums = [3, 1, 2]
    expect(evaluateSafe('nums.sort((a, b) => a - b)', { nums })).toEqual([1, 2, 3])
    expect(nums).toEqual([3, 1, 2])
  })

  it('blocks prototype pollution, unsafe globals, and runaway expressions', () => {
    expect(() => evaluateSafe('obj.__proto__', { obj: {} })).toThrow()
    expect(() => evaluateSafe('obj.constructor', { obj: {} })).toThrow()
    expect(() => evaluateSafe('window.location', {})).toThrow()
    expect(() => evaluateSafe('fetch("https://evil.example")', {})).toThrow()
    expect(() => evaluateSafe('eval("1+1")', {})).toThrow()
    expect(() => evaluateSafe('Function("return 1")()', {})).toThrow()
    expect(() => evaluateSafe('Math.random()', {})).toThrow()
    expect(() => evaluateSafe('a + a + a + a + a', { a: 1 }, { maxSteps: 3 })).toThrow(/budget/)
  })

  it('exposes safe callbacks and host action bridge', () => {
    const onAction = vi.fn()
    const setter = vi.fn()
    const fn = evaluateSafe('() => action("bi.drilldown", { id: 1 })', {}, { onAction }) as {
      fn: () => void
    }
    fn.fn()
    expect(onAction).toHaveBeenCalledWith('bi.drilldown', { id: 1 })

    const click = evaluateSafe('() => setN(n + 1)', { n: 5, setN: exposeSafeFn(setter) }) as {
      fn: () => void
    }
    click.fn()
    expect(setter).toHaveBeenCalledWith(6)
  })

  it('sanitizes URLs safely', () => {
    expect(sanitizeUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(sanitizeUrl('/relative/path')).toBe('/relative/path')
    expect(sanitizeUrl('javascript:alert(1)')).toBeUndefined()
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined()
  })
})

describe('compileSystemPrompt', () => {
  it('excludes disabled vertical pack tokens completely', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)
    registry.registerPack(biPack, false)

    const generalOnly = compileSystemPrompt(registry)
    expect(generalOnly.enabledPackIds).toEqual(['general'])
    expect(generalOnly.text).toContain('<Slider>')
    expect(generalOnly.text).not.toContain('<KpiGrid>')
    expect(generalOnly.text).not.toContain('<SqlBlock>')

    registry.setPackEnabled('bi', true)
    const withBi = compileSystemPrompt(registry)
    expect(withBi.enabledPackIds).toEqual(['general', 'bi'])
    expect(withBi.text).toContain('<KpiGrid>')
    expect(withBi.text).toContain('<SqlBlock>')
    expect(withBi.charCount).toBeGreaterThan(generalOnly.charCount)
  })
})

describe('IntelligentUiRenderer', () => {
  it('preserves user-modified state while streaming new tokens', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    const part1 = `const [count, setCount] = useState(1)
<Card title="Counter">
  <Metric label="Count" value={count} />
  <Button label="Increment" onClick={() => setCount(count + 1)} />
</Card>`

    const { rerender } = render(
      <IntelligentUiRenderer code={part1} streaming={true} registry={registry} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Increment' }))
    expect(screen.getByText('2')).toBeInTheDocument()

    // Append more streamed JSX; count MUST remain 2!
    const part2 = `${part1}\n<Badge label="Streaming more" tone="info" />`
    rerender(<IntelligentUiRenderer code={part2} streaming={true} registry={registry} />)

    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByText('Streaming more')).toBeInTheDocument()
  })

  it('degrades gracefully on unknown tags and invalid props', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    const code = `<Stack>
      <UnknownWidget />
      <Slider label="Bad" value="not-a-number" />
      <Badge label="OK" tone="positive" />
    </Stack>`

    render(<IntelligentUiRenderer code={code} streaming={false} registry={registry} />)
    expect(screen.getByText(/Unavailable component/)).toBeInTheDocument()
    expect(screen.getByText(/Invalid props/)).toBeInTheDocument()
    expect(screen.getByText('OK')).toBeInTheDocument()
  })

  it('renders reactive BI FilterBar -> Chart/DataTable & dispatches SqlBlock drilldown action', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)
    registry.registerPack(biPack, true)
    const onAction = vi.fn()

    const code = `const [region, setRegion] = useState("全部")
<Stack>
  <FilterBar filters={[{ key: "region", label: "大区", value: region, options: ["全部", "华东", "华南"], onChange: (v) => setRegion(v) }]} />
  <DataTable
    title="明细"
    columns={[{ key: "region", label: "大区", type: "text" }, { key: "gmv", label: "GMV", type: "currency" }]}
    rows={[{ region: "华东", gmv: 500 }, { region: "华南", gmv: 300 }].filter(r => region === "全部" || r.region === region)}
  />
  <SqlBlock title="Q4" sql="SELECT 1;" rowCount={2} latencyMs={12} />
</Stack>`

    render(
      <IntelligentUiRenderer code={code} streaming={false} registry={registry} onAction={onAction} />,
    )

    expect(screen.getByText('2 records')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '华东' }))
    expect(screen.getByText('1 records')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '下钻分析' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'bi.drilldown', packId: 'bi' }),
    )
    expect(screen.getByRole('button', { name: '已发送 ✓' })).toBeInTheDocument()
  })

  it('supports derived const, block arrow helpers, and function declarations in preamble (Test 1 regression)', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    const code = `const [mode, setMode] = useState("biz")
const [amount, setAmount] = useState(100)
const [years, setYears] = useState(30)
const rate = mode === "fund" ? 2.85 : 3.4
const monthly = (p, r, y) => {
  const mr = r / 1200
  const n = y * 12
  if (mr === 0) return p / n
  return (p * mr * Math.pow(1 + mr, n)) / (Math.pow(1 + mr, n) - 1)
}
function fmt(v) {
  return \`¥\${Math.round(v).toLocaleString()}\`
}
const pay = monthly(amount * 10000, rate, years)

<Card title="房贷试算">
  <SegmentedControl label="模式" value={mode} options={[{ label: "商贷", value: "biz" }, { label: "公积金", value: "fund" }]} onChange={(v) => setMode(v)} />
  <Metric label="月供" value={fmt(pay)} />
</Card>`

    // Every streaming prefix must parse without throwing.
    for (let i = 1; i <= code.length; i += 10) {
      expect(() => parseIntelligentUi(code.slice(0, i))).not.toThrow()
    }

    render(<IntelligentUiRenderer code={code} registry={registry} />)
    expect(screen.queryByText(/Invalid props/)).toBeNull()
    expect(screen.getByText('¥4,435')).toBeInTheDocument()

    // Switch to 公积金 (2.85%) and confirm live recalculation.
    fireEvent.click(screen.getByRole('radio', { name: '公积金' }))
    expect(screen.getByText('¥4,136')).toBeInTheDocument()
  })
})

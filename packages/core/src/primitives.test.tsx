import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import {
  evaluateSafe,
  IntelligentUiRenderer,
  PackRegistry,
} from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'

describe('Stage ② & ③ — dataset(), new general primitives, deepened BI', () => {
  it('supports dataset(id) reference injection without mutating source rows', () => {
    const src = [{ region: '华东', gmv: 100 }, { region: '华南', gmv: 200 }]
    const result = evaluateSafe(
      'dataset("sales").filter(r => r.region === "华南")',
      {},
      { datasets: { sales: src } },
    )
    expect(result).toEqual([{ region: '华南', gmv: 200 }])
    expect(evaluateSafe('dataset("missing")', {}, { datasets: { sales: src } })).toEqual([])
    expect(src).toHaveLength(2)
  })

  it('renders Checklist, Quiz, Accordion, SegmentedControl, Markdown, LinkCard safely', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    const code = `const [mode, setMode] = useState("a")
<Stack>
  <SegmentedControl label="Mode" value={mode} options={[{ label: "Alpha", value: "a" }, { label: "Beta", value: "b" }]} onChange={(v) => setMode(v)} />
  <Text>{mode}</Text>
  <Checklist title="Tasks" items={[{ label: "Step One", checked: false }, { label: "Step Two", checked: true }]} />
  <Quiz question="2 + 2 = ?" options={["3", "4"]} answer="4" explanation="Basic math" />
  <Accordion items={[{ title: "FAQ 1", content: "Hello **world** [bad](javascript:alert(1))" }]} />
  <LinkCard title="Unsafe" url="javascript:alert(1)" />
  <LinkCard title="Safe" url="https://example.com" />
</Stack>`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    // SegmentedControl
    fireEvent.click(screen.getByRole('radio', { name: 'Beta' }))
    expect(screen.getByText('b')).toBeInTheDocument()

    // Checklist progress updates
    expect(screen.getByText('1/2 (50%)')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Step One'))
    expect(screen.getByText('2/2 (100%)')).toBeInTheDocument()

    // Quiz grading
    fireEvent.click(screen.getByRole('button', { name: '4' }))
    expect(screen.getByText('✓ 回答正确')).toBeInTheDocument()
    expect(screen.getByText('Basic math')).toBeInTheDocument()

    // Accordion + safe Markdown (javascript: link downgraded to plain text)
    fireEvent.click(screen.getByRole('button', { name: 'FAQ 1' }))
    expect(screen.getByText('world')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'bad' })).toBeNull()

    // LinkCard URL sanitization
    expect(screen.getByRole('link', { name: /Safe/ })).toHaveAttribute('href', 'https://example.com/')
    expect(screen.queryByRole('link', { name: /Unsafe/ })).toBeNull()
  })

  it('renders SandboxHtml inside strict allow-scripts iframe WITHOUT allow-same-origin and with strict CSP', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    render(
      <IntelligentUiRenderer
        code={`<SandboxHtml title="Demo Sim" html="<p>hi</p>" height={220} />`}
        registry={registry}
      />,
    )

    const iframe = screen.getByTitle('Demo Sim') as HTMLIFrameElement
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(iframe.getAttribute('srcdoc')).toContain("default-src 'none'")
  })

  it('clamps SandboxHtml height gracefully instead of rejecting (Test 4 regression)', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    render(
      <IntelligentUiRenderer
        code={`<Stack>
          <SandboxHtml title="Tall Sim" html="<p>a</p>" height={620} />
          <SandboxHtml title="Huge Sim" html="<p>b</p>" height={1200} />
        </Stack>`}
        registry={registry}
      />,
    )

    expect(screen.queryByText(/Invalid props/)).toBeNull()
    expect((screen.getByTitle('Tall Sim') as HTMLIFrameElement).style.height).toBe('620px')
    expect((screen.getByTitle('Huge Sim') as HTMLIFrameElement).style.height).toBe('720px')
  })

  it('handles 12-row BI filter/reduce aggregations without hitting step budget (Test 3 regression)', () => {
    const rows = Array.from({ length: 12 }, (_, idx) => ({
      region: ['华东', '华南', '华北', '西南'][idx % 4],
      month: `${10 + (idx % 3)}月`,
      revenue: 1000 + idx * 120,
      orders: 50 + idx * 10,
    }))
    const total = evaluateSafe(
      'rows.filter(r => r.region === "华东").reduce((acc, r) => acc + r.revenue, 0)',
      { rows },
    )
    expect(total).toBe(1000 + 1480 + 1960)
  })

  it('supports BI Heatmap, WaterfallChart, and Chart click cross-filtering', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)
    registry.registerPack(biPack, true)
    const onSelect = vi.fn()

    const code = `const [region, setRegion] = useState("全部")
<Stack>
  <Heatmap
    title="Retention"
    xLabels={["M0", "M1"]}
    yLabels={["2026-10"]}
    values={[[100, 65]]}
  />
  <WaterfallChart
    title="Bridge"
    items={[
      { label: "Start", value: 100, type: "start" },
      { label: "Gain", value: 25, type: "delta" },
      { label: "End", value: 125, type: "total" }
    ]}
  />
  <Chart
    type="funnel"
    title="Funnel"
    xKey="stage"
    selectedKey={region}
    onSelect={(d) => setRegion(d.stage)}
    series={[{ key: "count", label: "Count" }]}
    data={[{ stage: "Visit", count: 100 }, { stage: "Buy", count: 20 }]}
  />
  <Text>{region}</Text>
</Stack>`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onSelect} />)
    expect(screen.getByText('65.0%')).toBeInTheDocument()
    expect(screen.getByText('+25')).toBeInTheDocument()

    // Click funnel stage to cross-filter
    fireEvent.click(screen.getByText('Buy'))
    expect(screen.getAllByText('Buy').length).toBeGreaterThanOrEqual(2)
  })
})

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import {
  niceDomain,
  niceTicks,
  createLinearScale,
  createBandScale,
  downsampleIndices,
  formatCny,
  formatCurrency,
  formatPercent,
  formatCompact,
  formatBps,
  computeNpv,
  computeIrr,
  VIZ_PALETTE,
  vizSeriesColor,
  marketColor,
  heatColor,
  ChartFrame,
  ReferenceLine,
  BandArea,
  Crosshair,
  ChartTooltip,
  BrushRange,
  computeLayeredGraph,
  computeWaterfallSteps,
} from './index'

describe('scales', () => {
  it('computes niceDomain with zero preservation and edge cases', () => {
    const [lo1, hi1] = niceDomain(3, 97, 0.05)
    expect(lo1).toBe(0)
    expect(hi1).toBeGreaterThanOrEqual(100)

    const [lo2, hi2] = niceDomain(-42, -5, 0.05)
    expect(lo2).toBeLessThanOrEqual(-42)
    expect(hi2).toBe(0)

    expect(niceDomain(0, 0)).toEqual([0, 1])
    expect(niceDomain(NaN, Infinity)).toEqual([0, 1])

    const [loEq, hiEq] = niceDomain(50, 50)
    expect(loEq).toBeLessThan(50)
    expect(hiEq).toBeGreaterThan(50)
  })

  it('computes clean rounded niceTicks without floating point noise', () => {
    const ticks = niceTicks(0, 100, 5)
    expect(ticks[0]).toBe(0)
    expect(ticks[ticks.length - 1]).toBe(100)
    expect(ticks.length).toBeGreaterThanOrEqual(4)

    const smallTicks = niceTicks(0.1, 0.9, 5)
    expect(smallTicks[0]).toBeLessThanOrEqual(0.1)
    expect(smallTicks[smallTicks.length - 1]).toBeGreaterThanOrEqual(0.9)
    expect(smallTicks.every((t) => Number.isFinite(t) && !Object.is(t, -0))).toBe(true)

    expect(niceTicks(42, 42)).toEqual([42])
  })

  it('maps and inverts values accurately with createLinearScale', () => {
    const scale = createLinearScale([0, 100], [200, 0])
    expect(scale(0)).toBe(200)
    expect(scale(50)).toBe(100)
    expect(scale(100)).toBe(0)
    expect(scale.invert(100)).toBe(50)
    expect(scale.clamp(150)).toBe(100)
    expect(scale.clamp(-10)).toBe(0)

    const degenerate = createLinearScale([10, 10], [0, 100])
    expect(degenerate(10)).toBe(50)
    expect(degenerate.invert(50)).toBe(10)
  })

  it('computes categorical slots and centers with createBandScale', () => {
    const scale = createBandScale(['Q1', 'Q2', 'Q3', 'Q4'], [0, 400], 0.2)
    expect(scale.bandwidth).toBeGreaterThan(0)
    expect(scale.step).toBeGreaterThan(scale.bandwidth)
    expect(scale('Q2')).toBeGreaterThan(scale('Q1'))
    expect(scale(2)).toBeCloseTo(scale('Q3'), 6)
    expect(scale.center('Q1')).toBeCloseTo(scale('Q1') + scale.bandwidth / 2, 6)
    expect(scale.indexOf('Q3')).toBe(2)
    expect(scale.indexOf('missing')).toBe(-1)
  })

  it('downsamples X-axis label indices while preserving endpoints', () => {
    expect(downsampleIndices(0, 6)).toEqual([])
    expect(downsampleIndices(10, 0)).toEqual([])
    expect(downsampleIndices(5, 8)).toEqual([0, 1, 2, 3, 4])
    expect(downsampleIndices(10, 1)).toEqual([0])
    expect(downsampleIndices(10, 2)).toEqual([0, 9])

    const thinned = downsampleIndices(60, 7)
    expect(thinned.length).toBe(7)
    expect(thinned[0]).toBe(0)
    expect(thinned[thinned.length - 1]).toBe(59)
    for (let i = 1; i < thinned.length; i++) {
      expect(thinned[i]).toBeGreaterThan(thinned[i - 1])
    }
  })
})

describe('format & financial math', () => {
  it('formats CNY with 亿 / 万 / comma separators and options', () => {
    expect(formatCny(125_000_000)).toBe('¥1.25亿')
    expect(formatCny(4_800_000)).toBe('¥480.0万')
    expect(formatCny(12_345)).toBe('¥12,345')
    expect(formatCny(-125_000_000, { negativeStyle: 'paren' })).toBe('(¥1.25亿)')
    expect(formatCny(4_800_000, { showSign: true })).toBe('+¥480.0万')
    expect(formatCny(12_345, { compact: false })).toBe('¥12,345')
    expect(formatCny(NaN)).toBe('—')
  })

  it('formats currencies, percentages, compact numbers, and bps', () => {
    expect(formatCurrency(2_500_000, 'USD')).toBe('$2.50M')
    expect(formatCurrency(15_400, 'EUR')).toBe('€15.4K')
    expect(formatCurrency(12_500_000, 'CNY')).toBe('¥1250.0万')
    expect(formatCurrency(125_000_000, 'CNY')).toBe('¥1.25亿')
    expect(formatPercent(12.345, 2)).toBe('12.35%')
    expect(formatPercent(5.2, 1, { showSign: true })).toBe('+5.2%')
    expect(formatCompact(1_500_000)).toBe('1.50M')
    expect(formatCompact(3_200)).toBe('3.2K')
    expect(formatBps(25, { showSign: true })).toBe('+25 bps')
    expect(formatBps(-12.5)).toBe('-12.5 bps')
  })

  it('computes NPV accurately and guards invalid inputs', () => {
    expect(computeNpv(0.1, [-100, 110])).toBeCloseTo(0, 8)
    expect(computeNpv(0.1, [-1000, 400, 400, 400])).toBeCloseTo(-5.2592036, 5)
    expect(Number.isNaN(computeNpv(-1, [-100, 110]))).toBe(true)
    expect(Number.isNaN(computeNpv(0.1, []))).toBe(true)
  })

  it('computes IRR via Newton-Raphson and bisection fallback', () => {
    expect(computeIrr([-100, 110])).toBeCloseTo(0.1, 6)
    expect(computeIrr([-1000, 300, 400, 500])).toBeCloseTo(0.088963, 4)

    // Steep multi-period AMC distressed recovery cashflows (verifies NPV(irr) ≈ 0)
    const amcFlows = [-5000, 0, 1200, 2800, 3600]
    const amcIrr = computeIrr(amcFlows)
    expect(amcIrr).not.toBeNull()
    expect(computeNpv(amcIrr!, amcFlows)).toBeCloseTo(0, 2)

    // Negative return scenario
    const lossFlows = [-100, 40, 40]
    const lossIrr = computeIrr(lossFlows)
    expect(lossIrr).not.toBeNull()
    expect(lossIrr!).toBeLessThan(0)
    expect(computeNpv(lossIrr!, lossFlows)).toBeCloseTo(0, 5)

    // High-return scenario
    const highFlows = [-100, 400]
    expect(computeIrr(highFlows)).toBeCloseTo(3.0, 5)

    // No sign change -> null
    expect(computeIrr([100, 200, 300])).toBeNull()
    expect(computeIrr([-100, -50])).toBeNull()
    expect(computeIrr([-100])).toBeNull()
  })
})

describe('palette', () => {
  it('exposes Editorial Calm series palette and wraps safely', () => {
    expect(VIZ_PALETTE.length).toBe(6)
    expect(VIZ_PALETTE[0]).toBe('#4d6bfe')
    expect(vizSeriesColor(6)).toBe(VIZ_PALETTE[0])
  })

  it('distinguishes cn and intl market color conventions', () => {
    expect(marketColor('up', 'cn')).toBe('#dc2626')
    expect(marketColor('down', 'cn')).toBe('#059669')
    expect(marketColor('up')).toBe('#dc2626')
    expect(marketColor('up', 'intl')).toBe('#059669')
    expect(marketColor('down', 'intl')).toBe('#dc2626')
    expect(marketColor('flat', 'cn')).toBe('#64748b')
    expect(marketColor('flat', 'intl')).toBe('#64748b')
  })

  it('maps heatColor across sequential and diverging scales', () => {
    expect(heatColor(0, 'cobalt')).toContain('rgba(77, 107, 254,')
    expect(heatColor(1, 'emerald')).toContain('rgba(16, 185, 129,')
    expect(heatColor(0.5, 'diverging')).toBe('rgba(148, 163, 184, 0.08)')
    expect(heatColor(0.95, 'diverging')).toContain('rgba(5, 150, 105,')
    expect(heatColor(0.05, 'diverging')).toContain('rgba(220, 38, 38,')
    expect(heatColor(NaN, 'cobalt')).toBe('rgba(148, 163, 184, 0.08)')
  })
})

describe('layout', () => {
  it('computes topological layered DAG layout with Bezier edges', () => {
    const result = computeLayeredGraph(
      [
        { id: 'claim', label: '债权' },
        { id: 'debtor', label: '债务人' },
        { id: 'guarantor', label: '保证人' },
        { id: 'collateral', label: '住宅抵押' },
      ],
      [
        { source: 'claim', target: 'debtor' },
        { source: 'debtor', target: 'guarantor' },
        { source: 'debtor', target: 'collateral' },
        { source: 'guarantor', target: 'collateral' },
      ],
    )

    expect(result.hasCycle).toBe(false)
    expect(result.layerCount).toBe(4)
    expect(result.nodes).toHaveLength(4)
    expect(result.edges).toHaveLength(4)
    expect(result.width).toBeGreaterThan(0)
    expect(result.height).toBeGreaterThan(0)

    const byId = Object.fromEntries(result.nodes.map((n) => [n.id, n]))
    expect(byId.claim.layer).toBe(0)
    expect(byId.debtor.layer).toBe(1)
    expect(byId.guarantor.layer).toBe(2)
    expect(byId.collateral.layer).toBe(3)
    expect(byId.collateral.x).toBeGreaterThan(byId.debtor.x)
    expect(result.edges.every((e) => e.path.startsWith('M ') && e.path.includes(' C '))).toBe(true)
    expect(result.edges.every((e) => !e.isBackEdge)).toBe(true)
  })

  it('handles cyclic graphs deterministically without hanging', () => {
    const result = computeLayeredGraph(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'a' },
      ],
    )

    expect(result.hasCycle).toBe(true)
    expect(result.nodes).toHaveLength(3)
    expect(result.edges).toHaveLength(3)
    expect(result.edges.some((e) => e.isBackEdge)).toBe(true)
    expect(result.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
  })

  it('supports TB direction and self-loop cycles', () => {
    const result = computeLayeredGraph(
      [{ id: 'root' }, { id: 'child' }],
      [
        { source: 'root', target: 'child' },
        { source: 'child', target: 'child' },
      ],
      { direction: 'TB' },
    )

    expect(result.hasCycle).toBe(true)
    const root = result.nodes.find((n) => n.id === 'root')!
    const child = result.nodes.find((n) => n.id === 'child')!
    expect(child.y).toBeGreaterThan(root.y)
  })

  it('computes cumulative waterfall steps including auto-totals', () => {
    const wf = computeWaterfallSteps([
      { label: '拍卖毛收入', value: 1000, kind: 'start' },
      { label: '法定优先权', value: -200 },
      { label: '处置税费', value: -80 },
      { label: '额外罚息回收', value: 50 },
      { label: '净回现', kind: 'total' },
    ])

    expect(wf.steps).toHaveLength(5)
    expect(wf.steps[0]).toMatchObject({ start: 0, end: 1000, isTotal: true, top: 1000, bottom: 0 })
    expect(wf.steps[1]).toMatchObject({ start: 1000, end: 800, height: 200, isPositive: false })
    expect(wf.steps[2]).toMatchObject({ start: 800, end: 720, height: 80, isPositive: false })
    expect(wf.steps[3]).toMatchObject({ start: 720, end: 770, height: 50, isPositive: true })
    expect(wf.steps[4]).toMatchObject({ start: 0, end: 770, value: 770, isTotal: true })
    expect(wf.min).toBe(0)
    expect(wf.max).toBe(1000)
    expect(wf.finalTotal).toBe(770)
  })
})

describe('ChartFrame & SVG overlays', () => {
  it('renders header, interactive legend, ReferenceLine, BandArea, Crosshair, and Tooltip', () => {
    const onLegendClick = vi.fn()
    const { container } = render(
      <ChartFrame
        title="估值分位走廊"
        subtitle="PE-TTM 近 5 年"
        height={240}
        viewWidth={600}
        viewHeight={240}
        legend={[
          { label: '当前估值', color: '#4d6bfe', active: true, onClick: onLegendClick },
          { label: 'P50 中位', color: '#64748b', active: false },
        ]}
        headerRight={<span>模拟数据</span>}
        footer={<span>数据截至 2026-12</span>}
        overlay={
          <ChartTooltip
            x={480}
            y={60}
            containerWidth={600}
            title="2026-12"
            items={[{ label: 'PE', value: '18.4x', color: '#4d6bfe' }]}
          />
        }
      >
        <BandArea
          points={[
            { x: 40, low: 180, high: 80 },
            { x: 300, low: 170, high: 70 },
            { x: 560, low: 160, high: 60 },
          ]}
        />
        <ReferenceLine
          orientation="horizontal"
          position={120}
          start={40}
          end={560}
          label="目标线 18.0x"
          color="#dc2626"
        />
        <Crosshair x={300} y={120} xMin={40} xMax={560} yMin={20} yMax={210} />
      </ChartFrame>,
    )

    expect(screen.getByText('估值分位走廊')).toBeInTheDocument()
    expect(screen.getByText('PE-TTM 近 5 年')).toBeInTheDocument()
    expect(screen.getByText('目标线 18.0x')).toBeInTheDocument()
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '估值分位走廊' })).toHaveAttribute('viewBox', '0 0 600 240')

    // CJK-aware ReferenceLine pill should be wide enough for "目标线 18.0x"
    const pillRect = container.querySelector('.dsh-iui-viz-refline-pill rect')
    expect(pillRect).not.toBeNull()
    expect(Number(pillRect!.getAttribute('width'))).toBeGreaterThan(70)

    // BandArea polygon & Crosshair lines rendered
    expect(container.querySelector('.dsh-iui-viz-band')).not.toBeNull()
    expect(container.querySelectorAll('.dsh-iui-viz-crosshair line')).toHaveLength(2)

    // Interactive legend button
    fireEvent.click(screen.getByRole('button', { name: '当前估值' }))
    expect(onLegendClick).toHaveBeenCalledTimes(1)
  })

  it('renders empty state when empty prop is true', () => {
    render(<ChartFrame title="空图" empty emptyText="暂无行情记录" />)
    expect(screen.getByText('暂无行情记录')).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })
})

describe('BrushRange', () => {
  const labels = Array.from({ length: 20 }, (_, i) => `D${i + 1}`)

  it('displays active range, clamps start/end with minSpan, and supports reset', () => {
    const onChange = vi.fn()
    render(<BrushRange labels={labels} start={5} end={14} minSpan={4} onChange={onChange} />)

    expect(screen.getByText('D6 — D15')).toBeInTheDocument()
    expect(screen.getByText('10 / 20')).toBeInTheDocument()

    const startInput = screen.getByLabelText('起始位置')
    const endInput = screen.getByLabelText('结束位置')

    // Trying to move start past end - minSpan + 1 clamps to 11
    fireEvent.change(startInput, { target: { value: '18' } })
    expect(onChange).toHaveBeenLastCalledWith(11, 14)

    // Trying to move end before start + minSpan - 1 clamps to 8
    fireEvent.change(endInput, { target: { value: '2' } })
    expect(onChange).toHaveBeenLastCalledWith(5, 8)

    // Clicking reset returns full range
    fireEvent.click(screen.getByRole('button', { name: '全部' }))
    expect(onChange).toHaveBeenLastCalledWith(0, 19)
  })

  it('hides reset button when showing full range', () => {
    render(<BrushRange labels={labels} start={0} end={19} onChange={() => {}} />)
    expect(screen.queryByRole('button', { name: '全部' })).toBeNull()
  })
})

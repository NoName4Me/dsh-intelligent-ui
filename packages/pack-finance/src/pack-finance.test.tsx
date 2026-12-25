import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { IntelligentUiRenderer, PackRegistry } from '@dsh-iui/core'
import { financePack } from './index.js'

function setupRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(financePack, true)
  return registry
}

describe('@dsh-iui/pack-finance', () => {
  it('registers pack metadata, 9 components, routing, and 3 actions with correct approval flags', () => {
    expect(financePack.id).toBe('finance')
    expect(financePack.name).toBe('Finance & Valuation')
    expect(financePack.version).toBe('0.1.0')
    expect(financePack.defaultEnabled).toBe(true)
    expect(financePack.priority).toBe(35)
    expect(financePack.routing?.keywords?.length).toBeGreaterThanOrEqual(30)
    expect(financePack.routing?.toolPatterns).toContain('*stock*')
    expect(financePack.components.map((c) => c.name)).toEqual([
      'CandlestickChart',
      'SensitivityMatrix',
      'FinancialStatement',
      'PortfolioAllocator',
      'ValuationBand',
      'CashflowSchedule',
      'RiskReturnPlot',
      'MacroCalendar',
      'ComplianceDisclaimer',
    ])
    expect(financePack.actions?.map((a) => [a.name, a.requiresApproval])).toEqual([
      ['finance.drilldown_ticker', false],
      ['finance.save_model_snapshot', true],
      ['finance.draft_rebalance_order', true],
    ])
    expect(financePack.fewShotExamples).toHaveLength(2)
  })

  it('CandlestickChart supports MA toggles, BrushRange slicing, and cn/intl colors', () => {
    const registry = setupRegistry()
    const bars = Array.from({ length: 24 }, (_, i) => ({
      date: `D${i + 1}`,
      open: 100 + i,
      high: 104 + i,
      low: 98 + i,
      close: i % 2 === 0 ? 103 + i : 99 + i,
      volume: 10000 + i * 500,
    }))

    const { rerender } = render(
      <IntelligentUiRenderer
        code={`<CandlestickChart symbol="600519.SH" colorScheme="cn" data={${JSON.stringify(bars)}} />`}
        registry={registry}
      />,
    )

    expect(screen.getAllByTestId('candlestick-bar')).toHaveLength(24)
    expect(screen.getByTestId('candlestick-ma-5')).toBeInTheDocument()
    expect(screen.getByTestId('candlestick-ma-20')).toBeInTheDocument()

    // Up bar in CN scheme should be red (#dc2626)
    const firstBar = screen.getAllByTestId('candlestick-bar')[0]
    expect(firstBar.getAttribute('data-direction')).toBe('up')
    expect(firstBar.querySelector('[data-testid="candlestick-body"]')?.getAttribute('fill')).toBe('#dc2626')

    // Toggle MA5 off
    fireEvent.click(screen.getByRole('button', { name: 'MA5' }))
    expect(screen.queryByTestId('candlestick-ma-5')).toBeNull()

    // Slice with BrushRange start slider
    const startSlider = screen.getByLabelText('起始位置')
    fireEvent.change(startSlider, { target: { value: '10' } })
    expect(screen.getAllByTestId('candlestick-bar')).toHaveLength(14)

    // Intl scheme swaps up color to green (#059669)
    rerender(
      <IntelligentUiRenderer
        code={`<CandlestickChart symbol="AAPL" colorScheme="intl" data={${JSON.stringify(bars)}} />`}
        registry={registry}
      />,
    )
    const firstIntlBar = screen.getAllByTestId('candlestick-bar')[0]
    expect(firstIntlBar.querySelector('[data-testid="candlestick-body"]')?.getAttribute('fill')).toBe('#059669')
  })

  it('SensitivityMatrix colors upside/downside relative to currentPrice and updates hover detail', () => {
    const registry = setupRegistry()
    const code = `<SensitivityMatrix
      title="DCF 估值"
      rowAxis={{ label: "WACC", unit: "%", values: [8, 9] }}
      colAxis={{ label: "g", unit: "%", values: [2, 3] }}
      currentPrice={100}
      baseline={{ rowIndex: 0, colIndex: 0 }}
      values={[[120, 140], [80, 95]]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    const cellLow = screen.getByTestId('matrix-cell-1-0')
    const cellHigh = screen.getByTestId('matrix-cell-0-1')
    expect(cellHigh.style.backgroundColor).toContain('rgba(5, 150, 105')
    expect(cellLow.style.backgroundColor).toContain('rgba(220, 38, 38')

    fireEvent.mouseEnter(cellHigh)
    expect(screen.getByTestId('matrix-detail').textContent).toContain('+40.0%')

    // Toggle to diff view
    fireEvent.click(screen.getByRole('button', { name: '溢价/折价' }))
    expect(screen.getByText('+20.0%')).toBeInTheDocument()
  })

  it('FinancialStatement toggles collapsible rows and switches Absolute / Common-size / YoY', () => {
    const registry = setupRegistry()
    const code = `<FinancialStatement
      title="利润表"
      statementType="income"
      unit="百万元"
      periods={["2024", "2025"]}
      rows={[
        { id: "rev", label: "营业收入", level: 0, style: "subtotal", values: [1000, 1200] },
        { id: "prod", label: "核心产品收入", level: 1, values: [600, 720] },
        { id: "cogs", label: "营业成本", level: 0, values: [-400, -480] }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    // Negative parenthetical style by default
    expect(screen.getByText('(400.0)')).toBeInTheDocument()
    expect(screen.getByTestId('stmt-row-prod')).toBeInTheDocument()

    // Collapse child rows under revenue
    fireEvent.click(screen.getByRole('button', { name: '折叠 营业收入' }))
    expect(screen.queryByTestId('stmt-row-prod')).toBeNull()

    // Common-size mode
    fireEvent.click(screen.getByRole('button', { name: '占营收比' }))
    expect(screen.getAllByText('100.0%').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('-40.0%').length).toBeGreaterThanOrEqual(2)

    // YoY mode
    fireEvent.click(screen.getByRole('button', { name: '同比 YoY' }))
    expect(screen.getByText('+20.0%')).toBeInTheDocument()
  })

  it('PortfolioAllocator normalizes unlocked weights, respects locks, and emits finance.draft_rebalance_order', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<PortfolioAllocator
      title="核心配置"
      riskFreeRate={2.0}
      assets={[
        { id: "eq", name: "股票", targetWeight: 50, expectedReturn: 10, volatility: 20 },
        { id: "bd", name: "债券", targetWeight: 30, expectedReturn: 3, volatility: 4 },
        { id: "gd", name: "黄金", targetWeight: 20, expectedReturn: 5, volatility: 12 }
      ]}
      dataAsOf="2026-12-24"
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    const initialReturn = screen.getByTestId('portfolio-return').textContent

    // Lock gold at 20%
    fireEvent.click(screen.getByTestId('alloc-lock-gd'))
    expect(screen.getByTestId('alloc-slider-gd')).toBeDisabled()

    // Drag equity to 70% -> bond must auto-adjust to 10%, gold stays 20%
    fireEvent.change(screen.getByTestId('alloc-slider-eq'), { target: { value: '70' } })
    expect(screen.getByTestId('alloc-val-eq').textContent).toBe('70.0%')
    expect(screen.getByTestId('alloc-val-bd').textContent).toBe('10.0%')
    expect(screen.getByTestId('alloc-val-gd').textContent).toBe('20.0%')
    expect(screen.getByTestId('portfolio-weight-sum').textContent).toBe('100.0%')
    expect(screen.getByTestId('portfolio-return').textContent).not.toBe(initialReturn)

    fireEvent.click(screen.getByRole('button', { name: '生成调仓草稿（需审批）' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'finance.draft_rebalance_order',
        packId: 'finance',
        sourceComponent: 'PortfolioAllocator',
        payload: expect.objectContaining({
          dryRun: true,
          disclaimerAccepted: true,
          weights: expect.objectContaining({ eq: 70, bd: 10, gd: 20 }),
        }),
      }),
    )
  })

  it('ValuationBand renders P10/P30/P50/P70/P90 reference bands and percentile badge', () => {
    const registry = setupRegistry()
    const code = `<ValuationBand
      title="沪深300 PE 分位带"
      metric="PE_TTM"
      currentValue={11.8}
      percentile={22}
      bands={{ p10: 10.5, p30: 12.0, p50: 13.5, p70: 15.2, p90: 17.8 }}
      history={[
        { date: "2023-01", value: 12.4 },
        { date: "2024-01", value: 11.2 },
        { date: "2025-01", value: 13.1 },
        { date: "2026-01", value: 11.8 }
      ]}
      dataAsOf="2026-12-24"
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByTestId('valuation-percentile-badge').textContent).toContain('22%')
    expect(screen.getByText('P90 17.8')).toBeInTheDocument()
    expect(screen.getByText('P50 13.5')).toBeInTheDocument()
    expect(screen.getByText('P10 10.5')).toBeInTheDocument()
  })

  it('CashflowSchedule recomputes NPV on slider drag, displays IRR & payback, and switches views', () => {
    const registry = setupRegistry()
    const code = `<CashflowSchedule
      title="项目现金流"
      discountRate={5}
      initialOutflow={1000}
      periods={[
        { label: "Y1", inflow: 400, outflow: 0 },
        { label: "Y2", inflow: 400, outflow: 0 },
        { label: "Y3", inflow: 500, outflow: 0 }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    const npvBefore = screen.getByTestId('cashflow-npv').textContent
    expect(screen.getByTestId('cashflow-irr').textContent).toMatch(/^\d+\.\d+%$/)
    expect(screen.getByTestId('cashflow-payback').textContent).toBe('2.40 期')

    // Raise discount rate -> NPV decreases
    fireEvent.change(screen.getByTestId('cashflow-rate-slider'), { target: { value: '20' } })
    expect(screen.getByTestId('cashflow-rate-value').textContent).toBe('20.0%')
    expect(screen.getByTestId('cashflow-npv').textContent).not.toBe(npvBefore)

    // Switch to chart only
    fireEvent.click(screen.getByRole('button', { name: '柱状图' }))
    expect(screen.queryByTestId('cashflow-table')).toBeNull()
    expect(screen.getAllByTestId('cashflow-bar')).toHaveLength(4)

    // Switch to table only
    fireEvent.click(screen.getByRole('button', { name: '表格' }))
    expect(screen.getByTestId('cashflow-table')).toBeInTheDocument()
  })

  it('RiskReturnPlot draws efficient frontier and emits finance.drilldown_ticker on point click', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<RiskReturnPlot
      title="风格资产对比"
      riskFreeRate={2.0}
      points={[
        { id: "510300.SH", label: "沪深300", volatility: 18, returnRate: 9.2, size: 100 },
        { id: "511010.SH", label: "国债ETF", volatility: 3.5, returnRate: 3.4, size: 60 }
      ]}
      frontier={[
        { volatility: 3.5, returnRate: 3.4 },
        { volatility: 10, returnRate: 7.5 },
        { volatility: 18, returnRate: 9.2 }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByTestId('efficient-frontier')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('rr-point-510300.SH'))

    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'finance.drilldown_ticker',
        packId: 'finance',
        sourceComponent: 'RiskReturnPlot',
        payload: expect.objectContaining({
          ticker: '510300.SH',
          sharpe: 0.4,
        }),
      }),
    )
  })

  it('MacroCalendar filters by importance and colors actual vs consensus surprise', () => {
    const registry = setupRegistry()
    const code = `<MacroCalendar
      events={[
        { date: "2026-12-18", time: "21:30", region: "US", category: "macro", title: "美国CPI同比", importance: "high", previous: "2.9%", consensus: "2.7%", actual: "2.5%" },
        { date: "2026-12-20", region: "CN", category: "earnings", title: "某龙头季报", importance: "medium", consensus: "1.20", actual: "1.45" },
        { date: "2026-12-22", region: "EU", category: "policy", title: "例行沟通会", importance: "low" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getAllByTestId('macro-event-row')).toHaveLength(3)
    expect(screen.getByText('2.5%').getAttribute('data-surprise')).toBe('miss')
    expect(screen.getByText('1.45').getAttribute('data-surprise')).toBe('beat')

    fireEvent.click(screen.getByRole('button', { name: '高' }))
    expect(screen.getAllByTestId('macro-event-row')).toHaveLength(1)
    expect(screen.getByText('美国CPI同比')).toBeInTheDocument()
  })

  it('ComplianceDisclaimer renders lineage metadata and emits finance.save_model_snapshot', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<ComplianceDisclaimer
      modelName="DCF-Q4"
      dataAsOf="2026-12-24"
      source="模拟示例"
      delayed={true}
      snapshotPayload={{ wacc: 8.5, g: 2.5 }}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('非投资建议')).toBeInTheDocument()
    expect(screen.getByText('数据截至：2026-12-24')).toBeInTheDocument()
    expect(screen.getByText('来源：模拟示例')).toBeInTheDocument()
    expect(screen.getByText('延迟行情')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '保存模型快照' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'finance.save_model_snapshot',
        packId: 'finance',
        sourceComponent: 'ComplianceDisclaimer',
        payload: expect.objectContaining({
          modelName: 'DCF-Q4',
          dataAsOf: '2026-12-24',
          source: '模拟示例',
          snapshot: { wacc: 8.5, g: 2.5 },
        }),
      }),
    )
  })
})

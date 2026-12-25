import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import {
  compileSystemPrompt,
  IntelligentUiRenderer,
  PackRegistry,
} from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import {
  biPack,
  BulletChart,
  Chart,
  CohortTable,
  InsightCard,
  MetricTree,
  PivotTable,
  SankeyChart,
} from './index.js'

function createRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(generalPack, true)
  registry.registerPack(biPack, true)
  return registry
}

describe('@dsh-iui/pack-bi v0.3.0', () => {
  it('registers all 14 BI components and compiles prompt cleanly', () => {
    expect(biPack.version).toBe('0.3.0')
    expect(biPack.components).toHaveLength(14)

    const names = biPack.components.map((c) => c.name)
    for (const expected of [
      'KpiCard',
      'KpiGrid',
      'Chart',
      'Heatmap',
      'WaterfallChart',
      'DataTable',
      'FilterBar',
      'SqlBlock',
      'MetricTree',
      'PivotTable',
      'CohortTable',
      'BulletChart',
      'SankeyChart',
      'InsightCard',
    ]) {
      expect(names).toContain(expected)
    }

    const registry = createRegistry()
    const compiled = compileSystemPrompt(registry)
    expect(compiled.enabledPackIds).toContain('bi')
    expect(compiled.text).toContain('MetricTree')
    expect(compiled.text).toContain('PivotTable')
    expect(compiled.text).toContain('CohortTable')
    expect(compiled.text).toContain('BulletChart')
    expect(compiled.text).toContain('SankeyChart')
    expect(compiled.text).toContain('InsightCard')
    expect(compiled.text).toContain('type="combo"')
  })

  it('validates Zod schemas for new components', () => {
    expect(BulletChart.props.safeParse({ items: [] }).success).toBe(false)
    expect(
      SankeyChart.props.safeParse({
        nodes: [{ id: 'only', label: 'Only' }],
        links: [{ source: 'only', target: 'only', value: 10 }],
      }).success,
    ).toBe(false)
    expect(
      Chart.props.safeParse({
        type: 'scatter',
        xKey: 'cac',
        yKey: 'ltv',
        data: [{ cac: 100, ltv: 500 }],
      }).success,
    ).toBe(true)
    expect(
      MetricTree.props.safeParse({
        root: { id: 'r', label: 'Root', value: 100 },
      }).success,
    ).toBe(true)
    expect(
      PivotTable.props.safeParse({
        rows: [],
        dimensions: [{ key: 'd', label: 'D' }],
        measures: [{ key: 'm', label: 'M' }],
        defaultRowDim: 'd',
        defaultMeasure: 'm',
      }).success,
    ).toBe(true)
    expect(
      CohortTable.props.safeParse({
        periods: ['M0', 'M1'],
        cohorts: [{ label: '2026-01', size: 100, values: [100, 60] }],
      }).success,
    ).toBe(true)
    expect(
      InsightCard.props.safeParse({
        title: 'Alert',
        summary: 'Something changed',
        drivers: [{ label: 'A', impact: '-2%', direction: 'down' }],
      }).success,
    ).toBe(true)
  })

  describe('Enhanced Chart', () => {
    it('renders combo dual-axis chart with referenceLine, legend toggle, and bi.drilldown action', () => {
      const registry = createRegistry()
      const onAction = vi.fn()
      const code = `<Chart
        type="combo"
        title="GMV 与转化率"
        xKey="month"
        referenceLine={{ value: 4.5, label: "目标线", axis: "right" }}
        drilldownPrompt="拆解双轴异常月份"
        series={[
          { key: "gmv", label: "GMV", chartType: "bar", yAxis: "left" },
          { key: "cvr", label: "转化率", chartType: "line", yAxis: "right" }
        ]}
        data={[
          { month: "10月", gmv: 300, cvr: 4.2 },
          { month: "11月", gmv: 450, cvr: 5.1 },
          { month: "12月", gmv: 520, cvr: 3.8 }
        ]}
      />`

      const { container } = render(
        <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
      )

      expect(screen.getByText('GMV 与转化率')).toBeInTheDocument()
      expect(screen.getByText('目标线 (4.5)')).toBeInTheDocument()
      expect(container.querySelectorAll('polyline').length).toBe(1)
      expect(container.querySelector('.dsh-iui-chart-refline')).not.toBeNull()

      // Toggle line series off
      fireEvent.click(screen.getByRole('button', { name: '转化率' }))
      expect(container.querySelectorAll('polyline').length).toBe(0)

      // Toggle back on
      fireEvent.click(screen.getByRole('button', { name: '转化率' }))
      expect(container.querySelectorAll('polyline').length).toBe(1)

      // Emit bi.drilldown
      fireEvent.click(screen.getByRole('button', { name: '下钻分析' }))
      expect(onAction).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'bi.drilldown',
          packId: 'bi',
          payload: expect.objectContaining({
            title: 'GMV 与转化率',
            prompt: '拆解双轴异常月份',
          }),
        }),
      )
    })

    it('renders scatter/bubble chart with quadrant labels, hover tooltip, and click-to-select', () => {
      const registry = createRegistry()
      const code = `const [picked, setPicked] = useState("")
<Stack>
  <Chart
    type="scatter"
    title="渠道 CAC vs LTV"
    xKey="cac"
    yKey="ltv"
    sizeKey="users"
    selectedKey={picked}
    quadrantLabels={{ topLeft: "高价值明星", topRight: "高投入高产出", bottomLeft: "低效观察", bottomRight: "亏损预警" }}
    onSelect={(d) => setPicked(d.name)}
    data={[
      { name: "搜索", cac: 80, ltv: 620, users: 1200 },
      { name: "信息流", cac: 190, ltv: 310, users: 400 }
    ]}
  />
  <Text>{picked || "none"}</Text>
</Stack>`

      const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

      expect(screen.getByText('高价值明星')).toBeInTheDocument()
      expect(screen.getByText('亏损预警')).toBeInTheDocument()
      const points = container.querySelectorAll('.dsh-iui-scatter-point')
      expect(points.length).toBe(2)

      // Hover tooltip
      fireEvent.mouseEnter(points[0])
      expect(container.querySelector('.dsh-iui-chart-tooltip')).toHaveTextContent('搜索')
      expect(container.querySelector('.dsh-iui-chart-tooltip')).toHaveTextContent('620')

      // Click selects point
      fireEvent.click(points[1])
      expect(screen.getAllByText('信息流').length).toBeGreaterThanOrEqual(2)
    })

    it('renders bar chart with reference line on left axis', () => {
      const registry = createRegistry()
      const code = `<Chart
        type="bar"
        title="月度达标"
        xKey="m"
        referenceLine={{ value: 400, label: "基线" }}
        series={[{ key: "val", label: "金额" }]}
        data={[{ m: "1月", val: 320 }, { m: "2月", val: 480 }]}
      />`
      render(<IntelligentUiRenderer code={code} registry={registry} />)
      expect(screen.getByText('基线 (400)')).toBeInTheDocument()
    })
  })

  describe('MetricTree', () => {
    it('expands/collapses nodes, shows operator/variance badges, and emits bi.drilldown per node', () => {
      const registry = createRegistry()
      const onAction = vi.fn()
      const code = `<MetricTree
        title="杜邦拆解"
        root={{
          id: "gmv", label: "总 GMV", value: 1200000, format: "currency", delta: "+15%", trend: "up", operator: "=",
          children: [
            {
              id: "uv", label: "访客数", value: 50000, format: "compact", delta: "+10%", trend: "up", share: 100,
              children: [
                { id: "org", label: "自然流量", value: 30000, format: "compact", share: 60 }
              ]
            },
            { id: "cvr", label: "转化率", value: 4.2, format: "percent", delta: "-0.4pt", trend: "down", operator: "×" }
          ]
        }}
      />`

      render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

      expect(screen.getByText('总 GMV')).toBeInTheDocument()
      expect(screen.getByText('访客数')).toBeInTheDocument()
      expect(screen.getByText('转化率')).toBeInTheDocument()
      expect(screen.getByText('×')).toBeInTheDocument()
      expect(screen.getByText('↓ -0.4pt')).toBeInTheDocument()
      // depth 2 child is visible because defaultExpandedDepth = 2 expands depth < 2 (root=0, uv=1)
      expect(screen.getByText('自然流量')).toBeInTheDocument()

      // Collapse 访客数
      fireEvent.click(screen.getByRole('button', { name: '折叠 访客数' }))
      expect(screen.queryByText('自然流量')).toBeNull()

      // Expand back
      fireEvent.click(screen.getByRole('button', { name: '展开 访客数' }))
      expect(screen.getByText('自然流量')).toBeInTheDocument()

      // Click 下钻 on 转化率 node
      const drillButtons = screen.getAllByRole('button', { name: '下钻' })
      fireEvent.click(drillButtons[drillButtons.length - 1])
      expect(onAction).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'bi.drilldown',
          payload: expect.objectContaining({
            nodeId: 'cvr',
            label: '转化率',
          }),
        }),
      )
    })
  })

  describe('PivotTable', () => {
    it('computes totals accurately, switches dimensions/measure/agg, and exports CSV', () => {
      const registry = createRegistry()
      const onAction = vi.fn()
      const code = `<PivotTable
        title="销售透视"
        defaultRowDim="region"
        defaultColDim="channel"
        defaultMeasure="gmv"
        defaultAgg="sum"
        dimensions={[{ key: "region", label: "大区" }, { key: "channel", label: "渠道" }]}
        measures={[{ key: "gmv", label: "GMV", format: "raw" }, { key: "orders", label: "订单", format: "raw" }]}
        rows={[
          { region: "华东", channel: "自然", gmv: 100, orders: 10 },
          { region: "华东", channel: "自然", gmv: 200, orders: 20 },
          { region: "华东", channel: "投放", gmv: 300, orders: 30 },
          { region: "华南", channel: "自然", gmv: 400, orders: 40 }
        ]}
      />`

      render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

      const table = screen.getByRole('table')
      // Grand total sum = 1000, 华东 total = 600, 自然 col total = 700, 300 appears in 华东×自然, 华东×投放, and 投放 col total
      expect(within(table).getAllByText('300')).toHaveLength(3)
      expect(within(table).getByText('600')).toBeInTheDocument()
      expect(within(table).getByText('700')).toBeInTheDocument()
      expect(within(table).getByText('1,000')).toBeInTheDocument()

      // Switch aggregation to AVG (true weighted avg: grand total = 1000/4 = 250, 华东×自然 = 150, 华东 = 200)
      fireEvent.change(screen.getByLabelText('聚合'), { target: { value: 'avg' } })
      expect(within(table).getByText('150')).toBeInTheDocument()
      expect(within(table).getByText('200')).toBeInTheDocument()
      expect(within(table).getByText('250')).toBeInTheDocument()

      // Switch aggregation to COUNT (total = 4)
      fireEvent.change(screen.getByLabelText('聚合'), { target: { value: 'count' } })
      expect(within(table).getByText('4')).toBeInTheDocument()

      // Switch measure to orders & agg back to sum (total = 100)
      fireEvent.change(screen.getByLabelText('指标'), { target: { value: 'orders' } })
      fireEvent.change(screen.getByLabelText('聚合'), { target: { value: 'sum' } })
      expect(within(table).getByText('100')).toBeInTheDocument()

      // Remove column dimension
      fireEvent.change(screen.getByLabelText('列维度'), { target: { value: '' } })
      expect(within(table).queryByText('自然')).toBeNull()

      // Switch row dimension to channel
      fireEvent.change(screen.getByLabelText('行维度'), { target: { value: 'channel' } })
      expect(within(table).getByText('自然')).toBeInTheDocument()
      expect(within(table).getByText('投放')).toBeInTheDocument()

      // Export CSV
      fireEvent.click(screen.getByRole('button', { name: '导出 CSV' }))
      expect(onAction).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'bi.export_csv',
          payload: expect.objectContaining({ title: '销售透视', rowCount: 2 }),
        }),
      )
    })
  })

  describe('CohortTable', () => {
    it('renders cohort sizes, weighted average retention row, and hover tooltip', () => {
      const registry = createRegistry()
      const code = `<CohortTable
        title="月留存同期群"
        periods={["M0", "M1", "M2"]}
        cohorts={[
          { label: "2026-01", size: 100, values: [100, 60, 40] },
          { label: "2026-02", size: 300, values: [100, 80, null] }
        ]}
      />`

      render(<IntelligentUiRenderer code={code} registry={registry} />)

      expect(screen.getByText('月留存同期群')).toBeInTheDocument()
      expect(screen.getByText('加权平均')).toBeInTheDocument()
      // Weighted avg M1 = (60*100 + 80*300) / 400 = 75.0%
      expect(screen.getByText('75.0%')).toBeInTheDocument()
      // Total sample size = 400
      expect(screen.getByText('400')).toBeInTheDocument()

      // Hover cell shows tooltip pill
      fireEvent.mouseEnter(screen.getByText('60.0%'))
      expect(screen.getByText(/≈ 60 人/)).toBeInTheDocument()
    })
  })

  describe('BulletChart', () => {
    it('renders qualitative ranges, target markers, and attainment badges', () => {
      const registry = createRegistry()
      const code = `<BulletChart
        title="季度目标达成"
        items={[
          { label: "华东营收", actual: 110, target: 100, format: "compact" },
          { label: "华南营收", actual: 85, target: 100, ranges: [60, 85, 120] },
          { label: "华北营收", actual: 60, target: 100 }
        ]}
      />`

      const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

      expect(screen.getByText('110.0%')).toHaveClass('dsh-iui-badge--positive')
      expect(screen.getByText('85.0%')).toHaveClass('dsh-iui-badge--warning')
      expect(screen.getByText('60.0%')).toHaveClass('dsh-iui-badge--danger')
      expect(container.querySelectorAll('.dsh-iui-bullet-target').length).toBe(3)
      expect(container.querySelectorAll('.dsh-iui-bullet-band--poor').length).toBe(3)
    })
  })

  describe('SankeyChart', () => {
    it('computes stages, renders Bezier ribbons, highlights on hover, and selects nodes', () => {
      const registry = createRegistry()
      const code = `const [active, setActive] = useState("")
<Stack>
  <SankeyChart
    title="流量归因流向"
    nodes={[
      { id: "search", label: "搜索" },
      { id: "social", label: "社媒" },
      { id: "landing", label: "落地页" },
      { id: "paid", label: "付费转化" }
    ]}
    links={[
      { source: "search", target: "landing", value: 600 },
      { source: "social", target: "landing", value: 400 },
      { source: "landing", target: "paid", value: 250 }
    ]}
    onSelect={(node) => setActive(node.label)}
  />
  <Text>{active || "unselected"}</Text>
</Stack>`

      const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

      const links = container.querySelectorAll('.dsh-iui-sankey-link')
      const nodes = container.querySelectorAll('.dsh-iui-sankey-node')
      expect(links.length).toBe(3)
      expect(nodes.length).toBe(4)

      // Hover link shows flow tooltip
      fireEvent.mouseEnter(links[0])
      expect(container.querySelector('.dsh-iui-chart-tooltip')).toHaveTextContent('搜索 → 落地页')
      expect(container.querySelector('.dsh-iui-chart-tooltip')).toHaveTextContent('600')
      fireEvent.mouseLeave(links[0])

      // Click node selects it
      fireEvent.click(nodes[0])
      expect(screen.getAllByText('搜索').length).toBeGreaterThanOrEqual(2)
      expect(screen.getByRole('button', { name: '清除选中' })).toBeInTheDocument()
    })
  })

  describe('InsightCard', () => {
    it('renders severity styling, driver arrows, and emits bi.drilldown', () => {
      const registry = createRegistry()
      const onAction = vi.fn()
      const code = `<InsightCard
        severity="critical"
        title="支付成功率骤降"
        summary="近 2 小时支付成功率从 96.4% 跌至 88.1%。"
        metricDelta="-8.3pt"
        drilldownLabel="立即排查"
        drilldownPrompt="请排查支付成功率骤降的渠道与错误码"
        drivers={[
          { label: "iOS 端三方支付超时", impact: "-6.1pt", direction: "down" },
          { label: "余额支付占比提升", impact: "+0.4pt", direction: "up" },
          { label: "PC 端无明显波动", impact: "0.0pt", direction: "flat" }
        ]}
      />`

      const { container } = render(
        <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
      )

      expect(container.querySelector('.dsh-iui-insight-card--critical')).not.toBeNull()
      expect(screen.getByText('-8.3pt')).toBeInTheDocument()
      expect(screen.getByText('iOS 端三方支付超时')).toBeInTheDocument()
      expect(screen.getByText('-6.1pt')).toHaveClass('dsh-iui-insight-dir--down')
      expect(screen.getByText('+0.4pt')).toHaveClass('dsh-iui-insight-dir--up')

      fireEvent.click(screen.getByRole('button', { name: '立即排查' }))
      expect(onAction).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'bi.drilldown',
          packId: 'bi',
          payload: expect.objectContaining({
            title: '支付成功率骤降',
            severity: 'critical',
            prompt: '请排查支付成功率骤降的渠道与错误码',
          }),
        }),
      )
    })
  })
})

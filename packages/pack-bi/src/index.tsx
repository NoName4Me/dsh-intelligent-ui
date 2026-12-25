import { definePack } from '@dsh-iui/core'
import { KpiCard, KpiGrid } from './kpi.js'
import { Chart, Heatmap, WaterfallChart } from './chart.js'
import { DataTable, FilterBar, SqlBlock } from './table.js'
import { MetricTree } from './metric-tree.js'
import { PivotTable } from './pivot-table.js'
import { CohortTable } from './cohort-table.js'
import { BulletChart } from './bullet-chart.js'
import { SankeyChart } from './sankey-chart.js'
import { InsightCard } from './insight-card.js'

export {
  KpiCard,
  KpiGrid,
  Chart,
  Heatmap,
  WaterfallChart,
  DataTable,
  FilterBar,
  SqlBlock,
  MetricTree,
  PivotTable,
  CohortTable,
  BulletChart,
  SankeyChart,
  InsightCard,
}

export type { ChartSeries, ReferenceLineConfig, QuadrantLabelsConfig } from './chart.js'
export type { MetricTreeNode } from './metric-tree.js'
export type { SankeyNodeInput, SankeyLinkInput } from './sankey-chart.js'
export type { MetricFormat } from './utils.js'

/** Vertical domain pack for BI analytics, cross-filtered dashboards, driver trees, pivots, cohorts, and SQL evidence. */
export const biPack = definePack({
  id: 'bi',
  name: 'BI Data Analytics',
  description:
    'Full-stack BI analytics suite: KPI strips with sparklines, multi-mode charts (bar/stacked/line/area/pie/funnel/combo dual-axis/scatter with quadrants & reference lines), metric driver trees, interactive pivot tables, retention cohort triangles, goal bullet charts, Sankey flow diagrams, anomaly insight cards, heatmaps, attribution waterfalls, filter bars, sortable/exportable DataTables, and SQL drill-down blocks.',
  version: '0.3.0',
  defaultEnabled: true,
  priority: 20,
  routing: {
    alwaysResident: false,
    summaryOneLiner: 'BI 数据看板：KPI、双轴/散点图表、指标拆解树、透视表、留存三角、子弹图、桑基图、归因卡与 SQL 下钻（14 个原语）',
    keywords: [
      '报表', '看板', 'dashboard', 'kpi', 'gmv', '营收', '留存', 'cohort',
      '漏斗', 'funnel', '透视', 'pivot', '桑基', 'sankey', '瀑布', 'waterfall',
      '热力图', 'heatmap', 'sql', '数据分析', '归因', '同比', '环比', '转化率',
      '图表', 'chart', '季度', '收入', '增长',
    ],
    toolPatterns: [
      '*sql*', '*query*', '*duckdb*', '*postgres*', '*mysql*', '*clickhouse*',
      '*bigquery*', '*snowflake*', '*bi_*', '*csv*', '*excel*', '*sheet*',
    ],
  },
  components: [
    KpiCard,
    KpiGrid,
    Chart,
    Heatmap,
    WaterfallChart,
    DataTable,
    FilterBar,
    SqlBlock,
    MetricTree,
    PivotTable,
    CohortTable,
    BulletChart,
    SankeyChart,
    InsightCard,
  ],
  actions: [
    {
      name: 'bi.drilldown',
      description: 'Send a drill-down follow-up query into the active dsh conversation from a SQL card, Chart, MetricTree node, or InsightCard.',
      requiresApproval: false,
    },
    {
      name: 'bi.export_csv',
      description: 'Notify host that a DataTable or PivotTable dataset was exported as CSV.',
      requiresApproval: false,
    },
  ],
  promptGuidelines: [
    'Users will describe analytics needs in everyday language without naming components — map them automatically:',
    '  - Headline overview / executive summary → `KpiGrid` at the top with 3–4 metrics, deltas, and `sparkline` trends.',
    '  - Multi-region / multi-channel comparison & slicing → `FilterBar` + clickable `Chart` (`selectedKey` + `onSelect={(d) => setRegion(region === d.name ? "全部" : d.name)}`) + `DataTable`.',
    '  - Scale + rate metrics together (e.g., revenue bars + conversion/growth % line) → `Chart` with `type="combo"`, per-series `chartType` (`"bar"` / `"line"`), `yAxis` (`"left"` / `"right"`), and optional `referenceLine` benchmark.',
    '  - Correlation / 4-quadrant positioning (e.g., CAC vs LTV bubble plot) → `Chart` with `type="scatter"`, `xKey`, `yKey`, optional `sizeKey` and `quadrantLabels`.',
    '  - Explaining how a metric changed from last period to this period (growth breakdown / variance attribution) → `WaterfallChart`.',
    '  - Hierarchical KPI decomposition / DuPont driver tree (e.g., GMV = Traffic × CVR × AOV) → `MetricTree` with variance badges and per-node "下钻".',
    '  - Ad-hoc multidimensional slicing by row/col/measure/aggregation → `PivotTable`.',
    '  - User retention cohorts with sample sizes and weighted-average curve → `CohortTable` (or generic `Heatmap` for correlation matrices).',
    '  - Goal / OKR / quota attainment against targets → `BulletChart`.',
    '  - Multi-stage traffic attribution, conversion paths, or budget allocation flows → `SankeyChart`.',
    '  - Executive anomaly alert or root-cause summary → `InsightCard` with ranked `drivers` and one-click drill-down.',
    '  - Auditable query logic / SQL verification → `SqlBlock` so analysts can click "下钻分析" to continue in the session.',
    'When host-provided tabular data exists, reference `dataset("<id>")` instead of repeating huge JSON arrays inline.',
  ],
  fewShotExamples: [
    {
      title: 'Cross-Filterable Regional Revenue Dashboard',
      code: `const [region, setRegion] = useState("全部")

<Stack gap="md">
  <FilterBar
    filters={[{ key: "region", label: "大区", value: region, options: ["全部", "华东", "华南", "华北"], onChange: (v) => setRegion(v) }]}
    onReset={() => setRegion("全部")}
  />
  <KpiGrid items={[
    { label: "季度 GMV", value: region === "全部" ? 1280000 : 480000, format: "currency", delta: "+18.4%", trend: "up", sparkline: [210, 240, 265, 310, 355] },
    { label: "付费转化率", value: 4.8, format: "percent", delta: "+0.6pt", trend: "up", sparkline: [3.9, 4.1, 4.3, 4.5, 4.8] }
  ]} />
  <Chart
    type="bar"
    title="分大区表现（点击柱子交叉筛选）"
    xKey="name"
    selectedKey={region}
    onSelect={(d) => setRegion(region === d.name ? "全部" : d.name)}
    series={[{ key: "revenue", label: "营收(万)" }]}
    data={[{ name: "华东", revenue: 520 }, { name: "华南", revenue: 410 }, { name: "华北", revenue: 350 }]}
  />
  <SqlBlock
    title="Q4 大区营收汇总"
    rowCount={3}
    latencyMs={42}
    sql="SELECT region, SUM(gmv)/10000 AS revenue FROM orders WHERE quarter = '2026Q4' GROUP BY region;"
  />
</Stack>`,
    },
    {
      title: 'Combo Chart with Target Line & InsightCard',
      code: `<Stack gap="md">
  <InsightCard
    severity="warning"
    title="华南转化率连续两周低于目标"
    summary="整体营收环比增长 12%，但华南付费转化率回落 0.8pt，拖累新增贡献。"
    metricDelta="-0.8pt"
    drivers={[
      { label: "华南新客落地页跳出率上升", impact: "-0.5pt", direction: "down" },
      { label: "老客复购客单价提升", impact: "+¥36", direction: "up" }
    ]}
    drilldownPrompt="请拆解华南新客落地页近两周按渠道和设备的跳出率变化"
  />
  <Chart
    type="combo"
    title="月度营收与转化率双轴对比"
    xKey="month"
    referenceLine={{ value: 4.5, label: "目标转化率", axis: "right" }}
    series={[
      { key: "gmv", label: "GMV(万)", chartType: "bar", yAxis: "left" },
      { key: "cvr", label: "转化率(%)", chartType: "line", yAxis: "right" }
    ]}
    data={[
      { month: "10月", gmv: 320, cvr: 4.2 },
      { month: "11月", gmv: 460, cvr: 5.1 },
      { month: "12月", gmv: 510, cvr: 3.9 }
    ]}
  />
</Stack>`,
    },
    {
      title: 'MetricTree Driver Decomposition & Interactive PivotTable',
      code: `<Stack gap="md">
  <MetricTree
    title="GMV 核心驱动拆解"
    root={{
      id: "gmv", label: "总 GMV", value: 1280000, format: "currency", delta: "+14.2%", trend: "up", operator: "=",
      children: [
        { id: "uv", label: "访客数 UV", value: 85000, format: "compact", delta: "+9.1%", trend: "up", share: 100 },
        { id: "cvr", label: "付费转化率", value: 4.8, format: "percent", delta: "-0.3pt", trend: "down", operator: "×" },
        { id: "aov", label: "客单价 AOV", value: 314, format: "currency", delta: "+6.4%", trend: "up", operator: "×" }
      ]
    }}
  />
  <PivotTable
    title="渠道×大区透视分析"
    defaultRowDim="region"
    defaultColDim="channel"
    defaultMeasure="gmv"
    defaultAgg="sum"
    dimensions={[{ key: "region", label: "大区" }, { key: "channel", label: "渠道" }]}
    measures={[{ key: "gmv", label: "GMV", format: "currency" }, { key: "orders", label: "订单数", format: "raw" }]}
    rows={[
      { region: "华东", channel: "自然流量", gmv: 120000, orders: 400 },
      { region: "华东", channel: "信息流", gmv: 80000, orders: 260 },
      { region: "华南", channel: "自然流量", gmv: 90000, orders: 310 }
    ]}
  />
</Stack>`,
    },
  ],
})

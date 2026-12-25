export interface Scenario {
  id: string
  title: string
  badge: string
  description: string
  requiresPacks: string[]
  code: string
}

const REGIONS = ['华东', '华南', '华北', '西南'] as const
const CHANNELS = ['自然流量', '信息流', '老客裂变'] as const
const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'] as const
const AMC_REGIONS = ['广东', '浙江', '江苏', '山东'] as const
const AMC_BUCKETS = ['M4-M6', 'M7-M12', 'M12-M24', 'M24-M36', 'M36+'] as const
const AMC_CHANNELS = ['电催', '委外'] as const

export const PLAYGROUND_DATASETS: Record<string, Array<Record<string, unknown>>> = {
  q4_orders: MONTHS.flatMap((month, mIdx) =>
    REGIONS.flatMap((region, rIdx) =>
      CHANNELS.map((channel, cIdx) => {
        const baseGmv = 92000 + (3 - rIdx) * 28000 + (2 - cIdx) * 21000 + mIdx * 14000
        const orders = 180 + (3 - rIdx) * 55 + (2 - cIdx) * 42 + mIdx * 24
        const convRate = Number((3.6 + (2 - cIdx) * 0.9 + (mIdx % 3) * 0.25 - rIdx * 0.12).toFixed(1))
        return {
          month,
          region,
          channel,
          tier: cIdx === 2 ? '老客' : '新客',
          gmv: baseGmv,
          orders,
          convRate,
        }
      }),
    ),
  ),
  amc_retail_pool: AMC_REGIONS.flatMap((region, rIdx) =>
    AMC_BUCKETS.flatMap((ageBucket, bIdx) =>
      AMC_CHANNELS.map((channel, cIdx) => {
        const count = 420 - bIdx * 48 + (3 - rIdx) * 35 + (cIdx === 0 ? 60 : -20)
        const faceValue = Math.round(count * (3.1 - bIdx * 0.25 + rIdx * 0.18))
        const recoveryRate = Number(Math.max(4.5, 28.5 - bIdx * 4.6 + (cIdx === 0 ? 2.4 : -1.2) - rIdx * 0.8).toFixed(1))
        const expectedRecovery = Math.round(faceValue * (recoveryRate / 100))
        return {
          id: `RET-${rIdx + 1}${bIdx + 1}${cIdx + 1}`,
          region,
          ageBucket,
          channel,
          count,
          faceValue,
          recoveryRate,
          expectedRecovery,
        }
      }),
    ),
  ),
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'bi-dataset-bridge',
    title: 'BI · dataset("q4_orders") 零内联数据桥接',
    badge: 'dataset()',
    description: '60 行宿主机数据集通过 dataset("q4_orders") 注入，LLM 零 JSON 搬运即可完成筛选、透视与分页导出。',
    requiresPacks: ['general', 'bi'],
    code: `const [region, setRegion] = useState("全部")
const allRows = dataset("q4_orders")
const rows = region === "全部" ? allRows : allRows.filter(r => r.region === region)
const totalGmv = rows.reduce((sum, r) => sum + r.gmv, 0)
const totalOrders = rows.reduce((sum, r) => sum + r.orders, 0)
const avgCvr = rows.length > 0 ? rows.reduce((sum, r) => sum + r.convRate, 0) / rows.length : 0

<Stack gap="md">
  <FilterBar
    filters={[
      { key: "region", label: "大区", value: region, options: ["全部", "华东", "华南", "华北", "西南"], onChange: (v) => setRegion(v) }
    ]}
    onReset={() => setRegion("全部")}
  />
  <KpiGrid items={[
    { label: "汇总 GMV", value: totalGmv, format: "currency", delta: \`\${rows.length} 行数据\`, trend: "up" },
    { label: "总订单量", value: totalOrders, format: "raw", delta: "来自宿主机", trend: "flat" },
    { label: "平均转化率", value: avgCvr, format: "percent", delta: "实时重算", trend: "up" }
  ]} />
  <PivotTable
    title="月份 × 渠道透视（源自 dataset）"
    defaultRowDim="month"
    defaultColDim="channel"
    defaultMeasure="gmv"
    defaultAgg="sum"
    dimensions={[
      { key: "month", label: "月份" },
      { key: "region", label: "大区" },
      { key: "channel", label: "渠道" },
      { key: "tier", label: "客群" }
    ]}
    measures={[
      { key: "gmv", label: "GMV", format: "currency" },
      { key: "orders", label: "订单数", format: "raw" }
    ]}
    rows={rows}
  />
  <DataTable
    title="原始订单明细（共 60 行，分页 8 行 / 导出 CSV）"
    pageSize={8}
    exportable
    searchable
    columns={[
      { key: "month", label: "月份", type: "text" },
      { key: "region", label: "大区", type: "text" },
      { key: "channel", label: "渠道", type: "text" },
      { key: "gmv", label: "GMV", type: "currency" },
      { key: "orders", label: "订单量", type: "number" },
      { key: "convRate", label: "转化率", type: "percent" }
    ]}
    rows={rows}
  />
</Stack>`,
  },
  {
    id: 'general-calculator',
    title: 'General · 房贷试算器（Editorial）',
    badge: 'pack-general',
    description: 'SegmentedControl + Slider + 静谧 Metric + BarList 成本结构 + 追问按钮。',
    requiresPacks: ['general'],
    code: `const [mode, setMode] = useState("equal")
const [amount, setAmount] = useState(120)
const [rate, setRate] = useState(3.4)
const [years, setYears] = useState(30)

<Card title="月供与利息试算" subtitle="切换方案或拖动滑块，纯本地即时计算">
  <SegmentedControl
    label="贷款方案"
    value={mode}
    options={[
      { label: "商业贷款", value: "equal" },
      { label: "公积金 2.85%", value: "fund" }
    ]}
    onChange={(v) => setMode(v)}
  />
  <Grid columns={3} gap="md">
    <Slider label="贷款金额" unit="万" value={amount} min={20} max={500} step={10} onChange={(v) => setAmount(v)} />
    <Slider label="商贷利率" unit="%" value={rate} min={2.0} max={6.0} step={0.1} onChange={(v) => setRate(v)} />
    <Slider label="贷款年限" unit="年" value={years} min={5} max={30} step={5} onChange={(v) => setYears(v)} />
  </Grid>
  <Grid columns={3} gap="sm">
    <Metric
      label="预计月供"
      value={\`¥\${Math.round((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)).toLocaleString()}\`}
      delta={mode === "fund" ? "公积金优惠" : "商贷利率"}
      trend={mode === "fund" ? "up" : "flat"}
    />
    <Metric
      label="总利息"
      value={\`¥\${Math.round((((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)) * years * 12 - amount * 10000) / 10000)} 万\`}
    />
    <Metric
      label="本息合计"
      value={\`¥\${Math.round((((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)) * years * 12) / 10000)} 万\`}
    />
  </Grid>
  <BarList
    title="本息占比结构"
    items={[
      { label: "贷款本金", value: amount, displayValue: \`\${amount} 万\`, tone: "info" },
      {
        label: "利息总额",
        value: Math.round((((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)) * years * 12 - amount * 10000) / 10000),
        displayValue: \`\${Math.round((((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)) * years * 12 - amount * 10000) / 10000)} 万\`,
        tone: "warning"
      }
    ]}
  />
  <Stack direction="horizontal" justify="end">
    <Button
      label="比较等额本金方案 →"
      variant="primary"
      size="sm"
      onClick={() => action("dsh.followup", { text: \`请按贷款 \${amount} 万、利率 \${mode === "fund" ? 2.85 : rate}%、\${years} 年对比等额本息与等额本金差异。\` })}
    />
  </Stack>
</Card>`,
  },
  {
    id: 'general-workspace',
    title: 'General · 学习路线与交互工作台',
    badge: 'pack-general',
    description: 'Timeline + Checklist 进度 + Accordion + Quiz 即时判题 + Markdown + LinkCard。',
    requiresPacks: ['general'],
    code: `<Stack gap="md">
  <Quote
    text="好的生成式 UI 像杂志排版一样克制：只有在交互与结构明显优于文字时才登场。"
    author="Editorial Calm"
    source="dsh-intelligent-ui Design Spec"
  />
  <Grid columns={2} gap="md">
    <Card title="三阶段落地路线">
      <Timeline items={[
        { time: "Phase 1", title: "设计规范与视觉重塑", description: "去套娃弱边框、Hover 悬浮控制条、窄栏容器查询。", badge: "已完成", tone: "positive" },
        { time: "Phase 2", title: "通用原语与逃生舱", description: "扩充至 31 个高频原语 + 严格 CSP SandboxHtml。", badge: "已完成", tone: "positive" },
        { time: "Phase 3", title: "BI 交叉筛选与会话追问", description: "打通 dsh followup()、Heatmap、Waterfall 与 dataset()。", badge: "进行中", tone: "info" }
      ]} />
    </Card>
    <Card title="上线前自检清单">
      <Checklist items={[
        { label: "禁用 eval / new Function", checked: true, note: "零代码执行风险 AST 求值器" },
        { label: "SandboxHtml 移除 allow-same-origin", checked: true, note: "严格隔离主站 Cookie 与网络" },
        { label: "验证浅色与深色主题对比度", checked: false, note: "映射到 dsh --dsw-alias-* tokens" },
        { label: "实机对话验证 dsh.followup", checked: false }
      ]} />
    </Card>
  </Grid>
  <Quiz
    question="以下哪个 iframe sandbox 配置最适合渲染模型生成的 HTML 逃生舱？"
    options={[
      { label: "allow-scripts allow-same-origin", value: "a", explanation: "危险：同源脚本可移除 sandbox 属性并读取宿主 Cookie。" },
      { label: "仅 allow-scripts + default-src 'none' CSP", value: "b", explanation: "正确：允许本地交互动画，同时完全隔绝同源状态和外网数据外带。" },
      { label: "allow-scripts allow-top-navigation", value: "c", explanation: "危险：恶意输出可劫持主页面跳转。" }
    ]}
    answer="b"
  />
  <Accordion items={[
    {
      title: "为什么不让模型直接写 className / style？",
      summary: "设计一致性",
      content: "约束在 **强默认值原语** 上可以同时带来：更少的 token、更低的出错率，以及与 DeepSeek Harness 天然一致的排版质感。"
    },
    {
      title: "如何新增一个垂直包（如 pack-devops）？",
      summary: "插件协议",
      content: "实现 ` + '`definePack`' + ` 四位一体契约后，分别通过 ` + '`ctx.intelligentUi.registerPack`' + ` 和 ` + '`ctx.intelligentUiClient.registerPack`' + ` 热注册即可。"
    }
  ]} />
  <CodeDiff
    title="Cordis 4.2 服务注册写法"
    before="ctx.intelligentUi = service\nctx.systemPrompt.section(def)"
    after="ctx.provide('intelligentUi', service)\nconst sp = ctx.get('systemPrompt')\nsp?.section(def)"
  />
  <LinkCard
    title="How we built Intelligent UI in ChatGPT"
    url="https://openai.com/index/how-we-built-intelligent-ui/"
    description="OpenAI 关于服务端增量编译、沙箱运行时与平台原生渲染的工程总结。"
    badge="参考阅读"
  />
</Stack>`,
  },
  {
    id: 'general-sandbox',
    title: 'General · SandboxHtml 交互逃生舱',
    badge: 'escape-hatch',
    description: '在无 allow-same-origin、default-src none 的隔离 iframe 内运行交互式 Canvas 波纹动画。',
    requiresPacks: ['general'],
    code: `<Card title="双波源干涉模拟（Canvas 逃生舱）" subtitle="运行于严格 CSP 隔离 iframe，无网络与主站访问权限">
  <SandboxHtml
    title="Interactive Wave Interference"
    height={260}
    html={\`<div style="display:flex;gap:12px;align-items:center;margin-bottom:8px;font-size:12px">
  <label>频率 <input id="freq" type="range" min="1" max="6" step="0.5" value="2.5"></label>
  <label>间距 <input id="sep" type="range" min="30" max="140" step="5" value="80"></label>
</div>
<canvas id="c" width="560" height="195" style="width:100%;border-radius:8px;background:#0f172a"></canvas>
<script>
const c = document.getElementById('c'), ctx = c.getContext('2d');
const freq = document.getElementById('freq'), sep = document.getElementById('sep');
let t = 0;
function draw(){
  const f = parseFloat(freq.value), d = parseFloat(sep.value);
  ctx.fillStyle = '#0f172a'; ctx.fillRect(0,0,c.width,c.height);
  const cx = c.width/2, cy = c.height/2;
  for(let r=12; r<280; r+=18){
    const alpha = Math.max(0.08, 1 - r/290) * 0.65;
    ctx.strokeStyle = 'rgba(77,107,254,' + alpha + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx - d/2, cy, (r + t*f*10)%280, 0, Math.PI*2); ctx.stroke();
    ctx.strokeStyle = 'rgba(16,185,129,' + alpha + ')';
    ctx.beginPath(); ctx.arc(cx + d/2, cy, (r + t*f*10)%280, 0, Math.PI*2); ctx.stroke();
  }
  t += 0.12; requestAnimationFrame(draw);
}
draw();
</script>\`}
  />
</Card>`,
  },
  {
    id: 'bi-dashboard',
    title: 'BI · 交叉筛选 + 瀑布归因 + 留存热力图',
    badge: 'pack-bi',
    description: '点击柱状图即可交叉筛选 KPI 与 DataTable，含归因瀑布图、留存矩阵和 SQL 下钻。',
    requiresPacks: ['general', 'bi'],
    code: `const [region, setRegion] = useState("全部")

<Stack gap="md">
  <FilterBar
    filters={[
      { key: "region", label: "大区", value: region, options: ["全部", "华东", "华南", "华北", "西南"], onChange: (v) => setRegion(v) }
    ]}
    onReset={() => setRegion("全部")}
  />

  <KpiGrid items={[
    {
      label: region === "全部" ? "全渠道 Q4 GMV" : \`\${region} Q4 GMV\`,
      value: region === "全部" ? 1680000 : region === "华东" ? 640000 : region === "华南" ? 450000 : region === "华北" ? 370000 : 220000,
      format: "currency",
      delta: "+18.4%",
      trend: "up",
      sparkline: [210, 248, 290, 315, 360, 412]
    },
    { label: "付费转化率", value: region === "华东" ? 5.6 : 4.8, format: "percent", delta: "+0.6pt", trend: "up", sparkline: [3.9, 4.1, 4.3, 4.4, 4.6, 4.8] },
    { label: "净留存率 (NRR)", value: 112.4, format: "percent", delta: "+3.2pt", trend: "up", sparkline: [106, 108, 109, 110, 111, 112.4] },
    { label: "客单价 (AOV)", value: 386, format: "currency", delta: "-2.1%", trend: "down", sparkline: [410, 402, 398, 394, 390, 386] }
  ]} />

  <Grid columns={2} gap="md">
    <Chart
      type="bar"
      title="分大区营收（点击柱子交叉筛选）"
      subtitle="再次点击同一柱子恢复全部"
      xKey="name"
      selectedKey={region}
      onSelect={(d) => setRegion(region === d.name ? "全部" : d.name)}
      series={[
        { key: "revenue", label: "实际 (万)" },
        { key: "target", label: "目标 (万)", color: "#10b981" }
      ]}
      data={[
        { name: "华东", revenue: 640, target: 580 },
        { name: "华南", revenue: 450, target: 420 },
        { name: "华北", revenue: 370, target: 400 },
        { name: "西南", revenue: 220, target: 200 }
      ]}
    />

    <WaterfallChart
      title="Q3 → Q4 营收增长归因 (万)"
      subtitle="拆解正向拉动与流失拖累"
      format="number"
      items={[
        { label: "Q3 基线", value: 1420, type: "start" },
        { label: "新客拉动", value: 280, type: "delta" },
        { label: "老客增购", value: 140, type: "delta" },
        { label: "流失拖累", value: -95, type: "delta" },
        { label: "折扣让利", value: -65, type: "delta" },
        { label: "Q4 合计", value: 1680, type: "total" }
      ]}
    />
  </Grid>

  <Heatmap
    title="月度队列留存矩阵 (Cohort Retention)"
    subtitle="颜色越深留存越高，悬停查看精准值"
    xLabels={["M0", "M1", "M2", "M3", "M4"]}
    yLabels={["2026-08", "2026-09", "2026-10", "2026-11"]}
    format="percent"
    values={[
      [100, 62.4, 51.8, 46.2, 43.1],
      [100, 64.1, 53.5, 48.0, null],
      [100, 67.2, 56.4, null, null],
      [100, 69.8, null, null, null]
    ]}
  />

  <DataTable
    title="大区经营明细"
    pageSize={5}
    columns={[
      { key: "region", label: "大区", type: "text" },
      { key: "tier", label: "梯队", type: "badge" },
      { key: "gmv", label: "GMV", type: "currency" },
      { key: "orders", label: "订单数", type: "number" },
      { key: "conv", label: "转化率", type: "percent" }
    ]}
    rows={[
      { region: "华东", tier: "核心", gmv: 640000, orders: 1620, conv: 5.6 },
      { region: "华南", tier: "成长", gmv: 450000, orders: 1180, conv: 4.9 },
      { region: "华北", tier: "重点", gmv: 370000, orders: 960, conv: 4.2 },
      { region: "西南", tier: "培育", gmv: 220000, orders: 590, conv: 3.8 }
    ].filter(r => region === "全部" || r.region === region)}
  />

  <SqlBlock
    title="Q4 分大区营收汇总"
    rowCount={4}
    latencyMs={38}
    sql="SELECT region, SUM(gmv) AS gmv, COUNT(DISTINCT order_id) AS orders, ROUND(AVG(converted) * 100, 1) AS conv FROM dwd_orders WHERE quarter = '2026Q4' GROUP BY region ORDER BY gmv DESC;"
  />
</Stack>`,
  },
  {
    id: 'bi-deep-analytics',
    title: 'BI · 深度归因与透视看板',
    badge: 'pack-bi 0.3',
    description: 'InsightCard + MetricTree + 双轴 Combo / Scatter 象限图 + BulletChart + PivotTable + CohortTable + SankeyChart。',
    requiresPacks: ['general', 'bi'],
    code: `<Stack gap="md">
  <InsightCard
    severity="warning"
    title="华南转化率连续两周低于目标"
    summary="整体 GMV 环比增长 14.2%，但华南付费转化率回落 0.8pt，拖累新增贡献；建议优先排查信息流落地页跳出率。"
    metricDelta="-0.8pt"
    drivers={[
      { label: "华南信息流落地页跳出率上升", impact: "-0.5pt", direction: "down" },
      { label: "华东老客复购客单价提升", impact: "+¥36", direction: "up" },
      { label: "搜索自然流量占比保持稳定", impact: "0.0pt", direction: "flat" }
    ]}
    drilldownPrompt="请按渠道与设备拆解华南新客落地页近两周跳出率变化"
  />

  <MetricTree
    title="Q4 GMV 核心驱动拆解（杜邦树）"
    root={{
      id: "gmv", label: "总 GMV", value: 1680000, format: "currency", delta: "+18.4%", trend: "up", operator: "=",
      children: [
        {
          id: "uv", label: "访客数 UV", value: 92000, format: "compact", delta: "+12.1%", trend: "up", share: 100,
          children: [
            { id: "uv_org", label: "自然流量", value: 54000, format: "compact", delta: "+8.5%", trend: "up", share: 59 },
            { id: "uv_paid", label: "信息流投放", value: 38000, format: "compact", delta: "+17.6%", trend: "up", share: 41 }
          ]
        },
        { id: "cvr", label: "付费转化率", value: 4.8, format: "percent", delta: "-0.3pt", trend: "down", operator: "×" },
        { id: "aov", label: "客单价 AOV", value: 380, format: "currency", delta: "+5.9%", trend: "up", operator: "×" }
      ]
    }}
  />

  <Grid columns={2} gap="md">
    <Chart
      type="combo"
      title="月度 GMV 与转化率双轴对比"
      subtitle="含目标转化率基准线"
      xKey="month"
      referenceLine={{ value: 4.5, label: "目标 4.5%", axis: "right" }}
      series={[
        { key: "gmv", label: "GMV(万)", chartType: "bar", yAxis: "left" },
        { key: "cvr", label: "转化率(%)", chartType: "line", yAxis: "right" }
      ]}
      data={[
        { month: "9月", gmv: 340, cvr: 4.4 },
        { month: "10月", gmv: 410, cvr: 4.7 },
        { month: "11月", gmv: 495, cvr: 5.2 },
        { month: "12月", gmv: 435, cvr: 4.1 }
      ]}
    />

    <Chart
      type="scatter"
      title="渠道 CAC vs LTV 四象限气泡图"
      subtitle="气泡大小代表月活规模"
      xKey="cac"
      yKey="ltv"
      sizeKey="users"
      quadrantLabels={{
        topLeft: "黄金放量区",
        topRight: "高投入高回报",
        bottomLeft: "低效观察区",
        bottomRight: "亟待止损区"
      }}
      data={[
        { name: "搜索自然", cac: 65, ltv: 920, users: 18000 },
        { name: "老客裂变", cac: 48, ltv: 840, users: 11000 },
        { name: "视频号", cac: 145, ltv: 780, users: 14500 },
        { name: "信息流", cac: 210, ltv: 460, users: 16200 },
        { name: "地推合作", cac: 180, ltv: 380, users: 6400 }
      ]}
    />
  </Grid>

  <BulletChart
    title="Q4 OKR 核心目标达成度"
    subtitle="灰色底带表示及格 / 良好 / 优秀区间"
    items={[
      { label: "年度营收", subtitle: "目标 ¥160万", actual: 1680000, target: 1600000, format: "currency" },
      { label: "付费转化率", subtitle: "目标 5.0%", actual: 4.8, target: 5.0, max: 7, format: "percent" },
      { label: "新客复购率", subtitle: "目标 35%", actual: 26.5, target: 35, max: 50, format: "percent" }
    ]}
  />

  <PivotTable
    title="大区 × 渠道多维透视分析"
    defaultRowDim="region"
    defaultColDim="channel"
    defaultMeasure="gmv"
    defaultAgg="sum"
    dimensions={[
      { key: "region", label: "大区" },
      { key: "channel", label: "渠道" },
      { key: "tier", label: "客群" }
    ]}
    measures={[
      { key: "gmv", label: "GMV", format: "currency" },
      { key: "orders", label: "订单数", format: "raw" }
    ]}
    rows={[
      { region: "华东", channel: "自然流量", tier: "企业", gmv: 280000, orders: 620 },
      { region: "华东", channel: "信息流", tier: "个人", gmv: 190000, orders: 510 },
      { region: "华南", channel: "自然流量", tier: "企业", gmv: 210000, orders: 490 },
      { region: "华南", channel: "信息流", tier: "个人", gmv: 130000, orders: 380 },
      { region: "华北", channel: "自然流量", tier: "企业", gmv: 170000, orders: 410 },
      { region: "华北", channel: "信息流", tier: "个人", gmv: 110000, orders: 300 }
    ]}
  />

  <CohortTable
    title="月度注册用户留存队列"
    subtitle="底部自动计算样本加权平均留存"
    periods={["M0", "M1", "M2", "M3", "M4"]}
    cohorts={[
      { label: "2026-08", size: 4200, values: [100, 62.4, 51.8, 46.2, 43.1] },
      { label: "2026-09", size: 5100, values: [100, 64.1, 53.5, 48.0, null] },
      { label: "2026-10", size: 6400, values: [100, 67.2, 56.4, null, null] },
      { label: "2026-11", size: 7300, values: [100, 69.8, null, null, null] }
    ]}
  />

  <SankeyChart
    title="流量归因与付费转化流向"
    subtitle="悬停高亮对应路径"
    height={250}
    nodes={[
      { id: "org", label: "自然搜索", stage: 0 },
      { id: "paid", label: "信息流", stage: 0 },
      { id: "lp", label: "产品落地页", stage: 1 },
      { id: "trial", label: "试用注册", stage: 1 },
      { id: "pay", label: "正式付费", stage: 2 },
      { id: "churn", label: "流失退出", stage: 2 }
    ]}
    links={[
      { source: "org", target: "lp", value: 420 },
      { source: "org", target: "trial", value: 180 },
      { source: "paid", target: "lp", value: 310 },
      { source: "paid", target: "trial", value: 90 },
      { source: "lp", target: "pay", value: 240 },
      { source: "lp", target: "churn", value: 490 },
      { source: "trial", target: "pay", value: 170 },
      { source: "trial", target: "churn", value: 100 }
    ]}
  />
</Stack>`,
  },
  {
    id: 'devops-war-room',
    title: 'DevTools & Ops · 故障作战室',
    badge: 'pack-devops',
    description: 'ServiceTopology + TraceWaterfall + MetricTimeSeries + SloCard + LogViewer + ApiInspector + FileTree + SchemaErd + Runbook。',
    requiresPacks: ['general', 'devops'],
    code: `<Stack gap="md">
  <SloCard items={[
    { name: "Checkout API 可用性", service: "checkout-svc", target: 99.9, current: 99.42, window: "30d", burnRate: 5.8, status: "breached" },
    { name: "Payment P99 < 400ms", service: "payment-svc", target: 99.5, current: 99.18, window: "30d", burnRate: 2.3, status: "warning" },
    { name: "Inventory 读取可用性", service: "inventory-svc", target: 99.95, current: 99.97, window: "30d", burnRate: 0.4, status: "healthy" }
  ]} />

  <MetricTimeSeries
    title="Checkout P99 延迟（部署回归监控）"
    unit="ms"
    xKey="t"
    series={[
      { key: "p99", label: "P99" },
      { key: "p50", label: "P50" }
    ]}
    thresholds={[{ value: 400, label: "SLO 阈值 400ms", tone: "danger" }]}
    annotations={[{ x: "14:10", label: "deploy v2.8.1", tone: "warning" }]}
    data={[
      { t: "14:00", p99: 185, p50: 62 },
      { t: "14:05", p99: 196, p50: 65 },
      { t: "14:10", p99: 210, p50: 71 },
      { t: "14:15", p99: 680, p50: 194 },
      { t: "14:20", p99: 745, p50: 218 },
      { t: "14:25", p99: 712, p50: 205 }
    ]}
  />

  <ServiceTopology
    title="Checkout 服务依赖拓扑"
    nodes={[
      { id: "gw", label: "api-gateway", kind: "gateway", status: "healthy", metrics: { rps: "4.2k", p99: "240ms" } },
      { id: "chk", label: "checkout-svc", kind: "service", status: "degraded", metrics: { rps: "1.1k", p99: "745ms", errorRate: "4.8%" } },
      { id: "inv", label: "inventory-svc", kind: "service", status: "down", metrics: { rps: "980", p99: "1.9s", errorRate: "12.4%" } },
      { id: "db", label: "orders-pg", kind: "db", status: "healthy", metrics: { conn: "88/100" } }
    ]}
    edges={[
      { from: "gw", to: "chk", label: "gRPC", status: "degraded" },
      { from: "chk", to: "inv", label: "lock_sku", status: "down" },
      { from: "chk", to: "db", label: "SQL", status: "healthy" }
    ]}
  />

  <TraceWaterfall
    title="慢链路 Trace tr-9f3a"
    spans={[
      { id: "1", name: "POST /v2/orders", service: "api-gateway", startMs: 0, durationMs: 2014, status: "error", depth: 0 },
      { id: "2", name: "create_order", service: "checkout-svc", startMs: 18, durationMs: 1978, status: "error", depth: 1 },
      { id: "3", name: "lock_inventory", service: "inventory-svc", startMs: 42, durationMs: 1920, status: "error", depth: 2, detail: "Deadlock wait timeout on sku_locks" },
      { id: "4", name: "emit_event", service: "checkout-svc", startMs: 1968, durationMs: 22, status: "ok", depth: 2 }
    ]}
  />

  <ApiInspector
    method="POST"
    url="https://api.example.com/v2/orders"
    status={504}
    latencyMs={2014}
    requestHeaders={{ "content-type": "application/json", "x-trace-id": "tr-9f3a" }}
    requestBody={{ sku: "PRO-ANNUAL", qty: 1, region: "ap-east-1" }}
    responseBody={{ error: "upstream_timeout", traceId: "tr-9f3a", retryable: true }}
  />

  <LogViewer
    title="inventory-svc 错误日志"
    defaultLevel="ERROR"
    entries={[
      { timestamp: "14:15:03.112", level: "error", service: "inventory-svc", message: "Lock wait timeout exceeded; try restarting transaction", stack: "at LockManager.acquire (src/lock.ts:88)\\nat OrderHandler.post (src/orders.ts:41)" },
      { timestamp: "14:15:04.008", level: "warn", service: "checkout-svc", message: "Retry attempt 2/3 for inventory-svc lock_sku" },
      { timestamp: "14:15:05.320", level: "info", service: "api-gateway", message: "Circuit breaker half-open for checkout-svc" }
    ]}
  />

  <Grid columns={2} gap="md">
    <FileTree
      title="相关 PR 变更文件 (#1482)"
      rootLabel="services/"
      nodes={[
        {
          path: "services/inventory",
          name: "inventory",
          kind: "dir",
          children: [
            { path: "services/inventory/src/lock.ts", name: "lock.ts", kind: "file", status: "modified", additions: 42, deletions: 18, note: "引入批量行锁逻辑" },
            { path: "services/inventory/src/orders.ts", name: "orders.ts", kind: "file", status: "warning", additions: 12, deletions: 3, note: "事务未按 SKU ID 排序" }
          ]
        },
        { path: "services/checkout/deploy.yaml", name: "deploy.yaml", kind: "file", status: "modified", additions: 4, deletions: 4 }
      ]}
    />

    <SchemaErd
      title="库存锁核心表关系"
      tables={[
        {
          name: "orders",
          description: "订单主表",
          columns: [
            { name: "id", type: "uuid", pk: true },
            { name: "sku_id", type: "uuid", fk: "skus.id" },
            { name: "status", type: "varchar(24)" }
          ]
        },
        {
          name: "skus",
          description: "商品库存",
          columns: [
            { name: "id", type: "uuid", pk: true },
            { name: "available", type: "int" }
          ]
        },
        {
          name: "sku_locks",
          description: "行级锁流水",
          columns: [
            { name: "id", type: "bigserial", pk: true },
            { name: "order_id", type: "uuid", fk: "orders.id" },
            { name: "sku_id", type: "uuid", fk: "skus.id" }
          ]
        }
      ]}
    />
  </Grid>

  <Runbook
    title="Checkout P99 延迟飙升应急处置"
    severity="sev1"
    incidentId="INC-2048"
    steps={[
      { id: "s1", title: "回滚 checkout-svc 至 v2.8.0", command: "kubectl rollout undo deploy/checkout-svc -n prod", dangerous: true, detail: "执行前需值班负责人审批确认。" },
      { id: "s2", title: "清理卡死超过 30s 的锁会话", command: "psql -c \\"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE wait_event_type='Lock';\\"", dangerous: true },
      { id: "s3", title: "观测 5 分钟确认 P99 回落至 400ms 以下", detail: "关注 MetricTimeSeries 与 SLO 燃烧率恢复情况。" }
    ]}
  />
</Stack>`,
  },
  {
    id: 'amc-distressed-workbench',
    title: 'AMC · 不良资产处置工作台',
    badge: 'pack-amc',
    description: '对公单户穿透 + 个贷批量 dataset("amc_retail_pool") 兼容，涵盖全部 9 个 pack-amc 原语。',
    requiresPacks: ['general', 'amc'],
    code: `const [retailRegion, setRetailRegion] = useState("全部")
const allRetail = dataset("amc_retail_pool")
const retailRows = retailRegion === "全部" ? allRetail : allRetail.filter(r => r.region === retailRegion)

<Stack gap="md">
  <IcMemoHeader
    projectCode="AMC-2026-SH08"
    title="华东制造对公不良债权包投决摘要"
    category="mixed"
    stage="ic_review"
    unit="万元"
    principal={12000}
    interest={2800}
    acquisitionPrice={4440}
    discountRate={30}
    irrBase={19.4}
    irrDownside={9.2}
    irrUpside={26.8}
    moic={1.48}
    dataAsOf="2026-12-20"
    source="尽调底稿（模拟示例）"
  />

  <DebtCollateralGraph
    title="核心债权—担保—查封穿透图谱"
    subtitle="点击节点查看详情并触发 amc.inspect_asset 只读穿透排查"
    unit="万元"
    nodes={[
      { id: "cr", label: "某地方 AMC", kind: "creditor", amount: 14800, status: "normal" },
      { id: "db1", label: "恒达精密机电", kind: "debtor", amount: 8600, status: "insolvent", meta: "破产重整受理" },
      { id: "db2", label: "远景商业地产", kind: "debtor", amount: 6200, status: "waiting", meta: "执行评估中" },
      { id: "gt1", label: "实控人王某", kind: "guarantor", status: "defective", meta: "名下资产轮候" },
      { id: "col1", label: "松江工业厂房", kind: "collateral", netValue: 5200, status: "seized", meta: "一押一封" },
      { id: "col2", label: "苏州商业裙楼", kind: "collateral", netValue: 1950, status: "waiting", meta: "二押轮候" },
      { id: "ct", label: "上海一中院", kind: "court", status: "normal", meta: "(2026)沪01执1042号" }
    ]}
    edges={[
      { source: "cr", target: "db1", relation: "主债权", netValue: 8600 },
      { source: "cr", target: "db2", relation: "主债权", netValue: 6200 },
      { source: "gt1", target: "db1", guaranteeType: "连带责任保证", risk: true },
      { source: "db1", target: "col1", seizureOrder: "一封", netValue: 5200 },
      { source: "db2", target: "col2", seizureOrder: "轮候二封", netValue: 1950, risk: true },
      { source: "col1", target: "ct", relation: "司法处置" }
    ]}
  />

  <AssetPoolTranche
    title="对公单户资产台账与 IRR 试算"
    mode="corporate"
    unit="万元"
    defaultDiscountRate={30}
    defaultHorizonMonths={24}
    defaultCostRate={8}
    rows={[
      { id: "c1", debtor: "恒达精密机电", collateralType: "工业厂房一押", faceValue: 8600, appraisedValue: 9200, judicialStage: "一拍准备", expectedRecovery: 5200 },
      { id: "c2", debtor: "远景商业地产", collateralType: "商业裙楼二押", faceValue: 6200, appraisedValue: 4800, judicialStage: "执行评估", expectedRecovery: 1950 }
    ]}
    dataAsOf="2026-12-20"
  />

  <FilterBar
    filters={[
      { key: "region", label: "个贷大区", value: retailRegion, options: ["全部", "广东", "浙江", "江苏", "山东"], onChange: (v) => setRetailRegion(v) }
    ]}
    onReset={() => setRetailRegion("全部")}
  />

  <AssetPoolTranche
    title="个贷批量兼容台账（源自 dataset: amc_retail_pool，共 40 批次）"
    mode="retail"
    unit="万元"
    defaultDiscountRate={12}
    defaultHorizonMonths={18}
    defaultCostRate={15}
    rows={retailRows}
    dataAsOf="2026-12-20"
  />

  <RecoveryWaterfall
    title="司法处置清收分配瀑布（优先级顺位）"
    subtitle="模拟变现总额扣除税费、法定优先权与抵押顺位后的受偿分布"
    unit="万元"
    grossProceeds={7150}
    investmentCost={4440}
    ordinaryClaimTotal={1200}
    deductions={[
      { label: "税费评估拍卖", amount: 520, category: "tax_fee" },
      { label: "工程款优先权", amount: 450, category: "statutory", claimAmount: 450 },
      { label: "一顺位抵押", amount: 4800, category: "senior_lien", claimAmount: 5500 },
      { label: "二顺位抵押", amount: 900, category: "junior_lien", claimAmount: 1800 }
    ]}
  />

  <CollateralValuationCard
    title="核心抵押物四口径估值与瑕疵提示"
    unit="万元"
    items={[
      {
        id: "col-01",
        name: "松江经开区工业厂房",
        collateralType: "industrial",
        location: "上海市松江区",
        area: "14,200 ㎡",
        seizureOrder: "一押一封",
        claimAmount: 8600,
        marketValue: 9200,
        firstAuctionPrice: 7360,
        secondAuctionPrice: 5888,
        quickSalePrice: 5200,
        priorLiens: 450,
        defects: ["带租约至2027-06", "局部违建待核验"],
        valuationOrg: "戴德梁行（模拟）",
        dataAsOf: "2026-12-10"
      },
      {
        id: "col-02",
        name: "苏州工业园区商业裙楼",
        collateralType: "commercial",
        location: "苏州市吴中区",
        area: "5,600 ㎡",
        seizureOrder: "二押轮候",
        claimAmount: 6200,
        marketValue: 6400,
        firstAuctionPrice: 5120,
        secondAuctionPrice: 4096,
        quickSalePrice: 3600,
        priorLiens: 2400,
        defects: ["存在前手一押 2,400 万", "空置率偏高"],
        valuationOrg: "中估协机构（模拟）",
        dataAsOf: "2026-12-08"
      }
    ]}
    dataAsOf="2026-12-20"
    source="第三方评估报告（模拟示例）"
  />

  <RestructuringCompare
    title="债务重组与司法清收方案 NPV 对比"
    unit="万元"
    totalFaceValue={14800}
    defaultDiscountRate={8}
    scenarios={[
      { id: "s1", name: "现金折价和解", strategy: "一次性打折清偿", upfrontCash: 4800, netRecovery: 5200, horizonMonths: 6, certainty: "high", keyTerms: ["6个月内结案", "免除全部罚息"] },
      { id: "s2", name: "展期+部分以物抵债", strategy: "保留厂房经营现金流", upfrontCash: 1500, netRecovery: 6400, horizonMonths: 24, certainty: "medium", keyTerms: ["首付1500万", "剩余分期兑付"] },
      { id: "s3", name: "全流程司法拍卖", strategy: "一拍二拍变卖退出", upfrontCash: 0, netRecovery: 5900, horizonMonths: 30, certainty: "low", keyTerms: ["周期不确定", "税费损耗偏高"] }
    ]}
  />

  <JudicialTimeline
    title="恒达机电执行案件司法进度与时效预警"
    caseNo="(2026)沪01执1042号"
    court="上海一中院"
    currentStage="司法评估"
    totalElapsedDays={265}
    statuteDaysLeft={42}
    seizureRenewalDaysLeft={19}
    deadlines={[
      { label: "松江厂房续封截止", date: "2027-01-13", daysLeft: 19, kind: "seizure" },
      { label: "保证期间主张截止", date: "2027-02-05", daysLeft: 42, kind: "guarantee" }
    ]}
    stages={[
      { id: "j1", label: "立案执行", status: "completed", actualDate: "2026-04-02", elapsedDays: 14, owner: "法务A" },
      { id: "j2", label: "财产保全查封", status: "completed", actualDate: "2026-04-28", elapsedDays: 26, owner: "法务A" },
      { id: "j3", label: "司法评估", status: "delayed", plannedDate: "2026-10-15", overdueDays: 66, owner: "保全部B", note: "承租人提出腾退异议" },
      { id: "j4", label: "一拍公告", status: "pending", plannedDate: "2027-02-20", owner: "保全部B" },
      { id: "j5", label: "案款分配结案", status: "pending", plannedDate: "2027-06-30", owner: "财务C" }
    ]}
  />

  <RecoveryCashflowMatrix
    title="清收回现计划 vs 实际偏差矩阵"
    unit="万元"
    periods={["2026Q1", "2026Q2", "2026Q3", "2026Q4"]}
    defaultMode="variance"
    rows={[
      { id: "m1", label: "对公协议和解", channel: "和解", planned: [420, 680, 750, 900], actual: [450, 620, 810, 860] },
      { id: "m2", label: "法拍变现回款", channel: "法诉", planned: [120, 350, 600, 820], actual: [90, 280, 540, 790] },
      { id: "m3", label: "个贷电催批次", channel: "电催", planned: [180, 210, 190, 160], actual: [195, 202, 185, 175] },
      { id: "m4", label: "个贷委外清收", channel: "委外", planned: [110, 130, 120, 100], actual: [95, 118, 122, 92] }
    ]}
    channels={[
      { channel: "和解", planned: 2750, actual: 2740, sharePct: 43 },
      { channel: "法诉", planned: 1890, actual: 1700, sharePct: 27 },
      { channel: "电催", planned: 740, actual: 757, sharePct: 12 },
      { channel: "委外", planned: 460, actual: 427, sharePct: 7 }
    ]}
  />

  <RiskAlertMatrix
    title="投后与法律风险预警矩阵"
    unit="万元"
    projectCode="AMC-2026-SH08"
    defaultSeverity="ALL"
    items={[
      { id: "rk1", title: "松江厂房首封 19 日后到期需紧急续封", severity: "critical", category: "查封续封", exposure: 5200, daysLeft: 19, dueDate: "2027-01-13", owner: "法务A", mitigation: "本周提交续封申请书", status: "open" },
      { id: "rk2", title: "实控人保证期间临近届满", severity: "high", category: "保证脱保", exposure: 2800, daysLeft: 42, dueDate: "2027-02-05", owner: "法务A", mitigation: "邮寄书面催收函留证", status: "mitigating" },
      { id: "rk3", title: "苏州商业裙楼空置率上升影响二拍折价", severity: "medium", category: "抵押物贬值", exposure: 1950, daysLeft: 90, owner: "资管B", mitigation: "申请重估并评估招商方案", status: "open" }
    ]}
  />
</Stack>`,
  },
  {
    id: 'finance-valuation-desk',
    title: 'Finance · 金融投研与估值工作台',
    badge: 'pack-finance',
    description: '涵盖全部 9 个 pack-finance 原语：K 线、估值分位带、DCF 敏感性、财务三表、现金流 IRR/NPV、组合配置、有效前沿、宏观日历与合规声明。',
    requiresPacks: ['general', 'finance'],
    code: `<Stack gap="md">
  <CandlestickChart
    symbol="600519.SH"
    title="模拟蓝筹标的日 K 线与成交量"
    currency="CNY"
    colorScheme="cn"
    mas={[5, 10]}
    showVolume
    annotations={[{ date: "12-12", label: "回购公告", tone: "positive" }]}
    data={[
      { date: "12-01", open: 1480, high: 1502, low: 1472, close: 1495, volume: 32000 },
      { date: "12-02", open: 1495, high: 1510, low: 1488, close: 1490, volume: 28400 },
      { date: "12-03", open: 1492, high: 1504, low: 1475, close: 1481, volume: 29500 },
      { date: "12-04", open: 1480, high: 1498, low: 1468, close: 1492, volume: 31100 },
      { date: "12-05", open: 1493, high: 1525, low: 1490, close: 1518, volume: 41800 },
      { date: "12-08", open: 1516, high: 1532, low: 1508, close: 1526, volume: 36900 },
      { date: "12-09", open: 1528, high: 1540, low: 1515, close: 1519, volume: 33200 },
      { date: "12-10", open: 1518, high: 1529, low: 1502, close: 1508, volume: 29800 },
      { date: "12-11", open: 1509, high: 1522, low: 1499, close: 1517, volume: 27600 },
      { date: "12-12", open: 1520, high: 1558, low: 1518, close: 1550, volume: 52400 },
      { date: "12-15", open: 1552, high: 1564, low: 1538, close: 1546, volume: 38200 },
      { date: "12-16", open: 1545, high: 1570, low: 1541, close: 1565, volume: 44100 }
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />

  <Grid columns={2} gap="md">
    <ValuationBand
      title="近 5 年 PE_TTM 估值分位带"
      metric="PE_TTM"
      currentValue={21.4}
      percentile={28}
      bands={{ p10: 18.2, p30: 21.8, p50: 25.4, p70: 29.6, p90: 34.5 }}
      history={[
        { date: "2022Q1", value: 33.2 },
        { date: "2022Q4", value: 26.8 },
        { date: "2023Q3", value: 24.1 },
        { date: "2024Q2", value: 20.5 },
        { date: "2025Q1", value: 23.0 },
        { date: "2026Q1", value: 19.6 },
        { date: "2026Q4", value: 21.4 }
      ]}
      dataAsOf="2026-12-24"
      source="模拟示例"
    />

    <SensitivityMatrix
      title="DCF 每股内在价值敏感性"
      rowAxis={{ label: "WACC", unit: "%", values: [7.5, 8.5, 9.5] }}
      colAxis={{ label: "永续增长 g", unit: "%", values: [2.0, 2.5, 3.0] }}
      currentPrice={142}
      baseline={{ rowIndex: 1, colIndex: 1 }}
      format="price"
      decimals={1}
      currency="CNY"
      values={[
        [168.4, 181.2, 196.8],
        [140.5, 149.2, 159.4],
        [119.8, 125.9, 132.8]
      ]}
      dataAsOf="2026-12-24"
      source="模拟示例"
    />
  </Grid>

  <FinancialStatement
    title="合并利润表摘要（模拟财报）"
    statementType="income"
    unit="亿元"
    currency="CNY"
    periods={["2024A", "2025A", "2026E"]}
    revenueRowId="rev"
    defaultMode="absolute"
    negativeStyle="paren"
    rows={[
      { id: "rev", label: "营业总收入", level: 0, style: "subtotal", values: [1480, 1690, 1895], yoy: [15.2, 14.2, 12.1] },
      { id: "cogs", label: "营业成本", level: 1, style: "normal", values: [-215, -242, -268], yoy: [11.0, 12.6, 10.7] },
      { id: "gp", label: "毛利", level: 0, style: "subtotal", values: [1265, 1448, 1627], yoy: [15.9, 14.5, 12.4] },
      { id: "sga", label: "销售与管理费用", level: 1, style: "normal", values: [-188, -205, -220], yoy: [8.4, 9.0, 7.3] },
      { id: "ni", label: "归母净利润", level: 0, style: "total", values: [745, 862, 978], yoy: [16.5, 15.7, 13.5] }
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />

  <CashflowSchedule
    title="未来 5 年自由现金流折现模型 (百万元)"
    currency="CNY"
    discountRate={8.5}
    initialOutflow={1200}
    viewMode="both"
    periods={[
      { label: "Y1", inflow: 290, outflow: 0 },
      { label: "Y2", inflow: 340, outflow: 0 },
      { label: "Y3", inflow: 410, outflow: 0 },
      { label: "Y4", inflow: 480, outflow: 0 },
      { label: "Y5", inflow: 560, outflow: 0 }
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />

  <Grid columns={2} gap="md">
    <PortfolioAllocator
      title="核心-卫星资产配置调仓器"
      totalAmount={500000}
      currency="CNY"
      riskFreeRate={2.0}
      avgCorrelation={0.2}
      assets={[
        { id: "eq_cn", name: "A股宽基 ETF", currentWeight: 45, targetWeight: 40, expectedReturn: 9.5, volatility: 18.0 },
        { id: "bond", name: "利率债指数", currentWeight: 35, targetWeight: 40, expectedReturn: 3.2, volatility: 3.5 },
        { id: "gold", name: "黄金 ETF", currentWeight: 12, targetWeight: 12, expectedReturn: 5.0, volatility: 12.0 },
        { id: "cash", name: "货币基金", currentWeight: 8, targetWeight: 8, expectedReturn: 2.0, volatility: 0.5 }
      ]}
      dataAsOf="2026-12-24"
      source="模拟示例"
    />

    <RiskReturnPlot
      title="大类资产收益-波动率与有效前沿"
      riskFreeRate={2.0}
      points={[
        { id: "CSI300", label: "沪深300", volatility: 18.2, returnRate: 9.4, size: 140, group: "权益" },
        { id: "BOND10Y", label: "10Y 国债", volatility: 3.6, returnRate: 3.2, size: 110, group: "固收" },
        { id: "GOLD", label: "黄金", volatility: 12.4, returnRate: 5.2, size: 90, group: "商品" },
        { id: "CORE_PORT", label: "当前组合", volatility: 9.8, returnRate: 6.8, size: 160, group: "组合", highlight: true }
      ]}
      frontier={[
        { volatility: 3.5, returnRate: 3.1 },
        { volatility: 6.5, returnRate: 5.4 },
        { volatility: 10.0, returnRate: 7.3 },
        { volatility: 14.5, returnRate: 8.8 },
        { volatility: 18.5, returnRate: 9.5 }
      ]}
      dataAsOf="2026-12-24"
      source="模拟示例"
    />
  </Grid>

  <MacroCalendar
    title="近期宏观与财报事件日历"
    timezone="Asia/Shanghai"
    defaultImportance="all"
    events={[
      { id: "e1", date: "2026-12-26", time: "09:30", region: "CN", category: "macro", title: "中国官方制造业 PMI", importance: "high", previous: "50.1", consensus: "50.4", actual: "50.6", surprise: "beat" },
      { id: "e2", date: "2026-12-28", time: "21:30", region: "US", category: "macro", title: "美国核心 PCE 物价同比", importance: "high", previous: "2.8%", consensus: "2.7%", actual: "2.8%", surprise: "miss" },
      { id: "e3", date: "2026-12-30", time: "16:00", region: "CN", category: "earnings", title: "重点消费龙头业绩预告", importance: "medium", previous: "+12%", consensus: "+14%" }
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />

  <ComplianceDisclaimer
    modelName="DCF-Core-2026Q4"
    dataAsOf="2026-12-24"
    source="模拟示例"
    delayed={false}
  />
</Stack>`,
  },
  {
    id: 'product-planning-hub',
    title: 'Product · 产品规划与发布评审',
    badge: 'pack-product',
    description: '涵盖全部 8 个 pack-product 原语：OKR 树、甘特图、RICE 优先级四象限、加权决策矩阵、WIP 看板、用户旅程、发布门禁与 RACI。',
    requiresPacks: ['general', 'product'],
    code: `<Stack gap="md">
  <OkrTree
    title="2026 Q4 平台增长与稳定 OKR"
    cycle="2026 Q4"
    nodes={[
      {
        id: "o1",
        type: "objective",
        title: "提升企业客户自助开通率与交付效率",
        owner: "Maya",
        progress: 68,
        confidence: "medium",
        children: [
          { id: "kr1", type: "kr", title: "SSO 自助配置完成率达到 85%", owner: "Leo", progress: 82, weight: 50, confidence: "high", current: "70%", target: "85%" },
          { id: "kr2", type: "kr", title: "首次报表创建耗时降至 5 分钟以内", owner: "Lin", progress: 54, weight: 50, confidence: "medium", current: "7.8m", target: "5.0m" }
        ]
      }
    ]}
  />

  <GanttChart
    title="v2.4 发布关键路径甘特图"
    today="2026-10-18"
    scale="month"
    tasks={[
      { id: "prd", label: "PRD 评审冻结", group: "规划", owner: "Maya", start: "2026-10-01", end: "2026-10-10", progress: 100, status: "done" },
      { id: "sso", label: "SSO 企业单点登录", group: "研发", owner: "Leo", start: "2026-10-10", end: "2026-11-05", progress: 60, dependsOn: ["prd"], status: "active" },
      { id: "audit", label: "安全审计与压测", group: "质量", owner: "Chen", start: "2026-11-02", end: "2026-11-16", progress: 15, dependsOn: ["sso"], status: "at_risk" },
      { id: "ga", label: "v2.4 正式 GA", group: "发布", start: "2026-11-22", end: "2026-11-22", milestone: true, dependsOn: ["audit"] }
    ]}
  />

  <PriorityMatrix
    title="Backlog RICE 优先级四象限"
    xAxis={{ label: "投入人周", min: 0, max: 10 }}
    yAxis={{ label: "业务价值", min: 0, max: 10 }}
    quadrantLabels={["高价值速赢", "战略重点", "观察区", "暂缓"]}
    items={[
      { id: "i1", label: "SSO 自助配置", x: 3, y: 9, size: 130, horizon: "now", tag: "企业", reach: 850, impact: 3, confidence: 90, effort: 2 },
      { id: "i2", label: "自定义透视模板", x: 7, y: 8, size: 110, horizon: "next", tag: "BI", reach: 520, impact: 2, confidence: 80, effort: 5 },
      { id: "i3", label: "审计日志导出", x: 2.5, y: 6.5, size: 80, horizon: "now", tag: "合规", reach: 300, impact: 2, confidence: 95, effort: 1.5 },
      { id: "i4", label: "主题市场", x: 8, y: 3.5, size: 70, horizon: "later", tag: "体验", reach: 200, impact: 1, confidence: 60, effort: 6 }
    ]}
  />

  <DecisionMatrix
    title="全文检索引擎选型（可拖动权重）"
    maxScore={10}
    showWeights
    criteria={[
      { id: "cost", label: "运维成本", weight: 35, description: "人力与云资源开销" },
      { id: "perf", label: "检索性能", weight: 40, description: "P99 查询延迟" },
      { id: "eco", label: "生态成熟度", weight: 25, description: "插件与中文分词" }
    ]}
    options={[
      { id: "es", label: "Elasticsearch", scores: { cost: 5, perf: 9, eco: 9 }, note: "能力最全但内存开销高" },
      { id: "meili", label: "Meilisearch", scores: { cost: 8.5, perf: 7.5, eco: 6.5 }, note: "轻量易部署" },
      { id: "pg", label: "PG + pg_trgm", scores: { cost: 9, perf: 6, eco: 7 }, note: "零新增组件" }
    ]}
  />

  <KanbanBoard
    title="Sprint 18 迭代看板（含 WIP 限制）"
    columns={[
      { id: "todo", label: "待处理" },
      { id: "doing", label: "进行中", wipLimit: 2 },
      { id: "review", label: "待评审", wipLimit: 2 },
      { id: "done", label: "已完成" }
    ]}
    cards={[
      { id: "k1", title: "OAuth 回调容错", columnId: "doing", priority: "p0", assignee: "Leo", tags: ["auth"], estimate: "2d" },
      { id: "k2", title: "权限变更审计事件", columnId: "doing", priority: "p1", assignee: "Lin", tags: ["security"], estimate: "3d" },
      { id: "k3", title: "SSO 管理员引导页", columnId: "review", priority: "p1", assignee: "Maya", tags: ["ux"], estimate: "1.5d" },
      { id: "k4", title: "API 限流策略文档", columnId: "todo", priority: "p2", assignee: "Chen", tags: ["docs"], estimate: "1d" },
      { id: "k5", title: "租户隔离单测补齐", columnId: "done", priority: "p0", assignee: "Leo", tags: ["qa"], estimate: "2d" }
    ]}
  />

  <UserJourneyMap
    title="企业管理员首次接入旅程图"
    persona="SaaS IT 管理员"
    stages={[
      { id: "st1", label: "注册开通", actions: ["填写企业邮箱", "创建工作空间"], sentiment: 1, metrics: "完成率 92%" },
      { id: "st2", label: "配置 SSO", actions: ["导入 IdP Metadata", "测试回调 URL"], sentiment: -1.5, painPoints: ["报错信息晦涩"], opportunities: ["增加一键元数据检测"] },
      { id: "st3", label: "邀请团队", actions: ["批量导入成员", "分配角色"], sentiment: 0.5, painPoints: ["角色模板不足"], opportunities: ["提供部门预设权限组"] },
      { id: "st4", label: "首日验收", actions: ["查看审计面板", "导出配置清单"], sentiment: 1.5, metrics: "留存率 78%" }
    ]}
  />

  <Grid columns={2} gap="md">
    <ReleaseReadiness
      release="v2.4.0"
      targetDate="2026-11-22"
      gates={[
        { id: "g1", area: "QA", item: "核心回归用例 100% 通过", status: "passed", owner: "Lin", evidence: "CI #8841 绿灯" },
        { id: "g2", area: "Security", item: "SSO 渗透测试问题清零", status: "blocked", blocker: true, owner: "Chen", evidence: "1 个高危待复测" },
        { id: "g3", area: "Ops", item: "回滚脚本演练验证", status: "passed", owner: "Wei" },
        { id: "g4", area: "Docs", item: "客户迁移指南定稿", status: "pending", owner: "Maya" }
      ]}
    />

    <RaciMatrix
      title="v2.4 上线跨团队 RACI 权责矩阵"
      roles={["PM", "后端", "安全", "运维"]}
      deliverables={[
        { label: "需求范围与上线窗口", assignments: { PM: "A", "后端": "C", "安全": "I", "运维": "C" } },
        { label: "SSO 接口与联调", assignments: { PM: "I", "后端": "A", "安全": "C", "运维": "I" } },
        { label: "安全基线审计", assignments: { PM: "I", "后端": "R", "安全": "A", "运维": "C" } },
        { label: "灰度发布与值班保障", assignments: { PM: "I", "后端": "C", "安全": "I", "运维": "A" } }
      ]}
    />
  </Grid>
</Stack>`,
  },
  {
    id: 'edge-fault-tolerance',
    title: 'Edge Case · 残缺语法与安全拦截',
    badge: 'resilience',
    description: '验证流式截断、未知标签、非法属性校验与危险链接拦截。',
    requiresPacks: ['general'],
    code: `<Stack gap="sm">
  <Card title="容错与安全测试" subtitle="前面合法组件正常渲染，异常局部优雅降级">
    <Badge label="合法组件正常" tone="positive" />
    <LinkCard title="恶意 javascript: 链接已被安全拦截" url="javascript:alert(1)" description="点击不会触发任何脚本" />
  </Card>
  <UnknownWidget foo="bar">
    <Text>未知标签的子内容依然安全保留</Text>
  </UnknownWidget>
  <Slider label="非法 props 示例" value="not-a-number" />
  <Card title="未闭合的流式卡片">
    <Metric label="正在流式生成" value="42%" trend="up"
`,
  },
]

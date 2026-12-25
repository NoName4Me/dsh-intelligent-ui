export interface Scenario {
  id: string
  title: string
  badge: string
  description: string
  requiresPacks: string[]
  code: string
}

export const SCENARIOS: Scenario[] = [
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

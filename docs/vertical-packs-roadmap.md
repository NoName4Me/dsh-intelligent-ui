# `dsh-intelligent-ui` 垂直领域包研究与架构蓝图

> **状态**：Architectural Blueprint v1.0 · **适用基线**：`dsh-intelligent-ui` / DeepSeek Harness (`dsh >= 0.3.0`)
> **关联规范**：[design-spec.md](./design-spec.md) · [catalog.ts](../packages/core/src/catalog.ts) · [prompt.ts](../packages/core/src/prompt.ts) · [renderer.tsx](../packages/core/src/renderer.tsx) · [evaluator.ts](../packages/core/src/evaluator.ts)

本文档为 `dsh-intelligent-ui` 建立一套**可落地、可量化、不膨胀 Token** 的垂直领域包（Domain Pack）扩展路线图，重点完成 `@dsh-iui/pack-finance`、`@dsh-iui/pack-amc` 与 `@dsh-iui/pack-product` 三个高价值领域包的工程级设计，并对 5 个额外候选赛道进行横向评分与底座演进规划。

---

## 0. 工程基线与硬约束

所有垂直包设计必须严格贴合当前仓库的真实契约与运行边界，避免“纸面设计无法落进沙盒”：

| 维度 | 当前实现事实 | 对垂直包设计的硬约束 |
| :--- | :--- | :--- |
| **Pack 契约** | `definePack` 四合一（`components` + `promptGuidelines` + `fewShotExamples` + `actions`），通过 `PackRegistry` 热插拔，按 `priority` 升序编译，同组件名时**高 `priority` 覆盖低 `priority`**（当前 `general=10`、`bi=20`）。 | 垂直包建议分配 `priority: 30~60`；关闭包后 `compileSystemPrompt` 贡献 **0 Token**（除非开启 `includeDisabledSummaries`）。 |
| **渲染视口** | `.dsh-iui-root` 使用 `container-type: inline-size; container-name: dsh-iui;`，默认嵌在约 **720px 对话栏**内（`<560px` 收敛 2 列，`<400px` 单列）；支持 `createPortal` **真全屏**（`max-width: 1200px`）且共享 `stateController`。 | 复杂宽表、矩阵、时间轴、图谱必须设计**紧凑对话态 + 全屏展开态**两套信息密度，严禁依赖横向硬溢出破坏聊天流。 |
| **AST 安全沙盒** | `safeAstRuntime` 零 `eval` / 零 `Function` / 屏蔽 `__proto__`、`constructor`、`window`、`fetch`，默认步数预算 `MAX_STEPS = 50000`；支持 `useState`、派生 `const`、纯箭头函数、`action(name, payload)` 与 `dataset(id)`。 | **重计算（IRR 迭代、矩阵批量运算、布局拓扑、统计检验）必须下沉到 React 组件内部 TypeScript**，绝不能让 LLM 在 JSX 表达式里手写嵌套 `reduce` 烧穿 50,000 步预算。 |
| **流式保活与 Zod** | `lastGoodDocRef` 防闪烁；增量 `useState` 初始化不覆盖用户已改状态；每个组件经 `props.safeParse(rawProps)` 校验，流式期失败仅显示轻量占位。 | Props 尽量扁平、数值字段使用 `z.coerce.number()` 增强容错，关键集合设合理上下界（如 `.max(...)`），避免流式残缺时整卡坍塌。 |
| **Host Actions** | `ActionDefinition` 已内置 `requiresApproval?: boolean`；`dsh-plugin` 的 `FenceRenderer` 支持 `action()` 回传并弹出 Toast，目前已接线 `dsh.followup`、`bi.drilldown`、`bi.export_csv`。 | **任何有副作用、合规风险或写入外部系统的动作**（如调级、导出投委会纪要、创建 Issue）必须声明 `requiresApproval: true` 并由 Host 弹窗二次确认。 |
| **审美规范** | Editorial Calm 三级表面（`surface-0` 透明根 / `surface-1` 微灰底 / `surface-2` 单层 hairline 卡）、`tabular-nums` 等宽数字、`--dsw-alias-*` 浅深色变量、Hover-Only 浮层工具栏。 | 禁止“框中框中框”；金融/AMC 数据严禁花哨霓虹渐变，统一沿用 Cobalt/Emerald/Amber/Rose 语义色板；**无外部重型图表库依赖**（纯 React + SVG 或按需共享 `@dsh-iui/viz`）。 |
| **数据桥接现状** | `packages/core/src/evaluator.ts` 已在作用域注入 `dataset(id)`，`IntelligentUiRenderer` 也接受 `datasets` prop；**但 `packages/dsh-plugin/src/client/FenceRenderer.tsx` 与 `index.tsx` 尚未将 Host 工具数据透传至渲染器**。 | 在桥接完成前，垂直包示例须支持“小样本内联 JSON”与“`dataset("<id>")`”双路径兼容；详见第 6.3 节。 |

> **BI 基线说明**：当前仓库 `@dsh-iui/pack-bi` 为 `0.2.0`（8 个组件：`KpiCard`、`KpiGrid`、`Chart`、`Heatmap`、`WaterfallChart`、`DataTable`、`FilterBar`、`SqlBlock`）；团队并行的 `0.3.0` 升级将新增 `MetricTree`、`PivotTable`、`CohortTable`、`BulletChart`、`SankeyChart`、`InsightCard` 及 `Chart` 的 `combo`/`scatter`/`referenceLine` 能力。本文复用策略同时标明 `0.2.0` 既有能力与 `0.3.0` 增量能力。

---

## 1. 垂直赛道准入评估框架

并非所有行业都值得单独构建一个 Domain Pack。`general`（31 个原语）与 `bi`（8→14 个原语）已覆盖 70% 的通用展示与统计需求。一个新赛道必须通过以下 **5 项准入标准**，才值得独立成包：

| 准入维度 | 核心判据 | 量化阈值（建议） | 反例（不该单独成包） |
| :--- | :--- | :--- | :--- |
| **1. Markdown 替代成本** | 仅靠 Markdown 表格、列表或 ASCII 图表达是否会严重损失理解效率或导致决策失误？ | 至少存在 **4+ 类** Markdown 无法承载的结构（如 K 线、敏感性热力矩阵、股权/抵质押穿透图、甘特依赖、偿付瀑布）。 | 普通周报、文案润色、FAQ、简单对比表（`general` 的 `Compare`/`Table`/`Accordion` 已足够）。 |
| **2. 数值/结构交互密度** | 用户是否需要在**同一消息内**反复拖动参数、切换口径、点选下钻、对比情景，而不愿每次往返 LLM？ | 核心组件中 **>= 60%** 具备本地交互闭环（滑动试算、交叉高亮、排序筛选、折叠穿透、情景切换）。 | 纯静态海报或一次性长文排版。 |
| **3. Agent 工具链闭环** | 该赛道是否有明确的 MCP / SQL / 文档 / 业务 API 工具流，能让 UI 成为**“工具输入输出 + 下一步审批动作”的交互层**？ | 具备至少 **2 个**高价值 Host Actions（下钻分析、导出正式产物、发起审批/同步任务），形成“读 → 算 → 审 → 写”闭环。 | 没有任何外部数据源或下游动作的孤立小玩具。 |
| **4. `dataset(id)` 适配度** | 该赛道是否高频产生百行至万行级结构化数据（流水、行情、资产台账、实验样本、SKU），需要**零 Token 搬运**？ | 典型单次分析数据量 **> 2 KB 或 > 30 行**，直接内联 JSON 会显著吞噬上下文预算并诱发幻觉数字。 | 只有 3–5 个手工输入数字的微型计算器。 |
| **5. 单包组件数与 Token 预算** | 组件定义经 `compileSystemPrompt` 序列化后的额外提示词开销是否可控？ | **单包推荐 7–9 个核心组件**；不含冗长示例时单包约 **1,400–2,200 tokens**，含 1–2 个精简 few-shot 约 **2,000–3,200 tokens**（对照当前 `prompt.ts` 估算口径 `charCount / 3.6`）。 | 试图把 25 个细碎表单控件塞进一个大包，导致 Prompt 漂移与组件选择混乱。 |

### Token 预算控制经验公式

`prompt.ts` 对每个启用包都会完整输出：`描述 + 每个组件的 Zod Prop 类型签名 + Actions + Guidelines + Few-Shot Examples`。因此每个垂直包必须遵循四条瘦身纪律：
1. **单组件 Props 字段数 ≤ 10 个**，避免 3 层以上深嵌套对象（`describeZodType` 在 `depth > 3` 时已会退化为 `any`）。
2. **复用通用原语**：外层排版、筛选条、基础 KPI 指标继续交给 `Stack`、`Grid`、`Card`、`Slider`、`KpiGrid`，垂直包**不重复造轮子**。
3. **精简 Few-Shot**：每个包只放 **1–2 个组合示范**（覆盖最容易写错的 Props 结构与 `useState` 联动），单示例 ≤ 40 行 JSX。
4. **严格语义隔离**：Pack `description` 与 `promptGuidelines` 必须包含“**何时使用本包 / 何时退回 `general` 或 `bi`**”的负面约束。

---

## 2. `@dsh-iui/pack-finance`（金融投研 / 财务分析 / 个人理财）

- **包元数据建议**：`id: 'finance'`, `priority: 30`, `defaultEnabled: false`（按需启用或通过意图/工具嗅探激活，避免普通对话白耗 Token）
- **组件数量**：**9 个**（8 个核心业务组件 + 1 个轻量合规条）
- **预估 Prompt 增量**：~2,500–3,000 tokens（含 1 个 DCF/资产配置示例）

### 2.1 三大子场景拆分

| 子场景 | 典型用户任务 | 核心组件组合 | 与 `pack-bi` 的差异 |
| :--- | :--- | :--- | :--- |
| **二级市场投研** | 复盘个股走势、对比历史估值分位、跟踪财报/利率日历、组合风险收益归因 | `CandlestickChart` + `ValuationBand` + `RiskReturnPlot` + `MacroCalendar` | BI 关注业务经营折线/柱状；投研需要 OHLCV、MA 均线、分位带、夏普比率与交易日历。 |
| **企业财务分析** | 三大报表穿透、同比/环比结构拆解、WACC/永续增长 DCF 敏感性矩阵、债务/折旧摊销计划 | `FinancialStatement` + `SensitivityMatrix` + `CashflowSchedule` | 需要财会科目缩进、加粗小计行、括号负值、二维热力估值表与期间现金流折现。 |
| **个人资产配置** | 股债金现权重调整、定投/再平衡试算、退休/教育金现金流规划 | `PortfolioAllocator` + `CashflowSchedule` + `RiskReturnPlot` + `ComplianceDisclaimer` | 需要权重归一化（合计 100%）、风险等级约束、预期年化波动与免责声明。 |

### 2.2 核心组件清单与 Props 草案（9 个）

> 所有组件在实现层均须自带 `dataAsOf?: string` 与 `source?: string` 透传（或由外层 `Card` / `ComplianceDisclaimer` 统一声明），默认启用 `tabular-nums`。

#### 1) `CandlestickChart`（K 线 + 成交量 + 均线图）
- **用途**：展示股票/基金/大宗商品/外汇的 OHLCV 走势，支持 MA 均线开关、区间缩放与十字准线读数。
- **Zod Props 草案**：
  ```ts
  {
    symbol: string                     // 代码或名称，如 "600519.SH"
    title?: string
    currency?: string                  // 默认 "CNY" / "USD"
    data: Array<{
      date: string                     // ISO 或 MM-DD
      open: number
      high: number
      low: number
      close: number
      volume?: number
    }>
    mas?: number[]                     // 如 [5, 10, 20]，默认 [5, 20]
    showVolume?: boolean               // 默认 true
    annotations?: Array<{ date: string; label: string; tone?: 'info' | 'positive' | 'danger' }>
    height?: number                    // 200..520，默认 280
    colorScheme?: 'cn' | 'intl'        // cn: 红涨绿跌(默认); intl: 绿涨红跌
    dataAsOf?: string
    source?: string
    onSelectBar?: (bar: any) => void
  }
  ```
- **交互闭环**：切换均线、悬浮十字准线显示涨跌幅/振幅/换手量、点击关键 K 线或事件锚点触发 `finance.inspect_event` 或更新下方解读面板；**720px 下默认展示最近 60 根并支持滑动条平移窗口，全屏态展开 120–240 根**。

#### 2) `SensitivityMatrix`（二维敏感性估值矩阵）
- **用途**：DCF（WACC × 永续增长率 `g`）、期权定价（波动率 × 标的价）、盈利预测（毛利率 × 销量）的二维情景热力表。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    rowAxis: { label: string; unit?: string; values: number[] }
    colAxis: { label: string; unit?: string; values: number[] }
    values: (number | null)[][]        // 行数 = rowAxis.values.length
    baseline?: { rowIndex: number; colIndex: number }  // 基准假设格子高亮
    marketPrice?: number               // 若传入现价，自动着色低估(绿)/高估(红)
    format?: 'price' | 'currency' | 'percent' | 'multiple'
    decimals?: number                  // 默认 2
    onSelectCell?: (cell: { row: number; col: number; value: number }) => void
  }
  ```
- **交互闭环**：切换“绝对估值 / 相对现价空间（%）”视图；点击任意格子回写外层 `useState` 驱动 KPI 卡片联动；零 AST 计算负担。

#### 3) `FinancialStatement`（专业财务三表组件）
- **用途**：资产负债表、利润表、现金流量表的层次化展示，支持科目展开/折叠、期间切换（Q/Y）、共同比（占营收%）切换。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    statementType: 'income' | 'balance' | 'cashflow'
    unit?: string                      // 如 "百万元" / "$M"
    periods: string[]                  // 如 ["2023", "2024", "2025E"]
    rows: Array<{
      id: string
      label: string
      level?: number                   // 0=主项, 1=明细, 2=子明细
      style?: 'normal' | 'subtotal' | 'total'
      values: (number | null)[]
      yoy?: (number | null)[]          // 可选同比%
      note?: string
    }>
    defaultShowYoY?: boolean           // 默认 true
    negativeStyle?: 'paren' | 'minus'  // 财会惯例括号或负号，默认 'paren'
    dataAsOf?: string
    source?: string
  }
  ```
- **交互闭环**：折叠非核心明细行适应 720px 对话框；点击列头切换绝对值 / 同比变动 / 共同比；支持一键导出 CSV（`finance.export_csv`）。

#### 4) `PortfolioAllocator`（交互式资产配置器）
- **用途**：股/债/商品/现金/另类资产权重配置、目标 vs 当前偏离、自动归一化与再平衡建议。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    totalAmount?: number               // 可选总本金（计算具体买卖金额）
    currency?: string
    assets: Array<{
      id: string
      name: string
      category?: string
      currentWeight: number            // 当前权重 0..100
      targetWeight: number             // 目标权重 0..100
      expectedReturn?: number          // 预期年化%
      volatility?: number              // 年化波动率%
      maxWeight?: number               // 风控上限
    }>
    rebalanceThreshold?: number        // 偏离阈值%，默认 5
    onChange?: (weights: Record<string, number>) => void
  }
  ```
- **交互闭环**：拖动单项滑块可一键“按比例归一化至 100%”；实时算出组合加权预期收益、简化波动率（注明相关性假设）与超阈值调仓额；提供“生成再平衡建议”（调用 `dsh.followup` 或需审批的 `finance.draft_rebalance_order`）。

#### 5) `ValuationBand`（历史估值分位带）
- **用途**：PE / PB / PS / EV-EBITDA / 股息率 3–10 年历史走廊（P10 / P25 / P50 / P75 / P90）与当前所处百分位。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    metric: 'PE_TTM' | 'PB' | 'PS' | 'EV_EBITDA' | 'DIV_YIELD' | 'CUSTOM'
    metricLabel?: string
    currentValue: number
    percentile: number                 // 0..100
    bands: { p10: number; p25: number; p50: number; p75: number; p90: number }
    history: Array<{ date: string; value: number }>
    dataAsOf?: string
    source?: string
  }
  ```
- **交互闭环**：悬浮查看历史时点估值及与中位数偏离度；切换展示 `3Y / 5Y / 全部` 窗口；底部显示“低估 / 合理 / 偏高”克制语义标签。

#### 6) `CashflowSchedule`（现金流 / 分期摊销 / 偿债时间表）
- **用途**：债券票息、DCF 自由现金流折现、房贷/设备租赁本息摊销、定投复利累积曲线（叠加净现值 NPV / IRR 内部计算摘要）。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    currency?: string
    discountRate?: number              // 年化折现率%，用于组件内算 NPV
    initialOutflow?: number            // 初始投入(负数)，用于组件内算 IRR
    periods: Array<{
      label: string                    // "Y1" / "2026-Q1"
      inflow: number
      outflow: number
      principal?: number
      interest?: number
      endingBalance?: number
    }>
    viewMode?: 'chart' | 'table' | 'both'  // 默认 'both'
  }
  ```
- **交互闭环**：组件内部用牛顿法/二分法安全计算 `NPV` 与 `IRR`（彻底避开沙盒步数上限），用户可在组件内微调 `discountRate` 滑块即时看 NPV 变化。

#### 7) `RiskReturnPlot`（风险-收益散点 / 有效前沿图）
- **用途**：基金/策略/股票/资产大类的年化收益 vs 年化波动率对比，标注夏普等值线、基准点与有效前沿曲线。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    riskFreeRate?: number              // 无风险利率%，默认 2.0
    xLabel?: string                    // 默认 "年化波动率 (%)"
    yLabel?: string                    // 默认 "年化收益率 (%)"
    points: Array<{
      id: string
      label: string
      volatility: number
      returnRate: number
      size?: number                    // 气泡大小（如市值/规模）
      group?: string
      highlight?: boolean
    }>
    frontier?: Array<{ volatility: number; returnRate: number }>
    selectedId?: string
    onSelect?: (point: any) => void
  }
  ```
- **交互闭环**：点击散点查看自动计算的夏普比率（`(return - rf) / vol`），并与基准点计算超额收益与风险比；**与 `pack-bi` `0.3.0` 的 `Chart(type="scatter")` 共享 `@dsh-iui/viz` 散点引擎**。

#### 8) `MacroCalendar`（宏观 / 财报 / 除权事件日历）
- **用途**：央行议息、CPI/非农、重磅财报、分红除权与股东大会的结构化时间线列表，支持重要度与市场筛选。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    timezone?: string                  // 默认 "Asia/Shanghai"
    events: Array<{
      date: string
      time?: string
      region: string                   // "CN" | "US" | "EU" | "JP"
      category: 'macro' | 'earnings' | 'dividend' | 'policy'
      title: string
      importance: 'high' | 'medium' | 'low'
      consensus?: string
      previous?: string
      actual?: string
    }>
    dataAsOf?: string
  }
  ```
- **交互闭环**：按地区/重要度过滤；高重要度事件展示“前值 / 预期 / 公布值”三列 `tabular-nums` 对照；点击“解析影响”触发 `dsh.followup`。

#### 9) `ComplianceDisclaimer`（合规免责与数据血缘条）
- **用途**：极薄、克制的 `surface-1` 页脚条，统一承载“非投资建议”、数据截止时间、延迟口径与来源标注。
- **Zod Props 草案**：
  ```ts
  {
    text?: string                      // 默认中文标准免责声明
    dataAsOf?: string
    source?: string
    delayed?: boolean                  // 如 "延迟 15 分钟"
    riskLevel?: 'low' | 'medium' | 'high'
  }
  ```

### 2.3 金融合规与审批 Actions 设计

| Action 名称 | `requiresApproval` | 目的与安全约束 |
| :--- | :---: | :--- |
| `finance.inspect_event` | `false` | 只读下钻：携带标的/日期/指标向当前对话追问归因分析。 |
| `finance.export_csv` | `false` | 导出财报/现金流表 CSV，记录导出行数与口径时间戳。 |
| `finance.save_model_snapshot` | `true` | 保存估值假设（WACC、增长率、目标权重）至工作区或知识库。 |
| `finance.draft_rebalance_order` | `true` | **严禁直接实盘下单**：仅允许生成“待人工复核的调仓草稿单”，Payload 强制携带 `disclaimerAccepted: true`、`dataAsOf` 与 `dryRun: true`。 |

**合规硬规则（写入 `promptGuidelines`）**：
1. 凡包含个股/基金/配置比例输出，**必须在卡片底部附加 `<ComplianceDisclaimer />`**。
2. 所有价格、财务科目、估值分位必须标注 **`dataAsOf`（数据截至日期）与 `source`（来源或“模拟示例”）**；严禁将过期或估算数据呈现为实时行情。
3. **默认按中文市场惯例区分配色**（A 股/港股红涨绿跌 `colorScheme="cn"`，美股/加密可切 `intl`），并在图例/表头明示，杜绝误读。
4. 沙盒本身无网络/无凭证，叠加 `requiresApproval: true` 与“只生成草稿不执行交易”原则，彻底阻断自动下单风险。

---

## 3. `@dsh-iui/pack-amc`（AMC 资产管理 / 特殊资产与不良资产处置）

- **包元数据建议**：`id: 'amc'`, `priority: 40`, `defaultEnabled: false`
- **组件数量**：**9 个**（8 个不良/特殊机会核心组件 + 1 个轻量投委纪要头 `IcMemoHeader`）
- **预估 Prompt 增量**：~2,700–3,200 tokens（含 1 个资产包清收瀑布示例）

### 3.1 精准厘清中文金融/政企语境下的两大 AMC 主场景

在中文金融与政企语境中，**AMC（Asset Management Company）**同时指代两类差异极大的机构：

| 维度 | 核心差异化赛道：**不良资产与特殊机会 AMC** | 广义资管赛道：**公募 / 私募 / FOF 资管 AMC** |
| :--- | :--- | :--- |
| **典型机构** | 五大全国性 AMC、地方持牌 AMC、特殊机会处置基金、银行清收/保全部、破产重整管理人 | 公募基金、券商资管、信托、保险资管、私募证券/股权、FOF 母基金 |
| **核心痛点** | **非标、非结构化、穿透极深**：一份资产包动辄几十户债权、交叉保证、多轮查封、二押/三押顺位、司法程序漫长、折价与回收现金流高度不确定。传统 Excel + Word 尽调报告极难在会议上动态试算。 | **标准化、强监管、重归因**：业绩基准对比、Brinson/行业归因、回撤监控、持仓集中度、产品净值曲线与投后季报。 |
| **Generative UI 竞争格局** | **蓝海空白赛道**——市面上几乎没有通用或垂直 Generative UI 做透不良债权穿透与处置推演，客单价高、B 端付费意愿极强。 | 高度重叠于二级市场投研与 BI 报表。 |
| **在本仓库中的归属** | **由 `@dsh-iui/pack-amc` 主攻**（核心差异化壁垒）。 | **直接复用 `@dsh-iui/pack-finance` + `@dsh-iui/pack-bi`**（净值/风险收益/敏感性/KPI 树/归因），仅在必要时补极薄的基金产品头或另立轻量 preset。 |

### 3.2 不良资产 / 特殊机会 AMC 五阶段工作流拆解

```mermaid
flowchart LR
  S1["1. 尽调收包\n资产包分层 / 户数本息"] --> S2["2. 穿透核查\n债务人-保证人-抵质押物图谱"]
  S2 --> S3["3. 分层估值\n评估价 / 变现折扣 / 优先权扣减"]
  S3 --> S4["4. 司法与重组处置\n查封-一拍-二拍-变卖 / 方案对比"]
  S4 --> S5["5. 回现与 IRR 复盘\n预测 vs 实际回款 / 风险预警 / IC 纪要"]
```

### 3.3 专属组件清单与 Props 草案（9 个）

#### 1) `DebtCollateralGraph`（债权-担保-抵质押物穿透关系图）
- **用途**：核心杀手级组件。纯 SVG 分层有向图（左：债权/资金 → 中：债务人/关联方/保证人 → 右：抵质押资产及查封顺位），一眼识别“连环担保”“空壳保证人”“轮候查封风险”。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    nodes: Array<{
      id: string
      label: string
      kind: 'claim' | 'debtor' | 'guarantor' | 'collateral' | 'shareholder'
      amount?: number                  // 金额（万元）
      status?: 'normal' | 'seized' | 'waiting' | 'defective' | 'insolvent'
      meta?: string                    // 如 "首封·估1.2亿" 或 "失信被执行"
    }>
    edges: Array<{
      source: string
      target: string
      relation: 'owed_by' | 'guaranteed_by' | 'pledged_with' | 'controlled_by'
      lienRank?: number                // 抵押/查封顺位 1/2/3
      label?: string
      risk?: boolean                   // 风险链路标红
    }>
    selectedNodeId?: string
    onSelectNode?: (node: any) => void
  }
  ```
- **交互闭环**：点击任意节点高亮其上下游穿透路径，并在右侧/下方抽屉显示金额、顺位与瑕疵备注；720px 对话态默认折叠三级关联方，全屏态展开完整拓扑。

#### 2) `AssetPoolTranche`（资产包分层结构与估值条）
- **用途**：呈现一个不良资产包的五级/分类结构（正常/关注/次级/可疑/损失，或抵质押充足/部分抵押/信用），同步对比**债权本息（面值）**、**评估价值**、**拟收购价（折价率）**与**预计回收额**。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    unit?: string                      // 默认 "万元"
    totalFaceValue: number
    acquisitionPrice?: number
    tranches: Array<{
      id: string
      label: string                    // 如 "首封住宅抵押" / "工业厂房二押"
      count: number                    // 户数
      faceValue: number                // 未偿本息
      appraisedValue?: number          // 评估价
      discountRate?: number            // 拟折价率 0..100
      expectedRecovery: number         // 预计回收
      priority?: 'senior' | 'mezzanine' | 'equity' | 'unsecured'
    }>
    onSelectTranche?: (tranche: any) => void
  }
  ```
- **交互闭环**：点击分层可联动下方 `DataTable` / `RecoveryCashflowMatrix` 筛选该层级债权；组件内自动计算加权回收率（`expectedRecovery / faceValue`）与收购折扣（`acquisitionPrice / totalFaceValue`）。

#### 3) `RecoveryWaterfall`（受偿顺位与费用扣减瀑布图）
- **用途**：与通用 BI `WaterfallChart` 不同，专为司法处置受偿顺序设计：从“拍卖成交毛收入”出发，依次扣减**优先权（工程款/职工债权/税款）→ 处置税费/诉讼费/评估费 → 抵押顺位受偿 → 一般债权按比例受偿 → 最终净回现（含 MOIC/IRR 提示）**。
- **Zod Props 草案**：
  ```ts
  {
    title: string
    unit?: string                      // 默认 "万元"
    grossProceeds: number              // 处置毛收入
    deductions: Array<{
      label: string
      amount: number                   // 扣减正值
      category: 'statutory' | 'tax_fee' | 'senior_lien' | 'legal' | 'other'
      note?: string
    }>
    investmentCost?: number            // 收购成本，用于计算 MOIC
    netTarget?: number                 // 投委目标回收额参考线
  }
  ```
- **交互闭环**：支持用户微调“变现折价滑块”实时重算净回现与 MOIC（内部安全运算）；悬浮每个扣减项显示法条/优先权说明与占毛收入比例。

#### 4) `JudicialTimeline`（司法清收程序时间轴）
- **用途**：追踪单一或重点户从**逾期/催收 → 立案/保全查封 → 庭审/判决 → 执行立案 → 评估议价 → 一拍 → 二拍 → 变卖/以物抵债 → 执行分配**的节点、法定期限与超期预警。
- **Zod Props 草案**：
  ```ts
  {
    caseNo?: string                    // 案号，如 "(2025)沪01执1234号"
    court?: string
    currentStage: string
    stages: Array<{
      id: string
      label: string
      status: 'completed' | 'active' | 'delayed' | 'pending' | 'blocked'
      plannedDate?: string
      actualDate?: string
      overdueDays?: number
      owner?: string
      note?: string
    }>
    nextDeadline?: { date: string; action: string; daysLeft: number }
    onSelectStage?: (stage: any) => void
  }
  ```
- **交互闭环**：明显高亮**查封到期倒计时**与超期节点；点击节点展开文书/案由备注或触发 `amc.escalate_risk` 上报延期风险。

#### 5) `RestructuringCompare`（处置路径多方案对比器）
- **用途**：横向对比“**司法拍卖清收**”“**债务重组/展期削债**”“**以物抵债自营**”“**二次转让打包**”等方案的净回现、回收周期、IRR、税负、执行确定性与声誉/诉讼风险。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    unit?: string
    scenarios: Array<{
      id: string
      name: string
      recommended?: boolean
      grossRecovery: number
      netRecovery: number
      costAndTax: number
      horizonMonths: number
      irr: number                      // %
      moic: number                     // 倍数，如 1.35
      certainty: 'high' | 'medium' | 'low'
      keyConditions?: string[]
      risks?: string[]
    }>
    onSelectScenario?: (scenario: any) => void
  }
  ```
- **交互闭环**：切换排序维度（按净回现 / 按 IRR / 按回收周期 / 按确定性）；一键选中基准推荐方案并联动触发 `amc.export_ic_memo`。

#### 6) `CollateralValuationCard`（抵质押物估值与折价试算卡）
- **用途**：针对房产/工业厂房/土地/股权/应收账款的单体押品卡，集成**评估价、查封顺位、优先扣减、区域/流动性折价系数滑块、一拍/二拍起拍价模拟**。
- **Zod Props 草案**：
  ```ts
  {
    name: string
    collateralType: 'residential' | 'commercial' | 'industrial' | 'land' | 'equity' | 'receivable' | 'other'
    location?: string
    area?: string
    appraisedValue: number             // 评估价（万元）
    priorLiens?: number                // 在先权利扣减
    estimatedTaxRate?: number          // 过户/土增税估比%
    auctionStage?: 'first' | 'second' | 'sale'
    defects?: string[]                 // 瑕疵标签，如 ["带租约", "无房产证", "查封顺位2"]
    defaultDiscount?: number           // 默认变现折率 0..100
    dataAsOf?: string
    valuationOrg?: string
  }
  ```
- **交互闭环**：内置折价率滑块与“一拍 70% / 二拍 56% / 变卖 56%”快捷按钮，实时计算**可分配余值（净抵质押覆盖额）**并显示瑕疵警示标签。

#### 7) `RecoveryCashflowMatrix`（分户 / 分期回现与 IRR 复盘矩阵）
- **用途**：横向为时间季度/年度（`2026Q1..2028Q4`），纵向为资产户或分层，对比 **预测回现 vs 实际回现**，自动汇总回现进度与累计 IRR/DPI。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    unit?: string                      // 默认 "万元"
    periods: string[]
    rows: Array<{
      id: string
      label: string
      cost?: number
      planned: number[]
      actual?: (number | null)[]
    }>
    defaultMode?: 'planned' | 'actual' | 'variance'  // 默认 'variance'
  }
  ```
- **交互闭环**：切换“预测 / 实际 / 偏差（实际−预测）”；绿色代表超额回现、红色代表滞后；超过 12 期自动在对话态横向精简并在全屏态展开。

#### 8) `RiskAlertMatrix`（尽调风险热力与处置优先级矩阵）
- **用途**：将法律瑕疵、权属缺陷、债务人失联、评估虚高、查封到期、税务争议等风险按 **发生概率 × 损失敞口（金额/比例）** 映射到 3×3 / 4×4 矩阵，支撑投委决策与风控派单。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    items: Array<{
      id: string
      title: string
      category: 'legal' | 'valuation' | 'title' | 'counterparty' | 'tax' | 'compliance'
      likelihood: 1 | 2 | 3 | 4
      impact: 1 | 2 | 3 | 4
      exposure?: number                // 风险敞口（万元）
      mitigation?: string
      owner?: string
      status?: 'open' | 'mitigating' | 'resolved'
    }>
    onSelectItem?: (item: any) => void
  }
  ```
- **交互闭环**：点击任意高危气泡查看缓释措施与责任人，一键点击“升级风控审批”触发 `amc.escalate_risk`。

#### 9) `IcMemoHeader`（投委评审纪要轻量头）
- **用途**：投委会（IC）决策卡片的标准元信息头，汇总项目编号、拟收购价、预期 IRR/MOIC、审批状态标签与“导出 IC 纪要”入口。
- **Zod Props 草案**：
  ```ts
  {
    projectCode: string
    title: string
    stage: 'screening' | 'due_diligence' | 'ic_review' | 'approved' | 'disposal'
    acquisitionPrice?: number
    expectedIrr?: number
    expectedMoic?: number
    asOf?: string
    confidential?: boolean             // 默认 true，显示克制“内部评审”水印
  }
  ```

### 3.4 Host Actions（合规与审批边界）

| Action 名称 | `requiresApproval` | 触发场景与 Payload |
| :--- | :---: | :--- |
| `amc.escalate_risk` | `true` | 从 `RiskAlertMatrix` / `JudicialTimeline` 升级查封超期、评估瑕疵或优先权冲突至风控委员会（`{ projectCode, itemId, severity, exposure, summary }`）。 |
| `amc.export_ic_memo` | `true` | 导出结构化投委会纪要 Markdown/PDF 草稿，固化当前选择的 `RestructuringCompare` 方案与折价假设（`{ projectCode, scenarioId, assumptions, asOf }`）。 |
| `amc.request_valuation_update` | `true` | 针对存在瑕疵或市场异动的押品发起重估任务。 |
| `amc.drilldown_claim` | `false` | 只读下钻：点击资产包分层或节点，追问该户债权凭证与历次司法文书详情。 |

### 3.5 与 `pack-bi` / `pack-finance` 的组件复用策略

避免造三套重复组件，明确跨包复用契约：

| 能力需求 | 归属包 | 说明 |
| :--- | :--- | :--- |
| 资产包大表筛选、排序、分页、导出 | `pack-bi`: `DataTable` + `FilterBar` | 直接复用，通过 `dataset("<pool_id>")` 承载数百户台账。 |
| 顶部经营指标卡、目标达成率 | `pack-bi`: `KpiGrid`（0.3.0 `BulletChart`） | 如在管余额、累计回现率、处置进度达标条。 |
| 敏感性折价矩阵、现金流折现时间表 | `pack-finance`: `SensitivityMatrix` / `CashflowSchedule` | 折现率 × 折价率二维 IRR 敏感性直接复用 `pack-finance`！ |
| 二级市场资管（公募/FOF）投研 | `pack-finance`: `CandlestickChart` / `ValuationBand` / `RiskReturnPlot` | 广义资管 AMC **无需**重复实现行情或估值组件。 |
| 抵质押穿透、司法程序、受偿扣减、重组对比、押品瑕疵卡 | `pack-amc` 专属 | 真正的差异化领域壁垒，不污染 `bi` 和 `finance`。 |

> **依赖设计原则**：`pack-amc` **不强依赖** `pack-bi` 或 `pack-finance` 的源码包（保持可独立安装）；但在其 `promptGuidelines` 中声明“若环境中同时启用了 `bi` / `finance` 包，优先组合使用 `DataTable`、`FilterBar`、`SensitivityMatrix` 与 `CashflowSchedule`”。公共 SVG 坐标/Tooltip/连线逻辑下沉至 `@dsh-iui/viz`。

---

## 4. `@dsh-iui/pack-product`（产品规划 / 项目推进 / 商业决策）

- **包元数据建议**：`id: 'product'`, `priority: 35`, `defaultEnabled: false`
- **组件数量**：**8 个**（7 个核心组件 + 1 个轻量 `RaciMatrix` 权责矩阵）
- **预估 Prompt 增量**：~2,100–2,600 tokens

### 4.1 与 `pack-general` 的清晰边界（防 Prompt 冲突）

`pack-general` 已有 `Compare`、`Timeline`、`Steps`、`Checklist`、`Progress`，是最容易与 `pack-product` 发生模型选择冲突的区域。必须写入明确路由规则：

| 用户意图 | 应选用 | **不要**误用 | 判定依据 |
| :--- | :--- | :--- | :--- |
| 简单 3–5 步操作指南 / 旅行日程 / 线性大事记 | `general`: `Steps` / `Timeline` | `product`: `GanttChart` | 无并行任务条、无起止工期、无前后置依赖、无负责人。 |
| 2–3 个轻量方案的优缺点文字卡片对比 | `general`: `Compare` | `product`: `DecisionMatrix` | 无**量化权重打分**与动态重算总分需求。 |
| 个人待办勾选清单 | `general`: `Checklist` | `product`: `KanbanBoard` | 无需“待办/进行中/评审/完成”多列泳道状态流转。 |
| 单项任务完成度条 | `general`: `Progress` | `product`: `OkrTree` | 无 O→KR 多级对齐、权重聚合或置信度红黄绿灯。 |
| **多阶段排期 + 并行依赖 + 里程碑** | `product`: `GanttChart` | `general`: `Timeline` | 存在 `start`/`end` 跨度、`dependsOn` 与资源冲突。 |
| **加权打分选型 / RICE 优先级排序** | `product`: `DecisionMatrix` / `PriorityMatrix` | `general`: `Compare` | 需要用户拖动权重滑块实时翻转第一名。 |
| **上线门禁与跨团队签核** | `product`: `ReleaseReadiness` | `general`: `Checklist` | 包含阻塞项（Blocker）、风险等级、签核人及发布批准动作。 |

### 4.2 核心组件清单与 Props 草案（8 个）

#### 1) `GanttChart`（轻量排期甘特图）
- **用途**：版本路线图、项目里程碑、跨职能排期（含关键路径/依赖连线与“今日参考线”）。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    today?: string                     // ISO 日期，渲染竖向参考线
    tasks: Array<{
      id: string
      label: string
      owner?: string
      group?: string                   // 泳道/模块
      start: string                    // YYYY-MM-DD
      end: string
      progress?: number                // 0..100
      milestone?: boolean              // 菱形节点
      dependsOn?: string[]
      status?: 'planned' | 'active' | 'at_risk' | 'done'
    }>
    scale?: 'week' | 'month' | 'quarter'
    onSelectTask?: (task: any) => void
  }
  ```
- **交互闭环**：按 `group` 折叠、切换周/月/季刻度；点击任务显示依赖链并可触发 `product.update_status`；720px 下显示简化甘特条，全屏态展开完整时间标尺。

#### 2) `DecisionMatrix`（加权决策打分矩阵）
- **用途**：技术选型、供应商评估、需求方案拍板。支持用户实时拖动每项标准权重滑块，组件自动重算加权总分与排名变化。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    criteria: Array<{
      id: string
      label: string
      weight: number                   // 1..100（内部归一化）
      description?: string
    }>
    options: Array<{
      id: string
      label: string
      scores: Record<string, number>   // criterionId -> 1..10
      note?: string
    }>
    maxScore?: number                  // 默认 10
    showWeights?: boolean              // 默认 true
  }
  ```
- **交互闭环**：拖动权重滑块即时重排冠亚军并高亮分差贡献项；支持点击“锁定结论并写入 ADR/PRD”（`dsh.followup` 或 `product.export_prd_section`）。

#### 3) `PriorityMatrix`（价值-成本四象限 / RICE 矩阵）
- **用途**：需求池排期（Impact × Effort、Urgency × Importance 或 RICE 气泡图），直观区分 Quick Wins / Big Bets / Fill-ins / Time Sinks。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    xAxis?: { label: string; min?: number; max?: number } // 默认 "投入成本"
    yAxis?: { label: string; min?: number; max?: number } // 默认 "业务价值"
    quadrantLabels?: [string, string, string, string]     // [左上, 右上, 左下, 右下]
    items: Array<{
      id: string
      label: string
      x: number
      y: number
      size?: number                    // 如受影响用户数
      tag?: string
      horizon?: 'now' | 'next' | 'later'
    }>
    onSelectItem?: (item: any) => void
  }
  ```
- **交互闭环**：按 `horizon` 过滤、点击气泡联动详情并支持一键“转为 Issue”（`product.create_issue`）；复用 `@dsh-iui/viz` 四象限散点能力。

#### 4) `KanbanBoard`（迭代状态看板）
- **用途**：Sprint 任务池、缺陷分诊、上线跟进，支持按负责人/优先级筛选与**本地状态列切换**（不强求拖拽库，用轻量按钮/下拉保证键盘可访问性与零依赖）。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    columns: Array<{ id: string; label: string; wipLimit?: number }>
    cards: Array<{
      id: string
      title: string
      columnId: string
      priority?: 'p0' | 'p1' | 'p2' | 'p3'
      assignee?: string
      tags?: string[]
      estimate?: string
    }>
    onMoveCard?: (cardId: string, toColumnId: string) => void
  }
  ```
- **交互闭环**：显示 WIP 超限警告；切换卡片列状态可触发本地即时更新，并在有 Host 绑定时发起需审批的 `product.update_status`。

#### 5) `OkrTree`（OKR 目标对齐树）
- **用途**：公司 → 部门 → 团队的目标对齐与关键结果（KR）进度聚合，展示置信度灯号（on_track / at_risk / off_track）。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    cycle?: string                     // 如 "2026 Q4"
    nodes: Array<{
      id: string
      type: 'objective' | 'kr'
      title: string
      owner?: string
      progress: number                 // 0..100
      weight?: number
      confidence?: 'high' | 'medium' | 'low'
      current?: string
      target?: string
      children?: any[]
    }>
  }
  ```
- **交互闭环**：交互展开/折叠层级、按风险状态过滤；与 `pack-bi` `0.3.0` 的 `MetricTree` 共享树形连接线视觉规范，但语义聚焦定性目标与置信度而非杜邦公式拆解。

#### 6) `UserJourneyMap`（用户旅程泳道图）
- **用途**：产品探索与体验诊断，横向为阶段（认知 → 激活 → 核心使用 → 留存 → 推荐），纵向为**用户行为 / 情绪曲线 / 痛点 / 机会点**。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    persona?: string
    stages: Array<{
      id: string
      label: string
      actions: string[]
      sentiment: number                // -2..+2 情绪曲线节点
      painPoints?: string[]
      opportunities?: string[]
      metrics?: string
    }>
  }
  ```
- **交互闭环**：纯 SVG 平滑情绪折线跨越各阶段列；点击机会点可一键触发 `product.create_issue` 创建体验优化需求。

#### 7) `ReleaseReadiness`（上线门禁与签核清单）
- **用途**：Go / No-Go 发布评审卡，聚合工程、测试、安全、合规、法务、客服各模块的门禁检查状态与签核责任人。
- **Zod Props 草案**：
  ```ts
  {
    release: string                    // 如 "v2.4.0"
    targetDate?: string
    gates: Array<{
      id: string
      area: string                     // "QA" | "Security" | "Docs" | "Ops"
      item: string
      status: 'passed' | 'pending' | 'blocked' | 'waived'
      blocker?: boolean
      owner?: string
      evidence?: string
    }>
    onToggleGate?: (gateId: string, status: string) => void
  }
  ```
- **交互闭环**：顶部实时算出“Go / Conditional Go / No-Go”状态徽章（只要存在未解除的 `blocker` 即提示 No-Go）；底部附带“申请发布审批”按钮（`requiresApproval: true`）。

#### 8) `RaciMatrix`（跨团队权责矩阵，可选第 8 件）
- **用途**：清晰定义关键交付物的 R / A / C / I 角色分工，防止跨部门项目踢皮球，并自动检测“缺失唯一 `A`（Accountable）”风险。
- **Zod Props 草案**：
  ```ts
  {
    title?: string
    roles: string[]
    deliverables: Array<{
      label: string
      assignments: Record<string, 'R' | 'A' | 'C' | 'I' | ''>
    }>
  }
  ```

### 4.3 与 Issue / PRD 工具联动的 Host Actions

| Action 名称 | `requiresApproval` | 对接目标（MCP / Host 工具） |
| :--- | :---: | :--- |
| `product.create_issue` | `true` | GitHub Issues / Linear / Jira / 飞书项目：从 `PriorityMatrix` / `UserJourneyMap` 选中项创建草稿 Issue。 |
| `product.update_status` | `true` | 同步 `KanbanBoard` / `GanttChart` / `ReleaseReadiness` 的状态变更。 |
| `product.export_prd_section` | `false` | 导出当前交互定稿的 `DecisionMatrix` / `GanttChart` 为标准 Markdown/PRD 片段写入剪贴板或草稿。 |
| `product.sync_roadmap` | `true` | 将调整后的里程碑日期回写至外部 Roadmap/文档系统。 |

---

## 5. 其他 5 个高潜垂直赛道横向对比与推荐

除上述三个主攻方向外，对另外 5 个高潜赛道进行深度评估（每项按 1–5 分制评分，开发成本越高代表越贵）：

### 5.1 候选赛道速写

1. **`@dsh-iui/pack-stem`（交互式教学 / 数学算法可视化）**
   - *核心组件（7 个）*：`MathPlot`（函数图像/导数切线/积分面积滑块）、`AlgorithmStepper`（排序/图搜索/DP 逐步状态回放）、`VectorField`（向量/矩阵变换）、`FormulaExplorer`（LaTeX/符号公式变量联动滑块）、`CircuitDiagram`、`FlashcardDeck`、`AdaptiveQuiz`。
   - *优势*：与 `SandboxHtml` 形成互补（稳定、可访问、不烧 iframe 开销），**社区传播度极高、最适合开源破圈与 Playground 演示**；但 B 端直接变现弱于金融/AMC。

2. **`@dsh-iui/pack-growth`（电商运营 / 投放归因 / AB 实验统计检验）**
   - *核心组件（7 个）*：`AbTestResult`（样本量/提升度/置信区间/p-value/SRM 告警）、`SampleSizeCalc`（MDE/功效/基线转化率联动计算器）、`AttributionCompare`（末次/线性/时间衰减/Shapley 对比）、`RfmMatrix`、`ChannelEfficiencyPlot`、`UnitEconomicsCard`（CAC/LTV/Payback）、`PromoSimulator`。
   - *优势*：与 `pack-bi`（尤其是 `0.3.0` 的 `CohortTable`、`SankeyChart`、`BulletChart`）天然咬合，电商与增长团队高频痛点；**统计检验逻辑写在 TS 内能彻底消除 LLM 算错 p 值的致命幻觉**。

3. **`@dsh-iui/pack-legal`（合同审查 / 条款红线 / 合规核验）**
   - *核心组件（7 个）*：`ClauseDiff`（原条款 vs 修订红线 Redline 对比，超越代码级 `CodeDiff`）、`ContractRiskSummary`、`ObligationTimeline`（付款/交付/违约/续约/通知窗口）、`ClauseChecklist`（标准条款缺失核验）、`EntityCrossCheck`、`RegulatoryMatrix`、`ApprovalChain`。
   - *优势*：B 端付费意愿强，且**可与 `pack-amc` 债权合同/担保函尽调无缝协同**！需严格加注“非执业法律意见”免责条，并对高危条款修改动作强制 `requiresApproval: true`。

4. **`@dsh-iui/pack-supplychain`（供应链 / 库存水位 / 补货排程）**
   - *核心组件（7 个）*：`InventoryWaterline`（安全库存/再订货点 ROP/预期断货期）、`ReplenishmentPlan`（MOQ/提前期/到货排程试算）、`BomTree`（物料清单成本与缺料穿透）、`LeadTimeDistribution`、`SupplierScorecard`、`NetworkFlowMap`、`DemandForecastBand`（预测中值 + P10/P90 置信带）。
   - *优势*：企业 ERP/WMS/Excel 数据量大，极度契合 `dataset(id)` 桥接；痛点深，但需要对接真实主数据/ERP MCP 才能闭环，前期公开演示素材较少。

5. **`@dsh-iui/pack-sales`（B2B 商机管道 / CPQ 交互式报价单）**
   - *核心组件（7 个）*：`InteractiveQuote`（CPQ：产品 SKU/席位/年付折扣滑块/实施费/税率实时报价）、`DealPipeline`（阶段漏斗与加权预测）、`MeddpiccScorecard`、`PricingTierCompare`、`CommissionCalc`、`RenewalRiskCard`、`MutualActionPlan`。
   - *优势*：**CPQ 交互式报价单**是 Generative UI 最具“一眼惊艳”与直接 ROI 的场景，销售和售前顾问打开即用；开发成本相对最低，易与 CRM MCP（HubSpot/Salesforce/纷享销客）联动。

### 5.2 全赛道综合评分矩阵（含三大主攻包）

评分维度：1 = 很低，5 = 极高（其中“开发成本”标注工作量级，综合排序优先考虑**交互代差 × 场景价值 ÷ 成本**）。

| 领域包 | 交互代差 | 变现 / B 端价值 | 社区传播度 | 开发成本 | 复用底座收益 | 推荐阶段 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`pack-finance`** | **5** | **5** | **5** | 中高 (4) | 高（`@dsh-iui/viz`） | **P0** |
| **`pack-product`** | **4.5** | **4** | **5** | 中 (3) | 高（时间轴/散点/树） | **P0** |
| **`pack-amc`**（不良/特殊机会） | **5** | **5** | **3.5** | 高 (4.5) | 高（复用 `bi`+`finance`+`viz`） | **P1（战略差异化）** |
| **`pack-growth`** | **4.5** | **4.5** | **4** | 中 (3) | 极高（紧贴 `bi 0.3.0`） | **P1** |
| **`pack-stem`** | **5** | **2.5** | **5** | 中高 (3.5) | 高（坐标系/公式） | **P1（开源破圈）** |
| **`pack-sales`** | **4** | **4.5** | **4** | 低中 (2.5) | 中（复用表格/漏斗） | **P1（快赢商业包）** |
| **`pack-legal`** | **4** | **5** | **3** | 中 (3) | 中（协同 `amc`） | **P2** |
| **`pack-supplychain`** | **4** | **4.5** | **2.5** | 中高 (4) | 高（带状预测/树） | **P2** |

### 5.3 推荐演进路线图

1. **P0（先打稳共享底座 + 两大高频标杆）**：落地 `@dsh-iui/viz` 核心原语与 `dataset(id)` 桥接；交付 `pack-finance` 与 `pack-product`，验证“跨包复用 + 审批 Action + 720px/全屏双态”。
2. **P1（打造护城河与增长飞轮）**：
   - 商业/B 端旗舰：**`pack-amc`**（不良资产穿透与重组推演，树立行业独家标杆）+ **`pack-sales`**（低成本 CPQ 快赢）+ **`pack-growth`**（承接 `bi 0.3.0` 的实验与归因）。
   - 开源/社区飞轮：**`pack-stem`**（搭配在线 Playground 吸引开发者与教育场景传播）。
3. **P2（行业深水区拓展）**：**`pack-legal`**（与 `pack-amc` 组成“法律+不良处置”联合解决方案包）与 **`pack-supplychain`**（待企业 ERP MCP 生态成熟后切入）。

---

## 6. 多赛道规模化的 3 项底座演进方案

当垂直包从 2 个扩展到 6–10 个时，若不提前升级底座，会出现三大工程灾难：**重复造 SVG 图表轮子、System Prompt Token 线性爆炸、大表内联 JSON 拖垮推理与准确度**。以下 3 项演进方案按优先级协同推进：

### 6.1 共享可视化底座 `@dsh-iui/viz`

当前 `pack-bi` 以纯 React + SVG 手写柱/折线/饼/瀑布/热力图，若 `finance`、`amc`、`product`、`growth` 各自再复制一遍 `viewBox`、刻度计算、Tooltip 与配色逻辑，维护成本将成倍膨胀。

**目标架构（新建 `packages/viz/`）**：

| 模块 | 职责与核心 API | 复用它的领域包 |
| :--- | :--- | :--- |
| `scales.ts` | 线性/对数/时间/分类比例尺、nice ticks 自动取整、格式化器（`CNY`/`USD`/`万`/`亿`/`%`/科学计数）。 | 全部 |
| `palette.ts` | 从 CSS `--dsh-iui-*` 变量读出的语义色板 + 色盲友好系列色 + `cn/intl` 涨跌色策略。 | 全部 |
| `ChartFrame.tsx` | 统一 `<svg>` 响应式容器（`ResizeObserver` / 容器宽度感知而非写死 `560px`）、双 Y 轴插槽、图例交互开关、空态/加载态、无障碍 `aria-label`。 | `bi`、`finance`、`amc`、`growth`、`stem` |
| `overlays/` | `TooltipPortal`（防边缘裁切）、`Crosshair`、`ReferenceLine`（目标线/基准线/今日线）、`BandArea`（估值分位带/预测置信带）。 | `bi`、`finance`、`product`、`supplychain` |
| `BrushRange.tsx` | 轻量底部时间轴区间滑选器，统一解决 K 线、甘特图、现金流长周期在 720px 栏宽下的浏览问题。 | `finance`、`product`、`amc` |
| `TreeLayout.ts` / `GraphLayout.ts` | 纯 TS 分层有向图（Sugiyama 简化版）与树形布局算法，零第三方重依赖。 | `bi`（MetricTree）、`product`（OkrTree）、`amc`（DebtCollateralGraph）、`supplychain`（BomTree） |

**设计红线**：
- 保持 **zero runtime external chart deps** 与 `< 15KB gzip` 体积，确保 `@jonge/dsh-intelligent-ui` 的 `.tgz` 单包分发轻盈。
- 720px 下自动抽稀 X 轴刻度标签，避免中文长标签重叠；全屏态自动提高标签密度。

---

### 6.2 System Prompt 渐进披露与意图/工具自动路由

**现状瓶颈**：当前 `dsh-plugin/src/index.ts` 将 `includeDisabledSummaries` 设为 `false`，所有包必须由用户手动去设置页拨开关。若未来安装 8 个包且全部开启，System Prompt 将激增至 **~18,000–25,000 tokens**，不仅昂贵，而且跨包组件选择准确率会显著下降。

**三层渐进披露方案**：

```mermaid
flowchart TD
  U["用户消息 + 当前已挂载 MCP/Tools"] --> R["PackRouter（Host 端轻量路由）"]
  R --> L1["L1 常驻层（低 Token）\ngeneral + bi（或用户置顶包）"]
  R --> L2["L2 自动激活层（按需注入完整 Schema）\n① 工具嗅探命中 ② 关键词/意图分类命中"]
  R --> L3["L3 摘要发现层\nincludeDisabledSummaries: true\n仅注入其余未激活包的 1 行摘要 (~20 tokens/包)"]
  L3 -. "LLM 调用工具 dsh.activate_pack(id)" .-> L2
```

1. **增强 `DomainPack` 可选路由元数据（向后兼容）**：
   ```ts
   // 在 packages/core/src/catalog.ts 的 DomainPack 上新增可选字段
   routing?: {
     keywords?: string[]       // 如 finance: ['估值', 'DCF', 'K线', '年报', '资产配置']
     toolPatterns?: string[]   // 嗅探已启用 MCP/Tool 名称，如 ['sql_*', 'mcp__wind_*', 'mcp__linear_*']
     summaryOneLiner?: string  // 极短 1 行摘要（<= 25 字），供 L3 渐进披露
     maxAutoPacks?: number     // 默认每轮最多自动唤醒 2 个垂直包
   }
   ```
2. **工具嗅探优先（零误判）**：当 `dsh` 当前会话挂载了特定领域 MCP（如行情/财报 MCP、Linear/Jira MCP、CRM MCP），无需猜测用户措辞，自动将该 pack 提升为本轮启用状态。
3. **关键词/轻路由 + LLM 自激活**：
   - 将 `includeDisabledSummaries: true` 作为默认多包模式，每个未启用包仅消耗 ~20 tokens。
   - 在 Host 端注册轻量工具（或 Action）`intelligent_ui.enable_pack({ packId })`：当用户问了冷门但专业的问题且路由未提前命中时，LLM 主动调一次该工具，下一推理步即可拿到该包的完整 Zod Schema 与 Few-Shot，无需用户打开设置页。
4. **可观测性**：在设置面板或开发者调试条显示本轮 `enabledPackIds`、`estimatedTokens` 与“激活原因（manual / tool-sniff / intent）”。

---

### 6.3 `dataset(id)` 宿主机真实数据桥接（零 Token 搬运大表）

**现状诊断（代码级实证）**：
- `packages/core/src/evaluator.ts`（L1032–1038）**已经**实现了 `dataset(id)` 安全查找函数（只读浅拷贝 `.slice()`，防原型污染）。
- `packages/core/src/renderer.tsx`（L26）**已经**支持 `datasets?: Record<string, unknown[]>`。
- **缺失的最后一公里**：`packages/dsh-plugin/src/client/FenceRenderer.tsx` 与 `index.tsx` 尚未订阅/接收 Host 端数据引用并注入 `<IntelligentUiRenderer datasets={...} />`。

**端到端桥接架构**：

```mermaid
sequenceDiagram
  participant Tool as SQL / CSV / MCP Tool (Host)
  participant Store as DatasetStore (Host 会话内存)
  participant LLM as 模型推理上下文
  participant Client as dsh-plugin Client
  participant UI as IntelligentUiRenderer

  Tool->>Store: 写入原始结果 (如 2,500 行)
  Store-->>Tool: 返回 handle: ds_q4_pool_01 + schema 摘要 + 前 3 行样本
  Tool-->>LLM: 仅回传 handle + 列类型 + 统计摘要 (节省 90%+ Token)
  LLM->>Client: 输出 dsh-ui 代码，引用 data={dataset("ds_q4_pool_01")}
  Client->>Store: 按 handle 拉取/订阅数据集 (带鉴权 & 分页/行数上限)
  Store-->>Client: 返回只读数组 + 元数据 (dataAsOf / source / rowCount)
  Client->>UI: 注入 datasets prop 渲染图表 / 透视表 / 资产池台账
```

**核心工程规范**：
1. **数据契约**：
   ```ts
   interface DatasetEnvelope {
     id: string                     // 会话内唯一，如 "ds_sql_9a3f"
     title?: string
     source: string                 // "postgres:analytics" | "upload:pool.csv" | "mcp:wind"
     dataAsOf: string               // ISO 时间戳，自动供给合规/财务组件展示
     rowCount: number
     columns: Array<{ key: string; type: 'string' | 'number' | 'date' | 'boolean' }>
     rows: Record<string, unknown>[]
     truncated?: boolean            // 超过客户端安全上限时标记
   }
   ```
2. **内存与性能护栏**：
   - 默认单数据集上限 **10,000 行 / 5 MB JSON**（超出自动在 Host 端执行采样或要求 LLM 补聚合 SQL），避免浏览器主线程渲染卡顿。
   - **会话级隔离 + LRU/TTL 淘汰**（默认随会话销毁或 2 小时 TTL），严禁跨会话串数据（对 AMC / 金融保密数据尤其关键）。
   - 保持 `dataset(id)` 对 AST 的**只读性**（当前 `.slice()` 仅浅拷贝数组，建议在存入或返回前执行 `Object.freeze` 浅冻结或仅允许安全纯方法访问，防止误改共享引用）。
3. **可读 Markdown 导出协同**：`extractReadableMarkdown`（`packages/core/src/export-markdown.ts`）遇到 `dataset(id)` 渲染的大表时，仅导出当前可见/前 20 行与统计摘要，避免用户点“复制内容”卡死剪贴板。

---

## 7. 落地检验清单（Definition of Done）

任何新垂直包合入主仓前，建议按以下最小闭环验收：

- [ ] **契约完备**：通过 `definePack` 导出，带唯一 `id`、语义化 `priority`、`version` 及 `promptGuidelines` 负面路由规则。
- [ ] **Token 可控**：单测调用 `compileSystemPrompt` 断言该包单独开启时 `estimatedTokens <= 3500`，关闭时贡献 **0 tokens**。
- [ ] **安全与审批**：无 `eval` / 外链脚本 / 直接网络请求；任何写入外部系统、升级风险、生成交易/法律草稿的 Action 均显式标记 `requiresApproval: true`。
- [ ] **双态与主题**：在 720px 对话宽、390px 窄宽、`createPortal` 全屏态与亮/暗双主题下无重叠、无框中框、`tabular-nums` 对齐。
- [ ] **交互与流式测试**：配套 Vitest 测试覆盖 Zod 容错、流式残缺渲染不崩溃、核心交互状态变更及 Host Action 触发。
- [ ] **合规可见**（`finance` / `amc` / `legal` 强约束）：默认展示 `dataAsOf`、`source` 与非专业意见免责说明。

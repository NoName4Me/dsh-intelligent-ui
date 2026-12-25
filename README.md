<div align="center">

# dsh-intelligent-ui

**面向 DeepSeek Harness（`dsh` 0.3.0+）的流式、安全、可插拔 Generative UI 系统**

零 `eval` 安全 AST 沙盒 · 流式容错与状态保活 · 6 大领域包（80 个组件） · 共享 `@dsh-iui/viz` 可视化内核 · 原生插件热更新配置

**简体中文** · [English](./README.en.md)

[在线 Playground](https://noname4me.github.io/dsh-intelligent-ui/) · [核心特性](#-核心特性) · [工作原理](#-工作原理) · [组件矩阵](#-内置-80-个组件一览) · [快速开始](#-快速开始) · [插件配置](#%EF%B8%8F-插件配置) · [扩展领域包](#-扩展垂直领域包) · [垂直包路线图](./docs/vertical-packs-roadmap.md)

<br />

[![CI](https://github.com/NoName4Me/dsh-intelligent-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/NoName4Me/dsh-intelligent-ui/actions/workflows/ci.yml)
[![Live Playground](https://img.shields.io/badge/Playground-Live%20Demo-4d6bfe?logo=githubpages&logoColor=white)](https://noname4me.github.io/dsh-intelligent-ui/)
[![Release](https://img.shields.io/github/v/release/NoName4Me/dsh-intelligent-ui?include_prereleases&label=release&color=059669)](https://github.com/NoName4Me/dsh-intelligent-ui/releases)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.3.0-0f172a)](https://github.com/deepseek-ai/deepseek-harness)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.x-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-1e293b.svg)](./LICENSE)

<br />

<img src="./docs/assets/hero-banner.svg" alt="dsh-intelligent-ui — Editorial Calm Generative UI cards for DeepSeek Harness" width="92%" />

</div>

---

> 灵感来自 OpenAI 的 [How we built Intelligent UI in ChatGPT](https://openai.com/index/how-we-built-intelligent-ui/)，并吸收了 Google A2UI、OpenUI、MCP Apps 与 Vercel `json-render` 的工程实践。

## ✨ 核心特性

- **流式容错与状态保活**：自研增量 MDX/JSX 解析器自动闭合未完成标签、忽略尾部残缺节点，并通过稳定 `pathKey` 与增量状态初始化，确保拖动滑块、切换 Tab 或筛选图表时不被后续流式 token 覆盖闪烁。
- **零 `eval` 安全沙盒**：内置受步数预算约束的 AST 求值器（严禁 `__proto__`、`constructor`、`window`、`fetch`、`eval` 等），配合 URL 白名单与 `allow-scripts`（无 `allow-same-origin`）强隔离的 `SandboxHtml` iframe。
- **按需可插拔领域包**：以 `definePack` 统一封装组件 Schema、提示词指南、示例与交互动作；**关闭领域包后对应提示词零 Token 开销**，避免无关上下文污染。
- **克制精致的 Editorial Calm 审美**：原生映射 DeepSeek Harness `--dsw-alias-*` 浅/深色主题变量与容器查询。悬停卡片右上角仅浮现轻量工具栏：
  - **重置**：仅在用户改动过交互状态时动态出现
  - **复制内容**：导出反映当前交互状态的可读 Markdown（而非原始 JSX）
  - **全屏查看**：基于 `createPortal` 的真全屏阅读/交互视图，按 `Esc` 退出
  - **源码**：默认隐藏，仅在插件配置中显式开启调试开关时出现
- **原生 `dsh` 插件深度集成**：通过 `plugins.bundle.config` 提供即改即存的热更新配置面板，并支持将 BI 下钻追问（`bi.drilldown`）、DevOps（`devops.*`）、金融投研（`finance.*`）、产品交付（`product.*`）、AMC 处置（`amc.*`）与通用跟进指令（`dsh.followup`）安全路由至当前对话会话（写操作默认需人工审批确认）。
- **零 API Key 在线 Playground**：静态构建部署于 [GitHub Pages](https://noname4me.github.io/dsh-intelligent-ui/)，内置流式播放模拟器、领域包实时开关、动态 System Prompt 预览与 AST 诊断。

---

## 🧭 工作原理

```mermaid
flowchart LR
  A["PackRegistry\n(Zod 单一真相源)"] --> B["compileSystemPrompt\n(关闭包 0 Token · interpolate: false)"]
  B --> C["LLM 流式输出\ndsh-ui / iui 代码块"]
  C --> D["流式容错 Parser\n(自动闭合 · 稳定 pathKey)"]
  D --> E["零 eval AST 求值器\n(步数预算 · 沙盒隔离)"]
  E --> F["React 交互 UI\n(主题适配 · 真全屏)"]
  F -. "bi.drilldown / dsh.followup" .-> C
```

---

## 📦 内置 80 个组件一览

### `@dsh-iui/pack-general`（31 个通用对话原语）

| 分类 | 组件 | 核心能力 |
| :--- | :--- | :--- |
| **布局与排版** | `Stack` · `Grid` · `Card` · `Divider` · `Text` · `Badge` · `Callout` · `Quote` · `Markdown` | 自适应栏宽（`container-type: inline-size`）、防套娃层次、安全内联 Markdown |
| **信息展示与对比** | `Metric` · `KeyValue` · `Progress` · `Compare` · `Table` · `BarList` · `CodeDiff` · `LinkCard` | KPI 单卡、键值列表、进度条、多方案对比、排行榜、代码 Diff 与外链卡片 |
| **叙事与交互** | `Timeline` · `Steps` · `Checklist` · `Accordion` · `Tabs` · `Tab` · `Quiz` | 居中时间轴、步骤条、可勾选清单、折叠面板、标签页与带解析的互动测验 |
| **输入与逃生舱** | `Slider` · `Toggle` · `Select` · `Input` · `SegmentedControl` · `Button` · `SandboxHtml` | 受控表单联动计算、分段控制器与严格 CSP 隔离的 HTML/Canvas/SVG 沙盒 |

### `@dsh-iui/pack-bi`（14 个 BI 数据分析原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `KpiCard` · `KpiGrid` | 指标卡片与自适应指标网格，支持同比/环比趋势着色与内置 Sparkline 迷你趋势线 |
| `Chart` | 柱状、堆叠、折线、面积、饼图、漏斗、**双轴组合图 (`combo`)** 与 **四象限气泡散点图 (`scatter`)**；含目标基准线 (`referenceLine`)、Hover Tooltip、图例开关、`onSelect` **交叉筛选**与 `bi.drilldown` |
| `WaterfallChart` | 营收/利润归因瀑布图，清晰拆解正向与负向增量贡献 |
| `Heatmap` | 二维留存/相关性热力矩阵，自动色阶映射与单元格悬停提示 |
| `MetricTree` | 层级化杜邦/KPI 驱动树，支持展开/折叠、运算符/占比/波动徽章与节点级下钻 |
| `PivotTable` | 运行时切换行/列维度、指标与聚合方式（`sum`/`avg`/`count`）的交互透视表，含加权汇总与 CSV 导出 |
| `CohortTable` | 队列留存三角表，内置样本量列、平滑蓝色色阶、加权平均留存行与悬停提示 |
| `BulletChart` | 目标达成子弹图，支持定性区间底带、目标参考线与达成率徽章 |
| `SankeyChart` | 纯 SVG 多阶段流量归因/预算分配桑基图，支持自动拓扑分阶、贝塞尔流带与悬停高亮 |
| `InsightCard` | 异动洞察与归因结论卡片，含严重度色条、变化徽章、排序驱动因子与一键下钻追问 |
| `DataTable` | 带类型列、搜索、排序、分页（3–50 行）、汇总行与 **CSV 导出** 的明细表 |
| `FilterBar` | 多维筛选栏，与图表、指标及明细表共享响应式状态联动 |
| `SqlBlock` | 语法展示 SQL 查询块，内置一键复制与直连会话的 **`bi.drilldown` 下钻追问** |

### `@dsh-iui/pack-devops`（9 个 DevTools & Ops 研发运维原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `ServiceTopology` | 自动分层服务依赖拓扑（Kahn 布局 + 环路回退），高亮健康状态与关联边，点击触发 `devops.inspect_service` |
| `TraceWaterfall` | 分布式链路瀑布图，含毫秒刻度、服务着色、慢/错 Span 高亮与详情展开 |
| `ApiInspector` | HTTP/RPC 调试器，支持 Response/Request/Headers 切换、状态码色阶与一键复制 `curl` |
| `LogViewer` | 可搜索日志与堆栈查看器，支持级别过滤（ALL/ERROR/WARN/INFO/DEBUG）、展开堆栈与 **`devops.analyze_log` AI 诊断** |
| `FileTree` | 递归可折叠 PR/仓库文件树，展示增删行数与变更状态徽章，点击触发 `devops.inspect_file` |
| `SchemaErd` | 数据库表关系 ERD，标注 PK/FK/可空列并高亮关联表 |
| `SloCard` | SLO 错误预算卡片，展示目标 vs 实际值、预算进度条与燃烧率徽章 |
| `MetricTimeSeries` | 纯 SVG 监控时序图，支持告警阈值虚线、部署事件标注、图例开关与十字准线提示 |
| `Runbook` | 故障应急手册，含严重度徽章、步骤勾选进度、命令复制与**审批制 `devops.run_step` 执行申请** |

### `@dsh-iui/pack-finance`（9 个金融投研与估值原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `CandlestickChart` | OHLCV K 线图与成交量副图，支持 MA 开关、`BrushRange` 缩放、`cn`/`intl` 红绿配色与十字准线 |
| `SensitivityMatrix` | 二维 DCF/定价敏感性热力矩阵，支持现价安全边际发散着色与差值视图切换 |
| `FinancialStatement` | 财务三表层级表格，支持展开/折叠与绝对值 / 占比（Common-size）/ 同比（YoY）实时切换 |
| `PortfolioAllocator` | 自动归一化资产配置调仓器，支持单资产锁定、夏普比实时重算与审批制 `finance.draft_rebalance_order` |
| `ValuationBand` | PE/PB/PS 历史估值分位带（P10–P90）与当前分位徽章、悬停读数 |
| `CashflowSchedule` | 自由现金流/还款计划折现器，拖动折现率实时计算 NPV、IRR 与静态回收期 |
| `RiskReturnPlot` | 收益-波动率散点与有效前沿曲线，含防重叠标签、夏普提示与 `finance.drilldown_ticker` |
| `MacroCalendar` | 宏观与财报事件日历，支持重要性筛选及预期/实际 beat/miss 语义着色 |
| `ComplianceDisclaimer` | 克制的合规免责声明底栏，标注 `dataAsOf`/`source` 与审批制 `finance.save_model_snapshot` |

### `@dsh-iui/pack-product`（8 个产品规划与交付原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `GanttChart` | 带依赖连线、里程碑与今日参考线的甘特路线图，点击触发审批制 `product.sync_roadmap` |
| `DecisionMatrix` | 权重自动归一化加权决策矩阵，拖动滑块实时重算得分并支持 `product.export_prd_section` |
| `PriorityMatrix` | RICE / 价值-投入四象限散点矩阵，支持 Now/Next/Later 筛选与审批制 `product.create_issue` |
| `KanbanBoard` | 支持 WIP 限制告警的迭代看板，状态变更触发审批制 `product.update_status` |
| `OkrTree` | 层级化 O→KR 目标对齐树，支持信心度筛选与权重进度条 |
| `UserJourneyMap` | 带平滑情绪曲线、痛点与机会泳道的用户旅程图，机会点可触发 `product.create_issue` |
| `ReleaseReadiness` | 按 QA/Security/Ops/Docs 分组的 Go/No-Go 发布门禁卡与阻塞项统计 |
| `RaciMatrix` | 跨团队 RACI 权责矩阵，自动校验每行是否具备唯一最终问责人 `A` |

### `@dsh-iui/pack-amc`（9 个 AMC 不良资产处置原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `IcMemoHeader` | 投决/尽调摘要头卡，展示本息总额、收购对价/折扣率、三档 IRR/MOIC、合规声明与审批制 `amc.export_ic_memo` |
| `DebtCollateralGraph` | 债权人—债务人—担保人—抵质押物—法院穿透图谱（自动分层 + 环路回退）与 `amc.inspect_asset` |
| `AssetPoolTranche` | 对公单户/个贷批量双模式资产台账（兼容 `dataset()`），内置折价率/周期/费率滑块实时重算 IRR |
| `RecoveryWaterfall` | 司法清收优先级分配瀑布图（税费 → 法定优先权 → 顺位抵押 → 普通债权）与受偿率徽章 |
| `JudicialTimeline` | 执行里程碑进度条与诉讼时效/续封倒计时预警，支持审批制 `amc.escalate_risk` |
| `RestructuringCompare` | 债务重组/和解/拍卖方案定量对比，内置折现率滑块实时计算 NPV 与最优方案高亮 |
| `CollateralValuationCard` | 抵押物四口径估值卡（市场评估 / 一拍 / 二拍 / 快处价）、瑕疵标签与审批制 `amc.request_valuation_update` |
| `RecoveryCashflowMatrix` | 清收回现计划 vs 实际偏差矩阵，支持渠道拆分与个贷批量复盘 |
| `RiskAlertMatrix` | 投后与法律风险预警矩阵（按 Critical/High/Medium 过滤）与审批制 `amc.escalate_risk` |

更多垂直领域规划（增长、销售、STEM、法务、供应链）见 **[`docs/vertical-packs-roadmap.md`](./docs/vertical-packs-roadmap.md)**。

---

## 🚀 快速开始

### 1. 在线体验 Playground（无需安装或 API Key）

直接打开 **[https://noname4me.github.io/dsh-intelligent-ui/](https://noname4me.github.io/dsh-intelligent-ui/)**，即可体验：
- **BI 季度营收与留存看板**：点击柱状图交叉筛选，联动 `KpiGrid`、`WaterfallChart`、`Heatmap`、`DataTable` 与 `SqlBlock`
- **BI 深度归因与透视看板**：一站式体验 `InsightCard`、`MetricTree`、双轴 `combo` / 四象限 `scatter`、`BulletChart`、`PivotTable`、`CohortTable` 与 `SankeyChart`
- **DevTools & Ops 故障作战室**：联动 `SloCard`、`MetricTimeSeries`、`ServiceTopology`、`TraceWaterfall`、`ApiInspector`、`LogViewer`、`FileTree`、`SchemaErd` 与审批制 `Runbook`
- **AMC 不良资产处置工作台**：对公单户穿透 + 个贷批量 `dataset("amc_retail_pool")` 兼容，涵盖全部 9 个 `pack-amc` 原语
- **金融投研与估值工作台**：一站式体验 K 线、DCF 敏感性矩阵、财务三表、资产配置调仓、有效前沿与合规模板
- **产品规划与发布评审**：联动 OKR 树、甘特图、RICE 四象限、加权决策矩阵、WIP 看板、用户旅程、发布门禁与 RACI
- **房贷/理财交互试算器**：拖动滑块实时重算，流式输出过程中不丢失状态
- **互动学习与方案对比**：`Quiz`、`Timeline`、`Steps`、`Compare`、`Tabs`
- **受控 `SandboxHtml` 物理演示**：在无网络、无同源权限的隔离 iframe 中运行实时 Canvas 动效
- **残缺语法容错演示** 与 **实时开关领域包观察 System Prompt Token 变化**

### 2. 安装到 DeepSeek Harness (`dsh >= 0.3.0`)

**方式一：GitHub Release 直链（零配置推荐）**

前往 [Releases](https://github.com/NoName4Me/dsh-intelligent-ui/releases) 获取最新 `.tgz` 直链（已内联全部 `@dsh-iui/*` 内部包与 `zod`，无 `workspace:*` 残留）：

```bash
dsh plugin --profile web add https://github.com/NoName4Me/dsh-intelligent-ui/releases/download/v0.2.0/jonge-dsh-intelligent-ui-0.2.0.tgz
```

**方式二：本地一键开发调试（推荐贡献者）**

```bash
git clone https://github.com/NoName4Me/dsh-intelligent-ui.git
cd dsh-intelligent-ui
pnpm install
pnpm dev
```

`pnpm dev` 会先构建全部包，检测 `~/.dsh/profiles/web/package.json`，若未安装则自动以 `link:` 方式挂载 `@jonge/dsh-intelligent-ui`，并并行启动 `esbuild --watch` 与 `dsh web`（透传参数示例：`pnpm dev -- --port 3080 --no-open`）。

如需手动安装或卸载：

```bash
pnpm install:dsh
pnpm uninstall:dsh
```

### 3. 常用研发命令

```bash
pnpm build            # 构建全部包、dsh 插件与 playground
pnpm test             # 运行全部单元测试（渲染 / 安全 / 流式 / 配置面板）
pnpm typecheck        # 全量 TypeScript 严格检查
pnpm dev:playground   # 仅启动本地 Playground（http://localhost:5178）
pnpm dsh:check        # 验证 Host 配置组合
```

---

## ⚙️ 插件配置

安装后在 `dsh` 左侧导航进入 **插件 → `@jonge/dsh-intelligent-ui` → 智能 UI 配置**，所有选项均支持**实时热更新持久化（无需重启）**：

| 配置项 | 默认值 | 说明 |
| :--- | :---: | :--- |
| `enabled` | `true` | 总开关：控制是否渲染 `dsh-ui` / `iui` 交互块并注入系统提示词 |
| `promptMode` | `progressive` | 提示词披露模式：`progressive`（常驻通用包，按意图/工具嗅探或 `intelligent_ui_activate_pack` 动态唤醒垂直包，省 Token）或 `full`（全量展开） |
| `packs.general` | `true` | 通用对话组件包（31 个原语） |
| `packs.bi` | `true` | BI 数据分析组件包（14 个原语，关闭后零 Token 开销） |
| `packs.devops` | `true` | DevTools & Ops 研发运维组件包（9 个原语，关闭后零 Token 开销） |
| `packs.finance` | `true` | 金融投研与估值组件包（9 个原语，关闭后零 Token 开销） |
| `packs.product` | `true` | 产品规划与交付组件包（8 个原语，关闭后零 Token 开销） |
| `packs.amc` | `true` | AMC 不良资产处置组件包（9 个原语，关闭后零 Token 开销） |
| `showSourceToggle` | `false` | 是否在组件右上角悬浮工具栏显示「源码」调试按钮（独立于 `dsh` 全局代码工作视图） |

> **零 Token 搬运大表（`dataset("<id>")` 宿主桥接）**：Host 提供 `ctx.intelligentUi.publishDataset(sessionId, input)`、`intelligent_ui_publish_dataset` 工具与鉴权只读端点 `GET /api/intelligent-ui/datasets`；模型在 `dsh-ui` 中只需引用 `dataset("q4_orders")`，Client 会按需懒加载并注入渲染器（支持会话隔离、10k 行 / 5MB 护栏、浅冻结只读与 LRU/TTL 淘汰）。

---

## 🧩 扩展垂直领域包

任何垂直业务包（如 `pack-devops`、`pack-finance`）只需实现同一套 `definePack` 契约，即可零侵入热插拔接入：

```ts
import { definePack } from '@dsh-iui/core'

export const devopsPack = definePack({
  id: 'devops',
  name: 'DevOps',
  description: '部署状态、日志与告警诊断组件',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 30,
  components: [/* Zod 定义 props + React render */],
  promptGuidelines: ['优先展示异常 Pod 与重启次数。'],
  fewShotExamples: [],
})

// Host 端热注册：ctx.intelligentUi.registerPack(devopsPack)
// Client 端热注册：ctx.intelligentUiClient.registerPack(devopsPack)
```

---

## 🗂 仓库结构

```text
.
├── packages/
│   ├── core/          # @dsh-iui/core — Catalog、Prompt 编译器、流式容错 Parser、零 eval AST 求值器、Renderer 与主题样式
│   ├── viz/           # @dsh-iui/viz — 零依赖 SVG 图表与金融数学原语（Scale、Format、NPV/IRR、ChartFrame、BrushRange、Layout）
│   ├── pack-general/  # @dsh-iui/pack-general — 31 个通用对话原语与 SandboxHtml
│   ├── pack-bi/       # @dsh-iui/pack-bi — 14 个 BI 数据分析原语、独立样式与下钻/CSV 导出
│   ├── pack-devops/   # @dsh-iui/pack-devops — 9 个 DevTools & Ops 研发运维原语、独立样式与审批制 Runbook
│   ├── pack-finance/  # @dsh-iui/pack-finance — 9 个金融投研与估值原语
│   ├── pack-product/  # @dsh-iui/pack-product — 8 个产品规划与交付原语
│   ├── pack-amc/      # @dsh-iui/pack-amc — 9 个 AMC 不良资产处置原语
│   └── dsh-plugin/    # @jonge/dsh-intelligent-ui — DeepSeek Harness Host + Browser Client Cordis 插件
├── apps/
│   └── playground/    # 在线静态演示工作台（部署至 GitHub Pages）
├── docs/
│   ├── assets/        # README 视觉资产
│   ├── design-spec.md # Editorial Calm 审美与交互规范
│   └── vertical-packs-roadmap.md # 垂直领域包架构蓝图与路线图
├── scripts/
│   └── dev-dsh.mjs    # 一键构建、自动挂载并启动 dsh web
└── .github/workflows/ # CI / GitHub Pages / GitHub Release (+ 可选 npm OIDC)
```

---

## 📄 开源协议

基于 [MIT License](./LICENSE) 开源 · Copyright © 2026 [NoName4Me](https://github.com/NoName4Me)

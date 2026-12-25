# @jonge/dsh-intelligent-ui

面向 **DeepSeek Harness（`dsh >= 0.3.0`）** 的流式、安全、可插拔智能 UI（Generative UI）插件。

## 功能概览

- **流式容错渲染**：自动识别对话中的 `dsh-ui` / `iui` 代码块，采用零 `eval` 的安全 AST 求值器与渐进闭合解析器，流式输出不闪烁、不丢交互状态。
- **内置可插拔领域包（共 80 个组件，共享 `@dsh-iui/viz` 可视化内核）**：
  - `general`（默认开启）：31 个通用对话原语（时间线、步骤条、核对清单、对比、表单滑块、Quiz、受控沙盒 HTML 等）。
  - `bi`（默认开启）：14 个 BI 分析原语（KPI 网格、双轴/散点交叉筛选图表、指标拆解树、透视表、留存三角表、子弹图、桑基图、异动归因卡、瀑布图、热力图、明细表、SQL 下钻追问等）。
  - `devops`（默认开启）：9 个 DevTools & Ops 原语（服务依赖拓扑、链路瀑布图、API 调试器、日志诊断、变更文件树、Schema ERD、SLO 卡、监控时序图与审批制 Runbook）。
  - `finance`（默认开启）：9 个金融投研与估值原语（K 线图、DCF 敏感性矩阵、财务三表、资产配置调仓、估值分位带、现金流 IRR/NPV、风险收益有效前沿、宏观日历与合规模板）。
  - `product`（默认开启）：8 个产品规划与交付原语（甘特图、加权决策矩阵、RICE 优先级四象限、WIP 看板、OKR 树、用户旅程、发布门禁与 RACI 权责矩阵）。
  - `amc`（默认开启）：9 个 AMC 不良资产处置原语（投决摘要、债权担保穿透、双模式资产包 IRR 试算、清收瀑布、司法时效、债务重组对比、抵质押估值、清收矩阵与风险预警）。
- **轻量悬浮工具栏**：鼠标悬停时显示「重置」（仅在状态修改后出现）、「复制内容」（导出当前状态的可读 Markdown）与「全屏查看」（Portal 真全屏，按 `Esc` 退出）。

## 插件配置（设置 → 插件 → `@jonge/dsh-intelligent-ui`）

所有配置均为实时热更新（Volatile），保存后立即生效，无需重启：

- **`enabled`**（默认 `true`）：总开关，控制是否渲染 `dsh-ui` / `iui` 交互块并注入系统提示词。
- **`promptMode`**（默认 `progressive`）：提示词披露模式；`progressive` 常驻通用包并按意图/工具嗅探或按需工具唤醒垂直包（显著节省 Token），`full` 全量展开所有已开启包。
- **`packs.general`**（默认 `true`）：通用对话组件包开关（31 个原语）。
- **`packs.bi`**（默认 `true`）：BI 数据分析组件包开关（14 个原语，关闭后零 Token 开销）。
- **`packs.devops`**（默认 `true`）：DevTools & Ops 研发运维组件包开关（9 个原语，关闭后零 Token 开销）。
- **`packs.finance`**（默认 `true`）：金融投研与估值组件包开关（9 个原语，关闭后零 Token 开销）。
- **`packs.product`**（默认 `true`）：产品规划与交付组件包开关（8 个原语，关闭后零 Token 开销）。
- **`packs.amc`**（默认 `true`）：AMC 不良资产处置组件包开关（9 个原语，关闭后零 Token 开销）。
- **`showSourceToggle`**（默认 `false`）：是否在组件右上角悬浮工具栏显示「源码」切换按钮（独立于 `dsh` 全局开发者视图）。

## 宿主机数据桥接 (`dataset("<id>")`)

- Host 工具 `intelligent_ui_publish_dataset` 与 `ctx.intelligentUi.publishDataset(sessionId, input)` 可将表格数据写入会话级只读 `DatasetStore`（自动推断列类型、行/字节护栏、LRU 与 TTL）。
- Client 通过鉴权端点 `GET /api/intelligent-ui/datasets` 自动按需拉取 `dataset("<id>")` 并注入渲染器，无需在 LLM 上下文中重复内联大段 JSON。

## 扩展自定义领域包

- Host 端：通过 `ctx.intelligentUi.registerPack(pack)` 注册组件定义与提示词规则。
- Client 端：通过 `ctx.intelligentUiClient.registerPack(pack)` 注册前端渲染组件。

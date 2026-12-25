# @jonge/dsh-intelligent-ui

面向 **DeepSeek Harness（`dsh >= 0.3.0`）** 的流式、安全、可插拔智能 UI（Generative UI）插件。

## 功能概览

- **流式容错渲染**：自动识别对话中的 `dsh-ui` / `iui` 代码块，采用零 `eval` 的安全 AST 求值器与渐进闭合解析器，流式输出不闪烁、不丢交互状态。
- **内置可插拔领域包**：
  - `general`（默认开启）：31 个通用对话原语（时间线、步骤条、核对清单、对比、表单滑块、Quiz、受控沙盒 HTML 等）。
  - `bi`（默认开启）：8 个 BI 分析原语（KPI 网格、交互交叉筛选图表、瀑布图、热力图、明细表、SQL 下钻追问等）。
- **轻量悬浮工具栏**：鼠标悬停时显示「重置」（仅在状态修改后出现）、「复制内容」（导出当前状态的可读 Markdown）与「全屏查看」（Portal 真全屏，按 `Esc` 退出）。

## 插件配置（设置 → 插件 → `@jonge/dsh-intelligent-ui`）

所有配置均为实时热更新（Volatile），保存后立即生效，无需重启：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关：控制是否渲染 `dsh-ui` / `iui` 交互块并注入系统提示词 |
| `packs.general` | `true` | 通用对话组件包开关 |
| `packs.bi` | `true` | BI 数据分析组件包开关 |
| `showSourceToggle` | `false` | 是否在组件右上角悬浮工具栏显示「源码」切换按钮（独立于 `dsh` 全局开发者视图） |

## 扩展自定义领域包

- Host 端：通过 `ctx.intelligentUi.registerPack(pack)` 注册组件定义与提示词规则。
- Client 端：通过 `ctx.intelligentUiClient.registerPack(pack)` 注册前端渲染组件。

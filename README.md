<div align="center">

# dsh-intelligent-ui

**面向 DeepSeek Harness（`dsh` 0.3.0+）的流式、安全、可插拔 Generative UI 系统**

零 `eval` 安全 AST 沙盒 · 流式容错与状态保活 · 通用 + BI 双领域包（39 个组件） · 原生插件热更新配置

**简体中文** · [English](./README.en.md)

[在线 Playground](https://noname4me.github.io/dsh-intelligent-ui/) · [核心特性](#-核心特性) · [工作原理](#-工作原理) · [组件矩阵](#-内置-39-个组件一览) · [快速开始](#-快速开始) · [插件配置](#%EF%B8%8F-插件配置) · [扩展领域包](#-扩展垂直领域包)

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
- **原生 `dsh` 插件深度集成**：通过 `plugins.bundle.config` 提供即改即存的热更新配置面板，并支持将 BI 下钻追问（`bi.drilldown`）与通用跟进指令（`dsh.followup`）直接注入当前对话会话。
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

## 📦 内置 39 个组件一览

### `@dsh-iui/pack-general`（31 个通用对话原语）

| 分类 | 组件 | 核心能力 |
| :--- | :--- | :--- |
| **布局与排版** | `Stack` · `Grid` · `Card` · `Divider` · `Text` · `Badge` · `Callout` · `Quote` · `Markdown` | 自适应栏宽（`container-type: inline-size`）、防套娃层次、安全内联 Markdown |
| **信息展示与对比** | `Metric` · `KeyValue` · `Progress` · `Compare` · `Table` · `BarList` · `CodeDiff` · `LinkCard` | KPI 单卡、键值列表、进度条、多方案对比、排行榜、代码 Diff 与外链卡片 |
| **叙事与交互** | `Timeline` · `Steps` · `Checklist` · `Accordion` · `Tabs` · `Tab` · `Quiz` | 居中时间轴、步骤条、可勾选清单、折叠面板、标签页与带解析的互动测验 |
| **输入与逃生舱** | `Slider` · `Toggle` · `Select` · `Input` · `SegmentedControl` · `Button` · `SandboxHtml` | 受控表单联动计算、分段控制器与严格 CSP 隔离的 HTML/Canvas/SVG 沙盒 |

### `@dsh-iui/pack-bi`（8 个 BI 数据分析原语）

| 组件 | 核心能力 |
| :--- | :--- |
| `KpiCard` · `KpiGrid` | 指标卡片与自适应指标网格，支持同比/环比变化趋势着色 |
| `Chart` | 支持柱状图、堆叠图、折线图、面积图、饼图与漏斗图；含 Hover Tooltip、十字准线、图例开关与 `onSelect` **点击交叉筛选** |
| `WaterfallChart` | 营收/利润归因瀑布图，清晰拆解正向与负向增量贡献 |
| `Heatmap` | 二维留存/相关性热力矩阵，自动色阶映射与单元格悬停提示 |
| `DataTable` | 带类型列、搜索、排序、分页（3–50 行）、汇总行与 **CSV 导出** 的明细表 |
| `FilterBar` | 多维筛选栏，与图表、指标及明细表共享响应式状态联动 |
| `SqlBlock` | 语法展示 SQL 查询块，内置一键复制与直连会话的 **`bi.drilldown` 下钻追问** |

---

## 🚀 快速开始

### 1. 在线体验 Playground（无需安装或 API Key）

直接打开 **[https://noname4me.github.io/dsh-intelligent-ui/](https://noname4me.github.io/dsh-intelligent-ui/)**，即可体验：
- **BI 季度营收与留存看板**：点击柱状图交叉筛选，联动 `KpiGrid`、`WaterfallChart`、`Heatmap`、`DataTable` 与 `SqlBlock`
- **房贷/理财交互试算器**：拖动滑块实时重算，流式输出过程中不丢失状态
- **互动学习与方案对比**：`Quiz`、`Timeline`、`Steps`、`Compare`、`Tabs`
- **受控 `SandboxHtml` 物理演示**：在无网络、无同源权限的隔离 iframe 中运行实时 Canvas 动效
- **残缺语法容错演示** 与 **实时开关领域包观察 System Prompt Token 变化**

### 2. 安装到 DeepSeek Harness (`dsh >= 0.3.0`)

**方式一：GitHub Release 直链（零配置推荐）**

前往 [Releases](https://github.com/NoName4Me/dsh-intelligent-ui/releases) 获取最新 `.tgz` 直链（已内联全部 `@dsh-iui/*` 内部包与 `zod`，无 `workspace:*` 残留）：

```bash
dsh plugin --profile web add https://github.com/NoName4Me/dsh-intelligent-ui/releases/download/v0.1.0/jonge-dsh-intelligent-ui-0.1.0.tgz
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
| `packs.general` | `true` | 通用对话组件包（31 个原语） |
| `packs.bi` | `true` | BI 数据分析组件包（8 个原语，关闭后零 Token 开销） |
| `showSourceToggle` | `false` | 是否在组件右上角悬浮工具栏显示「源码」调试按钮（独立于 `dsh` 全局代码工作视图） |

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
│   ├── pack-general/  # @dsh-iui/pack-general — 31 个通用对话原语与 SandboxHtml
│   ├── pack-bi/       # @dsh-iui/pack-bi — 8 个 BI 数据分析原语与下钻/CSV 导出
│   └── dsh-plugin/    # @jonge/dsh-intelligent-ui — DeepSeek Harness Host + Browser Client Cordis 插件
├── apps/
│   └── playground/    # 在线静态演示工作台（部署至 GitHub Pages）
├── docs/
│   ├── assets/        # README 视觉资产
│   └── design-spec.md # Editorial Calm 审美与交互规范
├── scripts/
│   └── dev-dsh.mjs    # 一键构建、自动挂载并启动 dsh web
└── .github/workflows/ # CI / GitHub Pages / GitHub Release (+ 可选 npm OIDC)
```

---

## 📄 开源协议

基于 [MIT License](./LICENSE) 开源 · Copyright © 2026 [NoName4Me](https://github.com/NoName4Me)

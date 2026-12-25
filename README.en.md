<div align="center">

# dsh-intelligent-ui

**Streaming, safe, and pluggable Generative UI for DeepSeek Harness (`dsh` 0.3.0+)**

Zero-`eval` AST sandbox · Fault-tolerant streaming with state retention · 6 domain packs (80 components) · Shared `@dsh-iui/viz` kernel · Native live plugin settings

[简体中文](./README.md) · **English**

[Live Playground](https://noname4me.github.io/dsh-intelligent-ui/) · [Features](#-features) · [Architecture](#-how-it-works) · [Components](#-built-in-80-components) · [Quick Start](#-quick-start) · [Settings](#%EF%B8%8F-plugin-settings) · [Extend Packs](#-extending-with-custom-packs) · [Vertical Roadmap](./docs/vertical-packs-roadmap.md)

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

> Inspired by OpenAI's [How we built Intelligent UI in ChatGPT](https://openai.com/index/how-we-built-intelligent-ui/), incorporating engineering lessons from Google A2UI, OpenUI, MCP Apps, and Vercel `json-render`.

## ✨ Features

- **Fault-Tolerant Streaming & State Retention**: Custom incremental MDX/JSX parser auto-closes incomplete tags, ignores trailing partial nodes, and uses stable `pathKey` + incremental state initialization so sliders, tabs, and chart filters never flicker or lose state during streaming.
- **Zero-`eval` Safe Sandbox**: Step-budgeted AST evaluator (blocks `__proto__`, `constructor`, `window`, `fetch`, `eval`, etc.), paired with URL sanitization and a strictly isolated `SandboxHtml` iframe (`allow-scripts`, no `allow-same-origin`).
- **Pluggable Domain Packs (0 Tokens When Off)**: `definePack` bundles component schemas, prompt guidelines, few-shot examples, and actions into one contract; **disabling a pack drops its prompt tokens to zero**.
- **Editorial Calm Design & Minimal Hover Toolbar**: Natively maps DeepSeek Harness `--dsw-alias-*` light/dark theme tokens and container queries. Hovering a card reveals a sleek floating pill:
  - **Reset**: shown only when interactive state diverges from initial values
  - **Copy**: exports live readable Markdown reflecting current state (not raw JSX)
  - **Fullscreen**: true `createPortal` fullscreen view (`Esc` to exit)
  - **Source**: hidden by default; enabled only via the plugin's debug switch
- **Native `dsh` Plugin Integration**: Provides an instant-save live settings panel via `plugins.bundle.config` and bridges `bi.drilldown`, `devops.*`, `finance.*`, `product.*`, `amc.*`, and `dsh.followup` actions directly back into the active conversation session (mutating actions are approval-gated by default).
- **Zero-API-Key Live Playground**: Deployed on [GitHub Pages](https://noname4me.github.io/dsh-intelligent-ui/) with a streaming playback simulator, live pack toggles, dynamic System Prompt preview, and AST inspector.

---

## 🧭 How It Works

```mermaid
flowchart LR
  A["PackRegistry\n(Zod Single Source of Truth)"] --> B["compileSystemPrompt\n(0 Tokens When Off · interpolate: false)"]
  B --> C["LLM Streaming Output\ndsh-ui / iui Fence"]
  C --> D["Fault-Tolerant Parser\n(Auto-close · Stable pathKey)"]
  D --> E["Zero-eval AST Evaluator\n(Step Budget · Isolated Sandbox)"]
  E --> F["React Interactive UI\n(Theme-aware · True Fullscreen)"]
  F -. "bi.drilldown / dsh.followup" .-> C
```

---

## 📦 Built-in 80 Components

### `@dsh-iui/pack-general` (31 General Primitives)

| Category | Components | Capabilities |
| :--- | :--- | :--- |
| **Layout & Typography** | `Stack` · `Grid` · `Card` · `Divider` · `Text` · `Badge` · `Callout` · `Quote` · `Markdown` | Container-query responsive grids, clean visual hierarchy, safe inline Markdown |
| **Data Display & Comparison** | `Metric` · `KeyValue` · `Progress` · `Compare` · `Table` · `BarList` · `CodeDiff` · `LinkCard` | KPI tiles, key-value lists, progress bars, side-by-side comparisons, rankings, diffs & link cards |
| **Narrative & Interaction** | `Timeline` · `Steps` · `Checklist` · `Accordion` · `Tabs` · `Tab` · `Quiz` | Centered timeline rail, step indicators, interactive checklists, accordions, tabs & quizzes |
| **Inputs & Escape Hatch** | `Slider` · `Toggle` · `Select` · `Input` · `SegmentedControl` · `Button` · `SandboxHtml` | Reactive calculators, segmented controls & CSP-isolated HTML/Canvas/SVG sandbox |

### `@dsh-iui/pack-bi` (14 BI Analytics Primitives)

| Component | Capabilities |
| :--- | :--- |
| `KpiCard` · `KpiGrid` | Single metric cards and responsive KPI grids with delta/trend styling and inline sparklines |
| `Chart` | Bar, stacked, line, area, pie, funnel, **dual-axis `combo`** & **4-quadrant `scatter`/bubble** charts with `referenceLine`, hover tooltips, legend toggles, `onSelect` **cross-filtering** & `bi.drilldown` |
| `WaterfallChart` | Attribution waterfall chart breaking down positive and negative drivers |
| `Heatmap` | 2D retention/correlation matrix with automatic color ramp and cell tooltips |
| `MetricTree` | Hierarchical DuPont/KPI driver tree with expand/collapse, operator/share/variance badges & per-node drill-down |
| `PivotTable` | Runtime row/col/measure/aggregation (`sum`/`avg`/`count`) pivot table with weighted totals & CSV export |
| `CohortTable` | Retention cohort triangle with sample sizes, smooth cobalt ramp, weighted-average row & hover tooltip |
| `BulletChart` | Goal/OKR attainment bullet chart with qualitative range bands, target marker & attainment % badge |
| `SankeyChart` | Pure SVG multi-stage flow/attribution Sankey diagram with auto-stage layout, Bezier ribbons & hover highlight |
| `InsightCard` | Anomaly alert & root-cause card with severity accent, delta badge, ranked drivers & one-click drill-down |
| `DataTable` | Typed columns, search, sorting, pagination (3–50 rows), summary row & **CSV export** |
| `FilterBar` | Multi-dimensional filter bar reactively linked to charts, KPIs, and tables |
| `SqlBlock` | SQL viewer with one-click copy and session-connected **`bi.drilldown` follow-up** |

### `@dsh-iui/pack-devops` (9 DevTools & Ops Primitives)

| Component | Capabilities |
| :--- | :--- |
| `ServiceTopology` | Auto-layered dependency graph (Kahn layout with cycle fallback), status/edge highlighting & `devops.inspect_service` |
| `TraceWaterfall` | Distributed trace waterfall with ms ruler, service colors, slow/error highlights & clickable span details |
| `ApiInspector` | HTTP/RPC inspector with Response/Request/Headers tabs, status tone badge & one-click Copy `curl` |
| `LogViewer` | Searchable log & stack-trace viewer with level chips, expandable stacks & **`devops.analyze_log` AI diagnosis** |
| `FileTree` | Recursive collapsible PR/repo file tree with diff badges, triggering `devops.inspect_file` on click |
| `SchemaErd` | Database ERD with PK/FK/nullable indicators and related-table highlighting |
| `SloCard` | SLO error-budget card showing target vs actual, budget bar & burn-rate badge |
| `MetricTimeSeries` | Pure SVG ops time-series with alert threshold lines, deploy annotations, legend toggles & hover crosshair |
| `Runbook` | Incident runbook with severity badge, step progress, copyable commands & **approval-gated `devops.run_step`** |

### `@dsh-iui/pack-finance` (9 Finance & Valuation Primitives)

| Component | Capabilities |
| :--- | :--- |
| `CandlestickChart` | OHLCV candlestick chart with volume sub-chart, MA toggles, `BrushRange` zoom, `cn`/`intl` colors & crosshair |
| `SensitivityMatrix` | 2D DCF/valuation sensitivity heatmap with `currentPrice` safety-margin diverging colors & diff toggle |
| `FinancialStatement` | Hierarchical income/balance/cashflow statement with Absolute / Common-size / YoY switching |
| `PortfolioAllocator` | Auto-normalizing weight sliders with per-asset lock, live Sharpe ratio & approval-gated `finance.draft_rebalance_order` |
| `ValuationBand` | PE/PB/PS historical percentile bands (P10–P90) with current percentile badge & tooltip |
| `CashflowSchedule` | Discounted cashflow schedule with interactive discount-rate slider computing live NPV, IRR & payback |
| `RiskReturnPlot` | Risk-return scatter & efficient frontier with collision-avoided labels & `finance.drilldown_ticker` |
| `MacroCalendar` | Macro & earnings event calendar with importance filter and beat/miss semantic coloring |
| `ComplianceDisclaimer` | Editorial Calm compliance footer with `dataAsOf`/`source` and approval-gated `finance.save_model_snapshot` |

### `@dsh-iui/pack-product` (8 Product & Delivery Primitives)

| Component | Capabilities |
| :--- | :--- |
| `GanttChart` | Roadmap Gantt with dependencies, milestones & today marker; approval-gated `product.sync_roadmap` |
| `DecisionMatrix` | Auto-normalized weighted option matrix with criterion sliders & `product.export_prd_section` |
| `PriorityMatrix` | RICE / value-vs-effort 4-quadrant scatter with horizon filter & approval-gated `product.create_issue` |
| `KanbanBoard` | WIP-enforced Sprint Kanban board with approval-gated `product.update_status` |
| `OkrTree` | Hierarchical O→KR alignment tree with confidence filter & weighted progress bars |
| `UserJourneyMap` | Stage swimlanes with smooth SVG sentiment curve, pain points & opportunity issue drafting |
| `ReleaseReadiness` | Go/No-Go release gate review grouped by QA/Security/Ops/Docs with blocker counts |
| `RaciMatrix` | Cross-team RACI matrix with single-Accountable (`A`) row validation |

### `@dsh-iui/pack-amc` (9 AMC Distressed Assets Primitives)

| Component | Capabilities |
| :--- | :--- |
| `IcMemoHeader` | IC/DD summary header with debt total, acquisition price/discount, base/down/up IRR, MOIC & approval-gated `amc.export_ic_memo` |
| `DebtCollateralGraph` | Layered creditor–debtor–guarantor–collateral–court penetration graph with `amc.inspect_asset` |
| `AssetPoolTranche` | Dual-mode corporate/retail pool ledger (`dataset()` compatible) with live discount/horizon/cost IRR sliders |
| `RecoveryWaterfall` | Priority-of-payment judicial waterfall (tax/fee → statutory → liens → ordinary) & payout badges |
| `JudicialTimeline` | Enforcement milestones with statute-of-limitations & seizure-renewal countdowns and `amc.escalate_risk` |
| `RestructuringCompare` | Debt restructuring option NPV comparison with live discount-rate slider & optimal highlight |
| `CollateralValuationCard` | 4-basis collateral valuation card (appraisal / 1st / 2nd / quick sale), defect tags & `amc.request_valuation_update` |
| `RecoveryCashflowMatrix` | Forecast vs actual recovery variance matrix with channel breakdown for corporate & retail reviews |
| `RiskAlertMatrix` | Post-investment/legal risk alert matrix (Critical/High/Medium filter) with approval-gated `amc.escalate_risk` |

See **[`docs/vertical-packs-roadmap.md`](./docs/vertical-packs-roadmap.md)** (Chinese) for the architectural blueprint covering Growth, Sales, STEM, Legal, and Supply Chain packs.

---

## 🚀 Quick Start

### 1. Try the Live Playground (No Install or API Key)

Open **[https://noname4me.github.io/dsh-intelligent-ui/](https://noname4me.github.io/dsh-intelligent-ui/)** to explore:
- **BI Quarterly Revenue & Retention Dashboard**: click bars to cross-filter `KpiGrid`, `WaterfallChart`, `Heatmap`, `DataTable`, and `SqlBlock`
- **BI Deep Attribution & Pivot Dashboard**: explore `InsightCard`, `MetricTree`, dual-axis `combo` / quadrant `scatter`, `BulletChart`, `PivotTable`, `CohortTable`, and `SankeyChart`
- **DevTools & Ops Incident War Room**: live `SloCard`, `MetricTimeSeries`, `ServiceTopology`, `TraceWaterfall`, `ApiInspector`, `LogViewer`, `FileTree`, `SchemaErd`, and approval-gated `Runbook`
- **AMC Distressed Assets Workbench**: corporate single-name penetration + retail batch `dataset("amc_retail_pool")` compatibility across all 9 `pack-amc` primitives
- **Finance Valuation Desk**: candlestick chart, DCF sensitivity matrix, financial statement, portfolio allocator, efficient frontier, and compliance disclaimer
- **Product Planning Hub**: OKR tree, Gantt roadmap, RICE priority matrix, weighted decision matrix, WIP Kanban, user journey, release readiness, and RACI matrix
- **Interactive Mortgage Calculator**: drag sliders to recalculate live without losing state while streaming
- **Learning & Comparison Demos**: `Quiz`, `Timeline`, `Steps`, `Compare`, `Tabs`
- **Isolated `SandboxHtml` Physics Demo**: live Canvas animation inside a network-less, non-same-origin iframe
- **Fault-Tolerance Scenarios** & **live System Prompt token diffing when toggling packs**

### 2. Install into DeepSeek Harness (`dsh >= 0.3.0`)

**Option A: GitHub Release Tarball (Zero Config)**

All internal `@dsh-iui/*` packages and `zod` are bundled with zero `workspace:*` residue. Grab the latest release from [Releases](https://github.com/NoName4Me/dsh-intelligent-ui/releases):

```bash
dsh plugin --profile web add https://github.com/NoName4Me/dsh-intelligent-ui/releases/download/v0.2.0/jonge-dsh-intelligent-ui-0.2.0.tgz
```

**Option B: Local One-Command Dev Setup (Contributors)**

```bash
git clone https://github.com/NoName4Me/dsh-intelligent-ui.git
cd dsh-intelligent-ui
pnpm install
pnpm dev
```

`pnpm dev` builds all packages, checks `~/.dsh/profiles/web/package.json`, auto-links `@jonge/dsh-intelligent-ui` if missing, and launches `esbuild --watch` alongside `dsh web` (forward args with `pnpm dev -- --port 3080 --no-open`).

Manual install / uninstall:

```bash
pnpm install:dsh
pnpm uninstall:dsh
```

### 3. Development Commands

```bash
pnpm build            # Build all packages, dsh plugin & playground
pnpm test             # Run unit tests (rendering, safety, streaming, settings UI)
pnpm typecheck        # Strict TypeScript check across workspace
pnpm dev:playground   # Start local Playground (http://localhost:5178)
pnpm dsh:check        # Inspect composed Host config
```

---

## ⚙️ Plugin Settings

Navigate to **Plugins → `@jonge/dsh-intelligent-ui` → 智能 UI 配置** in the `dsh` sidebar. Every toggle saves immediately and hot-reloads without restarting:

| Setting | Default | Description |
| :--- | :---: | :--- |
| `enabled` | `true` | Master switch for `dsh-ui` / `iui` rendering and system prompt injection |
| `promptMode` | `progressive` | Prompt disclosure mode: `progressive` (keeps general resident and wakes vertical packs via intent, tool sniffing, or `intelligent_ui_activate_pack`) or `full` (always expand all enabled packs) |
| `packs.general` | `true` | General conversation pack (31 primitives) |
| `packs.bi` | `true` | BI analytics pack (14 primitives; 0 prompt tokens when disabled) |
| `packs.devops` | `true` | DevTools & Ops pack (9 primitives; 0 prompt tokens when disabled) |
| `packs.finance` | `true` | Finance & Valuation pack (9 primitives; 0 prompt tokens when disabled) |
| `packs.product` | `true` | Product & Delivery pack (8 primitives; 0 prompt tokens when disabled) |
| `packs.amc` | `true` | AMC Distressed Assets pack (9 primitives; 0 prompt tokens when disabled) |
| `showSourceToggle` | `false` | Show the `Source` debug button in the hover toolbar (decoupled from global developer view) |

> **Host Dataset Bridge (`dataset("<id>")`)**: The Host exposes `ctx.intelligentUi.publishDataset(sessionId, input)`, the `intelligent_ui_publish_dataset` tool, and the authenticated read-only endpoint `GET /api/intelligent-ui/datasets`. Generated `dsh-ui` blocks reference `dataset("q4_orders")` without inlining huge JSON arrays; the Client lazily hydrates rows with session isolation, 10k-row / 5MB limits, shallow-frozen read-only views, and LRU/TTL eviction.

---

## 🧩 Extending with Custom Packs

Any vertical domain pack (e.g. `pack-devops`, `pack-finance`) implements the same `definePack` contract:

```ts
import { definePack } from '@dsh-iui/core'

export const devopsPack = definePack({
  id: 'devops',
  name: 'DevOps',
  description: 'Deployments, logs & incident diagnostics',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 30,
  components: [/* Zod prop schemas + React renderers */],
  promptGuidelines: ['Highlight crashing pods and restart counts first.'],
  fewShotExamples: [],
})

// Host hot-registration:   ctx.intelligentUi.registerPack(devopsPack)
// Client hot-registration: ctx.intelligentUiClient.registerPack(devopsPack)
```

---

## 🗂 Repository Structure

```text
.
├── packages/
│   ├── core/          # @dsh-iui/core — Catalog, prompt compiler, streaming parser, zero-eval AST evaluator, renderer & styles
│   ├── viz/           # @dsh-iui/viz — Zero-dep SVG chart & financial math kernel (scales, format, NPV/IRR, ChartFrame, BrushRange, layout)
│   ├── pack-general/  # @dsh-iui/pack-general — 31 general conversation primitives & SandboxHtml
│   ├── pack-bi/       # @dsh-iui/pack-bi — 14 BI analytics primitives, styles, drilldown & CSV export
│   ├── pack-devops/   # @dsh-iui/pack-devops — 9 DevTools & Ops primitives, styles & approval-gated Runbook
│   ├── pack-finance/  # @dsh-iui/pack-finance — 9 Finance & Valuation primitives
│   ├── pack-product/  # @dsh-iui/pack-product — 8 Product & Delivery primitives
│   ├── pack-amc/      # @dsh-iui/pack-amc — 9 AMC Distressed Assets primitives
│   └── dsh-plugin/    # @jonge/dsh-intelligent-ui — DeepSeek Harness Host + Browser Client Cordis plugin
├── apps/
│   └── playground/    # Static interactive workbench (deployed to GitHub Pages)
├── docs/
│   ├── assets/        # README visual assets
│   ├── design-spec.md # Editorial Calm design & interaction specification
│   └── vertical-packs-roadmap.md # Architectural blueprint & roadmap for vertical domain packs
├── scripts/
│   └── dev-dsh.mjs    # Build, auto-link & launch dsh web in one command
└── .github/workflows/ # CI / GitHub Pages / GitHub Release (+ optional npm OIDC)
```

---

## 📄 License

Licensed under the [MIT License](./LICENSE) · Copyright © 2026 [NoName4Me](https://github.com/NoName4Me)

# dsh-intelligent-ui

面向 **DeepSeek Harness（`dsh` 0.3.0+）** 的流式、安全、可插拔 Generative UI 系统，灵感来自 OpenAI 的 [How we built Intelligent UI in ChatGPT](https://openai.com/index/how-we-built-intelligent-ui/)，并融合了 Google A2UI、OpenUI、MCP Apps 与 Vercel `json-render` 的工程经验。

## 目录结构

```text
packages/
├── core/          # @dsh-iui/core — Catalog、Prompt 编译器、流式容错 JSX+State 解析器、零 eval 安全 AST 求值器、React 渲染器
├── pack-general/  # @dsh-iui/pack-general — 通用对话原语（19 个高默认值组件）
├── pack-bi/       # @dsh-iui/pack-bi — 首个垂直领域包：BI 数据分析（KpiGrid / Chart / DataTable / FilterBar / SqlBlock）
└── dsh-plugin/    # @jonge/dsh-intelligent-ui — DeepSeek Harness Host + Browser Client Cordis 插件
apps/
└── playground/    # 独立交互工作台：流式模拟器、实时领域包开关、动态 Prompt 预览、AST 诊断
```

## 快速开始

### 1. 安装、测试与构建

```bash
pnpm install
pnpm test           # 单元测试与渲染/安全/流式回归测试
pnpm typecheck      # 全量 TypeScript 严格检查
pnpm build          # 构建全部包、dsh 插件与 playground
```

### 2. 一键启动 `dsh` Web 并自动挂载本插件（推荐）

```bash
pnpm dev
```

`pnpm dev` 会先构建全部包，检查 `~/.dsh/profiles/web/package.json`：若尚未安装 `@jonge/dsh-intelligent-ui`，会自动执行 `dsh plugin --profile web add link:<repo>/packages/dsh-plugin` 将插件挂载到 `web` profile（使其直接出现在 **设置 → 插件** 列表中并支持热更新配置），然后并行启动 `esbuild --watch` 与 `dsh web`。

如需手动安装或卸载：

```bash
pnpm install:dsh
pnpm uninstall:dsh
```

> 透传参数示例：`pnpm dev -- --port 3080 --no-open`

### 3. 启动独立 Playground（无需 API Key）

```bash
pnpm dev:playground
```

打开 `http://localhost:5178`，可以实时体验：
- **BI 季度营收与漏斗分析看板**：`FilterBar` 联动 `KpiGrid` / `Chart` / `DataTable` / `SqlBlock` 下钻与 CSV 导出
- **房贷/理财交互试算器**：拖动滑块实时计算，且流式播放过程中不丢失本地状态
- **技术方案并排对比**：`Compare` + `Tabs` + `Progress`
- **残缺语法容错测试**：未知标签、非法 Props、未闭合流式标签平滑降级
- **左侧开关 `pack-bi`**：右侧「动态 System Prompt」中 BI 组件和 token 实时归零/恢复

### 3. 接入 DeepSeek Harness (`dsh`)

> **说明**：`dsh-client-modules` 仅扫描裸包名（如 `@jonge/dsh-intelligent-ui`）的 `./client` 浏览器半边；因此验证 Host 配置可用 `dsh-dev.patch.yml`，完整体验 Web UI 建议通过 `dsh plugin add` 安装本地包。

**仅验证 Host 配置组合（不修改个人 `~/.dsh/profiles/web`）：**

```bash
pnpm dsh:check
```

**完整安装到 `dsh` Web Profile（同时激活 Host Prompt 注入 + 浏览器端 `dsh-ui` / `iui` 栅栏渲染）：**

```bash
dsh plugin --profile web add file:/Users/liuhongmei/jonge/self/dsh-intelligent-ui/packages/dsh-plugin
dsh web
```

> `packages/dsh-plugin/package.json` 已声明 `"engines": { "dsh": ">=0.3.0-0" }`，兼容 `dsh` 0.3.0 及以上版本（如果本地仍是 `0.2.2-rc.5`，需要升级 `dsh` 或通过 `dsh plugin allow-version` 临时豁免）。

## 如何扩展新的垂直领域包（例如 `pack-devops`）

架构上任何垂直包都实现同一套四位一体契约（`definePack`）：

1. `components`：用 Zod 定义 props 的强默认值组件（单一真相源：同时驱动 Prompt、校验、渲染）
2. `promptGuidelines` & `fewShotExamples`：仅在该包启用时注入（关闭时 0 token）
3. `actions`：通过 `emitAction` / `action(name, payload)` 桥接到宿主
4. 通过 Cordis `ctx.intelligentUi.registerPack(pack)`（Host）与 `ctx.intelligentUiClient.registerPack(pack)`（Client）热插拔注册

## 安全与流式设计

- **零 `eval` / `new Function`**：使用自研 AST 解释器，禁止访问 `__proto__`、`constructor`、`window`、`fetch`、`eval` 等，并带步数预算限制。
- **URL 白名单**：`sanitizeUrl` 拦截 `javascript:` 与任意 `data:` URL。
- **Prompt 防误插值**：向 `ctx.systemPrompt.section` 注册时显式设置 `interpolate: false`，防止 JSX `{...}` 被模板引擎误解析。
- **流式不闪烁 & 状态保活**：容错解析器自动闭合未完成标签、忽略尾部残缺节点，并用稳定 `pathKey` 与增量状态初始化保证用户交互过的滑块/筛选状态不被后续 token 覆盖。
- **主题原生适配**：CSS 变量 `--dsh-iui-*` 自动映射到 DeepSeek Harness 的 `--dsw-alias-*` 变量，兼容浅色与深色主题。

/**
 * @jonge/dsh-intelligent-ui — Host half for DeepSeek Harness (dsh 0.3.0+).
 *
 * Provides:
 * - `ctx.intelligentUi` Cordis service so any external plugin can hot-register vertical UI packs
 *   and publish session-scoped tabular datasets (`dataset("<id>")`).
 * - Live `Volatile` Schemastery config toggles (`enabled`, `promptMode`, `packs.*`, `showSourceToggle`).
 * - Dynamic `ctx.systemPrompt.section` contribution (`interpolate: false` so JSX braces are preserved literally)
 *   with progressive 3-tier pack disclosure (L1 resident, L2 tool-sniff/keyword/session, L3 1-line summary).
 * - Optional Host tools (`intelligent_ui_activate_pack`, `intelligent_ui_publish_dataset`) when `ctx.tools` is mounted.
 * - Optional authenticated HTTP dataset endpoint (`GET /api/intelligent-ui/datasets`) when `ctx.webServer` is mounted.
 */
import z from '@deepseek-ai/schemastery'
import {
  compileSystemPrompt,
  DatasetStore,
  PackRegistry,
  type DomainPack,
  type PublishDatasetInput,
} from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { devopsPack } from '@dsh-iui/pack-devops'
import { financePack } from '@dsh-iui/pack-finance'
import { productPack } from '@dsh-iui/pack-product'
import { amcPack } from '@dsh-iui/pack-amc'
import {
  DATASET_ROUTE_PATH,
  normalizeConfig,
  type CompilePromptContext,
  type IntelligentUiHostConfig,
  type IntelligentUiService,
} from './shared.js'

export const name = 'intelligent-ui'

/** Minimal structural Cordis context type so this package compiles standalone outside dsh monorepo. */
export interface MinimalHostContext {
  effect(fn: () => (() => void) | void, label?: string): void
  on(event: string, listener: (...args: any[]) => any): () => void
  emit?(event: string, ...args: any[]): void
  inject(deps: string[], callback: (child: any) => void): void
  get(service: string): any
  provide?(name: string, value: any): void
  logger?: {
    info?: (...args: any[]) => void
    warn?: (...args: any[]) => void
  }
  systemPrompt?: {
    section(def: {
      name: string
      order: number
      text: string | ((ctx: any) => string)
      interpolate?: boolean
    }): () => void
  }
  intelligentUi?: IntelligentUiService
}

export const Config = z.object({
  enabled: z.boolean().default(true).description('启用智能 UI（渲染 dsh-ui / iui 交互块并注入系统提示词）').volatile(),
  promptMode: z
    .union([z.const('progressive'), z.const('full')])
    .default('progressive')
    .description('提示词披露模式：progressive（按需唤醒垂直包，省 Token）或 full（全量展开所有开启包）')
    .volatile(),
  packs: z.object({
    general: z.boolean().default(true).description('通用对话包（时间线、对比、计算器、Quiz、沙盒 HTML 等 31 个原语）'),
    bi: z.boolean().default(true).description('BI 数据分析包（KPI、双轴/散点图表、指标树、透视表、留存队列、子弹图、桑基图、归因卡片、明细表、SQL 下钻等 14 个原语）'),
    devops: z.boolean().default(true).description('DevTools & Ops 研发运维包（服务拓扑、链路瀑布、API 调试、日志诊断、文件树、Schema ERD、SLO、监控时序、Runbook 等 9 个原语）'),
    finance: z.boolean().default(true).description('金融投研与估值包（K 线、DCF 敏感性矩阵、财务三表、资产配置、估值分位带、现金流折现、风险收益前沿、宏观日历、合规声明等 9 个原语）'),
    product: z.boolean().default(true).description('产品规划与交付包（甘特图、加权决策矩阵、RICE 四象限、WIP 看板、OKR 树、用户旅程、发布门禁、RACI 矩阵等 8 个原语）'),
    amc: z.boolean().default(true).description('AMC 不良资产处置包（投决摘要、债权担保穿透、双模式资产包 IRR 试算、清收瀑布、司法时效、债务重组对比、抵质押估值、清收矩阵、风险预警等 9 个原语）'),
  }).default({ general: true, bi: true, devops: true, finance: true, product: true, amc: true }).description('领域组件包开关（关闭后对应提示词零 Token 开销）').volatile(),
  showSourceToggle: z.boolean().default(false).description('在组件右上角悬浮工具栏显示「源码」切换按钮（仅用于调试查看生成代码）').volatile(),
})

export type Config = IntelligentUiHostConfig

export const PROMPT_SECTION_NAME = 'intelligent-ui:catalog'
/** Placed after core tool definitions (1000..1900) so tool choices remain authoritative. */
export const PROMPT_SECTION_ORDER = 2200

const DEFAULT_SESSION_KEY = 'default'

function extractSessionId(assembleCtx: any): string {
  const sid = assembleCtx?.session?.id
  if (typeof sid === 'string' && sid.trim().length > 0) return sid
  return DEFAULT_SESSION_KEY
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const block of content) {
    if (block && typeof block === 'object' && (block as any).type === 'text' && typeof (block as any).text === 'string') {
      parts.push((block as any).text)
    }
  }
  return parts.join(' ')
}

function extractRecentUserText(assembleCtx: any): string {
  try {
    const session = assembleCtx?.session
    if (!session) return ''
    const events: unknown[] | undefined =
      typeof session.snapshotEvents === 'function'
        ? session.snapshotEvents()
        : Array.isArray(session.events)
          ? session.events
          : undefined
    if (!events || events.length === 0) return ''

    const collected: string[] = []
    for (let i = events.length - 1; i >= 0 && collected.length < 3; i -= 1) {
      const evt = events[i] as any
      if (!evt || typeof evt !== 'object') continue
      if (evt.kind === 'user/message' || evt.type === 'user/message' || evt.role === 'user') {
        const text = extractTextFromContent(evt.data?.content ?? evt.payload?.content ?? evt.content)
        if (text.trim()) collected.push(text.trim())
      }
    }
    return collected.reverse().join('\n').slice(0, 2000)
  } catch {
    return ''
  }
}

function extractAvailableToolNames(ctx: MinimalHostContext, assembleCtx: any): string[] {
  try {
    const tools = ctx.get('tools')
    if (!tools || typeof tools.getAll !== 'function') return []
    const list = tools.getAll(assembleCtx?.scope)
    if (!Array.isArray(list)) return []
    return list
      .map((entry: any) => (entry && typeof entry.name === 'string' ? entry.name : ''))
      .filter((name: string) => name.length > 0 && !name.startsWith('intelligent_ui_'))
  } catch {
    return []
  }
}

/** Pure handler for `GET /api/intelligent-ui/datasets` (exported for deterministic unit tests). */
export function handleDatasetHttpRequest(
  store: DatasetStore,
  reqUrl: string,
  method = 'GET',
): { status: number; body: unknown } {
  if (method.toUpperCase() !== 'GET') {
    return { status: 405, body: { error: 'method_not_allowed' } }
  }
  let parsed: URL
  try {
    parsed = new URL(reqUrl, 'http://localhost')
  } catch {
    return { status: 400, body: { error: 'invalid_url' } }
  }
  const sessionId = parsed.searchParams.get('sessionId')?.trim()
  if (!sessionId) {
    return { status: 400, body: { error: 'missing_session_id' } }
  }
  const id = parsed.searchParams.get('id')?.trim()
  if (id) {
    const envelope = store.get(sessionId, id)
    if (!envelope) return { status: 404, body: { error: 'dataset_not_found' } }
    return { status: 200, body: { envelope } }
  }
  return { status: 200, body: { summaries: store.listSummaries(sessionId) } }
}

export function apply(ctx: MinimalHostContext, config?: Partial<IntelligentUiHostConfig>): void {
  const registry = new PackRegistry()
  const datasetStore = new DatasetStore()
  const sessionActivatedPacks = new Map<string, Set<string>>()

  const syncConfigToRegistry = () => {
    const snap = normalizeConfig(config)
    for (const pack of registry.getAllPacks()) {
      const explicit = Object.prototype.hasOwnProperty.call(snap.packs, pack.id)
        ? snap.packs[pack.id]
        : pack.defaultEnabled
      registry.setPackEnabled(pack.id, snap.enabled && explicit)
    }
  }

  // Register built-in packs; external Cordis plugins can call `ctx.intelligentUi.registerPack(...)`.
  ctx.effect(() => registry.registerPack(generalPack), 'intelligent-ui:pack-general')
  ctx.effect(() => registry.registerPack(biPack), 'intelligent-ui:pack-bi')
  ctx.effect(() => registry.registerPack(devopsPack), 'intelligent-ui:pack-devops')
  ctx.effect(() => registry.registerPack(financePack), 'intelligent-ui:pack-finance')
  ctx.effect(() => registry.registerPack(productPack), 'intelligent-ui:pack-product')
  ctx.effect(() => registry.registerPack(amcPack), 'intelligent-ui:pack-amc')
  syncConfigToRegistry()

  const service: IntelligentUiService = {
    registerPack(pack: DomainPack, initialEnabled?: boolean) {
      const snap = normalizeConfig(config)
      const shouldEnable =
        initialEnabled ??
        (Object.prototype.hasOwnProperty.call(snap.packs, pack.id) ? snap.packs[pack.id] : pack.defaultEnabled)
      const dispose = registry.registerPack(pack, snap.enabled && shouldEnable)
      return dispose
    },
    setPackEnabled(id: string, enabled: boolean) {
      registry.setPackEnabled(id, enabled)
    },
    getEnabledPackIds() {
      return registry.getEnabledPacks().map((p) => p.id)
    },
    activatePackForSession(sessionId: string, packId: string) {
      syncConfigToRegistry()
      if (!registry.isPackEnabled(packId)) return false
      let set = sessionActivatedPacks.get(sessionId)
      if (!set) {
        set = new Set()
        sessionActivatedPacks.set(sessionId, set)
      }
      set.add(packId)
      ctx.emit?.('system-prompt/change')
      return true
    },
    getSessionActivatedPackIds(sessionId: string) {
      const set = sessionActivatedPacks.get(sessionId)
      return set ? Array.from(set) : []
    },
    publishDataset(sessionId: string, input: PublishDatasetInput) {
      return datasetStore.put(sessionId, input)
    },
    getDataset(sessionId: string, id: string) {
      return datasetStore.get(sessionId, id)
    },
    listDatasetSummaries(sessionId: string) {
      return datasetStore.listSummaries(sessionId)
    },
    clearSession(sessionId: string) {
      sessionActivatedPacks.delete(sessionId)
      datasetStore.clearSession(sessionId)
    },
    compilePrompt(promptContext?: CompilePromptContext) {
      const snap = normalizeConfig(config)
      if (!snap.enabled) return ''
      const sessionId = promptContext?.sessionId ?? DEFAULT_SESSION_KEY
      return compileSystemPrompt(registry, {
        fenceTag: 'dsh-ui',
        includeExamples: true,
        includeDisabledSummaries: false,
        disclosureMode: snap.promptMode,
        routing: {
          recentUserText: promptContext?.recentUserText,
          availableToolNames: promptContext?.availableToolNames,
          sessionActivatedPackIds: service.getSessionActivatedPackIds(sessionId),
        },
        availableDatasets: datasetStore.listSummaries(sessionId),
      }).text
    },
  }

  // Expose service on context (Cordis 4.2+ forbids assigning a property without `provide`).
  if (typeof ctx.provide === 'function') {
    ctx.provide('intelligentUi', service)
  } else {
    ctx.intelligentUi = service
  }

  // Live config updates via dsh Settings / ConfigEditor volatile HMR.
  ctx.on('loader/volatile-update', () => {
    syncConfigToRegistry()
  })

  // Contribute the dynamic system prompt slice when `systemPrompt` service is available.
  const mountPrompt = (sp: NonNullable<MinimalHostContext['systemPrompt']>) => {
    ctx.effect(
      () =>
        sp.section({
          name: PROMPT_SECTION_NAME,
          order: PROMPT_SECTION_ORDER,
          // CRITICAL: disable template interpolation so JSX `{...}` / `{{...}}` stays literal.
          interpolate: false,
          text: (assembleCtx: any) => {
            syncConfigToRegistry()
            return service.compilePrompt({
              sessionId: extractSessionId(assembleCtx),
              recentUserText: extractRecentUserText(assembleCtx),
              availableToolNames: extractAvailableToolNames(ctx, assembleCtx),
            })
          },
        }),
      'intelligent-ui:system-prompt',
    )
  }

  const existingSp = ctx.get('systemPrompt') ?? null
  if (existingSp) {
    mountPrompt(existingSp)
  } else {
    ctx.inject(['systemPrompt'], (child) => {
      const injectedSp = typeof child.get === 'function' ? child.get('systemPrompt') : child.systemPrompt
      if (injectedSp) mountPrompt(injectedSp)
    })
  }

  // Register optional lightweight Host tools for on-demand pack activation & dataset publishing.
  const mountTools = (toolsService: any) => {
    if (!toolsService || typeof toolsService.register !== 'function') return
    const jsonOutput = {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }],
    }

    ctx.effect(
      () =>
        toolsService.register({
          name: 'intelligent_ui_activate_pack',
          host: 'independent',
          description:
            'Load the full component schema and guidelines for a deferred Intelligent UI domain pack (e.g. "bi", "devops", "finance", "product", "amc") into the current session.',
          parameters: {
            type: 'object',
            properties: {
              packId: {
                type: 'string',
                description: 'Domain pack id listed under Available On-Demand Domain Packs.',
              },
            },
            required: ['packId'],
          },
          output: jsonOutput,
          isConcurrencySafe: () => true,
          async execute(args: { packId?: string }, exec: any) {
            const packId = typeof args?.packId === 'string' ? args.packId.trim() : ''
            const sessionId = typeof exec?.agent?.id === 'string' ? exec.agent.id : DEFAULT_SESSION_KEY
            const activated = packId ? service.activatePackForSession(sessionId, packId) : false
            return {
              activated,
              packId,
              enabledPackIds: service.getEnabledPackIds(),
              sessionActivatedPackIds: service.getSessionActivatedPackIds(sessionId),
              message: activated
                ? `Activated pack "${packId}" for this session. Its full schema is now available.`
                : `Pack "${packId}" is not registered or is disabled in plugin settings.`,
            }
          },
        }),
      'intelligent-ui:tool-activate-pack',
    )

    ctx.effect(
      () =>
        toolsService.register({
          name: 'intelligent_ui_publish_dataset',
          host: 'independent',
          description:
            'Store tabular rows in the session DatasetStore so `dsh-ui` blocks can reference them via `dataset("<id>")` without inlining large JSON arrays.',
          parameters: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Optional dataset handle (alphanumeric, ".", "_", "-").' },
              title: { type: 'string', description: 'Human-readable title.' },
              source: { type: 'string', description: 'Origin label (e.g. "postgres:analytics", "csv:orders").' },
              dataAsOf: { type: 'string', description: 'Optional ISO timestamp describing data freshness.' },
              rows: { type: 'array', items: { type: 'object' }, description: 'Array of row objects.' },
            },
            required: ['rows'],
          },
          output: jsonOutput,
          isConcurrencySafe: () => true,
          async execute(args: PublishDatasetInput, exec: any) {
            const sessionId = typeof exec?.agent?.id === 'string' ? exec.agent.id : DEFAULT_SESSION_KEY
            const envelope = service.publishDataset(sessionId, {
              id: args?.id,
              title: args?.title,
              source: args?.source,
              dataAsOf: args?.dataAsOf,
              rows: Array.isArray(args?.rows) ? args.rows : [],
            })
            return {
              id: envelope.id,
              title: envelope.title,
              source: envelope.source,
              dataAsOf: envelope.dataAsOf,
              rowCount: envelope.rowCount,
              columns: envelope.columns,
              truncated: envelope.truncated,
              usage: `dataset("${envelope.id}")`,
            }
          },
        }),
      'intelligent-ui:tool-publish-dataset',
    )
  }

  const existingTools = ctx.get('tools') ?? null
  if (existingTools) {
    mountTools(existingTools)
  } else {
    ctx.inject(['tools'], (child) => {
      const injectedTools = typeof child.get === 'function' ? child.get('tools') : child.tools
      if (injectedTools) mountTools(injectedTools)
    })
  }

  // Register authenticated HTTP route for client-side lazy hydration of `dataset("<id>")`.
  const mountWebRoute = (webServer: any) => {
    if (!webServer || typeof webServer.register !== 'function') return
    ctx.effect(
      () =>
        webServer.register({
          kind: 'prefix',
          path: DATASET_ROUTE_PATH,
          auth: 'required',
          handler: (req: any, res: any) => {
            const result = handleDatasetHttpRequest(datasetStore, req?.url ?? '/', req?.method ?? 'GET')
            res.statusCode = result.status
            res.setHeader?.('content-type', 'application/json; charset=utf-8')
            res.setHeader?.('cache-control', 'no-store')
            res.end(JSON.stringify(result.body))
          },
        }),
      'intelligent-ui:dataset-route',
    )
  }

  const existingWebServer = ctx.get('webServer') ?? null
  if (existingWebServer) {
    mountWebRoute(existingWebServer)
  } else {
    ctx.inject(['webServer'], (child) => {
      const injectedWs = typeof child.get === 'function' ? child.get('webServer') : child.webServer
      if (injectedWs) mountWebRoute(injectedWs)
    })
  }

  // Mark custom `plugins.bundle.config` UI as authoritative so future auto-form clients do not duplicate it.
  ctx.inject(['settings'], (child) => {
    const settings = typeof child.get === 'function' ? child.get('settings') : child.settings
    if (typeof settings?.configure === 'function') {
      child.effect(() => settings.configure({ auto: false }, (ctx as any).fiber))
    }
  })
}

export {
  generalPack,
  biPack,
  devopsPack,
  financePack,
  productPack,
  amcPack,
  PackRegistry,
  compileSystemPrompt,
  DatasetStore,
  DATASET_ROUTE_PATH,
}
export type { DomainPack }
export type { CompilePromptContext, IntelligentUiConfigSnapshot, IntelligentUiService } from './shared.js'

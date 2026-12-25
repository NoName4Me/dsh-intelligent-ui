/**
 * @jonge/dsh-intelligent-ui — Browser Client entry for DeepSeek Harness (dsh 0.3.0+).
 *
 * Mounts language-keyed Markdown fence layers (`dsh-ui` and `iui`) into
 * `conversation.chat.markdown.fence`, injects scoped CSS with clean disposal,
 * subscribes to live Settings updates via `ctx.configForms.get('intelligent-ui')`,
 * and routes `bi.drilldown` / `dsh.followup` directly into the active dsh session.
 */
import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { PackRegistry, type DomainPack, type UiActionEvent } from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { devopsPack } from '@dsh-iui/pack-devops'
import { financePack } from '@dsh-iui/pack-finance'
import { productPack } from '@dsh-iui/pack-product'
import { amcPack } from '@dsh-iui/pack-amc'
import { IntelligentUiFence, type ActionFeedback } from './FenceRenderer.js'
import { PluginSettings, type ConfigFormLike } from './PluginSettings.js'
import { DATASET_ROUTE_PATH, DEFAULT_CONFIG, type IntelligentUiConfigSnapshot } from '../shared.js'

declare const __DSH_IUI_CSS__: string
declare const __DSH_IUI_PLUGIN_ID__: string

interface SessionPromptResult {
  ok?: boolean
  error?: { message?: string }
}

interface DshSessionLike {
  prompt?(content: Array<{ type: 'text'; text: string }>, mode?: string): Promise<SessionPromptResult>
}

interface DshSessionsService {
  binding?(sessionId: string): { session?: DshSessionLike } | undefined
}

interface DshUiConversationService {
  sendSession?(session: DshSessionLike, text: string, attachments?: unknown[], mode?: string): Promise<{ kind?: string }>
}

export interface ClientContext {
  slots: {
    inject(slotName: string, factory: () => (() => void) | Generator<() => void>): void
    register(
      meta: {
        name: string
        key: string
        id?: string
        inject?: (sessionId?: string) => Record<string, unknown>
      },
      component: (props: any) => ReactNode,
    ): () => void
  }
  configForms?: {
    get<T>(entryId: string): ConfigFormLike<T>
  }
  get?(service: string): any
  inject?(deps: string[], callback: (child: any) => void): void
  effect(fn: () => (() => void) | void, label?: string): void
  provide?(name: string, value: unknown): void
  intelligentUiClient?: {
    registerPack(pack: DomainPack, initialEnabled?: boolean): () => void
    setPackEnabled(id: string, enabled: boolean): void
    setDataset(id: string, rows: unknown[]): void
    clearDatasets(): void
    registry: PackRegistry
  }
}

export const inject = ['slots']

const STYLE_TAG_ID = 'dsh-intelligent-ui-styles'

function injectStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (document.getElementById(STYLE_TAG_ID)) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_TAG_ID
  style.dataset.plugin = typeof __DSH_IUI_PLUGIN_ID__ === 'string' ? __DSH_IUI_PLUGIN_ID__ : '@jonge/dsh-intelligent-ui'
  style.textContent = typeof __DSH_IUI_CSS__ === 'string' ? __DSH_IUI_CSS__ : ''
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}

function readClientConfig(raw: unknown): IntelligentUiConfigSnapshot {
  if (!raw || typeof raw !== 'object') return DEFAULT_CONFIG
  const obj = raw as Partial<IntelligentUiConfigSnapshot>
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_CONFIG.enabled,
    promptMode: obj.promptMode === 'full' ? 'full' : DEFAULT_CONFIG.promptMode,
    showSourceToggle:
      typeof obj.showSourceToggle === 'boolean' ? obj.showSourceToggle : DEFAULT_CONFIG.showSourceToggle,
    packs: {
      general: obj.packs?.general ?? DEFAULT_CONFIG.packs.general,
      bi: obj.packs?.bi ?? DEFAULT_CONFIG.packs.bi,
      devops: obj.packs?.devops ?? DEFAULT_CONFIG.packs.devops,
      finance: obj.packs?.finance ?? DEFAULT_CONFIG.packs.finance,
      product: obj.packs?.product ?? DEFAULT_CONFIG.packs.product,
      amc: obj.packs?.amc ?? DEFAULT_CONFIG.packs.amc,
      ...(obj.packs ?? {}),
    },
  }
}

/**
 * Send a follow-up prompt into the active dsh session (optimistic echo via
 * `uiConversation.sendSession` when available, else `session.prompt`).
 */
export async function sendSessionFollowup(
  ctx: ClientContext,
  sessionId: string | undefined,
  text: string,
): Promise<{ sent: boolean; reason?: string }> {
  const trimmed = text.trim()
  if (!trimmed) return { sent: false, reason: 'empty prompt' }
  if (!sessionId) return { sent: false, reason: 'no active session' }

  const sessions = ctx.get?.('sessions') as DshSessionsService | undefined
  const binding = sessions?.binding?.(sessionId)
  const session = binding?.session
  if (!session) return { sent: false, reason: 'session binding unavailable' }

  try {
    const uiConversation = ctx.get?.('uiConversation') as DshUiConversationService | undefined
    if (typeof uiConversation?.sendSession === 'function') {
      const outcome = await uiConversation.sendSession(session, trimmed, [], 'queue')
      if (!outcome || outcome.kind === 'success') return { sent: true }
      return { sent: false, reason: outcome.kind }
    }
    if (typeof session.prompt === 'function') {
      const res = await session.prompt([{ type: 'text', text: trimmed }], 'queue')
      if (res?.ok === false) return { sent: false, reason: res.error?.message ?? 'prompt rejected' }
      return { sent: true }
    }
    return { sent: false, reason: 'prompt API unavailable' }
  } catch (err) {
    return { sent: false, reason: (err as Error).message }
  }
}

export async function dispatchClientAction(
  event: UiActionEvent,
  sendFollowup?: (text: string) => Promise<{ sent: boolean; reason?: string }>,
): Promise<ActionFeedback | void> {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dsh-intelligent-ui:action', { detail: event }))
  }

  if (event.name === 'bi.drilldown') {
    const payload = event.payload as { title?: string; sql?: string; prompt?: string } | undefined
    const text =
      payload?.prompt ??
      `请基于查询「${payload?.title ?? 'SQL 查询'}」做进一步下钻分析。\n\n\`\`\`sql\n${payload?.sql ?? ''}\n\`\`\``
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已发送下钻追问', tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'devops.inspect_service') {
    const payload = event.payload as { id?: string; label?: string; status?: string; kind?: string } | undefined
    const svc = payload?.label ?? payload?.id ?? '目标服务'
    const text = `请排查服务「${svc}」（类型：${payload?.kind ?? 'service'}，当前状态：${payload?.status ?? 'unknown'}）的健康状况、近期异常日志及关键指标。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: `已发送服务排查：${svc}`, tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'devops.inspect_file') {
    const payload = event.payload as { path?: string; name?: string; status?: string; note?: string } | undefined
    const filePath = payload?.path ?? payload?.name ?? '目标文件'
    const text = `请审查并分析文件 \`${filePath}\`${payload?.status ? `（变更状态：${payload.status}）` : ''} 的实现细节与潜在风险。${payload?.note ? `\n备注：${payload.note}` : ''}`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: `已发送文件审查：${payload?.name ?? filePath}`, tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'devops.analyze_log') {
    const payload = event.payload as {
      title?: string
      levelFilter?: string
      query?: string
      matchedCount?: number
      entries?: Array<{ timestamp?: string; level?: string; service?: string; message?: string; stack?: string }>
    } | undefined
    const preview = (payload?.entries ?? [])
      .slice(0, 8)
      .map((e) => {
        const head = `[${e.timestamp ?? ''}] ${String(e.level ?? '').toUpperCase()} ${e.service ? `(${e.service}) ` : ''}${e.message ?? ''}`
        return e.stack ? `${head}\n${e.stack}` : head
      })
      .join('\n\n')
    const text = `请对日志「${payload?.title ?? '运行日志'}」（级别过滤：${payload?.levelFilter ?? 'ALL'}，匹配 ${payload?.matchedCount ?? 0} 条${payload?.query ? `，关键词：${payload.query}` : ''}）进行根因诊断：\n\n\`\`\`log\n${preview}\n\`\`\``
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已发送日志诊断请求', tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'devops.run_step') {
    const payload = event.payload as {
      incidentId?: string
      runbookTitle?: string
      stepTitle?: string
      command?: string
      dangerous?: boolean
    } | undefined
    const riskTag = payload?.dangerous ? '【高危操作 · 需人工审批确认】' : '【需人工审批确认】'
    const text = `${riskTag} 请审批是否执行 Runbook「${payload?.runbookTitle ?? '故障应急手册'}」${payload?.incidentId ? `（${payload.incidentId}）` : ''}的步骤「${payload?.stepTitle ?? ''}」：\n\n\`\`\`bash\n${payload?.command ?? ''}\n\`\`\`\n\n未获确认前请勿直接执行。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交执行审批请求（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'finance.drilldown_ticker') {
    const payload = event.payload as {
      ticker?: string
      label?: string
      returnRate?: number
      volatility?: number
      sharpe?: number
    } | undefined
    const name = payload?.label ?? payload?.ticker ?? '目标标的'
    const text = `请对标的「${name}」${payload?.ticker ? `（代码：${payload.ticker}）` : ''}进行深度投研下钻分析（年化收益：${payload?.returnRate ?? '-'}%，波动率：${payload?.volatility ?? '-'}%，夏普：${payload?.sharpe ?? '-'}）。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: `已发送标的下钻：${name}`, tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'finance.save_model_snapshot') {
    const payload = event.payload as { modelName?: string; dataAsOf?: string; source?: string } | undefined
    const modelName = payload?.modelName ?? '估值模型'
    const text = `【需人工审批确认】请审核是否保存模型快照「${modelName}」（数据截至：${payload?.dataAsOf ?? '未标注'}，来源：${payload?.source ?? '未标注'}）。未获确认前请勿写入工作区。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交模型快照保存审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'finance.draft_rebalance_order') {
    const payload = event.payload as { title?: string; totalAmount?: number; currency?: string } | undefined
    const title = payload?.title ?? '资产配置组合'
    const text = `【需人工审批确认 · Dry-Run 草案】请审核「${title}」的调仓单草案（金额：${payload?.totalAmount ?? '-'} ${payload?.currency ?? 'CNY'}）。本操作仅生成草案，未获确认前请勿执行任何实盘交易。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交调仓单草案审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'product.export_prd_section') {
    const payload = event.payload as { title?: string; winnerLabel?: string; markdown?: string } | undefined
    const title = payload?.title ?? '决策矩阵'
    const text = `请将「${title}」${payload?.winnerLabel ? `（推荐方案：${payload.winnerLabel}）` : ''}的结论整理为 PRD 决策章节并补充风险与上线验收项。${payload?.markdown ? `\n\n${payload.markdown}` : ''}`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: `已导出 PRD 章节：${title}`, tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'product.create_issue') {
    const payload = event.payload as {
      source?: string
      title?: string
      opportunity?: string
      stageLabel?: string
      horizon?: string
    } | undefined
    const title = payload?.title ?? payload?.opportunity ?? '需求项'
    const text = `【需人工审批确认】请审核是否从「${payload?.source ?? '产品规划'}」${payload?.stageLabel ? `（阶段：${payload.stageLabel}）` : ''}创建 Issue：「${title}」${payload?.horizon ? `（排期：${payload.horizon}）` : ''}。未获确认前请勿自动写入外部系统。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交创建 Issue 审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'product.update_status') {
    const payload = event.payload as {
      boardTitle?: string
      cardId?: string
      cardTitle?: string
      fromColumnId?: string
      toColumnId?: string
    } | undefined
    const cardTitle = payload?.cardTitle ?? payload?.cardId ?? '任务卡片'
    const text = `【需人工审批确认】请审核是否将看板「${payload?.boardTitle ?? 'Sprint'}」的任务「${cardTitle}」状态从 \`${payload?.fromColumnId ?? '?'}\` 变更为 \`${payload?.toColumnId ?? '?'}\`。未获确认前请勿同步外部系统。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交状态变更审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'product.sync_roadmap') {
    const payload = event.payload as {
      title?: string
      release?: string
      taskLabel?: string
      start?: string
      end?: string
    } | undefined
    const target = payload?.release ?? payload?.taskLabel ?? payload?.title ?? '路线图'
    const text = `【需人工审批确认】请审核是否同步路线图/发布评审变更：「${target}」${payload?.start || payload?.end ? `（${payload?.start ?? ''} → ${payload?.end ?? ''}）` : ''}。未获确认前请勿自动同步外部系统。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交路线图同步审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'amc.inspect_asset') {
    const payload = event.payload as {
      id?: string
      label?: string
      kind?: string
      mode?: string
      status?: string
    } | undefined
    const target = payload?.label ?? payload?.id ?? '目标资产'
    const text = `请穿透排查资产/主体「${target}」${payload?.kind ? `（类型：${payload.kind}）` : payload?.mode ? `（模式：${payload.mode}）` : ''}${payload?.status ? `，状态：${payload.status}` : ''} 的权属、担保链、抵质押顺位与清收预期。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: `已发送资产穿透排查：${target}`, tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'amc.escalate_risk') {
    const payload = event.payload as {
      projectCode?: string
      title?: string
      stageLabel?: string
      severity?: string
      category?: string
      caseNo?: string
    } | undefined
    const target = payload?.title ?? payload?.stageLabel ?? '风险事项'
    const text = `【需人工审批确认 · 风险升级】请审核是否升级风险事项「${target}」${payload?.projectCode ? `（项目：${payload.projectCode}）` : ''}${payload?.caseNo ? `（案号：${payload.caseNo}）` : ''}${payload?.severity ? `，级别：${payload.severity}` : ''}${payload?.category ? `，类别：${payload.category}` : ''}。未获确认前请勿自动发送升级通知。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交风险升级审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'amc.export_ic_memo') {
    const payload = event.payload as {
      projectCode?: string
      title?: string
      scenarioName?: string
      stage?: string
    } | undefined
    const target = payload?.title ?? payload?.scenarioName ?? '投决备忘录'
    const text = `【需人工审批确认】请审核并确认是否导出投决备忘录草案「${target}」${payload?.projectCode ? `（项目编号：${payload.projectCode}）` : ''}${payload?.stage ? `（阶段：${payload.stage}）` : ''}。未获确认前请勿自动归档或外发。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交投决备忘录导出审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'amc.request_valuation_update') {
    const payload = event.payload as {
      id?: string
      name?: string
      collateralType?: string
      location?: string
      seizureOrder?: string
    } | undefined
    const target = payload?.name ?? payload?.id ?? '抵押物'
    const text = `【需人工审批确认】请审核是否为抵押物「${target}」（类型：${payload?.collateralType ?? '未标注'}${payload?.location ? `，位置：${payload.location}` : ''}${payload?.seizureOrder ? `，查封顺位：${payload.seizureOrder}` : ''}）发起第三方重估申请。未获确认前请勿自动派单。`
    if (sendFollowup) {
      const res = await sendFollowup(text)
      return res.sent
        ? { message: '已提交重估申请审批（未自动执行）', tone: 'warn' }
        : { message: `未提交审批（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  if (event.name === 'dsh.followup') {
    const payload = event.payload as { text?: string } | undefined
    if (payload?.text && sendFollowup) {
      const res = await sendFollowup(payload.text)
      return res.sent
        ? { message: '已发送追问到当前对话', tone: 'ok' }
        : { message: `未发送（${res.reason ?? '无会话'}）`, tone: 'warn' }
    }
  }

  return undefined
}

export function apply(ctx: ClientContext): void {
  ctx.effect(() => injectStyles(), 'intelligent-ui:styles')

  const registry = new PackRegistry()
  ctx.effect(() => registry.registerPack(generalPack), 'intelligent-ui:client-pack-general')
  ctx.effect(() => registry.registerPack(biPack), 'intelligent-ui:client-pack-bi')
  ctx.effect(() => registry.registerPack(devopsPack), 'intelligent-ui:client-pack-devops')
  ctx.effect(() => registry.registerPack(financePack), 'intelligent-ui:client-pack-finance')
  ctx.effect(() => registry.registerPack(productPack), 'intelligent-ui:client-pack-product')
  ctx.effect(() => registry.registerPack(amcPack), 'intelligent-ui:client-pack-amc')

  let liveConfig: IntelligentUiConfigSnapshot = { ...DEFAULT_CONFIG, packs: { ...DEFAULT_CONFIG.packs } }
  let configVersion = 0
  const configListeners = new Set<() => void>()
  const notifyConfig = () => {
    configVersion += 1
    for (const listener of configListeners) listener()
  }
  const subscribeConfig = (listener: () => void) => {
    configListeners.add(listener)
    return () => {
      configListeners.delete(listener)
    }
  }
  const getConfigVersion = () => configVersion

  const applyConfig = (next: IntelligentUiConfigSnapshot) => {
    liveConfig = next
    for (const pack of registry.getAllPacks()) {
      const flag = Object.prototype.hasOwnProperty.call(next.packs, pack.id)
        ? next.packs[pack.id]
        : pack.defaultEnabled
      registry.setPackEnabled(pack.id, next.enabled && flag)
    }
    notifyConfig()
  }

  // Subscribe to live host config mirror from the plugin's own Settings form.
  let configForm: ConfigFormLike<IntelligentUiConfigSnapshot> | undefined
  const attachConfigForms = (service: ClientContext['configForms'] | undefined) => {
    if (!service || configForm) return
    try {
      const form = service.get<IntelligentUiConfigSnapshot>('intelligent-ui')
      configForm = form
      const syncFromForm = () => {
        const snap = form.getSnapshot()
        if (snap && snap.value !== undefined) {
          applyConfig(readClientConfig(snap.value))
        }
      }
      syncFromForm()
      ctx.effect(() => form.subscribe(syncFromForm), 'intelligent-ui:config-sync')
      notifyConfig()
    } catch {
      // Fallback to default config if configForms namespace is not served yet.
    }
  }

  const initialConfigForms = (ctx.get?.('configForms') ?? ctx.configForms) as ClientContext['configForms']
  if (initialConfigForms) {
    attachConfigForms(initialConfigForms)
  } else if (typeof ctx.inject === 'function') {
    ctx.inject(['configForms'], (child) => {
      const injectedForms = (typeof child?.get === 'function' ? child.get('configForms') : child?.configForms) as
        | ClientContext['configForms']
        | undefined
      attachConfigForms(injectedForms)
    })
  }

  // Expose client registry & local dataset cache so plugins can hot-register packs or push rows.
  const localDatasets = new Map<string, unknown[]>()
  const resolveDataset = async (sessionId: string | undefined, id: string): Promise<unknown[] | undefined> => {
    const local = localDatasets.get(id)
    if (local) return local
    if (!sessionId || typeof fetch !== 'function') return undefined
    try {
      const url = `${DATASET_ROUTE_PATH}?sessionId=${encodeURIComponent(sessionId)}&id=${encodeURIComponent(id)}`
      const res = await fetch(url, { credentials: 'same-origin' })
      if (!res.ok) return undefined
      const payload = (await res.json()) as { envelope?: { rows?: unknown[] } }
      return Array.isArray(payload?.envelope?.rows) ? payload.envelope.rows : undefined
    } catch {
      return undefined
    }
  }

  const clientApi = {
    registry,
    registerPack: (pack: DomainPack, initialEnabled?: boolean) => registry.registerPack(pack, initialEnabled),
    setPackEnabled: (id: string, enabled: boolean) => registry.setPackEnabled(id, enabled),
    setDataset: (id: string, rows: unknown[]) => {
      localDatasets.set(id, rows)
    },
    clearDatasets: () => {
      localDatasets.clear()
    },
  }
  if (typeof ctx.provide === 'function') {
    ctx.provide('intelligentUiClient', clientApi)
  } else {
    ctx.intelligentUiClient = clientApi
  }

  const dispatchAction = (
    event: UiActionEvent,
    sendFollowup?: (text: string) => Promise<{ sent: boolean; reason?: string }>,
  ) => dispatchClientAction(event, sendFollowup)

  const FenceComponent = (props: {
    lang: string
    code: string
    streaming: boolean
    children?: ReactNode
    sendFollowup?: (text: string) => Promise<{ sent: boolean; reason?: string }>
    resolveDataset?: (id: string) => Promise<unknown[] | undefined>
  }) => {
    useSyncExternalStore(subscribeConfig, getConfigVersion, getConfigVersion)
    return (
      <IntelligentUiFence
        lang={props.lang}
        code={props.code}
        streaming={props.streaming}
        registry={registry}
        enabled={liveConfig.enabled}
        showSourceToggle={liveConfig.showSourceToggle}
        resolveDataset={props.resolveDataset}
        onAction={(event) => dispatchAction(event, props.sendFollowup)}
      >
        {props.children}
      </IntelligentUiFence>
    )
  }

  for (const fenceKey of ['dsh-ui', 'iui']) {
    ctx.slots.inject('conversation.chat.markdown.fence', () =>
      ctx.slots.register(
        {
          name: 'conversation.chat.markdown.fence',
          key: fenceKey,
          id: `@jonge/dsh-intelligent-ui/fence/${fenceKey}`,
          inject: (sessionId?: string) => ({
            sessionId,
            sendFollowup: (text: string) => sendSessionFollowup(ctx, sessionId, text),
            resolveDataset: (id: string) => resolveDataset(sessionId, id),
          }),
        },
        FenceComponent,
      ),
    )
  }

  ctx.slots.inject('plugins.bundle.config', () =>
    ctx.slots.register(
      {
        name: 'plugins.bundle.config',
        key: '@jonge/dsh-intelligent-ui',
      },
      (props: { view?: 'summary' | 'page' }) => {
        if (props?.view === 'summary') {
          return '控制智能 UI 总开关、渐进披露模式与 6 大领域包（通用/BI/DevOps/金融/产品/AMC，共 80 个原语）及源码调试按钮'
        }
        return (
          <PluginSettings
            form={configForm}
            subscribeForm={subscribeConfig}
            getFormVersion={getConfigVersion}
          />
        )
      },
    ),
  )
}

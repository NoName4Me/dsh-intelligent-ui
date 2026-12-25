/**
 * @jonge/dsh-intelligent-ui — Host half for DeepSeek Harness (dsh 0.3.0+).
 *
 * Provides:
 * - `ctx.intelligentUi` Cordis service so any external plugin can hot-register vertical UI packs.
 * - Live `Volatile` Schemastery config toggles (`enabled`, `packs.general`, `packs.bi`, `showSourceToggle`).
 * - Dynamic `ctx.systemPrompt.section` contribution (`interpolate: false` so JSX braces are preserved literally).
 */
import z from '@deepseek-ai/schemastery'
import { compileSystemPrompt, PackRegistry, type DomainPack } from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { normalizeConfig, type IntelligentUiHostConfig, type IntelligentUiService } from './shared.js'

export const name = 'intelligent-ui'

/** Minimal structural Cordis context type so this package compiles standalone outside dsh monorepo. */
export interface MinimalHostContext {
  effect(fn: () => (() => void) | void, label?: string): void
  on(event: string, listener: (...args: any[]) => any): () => void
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
  packs: z.object({
    general: z.boolean().default(true).description('通用对话包（时间线、对比、计算器、Quiz、沙盒 HTML 等 31 个原语）'),
    bi: z.boolean().default(true).description('BI 数据分析包（KPI、交互图表、瀑布图、热力图、明细表、SQL 下钻）'),
  }).default({ general: true, bi: true }).description('领域组件包开关（关闭后对应提示词零 Token 开销）').volatile(),
  showSourceToggle: z.boolean().default(false).description('在组件右上角悬浮工具栏显示「源码」切换按钮（仅用于调试查看生成代码）').volatile(),
})

export type Config = IntelligentUiHostConfig

export const PROMPT_SECTION_NAME = 'intelligent-ui:catalog'
/** Placed after core tool definitions (1000..1900) so tool choices remain authoritative. */
export const PROMPT_SECTION_ORDER = 2200

export function apply(ctx: MinimalHostContext, config?: Partial<IntelligentUiHostConfig>): void {
  const registry = new PackRegistry()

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
    compilePrompt() {
      const snap = normalizeConfig(config)
      if (!snap.enabled) return ''
      return compileSystemPrompt(registry, {
        fenceTag: 'dsh-ui',
        includeExamples: true,
        includeDisabledSummaries: false,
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
          text: () => {
            syncConfigToRegistry()
            return service.compilePrompt()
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

  // Mark custom `plugins.bundle.config` UI as authoritative so future auto-form clients do not duplicate it.
  ctx.inject(['settings'], (child) => {
    const settings = typeof child.get === 'function' ? child.get('settings') : child.settings
    if (typeof settings?.configure === 'function') {
      child.effect(() => settings.configure({ auto: false }, (ctx as any).fiber))
    }
  })
}

export { generalPack, biPack, PackRegistry, compileSystemPrompt }
export type { DomainPack }
export type { IntelligentUiConfigSnapshot, IntelligentUiService } from './shared.js'

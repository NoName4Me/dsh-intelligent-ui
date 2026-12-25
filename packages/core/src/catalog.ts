import type { ReactNode } from 'react'
import { z, type ZodObject, type ZodRawShape } from 'zod'

/** Semantic category used for organizing catalog components and generated prompts. */
export type ComponentCategory =
  | 'layout'
  | 'typography'
  | 'display'
  | 'input'
  | 'navigation'
  | 'chart'
  | 'data'
  | 'domain'

/** Action emitted from an interactive Intelligent UI widget back to the host. */
export interface UiActionEvent {
  name: string
  payload: unknown
  packId?: string
  sourceComponent?: string
}

/** Callback invoked when a widget dispatches a host action. */
export type UiActionHandler = (event: UiActionEvent) => void | Promise<void>

/** Runtime context passed into every rendered primitive component. */
export interface UiComponentRenderContext {
  children?: ReactNode
  streaming: boolean
  emitAction: (name: string, payload?: unknown, sourceComponent?: string) => void
  pathKey: string
}

/** Declaration of one action that a domain pack exposes to model-generated UI. */
export interface ActionDefinition {
  name: string
  description: string
  payloadSchema?: z.ZodTypeAny
  /** When true, hosts should treat this action as mutating/requiring user confirmation. */
  requiresApproval?: boolean
}

/** Single Source of Truth definition for one Generative UI component. */
export interface ComponentDefinition<S extends ZodRawShape = ZodRawShape> {
  name: string
  description: string
  category: ComponentCategory
  props: ZodObject<S>
  defaultProps?: Partial<z.infer<ZodObject<S>>>
  acceptsChildren?: boolean
  examples?: string[]
  render: (props: z.infer<ZodObject<S>>, ctx: UiComponentRenderContext) => ReactNode
}

/** Type-erased component definition stored inside a registry or pack. */
export interface AnyComponentDefinition {
  name: string
  description: string
  category: ComponentCategory
  props: ZodObject<any>
  defaultProps?: Record<string, unknown>
  acceptsChildren?: boolean
  examples?: string[]
  render: (props: Record<string, unknown>, ctx: UiComponentRenderContext) => ReactNode
}

/** Optional metadata enabling progressive prompt disclosure & automatic pack routing. */
export interface PackRoutingHints {
  /** Compact one-line summary (<= ~40 chars) emitted for deferred on-demand packs. */
  summaryOneLiner?: string
  /** Case-insensitive user-intent substrings that auto-wake this pack. */
  keywords?: string[]
  /** Case-insensitive wildcard tool patterns (e.g. `*sql*`, `*kubectl*`) to sniff mounted MCP/tools. */
  toolPatterns?: string[]
  /** When true, this pack stays fully resident in progressive disclosure mode (L1). */
  alwaysResident?: boolean
}

/** Four-in-one pluggable domain pack: catalog + prompt slice + actions + defaults. */
export interface DomainPack {
  id: string
  name: string
  description: string
  version: string
  defaultEnabled: boolean
  /** Ascending sort priority when compiling prompts and resolving overrides. */
  priority: number
  components: AnyComponentDefinition[]
  promptGuidelines?: string[]
  fewShotExamples?: Array<{
    title: string
    code: string
  }>
  actions?: ActionDefinition[]
  routing?: PackRoutingHints
}

/** Typed helper for declaring a single UI component backed by a Zod schema. */
export function defineComponent<S extends ZodRawShape>(
  def: ComponentDefinition<S>,
): AnyComponentDefinition {
  return def as unknown as AnyComponentDefinition
}

/** Typed helper for declaring a pluggable vertical or general UI domain pack. */
export function definePack(pack: DomainPack): DomainPack {
  return pack
}

export interface RegisteredComponentEntry {
  pack: DomainPack
  component: AnyComponentDefinition
}

export interface PackRegistrySnapshot {
  version: number
  packs: Array<{
    pack: DomainPack
    enabled: boolean
  }>
}

/**
 * Reactive registry for UI domain packs.
 * Every registration returns a disposer so Cordis `ctx.effect(...)` can hot-plug
 * or remove vertical packs cleanly at runtime.
 */
export class PackRegistry {
  private readonly packs = new Map<string, DomainPack>()
  private readonly enabledState = new Map<string, boolean>()
  private readonly listeners = new Set<() => void>()
  private version = 0
  private cachedSnapshot: PackRegistrySnapshot | null = null

  registerPack(pack: DomainPack, initialEnabled?: boolean): () => void {
    const existed = this.packs.has(pack.id)
    this.packs.set(pack.id, pack)
    if (!this.enabledState.has(pack.id)) {
      this.enabledState.set(pack.id, initialEnabled ?? pack.defaultEnabled)
    } else if (initialEnabled !== undefined && !existed) {
      this.enabledState.set(pack.id, initialEnabled)
    }
    this.bump()

    return () => {
      if (this.packs.get(pack.id) === pack) {
        this.packs.delete(pack.id)
        this.enabledState.delete(pack.id)
        this.bump()
      }
    }
  }

  setPackEnabled(id: string, enabled: boolean): void {
    const current = this.enabledState.get(id)
    if (current === enabled) return
    this.enabledState.set(id, enabled)
    this.bump()
  }

  isPackEnabled(id: string): boolean {
    if (!this.packs.has(id)) return false
    return this.enabledState.get(id) ?? false
  }

  getAllPacks(): DomainPack[] {
    return Array.from(this.packs.values()).sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
  }

  getEnabledPacks(): DomainPack[] {
    return this.getAllPacks().filter((pack) => this.isPackEnabled(pack.id))
  }

  getDisabledPacks(): DomainPack[] {
    return this.getAllPacks().filter((pack) => !this.isPackEnabled(pack.id))
  }

  getComponent(name: string): RegisteredComponentEntry | undefined {
    // Higher priority (later in ascending order) overrides earlier pack if names collide.
    const enabled = this.getEnabledPacks()
    for (let i = enabled.length - 1; i >= 0; i -= 1) {
      const pack = enabled[i]
      const found = pack.components.find((c) => c.name === name)
      if (found) return { pack, component: found }
    }
    return undefined
  }

  getAction(name: string): { pack: DomainPack; action: ActionDefinition } | undefined {
    const enabled = this.getEnabledPacks()
    for (let i = enabled.length - 1; i >= 0; i -= 1) {
      const pack = enabled[i]
      const found = pack.actions?.find((a) => a.name === name)
      if (found) return { pack, action: found }
    }
    return undefined
  }

  getVersion(): number {
    return this.version
  }

  getSnapshot = (): PackRegistrySnapshot => {
    if (this.cachedSnapshot === null) {
      this.cachedSnapshot = {
        version: this.version,
        packs: this.getAllPacks().map((pack) => ({
          pack,
          enabled: this.isPackEnabled(pack.id),
        })),
      }
    }
    return this.cachedSnapshot
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private bump(): void {
    this.version += 1
    this.cachedSnapshot = null
    for (const listener of this.listeners) listener()
  }
}

/**
 * Validate and allow only safe link/image URL schemes.
 * Rejects `javascript:`, `vbscript:`, and arbitrary `data:` payloads.
 */
export function sanitizeUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return parsed.href
    }
    return undefined
  } catch {
    return undefined
  }
}

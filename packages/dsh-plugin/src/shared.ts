import type { DomainPack } from '@dsh-iui/core'

export interface IntelligentUiConfigSnapshot {
  enabled: boolean
  packs: {
    general: boolean
    bi: boolean
    [key: string]: boolean
  }
  showSourceToggle: boolean
}

export const DEFAULT_CONFIG: IntelligentUiConfigSnapshot = {
  enabled: true,
  packs: {
    general: true,
    bi: true,
  },
  showSourceToggle: false,
}

export interface VolatileLike<T> {
  get(): T
}

export interface IntelligentUiHostConfig {
  enabled: VolatileLike<boolean> | boolean
  packs: VolatileLike<Record<string, boolean>> | Record<string, boolean>
  showSourceToggle: VolatileLike<boolean> | boolean
}

export function readConfigValue<T>(v: VolatileLike<T> | T): T {
  if (typeof v === 'object' && v !== null && typeof (v as VolatileLike<T>).get === 'function') {
    return (v as VolatileLike<T>).get()
  }
  return v as T
}

export function normalizeConfig(config?: Partial<IntelligentUiHostConfig>): IntelligentUiConfigSnapshot {
  const enabled = config?.enabled !== undefined ? Boolean(readConfigValue(config.enabled)) : true
  const rawPacks = config?.packs !== undefined ? readConfigValue(config.packs) : {}
  const showSourceToggle =
    config?.showSourceToggle !== undefined ? Boolean(readConfigValue(config.showSourceToggle)) : false

  return {
    enabled,
    packs: {
      general: rawPacks?.general ?? true,
      bi: rawPacks?.bi ?? true,
      ...rawPacks,
    },
    showSourceToggle,
  }
}

export interface IntelligentUiService {
  registerPack(pack: DomainPack, initialEnabled?: boolean): () => void
  setPackEnabled(id: string, enabled: boolean): void
  getEnabledPackIds(): string[]
  compilePrompt(): string
}

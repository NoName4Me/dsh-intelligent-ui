import type {
  DatasetEnvelope,
  DatasetSummary,
  DomainPack,
  PromptDisclosureMode,
  PublishDatasetInput,
} from '@dsh-iui/core'

export const DATASET_ROUTE_PATH = '/api/intelligent-ui/datasets'

export interface IntelligentUiConfigSnapshot {
  enabled: boolean
  promptMode: PromptDisclosureMode
  packs: {
    general: boolean
    bi: boolean
    devops: boolean
    finance: boolean
    product: boolean
    amc: boolean
    [key: string]: boolean
  }
  showSourceToggle: boolean
}

export const DEFAULT_CONFIG: IntelligentUiConfigSnapshot = {
  enabled: true,
  promptMode: 'progressive',
  packs: {
    general: true,
    bi: true,
    devops: true,
    finance: true,
    product: true,
    amc: true,
  },
  showSourceToggle: false,
}

export interface VolatileLike<T> {
  get(): T
}

export interface IntelligentUiHostConfig {
  enabled: VolatileLike<boolean> | boolean
  promptMode: VolatileLike<PromptDisclosureMode> | PromptDisclosureMode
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
  const rawPromptMode = config?.promptMode !== undefined ? readConfigValue(config.promptMode) : DEFAULT_CONFIG.promptMode
  const promptMode: PromptDisclosureMode = rawPromptMode === 'full' ? 'full' : 'progressive'
  const rawPacks = config?.packs !== undefined ? readConfigValue(config.packs) : {}
  const showSourceToggle =
    config?.showSourceToggle !== undefined ? Boolean(readConfigValue(config.showSourceToggle)) : false

  return {
    enabled,
    promptMode,
    packs: {
      general: rawPacks?.general ?? true,
      bi: rawPacks?.bi ?? true,
      devops: rawPacks?.devops ?? true,
      finance: rawPacks?.finance ?? true,
      product: rawPacks?.product ?? true,
      amc: rawPacks?.amc ?? true,
      ...rawPacks,
    },
    showSourceToggle,
  }
}

export interface CompilePromptContext {
  sessionId?: string
  recentUserText?: string
  availableToolNames?: readonly string[]
}

export interface IntelligentUiService {
  registerPack(pack: DomainPack, initialEnabled?: boolean): () => void
  setPackEnabled(id: string, enabled: boolean): void
  getEnabledPackIds(): string[]
  compilePrompt(context?: CompilePromptContext): string
  activatePackForSession(sessionId: string, packId: string): boolean
  getSessionActivatedPackIds(sessionId: string): string[]
  publishDataset(sessionId: string, input: PublishDatasetInput): DatasetEnvelope
  getDataset(sessionId: string, id: string): DatasetEnvelope | undefined
  listDatasetSummaries(sessionId: string): DatasetSummary[]
  clearSession(sessionId: string): void
}

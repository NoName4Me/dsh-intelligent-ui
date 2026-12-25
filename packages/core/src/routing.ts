import type { DomainPack, PackRegistry } from './catalog.js'

export type PromptDisclosureMode = 'full' | 'progressive'

export type PackActivationReason =
  | 'resident'
  | 'pinned'
  | 'session'
  | 'tool-sniff'
  | 'keyword'
  | 'full'

export interface PackRoutingContext {
  /** Recent user prompt text inspected for lightweight keyword intent matching. */
  recentUserText?: string
  /** Names of currently available tools/MCP tools for deterministic tool-sniffing. */
  availableToolNames?: readonly string[]
  /** Pack ids explicitly activated in this session (e.g. via `intelligent_ui_activate_pack`). */
  sessionActivatedPackIds?: readonly string[]
  /** Pack ids pinned fully resident by user/host config. */
  pinnedPackIds?: readonly string[]
  /** Max number of L2 auto-activated packs per turn in progressive mode (default: 2). */
  maxAutoPacks?: number
}

export interface PackRoutingDecision {
  activePacks: DomainPack[]
  deferredPacks: DomainPack[]
  activePackIds: string[]
  deferredPackIds: string[]
  activationReasons: Record<string, PackActivationReason>
}

/**
 * ReDoS-safe case-insensitive wildcard match supporting `*` segments.
 */
export function matchToolPattern(toolName: string, pattern: string): boolean {
  const hay = toolName.toLowerCase()
  const rawPat = pattern.toLowerCase().trim()
  if (!rawPat) return false
  if (rawPat === '*') return true

  const parts = rawPat.split('*').filter((p) => p.length > 0)
  if (parts.length === 0) return true

  const anchoredStart = !rawPat.startsWith('*')
  const anchoredEnd = !rawPat.endsWith('*')
  let cursor = 0

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    if (i === 0 && anchoredStart) {
      if (!hay.startsWith(part)) return false
      cursor = part.length
      continue
    }
    if (i === parts.length - 1 && anchoredEnd) {
      const idx = hay.lastIndexOf(part)
      return idx >= cursor && idx + part.length === hay.length
    }
    const idx = hay.indexOf(part, cursor)
    if (idx === -1) return false
    cursor = idx + part.length
  }

  return true
}

/**
 * Partition currently enabled packs into full-schema active packs (L1 + L2)
 * and one-line deferred packs (L3). Disabled packs are never included (0 tokens).
 */
export function resolveActivePacks(
  registry: PackRegistry,
  mode: PromptDisclosureMode = 'full',
  context: PackRoutingContext = {},
): PackRoutingDecision {
  const enabledPacks = registry.getEnabledPacks()

  if (mode === 'full') {
    const activationReasons: Record<string, PackActivationReason> = {}
    for (const pack of enabledPacks) activationReasons[pack.id] = 'full'
    return {
      activePacks: enabledPacks,
      deferredPacks: [],
      activePackIds: enabledPacks.map((p) => p.id),
      deferredPackIds: [],
      activationReasons,
    }
  }

  const pinnedSet = new Set(context.pinnedPackIds ?? [])
  const sessionSet = new Set(context.sessionActivatedPackIds ?? [])
  const toolNames = context.availableToolNames ?? []
  const userText = (context.recentUserText ?? '').toLowerCase()
  const maxAutoPacks = Math.max(0, context.maxAutoPacks ?? 2)

  const activeSet = new Set<string>()
  const activationReasons: Record<string, PackActivationReason> = {}
  const candidates: Array<{ pack: DomainPack; score: number; reason: PackActivationReason }> = []

  for (const pack of enabledPacks) {
    if (pack.routing?.alwaysResident) {
      activeSet.add(pack.id)
      activationReasons[pack.id] = 'resident'
      continue
    }
    if (pinnedSet.has(pack.id)) {
      activeSet.add(pack.id)
      activationReasons[pack.id] = 'pinned'
      continue
    }
    if (sessionSet.has(pack.id)) {
      activeSet.add(pack.id)
      activationReasons[pack.id] = 'session'
      continue
    }

    let score = 0
    let reason: PackActivationReason | null = null

    const toolPatterns = pack.routing?.toolPatterns ?? []
    if (toolNames.length > 0 && toolPatterns.length > 0) {
      const matchedTools = toolNames.filter((name) =>
        toolPatterns.some((pat) => matchToolPattern(name, pat)),
      )
      if (matchedTools.length > 0) {
        score += matchedTools.length * 100
        reason = 'tool-sniff'
      }
    }

    const keywords = pack.routing?.keywords ?? []
    if (userText && keywords.length > 0) {
      const seen = new Set<string>()
      let kwHits = 0
      for (const rawKw of keywords) {
        const kw = rawKw.trim().toLowerCase()
        if (!kw || seen.has(kw)) continue
        seen.add(kw)
        if (userText.includes(kw)) kwHits += 1
      }
      if (kwHits > 0) {
        score += kwHits * 10
        if (!reason) reason = 'keyword'
      }
    }

    if (score > 0 && reason) {
      candidates.push({ pack, score, reason })
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.pack.priority - b.pack.priority || a.pack.id.localeCompare(b.pack.id))
  for (const cand of candidates.slice(0, maxAutoPacks)) {
    activeSet.add(cand.pack.id)
    activationReasons[cand.pack.id] = cand.reason
  }

  const activePacks = enabledPacks.filter((p) => activeSet.has(p.id))
  const deferredPacks = enabledPacks.filter((p) => !activeSet.has(p.id))

  return {
    activePacks,
    deferredPacks,
    activePackIds: activePacks.map((p) => p.id),
    deferredPackIds: deferredPacks.map((p) => p.id),
    activationReasons,
  }
}

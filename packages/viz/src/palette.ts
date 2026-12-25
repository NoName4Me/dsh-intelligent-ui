/**
 * Editorial Calm color palette and semantic market/heatmap color utilities.
 * Harmonized with DeepSeek Harness `--dsw-alias-*` tokens in both light and dark themes.
 */

export const VIZ_PALETTE = [
  '#4d6bfe', // Cobalt
  '#10b981', // Emerald
  '#f59e0b', // Amber
  '#8b5cf6', // Violet
  '#06b6d4', // Cyan
  '#ec4899', // Rose
] as const

export const VIZ_SEMANTIC = {
  cobalt: '#4d6bfe',
  emerald: '#10b981',
  amber: '#f59e0b',
  violet: '#8b5cf6',
  cyan: '#06b6d4',
  rose: '#ec4899',
  red: '#dc2626',
  green: '#059669',
  slate: '#64748b',
} as const

export type MarketDirection = 'up' | 'down' | 'flat'
export type MarketColorScheme = 'cn' | 'intl'
export type HeatTone = 'cobalt' | 'emerald' | 'amber' | 'rose' | 'diverging'

/** Returns a deterministic series color wrapping around `VIZ_PALETTE`. */
export function vizSeriesColor(index: number): string {
  const safeIdx = Math.abs(Math.floor(Number.isFinite(index) ? index : 0))
  return VIZ_PALETTE[safeIdx % VIZ_PALETTE.length]
}

/**
 * Returns semantic market movement color.
 * - `cn` (default, A-share / HK convention): up = red (`#dc2626`), down = green (`#059669`).
 * - `intl` (US / global convention): up = green (`#059669`), down = red (`#dc2626`).
 */
export function marketColor(
  direction: MarketDirection,
  scheme: MarketColorScheme = 'cn',
): string {
  if (direction === 'flat') return VIZ_SEMANTIC.slate
  if (scheme === 'intl') {
    return direction === 'up' ? VIZ_SEMANTIC.green : VIZ_SEMANTIC.red
  }
  return direction === 'up' ? VIZ_SEMANTIC.red : VIZ_SEMANTIC.green
}

const HEAT_RGB: Record<Exclude<HeatTone, 'diverging'>, readonly [number, number, number]> = {
  cobalt: [77, 107, 254],
  emerald: [16, 185, 129],
  amber: [245, 158, 11],
  rose: [220, 38, 38],
}

/**
 * Maps a normalized ratio `[0, 1]` to a theme-safe translucent RGBA background fill.
 * For `'diverging'`, `0` = rose (negative/overvalued), `0.5` = neutral, `1` = emerald (positive/undervalued).
 */
export function heatColor(ratio: number, tone: HeatTone = 'cobalt'): string {
  if (!Number.isFinite(ratio)) return 'rgba(148, 163, 184, 0.08)'
  const t = Math.min(1, Math.max(0, ratio))

  if (tone === 'diverging') {
    const centered = (t - 0.5) * 2 // [-1, 1]
    const strength = Math.abs(centered)
    if (strength < 0.04) return 'rgba(148, 163, 184, 0.08)'
    const alpha = Number((0.08 + strength * 0.62).toFixed(3))
    return centered > 0 ? `rgba(5, 150, 105, ${alpha})` : `rgba(220, 38, 38, ${alpha})`
  }

  const [r, g, b] = HEAT_RGB[tone]
  const alpha = Number((0.06 + t * 0.72).toFixed(3))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

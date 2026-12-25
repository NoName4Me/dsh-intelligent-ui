import { formatCny, formatPercent, VIZ_PALETTE } from '@dsh-iui/viz'

export type AmountUnit = '元' | '万元'

export const AMC_DEFAULT_DISCLAIMER =
  '仅供内部尽调与处置测算参考，不构成执业法律意见或正式投资建议；最终方案以投委会决议及司法确权结果为准。'

export const AMC_PALETTE = VIZ_PALETTE

/**
 * Formats monetary amounts using `@dsh-iui/viz` `formatCny`.
 * When `unit === '万元'`, scales input by `1e4` so Chinese magnitude formatting stays consistent.
 */
export function formatAmount(
  value: number | null | undefined,
  unit: AmountUnit = '元',
  opts?: { digits?: number; showSign?: boolean },
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const scaled = unit === '万元' ? value * 1e4 : value
  return formatCny(scaled, opts)
}

export function formatPct(
  value: number | null | undefined,
  digits = 1,
  opts?: { showSign?: boolean },
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return formatPercent(value, digits, opts)
}

export function safeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : fallback
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function toAnnualRatePct(monthlyDecimalRate: number | null): number | null {
  if (monthlyDecimalRate === null || !Number.isFinite(monthlyDecimalRate)) return null
  if (monthlyDecimalRate <= -1) return -100
  const annual = Math.pow(1 + monthlyDecimalRate, 12) - 1
  if (!Number.isFinite(annual)) return null
  return Math.min(999, Math.max(-100, annual * 100))
}

/**
 * Builds monthly cashflow array for a single upfront acquisition cost and a recovery profile.
 * Default distributes net recovery smoothly across the back half of the disposal horizon (realistic
 * judicial settlement cadence), keeping month-0 as the negative acquisition cost.
 */
export function buildMonthlyCashflows(
  acquisitionCost: number,
  netRecovery: number,
  horizonMonths: number,
): number[] {
  const months = Math.max(1, Math.round(horizonMonths))
  const cfs = new Array<number>(months + 1).fill(0)
  cfs[0] = -Math.max(0, acquisitionCost)
  if (netRecovery <= 0) return cfs

  if (months <= 6) {
    cfs[months] = netRecovery
    return cfs
  }

  // Spread across the last 25% of disposal window (minimum 1 milestone)
  const payoutMonths = Math.max(1, Math.min(months, Math.ceil(months * 0.25)))
  const startMonth = months - payoutMonths + 1
  const perMonth = netRecovery / payoutMonths
  for (let m = startMonth; m <= months; m++) {
    cfs[m] += perMonth
  }
  return cfs
}

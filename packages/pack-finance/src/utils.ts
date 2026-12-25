import { formatCny, formatCurrency, formatPercent } from '@dsh-iui/viz'

/**
 * Computes simple moving average values aligned to input series length.
 * Entries before `period - 1` return `null`.
 */
export function computeMovingAverage(values: readonly number[], period: number): (number | null)[] {
  const n = Math.floor(period)
  if (n <= 0 || values.length === 0) return values.map(() => null)
  const out: (number | null)[] = new Array(values.length).fill(null)
  let rollingSum = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    rollingSum += Number.isFinite(v) ? v : 0
    if (i >= n) {
      const prev = values[i - n]
      rollingSum -= Number.isFinite(prev) ? prev : 0
    }
    if (i >= n - 1) {
      out[i] = rollingSum / n
    }
  }
  return out
}

/**
 * Formats an accounting value according to currency and negative display style.
 */
export function formatAccounting(
  value: number | null | undefined,
  opts: {
    currency?: string
    unit?: string
    decimals?: number
    negativeStyle?: 'paren' | 'minus'
    compact?: boolean
  } = {},
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const { currency, decimals = 2, negativeStyle = 'paren', compact = false } = opts
  const normalized = Object.is(value, -0) ? 0 : value

  if (currency) {
    const code = currency.toUpperCase()
    if (code === 'CNY' || code === 'RMB' || code === 'CNH') {
      return formatCny(normalized, { digits: decimals, negativeStyle, compact })
    }
    return formatCurrency(normalized, code, { digits: decimals, negativeStyle, compact })
  }

  const absStr = Math.abs(normalized).toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
  if (normalized < 0) {
    return negativeStyle === 'paren' ? `(${absStr})` : `-${absStr}`
  }
  return absStr
}

/**
 * Formats a value for sensitivity matrices.
 */
export function formatMatrixValue(
  value: number | null | undefined,
  format: 'price' | 'currency' | 'percent' | 'multiple' = 'price',
  decimals = 2,
  currency = 'CNY',
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (format === 'percent') return formatPercent(value, decimals)
  if (format === 'multiple') return `${value.toFixed(decimals)}x`
  if (format === 'currency') {
    const code = currency.toUpperCase()
    if (code === 'CNY' || code === 'RMB' || code === 'CNH') {
      return formatCny(value, { digits: decimals, compact: Math.abs(value) >= 1e6 })
    }
    return formatCurrency(value, code, { digits: decimals, compact: Math.abs(value) >= 1e3 })
  }
  return value.toFixed(decimals)
}

/**
 * Computes static (undiscounted) payback period in period units with linear interpolation.
 * Returns `null` when cumulative cashflow never recovers the initial outflow.
 */
export function computePaybackPeriod(cashflows: readonly number[]): number | null {
  if (cashflows.length < 2) return null
  let cumulative = cashflows[0]
  if (cumulative >= 0) return 0
  for (let t = 1; t < cashflows.length; t++) {
    const cf = cashflows[t]
    const next = cumulative + cf
    if (next >= 0 && cf > 0) {
      const fraction = -cumulative / cf
      return t - 1 + fraction
    }
    cumulative = next
  }
  return null
}

/**
 * Parses the leading signed numeric value from strings like `"3.2%"`, `"-120B"`, `"$1.45"`.
 */
export function parseLeadingNumber(raw?: string): number | null {
  if (!raw) return null
  const cleaned = raw.replace(/,/g, '').trim()
  const match = cleaned.match(/^([+-]?\d+(?:\.\d+)?)/)
  if (!match) return null
  const num = Number(match[1])
  return Number.isFinite(num) ? num : null
}

/**
 * Normalizes portfolio weights so unlocked assets sum to `100 - lockedSum`.
 * When `changedId` is provided, its value is clamped within `[0, 100 - lockedSum]`.
 */
export function normalizePortfolioWeights(
  weights: Record<string, number>,
  ids: readonly string[],
  locked: ReadonlySet<string>,
  changedId?: string,
  desiredValue?: number,
): Record<string, number> {
  const next: Record<string, number> = { ...weights }
  const unlockedIds = ids.filter((id) => !locked.has(id))

  if (unlockedIds.length === 0) return next

  let lockedSum = 0
  for (const id of ids) {
    if (locked.has(id)) {
      lockedSum += Math.max(0, next[id] ?? 0)
    }
  }
  const available = Math.max(0, 100 - lockedSum)

  if (changedId && !locked.has(changedId) && desiredValue !== undefined) {
    const targetVal = Math.max(0, Math.min(available, desiredValue))
    next[changedId] = targetVal
    const others = unlockedIds.filter((id) => id !== changedId)
    if (others.length === 0) {
      next[changedId] = available
      return next
    }
    const remaining = Math.max(0, available - targetVal)
    const othersSum = others.reduce((acc, id) => acc + Math.max(0, next[id] ?? 0), 0)
    if (othersSum > 0) {
      for (const id of others) {
        next[id] = (Math.max(0, next[id] ?? 0) / othersSum) * remaining
      }
    } else {
      const share = remaining / others.length
      for (const id of others) {
        next[id] = share
      }
    }
    return next
  }

  const unlockedSum = unlockedIds.reduce((acc, id) => acc + Math.max(0, next[id] ?? 0), 0)
  if (unlockedSum > 0) {
    for (const id of unlockedIds) {
      next[id] = (Math.max(0, next[id] ?? 0) / unlockedSum) * available
    }
  } else {
    const share = available / unlockedIds.length
    for (const id of unlockedIds) {
      next[id] = share
    }
  }
  return next
}

/**
 * Simple iterative vertical label collision avoidance for SVG scatter plots.
 */
export interface LabelBox {
  id: string
  x: number
  y: number
  width: number
  height: number
  anchor: 'start' | 'end'
}

export function resolveLabelCollisions(
  boxes: readonly LabelBox[],
  bounds: { minY: number; maxY: number },
  iterations = 14,
): LabelBox[] {
  const placed = boxes.map((b) => ({ ...b }))
  const padX = 4
  const padY = 2

  const overlaps = (a: LabelBox, b: LabelBox): boolean => {
    const aLeft = a.anchor === 'start' ? a.x : a.x - a.width
    const aRight = aLeft + a.width
    const bLeft = b.anchor === 'start' ? b.x : b.x - b.width
    const bRight = bLeft + b.width
    const horiz = aLeft < bRight + padX && aRight + padX > bLeft
    const vert = Math.abs(a.y - b.y) < (a.height + b.height) / 2 + padY
    return horiz && vert
  }

  for (let iter = 0; iter < iterations; iter++) {
    let moved = false
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]
        const b = placed[j]
        if (!overlaps(a, b)) continue
        const needed = (a.height + b.height) / 2 + padY - Math.abs(a.y - b.y)
        const shift = needed / 2 + 0.5
        if (a.y <= b.y) {
          a.y = Math.max(bounds.minY + a.height / 2, a.y - shift)
          b.y = Math.min(bounds.maxY - b.height / 2, b.y + shift)
        } else {
          a.y = Math.min(bounds.maxY - a.height / 2, a.y + shift)
          b.y = Math.max(bounds.minY + b.height / 2, b.y - shift)
        }
        moved = true
      }
    }
    if (!moved) break
  }

  return placed
}

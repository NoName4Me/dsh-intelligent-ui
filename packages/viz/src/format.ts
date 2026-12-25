/**
 * Number, currency, percentage, bps formatting and pure TypeScript financial math (NPV / IRR).
 * Keeps heavy iterative finance math out of the AST sandbox.
 */

export interface FormatCnyOptions {
  /** Override fractional digit count. */
  digits?: number
  /** Prepend '+' for strictly positive numbers. */
  showSign?: boolean
  /** Currency symbol prefix (default '¥'). */
  symbol?: string
  /** Negative formatting style (default 'minus'; 'paren' is common in accounting statements). */
  negativeStyle?: 'minus' | 'paren'
  /** Use 亿 (>= 1e8) / 万 (>= 1e6) compact Chinese units (default true, matching @dsh-iui/pack-bi). */
  compact?: boolean
}

function wrapSignAndNegative(
  body: string,
  value: number,
  showSign?: boolean,
  negativeStyle: 'minus' | 'paren' = 'minus',
): string {
  if (value < 0) {
    return negativeStyle === 'paren' ? `(${body})` : `-${body}`
  }
  if (showSign && value > 0) {
    return `+${body}`
  }
  return body
}

/**
 * Formats CNY amounts with Chinese magnitude units (`¥1.25亿`, `¥480.0万`, `¥12,345`).
 */
export function formatCny(value: number, opts: FormatCnyOptions = {}): string {
  if (!Number.isFinite(value)) return '—'
  const { digits, showSign = false, symbol = '¥', negativeStyle = 'minus', compact = true } = opts
  const normalized = Object.is(value, -0) ? 0 : value
  const abs = Math.abs(normalized)

  let formattedNumber: string
  let suffix = ''

  if (compact && abs >= 1e8) {
    const d = digits ?? 2
    formattedNumber = (abs / 1e8).toFixed(d)
    suffix = '亿'
  } else if (compact && abs >= 1e6) {
    const d = digits ?? 1
    formattedNumber = (abs / 1e4).toFixed(d)
    suffix = '万'
  } else if (digits !== undefined) {
    formattedNumber = abs.toLocaleString('zh-CN', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  } else {
    formattedNumber = abs.toLocaleString('zh-CN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  }

  return wrapSignAndNegative(`${symbol}${formattedNumber}${suffix}`, normalized, showSign, negativeStyle)
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  CNH: '¥',
  RMB: '¥',
  JPY: '¥',
  USD: '$',
  EUR: '€',
  GBP: '£',
  HKD: 'HK$',
}

/**
 * Formats amounts across currencies. CNY/RMB/CNH delegates to `formatCny` (亿/万).
 */
export function formatCurrency(
  value: number,
  currency = 'CNY',
  opts: FormatCnyOptions = {},
): string {
  if (!Number.isFinite(value)) return '—'
  const code = currency.toUpperCase()
  if (code === 'CNY' || code === 'CNH' || code === 'RMB') {
    return formatCny(value, opts)
  }

  const symbol = opts.symbol ?? CURRENCY_SYMBOLS[code] ?? `${code} `
  const { digits, showSign = false, negativeStyle = 'minus', compact = true } = opts
  const normalized = Object.is(value, -0) ? 0 : value
  const abs = Math.abs(normalized)

  let formattedNumber: string
  let suffix = ''

  if (compact && abs >= 1e9) {
    formattedNumber = (abs / 1e9).toFixed(digits ?? 2)
    suffix = 'B'
  } else if (compact && abs >= 1e6) {
    formattedNumber = (abs / 1e6).toFixed(digits ?? 2)
    suffix = 'M'
  } else if (compact && abs >= 1e3) {
    formattedNumber = (abs / 1e3).toFixed(digits ?? 1)
    suffix = 'K'
  } else if (digits !== undefined) {
    formattedNumber = abs.toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  } else {
    formattedNumber = abs.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  }

  return wrapSignAndNegative(`${symbol}${formattedNumber}${suffix}`, normalized, showSign, negativeStyle)
}

/**
 * Formats a percentage-point value (matches @dsh-iui/pack-bi convention: `12.5` -> `"12.5%"`).
 */
export function formatPercent(value: number, digits = 1, opts?: { showSign?: boolean }): string {
  if (!Number.isFinite(value)) return '—'
  const normalized = Object.is(value, -0) ? 0 : value
  const sign = opts?.showSign && normalized > 0 ? '+' : ''
  return `${sign}${normalized.toFixed(Math.max(0, digits))}%`
}

/**
 * Formats a plain numeric value using compact international suffixes (K / M / B).
 */
export function formatCompact(value: number, digits?: number): string {
  if (!Number.isFinite(value)) return '—'
  const normalized = Object.is(value, -0) ? 0 : value
  const abs = Math.abs(normalized)
  const sign = normalized < 0 ? '-' : ''

  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(digits ?? 2)}B`
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(digits ?? 2)}M`
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(digits ?? 1)}K`
  if (digits !== undefined) {
    return normalized.toLocaleString('zh-CN', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  }
  return normalized.toLocaleString('zh-CN', { maximumFractionDigits: 1 })
}

/**
 * Formats basis points (e.g. `25` -> `"25 bps"`, `-12.5` -> `"-12.5 bps"`).
 */
export function formatBps(value: number, opts?: { showSign?: boolean }): string {
  if (!Number.isFinite(value)) return '—'
  const normalized = Object.is(value, -0) ? 0 : value
  const sign = opts?.showSign && normalized > 0 ? '+' : ''
  const isWhole = Math.abs(normalized - Math.round(normalized)) < 1e-6
  const numStr = isWhole ? String(Math.round(normalized)) : normalized.toFixed(1)
  return `${sign}${numStr} bps`
}

/**
 * Computes Net Present Value: sum_{t=0..n-1} cashflows[t] / (1 + rate)^t.
 * `rate` is a decimal periodic rate (e.g. `0.1` for 10%).
 */
export function computeNpv(rate: number, cashflows: readonly number[]): number {
  if (!Number.isFinite(rate) || rate <= -1 || cashflows.length === 0) return NaN
  let npv = 0
  const base = 1 + rate
  for (let t = 0; t < cashflows.length; t++) {
    const cf = cashflows[t]
    if (!Number.isFinite(cf)) return NaN
    npv += cf / Math.pow(base, t)
  }
  return npv
}

function npvDerivative(rate: number, cashflows: readonly number[]): number {
  const base = 1 + rate
  let deriv = 0
  for (let t = 1; t < cashflows.length; t++) {
    deriv -= (t * cashflows[t]) / Math.pow(base, t + 1)
  }
  return deriv
}

export interface ComputeIrrOptions {
  /** Initial Newton-Raphson rate guess (decimal, default `0.1`). */
  guess?: number
  /** Maximum Newton-Raphson iterations per attempt (default `100`). */
  maxIterations?: number
  /** Residual convergence tolerance (default `1e-7`). */
  tolerance?: number
}

const IRR_MIN_RATE = -0.9999
const IRR_MAX_RATE = 100

/**
 * Computes Internal Rate of Return (decimal, e.g. `0.12` = 12%) for periodic cashflows
 * using bounded Newton-Raphson with a guaranteed bracketed bisection fallback.
 * Returns `null` when cashflows lack a sign change or no valid finite root exists.
 */
export function computeIrr(
  cashflows: readonly number[],
  opts: ComputeIrrOptions = {},
): number | null {
  if (cashflows.length < 2) return null

  let hasPositive = false
  let hasNegative = false
  let maxMagnitude = 0

  for (let i = 0; i < cashflows.length; i++) {
    const cf = cashflows[i]
    if (!Number.isFinite(cf)) return null
    if (cf > 0) hasPositive = true
    if (cf < 0) hasNegative = true
    const abs = Math.abs(cf)
    if (abs > maxMagnitude) maxMagnitude = abs
  }

  if (!hasPositive || !hasNegative || maxMagnitude === 0) return null

  const tolerance = opts.tolerance ?? 1e-7
  const maxIterations = opts.maxIterations ?? 100
  const residualLimit = Math.max(tolerance, maxMagnitude * 1e-7)

  const initialGuesses = [opts.guess ?? 0.1, 0.0, 0.25, 0.5, -0.2, 1.0]

  // Stage 1: bounded Newton-Raphson
  for (const startGuess of initialGuesses) {
    let rate = Math.min(IRR_MAX_RATE, Math.max(IRR_MIN_RATE, startGuess))
    for (let i = 0; i < maxIterations; i++) {
      const npv = computeNpv(rate, cashflows)
      if (!Number.isFinite(npv)) break
      if (Math.abs(npv) <= residualLimit) return rate

      const deriv = npvDerivative(rate, cashflows)
      if (!Number.isFinite(deriv) || Math.abs(deriv) < 1e-12) break

      const next = rate - npv / deriv
      if (!Number.isFinite(next)) break

      const clamped = Math.min(IRR_MAX_RATE, Math.max(IRR_MIN_RATE, next))
      if (Math.abs(clamped - rate) <= tolerance * 0.1) {
        const finalNpv = computeNpv(clamped, cashflows)
        if (Number.isFinite(finalNpv) && Math.abs(finalNpv) <= maxMagnitude * 1e-5) {
          return clamped
        }
        break
      }
      rate = clamped
    }
  }

  // Stage 2: deterministic bracket scan + bisection fallback
  const scanPoints = [
    -0.99, -0.95, -0.9, -0.8, -0.7, -0.6, -0.5, -0.4, -0.3, -0.2, -0.1, -0.05,
    0, 0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10, 20, 50, 100,
  ]

  let bracketLow: number | null = null
  let bracketHigh: number | null = null
  let npvLow = NaN

  let prevRate = scanPoints[0]
  let prevNpv = computeNpv(prevRate, cashflows)

  if (Number.isFinite(prevNpv) && Math.abs(prevNpv) <= residualLimit) {
    return prevRate
  }

  for (let i = 1; i < scanPoints.length; i++) {
    const curRate = scanPoints[i]
    const curNpv = computeNpv(curRate, cashflows)
    if (!Number.isFinite(curNpv)) {
      prevRate = curRate
      prevNpv = curNpv
      continue
    }
    if (Math.abs(curNpv) <= residualLimit) return curRate
    if (Number.isFinite(prevNpv) && prevNpv * curNpv < 0) {
      bracketLow = prevRate
      bracketHigh = curRate
      npvLow = prevNpv
      break
    }
    prevRate = curRate
    prevNpv = curNpv
  }

  if (bracketLow === null || bracketHigh === null) return null

  let lo = bracketLow
  let hi = bracketHigh
  let fLo = npvLow

  for (let i = 0; i < 120; i++) {
    const mid = (lo + hi) / 2
    const fMid = computeNpv(mid, cashflows)
    if (!Number.isFinite(fMid)) return null
    if (Math.abs(fMid) <= residualLimit || (hi - lo) / 2 <= tolerance * 0.01) {
      return mid
    }
    if (fLo * fMid <= 0) {
      hi = mid
    } else {
      lo = mid
      fLo = fMid
    }
  }

  const finalMid = (lo + hi) / 2
  const finalNpv = computeNpv(finalMid, cashflows)
  return Number.isFinite(finalNpv) && Math.abs(finalNpv) <= maxMagnitude * 1e-4 ? finalMid : null
}

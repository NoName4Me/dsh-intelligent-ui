/**
 * Pure TypeScript chart scale and tick utilities for @dsh-iui/viz.
 * Zero external runtime dependencies.
 */

function niceNumber(range: number, round: boolean): number {
  if (!Number.isFinite(range) || range <= 0) return 1
  const exponent = Math.floor(Math.log10(range))
  const fraction = range / Math.pow(10, exponent)
  let niceFraction: number

  if (round) {
    if (fraction < 1.5) niceFraction = 1
    else if (fraction < 3) niceFraction = 2
    else if (fraction < 7) niceFraction = 5
    else niceFraction = 10
  } else {
    if (fraction <= 1) niceFraction = 1
    else if (fraction <= 2) niceFraction = 2
    else if (fraction <= 5) niceFraction = 5
    else niceFraction = 10
  }

  return niceFraction * Math.pow(10, exponent)
}

function roundToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step === 0) return value
  const decimals = Math.max(0, -Math.floor(Math.log10(Math.abs(step))) + 2)
  const rounded = Number(value.toFixed(Math.min(decimals, 12)))
  return Object.is(rounded, -0) ? 0 : rounded
}

/**
 * Computes a padded, visually balanced [min, max] domain rounded to nice boundaries.
 * Preserves zero-anchoring when data lies purely on one side of zero.
 */
export function niceDomain(min: number, max: number, padRatio = 0.05): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  let lo = Math.min(min, max)
  let hi = Math.max(min, max)
  const safePad = Number.isFinite(padRatio) && padRatio >= 0 ? padRatio : 0

  if (lo === hi) {
    if (lo === 0) return [0, 1]
    const delta = Math.max(Math.abs(lo) * (safePad > 0 ? safePad : 0.1), 1)
    lo = lo > 0 ? Math.max(0, lo - delta) : lo - delta
    hi = hi < 0 ? Math.min(0, hi + delta) : hi + delta
  } else {
    const rawSpan = hi - lo
    const pad = rawSpan * safePad
    const paddedLo = lo - pad
    const paddedHi = hi + pad
    lo = lo >= 0 && paddedLo < 0 ? 0 : paddedLo
    hi = hi <= 0 && paddedHi > 0 ? 0 : paddedHi
  }

  const span = niceNumber(hi - lo, false)
  const step = niceNumber(span / 4, true)
  const niceMin = roundToStep(Math.floor(lo / step) * step, step)
  const niceMax = roundToStep(Math.ceil(hi / step) * step, step)

  if (niceMin === niceMax) {
    return [niceMin, niceMin + step]
  }
  return [niceMin, niceMax]
}

/**
 * Computes evenly spaced, human-readable tick values across [min, max].
 */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1]
  const targetCount = Math.max(2, Math.floor(count))
  let lo = Math.min(min, max)
  let hi = Math.max(min, max)

  if (lo === hi) {
    return [lo]
  }

  const range = niceNumber(hi - lo, false)
  const step = niceNumber(range / (targetCount - 1), true)
  const graphMin = Math.floor(lo / step) * step
  const graphMax = Math.ceil(hi / step) * step

  const ticks: number[] = []
  const maxSteps = Math.max(targetCount * 4, 64)
  for (let i = 0; i <= maxSteps; i++) {
    const value = roundToStep(graphMin + i * step, step)
    ticks.push(value)
    if (value >= graphMax - step * 1e-6) break
  }

  return ticks
}

export interface LinearScale {
  (value: number): number
  readonly domain: readonly [number, number]
  readonly range: readonly [number, number]
  invert: (px: number) => number
  clamp: (value: number) => number
}

/**
 * Creates a linear scale mapping numeric domain values into pixel/SVG coordinates.
 */
export function createLinearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): LinearScale {
  const [d0, d1] = domain
  const [r0, r1] = range
  const dSpan = d1 - d0
  const rSpan = r1 - r0
  const dMin = Math.min(d0, d1)
  const dMax = Math.max(d0, d1)

  const scale = ((value: number): number => {
    if (!Number.isFinite(value)) return r0
    if (dSpan === 0) return (r0 + r1) / 2
    return r0 + ((value - d0) / dSpan) * rSpan
  }) as LinearScale

  Object.defineProperty(scale, 'domain', { value: [d0, d1] as const, enumerable: true })
  Object.defineProperty(scale, 'range', { value: [r0, r1] as const, enumerable: true })

  scale.invert = (px: number): number => {
    if (!Number.isFinite(px)) return d0
    if (rSpan === 0) return (d0 + d1) / 2
    return d0 + ((px - r0) / rSpan) * dSpan
  }

  scale.clamp = (value: number): number => {
    if (!Number.isFinite(value)) return dMin
    return Math.min(dMax, Math.max(dMin, value))
  }

  return scale
}

export interface BandScale {
  (labelOrIndex: string | number): number
  readonly labels: readonly string[]
  readonly range: readonly [number, number]
  readonly bandwidth: number
  readonly step: number
  readonly padding: number
  center: (labelOrIndex: string | number) => number
  indexOf: (label: string) => number
}

/**
 * Creates a categorical band scale for bars, candlesticks, and X-axis slots.
 * Accepts either a string label or numeric index when invoked.
 */
export function createBandScale(
  labels: readonly string[],
  range: readonly [number, number],
  padding = 0.2,
): BandScale {
  const [r0, r1] = range
  const totalSpan = r1 - r0
  const absSpan = Math.abs(totalSpan)
  const direction = totalSpan >= 0 ? 1 : -1
  const safePadding = Number.isFinite(padding) ? Math.min(0.95, Math.max(0, padding)) : 0
  const count = labels.length
  const indexMap = new Map<string, number>()
  labels.forEach((label, idx) => {
    if (!indexMap.has(label)) indexMap.set(label, idx)
  })

  const step = count > 0 ? absSpan / (count + safePadding) : 0
  const bandwidth = step * (1 - safePadding)
  const outerOffset = (step * safePadding) / 2

  const resolveIndex = (labelOrIndex: string | number): number => {
    if (typeof labelOrIndex === 'number') {
      return Number.isFinite(labelOrIndex) ? labelOrIndex : -1
    }
    return indexMap.get(labelOrIndex) ?? -1
  }

  const bandStart = (labelOrIndex: string | number): number => {
    const idx = resolveIndex(labelOrIndex)
    if (idx < 0 || count === 0) return r0
    return r0 + direction * (outerOffset + idx * step)
  }

  const scale = ((labelOrIndex: string | number): number => bandStart(labelOrIndex)) as BandScale

  Object.defineProperty(scale, 'labels', { value: [...labels], enumerable: true })
  Object.defineProperty(scale, 'range', { value: [r0, r1] as const, enumerable: true })
  Object.defineProperty(scale, 'bandwidth', { value: bandwidth, enumerable: true })
  Object.defineProperty(scale, 'step', { value: step, enumerable: true })
  Object.defineProperty(scale, 'padding', { value: safePadding, enumerable: true })

  scale.center = (labelOrIndex: string | number): number => {
    const start = bandStart(labelOrIndex)
    const idx = resolveIndex(labelOrIndex)
    if (idx < 0 || count === 0) return start
    return start + direction * (bandwidth / 2)
  }

  scale.indexOf = (label: string): number => indexMap.get(label) ?? -1

  return scale
}

/**
 * Selects up to `maxLabels` evenly distributed indices from `[0, length - 1]`.
 * Always preserves the first and last index when `maxLabels >= 2` and `length >= 2`
 * to prevent overlapping X-axis labels inside ~720px chat columns.
 */
export function downsampleIndices(length: number, maxLabels: number): number[] {
  const n = Math.floor(length)
  const limit = Math.floor(maxLabels)
  if (n <= 0 || limit <= 0) return []
  if (n <= limit) {
    return Array.from({ length: n }, (_, i) => i)
  }
  if (limit === 1) return [0]
  if (limit === 2) return [0, n - 1]

  const result: number[] = []
  const last = n - 1
  for (let i = 0; i < limit; i++) {
    const idx = Math.round((i * last) / (limit - 1))
    if (result.length === 0 || idx > result[result.length - 1]) {
      result.push(idx)
    }
  }
  if (result[result.length - 1] !== last) {
    result[result.length - 1] = last
  }
  return result
}

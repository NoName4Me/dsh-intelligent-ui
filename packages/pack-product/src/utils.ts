// Shared pure TypeScript utilities for @dsh-iui/pack-product.
// Heavy calculations (date math, weight normalization, label collision avoidance,
// RICE scoring, smooth curve paths, PRD markdown formatting) stay in TS rather
// than the AST sandbox.

export const DAY_MS = 86_400_000

/** Parses ISO date (`YYYY-MM-DD` or full ISO string) into UTC midnight epoch ms. */
export function parseIsoDateMs(input: string): number {
  const trimmed = input.trim()
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed)
  if (match) {
    const y = Number(match[1])
    const m = Number(match[2])
    const d = Number(match[3])
    return Date.UTC(y, m - 1, d)
  }
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) ? parsed : NaN
}

/** Formats epoch ms into short `MM-DD` or `YYYY-MM` label depending on scale. */
export function formatDateLabel(ms: number, scale: 'week' | 'month' | 'quarter'): string {
  const dt = new Date(ms)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  if (scale === 'quarter') {
    const q = Math.floor(dt.getUTCMonth() / 3) + 1
    return `${y} Q${q}`
  }
  if (scale === 'month') {
    return `${y}-${m}`
  }
  return `${m}/${d}`
}

/** Formats epoch ms to `YYYY-MM-DD`. */
export function formatIsoDate(ms: number): string {
  const dt = new Date(ms)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Generates evenly aligned ruler ticks for GanttChart. */
export function buildTimelineTicks(
  minMs: number,
  maxMs: number,
  scale: 'week' | 'month' | 'quarter',
): Array<{ ms: number; label: string }> {
  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs) || maxMs <= minMs) {
    return [{ ms: minMs, label: formatDateLabel(minMs, scale) }]
  }
  const ticks: Array<{ ms: number; label: string }> = []
  const start = new Date(minMs)

  if (scale === 'week') {
    const stepDays = 7
    let cursor = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
    while (cursor <= maxMs && ticks.length < 24) {
      ticks.push({ ms: cursor, label: formatDateLabel(cursor, scale) })
      cursor += stepDays * DAY_MS
    }
  } else if (scale === 'month') {
    let year = start.getUTCFullYear()
    let month = start.getUTCMonth()
    let cursor = Date.UTC(year, month, 1)
    if (cursor < minMs) cursor = minMs
    ticks.push({ ms: cursor, label: formatDateLabel(cursor, scale) })
    month += 1
    while (ticks.length < 24) {
      if (month > 11) {
        year += 1
        month = 0
      }
      const next = Date.UTC(year, month, 1)
      if (next > maxMs) break
      ticks.push({ ms: next, label: formatDateLabel(next, scale) })
      month += 1
    }
  } else {
    let year = start.getUTCFullYear()
    let qMonth = Math.floor(start.getUTCMonth() / 3) * 3
    let cursor = Date.UTC(year, qMonth, 1)
    if (cursor < minMs) cursor = minMs
    ticks.push({ ms: cursor, label: formatDateLabel(cursor, scale) })
    qMonth += 3
    while (ticks.length < 16) {
      if (qMonth > 11) {
        year += 1
        qMonth -= 12
      }
      const next = Date.UTC(year, qMonth, 1)
      if (next > maxMs) break
      ticks.push({ ms: next, label: formatDateLabel(next, scale) })
      qMonth += 3
    }
  }

  return ticks
}

/**
 * Normalizes raw weights into percentages summing strictly to 100.0%
 * (using one decimal place largest-remainder rounding when possible).
 */
export function normalizeWeights(rawWeights: Record<string, number>, ids: readonly string[]): Record<string, number> {
  const result: Record<string, number> = {}
  if (ids.length === 0) return result

  const clean = ids.map((id) => Math.max(0, Number.isFinite(rawWeights[id]) ? rawWeights[id] : 0))
  const total = clean.reduce((sum, w) => sum + w, 0)

  if (total <= 0) {
    const evenTenths = Math.floor(1000 / ids.length)
    let remainder = 1000 - evenTenths * ids.length
    ids.forEach((id) => {
      const bonus = remainder > 0 ? 1 : 0
      remainder -= bonus
      result[id] = (evenTenths + bonus) / 10
    })
    return result
  }

  // Largest-remainder method in 0.1% units so normalized values always sum to exactly 100.0.
  const exactTenths = clean.map((w) => (w / total) * 1000)
  const floored = exactTenths.map((v) => Math.floor(v))
  let leftover = 1000 - floored.reduce((sum, v) => sum + v, 0)
  const order = exactTenths
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac)

  for (let i = 0; i < order.length && leftover > 0; i += 1) {
    floored[order[i].idx] += 1
    leftover -= 1
  }

  ids.forEach((id, idx) => {
    result[id] = floored[idx] / 10
  })
  return result
}

/** Estimates SVG text width accounting for CJK / full-width characters. */
export function estimateTextWidth(text: string, fontSize = 11): number {
  const scale = fontSize / 11
  let w = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      w += 11.2
    } else {
      w += 6.2
    }
  }
  return Math.max(18, Math.ceil(w * scale))
}

export interface LabelBox {
  x: number
  y: number
  w: number
  h: number
}

export interface PlacedBubbleLabel {
  id: string
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  box: LabelBox
}

function boxesOverlap(a: LabelBox, b: LabelBox, pad = 2): boolean {
  return !(
    a.x + a.w + pad <= b.x ||
    b.x + b.w + pad <= a.x ||
    a.y + a.h + pad <= b.y ||
    b.y + b.h + pad <= a.y
  )
}

/**
 * Deterministic anti-overlap label placer for scatter/bubble priority quadrants.
 * Places labels near their bubbles while dodging existing labels and plot bounds.
 */
export function placeNonOverlappingLabels(
  items: Array<{ id: string; label: string; cx: number; cy: number; r: number }>,
  bounds: { left: number; right: number; top: number; bottom: number },
): Map<string, PlacedBubbleLabel> {
  const placed = new Map<string, PlacedBubbleLabel>()
  const occupied: LabelBox[] = items.map((item) => ({
    x: item.cx - item.r,
    y: item.cy - item.r,
    w: item.r * 2,
    h: item.r * 2,
  }))
  const labelBoxes: LabelBox[] = []
  const h = 14

  // Larger bubbles get priority placement first.
  const sorted = [...items].sort((a, b) => b.r - a.r || a.cy - b.cy)

  for (const item of sorted) {
    const w = Math.min(estimateTextWidth(item.label, 10.5) + 4, bounds.right - bounds.left - 8)
    const r = item.r + 4
    const candidates: Array<{ x: number; y: number; anchor: 'start' | 'middle' | 'end'; box: LabelBox }> = [
      { x: item.cx, y: item.cy - r - 3, anchor: 'middle', box: { x: item.cx - w / 2, y: item.cy - r - h, w, h } },
      { x: item.cx + r + 2, y: item.cy + 4, anchor: 'start', box: { x: item.cx + r + 2, y: item.cy - h / 2, w, h } },
      { x: item.cx - r - 2, y: item.cy + 4, anchor: 'end', box: { x: item.cx - r - 2 - w, y: item.cy - h / 2, w, h } },
      { x: item.cx, y: item.cy + r + 11, anchor: 'middle', box: { x: item.cx - w / 2, y: item.cy + r + 1, w, h } },
      { x: item.cx, y: item.cy - r - h - 4, anchor: 'middle', box: { x: item.cx - w / 2, y: item.cy - r - h * 2 - 1, w, h } },
      { x: item.cx, y: item.cy + r + h + 11, anchor: 'middle', box: { x: item.cx - w / 2, y: item.cy + r + h + 1, w, h } },
      { x: item.cx + r + 2, y: item.cy - r, anchor: 'start', box: { x: item.cx + r + 2, y: item.cy - r - h + 4, w, h } },
      { x: item.cx - r - 2, y: item.cy - r, anchor: 'end', box: { x: item.cx - r - 2 - w, y: item.cy - r - h + 4, w, h } },
    ]

    let best = candidates[0]
    let bestScore = Infinity

    for (const c of candidates) {
      let score = 0
      // Heavy penalty for leaving plot bounds
      if (c.box.x < bounds.left) score += (bounds.left - c.box.x) * 20
      if (c.box.x + c.box.w > bounds.right) score += (c.box.x + c.box.w - bounds.right) * 20
      if (c.box.y < bounds.top) score += (bounds.top - c.box.y) * 20
      if (c.box.y + c.box.h > bounds.bottom) score += (c.box.y + c.box.h - bounds.bottom) * 20

      // Heavy penalty for overlapping placed labels
      for (const lb of labelBoxes) {
        if (boxesOverlap(c.box, lb, 2)) score += 500
      }
      // Moderate penalty for overlapping other bubbles
      for (const ob of occupied) {
        if (ob.x === item.cx - item.r && ob.y === item.cy - item.r) continue
        if (boxesOverlap(c.box, ob, 1)) score += 120
      }
      if (score < bestScore) {
        bestScore = score
        best = c
      }
      if (score === 0) break
    }

    // Clamp inside horizontal bounds cleanly
    let clampedX = best.x
    const clampedBox = { ...best.box }
    if (clampedBox.x < bounds.left + 2) {
      const dx = bounds.left + 2 - clampedBox.x
      clampedBox.x += dx
      clampedX += dx
    } else if (clampedBox.x + clampedBox.w > bounds.right - 2) {
      const dx = clampedBox.x + clampedBox.w - (bounds.right - 2)
      clampedBox.x -= dx
      clampedX -= dx
    }
    if (clampedBox.y < bounds.top + 2) {
      const dy = bounds.top + 2 - clampedBox.y
      clampedBox.y += dy
      labelBoxes.push(clampedBox)
      placed.set(item.id, { id: item.id, x: clampedX, y: best.y + dy, anchor: best.anchor, box: clampedBox })
    } else {
      labelBoxes.push(clampedBox)
      placed.set(item.id, { id: item.id, x: clampedX, y: best.y, anchor: best.anchor, box: clampedBox })
    }
  }

  return placed
}

/** Computes RICE score if reach/impact/confidence/effort are present. */
export function computeRiceScore(item: {
  reach?: number
  impact?: number
  confidence?: number
  effort?: number
  riceScore?: number
}): number | null {
  if (
    item.reach !== undefined &&
    item.impact !== undefined &&
    item.confidence !== undefined &&
    item.effort !== undefined &&
    item.effort > 0
  ) {
    const conf = item.confidence > 1 ? item.confidence / 100 : item.confidence
    return Number(((item.reach * item.impact * conf) / item.effort).toFixed(1))
  }
  if (item.riceScore !== undefined && Number.isFinite(item.riceScore)) {
    return item.riceScore
  }
  return null
}

/**
 * Generates a smooth SVG path through `(x, y)` points using monotone-safe
 * cubic Bezier control points (Catmull-Rom tension clamped to avoid overshoot).
 */
export function buildSmoothSvgPath(points: ReadonlyArray<{ x: number; y: number }>): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  if (points.length === 2) {
    const [p0, p1] = points
    const mx = (p0.x + p1.x) / 2
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${mx.toFixed(1)} ${p0.y.toFixed(1)}, ${mx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]

    const tension = 0.22
    const c1x = p1.x + (p2.x - p0.x) * tension
    const c1y = p1.y + (p2.y - p0.y) * tension
    const c2x = p2.x - (p3.x - p1.x) * tension
    const c2y = p2.y - (p3.y - p1.y) * tension

    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

export function buildDecisionMarkdown(
  title: string,
  criteria: Array<{ id: string; label: string; normalizedWeight: number }>,
  ranked: Array<{ label: string; totalScore: number; scores: Record<string, number>; note?: string }>,
): string {
  const lines: string[] = []
  lines.push(`### ${title}`)
  lines.push('')
  lines.push(
    `**权重口径**：${criteria.map((c) => `${c.label} ${c.normalizedWeight.toFixed(1)}%`).join(' / ')}`,
  )
  lines.push('')
  lines.push('| 排名 | 方案 | 加权总分 | ' + criteria.map((c) => c.label).join(' | ') + ' |')
  lines.push('| :--- | :--- | ---: | ' + criteria.map(() => '---:').join(' | ') + ' |')
  ranked.forEach((opt, idx) => {
    const scoreCells = criteria.map((c) => String(opt.scores[c.id] ?? 0)).join(' | ')
    lines.push(`| #${idx + 1} | ${opt.label} | ${opt.totalScore.toFixed(2)} | ${scoreCells} |`)
  })
  if (ranked[0]) {
    lines.push('')
    lines.push(`**推荐结论**：${ranked[0].label}（加权得分 ${ranked[0].totalScore.toFixed(2)}）${ranked[0].note ? ` — ${ranked[0].note}` : ''}`)
  }
  return lines.join('\n')
}

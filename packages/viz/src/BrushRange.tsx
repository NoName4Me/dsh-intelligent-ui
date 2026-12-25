import React from 'react'

export interface BrushRangeProps {
  /** Timeline category labels corresponding to each selectable index. */
  labels: readonly string[]
  /** Inclusive start index. */
  start: number
  /** Inclusive end index. */
  end: number
  /** Called with clamped `[nextStart, nextEnd]` whenever the brush changes. */
  onChange: (start: number, end: number) => void
  /** Minimum number of visible items in the selected window (inclusive). */
  minSpan?: number
  className?: string
  ariaLabel?: string
}

/**
 * Lightweight zero-dependency range brush for browsing long K-line, Gantt,
 * or cashflow timelines cleanly inside a ~720px chat column.
 */
export function BrushRange({
  labels,
  start,
  end,
  onChange,
  minSpan = 2,
  className,
  ariaLabel = '时间区间滑选',
}: BrushRangeProps): React.ReactElement | null {
  const total = labels.length
  if (total === 0) return null

  const maxIdx = total - 1
  const safeMinSpan = Math.min(total, Math.max(1, Math.floor(minSpan)))
  const safeStart = Math.max(0, Math.min(maxIdx - safeMinSpan + 1, Math.floor(start)))
  const safeEnd = Math.max(safeStart + safeMinSpan - 1, Math.min(maxIdx, Math.floor(end)))

  const startPct = maxIdx > 0 ? (safeStart / maxIdx) * 100 : 0
  const endPct = maxIdx > 0 ? (safeEnd / maxIdx) * 100 : 100
  const spanCount = safeEnd - safeStart + 1
  const isZoomed = safeStart > 0 || safeEnd < maxIdx

  const handleStartChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = Number(e.target.value)
    if (!Number.isFinite(raw)) return
    const maxStart = safeEnd - safeMinSpan + 1
    const nextStart = Math.max(0, Math.min(maxStart, Math.round(raw)))
    if (nextStart !== safeStart) {
      onChange(nextStart, safeEnd)
    }
  }

  const handleEndChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = Number(e.target.value)
    if (!Number.isFinite(raw)) return
    const minEnd = safeStart + safeMinSpan - 1
    const nextEnd = Math.min(maxIdx, Math.max(minEnd, Math.round(raw)))
    if (nextEnd !== safeEnd) {
      onChange(safeStart, nextEnd)
    }
  }

  return (
    <div
      className={['dsh-iui-viz-brush', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={ariaLabel}
    >
      <div className="dsh-iui-viz-brush-meta">
        <span className="dsh-iui-viz-brush-range">
          {labels[safeStart]} — {labels[safeEnd]}
        </span>
        <span className="dsh-iui-viz-brush-actions">
          <span className="dsh-iui-viz-brush-count">
            {spanCount} / {total}
          </span>
          {isZoomed && (
            <button
              type="button"
              className="dsh-iui-viz-brush-reset"
              onClick={() => onChange(0, maxIdx)}
            >
              全部
            </button>
          )}
        </span>
      </div>

      <div className="dsh-iui-viz-brush-track-wrap">
        <div className="dsh-iui-viz-brush-track" aria-hidden="true">
          <div
            className="dsh-iui-viz-brush-selection"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, endPct - startPct)}%`,
            }}
          />
        </div>
        <input
          type="range"
          className="dsh-iui-viz-brush-input dsh-iui-viz-brush-input--start"
          min={0}
          max={maxIdx}
          step={1}
          value={safeStart}
          disabled={total <= safeMinSpan}
          aria-label="起始位置"
          aria-valuetext={labels[safeStart]}
          onChange={handleStartChange}
        />
        <input
          type="range"
          className="dsh-iui-viz-brush-input dsh-iui-viz-brush-input--end"
          min={0}
          max={maxIdx}
          step={1}
          value={safeEnd}
          disabled={total <= safeMinSpan}
          aria-label="结束位置"
          aria-valuetext={labels[safeEnd]}
          onChange={handleEndChange}
        />
      </div>
    </div>
  )
}

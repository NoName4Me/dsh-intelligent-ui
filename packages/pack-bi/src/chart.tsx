import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { CHART_PALETTE, formatAxisTick, formatMetricValue } from './utils.js'

export interface ChartSeries {
  key: string
  label: string
  color?: string
  chartType?: 'bar' | 'line'
  yAxis?: 'left' | 'right'
}

export interface ReferenceLineConfig {
  value: number
  label?: string
  color?: string
  axis?: 'left' | 'right'
}

export interface QuadrantLabelsConfig {
  topLeft?: string
  topRight?: string
  bottomLeft?: string
  bottomRight?: string
}

type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'funnel' | 'combo' | 'scatter'

function resolveComboSeries(series: ChartSeries[], idx: number): {
  key: string
  label: string
  color: string
  chartType: 'bar' | 'line'
  yAxis: 'left' | 'right'
} {
  const color = series[idx].color ?? CHART_PALETTE[idx % CHART_PALETTE.length]
  const raw = series[idx]
  const chartType: 'bar' | 'line' =
    raw.chartType ?? (raw.yAxis === 'right' ? 'line' : idx === 0 ? 'bar' : 'line')
  const yAxis: 'left' | 'right' =
    raw.yAxis ?? (chartType === 'line' && series.some((s, i) => (s.chartType ?? (i === 0 ? 'bar' : 'line')) === 'bar') ? 'right' : 'left')
  return {
    key: raw.key,
    label: raw.label,
    color,
    chartType,
    yAxis,
  }
}

function ChartView(props: {
  title?: string
  subtitle?: string
  type: ChartType
  data: Array<Record<string, unknown>>
  xKey: string
  yKey?: string
  sizeKey?: string
  series: ChartSeries[]
  height: number
  stacked?: boolean
  selectedKey?: string
  referenceLine?: ReferenceLineConfig
  quadrantLabels?: QuadrantLabelsConfig
  drilldownLabel?: string
  onSelect?: (datum: Record<string, unknown>) => void
  onDrilldown?: (datum?: Record<string, unknown>) => void
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [drillSent, setDrillSent] = useState(false)

  const resolvedSeries = useMemo(() => {
    if (props.type === 'combo') {
      return props.series.map((_, idx) => resolveComboSeries(props.series, idx))
    }
    return props.series.map((s, idx) => ({
      ...s,
      color: s.color ?? CHART_PALETTE[idx % CHART_PALETTE.length],
      chartType: (s.chartType ?? (props.type === 'bar' ? 'bar' : 'line')) as 'bar' | 'line',
      yAxis: (s.yAxis ?? 'left') as 'left' | 'right',
    }))
  }, [props.series, props.type])

  const visibleSeries = resolvedSeries.filter((s) => !hidden.has(s.key))

  const toggleSeries = (key: string) => {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else if (next.size < resolvedSeries.length - 1) next.add(key)
      return next
    })
  }

  const hasRightAxis =
    props.type === 'combo' && visibleSeries.some((s) => s.yAxis === 'right')

  const { leftMax, rightMax } = useMemo(() => {
    let lMax = 0
    let rMax = 0
    const leftSeries = visibleSeries.filter((s) => s.yAxis !== 'right')
    const rightSeries = visibleSeries.filter((s) => s.yAxis === 'right')

    for (const row of props.data) {
      if ((props.type === 'bar' || props.type === 'combo') && props.stacked) {
        const lBars = leftSeries.filter((s) => props.type === 'bar' || s.chartType === 'bar')
        const lBarSum = lBars.reduce((acc, s) => acc + Math.max(0, Number(row[s.key] ?? 0)), 0)
        if (lBarSum > lMax) lMax = lBarSum
        for (const s of leftSeries.filter((ls) => props.type === 'combo' && ls.chartType === 'line')) {
          const v = Number(row[s.key] ?? 0)
          if (Number.isFinite(v) && v > lMax) lMax = v
        }
      } else {
        for (const s of leftSeries) {
          const v = Number(row[s.key] ?? 0)
          if (Number.isFinite(v) && v > lMax) lMax = v
        }
      }
      for (const s of rightSeries) {
        const v = Number(row[s.key] ?? 0)
        if (Number.isFinite(v) && v > rMax) rMax = v
      }
    }

    if (props.referenceLine) {
      const targetAxis = props.referenceLine.axis ?? 'left'
      if (targetAxis === 'right' && hasRightAxis) {
        rMax = Math.max(rMax, props.referenceLine.value * 1.05)
      } else {
        lMax = Math.max(lMax, props.referenceLine.value * 1.05)
      }
    }

    return { leftMax: lMax || 1, rightMax: rMax || 1 }
  }, [hasRightAxis, props.data, props.referenceLine, props.stacked, props.type, visibleSeries])

  const hasSelection = props.selectedKey !== undefined && props.selectedKey !== '' && props.selectedKey !== '全部'
  const isRowSelected = (row: Record<string, unknown>, idx?: number) => {
    if (!hasSelection) return false
    const xStr = String(row[props.xKey] ?? '')
    if (xStr === props.selectedKey) return true
    if (row.name !== undefined && String(row.name) === props.selectedKey) return true
    if (row.label !== undefined && String(row.label) === props.selectedKey) return true
    return idx !== undefined && String(idx) === props.selectedKey
  }

  const selectedDatum = useMemo(() => {
    if (!hasSelection) return undefined
    return props.data.find((row, idx) => isRowSelected(row, idx))
  }, [hasSelection, props.data, props.selectedKey, props.xKey])

  const handleDrilldownClick = () => {
    props.onDrilldown?.(selectedDatum)
    setDrillSent(true)
    setTimeout(() => setDrillSent(false), 1800)
  }

  const renderReferenceLine = (
    padL: number,
    viewW: number,
    padR: number,
    padT: number,
    innerH: number,
  ) => {
    if (!props.referenceLine) return null
    const axis = props.referenceLine.axis === 'right' && hasRightAxis ? 'right' : 'left'
    const domainMax = axis === 'right' ? rightMax : leftMax
    const y = padT + innerH - (Math.max(0, props.referenceLine.value) / domainMax) * innerH
    const color = props.referenceLine.color ?? 'var(--dsh-iui-warning, #d97706)'
    const labelText = props.referenceLine.label
      ? `${props.referenceLine.label} (${formatAxisTick(props.referenceLine.value)})`
      : formatAxisTick(props.referenceLine.value)
    const labelW = Math.max(
      48,
      Math.ceil(
        Array.from(labelText).reduce((w, ch) => w + (/[^\x00-\xff]/.test(ch) ? 10.5 : 6.2), 0),
      ) + 12,
    )
    return (
      <g className="dsh-iui-chart-refline">
        <line
          x1={padL}
          y1={y}
          x2={viewW - padR}
          y2={y}
          stroke={color}
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
        <rect
          x={viewW - padR - labelW}
          y={Math.max(2, y - 16)}
          width={labelW}
          height={15}
          rx={4}
          fill="var(--dsh-iui-surface, #fff)"
          fillOpacity="0.92"
        />
        <text
          x={viewW - padR - 4}
          y={Math.max(13, y - 5)}
          fontSize="10"
          fontWeight="600"
          textAnchor="end"
          fill={color}
        >
          {labelText}
        </text>
      </g>
    )
  }

  const renderBody = () => {
    if (props.data.length === 0) {
      return <div className="dsh-iui-empty">No chart data</div>
    }

    if (props.type === 'scatter') {
      const yKey = props.yKey ?? resolvedSeries[0]?.key
      if (!yKey) {
        return <div className="dsh-iui-empty">Scatter chart requires yKey or series</div>
      }
      const xVals = props.data.map((r) => Number(r[props.xKey] ?? 0)).filter(Number.isFinite)
      const yVals = props.data.map((r) => Number(r[yKey] ?? 0)).filter(Number.isFinite)
      const sizeVals = props.sizeKey
        ? props.data.map((r) => Math.max(0, Number(r[props.sizeKey!] ?? 0))).filter(Number.isFinite)
        : []
      const xMinRaw = Math.min(...xVals)
      const xMaxRaw = Math.max(...xVals)
      const yMinRaw = Math.min(...yVals)
      const yMaxRaw = Math.max(...yVals)
      const xPad = (xMaxRaw - xMinRaw) * 0.18 || Math.max(1, Math.abs(xMaxRaw) * 0.18)
      const yPad = (yMaxRaw - yMinRaw) * 0.18 || Math.max(1, Math.abs(yMaxRaw) * 0.18)
      const xMin = xMinRaw >= 0 ? Math.max(0, xMinRaw - xPad) : xMinRaw - xPad
      const xMax = xMaxRaw + xPad
      const yMin = yMinRaw >= 0 ? Math.max(0, yMinRaw - yPad) : yMinRaw - yPad
      const yMax = yMaxRaw + yPad
      const xSpan = xMax - xMin || 1
      const ySpan = yMax - yMin || 1
      const sizeMax = sizeVals.length > 0 ? Math.max(...sizeVals) : 1
      const sizeMin = sizeVals.length > 0 ? Math.min(...sizeVals) : 0
      const sizeSpan = sizeMax - sizeMin || 1

      const viewW = 560
      const viewH = Math.max(200, props.height)
      const padL = 48
      const padR = 24
      const padT = 22
      const padB = 34
      const innerW = viewW - padL - padR
      const innerH = viewH - padT - padB

      const xMid = padL + innerW / 2
      const yMid = padT + innerH / 2
      const ticks = [0, 0.25, 0.5, 0.75, 1]

      const hoveredRow = hoverIdx !== null ? props.data[hoverIdx] : null
      const pointLabel = (row: Record<string, unknown>, idx: number) =>
        String(row.label ?? row.name ?? row.id ?? `#${idx + 1}`)

      return (
        <div className="dsh-iui-chart-svg-wrap">
          <svg
            width="100%"
            viewBox={`0 0 ${viewW} ${viewH}`}
            role="img"
            aria-label={props.title ?? 'Scatter chart'}
            style={{ display: 'block', overflow: 'visible' }}
          >
            {/* Grid lines */}
            {ticks.map((t) => {
              const y = padT + innerH - t * innerH
              const x = padL + t * innerW
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={viewW - padR}
                    y2={y}
                    stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.08))"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text x={padL - 8} y={y + 4} fontSize="10" textAnchor="end" fill="var(--dsh-iui-text-muted, #64748b)">
                    {formatAxisTick(yMin + t * ySpan)}
                  </text>
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={padT + innerH}
                    stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.06))"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text x={x} y={viewH - 12} fontSize="10" textAnchor="middle" fill="var(--dsh-iui-text-muted, #64748b)">
                    {formatAxisTick(xMin + t * xSpan)}
                  </text>
                </g>
              )
            })}

            {/* Quadrant crosshairs & labels */}
            {props.quadrantLabels && (
              <g className="dsh-iui-scatter-quadrants" opacity="0.72">
                <line x1={xMid} y1={padT} x2={xMid} y2={padT + innerH} stroke="var(--dsh-iui-border-strong, #94a3b8)" strokeDasharray="4 4" />
                <line x1={padL} y1={yMid} x2={viewW - padR} y2={yMid} stroke="var(--dsh-iui-border-strong, #94a3b8)" strokeDasharray="4 4" />
                {props.quadrantLabels.topLeft && (
                  <text x={padL + 8} y={padT + 11} fontSize="9.5" fontWeight="600" fill="var(--dsh-iui-text-muted, #64748b)">
                    {props.quadrantLabels.topLeft}
                  </text>
                )}
                {props.quadrantLabels.topRight && (
                  <text x={viewW - padR - 8} y={padT + 11} fontSize="9.5" fontWeight="600" textAnchor="end" fill="var(--dsh-iui-text-muted, #64748b)">
                    {props.quadrantLabels.topRight}
                  </text>
                )}
                {props.quadrantLabels.bottomLeft && (
                  <text x={padL + 8} y={padT + innerH - 6} fontSize="9.5" fontWeight="600" fill="var(--dsh-iui-text-muted, #64748b)">
                    {props.quadrantLabels.bottomLeft}
                  </text>
                )}
                {props.quadrantLabels.bottomRight && (
                  <text x={viewW - padR - 8} y={padT + innerH - 6} fontSize="9.5" fontWeight="600" textAnchor="end" fill="var(--dsh-iui-text-muted, #64748b)">
                    {props.quadrantLabels.bottomRight}
                  </text>
                )}
              </g>
            )}

            {/* Scatter / bubble points */}
            {props.data.map((row, idx) => {
              const xv = Number(row[props.xKey] ?? 0)
              const yv = Number(row[yKey] ?? 0)
              const cx = padL + ((xv - xMin) / xSpan) * innerW
              const cy = padT + innerH - ((yv - yMin) / ySpan) * innerH
              const r = props.sizeKey
                ? 5 + ((Math.max(0, Number(row[props.sizeKey] ?? 0)) - sizeMin) / sizeSpan) * 13
                : 6
              const color = typeof row.color === 'string' ? row.color : CHART_PALETTE[idx % CHART_PALETTE.length]
              const selected = isRowSelected(row, idx)
              const dim = (hasSelection && !selected) || (hoverIdx !== null && hoverIdx !== idx)
              return (
                <g
                  key={idx}
                  className="dsh-iui-scatter-point"
                  style={{ cursor: props.onSelect ? 'pointer' : 'default' }}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => props.onSelect?.(row)}
                >
                  <circle
                    cx={cx}
                    cy={cy}
                    r={hoverIdx === idx || selected ? r + 2 : r}
                    fill={color}
                    fillOpacity={dim ? 0.25 : 0.72}
                    stroke={selected ? 'var(--dsh-iui-text, #0f172a)' : color}
                    strokeWidth={selected ? 2 : 1.25}
                    style={{ transition: 'opacity 140ms ease, r 140ms ease' }}
                  />
                  {Boolean(row.label || row.name) && (() => {
                    const placeBelow = cy - r - 14 < padT + 14
                    const labelY = placeBelow ? cy + r + 12 : cy - r - 4
                    return (
                      <text
                        x={cx}
                        y={labelY}
                        fontSize="10"
                        textAnchor="middle"
                        fontWeight={selected || hoverIdx === idx ? 650 : 500}
                        fill="var(--dsh-iui-text-secondary, #475569)"
                        opacity={dim ? 0.45 : 0.92}
                      >
                        {String(row.label ?? row.name)}
                      </text>
                    )
                  })()}
                </g>
              )
            })}
          </svg>

          {hoveredRow && hoverIdx !== null && (
            <div className="dsh-iui-chart-tooltip">
              <div style={{ fontWeight: 600, marginBottom: 3 }}>
                {pointLabel(hoveredRow, hoverIdx)}
              </div>
              <div className="dsh-iui-num">{props.xKey}: <strong>{Number(hoveredRow[props.xKey] ?? 0).toLocaleString('zh-CN')}</strong></div>
              <div className="dsh-iui-num">{yKey}: <strong>{Number(hoveredRow[yKey] ?? 0).toLocaleString('zh-CN')}</strong></div>
              {props.sizeKey && (
                <div className="dsh-iui-num">{props.sizeKey}: <strong>{Number(hoveredRow[props.sizeKey] ?? 0).toLocaleString('zh-CN')}</strong></div>
              )}
              {props.onSelect && (
                <div style={{ marginTop: 3, fontSize: 10.5, opacity: 0.6 }}>点击选中数据点</div>
              )}
            </div>
          )}
        </div>
      )
    }

    if (props.type === 'funnel') {
      const primary = visibleSeries[0] ?? resolvedSeries[0]
      if (!primary) return null
      const topVal = Math.max(1, ...props.data.map((r) => Number(r[primary.key] ?? 0)))
      return (
        <div className="dsh-iui-funnel">
          {props.data.map((row, idx) => {
            const val = Number(row[primary.key] ?? 0)
            const prevVal = idx > 0 ? Number(props.data[idx - 1][primary.key] ?? 0) : val
            const pct = Math.max(4, (val / topVal) * 100)
            const conv = idx > 0 && prevVal > 0 ? `${((val / prevVal) * 100).toFixed(1)}%` : '100%'
            const dim = hasSelection && !isRowSelected(row, idx)
            return (
              <div
                key={idx}
                className="dsh-iui-funnel-row"
                style={{ cursor: props.onSelect ? 'pointer' : 'default', opacity: dim ? 0.4 : 1 }}
                onClick={() => props.onSelect?.(row)}
              >
                <span style={{ fontWeight: 500 }}>{String(row[props.xKey] ?? '')}</span>
                <div className="dsh-iui-funnel-bar-track">
                  <div
                    className="dsh-iui-funnel-bar"
                    style={{
                      width: `${pct}%`,
                      background: CHART_PALETTE[idx % CHART_PALETTE.length],
                    }}
                  />
                </div>
                <span className="dsh-iui-num" style={{ fontSize: 12 }}>
                  {val.toLocaleString('zh-CN')} ({conv})
                </span>
              </div>
            )
          })}
        </div>
      )
    }

    if (props.type === 'pie') {
      const primary = visibleSeries[0] ?? resolvedSeries[0]
      if (!primary) return null
      const total = props.data.reduce((acc, r) => acc + Math.max(0, Number(r[primary.key] ?? 0)), 0) || 1
      let startAngle = -Math.PI / 2
      const cx = 90
      const cy = 90
      const radius = 72
      const slices = props.data.map((row, idx) => {
        const val = Math.max(0, Number(row[primary.key] ?? 0))
        const sweep = (val / total) * Math.PI * 2
        const endAngle = startAngle + sweep
        const x1 = cx + radius * Math.cos(startAngle)
        const y1 = cy + radius * Math.sin(startAngle)
        const x2 = cx + radius * Math.cos(endAngle)
        const y2 = cy + radius * Math.sin(endAngle)
        const largeArc = sweep > Math.PI ? 1 : 0
        const d =
          sweep >= Math.PI * 1.999
            ? `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
            : `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`
        startAngle = endAngle
        return {
          row,
          label: String(row[props.xKey] ?? ''),
          val,
          pct: ((val / total) * 100).toFixed(1),
          color: CHART_PALETTE[idx % CHART_PALETTE.length],
          d,
        }
      })
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
          <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={props.title ?? 'Pie chart'}>
            {slices.map((s, idx) => {
              const dim = (hoverIdx !== null && hoverIdx !== idx) || (hasSelection && !isRowSelected(s.row, idx))
              return (
                <path
                  key={idx}
                  d={s.d}
                  fill={s.color}
                  opacity={dim ? 0.4 : 1}
                  style={{ cursor: props.onSelect ? 'pointer' : 'default', transition: 'opacity 140ms ease' }}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => props.onSelect?.(s.row)}
                />
              )
            })}
            <circle cx={cx} cy={cy} r={36} fill="var(--dsh-iui-surface, #fff)" />
          </svg>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            {slices.map((s, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: props.onSelect ? 'pointer' : 'default',
                  opacity: hasSelection && !isRowSelected(s.row, idx) ? 0.45 : 1,
                }}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => props.onSelect?.(s.row)}
              >
                <span className="dsh-iui-legend-swatch" style={{ background: s.color }} />
                <span>{s.label}</span>
                <strong style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>
                  {s.val.toLocaleString('zh-CN')} ({s.pct}%)
                </strong>
              </div>
            ))}
          </div>
        </div>
      )
    }

    // Bar / Stacked Bar / Line / Area / Combo responsive SVG chart
    const viewW = 560
    const viewH = Math.max(160, props.height)
    const padL = 48
    const padR = hasRightAxis ? 46 : 16
    const padT = 18
    const padB = 34
    const innerW = viewW - padL - padR
    const innerH = viewH - padT - padB
    const count = props.data.length
    const slotW = innerW / Math.max(1, count)
    const yTicks = [0, 0.25, 0.5, 0.75, 1]

    const barSeries =
      props.type === 'bar'
        ? visibleSeries
        : props.type === 'combo'
          ? visibleSeries.filter((s) => s.chartType === 'bar')
          : []
    const lineSeries =
      props.type === 'line' || props.type === 'area'
        ? visibleSeries
        : props.type === 'combo'
          ? visibleSeries.filter((s) => s.chartType === 'line')
          : []

    const useSlotCenterX = props.type === 'bar' || (props.type === 'combo' && barSeries.length > 0)
    const xOfIndex = (idx: number) =>
      useSlotCenterX
        ? padL + idx * slotW + slotW / 2
        : padL + (count === 1 ? innerW / 2 : (idx / (count - 1)) * innerW)

    return (
      <div className="dsh-iui-chart-svg-wrap">
        <svg
          width="100%"
          viewBox={`0 0 ${viewW} ${viewH}`}
          role="img"
          aria-label={props.title ?? `${props.type} chart`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          {/* Left Y-axis ticks & grid lines */}
          {yTicks.map((t) => {
            const y = padT + innerH - t * innerH
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={viewW - padR}
                  y2={y}
                  stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.08))"
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  fontSize="10"
                  textAnchor="end"
                  fill="var(--dsh-iui-text-muted, #64748b)"
                >
                  {formatAxisTick(leftMax * t)}
                </text>
                {hasRightAxis && (
                  <text
                    x={viewW - padR + 8}
                    y={y + 4}
                    fontSize="10"
                    textAnchor="start"
                    fill="var(--dsh-iui-text-muted, #64748b)"
                  >
                    {formatAxisTick(rightMax * t)}
                  </text>
                )}
              </g>
            )
          })}

          {/* Bar / Stacked Bar / Combo Bar series */}
          {barSeries.length > 0 &&
            props.data.map((row, rIdx) => {
              const groupW = Math.min(72, slotW * 0.64)
              const startX = padL + rIdx * slotW + (slotW - groupW) / 2
              const dim = hasSelection && !isRowSelected(row, rIdx)
              let stackOffset = 0
              return (
                <g
                  key={rIdx}
                  style={{ cursor: props.onSelect ? 'pointer' : 'default', opacity: dim ? 0.36 : 1, transition: 'opacity 140ms ease' }}
                  onMouseEnter={() => setHoverIdx(rIdx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => props.onSelect?.(row)}
                >
                  <rect
                    x={padL + rIdx * slotW}
                    y={padT}
                    width={slotW}
                    height={innerH}
                    fill={hoverIdx === rIdx ? 'var(--dsh-iui-hover, rgba(0,0,0,0.035))' : 'transparent'}
                    rx={6}
                  />
                  {barSeries.map((s, sIdx) => {
                    const domainMax = s.yAxis === 'right' ? rightMax : leftMax
                    const val = Math.max(0, Number(row[s.key] ?? 0))
                    const h = (val / domainMax) * innerH
                    if (props.stacked) {
                      const y = padT + innerH - stackOffset - h
                      stackOffset += h
                      return (
                        <rect
                          key={s.key}
                          x={startX}
                          y={y}
                          width={groupW}
                          height={h}
                          rx={sIdx === barSeries.length - 1 ? 4 : 0}
                          fill={s.color}
                        />
                      )
                    }
                    const barW = groupW / Math.max(1, barSeries.length)
                    const x = startX + sIdx * barW + 1
                    const y = padT + innerH - h
                    return (
                      <rect
                        key={s.key}
                        x={x}
                        y={y}
                        width={Math.max(4, barW - 2)}
                        height={h}
                        rx={4}
                        fill={s.color}
                      />
                    )
                  })}
                </g>
              )
            })}

          {/* Crosshair for line/area/combo */}
          {lineSeries.length > 0 && hoverIdx !== null && (
            <line
              x1={xOfIndex(hoverIdx)}
              y1={padT}
              x2={xOfIndex(hoverIdx)}
              y2={padT + innerH}
              stroke="var(--dsh-iui-border-strong, #cbd5e1)"
              strokeDasharray="3 3"
            />
          )}

          {/* Reference / Benchmark line */}
          {renderReferenceLine(padL, viewW, padR, padT, innerH)}

          {/* Line / Area / Combo Line series */}
          {lineSeries.map((s) => {
            const domainMax = s.yAxis === 'right' ? rightMax : leftMax
            const pts = props.data.map((row, idx) => {
              const x = xOfIndex(idx)
              const val = Number(row[s.key] ?? 0)
              const y = padT + innerH - (val / domainMax) * innerH
              return { x, y, val, row }
            })
            const linePath = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
            const areaPath = `${pts[0]?.x.toFixed(1) ?? padL},${padT + innerH} ${linePath} ${pts[pts.length - 1]?.x.toFixed(1) ?? padL},${padT + innerH}`
            return (
              <g key={s.key}>
                {props.type === 'area' && (
                  <polygon points={areaPath} fill={s.color} fillOpacity="0.14" />
                )}
                <polyline
                  points={linePath}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {pts.map((p, idx) => (
                  <circle
                    key={idx}
                    cx={p.x}
                    cy={p.y}
                    r={hoverIdx === idx ? 5.5 : 3.5}
                    fill={s.color}
                    stroke="var(--dsh-iui-surface, #fff)"
                    strokeWidth="1.5"
                    style={{ cursor: props.onSelect ? 'pointer' : 'default' }}
                    onMouseEnter={() => setHoverIdx(idx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    onClick={() => props.onSelect?.(p.row)}
                  />
                ))}
              </g>
            )
          })}

          {/* X-axis labels */}
          {props.data.map((row, idx) => (
            <text
              key={idx}
              x={xOfIndex(idx)}
              y={viewH - 10}
              fontSize="11"
              textAnchor="middle"
              fontWeight={isRowSelected(row, idx) ? 700 : 400}
              fill={isRowSelected(row, idx) ? 'var(--dsh-iui-accent, #4d6bfe)' : 'var(--dsh-iui-text-secondary, #475569)'}
            >
              {String(row[props.xKey] ?? '')}
            </text>
          ))}
        </svg>

        {hoverIdx !== null && props.data[hoverIdx] && (
          <div className="dsh-iui-chart-tooltip">
            <div style={{ fontWeight: 600, marginBottom: 3 }}>
              {String(props.data[hoverIdx][props.xKey] ?? '')}
            </div>
            {visibleSeries.map((s) => (
              <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="dsh-iui-legend-swatch" style={{ background: s.color }} />
                <span>{s.label}:</span>
                <strong className="dsh-iui-num">{Number(props.data[hoverIdx][s.key] ?? 0).toLocaleString('zh-CN')}</strong>
              </div>
            ))}
            {props.onSelect && (
              <div style={{ marginTop: 3, fontSize: 10.5, opacity: 0.6 }}>点击以交叉筛选</div>
            )}
          </div>
        )}
      </div>
    )
  }

  const showLegend = props.type !== 'pie' && props.type !== 'funnel' && props.type !== 'scatter' && resolvedSeries.length > 0
  const showDrilldown = Boolean(props.onDrilldown)

  return (
    <div className="dsh-iui-chart-card">
      {(props.title || props.subtitle || showLegend || showDrilldown) && (
        <div className="dsh-iui-chart-header">
          <div>
            {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
          </div>
          <div className="dsh-iui-chart-controls">
            {showLegend && (
              <div className="dsh-iui-chart-legend">
                {resolvedSeries.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={hidden.has(s.key) ? 'dsh-iui-legend-btn dsh-iui-legend-btn--off' : 'dsh-iui-legend-btn'}
                    onClick={() => toggleSeries(s.key)}
                  >
                    <span
                      className="dsh-iui-legend-swatch"
                      style={{
                        background: s.color,
                        height: props.type === 'combo' && s.chartType === 'line' ? 3 : 9,
                        borderRadius: props.type === 'combo' && s.chartType === 'line' ? 2 : 3,
                      }}
                    />
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            {showDrilldown && (
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                onClick={handleDrilldownClick}
              >
                {drillSent ? '已发送 ✓' : (props.drilldownLabel ?? (selectedDatum ? `下钻 ${props.selectedKey}` : '下钻分析'))}
              </button>
            )}
          </div>
        </div>
      )}
      {renderBody()}
    </div>
  )
}

export const Chart = defineComponent({
  name: 'Chart',
  category: 'chart',
  description:
    'Interactive BI chart (bar/stacked bar, line, area, pie, funnel, combo dual-axis bar+line, scatter/bubble with quadrants) with referenceLine, hover tooltips, legend toggle, cross-filtering (`onSelect`), and optional `drilldownPrompt` emitting `bi.drilldown`.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    type: z.enum(['bar', 'line', 'area', 'pie', 'funnel', 'combo', 'scatter']).default('bar'),
    data: z.array(z.record(z.any())),
    xKey: z.string(),
    yKey: z.string().optional(),
    sizeKey: z.string().optional(),
    series: z
      .array(
        z.object({
          key: z.string(),
          label: z.string(),
          color: z.string().optional(),
          chartType: z.enum(['bar', 'line']).optional(),
          yAxis: z.enum(['left', 'right']).optional(),
        }),
      )
      .optional()
      .default([]),
    height: z.coerce.number().optional().default(230).transform((v) => Math.max(140, Math.min(560, Math.round(v)))),
    stacked: z.boolean().optional().default(false),
    selectedKey: z.string().optional(),
    referenceLine: z
      .object({
        value: z.number(),
        label: z.string().optional(),
        color: z.string().optional(),
        axis: z.enum(['left', 'right']).optional(),
      })
      .optional(),
    quadrantLabels: z
      .object({
        topLeft: z.string().optional(),
        topRight: z.string().optional(),
        bottomLeft: z.string().optional(),
        bottomRight: z.string().optional(),
      })
      .optional(),
    drilldownPrompt: z.string().optional(),
    drilldownLabel: z.string().optional(),
    onSelect: z.function().args(z.record(z.any())).returns(z.any()).optional(),
    onDrilldown: z.function().args(z.any()).returns(z.any()).optional(),
  }),
  render(props, ctx) {
    const canDrilldown = Boolean(props.drilldownPrompt || props.onDrilldown)
    return (
      <ChartView
        title={props.title}
        subtitle={props.subtitle}
        type={props.type}
        data={props.data}
        xKey={props.xKey}
        yKey={props.yKey}
        sizeKey={props.sizeKey}
        series={props.series}
        height={props.height}
        stacked={props.stacked}
        selectedKey={props.selectedKey}
        referenceLine={props.referenceLine}
        quadrantLabels={props.quadrantLabels}
        drilldownLabel={props.drilldownLabel}
        onSelect={props.onSelect}
        onDrilldown={
          canDrilldown
            ? (datum) => {
                props.onDrilldown?.(datum)
                const basePrompt =
                  props.drilldownPrompt ??
                  `请围绕图表「${props.title ?? '数据图表'}」${props.selectedKey ? `（聚焦：${props.selectedKey}）` : ''}做进一步下钻拆解。`
                ctx.emitAction('bi.drilldown', {
                  title: props.title,
                  selectedKey: props.selectedKey,
                  datum,
                  prompt: basePrompt,
                })
              }
            : undefined
        }
      />
    )
  },
})

export const Heatmap = defineComponent({
  name: 'Heatmap',
  category: 'chart',
  description: 'Cohort retention or dimension correlation matrix rendered as a clean cobalt heatmap.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    xLabels: z.array(z.string()).min(1),
    yLabels: z.array(z.string()).min(1),
    values: z.array(z.array(z.number().nullable())).min(1),
    format: z.enum(['number', 'percent', 'currency']).optional().default('percent'),
  }),
  render(props) {
    const flat = props.values.flat().filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    const min = flat.length > 0 ? Math.min(...flat) : 0
    const max = flat.length > 0 ? Math.max(...flat) : 100
    const range = max - min || 1

    return (
      <div className="dsh-iui-chart-card">
        {(props.title || props.subtitle) && (
          <div className="dsh-iui-chart-header">
            <div>
              {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
              {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
            </div>
          </div>
        )}
        <div className="dsh-iui-heatmap-wrap">
          <table className="dsh-iui-heatmap">
            <thead>
              <tr>
                <th />
                {props.xLabels.map((xl) => (
                  <th key={xl}>{xl}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.yLabels.map((yl, rIdx) => (
                <tr key={yl}>
                  <th className="dsh-iui-hm-rowlabel">{yl}</th>
                  {props.xLabels.map((xl, cIdx) => {
                    const val = props.values[rIdx]?.[cIdx]
                    if (val === null || val === undefined || !Number.isFinite(val)) {
                      return (
                        <td key={xl} style={{ background: 'var(--dsh-iui-surface-muted)', color: 'var(--dsh-iui-text-muted)' }}>
                          —
                        </td>
                      )
                    }
                    const ratio = Math.max(0, Math.min(1, (val - min) / range))
                    const bg = `rgba(77, 107, 254, ${(0.08 + ratio * 0.78).toFixed(2)})`
                    const fg = ratio > 0.52 ? '#ffffff' : 'var(--dsh-iui-text)'
                    return (
                      <td key={xl} style={{ background: bg, color: fg }} title={`${yl} · ${xl}: ${formatMetricValue(val, props.format)}`}>
                        {formatMetricValue(val, props.format)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  },
})

export const WaterfallChart = defineComponent({
  name: 'WaterfallChart',
  category: 'chart',
  description: 'Bridge / attribution waterfall chart showing how start + deltas reach a final total.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    format: z.enum(['number', 'currency', 'percent']).optional().default('number'),
    items: z.array(
      z.object({
        label: z.string(),
        value: z.number(),
        type: z.enum(['start', 'delta', 'total']).optional().default('delta'),
      }),
    ).min(2),
  }),
  render(props) {
    let running = 0
    const bars = props.items.map((item) => {
      if (item.type === 'start' || item.type === 'total') {
        const start = 0
        const end = item.value
        running = item.value
        return { ...item, start, end, low: Math.min(start, end), high: Math.max(start, end) }
      }
      const start = running
      const end = running + item.value
      running = end
      return { ...item, start, end, low: Math.min(start, end), high: Math.max(start, end) }
    })

    const maxVal = Math.max(1, ...bars.map((b) => b.high))
    const minVal = Math.min(0, ...bars.map((b) => b.low))
    const span = maxVal - minVal || 1
    const viewW = 560
    const viewH = 220
    const padL = 42
    const padR = 16
    const padT = 24
    const padB = 34
    const innerW = viewW - padL - padR
    const innerH = viewH - padT - padB
    const slotW = innerW / bars.length
    const barW = Math.min(54, slotW * 0.62)
    const yOf = (v: number) => padT + innerH - ((v - minVal) / span) * innerH

    return (
      <div className="dsh-iui-chart-card">
        {(props.title || props.subtitle) && (
          <div className="dsh-iui-chart-header">
            <div>
              {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
              {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
            </div>
          </div>
        )}
        <svg width="100%" viewBox={`0 0 ${viewW} ${viewH}`} role="img" aria-label={props.title ?? 'Waterfall chart'}>
          <line x1={padL} y1={yOf(0)} x2={viewW - padR} y2={yOf(0)} stroke="var(--dsh-iui-border)" />
          {bars.map((b, idx) => {
            const x = padL + idx * slotW + (slotW - barW) / 2
            const yTop = yOf(b.high)
            const h = Math.max(3, yOf(b.low) - yTop)
            const color =
              b.type === 'start' || b.type === 'total'
                ? '#4d6bfe'
                : b.value >= 0
                  ? '#10b981'
                  : '#dc2626'
            const valLabel =
              b.type === 'delta'
                ? `${b.value >= 0 ? '+' : ''}${formatMetricValue(b.value, props.format)}`
                : formatMetricValue(b.value, props.format)
            const prev = bars[idx - 1]
            return (
              <g key={`${b.label}-${idx}`}>
                {prev && b.type !== 'start' && (
                  <line
                    x1={padL + (idx - 1) * slotW + (slotW + barW) / 2}
                    y1={yOf(prev.end)}
                    x2={x}
                    y2={yOf(prev.end)}
                    stroke="var(--dsh-iui-border-strong)"
                    strokeDasharray="3 3"
                  />
                )}
                <rect x={x} y={yTop} width={barW} height={h} rx={4} fill={color} />
                <text
                  x={x + barW / 2}
                  y={yTop - 6}
                  fontSize="10.5"
                  fontWeight="600"
                  textAnchor="middle"
                  fill="var(--dsh-iui-text-secondary)"
                >
                  {valLabel}
                </text>
                <text
                  x={x + barW / 2}
                  y={viewH - 10}
                  fontSize="11"
                  textAnchor="middle"
                  fill="var(--dsh-iui-text-secondary)"
                >
                  {b.label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    )
  },
})

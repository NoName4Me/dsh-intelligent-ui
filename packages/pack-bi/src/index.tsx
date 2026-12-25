import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent, definePack } from '@dsh-iui/core'

// DeepSeek-harmonized, colorblind-conscious calm chart palette
const CHART_PALETTE = ['#4d6bfe', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899']

function formatMetricValue(value: number | string, format?: 'raw' | 'currency' | 'percent' | 'compact' | 'number'): string {
  if (typeof value === 'string') return value
  switch (format) {
    case 'currency':
      if (Math.abs(value) >= 1_000_000) return `¥${(value / 10_000).toFixed(1)}万`
      return `¥${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    case 'percent':
      return `${value.toFixed(1)}%`
    case 'compact':
      if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
      if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`
      return value.toLocaleString('zh-CN')
    default:
      return value.toLocaleString('zh-CN')
  }
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null
  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const w = 120
  const h = 26
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - 3 - ((v - min) / range) * (h - 6)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const areaPoints = `0,${h} ${points.join(' ')} ${w},${h}`
  return (
    <svg className="dsh-iui-kpi-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={areaPoints} fill={color} fillOpacity="0.14" />
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const kpiItemSchema = z.object({
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  format: z.enum(['raw', 'currency', 'percent', 'compact']).optional(),
  delta: z.string().optional(),
  trend: z.enum(['up', 'down', 'flat']).optional(),
  sparkline: z.array(z.number()).optional(),
})

const KpiCard = defineComponent({
  name: 'KpiCard',
  category: 'domain',
  description: 'Executive BI KPI card with formatted metric value, delta badge, and inline SVG sparkline.',
  acceptsChildren: false,
  props: kpiItemSchema,
  render(props) {
    const tone = props.trend === 'up' ? 'positive' : props.trend === 'down' ? 'danger' : 'neutral'
    const sparkColor = props.trend === 'up' ? '#10b981' : props.trend === 'down' ? '#dc2626' : '#4d6bfe'
    const arrow = props.trend === 'up' ? '↑ ' : props.trend === 'down' ? '↓ ' : ''
    return (
      <div className="dsh-iui-kpi-card">
        <div className="dsh-iui-kpi-top">
          <span className="dsh-iui-kpi-label">{props.label}</span>
          {props.delta && (
            <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
              {arrow}{props.delta}
            </span>
          )}
        </div>
        <div className="dsh-iui-kpi-value">{formatMetricValue(props.value, props.format)}</div>
        {props.sparkline && props.sparkline.length > 1 && (
          <Sparkline data={props.sparkline} color={sparkColor} />
        )}
      </div>
    )
  },
})

const KpiGrid = defineComponent({
  name: 'KpiGrid',
  category: 'domain',
  description: 'Responsive strip of quiet BI KPI cards with sparklines and period-over-period deltas.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(kpiItemSchema).min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-kpi-grid">
        {props.items.map((item, idx) => {
          const tone = item.trend === 'up' ? 'positive' : item.trend === 'down' ? 'danger' : 'neutral'
          const sparkColor = item.trend === 'up' ? '#10b981' : item.trend === 'down' ? '#dc2626' : '#4d6bfe'
          const arrow = item.trend === 'up' ? '↑ ' : item.trend === 'down' ? '↓ ' : ''
          return (
            <div key={`${item.label}-${idx}`} className="dsh-iui-kpi-card">
              <div className="dsh-iui-kpi-top">
                <span className="dsh-iui-kpi-label">{item.label}</span>
                {item.delta && (
                  <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
                    {arrow}{item.delta}
                  </span>
                )}
              </div>
              <div className="dsh-iui-kpi-value">{formatMetricValue(item.value, item.format)}</div>
              {item.sparkline && item.sparkline.length > 1 && (
                <Sparkline data={item.sparkline} color={sparkColor} />
              )}
            </div>
          )
        })}
      </div>
    )
  },
})

interface ChartSeries {
  key: string
  label: string
  color?: string
}

function ChartView(props: {
  title?: string
  subtitle?: string
  type: 'bar' | 'line' | 'area' | 'pie' | 'funnel'
  data: Array<Record<string, unknown>>
  xKey: string
  series: ChartSeries[]
  height: number
  stacked?: boolean
  selectedKey?: string
  onSelect?: (datum: Record<string, unknown>) => void
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const resolvedSeries = useMemo(
    () =>
      props.series.map((s, idx) => ({
        ...s,
        color: s.color ?? CHART_PALETTE[idx % CHART_PALETTE.length],
      })),
    [props.series],
  )

  const visibleSeries = resolvedSeries.filter((s) => !hidden.has(s.key))

  const toggleSeries = (key: string) => {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else if (next.size < resolvedSeries.length - 1) next.add(key)
      return next
    })
  }

  const maxVal = useMemo(() => {
    let m = 0
    for (const row of props.data) {
      if (props.type === 'bar' && props.stacked) {
        const sum = visibleSeries.reduce((acc, s) => acc + Math.max(0, Number(row[s.key] ?? 0)), 0)
        if (sum > m) m = sum
      } else {
        for (const s of visibleSeries) {
          const v = Number(row[s.key] ?? 0)
          if (Number.isFinite(v) && v > m) m = v
        }
      }
    }
    return m || 1
  }, [props.data, props.stacked, props.type, visibleSeries])

  const hasSelection = props.selectedKey !== undefined && props.selectedKey !== '' && props.selectedKey !== '全部'
  const isRowSelected = (row: Record<string, unknown>) =>
    hasSelection && String(row[props.xKey] ?? '') === props.selectedKey

  const renderBody = () => {
    if (props.data.length === 0) {
      return <div className="dsh-iui-empty">No chart data</div>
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
            const dim = hasSelection && !isRowSelected(row)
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
              const dim = (hoverIdx !== null && hoverIdx !== idx) || (hasSelection && !isRowSelected(s.row))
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
                  opacity: hasSelection && !isRowSelected(s.row) ? 0.45 : 1,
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

    // Bar / Stacked Bar / Line / Area responsive SVG chart
    const viewW = 560
    const viewH = Math.max(160, props.height)
    const padL = 48
    const padR = 16
    const padT = 16
    const padB = 34
    const innerW = viewW - padL - padR
    const innerH = viewH - padT - padB
    const count = props.data.length
    const slotW = innerW / Math.max(1, count)
    const yTicks = [0, 0.25, 0.5, 0.75, 1]

    return (
      <div className="dsh-iui-chart-svg-wrap">
        <svg
          width="100%"
          viewBox={`0 0 ${viewW} ${viewH}`}
          role="img"
          aria-label={props.title ?? `${props.type} chart`}
          style={{ display: 'block', overflow: 'visible' }}
        >
          {yTicks.map((t) => {
            const y = padT + innerH - t * innerH
            const labelVal = maxVal * t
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
                  {labelVal >= 1_000_000
                    ? `${(labelVal / 1_000_000).toFixed(1)}M`
                    : labelVal >= 1000
                      ? `${(labelVal / 1000).toFixed(0)}K`
                      : Math.round(labelVal)}
                </text>
              </g>
            )
          })}

          {/* Bar / Stacked Bar series */}
          {props.type === 'bar' &&
            props.data.map((row, rIdx) => {
              const groupW = Math.min(72, slotW * 0.68)
              const startX = padL + rIdx * slotW + (slotW - groupW) / 2
              const dim = hasSelection && !isRowSelected(row)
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
                  {visibleSeries.map((s, sIdx) => {
                    const val = Math.max(0, Number(row[s.key] ?? 0))
                    const h = (val / maxVal) * innerH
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
                          rx={sIdx === visibleSeries.length - 1 ? 4 : 0}
                          fill={s.color}
                        />
                      )
                    }
                    const barW = groupW / Math.max(1, visibleSeries.length)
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

          {/* Crosshair for line/area */}
          {(props.type === 'line' || props.type === 'area') && hoverIdx !== null && (
            <line
              x1={padL + (count === 1 ? innerW / 2 : (hoverIdx / (count - 1)) * innerW)}
              y1={padT}
              x2={padL + (count === 1 ? innerW / 2 : (hoverIdx / (count - 1)) * innerW)}
              y2={padT + innerH}
              stroke="var(--dsh-iui-border-strong, #cbd5e1)"
              strokeDasharray="3 3"
            />
          )}

          {/* Line / Area series */}
          {(props.type === 'line' || props.type === 'area') &&
            visibleSeries.map((s) => {
              const pts = props.data.map((row, idx) => {
                const x = padL + (count === 1 ? innerW / 2 : (idx / (count - 1)) * innerW)
                const val = Number(row[s.key] ?? 0)
                const y = padT + innerH - (val / maxVal) * innerH
                return { x, y, val, row }
              })
              const linePath = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
              const areaPath = `${padL},${padT + innerH} ${linePath} ${pts[pts.length - 1]?.x.toFixed(1) ?? padL},${padT + innerH}`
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
          {props.data.map((row, idx) => {
            const x =
              props.type === 'bar'
                ? padL + idx * slotW + slotW / 2
                : padL + (count === 1 ? innerW / 2 : (idx / (count - 1)) * innerW)
            return (
              <text
                key={idx}
                x={x}
                y={viewH - 10}
                fontSize="11"
                textAnchor="middle"
                fontWeight={isRowSelected(row) ? 700 : 400}
                fill={isRowSelected(row) ? 'var(--dsh-iui-accent, #4d6bfe)' : 'var(--dsh-iui-text-secondary, #475569)'}
              >
                {String(row[props.xKey] ?? '')}
              </text>
            )
          })}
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
                <strong>{Number(props.data[hoverIdx][s.key] ?? 0).toLocaleString('zh-CN')}</strong>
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

  return (
    <div className="dsh-iui-chart-card">
      {(props.title || props.subtitle || resolvedSeries.length > 1) && (
        <div className="dsh-iui-chart-header">
          <div>
            {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
          </div>
          {props.type !== 'pie' && props.type !== 'funnel' && resolvedSeries.length > 0 && (
            <div className="dsh-iui-chart-legend">
              {resolvedSeries.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={hidden.has(s.key) ? 'dsh-iui-legend-btn dsh-iui-legend-btn--off' : 'dsh-iui-legend-btn'}
                  onClick={() => toggleSeries(s.key)}
                >
                  <span className="dsh-iui-legend-swatch" style={{ background: s.color }} />
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {renderBody()}
    </div>
  )
}

const Chart = defineComponent({
  name: 'Chart',
  category: 'chart',
  description:
    'Interactive BI chart (bar/stacked bar, line, area, pie, funnel) with hover tooltips, legend toggle, and click-to-cross-filter (`onSelect`).',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    type: z.enum(['bar', 'line', 'area', 'pie', 'funnel']).default('bar'),
    data: z.array(z.record(z.any())),
    xKey: z.string(),
    series: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        color: z.string().optional(),
      }),
    ).min(1),
    height: z.coerce.number().optional().default(230).transform((v) => Math.max(140, Math.min(560, Math.round(v)))),
    stacked: z.boolean().optional().default(false),
    selectedKey: z.string().optional(),
    onSelect: z.function().args(z.record(z.any())).returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <ChartView
        title={props.title}
        subtitle={props.subtitle}
        type={props.type}
        data={props.data}
        xKey={props.xKey}
        series={props.series}
        height={props.height}
        stacked={props.stacked}
        selectedKey={props.selectedKey}
        onSelect={props.onSelect}
      />
    )
  },
})

const Heatmap = defineComponent({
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

const WaterfallChart = defineComponent({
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

interface BiColumn {
  key: string
  label: string
  type?: 'text' | 'number' | 'currency' | 'percent' | 'badge'
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '')
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

function DataTableView(props: {
  title?: string
  columns: BiColumn[]
  rows: Array<Record<string, unknown>>
  pageSize: number
  exportable: boolean
  searchable: boolean
  showSummary: boolean
  onExport?: (csv: string, rowCount: number) => void
}) {
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = q
      ? props.rows.filter((r) =>
          props.columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q)),
        )
      : [...props.rows]
    if (sortKey) {
      base.sort((a, b) => {
        const av = a[sortKey]
        const bv = b[sortKey]
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return base
  }, [props.columns, props.rows, search, sortDir, sortKey])

  const totalPages = Math.max(1, Math.ceil(filtered.length / props.pageSize))
  const safePage = Math.min(page, totalPages - 1)
  const visible = filtered.slice(safePage * props.pageSize, (safePage + 1) * props.pageSize)

  const formatCell = (val: unknown, type?: BiColumn['type']) => {
    if (type === 'badge') {
      return <span className="dsh-iui-badge dsh-iui-badge--info">{String(val ?? '')}</span>
    }
    if (type === 'currency') return formatMetricValue(Number(val ?? 0), 'currency')
    if (type === 'percent') return formatMetricValue(Number(val ?? 0), 'percent')
    if (type === 'number') return Number(val ?? 0).toLocaleString('zh-CN')
    return String(val ?? '')
  }

  const handleExport = () => {
    const header = props.columns.map((c) => escapeCsvCell(c.label)).join(',')
    const body = filtered.map((r) => props.columns.map((c) => escapeCsvCell(r[c.key])).join(','))
    const csv = [header, ...body].join('\n')
    props.onExport?.(csv, filtered.length)
    try {
      if (typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${(props.title ?? 'data-export').replace(/\s+/g, '_')}.csv`
        a.click()
        URL.revokeObjectURL(url)
      }
    } catch {
      // Ignore in headless tests.
    }
  }

  return (
    <div className="dsh-iui-table-wrap">
      <div className="dsh-iui-table-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {props.title && <strong style={{ fontSize: 13.5 }}>{props.title}</strong>}
          {props.searchable && (
            <input
              className="dsh-iui-input"
              placeholder="Search table…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="dsh-iui-text--caption">{filtered.length} records</span>
          {props.exportable && (
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" onClick={handleExport}>
              Export CSV
            </button>
          )}
        </div>
      </div>

      <div className="dsh-iui-table-scroll">
        <table className="dsh-iui-table">
          <thead>
            <tr>
              {props.columns.map((col) => {
                const isNum = col.type === 'number' || col.type === 'currency' || col.type === 'percent'
                return (
                  <th
                    key={col.key}
                    className={`dsh-iui-th-sortable${isNum ? ' dsh-iui-num' : ''}`}
                    onClick={() => {
                      if (sortKey === col.key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
                      else {
                        setSortKey(col.key)
                        setSortDir(isNum ? 'desc' : 'asc')
                      }
                    }}
                  >
                    {col.label}
                    {sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, idx) => (
              <tr key={idx}>
                {props.columns.map((col) => {
                  const isNum = col.type === 'number' || col.type === 'currency' || col.type === 'percent'
                  return (
                    <td key={col.key} className={isNum ? 'dsh-iui-num' : undefined}>
                      {formatCell(row[col.key], col.type)}
                    </td>
                  )
                })}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={props.columns.length} style={{ textAlign: 'center', opacity: 0.6 }}>
                  No records match filter
                </td>
              </tr>
            )}
          </tbody>
          {props.showSummary && filtered.length > 0 && (
            <tfoot>
              <tr>
                {props.columns.map((col, idx) => {
                  if (idx === 0) return <td key={col.key}>合计 / Summary</td>
                  if (col.type === 'number' || col.type === 'currency') {
                    const sum = filtered.reduce((acc, r) => acc + Number(r[col.key] ?? 0), 0)
                    return (
                      <td key={col.key} className="dsh-iui-num">
                        {formatMetricValue(sum, col.type === 'currency' ? 'currency' : 'raw')}
                      </td>
                    )
                  }
                  if (col.type === 'percent') {
                    const avg = filtered.reduce((acc, r) => acc + Number(r[col.key] ?? 0), 0) / filtered.length
                    return (
                      <td key={col.key} className="dsh-iui-num">
                        avg {avg.toFixed(1)}%
                      </td>
                    )
                  }
                  return <td key={col.key}>—</td>
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {totalPages > 1 && (
        <div className="dsh-iui-pagination">
          <span>Page {safePage + 1} / {totalPages}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              Prev
            </button>
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const DataTable = defineComponent({
  name: 'DataTable',
  category: 'data',
  description: 'BI data table with typed columns, sorting, search, pagination, summary totals, and CSV export.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    columns: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        type: z.enum(['text', 'number', 'currency', 'percent', 'badge']).optional(),
      }),
    ),
    rows: z.array(z.record(z.any())),
    pageSize: z.coerce.number().optional().default(10).transform((v) => Math.max(3, Math.min(50, Math.round(v)))),
    exportable: z.boolean().optional().default(true),
    searchable: z.boolean().optional().default(true),
    showSummary: z.boolean().optional().default(true),
  }),
  render(props, ctx) {
    return (
      <DataTableView
        title={props.title}
        columns={props.columns}
        rows={props.rows}
        pageSize={props.pageSize}
        exportable={props.exportable}
        searchable={props.searchable}
        showSummary={props.showSummary}
        onExport={(csv, rowCount) => {
          ctx.emitAction('bi.export_csv', { title: props.title, rowCount, bytes: csv.length })
        }}
      />
    )
  },
})

const FilterBar = defineComponent({
  name: 'FilterBar',
  category: 'domain',
  description: 'Interactive BI dimension filter bar (chip groups or dropdowns) driving KPI/Chart/DataTable state.',
  acceptsChildren: false,
  props: z.object({
    filters: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.string(),
        options: z.array(z.string()),
        mode: z.enum(['chips', 'select']).optional().default('chips'),
        onChange: z.function().args(z.string()).returns(z.any()).optional(),
      }),
    ),
    onReset: z.function().args().returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <div className="dsh-iui-filterbar" role="group" aria-label="Filters">
        {props.filters.map((f) => (
          <div key={f.key} className="dsh-iui-filter-item">
            <span className="dsh-iui-field-label">{f.label}:</span>
            {f.mode === 'select' ? (
              <select
                className="dsh-iui-select"
                value={f.value}
                onChange={(e) => f.onChange?.(e.target.value)}
              >
                {f.options.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            ) : (
              <div className="dsh-iui-filter-chips">
                {f.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={f.value === opt}
                    className={f.value === opt ? 'dsh-iui-chip dsh-iui-chip--active' : 'dsh-iui-chip'}
                    onClick={() => f.onChange?.(opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {props.onReset && (
          <button
            type="button"
            className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
            style={{ marginLeft: 'auto' }}
            onClick={() => props.onReset?.()}
          >
            重置筛选
          </button>
        )}
      </div>
    )
  },
})

function SqlBlockView(props: {
  title: string
  sql: string
  rowCount?: number
  latencyMs?: number
  drilldownLabel?: string
  onDrilldown?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [sent, setSent] = useState(false)

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(props.sql)
    } catch {
      // Clipboard may be unavailable in jsdom.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleDrilldown = () => {
    props.onDrilldown?.()
    setSent(true)
    setTimeout(() => setSent(false), 2000)
  }

  return (
    <div className="dsh-iui-sql">
      <div className="dsh-iui-sql-header">
        <div className="dsh-iui-sql-meta">
          <span>SQL · {props.title}</span>
          {props.rowCount !== undefined && (
            <span className="dsh-iui-badge dsh-iui-badge--neutral">{props.rowCount} rows</span>
          )}
          {props.latencyMs !== undefined && (
            <span className="dsh-iui-badge dsh-iui-badge--positive">{props.latencyMs}ms</span>
          )}
        </div>
        <div className="dsh-iui-sql-actions">
          <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost" onClick={handleCopy}>
            {copied ? '已复制' : '复制 SQL'}
          </button>
          {props.onDrilldown && (
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary" onClick={handleDrilldown}>
              {sent ? '已发送 ✓' : (props.drilldownLabel ?? '下钻分析')}
            </button>
          )}
        </div>
      </div>
      <pre className="dsh-iui-sql-pre"><code>{props.sql}</code></pre>
    </div>
  )
}

const SqlBlock = defineComponent({
  name: 'SqlBlock',
  category: 'domain',
  description:
    'Read-only SQL evidence card with copy button, execution metadata, and drill-down button that sends a follow-up turn in dsh.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    sql: z.string(),
    rowCount: z.number().int().nonnegative().optional(),
    latencyMs: z.number().nonnegative().optional(),
    drilldownLabel: z.string().optional(),
    drilldownPrompt: z.string().optional(),
  }),
  render(props, ctx) {
    return (
      <SqlBlockView
        title={props.title}
        sql={props.sql}
        rowCount={props.rowCount}
        latencyMs={props.latencyMs}
        drilldownLabel={props.drilldownLabel}
        onDrilldown={() => {
          const prompt =
            props.drilldownPrompt ??
            `请基于查询「${props.title}」做进一步下钻分析（例如按细分渠道/周趋势/异常项拆解），并给出可执行的优化建议。\n\n\`\`\`sql\n${props.sql}\n\`\`\``
          ctx.emitAction('bi.drilldown', { title: props.title, sql: props.sql, prompt })
        }}
      />
    )
  },
})

/** Vertical domain pack for BI analytics, cross-filtered dashboards, cohorts, waterfalls, and SQL evidence. */
export const biPack = definePack({
  id: 'bi',
  name: 'BI Data Analytics',
  description:
    'KPI strips with sparklines, cross-filterable charts (bar/stacked/line/area/pie/funnel), cohort heatmaps, attribution waterfalls, filter bars, sortable/exportable DataTables, and SQL drill-down blocks.',
  version: '0.2.0',
  defaultEnabled: true,
  priority: 20,
  components: [KpiCard, KpiGrid, Chart, Heatmap, WaterfallChart, DataTable, FilterBar, SqlBlock],
  actions: [
    {
      name: 'bi.drilldown',
      description: 'Send a drill-down follow-up query into the active dsh conversation from a SQL evidence card.',
      requiresApproval: false,
    },
    {
      name: 'bi.export_csv',
      description: 'Notify host that a DataTable dataset was exported as CSV.',
      requiresApproval: false,
    },
  ],
  promptGuidelines: [
    'Users will describe analytics needs in everyday language without naming components — map them automatically:',
    '  - Headline overview / executive summary → `KpiGrid` at the top with 3–4 metrics, deltas, and `sparkline` trends.',
    '  - Multi-region / multi-channel comparison & slicing → `FilterBar` + clickable `Chart` (`selectedKey` + `onSelect={(d) => setRegion(region === d.name ? "全部" : d.name)}`) + `DataTable`.',
    '  - Explaining how a metric changed from last period to this period (growth breakdown / variance attribution) → `WaterfallChart`.',
    '  - Cohort retention, churn/activity over months, or matrix correlation → `Heatmap`.',
    '  - Auditable query logic / SQL verification → `SqlBlock` so analysts can click "下钻分析" to continue in the session.',
    'When host-provided tabular data exists, reference `dataset("<id>")` instead of repeating huge JSON arrays inline.',
  ],
  fewShotExamples: [
    {
      title: 'Cross-Filterable Regional Revenue Dashboard',
      code: `const [region, setRegion] = useState("全部")

<Stack gap="md">
  <FilterBar
    filters={[{ key: "region", label: "大区", value: region, options: ["全部", "华东", "华南", "华北"], onChange: (v) => setRegion(v) }]}
    onReset={() => setRegion("全部")}
  />
  <KpiGrid items={[
    { label: "季度 GMV", value: region === "全部" ? 1280000 : 480000, format: "currency", delta: "+18.4%", trend: "up", sparkline: [210, 240, 265, 310, 355] },
    { label: "付费转化率", value: 4.8, format: "percent", delta: "+0.6pt", trend: "up", sparkline: [3.9, 4.1, 4.3, 4.5, 4.8] }
  ]} />
  <Chart
    type="bar"
    title="分大区表现（点击柱子交叉筛选）"
    xKey="name"
    selectedKey={region}
    onSelect={(d) => setRegion(region === d.name ? "全部" : d.name)}
    series={[{ key: "revenue", label: "营收(万)" }]}
    data={[{ name: "华东", revenue: 520 }, { name: "华南", revenue: 410 }, { name: "华北", revenue: 350 }]}
  />
  <SqlBlock
    title="Q4 大区营收汇总"
    rowCount={3}
    latencyMs={42}
    sql="SELECT region, SUM(gmv)/10000 AS revenue FROM orders WHERE quarter = '2026Q4' GROUP BY region;"
  />
</Stack>`,
    },
  ],
})

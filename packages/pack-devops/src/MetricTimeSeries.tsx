import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { OPS_PALETTE } from './utils.js'

const seriesSchema = z.object({
  key: z.string(),
  label: z.string(),
  color: z.string().optional(),
})

const thresholdSchema = z.object({
  value: z.number(),
  label: z.string(),
  tone: z.enum(['warning', 'danger']).optional().default('danger'),
})

const annotationSchema = z.object({
  x: z.string(),
  label: z.string(),
  tone: z.enum(['info', 'warning', 'danger']).optional().default('info'),
})

function MetricTimeSeriesView(props: {
  title?: string
  unit?: string
  data: Array<Record<string, unknown>>
  xKey: string
  series: Array<z.infer<typeof seriesSchema>>
  thresholds?: Array<z.infer<typeof thresholdSchema>>
  annotations?: Array<z.infer<typeof annotationSchema>>
  height: number
}) {
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const resolvedSeries = useMemo(
    () =>
      props.series.map((s, idx) => ({
        ...s,
        color: s.color ?? OPS_PALETTE[idx % OPS_PALETTE.length],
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

  const { minVal, maxVal } = useMemo(() => {
    let min = 0
    let max = 0
    let found = false
    for (const row of props.data) {
      for (const s of visibleSeries) {
        const v = Number(row[s.key])
        if (Number.isFinite(v)) {
          if (!found) {
            min = Math.min(0, v)
            max = v
            found = true
          } else {
            if (v < min) min = v
            if (v > max) max = v
          }
        }
      }
    }
    for (const th of props.thresholds ?? []) {
      if (th.value > max) max = th.value
      if (th.value < min) min = th.value
    }
    if (max === min) max = min + 1
    return { minVal: min, maxVal: max * 1.08 }
  }, [props.data, props.thresholds, visibleSeries])

  const viewW = 580
  const viewH = Math.max(160, props.height)
  const padL = 48
  const padR = 16
  const padT = 22
  const padB = 34
  const innerW = viewW - padL - padR
  const innerH = viewH - padT - padB
  const count = props.data.length
  const span = maxVal - minVal || 1
  const xOf = (idx: number) => (count <= 1 ? padL + innerW / 2 : padL + (idx / (count - 1)) * innerW)
  const yOf = (v: number) => padT + innerH - ((v - minVal) / span) * innerH
  const yTicks = [0, 0.25, 0.5, 0.75, 1]
  const unitSuffix = props.unit ? props.unit : ''

  const xLabelStep = count > 8 ? Math.ceil(count / 6) : 1

  const annotationColor = (tone?: 'info' | 'warning' | 'danger') =>
    tone === 'danger'
      ? 'var(--dsh-iui-danger, #dc2626)'
      : tone === 'warning'
        ? 'var(--dsh-iui-warning, #d97706)'
        : 'var(--dsh-iui-accent, #4d6bfe)'

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '监控时序指标'}</div>
          {props.unit && (
            <div className="dsh-iui-ops-subtitle">单位: {props.unit}</div>
          )}
        </div>
        {resolvedSeries.length > 0 && (
          <div className="dsh-iui-chart-legend">
            {resolvedSeries.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={!hidden.has(s.key)}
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

      {props.data.length === 0 ? (
        <div className="dsh-iui-empty">No time-series data</div>
      ) : (
        <div className="dsh-iui-ts-svg-wrap">
          <svg
            width="100%"
            viewBox={`0 0 ${viewW} ${viewH}`}
            role="img"
            aria-label={props.title ?? 'Metric time series chart'}
            style={{ display: 'block', overflow: 'visible' }}
          >
            {/* Horizontal gridlines */}
            {yTicks.map((t) => {
              const val = minVal + span * t
              const y = yOf(val)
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
                    {val >= 1000 ? `${(val / 1000).toFixed(1)}K` : Math.round(val * 10) / 10}
                  </text>
                </g>
              )
            })}

            {/* Threshold lines */}
            {(props.thresholds ?? []).map((th, idx) => {
              const y = yOf(th.value)
              const color = th.tone === 'warning' ? 'var(--dsh-iui-warning, #d97706)' : 'var(--dsh-iui-danger, #dc2626)'
              return (
                <g key={`${th.label}-${idx}`} data-threshold={th.label}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={viewW - padR}
                    y2={y}
                    stroke={color}
                    strokeWidth="1.4"
                    strokeDasharray="5 4"
                  />
                  <text
                    x={viewW - padR}
                    y={y - 4}
                    fontSize="9.5"
                    fontWeight="600"
                    textAnchor="end"
                    fill={color}
                  >
                    {th.label} ({th.value}{unitSuffix})
                  </text>
                </g>
              )
            })}

            {/* Vertical deploy/incident annotations */}
            {(props.annotations ?? []).map((ann, idx) => {
              const matchIdx = props.data.findIndex((r) => String(r[props.xKey] ?? '') === ann.x)
              if (matchIdx < 0) return null
              const x = xOf(matchIdx)
              const color = annotationColor(ann.tone)
              return (
                <g key={`${ann.label}-${idx}`} data-annotation={ann.label}>
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={padT + innerH}
                    stroke={color}
                    strokeWidth="1.4"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={x}
                    y={padT - 6}
                    fontSize="9.5"
                    fontWeight="600"
                    textAnchor="middle"
                    fill={color}
                  >
                    {ann.label}
                  </text>
                </g>
              )
            })}

            {/* Hover crosshair */}
            {hoverIdx !== null && hoverIdx < count && (
              <line
                x1={xOf(hoverIdx)}
                y1={padT}
                x2={xOf(hoverIdx)}
                y2={padT + innerH}
                stroke="var(--dsh-iui-border-strong, #94a3b8)"
                strokeDasharray="3 3"
              />
            )}

            {/* Series lines */}
            {visibleSeries.map((s) => {
              const pts = props.data.map((row, idx) => ({
                x: xOf(idx),
                y: yOf(Number(row[s.key] ?? 0)),
                val: Number(row[s.key] ?? 0),
              }))
              const linePath = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
              return (
                <g key={s.key} data-series={s.key}>
                  <polyline
                    points={linePath}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {pts.map((p, idx) => (
                    <circle
                      key={idx}
                      cx={p.x}
                      cy={p.y}
                      r={hoverIdx === idx ? 4.5 : 2.5}
                      fill={s.color}
                      stroke="var(--dsh-iui-surface, #fff)"
                      strokeWidth="1.2"
                    />
                  ))}
                </g>
              )
            })}

            {/* X-axis labels */}
            {props.data.map((row, idx) => {
              if (idx % xLabelStep !== 0 && idx !== count - 1) return null
              return (
                <text
                  key={idx}
                  x={xOf(idx)}
                  y={viewH - 10}
                  fontSize="10.5"
                  textAnchor="middle"
                  fill="var(--dsh-iui-text-secondary, #475569)"
                >
                  {String(row[props.xKey] ?? '')}
                </text>
              )
            })}

            {/* Invisible hover capture strips */}
            {props.data.map((_, idx) => {
              const slotW = count <= 1 ? innerW : innerW / (count - 1)
              const x = count <= 1 ? padL : Math.max(padL, xOf(idx) - slotW / 2)
              const w = count <= 1 ? innerW : Math.min(viewW - padR - x, slotW)
              return (
                <rect
                  key={`hover-${idx}`}
                  x={x}
                  y={padT}
                  width={Math.max(4, w)}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              )
            })}
          </svg>

          {hoverIdx !== null && props.data[hoverIdx] && (
            <div className="dsh-iui-ts-tooltip" role="tooltip">
              <div style={{ fontWeight: 600, marginBottom: 3 }}>
                {String(props.data[hoverIdx][props.xKey] ?? '')}
              </div>
              {visibleSeries.map((s) => (
                <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="dsh-iui-legend-swatch" style={{ background: s.color }} />
                  <span>{s.label}:</span>
                  <strong>
                    {Number(props.data[hoverIdx][s.key] ?? 0).toLocaleString('zh-CN')}
                    {unitSuffix}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const MetricTimeSeries = defineComponent({
  name: 'MetricTimeSeries',
  category: 'chart',
  description:
    'Ops time-series SVG chart with dashed alert thresholds, vertical deploy/incident annotations, hover crosshair tooltip, and legend toggles.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    unit: z.string().optional(),
    data: z.array(z.record(z.any())),
    xKey: z.string(),
    series: z.array(seriesSchema).min(1),
    thresholds: z.array(thresholdSchema).optional(),
    annotations: z.array(annotationSchema).optional(),
    height: z.coerce
      .number()
      .optional()
      .default(220)
      .transform((v) => Math.max(140, Math.min(560, Math.round(v)))),
  }),
  render(props) {
    return (
      <MetricTimeSeriesView
        title={props.title}
        unit={props.unit}
        data={props.data}
        xKey={props.xKey}
        series={props.series}
        thresholds={props.thresholds}
        annotations={props.annotations}
        height={props.height}
      />
    )
  },
})

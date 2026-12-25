import React, { useMemo, useRef, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  BandArea,
  ChartFrame,
  ChartTooltip,
  Crosshair,
  ReferenceLine,
  VIZ_PALETTE,
  createLinearScale,
  downsampleIndices,
  formatPercent,
  niceDomain,
  niceTicks,
} from '@dsh-iui/viz'

const historyPointSchema = z.object({
  date: z.string(),
  value: z.coerce.number(),
})

const bandsSchema = z.object({
  p10: z.coerce.number(),
  p30: z.coerce.number(),
  p50: z.coerce.number(),
  p70: z.coerce.number(),
  p90: z.coerce.number(),
})

const METRIC_LABELS: Record<string, string> = {
  PE_TTM: 'PE (TTM)',
  PB: 'PB',
  PS: 'PS',
  EV_EBITDA: 'EV/EBITDA',
  DIV_YIELD: '股息率',
  CUSTOM: '估值倍数',
}

function valuationZone(percentile: number): { label: string; tone: 'positive' | 'info' | 'warning' | 'danger' } {
  if (percentile <= 20) return { label: '历史低估', tone: 'positive' }
  if (percentile <= 40) return { label: '偏低区间', tone: 'positive' }
  if (percentile <= 60) return { label: '历史合理', tone: 'info' }
  if (percentile <= 80) return { label: '偏高区间', tone: 'warning' }
  return { label: '历史高位', tone: 'danger' }
}

interface ValuationBandViewProps {
  title: string
  metric: string
  metricLabel?: string
  currentValue: number
  percentile: number
  bands: z.infer<typeof bandsSchema>
  history: z.infer<typeof historyPointSchema>[]
  height: number
  dataAsOf?: string
  source?: string
}

function ValuationBandView({
  title,
  metric,
  metricLabel,
  currentValue,
  percentile,
  bands,
  history,
  height,
  dataAsOf,
  source,
}: ValuationBandViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const viewWidth = 640
  const viewHeight = height
  const padLeft = 48
  const padRight = 68
  const padTop = 16
  const padBottom = 26
  const innerW = viewWidth - padLeft - padRight
  const innerH = Math.max(90, viewHeight - padTop - padBottom)

  const [yMin, yMax] = useMemo(() => {
    let lo = Math.min(bands.p10, currentValue)
    let hi = Math.max(bands.p90, currentValue)
    for (const pt of history) {
      if (pt.value < lo) lo = pt.value
      if (pt.value > hi) hi = pt.value
    }
    return niceDomain(lo, hi, 0.08)
  }, [bands, currentValue, history])

  const yScale = useMemo(
    () => createLinearScale([yMin, yMax], [padTop + innerH, padTop]),
    [yMin, yMax, padTop, innerH],
  )
  const yTicks = useMemo(() => niceTicks(yMin, yMax, 5), [yMin, yMax])

  const xAt = (idx: number) =>
    history.length <= 1 ? padLeft + innerW / 2 : padLeft + (idx / (history.length - 1)) * innerW

  const outerBandPts = useMemo(
    () => [
      { x: padLeft, low: yScale(bands.p10), high: yScale(bands.p90) },
      { x: padLeft + innerW, low: yScale(bands.p10), high: yScale(bands.p90) },
    ],
    [padLeft, innerW, bands.p10, bands.p90, yScale],
  )
  const innerBandPts = useMemo(
    () => [
      { x: padLeft, low: yScale(bands.p30), high: yScale(bands.p70) },
      { x: padLeft + innerW, low: yScale(bands.p30), high: yScale(bands.p70) },
    ],
    [padLeft, innerW, bands.p30, bands.p70, yScale],
  )

  const linePoints = useMemo(
    () => history.map((pt, i) => `${xAt(i).toFixed(1)},${yScale(pt.value).toFixed(1)}`).join(' '),
    [history, yScale],
  )

  const xTickIndices = useMemo(() => downsampleIndices(history.length, 6), [history.length])

  const zone = valuationZone(percentile)
  const displayMetric = metricLabel ?? METRIC_LABELS[metric] ?? metric

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (history.length === 0 || !svgRef.current) return
    const rect = svgRef.current.getBoundingClientRect()
    if (rect.width <= 0) return
    const svgX = ((e.clientX - rect.left) / rect.width) * viewWidth
    const ratio = (svgX - padLeft) / innerW
    const idx = Math.round(ratio * Math.max(0, history.length - 1))
    if (idx >= 0 && idx < history.length) setHoverIdx(idx)
    else setHoverIdx(null)
  }

  const hovered = hoverIdx !== null ? history[hoverIdx] : null
  const devFromMedian =
    hovered && bands.p50 > 0 ? ((hovered.value - bands.p50) / bands.p50) * 100 : 0

  return (
    <ChartFrame
      title={title}
      subtitle={`${displayMetric} 当前 ${currentValue.toFixed(2)} · 中位数 P50 ${bands.p50.toFixed(2)}`}
      headerRight={
        <span className={`dsh-iui-fin-badge dsh-iui-fin-badge--${zone.tone}`} data-testid="valuation-percentile-badge">
          {zone.label} · {percentile.toFixed(0)}% 分位
        </span>
      }
      legend={[
        { label: `${displayMetric}`, color: VIZ_PALETTE[0] },
        { label: 'P30–P70 核心带', color: 'rgba(77, 107, 254, 0.35)' },
        { label: 'P10–P90 极值带', color: 'rgba(77, 107, 254, 0.14)' },
      ]}
      height={height}
      viewWidth={viewWidth}
      viewHeight={viewHeight}
      svgRef={svgRef}
      empty={false}
      onSvgPointerMove={handlePointerMove}
      onSvgPointerLeave={() => setHoverIdx(null)}
      overlay={
        hovered && hoverIdx !== null ? (
          <ChartTooltip
            x={xAt(hoverIdx)}
            y={yScale(hovered.value)}
            containerWidth={viewWidth}
            title={hovered.date}
            items={[
              { label: displayMetric, value: hovered.value.toFixed(2), color: VIZ_PALETTE[0] },
              { label: '较中位数 P50', value: formatPercent(devFromMedian, 1, { showSign: true }) },
            ]}
          />
        ) : null
      }
      footer={
        (dataAsOf || source) && (
          <div className="dsh-iui-fin-footmeta">
            <span>P10 {bands.p10.toFixed(2)} / P30 {bands.p30.toFixed(2)} / P50 {bands.p50.toFixed(2)} / P70 {bands.p70.toFixed(2)} / P90 {bands.p90.toFixed(2)}</span>
            <span>
              {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        )
      }
    >
      {/* Y grid & ticks */}
      {yTicks.map((tick) => {
        const y = yScale(tick)
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y}
              x2={padLeft + innerW}
              y2={y}
              stroke="var(--dsh-iui-hairline, rgba(15, 23, 42, 0.08))"
            />
            <text
              x={padLeft - 6}
              y={y}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={10}
              fill="var(--dsh-iui-text-muted, #64748b)"
              className="dsh-iui-fin-num"
            >
              {tick.toFixed(tick >= 20 ? 0 : 1)}
            </text>
          </g>
        )
      })}

      {/* Percentile bands */}
      <BandArea points={outerBandPts} fill="rgba(77, 107, 254, 0.10)" />
      <BandArea points={innerBandPts} fill="rgba(77, 107, 254, 0.16)" />

      {/* Percentile reference lines (labels placed in dedicated right margin) */}
      <ReferenceLine
        orientation="horizontal"
        position={yScale(bands.p90)}
        start={padLeft}
        end={padLeft + innerW}
        color="#dc2626"
        dashArray="3 3"
        strokeWidth={1}
      />
      <ReferenceLine
        orientation="horizontal"
        position={yScale(bands.p70)}
        start={padLeft}
        end={padLeft + innerW}
        color="#f59e0b"
        dashArray="2 4"
        strokeWidth={0.9}
      />
      <ReferenceLine
        orientation="horizontal"
        position={yScale(bands.p50)}
        start={padLeft}
        end={padLeft + innerW}
        color="#64748b"
        dashArray="5 3"
        strokeWidth={1.1}
      />
      <ReferenceLine
        orientation="horizontal"
        position={yScale(bands.p30)}
        start={padLeft}
        end={padLeft + innerW}
        color="#10b981"
        dashArray="2 4"
        strokeWidth={0.9}
      />
      <ReferenceLine
        orientation="horizontal"
        position={yScale(bands.p10)}
        start={padLeft}
        end={padLeft + innerW}
        color="#059669"
        dashArray="3 3"
        strokeWidth={1}
      />
      {(
        [
          { key: 'P90', val: bands.p90, color: '#dc2626' },
          { key: 'P70', val: bands.p70, color: '#d97706' },
          { key: 'P50', val: bands.p50, color: '#64748b' },
          { key: 'P30', val: bands.p30, color: '#10b981' },
          { key: 'P10', val: bands.p10, color: '#059669' },
        ] as const
      ).map((item) => (
        <text
          key={item.key}
          x={padLeft + innerW + 6}
          y={yScale(item.val)}
          dominantBaseline="central"
          fontSize={9.5}
          fontWeight={600}
          fill={item.color}
          className="dsh-iui-fin-num"
        >
          {item.key} {item.val.toFixed(1)}
        </text>
      ))}

      {/* History line or summary current-value marker when history is omitted */}
      {history.length >= 2 ? (
        <polyline
          fill="none"
          stroke={VIZ_PALETTE[0]}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={linePoints}
        />
      ) : (
        <ReferenceLine
          orientation="horizontal"
          position={yScale(currentValue)}
          start={padLeft}
          end={padLeft + innerW}
          label={`当前 ${currentValue.toFixed(1)}`}
          color={VIZ_PALETTE[0]}
          dashArray="none"
          strokeWidth={2}
        />
      )}

      {/* Current value highlight dot */}
      {history.length > 0 && (
        <circle
          cx={xAt(history.length - 1)}
          cy={yScale(currentValue)}
          r={4.2}
          fill={VIZ_PALETTE[0]}
          stroke="var(--dsh-iui-surface, #ffffff)"
          strokeWidth={1.5}
        />
      )}

      {/* Hover crosshair */}
      {hoverIdx !== null && hovered && (
        <>
          <Crosshair
            x={xAt(hoverIdx)}
            y={yScale(hovered.value)}
            xMin={padLeft}
            xMax={padLeft + innerW}
            yMin={padTop}
            yMax={padTop + innerH}
          />
          <circle cx={xAt(hoverIdx)} cy={yScale(hovered.value)} r={3.5} fill={VIZ_PALETTE[0]} />
        </>
      )}

      {/* X ticks */}
      {xTickIndices.map((idx) => (
        <text
          key={`${history[idx].date}-${idx}`}
          x={xAt(idx)}
          y={viewHeight - 8}
          textAnchor="middle"
          fontSize={10}
          fill="var(--dsh-iui-text-muted, #64748b)"
          className="dsh-iui-fin-num"
        >
          {history[idx].date}
        </text>
      ))}
    </ChartFrame>
  )
}

export const ValuationBand = defineComponent({
  name: 'ValuationBand',
  category: 'domain',
  description:
    'Historical PE/PB/PS valuation percentile band chart (P10/P30/P50/P70/P90) built on BandArea and ReferenceLine with current percentile badge.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    metric: z.enum(['PE_TTM', 'PB', 'PS', 'EV_EBITDA', 'DIV_YIELD', 'CUSTOM']).optional().default('PE_TTM'),
    metricLabel: z.string().optional(),
    currentValue: z.coerce.number(),
    percentile: z.coerce.number().min(0).max(100),
    bands: bandsSchema,
    history: z.array(historyPointSchema).optional(),
    data: z.array(historyPointSchema).optional(),
    points: z.array(historyPointSchema).optional(),
    height: z.coerce.number().min(200).max(460).optional().default(260),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    const resolvedHistory = props.history ?? props.data ?? props.points ?? []
    return (
      <ValuationBandView
        title={props.title}
        metric={props.metric}
        metricLabel={props.metricLabel}
        currentValue={props.currentValue}
        percentile={props.percentile}
        bands={props.bands}
        history={resolvedHistory}
        height={props.height}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})

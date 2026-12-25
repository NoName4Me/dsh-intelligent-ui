import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  ChartFrame,
  ChartTooltip,
  Crosshair,
  VIZ_PALETTE,
  createLinearScale,
  formatPercent,
  niceDomain,
  niceTicks,
} from '@dsh-iui/viz'
import { resolveLabelCollisions, type LabelBox } from './utils.js'

const pointSchema = z.object({
  id: z.string(),
  label: z.string(),
  volatility: z.coerce.number(),
  returnRate: z.coerce.number(),
  size: z.coerce.number().optional(),
  group: z.string().optional(),
  highlight: z.boolean().optional(),
})

const frontierPointSchema = z.object({
  volatility: z.coerce.number(),
  returnRate: z.coerce.number(),
})

type RiskPoint = z.infer<typeof pointSchema>

interface RiskReturnViewProps {
  title: string
  riskFreeRate: number
  xLabel: string
  yLabel: string
  points: RiskPoint[]
  frontier?: z.infer<typeof frontierPointSchema>[]
  height: number
  dataAsOf?: string
  source?: string
  onDrilldown: (point: RiskPoint, sharpe: number) => void
}

function RiskReturnView({
  title,
  riskFreeRate,
  xLabel,
  yLabel,
  points,
  frontier,
  height,
  dataAsOf,
  source,
  onDrilldown,
}: RiskReturnViewProps) {
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const viewWidth = 640
  const viewHeight = height
  const padLeft = 52
  const padRight = 24
  const padTop = 18
  const padBottom = 34
  const innerW = viewWidth - padLeft - padRight
  const innerH = Math.max(100, viewHeight - padTop - padBottom)

  const groupColors = useMemo(() => {
    const map = new Map<string, string>()
    let idx = 0
    for (const pt of points) {
      const g = pt.group ?? 'default'
      if (!map.has(g)) {
        map.set(g, VIZ_PALETTE[idx % VIZ_PALETTE.length])
        idx++
      }
    }
    return map
  }, [points])

  const [xMin, xMax, yMin, yMax] = useMemo(() => {
    const allX = [...points.map((p) => p.volatility), ...(frontier ?? []).map((f) => f.volatility)]
    const allY = [...points.map((p) => p.returnRate), ...(frontier ?? []).map((f) => f.returnRate)]
    if (allX.length === 0) return [0, 20, 0, 15]
    const [xd0, xd1] = niceDomain(Math.min(...allX), Math.max(...allX), 0.12)
    const [yd0, yd1] = niceDomain(Math.min(...allY), Math.max(...allY), 0.12)
    return [xd0, xd1, yd0, yd1]
  }, [points, frontier])

  const xScale = useMemo(
    () => createLinearScale([xMin, xMax], [padLeft, padLeft + innerW]),
    [xMin, xMax, padLeft, innerW],
  )
  const yScale = useMemo(
    () => createLinearScale([yMin, yMax], [padTop + innerH, padTop]),
    [yMin, yMax, padTop, innerH],
  )
  const xTicks = useMemo(() => niceTicks(xMin, xMax, 5), [xMin, xMax])
  const yTicks = useMemo(() => niceTicks(yMin, yMax, 5), [yMin, yMax])

  const maxSize = useMemo(
    () => Math.max(1, ...points.map((p) => (typeof p.size === 'number' && p.size > 0 ? p.size : 1))),
    [points],
  )
  const radiusFor = (pt: RiskPoint) => {
    if (typeof pt.size !== 'number' || pt.size <= 0) return pt.highlight ? 7.5 : 6
    return 4.5 + Math.sqrt(pt.size / maxSize) * 8.5
  }

  const labelMap = useMemo(() => {
    const boxes: LabelBox[] = points.map((pt) => {
      const cx = xScale(pt.volatility)
      const cy = yScale(pt.returnRate)
      const r = radiusFor(pt)
      const anchor: 'start' | 'end' = cx > viewWidth - 140 ? 'end' : 'start'
      const approxW = Math.max(24, pt.label.length * 7.2)
      return {
        id: pt.id,
        x: anchor === 'start' ? cx + r + 5 : cx - r - 5,
        y: cy,
        width: approxW,
        height: 13,
        anchor,
      }
    })
    const resolved = resolveLabelCollisions(boxes, { minY: padTop + 4, maxY: padTop + innerH - 4 })
    const map = new Map<string, LabelBox>()
    for (const b of resolved) map.set(b.id, b)
    return map
  }, [points, xScale, yScale, maxSize, viewWidth, padTop, innerH])

  const frontierPath = useMemo(() => {
    if (!frontier || frontier.length < 2) return ''
    const sorted = [...frontier].sort((a, b) => a.volatility - b.volatility)
    return sorted
      .map((f) => `${xScale(f.volatility).toFixed(1)},${yScale(f.returnRate).toFixed(1)}`)
      .join(' ')
  }, [frontier, xScale, yScale])

  const sharpeOf = (pt: RiskPoint) =>
    pt.volatility > 0 ? (pt.returnRate - riskFreeRate) / pt.volatility : 0

  const activePoint = points.find((p) => p.id === (hoverId ?? selectedId)) ?? null
  const legendItems =
    groupColors.size > 1
      ? Array.from(groupColors.entries()).map(([label, color]) => ({ label, color }))
      : frontier && frontier.length >= 2
        ? [
            { label: '资产 / 标的', color: VIZ_PALETTE[0] },
            { label: '有效前沿', color: VIZ_PALETTE[1] },
          ]
        : undefined

  return (
    <ChartFrame
      title={title}
      subtitle={`无风险利率 ${formatPercent(riskFreeRate, 1)} · 点击散点下钻标的`}
      legend={legendItems}
      height={height}
      viewWidth={viewWidth}
      viewHeight={viewHeight}
      empty={points.length === 0}
      emptyText="暂无风险收益数据"
      overlay={
        hoverId && activePoint ? (
          <ChartTooltip
            x={xScale(activePoint.volatility)}
            y={yScale(activePoint.returnRate)}
            containerWidth={viewWidth}
            title={activePoint.label}
            items={[
              { label: '年化收益', value: formatPercent(activePoint.returnRate, 2) },
              { label: '年化波动率', value: formatPercent(activePoint.volatility, 2) },
              { label: '夏普比率', value: sharpeOf(activePoint).toFixed(2), color: VIZ_PALETTE[0] },
            ]}
          />
        ) : null
      }
      footer={
        (dataAsOf || source) && (
          <div className="dsh-iui-fin-footmeta">
            <span>夏普 = (年化收益 − 无风险利率) / 年化波动率</span>
            <span>
              {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        )
      }
    >
      {/* Grid */}
      {yTicks.map((tick) => {
        const y = yScale(tick)
        return (
          <g key={`y-${tick}`}>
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
              {tick}%
            </text>
          </g>
        )
      })}
      {xTicks.map((tick) => {
        const x = xScale(tick)
        return (
          <g key={`x-${tick}`}>
            <line
              x1={x}
              y1={padTop}
              x2={x}
              y2={padTop + innerH}
              stroke="var(--dsh-iui-hairline, rgba(15, 23, 42, 0.06))"
            />
            <text
              x={x}
              y={padTop + innerH + 14}
              textAnchor="middle"
              fontSize={10}
              fill="var(--dsh-iui-text-muted, #64748b)"
              className="dsh-iui-fin-num"
            >
              {tick}%
            </text>
          </g>
        )
      })}

      {/* Axis labels */}
      <text
        x={padLeft + innerW / 2}
        y={viewHeight - 5}
        textAnchor="middle"
        fontSize={10.5}
        fill="var(--dsh-iui-text-muted, #64748b)"
      >
        {xLabel}
      </text>
      <text
        x={12}
        y={padTop + innerH / 2}
        textAnchor="middle"
        fontSize={10.5}
        fill="var(--dsh-iui-text-muted, #64748b)"
        transform={`rotate(-90 12 ${padTop + innerH / 2})`}
      >
        {yLabel}
      </text>

      {/* Efficient frontier */}
      {frontierPath && (
        <polyline
          data-testid="efficient-frontier"
          fill="none"
          stroke={VIZ_PALETTE[1]}
          strokeWidth={2}
          strokeDasharray="5 3"
          strokeLinejoin="round"
          points={frontierPath}
        />
      )}

      {/* Hover crosshair */}
      {hoverId && activePoint && (
        <Crosshair
          x={xScale(activePoint.volatility)}
          y={yScale(activePoint.returnRate)}
          xMin={padLeft}
          xMax={padLeft + innerW}
          yMin={padTop}
          yMax={padTop + innerH}
        />
      )}

      {/* Scatter points + collision-avoided labels */}
      {points.map((pt) => {
        const cx = xScale(pt.volatility)
        const cy = yScale(pt.returnRate)
        const r = radiusFor(pt)
        const color = groupColors.get(pt.group ?? 'default') ?? VIZ_PALETTE[0]
        const isActive = hoverId === pt.id || selectedId === pt.id
        const box = labelMap.get(pt.id)
        const sharpe = sharpeOf(pt)

        return (
          <g
            key={pt.id}
            role="button"
            tabIndex={0}
            aria-label={`${pt.label} (收益 ${pt.returnRate}%, 波动 ${pt.volatility}%, 夏普 ${sharpe.toFixed(2)})`}
            data-testid={`rr-point-${pt.id}`}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHoverId(pt.id)}
            onMouseLeave={() => setHoverId(null)}
            onFocus={() => setHoverId(pt.id)}
            onBlur={() => setHoverId(null)}
            onClick={() => {
              setSelectedId(pt.id)
              onDrilldown(pt, Number(sharpe.toFixed(2)))
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setSelectedId(pt.id)
                onDrilldown(pt, Number(sharpe.toFixed(2)))
              }
            }}
          >
            <circle
              cx={cx}
              cy={cy}
              r={isActive ? r + 2 : r}
              fill={color}
              fillOpacity={pt.highlight || isActive ? 0.92 : 0.72}
              stroke="var(--dsh-iui-surface, #ffffff)"
              strokeWidth={isActive ? 2 : 1.2}
            />
            {box && (
              <text
                x={box.x}
                y={box.y}
                textAnchor={box.anchor}
                dominantBaseline="central"
                fontSize={10.5}
                fontWeight={pt.highlight || isActive ? 680 : 500}
                fill="var(--dsh-iui-text, #0f172a)"
              >
                {pt.label}
              </text>
            )}
          </g>
        )
      })}
    </ChartFrame>
  )
}

export const RiskReturnPlot = defineComponent({
  name: 'RiskReturnPlot',
  category: 'domain',
  description:
    'Asset/portfolio risk-return scatter plot with optional efficient frontier curve, automatic Sharpe ratio computation, collision-avoided labels, and click-to-drilldown ticker action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional().default('收益-波动率与有效前沿'),
    riskFreeRate: z.coerce.number().optional().default(2.0),
    xLabel: z.string().optional().default('年化波动率 (%)'),
    yLabel: z.string().optional().default('年化收益率 (%)'),
    points: z.array(pointSchema).min(1),
    frontier: z.array(frontierPointSchema).optional(),
    height: z.coerce.number().min(220).max(480).optional().default(280),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props, ctx) {
    return (
      <RiskReturnView
        title={props.title}
        riskFreeRate={props.riskFreeRate}
        xLabel={props.xLabel}
        yLabel={props.yLabel}
        points={props.points}
        frontier={props.frontier}
        height={props.height}
        dataAsOf={props.dataAsOf}
        source={props.source}
        onDrilldown={(point, sharpe) => {
          ctx.emitAction(
            'finance.drilldown_ticker',
            {
              ticker: point.id,
              label: point.label,
              returnRate: point.returnRate,
              volatility: point.volatility,
              sharpe,
              group: point.group,
            },
            'RiskReturnPlot',
          )
        }}
      />
    )
  },
})

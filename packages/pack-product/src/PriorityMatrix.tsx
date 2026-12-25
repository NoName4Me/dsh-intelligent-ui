import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { ChartFrame, ReferenceLine, VIZ_PALETTE, createLinearScale, niceDomain } from '@dsh-iui/viz'
import { computeRiceScore, placeNonOverlappingLabels } from './utils.js'

const axisSchema = z.object({
  label: z.string(),
  min: z.coerce.number().optional(),
  max: z.coerce.number().optional(),
})

const priorityItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  x: z.coerce.number(),
  y: z.coerce.number(),
  size: z.coerce.number().optional(),
  tag: z.string().optional(),
  horizon: z.enum(['now', 'next', 'later']).optional(),
  reach: z.coerce.number().optional(),
  impact: z.coerce.number().optional(),
  confidence: z.coerce.number().optional(),
  effort: z.coerce.number().optional(),
  riceScore: z.coerce.number().optional(),
  description: z.string().optional(),
})

type PriorityItem = z.infer<typeof priorityItemSchema>

const HORIZON_LABEL: Record<'all' | 'now' | 'next' | 'later', string> = {
  all: '全部',
  now: 'Now',
  next: 'Next',
  later: 'Later',
}

const HORIZON_COLOR: Record<'now' | 'next' | 'later', string> = {
  now: VIZ_PALETTE[1],
  next: VIZ_PALETTE[0],
  later: VIZ_PALETTE[3],
}

const VIEW_W = 640
const VIEW_H = 320
const PAD = { top: 26, right: 26, bottom: 44, left: 52 }

function PriorityMatrixView(props: {
  title?: string
  xAxis: { label: string; min?: number; max?: number }
  yAxis: { label: string; min?: number; max?: number }
  quadrantLabels: [string, string, string, string]
  items: PriorityItem[]
  onCreateIssue: (item: PriorityItem, rice: number | null) => void
}) {
  const [horizon, setHorizon] = useState<'all' | 'now' | 'next' | 'later'>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createdIds, setCreatedIds] = useState<Set<string>>(() => new Set())

  const hasHorizons = useMemo(() => props.items.some((i) => i.horizon !== undefined), [props.items])

  const filteredItems = useMemo(() => {
    if (horizon === 'all') return props.items
    return props.items.filter((item) => item.horizon === horizon)
  }, [props.items, horizon])

  const xDomain = useMemo<[number, number]>(() => {
    const vals = props.items.map((i) => i.x)
    const [nMin, nMax] = niceDomain(Math.min(...vals), Math.max(...vals), 0.12)
    return [props.xAxis.min ?? nMin, props.xAxis.max ?? nMax]
  }, [props.items, props.xAxis.min, props.xAxis.max])

  const yDomain = useMemo<[number, number]>(() => {
    const vals = props.items.map((i) => i.y)
    const [nMin, nMax] = niceDomain(Math.min(...vals), Math.max(...vals), 0.12)
    return [props.yAxis.min ?? nMin, props.yAxis.max ?? nMax]
  }, [props.items, props.yAxis.min, props.yAxis.max])

  const plotRight = VIEW_W - PAD.right
  const plotBottom = VIEW_H - PAD.bottom
  const xScale = useMemo(() => createLinearScale(xDomain, [PAD.left, plotRight]), [xDomain, plotRight])
  const yScale = useMemo(() => createLinearScale(yDomain, [plotBottom, PAD.top]), [yDomain, plotBottom])

  const xMid = (xDomain[0] + xDomain[1]) / 2
  const yMid = (yDomain[0] + yDomain[1]) / 2
  const midXPos = xScale(xMid)
  const midYPos = yScale(yMid)

  const bubbles = useMemo(() => {
    const sizes = props.items.map((i) => i.size ?? 1)
    const sMin = Math.min(...sizes)
    const sMax = Math.max(...sizes)
    return filteredItems.map((item, idx) => {
      const ratio = sMax > sMin ? ((item.size ?? sMin) - sMin) / (sMax - sMin) : 0.45
      const r = 7 + ratio * 11
      const rice = computeRiceScore(item)
      const color = item.horizon ? HORIZON_COLOR[item.horizon] : VIZ_PALETTE[idx % VIZ_PALETTE.length]
      return {
        item,
        cx: xScale(item.x),
        cy: yScale(item.y),
        r,
        rice,
        color,
      }
    })
  }, [filteredItems, props.items, xScale, yScale])

  const labelMap = useMemo(() => {
    return placeNonOverlappingLabels(
      bubbles.map((b) => ({
        id: b.item.id,
        label: b.item.label,
        cx: b.cx,
        cy: b.cy,
        r: b.r,
      })),
      { left: PAD.left, right: plotRight, top: PAD.top, bottom: plotBottom },
    )
  }, [bubbles, plotRight, plotBottom])

  const selectedBubble = bubbles.find((b) => b.item.id === selectedId) ?? null

  const handleCreate = (b: { item: PriorityItem; rice: number | null }) => {
    props.onCreateIssue(b.item, b.rice)
    setCreatedIds((prev) => {
      const next = new Set(prev)
      next.add(b.item.id)
      return next
    })
  }

  return (
    <div className="dsh-iui-prd-stack" data-component="PriorityMatrix">
      <ChartFrame
        title={props.title ?? '优先级四象限'}
        subtitle={`${filteredItems.length} 项需求 · 点击气泡查看得分并创建 Issue`}
        viewWidth={VIEW_W}
        viewHeight={VIEW_H}
        height={300}
        empty={filteredItems.length === 0}
        emptyText="当前周期筛选无需求"
        headerRight={
          hasHorizons ? (
            <div className="dsh-iui-prd-segmented" role="group" aria-label="周期筛选">
              {(['all', 'now', 'next', 'later'] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`dsh-iui-prd-seg-btn${horizon === h ? ' is-active' : ''}`}
                  aria-pressed={horizon === h}
                  onClick={() => setHorizon(h)}
                >
                  {HORIZON_LABEL[h]}
                </button>
              ))}
            </div>
          ) : undefined
        }
        legend={
          hasHorizons
            ? [
                { label: 'Now', color: HORIZON_COLOR.now },
                { label: 'Next', color: HORIZON_COLOR.next },
                { label: 'Later', color: HORIZON_COLOR.later },
              ]
            : undefined
        }
      >
        {/* Quadrant subtle backgrounds */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={Math.max(0, midXPos - PAD.left)}
          height={Math.max(0, midYPos - PAD.top)}
          fill="rgba(16, 185, 129, 0.06)"
        />
        <rect
          x={midXPos}
          y={PAD.top}
          width={Math.max(0, plotRight - midXPos)}
          height={Math.max(0, midYPos - PAD.top)}
          fill="rgba(77, 107, 254, 0.05)"
        />
        <rect
          x={midXPos}
          y={midYPos}
          width={Math.max(0, plotRight - midXPos)}
          height={Math.max(0, plotBottom - midYPos)}
          fill="rgba(245, 158, 11, 0.05)"
        />

        {/* Plot border */}
        <rect
          x={PAD.left}
          y={PAD.top}
          width={plotRight - PAD.left}
          height={plotBottom - PAD.top}
          fill="none"
          stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.12))"
        />

        {/* Quadrant divider lines */}
        <ReferenceLine
          orientation="vertical"
          position={midXPos}
          start={PAD.top}
          end={plotBottom}
          dashArray="4 4"
        />
        <ReferenceLine
          orientation="horizontal"
          position={midYPos}
          start={PAD.left}
          end={plotRight}
          dashArray="4 4"
        />

        {/* Quadrant labels */}
        <text x={PAD.left + 8} y={PAD.top + 14} fontSize={10.5} fontWeight={600} fill="var(--dsh-iui-text-secondary, #475569)" opacity={0.85}>
          {props.quadrantLabels[0]}
        </text>
        <text x={plotRight - 8} y={PAD.top + 14} textAnchor="end" fontSize={10.5} fontWeight={600} fill="var(--dsh-iui-text-secondary, #475569)" opacity={0.85}>
          {props.quadrantLabels[1]}
        </text>
        <text x={PAD.left + 8} y={plotBottom - 8} fontSize={10.5} fontWeight={600} fill="var(--dsh-iui-text-secondary, #475569)" opacity={0.85}>
          {props.quadrantLabels[2]}
        </text>
        <text x={plotRight - 8} y={plotBottom - 8} textAnchor="end" fontSize={10.5} fontWeight={600} fill="var(--dsh-iui-text-secondary, #475569)" opacity={0.85}>
          {props.quadrantLabels[3]}
        </text>

        {/* Axis labels & boundary ticks */}
        <text
          x={(PAD.left + plotRight) / 2}
          y={VIEW_H - 10}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fill="var(--dsh-iui-text-secondary, #475569)"
        >
          {props.xAxis.label} →
        </text>
        <text
          x={16}
          y={(PAD.top + plotBottom) / 2}
          textAnchor="middle"
          fontSize={11}
          fontWeight={600}
          fill="var(--dsh-iui-text-secondary, #475569)"
          transform={`rotate(-90 16 ${(PAD.top + plotBottom) / 2})`}
        >
          {props.yAxis.label} →
        </text>
        <text x={PAD.left} y={plotBottom + 14} fontSize={9.5} className="dsh-iui-prd-num" fill="var(--dsh-iui-text-muted, #64748b)">
          {xDomain[0]}
        </text>
        <text x={plotRight} y={plotBottom + 14} textAnchor="end" fontSize={9.5} className="dsh-iui-prd-num" fill="var(--dsh-iui-text-muted, #64748b)">
          {xDomain[1]}
        </text>
        <text x={PAD.left - 6} y={plotBottom} textAnchor="end" dominantBaseline="central" fontSize={9.5} className="dsh-iui-prd-num" fill="var(--dsh-iui-text-muted, #64748b)">
          {yDomain[0]}
        </text>
        <text x={PAD.left - 6} y={PAD.top} textAnchor="end" dominantBaseline="central" fontSize={9.5} className="dsh-iui-prd-num" fill="var(--dsh-iui-text-muted, #64748b)">
          {yDomain[1]}
        </text>

        {/* Bubbles & non-overlapping labels */}
        {bubbles.map((b) => {
          const isSelected = selectedId === b.item.id
          const lbl = labelMap.get(b.item.id)
          return (
            <g
              key={b.item.id}
              className={`dsh-iui-prd-bubble${isSelected ? ' is-selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`${b.item.label}${b.rice !== null ? ` RICE ${b.rice}` : ''}`}
              data-item-id={b.item.id}
              onClick={() => setSelectedId((curr) => (curr === b.item.id ? null : b.item.id))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedId((curr) => (curr === b.item.id ? null : b.item.id))
                }
              }}
            >
              <circle
                cx={b.cx}
                cy={b.cy}
                r={b.r}
                fill={b.color}
                fillOpacity={isSelected ? 0.88 : 0.62}
                stroke={isSelected ? 'var(--dsh-iui-text, #0f172a)' : b.color}
                strokeWidth={isSelected ? 2 : 1.2}
              />
              {lbl && (
                <text
                  x={lbl.x}
                  y={lbl.y}
                  textAnchor={lbl.anchor}
                  fontSize={10.5}
                  fontWeight={isSelected ? 700 : 500}
                  fill="var(--dsh-iui-text, #0f172a)"
                  className="dsh-iui-prd-bubble-label"
                  pointerEvents="none"
                >
                  {b.item.label}
                </text>
              )}
            </g>
          )
        })}
      </ChartFrame>

      {selectedBubble && (
        <div className="dsh-iui-prd-detail">
          <div className="dsh-iui-prd-detail-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13 }}>{selectedBubble.item.label}</strong>
              {selectedBubble.item.horizon && (
                <span className="dsh-iui-badge dsh-iui-badge--info">
                  {HORIZON_LABEL[selectedBubble.item.horizon]}
                </span>
              )}
              {selectedBubble.item.tag && (
                <span className="dsh-iui-badge dsh-iui-badge--neutral">{selectedBubble.item.tag}</span>
              )}
              {selectedBubble.rice !== null && (
                <span className="dsh-iui-badge dsh-iui-badge--positive dsh-iui-prd-num">
                  RICE {selectedBubble.rice}
                </span>
              )}
            </div>
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
              onClick={() => handleCreate(selectedBubble)}
            >
              {createdIds.has(selectedBubble.item.id) ? '已申请创建 Issue' : '创建 Issue'}
            </button>
          </div>
          <div className="dsh-iui-prd-detail-meta dsh-iui-prd-num">
            <span>{props.xAxis.label}: {selectedBubble.item.x}</span>
            <span>{props.yAxis.label}: {selectedBubble.item.y}</span>
            {selectedBubble.item.reach !== undefined && <span>Reach: {selectedBubble.item.reach}</span>}
            {selectedBubble.item.impact !== undefined && <span>Impact: {selectedBubble.item.impact}</span>}
            {selectedBubble.item.confidence !== undefined && (
              <span>Confidence: {selectedBubble.item.confidence}</span>
            )}
            {selectedBubble.item.effort !== undefined && <span>Effort: {selectedBubble.item.effort}</span>}
          </div>
          {selectedBubble.item.description && (
            <div className="dsh-iui-prd-opt-note">{selectedBubble.item.description}</div>
          )}
        </div>
      )}
    </div>
  )
}

const DEFAULT_QUADRANT_LABELS: [string, string, string, string] = [
  'Quick Wins · 速赢',
  'Big Bets · 战略投入',
  'Fill-ins · 顺手做',
  'Time Sinks · 低效',
]

const quadrantLabelsSchema = z.union([
  z.tuple([z.string(), z.string(), z.string(), z.string()]),
  z.object({
    topLeft: z.string().optional(),
    topRight: z.string().optional(),
    bottomLeft: z.string().optional(),
    bottomRight: z.string().optional(),
  }),
])

function normalizeQuadrantLabels(
  raw?: z.infer<typeof quadrantLabelsSchema>,
): [string, string, string, string] {
  if (!raw) return DEFAULT_QUADRANT_LABELS
  if (Array.isArray(raw)) return raw
  return [
    raw.topLeft ?? DEFAULT_QUADRANT_LABELS[0],
    raw.topRight ?? DEFAULT_QUADRANT_LABELS[1],
    raw.bottomLeft ?? DEFAULT_QUADRANT_LABELS[2],
    raw.bottomRight ?? DEFAULT_QUADRANT_LABELS[3],
  ]
}

export const PriorityMatrix = defineComponent({
  name: 'PriorityMatrix',
  category: 'domain',
  description:
    'RICE / value-vs-effort 4-quadrant bubble chart built on ChartFrame with anti-overlap labels, horizon filter, score breakdown, and approval-gated create_issue action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    xAxis: axisSchema.optional().default({ label: '投入成本' }),
    yAxis: axisSchema.optional().default({ label: '业务价值' }),
    quadrantLabels: quadrantLabelsSchema.optional(),
    items: z.array(priorityItemSchema).min(1),
  }),
  render(props, ctx) {
    return (
      <PriorityMatrixView
        title={props.title}
        xAxis={props.xAxis}
        yAxis={props.yAxis}
        quadrantLabels={normalizeQuadrantLabels(props.quadrantLabels)}
        items={props.items}
        onCreateIssue={(item, rice) => {
          ctx.emitAction(
            'product.create_issue',
            {
              source: 'PriorityMatrix',
              itemId: item.id,
              title: item.label,
              horizon: item.horizon,
              tag: item.tag,
              riceScore: rice,
              x: item.x,
              y: item.y,
              description: item.description,
            },
            'PriorityMatrix',
          )
        }}
      />
    )
  },
})

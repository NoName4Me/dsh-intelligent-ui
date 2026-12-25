import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { computeLayeredGraph, VIZ_PALETTE } from '@dsh-iui/viz'
import { formatAmount, type AmountUnit } from './utils.js'

const nodeKindSchema = z.enum(['creditor', 'debtor', 'guarantor', 'collateral', 'court'])

const graphNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: nodeKindSchema.default('debtor'),
  amount: z.coerce.number().optional(),
  netValue: z.coerce.number().optional(),
  status: z.enum(['normal', 'seized', 'waiting', 'defective', 'insolvent']).optional().default('normal'),
  meta: z.string().optional(),
  layer: z.coerce.number().optional(),
})

const graphEdgeSchema = z.object({
  source: z.string(),
  target: z.string(),
  relation: z.string().optional(),
  seizureOrder: z.string().optional(),
  guaranteeType: z.string().optional(),
  netValue: z.coerce.number().optional(),
  label: z.string().optional(),
  risk: z.boolean().optional().default(false),
})

type GraphNode = z.infer<typeof graphNodeSchema>
type GraphEdge = z.infer<typeof graphEdgeSchema>

const KIND_META: Record<
  z.infer<typeof nodeKindSchema>,
  { tag: string; color: string; defaultLayer: number }
> = {
  creditor: { tag: '债权人', color: VIZ_PALETTE[0], defaultLayer: 0 },
  debtor: { tag: '债务人', color: VIZ_PALETTE[2], defaultLayer: 1 },
  guarantor: { tag: '保证人', color: VIZ_PALETTE[3], defaultLayer: 1 },
  collateral: { tag: '抵质押物', color: VIZ_PALETTE[1], defaultLayer: 2 },
  court: { tag: '执行法院', color: VIZ_PALETTE[4], defaultLayer: 3 },
}

const STATUS_META: Record<
  NonNullable<GraphNode['status']>,
  { label: string; tone: 'positive' | 'warning' | 'danger' | 'neutral' }
> = {
  normal: { label: '正常', tone: 'neutral' },
  seized: { label: '首封/控制', tone: 'positive' },
  waiting: { label: '轮候查封', tone: 'warning' },
  defective: { label: '权利瑕疵', tone: 'danger' },
  insolvent: { label: '失信/破产', tone: 'danger' },
}

function edgeSummaryLabel(edge: GraphEdge): string {
  if (edge.label) return edge.label
  const parts: string[] = []
  if (edge.seizureOrder) parts.push(edge.seizureOrder)
  if (edge.guaranteeType) parts.push(edge.guaranteeType)
  if (edge.relation && parts.length === 0) parts.push(edge.relation)
  return parts.join('·')
}

function truncateLabel(text: string, maxLen = 10): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text
}

const debtCollateralGraphPropsSchema = z.object({
  title: z.string().optional(),
  subtitle: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  nodes: z.array(graphNodeSchema),
  edges: z.array(graphEdgeSchema).default([]),
  selectedNodeId: z.string().optional(),
})

function DebtCollateralGraphView({
  title,
  subtitle,
  unit,
  nodes,
  edges,
  initialSelectedId,
  onInspect,
}: {
  title?: string
  subtitle?: string
  unit: AmountUnit
  nodes: GraphNode[]
  edges: GraphEdge[]
  initialSelectedId?: string
  onInspect: (node: GraphNode) => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId ?? null)

  const layout = useMemo(() => {
    const layeredInput = nodes.map((n) => ({
      ...n,
      layer: n.layer,
    }))
    return computeLayeredGraph(layeredInput, edges, {
      direction: 'LR',
      nodeWidth: 156,
      nodeHeight: 62,
      layerGap: 124,
      nodeGap: 36,
      padding: 26,
    })
  }, [nodes, edges])

  const selectedNode = useMemo(
    () => layout.nodes.find((n) => n.id === selectedId)?.data ?? null,
    [layout.nodes, selectedId],
  )

  const relatedEdges = useMemo(() => {
    if (!selectedId) return []
    return edges.filter((e) => e.source === selectedId || e.target === selectedId)
  }, [edges, selectedId])

  const connectedIds = useMemo(() => {
    if (!selectedId) return null
    const set = new Set<string>([selectedId])
    for (const e of edges) {
      if (e.source === selectedId) set.add(e.target)
      if (e.target === selectedId) set.add(e.source)
    }
    return set
  }, [edges, selectedId])

  const nodeLabelById = useMemo(() => {
    const map = new Map<string, string>()
    nodes.forEach((n) => map.set(n.id, n.label))
    return map
  }, [nodes])

  const handleSelect = (node: GraphNode) => {
    setSelectedId((prev) => (prev === node.id ? null : node.id))
  }

  const renderedEdges = useMemo(() => {
    const items = layout.edges.map((pe) => {
      const edge = pe.data
      const label = edgeSummaryLabel(edge)
      const netLabel = edge.netValue !== undefined ? formatAmount(edge.netValue, unit) : ''
      const fullLabel = [label, netLabel].filter(Boolean).join(' ')
      const cjkCount = Array.from(fullLabel).filter((ch) => ch.charCodeAt(0) > 127).length
      const pillW = fullLabel ? Math.max(40, cjkCount * 9 + (fullLabel.length - cjkCount) * 5.2 + 10) : 0
      const srcPn = layout.nodes.find((n) => n.id === edge.source)
      const dstPn = layout.nodes.find((n) => n.id === edge.target)
      const srcCy = srcPn ? srcPn.y + srcPn.height / 2 : pe.labelY
      const dstCy = dstPn ? dstPn.y + dstPn.height / 2 : pe.labelY
      const isDiagonal = Boolean(srcPn && dstPn && Math.abs(dstCy - srcCy) > 20)
      return {
        pe,
        fullLabel,
        pillW,
        lx: pe.labelX,
        ly: isDiagonal ? (srcCy * 0.25 + dstCy * 0.75) : pe.labelY,
      }
    })
    // Ensure labels within the same column gap never collide vertically (min 22px separation).
    const withLabels = items.filter((i) => i.fullLabel.length > 0).sort((a, b) => a.ly - b.ly)
    for (let i = 0; i < withLabels.length; i += 1) {
      for (let j = 0; j < i; j += 1) {
        const prev = withLabels[j]
        const curr = withLabels[i]
        const horizOverlap = Math.abs(curr.lx - prev.lx) < (curr.pillW + prev.pillW) / 2 + 4
        if (horizOverlap && curr.ly - prev.ly < 22) {
          curr.ly = prev.ly + 22
        }
      }
    }
    return items
  }, [layout.edges, layout.nodes, unit])

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '债权担保穿透图谱'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{title ?? '债权—担保链—抵质押物穿透图谱'}</div>
          <div className="dsh-iui-amc-subtitle">
            {subtitle ?? '点击节点查看查封顺位、担保类型及评估净值，并可下钻核查'}
          </div>
        </div>
        <div className="dsh-iui-amc-legend-inline">
          {(['creditor', 'debtor', 'guarantor', 'collateral', 'court'] as const).map((k) => {
            const count = nodes.filter((n) => (n.kind ?? 'debtor') === k).length
            if (count === 0) return null
            return (
              <span key={k} className="dsh-iui-amc-legend-chip">
                <span
                  className="dsh-iui-amc-legend-dot"
                  style={{ backgroundColor: KIND_META[k].color }}
                />
                {KIND_META[k].tag} {count}
              </span>
            )
          })}
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="dsh-iui-empty">暂无穿透节点数据</div>
      ) : (
        <div className="dsh-iui-amc-graph-wrap">
          <svg
            className="dsh-iui-amc-graph-svg"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={title ?? '债务人与担保穿透图'}
          >
            <defs>
              <marker
                id="dsh-iui-amc-arrow"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-border-strong, #94a3b8)" />
              </marker>
              <marker
                id="dsh-iui-amc-arrow-risk"
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-danger, #dc2626)" />
              </marker>
            </defs>

            {renderedEdges.map(({ pe, fullLabel, pillW, lx, ly }) => {
              const edge = pe.data
              const dimmed =
                selectedId !== null && edge.source !== selectedId && edge.target !== selectedId
              const isRisk = Boolean(edge.risk) || edge.seizureOrder?.includes('轮候')
              const stroke = isRisk
                ? 'var(--dsh-iui-danger, #dc2626)'
                : 'var(--dsh-iui-border-strong, #94a3b8)'

              return (
                <g key={pe.id} opacity={dimmed ? 0.56 : 1} className="dsh-iui-amc-graph-edge">
                  <path
                    d={pe.path}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isRisk ? 2 : 1.4}
                    strokeDasharray={pe.isBackEdge || isRisk ? '5 3' : undefined}
                    markerEnd={`url(#${isRisk ? 'dsh-iui-amc-arrow-risk' : 'dsh-iui-amc-arrow'})`}
                  />
                  {fullLabel && (
                    <g pointerEvents="none">
                      <rect
                        x={lx - pillW / 2}
                        y={ly - 9}
                        width={pillW}
                        height={18}
                        rx={4}
                        fill="var(--dsh-iui-surface, #ffffff)"
                        stroke={isRisk ? 'var(--dsh-iui-danger, #dc2626)' : 'var(--dsh-iui-hairline, #e2e8f0)'}
                        strokeWidth={0.9}
                      />
                      <text
                        x={lx}
                        y={ly + 0.5}
                        dominantBaseline="central"
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={600}
                        fill={
                          isRisk
                            ? 'var(--dsh-iui-danger, #dc2626)'
                            : 'var(--dsh-iui-text-secondary, #475569)'
                        }
                      >
                        {fullLabel}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}

            {layout.nodes.map((pn) => {
              const node = pn.data
              const kind = KIND_META[node.kind ?? 'debtor']
              const status = STATUS_META[node.status ?? 'normal']
              const isSelected = selectedId === node.id
              const dimmed = connectedIds !== null && !connectedIds.has(node.id)
              const displayAmount =
                node.netValue !== undefined
                  ? `净值 ${formatAmount(node.netValue, unit)}`
                  : node.amount !== undefined
                    ? formatAmount(node.amount, unit)
                    : node.meta ?? ''

              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label} (${kind.tag})`}
                  className={`dsh-iui-amc-graph-node${isSelected ? ' is-selected' : ''}`}
                  opacity={dimmed ? 0.65 : 1}
                  onClick={() => handleSelect(node)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      handleSelect(node)
                    }
                  }}
                >
                  <rect
                    className="dsh-iui-amc-graph-node-box"
                    x={pn.x}
                    y={pn.y}
                    width={pn.width}
                    height={pn.height}
                    rx={10}
                    fill="var(--dsh-iui-surface, #ffffff)"
                    stroke={
                      isSelected
                        ? 'var(--dsh-iui-accent, #4d6bfe)'
                        : status.tone === 'danger'
                          ? 'var(--dsh-iui-danger, #dc2626)'
                          : status.tone === 'warning'
                            ? 'var(--dsh-iui-warning, #d97706)'
                            : 'var(--dsh-iui-border, rgba(15,23,42,0.12))'
                    }
                    strokeWidth={isSelected ? 2 : 1.2}
                  />
                  <rect
                    x={pn.x}
                    y={pn.y + 10}
                    width={3.5}
                    height={pn.height - 20}
                    rx={2}
                    fill={kind.color}
                  />
                  <text
                    x={pn.x + 12}
                    y={pn.y + 21}
                    fontSize={9.5}
                    fontWeight={600}
                    fill={kind.color}
                  >
                    {kind.tag}
                    {node.status && node.status !== 'normal' ? ` · ${status.label}` : ''}
                  </text>
                  <text
                    x={pn.x + 12}
                    y={pn.y + 39}
                    fontSize={12}
                    fontWeight={650}
                    fill="var(--dsh-iui-text, #0f172a)"
                  >
                    {truncateLabel(node.label, 11)}
                  </text>
                  {displayAmount && (
                    <text
                      x={pn.x + 12}
                      y={pn.y + 54}
                      fontSize={9.5}
                      fill="var(--dsh-iui-text-muted, #64748b)"
                      className="dsh-iui-amc-tabular"
                    >
                      {truncateLabel(displayAmount, 18)}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          {layout.hasCycle && (
            <div className="dsh-iui-amc-cycle-note">
              检测到交叉担保/循环链路，已自动按层级回退布局并标记虚线回边。
            </div>
          )}
        </div>
      )}

      {selectedNode && (
        <div className="dsh-iui-amc-detail" role="region" aria-label="节点穿透详情">
          <div className="dsh-iui-amc-detail-head">
            <div className="dsh-iui-amc-detail-title-group">
              <strong>{selectedNode.label}</strong>
              <span className="dsh-iui-badge dsh-iui-badge--neutral">
                {KIND_META[selectedNode.kind ?? 'debtor'].tag}
              </span>
              <span
                className={`dsh-iui-badge dsh-iui-badge--${STATUS_META[selectedNode.status ?? 'normal'].tone}`}
              >
                {STATUS_META[selectedNode.status ?? 'normal'].label}
              </span>
            </div>
            <div className="dsh-iui-amc-btn-group">
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
                onClick={() => onInspect(selectedNode)}
              >
                核查资产详情
              </button>
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                onClick={() => setSelectedId(null)}
              >
                收起
              </button>
            </div>
          </div>

          <div className="dsh-iui-amc-detail-kv">
            {selectedNode.amount !== undefined && (
              <span>
                债权/敞口：<strong>{formatAmount(selectedNode.amount, unit)}</strong>
              </span>
            )}
            {selectedNode.netValue !== undefined && (
              <span>
                评估净值：<strong>{formatAmount(selectedNode.netValue, unit)}</strong>
              </span>
            )}
            {selectedNode.meta && <span>备注：{selectedNode.meta}</span>}
          </div>

          {relatedEdges.length > 0 && (
            <div className="dsh-iui-amc-edge-list">
              {relatedEdges.map((edge, idx) => (
                <div key={`${edge.source}-${edge.target}-${idx}`} className="dsh-iui-amc-edge-item">
                  <span>
                    {nodeLabelById.get(edge.source) ?? edge.source} →{' '}
                    {nodeLabelById.get(edge.target) ?? edge.target}
                  </span>
                  <span className="dsh-iui-amc-edge-tags">
                    {edge.seizureOrder && (
                      <span
                        className={`dsh-iui-badge dsh-iui-badge--${
                          edge.seizureOrder.includes('轮候') ? 'warning' : 'positive'
                        }`}
                      >
                        {edge.seizureOrder}
                      </span>
                    )}
                    {edge.guaranteeType && (
                      <span className="dsh-iui-badge dsh-iui-badge--neutral">
                        {edge.guaranteeType}
                      </span>
                    )}
                    {edge.netValue !== undefined && (
                      <span className="dsh-iui-amc-tabular">
                        净值 {formatAmount(edge.netValue, unit)}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

export const DebtCollateralGraph = defineComponent({
  name: 'DebtCollateralGraph',
  category: 'domain',
  description:
    'Interactive creditor–debtor–guarantor–collateral–court layered penetration graph powered by @dsh-iui/viz computeLayeredGraph. Displays seizure rank (一封/轮候), guarantee type, appraised net value, cycle fallback, node detail drawer, and amc.inspect_asset action.',
  acceptsChildren: false,
  props: debtCollateralGraphPropsSchema,
  render(props, ctx) {
    return (
      <DebtCollateralGraphView
        title={props.title}
        subtitle={props.subtitle}
        unit={props.unit ?? '元'}
        nodes={props.nodes}
        edges={props.edges}
        initialSelectedId={props.selectedNodeId}
        onInspect={(node) => {
          ctx.emitAction(
            'amc.inspect_asset',
            {
              id: node.id,
              label: node.label,
              kind: node.kind,
              status: node.status,
              amount: node.amount,
              netValue: node.netValue,
              meta: node.meta,
            },
            'DebtCollateralGraph',
          )
        }}
      />
    )
  },
})

import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { statusTone } from './utils.js'

const topoNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['gateway', 'service', 'db', 'cache', 'queue', 'external']).optional().default('service'),
  status: z.enum(['healthy', 'degraded', 'down', 'unknown']).optional().default('unknown'),
  meta: z.string().optional(),
  metrics: z
    .object({
      rps: z.string().optional(),
      p99: z.string().optional(),
      errorRate: z.string().optional(),
    })
    .optional(),
})

const topoEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().optional(),
  status: z.enum(['healthy', 'degraded', 'down']).optional().default('healthy'),
})

type TopoNode = z.infer<typeof topoNodeSchema>
type TopoEdge = z.infer<typeof topoEdgeSchema>

interface LayoutNode {
  node: TopoNode
  layer: number
  x: number
  y: number
  w: number
  h: number
}

const KIND_TAG: Record<NonNullable<TopoNode['kind']>, string> = {
  gateway: 'GW',
  service: 'SVC',
  db: 'DB',
  cache: 'CACHE',
  queue: 'MQ',
  external: 'EXT',
}

const STATUS_COLOR: Record<NonNullable<TopoNode['status']>, string> = {
  healthy: 'var(--dsh-iui-positive, #059669)',
  degraded: 'var(--dsh-iui-warning, #d97706)',
  down: 'var(--dsh-iui-danger, #dc2626)',
  unknown: 'var(--dsh-iui-text-muted, #64748b)',
}

function computeLayeredLayout(nodes: TopoNode[], edges: TopoEdge[]) {
  const nodeIds = new Set(nodes.map((n) => n.id))
  const validEdges = edges.filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to))

  const inDegree = new Map<string, number>()
  const outgoing = new Map<string, string[]>()
  for (const n of nodes) {
    inDegree.set(n.id, 0)
    outgoing.set(n.id, [])
  }
  for (const e of validEdges) {
    if (e.from === e.to) continue
    inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1)
    outgoing.get(e.from)?.push(e.to)
  }

  // Kahn's topological layering with cycle fallback
  const layerMap = new Map<string, number>()
  const queue: string[] = []
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id)
      layerMap.set(n.id, 0)
    }
  }

  const visited = new Set<string>()
  let maxIterations = nodes.length * nodes.length + nodes.length + 1
  while (queue.length > 0 && maxIterations > 0) {
    maxIterations -= 1
    const curr = queue.shift()!
    visited.add(curr)
    const currLayer = layerMap.get(curr) ?? 0
    for (const next of outgoing.get(curr) ?? []) {
      const candidateLayer = currLayer + 1
      if (candidateLayer <= nodes.length && (layerMap.get(next) ?? 0) < candidateLayer) {
        layerMap.set(next, candidateLayer)
      }
      const rem = (inDegree.get(next) ?? 1) - 1
      inDegree.set(next, rem)
      if (rem <= 0 && !visited.has(next)) {
        queue.push(next)
      }
    }
  }

  // Assign remaining (cyclic) nodes deterministically
  for (const n of nodes) {
    if (!layerMap.has(n.id)) layerMap.set(n.id, 0)
  }

  const layers = new Map<number, TopoNode[]>()
  for (const n of nodes) {
    const l = layerMap.get(n.id) ?? 0
    const arr = layers.get(l) ?? []
    arr.push(n)
    layers.set(l, arr)
  }

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b)
  const maxNodesInLayer = Math.max(1, ...sortedLayerKeys.map((k) => layers.get(k)?.length ?? 0))

  const nodeW = 136
  const nodeH = 54
  const gapX = 56
  const gapY = 24
  const padX = 20
  const padY = 20

  const totalLayers = Math.max(1, sortedLayerKeys.length)
  const width = padX * 2 + totalLayers * nodeW + (totalLayers - 1) * gapX
  const height = padY * 2 + maxNodesInLayer * nodeH + (maxNodesInLayer - 1) * gapY

  const layoutNodes: LayoutNode[] = []
  const byId = new Map<string, LayoutNode>()

  sortedLayerKeys.forEach((layerKey, colIdx) => {
    const col = layers.get(layerKey) ?? []
    const colHeight = col.length * nodeH + (col.length - 1) * gapY
    const startY = padY + (height - padY * 2 - colHeight) / 2
    col.forEach((node, rowIdx) => {
      const ln: LayoutNode = {
        node,
        layer: colIdx,
        x: padX + colIdx * (nodeW + gapX),
        y: startY + rowIdx * (nodeH + gapY),
        w: nodeW,
        h: nodeH,
      }
      layoutNodes.push(ln)
      byId.set(node.id, ln)
    })
  })

  return { layoutNodes, byId, validEdges, width, height }
}

function ServiceTopologyView(props: {
  title?: string
  nodes: TopoNode[]
  edges: TopoEdge[]
  onInspect: (node: TopoNode) => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const layout = useMemo(
    () => computeLayeredLayout(props.nodes, props.edges),
    [props.nodes, props.edges],
  )

  const selectedNode = selectedId ? layout.byId.get(selectedId)?.node ?? null : null

  const connectedIds = useMemo(() => {
    if (!selectedId) return null
    const set = new Set<string>([selectedId])
    for (const e of layout.validEdges) {
      if (e.from === selectedId) set.add(e.to)
      if (e.to === selectedId) set.add(e.from)
    }
    return set
  }, [layout.validEdges, selectedId])

  const counts = useMemo(() => {
    let healthy = 0
    let degraded = 0
    let down = 0
    for (const n of props.nodes) {
      if (n.status === 'healthy') healthy += 1
      else if (n.status === 'degraded') degraded += 1
      else if (n.status === 'down') down += 1
    }
    return { healthy, degraded, down }
  }, [props.nodes])

  const handleSelect = (node: TopoNode) => {
    setSelectedId((prev) => (prev === node.id ? null : node.id))
  }

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '服务依赖拓扑'}</div>
          <div className="dsh-iui-ops-subtitle">点击任意节点查看指标，按需点击「排查该服务」发起追问</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {counts.healthy > 0 && (
            <span className="dsh-iui-badge dsh-iui-badge--positive">Healthy {counts.healthy}</span>
          )}
          {counts.degraded > 0 && (
            <span className="dsh-iui-badge dsh-iui-badge--warning">Degraded {counts.degraded}</span>
          )}
          {counts.down > 0 && (
            <span className="dsh-iui-badge dsh-iui-badge--danger">Down {counts.down}</span>
          )}
        </div>
      </div>

      {props.nodes.length === 0 ? (
        <div className="dsh-iui-empty">No topology nodes</div>
      ) : (
        <div className="dsh-iui-topo-canvas">
          <svg
            className="dsh-iui-topo-svg"
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={props.title ?? 'Service topology graph'}
          >
            <defs>
              <marker id="dsh-iui-topo-arrow-healthy" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-border-strong, #94a3b8)" />
              </marker>
              <marker id="dsh-iui-topo-arrow-degraded" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-warning, #d97706)" />
              </marker>
              <marker id="dsh-iui-topo-arrow-down" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-danger, #dc2626)" />
              </marker>
            </defs>

            {/* Edges */}
            {layout.validEdges.map((edge, idx) => {
              const src = layout.byId.get(edge.from)
              const dst = layout.byId.get(edge.to)
              if (!src || !dst) return null
              const isBackward = dst.layer <= src.layer
              const x1 = isBackward ? src.x + src.w / 2 : src.x + src.w
              const y1 = isBackward ? src.y : src.y + src.h / 2
              const x2 = isBackward ? dst.x + dst.w / 2 : dst.x
              const y2 = isBackward ? dst.y : dst.y + dst.h / 2
              const dx = Math.max(24, Math.abs(x2 - x1) * 0.45)
              const d = isBackward
                ? `M ${x1} ${y1} C ${x1} ${y1 - 36}, ${x2} ${y2 - 36}, ${x2} ${y2}`
                : `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`

              const stroke =
                edge.status === 'down'
                  ? 'var(--dsh-iui-danger, #dc2626)'
                  : edge.status === 'degraded'
                    ? 'var(--dsh-iui-warning, #d97706)'
                    : 'var(--dsh-iui-border-strong, #94a3b8)'

              const dimmed =
                selectedId !== null && edge.from !== selectedId && edge.to !== selectedId
              const mx = (x1 + x2) / 2
              const my = isBackward ? Math.min(y1, y2) - 24 : (y1 + y2) / 2 - 6

              return (
                <g key={`${edge.from}-${edge.to}-${idx}`} opacity={dimmed ? 0.45 : 1}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.status === 'healthy' ? 1.5 : 2}
                    strokeDasharray={edge.status === 'down' ? '4 3' : undefined}
                    markerEnd={`url(#dsh-iui-topo-arrow-${edge.status ?? 'healthy'})`}
                  />
                  {edge.label && (
                    <text
                      x={mx}
                      y={my}
                      fontSize="9.5"
                      textAnchor="middle"
                      fill="var(--dsh-iui-text-muted, #64748b)"
                      fontFamily="var(--dsh-iui-font-mono)"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              )
            })}

            {/* Nodes */}
            {layout.layoutNodes.map((ln) => {
              const { node, x, y, w, h } = ln
              const isSelected = selectedId === node.id
              const dimmed = connectedIds !== null && !connectedIds.has(node.id)
              const dotColor = STATUS_COLOR[node.status ?? 'unknown']
              return (
                <g
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.label} (${node.status ?? 'unknown'})`}
                  className={`dsh-iui-topo-node${isSelected ? ' dsh-iui-topo-node--selected' : ''}`}
                  opacity={dimmed ? 0.58 : 1}
                  onClick={() => handleSelect(node)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      handleSelect(node)
                    }
                  }}
                >
                  <rect
                    className="dsh-iui-topo-node-box"
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    rx={10}
                    fill="var(--dsh-iui-surface, #ffffff)"
                    stroke={
                      node.status === 'down'
                        ? 'var(--dsh-iui-danger, #dc2626)'
                        : node.status === 'degraded'
                          ? 'var(--dsh-iui-warning, #d97706)'
                          : 'var(--dsh-iui-border, rgba(15,23,42,0.12))'
                    }
                    strokeWidth={1.2}
                  />
                  <circle cx={x + 14} cy={y + 18} r={4} fill={dotColor} />
                  <text
                    x={x + 24}
                    y={y + 22}
                    fontSize="11.5"
                    fontWeight="650"
                    fill="var(--dsh-iui-text, #0f172a)"
                  >
                    {node.label.length > 14 ? `${node.label.slice(0, 13)}…` : node.label}
                  </text>
                  <text
                    x={x + 12}
                    y={y + 40}
                    fontSize="9.5"
                    fontFamily="var(--dsh-iui-font-mono)"
                    fill="var(--dsh-iui-text-muted, #64748b)"
                  >
                    {KIND_TAG[node.kind ?? 'service']}
                    {node.metrics?.p99 ? ` · p99 ${node.metrics.p99}` : node.meta ? ` · ${node.meta.slice(0, 12)}` : ''}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      )}

      {selectedNode && (
        <div className="dsh-iui-topo-detail" role="region" aria-label="Service details">
          <div className="dsh-iui-topo-detail-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`dsh-iui-ops-dot dsh-iui-ops-dot--${statusTone(selectedNode.status)}`} />
              <strong style={{ fontSize: 13 }}>{selectedNode.label}</strong>
              <span className="dsh-iui-badge dsh-iui-badge--neutral">{KIND_TAG[selectedNode.kind ?? 'service']}</span>
              <span className={`dsh-iui-badge dsh-iui-badge--${statusTone(selectedNode.status)}`}>
                {selectedNode.status}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
                onClick={() => props.onInspect(selectedNode)}
              >
                排查该服务
              </button>
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                onClick={() => setSelectedId(null)}
              >
                清除选中
              </button>
            </div>
          </div>
          {selectedNode.meta && (
            <div style={{ fontSize: 12, color: 'var(--dsh-iui-text-secondary)' }}>{selectedNode.meta}</div>
          )}
          {selectedNode.metrics && (
            <div className="dsh-iui-topo-metrics">
              {selectedNode.metrics.rps && (
                <span>RPS:<strong>{selectedNode.metrics.rps}</strong></span>
              )}
              {selectedNode.metrics.p99 && (
                <span>P99:<strong>{selectedNode.metrics.p99}</strong></span>
              )}
              {selectedNode.metrics.errorRate && (
                <span>Error Rate:<strong>{selectedNode.metrics.errorRate}</strong></span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const ServiceTopology = defineComponent({
  name: 'ServiceTopology',
  category: 'domain',
  description:
    'Interactive layered SVG microservice dependency graph with health status indicators, edge highlighting, node metrics panel, and click-to-inspect action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    nodes: z.array(topoNodeSchema),
    edges: z.array(topoEdgeSchema).default([]),
  }),
  render(props, ctx) {
    return (
      <ServiceTopologyView
        title={props.title}
        nodes={props.nodes}
        edges={props.edges}
        onInspect={(node) => {
          ctx.emitAction(
            'devops.inspect_service',
            {
              id: node.id,
              label: node.label,
              kind: node.kind,
              status: node.status,
              meta: node.meta,
              metrics: node.metrics,
            },
            'ServiceTopology',
          )
        }}
      />
    )
  },
})

import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { CHART_PALETTE } from './utils.js'

export interface SankeyNodeInput {
  id: string
  label: string
  stage?: number
  color?: string
}

export interface SankeyLinkInput {
  source: string
  target: string
  value: number
}

interface LayoutNode extends SankeyNodeInput {
  stage: number
  color: string
  value: number
  x: number
  y: number
  w: number
  h: number
}

interface LayoutLink extends SankeyLinkInput {
  index: number
  sourceNode: LayoutNode
  targetNode: LayoutNode
  thickness: number
  y0: number
  y1: number
  path: string
}

function computeSankeyLayout(
  rawNodes: SankeyNodeInput[],
  rawLinks: SankeyLinkInput[],
  viewW: number,
  viewH: number,
): { nodes: LayoutNode[]; links: LayoutLink[]; totalFlow: number } {
  if (rawNodes.length === 0) return { nodes: [], links: [], totalFlow: 0 }

  const nodeMap = new Map<string, SankeyNodeInput>()
  for (const n of rawNodes) nodeMap.set(n.id, n)

  const validLinks = rawLinks.filter(
    (l) => l.value > 0 && nodeMap.has(l.source) && nodeMap.has(l.target) && l.source !== l.target,
  )

  // Determine stage per node: explicit stage or longest-path topological pass
  const stageMap = new Map<string, number>()
  const hasAllExplicit = rawNodes.every((n) => typeof n.stage === 'number' && Number.isFinite(n.stage))
  if (hasAllExplicit) {
    const rawStages = Array.from(new Set(rawNodes.map((n) => Math.round(n.stage!)))).sort((a, b) => a - b)
    const remap = new Map(rawStages.map((s, idx) => [s, idx]))
    for (const n of rawNodes) stageMap.set(n.id, remap.get(Math.round(n.stage!)) ?? 0)
  } else {
    for (const n of rawNodes) stageMap.set(n.id, typeof n.stage === 'number' ? Math.max(0, Math.round(n.stage)) : 0)
    // Relax edges up to rawNodes.length times (bounded for cyclic safety)
    for (let iter = 0; iter < rawNodes.length; iter += 1) {
      let changed = false
      for (const l of validLinks) {
        const nextStage = (stageMap.get(l.source) ?? 0) + 1
        if (nextStage > (stageMap.get(l.target) ?? 0) && nextStage < rawNodes.length) {
          stageMap.set(l.target, nextStage)
          changed = true
        }
      }
      if (!changed) break
    }
  }

  const maxStage = Math.max(0, ...Array.from(stageMap.values()))
  const columns: SankeyNodeInput[][] = Array.from({ length: maxStage + 1 }, () => [])
  for (const n of rawNodes) {
    columns[stageMap.get(n.id) ?? 0].push(n)
  }

  // Node totals = max(inflow, outflow)
  const inSum = new Map<string, number>()
  const outSum = new Map<string, number>()
  for (const l of validLinks) {
    outSum.set(l.source, (outSum.get(l.source) ?? 0) + l.value)
    inSum.set(l.target, (inSum.get(l.target) ?? 0) + l.value)
  }
  const valueOf = (id: string) => Math.max(inSum.get(id) ?? 0, outSum.get(id) ?? 0, 1)

  const padX = 112
  const padY = 20
  const nodeW = 14
  const nodeGap = 12
  const innerW = Math.max(120, viewW - padX * 2 - nodeW)
  const innerH = Math.max(80, viewH - padY * 2)

  // Compute common vertical scale so every column fits comfortably
  let ky = Infinity
  for (const col of columns) {
    if (col.length === 0) continue
    const colSum = col.reduce((acc, n) => acc + valueOf(n.id), 0)
    const availH = Math.max(20, innerH - Math.max(0, col.length - 1) * nodeGap)
    if (colSum > 0) ky = Math.min(ky, availH / colSum)
  }
  if (!Number.isFinite(ky) || ky <= 0) ky = 1

  const layoutNodeMap = new Map<string, LayoutNode>()
  const layoutNodes: LayoutNode[] = []

  columns.forEach((col, sIdx) => {
    const x = maxStage === 0 ? viewW / 2 - nodeW / 2 : padX + (sIdx / maxStage) * innerW
    const totalColH =
      col.reduce((acc, n) => acc + Math.max(6, valueOf(n.id) * ky), 0) +
      Math.max(0, col.length - 1) * nodeGap
    let cursorY = padY + Math.max(0, (innerH - totalColH) / 2)

    col.forEach((n, nIdx) => {
      const h = Math.max(6, valueOf(n.id) * ky)
      const ln: LayoutNode = {
        ...n,
        stage: sIdx,
        color: n.color ?? CHART_PALETTE[(sIdx * 2 + nIdx) % CHART_PALETTE.length],
        value: valueOf(n.id),
        x,
        y: cursorY,
        w: nodeW,
        h,
      }
      layoutNodeMap.set(n.id, ln)
      layoutNodes.push(ln)
      cursorY += h + nodeGap
    })
  })

  // Track output & input vertical offsets per node
  const outOffset = new Map<string, number>()
  const inOffset = new Map<string, number>()

  // Sort links deterministically by source y, then target y for fewer crossings
  const sortedLinks = validLinks
    .map((l, index) => ({ ...l, index }))
    .sort((a, b) => {
      const sa = layoutNodeMap.get(a.source)!
      const sb = layoutNodeMap.get(b.source)!
      if (sa.y !== sb.y) return sa.y - sb.y
      const ta = layoutNodeMap.get(a.target)!
      const tb = layoutNodeMap.get(b.target)!
      return ta.y - tb.y
    })

  const layoutLinks: LayoutLink[] = sortedLinks.map((l) => {
    const sn = layoutNodeMap.get(l.source)!
    const tn = layoutNodeMap.get(l.target)!
    const sTotal = Math.max(1, outSum.get(l.source) ?? l.value)
    const tTotal = Math.max(1, inSum.get(l.target) ?? l.value)
    const thickS = (l.value / sTotal) * sn.h
    const thickT = (l.value / tTotal) * tn.h
    const thickness = Math.max(2, Math.min(thickS, thickT))

    const sy0 = outOffset.get(l.source) ?? 0
    const ty0 = inOffset.get(l.target) ?? 0
    outOffset.set(l.source, sy0 + thickS)
    inOffset.set(l.target, ty0 + thickT)

    const y0 = sn.y + sy0 + thickS / 2
    const y1 = tn.y + ty0 + thickT / 2
    const x0 = sn.x + sn.w
    const x1 = tn.x
    const mx = (x0 + x1) / 2
    const path = `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${mx.toFixed(1)} ${y0.toFixed(1)}, ${mx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`

    return {
      ...l,
      sourceNode: sn,
      targetNode: tn,
      thickness,
      y0,
      y1,
      path,
    }
  })

  const totalFlow = columns[0]?.reduce((acc, n) => acc + valueOf(n.id), 0) ?? 1

  return { nodes: layoutNodes, links: layoutLinks, totalFlow: Math.max(1, totalFlow) }
}

function SankeyChartView(props: {
  title?: string
  subtitle?: string
  nodes: SankeyNodeInput[]
  links: SankeyLinkInput[]
  height: number
  onSelect?: (node: SankeyNodeInput) => void
}) {
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null)
  const [hoverLinkIdx, setHoverLinkIdx] = useState<number | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

  const viewW = 600
  const viewH = Math.max(180, props.height)
  const layout = useMemo(
    () => computeSankeyLayout(props.nodes, props.links, viewW, viewH),
    [props.links, props.nodes, viewH],
  )

  const activeNodeId = hoverNodeId ?? selectedNodeId
  const hoveredLink = hoverLinkIdx !== null ? layout.links.find((l) => l.index === hoverLinkIdx) : null
  const hoveredNode = hoverNodeId !== null ? layout.nodes.find((n) => n.id === hoverNodeId) : null

  const connectedNodes = useMemo(() => {
    const set = new Set<string>()
    if (hoveredLink) {
      set.add(hoveredLink.source)
      set.add(hoveredLink.target)
      return set
    }
    if (activeNodeId) {
      set.add(activeNodeId)
      for (const l of layout.links) {
        if (l.source === activeNodeId || l.target === activeNodeId) {
          set.add(l.source)
          set.add(l.target)
        }
      }
    }
    return set
  }, [activeNodeId, hoveredLink, layout.links])

  const maxStage = useMemo(
    () => Math.max(0, ...layout.nodes.map((n) => n.stage)),
    [layout.nodes],
  )

  return (
    <div className="dsh-iui-chart-card dsh-iui-sankey-card">
      {(props.title || props.subtitle) && (
        <div className="dsh-iui-chart-header">
          <div>
            {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
          </div>
          {selectedNodeId && (
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
              onClick={() => setSelectedNodeId(null)}
            >
              清除选中
            </button>
          )}
        </div>
      )}

      {layout.nodes.length === 0 ? (
        <div className="dsh-iui-empty">No flow data</div>
      ) : (
        <div className="dsh-iui-chart-svg-wrap">
          <svg
            width="100%"
            viewBox={`0 0 ${viewW} ${viewH}`}
            role="img"
            aria-label={props.title ?? 'Sankey diagram'}
            className="dsh-iui-sankey-svg"
          >
            {/* Flow ribbons */}
            {layout.links.map((link) => {
              const isHighlighted = hoveredLink
                ? hoveredLink.index === link.index
                : activeNodeId
                  ? link.source === activeNodeId || link.target === activeNodeId
                  : false
              const dim = (hoveredLink !== null || activeNodeId !== null) && !isHighlighted
              return (
                <path
                  key={`${link.source}-${link.target}-${link.index}`}
                  d={link.path}
                  fill="none"
                  stroke={link.sourceNode.color}
                  strokeWidth={link.thickness}
                  strokeOpacity={dim ? 0.08 : isHighlighted ? 0.62 : 0.3}
                  className="dsh-iui-sankey-link"
                  onMouseEnter={() => setHoverLinkIdx(link.index)}
                  onMouseLeave={() => setHoverLinkIdx(null)}
                />
              )
            })}

            {/* Stage nodes */}
            {layout.nodes.map((node) => {
              const isFirst = node.stage === 0
              const isLast = node.stage === maxStage
              const dim = (hoveredLink !== null || activeNodeId !== null) && !connectedNodes.has(node.id)
              const isSelected = selectedNodeId === node.id
              const labelX = isFirst ? node.x - 8 : isLast ? node.x + node.w + 8 : node.x + node.w + 6
              const textAnchor = isFirst ? 'end' : 'start'
              return (
                <g
                  key={node.id}
                  className="dsh-iui-sankey-node"
                  opacity={dim ? 0.32 : 1}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoverNodeId(node.id)}
                  onMouseLeave={() => setHoverNodeId(null)}
                  onClick={() => {
                    const next = selectedNodeId === node.id ? null : node.id
                    setSelectedNodeId(next)
                    props.onSelect?.({ id: node.id, label: node.label, stage: node.stage, color: node.color })
                  }}
                >
                  <rect
                    x={node.x}
                    y={node.y}
                    width={node.w}
                    height={node.h}
                    rx={3}
                    fill={node.color}
                    stroke={isSelected ? 'var(--dsh-iui-text, #0f172a)' : 'none'}
                    strokeWidth={isSelected ? 2 : 0}
                  />
                  <text
                    x={labelX}
                    y={node.y + node.h / 2 - 2}
                    fontSize="11"
                    fontWeight={isSelected ? 700 : 550}
                    textAnchor={textAnchor}
                    fill="var(--dsh-iui-text, #0f172a)"
                  >
                    {node.label}
                  </text>
                  <text
                    x={labelX}
                    y={node.y + node.h / 2 + 11}
                    fontSize="10"
                    textAnchor={textAnchor}
                    fill="var(--dsh-iui-text-muted, #64748b)"
                    className="dsh-iui-num"
                  >
                    {node.value.toLocaleString('zh-CN')}
                  </text>
                </g>
              )
            })}
          </svg>

          {(hoveredLink || hoveredNode) && (
            <div className="dsh-iui-chart-tooltip">
              {hoveredLink ? (
                <>
                  <div style={{ fontWeight: 600, marginBottom: 3 }}>
                    {hoveredLink.sourceNode.label} → {hoveredLink.targetNode.label}
                  </div>
                  <div className="dsh-iui-num">
                    流量：<strong>{hoveredLink.value.toLocaleString('zh-CN')}</strong>
                    {' '}({((hoveredLink.value / layout.totalFlow) * 100).toFixed(1)}%)
                  </div>
                </>
              ) : hoveredNode ? (
                <>
                  <div style={{ fontWeight: 600, marginBottom: 3 }}>{hoveredNode.label}</div>
                  <div className="dsh-iui-num">
                    总量：<strong>{hoveredNode.value.toLocaleString('zh-CN')}</strong>
                    {' '}({((hoveredNode.value / layout.totalFlow) * 100).toFixed(1)}%)
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const SankeyChart = defineComponent({
  name: 'SankeyChart',
  category: 'chart',
  description:
    'Pure SVG multi-stage flow / attribution Sankey diagram with automatic stage layout, Bezier ribbons, hover highlight + tooltip, and click selection.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    nodes: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          stage: z.number().optional(),
          color: z.string().optional(),
        }),
      )
      .min(2),
    links: z
      .array(
        z.object({
          source: z.string(),
          target: z.string(),
          value: z.number().nonnegative(),
        }),
      )
      .min(1),
    height: z.coerce
      .number()
      .optional()
      .default(260)
      .transform((v) => Math.max(180, Math.min(560, Math.round(v)))),
    onSelect: z.function().args(z.record(z.any())).returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <SankeyChartView
        title={props.title}
        subtitle={props.subtitle}
        nodes={props.nodes}
        links={props.links}
        height={props.height}
        onSelect={props.onSelect}
      />
    )
  },
})

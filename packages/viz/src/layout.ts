/**
 * Pure TypeScript layout algorithms for layered directed graphs (DAG + cycle fallback)
 * and cumulative waterfall charts. Zero external runtime dependencies.
 */

export interface GraphNodeInput {
  id: string
  width?: number
  height?: number
  /** Optional explicit zero-indexed layer hint. */
  layer?: number
}

export interface GraphEdgeInput {
  id?: string
  source: string
  target: string
}

export interface LayeredGraphOptions {
  /** Layout direction: 'LR' (default, ideal for DebtCollateralGraph) or 'TB'. */
  direction?: 'LR' | 'TB'
  nodeWidth?: number
  nodeHeight?: number
  layerGap?: number
  nodeGap?: number
  padding?: number
}

export interface PositionedGraphNode<TNode extends GraphNodeInput = GraphNodeInput> {
  id: string
  data: TNode
  layer: number
  order: number
  x: number
  y: number
  width: number
  height: number
  cx: number
  cy: number
}

export interface PositionedGraphEdge<TEdge extends GraphEdgeInput = GraphEdgeInput> {
  id: string
  source: string
  target: string
  data: TEdge
  path: string
  labelX: number
  labelY: number
  isBackEdge: boolean
}

export interface LayeredGraphResult<
  TNode extends GraphNodeInput = GraphNodeInput,
  TEdge extends GraphEdgeInput = GraphEdgeInput,
> {
  nodes: PositionedGraphNode<TNode>[]
  edges: PositionedGraphEdge<TEdge>[]
  layerCount: number
  width: number
  height: number
  hasCycle: boolean
}

/**
 * Computes a deterministic layered DAG layout using Kahn topological sorting.
 * Falls back cleanly when cycles are present by breaking the remaining node with
 * minimum `(remainingInDegree, originalIndex)` and flagging `hasCycle: true`.
 */
export function computeLayeredGraph<
  TNode extends GraphNodeInput = GraphNodeInput,
  TEdge extends GraphEdgeInput = GraphEdgeInput,
>(
  nodes: readonly TNode[],
  edges: readonly TEdge[],
  opts: LayeredGraphOptions = {},
): LayeredGraphResult<TNode, TEdge> {
  const {
    direction = 'LR',
    nodeWidth = 148,
    nodeHeight = 56,
    layerGap = 64,
    nodeGap = 24,
    padding = 24,
  } = opts

  if (nodes.length === 0) {
    return {
      nodes: [],
      edges: [],
      layerCount: 0,
      width: padding * 2,
      height: padding * 2,
      hasCycle: false,
    }
  }

  // Deduplicate nodes while preserving input order
  const uniqueNodes: TNode[] = []
  const nodeMap = new Map<string, TNode>()
  const indexMap = new Map<string, number>()

  for (const node of nodes) {
    if (!nodeMap.has(node.id)) {
      indexMap.set(node.id, uniqueNodes.length)
      nodeMap.set(node.id, node)
      uniqueNodes.push(node)
    }
  }

  const validEdges = edges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target))

  // Build adjacency and in-degree maps
  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, string[]>()
  const inDegree = new Map<string, number>()

  for (const node of uniqueNodes) {
    outgoing.set(node.id, [])
    incoming.set(node.id, [])
    inDegree.set(node.id, 0)
  }

  for (const edge of validEdges) {
    if (edge.source === edge.target) {
      // Self-loop counts as a cycle without distorting in-degree layering
      continue
    }
    outgoing.get(edge.source)!.push(edge.target)
    incoming.get(edge.target)!.push(edge.source)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
  }

  const hasSelfLoop = validEdges.some((e) => e.source === e.target)
  const layerAssign = new Map<string, number>()
  const visited = new Set<string>()
  const queue: string[] = []

  for (const node of uniqueNodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id)
      layerAssign.set(node.id, node.layer ?? 0)
    }
  }

  let hasCycle = hasSelfLoop

  const drainQueue = () => {
    while (queue.length > 0) {
      const current = queue.shift()!
      if (visited.has(current)) continue
      visited.add(current)

      const curLayer = layerAssign.get(current) ?? 0
      const neighbors = outgoing.get(current) ?? []
      for (const next of neighbors) {
        if (visited.has(next)) continue
        const nextNode = nodeMap.get(next)!
        const candidateLayer = nextNode.layer !== undefined ? nextNode.layer : curLayer + 1
        const existing = layerAssign.get(next)
        if (existing === undefined || candidateLayer > existing) {
          layerAssign.set(next, candidateLayer)
        }
        const rem = (inDegree.get(next) ?? 1) - 1
        inDegree.set(next, rem)
        if (rem <= 0) {
          queue.push(next)
        }
      }
    }
  }

  drainQueue()

  // Deterministic cycle fallback: break unvisited nodes one by one until all placed
  while (visited.size < uniqueNodes.length) {
    hasCycle = true
    let pick: TNode | null = null
    let bestIn = Infinity
    let bestIdx = Infinity

    for (const node of uniqueNodes) {
      if (visited.has(node.id)) continue
      const deg = inDegree.get(node.id) ?? 0
      const idx = indexMap.get(node.id) ?? 0
      if (deg < bestIn || (deg === bestIn && idx < bestIdx)) {
        bestIn = deg
        bestIdx = idx
        pick = node
      }
    }

    if (!pick) break

    let fallbackLayer = 0
    if (pick.layer !== undefined) {
      fallbackLayer = pick.layer
    } else {
      const preds = incoming.get(pick.id) ?? []
      for (const pred of preds) {
        if (visited.has(pred)) {
          fallbackLayer = Math.max(fallbackLayer, (layerAssign.get(pred) ?? 0) + 1)
        }
      }
    }

    layerAssign.set(pick.id, fallbackLayer)
    queue.push(pick.id)
    drainQueue()
  }

  // Normalize layers to contiguous 0..layerCount-1
  const distinctLayers = Array.from(new Set(layerAssign.values())).sort((a, b) => a - b)
  const layerRemap = new Map<number, number>()
  distinctLayers.forEach((raw, idx) => layerRemap.set(raw, idx))

  const groups: TNode[][] = Array.from({ length: distinctLayers.length }, () => [])
  for (const node of uniqueNodes) {
    const normalizedLayer = layerRemap.get(layerAssign.get(node.id) ?? 0) ?? 0
    groups[normalizedLayer].push(node)
  }

  const isLR = direction === 'LR'
  const layerSizes = groups.map((group) => {
    let maxPrimary = 0
    let sumCross = 0
    group.forEach((n, idx) => {
      const w = n.width ?? nodeWidth
      const h = n.height ?? nodeHeight
      maxPrimary = Math.max(maxPrimary, isLR ? w : h)
      sumCross += isLR ? h : w
      if (idx > 0) sumCross += nodeGap
    })
    return { maxPrimary, sumCross }
  })

  const maxCross = Math.max(0, ...layerSizes.map((s) => s.sumCross))
  const totalPrimary =
    layerSizes.reduce((acc, s) => acc + s.maxPrimary, 0) +
    Math.max(0, layerSizes.length - 1) * layerGap

  const positionedNodes: PositionedGraphNode<TNode>[] = []
  const posMap = new Map<string, PositionedGraphNode<TNode>>()

  let primaryCursor = padding
  groups.forEach((group, layerIdx) => {
    const { maxPrimary, sumCross } = layerSizes[layerIdx]
    let crossCursor = padding + (maxCross - sumCross) / 2

    group.forEach((node, orderIdx) => {
      const w = node.width ?? nodeWidth
      const h = node.height ?? nodeHeight
      const x = isLR ? primaryCursor + (maxPrimary - w) / 2 : crossCursor
      const y = isLR ? crossCursor : primaryCursor + (maxPrimary - h) / 2

      const placed: PositionedGraphNode<TNode> = {
        id: node.id,
        data: node,
        layer: layerIdx,
        order: orderIdx,
        x,
        y,
        width: w,
        height: h,
        cx: x + w / 2,
        cy: y + h / 2,
      }

      positionedNodes.push(placed)
      posMap.set(node.id, placed)
      crossCursor += (isLR ? h : w) + nodeGap
    })

    primaryCursor += maxPrimary + layerGap
  })

  const positionedEdges: PositionedGraphEdge<TEdge>[] = validEdges.map((edge, idx) => {
    const src = posMap.get(edge.source)!
    const tgt = posMap.get(edge.target)!
    const isSelf = src.id === tgt.id
    const isBackEdge = isSelf || src.layer >= tgt.layer

    let path: string
    let labelX: number
    let labelY: number

    if (isSelf) {
      const sx = src.x + src.width
      const sy = src.cy - 8
      const ex = src.x + src.width
      const ey = src.cy + 8
      const loopW = 36
      path = `M ${sx} ${sy} C ${sx + loopW} ${sy - 26}, ${ex + loopW} ${ey + 26}, ${ex} ${ey}`
      labelX = sx + loopW * 0.78
      labelY = src.cy
    } else if (isLR) {
      if (!isBackEdge) {
        const sx = src.x + src.width
        const sy = src.cy
        const ex = tgt.x
        const ey = tgt.cy
        const ctrl = Math.max(24, (ex - sx) * 0.5)
        path = `M ${sx} ${sy} C ${sx + ctrl} ${sy}, ${ex - ctrl} ${ey}, ${ex} ${ey}`
        labelX = (sx + ex) / 2
        labelY = (sy + ey) / 2
      } else {
        // Arc neatly above back/same-layer edges
        const sx = src.cx
        const sy = src.y
        const ex = tgt.cx
        const ey = tgt.y
        const arch = Math.min(sy, ey) - Math.max(28, layerGap * 0.65)
        path = `M ${sx} ${sy} C ${sx} ${arch}, ${ex} ${arch}, ${ex} ${ey}`
        labelX = (sx + ex) / 2
        labelY = (sy + ey) / 8 + (3 * arch) / 4
      }
    } else if (!isBackEdge) {
      const sx = src.cx
      const sy = src.y + src.height
      const ex = tgt.cx
      const ey = tgt.y
      const ctrl = Math.max(24, (ey - sy) * 0.5)
      path = `M ${sx} ${sy} C ${sx} ${sy + ctrl}, ${ex} ${ey - ctrl}, ${ex} ${ey}`
      labelX = (sx + ex) / 2
      labelY = (sy + ey) / 2
    } else {
      // Arc neatly to the right for back/same-layer TB edges
      const sx = src.x + src.width
      const sy = src.cy
      const ex = tgt.x + tgt.width
      const ey = tgt.cy
      const arch = Math.max(sx, ex) + Math.max(28, layerGap * 0.65)
      path = `M ${sx} ${sy} C ${arch} ${sy}, ${arch} ${ey}, ${ex} ${ey}`
      labelX = (sx + ex) / 8 + (3 * arch) / 4
      labelY = (sy + ey) / 2
    }

    return {
      id: edge.id ?? `${edge.source}->${edge.target}#${idx}`,
      source: edge.source,
      target: edge.target,
      data: edge,
      path,
      labelX,
      labelY,
      isBackEdge,
    }
  })

  return {
    nodes: positionedNodes,
    edges: positionedEdges,
    layerCount: groups.length,
    width: (isLR ? totalPrimary : maxCross) + padding * 2,
    height: (isLR ? maxCross : totalPrimary) + padding * 2,
    hasCycle,
  }
}

export type WaterfallStepKind = 'start' | 'delta' | 'subtotal' | 'total'

export interface WaterfallStepInput {
  id?: string
  label: string
  /** Numeric value. Optional when `kind` is `'subtotal'` or `'total'` (defaults to running cumulative). */
  value?: number
  kind?: WaterfallStepKind
  category?: string
  note?: string
}

export interface WaterfallStep {
  index: number
  id: string
  label: string
  value: number
  kind: WaterfallStepKind
  /** Cumulative baseline before applying this step (or `0` for start/subtotal/total). */
  start: number
  /** Cumulative value after this step. */
  end: number
  /** Upper bound `Math.max(start, end)` in data units. */
  top: number
  /** Lower bound `Math.min(start, end)` in data units. */
  bottom: number
  /** Absolute bar span `Math.abs(end - start)`. */
  height: number
  isTotal: boolean
  isPositive: boolean
  cumulative: number
  category?: string
  note?: string
}

export interface WaterfallResult {
  steps: WaterfallStep[]
  min: number
  max: number
  finalTotal: number
}

/**
 * Computes cumulative waterfall step coordinates for recovery/deduction and variance bridges.
 */
export function computeWaterfallSteps(items: readonly WaterfallStepInput[]): WaterfallResult {
  if (items.length === 0) {
    return { steps: [], min: 0, max: 0, finalTotal: 0 }
  }

  let running = 0
  let min = 0
  let max = 0

  const steps: WaterfallStep[] = items.map((item, index) => {
    const kind: WaterfallStepKind = item.kind ?? 'delta'
    const isTotal = kind === 'start' || kind === 'subtotal' || kind === 'total'

    let start: number
    let end: number
    let value: number

    if (kind === 'start') {
      value = Number.isFinite(item.value) ? (item.value as number) : 0
      start = 0
      end = value
      running = value
    } else if (kind === 'subtotal' || kind === 'total') {
      value = Number.isFinite(item.value) ? (item.value as number) : running
      start = 0
      end = value
      running = value
    } else {
      value = Number.isFinite(item.value) ? (item.value as number) : 0
      start = running
      end = running + value
      running = end
    }

    const bottom = Math.min(start, end)
    const top = Math.max(start, end)
    min = Math.min(min, bottom)
    max = Math.max(max, top)

    return {
      index,
      id: item.id ?? `wf-${index}`,
      label: item.label,
      value,
      kind,
      start,
      end,
      top,
      bottom,
      height: Math.abs(end - start),
      isTotal,
      isPositive: value >= 0,
      cumulative: running,
      category: item.category,
      note: item.note,
    }
  })

  return {
    steps,
    min,
    max,
    finalTotal: running,
  }
}

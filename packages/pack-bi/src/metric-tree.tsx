import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatMetricValue, metricFormatSchema, type MetricFormat } from './utils.js'

export interface MetricTreeNode {
  id: string
  label: string
  value: number | string
  format?: MetricFormat
  delta?: string
  trend?: 'up' | 'down' | 'flat'
  operator?: '×' | '+' | '÷' | '='
  share?: number | string
  children?: MetricTreeNode[]
}

const metricTreeNodeSchema: z.ZodType<MetricTreeNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    label: z.string(),
    value: z.union([z.number(), z.string()]),
    format: metricFormatSchema.optional(),
    delta: z.string().optional(),
    trend: z.enum(['up', 'down', 'flat']).optional(),
    operator: z.enum(['×', '+', '÷', '=']).optional(),
    share: z.union([z.number(), z.string()]).optional(),
    children: z.array(metricTreeNodeSchema).optional(),
  }),
)

function collectIdsAboveDepth(node: MetricTreeNode, depth: number, maxDepth: number, acc: Set<string>) {
  if (depth < maxDepth && node.children && node.children.length > 0) {
    acc.add(node.id)
    for (const child of node.children) {
      collectIdsAboveDepth(child, depth + 1, maxDepth, acc)
    }
  }
}

function MetricTreeNodeView(props: {
  node: MetricTreeNode
  depth: number
  expandedIds: Set<string>
  onToggle: (id: string) => void
  onDrilldown: (node: MetricTreeNode) => void
  isFirstChild?: boolean
}) {
  const { node, depth, expandedIds, onToggle, onDrilldown, isFirstChild } = props
  const hasChildren = Boolean(node.children && node.children.length > 0)
  const isExpanded = expandedIds.has(node.id)
  const tone = node.trend === 'up' ? 'positive' : node.trend === 'down' ? 'danger' : 'neutral'
  const arrow = node.trend === 'up' ? '↑ ' : node.trend === 'down' ? '↓ ' : ''
  const shareLabel =
    node.share === undefined
      ? null
      : typeof node.share === 'number'
        ? `${node.share.toFixed(1)}%`
        : node.share

  return (
    <div className="dsh-iui-mtree-branch" data-depth={depth}>
      {depth > 0 && !isFirstChild && node.operator && (
        <span className="dsh-iui-mtree-op" aria-label={`operator ${node.operator}`}>
          {node.operator}
        </span>
      )}
      <div className={`dsh-iui-mtree-node dsh-iui-mtree-node--${tone}`}>
        <div className="dsh-iui-mtree-node-top">
          <div className="dsh-iui-mtree-label-wrap">
            {hasChildren && (
              <button
                type="button"
                className="dsh-iui-mtree-toggle"
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? '折叠' : '展开'} ${node.label}`}
                onClick={() => onToggle(node.id)}
              >
                {isExpanded ? '▾' : '▸'}
              </button>
            )}
            <span className="dsh-iui-mtree-label">{node.label}</span>
          </div>
          {node.delta && (
            <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
              {arrow}{node.delta}
            </span>
          )}
        </div>

        <div className="dsh-iui-mtree-node-mid">
          <span className="dsh-iui-mtree-value dsh-iui-num">
            {formatMetricValue(node.value, node.format)}
          </span>
          {shareLabel && <span className="dsh-iui-mtree-share dsh-iui-num">占比 {shareLabel}</span>}
        </div>

        <div className="dsh-iui-mtree-node-actions">
          {depth === 0 && node.operator && (
            <span className="dsh-iui-mtree-root-op">{node.operator}</span>
          )}
          <button
            type="button"
            className="dsh-iui-mtree-drill"
            onClick={() => onDrilldown(node)}
          >
            下钻
          </button>
        </div>
      </div>

      {hasChildren && isExpanded && (
        <div className="dsh-iui-mtree-children">
          {node.children!.map((child, idx) => (
            <MetricTreeNodeView
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedIds={expandedIds}
              onToggle={onToggle}
              onDrilldown={onDrilldown}
              isFirstChild={idx === 0}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function MetricTreeView(props: {
  title?: string
  subtitle?: string
  root: MetricTreeNode
  defaultExpandedDepth: number
  onDrilldown: (node: MetricTreeNode) => void
}) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>()
    collectIdsAboveDepth(props.root, 0, props.defaultExpandedDepth, initial)
    return initial
  })

  const toggleNode = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="dsh-iui-chart-card dsh-iui-mtree-card">
      {(props.title || props.subtitle) && (
        <div className="dsh-iui-chart-header">
          <div>
            {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
          </div>
        </div>
      )}
      <div className="dsh-iui-mtree-scroll">
        <MetricTreeNodeView
          node={props.root}
          depth={0}
          expandedIds={expandedIds}
          onToggle={toggleNode}
          onDrilldown={props.onDrilldown}
        />
      </div>
    </div>
  )
}

export const MetricTree = defineComponent({
  name: 'MetricTree',
  category: 'domain',
  description:
    'Hierarchical KPI driver / DuPont decomposition tree with expand/collapse nodes, operator badges (×/+/÷/=), red/green variance emphasis, and per-node drilldown emitting `bi.drilldown`.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    root: metricTreeNodeSchema,
    defaultExpandedDepth: z.coerce.number().int().min(0).max(6).optional().default(2),
  }),
  render(props, ctx) {
    return (
      <MetricTreeView
        title={props.title}
        subtitle={props.subtitle}
        root={props.root}
        defaultExpandedDepth={props.defaultExpandedDepth}
        onDrilldown={(node) => {
          const valText = formatMetricValue(node.value, node.format)
          ctx.emitAction('bi.drilldown', {
            nodeId: node.id,
            label: node.label,
            value: node.value,
            delta: node.delta,
            prompt: `请对指标树节点「${node.label}」（当前值 ${valText}${node.delta ? `，变化 ${node.delta}` : ''}）做进一步归因与下钻分析。`,
          })
        }}
      />
    )
  },
})

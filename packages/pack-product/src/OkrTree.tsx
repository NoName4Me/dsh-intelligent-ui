import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatPercent } from '@dsh-iui/viz'

interface OkrNode {
  id: string
  type: 'objective' | 'kr'
  title: string
  owner?: string
  progress: number
  weight?: number
  confidence?: 'high' | 'medium' | 'low'
  current?: string
  target?: string
  children?: OkrNode[]
}

const okrNodeSchema: z.ZodType<OkrNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    type: z.enum(['objective', 'kr']),
    title: z.string(),
    owner: z.string().optional(),
    progress: z.coerce.number().min(0).max(100),
    weight: z.coerce.number().optional(),
    confidence: z.enum(['high', 'medium', 'low']).optional(),
    current: z.string().optional(),
    target: z.string().optional(),
    children: z.array(okrNodeSchema).optional(),
  }),
)

type RiskFilter = 'all' | 'high' | 'at_risk' | 'low'

const CONF_LABEL: Record<'high' | 'medium' | 'low', string> = {
  high: '高信心',
  medium: '中信心',
  low: '低信心',
}

const CONF_BADGE: Record<'high' | 'medium' | 'low', string> = {
  high: 'positive',
  medium: 'warning',
  low: 'danger',
}

function collectParentIds(nodes: OkrNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.children && n.children.length > 0) {
      out.push(n.id)
      collectParentIds(n.children, out)
    }
  }
  return out
}

function deriveConfidence(node: OkrNode): 'high' | 'medium' | 'low' {
  if (node.confidence) return node.confidence
  if (node.progress >= 70) return 'high'
  if (node.progress >= 40) return 'medium'
  return 'low'
}

function matchesRiskFilter(node: OkrNode, filter: RiskFilter): boolean {
  if (filter === 'all') return true
  const conf = deriveConfidence(node)
  if (filter === 'high') return conf === 'high'
  if (filter === 'low') return conf === 'low'
  return conf === 'medium' || conf === 'low'
}

function filterTree(nodes: OkrNode[], filter: RiskFilter): OkrNode[] {
  if (filter === 'all') return nodes
  const result: OkrNode[] = []
  for (const node of nodes) {
    const filteredChildren = node.children ? filterTree(node.children, filter) : []
    if (matchesRiskFilter(node, filter) || filteredChildren.length > 0) {
      result.push({
        ...node,
        children: filteredChildren.length > 0 ? filteredChildren : undefined,
      })
    }
  }
  return result
}

function countStats(nodes: OkrNode[]): { total: number; high: number; medium: number; low: number } {
  const stats = { total: 0, high: 0, medium: 0, low: 0 }
  const walk = (list: OkrNode[]) => {
    for (const n of list) {
      stats.total += 1
      stats[deriveConfidence(n)] += 1
      if (n.children?.length) walk(n.children)
    }
  }
  walk(nodes)
  return stats
}

function OkrTreeView(props: { title?: string; cycle?: string; nodes: OkrNode[] }) {
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())

  const parentIds = useMemo(() => collectParentIds(props.nodes), [props.nodes])
  const stats = useMemo(() => countStats(props.nodes), [props.nodes])
  const visibleNodes = useMemo(
    () => filterTree(props.nodes, riskFilter),
    [props.nodes, riskFilter],
  )

  const toggleNode = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const renderNode = (node: OkrNode, depth: number) => {
    const hasChildren = Boolean(node.children && node.children.length > 0)
    const isCollapsed = collapsed.has(node.id)
    const conf = deriveConfidence(node)
    const pct = Math.max(0, Math.min(100, node.progress))

    return (
      <div
        key={node.id}
        className={`dsh-iui-prd-okr-node dsh-iui-prd-okr-node--${node.type}`}
        data-node-id={node.id}
        data-confidence={conf}
      >
        <div
          className="dsh-iui-prd-okr-row"
          style={{ paddingLeft: `${depth * 18 + 10}px` }}
        >
          <div className="dsh-iui-prd-okr-main">
            <div className="dsh-iui-prd-okr-title-line">
              {hasChildren ? (
                <button
                  type="button"
                  className="dsh-iui-prd-okr-toggle"
                  aria-expanded={!isCollapsed}
                  aria-label={`${isCollapsed ? '展开' : '折叠'} ${node.title}`}
                  onClick={() => toggleNode(node.id)}
                >
                  {isCollapsed ? '▸' : '▾'}
                </button>
              ) : (
                <span className="dsh-iui-prd-okr-spacer" aria-hidden="true" />
              )}
              <span
                className={`dsh-iui-prd-okr-kind dsh-iui-prd-okr-kind--${node.type}`}
              >
                {node.type === 'objective' ? 'O' : 'KR'}
              </span>
              <span className="dsh-iui-prd-okr-title">{node.title}</span>
            </div>

            <div className="dsh-iui-prd-okr-meta">
              {node.owner && <span>负责人：{node.owner}</span>}
              {(node.current || node.target) && (
                <span className="dsh-iui-prd-num">
                  {node.current ?? '—'} / {node.target ?? '—'}
                </span>
              )}
              {node.weight !== undefined && (
                <span className="dsh-iui-prd-num">权重 {node.weight}%</span>
              )}
            </div>
          </div>

          <div className="dsh-iui-prd-okr-side">
            <span className={`dsh-iui-badge dsh-iui-badge--${CONF_BADGE[conf]}`}>
              <span className={`dsh-iui-prd-conf-dot dsh-iui-prd-conf-dot--${conf}`} aria-hidden="true" />
              {CONF_LABEL[conf]}
            </span>
            <div className="dsh-iui-prd-okr-progress">
              <div
                className="dsh-iui-prd-okr-track"
                role="progressbar"
                aria-valuenow={Math.round(pct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${node.title} 进度`}
              >
                <div
                  className={`dsh-iui-prd-okr-fill dsh-iui-prd-okr-fill--${conf}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="dsh-iui-prd-num dsh-iui-prd-okr-pct">
                {formatPercent(pct, 0)}
              </span>
            </div>
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div className="dsh-iui-prd-okr-children">
            {node.children!.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="dsh-iui-prd-card" data-component="OkrTree">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="dsh-iui-prd-title">{props.title ?? 'OKR 目标对齐树'}</span>
            {props.cycle && (
              <span className="dsh-iui-badge dsh-iui-badge--neutral dsh-iui-prd-num">
                {props.cycle}
              </span>
            )}
          </div>
          <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
            共 {stats.total} 项 · 高 {stats.high} / 中 {stats.medium} / 低 {stats.low}
          </div>
        </div>

        <div className="dsh-iui-prd-actions">
          <div className="dsh-iui-prd-segmented" role="group" aria-label="按风险筛选">
            {(
              [
                ['all', '全部'],
                ['at_risk', '有风险'],
                ['low', '低信心'],
                ['high', '高信心'],
              ] as Array<[RiskFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`dsh-iui-prd-seg-btn${riskFilter === key ? ' is-active' : ''}`}
                aria-pressed={riskFilter === key}
                onClick={() => setRiskFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {parentIds.length > 0 && (
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
              onClick={() =>
                setCollapsed((prev) =>
                  prev.size >= parentIds.length ? new Set() : new Set(parentIds),
                )
              }
            >
              {collapsed.size >= parentIds.length ? '全部展开' : '全部折叠'}
            </button>
          )}
        </div>
      </div>

      {visibleNodes.length === 0 ? (
        <div className="dsh-iui-prd-empty">当前风险筛选下无匹配目标或 KR</div>
      ) : (
        <div className="dsh-iui-prd-okr-tree">
          {visibleNodes.map((node) => renderNode(node, 0))}
        </div>
      )}
    </div>
  )
}

export const OkrTree = defineComponent({
  name: 'OkrTree',
  category: 'domain',
  description:
    'Hierarchical OKR alignment tree with expand/collapse controls, progress bars, high/medium/low confidence traffic lights, and risk filtering.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    cycle: z.string().optional(),
    nodes: z.array(okrNodeSchema).min(1),
  }),
  render(props) {
    return <OkrTreeView title={props.title} cycle={props.cycle} nodes={props.nodes} />
  },
})

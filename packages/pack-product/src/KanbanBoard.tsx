import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const columnSchema = z.object({
  id: z.string(),
  label: z.string(),
  wipLimit: z.coerce.number().int().positive().optional(),
})

const cardSchema = z.object({
  id: z.string(),
  title: z.string(),
  columnId: z.string(),
  priority: z.enum(['p0', 'p1', 'p2', 'p3']).optional(),
  assignee: z.string().optional(),
  tags: z.array(z.string()).optional(),
  estimate: z.string().optional(),
})

type KanbanColumn = z.infer<typeof columnSchema>
type KanbanCard = z.infer<typeof cardSchema>

const PRIORITY_BADGE: Record<NonNullable<KanbanCard['priority']>, string> = {
  p0: 'danger',
  p1: 'warning',
  p2: 'info',
  p3: 'neutral',
}

function KanbanBoardView(props: {
  title?: string
  columns: KanbanColumn[]
  cards: KanbanCard[]
  onUpdateStatus: (card: KanbanCard, fromColumnId: string, toColumnId: string) => void
}) {
  const [columnOverrides, setColumnOverrides] = useState<Record<string, string>>({})
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all')
  const [priorityFilter, setPriorityFilter] = useState<string>('all')
  const [lastMoved, setLastMoved] = useState<string | null>(null)

  const assignees = useMemo(() => {
    const set = new Set<string>()
    for (const c of props.cards) {
      if (c.assignee) set.add(c.assignee)
    }
    return Array.from(set)
  }, [props.cards])

  const priorities = useMemo(() => {
    const order = ['p0', 'p1', 'p2', 'p3']
    const set = new Set<string>()
    for (const c of props.cards) {
      if (c.priority) set.add(c.priority)
    }
    return order.filter((p) => set.has(p))
  }, [props.cards])

  const effectiveCards = useMemo(
    () =>
      props.cards.map((card) => ({
        ...card,
        currentColumnId: columnOverrides[card.id] ?? card.columnId,
      })),
    [props.cards, columnOverrides],
  )

  const filteredCards = useMemo(() => {
    return effectiveCards.filter((c) => {
      if (assigneeFilter !== 'all' && c.assignee !== assigneeFilter) return false
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false
      return true
    })
  }, [effectiveCards, assigneeFilter, priorityFilter])

  const columnCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const col of props.columns) counts[col.id] = 0
    for (const card of effectiveCards) {
      counts[card.currentColumnId] = (counts[card.currentColumnId] ?? 0) + 1
    }
    return counts
  }, [props.columns, effectiveCards])

  const wipBreachedCols = props.columns.filter(
    (col) => col.wipLimit !== undefined && (columnCounts[col.id] ?? 0) > col.wipLimit,
  )

  const handleMove = (card: KanbanCard & { currentColumnId: string }, toColumnId: string) => {
    if (toColumnId === card.currentColumnId) return
    const fromId = card.currentColumnId
    setColumnOverrides((prev) => ({ ...prev, [card.id]: toColumnId }))
    const toLabel = props.columns.find((c) => c.id === toColumnId)?.label ?? toColumnId
    setLastMoved(`${card.title} → ${toLabel}`)
    props.onUpdateStatus(card, fromId, toColumnId)
  }

  return (
    <div className="dsh-iui-prd-card" data-component="KanbanBoard">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div className="dsh-iui-prd-title">{props.title ?? '迭代看板'}</div>
          <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
            {filteredCards.length} / {effectiveCards.length} 张卡片
            {lastMoved ? ` · 已发起变更：${lastMoved}` : ''}
          </div>
        </div>

        {(assignees.length > 0 || priorities.length > 0) && (
          <div className="dsh-iui-prd-filters">
            {assignees.length > 0 && (
              <select
                className="dsh-iui-prd-select"
                aria-label="按负责人筛选"
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
              >
                <option value="all">全部负责人</option>
                {assignees.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {priorities.length > 0 && (
              <select
                className="dsh-iui-prd-select"
                aria-label="按优先级筛选"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">全部优先级</option>
                {priorities.map((p) => (
                  <option key={p} value={p}>
                    {p.toUpperCase()}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {wipBreachedCols.length > 0 && (
        <div className="dsh-iui-prd-alert dsh-iui-prd-alert--danger" role="alert">
          WIP 超限警示：
          {wipBreachedCols
            .map((col) => `${col.label} (${columnCounts[col.id]}/${col.wipLimit})`)
            .join('、')}
        </div>
      )}

      <div className="dsh-iui-prd-kanban-grid">
        {props.columns.map((col) => {
          const totalInCol = columnCounts[col.id] ?? 0
          const isOverWip = col.wipLimit !== undefined && totalInCol > col.wipLimit
          const colCards = filteredCards.filter((c) => c.currentColumnId === col.id)

          return (
            <section
              key={col.id}
              className={`dsh-iui-prd-kanban-col${isOverWip ? ' is-wip-exceeded' : ''}`}
              aria-label={col.label}
              data-column-id={col.id}
              data-wip-exceeded={isOverWip ? 'true' : 'false'}
            >
              <header className="dsh-iui-prd-kanban-col-head">
                <span className="dsh-iui-prd-kanban-col-title">{col.label}</span>
                <span
                  className={`dsh-iui-badge dsh-iui-prd-num ${
                    isOverWip ? 'dsh-iui-badge--danger' : 'dsh-iui-badge--neutral'
                  }`}
                >
                  {col.wipLimit !== undefined ? `${totalInCol}/${col.wipLimit}` : totalInCol}
                </span>
              </header>

              <div className="dsh-iui-prd-kanban-list">
                {colCards.length === 0 ? (
                  <div className="dsh-iui-prd-kanban-empty">暂无卡片</div>
                ) : (
                  colCards.map((card) => (
                    <article
                      key={card.id}
                      className="dsh-iui-prd-kanban-card"
                      data-card-id={card.id}
                    >
                      <div className="dsh-iui-prd-kanban-card-top">
                        {card.priority && (
                          <span
                            className={`dsh-iui-badge dsh-iui-badge--${PRIORITY_BADGE[card.priority]}`}
                          >
                            {card.priority.toUpperCase()}
                          </span>
                        )}
                        {card.estimate && (
                          <span className="dsh-iui-prd-num dsh-iui-prd-kanban-est">
                            {card.estimate}
                          </span>
                        )}
                      </div>
                      <div className="dsh-iui-prd-kanban-card-title">{card.title}</div>
                      {card.tags && card.tags.length > 0 && (
                        <div className="dsh-iui-prd-tags">
                          {card.tags.map((tag) => (
                            <span key={tag} className="dsh-iui-prd-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="dsh-iui-prd-kanban-card-foot">
                        <span className="dsh-iui-prd-kanban-owner">
                          {card.assignee ?? '未分配'}
                        </span>
                        <select
                          className="dsh-iui-prd-select dsh-iui-prd-select--xs"
                          aria-label={`切换 ${card.title} 状态`}
                          value={card.currentColumnId}
                          onChange={(e) => handleMove(card, e.target.value)}
                        >
                          {props.columns.map((targetCol) => (
                            <option key={targetCol.id} value={targetCol.id}>
                              {targetCol.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export const KanbanBoard = defineComponent({
  name: 'KanbanBoard',
  category: 'domain',
  description:
    'Lightweight agile Kanban board with WIP limit overflow warnings, assignee/priority filters, and accessible column status switcher emitting product.update_status.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    columns: z.array(columnSchema).min(1),
    cards: z.array(cardSchema),
  }),
  render(props, ctx) {
    return (
      <KanbanBoardView
        title={props.title}
        columns={props.columns}
        cards={props.cards}
        onUpdateStatus={(card, fromColumnId, toColumnId) => {
          ctx.emitAction(
            'product.update_status',
            {
              boardTitle: props.title,
              cardId: card.id,
              cardTitle: card.title,
              fromColumnId,
              toColumnId,
              assignee: card.assignee,
              priority: card.priority,
            },
            'KanbanBoard',
          )
        }}
      />
    )
  },
})

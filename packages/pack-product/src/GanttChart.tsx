import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { BrushRange, ReferenceLine, createLinearScale, formatPercent, VIZ_PALETTE } from '@dsh-iui/viz'
import {
  DAY_MS,
  buildTimelineTicks,
  formatDateLabel,
  parseIsoDateMs,
} from './utils.js'

const ganttTaskSchema = z.object({
  id: z.string(),
  label: z.string(),
  owner: z.string().optional(),
  group: z.string().optional(),
  start: z.string(),
  end: z.string(),
  progress: z.coerce.number().min(0).max(100).optional(),
  milestone: z.boolean().optional().default(false),
  dependsOn: z.array(z.string()).optional(),
  status: z.enum(['planned', 'active', 'at_risk', 'done']).optional(),
})

type GanttTask = z.infer<typeof ganttTaskSchema>
type ScaleMode = 'week' | 'month' | 'quarter'

const STATUS_LABEL: Record<NonNullable<GanttTask['status']>, string> = {
  planned: '未开始',
  active: '进行中',
  at_risk: '有风险',
  done: '已完成',
}

const STATUS_COLOR: Record<NonNullable<GanttTask['status']>, string> = {
  planned: VIZ_PALETTE[3],
  active: VIZ_PALETTE[0],
  at_risk: VIZ_PALETTE[2],
  done: VIZ_PALETTE[1],
}

const STATUS_BADGE: Record<NonNullable<GanttTask['status']>, string> = {
  planned: 'neutral',
  active: 'info',
  at_risk: 'warning',
  done: 'positive',
}

interface ParsedTask extends GanttTask {
  startMs: number
  endMs: number
  resolvedStatus: NonNullable<GanttTask['status']>
  groupKey: string
}

const LABEL_COL_W = 152
const TRACK_X = LABEL_COL_W + 8
const VIEW_W = 660
const TRACK_RIGHT = VIEW_W - 16
const HEADER_H = 30
const GROUP_ROW_H = 26
const TASK_ROW_H = 32

function GanttChartView(props: {
  title?: string
  today?: string
  tasks: GanttTask[]
  defaultScale: ScaleMode
  onSyncRoadmap: (task: GanttTask, scale: ScaleMode) => void
}) {
  const [scale, setScale] = useState<ScaleMode>(props.defaultScale)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [syncedId, setSyncedId] = useState<string | null>(null)

  const parsedTasks = useMemo<ParsedTask[]>(() => {
    return props.tasks
      .map((t) => {
        const startMs = parseIsoDateMs(t.start)
        const rawEndMs = parseIsoDateMs(t.end)
        if (!Number.isFinite(startMs) && !Number.isFinite(rawEndMs)) return null
        const s = Number.isFinite(startMs) ? startMs : rawEndMs
        const e = Number.isFinite(rawEndMs) ? Math.max(s, rawEndMs) : s
        const resolvedStatus: NonNullable<GanttTask['status']> =
          t.status ?? ((t.progress ?? 0) >= 100 ? 'done' : (t.progress ?? 0) > 0 ? 'active' : 'planned')
        return {
          ...t,
          startMs: s,
          endMs: e,
          resolvedStatus,
          groupKey: t.group?.trim() || '',
        }
      })
      .filter((t): t is ParsedTask => t !== null)
  }, [props.tasks])

  const todayMs = useMemo(() => {
    if (!props.today) return NaN
    return parseIsoDateMs(props.today)
  }, [props.today])

  const fullDomain = useMemo<[number, number]>(() => {
    if (parsedTasks.length === 0) {
      const now = Date.now()
      return [now, now + 14 * DAY_MS]
    }
    let min = Infinity
    let max = -Infinity
    for (const t of parsedTasks) {
      if (t.startMs < min) min = t.startMs
      if (t.endMs > max) max = t.endMs
    }
    if (Number.isFinite(todayMs)) {
      if (todayMs < min) min = todayMs
      if (todayMs > max) max = todayMs
    }
    const span = Math.max(7 * DAY_MS, max - min)
    const pad = Math.max(2 * DAY_MS, Math.round(span * 0.04))
    return [min - pad, max + pad]
  }, [parsedTasks, todayMs])

  const brushBuckets = useMemo(() => {
    const [d0, d1] = fullDomain
    const stepMs = scale === 'week' ? 7 * DAY_MS : scale === 'month' ? 30 * DAY_MS : 90 * DAY_MS
    const labels: string[] = []
    const starts: number[] = []
    let cursor = d0
    while (cursor < d1 && labels.length < 36) {
      starts.push(cursor)
      labels.push(formatDateLabel(cursor, scale))
      cursor += stepMs
    }
    if (labels.length === 0) {
      starts.push(d0)
      labels.push(formatDateLabel(d0, scale))
    }
    return { labels, starts, stepMs }
  }, [fullDomain, scale])

  const [brushRange, setBrushRange] = useState<[number, number] | null>(null)
  const effectiveRange: [number, number] = useMemo(() => {
    const maxIdx = Math.max(0, brushBuckets.labels.length - 1)
    if (!brushRange) return [0, maxIdx]
    const s = Math.max(0, Math.min(maxIdx, brushRange[0]))
    const e = Math.max(s, Math.min(maxIdx, brushRange[1]))
    return [s, e]
  }, [brushRange, brushBuckets.labels.length])

  const visibleDomain = useMemo<[number, number]>(() => {
    if (!brushRange || brushBuckets.starts.length < 2) return fullDomain
    const [s, e] = effectiveRange
    const startMs = brushBuckets.starts[s] ?? fullDomain[0]
    const endMs = Math.min(
      fullDomain[1],
      (brushBuckets.starts[e] ?? fullDomain[1]) + brushBuckets.stepMs,
    )
    return endMs > startMs ? [startMs, endMs] : fullDomain
  }, [brushRange, brushBuckets, effectiveRange, fullDomain])

  const xScale = useMemo(
    () => createLinearScale(visibleDomain, [TRACK_X, TRACK_RIGHT]),
    [visibleDomain],
  )

  const ticks = useMemo(
    () => buildTimelineTicks(visibleDomain[0], visibleDomain[1], scale),
    [visibleDomain, scale],
  )

  // Group tasks preserving declaration order
  const groups = useMemo(() => {
    const order: string[] = []
    const map = new Map<string, ParsedTask[]>()
    for (const t of parsedTasks) {
      if (!map.has(t.groupKey)) {
        map.set(t.groupKey, [])
        order.push(t.groupKey)
      }
      map.get(t.groupKey)!.push(t)
    }
    return order.map((key) => ({ key, tasks: map.get(key)! }))
  }, [parsedTasks])

  const hasGroups = groups.some((g) => g.key !== '')

  // Compute row Y positions
  const { rows, totalH, taskCoords } = useMemo(() => {
    type Row =
      | { kind: 'group'; key: string; label: string; count: number; y: number; collapsed: boolean }
      | { kind: 'task'; task: ParsedTask; y: number }

    const rowList: Row[] = []
    const coords = new Map<string, { x1: number; x2: number; yCenter: number; milestone: boolean }>()
    let y = HEADER_H

    for (const g of groups) {
      const collapsed = g.key !== '' && collapsedGroups.has(g.key)
      if (hasGroups && g.key !== '') {
        rowList.push({
          kind: 'group',
          key: g.key,
          label: g.key,
          count: g.tasks.length,
          y,
          collapsed,
        })
        y += GROUP_ROW_H
      }
      if (collapsed) continue
      for (const task of g.tasks) {
        rowList.push({ kind: 'task', task, y })
        const rawX1 = xScale(task.startMs)
        const rawX2 = xScale(task.endMs)
        const yCenter = y + TASK_ROW_H / 2
        if (task.milestone) {
          const cx = Math.max(TRACK_X, Math.min(TRACK_RIGHT, rawX1))
          coords.set(task.id, { x1: cx, x2: cx, yCenter, milestone: true })
        } else {
          const x1 = Math.max(TRACK_X, Math.min(TRACK_RIGHT - 4, rawX1))
          const x2 = Math.max(x1 + 8, Math.min(TRACK_RIGHT, rawX2))
          coords.set(task.id, { x1, x2, yCenter, milestone: false })
        }
        y += TASK_ROW_H
      }
    }

    return { rows: rowList, totalH: Math.max(HEADER_H + 40, y + 10), taskCoords: coords }
  }, [groups, hasGroups, collapsedGroups, xScale])

  const selectedTask = parsedTasks.find((t) => t.id === selectedId) ?? null

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleScaleChange = (next: ScaleMode) => {
    setScale(next)
    setBrushRange(null)
  }

  const handleSync = (task: ParsedTask) => {
    props.onSyncRoadmap(task, scale)
    setSyncedId(task.id)
  }

  const todayX = Number.isFinite(todayMs) ? xScale(todayMs) : NaN
  const showToday = Number.isFinite(todayX) && todayX >= TRACK_X && todayX <= TRACK_RIGHT

  const milestoneCount = parsedTasks.filter((t) => t.milestone).length
  const atRiskCount = parsedTasks.filter((t) => t.resolvedStatus === 'at_risk').length

  return (
    <div className="dsh-iui-prd-card" data-component="GanttChart">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          {props.title && <div className="dsh-iui-prd-title">{props.title}</div>}
          <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
            {parsedTasks.length} 项任务
            {milestoneCount > 0 ? ` · ${milestoneCount} 里程碑` : ''}
            {atRiskCount > 0 ? ` · ${atRiskCount} 风险` : ''}
          </div>
        </div>
        <div className="dsh-iui-prd-segmented" role="group" aria-label="时间刻度">
          {(['week', 'month', 'quarter'] as ScaleMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`dsh-iui-prd-seg-btn${scale === mode ? ' is-active' : ''}`}
              aria-pressed={scale === mode}
              onClick={() => handleScaleChange(mode)}
            >
              {mode === 'week' ? '周' : mode === 'month' ? '月' : '季'}
            </button>
          ))}
        </div>
      </div>

      {brushBuckets.labels.length >= 4 && (
        <BrushRange
          labels={brushBuckets.labels}
          start={effectiveRange[0]}
          end={effectiveRange[1]}
          minSpan={2}
          ariaLabel="甘特图时间区间"
          onChange={(s, e) => setBrushRange([s, e])}
        />
      )}

      <div className="dsh-iui-prd-gantt-scroll">
        <svg
          className="dsh-iui-prd-gantt-svg"
          viewBox={`0 0 ${VIEW_W} ${totalH}`}
          role="img"
          aria-label={props.title ?? '甘特排期图'}
        >
          <defs>
            <marker
              id="dsh-iui-prd-arrow"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--dsh-iui-text-muted, #64748b)" />
            </marker>
          </defs>

          {/* Header ruler */}
          <rect
            x={0}
            y={0}
            width={VIEW_W}
            height={HEADER_H}
            fill="var(--dsh-iui-surface-subtle, rgba(148,163,184,0.08))"
          />
          <text
            x={10}
            y={HEADER_H / 2}
            dominantBaseline="central"
            fontSize={11}
            fontWeight={600}
            fill="var(--dsh-iui-text-muted, #64748b)"
          >
            任务 / 分组
          </text>
          {(() => {
            let lastLabelX = -Infinity
            return ticks.map((tick, idx) => {
              const tx = xScale(tick.ms)
              if (tx < TRACK_X - 2 || tx > TRACK_RIGHT + 2) return null
              const labelX = Math.min(TRACK_RIGHT - 36, Math.max(TRACK_X + 4, tx + 3))
              const showLabel = labelX - lastLabelX >= 56
              if (showLabel) lastLabelX = labelX
              return (
                <g key={`${tick.ms}-${idx}`}>
                  <line
                    x1={tx}
                    y1={HEADER_H}
                    x2={tx}
                    y2={totalH}
                    stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.08))"
                    strokeWidth={1}
                  />
                  {showLabel && (
                    <text
                      x={labelX}
                      y={HEADER_H / 2}
                      dominantBaseline="central"
                      fontSize={10}
                      className="dsh-iui-prd-num"
                      fill="var(--dsh-iui-text-muted, #64748b)"
                    >
                      {tick.label}
                    </text>
                  )}
                </g>
              )
            })
          })()}

          <line
            x1={0}
            y1={HEADER_H}
            x2={VIEW_W}
            y2={HEADER_H}
            stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.12))"
            strokeWidth={1}
          />
          <line
            x1={LABEL_COL_W}
            y1={0}
            x2={LABEL_COL_W}
            y2={totalH}
            stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.12))"
            strokeWidth={1}
          />

          {/* Dependency arrows behind bars */}
          <g className="dsh-iui-prd-gantt-deps" pointerEvents="none">
            {parsedTasks.map((task) => {
              if (!task.dependsOn?.length) return null
              const to = taskCoords.get(task.id)
              if (!to) return null
              return task.dependsOn.map((depId) => {
                const from = taskCoords.get(depId)
                if (!from) return null
                const sx = from.milestone ? from.x1 + 6 : from.x2
                const ex = to.milestone ? to.x1 - 7 : to.x1 - 1
                const midX = sx + Math.max(8, (ex - sx) * 0.45)
                const pathD =
                  ex >= sx + 6
                    ? `M ${sx} ${from.yCenter} L ${midX} ${from.yCenter} L ${midX} ${to.yCenter} L ${ex} ${to.yCenter}`
                    : `M ${sx} ${from.yCenter} L ${sx + 8} ${from.yCenter} L ${sx + 8} ${from.yCenter + (to.yCenter > from.yCenter ? 14 : -14)} L ${ex - 6} ${from.yCenter + (to.yCenter > from.yCenter ? 14 : -14)} L ${ex - 6} ${to.yCenter} L ${ex} ${to.yCenter}`
                return (
                  <path
                    key={`${depId}->${task.id}`}
                    d={pathD}
                    fill="none"
                    stroke="var(--dsh-iui-text-muted, #64748b)"
                    strokeWidth={1.1}
                    strokeOpacity={0.65}
                    markerEnd="url(#dsh-iui-prd-arrow)"
                    data-dep={`${depId}->${task.id}`}
                  />
                )
              })
            })}
          </g>

          {/* Rows */}
          {rows.map((row) => {
            if (row.kind === 'group') {
              return (
                <g
                  key={`group-${row.key}`}
                  className="dsh-iui-prd-gantt-group"
                  role="button"
                  tabIndex={0}
                  aria-expanded={!row.collapsed}
                  aria-label={`${row.collapsed ? '展开' : '折叠'}分组 ${row.label}`}
                  onClick={() => toggleGroup(row.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      toggleGroup(row.key)
                    }
                  }}
                >
                  <rect
                    x={0}
                    y={row.y}
                    width={VIEW_W}
                    height={GROUP_ROW_H}
                    fill="var(--dsh-iui-surface-subtle, rgba(148,163,184,0.06))"
                  />
                  <line
                    x1={0}
                    y1={row.y + GROUP_ROW_H}
                    x2={VIEW_W}
                    y2={row.y + GROUP_ROW_H}
                    stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.07))"
                  />
                  <text
                    x={10}
                    y={row.y + GROUP_ROW_H / 2}
                    dominantBaseline="central"
                    fontSize={11}
                    fontWeight={650}
                    fill="var(--dsh-iui-text, #0f172a)"
                  >
                    {row.collapsed ? '▸ ' : '▾ '}
                    {row.label} ({row.count})
                  </text>
                </g>
              )
            }

            const t = row.task
            const coord = taskCoords.get(t.id)!
            const isSelected = selectedId === t.id
            const color = STATUS_COLOR[t.resolvedStatus]
            const pct = Math.max(0, Math.min(100, t.progress ?? (t.resolvedStatus === 'done' ? 100 : 0)))
            const barW = Math.max(8, coord.x2 - coord.x1)
            const barH = 16
            const barY = coord.yCenter - barH / 2
            const shortLabel = t.label.length > 13 ? `${t.label.slice(0, 12)}…` : t.label

            return (
              <g
                key={t.id}
                className={`dsh-iui-prd-gantt-row${isSelected ? ' is-selected' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`${t.label} (${STATUS_LABEL[t.resolvedStatus]})`}
                data-task-id={t.id}
                onClick={() => setSelectedId((curr) => (curr === t.id ? null : t.id))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelectedId((curr) => (curr === t.id ? null : t.id))
                  }
                }}
              >
                <rect
                  x={0}
                  y={row.y}
                  width={VIEW_W}
                  height={TASK_ROW_H}
                  fill={isSelected ? 'rgba(77, 107, 254, 0.08)' : 'transparent'}
                />
                <line
                  x1={0}
                  y1={row.y + TASK_ROW_H}
                  x2={VIEW_W}
                  y2={row.y + TASK_ROW_H}
                  stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.06))"
                />
                <text
                  x={hasGroups ? 18 : 10}
                  y={coord.yCenter}
                  dominantBaseline="central"
                  fontSize={11.5}
                  fontWeight={isSelected ? 650 : 500}
                  fill="var(--dsh-iui-text, #0f172a)"
                >
                  {shortLabel}
                </text>

                {t.milestone ? (
                  <polygon
                    points={`${coord.x1},${coord.yCenter - 7} ${coord.x1 + 7},${coord.yCenter} ${coord.x1},${coord.yCenter + 7} ${coord.x1 - 7},${coord.yCenter}`}
                    fill={VIZ_PALETTE[2]}
                    stroke="var(--dsh-iui-surface, #fff)"
                    strokeWidth={1.5}
                    data-milestone={t.id}
                  />
                ) : (
                  <g>
                    <rect
                      x={coord.x1}
                      y={barY}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={color}
                      fillOpacity={0.22}
                      stroke={color}
                      strokeOpacity={isSelected ? 1 : 0.45}
                      strokeWidth={isSelected ? 1.5 : 1}
                    />
                    {pct > 0 && (
                      <rect
                        x={coord.x1}
                        y={barY}
                        width={(barW * pct) / 100}
                        height={barH}
                        rx={4}
                        fill={color}
                      />
                    )}
                    {barW >= 38 && pct >= 30 && (
                      <text
                        x={coord.x1 + Math.max(24, (barW * pct) / 100) - 5}
                        y={coord.yCenter}
                        textAnchor="end"
                        dominantBaseline="central"
                        fontSize={9.5}
                        fontWeight={600}
                        className="dsh-iui-prd-num"
                        fill="#ffffff"
                      >
                        {formatPercent(pct, 0)}
                      </text>
                    )}
                  </g>
                )}
              </g>
            )
          })}

          {/* Today reference line */}
          {showToday && (
            <ReferenceLine
              orientation="vertical"
              position={todayX}
              start={HEADER_H}
              end={totalH}
              label={`今日 ${props.today?.slice(5) ?? ''}`}
              color="#dc2626"
              dashArray="4 3"
              labelAlign="start"
            />
          )}
        </svg>
      </div>

      {selectedTask && (
        <div className="dsh-iui-prd-detail">
          <div className="dsh-iui-prd-detail-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13 }}>{selectedTask.label}</strong>
              <span className={`dsh-iui-badge dsh-iui-badge--${STATUS_BADGE[selectedTask.resolvedStatus]}`}>
                {STATUS_LABEL[selectedTask.resolvedStatus]}
              </span>
              {selectedTask.milestone && (
                <span className="dsh-iui-badge dsh-iui-badge--warning">里程碑</span>
              )}
            </div>
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
              onClick={() => handleSync(selectedTask)}
            >
              {syncedId === selectedTask.id ? '已发起同步审批' : '同步路线图'}
            </button>
          </div>
          <div className="dsh-iui-prd-detail-meta dsh-iui-prd-num">
            <span>排期：{selectedTask.start} → {selectedTask.end}</span>
            {selectedTask.owner && <span>负责人：{selectedTask.owner}</span>}
            {!selectedTask.milestone && (
              <span>进度：{formatPercent(selectedTask.progress ?? 0, 0)}</span>
            )}
            {selectedTask.dependsOn?.length ? (
              <span>前置依赖：{selectedTask.dependsOn.join(', ')}</span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

export const GanttChart = defineComponent({
  name: 'GanttChart',
  category: 'domain',
  description:
    'Interactive roadmap & project Gantt chart with week/month/quarter ruler, progress bars, dependency arrows, milestone diamonds, today reference line, collapsible swimlanes, and task sync approval action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    today: z.string().optional(),
    tasks: z.array(ganttTaskSchema).min(1),
    scale: z.enum(['week', 'month', 'quarter']).optional().default('month'),
  }),
  render(props, ctx) {
    return (
      <GanttChartView
        title={props.title}
        today={props.today}
        tasks={props.tasks}
        defaultScale={props.scale}
        onSyncRoadmap={(task, scale) => {
          ctx.emitAction(
            'product.sync_roadmap',
            {
              title: props.title,
              scale,
              taskId: task.id,
              taskLabel: task.label,
              start: task.start,
              end: task.end,
              status: task.status,
              milestone: task.milestone,
            },
            'GanttChart',
          )
        }}
      />
    )
  },
})

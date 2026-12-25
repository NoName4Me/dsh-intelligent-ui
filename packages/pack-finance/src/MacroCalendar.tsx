import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { parseLeadingNumber } from './utils.js'

const eventSchema = z.object({
  id: z.string().optional(),
  date: z.string(),
  time: z.string().optional(),
  region: z.string(),
  category: z.enum(['macro', 'earnings', 'dividend', 'policy']).optional().default('macro'),
  title: z.string(),
  importance: z.enum(['high', 'medium', 'low']).optional().default('medium'),
  consensus: z.string().optional(),
  previous: z.string().optional(),
  actual: z.string().optional(),
  surprise: z.enum(['beat', 'miss', 'inline']).optional(),
})

type CalendarEvent = z.infer<typeof eventSchema>

const IMPORTANCE_META: Record<'high' | 'medium' | 'low', { label: string; tone: 'danger' | 'warning' | 'neutral' }> = {
  high: { label: '高', tone: 'danger' },
  medium: { label: '中', tone: 'warning' },
  low: { label: '低', tone: 'neutral' },
}

const CATEGORY_LABEL: Record<string, string> = {
  macro: '宏观',
  earnings: '财报',
  dividend: '分红',
  policy: '政策',
}

function detectSurprise(ev: CalendarEvent): 'beat' | 'miss' | 'inline' | null {
  if (ev.surprise) return ev.surprise
  if (!ev.actual || !ev.consensus) return null
  const actualNum = parseLeadingNumber(ev.actual)
  const consNum = parseLeadingNumber(ev.consensus)
  if (actualNum === null || consNum === null) return null
  if (actualNum > consNum) return 'beat'
  if (actualNum < consNum) return 'miss'
  return 'inline'
}

interface MacroCalendarViewProps {
  title: string
  timezone: string
  events: CalendarEvent[]
  defaultImportance: 'all' | 'high' | 'medium' | 'low'
  dataAsOf?: string
  source?: string
}

function MacroCalendarView({
  title,
  timezone,
  events,
  defaultImportance,
  dataAsOf,
  source,
}: MacroCalendarViewProps) {
  const [filter, setFilter] = useState<'all' | 'high' | 'medium' | 'low'>(defaultImportance)

  const filtered = useMemo(() => {
    if (filter === 'all') return events
    return events.filter((e) => e.importance === filter)
  }, [events, filter])

  return (
    <div className="dsh-iui-fin-card">
      <div className="dsh-iui-fin-header">
        <div className="dsh-iui-fin-titles">
          <div className="dsh-iui-fin-title">{title}</div>
          <div className="dsh-iui-fin-subtitle">
            {timezone} · 显示 {filtered.length} / {events.length} 项事件
          </div>
        </div>
        <div className="dsh-iui-fin-segmented" role="group" aria-label="按重要性过滤">
          {(['all', 'high', 'medium', 'low'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`dsh-iui-fin-seg-btn${filter === lvl ? ' is-active' : ''}`}
              aria-pressed={filter === lvl}
              onClick={() => setFilter(lvl)}
            >
              {lvl === 'all' ? '全部' : lvl === 'high' ? '高' : lvl === 'medium' ? '中' : '低'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="dsh-iui-fin-empty">当前筛选条件下无财经事件</div>
      ) : (
        <div className="dsh-iui-fin-cal-list">
          {filtered.map((ev, idx) => {
            const imp = IMPORTANCE_META[ev.importance]
            const surprise = detectSurprise(ev)
            const actualCls =
              surprise === 'beat'
                ? 'dsh-iui-fin-pos'
                : surprise === 'miss'
                  ? 'dsh-iui-fin-neg'
                  : ''

            return (
              <div key={ev.id ?? `${ev.date}-${ev.title}-${idx}`} className="dsh-iui-fin-cal-row" data-testid="macro-event-row">
                <div className="dsh-iui-fin-cal-time">
                  <span>{ev.date}</span>
                  {ev.time && <span>{ev.time}</span>}
                </div>

                <div className="dsh-iui-fin-cal-main">
                  <div className="dsh-iui-fin-cal-title-row">
                    <span className={`dsh-iui-fin-badge dsh-iui-fin-badge--${imp.tone}`}>
                      {imp.label}
                    </span>
                    <span className="dsh-iui-fin-badge dsh-iui-fin-badge--neutral">
                      {ev.region}
                    </span>
                    <span className="dsh-iui-fin-badge dsh-iui-fin-badge--info">
                      {CATEGORY_LABEL[ev.category] ?? ev.category}
                    </span>
                    <span className="dsh-iui-fin-cal-title">{ev.title}</span>
                  </div>
                </div>

                <div className="dsh-iui-fin-cal-metrics">
                  {ev.previous !== undefined && (
                    <div className="dsh-iui-fin-cal-metric">
                      <span className="dsh-iui-fin-cal-metric-label">前值</span>
                      <span className="dsh-iui-fin-cal-metric-val">{ev.previous}</span>
                    </div>
                  )}
                  {ev.consensus !== undefined && (
                    <div className="dsh-iui-fin-cal-metric">
                      <span className="dsh-iui-fin-cal-metric-label">预期</span>
                      <span className="dsh-iui-fin-cal-metric-val">{ev.consensus}</span>
                    </div>
                  )}
                  {ev.actual !== undefined && (
                    <div className="dsh-iui-fin-cal-metric">
                      <span className="dsh-iui-fin-cal-metric-label">公布值</span>
                      <span className={`dsh-iui-fin-cal-metric-val ${actualCls}`} data-surprise={surprise ?? 'none'}>
                        {ev.actual}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>绿 = 超预期 · 红 = 低于预期</span>
          <span>
            {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      )}
    </div>
  )
}

export const MacroCalendar = defineComponent({
  name: 'MacroCalendar',
  category: 'domain',
  description:
    'Financial macro & earnings event calendar with importance filtering (high/medium/low), previous vs consensus vs actual columns, and beat/miss semantic coloring.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional().default('财经与财报日历'),
    timezone: z.string().optional().default('Asia/Shanghai'),
    events: z.array(eventSchema).min(1),
    defaultImportance: z.enum(['all', 'high', 'medium', 'low']).optional().default('all'),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <MacroCalendarView
        title={props.title}
        timezone={props.timezone}
        events={props.events}
        defaultImportance={props.defaultImportance}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})

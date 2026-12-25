import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const logEntrySchema = z.object({
  timestamp: z.string().optional(),
  level: z.enum(['debug', 'info', 'warn', 'error']),
  service: z.string().optional(),
  message: z.string(),
  stack: z.string().optional(),
})

type LogEntry = z.infer<typeof logEntrySchema>
type LevelFilter = 'ALL' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG'

const LEVELS: LevelFilter[] = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG']

function normalizeLevel(raw?: string): LevelFilter {
  if (!raw) return 'ALL'
  const upper = raw.toUpperCase()
  if (upper === 'ERROR' || upper === 'WARN' || upper === 'INFO' || upper === 'DEBUG') {
    return upper
  }
  return 'ALL'
}

function LogViewerView(props: {
  title?: string
  entries: LogEntry[]
  defaultLevel?: string
  onAnalyze: (payload: {
    title?: string
    levelFilter: LevelFilter
    query: string
    matchedCount: number
    entries: LogEntry[]
  }) => void
}) {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>(() => normalizeLevel(props.defaultLevel))
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<number>>(new Set())

  const counts = useMemo(() => {
    const map: Record<LevelFilter, number> = {
      ALL: props.entries.length,
      ERROR: 0,
      WARN: 0,
      INFO: 0,
      DEBUG: 0,
    }
    for (const entry of props.entries) {
      map[entry.level.toUpperCase() as Exclude<LevelFilter, 'ALL'>] += 1
    }
    return map
  }, [props.entries])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return props.entries
      .map((entry, idx) => ({ entry, idx }))
      .filter(({ entry }) => {
        if (levelFilter !== 'ALL' && entry.level.toUpperCase() !== levelFilter) return false
        if (!q) return true
        return (
          entry.message.toLowerCase().includes(q) ||
          (entry.service?.toLowerCase().includes(q) ?? false) ||
          (entry.stack?.toLowerCase().includes(q) ?? false)
        )
      })
  }, [levelFilter, props.entries, query])

  const toggleStack = (idx: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '日志与堆栈诊断'}</div>
          <div className="dsh-iui-ops-subtitle dsh-iui-ops-mono">
            {filtered.length} / {props.entries.length} entries
          </div>
        </div>
        <button
          type="button"
          className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
          onClick={() => {
            props.onAnalyze({
              title: props.title,
              levelFilter,
              query,
              matchedCount: filtered.length,
              entries: filtered.map((f) => f.entry).slice(0, 20),
            })
          }}
        >
          AI 诊断日志
        </button>
      </div>

      <div className="dsh-iui-log-toolbar">
        <div className="dsh-iui-log-levels" role="group" aria-label="Log level filters">
          {LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              aria-pressed={levelFilter === lvl}
              className={levelFilter === lvl ? 'dsh-iui-chip dsh-iui-chip--active' : 'dsh-iui-chip'}
              onClick={() => setLevelFilter(lvl)}
            >
              {lvl} ({counts[lvl]})
            </button>
          ))}
        </div>
        <input
          type="search"
          className="dsh-iui-input"
          placeholder="搜索关键词 / 服务名…"
          aria-label="Search logs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="dsh-iui-log-list">
        {filtered.length === 0 ? (
          <div className="dsh-iui-empty">No matching log entries</div>
        ) : (
          filtered.map(({ entry, idx }) => {
            const isExpanded = expanded.has(idx)
            const rowCls =
              entry.level === 'error'
                ? 'dsh-iui-log-entry dsh-iui-log-entry--error'
                : entry.level === 'warn'
                  ? 'dsh-iui-log-entry dsh-iui-log-entry--warn'
                  : 'dsh-iui-log-entry'
            return (
              <div key={idx} className={rowCls}>
                <div className="dsh-iui-log-row">
                  {entry.timestamp && <span className="dsh-iui-log-time">{entry.timestamp}</span>}
                  <span className={`dsh-iui-log-level dsh-iui-log-level--${entry.level}`}>
                    {entry.level}
                  </span>
                  {entry.service && <span className="dsh-iui-log-service">[{entry.service}]</span>}
                  <span className="dsh-iui-log-message">{entry.message}</span>
                  {entry.stack && (
                    <button
                      type="button"
                      className="dsh-iui-log-stack-toggle"
                      aria-expanded={isExpanded}
                      onClick={() => toggleStack(idx)}
                    >
                      {isExpanded ? '收起堆栈' : '展开堆栈'}
                    </button>
                  )}
                </div>
                {entry.stack && isExpanded && <pre className="dsh-iui-log-stack">{entry.stack}</pre>}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export const LogViewer = defineComponent({
  name: 'LogViewer',
  category: 'domain',
  description:
    'Interactive log and stack-trace viewer with level filter chips (ALL/ERROR/WARN/INFO/DEBUG), live keyword search, expandable stack traces, and AI log diagnosis action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    entries: z.array(logEntrySchema),
    defaultLevel: z
      .enum(['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'all', 'error', 'warn', 'info', 'debug'])
      .optional(),
  }),
  render(props, ctx) {
    return (
      <LogViewerView
        title={props.title}
        entries={props.entries}
        defaultLevel={props.defaultLevel}
        onAnalyze={(payload) => {
          ctx.emitAction('devops.analyze_log', payload, 'LogViewer')
        }}
      />
    )
  },
})

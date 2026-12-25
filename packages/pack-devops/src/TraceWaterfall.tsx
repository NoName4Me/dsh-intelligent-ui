import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatDurationMs, serviceColor, statusTone } from './utils.js'

const spanSchema = z.object({
  id: z.string(),
  name: z.string(),
  service: z.string(),
  startMs: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
  status: z.enum(['ok', 'warn', 'error']).optional().default('ok'),
  depth: z.number().int().nonnegative().optional().default(0),
  detail: z.string().optional(),
})

type TraceSpan = z.infer<typeof spanSchema>

function TraceWaterfallView(props: {
  title?: string
  totalMs?: number
  spans: TraceSpan[]
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const services = useMemo(() => {
    const seen: string[] = []
    for (const s of props.spans) {
      if (!seen.includes(s.service)) seen.push(s.service)
    }
    return seen
  }, [props.spans])

  const computedTotalMs = useMemo(() => {
    if (props.totalMs !== undefined && props.totalMs > 0) return props.totalMs
    let maxEnd = 0
    for (const s of props.spans) {
      const end = s.startMs + s.durationMs
      if (end > maxEnd) maxEnd = end
    }
    return maxEnd || 1
  }, [props.spans, props.totalMs])

  const errorCount = useMemo(() => props.spans.filter((s) => s.status === 'error').length, [props.spans])
  const selectedSpan = selectedId ? props.spans.find((s) => s.id === selectedId) ?? null : null
  const ticks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '分布式链路追踪'}</div>
          <div className="dsh-iui-ops-subtitle dsh-iui-ops-mono">
            {props.spans.length} spans · {formatDurationMs(computedTotalMs)}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {errorCount > 0 && (
            <span className="dsh-iui-badge dsh-iui-badge--danger">{errorCount} error</span>
          )}
          <div className="dsh-iui-trace-legend">
            {services.map((svc) => (
              <span key={svc} className="dsh-iui-trace-legend-item">
                <span className="dsh-iui-legend-swatch" style={{ background: serviceColor(svc, services) }} />
                {svc}
              </span>
            ))}
          </div>
        </div>
      </div>

      {props.spans.length === 0 ? (
        <div className="dsh-iui-empty">No trace spans</div>
      ) : (
        <div className="dsh-iui-trace-wrap">
          <div className="dsh-iui-trace-ruler" aria-hidden="true">
            <span>Span / Service</span>
            <div className="dsh-iui-trace-ticks">
              {ticks.map((t) => (
                <span key={t} className="dsh-iui-trace-tick" style={{ left: `${t * 100}%` }}>
                  {formatDurationMs(computedTotalMs * t)}
                </span>
              ))}
            </div>
          </div>

          {props.spans.map((span) => {
            const leftPct = Math.min(100, Math.max(0, (span.startMs / computedTotalMs) * 100))
            const widthPct = Math.min(100 - leftPct, Math.max(0.8, (span.durationMs / computedTotalMs) * 100))
            const isSlow = span.durationMs / computedTotalMs >= 0.45 && span.status === 'ok'
            const barColor =
              span.status === 'error'
                ? 'var(--dsh-iui-danger, #dc2626)'
                : span.status === 'warn' || isSlow
                  ? 'var(--dsh-iui-warning, #d97706)'
                  : serviceColor(span.service, services)
            const isSelected = selectedId === span.id
            const placeLabelLeft = leftPct + widthPct > 80

            return (
              <button
                key={span.id}
                type="button"
                aria-pressed={isSelected}
                className={`dsh-iui-trace-row${isSelected ? ' dsh-iui-trace-row--selected' : ''}${span.status === 'error' ? ' dsh-iui-trace-row--error' : ''}`}
                onClick={() => setSelectedId(isSelected ? null : span.id)}
              >
                <div className="dsh-iui-trace-label" style={{ paddingLeft: `${Math.min(span.depth ?? 0, 6) * 12}px` }}>
                  <span
                    className="dsh-iui-legend-swatch"
                    style={{ background: serviceColor(span.service, services), flexShrink: 0 }}
                  />
                  <span className="dsh-iui-trace-name" title={`${span.service}: ${span.name}`}>
                    {span.name}
                  </span>
                </div>
                <div className="dsh-iui-trace-track">
                  <div
                    className="dsh-iui-trace-bar"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      background: barColor,
                    }}
                  />
                  <span
                    className="dsh-iui-trace-bar-label"
                    style={
                      placeLabelLeft
                        ? { right: `${Math.min(98, 100 - leftPct + 1)}%` }
                        : { left: `${Math.min(90, leftPct + widthPct + 1.2)}%` }
                    }
                  >
                    {formatDurationMs(span.durationMs)}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {selectedSpan && (
        <div className="dsh-iui-trace-detail" role="region" aria-label="Span detail">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="dsh-iui-badge dsh-iui-badge--neutral">{selectedSpan.service}</span>
              <strong className="dsh-iui-ops-mono" style={{ fontSize: 12.5 }}>{selectedSpan.name}</strong>
              <span className={`dsh-iui-badge dsh-iui-badge--${statusTone(selectedSpan.status)}`}>
                {selectedSpan.status}
              </span>
            </div>
            <span className="dsh-iui-ops-mono" style={{ fontSize: 11.5, color: 'var(--dsh-iui-text-muted)' }}>
              start {formatDurationMs(selectedSpan.startMs)} · dur {formatDurationMs(selectedSpan.durationMs)} · end {formatDurationMs(selectedSpan.startMs + selectedSpan.durationMs)}
            </span>
          </div>
          {selectedSpan.detail && (
            <div style={{ color: 'var(--dsh-iui-text-secondary)', wordBreak: 'break-word' }}>
              {selectedSpan.detail}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const TraceWaterfall = defineComponent({
  name: 'TraceWaterfall',
  category: 'domain',
  description:
    'Distributed trace, API, SQL, or build span waterfall with millisecond ruler, service color coding, slow/error highlight, and clickable span details.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    totalMs: z.number().nonnegative().optional(),
    spans: z.array(spanSchema),
  }),
  render(props) {
    return <TraceWaterfallView title={props.title} totalMs={props.totalMs} spans={props.spans} />
  },
})

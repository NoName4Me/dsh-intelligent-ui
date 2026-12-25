import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

type InsightSeverity = 'info' | 'positive' | 'warning' | 'critical'

const SEVERITY_BADGE: Record<InsightSeverity, { label: string; tone: string }> = {
  info: { label: '洞察', tone: 'info' },
  positive: { label: '正向', tone: 'positive' },
  warning: { label: '关注', tone: 'warning' },
  critical: { label: '异常', tone: 'danger' },
}

function InsightCardView(props: {
  title: string
  summary: string
  severity: InsightSeverity
  metricDelta?: string
  drivers: Array<{ label: string; impact: string; direction: 'up' | 'down' | 'flat' }>
  drilldownLabel?: string
  onDrilldown: () => void
}) {
  const [sent, setSent] = useState(false)
  const meta = SEVERITY_BADGE[props.severity]

  const handleClick = () => {
    props.onDrilldown()
    setSent(true)
    setTimeout(() => setSent(false), 1800)
  }

  return (
    <div className={`dsh-iui-insight-card dsh-iui-insight-card--${props.severity}`}>
      <div className="dsh-iui-insight-top">
        <div className="dsh-iui-insight-title-row">
          <span className={`dsh-iui-badge dsh-iui-badge--${meta.tone}`}>{meta.label}</span>
          <strong className="dsh-iui-insight-title">{props.title}</strong>
        </div>
        {props.metricDelta && (
          <span className={`dsh-iui-badge dsh-iui-badge--${meta.tone} dsh-iui-num`}>
            {props.metricDelta}
          </span>
        )}
      </div>

      <p className="dsh-iui-insight-summary">{props.summary}</p>

      {props.drivers.length > 0 && (
        <div className="dsh-iui-insight-drivers">
          {props.drivers.map((d, idx) => {
            const arrow = d.direction === 'up' ? '↑' : d.direction === 'down' ? '↓' : '→'
            const dirCls = `dsh-iui-insight-dir--${d.direction}`
            return (
              <div key={`${d.label}-${idx}`} className="dsh-iui-insight-driver">
                <span className={`dsh-iui-insight-arrow ${dirCls}`} aria-hidden="true">
                  {arrow}
                </span>
                <span className="dsh-iui-insight-driver-label">{d.label}</span>
                <span className={`dsh-iui-insight-impact dsh-iui-num ${dirCls}`}>
                  {d.impact}
                </span>
              </div>
            )
          })}
        </div>
      )}

      <div className="dsh-iui-insight-footer">
        <button
          type="button"
          className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
          onClick={handleClick}
        >
          {sent ? '已发送 ✓' : (props.drilldownLabel ?? '继续下钻')}
        </button>
      </div>
    </div>
  )
}

export const InsightCard = defineComponent({
  name: 'InsightCard',
  category: 'domain',
  description:
    'Structured anomaly & attribution summary card with severity accent, key delta badge, ranked driver list, and one-click drilldown emitting `bi.drilldown`.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    summary: z.string(),
    severity: z.enum(['info', 'positive', 'warning', 'critical']).optional().default('info'),
    metricDelta: z.string().optional(),
    drivers: z
      .array(
        z.object({
          label: z.string(),
          impact: z.string(),
          direction: z.enum(['up', 'down', 'flat']),
        }),
      )
      .default([]),
    drilldownLabel: z.string().optional(),
    drilldownPrompt: z.string().optional(),
  }),
  render(props, ctx) {
    return (
      <InsightCardView
        title={props.title}
        summary={props.summary}
        severity={props.severity}
        metricDelta={props.metricDelta}
        drivers={props.drivers}
        drilldownLabel={props.drilldownLabel}
        onDrilldown={() => {
          const prompt =
            props.drilldownPrompt ??
            `请围绕洞察「${props.title}」（${props.summary}）继续下钻分析各驱动因子并给出可落地的优化方案。`
          ctx.emitAction('bi.drilldown', {
            title: props.title,
            severity: props.severity,
            metricDelta: props.metricDelta,
            prompt,
          })
        }}
      />
    )
  },
})

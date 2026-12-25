import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatMetricValue, metricFormatSchema } from './utils.js'

export const BulletChart = defineComponent({
  name: 'BulletChart',
  category: 'chart',
  description:
    'Goal attainment bullet chart with qualitative range bands, actual bar, vertical target marker, and attainment % badge.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    items: z
      .array(
        z.object({
          label: z.string(),
          subtitle: z.string().optional(),
          actual: z.number(),
          target: z.number(),
          max: z.number().optional(),
          ranges: z.tuple([z.number(), z.number(), z.number()]).optional(),
          format: metricFormatSchema.optional(),
        }),
      )
      .min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-chart-card dsh-iui-bullet-card">
        {(props.title || props.subtitle) && (
          <div className="dsh-iui-chart-header">
            <div>
              {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
              {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
            </div>
          </div>
        )}

        <div className="dsh-iui-bullet-list">
          {props.items.map((item, idx) => {
            const scaleMax =
              item.max ??
              Math.max(
                item.actual,
                item.target * 1.2,
                item.ranges ? item.ranges[2] : 0,
                1,
              )
            const [r0, r1, r2] = item.ranges ?? [
              scaleMax * 0.5,
              scaleMax * 0.8,
              scaleMax,
            ]
            const pct = (v: number) => `${Math.max(0, Math.min(100, (v / scaleMax) * 100)).toFixed(2)}%`
            const attainment = item.target > 0 ? (item.actual / item.target) * 100 : 0
            const tone =
              attainment >= 100
                ? 'positive'
                : attainment >= 80
                  ? 'warning'
                  : 'danger'
            const barColor =
              attainment >= 100
                ? 'var(--dsh-iui-positive, #059669)'
                : attainment >= 80
                  ? 'var(--dsh-iui-accent, #4d6bfe)'
                  : 'var(--dsh-iui-danger, #dc2626)'

            return (
              <div key={`${item.label}-${idx}`} className="dsh-iui-bullet-row">
                <div className="dsh-iui-bullet-meta">
                  <span className="dsh-iui-bullet-label">{item.label}</span>
                  {item.subtitle && (
                    <span className="dsh-iui-bullet-sub">{item.subtitle}</span>
                  )}
                </div>

                <div className="dsh-iui-bullet-track" role="img" aria-label={`${item.label}: ${attainment.toFixed(1)}% of target`}>
                  <div className="dsh-iui-bullet-band dsh-iui-bullet-band--good" style={{ width: pct(r2) }} />
                  <div className="dsh-iui-bullet-band dsh-iui-bullet-band--ok" style={{ width: pct(r1) }} />
                  <div className="dsh-iui-bullet-band dsh-iui-bullet-band--poor" style={{ width: pct(r0) }} />
                  <div
                    className="dsh-iui-bullet-actual"
                    style={{ width: pct(item.actual), background: barColor }}
                  />
                  <div
                    className="dsh-iui-bullet-target"
                    style={{ left: pct(item.target) }}
                    title={`目标: ${formatMetricValue(item.target, item.format)}`}
                  />
                </div>

                <div className="dsh-iui-bullet-stats">
                  <span className="dsh-iui-bullet-nums dsh-iui-num">
                    <strong>{formatMetricValue(item.actual, item.format)}</strong>
                    <span className="dsh-iui-bullet-target-text"> / {formatMetricValue(item.target, item.format)}</span>
                  </span>
                  <span className={`dsh-iui-badge dsh-iui-badge--${tone} dsh-iui-num`}>
                    {attainment.toFixed(1)}%
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  },
})

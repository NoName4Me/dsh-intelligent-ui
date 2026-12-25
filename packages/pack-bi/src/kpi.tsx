import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatMetricValue, kpiItemSchema } from './utils.js'

export function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null
  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1
  const w = 120
  const h = 26
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - 3 - ((v - min) / range) * (h - 6)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const areaPoints = `0,${h} ${points.join(' ')} ${w},${h}`
  return (
    <svg className="dsh-iui-kpi-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={areaPoints} fill={color} fillOpacity="0.14" />
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export const KpiCard = defineComponent({
  name: 'KpiCard',
  category: 'domain',
  description: 'Executive BI KPI card with formatted metric value, delta badge, and inline SVG sparkline.',
  acceptsChildren: false,
  props: kpiItemSchema,
  render(props) {
    const tone = props.trend === 'up' ? 'positive' : props.trend === 'down' ? 'danger' : 'neutral'
    const sparkColor = props.trend === 'up' ? '#10b981' : props.trend === 'down' ? '#dc2626' : '#4d6bfe'
    const arrow = props.trend === 'up' ? '↑ ' : props.trend === 'down' ? '↓ ' : ''
    return (
      <div className="dsh-iui-kpi-card">
        <div className="dsh-iui-kpi-top">
          <span className="dsh-iui-kpi-label">{props.label}</span>
          {props.delta && (
            <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
              {arrow}{props.delta}
            </span>
          )}
        </div>
        <div className="dsh-iui-kpi-value">{formatMetricValue(props.value, props.format)}</div>
        {props.sparkline && props.sparkline.length > 1 && (
          <Sparkline data={props.sparkline} color={sparkColor} />
        )}
      </div>
    )
  },
})

export const KpiGrid = defineComponent({
  name: 'KpiGrid',
  category: 'domain',
  description: 'Responsive strip of quiet BI KPI cards with sparklines and period-over-period deltas.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(kpiItemSchema).min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-kpi-grid">
        {props.items.map((item, idx) => {
          const tone = item.trend === 'up' ? 'positive' : item.trend === 'down' ? 'danger' : 'neutral'
          const sparkColor = item.trend === 'up' ? '#10b981' : item.trend === 'down' ? '#dc2626' : '#4d6bfe'
          const arrow = item.trend === 'up' ? '↑ ' : item.trend === 'down' ? '↓ ' : ''
          return (
            <div key={`${item.label}-${idx}`} className="dsh-iui-kpi-card">
              <div className="dsh-iui-kpi-top">
                <span className="dsh-iui-kpi-label">{item.label}</span>
                {item.delta && (
                  <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
                    {arrow}{item.delta}
                  </span>
                )}
              </div>
              <div className="dsh-iui-kpi-value">{formatMetricValue(item.value, item.format)}</div>
              {item.sparkline && item.sparkline.length > 1 && (
                <Sparkline data={item.sparkline} color={sparkColor} />
              )}
            </div>
          )
        })}
      </div>
    )
  },
})

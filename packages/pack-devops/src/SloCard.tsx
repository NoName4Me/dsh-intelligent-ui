import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { statusTone } from './utils.js'

const sloItemSchema = z.object({
  name: z.string(),
  service: z.string().optional(),
  target: z.number(),
  current: z.number(),
  window: z.string().optional(),
  budgetRemainingPct: z.number().optional(),
  burnRate: z.number().optional(),
  status: z.enum(['healthy', 'warning', 'breached']).optional(),
})

type SloItem = z.infer<typeof sloItemSchema>

function deriveBudgetPct(item: SloItem): number {
  if (item.budgetRemainingPct !== undefined && Number.isFinite(item.budgetRemainingPct)) {
    return Math.max(0, Math.min(100, item.budgetRemainingPct))
  }
  const errorBudget = 100 - item.target
  if (errorBudget <= 0) return item.current >= item.target ? 100 : 0
  const consumed = Math.max(0, 100 - item.current)
  const remaining = ((errorBudget - consumed) / errorBudget) * 100
  return Math.max(0, Math.min(100, remaining))
}

function deriveStatus(item: SloItem, budgetPct: number): 'healthy' | 'warning' | 'breached' {
  if (item.status) return item.status
  if (budgetPct <= 0 || item.current < item.target - Math.max(0.01, (100 - item.target))) {
    return 'breached'
  }
  if (budgetPct < 30 || (item.burnRate !== undefined && item.burnRate >= 2)) {
    return 'warning'
  }
  return 'healthy'
}

export const SloCard = defineComponent({
  name: 'SloCard',
  category: 'domain',
  description:
    'SLO & Error Budget card grid showing target vs actual attainment, error budget progress bar, and burn-rate badge.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(sloItemSchema).min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-slo-grid">
        {props.items.map((item, idx) => {
          const budgetPct = deriveBudgetPct(item)
          const status = deriveStatus(item, budgetPct)
          const tone = statusTone(status)
          const burnTone =
            item.burnRate === undefined
              ? 'neutral'
              : item.burnRate >= 5
                ? 'danger'
                : item.burnRate >= 2
                  ? 'warning'
                  : 'positive'

          return (
            <div key={`${item.name}-${idx}`} className="dsh-iui-slo-item">
              <div className="dsh-iui-slo-top">
                <div style={{ minWidth: 0 }}>
                  <div className="dsh-iui-slo-name">{item.name}</div>
                  {item.service && <div className="dsh-iui-slo-service">{item.service}</div>}
                </div>
                <span className={`dsh-iui-badge dsh-iui-badge--${tone}`}>
                  {status}
                </span>
              </div>

              <div className="dsh-iui-slo-values">
                <span className="dsh-iui-slo-current">{item.current.toFixed(item.target >= 99 ? 2 : 1)}%</span>
                <span className="dsh-iui-slo-target">
                  目标 {item.target}%{item.window ? ` · ${item.window}` : ''}
                </span>
              </div>

              <div>
                <div className="dsh-iui-slo-track" role="progressbar" aria-valuenow={Math.round(budgetPct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${item.name} error budget remaining`}>
                  <div
                    className={`dsh-iui-slo-fill dsh-iui-slo-fill--${tone}`}
                    style={{ width: `${budgetPct.toFixed(1)}%` }}
                  />
                </div>
              </div>

              <div className="dsh-iui-slo-foot">
                <span>错误预算剩余 {budgetPct.toFixed(0)}%</span>
                {item.burnRate !== undefined && (
                  <span className={`dsh-iui-badge dsh-iui-badge--${burnTone}`}>
                    {item.burnRate.toFixed(1)}x burn
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  },
})

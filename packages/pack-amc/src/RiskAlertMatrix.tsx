import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatAmount, type AmountUnit } from './utils.js'

const severitySchema = z.enum(['critical', 'high', 'medium']).default('medium')

const riskAlertSchema = z.object({
  id: z.string(),
  title: z.string(),
  severity: severitySchema.optional(),
  category: z.string().optional(),
  exposure: z.coerce.number().optional(),
  daysLeft: z.coerce.number().optional(),
  dueDate: z.string().optional(),
  mitigation: z.string().optional(),
  owner: z.string().optional(),
  status: z.enum(['open', 'mitigating', 'resolved']).optional().default('open'),
})

type RiskAlert = z.infer<typeof riskAlertSchema>
type Severity = z.infer<typeof severitySchema>

const SEVERITY_META: Record<
  Severity,
  { label: string; tone: 'danger' | 'warning' | 'info' }
> = {
  critical: { label: 'Critical', tone: 'danger' },
  high: { label: 'High', tone: 'warning' },
  medium: { label: 'Medium', tone: 'info' },
}

const riskAlertMatrixPropsSchema = z.object({
  title: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  projectCode: z.string().optional(),
  defaultSeverity: z.enum(['ALL', 'critical', 'high', 'medium']).optional().default('ALL'),
  items: z.array(riskAlertSchema).default([]),
})

function RiskAlertMatrixView({
  title,
  unit,
  defaultSeverity,
  items,
  onEscalate,
}: {
  title?: string
  unit: AmountUnit
  defaultSeverity: 'ALL' | Severity
  items: RiskAlert[]
  onEscalate: (item: RiskAlert) => void
}) {
  const [filter, setFilter] = useState<'ALL' | Severity>(defaultSeverity)
  const [escalatedIds, setEscalatedIds] = useState<Set<string>>(() => new Set())

  const counts = useMemo(() => {
    let critical = 0
    let high = 0
    let medium = 0
    for (const item of items) {
      const sev = item.severity ?? 'medium'
      if (sev === 'critical') critical += 1
      else if (sev === 'high') high += 1
      else medium += 1
    }
    return { ALL: items.length, critical, high, medium }
  }, [items])

  const filtered = useMemo(() => {
    if (filter === 'ALL') return items
    return items.filter((item) => (item.severity ?? 'medium') === filter)
  }, [items, filter])

  const handleEscalate = (item: RiskAlert) => {
    setEscalatedIds((prev) => {
      const next = new Set(prev)
      next.add(item.id)
      return next
    })
    onEscalate(item)
  }

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '投后与法务风险预警矩阵'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{title ?? '投后 / 法务风险预警矩阵'}</div>
          <div className="dsh-iui-amc-subtitle">
            覆盖诉讼时效、查封续封、保证脱保及抵押物贬值等预警，点击“升级督办”触发审批
          </div>
        </div>
        <div className="dsh-iui-amc-filter-row" role="group" aria-label="风险等级筛选">
          {([
            ['ALL', `全部 (${counts.ALL})`],
            ['critical', `Critical (${counts.critical})`],
            ['high', `High (${counts.high})`],
            ['medium', `Medium (${counts.medium})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`dsh-iui-amc-chip${filter === key ? ' is-active' : ''}`}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="dsh-iui-empty">当前筛选等级下无风险预警</div>
      ) : (
        <div className="dsh-iui-amc-risk-list" role="list">
          {filtered.map((item) => {
            const sev = item.severity ?? 'medium'
            const meta = SEVERITY_META[sev]
            const escalated = escalatedIds.has(item.id)

            return (
              <article
                key={item.id}
                role="listitem"
                data-severity={sev}
                className={`dsh-iui-amc-risk-item is-${sev}`}
              >
                <div className="dsh-iui-amc-risk-head">
                  <div className="dsh-iui-amc-detail-title-group">
                    <span className={`dsh-iui-badge dsh-iui-badge--${meta.tone}`}>
                      {meta.label}
                    </span>
                    {item.category && (
                      <span className="dsh-iui-badge dsh-iui-badge--neutral">
                        {item.category}
                      </span>
                    )}
                    <strong className="dsh-iui-amc-risk-title">{item.title}</strong>
                  </div>
                  <button
                    type="button"
                    className={`dsh-iui-btn dsh-iui-btn--sm ${
                      sev === 'critical' ? 'dsh-iui-btn--danger' : 'dsh-iui-btn--ghost'
                    }`}
                    onClick={() => handleEscalate(item)}
                  >
                    {escalated ? '已升级督办' : '升级督办'}
                  </button>
                </div>

                <div className="dsh-iui-amc-detail-kv">
                  {item.exposure !== undefined && (
                    <span>
                      风险敞口：<strong className="dsh-iui-amc-tabular">{formatAmount(item.exposure, unit)}</strong>
                    </span>
                  )}
                  {item.daysLeft !== undefined && (
                    <span className={item.daysLeft <= 15 ? 'dsh-iui-amc-overdue' : undefined}>
                      {item.daysLeft < 0
                        ? `已超期 ${Math.abs(item.daysLeft)} 天`
                        : `距到期 ${item.daysLeft} 天`}
                    </span>
                  )}
                  {item.dueDate && <span>到期日：{item.dueDate}</span>}
                  {item.owner && <span>责任人：{item.owner}</span>}
                </div>

                {item.mitigation && (
                  <div className="dsh-iui-amc-cell-sub">缓释措施：{item.mitigation}</div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

export const RiskAlertMatrix = defineComponent({
  name: 'RiskAlertMatrix',
  category: 'domain',
  description:
    'Post-investment and legal risk alert matrix filterable by critical/high/medium severity (statute of limitations, seizure renewal, guarantee lapse, collateral depreciation) with approval-gated amc.escalate_risk escalation.',
  acceptsChildren: false,
  props: riskAlertMatrixPropsSchema,
  render(props, ctx) {
    return (
      <RiskAlertMatrixView
        title={props.title}
        unit={props.unit ?? '元'}
        defaultSeverity={props.defaultSeverity ?? 'ALL'}
        items={props.items}
        onEscalate={(item) => {
          ctx.emitAction(
            'amc.escalate_risk',
            {
              projectCode: props.projectCode,
              itemId: item.id,
              title: item.title,
              severity: item.severity ?? 'medium',
              category: item.category,
              exposure: item.exposure,
              daysLeft: item.daysLeft,
              owner: item.owner,
            },
            'RiskAlertMatrix',
          )
        }}
      />
    )
  },
})

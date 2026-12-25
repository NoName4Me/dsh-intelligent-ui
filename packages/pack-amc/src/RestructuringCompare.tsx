import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { computeNpv, formatPercent } from '@dsh-iui/viz'
import { clamp, formatAmount, formatPct, type AmountUnit } from './utils.js'

const scenarioSchema = z.object({
  id: z.string(),
  name: z.string(),
  strategy: z.string().optional(),
  upfrontCash: z.coerce.number().optional().default(0),
  netRecovery: z.coerce.number(),
  horizonMonths: z.coerce.number().optional().default(18),
  recoveryRate: z.coerce.number().optional(),
  costAndTax: z.coerce.number().optional(),
  certainty: z.enum(['high', 'medium', 'low']).optional().default('medium'),
  cashflows: z.array(z.coerce.number()).optional(),
  keyTerms: z.array(z.string()).optional(),
})

type Scenario = z.infer<typeof scenarioSchema>

const CERTAINTY_META: Record<
  NonNullable<Scenario['certainty']>,
  { label: string; tone: 'positive' | 'warning' | 'danger' }
> = {
  high: { label: '确定性高', tone: 'positive' },
  medium: { label: '确定性中', tone: 'warning' },
  low: { label: '确定性低', tone: 'danger' },
}

const restructuringComparePropsSchema = z.object({
  title: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  totalFaceValue: z.coerce.number().optional(),
  defaultDiscountRate: z.coerce.number().optional().default(8),
  scenarios: z.array(scenarioSchema).default([]),
})

function buildScenarioMonthlyCashflows(s: Scenario): number[] {
  if (s.cashflows && s.cashflows.length > 0) return s.cashflows
  const months = Math.max(1, Math.round(s.horizonMonths ?? 18))
  const upfront = clamp(s.upfrontCash ?? 0, 0, Math.max(0, s.netRecovery))
  const remaining = Math.max(0, s.netRecovery - upfront)
  const cfs = new Array<number>(months + 1).fill(0)
  cfs[0] = upfront
  if (remaining > 0) {
    // Even quarterly-like or uniform monthly recovery across the term
    const perMonth = remaining / months
    for (let m = 1; m <= months; m++) {
      cfs[m] += perMonth
    }
  }
  return cfs
}

function RestructuringCompareView({
  title,
  unit,
  totalFaceValue,
  defaultDiscountRate,
  scenarios,
  onSelectExport,
}: {
  title?: string
  unit: AmountUnit
  totalFaceValue?: number
  defaultDiscountRate: number
  scenarios: Scenario[]
  onSelectExport: (scenario: Scenario & { npv: number }, discountRatePct: number) => void
}) {
  const [discountRatePct, setDiscountRatePct] = useState(() => clamp(defaultDiscountRate, 1, 25))
  const [chosenId, setChosenId] = useState<string | null>(null)

  const evaluated = useMemo(() => {
    const annualRate = discountRatePct / 100
    const monthlyRate = Math.pow(1 + annualRate, 1 / 12) - 1

    const items = scenarios.map((s) => {
      const monthlyCfs = buildScenarioMonthlyCashflows(s)
      const npv = computeNpv(monthlyRate, monthlyCfs)
      const computedRecoveryPct =
        s.recoveryRate !== undefined
          ? s.recoveryRate
          : totalFaceValue && totalFaceValue > 0
            ? (s.netRecovery / totalFaceValue) * 100
            : null
      return { ...s, npv: Number.isFinite(npv) ? npv : 0, computedRecoveryPct }
    })

    let bestId: string | null = null
    let bestNpv = -Infinity
    for (const item of items) {
      if (item.npv > bestNpv) {
        bestNpv = item.npv
        bestId = item.id
      }
    }

    return { items, bestId }
  }, [scenarios, discountRatePct, totalFaceValue])

  const maxNpv = Math.max(1, ...evaluated.items.map((i) => Math.max(0, i.npv)))

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '债务重组方案多维对比'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{title ?? '债务重组方案多维量化对比'}</div>
          <div className="dsh-iui-amc-subtitle">
            拖动年化折现率滑块实时重算各方案 NPV（基于 @dsh-iui/viz computeNpv）并高亮最优解
          </div>
        </div>
        <span className="dsh-iui-badge dsh-iui-badge--info dsh-iui-amc-tabular">
          折现率 {formatPercent(discountRatePct, 1)}
        </span>
      </div>

      <label className="dsh-iui-amc-slider dsh-iui-amc-slider--inline">
        <span className="dsh-iui-amc-slider-head">
          <span>年化折现率（资金成本）</span>
          <strong className="dsh-iui-amc-tabular">{discountRatePct.toFixed(1)}%</strong>
        </span>
        <input
          type="range"
          aria-label="年化折现率"
          min={1}
          max={25}
          step={0.5}
          value={discountRatePct}
          onChange={(e) => setDiscountRatePct(Number(e.target.value))}
        />
      </label>

      {evaluated.items.length === 0 ? (
        <div className="dsh-iui-empty">暂无对比方案</div>
      ) : (
        <div className="dsh-iui-amc-scenarios">
          {evaluated.items.map((item) => {
            const isBest = item.id === evaluated.bestId
            const cert = CERTAINTY_META[item.certainty ?? 'medium']
            const isChosen = chosenId === item.id

            return (
              <article
                key={item.id}
                data-scenario={item.id}
                data-optimal={isBest ? 'true' : 'false'}
                className={`dsh-iui-amc-scenario${isBest ? ' is-optimal' : ''}${
                  isChosen ? ' is-selected' : ''
                }`}
              >
                <div className="dsh-iui-amc-scenario-head">
                  <div>
                    <div className="dsh-iui-amc-scenario-name">{item.name}</div>
                    {item.strategy && (
                      <div className="dsh-iui-amc-cell-sub">{item.strategy}</div>
                    )}
                  </div>
                  <div className="dsh-iui-amc-btn-group">
                    {isBest && (
                      <span className="dsh-iui-badge dsh-iui-badge--positive">NPV 最优</span>
                    )}
                    <span className={`dsh-iui-badge dsh-iui-badge--${cert.tone}`}>
                      {cert.label}
                    </span>
                  </div>
                </div>

                <div className="dsh-iui-amc-scenario-metrics">
                  <div>
                    <span className="dsh-iui-amc-kpi-label">净现值 NPV</span>
                    <strong className="dsh-iui-amc-scenario-npv" data-testid={`npv-${item.id}`}>
                      {formatAmount(item.npv, unit)}
                    </strong>
                  </div>
                  <div>
                    <span className="dsh-iui-amc-kpi-label">本息回收率</span>
                    <strong className="dsh-iui-amc-tabular">
                      {formatPct(item.computedRecoveryPct, 1)}
                    </strong>
                  </div>
                  <div>
                    <span className="dsh-iui-amc-kpi-label">回现周期</span>
                    <strong className="dsh-iui-amc-tabular">{item.horizonMonths} 个月</strong>
                  </div>
                </div>

                <div className="dsh-iui-amc-mini-bar">
                  <span
                    style={{
                      width: `${clamp((item.npv / maxNpv) * 100, 0, 100)}%`,
                      backgroundColor: isBest ? 'var(--dsh-iui-positive)' : 'var(--dsh-iui-accent)',
                    }}
                  />
                </div>

                {item.keyTerms && item.keyTerms.length > 0 && (
                  <ul className="dsh-iui-amc-terms">
                    {item.keyTerms.map((term, idx) => (
                      <li key={idx}>{term}</li>
                    ))}
                  </ul>
                )}

                <div className="dsh-iui-amc-scenario-foot">
                  <span className="dsh-iui-amc-cell-sub dsh-iui-amc-tabular">
                    净回收 {formatAmount(item.netRecovery, unit)}
                    {item.upfrontCash > 0 ? `（首期 ${formatAmount(item.upfrontCash, unit)}）` : ''}
                  </span>
                  <button
                    type="button"
                    className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                    onClick={() => {
                      setChosenId(item.id)
                      onSelectExport(item, discountRatePct)
                    }}
                  >
                    {isChosen ? '已推入底稿审批' : '选定并导出底稿'}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

export const RestructuringCompare = defineComponent({
  name: 'RestructuringCompare',
  category: 'domain',
  description:
    'Quantitative comparison of debt restructuring options (cash discount settlement, extension, debt-for-asset swap, debt-to-equity) with an interactive discount-rate slider powered by @dsh-iui/viz computeNpv, live optimal NPV highlighting, recovery %, horizon, and amc.export_ic_memo export.',
  acceptsChildren: false,
  props: restructuringComparePropsSchema,
  render(props, ctx) {
    return (
      <RestructuringCompareView
        title={props.title}
        unit={props.unit ?? '元'}
        totalFaceValue={props.totalFaceValue}
        defaultDiscountRate={props.defaultDiscountRate ?? 8}
        scenarios={props.scenarios}
        onSelectExport={(scenario, discountRatePct) => {
          ctx.emitAction(
            'amc.export_ic_memo',
            {
              source: 'RestructuringCompare',
              scenarioId: scenario.id,
              scenarioName: scenario.name,
              discountRatePct,
              npv: scenario.npv,
              netRecovery: scenario.netRecovery,
              horizonMonths: scenario.horizonMonths,
            },
            'RestructuringCompare',
          )
        }}
      />
    )
  },
})

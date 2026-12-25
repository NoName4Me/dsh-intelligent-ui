import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  AMC_DEFAULT_DISCLAIMER,
  formatAmount,
  formatPct,
  type AmountUnit,
} from './utils.js'

const categorySchema = z.enum(['corporate', 'retail', 'mixed']).default('corporate')
const stageSchema = z
  .enum(['screening', 'due_diligence', 'ic_review', 'approved', 'disposal'])
  .default('ic_review')

const CATEGORY_LABEL: Record<z.infer<typeof categorySchema>, string> = {
  corporate: '对公不良',
  retail: '个贷不良',
  mixed: '混合资产包',
}

const STAGE_META: Record<
  z.infer<typeof stageSchema>,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'positive' }
> = {
  screening: { label: '初筛立项', tone: 'neutral' },
  due_diligence: { label: '尽职调查', tone: 'info' },
  ic_review: { label: '投决评审', tone: 'warning' },
  approved: { label: '已获批复', tone: 'positive' },
  disposal: { label: '清收处置', tone: 'info' },
}

const icMemoHeaderPropsSchema = z.object({
  projectCode: z.string().optional(),
  title: z.string(),
  category: categorySchema.optional(),
  stage: stageSchema.optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  principal: z.coerce.number(),
  interest: z.coerce.number().optional().default(0),
  acquisitionPrice: z.coerce.number().optional(),
  discountRate: z.coerce.number().optional(),
  irrBase: z.coerce.number().optional(),
  irrDownside: z.coerce.number().optional(),
  irrUpside: z.coerce.number().optional(),
  moic: z.coerce.number().optional(),
  dataAsOf: z.string().optional(),
  source: z.string().optional(),
  disclaimer: z.string().optional(),
  confidential: z.boolean().optional().default(true),
})

type IcMemoHeaderProps = z.infer<typeof icMemoHeaderPropsSchema>

function IcMemoHeaderView({
  props,
  onExport,
}: {
  props: IcMemoHeaderProps
  onExport: () => void
}) {
  const [exported, setExported] = useState(false)
  const unit: AmountUnit = props.unit ?? '元'
  const category = props.category ?? 'corporate'
  const stage = props.stage ?? 'ic_review'
  const stageMeta = STAGE_META[stage]

  const totalDebt = props.principal + (props.interest ?? 0)
  const computedDiscount =
    props.discountRate !== undefined
      ? props.discountRate
      : props.acquisitionPrice !== undefined && totalDebt > 0
        ? (props.acquisitionPrice / totalDebt) * 100
        : undefined

  const handleExport = () => {
    setExported(true)
    onExport()
  }

  return (
    <section className="dsh-iui-amc-card dsh-iui-amc-memo" aria-label={props.title}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-memo-eyebrow">
            {props.projectCode && (
              <span className="dsh-iui-amc-code">{props.projectCode}</span>
            )}
            <span className="dsh-iui-badge dsh-iui-badge--neutral">
              {CATEGORY_LABEL[category]}
            </span>
            <span className={`dsh-iui-badge dsh-iui-badge--${stageMeta.tone}`}>
              {stageMeta.label}
            </span>
            {props.confidential !== false && (
              <span className="dsh-iui-amc-confidential">内部评审</span>
            )}
          </div>
          <h3 className="dsh-iui-amc-memo-title">{props.title}</h3>
        </div>
        <button
          type="button"
          className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
          onClick={handleExport}
        >
          {exported ? '已提交导出审批' : '导出投决底稿'}
        </button>
      </div>

      <div className="dsh-iui-amc-memo-grid">
        <div className="dsh-iui-amc-stat">
          <span className="dsh-iui-amc-stat-label">债权本息合计</span>
          <span className="dsh-iui-amc-stat-value">{formatAmount(totalDebt, unit)}</span>
          <span className="dsh-iui-amc-stat-sub">
            本金 {formatAmount(props.principal, unit)} · 利息{' '}
            {formatAmount(props.interest ?? 0, unit)}
          </span>
        </div>

        <div className="dsh-iui-amc-stat">
          <span className="dsh-iui-amc-stat-label">拟收购价 / 折扣率</span>
          <span className="dsh-iui-amc-stat-value">
            {props.acquisitionPrice !== undefined
              ? formatAmount(props.acquisitionPrice, unit)
              : '—'}
          </span>
          <span className="dsh-iui-amc-stat-sub">
            折扣率 {computedDiscount !== undefined ? formatPct(computedDiscount, 1) : '—'}
            {props.moic !== undefined ? ` · MOIC ${props.moic.toFixed(2)}x` : ''}
          </span>
        </div>

        <div className="dsh-iui-amc-stat dsh-iui-amc-stat--irr">
          <span className="dsh-iui-amc-stat-label">年化 IRR 情景</span>
          <div className="dsh-iui-amc-irr-band">
            <span className="dsh-iui-amc-irr-pill is-down">
              悲观 <strong>{formatPct(props.irrDownside, 1)}</strong>
            </span>
            <span className="dsh-iui-amc-irr-pill is-base">
              基准 <strong>{formatPct(props.irrBase, 1)}</strong>
            </span>
            <span className="dsh-iui-amc-irr-pill is-up">
              乐观 <strong>{formatPct(props.irrUpside, 1)}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="dsh-iui-amc-footnote">
        <div className="dsh-iui-amc-meta-row">
          {props.dataAsOf && <span>数据截至：{props.dataAsOf}</span>}
          {props.source && <span>来源：{props.source}</span>}
        </div>
        <div className="dsh-iui-amc-disclaimer">
          {props.disclaimer ?? AMC_DEFAULT_DISCLAIMER}
        </div>
      </div>
    </section>
  )
}

export const IcMemoHeader = defineComponent({
  name: 'IcMemoHeader',
  category: 'domain',
  description:
    'Investment Committee (IC) / due-diligence memo header summarizing asset pool category, total debt (principal + interest), acquisition price & discount rate, base/downside/upside IRR, data lineage, disclaimer, and approval-gated memo export.',
  acceptsChildren: false,
  props: icMemoHeaderPropsSchema,
  render(props, ctx) {
    const totalDebt = props.principal + (props.interest ?? 0)
    const discountRate =
      props.discountRate ??
      (props.acquisitionPrice !== undefined && totalDebt > 0
        ? Number(((props.acquisitionPrice / totalDebt) * 100).toFixed(2))
        : undefined)

    return (
      <IcMemoHeaderView
        props={props}
        onExport={() => {
          ctx.emitAction(
            'amc.export_ic_memo',
            {
              projectCode: props.projectCode,
              title: props.title,
              category: props.category ?? 'corporate',
              stage: props.stage ?? 'ic_review',
              totalDebt,
              acquisitionPrice: props.acquisitionPrice,
              discountRate,
              irrBase: props.irrBase,
              irrDownside: props.irrDownside,
              irrUpside: props.irrUpside,
              dataAsOf: props.dataAsOf,
              source: props.source,
            },
            'IcMemoHeader',
          )
        }}
      />
    )
  },
})

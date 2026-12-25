import { useMemo } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  ChartFrame,
  ReferenceLine,
  VIZ_PALETTE,
  computeWaterfallSteps,
  createLinearScale,
  niceDomain,
  niceTicks,
  type WaterfallStepInput,
} from '@dsh-iui/viz'
import { formatAmount, formatPct, type AmountUnit } from './utils.js'

const waterfallItemSchema = z.object({
  id: z.string().optional(),
  label: z.string(),
  amount: z.coerce.number(),
  category: z
    .enum(['tax_fee', 'statutory', 'senior_lien', 'junior_lien', 'ordinary', 'legal', 'other'])
    .optional()
    .default('other'),
  claimAmount: z.coerce.number().optional(),
  payoutRatio: z.coerce.number().optional(),
  note: z.string().optional(),
})

type WaterfallItem = z.infer<typeof waterfallItemSchema>

const CATEGORY_COLOR: Record<NonNullable<WaterfallItem['category']>, string> = {
  tax_fee: VIZ_PALETTE[2],
  statutory: '#dc2626',
  senior_lien: VIZ_PALETTE[0],
  junior_lien: VIZ_PALETTE[3],
  ordinary: VIZ_PALETTE[4],
  legal: VIZ_PALETTE[5],
  other: '#64748b',
}

const CATEGORY_LABEL: Record<NonNullable<WaterfallItem['category']>, string> = {
  tax_fee: '税费/拍卖评估费',
  statutory: '法定优先权',
  senior_lien: '一顺位抵押受偿',
  junior_lien: '顺位抵押受偿',
  ordinary: '普通债权',
  legal: '诉讼执行费',
  other: '其他扣减',
}

const recoveryWaterfallPropsSchema = z.object({
  title: z.string().optional(),
  subtitle: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  grossProceeds: z.coerce.number(),
  deductions: z.array(waterfallItemSchema).default([]),
  targetRecovery: z.coerce.number().optional(),
  investmentCost: z.coerce.number().optional(),
  ordinaryClaimTotal: z.coerce.number().optional(),
  height: z.coerce.number().optional().default(270),
})

function truncateShort(text: string, maxLen = 7): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text
}

function RecoveryWaterfallView({
  title,
  subtitle,
  unit,
  grossProceeds,
  deductions,
  targetRecovery,
  investmentCost,
  ordinaryClaimTotal,
  height,
}: {
  title?: string
  subtitle?: string
  unit: AmountUnit
  grossProceeds: number
  deductions: WaterfallItem[]
  targetRecovery?: number
  investmentCost?: number
  ordinaryClaimTotal?: number
  height: number
}) {
  const { waterfall, badges, netRemaining, moic, ordinaryPayoutRate } = useMemo(() => {
    const inputs: WaterfallStepInput[] = [
      { id: 'gross', label: '变现总额', value: grossProceeds, kind: 'start' },
      ...deductions.map((d, idx) => ({
        id: d.id ?? `ded-${idx}`,
        label: d.label,
        value: -Math.abs(d.amount),
        kind: 'delta' as const,
        category: d.category,
        note: d.note,
      })),
      { id: 'net', label: '普通/剩余', kind: 'total' },
    ]

    const result = computeWaterfallSteps(inputs)
    const remaining = Math.max(0, result.finalTotal)

    const computedBadges = deductions.map((d) => {
      const ratio =
        d.payoutRatio !== undefined
          ? d.payoutRatio
          : d.claimAmount && d.claimAmount > 0
            ? Math.min(100, (Math.abs(d.amount) / d.claimAmount) * 100)
            : grossProceeds > 0
              ? (Math.abs(d.amount) / grossProceeds) * 100
              : null
      const ratioMode =
        d.payoutRatio !== undefined || (d.claimAmount !== undefined && d.claimAmount > 0)
          ? '受偿率'
          : '占比'
      return {
        label: d.label,
        category: d.category ?? 'other',
        amount: Math.abs(d.amount),
        ratio,
        ratioMode,
      }
    })

    const computedMoic =
      investmentCost && investmentCost > 0 ? remaining / investmentCost : null
    const ordRate =
      ordinaryClaimTotal && ordinaryClaimTotal > 0
        ? Math.min(100, (remaining / ordinaryClaimTotal) * 100)
        : null

    return {
      waterfall: result,
      badges: computedBadges,
      netRemaining: remaining,
      moic: computedMoic,
      ordinaryPayoutRate: ordRate,
    }
  }, [grossProceeds, deductions, investmentCost, ordinaryClaimTotal])

  const viewWidth = 640
  const viewHeight = height
  const padL = 62
  const padR = 20
  const padT = 28
  const padB = 46
  const plotW = viewWidth - padL - padR
  const plotH = viewHeight - padT - padB

  const maxCandidate = Math.max(waterfall.max, targetRecovery ?? 0, grossProceeds, 1)
  const minCandidate = Math.min(waterfall.min, 0)
  const [dMin, dMax] = niceDomain(minCandidate, maxCandidate, 0.12)
  const yScale = createLinearScale([dMin, dMax], [padT + plotH, padT])
  const yTicks = niceTicks(dMin, dMax, 5)
  const zeroY = yScale(0)

  const count = Math.max(1, waterfall.steps.length)
  const slotW = plotW / count
  const barW = Math.min(58, Math.max(20, slotW * 0.58))

  return (
    <div className="dsh-iui-amc-waterfall-shell">
      <ChartFrame
        title={title ?? '清收分配与优先受偿瀑布'}
        subtitle={
          subtitle ??
          `处置变现总额 ${formatAmount(grossProceeds, unit)} · 剩余可分配 ${formatAmount(netRemaining, unit)}`
        }
        height={height}
        viewWidth={viewWidth}
        viewHeight={viewHeight}
        headerRight={
          <div className="dsh-iui-amc-btn-group">
            {ordinaryPayoutRate !== null && (
              <span className="dsh-iui-badge dsh-iui-badge--info">
                普通债权清偿率 {formatPct(ordinaryPayoutRate, 1)}
              </span>
            )}
            {moic !== null && (
              <span className="dsh-iui-badge dsh-iui-badge--positive">
                MOIC {moic.toFixed(2)}x
              </span>
            )}
          </div>
        }
        empty={grossProceeds <= 0 && deductions.length === 0}
        emptyText="暂无清收分配数据"
        footer={
          badges.length > 0 ? (
            <div className="dsh-iui-amc-payout-badges" role="list" aria-label="各顺位受偿率">
              {badges.map((b, i) => (
                <span
                  key={`${b.label}-${i}`}
                  role="listitem"
                  className="dsh-iui-amc-payout-badge"
                >
                  <span
                    className="dsh-iui-amc-legend-dot"
                    style={{ backgroundColor: CATEGORY_COLOR[b.category] }}
                  />
                  <span>{b.label}</span>
                  <strong className="dsh-iui-amc-tabular">
                    {formatAmount(b.amount, unit)}
                  </strong>
                  {b.ratio !== null && (
                    <span className="dsh-iui-amc-payout-ratio">
                      {b.ratioMode} {formatPct(b.ratio, 1)}
                    </span>
                  )}
                </span>
              ))}
            </div>
          ) : undefined
        }
      >
        {/* Grid lines & Y ticks */}
        {yTicks.map((tick) => {
          const ty = yScale(tick)
          return (
            <g key={tick}>
              <line
                x1={padL}
                x2={viewWidth - padR}
                y1={ty}
                y2={ty}
                stroke="var(--dsh-iui-hairline, rgba(15,23,42,0.08))"
                strokeWidth={tick === 0 ? 1.2 : 0.8}
              />
              <text
                x={padL - 8}
                y={ty}
                dominantBaseline="central"
                textAnchor="end"
                fontSize={10}
                fill="var(--dsh-iui-text-muted, #64748b)"
                className="dsh-iui-amc-tabular"
              >
                {formatAmount(tick, unit)}
              </text>
            </g>
          )
        })}

        {/* Target recovery reference line */}
        {targetRecovery !== undefined && targetRecovery > 0 && (
          <ReferenceLine
            orientation="horizontal"
            position={yScale(targetRecovery)}
            start={padL}
            end={viewWidth - padR}
            label={`目标 ${formatAmount(targetRecovery, unit)}`}
            color="var(--dsh-iui-positive, #059669)"
            labelAlign="end"
          />
        )}

        {/* Connectors & bars */}
        {waterfall.steps.map((step, idx) => {
          const cx = padL + slotW * idx + slotW / 2
          const x = cx - barW / 2
          const yTop = yScale(step.top)
          const yBot = yScale(step.bottom)
          const h = Math.max(2, Math.abs(yBot - yTop))
          const next = waterfall.steps[idx + 1]
          const connectorY = yScale(step.end)

          const fill =
            step.kind === 'start'
              ? VIZ_PALETTE[0]
              : step.kind === 'total'
                ? step.end >= 0
                  ? VIZ_PALETTE[1]
                  : '#dc2626'
                : CATEGORY_COLOR[(step.category as NonNullable<WaterfallItem['category']>) ?? 'other'] ??
                  VIZ_PALETTE[2]

          const valLabel = step.isTotal
            ? formatAmount(step.end, unit)
            : formatAmount(Math.abs(step.value), unit)

          return (
            <g key={step.id}>
              {next && (
                <line
                  x1={x + barW}
                  x2={padL + slotW * (idx + 1) + slotW / 2 - barW / 2}
                  y1={connectorY}
                  y2={connectorY}
                  stroke="var(--dsh-iui-border-strong, #94a3b8)"
                  strokeWidth={0.9}
                  strokeDasharray="3 3"
                />
              )}
              <rect
                x={x}
                y={yTop}
                width={barW}
                height={h}
                rx={4}
                fill={fill}
                fillOpacity={step.isTotal ? 0.92 : 0.82}
              >
                <title>
                  {step.label}
                  {step.category ? ` (${CATEGORY_LABEL[step.category as NonNullable<WaterfallItem['category']>] ?? step.category})` : ''}
                  : {valLabel}
                </title>
              </rect>
              <text
                x={cx}
                y={Math.max(12, yTop - 6)}
                textAnchor="middle"
                fontSize={10}
                fontWeight={600}
                fill="var(--dsh-iui-text, #0f172a)"
                className="dsh-iui-amc-tabular"
              >
                {step.isTotal ? valLabel : `-${valLabel}`}
              </text>
              <text
                x={cx}
                y={Math.max(zeroY, padT + plotH) + 18}
                textAnchor="middle"
                fontSize={10.5}
                fill="var(--dsh-iui-text-secondary, #475569)"
              >
                {truncateShort(step.label, 8)}
              </text>
            </g>
          )
        })}
      </ChartFrame>
    </div>
  )
}

export const RecoveryWaterfall = defineComponent({
  name: 'RecoveryWaterfall',
  category: 'domain',
  description:
    'Priority-of-payment recovery waterfall powered by @dsh-iui/viz computeWaterfallSteps & ChartFrame. Breaks down gross realization proceeds across tax/auction fees, statutory priorities (construction/employee), senior & junior liens, and ordinary creditor payout ratios with badges.',
  acceptsChildren: false,
  props: recoveryWaterfallPropsSchema,
  render(props) {
    return (
      <RecoveryWaterfallView
        title={props.title}
        subtitle={props.subtitle}
        unit={props.unit ?? '元'}
        grossProceeds={props.grossProceeds}
        deductions={props.deductions}
        targetRecovery={props.targetRecovery}
        investmentCost={props.investmentCost}
        ordinaryClaimTotal={props.ordinaryClaimTotal}
        height={props.height ?? 270}
      />
    )
  },
})

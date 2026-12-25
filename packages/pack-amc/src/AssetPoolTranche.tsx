import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { computeIrr, formatPercent, VIZ_PALETTE } from '@dsh-iui/viz'
import {
  buildMonthlyCashflows,
  clamp,
  formatAmount,
  formatPct,
  safeNumber,
  toAnnualRatePct,
  type AmountUnit,
} from './utils.js'

const assetRowSchema = z
  .object({
    id: z.string().optional(),
    // Corporate fields
    debtor: z.string().optional(),
    label: z.string().optional(),
    collateralType: z.string().optional(),
    appraisedValue: z.coerce.number().optional(),
    judicialStage: z.string().optional(),
    // Retail batch fields
    ageBucket: z.string().optional(),
    region: z.string().optional(),
    channel: z.string().optional(),
    count: z.coerce.number().optional(),
    recoveryRate: z.coerce.number().optional(),
    // Shared monetary fields
    faceValue: z.coerce.number().optional(),
    principal: z.coerce.number().optional(),
    interest: z.coerce.number().optional(),
    expectedRecovery: z.coerce.number().optional(),
    priority: z.string().optional(),
  })
  .passthrough()

type AssetRow = z.infer<typeof assetRowSchema>

function rowFaceValue(row: AssetRow): number {
  if (typeof row.faceValue === 'number' && Number.isFinite(row.faceValue)) return row.faceValue
  return safeNumber(row.principal, 0) + safeNumber(row.interest, 0)
}

function rowGrossRecovery(row: AssetRow): number {
  if (typeof row.expectedRecovery === 'number' && Number.isFinite(row.expectedRecovery)) {
    return row.expectedRecovery
  }
  const face = rowFaceValue(row)
  if (typeof row.recoveryRate === 'number' && Number.isFinite(row.recoveryRate)) {
    return face * (row.recoveryRate / 100)
  }
  if (typeof row.appraisedValue === 'number' && Number.isFinite(row.appraisedValue)) {
    return row.appraisedValue * 0.65
  }
  return face * 0.35
}

const assetPoolTranchePropsSchema = z.object({
  title: z.string().optional(),
  mode: z.enum(['corporate', 'retail']).optional().default('corporate'),
  unit: z.enum(['元', '万元']).optional().default('元'),
  rows: z.array(assetRowSchema).default([]),
  defaultDiscountRate: z.coerce.number().optional().default(30),
  defaultHorizonMonths: z.coerce.number().optional().default(24),
  defaultCostRate: z.coerce.number().optional().default(8),
  totalFaceValue: z.coerce.number().optional(),
  expectedRecoveryTotal: z.coerce.number().optional(),
  dataAsOf: z.string().optional(),
})

function AssetPoolTrancheView({
  title,
  mode,
  unit,
  rows,
  defaultDiscountRate,
  defaultHorizonMonths,
  defaultCostRate,
  overrideTotalFace,
  overrideExpectedRecovery,
  dataAsOf,
  onInspectRow,
}: {
  title?: string
  mode: 'corporate' | 'retail'
  unit: AmountUnit
  rows: AssetRow[]
  defaultDiscountRate: number
  defaultHorizonMonths: number
  defaultCostRate: number
  overrideTotalFace?: number
  overrideExpectedRecovery?: number
  dataAsOf?: string
  onInspectRow: (row: AssetRow, index: number) => void
}) {
  const [discountRate, setDiscountRate] = useState(() => clamp(defaultDiscountRate, 5, 95))
  const [horizonMonths, setHorizonMonths] = useState(() => clamp(Math.round(defaultHorizonMonths), 3, 60))
  const [costRate, setCostRate] = useState(() => clamp(defaultCostRate, 0, 35))
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)

  const summary = useMemo(() => {
    const sumFace = rows.reduce((acc, r) => acc + rowFaceValue(r), 0)
    const sumGross = rows.reduce((acc, r) => acc + rowGrossRecovery(r), 0)
    const totalFace = overrideTotalFace ?? sumFace
    const grossRecovery = overrideExpectedRecovery ?? sumGross
    const acquisitionCost = totalFace * (discountRate / 100)
    const collectionCost = grossRecovery * (costRate / 100)
    const netRecovery = Math.max(0, grossRecovery - collectionCost)
    const moic = acquisitionCost > 0 ? netRecovery / acquisitionCost : null
    const monthlyCfs = buildMonthlyCashflows(acquisitionCost, netRecovery, horizonMonths)
    const irrMonthly = acquisitionCost > 0 ? computeIrr(monthlyCfs) : null
    const irrAnnual = toAnnualRatePct(irrMonthly)
    const grossRecoveryPct = totalFace > 0 ? (grossRecovery / totalFace) * 100 : null
    const totalAccounts = rows.reduce((acc, r) => acc + (r.count ?? 1), 0)

    return {
      totalFace,
      grossRecovery,
      acquisitionCost,
      collectionCost,
      netRecovery,
      moic,
      irrAnnual,
      grossRecoveryPct,
      totalAccounts,
    }
  }, [rows, overrideTotalFace, overrideExpectedRecovery, discountRate, horizonMonths, costRate])

  const isCorporate = mode === 'corporate'

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '资产包分层台账与折价试算'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">
            {title ?? (isCorporate ? '对公资产包分层台账与折价试算' : '个贷不良批量包分层与回收试算')}
          </div>
          <div className="dsh-iui-amc-subtitle">
            {isCorporate ? '对公单户/分层模式' : '个贷批量催收模式'} · 共 {summary.totalAccounts} 户/笔
            {dataAsOf ? ` · 截至 ${dataAsOf}` : ''}
          </div>
        </div>
        <span className={`dsh-iui-badge dsh-iui-badge--${isCorporate ? 'info' : 'neutral'}`}>
          {isCorporate ? '对公模式' : '个贷模式'}
        </span>
      </div>

      {/* Live calculated KPI strip */}
      <div className="dsh-iui-amc-kpi-row">
        <div className="dsh-iui-amc-kpi">
          <span className="dsh-iui-amc-kpi-label">拟收购成本</span>
          <strong className="dsh-iui-amc-kpi-val" data-testid="amc-acq-cost">
            {formatAmount(summary.acquisitionCost, unit)}
          </strong>
          <span className="dsh-iui-amc-kpi-sub">
            {(discountRate / 10).toFixed(2)}折 / 本息 {formatAmount(summary.totalFace, unit)}
          </span>
        </div>
        <div className="dsh-iui-amc-kpi">
          <span className="dsh-iui-amc-kpi-label">净回收现金</span>
          <strong className="dsh-iui-amc-kpi-val" data-testid="amc-net-recovery">
            {formatAmount(summary.netRecovery, unit)}
          </strong>
          <span className="dsh-iui-amc-kpi-sub">
            扣除清收费 {formatAmount(summary.collectionCost, unit)}
          </span>
        </div>
        <div className="dsh-iui-amc-kpi">
          <span className="dsh-iui-amc-kpi-label">MOIC</span>
          <strong className="dsh-iui-amc-kpi-val" data-testid="amc-moic">
            {summary.moic !== null ? `${summary.moic.toFixed(2)}x` : '—'}
          </strong>
          <span className="dsh-iui-amc-kpi-sub">
            毛回收率 {formatPct(summary.grossRecoveryPct, 1)}
          </span>
        </div>
        <div className="dsh-iui-amc-kpi">
          <span className="dsh-iui-amc-kpi-label">年化 IRR</span>
          <strong
            className="dsh-iui-amc-kpi-val"
            data-testid="amc-irr"
            style={{
              color:
                summary.irrAnnual === null
                  ? undefined
                  : summary.irrAnnual >= 15
                    ? 'var(--dsh-iui-positive)'
                    : summary.irrAnnual >= 8
                      ? 'var(--dsh-iui-accent)'
                      : 'var(--dsh-iui-danger)',
            }}
          >
            {summary.irrAnnual !== null ? formatPercent(summary.irrAnnual, 1) : '—'}
          </strong>
          <span className="dsh-iui-amc-kpi-sub">处置周期 {horizonMonths} 个月</span>
        </div>
      </div>

      {/* Interactive underwriting sliders */}
      <div className="dsh-iui-amc-sliders">
        <label className="dsh-iui-amc-slider">
          <span className="dsh-iui-amc-slider-head">
            <span>收购折扣率</span>
            <strong className="dsh-iui-amc-tabular">{discountRate.toFixed(1)}%</strong>
          </span>
          <input
            type="range"
            aria-label="收购折扣率"
            min={5}
            max={95}
            step={0.5}
            value={discountRate}
            onChange={(e) => setDiscountRate(Number(e.target.value))}
          />
        </label>

        <label className="dsh-iui-amc-slider">
          <span className="dsh-iui-amc-slider-head">
            <span>预计处置周期</span>
            <strong className="dsh-iui-amc-tabular">{horizonMonths} 个月</strong>
          </span>
          <input
            type="range"
            aria-label="预计处置周期"
            min={3}
            max={60}
            step={1}
            value={horizonMonths}
            onChange={(e) => setHorizonMonths(Number(e.target.value))}
          />
        </label>

        <label className="dsh-iui-amc-slider">
          <span className="dsh-iui-amc-slider-head">
            <span>清收费用率</span>
            <strong className="dsh-iui-amc-tabular">{costRate.toFixed(1)}%</strong>
          </span>
          <input
            type="range"
            aria-label="清收费用率"
            min={0}
            max={35}
            step={0.5}
            value={costRate}
            onChange={(e) => setCostRate(Number(e.target.value))}
          />
        </label>
      </div>

      {/* Dual-mode tranche table */}
      {rows.length === 0 ? (
        <div className="dsh-iui-empty">暂无资产包明细（可传入 rows 或 dataset(&quot;id&quot;)）</div>
      ) : (
        <div className="dsh-iui-amc-table-wrap">
          <table className="dsh-iui-amc-table">
            <thead>
              {isCorporate ? (
                <tr>
                  <th>债务人 / 分层</th>
                  <th>抵押类型</th>
                  <th className="is-num">未偿本息</th>
                  <th className="is-num">估值</th>
                  <th>司法阶段</th>
                  <th className="is-num">预计回收</th>
                </tr>
              ) : (
                <tr>
                  <th>账龄分层</th>
                  <th>地区</th>
                  <th>催收渠道</th>
                  <th className="is-num">户数</th>
                  <th className="is-num">未偿本息</th>
                  <th className="is-num">回收率</th>
                </tr>
              )}
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const face = rowFaceValue(row)
                const gross = rowGrossRecovery(row)
                const rate =
                  row.recoveryRate !== undefined
                    ? row.recoveryRate
                    : face > 0
                      ? (gross / face) * 100
                      : 0
                const isSelected = selectedIdx === idx
                const primaryName = isCorporate
                  ? row.debtor ?? row.label ?? row.id ?? `资产-${idx + 1}`
                  : row.ageBucket ?? row.label ?? row.id ?? `分层-${idx + 1}`

                return (
                  <tr
                    key={row.id ?? `${primaryName}-${idx}`}
                    className={isSelected ? 'is-selected' : undefined}
                    onClick={() => {
                      setSelectedIdx(idx)
                      onInspectRow(row, idx)
                    }}
                  >
                    <td>
                      <div className="dsh-iui-amc-cell-primary">{primaryName}</div>
                      {!isCorporate && row.label && row.ageBucket && (
                        <div className="dsh-iui-amc-cell-sub">{row.label}</div>
                      )}
                    </td>
                    {isCorporate ? (
                      <>
                        <td>{row.collateralType ?? '信用/无抵押'}</td>
                        <td className="is-num">{formatAmount(face, unit)}</td>
                        <td className="is-num">
                          {row.appraisedValue !== undefined
                            ? formatAmount(row.appraisedValue, unit)
                            : '—'}
                        </td>
                        <td>
                          {row.judicialStage ? (
                            <span className="dsh-iui-badge dsh-iui-badge--neutral">
                              {row.judicialStage}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="is-num">
                          <span>{formatAmount(gross, unit)}</span>
                          <div className="dsh-iui-amc-mini-bar">
                            <span
                              style={{
                                width: `${clamp(rate, 0, 100)}%`,
                                backgroundColor: VIZ_PALETTE[0],
                              }}
                            />
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{row.region ?? '全国'}</td>
                        <td>
                          <span className="dsh-iui-badge dsh-iui-badge--neutral">
                            {row.channel ?? '委外'}
                          </span>
                        </td>
                        <td className="is-num">{row.count ?? 1}</td>
                        <td className="is-num">{formatAmount(face, unit)}</td>
                        <td className="is-num">
                          <span>{formatPercent(rate, 1)}</span>
                          <div className="dsh-iui-amc-mini-bar">
                            <span
                              style={{
                                width: `${clamp(rate, 0, 100)}%`,
                                backgroundColor: VIZ_PALETTE[1],
                              }}
                            />
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export const AssetPoolTranche = defineComponent({
  name: 'AssetPoolTranche',
  category: 'domain',
  description:
    'Dual-mode (corporate single-name/tranche & retail batch collection) asset pool ledger supporting dataset() rows, with live interactive sliders for acquisition discount %, disposal horizon (months), and collection cost %, recomputing acquisition cost, net recovery, MOIC, and annualized IRR via @dsh-iui/viz computeIrr.',
  acceptsChildren: false,
  props: assetPoolTranchePropsSchema,
  render(props, ctx) {
    return (
      <AssetPoolTrancheView
        title={props.title}
        mode={props.mode ?? 'corporate'}
        unit={props.unit ?? '元'}
        rows={props.rows}
        defaultDiscountRate={props.defaultDiscountRate ?? 30}
        defaultHorizonMonths={props.defaultHorizonMonths ?? 24}
        defaultCostRate={props.defaultCostRate ?? 8}
        overrideTotalFace={props.totalFaceValue}
        overrideExpectedRecovery={props.expectedRecoveryTotal}
        dataAsOf={props.dataAsOf}
        onInspectRow={(row, index) => {
          ctx.emitAction(
            'amc.inspect_asset',
            {
              id: row.id ?? `row-${index}`,
              label: row.debtor ?? row.ageBucket ?? row.label ?? `资产-${index + 1}`,
              mode: props.mode ?? 'corporate',
              faceValue: rowFaceValue(row),
              expectedRecovery: rowGrossRecovery(row),
              judicialStage: row.judicialStage,
              channel: row.channel,
              region: row.region,
            },
            'AssetPoolTranche',
          )
        }}
      />
    )
  },
})

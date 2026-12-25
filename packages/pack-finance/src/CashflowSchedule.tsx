import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import {
  ChartFrame,
  ReferenceLine,
  VIZ_PALETTE,
  computeIrr,
  computeNpv,
  createLinearScale,
  formatCny,
  formatCurrency,
  formatPercent,
  niceDomain,
  niceTicks,
} from '@dsh-iui/viz'
import { computePaybackPeriod } from './utils.js'

const periodSchema = z.object({
  label: z.string(),
  inflow: z.coerce.number().optional().default(0),
  outflow: z.coerce.number().optional().default(0),
  principal: z.coerce.number().optional(),
  interest: z.coerce.number().optional(),
  endingBalance: z.coerce.number().optional(),
})

type PeriodItem = z.infer<typeof periodSchema>

interface CashflowViewProps {
  title: string
  currency: string
  discountRate: number
  initialOutflow?: number
  periods: PeriodItem[]
  defaultView: 'table' | 'chart' | 'both'
  dataAsOf?: string
  source?: string
}

function formatMoney(val: number, currency: string): string {
  const code = currency.toUpperCase()
  if (code === 'CNY' || code === 'RMB' || code === 'CNH') {
    return formatCny(val, { digits: Math.abs(val) >= 1e6 ? 1 : 0 })
  }
  return formatCurrency(val, code, { digits: Math.abs(val) >= 1e3 ? 1 : 0 })
}

function CashflowView({
  title,
  currency,
  discountRate: initialRate,
  initialOutflow,
  periods,
  defaultView,
  dataAsOf,
  source,
}: CashflowViewProps) {
  const [ratePct, setRatePct] = useState<number>(initialRate)
  const [viewMode, setViewMode] = useState<'table' | 'chart' | 'both'>(defaultView)

  const cashflowSeries = useMemo(() => {
    const t0 = initialOutflow !== undefined ? -Math.abs(initialOutflow) : 0
    const rows: Array<{
      label: string
      inflow: number
      outflow: number
      net: number
      pv: number
      cumulative: number
      principal?: number
      interest?: number
      endingBalance?: number
    }> = []

    const rawFlows: number[] = []
    if (initialOutflow !== undefined && initialOutflow !== 0) {
      rawFlows.push(t0)
      rows.push({
        label: 'T0',
        inflow: 0,
        outflow: Math.abs(initialOutflow),
        net: t0,
        pv: t0,
        cumulative: t0,
      })
    }

    const r = ratePct / 100
    let cumulative = initialOutflow !== undefined && initialOutflow !== 0 ? t0 : 0

    for (let i = 0; i < periods.length; i++) {
      const p = periods[i]
      const net = p.inflow - p.outflow
      const t = initialOutflow !== undefined && initialOutflow !== 0 ? i + 1 : i
      const pv = r > -1 ? net / Math.pow(1 + r, t) : NaN
      cumulative += net
      rawFlows.push(net)
      rows.push({
        label: p.label,
        inflow: p.inflow,
        outflow: p.outflow,
        net,
        pv,
        cumulative,
        principal: p.principal,
        interest: p.interest,
        endingBalance: p.endingBalance,
      })
    }

    const npv = computeNpv(r, rawFlows)
    const irr = computeIrr(rawFlows)
    const payback = computePaybackPeriod(rawFlows)
    return { rows, rawFlows, npv, irr, payback }
  }, [periods, initialOutflow, ratePct])

  const hasAmortization = periods.some(
    (p) => p.principal !== undefined || p.interest !== undefined || p.endingBalance !== undefined,
  )

  const chartHeight = 220
  const viewWidth = 640
  const padLeft = 56
  const padRight = 16
  const padTop = 14
  const padBottom = 26
  const innerW = viewWidth - padLeft - padRight
  const innerH = chartHeight - padTop - padBottom

  const [yMin, yMax] = useMemo(() => {
    let lo = 0
    let hi = 0
    for (const r of cashflowSeries.rows) {
      if (r.net < lo) lo = r.net
      if (r.net > hi) hi = r.net
    }
    if (lo === hi) return [-10, 10]
    return niceDomain(lo, hi, 0.08)
  }, [cashflowSeries.rows])

  const yScale = useMemo(
    () => createLinearScale([yMin, yMax], [padTop + innerH, padTop]),
    [yMin, yMax, padTop, innerH],
  )
  const yTicks = useMemo(() => niceTicks(yMin, yMax, 4), [yMin, yMax])
  const zeroY = yScale(0)
  const slotW = cashflowSeries.rows.length > 0 ? innerW / cashflowSeries.rows.length : innerW
  const barW = Math.max(6, Math.min(34, slotW * 0.56))

  return (
    <div className="dsh-iui-fin-card">
      <div className="dsh-iui-fin-header">
        <div className="dsh-iui-fin-titles">
          <div className="dsh-iui-fin-title">{title}</div>
          <div className="dsh-iui-fin-subtitle">
            共 {cashflowSeries.rows.length} 期 · 货币 {currency}
          </div>
        </div>
        <div className="dsh-iui-fin-segmented" role="group" aria-label="视图切换">
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${viewMode === 'both' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'both'}
            onClick={() => setViewMode('both')}
          >
            图文
          </button>
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${viewMode === 'table' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
          >
            表格
          </button>
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${viewMode === 'chart' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'chart'}
            onClick={() => setViewMode('chart')}
          >
            柱状图
          </button>
        </div>
      </div>

      {/* Discount rate slider */}
      <div className="dsh-iui-fin-rate-row">
        <label htmlFor="dsh-fin-discount-rate" className="dsh-iui-fin-rate-label">
          折现率
        </label>
        <input
          id="dsh-fin-discount-rate"
          type="range"
          className="dsh-iui-fin-slider"
          min={0}
          max={25}
          step={0.5}
          value={ratePct}
          aria-label="折现率"
          data-testid="cashflow-rate-slider"
          onChange={(e) => setRatePct(Number(e.target.value))}
        />
        <span className="dsh-iui-fin-rate-val" data-testid="cashflow-rate-value">
          {formatPercent(ratePct, 1)}
        </span>
      </div>

      {/* Live NPV / IRR / Payback summary */}
      <div className="dsh-iui-fin-kpi-strip">
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">净现值 (NPV)</span>
          <span
            className={`dsh-iui-fin-kpi-value ${
              Number.isFinite(cashflowSeries.npv)
                ? cashflowSeries.npv >= 0
                  ? 'dsh-iui-fin-pos'
                  : 'dsh-iui-fin-neg'
                : ''
            }`}
            data-testid="cashflow-npv"
          >
            {Number.isFinite(cashflowSeries.npv) ? formatMoney(cashflowSeries.npv, currency) : '—'}
          </span>
        </div>
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">内部收益率 (IRR)</span>
          <span className="dsh-iui-fin-kpi-value" data-testid="cashflow-irr">
            {cashflowSeries.irr !== null ? formatPercent(cashflowSeries.irr * 100, 2) : '—'}
          </span>
        </div>
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">静态回收期</span>
          <span className="dsh-iui-fin-kpi-value" data-testid="cashflow-payback">
            {cashflowSeries.payback !== null ? `${cashflowSeries.payback.toFixed(2)} 期` : '未回收'}
          </span>
        </div>
      </div>

      {(viewMode === 'chart' || viewMode === 'both') && (
        <ChartFrame
          ariaLabel={`${title} 净现金流柱状图`}
          height={chartHeight}
          viewWidth={viewWidth}
          viewHeight={chartHeight}
          empty={cashflowSeries.rows.length === 0}
        >
          {yTicks.map((tick) => {
            const y = yScale(tick)
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={viewWidth - padRight}
                  y2={y}
                  stroke="var(--dsh-iui-hairline, rgba(15, 23, 42, 0.08))"
                />
                <text
                  x={padLeft - 6}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize={10}
                  fill="var(--dsh-iui-text-muted, #64748b)"
                  className="dsh-iui-fin-num"
                >
                  {formatMoney(tick, currency)}
                </text>
              </g>
            )
          })}
          <ReferenceLine
            orientation="horizontal"
            position={zeroY}
            start={padLeft}
            end={viewWidth - padRight}
            color="var(--dsh-iui-border-strong, rgba(15, 23, 42, 0.25))"
            dashArray=""
            strokeWidth={1}
          />
          {cashflowSeries.rows.map((r, i) => {
            const cx = padLeft + (i + 0.5) * slotW
            const yVal = yScale(r.net)
            const top = Math.min(yVal, zeroY)
            const barH = Math.max(1.5, Math.abs(zeroY - yVal))
            const fill = r.net >= 0 ? VIZ_PALETTE[1] : '#dc2626'
            return (
              <g key={`${r.label}-${i}`} data-testid="cashflow-bar">
                <rect
                  x={cx - barW / 2}
                  y={top}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={fill}
                  fillOpacity={0.85}
                >
                  <title>{`${r.label}: ${formatMoney(r.net, currency)}`}</title>
                </rect>
                <text
                  x={cx}
                  y={chartHeight - 8}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--dsh-iui-text-muted, #64748b)"
                  className="dsh-iui-fin-num"
                >
                  {r.label}
                </text>
              </g>
            )
          })}
        </ChartFrame>
      )}

      {(viewMode === 'table' || viewMode === 'both') && (
        <div className="dsh-iui-fin-table-wrap">
          <table className="dsh-iui-fin-table" data-testid="cashflow-table">
            <thead>
              <tr>
                <th>期间</th>
                <th>流入</th>
                <th>流出</th>
                <th>净现金流</th>
                <th>折现值 (PV)</th>
                <th>累计净现金流</th>
                {hasAmortization && <th>本金</th>}
                {hasAmortization && <th>利息</th>}
              </tr>
            </thead>
            <tbody>
              {cashflowSeries.rows.map((r, i) => (
                <tr key={`${r.label}-${i}`}>
                  <td>{r.label}</td>
                  <td>{formatMoney(r.inflow, currency)}</td>
                  <td>{formatMoney(r.outflow, currency)}</td>
                  <td className={r.net >= 0 ? 'dsh-iui-fin-pos' : 'dsh-iui-fin-neg'}>
                    {formatMoney(r.net, currency)}
                  </td>
                  <td>{Number.isFinite(r.pv) ? formatMoney(r.pv, currency) : '—'}</td>
                  <td>{formatMoney(r.cumulative, currency)}</td>
                  {hasAmortization && (
                    <td>{r.principal !== undefined ? formatMoney(r.principal, currency) : '—'}</td>
                  )}
                  {hasAmortization && (
                    <td>{r.interest !== undefined ? formatMoney(r.interest, currency) : '—'}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>NPV / IRR 基于周期现金流实时计算</span>
          <span>
            {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      )}
    </div>
  )
}

export const CashflowSchedule = defineComponent({
  name: 'CashflowSchedule',
  category: 'domain',
  description:
    'Discounted cashflow & repayment schedule with an interactive discount-rate slider computing live NPV, IRR, and static payback period via @dsh-iui/viz math, plus Table / Bar Chart view switching.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    currency: z.string().optional().default('CNY'),
    discountRate: z.coerce.number().optional().default(8),
    initialOutflow: z.coerce.number().optional(),
    periods: z.array(periodSchema).min(1),
    viewMode: z.enum(['table', 'chart', 'both']).optional().default('both'),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <CashflowView
        title={props.title}
        currency={props.currency}
        discountRate={props.discountRate}
        initialOutflow={props.initialOutflow}
        periods={props.periods}
        defaultView={props.viewMode}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})

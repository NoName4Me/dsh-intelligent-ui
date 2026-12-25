import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { VIZ_PALETTE } from '@dsh-iui/viz'
import { clamp, formatAmount, formatPct, type AmountUnit } from './utils.js'

const cashflowRowSchema = z
  .object({
    id: z.string().optional(),
    label: z.string(),
    channel: z.string().optional(),
    planned: z.array(z.coerce.number()),
    actual: z.array(z.coerce.number().nullable()).optional(),
  })
  .passthrough()

const channelBreakdownSchema = z.object({
  channel: z.string(),
  planned: z.coerce.number(),
  actual: z.coerce.number(),
  sharePct: z.coerce.number().optional(),
})

type CashflowRow = z.infer<typeof cashflowRowSchema>
type ChannelBreakdown = z.infer<typeof channelBreakdownSchema>
type MatrixMode = 'variance' | 'planned' | 'actual'

const recoveryCashflowMatrixPropsSchema = z.object({
  title: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  periods: z.array(z.string()).default([]),
  rows: z.array(cashflowRowSchema).default([]),
  channels: z.array(channelBreakdownSchema).optional().default([]),
  defaultMode: z.enum(['variance', 'planned', 'actual']).optional().default('variance'),
})

function RecoveryCashflowMatrixView({
  title,
  unit,
  periods,
  rows,
  channels,
  defaultMode,
}: {
  title?: string
  unit: AmountUnit
  periods: string[]
  rows: CashflowRow[]
  channels: ChannelBreakdown[]
  defaultMode: MatrixMode
}) {
  const [mode, setMode] = useState<MatrixMode>(defaultMode)
  const [channelFilter, setChannelFilter] = useState<string>('ALL')

  const uniqueChannels = useMemo(() => {
    const set = new Set<string>()
    rows.forEach((r) => {
      if (r.channel) set.add(r.channel)
    })
    channels.forEach((c) => set.add(c.channel))
    return Array.from(set)
  }, [rows, channels])

  const filteredRows = useMemo(() => {
    if (channelFilter === 'ALL') return rows
    return rows.filter((r) => r.channel === channelFilter)
  }, [rows, channelFilter])

  const totals = useMemo(() => {
    let totalPlanned = 0
    let totalActual = 0
    let hasActual = false
    for (const r of filteredRows) {
      r.planned.forEach((v) => {
        if (Number.isFinite(v)) totalPlanned += v
      })
      r.actual?.forEach((v) => {
        if (typeof v === 'number' && Number.isFinite(v)) {
          totalActual += v
          hasActual = true
        }
      })
    }
    const progressPct = totalPlanned > 0 ? (totalActual / totalPlanned) * 100 : 0
    const variance = totalActual - totalPlanned
    return { totalPlanned, totalActual, hasActual, progressPct, variance }
  }, [filteredRows])

  const derivedChannels = useMemo<ChannelBreakdown[]>(() => {
    if (channels.length > 0) return channels
    const map = new Map<string, { planned: number; actual: number }>()
    for (const r of rows) {
      if (!r.channel) continue
      const entry = map.get(r.channel) ?? { planned: 0, actual: 0 }
      entry.planned += r.planned.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
      entry.actual += (r.actual ?? []).reduce<number>(
        (a, b) => a + (typeof b === 'number' && Number.isFinite(b) ? b : 0),
        0,
      )
      map.set(r.channel, entry)
    }
    const totalAct = Array.from(map.values()).reduce((a, b) => a + b.actual, 0)
    return Array.from(map.entries()).map(([channel, vals]) => ({
      channel,
      planned: vals.planned,
      actual: vals.actual,
      sharePct: totalAct > 0 ? (vals.actual / totalAct) * 100 : undefined,
    }))
  }, [channels, rows])

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '回款现金流预测与实收偏差矩阵'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{title ?? '回款现金流预测与实收偏差'}</div>
          <div className="dsh-iui-amc-subtitle">
            预测 {formatAmount(totals.totalPlanned, unit)} · 实收{' '}
            {totals.hasActual ? formatAmount(totals.totalActual, unit) : '—'}
            {totals.hasActual
              ? ` · 偏差 ${formatAmount(totals.variance, unit, { showSign: true })}`
              : ''}
          </div>
        </div>
        <div className="dsh-iui-amc-segmented" role="tablist" aria-label="显示口径">
          {([
            ['variance', '偏差'],
            ['planned', '预测'],
            ['actual', '实际'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={`dsh-iui-amc-seg-btn${mode === key ? ' is-active' : ''}`}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Cumulative collection progress bar */}
      <div className="dsh-iui-amc-progress-block">
        <div className="dsh-iui-amc-slider-head">
          <span>累计回现进度</span>
          <strong className="dsh-iui-amc-tabular">{formatPct(totals.progressPct, 1)}</strong>
        </div>
        <div
          className="dsh-iui-amc-progress-track"
          role="progressbar"
          aria-label="累计回现进度"
          aria-valuenow={Math.round(clamp(totals.progressPct, 0, 100))}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className="dsh-iui-amc-progress-fill"
            style={{
              width: `${clamp(totals.progressPct, 0, 100)}%`,
              backgroundColor:
                totals.progressPct >= 95
                  ? 'var(--dsh-iui-positive)'
                  : totals.progressPct >= 70
                    ? 'var(--dsh-iui-accent)'
                    : 'var(--dsh-iui-warning)',
            }}
          />
        </div>
      </div>

      {/* Optional channel filter chips */}
      {uniqueChannels.length > 0 && (
        <div className="dsh-iui-amc-filter-row" role="group" aria-label="催收渠道筛选">
          <button
            type="button"
            className={`dsh-iui-amc-chip${channelFilter === 'ALL' ? ' is-active' : ''}`}
            onClick={() => setChannelFilter('ALL')}
          >
            全部渠道
          </button>
          {uniqueChannels.map((ch) => (
            <button
              key={ch}
              type="button"
              className={`dsh-iui-amc-chip${channelFilter === ch ? ' is-active' : ''}`}
              onClick={() => setChannelFilter(ch)}
            >
              {ch}
            </button>
          ))}
        </div>
      )}

      {/* Cashflow matrix table */}
      {filteredRows.length === 0 ? (
        <div className="dsh-iui-empty">暂无匹配回款数据</div>
      ) : (
        <div className="dsh-iui-amc-table-wrap">
          <table className="dsh-iui-amc-table">
            <thead>
              <tr>
                <th>分层 / 资产户</th>
                {periods.map((p) => (
                  <th key={p} className="is-num">
                    {p}
                  </th>
                ))}
                <th className="is-num">合计</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, rIdx) => {
                let rowTotalP = 0
                let rowTotalA = 0
                row.planned.forEach((v) => {
                  if (Number.isFinite(v)) rowTotalP += v
                })
                row.actual?.forEach((v) => {
                  if (typeof v === 'number' && Number.isFinite(v)) rowTotalA += v
                })
                const rowVar = rowTotalA - rowTotalP

                return (
                  <tr key={row.id ?? `${row.label}-${rIdx}`}>
                    <td>
                      <div className="dsh-iui-amc-cell-primary">{row.label}</div>
                      {row.channel && (
                        <div className="dsh-iui-amc-cell-sub">{row.channel}</div>
                      )}
                    </td>
                    {periods.map((p, pIdx) => {
                      const plan = row.planned[pIdx] ?? 0
                      const act = row.actual?.[pIdx]
                      const hasAct = typeof act === 'number' && Number.isFinite(act)
                      const diff = hasAct ? act - plan : null

                      let display = '—'
                      let cls = 'is-num'
                      if (mode === 'planned') {
                        display = formatAmount(plan, unit)
                      } else if (mode === 'actual') {
                        display = hasAct ? formatAmount(act, unit) : '—'
                      } else if (diff !== null) {
                        display = formatAmount(diff, unit, { showSign: true })
                        cls += diff > 0 ? ' is-pos' : diff < 0 ? ' is-neg' : ''
                      }

                      return (
                        <td key={p} className={cls}>
                          {display}
                        </td>
                      )
                    })}
                    <td
                      className={`is-num is-bold${
                        mode === 'variance'
                          ? rowVar > 0
                            ? ' is-pos'
                            : rowVar < 0
                              ? ' is-neg'
                              : ''
                          : ''
                      }`}
                    >
                      {mode === 'planned'
                        ? formatAmount(rowTotalP, unit)
                        : mode === 'actual'
                          ? formatAmount(rowTotalA, unit)
                          : formatAmount(rowVar, unit, { showSign: true })}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Channel breakdown strip (retail batch review friendly) */}
      {derivedChannels.length > 0 && (
        <div className="dsh-iui-amc-channels" aria-label="催收渠道拆解">
          {derivedChannels.map((c, idx) => {
            const pct = c.planned > 0 ? (c.actual / c.planned) * 100 : 0
            return (
              <div key={c.channel} className="dsh-iui-amc-channel-card">
                <div className="dsh-iui-amc-channel-head">
                  <span className="dsh-iui-amc-legend-chip">
                    <span
                      className="dsh-iui-amc-legend-dot"
                      style={{ backgroundColor: VIZ_PALETTE[idx % VIZ_PALETTE.length] }}
                    />
                    {c.channel}
                  </span>
                  <span className="dsh-iui-amc-tabular dsh-iui-amc-cell-sub">
                    达成 {formatPct(pct, 0)}
                  </span>
                </div>
                <div className="dsh-iui-amc-channel-val dsh-iui-amc-tabular">
                  {formatAmount(c.actual, unit)}
                  <span> / 预测 {formatAmount(c.planned, unit)}</span>
                </div>
                <div className="dsh-iui-amc-mini-bar">
                  <span
                    style={{
                      width: `${clamp(pct, 0, 100)}%`,
                      backgroundColor: VIZ_PALETTE[idx % VIZ_PALETTE.length],
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export const RecoveryCashflowMatrix = defineComponent({
  name: 'RecoveryCashflowMatrix',
  category: 'domain',
  description:
    'Forecast vs actual recovery cashflow matrix with variance mode toggle, cumulative collection progress bar, and optional collection-channel breakdown (电催/法诉/委外/和解) compatible with corporate and retail batch dataset() reviews.',
  acceptsChildren: false,
  props: recoveryCashflowMatrixPropsSchema,
  render(props) {
    return (
      <RecoveryCashflowMatrixView
        title={props.title}
        unit={props.unit ?? '元'}
        periods={props.periods}
        rows={props.rows}
        channels={props.channels ?? []}
        defaultMode={props.defaultMode ?? 'variance'}
      />
    )
  },
})

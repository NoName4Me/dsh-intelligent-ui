import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatPercent, heatColor } from '@dsh-iui/viz'
import { formatMatrixValue } from './utils.js'

const axisSchema = z.object({
  label: z.string(),
  unit: z.string().optional(),
  values: z.array(z.coerce.number()).min(1),
})

interface SensitivityViewProps {
  title: string
  rowAxis: z.infer<typeof axisSchema>
  colAxis: z.infer<typeof axisSchema>
  values: (number | null)[][]
  baseline?: { rowIndex: number; colIndex: number }
  currentPrice?: number
  format: 'price' | 'currency' | 'percent' | 'multiple'
  decimals: number
  currency: string
  dataAsOf?: string
  source?: string
}

function SensitivityView({
  title,
  rowAxis,
  colAxis,
  values,
  baseline,
  currentPrice,
  format,
  decimals,
  currency,
  dataAsOf,
  source,
}: SensitivityViewProps) {
  const [viewMode, setViewMode] = useState<'absolute' | 'diff'>('absolute')
  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(
    baseline ? { row: baseline.rowIndex, col: baseline.colIndex } : null,
  )

  const { minVal, maxVal, maxAbsDiff } = useMemo(() => {
    let min = Infinity
    let max = -Infinity
    let absDiff = 0
    for (const row of values) {
      for (const v of row) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue
        if (v < min) min = v
        if (v > max) max = v
        if (currentPrice && currentPrice > 0) {
          const d = Math.abs(((v - currentPrice) / currentPrice) * 100)
          if (d > absDiff) absDiff = d
        }
      }
    }
    return {
      minVal: Number.isFinite(min) ? min : 0,
      maxVal: Number.isFinite(max) ? max : 1,
      maxAbsDiff: absDiff > 0 ? absDiff : 1,
    }
  }, [values, currentPrice])

  const getCellBg = (val: number | null): string => {
    if (val === null || !Number.isFinite(val)) return 'rgba(148, 163, 184, 0.08)'
    if (currentPrice !== undefined && currentPrice > 0) {
      const diffPct = ((val - currentPrice) / currentPrice) * 100
      const ratio = 0.5 + (diffPct / maxAbsDiff) * 0.5
      return heatColor(ratio, 'diverging')
    }
    const span = maxVal - minVal
    const ratio = span > 0 ? (val - minVal) / span : 0.5
    return heatColor(ratio, 'cobalt')
  }

  const getDiffPct = (val: number | null): number | null => {
    if (val === null || !Number.isFinite(val) || !currentPrice || currentPrice <= 0) return null
    return ((val - currentPrice) / currentPrice) * 100
  }

  const selectedVal = activeCell ? values[activeCell.row]?.[activeCell.col] ?? null : null
  const selectedDiff = getDiffPct(selectedVal)

  return (
    <div className="dsh-iui-fin-card">
      <div className="dsh-iui-fin-header">
        <div className="dsh-iui-fin-titles">
          <div className="dsh-iui-fin-title">{title}</div>
          <div className="dsh-iui-fin-subtitle">
            {rowAxis.label} × {colAxis.label}
            {currentPrice !== undefined && currentPrice > 0 && (
              <> · 现价基准 {formatMatrixValue(currentPrice, format, decimals, currency)}</>
            )}
          </div>
        </div>
        {currentPrice !== undefined && currentPrice > 0 && (
          <div className="dsh-iui-fin-segmented" role="group" aria-label="矩阵视图切换">
            <button
              type="button"
              className={`dsh-iui-fin-seg-btn${viewMode === 'absolute' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'absolute'}
              onClick={() => setViewMode('absolute')}
            >
              估值
            </button>
            <button
              type="button"
              className={`dsh-iui-fin-seg-btn${viewMode === 'diff' ? ' is-active' : ''}`}
              aria-pressed={viewMode === 'diff'}
              onClick={() => setViewMode('diff')}
            >
              溢价/折价
            </button>
          </div>
        )}
      </div>

      <div className="dsh-iui-fin-matrix-wrap">
        <table className="dsh-iui-fin-matrix">
          <thead>
            <tr>
              <th className="dsh-iui-fin-matrix-corner">
                {rowAxis.label} \ {colAxis.label}
              </th>
              {colAxis.values.map((colVal, ci) => (
                <th key={`col-${ci}`}>
                  {colVal}
                  {colAxis.unit ?? ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowAxis.values.map((rowVal, ri) => (
              <tr key={`row-${ri}`}>
                <th className="dsh-iui-fin-matrix-rowhead">
                  {rowVal}
                  {rowAxis.unit ?? ''}
                </th>
                {colAxis.values.map((_, ci) => {
                  const val = values[ri]?.[ci] ?? null
                  const diffPct = getDiffPct(val)
                  const isBase = baseline?.rowIndex === ri && baseline?.colIndex === ci
                  const isSelected = activeCell?.row === ri && activeCell?.col === ci
                  const bg = getCellBg(val)
                  const titleText =
                    diffPct !== null
                      ? `${rowAxis.label} ${rowVal}${rowAxis.unit ?? ''}, ${colAxis.label} ${colValText(colAxis, ci)}: ${formatMatrixValue(val, format, decimals, currency)} (${formatPercent(diffPct, 1, { showSign: true })})`
                      : undefined

                  return (
                    <td
                      key={`cell-${ri}-${ci}`}
                      className={[
                        'dsh-iui-fin-matrix-cell',
                        isBase ? 'is-baseline' : '',
                        isSelected ? 'is-selected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={{ backgroundColor: bg }}
                      title={titleText}
                      tabIndex={0}
                      data-testid={`matrix-cell-${ri}-${ci}`}
                      onMouseEnter={() => setActiveCell({ row: ri, col: ci })}
                      onFocus={() => setActiveCell({ row: ri, col: ci })}
                      onClick={() => setActiveCell({ row: ri, col: ci })}
                    >
                      <div className="dsh-iui-fin-matrix-val">
                        {viewMode === 'diff' && diffPct !== null
                          ? formatPercent(diffPct, 1, { showSign: true })
                          : formatMatrixValue(val, format, decimals, currency)}
                      </div>
                      {viewMode === 'absolute' && diffPct !== null && (
                        <div className="dsh-iui-fin-matrix-diff">
                          {formatPercent(diffPct, 1, { showSign: true })}
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeCell && selectedVal !== null && (
        <div className="dsh-iui-fin-matrix-detail" data-testid="matrix-detail">
          <span>
            {rowAxis.label} <strong>{rowAxis.values[activeCell.row]}{rowAxis.unit ?? ''}</strong>
            {' · '}
            {colAxis.label} <strong>{colAxis.values[activeCell.col]}{colAxis.unit ?? ''}</strong>
          </span>
          <span>
            模型估值 <strong>{formatMatrixValue(selectedVal, format, decimals, currency)}</strong>
            {selectedDiff !== null && (
              <>
                {' · '}
                <span className={selectedDiff >= 0 ? 'dsh-iui-fin-pos' : 'dsh-iui-fin-neg'}>
                  {selectedDiff >= 0 ? '安全边际 ' : '高估 '}
                  {formatPercent(selectedDiff, 1, { showSign: true })}
                </span>
              </>
            )}
          </span>
        </div>
      )}

      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>{currentPrice ? '绿 = 高于现价（潜在安全边际）· 红 = 低于现价' : '深色 = 较高估值'}</span>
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

function colValText(axis: z.infer<typeof axisSchema>, idx: number): string {
  return `${axis.values[idx]}${axis.unit ?? ''}`
}

export const SensitivityMatrix = defineComponent({
  name: 'SensitivityMatrix',
  category: 'domain',
  description:
    '2D valuation sensitivity heatmap matrix (e.g. WACC × terminal growth rate) with optional currentPrice baseline for automatic margin-of-safety coloring and hover upside/downside readout.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    rowAxis: axisSchema,
    colAxis: axisSchema,
    values: z.array(z.array(z.coerce.number().nullable())),
    baseline: z
      .object({ rowIndex: z.coerce.number().int().min(0), colIndex: z.coerce.number().int().min(0) })
      .optional(),
    currentPrice: z.coerce.number().optional(),
    format: z.enum(['price', 'currency', 'percent', 'multiple']).optional().default('price'),
    decimals: z.coerce.number().int().min(0).max(4).optional().default(2),
    currency: z.string().optional().default('CNY'),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <SensitivityView
        title={props.title}
        rowAxis={props.rowAxis}
        colAxis={props.colAxis}
        values={props.values}
        baseline={props.baseline}
        currentPrice={props.currentPrice}
        format={props.format}
        decimals={props.decimals}
        currency={props.currency}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})

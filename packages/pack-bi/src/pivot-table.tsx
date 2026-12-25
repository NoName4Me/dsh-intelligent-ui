import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { downloadCsv, escapeCsvCell, formatMetricValue, metricFormatSchema, type MetricFormat } from './utils.js'

interface DimensionDef {
  key: string
  label: string
}

interface MeasureDef {
  key: string
  label: string
  format?: MetricFormat
}

type AggFn = 'sum' | 'avg' | 'count'

const AGG_LABELS: Record<AggFn, string> = {
  sum: '求和',
  avg: '均值',
  count: '计数',
}

function aggregateBucket(values: number[], agg: AggFn): number | null {
  if (agg === 'count') return values.length
  if (values.length === 0) return null
  if (agg === 'sum') return values.reduce((a, b) => a + b, 0)
  return values.reduce((a, b) => a + b, 0) / values.length
}

function formatAggCell(val: number | null, agg: AggFn, format?: MetricFormat): string {
  if (val === null || !Number.isFinite(val)) return '—'
  if (agg === 'count') return Math.round(val).toLocaleString('zh-CN')
  return formatMetricValue(val, format)
}

function PivotTableView(props: {
  title?: string
  rows: Array<Record<string, unknown>>
  dimensions: DimensionDef[]
  measures: MeasureDef[]
  defaultRowDim: string
  defaultColDim?: string
  defaultMeasure: string
  defaultAgg: AggFn
  onExport?: (csv: string, rowCount: number) => void
}) {
  const [rowDim, setRowDim] = useState(props.defaultRowDim)
  const [colDim, setColDim] = useState(props.defaultColDim ?? '')
  const [measureKey, setMeasureKey] = useState(props.defaultMeasure)
  const [agg, setAgg] = useState<AggFn>(props.defaultAgg)

  const activeMeasure = useMemo(
    () => props.measures.find((m) => m.key === measureKey) ?? props.measures[0],
    [measureKey, props.measures],
  )

  const pivot = useMemo(() => {
    const rowKeysSet = new Set<string>()
    const colKeysSet = new Set<string>()
    const cells = new Map<string, number[]>()
    const rowBuckets = new Map<string, number[]>()
    const colBuckets = new Map<string, number[]>()
    const allValues: number[] = []

    const hasColDim = Boolean(colDim && colDim !== rowDim)

    for (const r of props.rows) {
      const rk = String(r[rowDim] ?? '(空)')
      const ck = hasColDim ? String(r[colDim] ?? '(空)') : '__total__'
      rowKeysSet.add(rk)
      if (hasColDim) colKeysSet.add(ck)

      const rawVal = r[activeMeasure?.key ?? '']
      const numVal = Number(rawVal)
      const usable = agg === 'count' ? (rawVal !== undefined && rawVal !== null && rawVal !== '' ? 1 : null) : (Number.isFinite(numVal) ? numVal : null)

      if (usable === null) continue
      const cellKey = `${rk}\0${ck}`
      if (!cells.has(cellKey)) cells.set(cellKey, [])
      cells.get(cellKey)!.push(usable)

      if (!rowBuckets.has(rk)) rowBuckets.set(rk, [])
      rowBuckets.get(rk)!.push(usable)

      if (hasColDim) {
        if (!colBuckets.has(ck)) colBuckets.set(ck, [])
        colBuckets.get(ck)!.push(usable)
      }
      allValues.push(usable)
    }

    const rowKeys = Array.from(rowKeysSet)
    const colKeys = hasColDim ? Array.from(colKeysSet) : []

    let minCell = Infinity
    let maxCell = -Infinity
    const bodyValues = new Map<string, number | null>()

    for (const rk of rowKeys) {
      if (hasColDim) {
        for (const ck of colKeys) {
          const val = aggregateBucket(cells.get(`${rk}\0${ck}`) ?? [], agg)
          bodyValues.set(`${rk}\0${ck}`, val)
          if (val !== null && Number.isFinite(val)) {
            if (val < minCell) minCell = val
            if (val > maxCell) maxCell = val
          }
        }
      } else {
        const val = aggregateBucket(rowBuckets.get(rk) ?? [], agg)
        if (val !== null && Number.isFinite(val)) {
          if (val < minCell) minCell = val
          if (val > maxCell) maxCell = val
        }
      }
    }

    return {
      hasColDim,
      rowKeys,
      colKeys,
      bodyValues,
      rowTotals: new Map(rowKeys.map((rk) => [rk, aggregateBucket(rowBuckets.get(rk) ?? [], agg)])),
      colTotals: new Map(colKeys.map((ck) => [ck, aggregateBucket(colBuckets.get(ck) ?? [], agg)])),
      grandTotal: aggregateBucket(allValues, agg),
      minCell: Number.isFinite(minCell) ? minCell : 0,
      maxCell: Number.isFinite(maxCell) ? maxCell : 0,
    }
  }, [activeMeasure?.key, agg, colDim, props.rows, rowDim])

  const heatStyle = (val: number | null) => {
    if (val === null || !Number.isFinite(val) || pivot.maxCell <= pivot.minCell) return undefined
    const ratio = Math.max(0, Math.min(1, (val - pivot.minCell) / (pivot.maxCell - pivot.minCell)))
    return {
      background: `rgba(77, 107, 254, ${(0.04 + ratio * 0.24).toFixed(3)})`,
    }
  }

  const rowDimLabel = props.dimensions.find((d) => d.key === rowDim)?.label ?? rowDim

  const handleExport = () => {
    const headers = [
      rowDimLabel,
      ...pivot.colKeys,
      ...(pivot.hasColDim ? ['行合计'] : [activeMeasure?.label ?? measureKey]),
    ]
    const csvRows = pivot.rowKeys.map((rk) => {
      const vals = pivot.colKeys.map((ck) => {
        const v = pivot.bodyValues.get(`${rk}\0${ck}`) ?? null
        return v === null ? '' : String(Number(v.toFixed(4)))
      })
      const rTotal = pivot.rowTotals.get(rk) ?? null
      return [rk, ...vals, rTotal === null ? '' : String(Number(rTotal.toFixed(4)))]
        .map(escapeCsvCell)
        .join(',')
    })
    const totalRow = [
      '总计',
      ...pivot.colKeys.map((ck) => {
        const v = pivot.colTotals.get(ck) ?? null
        return v === null ? '' : String(Number(v.toFixed(4)))
      }),
      pivot.grandTotal === null ? '' : String(Number(pivot.grandTotal.toFixed(4))),
    ]
      .map(escapeCsvCell)
      .join(',')
    const csv = [headers.map(escapeCsvCell).join(','), ...csvRows, totalRow].join('\n')
    props.onExport?.(csv, pivot.rowKeys.length)
    downloadCsv(csv, props.title ?? 'pivot-export')
  }

  return (
    <div className="dsh-iui-chart-card dsh-iui-pivot-card">
      <div className="dsh-iui-chart-header">
        <div>
          {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
          <div className="dsh-iui-chart-subtitle">
            {props.rows.length} 条明细 · {activeMeasure?.label ?? measureKey}（{AGG_LABELS[agg]}）
          </div>
        </div>
        <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" onClick={handleExport}>
          导出 CSV
        </button>
      </div>

      <div className="dsh-iui-pivot-controls">
        <label className="dsh-iui-pivot-control">
          <span>行维度</span>
          <select
            className="dsh-iui-select"
            aria-label="行维度"
            value={rowDim}
            onChange={(e) => setRowDim(e.target.value)}
          >
            {props.dimensions.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
        </label>

        <label className="dsh-iui-pivot-control">
          <span>列维度</span>
          <select
            className="dsh-iui-select"
            aria-label="列维度"
            value={colDim}
            onChange={(e) => setColDim(e.target.value)}
          >
            <option value="">无（仅行汇总）</option>
            {props.dimensions.map((d) => (
              <option key={d.key} value={d.key}>{d.label}</option>
            ))}
          </select>
        </label>

        <label className="dsh-iui-pivot-control">
          <span>指标</span>
          <select
            className="dsh-iui-select"
            aria-label="指标"
            value={measureKey}
            onChange={(e) => setMeasureKey(e.target.value)}
          >
            {props.measures.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
        </label>

        <label className="dsh-iui-pivot-control">
          <span>聚合</span>
          <select
            className="dsh-iui-select"
            aria-label="聚合"
            value={agg}
            onChange={(e) => setAgg(e.target.value as AggFn)}
          >
            <option value="sum">求和 (SUM)</option>
            <option value="avg">均值 (AVG)</option>
            <option value="count">计数 (COUNT)</option>
          </select>
        </label>
      </div>

      <div className="dsh-iui-table-scroll">
        <table className="dsh-iui-table dsh-iui-pivot-table">
          <thead>
            <tr>
              <th>{rowDimLabel}</th>
              {pivot.colKeys.map((ck) => (
                <th key={ck} className="dsh-iui-num">{ck}</th>
              ))}
              <th className="dsh-iui-num dsh-iui-pivot-total-col">
                {pivot.hasColDim ? '行合计' : (activeMeasure?.label ?? measureKey)}
              </th>
            </tr>
          </thead>
          <tbody>
            {pivot.rowKeys.map((rk) => {
              const rTotal = pivot.rowTotals.get(rk) ?? null
              return (
                <tr key={rk}>
                  <td className="dsh-iui-pivot-row-label">{rk}</td>
                  {pivot.colKeys.map((ck) => {
                    const val = pivot.bodyValues.get(`${rk}\0${ck}`) ?? null
                    return (
                      <td key={ck} className="dsh-iui-num" style={heatStyle(val)}>
                        {formatAggCell(val, agg, activeMeasure?.format)}
                      </td>
                    )
                  })}
                  <td
                    className="dsh-iui-num dsh-iui-pivot-total-col"
                    style={!pivot.hasColDim ? heatStyle(rTotal) : undefined}
                  >
                    {formatAggCell(rTotal, agg, activeMeasure?.format)}
                  </td>
                </tr>
              )
            })}
            {pivot.rowKeys.length === 0 && (
              <tr>
                <td colSpan={pivot.colKeys.length + 2} style={{ textAlign: 'center', opacity: 0.6 }}>
                  暂无透视数据
                </td>
              </tr>
            )}
          </tbody>
          {pivot.rowKeys.length > 0 && (
            <tfoot>
              <tr>
                <td>总计</td>
                {pivot.colKeys.map((ck) => (
                  <td key={ck} className="dsh-iui-num">
                    {formatAggCell(pivot.colTotals.get(ck) ?? null, agg, activeMeasure?.format)}
                  </td>
                ))}
                <td className="dsh-iui-num dsh-iui-pivot-total-col">
                  {formatAggCell(pivot.grandTotal, agg, activeMeasure?.format)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}

export const PivotTable = defineComponent({
  name: 'PivotTable',
  category: 'data',
  description:
    'Interactive pivot table with runtime Row/Column dimension, Measure, and Aggregation (sum/avg/count) switching, row/column/grand totals, subtle heatmap shading, and CSV export (`bi.export_csv`).',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    rows: z.array(z.record(z.any())),
    dimensions: z.array(z.object({ key: z.string(), label: z.string() })).min(1),
    measures: z
      .array(
        z.object({
          key: z.string(),
          label: z.string(),
          format: metricFormatSchema.optional(),
        }),
      )
      .min(1),
    defaultRowDim: z.string(),
    defaultColDim: z.string().optional(),
    defaultMeasure: z.string(),
    defaultAgg: z.enum(['sum', 'avg', 'count']).optional().default('sum'),
  }),
  render(props, ctx) {
    return (
      <PivotTableView
        title={props.title}
        rows={props.rows}
        dimensions={props.dimensions}
        measures={props.measures}
        defaultRowDim={props.defaultRowDim}
        defaultColDim={props.defaultColDim}
        defaultMeasure={props.defaultMeasure}
        defaultAgg={props.defaultAgg}
        onExport={(csv, rowCount) => {
          ctx.emitAction('bi.export_csv', { title: props.title ?? 'pivot', rowCount, bytes: csv.length })
        }}
      />
    )
  },
})

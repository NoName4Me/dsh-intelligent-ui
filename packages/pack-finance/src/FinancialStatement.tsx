import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatPercent } from '@dsh-iui/viz'
import { formatAccounting } from './utils.js'

const statementRowSchema = z.object({
  id: z.string(),
  label: z.string(),
  level: z.coerce.number().int().min(0).max(4).optional().default(0),
  style: z.enum(['normal', 'subtotal', 'total']).optional().default('normal'),
  values: z.array(z.coerce.number().nullable()),
  yoy: z.array(z.coerce.number().nullable()).optional(),
  note: z.string().optional(),
})

type StatementRow = z.infer<typeof statementRowSchema>
type DisplayMode = 'absolute' | 'common_size' | 'yoy'

const TYPE_LABEL: Record<'income' | 'balance' | 'cashflow', string> = {
  income: '利润表',
  balance: '资产负债表',
  cashflow: '现金流量表',
}

interface StatementViewProps {
  title: string
  statementType: 'income' | 'balance' | 'cashflow'
  unit?: string
  currency?: string
  periods: string[]
  rows: StatementRow[]
  revenueRowId?: string
  defaultMode: DisplayMode
  negativeStyle: 'paren' | 'minus'
  dataAsOf?: string
  source?: string
}

function StatementView({
  title,
  statementType,
  unit,
  currency,
  periods,
  rows,
  revenueRowId,
  defaultMode,
  negativeStyle,
  dataAsOf,
  source,
}: StatementViewProps) {
  const [mode, setMode] = useState<DisplayMode>(defaultMode)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set())

  const hasChildrenMap = useMemo(() => {
    const map = new Map<string, boolean>()
    for (let i = 0; i < rows.length; i++) {
      const next = rows[i + 1]
      map.set(rows[i].id, Boolean(next && next.level > rows[i].level))
    }
    return map
  }, [rows])

  const visibleRows = useMemo(() => {
    const out: StatementRow[] = []
    let hideAboveLevel: number | null = null
    for (const row of rows) {
      if (hideAboveLevel !== null) {
        if (row.level > hideAboveLevel) continue
        hideAboveLevel = null
      }
      out.push(row)
      if (collapsedIds.has(row.id) && hasChildrenMap.get(row.id)) {
        hideAboveLevel = row.level
      }
    }
    return out
  }, [rows, collapsedIds, hasChildrenMap])

  const baseRow = useMemo(() => {
    if (revenueRowId) {
      const found = rows.find((r) => r.id === revenueRowId)
      if (found) return found
    }
    const heuristic = rows.find((r) => /营业收入|总营收|营收|total revenue|revenue|总资产/i.test(r.label))
    return heuristic ?? rows[0]
  }, [rows, revenueRowId])

  const toggleRow = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const formatCell = (row: StatementRow, colIdx: number): { text: string; tone?: 'pos' | 'neg' } => {
    const val = row.values[colIdx]
    if (mode === 'absolute') {
      const text = formatAccounting(val, { currency, decimals: currency ? 2 : 1, negativeStyle, compact: Boolean(currency) })
      return { text, tone: typeof val === 'number' && val < 0 ? 'neg' : undefined }
    }
    if (mode === 'common_size') {
      const base = baseRow?.values[colIdx]
      if (val === null || val === undefined || base === null || base === undefined || base === 0) {
        return { text: '—' }
      }
      const pct = (val / base) * 100
      return { text: formatPercent(pct, 1), tone: pct < 0 ? 'neg' : undefined }
    }
    // yoy mode
    let yoyVal = row.yoy?.[colIdx] ?? null
    if (yoyVal === null && colIdx > 0) {
      const prev = row.values[colIdx - 1]
      if (typeof val === 'number' && typeof prev === 'number' && prev !== 0) {
        yoyVal = ((val - prev) / Math.abs(prev)) * 100
      }
    }
    if (yoyVal === null || !Number.isFinite(yoyVal)) return { text: '—' }
    return {
      text: formatPercent(yoyVal, 1, { showSign: true }),
      tone: yoyVal > 0 ? 'pos' : yoyVal < 0 ? 'neg' : undefined,
    }
  }

  return (
    <div className="dsh-iui-fin-card">
      <div className="dsh-iui-fin-header">
        <div className="dsh-iui-fin-titles">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="dsh-iui-fin-title">{title}</span>
            <span className="dsh-iui-fin-badge dsh-iui-fin-badge--neutral">
              {TYPE_LABEL[statementType]}
            </span>
          </div>
          <div className="dsh-iui-fin-subtitle">
            {mode === 'absolute'
              ? unit
                ? `单位：${unit}`
                : currency
                  ? `币种：${currency}`
                  : '绝对值'
              : mode === 'common_size'
                ? `共同比基准：${baseRow?.label ?? '首行'}`
                : '同比增速 (YoY)'}
          </div>
        </div>

        <div className="dsh-iui-fin-segmented" role="group" aria-label="财务报表口径">
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${mode === 'absolute' ? ' is-active' : ''}`}
            aria-pressed={mode === 'absolute'}
            onClick={() => setMode('absolute')}
          >
            绝对值
          </button>
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${mode === 'common_size' ? ' is-active' : ''}`}
            aria-pressed={mode === 'common_size'}
            onClick={() => setMode('common_size')}
          >
            占营收比
          </button>
          <button
            type="button"
            className={`dsh-iui-fin-seg-btn${mode === 'yoy' ? ' is-active' : ''}`}
            aria-pressed={mode === 'yoy'}
            onClick={() => setMode('yoy')}
          >
            同比 YoY
          </button>
        </div>
      </div>

      <div className="dsh-iui-fin-table-wrap">
        <table className="dsh-iui-fin-table">
          <thead>
            <tr>
              <th>科目</th>
              {periods.map((p) => (
                <th key={p}>{p}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const hasChildren = Boolean(hasChildrenMap.get(row.id))
              const isCollapsed = collapsedIds.has(row.id)
              const rowCls =
                row.style === 'total' ? 'is-total' : row.style === 'subtotal' ? 'is-subtotal' : ''

              return (
                <tr key={row.id} className={rowCls} data-testid={`stmt-row-${row.id}`}>
                  <td style={{ paddingLeft: `${6 + row.level * 16}px` }}>
                    {hasChildren ? (
                      <button
                        type="button"
                        className={`dsh-iui-fin-row-toggle${isCollapsed ? ' is-collapsed' : ''}`}
                        aria-expanded={!isCollapsed}
                        aria-label={`${isCollapsed ? '展开' : '折叠'} ${row.label}`}
                        onClick={() => toggleRow(row.id)}
                      >
                        ▾
                      </button>
                    ) : (
                      row.level > 0 && <span style={{ display: 'inline-block', width: 21 }} />
                    )}
                    <span title={row.note}>{row.label}</span>
                  </td>
                  {periods.map((p, ci) => {
                    const cell = formatCell(row, ci)
                    const cls =
                      cell.tone === 'pos'
                        ? 'dsh-iui-fin-pos'
                        : cell.tone === 'neg'
                          ? 'dsh-iui-fin-neg'
                          : ''
                    return (
                      <td key={`${row.id}-${p}`} className={cls}>
                        {cell.text}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>{negativeStyle === 'paren' ? '括号表示负值' : '负号表示负值'}</span>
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

export const FinancialStatement = defineComponent({
  name: 'FinancialStatement',
  category: 'domain',
  description:
    'Hierarchical financial statement table (income statement, balance sheet, cashflow statement) with multi-period comparison, collapsible line items, and instant switching between Absolute, Common-size (% of revenue), and YoY growth.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    statementType: z.enum(['income', 'balance', 'cashflow']),
    unit: z.string().optional(),
    currency: z.string().optional(),
    periods: z.array(z.string()).min(1),
    rows: z.array(statementRowSchema).min(1),
    revenueRowId: z.string().optional(),
    defaultMode: z.enum(['absolute', 'common_size', 'yoy']).optional().default('absolute'),
    negativeStyle: z.enum(['paren', 'minus']).optional().default('paren'),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <StatementView
        title={props.title}
        statementType={props.statementType}
        unit={props.unit}
        currency={props.currency}
        periods={props.periods}
        rows={props.rows}
        revenueRowId={props.revenueRowId}
        defaultMode={props.defaultMode}
        negativeStyle={props.negativeStyle}
        dataAsOf={props.dataAsOf}
        source={props.source}
      />
    )
  },
})

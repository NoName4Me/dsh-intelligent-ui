import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { downloadCsv, escapeCsvCell, formatMetricValue } from './utils.js'

interface BiColumn {
  key: string
  label: string
  type?: 'text' | 'number' | 'currency' | 'percent' | 'badge'
}

function DataTableView(props: {
  title?: string
  columns: BiColumn[]
  rows: Array<Record<string, unknown>>
  pageSize: number
  exportable: boolean
  searchable: boolean
  showSummary: boolean
  onExport?: (csv: string, rowCount: number) => void
}) {
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = q
      ? props.rows.filter((r) =>
          props.columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q)),
        )
      : [...props.rows]
    if (sortKey) {
      base.sort((a, b) => {
        const av = a[sortKey]
        const bv = b[sortKey]
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return base
  }, [props.columns, props.rows, search, sortDir, sortKey])

  const totalPages = Math.max(1, Math.ceil(filtered.length / props.pageSize))
  const safePage = Math.min(page, totalPages - 1)
  const visible = filtered.slice(safePage * props.pageSize, (safePage + 1) * props.pageSize)

  const formatCell = (val: unknown, type?: BiColumn['type']) => {
    if (type === 'badge') {
      return <span className="dsh-iui-badge dsh-iui-badge--info">{String(val ?? '')}</span>
    }
    if (type === 'currency') return formatMetricValue(Number(val ?? 0), 'currency')
    if (type === 'percent') return formatMetricValue(Number(val ?? 0), 'percent')
    if (type === 'number') return Number(val ?? 0).toLocaleString('zh-CN')
    return String(val ?? '')
  }

  const handleExport = () => {
    const header = props.columns.map((c) => escapeCsvCell(c.label)).join(',')
    const body = filtered.map((r) => props.columns.map((c) => escapeCsvCell(r[c.key])).join(','))
    const csv = [header, ...body].join('\n')
    props.onExport?.(csv, filtered.length)
    downloadCsv(csv, props.title ?? 'data-export')
  }

  return (
    <div className="dsh-iui-table-wrap">
      <div className="dsh-iui-table-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {props.title && <strong style={{ fontSize: 13.5 }}>{props.title}</strong>}
          {props.searchable && (
            <input
              className="dsh-iui-input"
              placeholder="Search table…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="dsh-iui-text--caption">{filtered.length} records</span>
          {props.exportable && (
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" onClick={handleExport}>
              Export CSV
            </button>
          )}
        </div>
      </div>

      <div className="dsh-iui-table-scroll">
        <table className="dsh-iui-table">
          <thead>
            <tr>
              {props.columns.map((col) => {
                const isNum = col.type === 'number' || col.type === 'currency' || col.type === 'percent'
                return (
                  <th
                    key={col.key}
                    className={`dsh-iui-th-sortable${isNum ? ' dsh-iui-num' : ''}`}
                    onClick={() => {
                      if (sortKey === col.key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
                      else {
                        setSortKey(col.key)
                        setSortDir(isNum ? 'desc' : 'asc')
                      }
                    }}
                  >
                    {col.label}
                    {sortKey === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, idx) => (
              <tr key={idx}>
                {props.columns.map((col) => {
                  const isNum = col.type === 'number' || col.type === 'currency' || col.type === 'percent'
                  return (
                    <td key={col.key} className={isNum ? 'dsh-iui-num' : undefined}>
                      {formatCell(row[col.key], col.type)}
                    </td>
                  )
                })}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={props.columns.length} style={{ textAlign: 'center', opacity: 0.6 }}>
                  No records match filter
                </td>
              </tr>
            )}
          </tbody>
          {props.showSummary && filtered.length > 0 && (
            <tfoot>
              <tr>
                {props.columns.map((col, idx) => {
                  if (idx === 0) return <td key={col.key}>合计 / Summary</td>
                  if (col.type === 'number' || col.type === 'currency') {
                    const sum = filtered.reduce((acc, r) => acc + Number(r[col.key] ?? 0), 0)
                    return (
                      <td key={col.key} className="dsh-iui-num">
                        {formatMetricValue(sum, col.type === 'currency' ? 'currency' : 'raw')}
                      </td>
                    )
                  }
                  if (col.type === 'percent') {
                    const avg = filtered.reduce((acc, r) => acc + Number(r[col.key] ?? 0), 0) / filtered.length
                    return (
                      <td key={col.key} className="dsh-iui-num">
                        avg {avg.toFixed(1)}%
                      </td>
                    )
                  }
                  return <td key={col.key}>—</td>
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {totalPages > 1 && (
        <div className="dsh-iui-pagination">
          <span>Page {safePage + 1} / {totalPages}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              Prev
            </button>
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}>
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export const DataTable = defineComponent({
  name: 'DataTable',
  category: 'data',
  description: 'BI data table with typed columns, sorting, search, pagination, summary totals, and CSV export.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    columns: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        type: z.enum(['text', 'number', 'currency', 'percent', 'badge']).optional(),
      }),
    ),
    rows: z.array(z.record(z.any())),
    pageSize: z.coerce.number().optional().default(10).transform((v) => Math.max(3, Math.min(50, Math.round(v)))),
    exportable: z.boolean().optional().default(true),
    searchable: z.boolean().optional().default(true),
    showSummary: z.boolean().optional().default(true),
  }),
  render(props, ctx) {
    return (
      <DataTableView
        title={props.title}
        columns={props.columns}
        rows={props.rows}
        pageSize={props.pageSize}
        exportable={props.exportable}
        searchable={props.searchable}
        showSummary={props.showSummary}
        onExport={(csv, rowCount) => {
          ctx.emitAction('bi.export_csv', { title: props.title, rowCount, bytes: csv.length })
        }}
      />
    )
  },
})

export const FilterBar = defineComponent({
  name: 'FilterBar',
  category: 'domain',
  description: 'Interactive BI dimension filter bar (chip groups or dropdowns) driving KPI/Chart/DataTable state.',
  acceptsChildren: false,
  props: z.object({
    filters: z.array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.string(),
        options: z.array(z.string()),
        mode: z.enum(['chips', 'select']).optional().default('chips'),
        onChange: z.function().args(z.string()).returns(z.any()).optional(),
      }),
    ),
    onReset: z.function().args().returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <div className="dsh-iui-filterbar" role="group" aria-label="Filters">
        {props.filters.map((f) => (
          <div key={f.key} className="dsh-iui-filter-item">
            <span className="dsh-iui-field-label">{f.label}:</span>
            {f.mode === 'select' ? (
              <select
                className="dsh-iui-select"
                value={f.value}
                onChange={(e) => f.onChange?.(e.target.value)}
              >
                {f.options.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            ) : (
              <div className="dsh-iui-filter-chips">
                {f.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    aria-pressed={f.value === opt}
                    className={f.value === opt ? 'dsh-iui-chip dsh-iui-chip--active' : 'dsh-iui-chip'}
                    onClick={() => f.onChange?.(opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {props.onReset && (
          <button
            type="button"
            className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
            style={{ marginLeft: 'auto' }}
            onClick={() => props.onReset?.()}
          >
            重置筛选
          </button>
        )}
      </div>
    )
  },
})

function SqlBlockView(props: {
  title: string
  sql: string
  rowCount?: number
  latencyMs?: number
  drilldownLabel?: string
  onDrilldown?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [sent, setSent] = useState(false)

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(props.sql)
    } catch {
      // Clipboard may be unavailable in jsdom.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const handleDrilldown = () => {
    props.onDrilldown?.()
    setSent(true)
    setTimeout(() => setSent(false), 2000)
  }

  return (
    <div className="dsh-iui-sql">
      <div className="dsh-iui-sql-header">
        <div className="dsh-iui-sql-meta">
          <span>SQL · {props.title}</span>
          {props.rowCount !== undefined && (
            <span className="dsh-iui-badge dsh-iui-badge--neutral">{props.rowCount} rows</span>
          )}
          {props.latencyMs !== undefined && (
            <span className="dsh-iui-badge dsh-iui-badge--positive">{props.latencyMs}ms</span>
          )}
        </div>
        <div className="dsh-iui-sql-actions">
          <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost" onClick={handleCopy}>
            {copied ? '已复制' : '复制 SQL'}
          </button>
          {props.onDrilldown && (
            <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary" onClick={handleDrilldown}>
              {sent ? '已发送 ✓' : (props.drilldownLabel ?? '下钻分析')}
            </button>
          )}
        </div>
      </div>
      <pre className="dsh-iui-sql-pre"><code>{props.sql}</code></pre>
    </div>
  )
}

export const SqlBlock = defineComponent({
  name: 'SqlBlock',
  category: 'domain',
  description:
    'Read-only SQL evidence card with copy button, execution metadata, and drill-down button that sends a follow-up turn in dsh.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    sql: z.string(),
    rowCount: z.number().int().nonnegative().optional(),
    latencyMs: z.number().nonnegative().optional(),
    drilldownLabel: z.string().optional(),
    drilldownPrompt: z.string().optional(),
  }),
  render(props, ctx) {
    return (
      <SqlBlockView
        title={props.title}
        sql={props.sql}
        rowCount={props.rowCount}
        latencyMs={props.latencyMs}
        drilldownLabel={props.drilldownLabel}
        onDrilldown={() => {
          const prompt =
            props.drilldownPrompt ??
            `请基于查询「${props.title}」做进一步下钻分析（例如按细分渠道/周趋势/异常项拆解），并给出可执行的优化建议。\n\n\`\`\`sql\n${props.sql}\n\`\`\``
          ctx.emitAction('bi.drilldown', { title: props.title, sql: props.sql, prompt })
        }}
      />
    )
  },
})

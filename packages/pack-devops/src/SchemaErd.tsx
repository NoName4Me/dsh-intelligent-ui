import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const columnSchema = z.object({
  name: z.string(),
  type: z.string(),
  pk: z.boolean().optional(),
  fk: z.string().optional(),
  nullable: z.boolean().optional(),
})

const tableSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  columns: z.array(columnSchema),
})

const relationSchema = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().optional(),
})

type ErdTable = z.infer<typeof tableSchema>
type ErdRelation = z.infer<typeof relationSchema>

function tableNameOf(ref: string): string {
  const dot = ref.indexOf('.')
  return dot >= 0 ? ref.slice(0, dot) : ref
}

function SchemaErdView(props: {
  title?: string
  tables: ErdTable[]
  relations?: ErdRelation[]
}) {
  const [selectedTable, setSelectedTable] = useState<string | null>(null)

  const tableSet = useMemo(() => new Set(props.tables.map((t) => t.name)), [props.tables])

  const allRelations = useMemo(() => {
    const list: Array<{ from: string; to: string; label?: string; fromTable: string; toTable: string }> = []
    const seen = new Set<string>()
    const addRel = (from: string, to: string, label?: string) => {
      const fromTable = tableNameOf(from)
      const toTable = tableNameOf(to)
      if (!tableSet.has(fromTable) || !tableSet.has(toTable)) return
      const key = `${from}->${to}:${label ?? ''}`
      if (seen.has(key)) return
      seen.add(key)
      list.push({ from, to, label, fromTable, toTable })
    }
    for (const rel of props.relations ?? []) {
      addRel(rel.from, rel.to, rel.label)
    }
    for (const t of props.tables) {
      for (const col of t.columns) {
        if (col.fk) {
          addRel(`${t.name}.${col.name}`, col.fk, 'FK')
        }
      }
    }
    return list
  }, [props.relations, props.tables, tableSet])

  const relatedTables = useMemo(() => {
    if (!selectedTable) return null
    const set = new Set<string>([selectedTable])
    for (const rel of allRelations) {
      if (rel.fromTable === selectedTable) set.add(rel.toTable)
      if (rel.toTable === selectedTable) set.add(rel.fromTable)
    }
    return set
  }, [allRelations, selectedTable])

  const toggleTable = (name: string) => {
    setSelectedTable((prev) => (prev === name ? null : name))
  }

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '数据库 Schema / ERD'}</div>
          <div className="dsh-iui-ops-subtitle">
            {props.tables.length} tables · {allRelations.length} relations · 点击表名或 FK 高亮关联表
          </div>
        </div>
        {selectedTable && (
          <button
            type="button"
            className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
            onClick={() => setSelectedTable(null)}
          >
            清除高亮 ({selectedTable})
          </button>
        )}
      </div>

      {allRelations.length > 0 && (
        <div className="dsh-iui-erd-relations" role="group" aria-label="Table relations">
          {allRelations.map((rel, idx) => {
            const active =
              selectedTable !== null &&
              (rel.fromTable === selectedTable || rel.toTable === selectedTable)
            return (
              <button
                key={`${rel.from}-${rel.to}-${idx}`}
                type="button"
                className={`dsh-iui-erd-rel-chip${active ? ' dsh-iui-erd-rel-chip--active' : ''}`}
                onClick={() => setSelectedTable(rel.toTable)}
              >
                {rel.from} → {rel.to}{rel.label ? ` (${rel.label})` : ''}
              </button>
            )
          })}
        </div>
      )}

      {props.tables.length === 0 ? (
        <div className="dsh-iui-empty">No tables</div>
      ) : (
        <div className="dsh-iui-erd-grid">
          {props.tables.map((table) => {
            const isSelected = selectedTable === table.name
            const isRelated = relatedTables !== null && relatedTables.has(table.name) && !isSelected
            const isDimmed = relatedTables !== null && !relatedTables.has(table.name)
            const cls = [
              'dsh-iui-erd-table',
              isSelected ? 'dsh-iui-erd-table--selected' : '',
              isRelated ? 'dsh-iui-erd-table--related' : '',
              isDimmed ? 'dsh-iui-erd-table--dimmed' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <div
                key={table.name}
                className={cls}
                data-table={table.name}
                data-highlighted={isSelected || isRelated ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className="dsh-iui-erd-table-head"
                  aria-pressed={isSelected}
                  onClick={() => toggleTable(table.name)}
                >
                  <span className="dsh-iui-erd-table-name">{table.name}</span>
                  {table.description && (
                    <span className="dsh-iui-erd-table-desc">{table.description}</span>
                  )}
                </button>
                <ul className="dsh-iui-erd-cols">
                  {table.columns.map((col) => {
                    const fkTarget = col.fk ? tableNameOf(col.fk) : undefined
                    return (
                      <li
                        key={col.name}
                        className={`dsh-iui-erd-col${fkTarget ? ' dsh-iui-erd-col--fk' : ''}`}
                        onClick={fkTarget ? () => setSelectedTable(fkTarget) : undefined}
                        title={col.fk ? `References ${col.fk}` : undefined}
                      >
                        {col.pk && <span className="dsh-iui-erd-key dsh-iui-erd-key--pk">PK</span>}
                        {col.fk && <span className="dsh-iui-erd-key dsh-iui-erd-key--fk">FK</span>}
                        <span>{col.name}</span>
                        <span className="dsh-iui-erd-col-type">
                          {col.type}{col.nullable ? '?' : ''}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export const SchemaErd = defineComponent({
  name: 'SchemaErd',
  category: 'domain',
  description:
    'Interactive database schema and ERD viewer with PK/FK/nullable indicators and click-to-highlight table relationships (bridges DevTools & BI).',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    tables: z.array(tableSchema),
    relations: z.array(relationSchema).optional(),
  }),
  render(props) {
    return <SchemaErdView title={props.title} tables={props.tables} relations={props.relations} />
  },
})

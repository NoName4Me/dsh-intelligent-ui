import { useMemo } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const raciValueSchema = z.enum(['R', 'A', 'C', 'I', ''])

const deliverableSchema = z.object({
  label: z.string(),
  assignments: z.record(raciValueSchema),
})

type RaciValue = z.infer<typeof raciValueSchema>

const RACI_META: Record<Exclude<RaciValue, ''>, { title: string; cls: string }> = {
  R: { title: 'Responsible · 执行负责', cls: 'is-r' },
  A: { title: 'Accountable · 最终问责', cls: 'is-a' },
  C: { title: 'Consulted · 咨询意见', cls: 'is-c' },
  I: { title: 'Informed · 知会同步', cls: 'is-i' },
}

function RaciMatrixView(props: {
  title?: string
  roles: string[]
  deliverables: Array<{ label: string; assignments: Record<string, RaciValue> }>
}) {
  const validated = useMemo(() => {
    return props.deliverables.map((d) => {
      const aRoles = props.roles.filter((role) => d.assignments[role] === 'A')
      const aCount = aRoles.length
      const status: 'ok' | 'missing_a' | 'multiple_a' =
        aCount === 1 ? 'ok' : aCount === 0 ? 'missing_a' : 'multiple_a'
      return { ...d, aCount, aRoles, status }
    })
  }, [props.deliverables, props.roles])

  const issues = validated.filter((v) => v.status !== 'ok')
  const compliantCount = validated.length - issues.length

  return (
    <div className="dsh-iui-prd-card" data-component="RaciMatrix">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div className="dsh-iui-prd-title">{props.title ?? 'RACI 权责矩阵'}</div>
          <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
            {validated.length} 项交付物 · 合规 {compliantCount}/{validated.length}
            {issues.length > 0 ? ` · ${issues.length} 项 A 角色异常` : ''}
          </div>
        </div>

        <div className="dsh-iui-prd-raci-legend" aria-label="RACI 图例">
          {(['R', 'A', 'C', 'I'] as const).map((k) => (
            <span key={k} className="dsh-iui-prd-raci-legend-item" title={RACI_META[k].title}>
              <span className={`dsh-iui-prd-raci-pill ${RACI_META[k].cls}`}>{k}</span>
              <span>{k === 'R' ? '执行' : k === 'A' ? '问责' : k === 'C' ? '咨询' : '知会'}</span>
            </span>
          ))}
        </div>
      </div>

      {issues.length > 0 && (
        <div className="dsh-iui-prd-alert dsh-iui-prd-alert--danger" role="alert">
          权责合规告警：每项交付物须有且仅有 1 个 A（Accountable）——
          {issues
            .map((item) =>
              item.status === 'missing_a'
                ? `「${item.label}」缺失 A`
                : `「${item.label}」存在多重 A (${item.aCount}: ${item.aRoles.join('/')})`,
            )
            .join('；')}
        </div>
      )}

      <div className="dsh-iui-prd-table-wrap">
        <table className="dsh-iui-prd-table dsh-iui-prd-raci-table">
          <thead>
            <tr>
              <th>交付物</th>
              {props.roles.map((role) => (
                <th key={role} className="is-center">
                  {role}
                </th>
              ))}
              <th className="is-center">A 校验</th>
            </tr>
          </thead>
          <tbody>
            {validated.map((row) => {
              const isIssue = row.status !== 'ok'
              return (
                <tr
                  key={row.label}
                  className={isIssue ? 'dsh-iui-prd-raci-row-issue' : undefined}
                  data-deliverable={row.label}
                  data-raci-status={row.status}
                >
                  <td className="dsh-iui-prd-raci-label">{row.label}</td>
                  {props.roles.map((role) => {
                    const val = row.assignments[role] ?? ''
                    return (
                      <td key={role} className="is-center">
                        {val ? (
                          <span
                            className={`dsh-iui-prd-raci-pill ${RACI_META[val].cls}`}
                            title={RACI_META[val].title}
                          >
                            {val}
                          </span>
                        ) : (
                          <span className="dsh-iui-prd-muted">—</span>
                        )}
                      </td>
                    )
                  })}
                  <td className="is-center">
                    {row.status === 'ok' ? (
                      <span className="dsh-iui-badge dsh-iui-badge--positive">合规</span>
                    ) : row.status === 'missing_a' ? (
                      <span className="dsh-iui-badge dsh-iui-badge--warning">缺失 A</span>
                    ) : (
                      <span className="dsh-iui-badge dsh-iui-badge--danger">
                        多重 A ({row.aCount})
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export const RaciMatrix = defineComponent({
  name: 'RaciMatrix',
  category: 'domain',
  description:
    'Cross-team R/A/C/I responsibility matrix that automatically validates every deliverable has exactly one Accountable (A) role and highlights missing or duplicate A compliance issues.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    roles: z.array(z.string()).min(1),
    deliverables: z.array(deliverableSchema).min(1),
  }),
  render(props) {
    return (
      <RaciMatrixView
        title={props.title}
        roles={props.roles}
        deliverables={props.deliverables}
      />
    )
  },
})

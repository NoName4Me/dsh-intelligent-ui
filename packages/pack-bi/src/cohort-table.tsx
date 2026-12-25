import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

interface CohortRow {
  label: string
  size: number
  values: Array<number | null>
}

interface HoveredCell {
  cohortLabel: string
  cohortSize: number
  period: string
  value: number
}

function CohortTableView(props: {
  title?: string
  subtitle?: string
  periodLabel: string
  cohorts: CohortRow[]
  periods: string[]
}) {
  const [hovered, setHovered] = useState<HoveredCell | null>(null)

  const weightedAverages = useMemo(() => {
    return props.periods.map((_, pIdx) => {
      let weightedSum = 0
      let totalSize = 0
      for (const c of props.cohorts) {
        const val = c.values[pIdx]
        if (typeof val === 'number' && Number.isFinite(val) && c.size > 0) {
          weightedSum += val * c.size
          totalSize += c.size
        }
      }
      return totalSize > 0 ? weightedSum / totalSize : null
    })
  }, [props.cohorts, props.periods])

  const totalCohortSize = useMemo(
    () => props.cohorts.reduce((acc, c) => acc + Math.max(0, c.size), 0),
    [props.cohorts],
  )

  const cellColors = (val: number) => {
    const ratio = Math.max(0, Math.min(1, val / 100))
    return {
      background: `rgba(77, 107, 254, ${(0.06 + ratio * 0.78).toFixed(3)})`,
      color: ratio > 0.52 ? '#ffffff' : 'var(--dsh-iui-text)',
    }
  }

  return (
    <div className="dsh-iui-chart-card dsh-iui-cohort-card">
      {(props.title || props.subtitle || hovered) && (
        <div className="dsh-iui-chart-header">
          <div>
            {props.title && <div className="dsh-iui-chart-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-chart-subtitle">{props.subtitle}</div>}
          </div>
          {hovered && (
            <div className="dsh-iui-cohort-hover-pill dsh-iui-num">
              {hovered.cohortLabel} · {hovered.period}: <strong>{hovered.value.toFixed(1)}%</strong>
              <span style={{ opacity: 0.7 }}>
                （≈ {Math.round((hovered.cohortSize * hovered.value) / 100).toLocaleString('zh-CN')} 人）
              </span>
            </div>
          )}
        </div>
      )}

      <div className="dsh-iui-heatmap-wrap">
        <table className="dsh-iui-heatmap dsh-iui-cohort-table">
          <thead>
            <tr>
              <th className="dsh-iui-hm-rowlabel">{props.periodLabel}</th>
              <th className="dsh-iui-num">样本量</th>
              {props.periods.map((p) => (
                <th key={p}>{p}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.cohorts.map((cohort) => (
              <tr key={cohort.label}>
                <th className="dsh-iui-hm-rowlabel">{cohort.label}</th>
                <td className="dsh-iui-cohort-size dsh-iui-num">
                  {cohort.size.toLocaleString('zh-CN')}
                </td>
                {props.periods.map((p, pIdx) => {
                  const val = cohort.values[pIdx]
                  if (val === null || val === undefined || !Number.isFinite(val)) {
                    return (
                      <td key={p} className="dsh-iui-cohort-empty">
                        —
                      </td>
                    )
                  }
                  return (
                    <td
                      key={p}
                      style={cellColors(val)}
                      className="dsh-iui-num"
                      title={`${cohort.label} · ${p}: ${val.toFixed(1)}% (≈ ${Math.round((cohort.size * val) / 100).toLocaleString('zh-CN')} / ${cohort.size.toLocaleString('zh-CN')})`}
                      onMouseEnter={() =>
                        setHovered({
                          cohortLabel: cohort.label,
                          cohortSize: cohort.size,
                          period: p,
                          value: val,
                        })
                      }
                      onMouseLeave={() => setHovered(null)}
                    >
                      {val.toFixed(1)}%
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="dsh-iui-cohort-summary">
              <th className="dsh-iui-hm-rowlabel">加权平均</th>
              <td className="dsh-iui-cohort-size dsh-iui-num">
                {totalCohortSize.toLocaleString('zh-CN')}
              </td>
              {weightedAverages.map((avg, pIdx) => (
                <td
                  key={props.periods[pIdx]}
                  className="dsh-iui-num"
                  style={avg !== null ? { background: 'var(--dsh-iui-accent-soft)', color: 'var(--dsh-iui-text)' } : undefined}
                >
                  {avg !== null ? `${avg.toFixed(1)}%` : '—'}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

export const CohortTable = defineComponent({
  name: 'CohortTable',
  category: 'chart',
  description:
    'Specialized retention cohort triangle with cohort size column, smooth percentage color scale, automatic weighted-average retention row, and hover tooltip.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    periodLabel: z.string().optional().default('同期群'),
    periods: z.array(z.string()).min(1),
    cohorts: z
      .array(
        z.object({
          label: z.string(),
          size: z.number().nonnegative(),
          values: z.array(z.number().nullable()),
        }),
      )
      .min(1),
  }),
  render(props) {
    return (
      <CohortTableView
        title={props.title}
        subtitle={props.subtitle}
        periodLabel={props.periodLabel}
        cohorts={props.cohorts}
        periods={props.periods}
      />
    )
  },
})

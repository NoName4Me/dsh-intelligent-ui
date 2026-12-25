import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatPercent } from '@dsh-iui/viz'
import { buildDecisionMarkdown, normalizeWeights } from './utils.js'

const criterionSchema = z.object({
  id: z.string(),
  label: z.string(),
  weight: z.coerce.number().min(0).max(100),
  description: z.string().optional(),
})

const optionSchema = z.object({
  id: z.string(),
  label: z.string(),
  scores: z.record(z.coerce.number()),
  note: z.string().optional(),
})

type Criterion = z.infer<typeof criterionSchema>
type MatrixOption = z.infer<typeof optionSchema>

function DecisionMatrixView(props: {
  title?: string
  criteria: Criterion[]
  options: MatrixOption[]
  maxScore: number
  showWeights: boolean
  onExportPrd: (payload: {
    title: string
    markdown: string
    winnerId: string
    winnerLabel: string
    winnerScore: number
    weights: Record<string, number>
  }) => void
}) {
  const initialWeights = useMemo(() => {
    const map: Record<string, number> = {}
    for (const c of props.criteria) {
      map[c.id] = c.weight
    }
    return map
  }, [props.criteria])

  const [rawWeights, setRawWeights] = useState<Record<string, number>>(initialWeights)
  const [exported, setExported] = useState(false)

  const criterionIds = useMemo(() => props.criteria.map((c) => c.id), [props.criteria])

  const normalized = useMemo(
    () => normalizeWeights(rawWeights, criterionIds),
    [rawWeights, criterionIds],
  )

  const normalizedSum = useMemo(
    () => criterionIds.reduce((sum, id) => sum + (normalized[id] ?? 0), 0),
    [criterionIds, normalized],
  )

  const rankedOptions = useMemo(() => {
    const rows = props.options.map((opt) => {
      let total = 0
      let topCriterion = ''
      let topContribution = -1
      for (const c of props.criteria) {
        const score = Math.max(0, Math.min(props.maxScore, opt.scores[c.id] ?? 0))
        const contrib = score * ((normalized[c.id] ?? 0) / 100)
        total += contrib
        if (contrib > topContribution) {
          topContribution = contrib
          topCriterion = c.label
        }
      }
      return {
        ...opt,
        totalScore: total,
        topCriterion,
      }
    })
    return rows.sort((a, b) => b.totalScore - a.totalScore)
  }, [props.options, props.criteria, props.maxScore, normalized])

  const winner = rankedOptions[0]
  const runnerUp = rankedOptions[1]
  const margin = winner && runnerUp ? winner.totalScore - runnerUp.totalScore : 0

  const handleWeightChange = (id: string, value: number) => {
    setRawWeights((prev) => ({ ...prev, [id]: Math.max(0, value) }))
    setExported(false)
  }

  const handleReset = () => {
    setRawWeights(initialWeights)
    setExported(false)
  }

  const handleExport = () => {
    if (!winner) return
    const title = props.title ?? '加权决策矩阵'
    const markdown = buildDecisionMarkdown(
      title,
      props.criteria.map((c) => ({
        id: c.id,
        label: c.label,
        normalizedWeight: normalized[c.id] ?? 0,
      })),
      rankedOptions,
    )
    props.onExportPrd({
      title,
      markdown,
      winnerId: winner.id,
      winnerLabel: winner.label,
      winnerScore: Number(winner.totalScore.toFixed(2)),
      weights: normalized,
    })
    setExported(true)
  }

  return (
    <div className="dsh-iui-prd-card" data-component="DecisionMatrix">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div className="dsh-iui-prd-title">{props.title ?? '加权决策矩阵'}</div>
          {winner && (
            <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
              推荐胜出：<strong>{winner.label}</strong>（{winner.totalScore.toFixed(2)} / {props.maxScore}
              {runnerUp ? `，领先 ${margin.toFixed(2)} 分` : ''}）
            </div>
          )}
        </div>
        <div className="dsh-iui-prd-actions">
          <button
            type="button"
            className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
            onClick={handleReset}
          >
            重置权重
          </button>
          <button
            type="button"
            className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
            onClick={handleExport}
          >
            {exported ? '已导出 PRD 段' : '导出 PRD 决策段'}
          </button>
        </div>
      </div>

      {props.showWeights && (
        <div className="dsh-iui-prd-weights">
          <div className="dsh-iui-prd-weights-head">
            <span>调整评估权重（自动归一化）</span>
            <span className="dsh-iui-prd-num" data-testid="weight-sum">
              合计 {formatPercent(normalizedSum, 1)}
            </span>
          </div>
          <div className="dsh-iui-prd-weights-grid">
            {props.criteria.map((c) => {
              const normPct = normalized[c.id] ?? 0
              return (
                <label key={c.id} className="dsh-iui-prd-weight-item">
                  <span className="dsh-iui-prd-weight-top">
                    <span title={c.description}>{c.label}</span>
                    <strong className="dsh-iui-prd-num" data-testid={`weight-pct-${c.id}`}>
                      {formatPercent(normPct, 1)}
                    </strong>
                  </span>
                  <input
                    type="range"
                    className="dsh-iui-prd-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={rawWeights[c.id] ?? c.weight}
                    aria-label={`${c.label} 权重`}
                    onChange={(e) => handleWeightChange(c.id, Number(e.target.value))}
                  />
                </label>
              )
            })}
          </div>
        </div>
      )}

      <div className="dsh-iui-prd-table-wrap">
        <table className="dsh-iui-prd-table">
          <thead>
            <tr>
              <th>排名 / 方案</th>
              {props.criteria.map((c) => (
                <th key={c.id} className="is-num">
                  <div>{c.label}</div>
                  <div className="dsh-iui-prd-th-sub dsh-iui-prd-num">
                    {formatPercent(normalized[c.id] ?? 0, 1)}
                  </div>
                </th>
              ))}
              <th className="is-num">加权总分</th>
            </tr>
          </thead>
          <tbody>
            {rankedOptions.map((opt, idx) => {
              const isWinner = idx === 0
              return (
                <tr
                  key={opt.id}
                  className={isWinner ? 'dsh-iui-prd-row-winner' : undefined}
                  data-option-id={opt.id}
                  data-rank={idx + 1}
                >
                  <td>
                    <div className="dsh-iui-prd-opt-cell">
                      <span
                        className={`dsh-iui-badge ${isWinner ? 'dsh-iui-badge--positive' : 'dsh-iui-badge--neutral'} dsh-iui-prd-num`}
                      >
                        #{idx + 1}
                      </span>
                      <span className="dsh-iui-prd-opt-name">{opt.label}</span>
                      {isWinner && (
                        <span className="dsh-iui-badge dsh-iui-badge--info">推荐</span>
                      )}
                    </div>
                    {opt.note && <div className="dsh-iui-prd-opt-note">{opt.note}</div>}
                  </td>
                  {props.criteria.map((c) => {
                    const score = opt.scores[c.id] ?? 0
                    return (
                      <td key={c.id} className="is-num dsh-iui-prd-num">
                        {score}
                      </td>
                    )
                  })}
                  <td className="is-num dsh-iui-prd-num">
                    <div className="dsh-iui-prd-total-cell">
                      <strong>{opt.totalScore.toFixed(2)}</strong>
                      <div className="dsh-iui-prd-mini-bar" aria-hidden="true">
                        <div
                          className="dsh-iui-prd-mini-bar-fill"
                          style={{
                            width: `${Math.max(0, Math.min(100, (opt.totalScore / Math.max(1, props.maxScore)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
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

export const DecisionMatrix = defineComponent({
  name: 'DecisionMatrix',
  category: 'domain',
  description:
    'Weighted option scoring matrix with draggable auto-normalized (100%) criterion sliders, real-time ranking recalculation, winner highlight, and PRD Markdown export action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    criteria: z.array(criterionSchema).min(1),
    options: z.array(optionSchema).min(1),
    maxScore: z.coerce.number().positive().optional().default(10),
    showWeights: z.boolean().optional().default(true),
  }),
  render(props, ctx) {
    return (
      <DecisionMatrixView
        title={props.title}
        criteria={props.criteria}
        options={props.options}
        maxScore={props.maxScore}
        showWeights={props.showWeights}
        onExportPrd={(payload) => {
          ctx.emitAction('product.export_prd_section', payload, 'DecisionMatrix')
        }}
      />
    )
  },
})

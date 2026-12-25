import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { ChartFrame, ReferenceLine, VIZ_PALETTE, createLinearScale } from '@dsh-iui/viz'
import { buildSmoothSvgPath } from './utils.js'

const stageSchema = z.object({
  id: z.string(),
  label: z.string(),
  actions: z.array(z.string()),
  sentiment: z.coerce.number().min(-2).max(2),
  painPoints: z.array(z.string()).optional(),
  opportunities: z.array(z.string()).optional(),
  metrics: z.string().optional(),
})

type JourneyStage = z.infer<typeof stageSchema>

function sentimentMeta(val: number): { label: string; color: string } {
  if (val >= 1) return { label: '愉悦', color: VIZ_PALETTE[1] }
  if (val > 0) return { label: '正向', color: VIZ_PALETTE[4] }
  if (val === 0) return { label: '平稳', color: '#64748b' }
  if (val > -1.5) return { label: '受阻', color: VIZ_PALETTE[2] }
  return { label: '挫败', color: '#dc2626' }
}

const CURVE_H = 128
const CURVE_PAD_TOP = 24
const CURVE_PAD_BOTTOM = 24

function UserJourneyMapView(props: {
  title?: string
  persona?: string
  stages: JourneyStage[]
  onCreateIssue: (stage: JourneyStage, opportunity: string) => void
}) {
  const [createdKeys, setCreatedKeys] = useState<Set<string>>(() => new Set())
  const count = props.stages.length
  const viewW = Math.max(480, count * 140)
  const colW = viewW / count

  const yScale = useMemo(
    () => createLinearScale([-2, 2], [CURVE_H - CURVE_PAD_BOTTOM, CURVE_PAD_TOP]),
    [],
  )

  const points = useMemo(
    () =>
      props.stages.map((s, idx) => ({
        x: colW * idx + colW / 2,
        y: yScale(Math.max(-2, Math.min(2, s.sentiment))),
        stage: s,
      })),
    [props.stages, colW, yScale],
  )

  const pathD = useMemo(() => buildSmoothSvgPath(points), [points])

  const handleOppClick = (stage: JourneyStage, opp: string) => {
    const key = `${stage.id}:${opp}`
    props.onCreateIssue(stage, opp)
    setCreatedKeys((prev) => {
      const next = new Set(prev)
      next.add(key)
      return next
    })
  }

  return (
    <div className="dsh-iui-prd-card" data-component="UserJourneyMap">
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="dsh-iui-prd-title">{props.title ?? '用户旅程泳道图'}</span>
            {props.persona && (
              <span className="dsh-iui-badge dsh-iui-badge--info">
                画像：{props.persona}
              </span>
            )}
          </div>
          <div className="dsh-iui-prd-subtitle">
            {count} 个旅程阶段 · 点击机会点可发起创建优化 Issue
          </div>
        </div>
      </div>

      <div className="dsh-iui-prd-journey-scroll">
        <div
          className="dsh-iui-prd-journey-inner"
          style={{ minWidth: `${Math.max(520, count * 138)}px` }}
        >
          {/* Stage header row */}
          <div
            className="dsh-iui-prd-journey-row"
            style={{ gridTemplateColumns: `84px repeat(${count}, minmax(0, 1fr))` }}
          >
            <div className="dsh-iui-prd-journey-lane">阶段</div>
            {props.stages.map((stage, idx) => (
              <div key={stage.id} className="dsh-iui-prd-journey-stage-head">
                <span className="dsh-iui-prd-num dsh-iui-prd-journey-idx">0{idx + 1}</span>
                <span>{stage.label}</span>
              </div>
            ))}
          </div>

          {/* Smooth SVG sentiment curve aligned over stage columns */}
          <div
            className="dsh-iui-prd-journey-row dsh-iui-prd-journey-row--curve"
            style={{ gridTemplateColumns: `84px minmax(0, 1fr)` }}
          >
            <div className="dsh-iui-prd-journey-lane">情绪曲线</div>
            <div className="dsh-iui-prd-journey-curve-wrap">
              <ChartFrame
                viewWidth={viewW}
                viewHeight={CURVE_H}
                height={CURVE_H}
                ariaLabel="用户情绪曲线"
                className="dsh-iui-prd-journey-frame"
              >
                <ReferenceLine
                  orientation="horizontal"
                  position={yScale(0)}
                  start={8}
                  end={viewW - 8}
                  dashArray="3 3"
                  color="var(--dsh-iui-border-strong, rgba(15,23,42,0.22))"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke={VIZ_PALETTE[0]}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  data-testid="journey-curve"
                />
                {points.map((pt) => {
                  const meta = sentimentMeta(pt.stage.sentiment)
                  const sign = pt.stage.sentiment > 0 ? '+' : ''
                  return (
                    <g key={pt.stage.id}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={6}
                        fill={meta.color}
                        stroke="var(--dsh-iui-surface, #fff)"
                        strokeWidth={2}
                      />
                      <text
                        x={pt.x}
                        y={pt.stage.sentiment >= 0 ? pt.y - 12 : pt.y + 18}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={650}
                        className="dsh-iui-prd-num"
                        fill={meta.color}
                      >
                        {`${sign}${pt.stage.sentiment} ${meta.label}`}
                      </text>
                    </g>
                  )
                })}
              </ChartFrame>
            </div>
          </div>

          {/* Actions lane */}
          <div
            className="dsh-iui-prd-journey-row"
            style={{ gridTemplateColumns: `84px repeat(${count}, minmax(0, 1fr))` }}
          >
            <div className="dsh-iui-prd-journey-lane">用户行为</div>
            {props.stages.map((stage) => (
              <div key={stage.id} className="dsh-iui-prd-journey-cell">
                <ul className="dsh-iui-prd-journey-list">
                  {stage.actions.map((act, i) => (
                    <li key={i}>{act}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* Pain points lane */}
          <div
            className="dsh-iui-prd-journey-row"
            style={{ gridTemplateColumns: `84px repeat(${count}, minmax(0, 1fr))` }}
          >
            <div className="dsh-iui-prd-journey-lane">痛点</div>
            {props.stages.map((stage) => (
              <div key={stage.id} className="dsh-iui-prd-journey-cell">
                {stage.painPoints && stage.painPoints.length > 0 ? (
                  <ul className="dsh-iui-prd-journey-list is-pain">
                    {stage.painPoints.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="dsh-iui-prd-muted">—</span>
                )}
              </div>
            ))}
          </div>

          {/* Opportunities lane (interactive buttons) */}
          <div
            className="dsh-iui-prd-journey-row"
            style={{ gridTemplateColumns: `84px repeat(${count}, minmax(0, 1fr))` }}
          >
            <div className="dsh-iui-prd-journey-lane">机会点</div>
            {props.stages.map((stage) => (
              <div key={stage.id} className="dsh-iui-prd-journey-cell">
                {stage.opportunities && stage.opportunities.length > 0 ? (
                  <div className="dsh-iui-prd-opp-list">
                    {stage.opportunities.map((opp, i) => {
                      const key = `${stage.id}:${opp}`
                      const done = createdKeys.has(key)
                      return (
                        <button
                          key={i}
                          type="button"
                          className={`dsh-iui-prd-opp-btn${done ? ' is-created' : ''}`}
                          onClick={() => handleOppClick(stage, opp)}
                          title="点击创建体验优化 Issue"
                        >
                          <span>{opp}</span>
                          <span className="dsh-iui-prd-opp-cta">
                            {done ? '已申请' : '+ Issue'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <span className="dsh-iui-prd-muted">—</span>
                )}
              </div>
            ))}
          </div>

          {/* Optional metrics lane */}
          {props.stages.some((s) => Boolean(s.metrics)) && (
            <div
              className="dsh-iui-prd-journey-row"
              style={{ gridTemplateColumns: `84px repeat(${count}, minmax(0, 1fr))` }}
            >
              <div className="dsh-iui-prd-journey-lane">关键指标</div>
              {props.stages.map((stage) => (
                <div key={stage.id} className="dsh-iui-prd-journey-cell dsh-iui-prd-num">
                  {stage.metrics ?? '—'}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export const UserJourneyMap = defineComponent({
  name: 'UserJourneyMap',
  category: 'domain',
  description:
    'User journey swimlane map with horizontal stage columns, pure SVG smooth sentiment curve (-2 to +2), actions/pain points/opportunities lanes, and clickable opportunities triggering product.create_issue.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    persona: z.string().optional(),
    stages: z.array(stageSchema).min(1),
  }),
  render(props, ctx) {
    return (
      <UserJourneyMapView
        title={props.title}
        persona={props.persona}
        stages={props.stages}
        onCreateIssue={(stage, opportunity) => {
          ctx.emitAction(
            'product.create_issue',
            {
              source: 'UserJourneyMap',
              persona: props.persona,
              stageId: stage.id,
              stageLabel: stage.label,
              sentiment: stage.sentiment,
              title: opportunity,
            },
            'UserJourneyMap',
          )
        }}
      />
    )
  },
})

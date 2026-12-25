import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const stageStatusSchema = z
  .enum(['completed', 'active', 'delayed', 'pending', 'blocked'])
  .default('pending')

const judicialStageSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: stageStatusSchema.optional(),
  plannedDate: z.string().optional(),
  actualDate: z.string().optional(),
  elapsedDays: z.coerce.number().optional(),
  overdueDays: z.coerce.number().optional(),
  owner: z.string().optional(),
  note: z.string().optional(),
})

const deadlineSchema = z.object({
  label: z.string(),
  date: z.string().optional(),
  daysLeft: z.coerce.number(),
  kind: z.enum(['statute', 'seizure', 'guarantee', 'other']).optional().default('other'),
})

type JudicialStage = z.infer<typeof judicialStageSchema>

const STATUS_META: Record<
  z.infer<typeof stageStatusSchema>,
  { label: string; tone: 'positive' | 'info' | 'warning' | 'danger' | 'neutral' }
> = {
  completed: { label: '已完成', tone: 'positive' },
  active: { label: '推进中', tone: 'info' },
  delayed: { label: '超期滞后', tone: 'warning' },
  blocked: { label: '受阻/中止', tone: 'danger' },
  pending: { label: '待启动', tone: 'neutral' },
}

const judicialTimelinePropsSchema = z.object({
  title: z.string().optional(),
  caseNo: z.string().optional(),
  court: z.string().optional(),
  currentStage: z.string().optional(),
  totalElapsedDays: z.coerce.number().optional(),
  statuteDaysLeft: z.coerce.number().optional(),
  seizureRenewalDaysLeft: z.coerce.number().optional(),
  deadlines: z.array(deadlineSchema).optional().default([]),
  stages: z.array(judicialStageSchema).default([]),
})

function deadlineTone(daysLeft: number): 'danger' | 'warning' | 'positive' {
  if (daysLeft <= 15) return 'danger'
  if (daysLeft <= 45) return 'warning'
  return 'positive'
}

function JudicialTimelineView({
  props,
  onEscalate,
}: {
  props: z.infer<typeof judicialTimelinePropsSchema>
  onEscalate: (stage: JudicialStage) => void
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedStage = props.stages.find((s) => s.id === selectedId) ?? null

  const allDeadlines = [...(props.deadlines ?? [])]
  if (props.statuteDaysLeft !== undefined) {
    allDeadlines.unshift({
      label: '诉讼时效剩余',
      daysLeft: props.statuteDaysLeft,
      kind: 'statute',
    })
  }
  if (props.seizureRenewalDaysLeft !== undefined) {
    allDeadlines.unshift({
      label: '查封续封到期',
      daysLeft: props.seizureRenewalDaysLeft,
      kind: 'seizure',
    })
  }

  const computedElapsed =
    props.totalElapsedDays ??
    props.stages.reduce((acc, s) => acc + (s.elapsedDays ?? 0), 0)

  const completedCount = props.stages.filter((s) => s.status === 'completed').length
  const progressPct =
    props.stages.length > 0 ? Math.round((completedCount / props.stages.length) * 100) : 0

  return (
    <section className="dsh-iui-amc-card" aria-label={props.title ?? '司法处置里程碑与时效'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{props.title ?? '司法处置里程碑与法定时效'}</div>
          <div className="dsh-iui-amc-subtitle">
            {[props.caseNo, props.court, computedElapsed > 0 ? `累计耗时 ${computedElapsed} 天` : '']
              .filter(Boolean)
              .join(' · ') || '立案 → 保全查封 → 一审/二审 → 执行评估 → 一拍/二拍/变卖 → 分配结案'}
          </div>
        </div>
        <span className="dsh-iui-badge dsh-iui-badge--info">进度 {progressPct}%</span>
      </div>

      {/* Deadline countdown warning chips */}
      {allDeadlines.length > 0 && (
        <div className="dsh-iui-amc-deadlines" role="list" aria-label="法定时效提醒">
          {allDeadlines.map((dl, idx) => {
            const tone = deadlineTone(dl.daysLeft)
            return (
              <div
                key={`${dl.label}-${idx}`}
                role="listitem"
                className={`dsh-iui-amc-deadline is-${tone}`}
              >
                <span className="dsh-iui-amc-deadline-label">{dl.label}</span>
                <strong className="dsh-iui-amc-tabular">
                  {dl.daysLeft < 0
                    ? `已超期 ${Math.abs(dl.daysLeft)} 天`
                    : `剩 ${dl.daysLeft} 天`}
                </strong>
                {dl.date && <span className="dsh-iui-amc-deadline-date">{dl.date}</span>}
              </div>
            )
          })}
        </div>
      )}

      {/* Horizontal / wrapping milestone track */}
      {props.stages.length === 0 ? (
        <div className="dsh-iui-empty">暂无司法节点数据</div>
      ) : (
        <div className="dsh-iui-amc-timeline" role="group" aria-label="司法处置阶段">
          {props.stages.map((stage, idx) => {
            const status = stage.status ?? 'pending'
            const meta = STATUS_META[status]
            const isCurrent =
              stage.id === props.currentStage ||
              stage.label === props.currentStage ||
              status === 'active'
            const isSelected = selectedId === stage.id

            return (
              <button
                key={stage.id}
                type="button"
                className={`dsh-iui-amc-stage is-${status}${isCurrent ? ' is-current' : ''}${
                  isSelected ? ' is-selected' : ''
                }`}
                aria-pressed={isSelected}
                onClick={() => setSelectedId(isSelected ? null : stage.id)}
              >
                <div className="dsh-iui-amc-stage-top">
                  <span className="dsh-iui-amc-stage-idx">{idx + 1}</span>
                  <span className={`dsh-iui-badge dsh-iui-badge--${meta.tone}`}>
                    {meta.label}
                  </span>
                </div>
                <div className="dsh-iui-amc-stage-name">{stage.label}</div>
                <div className="dsh-iui-amc-stage-meta dsh-iui-amc-tabular">
                  {stage.actualDate ?? stage.plannedDate ?? '待定'}
                  {stage.elapsedDays !== undefined ? ` · ${stage.elapsedDays}天` : ''}
                  {stage.overdueDays && stage.overdueDays > 0 ? (
                    <span className="dsh-iui-amc-overdue"> 超{stage.overdueDays}天</span>
                  ) : null}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {selectedStage && (
        <div className="dsh-iui-amc-detail" role="region" aria-label="阶段详情">
          <div className="dsh-iui-amc-detail-head">
            <div className="dsh-iui-amc-detail-title-group">
              <strong>{selectedStage.label}</strong>
              <span
                className={`dsh-iui-badge dsh-iui-badge--${
                  STATUS_META[selectedStage.status ?? 'pending'].tone
                }`}
              >
                {STATUS_META[selectedStage.status ?? 'pending'].label}
              </span>
            </div>
            {(selectedStage.status === 'delayed' ||
              selectedStage.status === 'blocked' ||
              (selectedStage.overdueDays ?? 0) > 0) && (
              <button
                type="button"
                className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--danger"
                onClick={() => onEscalate(selectedStage)}
              >
                升级督办
              </button>
            )}
          </div>
          <div className="dsh-iui-amc-detail-kv">
            {selectedStage.owner && <span>主办人：{selectedStage.owner}</span>}
            {selectedStage.plannedDate && <span>计划：{selectedStage.plannedDate}</span>}
            {selectedStage.actualDate && <span>实际：{selectedStage.actualDate}</span>}
            {selectedStage.note && <span>备注：{selectedStage.note}</span>}
          </div>
        </div>
      )}
    </section>
  )
}

export const JudicialTimeline = defineComponent({
  name: 'JudicialTimeline',
  category: 'domain',
  description:
    'Judicial enforcement milestone tracker (filing → preservation/seizure → trial → appraisal → 1st/2nd auction/sale → distribution) with elapsed duration, statute-of-limitations and seizure-renewal countdown warnings, and risk escalation via amc.escalate_risk.',
  acceptsChildren: false,
  props: judicialTimelinePropsSchema,
  render(props, ctx) {
    return (
      <JudicialTimelineView
        props={props}
        onEscalate={(stage) => {
          ctx.emitAction(
            'amc.escalate_risk',
            {
              source: 'JudicialTimeline',
              caseNo: props.caseNo,
              court: props.court,
              stageId: stage.id,
              stageLabel: stage.label,
              status: stage.status,
              overdueDays: stage.overdueDays,
              statuteDaysLeft: props.statuteDaysLeft,
              seizureRenewalDaysLeft: props.seizureRenewalDaysLeft,
            },
            'JudicialTimeline',
          )
        }}
      />
    )
  },
})

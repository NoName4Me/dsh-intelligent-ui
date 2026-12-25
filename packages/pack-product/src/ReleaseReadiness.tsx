import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { formatPercent } from '@dsh-iui/viz'

const gateSchema = z.object({
  id: z.string(),
  area: z.string(),
  item: z.string(),
  status: z.enum(['passed', 'pending', 'blocked', 'waived']),
  blocker: z.boolean().optional().default(false),
  owner: z.string().optional(),
  evidence: z.string().optional(),
})

type ReleaseGate = z.infer<typeof gateSchema>
type GateStatus = ReleaseGate['status']

const STATUS_LABEL: Record<GateStatus, string> = {
  passed: '已通过',
  pending: '待签核',
  blocked: '阻塞',
  waived: '已豁免',
}

const STATUS_BADGE: Record<GateStatus, string> = {
  passed: 'positive',
  pending: 'warning',
  blocked: 'danger',
  waived: 'neutral',
}

type Verdict = 'Go' | 'Conditional Go' | 'No-Go'

function ReleaseReadinessView(props: {
  release: string
  targetDate?: string
  gates: ReleaseGate[]
  onSubmitApproval: (payload: {
    release: string
    targetDate?: string
    verdict: Verdict
    unresolvedBlockers: number
    gates: Array<{ id: string; area: string; item: string; status: GateStatus; blocker: boolean }>
  }) => void
}) {
  const [statusOverrides, setStatusOverrides] = useState<Record<string, GateStatus>>({})
  const [submitted, setSubmitted] = useState(false)

  const effectiveGates = useMemo(
    () =>
      props.gates.map((g) => ({
        ...g,
        currentStatus: statusOverrides[g.id] ?? g.status,
      })),
    [props.gates, statusOverrides],
  )

  const groups = useMemo(() => {
    const order: string[] = []
    const map = new Map<string, typeof effectiveGates>()
    for (const g of effectiveGates) {
      if (!map.has(g.area)) {
        map.set(g.area, [])
        order.push(g.area)
      }
      map.get(g.area)!.push(g)
    }
    return order.map((area) => ({ area, gates: map.get(area)! }))
  }, [effectiveGates])

  const unresolvedBlockers = useMemo(
    () =>
      effectiveGates.filter(
        (g) => g.blocker && g.currentStatus !== 'passed' && g.currentStatus !== 'waived',
      ),
    [effectiveGates],
  )

  const clearedCount = useMemo(
    () =>
      effectiveGates.filter((g) => g.currentStatus === 'passed' || g.currentStatus === 'waived')
        .length,
    [effectiveGates],
  )

  const pendingOrBlockedCount = effectiveGates.length - clearedCount
  const completionPct =
    effectiveGates.length > 0 ? (clearedCount / effectiveGates.length) * 100 : 100

  const verdict: Verdict =
    unresolvedBlockers.length > 0
      ? 'No-Go'
      : pendingOrBlockedCount > 0
        ? 'Conditional Go'
        : 'Go'

  const verdictBadge =
    verdict === 'Go' ? 'positive' : verdict === 'Conditional Go' ? 'warning' : 'danger'

  const handleToggle = (gate: (typeof effectiveGates)[number]) => {
    const isCleared = gate.currentStatus === 'passed' || gate.currentStatus === 'waived'
    const next: GateStatus = isCleared ? (gate.blocker ? 'blocked' : 'pending') : 'passed'
    setStatusOverrides((prev) => ({ ...prev, [gate.id]: next }))
    setSubmitted(false)
  }

  const handleSubmit = () => {
    props.onSubmitApproval({
      release: props.release,
      targetDate: props.targetDate,
      verdict,
      unresolvedBlockers: unresolvedBlockers.length,
      gates: effectiveGates.map((g) => ({
        id: g.id,
        area: g.area,
        item: g.item,
        status: g.currentStatus,
        blocker: Boolean(g.blocker),
      })),
    })
    setSubmitted(true)
  }

  return (
    <div className="dsh-iui-prd-card" data-component="ReleaseReadiness" data-verdict={verdict}>
      <div className="dsh-iui-prd-header">
        <div className="dsh-iui-prd-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="dsh-iui-prd-title">上线门禁 · {props.release}</span>
            <span
              className={`dsh-iui-badge dsh-iui-badge--${verdictBadge} dsh-iui-prd-verdict`}
              data-testid="release-verdict"
            >
              {verdict}
            </span>
          </div>
          <div className="dsh-iui-prd-subtitle dsh-iui-prd-num">
            {props.targetDate ? `计划发布：${props.targetDate} · ` : ''}
            门禁完成 {clearedCount}/{effectiveGates.length}（{formatPercent(completionPct, 0)}）
            {unresolvedBlockers.length > 0
              ? ` · ${unresolvedBlockers.length} 项未解除 blocker`
              : ''}
          </div>
        </div>

        <button
          type="button"
          className={`dsh-iui-btn dsh-iui-btn--sm ${
            verdict === 'No-Go' ? 'dsh-iui-btn--danger' : 'dsh-iui-btn--primary'
          }`}
          onClick={handleSubmit}
        >
          {submitted ? '已提交发布审批' : '提交发布审批'}
        </button>
      </div>

      <div className="dsh-iui-prd-okr-track" aria-hidden="true">
        <div
          className={`dsh-iui-prd-okr-fill dsh-iui-prd-okr-fill--${
            verdict === 'Go' ? 'high' : verdict === 'Conditional Go' ? 'medium' : 'low'
          }`}
          style={{ width: `${completionPct}%` }}
        />
      </div>

      {verdict === 'No-Go' && (
        <div className="dsh-iui-prd-alert dsh-iui-prd-alert--danger" role="alert">
          存在 {unresolvedBlockers.length} 项未解除阻塞门禁（Blocker）：
          {unresolvedBlockers.map((b) => b.item).join('、')}
        </div>
      )}

      <div className="dsh-iui-prd-gate-groups">
        {groups.map((group) => {
          const groupCleared = group.gates.filter(
            (g) => g.currentStatus === 'passed' || g.currentStatus === 'waived',
          ).length
          return (
            <section key={group.area} className="dsh-iui-prd-gate-group">
              <header className="dsh-iui-prd-gate-group-head">
                <span>{group.area}</span>
                <span className="dsh-iui-prd-num dsh-iui-prd-muted">
                  {groupCleared}/{group.gates.length}
                </span>
              </header>
              <div className="dsh-iui-prd-gate-list">
                {group.gates.map((gate) => {
                  const isChecked = gate.currentStatus === 'passed' || gate.currentStatus === 'waived'
                  return (
                    <div
                      key={gate.id}
                      className={`dsh-iui-prd-gate-item${
                        gate.blocker && !isChecked ? ' is-blocker-open' : ''
                      }`}
                      data-gate-id={gate.id}
                    >
                      <label className="dsh-iui-prd-gate-check">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggle(gate)}
                        />
                        <span className={isChecked ? 'is-done' : undefined}>{gate.item}</span>
                      </label>
                      <div className="dsh-iui-prd-gate-meta">
                        {gate.blocker && (
                          <span className="dsh-iui-badge dsh-iui-badge--danger">blocker</span>
                        )}
                        <span className={`dsh-iui-badge dsh-iui-badge--${STATUS_BADGE[gate.currentStatus]}`}>
                          {STATUS_LABEL[gate.currentStatus]}
                        </span>
                        {gate.owner && <span className="dsh-iui-prd-muted">{gate.owner}</span>}
                      </div>
                      {gate.evidence && (
                        <div className="dsh-iui-prd-gate-evidence">{gate.evidence}</div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export const ReleaseReadiness = defineComponent({
  name: 'ReleaseReadiness',
  category: 'domain',
  description:
    'Go / No-Go release readiness gate checklist grouped by area (QA/Security/Docs/Ops) with automatic blocker verdict badge, local gate toggling, and approval submission via product.sync_roadmap.',
  acceptsChildren: false,
  props: z.object({
    release: z.string(),
    targetDate: z.string().optional(),
    gates: z.array(gateSchema).min(1),
  }),
  render(props, ctx) {
    return (
      <ReleaseReadinessView
        release={props.release}
        targetDate={props.targetDate}
        gates={props.gates}
        onSubmitApproval={(payload) => {
          ctx.emitAction('product.sync_roadmap', payload, 'ReleaseReadiness')
        }}
      />
    )
  },
})

import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { copyToClipboard } from './utils.js'

const stepSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string().optional(),
  command: z.string().optional(),
  dangerous: z.boolean().optional().default(false),
  done: z.boolean().optional().default(false),
})

type RunbookStep = z.infer<typeof stepSchema>

const SEVERITY_TONE: Record<'sev1' | 'sev2' | 'sev3' | 'info', 'danger' | 'warning' | 'info' | 'neutral'> = {
  sev1: 'danger',
  sev2: 'warning',
  sev3: 'info',
  info: 'neutral',
}

function RunbookView(props: {
  title: string
  severity?: 'sev1' | 'sev2' | 'sev3' | 'info'
  incidentId?: string
  steps: RunbookStep[]
  onRunStep: (step: RunbookStep) => void
}) {
  const [completed, setCompleted] = useState<Set<string>>(() => {
    const init = new Set<string>()
    for (const s of props.steps) {
      if (s.done) init.add(s.id)
    }
    return init
  })
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [requestedIds, setRequestedIds] = useState<Set<string>>(new Set())

  const total = props.steps.length
  const doneCount = props.steps.filter((s) => completed.has(s.id)).length
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0

  const toggleDone = (id: string) => {
    setCompleted((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleCopy = (step: RunbookStep) => {
    if (!step.command) return
    void copyToClipboard(step.command)
    setCopiedId(step.id)
    setTimeout(() => setCopiedId((curr) => (curr === step.id ? null : curr)), 1500)
  }

  const handleRequestRun = (step: RunbookStep) => {
    props.onRunStep(step)
    setRequestedIds((prev) => {
      const next = new Set(prev)
      next.add(step.id)
      return next
    })
  }

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="dsh-iui-ops-title">{props.title}</span>
            {props.severity && (
              <span className={`dsh-iui-badge dsh-iui-badge--${SEVERITY_TONE[props.severity]}`}>
                {props.severity.toUpperCase()}
              </span>
            )}
            {props.incidentId && (
              <span className="dsh-iui-badge dsh-iui-badge--neutral dsh-iui-ops-mono">
                {props.incidentId}
              </span>
            )}
          </div>
          <div className="dsh-iui-ops-subtitle dsh-iui-ops-mono">
            {doneCount}/{total} completed ({pct}%) · 命令执行需人工审批
          </div>
        </div>
      </div>

      <div className="dsh-iui-runbook-progress" aria-hidden="true">
        <div className="dsh-iui-runbook-progress-bar" style={{ width: `${pct}%` }} />
      </div>

      <div className="dsh-iui-runbook-steps">
        {props.steps.map((step) => {
          const isDone = completed.has(step.id)
          const isRequested = requestedIds.has(step.id)
          const cls = [
            'dsh-iui-runbook-step',
            isDone ? 'dsh-iui-runbook-step--done' : '',
            step.dangerous ? 'dsh-iui-runbook-step--dangerous' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <div key={step.id} className={cls}>
              <div className="dsh-iui-runbook-step-head">
                <label className={`dsh-iui-runbook-check${isDone ? ' dsh-iui-runbook-check--done' : ''}`}>
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggleDone(step.id)}
                  />
                  <span>{step.title}</span>
                </label>
                <div className="dsh-iui-runbook-actions">
                  {step.dangerous && (
                    <span className="dsh-iui-badge dsh-iui-badge--danger">高危</span>
                  )}
                  {step.command && (
                    <button
                      type="button"
                      className={`dsh-iui-btn dsh-iui-btn--sm${step.dangerous ? ' dsh-iui-btn--danger' : ' dsh-iui-btn--primary'}`}
                      onClick={() => handleRequestRun(step)}
                    >
                      {isRequested ? '已申请审批' : '申请执行'}
                    </button>
                  )}
                </div>
              </div>

              {step.detail && <p className="dsh-iui-runbook-detail">{step.detail}</p>}

              {step.command && (
                <div className="dsh-iui-runbook-cmd-wrap">
                  <pre className="dsh-iui-runbook-cmd"><code>{step.command}</code></pre>
                  <button
                    type="button"
                    className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                    onClick={() => handleCopy(step)}
                  >
                    {copiedId === step.id ? '已复制' : '复制'}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export const Runbook = defineComponent({
  name: 'Runbook',
  category: 'domain',
  description:
    'Interactive incident response & ops runbook with severity badge, step completion checkboxes, copyable command blocks, and explicit approval-gated execution button.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    severity: z.enum(['sev1', 'sev2', 'sev3', 'info']).optional().default('info'),
    incidentId: z.string().optional(),
    steps: z.array(stepSchema).min(1),
  }),
  render(props, ctx) {
    return (
      <RunbookView
        title={props.title}
        severity={props.severity}
        incidentId={props.incidentId}
        steps={props.steps}
        onRunStep={(step) => {
          ctx.emitAction(
            'devops.run_step',
            {
              incidentId: props.incidentId,
              runbookTitle: props.title,
              stepId: step.id,
              stepTitle: step.title,
              command: step.command,
              dangerous: step.dangerous,
            },
            'Runbook',
          )
        }}
      />
    )
  },
})

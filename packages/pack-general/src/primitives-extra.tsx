import { useState } from 'react'
import { z } from 'zod'
import { defineComponent, sanitizeUrl } from '@dsh-iui/core'
import { SafeMarkdown } from './markdown.js'
import { SandboxHtmlView } from './sandbox.js'

export const Timeline = defineComponent({
  name: 'Timeline',
  category: 'display',
  description: 'Vertical editorial timeline for itineraries, roadmaps, incident logs, or histories.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(
      z.object({
        time: z.string().optional(),
        title: z.string(),
        description: z.string().optional(),
        badge: z.string().optional(),
        tone: z.enum(['neutral', 'info', 'positive', 'warning', 'danger']).optional().default('info'),
      }),
    ).min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-timeline">
        {props.items.map((item, idx) => (
          <div key={`${item.title}-${idx}`} className="dsh-iui-timeline-item">
            <div className="dsh-iui-timeline-rail">
              <span className={`dsh-iui-timeline-dot dsh-iui-timeline-dot--${item.tone}`} />
            </div>
            <div className="dsh-iui-timeline-content">
              <div className="dsh-iui-timeline-head">
                {item.time && <span className="dsh-iui-timeline-time">{item.time}</span>}
                <span className="dsh-iui-timeline-title">{item.title}</span>
                {item.badge && (
                  <span className={`dsh-iui-badge dsh-iui-badge--${item.tone}`}>{item.badge}</span>
                )}
              </div>
              {item.description && <div className="dsh-iui-timeline-desc">{item.description}</div>}
            </div>
          </div>
        ))}
      </div>
    )
  },
})

export const Steps = defineComponent({
  name: 'Steps',
  category: 'display',
  description: 'Numbered procedure or progress steps (vertical or horizontal).',
  acceptsChildren: false,
  props: z.object({
    direction: z.enum(['vertical', 'horizontal']).optional().default('vertical'),
    steps: z.array(
      z.object({
        title: z.string(),
        description: z.string().optional(),
        status: z.enum(['done', 'active', 'pending']).optional().default('pending'),
      }),
    ).min(1),
  }),
  render(props) {
    return (
      <div className={props.direction === 'horizontal' ? 'dsh-iui-steps dsh-iui-steps--horizontal' : 'dsh-iui-steps'}>
        {props.steps.map((step, idx) => (
          <div key={`${step.title}-${idx}`} className="dsh-iui-step">
            <span className={`dsh-iui-step-num dsh-iui-step-num--${step.status}`}>
              {step.status === 'done' ? '✓' : idx + 1}
            </span>
            <div className="dsh-iui-step-body">
              <div className="dsh-iui-step-title">{step.title}</div>
              {step.description && <div className="dsh-iui-step-desc">{step.description}</div>}
            </div>
          </div>
        ))}
      </div>
    )
  },
})

interface ChecklistItem {
  id?: string
  label: string
  checked?: boolean
  note?: string
}

function ChecklistView({
  title,
  items,
  showProgress,
}: {
  title?: string
  items: ChecklistItem[]
  showProgress: boolean
}) {
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    items.forEach((item, idx) => {
      initial[item.id ?? String(idx)] = Boolean(item.checked)
    })
    return initial
  })

  const doneCount = items.filter((item, idx) => checkedMap[item.id ?? String(idx)] ?? Boolean(item.checked)).length
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0

  return (
    <div className="dsh-iui-checklist">
      {(title || showProgress) && (
        <div className="dsh-iui-checklist-head">
          {title && <strong style={{ fontSize: 13.5 }}>{title}</strong>}
          {showProgress && (
            <span className="dsh-iui-badge dsh-iui-badge--info">
              {doneCount}/{items.length} ({pct}%)
            </span>
          )}
        </div>
      )}
      {showProgress && (
        <div className="dsh-iui-progress-track">
          <div className="dsh-iui-progress-fill dsh-iui-progress-fill--positive" style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="dsh-iui-checklist-items">
        {items.map((item, idx) => {
          const key = item.id ?? String(idx)
          const isChecked = checkedMap[key] ?? Boolean(item.checked)
          return (
            <label key={key} className="dsh-iui-check-item">
              <input
                type="checkbox"
                checked={isChecked}
                onChange={(e) => setCheckedMap((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              <div>
                <div className={isChecked ? 'dsh-iui-check-label dsh-iui-check-label--done' : 'dsh-iui-check-label'}>
                  {item.label}
                </div>
                {item.note && <div className="dsh-iui-check-note">{item.note}</div>}
              </div>
            </label>
          )
        })}
      </div>
    </div>
  )
}

export const Checklist = defineComponent({
  name: 'Checklist',
  category: 'input',
  description: 'Interactive local checkable task/packing/review list with live completion progress.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    showProgress: z.boolean().optional().default(true),
    items: z.array(
      z.object({
        id: z.string().optional(),
        label: z.string(),
        checked: z.boolean().optional(),
        note: z.string().optional(),
      }),
    ).min(1),
  }),
  render(props) {
    return <ChecklistView title={props.title} items={props.items} showProgress={props.showProgress} />
  },
})

export const Markdown = defineComponent({
  name: 'Markdown',
  category: 'typography',
  description: 'Safe inline Markdown block inside cards/tabs (headings, emphasis, lists, code, sanitized links).',
  acceptsChildren: false,
  props: z.object({
    content: z.string(),
  }),
  render(props) {
    return <SafeMarkdown content={props.content} />
  },
})

function AccordionView({
  items,
  allowMultiple,
}: {
  items: Array<{ title: string; summary?: string; content: string; defaultOpen?: boolean }>
  allowMultiple: boolean
}) {
  const [openSet, setOpenSet] = useState<Set<number>>(() => {
    const s = new Set<number>()
    items.forEach((item, idx) => {
      if (item.defaultOpen) s.add(idx)
    })
    return s
  })

  const toggle = (idx: number) => {
    setOpenSet((prev) => {
      const next = allowMultiple ? new Set(prev) : new Set<number>()
      if (prev.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  return (
    <div className="dsh-iui-accordion">
      {items.map((item, idx) => {
        const isOpen = openSet.has(idx)
        return (
          <div key={`${item.title}-${idx}`} className="dsh-iui-acc-item">
            <button
              type="button"
              className="dsh-iui-acc-trigger"
              aria-expanded={isOpen}
              onClick={() => toggle(idx)}
            >
              <span>
                {item.title}
                {item.summary && (
                  <span className="dsh-iui-text--caption" style={{ marginLeft: 8, fontWeight: 400 }}>
                    {item.summary}
                  </span>
                )}
              </span>
              <span
                aria-hidden="true"
                className={isOpen ? 'dsh-iui-acc-chevron dsh-iui-acc-chevron--open' : 'dsh-iui-acc-chevron'}
              >
                ▸
              </span>
            </button>
            {isOpen && (
              <div className="dsh-iui-acc-panel">
                <SafeMarkdown content={item.content} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export const Accordion = defineComponent({
  name: 'Accordion',
  category: 'navigation',
  description: 'Collapsible FAQ / progressive disclosure sections.',
  acceptsChildren: false,
  props: z.object({
    allowMultiple: z.boolean().optional().default(false),
    items: z.array(
      z.object({
        title: z.string(),
        summary: z.string().optional(),
        content: z.string(),
        defaultOpen: z.boolean().optional(),
      }),
    ).min(1),
  }),
  render(props) {
    return <AccordionView items={props.items} allowMultiple={props.allowMultiple} />
  },
})

export const Quote = defineComponent({
  name: 'Quote',
  category: 'typography',
  description: 'Editorial pull-quote with optional author and source attribution.',
  acceptsChildren: false,
  props: z.object({
    text: z.string(),
    author: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props) {
    return (
      <blockquote className="dsh-iui-quote">
        <div className="dsh-iui-quote-text">{props.text}</div>
        {(props.author || props.source) && (
          <div className="dsh-iui-quote-meta">
            {props.author && <span>— {props.author}</span>}
            {props.author && props.source && <span> · </span>}
            {props.source && <span>{props.source}</span>}
          </div>
        )}
      </blockquote>
    )
  },
})

export const SegmentedControl = defineComponent({
  name: 'SegmentedControl',
  category: 'input',
  description: 'Sleek pill segmented control for switching modes/views bound to reactive state.',
  acceptsChildren: false,
  props: z.object({
    label: z.string().optional(),
    value: z.string(),
    options: z.array(z.union([z.string(), z.object({ label: z.string(), value: z.string() })])).min(2),
    onChange: z.function().args(z.string()).returns(z.any()).optional(),
  }),
  render(props) {
    const opts = props.options.map((o) => (typeof o === 'string' ? { label: o, value: o } : o))
    return (
      <div className="dsh-iui-field">
        {props.label && <span className="dsh-iui-field-label">{props.label}</span>}
        <div className="dsh-iui-segmented" role="radiogroup" aria-label={props.label ?? 'Options'}>
          {opts.map((opt) => {
            const active = props.value === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={active ? 'dsh-iui-seg-btn dsh-iui-seg-btn--active' : 'dsh-iui-seg-btn'}
                onClick={() => props.onChange?.(opt.value)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>
    )
  },
})

function QuizView(props: {
  question: string
  options: Array<{ label: string; value: string; explanation?: string }>
  answer: string
  explanation?: string
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const chosen = props.options.find((o) => o.value === selected)
  const isCorrect = selected !== null && selected === props.answer

  return (
    <div className="dsh-iui-quiz">
      <div className="dsh-iui-quiz-q">{props.question}</div>
      <div className="dsh-iui-quiz-options">
        {props.options.map((opt) => {
          const isPicked = selected === opt.value
          const isRight = opt.value === props.answer
          let cls = 'dsh-iui-quiz-opt'
          if (selected !== null) {
            if (isRight) cls += ' dsh-iui-quiz-opt--correct'
            else if (isPicked) cls += ' dsh-iui-quiz-opt--wrong'
          }
          return (
            <button
              key={opt.value}
              type="button"
              className={cls}
              onClick={() => setSelected(opt.value)}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
      {selected !== null && (
        <div className="dsh-iui-quiz-explain">
          <strong>{isCorrect ? '✓ 回答正确' : '✗ 再想想'}</strong>
          {(chosen?.explanation || props.explanation) && (
            <div style={{ marginTop: 4 }}>{chosen?.explanation ?? props.explanation}</div>
          )}
        </div>
      )}
    </div>
  )
}

export const Quiz = defineComponent({
  name: 'Quiz',
  category: 'input',
  description: 'Interactive multiple-choice quiz with instant client-side grading and explanation reveal.',
  acceptsChildren: false,
  props: z.object({
    question: z.string(),
    options: z.array(
      z.union([
        z.string(),
        z.object({ label: z.string(), value: z.string(), explanation: z.string().optional() }),
      ]),
    ).min(2),
    answer: z.string(),
    explanation: z.string().optional(),
  }),
  render(props) {
    const normalized = props.options.map((o) =>
      typeof o === 'string' ? { label: o, value: o } : o,
    )
    return (
      <QuizView
        question={props.question}
        options={normalized}
        answer={props.answer}
        explanation={props.explanation}
      />
    )
  },
})

export const BarList = defineComponent({
  name: 'BarList',
  category: 'display',
  description: 'Clean horizontal ranked comparison bars for scores, shares, or breakdowns.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    max: z.number().positive().optional(),
    items: z.array(
      z.object({
        label: z.string(),
        value: z.number(),
        displayValue: z.string().optional(),
        hint: z.string().optional(),
        tone: z.enum(['info', 'positive', 'warning', 'danger', 'neutral']).optional().default('info'),
      }),
    ).min(1),
  }),
  render(props) {
    const peak = props.max ?? Math.max(1, ...props.items.map((i) => Math.max(0, i.value)))
    return (
      <div className="dsh-iui-barlist">
        {props.title && <strong style={{ fontSize: 13.5 }}>{props.title}</strong>}
        {props.items.map((item, idx) => {
          const pct = Math.max(2, Math.min(100, (Math.max(0, item.value) / peak) * 100))
          return (
            <div key={`${item.label}-${idx}`} className="dsh-iui-barlist-row">
              <div className="dsh-iui-barlist-meta">
                <span>
                  {item.label}
                  {item.hint && (
                    <span className="dsh-iui-text--caption" style={{ marginLeft: 6 }}>
                      {item.hint}
                    </span>
                  )}
                </span>
                <span className="dsh-iui-barlist-val">{item.displayValue ?? item.value.toLocaleString('zh-CN')}</span>
              </div>
              <div className="dsh-iui-barlist-track">
                <div
                  className={`dsh-iui-barlist-fill dsh-iui-barlist-fill--${item.tone}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    )
  },
})

function computeSimpleDiff(before: string, after: string): Array<{ kind: 'same' | 'del' | 'add'; text: string }> {
  const a = before.replace(/\r\n/g, '\n').split('\n')
  const b = after.replace(/\r\n/g, '\n').split('\n')
  const out: Array<{ kind: 'same' | 'del' | 'add'; text: string }> = []
  let i = 0
  let j = 0

  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] })
      i += 1
      j += 1
    } else if (i < a.length && (j >= b.length || !b.slice(j, j + 4).includes(a[i]))) {
      out.push({ kind: 'del', text: a[i] })
      i += 1
    } else if (j < b.length) {
      out.push({ kind: 'add', text: b[j] })
      j += 1
    }
  }
  return out
}

function CodeDiffView({ title, before, after }: { title?: string; before: string; after: string }) {
  const [copied, setCopied] = useState(false)
  const lines = computeSimpleDiff(before, after)

  const handleCopy = () => {
    try {
      void navigator.clipboard?.writeText(after)
    } catch {
      // Ignore in headless tests.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  return (
    <div className="dsh-iui-diff">
      <div className="dsh-iui-diff-head">
        <span>{title ?? 'Diff'}</span>
        <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost" onClick={handleCopy}>
          {copied ? '已复制' : '复制新版'}
        </button>
      </div>
      <div className="dsh-iui-diff-body">
        {lines.map((line, idx) => (
          <div
            key={idx}
            className={
              line.kind === 'add'
                ? 'dsh-iui-diff-line dsh-iui-diff-line--add'
                : line.kind === 'del'
                  ? 'dsh-iui-diff-line dsh-iui-diff-line--del'
                  : 'dsh-iui-diff-line'
            }
          >
            <span className="dsh-iui-diff-sigil">
              {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
            </span>
            <span>{line.text}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export const CodeDiff = defineComponent({
  name: 'CodeDiff',
  category: 'display',
  description: 'Line-by-line before/after code diff viewer with copy-updated button.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    before: z.string(),
    after: z.string(),
    language: z.string().optional(),
  }),
  render(props) {
    return <CodeDiffView title={props.title} before={props.before} after={props.after} />
  },
})

export const LinkCard = defineComponent({
  name: 'LinkCard',
  category: 'display',
  description: 'Clean external reference card with URL scheme sanitization.',
  acceptsChildren: false,
  props: z.object({
    title: z.string(),
    url: z.string(),
    description: z.string().optional(),
    domain: z.string().optional(),
    badge: z.string().optional(),
  }),
  render(props) {
    const safeHref = sanitizeUrl(props.url)
    let host = props.domain
    if (!host && safeHref) {
      try {
        host = new URL(safeHref).hostname
      } catch {
        host = undefined
      }
    }
    const inner = (
      <>
        <div>
          <div className="dsh-iui-linkcard-title">{props.title}</div>
          {props.description && <div className="dsh-iui-linkcard-desc">{props.description}</div>}
          {host && <div className="dsh-iui-linkcard-domain">{host}</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {props.badge && <span className="dsh-iui-badge dsh-iui-badge--neutral">{props.badge}</span>}
          {safeHref && <span aria-hidden="true" style={{ opacity: 0.45 }}>↗</span>}
        </div>
      </>
    )

    if (!safeHref) {
      return <div className="dsh-iui-linkcard" aria-disabled="true">{inner}</div>
    }
    return (
      <a className="dsh-iui-linkcard" href={safeHref} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    )
  },
})

export const SandboxHtml = defineComponent({
  name: 'SandboxHtml',
  category: 'display',
  description:
    'Isolated escape hatch for custom interactive HTML/SVG/Canvas simulations that primitives cannot express. Runs inside a strict CSP sandboxed iframe with zero network or parent-origin access.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    html: z.string(),
    height: z.coerce.number().optional().default(280).transform((v) => Math.max(120, Math.min(720, Math.round(v)))),
  }),
  render(props) {
    return <SandboxHtmlView title={props.title} html={props.html} height={props.height} />
  },
})

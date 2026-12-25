import React, { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent, definePack } from '@dsh-iui/core'
import {
  Accordion,
  BarList,
  Checklist,
  CodeDiff,
  LinkCard,
  Markdown,
  Quiz,
  Quote,
  SandboxHtml,
  SegmentedControl,
  Steps,
  Timeline,
} from './primitives-extra.js'

const toneEnum = z.enum(['neutral', 'info', 'positive', 'warning', 'danger'])

const Stack = defineComponent({
  name: 'Stack',
  category: 'layout',
  description: 'Flex container for vertical or horizontal layout with consistent spacing.',
  acceptsChildren: true,
  props: z.object({
    direction: z.enum(['vertical', 'horizontal']).optional().default('vertical'),
    gap: z.enum(['xs', 'sm', 'md', 'lg']).optional().default('md'),
    align: z.enum(['start', 'center', 'end', 'stretch']).optional().default('stretch'),
    justify: z.enum(['start', 'center', 'end', 'between']).optional().default('start'),
    wrap: z.boolean().optional().default(false),
  }),
  render(props, ctx) {
    const gapPx = { xs: 6, sm: 10, md: 14, lg: 20 }[props.gap]
    const alignMap = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' }
    const justifyMap = { start: 'flex-start', center: 'center', end: 'flex-end', between: 'space-between' }
    return (
      <div
        className="dsh-iui-stack"
        style={{
          flexDirection: props.direction === 'horizontal' ? 'row' : 'column',
          gap: `${gapPx}px`,
          alignItems: alignMap[props.align],
          justifyContent: justifyMap[props.justify],
          flexWrap: props.wrap ? 'wrap' : 'nowrap',
        }}
      >
        {ctx.children}
      </div>
    )
  },
})

const Grid = defineComponent({
  name: 'Grid',
  category: 'layout',
  description: 'Responsive grid layout with equal columns.',
  acceptsChildren: true,
  props: z.object({
    columns: z.coerce.number().optional().default(2).transform((v) => Math.max(1, Math.min(6, Math.round(v)))),
    gap: z.enum(['xs', 'sm', 'md', 'lg']).optional().default('md'),
  }),
  render(props, ctx) {
    const gapPx = { xs: 6, sm: 10, md: 12, lg: 18 }[props.gap]
    return (
      <div
        className="dsh-iui-grid"
        style={{
          gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))`,
          gap: `${gapPx}px`,
        }}
      >
        {ctx.children}
      </div>
    )
  },
})

const Card = defineComponent({
  name: 'Card',
  category: 'layout',
  description: 'Clean editorial surface container with optional title, subtitle, and semantic tone.',
  acceptsChildren: true,
  props: z.object({
    title: z.string().optional(),
    subtitle: z.string().optional(),
    tone: z.enum(['default', 'subtle', 'info', 'positive', 'warning', 'danger']).optional().default('default'),
    padding: z.enum(['sm', 'md', 'lg']).optional().default('md'),
  }),
  render(props, ctx) {
    const classes = ['dsh-iui-card']
    if (props.tone !== 'default') classes.push(`dsh-iui-card--${props.tone}`)
    if (props.padding !== 'md') classes.push(`dsh-iui-card--pad-${props.padding}`)
    return (
      <div className={classes.join(' ')}>
        {(props.title || props.subtitle) && (
          <div className="dsh-iui-card-header">
            {props.title && <div className="dsh-iui-card-title">{props.title}</div>}
            {props.subtitle && <div className="dsh-iui-card-subtitle">{props.subtitle}</div>}
          </div>
        )}
        {ctx.children}
      </div>
    )
  },
})

const Divider = defineComponent({
  name: 'Divider',
  category: 'layout',
  description: 'Subtle horizontal hairline separator.',
  acceptsChildren: false,
  props: z.object({}),
  render() {
    return <hr className="dsh-iui-divider" />
  },
})

const Text = defineComponent({
  name: 'Text',
  category: 'typography',
  description: 'Semantic text element with preset editorial hierarchy and tones.',
  acceptsChildren: true,
  props: z.object({
    variant: z.enum(['heading', 'subheading', 'body', 'caption', 'mono']).optional().default('body'),
    tone: z.enum(['default', 'muted', 'info', 'positive', 'warning', 'danger']).optional().default('default'),
    weight: z.enum(['normal', 'medium', 'semibold', 'bold']).optional(),
  }),
  render(props, ctx) {
    const classes = ['dsh-iui-text', `dsh-iui-text--${props.variant}`]
    if (props.tone !== 'default') classes.push(`dsh-iui-tone--${props.tone}`)
    const weightMap = { normal: 400, medium: 500, semibold: 600, bold: 700 }
    return (
      <div
        className={classes.join(' ')}
        style={props.weight ? { fontWeight: weightMap[props.weight] } : undefined}
      >
        {ctx.children}
      </div>
    )
  },
})

const Badge = defineComponent({
  name: 'Badge',
  category: 'display',
  description: 'Compact pill tag for status, category, or delta callout.',
  acceptsChildren: false,
  props: z.object({
    label: z.string(),
    tone: toneEnum.optional().default('neutral'),
  }),
  render(props) {
    return <span className={`dsh-iui-badge dsh-iui-badge--${props.tone}`}>{props.label}</span>
  },
})

const Callout = defineComponent({
  name: 'Callout',
  category: 'display',
  description: 'Highlighted tip, note, warning, or risk summary box.',
  acceptsChildren: true,
  props: z.object({
    title: z.string().optional(),
    tone: z.enum(['info', 'positive', 'warning', 'danger']).optional().default('info'),
  }),
  render(props, ctx) {
    return (
      <div className={`dsh-iui-callout dsh-iui-callout--${props.tone}`}>
        {props.title && <div className="dsh-iui-callout-title">{props.title}</div>}
        <div>{ctx.children}</div>
      </div>
    )
  },
})

const Metric = defineComponent({
  name: 'Metric',
  category: 'display',
  description: 'Key numeric readout with tabular numerals, trend badge, and optional hint.',
  acceptsChildren: false,
  props: z.object({
    label: z.string(),
    value: z.union([z.string(), z.number()]),
    delta: z.string().optional(),
    trend: z.enum(['up', 'down', 'flat']).optional(),
    hint: z.string().optional(),
  }),
  render(props) {
    const badgeTone = props.trend === 'up' ? 'positive' : props.trend === 'down' ? 'danger' : 'neutral'
    const prefix = props.trend === 'up' ? '↑ ' : props.trend === 'down' ? '↓ ' : ''
    return (
      <div className="dsh-iui-metric">
        <div className="dsh-iui-metric-label">{props.label}</div>
        <div className="dsh-iui-metric-value-row">
          <span className="dsh-iui-metric-value">{String(props.value)}</span>
          {props.delta && (
            <span className={`dsh-iui-badge dsh-iui-badge--${badgeTone}`}>
              {prefix}{props.delta}
            </span>
          )}
        </div>
        {props.hint && <div className="dsh-iui-metric-hint">{props.hint}</div>}
      </div>
    )
  },
})

const KeyValue = defineComponent({
  name: 'KeyValue',
  category: 'display',
  description: 'Quiet hairline-separated key-value summary list.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(
      z.object({
        key: z.string(),
        value: z.union([z.string(), z.number(), z.boolean()]),
      }),
    ),
  }),
  render(props) {
    return (
      <div className="dsh-iui-kv">
        {props.items.map((item, idx) => (
          <div key={`${item.key}-${idx}`} className="dsh-iui-kv-row">
            <span className="dsh-iui-kv-key">{item.key}</span>
            <span className="dsh-iui-kv-val">{String(item.value)}</span>
          </div>
        ))}
      </div>
    )
  },
})

const Progress = defineComponent({
  name: 'Progress',
  category: 'display',
  description: 'Horizontal progress bar with label and percentage.',
  acceptsChildren: false,
  props: z.object({
    label: z.string().optional(),
    value: z.number(),
    max: z.number().positive().optional().default(100),
    tone: z.enum(['info', 'positive', 'warning', 'danger']).optional().default('info'),
    showPercent: z.boolean().optional().default(true),
  }),
  render(props) {
    const pct = Math.max(0, Math.min(100, (props.value / props.max) * 100))
    return (
      <div className="dsh-iui-progress">
        {(props.label || props.showPercent) && (
          <div className="dsh-iui-progress-header">
            <span>{props.label ?? ''}</span>
            {props.showPercent && <span>{pct.toFixed(0)}%</span>}
          </div>
        )}
        <div className="dsh-iui-progress-track">
          <div
            className={`dsh-iui-progress-fill dsh-iui-progress-fill--${props.tone}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    )
  },
})

const Compare = defineComponent({
  name: 'Compare',
  category: 'display',
  description: 'Side-by-side option comparison cards with optional recommended highlight.',
  acceptsChildren: false,
  props: z.object({
    items: z.array(
      z.object({
        title: z.string(),
        badge: z.string().optional(),
        value: z.string().optional(),
        highlight: z.boolean().optional(),
        points: z.array(z.string()).default([]),
      }),
    ).min(1),
  }),
  render(props) {
    return (
      <div className="dsh-iui-compare">
        {props.items.map((item, idx) => (
          <div
            key={`${item.title}-${idx}`}
            className={item.highlight ? 'dsh-iui-compare-card dsh-iui-compare-card--highlight' : 'dsh-iui-compare-card'}
          >
            <div className="dsh-iui-compare-top">
              <span className="dsh-iui-compare-title">{item.title}</span>
              {item.badge && (
                <span className={`dsh-iui-badge dsh-iui-badge--${item.highlight ? 'info' : 'neutral'}`}>
                  {item.badge}
                </span>
              )}
            </div>
            {item.value && <div className="dsh-iui-compare-value">{item.value}</div>}
            {item.points.length > 0 && (
              <ul className="dsh-iui-compare-list">
                {item.points.map((pt, i) => <li key={i}>{pt}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
    )
  },
})

function GeneralTableView(props: {
  columns: Array<string | { key: string; label: string; align?: 'left' | 'right' }>
  rows: Array<Record<string, unknown>>
  compact?: boolean
  searchable?: boolean
}) {
  const [query, setQuery] = useState('')
  const [sortCol, setSortCol] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const normalizedCols = useMemo(
    () =>
      props.columns.map((c) =>
        typeof c === 'string' ? { key: c, label: c, align: 'left' as const } : { ...c, align: c.align ?? 'left' },
      ),
    [props.columns],
  )

  const displayRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let rows = q
      ? props.rows.filter((r) =>
          normalizedCols.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q)),
        )
      : [...props.rows]
    if (sortCol) {
      rows.sort((a, b) => {
        const av = a[sortCol]
        const bv = b[sortCol]
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''))
        return sortDir === 'asc' ? cmp : -cmp
      })
    }
    return rows
  }, [normalizedCols, props.rows, query, sortCol, sortDir])

  const handleSort = (key: string) => {
    if (sortCol === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortCol(key)
      setSortDir('asc')
    }
  }

  return (
    <div className="dsh-iui-table-wrap">
      {props.searchable && (
        <div className="dsh-iui-table-toolbar">
          <input
            className="dsh-iui-input"
            placeholder="Filter rows…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="dsh-iui-text--caption">{displayRows.length} rows</span>
        </div>
      )}
      <div className="dsh-iui-table-scroll">
        <table className={props.compact ? 'dsh-iui-table dsh-iui-table--compact' : 'dsh-iui-table'}>
          <thead>
            <tr>
              {normalizedCols.map((col) => (
                <th
                  key={col.key}
                  className={`dsh-iui-th-sortable${col.align === 'right' ? ' dsh-iui-num' : ''}`}
                  onClick={() => handleSort(col.key)}
                >
                  {col.label}
                  {sortCol === col.key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((row, idx) => (
              <tr key={idx}>
                {normalizedCols.map((col) => (
                  <td key={col.key} className={col.align === 'right' ? 'dsh-iui-num' : undefined}>
                    {String(row[col.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
            {displayRows.length === 0 && (
              <tr>
                <td colSpan={normalizedCols.length} style={{ textAlign: 'center', opacity: 0.6 }}>
                  No matching rows
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const Table = defineComponent({
  name: 'Table',
  category: 'data',
  description: 'Clean data table with click-to-sort headers and optional client-side search.',
  acceptsChildren: false,
  props: z.object({
    columns: z.array(
      z.union([
        z.string(),
        z.object({ key: z.string(), label: z.string(), align: z.enum(['left', 'right']).optional() }),
      ]),
    ),
    rows: z.array(z.record(z.any())),
    compact: z.boolean().optional().default(false),
    searchable: z.boolean().optional().default(false),
  }),
  render(props) {
    return (
      <GeneralTableView
        columns={props.columns}
        rows={props.rows}
        compact={props.compact}
        searchable={props.searchable}
      />
    )
  },
})

function TabsView(props: { defaultIndex: number; children: React.ReactNode }) {
  const tabChildren = React.Children.toArray(props.children).filter(React.isValidElement)
  const [active, setActive] = useState(Math.max(0, Math.min(props.defaultIndex, Math.max(0, tabChildren.length - 1))))

  const labels = tabChildren.map((child, idx) => {
    const childProps = child.props as { label?: string; children?: React.ReactNode }
    if (typeof childProps.label === 'string') return childProps.label
    if (React.isValidElement(childProps.children)) {
      const inner = childProps.children.props as { 'data-tab-label'?: string }
      if (typeof inner['data-tab-label'] === 'string') return inner['data-tab-label']
    }
    return `Tab ${idx + 1}`
  })

  const safeActive = Math.min(active, Math.max(0, tabChildren.length - 1))

  return (
    <div className="dsh-iui-tabs">
      <div className="dsh-iui-tablist" role="tablist">
        {labels.map((label, idx) => (
          <button
            key={`${label}-${idx}`}
            type="button"
            role="tab"
            aria-selected={idx === safeActive}
            className={idx === safeActive ? 'dsh-iui-tab-btn dsh-iui-tab-btn--active' : 'dsh-iui-tab-btn'}
            onClick={() => setActive(idx)}
          >
            {label}
          </button>
        ))}
      </div>
      <div>{tabChildren[safeActive]}</div>
    </div>
  )
}

const Tabs = defineComponent({
  name: 'Tabs',
  category: 'navigation',
  description: 'Interactive tabbed container switching between nested <Tab label="..."> panels.',
  acceptsChildren: true,
  props: z.object({
    defaultIndex: z.number().int().min(0).optional().default(0),
  }),
  render(props, ctx) {
    return <TabsView defaultIndex={props.defaultIndex}>{ctx.children}</TabsView>
  },
})

const Tab = defineComponent({
  name: 'Tab',
  category: 'navigation',
  description: 'Single tab panel inside <Tabs>.',
  acceptsChildren: true,
  props: z.object({
    label: z.string(),
  }),
  render(props, ctx) {
    return <div data-tab-label={props.label}>{ctx.children}</div>
  },
})

const Slider = defineComponent({
  name: 'Slider',
  category: 'input',
  description: 'Tactile numeric range slider bound to reactive state.',
  acceptsChildren: false,
  props: z.object({
    label: z.string(),
    value: z.number(),
    min: z.number().optional().default(0),
    max: z.number().optional().default(100),
    step: z.number().positive().optional().default(1),
    unit: z.string().optional().default(''),
    onChange: z.function().args(z.number()).returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <label className="dsh-iui-field">
        <div className="dsh-iui-field-label-row">
          <span className="dsh-iui-field-label">{props.label}</span>
          <span className="dsh-iui-field-value">
            {props.value}{props.unit ? ` ${props.unit}` : ''}
          </span>
        </div>
        <input
          type="range"
          className="dsh-iui-slider"
          min={props.min}
          max={props.max}
          step={props.step}
          value={props.value}
          onChange={(e) => props.onChange?.(Number(e.target.value))}
        />
      </label>
    )
  },
})

const Toggle = defineComponent({
  name: 'Toggle',
  category: 'input',
  description: 'Boolean switch bound to reactive state.',
  acceptsChildren: false,
  props: z.object({
    label: z.string(),
    checked: z.boolean(),
    onChange: z.function().args(z.boolean()).returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        className="dsh-iui-toggle"
        onClick={() => props.onChange?.(!props.checked)}
      >
        <span className={props.checked ? 'dsh-iui-toggle-track dsh-iui-toggle-track--on' : 'dsh-iui-toggle-track'}>
          <span className="dsh-iui-toggle-thumb" />
        </span>
        <span>{props.label}</span>
      </button>
    )
  },
})

const Select = defineComponent({
  name: 'Select',
  category: 'input',
  description: 'Dropdown selector bound to reactive state.',
  acceptsChildren: false,
  props: z.object({
    label: z.string().optional(),
    value: z.string(),
    options: z.array(z.union([z.string(), z.object({ label: z.string(), value: z.string() })])),
    onChange: z.function().args(z.string()).returns(z.any()).optional(),
  }),
  render(props) {
    const opts = props.options.map((o) => (typeof o === 'string' ? { label: o, value: o } : o))
    return (
      <label className="dsh-iui-field">
        {props.label && <span className="dsh-iui-field-label">{props.label}</span>}
        <select
          className="dsh-iui-select"
          value={props.value}
          onChange={(e) => props.onChange?.(e.target.value)}
        >
          {opts.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    )
  },
})

const Input = defineComponent({
  name: 'Input',
  category: 'input',
  description: 'Text or numeric input bound to reactive state.',
  acceptsChildren: false,
  props: z.object({
    label: z.string().optional(),
    value: z.union([z.string(), z.number()]),
    placeholder: z.string().optional(),
    type: z.enum(['text', 'number']).optional().default('text'),
    onChange: z.function().args(z.any()).returns(z.any()).optional(),
  }),
  render(props) {
    return (
      <label className="dsh-iui-field">
        {props.label && <span className="dsh-iui-field-label">{props.label}</span>}
        <input
          className="dsh-iui-input"
          type={props.type}
          value={String(props.value)}
          placeholder={props.placeholder}
          onChange={(e) =>
            props.onChange?.(props.type === 'number' ? Number(e.target.value) : e.target.value)
          }
        />
      </label>
    )
  },
})

const Button = defineComponent({
  name: 'Button',
  category: 'input',
  description: 'Action button that updates local state or dispatches a host action (e.g. `action("dsh.followup", { text: "..." })`).',
  acceptsChildren: false,
  props: z.object({
    label: z.string(),
    variant: z.enum(['primary', 'secondary', 'ghost', 'danger']).optional().default('secondary'),
    size: z.enum(['sm', 'md']).optional().default('md'),
    onClick: z.function().args().returns(z.any()).optional(),
  }),
  render(props) {
    const classes = ['dsh-iui-btn']
    if (props.variant === 'primary') classes.push('dsh-iui-btn--primary')
    if (props.variant === 'ghost') classes.push('dsh-iui-btn--ghost')
    if (props.variant === 'danger') classes.push('dsh-iui-btn--danger')
    if (props.size === 'sm') classes.push('dsh-iui-btn--sm')
    return (
      <button type="button" className={classes.join(' ')} onClick={() => props.onClick?.()}>
        {props.label}
      </button>
    )
  },
})

/** Curated general-purpose Intelligent UI primitive pack (31 primitives + SandboxHtml escape hatch). */
export const generalPack = definePack({
  id: 'general',
  name: 'General Conversation UI',
  description:
    'Editorial layout, typography, comparisons, timelines, checklists, quizzes, accordions, code diffs, link cards, interactive controls, and isolated SandboxHtml escape hatch.',
  version: '0.2.0',
  defaultEnabled: true,
  priority: 10,
  components: [
    // Layout (4)
    Stack,
    Grid,
    Card,
    Divider,
    // Typography (3)
    Text,
    Markdown,
    Quote,
    // Display (10)
    Badge,
    Callout,
    Metric,
    KeyValue,
    Progress,
    Compare,
    Timeline,
    Steps,
    BarList,
    CodeDiff,
    LinkCard,
    // Data & Navigation (4)
    Table,
    Tabs,
    Tab,
    Accordion,
    // Interactive Controls (8)
    Slider,
    Toggle,
    SegmentedControl,
    Select,
    Input,
    Button,
    Checklist,
    Quiz,
    // Escape hatch (1)
    SandboxHtml,
  ],
  actions: [
    {
      name: 'dsh.followup',
      description: 'Submit a follow-up question directly into the active DeepSeek Harness conversation (`{ text: string }`).',
      requiresApproval: false,
    },
  ],
  routing: {
    alwaysResident: true,
    summaryOneLiner: '通用布局、对比、时间线、步骤条、表单计算器、Quiz 与受控沙盒 HTML（31 个原语）',
  },
  promptGuidelines: [
    'Compose interactive calculators with `SegmentedControl`/`Slider`/`Toggle` feeding computed expressions into `Metric` and `BarList`.',
    'Avoid heavy box nesting: put quiet `Metric` blocks directly inside one `Card` instead of wrapping every metric in its own `Card`.',
    'Use `Timeline` for itineraries/roadmaps, `Steps` for procedures, `Checklist` for actionable task lists, `Accordion` for FAQs, and `Quiz` for interactive learning.',
    'Use `Compare` for 2–4 option trade-offs and `CodeDiff` for before/after code edits.',
    'Use `SandboxHtml` ONLY as an escape hatch when custom Canvas/SVG animations or physics/math simulations cannot be built with standard primitives.',
    'Offer helpful next-step action buttons using `action("dsh.followup", { text: "..." })`.',
  ],
  fewShotExamples: [
    {
      title: 'Interactive Mortgage / Payment Estimator with Breakdown',
      code: `const [mode, setMode] = useState("equal")
const [amount, setAmount] = useState(120)
const [rate, setRate] = useState(3.4)
const [years, setYears] = useState(30)

<Card title="月供试算器" subtitle="切换还款方式或拖动滑块实时测算">
  <SegmentedControl label="还款方式" value={mode} options={[{ label: "等额本息", value: "equal" }, { label: "公积金 2.85%", value: "fund" }]} onChange={(v) => setMode(v)} />
  <Grid columns={3} gap="md">
    <Slider label="贷款金额" unit="万" value={amount} min={20} max={500} step={10} onChange={(v) => setAmount(v)} />
    <Slider label="商贷年利率" unit="%" value={rate} min={2.0} max={6.0} step={0.1} onChange={(v) => setRate(v)} />
    <Slider label="贷款年限" unit="年" value={years} min={5} max={30} step={5} onChange={(v) => setYears(v)} />
  </Grid>
  <Grid columns={3} gap="sm">
    <Metric
      label="预计月供"
      value={\`¥\${Math.round((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)).toLocaleString()}\`}
      delta={mode === "fund" ? "公积金优惠" : "商业贷款"}
      trend={mode === "fund" ? "up" : "flat"}
    />
    <Metric label="本金" value={\`¥\${amount}万\`} />
    <Metric
      label="总利息"
      value={\`¥\${Math.round((((amount * 10000 * ((mode === "fund" ? 2.85 : rate) / 1200) * Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12)) / (Math.pow(1 + (mode === "fund" ? 2.85 : rate) / 1200, years * 12) - 1)) * years * 12 - amount * 10000) / 10000)}万\`}
    />
  </Grid>
</Card>`,
    },
  ],
})

export {
  Accordion,
  BarList,
  Checklist,
  CodeDiff,
  LinkCard,
  Markdown,
  Quiz,
  Quote,
  SandboxHtml,
  SegmentedControl,
  Steps,
  Timeline,
}

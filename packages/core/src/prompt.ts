import { z, type ZodTypeAny } from 'zod'
import type { AnyComponentDefinition, DomainPack, PackRegistry } from './catalog.js'
import type { DatasetSummary } from './dataset.js'
import {
  resolveActivePacks,
  type PackActivationReason,
  type PackRoutingContext,
  type PromptDisclosureMode,
} from './routing.js'

export interface CompilePromptOptions {
  /** Optional progressive-disclosure mode: include 1-line summaries of disabled packs. */
  includeDisabledSummaries?: boolean
  /** Fence language name advertised to the model (default: 'dsh-ui'). */
  fenceTag?: string
  /** Include pack few-shot examples (default: true). */
  includeExamples?: boolean
  /** 'full' emits all enabled packs; 'progressive' keeps L1/L2 full and L3 one-liners. */
  disclosureMode?: PromptDisclosureMode
  /** Routing context used when `disclosureMode === 'progressive'`. */
  routing?: PackRoutingContext
  /** Name of the Host tool models can call to activate a deferred pack on demand. */
  activationToolName?: string
  /** Lightweight summaries of datasets available via `dataset("<id>")` in this session. */
  availableDatasets?: ReadonlyArray<DatasetSummary>
}

export interface CompiledPrompt {
  text: string
  enabledPackIds: string[]
  deferredPackIds: string[]
  activationReasons: Record<string, PackActivationReason>
  componentCount: number
  charCount: number
  estimatedTokens: number
}

function describeZodType(schema: ZodTypeAny, depth = 0): string {
  if (depth > 3) return 'any'
  if (schema instanceof z.ZodOptional) {
    return `${describeZodType(schema.unwrap(), depth)}?`
  }
  if (schema instanceof z.ZodDefault) {
    return `${describeZodType(schema._def.innerType, depth)}?`
  }
  if (schema instanceof z.ZodNullable) {
    return `${describeZodType(schema.unwrap(), depth)} | null`
  }
  if (schema instanceof z.ZodEffects) {
    return describeZodType(schema.innerType(), depth)
  }
  if (schema instanceof z.ZodString) return 'string'
  if (schema instanceof z.ZodNumber) return 'number'
  if (schema instanceof z.ZodBoolean) return 'boolean'
  if (schema instanceof z.ZodLiteral) return JSON.stringify(schema.value)
  if (schema instanceof z.ZodEnum) {
    return (schema.options as string[]).map((o) => JSON.stringify(o)).join(' | ')
  }
  if (schema instanceof z.ZodUnion) {
    return (schema.options as ZodTypeAny[]).map((o) => describeZodType(o, depth + 1)).join(' | ')
  }
  if (schema instanceof z.ZodArray) {
    return `${describeZodType(schema.element, depth + 1)}[]`
  }
  if (schema instanceof z.ZodObject) {
    const entries = Object.entries(schema.shape as Record<string, ZodTypeAny>)
    if (entries.length === 0) return '{}'
    const inner = entries
      .map(([k, v]) => `${k}${isOptionalSchema(v) ? '?' : ''}: ${describeZodType(v, depth + 1)}`)
      .join(', ')
    return `{ ${inner} }`
  }
  if (schema instanceof z.ZodRecord) {
    return `Record<string, ${describeZodType(schema.valueSchema, depth + 1)}>`
  }
  if (schema instanceof z.ZodFunction) {
    return '(...args) => void'
  }
  return 'any'
}

function isOptionalSchema(schema: ZodTypeAny): boolean {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodDefault) return true
  if (schema instanceof z.ZodEffects) return isOptionalSchema(schema.innerType())
  return false
}

function formatComponentSignature(comp: AnyComponentDefinition): string {
  const shape = comp.props.shape as Record<string, ZodTypeAny>
  const propsList = Object.entries(shape).map(([key, schema]) => {
    const optional = isOptionalSchema(schema)
    return `${key}${optional ? '?' : ''}: ${describeZodType(schema)}`
  })
  const childrenHint = comp.acceptsChildren ? ' (accepts children)' : ' (self-closing)'
  const propsText = propsList.length > 0 ? `{ ${propsList.join('; ')} }` : '{}'
  return `- \`<${comp.name}>\`${childrenHint} — ${comp.description}\n  Props: ${propsText}`
}

function formatPackSection(pack: DomainPack, includeExamples: boolean): string {
  const lines: string[] = [
    `### Pack: ${pack.name} (\`${pack.id}\`)`,
    pack.description,
    '',
    'Components:',
    ...pack.components.map(formatComponentSignature),
  ]

  if (pack.actions && pack.actions.length > 0) {
    lines.push('', 'Host Actions (callable via `action(name, payload)`):')
    for (const act of pack.actions) {
      const approval = act.requiresApproval ? ' [requires approval]' : ''
      lines.push(`- \`${act.name}\`${approval} — ${act.description}`)
    }
  }

  if (pack.promptGuidelines && pack.promptGuidelines.length > 0) {
    lines.push('', 'Guidelines:')
    for (const g of pack.promptGuidelines) {
      lines.push(`- ${g}`)
    }
  }

  if (includeExamples && pack.fewShotExamples && pack.fewShotExamples.length > 0) {
    lines.push('', 'Examples:')
    for (const ex of pack.fewShotExamples) {
      lines.push(`**${ex.title}**`, '```dsh-ui', ex.code.trim(), '```')
    }
  }

  return lines.join('\n')
}

/**
 * Compile the authoritative system prompt slice from the currently enabled packs.
 * Disabled packs contribute 0 tokens (unless `includeDisabledSummaries` is enabled).
 */
export function compileSystemPrompt(
  registry: PackRegistry,
  options: CompilePromptOptions = {},
): CompiledPrompt {
  const fenceTag = options.fenceTag ?? 'dsh-ui'
  const includeExamples = options.includeExamples ?? true
  const disclosureMode = options.disclosureMode ?? 'full'
  const activationToolName = options.activationToolName ?? 'intelligent_ui_activate_pack'
  const enabledPacks = registry.getEnabledPacks()

  if (enabledPacks.length === 0) {
    return {
      text: '',
      enabledPackIds: [],
      deferredPackIds: [],
      activationReasons: {},
      componentCount: 0,
      charCount: 0,
      estimatedTokens: 0,
    }
  }

  const decision = resolveActivePacks(registry, disclosureMode, options.routing)
  const activePacks = decision.activePacks
  const deferredPacks = decision.deferredPacks
  const componentCount = activePacks.reduce((acc, p) => acc + p.components.length, 0)
  const sections: string[] = [
    `## Intelligent UI (\`\`\`${fenceTag}\`\`\`)`,
    '',
    `You can render interactive, design-system-native UI blocks directly inside your response by wrapping them in a fenced code block tagged \`${fenceTag}\`.`,
    '',
    '### When to use Intelligent UI vs Plain Markdown',
    '- **Prefer plain Markdown** for short prose answers, simple 3-sentence explanations, bullet lists, or regular code snippets.',
    `- **Use \`\`\`${fenceTag}\`\`\`** when interactivity, side-by-side comparisons, live calculators/sliders, timelines, checklists, quizzes, structured KPIs, sortable/filterable tables, or visual charts materially improve clarity — even when the user uses everyday language and never mentions component names:`,
    '  - What-if calculation / adjustable parameters (e.g., loans, pricing, budgets) → `SegmentedControl` / `Slider` / `Toggle` + `Metric` / `BarList`.',
    '  - Chronological stages, itineraries, roadmaps → `Timeline`; numbered how-to → `Steps`; actionable to-do list → `Checklist`.',
    '  - Option trade-offs → `Compare`; FAQs / deep dives → `Accordion`; "test me" / learning check → `Quiz`.',
    '  - Dynamic animations or physics/math visual simulations → `SandboxHtml` (strictly isolated iframe).',
    '- Keep UI blocks focused and concise. You may freely mix surrounding Markdown explanation before/after the block.',
    '',
    '### Syntax & Rules',
    '- Optional reactive state declarations at the top of the block:',
    '  `const [count, setCount] = useState(10)` (or `const [region, setRegion] = useState("ALL")`).',
    '- Optional derived `const` values and pure arrow helper functions (`const fmt = (n) => ...`) may follow `useState(...)` to keep JSX concise and avoid repeating calculations.',
    '- Write JSX using **only** the registered components listed below. Do NOT emit raw HTML tags (`div`, `span`, `script`, `style`) and do NOT invent `className` or inline `style` props.',
    '- Props support string literals (`tone="positive"`), boolean shorthand (`sortable`), and JS expressions (`value={count * 2}`, `data={rows.filter(r => r.region === region)}`).',
    '- Event handlers update local state immediately on the client without another LLM turn: `onChange={(v) => setRate(v)}`, `onClick={() => setCount(count + 1)}`.',
    '- Safe expressions only: arithmetic, comparisons, ternaries, logical ops, object/array literals, `Math.*`, `Number`, `String`, `Boolean`, `Object.keys/values/entries`, and pure array/string methods (`map`, `filter`, `reduce`, `find`, `slice`, `sort`, `join`, `toFixed`, `toLocaleString`). No `eval`, `fetch`, `window`, or mutations.',
    '- Do not hardcode untrusted external image URLs or `javascript:` links.',
    '',
    ...activePacks.map((pack) => formatPackSection(pack, includeExamples)),
  ]

  if (deferredPacks.length > 0) {
    sections.push(
      '',
      '### Available On-Demand Domain Packs',
      `To save context tokens, the following enabled packs are collapsed. If a task benefits from their components, call \`${activationToolName}({ packId })\` first to load their full schema on the next step:`,
      ...deferredPacks.map((p) => {
        const summary = p.routing?.summaryOneLiner ?? p.description
        return `- \`${p.id}\` (${p.components.length} components): ${summary}`
      }),
    )
  }

  if (options.availableDatasets && options.availableDatasets.length > 0) {
    sections.push(
      '',
      '### Available Session Datasets',
      'Reference host-backed datasets directly with `dataset("<id>")` instead of repeating large JSON arrays inline:',
      ...options.availableDatasets.map((ds) => {
        const cols = ds.columns.map((c) => `${c.key}:${c.type}`).join(', ')
        const titlePart = ds.title ? ` (${ds.title})` : ''
        const truncPart = ds.truncated ? ' [truncated]' : ''
        return `- \`${ds.id}\`${titlePart} — ${ds.rowCount} rows${truncPart} · cols: [${cols}] · source: \`${ds.source}\` · asOf: ${ds.dataAsOf}`
      }),
    )
  }

  if (options.includeDisabledSummaries) {
    const disabled = registry.getDisabledPacks()
    if (disabled.length > 0) {
      sections.push(
        '',
        '### Disabled Domain Packs (not available in this turn)',
        ...disabled.map((p) => `- \`${p.id}\`: ${p.description}`),
      )
    }
  }

  const text = sections.join('\n')
  return {
    text,
    enabledPackIds: decision.activePackIds,
    deferredPackIds: decision.deferredPackIds,
    activationReasons: decision.activationReasons,
    componentCount,
    charCount: text.length,
    // Rough mixed-language estimate (~3.6 chars per token for code + English/CJK).
    estimatedTokens: Math.ceil(text.length / 3.6),
  }
}

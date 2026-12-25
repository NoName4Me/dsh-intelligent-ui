import { describe, expect, it } from 'vitest'
import {
  compileSystemPrompt,
  DatasetStore,
  extractReadableMarkdown,
  extractReferencedDatasetIds,
  inferDatasetColumns,
  matchToolPattern,
  PackRegistry,
  resolveActivePacks,
} from './index.js'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { devopsPack } from '@dsh-iui/pack-devops'

function createRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(generalPack, true)
  registry.registerPack(biPack, true)
  registry.registerPack(devopsPack, true)
  return registry
}

describe('Progressive Prompt Disclosure & Pack Routing', () => {
  it('matchToolPattern handles case-insensitive wildcards safely', () => {
    expect(matchToolPattern('postgres_query', '*sql*')).toBe(false)
    expect(matchToolPattern('postgres_query', '*postgres*')).toBe(true)
    expect(matchToolPattern('MCP__KUBECTL_LOGS', '*kubectl*')).toBe(true)
    expect(matchToolPattern('run_sql_v2', 'run_*_v2')).toBe(true)
    expect(matchToolPattern('run_sql_v3', 'run_*_v2')).toBe(false)
  })

  it('keeps resident pack active and defers vertical packs with >45% token savings', () => {
    const registry = createRegistry()
    const full = compileSystemPrompt(registry, { disclosureMode: 'full' })
    const prog = compileSystemPrompt(registry, {
      disclosureMode: 'progressive',
      routing: { recentUserText: '帮我制定一个 5 天的京都自由行攻略' },
    })

    expect(full.enabledPackIds).toEqual(['general', 'bi', 'devops'])
    expect(full.deferredPackIds).toEqual([])

    expect(prog.enabledPackIds).toEqual(['general'])
    expect(prog.deferredPackIds).toEqual(['bi', 'devops'])
    expect(prog.activationReasons.general).toBe('resident')
    expect(prog.text).toContain('Available On-Demand Domain Packs')
    expect(prog.text).toContain('intelligent_ui_activate_pack')
    expect(prog.text).not.toContain('<MetricTree>')
    expect(prog.text).not.toContain('<ServiceTopology>')
    expect(prog.estimatedTokens).toBeLessThan(full.estimatedTokens * 0.55)
  })

  it('auto-activates packs via keyword intent and tool sniffing while respecting maxAutoPacks and disabled packs', () => {
    const registry = createRegistry()

    const byKeyword = resolveActivePacks(registry, 'progressive', {
      recentUserText: '帮我查一下 Q4 留存 cohort 看板',
    })
    expect(byKeyword.activePackIds).toEqual(['general', 'bi'])
    expect(byKeyword.deferredPackIds).toEqual(['devops'])
    expect(byKeyword.activationReasons.bi).toBe('keyword')

    const byTool = resolveActivePacks(registry, 'progressive', {
      availableToolNames: ['mcp__grafana__query_range', 'kubectl_logs'],
    })
    expect(byTool.activePackIds).toContain('devops')
    expect(byTool.activationReasons.devops).toBe('tool-sniff')

    const bySession = resolveActivePacks(registry, 'progressive', {
      sessionActivatedPackIds: ['bi'],
      maxAutoPacks: 0,
    })
    expect(bySession.activePackIds).toEqual(['general', 'bi'])
    expect(bySession.activationReasons.bi).toBe('session')

    // Disabled pack MUST remain excluded (0 tokens) even if keywords & tools match
    registry.setPackEnabled('bi', false)
    const disabledCheck = compileSystemPrompt(registry, {
      disclosureMode: 'progressive',
      routing: {
        recentUserText: 'sql gmv 留存看板',
        availableToolNames: ['postgres_query'],
      },
    })
    expect(disabledCheck.enabledPackIds).not.toContain('bi')
    expect(disabledCheck.deferredPackIds).not.toContain('bi')
    expect(disabledCheck.text).not.toContain('`bi` (14 components)')
  })

  it('includes compact availableDatasets section in compiled system prompt', () => {
    const registry = createRegistry()
    const compiled = compileSystemPrompt(registry, {
      disclosureMode: 'progressive',
      availableDatasets: [
        {
          id: 'q4_orders',
          title: 'Q4 订单明细',
          source: 'postgres:analytics',
          dataAsOf: '2026-12-25T00:00:00Z',
          rowCount: 60,
          columns: [
            { key: 'region', type: 'string' },
            { key: 'gmv', type: 'number' },
          ],
        },
      ],
    })

    expect(compiled.text).toContain('### Available Session Datasets')
    expect(compiled.text).toContain('dataset("<id>")')
    expect(compiled.text).toContain('`q4_orders` (Q4 订单明细) — 60 rows')
    expect(compiled.text).toContain('region:string, gmv:number')
  })
})

describe('DatasetStore & Markdown Table Guard', () => {
  it('enforces session isolation, read-only frozen rows, column inference, row/byte caps, LRU, and TTL', () => {
    let clock = 1_000_000
    const store = new DatasetStore({
      maxRows: 3,
      maxBytes: 180,
      maxDatasetsPerSession: 2,
      ttlMs: 1_000,
      now: () => clock,
    })

    const env = store.put('s1', {
      id: 'orders_a',
      title: 'Orders A',
      source: 'sql:pg',
      rows: [
        { day: '2026-12-01', gmv: 100, ok: true, region: '华东' },
        { day: '2026-12-02', gmv: 200, ok: false, region: '华南' },
        { day: '2026-12-03', gmv: 300, ok: true, region: '华北' },
        { day: '2026-12-04', gmv: 400, ok: true, region: '西南' },
      ],
    })

    expect(env.truncated).toBe(true)
    expect(env.rowCount).toBeLessThanOrEqual(3)
    expect(Object.isFrozen(env.rows)).toBe(true)
    expect(Object.isFrozen(env.rows[0])).toBe(true)
    expect(env.columns).toEqual([
      { key: 'day', type: 'date' },
      { key: 'gmv', type: 'number' },
      { key: 'ok', type: 'boolean' },
      { key: 'region', type: 'string' },
    ])

    // Session isolation
    expect(store.get('s2', 'orders_a')).toBeUndefined()
    expect(store.listSummaries('s2')).toEqual([])

    // LRU eviction (maxDatasetsPerSession = 2)
    clock += 10
    store.put('s1', { id: 'ds_b', rows: [{ x: 1 }] })
    clock += 10
    // Touch orders_a so ds_b becomes oldest
    expect(store.get('s1', 'orders_a')).toBeDefined()
    clock += 10
    store.put('s1', { id: 'ds_c', rows: [{ x: 2 }] })
    expect(store.get('s1', 'orders_a')).toBeDefined()
    expect(store.get('s1', 'ds_b')).toBeUndefined()
    expect(store.get('s1', 'ds_c')).toBeDefined()

    // TTL expiration
    clock += 2_000
    expect(store.get('s1', 'orders_a')).toBeUndefined()
    expect(store.listSummaries('s1')).toEqual([])
  })

  it('extractReferencedDatasetIds finds unique valid dataset("id") literals', () => {
    const code = `
      const a = dataset("q4_orders")
      const b = dataset('q4_orders')
      const c = dataset("cohort.2026-12")
      const bad = dataset("../etc/passwd")
    `
    expect(extractReferencedDatasetIds(code)).toEqual(['q4_orders', 'cohort.2026-12'])
  })

  it('inferDatasetColumns handles mixed types safely', () => {
    expect(
      inferDatasetColumns([
        { a: 1, b: 'text' },
        { a: 'mixed', b: 'more' },
      ]),
    ).toEqual([
      { key: 'a', type: 'string' },
      { key: 'b', type: 'string' },
    ])
  })

  it('extractReadableMarkdown truncates tables larger than 25 body rows', () => {
    const wrapper = document.createElement('div')
    const table = document.createElement('table')
    table.className = 'dsh-iui-table'
    table.innerHTML = `
      <thead><tr><th>ID</th><th>Value</th></tr></thead>
      <tbody>
        ${Array.from({ length: 30 }, (_, i) => `<tr><td>${i + 1}</td><td>${i * 10}</td></tr>`).join('')}
      </tbody>
    `
    wrapper.appendChild(table)

    const md = extractReadableMarkdown(wrapper)
    expect(md).toContain('| 25 | 240 |')
    expect(md).not.toContain('| 26 | 250 |')
    expect(md).toContain('已省略其余 5 行（共 30 行）')
  })
})

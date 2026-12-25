import { describe, expect, it } from 'vitest'
import {
  apply,
  DATASET_ROUTE_PATH,
  DatasetStore,
  handleDatasetHttpRequest,
  PROMPT_SECTION_NAME,
  type MinimalHostContext,
} from './index.js'
import { definePack } from '@dsh-iui/core'

describe('@jonge/dsh-intelligent-ui Host plugin', () => {
  it('registers system prompt with interpolate=false and syncs volatile pack toggles in full mode', () => {
    let section: { name: string; order: number; interpolate?: boolean; text: string | ((ctx: any) => string) } | undefined
    const listeners = new Map<string, Array<() => void>>()
    const disposers: Array<() => void> = []

    const ctx: MinimalHostContext = {
      effect(fn) {
        const d = fn()
        if (d) disposers.push(d)
      },
      on(event, fn) {
        const arr = listeners.get(event) ?? []
        arr.push(fn)
        listeners.set(event, arr)
        return () => {}
      },
      inject() {},
      get(service) {
        return service === 'systemPrompt' ? ctx.systemPrompt : undefined
      },
      systemPrompt: {
        section(def) {
          section = def
          return () => {
            section = undefined
          }
        },
      },
    }

    let enabled = true
    let packs = { general: true, bi: true, devops: true }

    apply(ctx, {
      enabled: { get: () => enabled },
      promptMode: { get: () => 'full' },
      packs: { get: () => packs },
      showSourceToggle: { get: () => true },
    })

    expect(section).toBeDefined()
    expect(section?.name).toBe(PROMPT_SECTION_NAME)
    expect(section?.interpolate).toBe(false)

    const resolveText = () => (typeof section?.text === 'function' ? section.text({}) : section?.text ?? '')
    expect(resolveText()).toContain('<KpiGrid>')
    expect(resolveText()).toContain('<MetricTree>')
    expect(resolveText()).toContain('<Slider>')
    expect(resolveText()).toContain('<ServiceTopology>')
    expect(resolveText()).toContain('<Runbook>')

    // Turn off BI pack dynamically
    packs = { general: true, bi: false, devops: true }
    for (const fn of listeners.get('loader/volatile-update') ?? []) fn()
    expect(ctx.intelligentUi?.getEnabledPackIds()).toEqual(['general', 'devops'])
    expect(resolveText()).not.toContain('<KpiGrid>')
    expect(resolveText()).toContain('<ServiceTopology>')
    expect(resolveText()).toContain('<Slider>')

    // Turn off DevOps pack dynamically
    packs = { general: true, bi: false, devops: false }
    for (const fn of listeners.get('loader/volatile-update') ?? []) fn()
    expect(ctx.intelligentUi?.getEnabledPackIds()).toEqual(['general'])
    expect(resolveText()).not.toContain('<ServiceTopology>')
    expect(resolveText()).not.toContain('<Runbook>')
    expect(resolveText()).toContain('<Slider>')

    // Register a custom third-party vertical pack via ctx.intelligentUi
    const financePack = definePack({
      id: 'finance',
      name: 'Finance',
      description: 'Valuation and cashflows',
      version: '0.1.0',
      defaultEnabled: true,
      priority: 40,
      components: [],
      promptGuidelines: ['Always cite dataAsOf timestamp.'],
    })
    const disposeFinance = ctx.intelligentUi!.registerPack(financePack)
    expect(resolveText()).toContain('Always cite dataAsOf timestamp.')
    disposeFinance()
    expect(resolveText()).not.toContain('Always cite dataAsOf timestamp.')

    // Disable entire feature
    enabled = false
    for (const fn of listeners.get('loader/volatile-update') ?? []) fn()
    expect(resolveText()).toBe('')
  })

  it('supports progressive disclosure, Host tools, and authenticated dataset HTTP route', async () => {
    let section: { text: string | ((ctx: any) => string) } | undefined
    const tools = new Map<string, any>()
    let registeredRoute: any
    let promptChanged = 0

    const ctx: MinimalHostContext = {
      effect(fn) {
        fn()
      },
      on() {
        return () => {}
      },
      emit(event) {
        if (event === 'system-prompt/change') promptChanged += 1
      },
      inject() {},
      get(service) {
        if (service === 'systemPrompt') return ctx.systemPrompt
        if (service === 'tools') {
          return {
            register(def: any) {
              tools.set(def.name, def)
              return () => tools.delete(def.name)
            },
            getAll: () => Array.from(tools.values()),
          }
        }
        if (service === 'webServer') {
          return {
            register(route: any) {
              registeredRoute = route
              return () => {
                registeredRoute = undefined
              }
            },
          }
        }
        return undefined
      },
      systemPrompt: {
        section(def) {
          section = def
          return () => {
            section = undefined
          }
        },
      },
    }

    apply(ctx, {
      enabled: true,
      promptMode: 'progressive',
      packs: { general: true, bi: true, devops: true },
      showSourceToggle: false,
    })

    // Tools & web route registered cleanly
    expect(tools.has('intelligent_ui_activate_pack')).toBe(true)
    expect(tools.has('intelligent_ui_publish_dataset')).toBe(true)
    expect(registeredRoute?.path).toBe(DATASET_ROUTE_PATH)
    expect(registeredRoute?.auth).toBe('required')

    const resolveFor = (sessionId: string, userText = '') =>
      typeof section?.text === 'function'
        ? section.text({
            session: {
              id: sessionId,
              snapshotEvents: () => (userText ? [{ kind: 'user/message', data: { content: userText } }] : []),
            },
          })
        : ''

    // Default progressive prompt keeps general only and defers bi/devops
    const p0 = resolveFor('s1', '今天天气不错')
    expect(p0).toContain('<Slider>')
    expect(p0).toContain('Available On-Demand Domain Packs')
    expect(p0).not.toContain('<MetricTree>')
    expect(p0).not.toContain('<ServiceTopology>')

    // Activate bi via tool for s1 only
    const actRes = await tools.get('intelligent_ui_activate_pack').execute(
      { packId: 'bi' },
      { agent: { id: 's1' } },
    )
    expect(actRes.activated).toBe(true)
    expect(promptChanged).toBe(1)
    expect(resolveFor('s1', '继续')).toContain('<MetricTree>')
    expect(resolveFor('s2', '继续')).not.toContain('<MetricTree>')

    // Publish dataset via tool for s1
    const pubRes = await tools.get('intelligent_ui_publish_dataset').execute(
      {
        id: 'sales_q4',
        title: 'Q4 销售',
        source: 'postgres:dw',
        rows: [{ region: '华东', gmv: 1200 }],
      },
      { agent: { id: 's1' } },
    )
    expect(pubRes.usage).toBe('dataset("sales_q4")')
    expect(resolveFor('s1', '继续')).toContain('Available Session Datasets')
    expect(resolveFor('s1', '继续')).toContain('`sales_q4` (Q4 销售)')

    // HTTP route handler enforces method, sessionId, and session isolation
    const store = new DatasetStore()
    store.put('s1', { id: 'd1', rows: [{ a: 1 }] })
    expect(handleDatasetHttpRequest(store, `${DATASET_ROUTE_PATH}?sessionId=s1&id=d1`, 'POST').status).toBe(405)
    expect(handleDatasetHttpRequest(store, `${DATASET_ROUTE_PATH}?id=d1`, 'GET').status).toBe(400)
    expect(handleDatasetHttpRequest(store, `${DATASET_ROUTE_PATH}?sessionId=s2&id=d1`, 'GET').status).toBe(404)
    expect(handleDatasetHttpRequest(store, `${DATASET_ROUTE_PATH}?sessionId=s1&id=d1`, 'GET').status).toBe(200)
    expect(handleDatasetHttpRequest(store, `${DATASET_ROUTE_PATH}?sessionId=s1`, 'GET')).toMatchObject({
      status: 200,
      body: { summaries: [expect.objectContaining({ id: 'd1', rowCount: 1 })] },
    })
  })
})

import { describe, expect, it } from 'vitest'
import { apply, PROMPT_SECTION_NAME, type MinimalHostContext } from './index.js'
import { definePack } from '@dsh-iui/core'

describe('@jonge/dsh-intelligent-ui Host plugin', () => {
  it('registers system prompt with interpolate=false and syncs volatile pack toggles', () => {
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
    let packs = { general: true, bi: true }

    apply(ctx, {
      enabled: { get: () => enabled },
      packs: { get: () => packs },
      showSourceToggle: { get: () => true },
    })

    expect(section).toBeDefined()
    expect(section?.name).toBe(PROMPT_SECTION_NAME)
    expect(section?.interpolate).toBe(false)

    const resolveText = () => (typeof section?.text === 'function' ? section.text({}) : section?.text ?? '')
    expect(resolveText()).toContain('<KpiGrid>')
    expect(resolveText()).toContain('<Slider>')

    // Turn off BI pack dynamically
    packs = { general: true, bi: false }
    for (const fn of listeners.get('loader/volatile-update') ?? []) fn()
    expect(ctx.intelligentUi?.getEnabledPackIds()).toEqual(['general'])
    expect(resolveText()).not.toContain('<KpiGrid>')
    expect(resolveText()).toContain('<Slider>')

    // Register a custom third-party vertical pack via ctx.intelligentUi
    const devopsPack = definePack({
      id: 'devops',
      name: 'DevOps',
      description: 'Logs and deployments',
      version: '0.1.0',
      defaultEnabled: true,
      priority: 30,
      components: [],
      promptGuidelines: ['Show pod restarts first.'],
    })
    const disposeDevops = ctx.intelligentUi!.registerPack(devopsPack)
    expect(resolveText()).toContain('Show pod restarts first.')
    disposeDevops()
    expect(resolveText()).not.toContain('Show pod restarts first.')

    // Disable entire feature
    enabled = false
    for (const fn of listeners.get('loader/volatile-update') ?? []) fn()
    expect(resolveText()).toBe('')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { sendSessionFollowup, type ClientContext } from './index.js'

describe('dsh-plugin client session followup bridge', () => {
  it('prefers uiConversation.sendSession for optimistic echo in active session', async () => {
    const mockSession = { prompt: vi.fn() }
    const sendSession = vi.fn().mockResolvedValue({ kind: 'success' })

    const ctx: ClientContext = {
      slots: { inject() {}, register: () => () => {} },
      effect() {},
      get(name: string) {
        if (name === 'sessions') return { binding: (id: string) => (id === 's1' ? { session: mockSession } : undefined) }
        if (name === 'uiConversation') return { sendSession }
        return undefined
      },
    }

    const res = await sendSessionFollowup(ctx, 's1', '继续下钻华东渠道')
    expect(res).toEqual({ sent: true })
    expect(sendSession).toHaveBeenCalledWith(mockSession, '继续下钻华东渠道', [], 'queue')
    expect(mockSession.prompt).not.toHaveBeenCalled()
  })

  it('falls back to session.prompt when uiConversation is unavailable', async () => {
    const prompt = vi.fn().mockResolvedValue({ ok: true })
    const mockSession = { prompt }

    const ctx: ClientContext = {
      slots: { inject() {}, register: () => () => {} },
      effect() {},
      get(name: string) {
        if (name === 'sessions') return { binding: () => ({ session: mockSession }) }
        return undefined
      },
    }

    const res = await sendSessionFollowup(ctx, 's2', '对比等额本金')
    expect(res).toEqual({ sent: true })
    expect(prompt).toHaveBeenCalledWith([{ type: 'text', text: '对比等额本金' }], 'queue')
  })

  it('returns graceful reason when no active session exists', async () => {
    const ctx: ClientContext = {
      slots: { inject() {}, register: () => () => {} },
      effect() {},
      get: () => undefined,
    }
    const res = await sendSessionFollowup(ctx, undefined, 'hello')
    expect(res.sent).toBe(false)
    expect(res.reason).toBe('no active session')
  })
})

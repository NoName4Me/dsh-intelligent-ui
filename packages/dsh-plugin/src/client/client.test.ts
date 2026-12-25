import { describe, expect, it, vi } from 'vitest'
import { dispatchClientAction, sendSessionFollowup, type ClientContext } from './index.js'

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

  it('routes devops actions with clear approval-gated wording for devops.run_step', async () => {
    const sendFollowup = vi.fn().mockResolvedValue({ sent: true })

    const svcRes = await dispatchClientAction(
      { name: 'devops.inspect_service', payload: { id: 'chk', label: 'checkout-svc', kind: 'service', status: 'degraded' }, timestamp: 1 },
      sendFollowup,
    )
    expect(svcRes).toEqual({ message: '已发送服务排查：checkout-svc', tone: 'ok' })
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('checkout-svc'))

    const fileRes = await dispatchClientAction(
      { name: 'devops.inspect_file', payload: { path: 'src/lock.ts', name: 'lock.ts', status: 'modified', note: '行锁逻辑' }, timestamp: 2 },
      sendFollowup,
    )
    expect(fileRes).toEqual({ message: '已发送文件审查：lock.ts', tone: 'ok' })
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('src/lock.ts'))

    const logRes = await dispatchClientAction(
      {
        name: 'devops.analyze_log',
        payload: {
          title: 'inventory-svc errors',
          levelFilter: 'ERROR',
          matchedCount: 1,
          entries: [{ timestamp: '14:15:03', level: 'error', service: 'inventory-svc', message: 'Lock timeout' }],
        },
        timestamp: 3,
      },
      sendFollowup,
    )
    expect(logRes).toEqual({ message: '已发送日志诊断请求', tone: 'ok' })
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('Lock timeout'))

    const runRes = await dispatchClientAction(
      {
        name: 'devops.run_step',
        payload: {
          incidentId: 'INC-2048',
          runbookTitle: 'Checkout Mitigation',
          stepTitle: 'Rollback deploy',
          command: 'kubectl rollout undo deploy/checkout-svc -n prod',
          dangerous: true,
        },
        timestamp: 4,
      },
      sendFollowup,
    )
    expect(runRes).toEqual({ message: '已提交执行审批请求（未自动执行）', tone: 'warn' })
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('高危操作'))
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('审批'))
    expect(sendFollowup).toHaveBeenLastCalledWith(expect.stringContaining('kubectl rollout undo'))
  })
})

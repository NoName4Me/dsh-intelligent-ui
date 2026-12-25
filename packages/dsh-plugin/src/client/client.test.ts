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

  it('routes all 11 finance, product, and amc actions with approval-gated wording on the 8 mutating ones', async () => {
    const sendFollowup = vi.fn().mockResolvedValue({ sent: true })

    // Finance (1 ok, 2 approval-gated)
    expect(
      await dispatchClientAction(
        { name: 'finance.drilldown_ticker', payload: { ticker: '600519.SH', label: '贵州茅台', returnRate: 12, volatility: 22, sharpe: 0.45 }, timestamp: 10 },
        sendFollowup,
      ),
    ).toEqual({ message: '已发送标的下钻：贵州茅台', tone: 'ok' })

    const finSave = await dispatchClientAction(
      { name: 'finance.save_model_snapshot', payload: { modelName: 'DCF-Base', dataAsOf: '2026-12-24', source: '模拟示例' }, timestamp: 11 },
      sendFollowup,
    )
    expect(finSave).toEqual({ message: '已提交模型快照保存审批（未自动执行）', tone: 'warn' })

    const finRebal = await dispatchClientAction(
      { name: 'finance.draft_rebalance_order', payload: { title: '核心组合', totalAmount: 500000, currency: 'CNY' }, timestamp: 12 },
      sendFollowup,
    )
    expect(finRebal).toEqual({ message: '已提交调仓单草案审批（未自动执行）', tone: 'warn' })

    // Product (1 ok, 3 approval-gated)
    expect(
      await dispatchClientAction(
        { name: 'product.export_prd_section', payload: { title: '检索引擎选型', winnerLabel: 'Elasticsearch' }, timestamp: 13 },
        sendFollowup,
      ),
    ).toEqual({ message: '已导出 PRD 章节：检索引擎选型', tone: 'ok' })

    expect(
      await dispatchClientAction(
        { name: 'product.create_issue', payload: { source: 'PriorityMatrix', title: 'SSO 登录', horizon: 'now' }, timestamp: 14 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交创建 Issue 审批（未自动执行）', tone: 'warn' })

    expect(
      await dispatchClientAction(
        { name: 'product.update_status', payload: { boardTitle: 'Sprint 18', cardTitle: 'OAuth 回调', fromColumnId: 'doing', toColumnId: 'review' }, timestamp: 15 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交状态变更审批（未自动执行）', tone: 'warn' })

    expect(
      await dispatchClientAction(
        { name: 'product.sync_roadmap', payload: { release: 'v2.4.0' }, timestamp: 16 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交路线图同步审批（未自动执行）', tone: 'warn' })

    // AMC (1 ok, 3 approval-gated)
    expect(
      await dispatchClientAction(
        { name: 'amc.inspect_asset', payload: { id: 'col1', label: '松江厂房', kind: 'collateral', status: 'seized' }, timestamp: 17 },
        sendFollowup,
      ),
    ).toEqual({ message: '已发送资产穿透排查：松江厂房', tone: 'ok' })

    expect(
      await dispatchClientAction(
        { name: 'amc.escalate_risk', payload: { projectCode: 'AMC-2026-SH08', title: '续封临期', severity: 'critical' }, timestamp: 18 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交风险升级审批（未自动执行）', tone: 'warn' })

    expect(
      await dispatchClientAction(
        { name: 'amc.export_ic_memo', payload: { projectCode: 'AMC-2026-SH08', title: '华东不良包投决', stage: 'ic_review' }, timestamp: 19 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交投决备忘录导出审批（未自动执行）', tone: 'warn' })

    expect(
      await dispatchClientAction(
        { name: 'amc.request_valuation_update', payload: { name: '松江工业厂房', collateralType: 'industrial', seizureOrder: '一封' }, timestamp: 20 },
        sendFollowup,
      ),
    ).toEqual({ message: '已提交重估申请审批（未自动执行）', tone: 'warn' })

    expect(sendFollowup).toHaveBeenCalledTimes(11)
  })
})

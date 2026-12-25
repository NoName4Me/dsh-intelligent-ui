import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { IntelligentUiRenderer, PackRegistry } from '@dsh-iui/core'
import { amcPack } from './index.js'

function setupRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(amcPack, true)
  return registry
}

describe('@dsh-iui/pack-amc', () => {
  it('registers pack metadata, routing, 9 components, and 4 actions with exact approval flags', () => {
    expect(amcPack.id).toBe('amc')
    expect(amcPack.name).toBe('AMC Distressed Assets')
    expect(amcPack.version).toBe('0.1.0')
    expect(amcPack.defaultEnabled).toBe(true)
    expect(amcPack.priority).toBe(45)
    expect(amcPack.routing?.keywords).toContain('不良资产')
    expect(amcPack.routing?.keywords).toContain('个贷不良')
    expect(amcPack.routing?.toolPatterns).toContain('*amc*')
    expect(amcPack.components.map((c) => c.name)).toEqual([
      'IcMemoHeader',
      'DebtCollateralGraph',
      'AssetPoolTranche',
      'RecoveryWaterfall',
      'JudicialTimeline',
      'RestructuringCompare',
      'CollateralValuationCard',
      'RecoveryCashflowMatrix',
      'RiskAlertMatrix',
    ])
    expect(amcPack.actions?.map((a) => [a.name, a.requiresApproval])).toEqual([
      ['amc.inspect_asset', false],
      ['amc.escalate_risk', true],
      ['amc.export_ic_memo', true],
      ['amc.request_valuation_update', true],
    ])
    expect(amcPack.fewShotExamples).toHaveLength(2)
  })

  it('IcMemoHeader renders totals, IRR scenarios, data lineage, disclaimer, and emits amc.export_ic_memo', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<IcMemoHeader
      projectCode="AMC-2026-01"
      title="华东制造债权包"
      category="corporate"
      stage="ic_review"
      unit="万元"
      principal={10000}
      interest={2500}
      acquisitionPrice={3750}
      irrDownside={8.5}
      irrBase={18.2}
      irrUpside={24.6}
      moic={1.45}
      dataAsOf="2026-12-20"
      source="尽调报告"
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('AMC-2026-01')).toBeInTheDocument()
    expect(screen.getByText('对公不良')).toBeInTheDocument()
    expect(screen.getByText('¥1.25亿')).toBeInTheDocument()
    expect(screen.getByText('¥3750.0万')).toBeInTheDocument()
    expect(screen.getByText(/折扣率 30\.0%/)).toBeInTheDocument()
    expect(screen.getByText('18.2%')).toBeInTheDocument()
    expect(screen.getByText('数据截至：2026-12-20')).toBeInTheDocument()
    expect(screen.getByText('来源：尽调报告')).toBeInTheDocument()
    expect(screen.getByText(/不构成执业法律意见或正式投资建议/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '导出投决底稿' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.export_ic_memo',
        packId: 'amc',
        sourceComponent: 'IcMemoHeader',
        payload: expect.objectContaining({
          projectCode: 'AMC-2026-01',
          totalDebt: 12500,
          discountRate: 30,
        }),
      }),
    )
    expect(screen.getByRole('button', { name: '已提交导出审批' })).toBeInTheDocument()
  })

  it('DebtCollateralGraph uses layered layout, handles cycles, shows node detail, and emits amc.inspect_asset', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<DebtCollateralGraph
      title="担保穿透图"
      unit="万元"
      nodes={[
        { id: "cr", label: "某AMC", kind: "creditor", amount: 12000 },
        { id: "db", label: "恒达机电", kind: "debtor", amount: 8000, status: "insolvent" },
        { id: "gt", label: "实控人", kind: "guarantor", status: "defective", meta: "涉多起执行" },
        { id: "col", label: "松江厂房", kind: "collateral", netValue: 5200, status: "waiting" },
        { id: "ct", label: "松江法院", kind: "court" }
      ]}
      edges={[
        { source: "cr", target: "db", relation: "主债权" },
        { source: "db", target: "gt", guaranteeType: "互保" },
        { source: "gt", target: "db", guaranteeType: "反担保", risk: true },
        { source: "db", target: "col", seizureOrder: "轮候", netValue: 5200 },
        { source: "col", target: "ct", relation: "执行拍卖" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('担保穿透图')).toBeInTheDocument()
    expect(screen.getByText(/检测到交叉担保\/循环链路/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '松江厂房 (抵质押物)' }))
    expect(screen.getByRole('region', { name: '节点穿透详情' })).toBeInTheDocument()
    expect(screen.getAllByText(/¥5200\.0万/).length).toBeGreaterThan(0)
    expect(screen.getByText('轮候')).toBeInTheDocument()
    // Clicking the node only opens the inline detail drawer; follow-up fires on explicit button click.
    expect(onAction).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '核查资产详情' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.inspect_asset',
        packId: 'amc',
        sourceComponent: 'DebtCollateralGraph',
        payload: expect.objectContaining({ id: 'col', kind: 'collateral' }),
      }),
    )
  })

  it('AssetPoolTranche supports corporate & retail modes, dataset() rows, and live IRR slider recomputation', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const corpCode = `<AssetPoolTranche
      mode="corporate"
      unit="万元"
      defaultDiscountRate={30}
      defaultHorizonMonths={24}
      defaultCostRate={8}
      rows={dataset("corp_pool")}
    />`

    render(
      <IntelligentUiRenderer
        code={corpCode}
        registry={registry}
        onAction={onAction}
        datasets={{
          corp_pool: [
            { id: 'c1', debtor: '华泰实业', collateralType: '工业厂房一押', faceValue: 6000, appraisedValue: 7000, judicialStage: '一拍', expectedRecovery: 4000 },
            { id: 'c2', debtor: '盛达物流', collateralType: '住宅二押', faceValue: 4000, appraisedValue: 3500, judicialStage: '评估', expectedRecovery: 2000 },
          ],
        }}
      />,
    )

    expect(screen.getByText('对公模式')).toBeInTheDocument()
    expect(screen.getByText('华泰实业')).toBeInTheDocument()
    const initialCost = screen.getByTestId('amc-acq-cost').textContent
    const initialIrr = screen.getByTestId('amc-irr').textContent
    expect(initialCost).toBe('¥3000.0万')

    // Drag discount rate up from 30% -> 45% => higher cost, lower IRR & MOIC
    fireEvent.change(screen.getByLabelText('收购折扣率'), { target: { value: '45' } })
    expect(screen.getByTestId('amc-acq-cost').textContent).toBe('¥4500.0万')
    expect(screen.getByTestId('amc-irr').textContent).not.toBe(initialIrr)

    // Drag cost rate up from 8% -> 20% => lower net recovery
    fireEvent.change(screen.getByLabelText('清收费用率'), { target: { value: '20' } })
    expect(screen.getByTestId('amc-net-recovery').textContent).toBe('¥4800.0万')

    // Shorten disposal horizon to 12 months
    const irrBeforeHorizon = screen.getByTestId('amc-irr').textContent
    fireEvent.change(screen.getByLabelText('预计处置周期'), { target: { value: '12' } })
    expect(screen.getByTestId('amc-irr').textContent).not.toBe(irrBeforeHorizon)

    // Row click triggers read-only amc.inspect_asset
    fireEvent.click(screen.getByText('华泰实业'))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.inspect_asset',
        sourceComponent: 'AssetPoolTranche',
        payload: expect.objectContaining({ id: 'c1', mode: 'corporate' }),
      }),
    )

    // Retail mode
    const retailCode = `<AssetPoolTranche
      mode="retail"
      unit="万元"
      rows={[
        { id: "r1", ageBucket: "M4-M6", region: "广东", channel: "电催", count: 500, faceValue: 2000, recoveryRate: 22.5 }
      ]}
    />`
    render(<IntelligentUiRenderer code={retailCode} registry={registry} />)
    expect(screen.getByText('个贷模式')).toBeInTheDocument()
    expect(screen.getByText('M4-M6')).toBeInTheDocument()
    expect(screen.getByText('电催')).toBeInTheDocument()
    expect(screen.getByText('22.5%')).toBeInTheDocument()
  })

  it('RecoveryWaterfall renders waterfall steps, target reference line, and payout ratio badges', () => {
    const registry = setupRegistry()
    const code = `<RecoveryWaterfall
      title="执行款分配瀑布"
      unit="万元"
      grossProceeds={8000}
      investmentCost={4000}
      ordinaryClaimTotal={2000}
      targetRecovery={1000}
      deductions={[
        { label: "税费评估", amount: 500, category: "tax_fee" },
        { label: "工程款", amount: 600, category: "statutory", claimAmount: 600 },
        { label: "一顺位抵押", amount: 4800, category: "senior_lien", claimAmount: 6000 },
        { label: "二顺位抵押", amount: 1100, category: "junior_lien", claimAmount: 2200 }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByText('执行款分配瀑布')).toBeInTheDocument()
    expect(screen.getByText(/普通债权清偿率 50\.0%/)).toBeInTheDocument()
    expect(screen.getByText(/受偿率 80\.0%/)).toBeInTheDocument()
    expect(screen.getByText(/受偿率 100\.0%/)).toBeInTheDocument()
    expect(screen.getByText(/受偿率 50\.0%/)).toBeInTheDocument()
    expect(screen.getByText(/目标 ¥1000\.0万/)).toBeInTheDocument()
  })

  it('JudicialTimeline shows deadline warnings and escalates delayed stages via amc.escalate_risk', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<JudicialTimeline
      caseNo="(2026)沪01执888号"
      court="上海一中院"
      statuteDaysLeft={10}
      seizureRenewalDaysLeft={32}
      stages={[
        { id: "s1", label: "立案保全", status: "completed", actualDate: "2026-01-10", elapsedDays: 20 },
        { id: "s2", label: "执行评估", status: "delayed", plannedDate: "2026-04-01", overdueDays: 25, owner: "李律师", note: "评估机构补件中" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('剩 10 天')).toBeInTheDocument()
    expect(screen.getByText('剩 32 天')).toBeInTheDocument()
    expect(screen.getByText('进度 50%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /执行评估/ }))
    expect(screen.getByText(/评估机构补件中/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '升级督办' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.escalate_risk',
        packId: 'amc',
        sourceComponent: 'JudicialTimeline',
        payload: expect.objectContaining({ stageId: 's2', overdueDays: 25 }),
      }),
    )
  })

  it('RestructuringCompare live-recomputes NPV via discount slider and flips optimal scenario', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<RestructuringCompare
      unit="万元"
      totalFaceValue={10000}
      defaultDiscountRate={2}
      scenarios={[
        { id: "cash", name: "现金打折清偿", upfrontCash: 4500, netRecovery: 4500, horizonMonths: 1, certainty: "high" },
        { id: "ext", name: "展期三年分期", upfrontCash: 0, netRecovery: 5200, horizonMonths: 36, certainty: "medium" }
      ]}
    />`

    const { container } = render(
      <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
    )

    // At 2% annual discount rate, 5200 over 36m has higher NPV than 4500 upfront
    expect(container.querySelector('[data-scenario="ext"]')?.getAttribute('data-optimal')).toBe('true')
    const extNpvLowRate = screen.getByTestId('npv-ext').textContent

    // Increase discount rate to 20%: upfront cash wins on NPV!
    fireEvent.change(screen.getByLabelText('年化折现率'), { target: { value: '20' } })
    expect(screen.getByTestId('npv-ext').textContent).not.toBe(extNpvLowRate)
    expect(container.querySelector('[data-scenario="cash"]')?.getAttribute('data-optimal')).toBe('true')

    fireEvent.click(screen.getAllByRole('button', { name: '选定并导出底稿' })[0])
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.export_ic_memo',
        sourceComponent: 'RestructuringCompare',
        payload: expect.objectContaining({ scenarioId: 'cash', discountRatePct: 20 }),
      }),
    )
  })

  it('CollateralValuationCard compares 4 valuation bases and emits amc.request_valuation_update', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<CollateralValuationCard
      unit="万元"
      dataAsOf="2026-12-01"
      items={[
        {
          id: "col-1",
          name: "浦东写字楼12层",
          collateralType: "commercial",
          location: "上海浦东",
          seizureOrder: "一封",
          claimAmount: 4000,
          marketValue: 6000,
          priorLiens: 500,
          defects: ["带租约"]
        }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('浦东写字楼12层')).toBeInTheDocument()
    expect(screen.getByText('¥6000.0万')).toBeInTheDocument()
    expect(screen.getByText('¥4200.0万')).toBeInTheDocument() // 1st auction 70%
    expect(screen.getByText('¥3360.0万')).toBeInTheDocument() // 2nd auction 56%
    expect(screen.getByText('¥3000.0万')).toBeInTheDocument() // quick sale 50%
    expect(screen.getByText('带租约')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '申请复评' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.request_valuation_update',
        packId: 'amc',
        sourceComponent: 'CollateralValuationCard',
        payload: expect.objectContaining({ id: 'col-1', marketValue: 6000 }),
      }),
    )
  })

  it('RecoveryCashflowMatrix toggles variance/planned/actual and filters collection channels', () => {
    const registry = setupRegistry()
    const code = `<RecoveryCashflowMatrix
      unit="万元"
      periods={["Q1", "Q2"]}
      rows={[
        { id: "r1", label: "电催批次", channel: "电催", planned: [100, 120], actual: [110, 100] },
        { id: "r2", label: "委外批次", channel: "委外", planned: [80, 90], actual: [70, 95] }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByRole('progressbar', { name: '累计回现进度' })).toHaveAttribute('aria-valuenow', '96')
    expect(screen.getByText('+¥100,000')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: '预测' }))
    expect(screen.getByText('¥220.0万')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '委外' }))
    expect(screen.queryByText('电催批次')).toBeNull()
    expect(screen.getByText('委外批次')).toBeInTheDocument()
  })

  it('RiskAlertMatrix filters by severity and emits approval-gated amc.escalate_risk', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<RiskAlertMatrix
      unit="万元"
      projectCode="AMC-99"
      items={[
        { id: "a1", title: "诉讼时效距届满7天", severity: "critical", category: "诉讼时效", exposure: 1200, daysLeft: 7 },
        { id: "a2", title: "保证人涉诉增加", severity: "high", category: "保证脱保", exposure: 600, daysLeft: 30 },
        { id: "a3", title: "抵押物周边成交趋缓", severity: "medium", category: "抵押物贬值", exposure: 400 }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('诉讼时效距届满7天')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Critical (1)' }))
    expect(screen.getByText('诉讼时效距届满7天')).toBeInTheDocument()
    expect(screen.queryByText('保证人涉诉增加')).toBeNull()
    expect(screen.queryByText('抵押物周边成交趋缓')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '升级督办' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'amc.escalate_risk',
        packId: 'amc',
        sourceComponent: 'RiskAlertMatrix',
        payload: expect.objectContaining({ projectCode: 'AMC-99', itemId: 'a1', severity: 'critical' }),
      }),
    )
    expect(screen.getByRole('button', { name: '已升级督办' })).toBeInTheDocument()
  })
})

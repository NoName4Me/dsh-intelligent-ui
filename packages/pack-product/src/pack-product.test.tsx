import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { IntelligentUiRenderer, PackRegistry } from '@dsh-iui/core'
import { productPack } from './index.js'

function setupRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(productPack, true)
  return registry
}

describe('@dsh-iui/pack-product', () => {
  it('registers pack metadata, 8 components, routing hints, and 4 actions with exact approval flags', () => {
    expect(productPack.id).toBe('product')
    expect(productPack.name).toBe('Product & Delivery')
    expect(productPack.version).toBe('0.1.0')
    expect(productPack.defaultEnabled).toBe(true)
    expect(productPack.priority).toBe(40)
    expect(productPack.routing?.keywords).toContain('gantt')
    expect(productPack.routing?.keywords).toContain('go/no-go')
    expect(productPack.routing?.toolPatterns).toContain('*linear*')
    expect(productPack.components.map((c) => c.name)).toEqual([
      'GanttChart',
      'DecisionMatrix',
      'PriorityMatrix',
      'KanbanBoard',
      'OkrTree',
      'UserJourneyMap',
      'ReleaseReadiness',
      'RaciMatrix',
    ])
    expect(productPack.actions?.map((a) => [a.name, a.requiresApproval])).toEqual([
      ['product.create_issue', true],
      ['product.update_status', true],
      ['product.sync_roadmap', true],
      ['product.export_prd_section', false],
    ])
    expect(productPack.fewShotExamples).toHaveLength(2)
  })

  it('GanttChart renders dependencies, milestone diamond, today line, folds groups, and emits product.sync_roadmap', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<GanttChart
      title="Q4 Roadmap"
      today="2026-10-15"
      scale="month"
      tasks={[
        { id: "t1", label: "PRD Freeze", group: "Core", owner: "Maya", start: "2026-10-01", end: "2026-10-12", progress: 100, status: "done" },
        { id: "t2", label: "Billing API", group: "Core", owner: "Leo", start: "2026-10-12", end: "2026-11-10", progress: 50, dependsOn: ["t1"], status: "active" },
        { id: "m1", label: "v2.4 GA", group: "Launch", start: "2026-11-20", end: "2026-11-20", milestone: true, dependsOn: ["t2"] }
      ]}
    />`

    const { container } = render(
      <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
    )

    expect(screen.getByText('Q4 Roadmap')).toBeInTheDocument()
    expect(container.querySelector('[data-dep="t1->t2"]')).toBeInTheDocument()
    expect(container.querySelector('[data-milestone="m1"]')).toBeInTheDocument()
    expect(screen.getByText(/今日 10-15/)).toBeInTheDocument()

    // Collapse Core group hides its tasks
    fireEvent.click(screen.getByRole('button', { name: '折叠分组 Core' }))
    expect(container.querySelector('[data-task-id="t2"]')).toBeNull()

    // Re-expand Core group and click Billing API
    fireEvent.click(screen.getByRole('button', { name: '展开分组 Core' }))
    fireEvent.click(container.querySelector('[data-task-id="t2"]')!)
    expect(screen.getByText('负责人：Leo')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '同步路线图' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.sync_roadmap',
        packId: 'product',
        sourceComponent: 'GanttChart',
        payload: expect.objectContaining({ taskId: 't2', scale: 'month' }),
      }),
    )
  })

  it('DecisionMatrix auto-normalizes weight sliders to 100%, recalculates winner, and emits product.export_prd_section', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<DecisionMatrix
      title="Search Selection"
      criteria={[
        { id: "cost", label: "成本", weight: 50 },
        { id: "perf", label: "性能", weight: 50 }
      ]}
      options={[
        { id: "es", label: "Elasticsearch", scores: { cost: 2, perf: 10 }, note: "生态成熟" },
        { id: "meili", label: "Meilisearch", scores: { cost: 9, perf: 5 }, note: "运维轻量" }
      ]}
    />`

    const { container } = render(
      <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
    )

    // Initially 50/50 -> Meilisearch (7.0) beats Elasticsearch (6.0)
    expect(screen.getByTestId('weight-sum')).toHaveTextContent('合计 100.0%')
    expect(container.querySelector('[data-option-id="meili"]')?.getAttribute('data-rank')).toBe('1')

    // Drag cost down to 10 and perf up to 90 -> auto-normalized 10%/90%, Elasticsearch wins
    fireEvent.change(screen.getByLabelText('成本 权重'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('性能 权重'), { target: { value: '90' } })

    expect(screen.getByTestId('weight-sum')).toHaveTextContent('合计 100.0%')
    expect(screen.getByTestId('weight-pct-cost')).toHaveTextContent('10.0%')
    expect(screen.getByTestId('weight-pct-perf')).toHaveTextContent('90.0%')
    expect(container.querySelector('[data-option-id="es"]')?.getAttribute('data-rank')).toBe('1')

    fireEvent.click(screen.getByRole('button', { name: '导出 PRD 决策段' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.export_prd_section',
        packId: 'product',
        sourceComponent: 'DecisionMatrix',
        payload: expect.objectContaining({
          winnerId: 'es',
          winnerLabel: 'Elasticsearch',
          markdown: expect.stringContaining('### Search Selection'),
        }),
      }),
    )
  })

  it('PriorityMatrix computes RICE score, filters horizons, avoids overlap, and emits product.create_issue', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<PriorityMatrix
      title="RICE Quadrant"
      items={[
        { id: "sso", label: "SSO 登录", x: 2, y: 9, size: 100, horizon: "now", reach: 800, impact: 3, confidence: 90, effort: 2 },
        { id: "rpt", label: "自定义报表", x: 8, y: 7, size: 80, horizon: "later", reach: 400, impact: 2, confidence: 80, effort: 8 }
      ]}
    />`

    const { container } = render(
      <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
    )

    expect(screen.getByText('RICE Quadrant')).toBeInTheDocument()
    expect(container.querySelector('[data-item-id="sso"]')).toBeInTheDocument()
    expect(container.querySelector('[data-item-id="rpt"]')).toBeInTheDocument()

    // Filter to Now horizon
    fireEvent.click(screen.getByRole('button', { name: 'Now' }))
    expect(container.querySelector('[data-item-id="sso"]')).toBeInTheDocument()
    expect(container.querySelector('[data-item-id="rpt"]')).toBeNull()

    // Click bubble shows RICE score = (800 * 3 * 0.9) / 2 = 1080
    fireEvent.click(container.querySelector('[data-item-id="sso"]')!)
    expect(screen.getByText('RICE 1080')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '创建 Issue' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.create_issue',
        packId: 'product',
        sourceComponent: 'PriorityMatrix',
        payload: expect.objectContaining({ itemId: 'sso', riceScore: 1080 }),
      }),
    )
  })

  it('KanbanBoard shows WIP overflow warning, filters by assignee/priority, moves cards, and emits product.update_status', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<KanbanBoard
      title="Sprint 12"
      columns={[
        { id: "todo", label: "待办" },
        { id: "doing", label: "进行中", wipLimit: 1 },
        { id: "done", label: "已完成" }
      ]}
      cards={[
        { id: "c1", title: "鉴权改造", columnId: "doing", priority: "p0", assignee: "Alice", tags: ["backend"] },
        { id: "c2", title: "计费对账", columnId: "doing", priority: "p1", assignee: "Bob", estimate: "3d" }
      ]}
    />`

    const { container } = render(
      <IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />,
    )

    // WIP breached warning (2 / 1)
    expect(screen.getByRole('alert')).toHaveTextContent('WIP 超限警示')
    expect(container.querySelector('[data-column-id="doing"]')?.getAttribute('data-wip-exceeded')).toBe('true')

    // Filter by Alice
    fireEvent.change(screen.getByLabelText('按负责人筛选'), { target: { value: 'Alice' } })
    expect(screen.getByText('鉴权改造')).toBeInTheDocument()
    expect(screen.queryByText('计费对账')).toBeNull()

    // Move Alice's card to done -> clears WIP warning
    fireEvent.change(screen.getByLabelText('切换 鉴权改造 状态'), { target: { value: 'done' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.update_status',
        packId: 'product',
        sourceComponent: 'KanbanBoard',
        payload: expect.objectContaining({
          cardId: 'c1',
          fromColumnId: 'doing',
          toColumnId: 'done',
        }),
      }),
    )
  })

  it('OkrTree expands/collapses objectives and filters by confidence risk', () => {
    const registry = setupRegistry()
    const code = `<OkrTree
      title="2026 Q4 OKR"
      cycle="Q4"
      nodes={[
        {
          id: "o1",
          type: "objective",
          title: "提升企业留存",
          owner: "VP Product",
          progress: 62,
          confidence: "medium",
          children: [
            { id: "kr1", type: "kr", title: "NDR 达到 115%", progress: 85, confidence: "high", current: "112%", target: "115%" },
            { id: "kr2", type: "kr", title: "流失率降至 2%", progress: 25, confidence: "low", current: "3.8%", target: "2%" }
          ]
        }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByText('NDR 达到 115%')).toBeInTheDocument()
    expect(screen.getByText('流失率降至 2%')).toBeInTheDocument()

    // Filter to low confidence hides high-confidence KR
    fireEvent.click(screen.getByRole('button', { name: '低信心' }))
    expect(screen.getByText('流失率降至 2%')).toBeInTheDocument()
    expect(screen.queryByText('NDR 达到 115%')).toBeNull()

    // Collapse objective hides its child KR
    fireEvent.click(screen.getByRole('button', { name: '折叠 提升企业留存' }))
    expect(screen.queryByText('流失率降至 2%')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '展开 提升企业留存' }))
    expect(screen.getByText('流失率降至 2%')).toBeInTheDocument()
  })

  it('UserJourneyMap renders smooth SVG curve, swimlanes, and emits product.create_issue on opportunity click', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<UserJourneyMap
      title="新用户激活旅程"
      persona="首次管理员"
      stages={[
        { id: "s1", label: "注册", actions: ["填写邮箱"], sentiment: 1, opportunities: ["支持 SSO 一键注册"] },
        { id: "s2", label: "导入数据", actions: ["上传 CSV"], sentiment: -2, painPoints: ["字段校验报错不明确"], opportunities: ["提供自动字段映射"], metrics: "转化 42%" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByTestId('journey-curve')).toHaveAttribute('d', expect.stringContaining('C '))
    expect(screen.getByText('字段校验报错不明确')).toBeInTheDocument()
    expect(screen.getByText('转化 42%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /提供自动字段映射/ }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.create_issue',
        packId: 'product',
        sourceComponent: 'UserJourneyMap',
        payload: expect.objectContaining({
          persona: '首次管理员',
          stageId: 's2',
          title: '提供自动字段映射',
        }),
      }),
    )
  })

  it('ReleaseReadiness shows No-Go on unresolved blocker, updates verdict on toggle, and emits product.sync_roadmap', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<ReleaseReadiness
      release="v2.4.0"
      targetDate="2026-11-20"
      gates={[
        { id: "qa1", area: "QA", item: "回归测试", status: "passed", owner: "Lin" },
        { id: "sec1", area: "Security", item: "高危漏洞清零", status: "blocked", blocker: true, owner: "Chen" },
        { id: "doc1", area: "Docs", item: "发布说明", status: "pending", owner: "Maya" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByTestId('release-verdict')).toHaveTextContent('No-Go')
    expect(screen.getByRole('alert')).toHaveTextContent('高危漏洞清零')

    // Clearing the blocker moves verdict to Conditional Go (doc1 still pending)
    fireEvent.click(screen.getByLabelText('高危漏洞清零'))
    expect(screen.getByTestId('release-verdict')).toHaveTextContent('Conditional Go')

    // Clearing the last pending gate moves verdict to Go
    fireEvent.click(screen.getByLabelText('发布说明'))
    expect(screen.getByTestId('release-verdict')).toHaveTextContent('Go')

    fireEvent.click(screen.getByRole('button', { name: '提交发布审批' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'product.sync_roadmap',
        packId: 'product',
        sourceComponent: 'ReleaseReadiness',
        payload: expect.objectContaining({
          release: 'v2.4.0',
          verdict: 'Go',
          unresolvedBlockers: 0,
        }),
      }),
    )
  })

  it('RaciMatrix validates exactly one Accountable (A) per deliverable and highlights missing or duplicate A', () => {
    const registry = setupRegistry()
    const code = `<RaciMatrix
      title="发布权责矩阵"
      roles={["PM", "Eng", "QA", "Ops"]}
      deliverables={[
        { label: "需求文档", assignments: { PM: "A", Eng: "C", QA: "I", Ops: "" } },
        { label: "灰度发布", assignments: { PM: "R", Eng: "R", QA: "C", Ops: "I" } },
        { label: "安全评审", assignments: { PM: "A", Eng: "A", QA: "R", Ops: "I" } }
      ]}
    />`

    const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(container.querySelector('[data-deliverable="需求文档"]')?.getAttribute('data-raci-status')).toBe('ok')
    expect(container.querySelector('[data-deliverable="灰度发布"]')?.getAttribute('data-raci-status')).toBe('missing_a')
    expect(container.querySelector('[data-deliverable="安全评审"]')?.getAttribute('data-raci-status')).toBe('multiple_a')

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('「灰度发布」缺失 A')
    expect(alert).toHaveTextContent('「安全评审」存在多重 A (2: PM/Eng)')
  })
})

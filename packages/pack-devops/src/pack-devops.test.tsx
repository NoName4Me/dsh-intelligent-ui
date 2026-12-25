import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { IntelligentUiRenderer, PackRegistry } from '@dsh-iui/core'
import { devopsPack } from './index.js'

function setupRegistry() {
  const registry = new PackRegistry()
  registry.registerPack(devopsPack, true)
  return registry
}

describe('@dsh-iui/pack-devops', () => {
  it('registers pack metadata, 9 components, and 4 actions with correct approval flags', () => {
    expect(devopsPack.id).toBe('devops')
    expect(devopsPack.name).toBe('DevTools & Ops')
    expect(devopsPack.version).toBe('0.1.0')
    expect(devopsPack.defaultEnabled).toBe(true)
    expect(devopsPack.priority).toBe(30)
    expect(devopsPack.components.map((c) => c.name)).toEqual([
      'ServiceTopology',
      'TraceWaterfall',
      'ApiInspector',
      'LogViewer',
      'FileTree',
      'SchemaErd',
      'SloCard',
      'MetricTimeSeries',
      'Runbook',
    ])
    expect(devopsPack.actions?.map((a) => [a.name, a.requiresApproval])).toEqual([
      ['devops.inspect_service', false],
      ['devops.inspect_file', false],
      ['devops.analyze_log', false],
      ['devops.run_step', true],
    ])
    expect(devopsPack.fewShotExamples).toHaveLength(2)
  })

  it('ServiceTopology lays out nodes (including cycles), shows metrics, and emits devops.inspect_service', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<ServiceTopology
      title="Order Mesh"
      nodes={[
        { id: "gw", label: "gateway", kind: "gateway", status: "healthy", metrics: { rps: "3.2k", p99: "120ms" } },
        { id: "ord", label: "orders", kind: "service", status: "degraded", meta: "v2.4.1", metrics: { rps: "900", p99: "650ms", errorRate: "4.2%" } },
        { id: "db", label: "orders-db", kind: "db", status: "down" }
      ]}
      edges={[
        { from: "gw", to: "ord", label: "gRPC", status: "degraded" },
        { from: "ord", to: "db", label: "SQL", status: "down" },
        { from: "db", to: "gw", label: "callback", status: "healthy" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('Order Mesh')).toBeInTheDocument()
    expect(screen.getByText('Healthy 1')).toBeInTheDocument()
    expect(screen.getByText('Degraded 1')).toBeInTheDocument()
    expect(screen.getByText('Down 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'orders (degraded)' }))

    expect(screen.getByText('650ms')).toBeInTheDocument()
    expect(screen.getByText('4.2%')).toBeInTheDocument()
    // Clicking the node only opens the inline metrics panel; follow-up fires on explicit button click.
    expect(onAction).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '排查该服务' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'devops.inspect_service',
        packId: 'devops',
        sourceComponent: 'ServiceTopology',
        payload: expect.objectContaining({ id: 'ord', status: 'degraded' }),
      }),
    )
  })

  it('TraceWaterfall renders ms ruler, service legend, error highlight, and clickable span detail', () => {
    const registry = setupRegistry()
    const code = `<TraceWaterfall
      title="Checkout Trace"
      spans={[
        { id: "s1", name: "POST /checkout", service: "gateway", startMs: 0, durationMs: 800, status: "error", depth: 0 },
        { id: "s2", name: "SELECT orders", service: "orders-db", startMs: 120, durationMs: 620, status: "warn", depth: 1, detail: "Seq Scan on orders (rows=48000)" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByText('Checkout Trace')).toBeInTheDocument()
    expect(screen.getByText('1 error')).toBeInTheDocument()
    expect(screen.getByText('0ms')).toBeInTheDocument()
    expect(screen.getByText('800ms', { selector: '.dsh-iui-trace-tick' })).toBeInTheDocument()

    const spanBtn = screen.getByRole('button', { name: /SELECT orders/ })
    fireEvent.click(spanBtn)
    expect(screen.getByText('Seq Scan on orders (rows=48000)')).toBeInTheDocument()

    fireEvent.click(spanBtn)
    expect(screen.queryByText('Seq Scan on orders (rows=48000)')).toBeNull()
  })

  it('ApiInspector switches tabs, shows status badge, and copies generated curl', () => {
    const registry = setupRegistry()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const code = `<ApiInspector
      method="post"
      url="https://api.example.com/v1/pay"
      status={504}
      latencyMs={1420}
      requestHeaders={{ "x-trace-id": "tr-1" }}
      requestBody={{ amount: 99 }}
      responseHeaders={{ "content-type": "application/json" }}
      responseBody={{ error: "gateway_timeout" }}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByText('POST')).toBeInTheDocument()
    expect(screen.getByText('504')).toHaveClass('dsh-iui-badge--danger')
    expect(screen.getByText(/gateway_timeout/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Request' }))
    expect(screen.getByText(/"amount": 99/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Headers' }))
    expect(screen.getByText('x-trace-id')).toBeInTheDocument()
    expect(screen.getByText('tr-1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Copy curl' }))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("curl -X POST 'https://api.example.com/v1/pay'"))
    expect(screen.getByRole('button', { name: '已复制 curl' })).toBeInTheDocument()
  })

  it('LogViewer filters by level & keyword, expands stack trace, and emits devops.analyze_log', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<LogViewer
      title="API Logs"
      defaultLevel="ERROR"
      entries={[
        { timestamp: "10:01:02", level: "info", service: "api", message: "Started server" },
        { timestamp: "10:01:05", level: "warn", service: "cache", message: "Redis retry #1" },
        { timestamp: "10:01:09", level: "error", service: "billing", message: "Timeout charging card", stack: "at charge (billing.ts:42)\\nat handler (api.ts:19)" }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    // Default level filters to ERROR only
    expect(screen.getByText('Timeout charging card')).toBeInTheDocument()
    expect(screen.queryByText('Started server')).toBeNull()

    // Expand stack trace
    fireEvent.click(screen.getByRole('button', { name: '展开堆栈' }))
    expect(screen.getByText(/at charge \(billing\.ts:42\)/)).toBeInTheDocument()

    // Switch to ALL and search
    fireEvent.click(screen.getByRole('button', { name: 'ALL (3)' }))
    expect(screen.getByText('Started server')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search logs'), { target: { value: 'Redis' } })
    expect(screen.getByText('Redis retry #1')).toBeInTheDocument()
    expect(screen.queryByText('Started server')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'AI 诊断日志' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'devops.analyze_log',
        packId: 'devops',
        sourceComponent: 'LogViewer',
        payload: expect.objectContaining({
          levelFilter: 'ALL',
          query: 'Redis',
          matchedCount: 1,
        }),
      }),
    )
  })

  it('FileTree collapses/expands folders, displays diff badges, and emits devops.inspect_file', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const code = `<FileTree
      title="PR #412"
      rootLabel="repo"
      nodes={[
        {
          path: "src",
          name: "src",
          kind: "dir",
          children: [
            { path: "src/index.ts", name: "index.ts", kind: "file", status: "modified", additions: 14, deletions: 3, note: "export fix" },
            { path: "src/new.ts", name: "new.ts", kind: "file", status: "added", additions: 40 }
          ]
        }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('+14')).toBeInTheDocument()
    expect(screen.getByText('-3')).toBeInTheDocument()

    // Collapse folder
    fireEvent.click(screen.getByRole('button', { name: /src\// }))
    expect(screen.queryByText('index.ts')).toBeNull()

    // Re-expand folder
    fireEvent.click(screen.getByRole('button', { name: /src\// }))
    expect(screen.getByText('index.ts')).toBeInTheDocument()

    // Click file emits devops.inspect_file
    fireEvent.click(screen.getByRole('button', { name: /index\.ts/ }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'devops.inspect_file',
        packId: 'devops',
        sourceComponent: 'FileTree',
        payload: expect.objectContaining({ path: 'src/index.ts', additions: 14, deletions: 3 }),
      }),
    )
  })

  it('SchemaErd highlights related tables on table or FK click', () => {
    const registry = setupRegistry()
    const code = `<SchemaErd
      title="Commerce DB"
      tables={[
        { name: "users", columns: [{ name: "id", type: "uuid", pk: true }] },
        { name: "orders", columns: [{ name: "id", type: "uuid", pk: true }, { name: "user_id", type: "uuid", fk: "users.id" }] },
        { name: "audit_logs", columns: [{ name: "id", type: "bigint", pk: true }, { name: "payload", type: "jsonb", nullable: true }] }
      ]}
      relations={[{ from: "orders.user_id", to: "users.id", label: "N:1" }]}
    />`

    const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

    fireEvent.click(screen.getByRole('button', { name: 'orders' }))

    expect(container.querySelector('[data-table="orders"]')?.getAttribute('data-highlighted')).toBe('true')
    expect(container.querySelector('[data-table="users"]')?.getAttribute('data-highlighted')).toBe('true')
    expect(container.querySelector('[data-table="audit_logs"]')?.getAttribute('data-highlighted')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: '清除高亮 (orders)' }))
    expect(container.querySelector('[data-table="orders"]')?.getAttribute('data-highlighted')).toBe('false')

    // Click FK column jumps highlight to users
    fireEvent.click(screen.getByText('user_id'))
    expect(container.querySelector('[data-table="users"]')).toHaveClass('dsh-iui-erd-table--selected')
    expect(container.querySelector('[data-table="orders"]')).toHaveClass('dsh-iui-erd-table--related')
  })

  it('SloCard renders target vs actual, error budget bar, and burn-rate badge', () => {
    const registry = setupRegistry()
    const code = `<SloCard items={[
      { name: "API Availability", service: "gateway", target: 99.9, current: 99.95, window: "30d", burnRate: 0.5 },
      { name: "Checkout Latency", service: "checkout", target: 99.5, current: 99.1, window: "30d", budgetRemainingPct: 18, burnRate: 6.2, status: "breached" }
    ]} />`

    render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(screen.getByText('99.95%')).toBeInTheDocument()
    expect(screen.getByText('目标 99.9% · 30d')).toBeInTheDocument()
    expect(screen.getByText('0.5x burn')).toBeInTheDocument()
    expect(screen.getByText('6.2x burn')).toHaveClass('dsh-iui-badge--danger')
    expect(screen.getByRole('progressbar', { name: 'Checkout Latency error budget remaining' })).toHaveAttribute('aria-valuenow', '18')
    expect(screen.getByText('breached')).toBeInTheDocument()
  })

  it('MetricTimeSeries renders thresholds, annotations, toggles series, and shows hover tooltip', () => {
    const registry = setupRegistry()
    const code = `<MetricTimeSeries
      title="API Latency"
      unit="ms"
      xKey="t"
      series={[
        { key: "p99", label: "P99" },
        { key: "p50", label: "P50" }
      ]}
      thresholds={[{ value: 400, label: "Alert", tone: "danger" }]}
      annotations={[{ x: "10:05", label: "deploy v2", tone: "warning" }]}
      data={[
        { t: "10:00", p99: 180, p50: 45 },
        { t: "10:05", p99: 460, p50: 90 }
      ]}
    />`

    const { container } = render(<IntelligentUiRenderer code={code} registry={registry} />)

    expect(container.querySelector('[data-threshold="Alert"]')).toBeInTheDocument()
    expect(container.querySelector('[data-annotation="deploy v2"]')).toBeInTheDocument()

    // Toggle P50 off
    fireEvent.click(screen.getByRole('button', { name: 'P50' }))
    expect(container.querySelector('[data-series="p50"]')).toBeNull()
    expect(container.querySelector('[data-series="p99"]')).toBeInTheDocument()

    // Hover second strip reveals tooltip
    const hoverRects = container.querySelectorAll('rect[fill="transparent"]')
    fireEvent.mouseEnter(hoverRects[1])
    expect(screen.getByRole('tooltip')).toHaveTextContent('460ms')
  })

  it('Runbook tracks step completion, copies commands, and emits approval-gated devops.run_step', () => {
    const registry = setupRegistry()
    const onAction = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const code = `<Runbook
      title="Rollback Service"
      severity="sev1"
      incidentId="INC-99"
      steps={[
        { id: "s1", title: "Confirm blast radius", done: true },
        { id: "s2", title: "Undo rollout", detail: "Reverts to previous stable digest.", command: "kubectl rollout undo deploy/api", dangerous: true }
      ]}
    />`

    render(<IntelligentUiRenderer code={code} registry={registry} onAction={onAction} />)

    expect(screen.getByText('SEV1')).toBeInTheDocument()
    expect(screen.getByText('INC-99')).toBeInTheDocument()
    expect(screen.getByText(/1\/2 completed \(50%\)/)).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Undo rollout'))
    expect(screen.getByText(/2\/2 completed \(100%\)/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '复制' }))
    expect(writeText).toHaveBeenCalledWith('kubectl rollout undo deploy/api')

    fireEvent.click(screen.getByRole('button', { name: '申请执行' }))
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'devops.run_step',
        packId: 'devops',
        sourceComponent: 'Runbook',
        payload: expect.objectContaining({
          incidentId: 'INC-99',
          stepId: 's2',
          command: 'kubectl rollout undo deploy/api',
          dangerous: true,
        }),
      }),
    )
    expect(screen.getByRole('button', { name: '已申请审批' })).toBeInTheDocument()
  })
})

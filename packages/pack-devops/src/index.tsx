import { definePack } from '@dsh-iui/core'
import { ServiceTopology } from './ServiceTopology.js'
import { TraceWaterfall } from './TraceWaterfall.js'
import { ApiInspector } from './ApiInspector.js'
import { LogViewer } from './LogViewer.js'
import { FileTree } from './FileTree.js'
import { SchemaErd } from './SchemaErd.js'
import { SloCard } from './SloCard.js'
import { MetricTimeSeries } from './MetricTimeSeries.js'
import { Runbook } from './Runbook.js'

export {
  ServiceTopology,
  TraceWaterfall,
  ApiInspector,
  LogViewer,
  FileTree,
  SchemaErd,
  SloCard,
  MetricTimeSeries,
  Runbook,
}
export type { FileTreeNode } from './FileTree.js'

/** Unified Developer Tools & SRE/Operations vertical domain pack. */
export const devopsPack = definePack({
  id: 'devops',
  name: 'DevTools & Ops',
  description:
    'Service dependency topologies, distributed trace waterfalls, HTTP/RPC API inspectors, searchable log & stack-trace viewers, PR file trees, database Schema/ERDs, SLO error-budget cards, ops time-series charts with thresholds/annotations, and approval-gated incident runbooks.',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 30,
  routing: {
    alwaysResident: false,
    summaryOneLiner: 'DevTools & Ops：服务拓扑、链路瀑布、API 调试、日志诊断、PR 文件树、ERD、SLO、监控时序与审批制 Runbook（9 个原语）',
    keywords: [
      '拓扑', 'topology', 'trace', '链路', 'span', 'api', 'curl', 'http',
      '500', '502', '504', '日志', 'log', '堆栈', 'stack', '报错', 'pr',
      'diff', '文件树', 'erd', 'schema', '表结构', 'slo', 'sla', 'error budget',
      'p99', '延迟', '告警', '故障', 'incident', 'runbook', '应急', '回滚',
      'k8s', 'kubectl', 'pod', '微服务', '部署',
    ],
    toolPatterns: [
      '*k8s*', '*kubectl*', '*docker*', '*prom*', '*grafana*', '*sentry*',
      '*datadog*', '*jaeger*', '*otel*', '*git*', '*github*', '*gitlab*', '*http*', '*curl*',
    ],
  },
  components: [
    ServiceTopology,
    TraceWaterfall,
    ApiInspector,
    LogViewer,
    FileTree,
    SchemaErd,
    SloCard,
    MetricTimeSeries,
    Runbook,
  ],
  actions: [
    {
      name: 'devops.inspect_service',
      description: 'Inspect health, recent errors, and metrics for a selected microservice node.',
      requiresApproval: false,
    },
    {
      name: 'devops.inspect_file',
      description: 'Open or inspect a specific file from a repository or PR change tree.',
      requiresApproval: false,
    },
    {
      name: 'devops.analyze_log',
      description: 'Send filtered log entries and stack traces for AI root-cause diagnosis.',
      requiresApproval: false,
    },
    {
      name: 'devops.run_step',
      description: 'Request host approval to execute a remediation command step from an incident runbook.',
      requiresApproval: true,
    },
  ],
  promptGuidelines: [
    'Map developer debugging & SRE/operations scenarios automatically to the right component:',
    '  - Architecture / microservice dependencies / blast radius → `ServiceTopology`.',
    '  - Slow request breakdown / distributed tracing / SQL or build timings → `TraceWaterfall`.',
    '  - Inspecting an HTTP/GraphQL/RPC call (status, headers, body, curl) → `ApiInspector`.',
    '  - Error logs, exceptions, and stack traces → `LogViewer` (users can filter levels, expand stacks, and click "AI 诊断日志").',
    '  - PR diffs, code review scope, or repo structure → `FileTree`.',
    '  - Database tables, primary/foreign keys, or join discovery → `SchemaErd`.',
    '  - Reliability targets, error budgets, and burn rate → `SloCard`.',
    '  - Latency/CPU/error-rate timelines with alert thresholds or deploy markers → `MetricTimeSeries`.',
    '  - Incident mitigation steps and remediation commands → `Runbook` (always mark destructive commands `dangerous: true`; execution is approval-gated via `devops.run_step`).',
    'Never stack borders around these cards inside extra containers — place them cleanly inside `Stack` or `Grid`.',
  ],
  fewShotExamples: [
    {
      title: 'Incident War Room (SEV1 Latency Spike)',
      code: `<Stack gap="md">
  <SloCard items={[
    { name: "Checkout API Availability", service: "checkout-svc", target: 99.9, current: 99.42, window: "30d", burnRate: 5.8, status: "breached" },
    { name: "Payment P99 < 400ms", service: "payment-svc", target: 99.5, current: 99.18, window: "30d", burnRate: 2.3, status: "warning" }
  ]} />
  <MetricTimeSeries
    title="Checkout P99 Latency"
    unit="ms"
    xKey="t"
    series={[{ key: "p99", label: "P99" }]}
    thresholds={[{ value: 400, label: "SLO Threshold", tone: "danger" }]}
    annotations={[{ x: "14:10", label: "deploy v2.8.1", tone: "warning" }]}
    data={[
      { t: "14:00", p99: 185 }, { t: "14:10", p99: 210 },
      { t: "14:15", p99: 680 }, { t: "14:20", p99: 720 }
    ]}
  />
  <ServiceTopology
    title="Checkout Dependency Graph"
    nodes={[
      { id: "gw", label: "api-gateway", kind: "gateway", status: "healthy", metrics: { rps: "4.2k", p99: "240ms" } },
      { id: "chk", label: "checkout-svc", kind: "service", status: "degraded", metrics: { rps: "1.1k", p99: "720ms", errorRate: "4.8%" } },
      { id: "db", label: "orders-pg", kind: "db", status: "healthy" }
    ]}
    edges={[
      { from: "gw", to: "chk", label: "gRPC", status: "degraded" },
      { from: "chk", to: "db", label: "SQL", status: "healthy" }
    ]}
  />
  <Runbook
    title="Checkout Latency Mitigation"
    severity="sev1"
    incidentId="INC-2048"
    steps={[
      { id: "s1", title: "Rollback checkout-svc to v2.8.0", command: "kubectl rollout undo deploy/checkout-svc -n prod", dangerous: true },
      { id: "s2", title: "Verify P99 drops below 400ms", detail: "Watch MetricTimeSeries for 5 minutes." }
    ]}
  />
</Stack>`,
    },
    {
      title: 'API & Distributed Trace Debugging',
      code: `<Stack gap="md">
  <ApiInspector
    method="POST"
    url="https://api.example.com/v2/orders"
    status={504}
    latencyMs={2014}
    requestHeaders={{ "content-type": "application/json" }}
    requestBody={{ sku: "PRO-ANNUAL", qty: 1 }}
    responseBody={{ error: "upstream_timeout", traceId: "tr-9f3a" }}
  />
  <TraceWaterfall
    title="Trace tr-9f3a"
    spans={[
      { id: "1", name: "POST /v2/orders", service: "api-gateway", startMs: 0, durationMs: 2014, status: "error", depth: 0 },
      { id: "2", name: "lock_inventory", service: "inventory-svc", startMs: 42, durationMs: 1920, status: "error", depth: 1, detail: "Deadlock wait timeout" }
    ]}
  />
  <LogViewer
    title="inventory-svc errors"
    defaultLevel="ERROR"
    entries={[
      { timestamp: "14:15:03.112", level: "error", service: "inventory-svc", message: "Lock wait timeout exceeded", stack: "at LockManager.acquire (lock.ts:88)\\nat OrderHandler.post (orders.ts:41)" }
    ]}
  />
</Stack>`,
    },
  ],
})

import { definePack } from '@dsh-iui/core'
import { GanttChart } from './GanttChart.js'
import { DecisionMatrix } from './DecisionMatrix.js'
import { PriorityMatrix } from './PriorityMatrix.js'
import { KanbanBoard } from './KanbanBoard.js'
import { OkrTree } from './OkrTree.js'
import { UserJourneyMap } from './UserJourneyMap.js'
import { ReleaseReadiness } from './ReleaseReadiness.js'
import { RaciMatrix } from './RaciMatrix.js'

export {
  GanttChart,
  DecisionMatrix,
  PriorityMatrix,
  KanbanBoard,
  OkrTree,
  UserJourneyMap,
  ReleaseReadiness,
  RaciMatrix,
}

/** Product Planning & Delivery vertical domain pack. */
export const productPack = definePack({
  id: 'product',
  name: 'Product & Delivery',
  description:
    'Product planning & delivery primitives: Gantt roadmaps with dependencies/milestones, auto-normalized weighted decision matrices, RICE priority quadrants, WIP-enforced Kanban boards, OKR alignment trees, user journey emotion maps, Go/No-Go release readiness gates, and single-A validated RACI matrices.',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 40,
  routing: {
    alwaysResident: false,
    summaryOneLiner: '产品规划与项目交付：甘特图、加权决策矩阵、RICE 优先级四象限、WIP 看板、OKR 树、用户旅程、发布门禁与 RACI（8 个原语）',
    keywords: [
      '甘特', 'gantt', '排期', '里程碑', 'roadmap', '路线图', '决策矩阵', '加权打分',
      '优先级', 'rice', '四象限', '看板', 'kanban', 'sprint', '迭代', 'okr',
      '目标对齐', '用户旅程', 'journey', '上线门禁', '发布评审', 'go/no-go', 'raci',
      '权责矩阵', 'prd', '需求评审',
    ],
    toolPatterns: [
      '*jira*', '*linear*', '*github*issue*', '*feishu*', '*lark*',
      '*notion*', '*asana*', '*trello*', '*prd*',
    ],
  },
  components: [
    GanttChart,
    DecisionMatrix,
    PriorityMatrix,
    KanbanBoard,
    OkrTree,
    UserJourneyMap,
    ReleaseReadiness,
    RaciMatrix,
  ],
  actions: [
    {
      name: 'product.create_issue',
      description: 'Draft and create a new product/engineering issue from a PriorityMatrix item or UserJourneyMap opportunity.',
      requiresApproval: true,
    },
    {
      name: 'product.update_status',
      description: 'Sync a Kanban card or task column/status transition to an external tracker.',
      requiresApproval: true,
    },
    {
      name: 'product.sync_roadmap',
      description: 'Sync roadmap schedule changes or submit a Go/No-Go release readiness approval request.',
      requiresApproval: true,
    },
    {
      name: 'product.export_prd_section',
      description: 'Export the current weighted DecisionMatrix conclusion as a Markdown PRD snippet.',
      requiresApproval: false,
    },
  ],
  promptGuidelines: [
    'Use `pack-product` only for structured product planning & delivery workflows — fall back to `pack-general` for simple prose:',
    '  - Simple prose pros/cons comparison (no numeric weights/recalculation) → `Compare` (general), NOT `DecisionMatrix`.',
    '  - Linear 3–5 step instructions or plain event list (no dates/dependencies/owners) → `Steps` / `Timeline` (general), NOT `GanttChart`.',
    '  - Simple personal to-do list (no blockers/sign-offs/Go-NoGo) → `Checklist` (general), NOT `ReleaseReadiness` or `KanbanBoard`.',
    '  - Multi-phase roadmap with start/end dates, dependencies, milestones → `GanttChart`.',
    '  - Weighted option scoring where users drag criterion sliders → `DecisionMatrix`.',
    '  - RICE / value-vs-effort prioritization quadrant → `PriorityMatrix`.',
    '  - Sprint board with WIP limits, filters, and status transitions → `KanbanBoard`.',
    '  - Hierarchical O→KR progress with confidence lights → `OkrTree`.',
    '  - Stage swimlanes with emotion curve, pain points, opportunities → `UserJourneyMap`.',
    '  - Go/No-Go release gates grouped by QA/Security/Docs/Ops → `ReleaseReadiness`.',
    '  - Cross-team deliverable ownership requiring exactly one `A` → `RaciMatrix`.',
  ],
  fewShotExamples: [
    {
      title: 'Q4 Roadmap & Weighted Tech Selection',
      code: `<Stack gap="md">
  <GanttChart
    title="Q4 Release Roadmap"
    today="2026-10-15"
    scale="month"
    tasks={[
      { id: "spec", label: "PRD Freeze", group: "Core", owner: "Maya", start: "2026-10-01", end: "2026-10-12", progress: 100, status: "done" },
      { id: "api", label: "Billing API", group: "Core", owner: "Leo", start: "2026-10-12", end: "2026-11-08", progress: 45, dependsOn: ["spec"], status: "active" },
      { id: "ga", label: "v2.4 GA", group: "Launch", start: "2026-11-20", end: "2026-11-20", milestone: true, dependsOn: ["api"] }
    ]}
  />
  <DecisionMatrix
    title="Search Engine Selection"
    criteria={[
      { id: "cost", label: "成本", weight: 40 },
      { id: "perf", label: "检索性能", weight: 60 }
    ]}
    options={[
      { id: "es", label: "Elasticsearch", scores: { cost: 5, perf: 9 }, note: "生态成熟" },
      { id: "meili", label: "Meilisearch", scores: { cost: 8, perf: 7 }, note: "运维轻量" }
    ]}
  />
</Stack>`,
    },
    {
      title: 'Release Gate Review & Priority Quadrant',
      code: `<Stack gap="md">
  <ReleaseReadiness
    release="v2.4.0"
    targetDate="2026-11-20"
    gates={[
      { id: "q1", area: "QA", item: "回归测试通过", status: "passed", owner: "Lin" },
      { id: "s1", area: "Security", item: "渗透测试修复", status: "blocked", blocker: true, owner: "Chen", evidence: "2 个中危待关闭" },
      { id: "d1", area: "Docs", item: "发布说明定稿", status: "pending", owner: "Maya" }
    ]}
  />
  <PriorityMatrix
    title="Backlog RICE Matrix"
    items={[
      { id: "i1", label: "SSO 登录", x: 3, y: 9, size: 120, horizon: "now", reach: 800, impact: 3, confidence: 90, effort: 2 },
      { id: "i2", label: "自定义报表", x: 8, y: 8, size: 90, horizon: "next", reach: 500, impact: 2, confidence: 80, effort: 6 }
    ]}
  />
</Stack>`,
    },
  ],
})

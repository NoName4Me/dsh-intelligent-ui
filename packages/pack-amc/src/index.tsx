import { definePack } from '@dsh-iui/core'
import { IcMemoHeader } from './IcMemoHeader.js'
import { DebtCollateralGraph } from './DebtCollateralGraph.js'
import { AssetPoolTranche } from './AssetPoolTranche.js'
import { RecoveryWaterfall } from './RecoveryWaterfall.js'
import { JudicialTimeline } from './JudicialTimeline.js'
import { RestructuringCompare } from './RestructuringCompare.js'
import { CollateralValuationCard } from './CollateralValuationCard.js'
import { RecoveryCashflowMatrix } from './RecoveryCashflowMatrix.js'
import { RiskAlertMatrix } from './RiskAlertMatrix.js'

export {
  IcMemoHeader,
  DebtCollateralGraph,
  AssetPoolTranche,
  RecoveryWaterfall,
  JudicialTimeline,
  RestructuringCompare,
  CollateralValuationCard,
  RecoveryCashflowMatrix,
  RiskAlertMatrix,
}

/** AMC Distressed Assets vertical domain pack (corporate-primary, retail-compatible). */
export const amcPack = definePack({
  id: 'amc',
  name: 'AMC Distressed Assets',
  description:
    'Distressed assets & special situations pack focused on corporate single-name/pool underwriting and disposal, with retail NPL batch recovery compatibility: IC memo headers, debt–guarantee–collateral penetration graphs, dual-mode tranche IRR sliders, recovery waterfalls, judicial timelines, restructuring NPV comparison, multi-basis collateral valuations, cashflow variance matrices, and risk alert escalation.',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 45,
  routing: {
    alwaysResident: false,
    summaryOneLiner:
      'AMC 不良资产处置（对公为主、兼容个贷）：债权担保穿透、资产包折价 IRR 试算、清收瀑布、司法时效、债务重组对比与风险预警（9 个原语）',
    keywords: [
      '不良资产',
      'amc',
      '特殊资产',
      '债权包',
      '资产包',
      '抵质押',
      '抵押物',
      '查封',
      '顺位',
      '清收',
      '回现',
      '司法拍卖',
      '一拍',
      '二拍',
      '变卖',
      '债务重组',
      '以物抵债',
      '债转股',
      '担保链',
      '保证期间',
      '诉讼时效',
      '续封',
      '个贷不良',
      '委外催收',
      '投决',
      '尽调',
    ],
    toolPatterns: [
      '*amc*',
      '*npl*',
      '*distressed*',
      '*collateral*',
      '*judicial*',
      '*court*',
      '*appraisal*',
    ],
  },
  components: [
    IcMemoHeader,
    DebtCollateralGraph,
    AssetPoolTranche,
    RecoveryWaterfall,
    JudicialTimeline,
    RestructuringCompare,
    CollateralValuationCard,
    RecoveryCashflowMatrix,
    RiskAlertMatrix,
  ],
  actions: [
    {
      name: 'amc.inspect_asset',
      description: 'Read-only drilldown into a selected debtor, guarantor, collateral, or pool tranche.',
      requiresApproval: false,
    },
    {
      name: 'amc.escalate_risk',
      description: 'Escalate statute-of-limitations, seizure renewal, guarantee lapse, or overdue judicial risks for approval.',
      requiresApproval: true,
    },
    {
      name: 'amc.export_ic_memo',
      description: 'Export a structured Investment Committee (IC) memo draft with current assumptions.',
      requiresApproval: true,
    },
    {
      name: 'amc.request_valuation_update',
      description: 'Request an updated third-party appraisal for a defective or volatile collateral asset.',
      requiresApproval: true,
    },
  ],
  promptGuidelines: [
    'Use `@dsh-iui/pack-amc` for corporate distressed debt (primary) and retail NPL batch recovery (secondary); do NOT invent manual IRR/NPV math in JSX expressions — let `AssetPoolTranche` and `RestructuringCompare` compute internally via `@dsh-iui/viz`.',
    'Always include `dataAsOf` and `source` on `IcMemoHeader` (or key valuation cards) and keep the non-legal / non-investment advice disclaimer visible.',
    'Prefer `dataset("<id>")` for large `AssetPoolTranche` or `RecoveryCashflowMatrix` ledgers when available, and match `unit="万元"` or `unit="元"` consistently across sibling components.',
    'Component selection:',
    '  - IC / DD summary & export → `IcMemoHeader`.',
    '  - Debtor/guarantor/collateral seizure-rank graph → `DebtCollateralGraph`.',
    '  - Dual-mode pool ledger & discount/horizon/cost IRR calculator → `AssetPoolTranche` (`mode="corporate"` or `"retail"`).',
    '  - Judicial priority-of-payment waterfall → `RecoveryWaterfall`.',
    '  - Enforcement milestones & statute/seizure countdowns → `JudicialTimeline`.',
    '  - Restructuring option NPV comparison → `RestructuringCompare`.',
    '  - Multi-basis collateral valuations & reappraisal → `CollateralValuationCard`.',
    '  - Forecast vs actual recovery matrix & channel breakdown → `RecoveryCashflowMatrix`.',
    '  - Post-investment/legal risk alerts & escalation → `RiskAlertMatrix`.',
  ],
  fewShotExamples: [
    {
      title: 'Corporate NPL Acquisition & Judicial Disposal',
      code: `<Stack gap="md">
  <IcMemoHeader
    projectCode="AMC-2026-SH08"
    title="华东制造对公不良债权包投决摘要"
    category="corporate"
    stage="ic_review"
    unit="万元"
    principal={12000}
    interest={2800}
    acquisitionPrice={4440}
    irrBase={19.4}
    irrDownside={9.2}
    irrUpside={26.8}
    moic={1.48}
    dataAsOf="2026-12-20"
    source="尽调底稿（模拟示例）"
  />
  <AssetPoolTranche
    mode="corporate"
    unit="万元"
    defaultDiscountRate={30}
    defaultHorizonMonths={24}
    defaultCostRate={8}
    rows={[
      { id: "c1", debtor: "恒达机电", collateralType: "工业厂房一押", faceValue: 8600, appraisedValue: 9200, judicialStage: "一拍准备", expectedRecovery: 5200 },
      { id: "c2", debtor: "远景商贸", collateralType: "商业裙楼二押", faceValue: 6200, appraisedValue: 4800, judicialStage: "执行评估", expectedRecovery: 1950 }
    ]}
  />
  <RecoveryWaterfall
    unit="万元"
    grossProceeds={7150}
    investmentCost={4440}
    ordinaryClaimTotal={1200}
    deductions={[
      { label: "税费评估拍卖", amount: 520, category: "tax_fee" },
      { label: "工程款优先权", amount: 450, category: "statutory", claimAmount: 450 },
      { label: "一顺位抵押", amount: 4800, category: "senior_lien", claimAmount: 5500 },
      { label: "二顺位抵押", amount: 900, category: "junior_lien", claimAmount: 1800 }
    ]}
  />
  <DebtCollateralGraph
    unit="万元"
    nodes={[
      { id: "cr", label: "某地方AMC", kind: "creditor", amount: 14800 },
      { id: "db", label: "恒达机电", kind: "debtor", amount: 8600, status: "insolvent" },
      { id: "gt", label: "实控人王某", kind: "guarantor", status: "defective" },
      { id: "col", label: "松江厂房", kind: "collateral", netValue: 5200, status: "seized" }
    ]}
    edges={[
      { source: "cr", target: "db", relation: "债权", netValue: 8600 },
      { source: "gt", target: "db", guaranteeType: "连带保证", risk: true },
      { source: "db", target: "col", seizureOrder: "一封", netValue: 5200 }
    ]}
  />
</Stack>`,
    },
    {
      title: 'Retail NPL Batch Recovery Review',
      code: `<Stack gap="md">
  <AssetPoolTranche
    mode="retail"
    unit="万元"
    title="2026Q4 华南消费贷批量包"
    defaultDiscountRate={12}
    defaultHorizonMonths={18}
    defaultCostRate={15}
    rows={[
      { id: "r1", ageBucket: "M4-M6", region: "广东", channel: "电催", count: 820, faceValue: 3200, recoveryRate: 24.5 },
      { id: "r2", ageBucket: "M7-M12", region: "浙江", channel: "委外", count: 640, faceValue: 2800, recoveryRate: 16.0 },
      { id: "r3", ageBucket: "M12+", region: "江苏", channel: "法诉", count: 310, faceValue: 1900, recoveryRate: 11.5 }
    ]}
  />
  <RecoveryCashflowMatrix
    unit="万元"
    periods={["2026Q1", "2026Q2", "2026Q3", "2026Q4"]}
    rows={[
      { id: "ch1", label: "电催组", channel: "电催", planned: [180, 210, 190, 160], actual: [195, 202, 185, 175] },
      { id: "ch2", label: "委外A", channel: "委外", planned: [110, 130, 120, 100], actual: [95, 118, 122, 92] },
      { id: "ch3", label: "批量法诉", channel: "法诉", planned: [40, 80, 120, 140], actual: [32, 70, 135, 148] }
    ]}
  />
  <RiskAlertMatrix
    unit="万元"
    projectCode="RET-2026-S4"
    items={[
      { id: "rk1", title: "浙江批次保证期间临近届满", severity: "critical", category: "保证脱保", exposure: 280, daysLeft: 12, owner: "法务部" },
      { id: "rk2", title: "江苏执行案查封即将到期", severity: "high", category: "查封续封", exposure: 420, daysLeft: 28, owner: "资产保全部" }
    ]}
  />
</Stack>`,
    },
  ],
})

import { definePack } from '@dsh-iui/core'
import { CandlestickChart } from './CandlestickChart.js'
import { SensitivityMatrix } from './SensitivityMatrix.js'
import { FinancialStatement } from './FinancialStatement.js'
import { PortfolioAllocator } from './PortfolioAllocator.js'
import { ValuationBand } from './ValuationBand.js'
import { CashflowSchedule } from './CashflowSchedule.js'
import { RiskReturnPlot } from './RiskReturnPlot.js'
import { MacroCalendar } from './MacroCalendar.js'
import { ComplianceDisclaimer } from './ComplianceDisclaimer.js'

export {
  CandlestickChart,
  SensitivityMatrix,
  FinancialStatement,
  PortfolioAllocator,
  ValuationBand,
  CashflowSchedule,
  RiskReturnPlot,
  MacroCalendar,
  ComplianceDisclaimer,
}

/** Finance, Equity Research, Valuation & Portfolio vertical domain pack. */
export const financePack = definePack({
  id: 'finance',
  name: 'Finance & Valuation',
  description:
    'Equity research, corporate valuation, financial statements, portfolio allocation, discounted cashflow schedules, risk-return efficient frontier plots, macro/earnings calendars, and compliance disclaimers.',
  version: '0.1.0',
  defaultEnabled: true,
  priority: 35,
  routing: {
    alwaysResident: false,
    summaryOneLiner:
      '金融投研与财务估值：K 线、DCF 敏感性矩阵、财务三表、资产配置滑块、估值分位带、现金流 IRR/NPV 与合规模板（9 个原语）',
    keywords: [
      '股票', 'a股', '港股', '美股', 'k线', 'candlestick', '估值', 'dcf', 'wacc',
      'pe', 'pb', '市盈率', '市净率', '分位', '财报', '年报', '季报', '损益表',
      '资产负债表', '现金流量表', '毛利率', 'roe', '资产配置', '仓位', '组合',
      '夏普', '有效前沿', '敏感性', 'irr', 'npv', '折现', '等额本息', '投研',
      '宏观日历', '加息', 'cpi',
    ],
    toolPatterns: [
      '*stock*', '*quote*', '*market*', '*wind*', '*bloomberg*', '*yahoo*',
      '*edgar*', '*sec_*', '*fin_*', '*tushare*', '*akshare*',
    ],
  },
  components: [
    CandlestickChart,
    SensitivityMatrix,
    FinancialStatement,
    PortfolioAllocator,
    ValuationBand,
    CashflowSchedule,
    RiskReturnPlot,
    MacroCalendar,
    ComplianceDisclaimer,
  ],
  actions: [
    {
      name: 'finance.drilldown_ticker',
      description: 'Read-only drilldown into a selected ticker, fund, or portfolio asset.',
      requiresApproval: false,
    },
    {
      name: 'finance.save_model_snapshot',
      description: 'Save valuation model assumptions and snapshot metadata to the workspace.',
      requiresApproval: true,
    },
    {
      name: 'finance.draft_rebalance_order',
      description:
        'Generate a dry-run draft portfolio rebalance order for manual human review (never executes live trades).',
      requiresApproval: true,
    },
  ],
  promptGuidelines: [
    'Use `@dsh-iui/pack-finance` for equity research, valuation models, financial statements, portfolio allocation, and macro calendars; use `pack-bi` for general business KPIs/dashboards.',
    'Always pass `dataAsOf` and `source` (explicitly mark mock/example data as `"模拟示例"`) so readers never confuse stale or illustrative figures with live quotes.',
    'Default to Chinese market color convention `colorScheme="cn"` (red up, green down) for A-share/HK tickers, and `"intl"` (green up, red down) for US/global markets.',
    'Always append `<ComplianceDisclaimer dataAsOf="..." source="..." />` at the bottom of stock, valuation, or portfolio recommendation outputs stating non-investment-advice.',
    'Keep heavy iterative math (NPV, IRR, moving averages, weight normalization, Sharpe ratio) inside the components—never hand-code nested loops inside JSX expressions.',
  ],
  fewShotExamples: [
    {
      title: 'DCF Valuation & Margin of Safety',
      code: `<Stack gap="md">
  <SensitivityMatrix
    title="DCF 每股内在价值敏感性"
    rowAxis={{ label: "WACC", unit: "%", values: [7.5, 8.5, 9.5] }}
    colAxis={{ label: "永续增长 g", unit: "%", values: [2.0, 2.5, 3.0] }}
    currentPrice={142}
    baseline={{ rowIndex: 1, colIndex: 1 }}
    values={[
      [168.4, 181.2, 196.8],
      [140.5, 149.2, 159.4],
      [119.8, 125.9, 132.8]
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />
  <CashflowSchedule
    title="未来 4 年自由现金流折现 (百万元)"
    discountRate={8.5}
    initialOutflow={1000}
    periods={[
      { label: "Y1", inflow: 280, outflow: 0 },
      { label: "Y2", inflow: 340, outflow: 0 },
      { label: "Y3", inflow: 410, outflow: 0 },
      { label: "Y4", inflow: 490, outflow: 0 }
    ]}
  />
  <ComplianceDisclaimer modelName="DCF-Base" dataAsOf="2026-12-24" source="模拟示例" />
</Stack>`,
    },
    {
      title: 'Interactive Portfolio Allocation',
      code: `<Stack gap="md">
  <PortfolioAllocator
    title="核心-卫星资产配置"
    totalAmount={500000}
    riskFreeRate={2.0}
    assets={[
      { id: "equity", name: "A股宽基", currentWeight: 50, targetWeight: 45, expectedReturn: 9.5, volatility: 18 },
      { id: "bond", name: "利率债", currentWeight: 35, targetWeight: 40, expectedReturn: 3.2, volatility: 3.5 },
      { id: "gold", name: "黄金ETF", currentWeight: 15, targetWeight: 15, expectedReturn: 5.0, volatility: 12 }
    ]}
    dataAsOf="2026-12-24"
    source="模拟示例"
  />
  <ComplianceDisclaimer dataAsOf="2026-12-24" source="模拟示例" />
</Stack>`,
    },
  ],
})

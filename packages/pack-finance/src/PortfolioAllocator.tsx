import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { VIZ_PALETTE, formatCny, formatPercent } from '@dsh-iui/viz'
import { normalizePortfolioWeights } from './utils.js'

const assetSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string().optional(),
  currentWeight: z.coerce.number().optional(),
  targetWeight: z.coerce.number(),
  expectedReturn: z.coerce.number().optional().default(0),
  volatility: z.coerce.number().optional().default(0),
})

type AssetItem = z.infer<typeof assetSchema>

interface PortfolioViewProps {
  title: string
  totalAmount?: number
  currency: string
  riskFreeRate: number
  avgCorrelation: number
  assets: AssetItem[]
  dataAsOf?: string
  source?: string
  onDraftOrder: (payload: {
    weights: Record<string, number>
    expectedReturn: number
    volatility: number
    sharpe: number
    totalAmount?: number
    dryRun: true
    disclaimerAccepted: true
    dataAsOf?: string
  }) => void
}

function PortfolioView({
  title,
  totalAmount,
  currency,
  riskFreeRate,
  avgCorrelation,
  assets,
  dataAsOf,
  source,
  onDraftOrder,
}: PortfolioViewProps) {
  const ids = useMemo(() => assets.map((a) => a.id), [assets])

  const [weights, setWeights] = useState<Record<string, number>>(() => {
    const raw: Record<string, number> = {}
    for (const a of assets) raw[a.id] = Math.max(0, a.targetWeight)
    return normalizePortfolioWeights(raw, ids, new Set())
  })
  const [locked, setLocked] = useState<Set<string>>(new Set())
  const [drafted, setDrafted] = useState(false)

  const stats = useMemo(() => {
    let expRet = 0
    let variance = 0
    for (let i = 0; i < assets.length; i++) {
      const a = assets[i]
      const wi = (weights[a.id] ?? 0) / 100
      expRet += wi * a.expectedReturn
      const vi = a.volatility
      variance += wi * wi * vi * vi
      for (let j = i + 1; j < assets.length; j++) {
        const b = assets[j]
        const wj = (weights[b.id] ?? 0) / 100
        variance += 2 * wi * wj * a.volatility * b.volatility * avgCorrelation
      }
    }
    const vol = Math.sqrt(Math.max(0, variance))
    const sharpe = vol > 0 ? (expRet - riskFreeRate) / vol : 0
    const sum = ids.reduce((acc, id) => acc + (weights[id] ?? 0), 0)
    return { expectedReturn: expRet, volatility: vol, sharpe, sum }
  }, [assets, weights, ids, avgCorrelation, riskFreeRate])

  const handleSliderChange = (id: string, val: number) => {
    setDrafted(false)
    setWeights((prev) => normalizePortfolioWeights(prev, ids, locked, id, val))
  }

  const toggleLock = (id: string) => {
    setLocked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleReset = () => {
    setDrafted(false)
    setLocked(new Set())
    const raw: Record<string, number> = {}
    for (const a of assets) raw[a.id] = Math.max(0, a.targetWeight)
    setWeights(normalizePortfolioWeights(raw, ids, new Set()))
  }

  const handleDraft = () => {
    const roundedWeights: Record<string, number> = {}
    for (const id of ids) roundedWeights[id] = Number((weights[id] ?? 0).toFixed(2))
    onDraftOrder({
      weights: roundedWeights,
      expectedReturn: Number(stats.expectedReturn.toFixed(2)),
      volatility: Number(stats.volatility.toFixed(2)),
      sharpe: Number(stats.sharpe.toFixed(2)),
      totalAmount,
      dryRun: true,
      disclaimerAccepted: true,
      dataAsOf,
    })
    setDrafted(true)
  }

  return (
    <div className="dsh-iui-fin-card">
      <div className="dsh-iui-fin-header">
        <div className="dsh-iui-fin-titles">
          <div className="dsh-iui-fin-title">{title}</div>
          <div className="dsh-iui-fin-subtitle">
            合计权重 <strong data-testid="portfolio-weight-sum">{formatPercent(stats.sum, 1)}</strong>
            {' · '}无风险利率 {formatPercent(riskFreeRate, 1)}
            {' · '}相关性假设 ρ={avgCorrelation.toFixed(2)}
          </div>
        </div>
        <div className="dsh-iui-fin-controls">
          <button type="button" className="dsh-iui-fin-pill-btn" onClick={handleReset}>
            重置目标
          </button>
          <button
            type="button"
            className="dsh-iui-fin-action-btn"
            onClick={handleDraft}
          >
            {drafted ? '已发起草稿审批' : '生成调仓草稿（需审批）'}
          </button>
        </div>
      </div>

      {/* Live risk-return KPI strip */}
      <div className="dsh-iui-fin-kpi-strip">
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">预期年化收益</span>
          <span className="dsh-iui-fin-kpi-value" data-testid="portfolio-return">
            {formatPercent(stats.expectedReturn, 2)}
          </span>
        </div>
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">组合年化波动率</span>
          <span className="dsh-iui-fin-kpi-value" data-testid="portfolio-vol">
            {formatPercent(stats.volatility, 2)}
          </span>
        </div>
        <div className="dsh-iui-fin-kpi-cell">
          <span className="dsh-iui-fin-kpi-label">夏普比率</span>
          <span className="dsh-iui-fin-kpi-value" data-testid="portfolio-sharpe">
            {stats.sharpe.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Stacked allocation bar */}
      <div className="dsh-iui-fin-alloc-bar" aria-hidden="true">
        {assets.map((asset, idx) => (
          <div
            key={asset.id}
            className="dsh-iui-fin-alloc-seg"
            style={{
              width: `${Math.max(0, weights[asset.id] ?? 0)}%`,
              backgroundColor: VIZ_PALETTE[idx % VIZ_PALETTE.length],
            }}
          />
        ))}
      </div>

      {/* Sliders */}
      <div className="dsh-iui-fin-alloc-list">
        {assets.map((asset, idx) => {
          const w = weights[asset.id] ?? 0
          const isLocked = locked.has(asset.id)
          const color = VIZ_PALETTE[idx % VIZ_PALETTE.length]
          const delta =
            asset.currentWeight !== undefined ? w - asset.currentWeight : undefined

          return (
            <div key={asset.id} className="dsh-iui-fin-alloc-row" data-testid={`alloc-row-${asset.id}`}>
              <div className="dsh-iui-fin-alloc-name">
                <span className="dsh-iui-fin-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
                <div style={{ minWidth: 0 }}>
                  <div>{asset.name}</div>
                  <div className="dsh-iui-fin-alloc-meta">
                    收益 {formatPercent(asset.expectedReturn, 1)} · 波动 {formatPercent(asset.volatility, 1)}
                    {delta !== undefined && Math.abs(delta) >= 0.1 && (
                      <> · 调仓 {formatPercent(delta, 1, { showSign: true })}</>
                    )}
                    {totalAmount !== undefined && totalAmount > 0 && (
                      <> · {formatCny((totalAmount * w) / 100, { symbol: currency === 'CNY' ? '¥' : `${currency} ` })}</>
                    )}
                  </div>
                </div>
              </div>

              <input
                type="range"
                className="dsh-iui-fin-slider"
                min={0}
                max={100}
                step={0.5}
                value={Number(w.toFixed(1))}
                disabled={isLocked}
                aria-label={`${asset.name} 权重`}
                data-testid={`alloc-slider-${asset.id}`}
                onChange={(e) => handleSliderChange(asset.id, Number(e.target.value))}
              />

              <span className="dsh-iui-fin-alloc-val" data-testid={`alloc-val-${asset.id}`}>
                {formatPercent(w, 1)}
              </span>

              <button
                type="button"
                className={`dsh-iui-fin-lock-btn${isLocked ? ' is-locked' : ''}`}
                aria-pressed={isLocked}
                aria-label={`${isLocked ? '解锁' : '锁定'} ${asset.name}`}
                data-testid={`alloc-lock-${asset.id}`}
                onClick={() => toggleLock(asset.id)}
              >
                {isLocked ? '已锁' : '锁定'}
              </button>
            </div>
          )
        })}
      </div>

      {(dataAsOf || source) && (
        <div className="dsh-iui-fin-footmeta">
          <span>仅生成待人工复核的草稿调仓单，不执行实盘交易</span>
          <span>
            {[dataAsOf ? `截至 ${dataAsOf}` : '', source ? `来源：${source}` : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      )}
    </div>
  )
}

export const PortfolioAllocator = defineComponent({
  name: 'PortfolioAllocator',
  category: 'domain',
  description:
    'Interactive portfolio weight allocator that auto-normalizes unlocked assets to 100%, supports per-asset weight locking, live expected return / volatility / Sharpe recomputation, and approval-gated rebalance order drafting.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional().default('资产配置调仓器'),
    totalAmount: z.coerce.number().optional(),
    currency: z.string().optional().default('CNY'),
    riskFreeRate: z.coerce.number().optional().default(2.0),
    avgCorrelation: z.coerce.number().min(-1).max(1).optional().default(0.2),
    assets: z.array(assetSchema).min(2),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
  }),
  render(props, ctx) {
    return (
      <PortfolioView
        title={props.title}
        totalAmount={props.totalAmount}
        currency={props.currency}
        riskFreeRate={props.riskFreeRate}
        avgCorrelation={props.avgCorrelation}
        assets={props.assets}
        dataAsOf={props.dataAsOf}
        source={props.source}
        onDraftOrder={(payload) => {
          ctx.emitAction('finance.draft_rebalance_order', payload, 'PortfolioAllocator')
        }}
      />
    )
  },
})

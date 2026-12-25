import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { VIZ_PALETTE } from '@dsh-iui/viz'
import { clamp, formatAmount, formatPct, type AmountUnit } from './utils.js'

const collateralTypeSchema = z
  .enum(['residential', 'commercial', 'industrial', 'land', 'equity', 'receivable', 'other'])
  .default('other')

const collateralItemSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  collateralType: collateralTypeSchema.optional(),
  location: z.string().optional(),
  area: z.string().optional(),
  seizureOrder: z.string().optional(),
  claimAmount: z.coerce.number().optional(),
  marketValue: z.coerce.number(),
  firstAuctionPrice: z.coerce.number().optional(),
  secondAuctionPrice: z.coerce.number().optional(),
  quickSalePrice: z.coerce.number().optional(),
  priorLiens: z.coerce.number().optional().default(0),
  defects: z.array(z.string()).optional(),
  valuationOrg: z.string().optional(),
  dataAsOf: z.string().optional(),
})

type CollateralItem = z.infer<typeof collateralItemSchema>

const TYPE_LABEL: Record<z.infer<typeof collateralTypeSchema>, string> = {
  residential: '住宅房产',
  commercial: '商业物业',
  industrial: '工业厂房',
  land: '土地使用权',
  equity: '股权质押',
  receivable: '应收账款',
  other: '其他押品',
}

const collateralValuationCardPropsSchema = z.object({
  title: z.string().optional(),
  unit: z.enum(['元', '万元']).optional().default('元'),
  items: z.array(collateralItemSchema).default([]),
  dataAsOf: z.string().optional(),
  source: z.string().optional(),
})

function CollateralValuationCardView({
  title,
  unit,
  items,
  dataAsOf,
  source,
  onRequestUpdate,
}: {
  title?: string
  unit: AmountUnit
  items: CollateralItem[]
  dataAsOf?: string
  source?: string
  onRequestUpdate: (item: CollateralItem, index: number) => void
}) {
  const [requestedIds, setRequestedIds] = useState<Set<string>>(() => new Set())

  const handleRequest = (item: CollateralItem, idx: number) => {
    const key = item.id ?? `${item.name}-${idx}`
    setRequestedIds((prev) => {
      const next = new Set(prev)
      next.add(key)
      return next
    })
    onRequestUpdate(item, idx)
  }

  return (
    <section className="dsh-iui-amc-card" aria-label={title ?? '抵质押物多口径估值卡'}>
      <div className="dsh-iui-amc-header">
        <div className="dsh-iui-amc-titles">
          <div className="dsh-iui-amc-title">{title ?? '抵质押物多口径估值对比'}</div>
          <div className="dsh-iui-amc-subtitle">
            市场评估 / 一拍起拍 / 二拍折价 / 快速变现四口径对照
            {dataAsOf ? ` · 截至 ${dataAsOf}` : ''}
            {source ? ` · 来源 ${source}` : ''}
          </div>
        </div>
        <span className="dsh-iui-badge dsh-iui-badge--neutral">共 {items.length} 项押品</span>
      </div>

      {items.length === 0 ? (
        <div className="dsh-iui-empty">暂无抵质押物估值数据</div>
      ) : (
        <div className="dsh-iui-amc-collateral-grid">
          {items.map((item, idx) => {
            const key = item.id ?? `${item.name}-${idx}`
            const market = Math.max(0, item.marketValue)
            const firstAuction = item.firstAuctionPrice ?? market * 0.7
            const secondAuction = item.secondAuctionPrice ?? firstAuction * 0.8
            const quickSale = item.quickSalePrice ?? market * 0.5
            const prior = Math.max(0, item.priorLiens ?? 0)
            const netQuick = Math.max(0, quickSale - prior)
            const maxVal = Math.max(1, market, firstAuction, secondAuction, quickSale)

            const ltvPct =
              item.claimAmount !== undefined && market > 0
                ? (item.claimAmount / market) * 100
                : null
            const coveragePct =
              item.claimAmount !== undefined && item.claimAmount > 0
                ? (netQuick / item.claimAmount) * 100
                : null

            const requested = requestedIds.has(key)

            const bars = [
              { label: '市场评估价', val: market, color: VIZ_PALETTE[0] },
              { label: '一拍起拍价', val: firstAuction, color: VIZ_PALETTE[4] },
              { label: '二拍折价', val: secondAuction, color: VIZ_PALETTE[2] },
              { label: '快速变现价', val: quickSale, color: VIZ_PALETTE[1] },
            ]

            return (
              <article key={key} className="dsh-iui-amc-collateral-item">
                <div className="dsh-iui-amc-collateral-head">
                  <div>
                    <div className="dsh-iui-amc-collateral-name">{item.name}</div>
                    <div className="dsh-iui-amc-cell-sub">
                      {[
                        TYPE_LABEL[item.collateralType ?? 'other'],
                        item.location,
                        item.area,
                        item.valuationOrg,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="dsh-iui-amc-btn-group">
                    {item.seizureOrder && (
                      <span
                        className={`dsh-iui-badge dsh-iui-badge--${
                          item.seizureOrder.includes('轮候') ? 'warning' : 'positive'
                        }`}
                      >
                        {item.seizureOrder}
                      </span>
                    )}
                    <button
                      type="button"
                      className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                      onClick={() => handleRequest(item, idx)}
                    >
                      {requested ? '已提交复评申请' : '申请复评'}
                    </button>
                  </div>
                </div>

                <div className="dsh-iui-amc-val-bars">
                  {bars.map((b) => (
                    <div key={b.label} className="dsh-iui-amc-val-row">
                      <span className="dsh-iui-amc-val-label">{b.label}</span>
                      <div className="dsh-iui-amc-val-track">
                        <span
                          className="dsh-iui-amc-val-fill"
                          style={{
                            width: `${clamp((b.val / maxVal) * 100, 0, 100)}%`,
                            backgroundColor: b.color,
                          }}
                        />
                      </div>
                      <strong className="dsh-iui-amc-val-num dsh-iui-amc-tabular">
                        {formatAmount(b.val, unit)}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="dsh-iui-amc-collateral-foot">
                  <div className="dsh-iui-amc-detail-kv">
                    {ltvPct !== null && (
                      <span>
                        抵押率(LTV)：<strong className="dsh-iui-amc-tabular">{formatPct(ltvPct, 1)}</strong>
                      </span>
                    )}
                    {coveragePct !== null && (
                      <span>
                        债权覆盖率：
                        <strong
                          className="dsh-iui-amc-tabular"
                          style={{
                            color:
                              coveragePct >= 100
                                ? 'var(--dsh-iui-positive)'
                                : coveragePct >= 70
                                  ? 'var(--dsh-iui-warning)'
                                  : 'var(--dsh-iui-danger)',
                          }}
                        >
                          {formatPct(coveragePct, 1)}
                        </strong>
                      </span>
                    )}
                    {prior > 0 && (
                      <span>
                        优先扣减：<strong className="dsh-iui-amc-tabular">{formatAmount(prior, unit)}</strong>
                      </span>
                    )}
                  </div>
                  {item.defects && item.defects.length > 0 && (
                    <div className="dsh-iui-amc-btn-group">
                      {item.defects.map((defect, dIdx) => (
                        <span key={dIdx} className="dsh-iui-badge dsh-iui-badge--danger">
                          {defect}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

export const CollateralValuationCard = defineComponent({
  name: 'CollateralValuationCard',
  category: 'domain',
  description:
    'Multi-basis collateral valuation card supporting multiple assets with type, location, seizure rank, LTV, visual bar comparison (market appraisal / 1st auction / 2nd auction / quick liquidation price), claim coverage %, defect tags, and approval-gated amc.request_valuation_update action.',
  acceptsChildren: false,
  props: collateralValuationCardPropsSchema,
  render(props, ctx) {
    return (
      <CollateralValuationCardView
        title={props.title}
        unit={props.unit ?? '元'}
        items={props.items}
        dataAsOf={props.dataAsOf}
        source={props.source}
        onRequestUpdate={(item, index) => {
          ctx.emitAction(
            'amc.request_valuation_update',
            {
              id: item.id ?? `collateral-${index}`,
              name: item.name,
              collateralType: item.collateralType ?? 'other',
              location: item.location,
              seizureOrder: item.seizureOrder,
              marketValue: item.marketValue,
              claimAmount: item.claimAmount,
              dataAsOf: item.dataAsOf ?? props.dataAsOf,
            },
            'CollateralValuationCard',
          )
        }}
      />
    )
  },
})

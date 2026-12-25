import { useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

const DEFAULT_TEXT =
  '本分析与模型输出仅作信息展示与投研参考，不构成任何证券买卖或资产配置建议。市场有风险，决策需独立核验并自担风险。'

interface DisclaimerViewProps {
  text: string
  dataAsOf?: string
  source?: string
  delayed?: boolean
  modelName?: string
  snapshotPayload?: Record<string, unknown>
  onSaveSnapshot: (payload: {
    modelName?: string
    dataAsOf?: string
    source?: string
    snapshot?: Record<string, unknown>
  }) => void
}

function DisclaimerView({
  text,
  dataAsOf,
  source,
  delayed,
  modelName,
  snapshotPayload,
  onSaveSnapshot,
}: DisclaimerViewProps) {
  const [saved, setSaved] = useState(false)

  const handleSave = () => {
    onSaveSnapshot({
      modelName,
      dataAsOf,
      source,
      snapshot: snapshotPayload,
    })
    setSaved(true)
  }

  return (
    <aside className="dsh-iui-fin-disclaimer" role="note" aria-label="金融合规免责声明">
      <div className="dsh-iui-fin-disclaimer-body">
        <div className="dsh-iui-fin-disclaimer-meta">
          <span className="dsh-iui-fin-badge dsh-iui-fin-badge--neutral">非投资建议</span>
          {dataAsOf && <span>数据截至：{dataAsOf}</span>}
          {source && <span>来源：{source}</span>}
          {delayed && <span className="dsh-iui-fin-badge dsh-iui-fin-badge--warning">延迟行情</span>}
        </div>
        <div>{text}</div>
      </div>

      <button
        type="button"
        className="dsh-iui-fin-action-btn dsh-iui-fin-action-btn--quiet"
        onClick={handleSave}
      >
        {saved ? '已请求保存快照' : '保存模型快照'}
      </button>
    </aside>
  )
}

export const ComplianceDisclaimer = defineComponent({
  name: 'ComplianceDisclaimer',
  category: 'domain',
  description:
    'Restrained Editorial Calm financial compliance disclaimer footer showing dataAsOf, source lineage, non-investment-advice notice, and approval-gated "Save model snapshot" button.',
  acceptsChildren: false,
  props: z.object({
    text: z.string().optional().default(DEFAULT_TEXT),
    dataAsOf: z.string().optional(),
    source: z.string().optional(),
    delayed: z.boolean().optional().default(false),
    modelName: z.string().optional(),
    snapshotPayload: z.record(z.unknown()).optional(),
  }),
  render(props, ctx) {
    return (
      <DisclaimerView
        text={props.text}
        dataAsOf={props.dataAsOf}
        source={props.source}
        delayed={props.delayed}
        modelName={props.modelName}
        snapshotPayload={props.snapshotPayload}
        onSaveSnapshot={(payload) => {
          ctx.emitAction('finance.save_model_snapshot', payload, 'ComplianceDisclaimer')
        }}
      />
    )
  },
})

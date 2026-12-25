/**
 * Native Settings UI for `@jonge/dsh-intelligent-ui`, mounted in the
 * DeepSeek Harness Plugin Manager slot `plugins.bundle.config`.
 *
 * Reads and persists live volatile Host settings via `ctx.configForms.get('intelligent-ui')`.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DEFAULT_CONFIG, type IntelligentUiConfigSnapshot } from '../shared.js'

export type ConfigFormPathOp =
  | { op: 'set'; path: readonly string[]; value: unknown }
  | { op: 'unset'; path: readonly string[] }

export interface ConfigFormSnapshotLike<T> {
  status: 'loading' | 'ready' | 'unavailable'
  value?: T
  writable: boolean
}

export interface ConfigFormLike<T> {
  getSnapshot(): ConfigFormSnapshotLike<T>
  subscribe(listener: () => void): () => void
  set(field: string, value: unknown): Promise<boolean>
  mutate(ops: readonly ConfigFormPathOp[]): Promise<boolean>
}

export interface PluginSettingsProps {
  form?: ConfigFormLike<IntelligentUiConfigSnapshot>
  subscribeForm?: (listener: () => void) => () => void
  getFormVersion?: () => number
}

const UNAVAILABLE_SNAP: ConfigFormSnapshotLike<IntelligentUiConfigSnapshot> = {
  status: 'unavailable',
  value: undefined,
  writable: false,
}

const noopSubscribe = () => () => {}
const zeroVersion = () => 0

interface SettingRowSpec {
  key: string
  title: string
  description: string
  checked: boolean
  dimWhenDisabled?: boolean
  onToggle: (next: boolean) => Promise<boolean>
}

export function PluginSettings({ form, subscribeForm, getFormVersion }: PluginSettingsProps) {
  // Re-render when the client lazily attaches `configForm` after initial mount.
  useSyncExternalStore(subscribeForm ?? noopSubscribe, getFormVersion ?? zeroVersion, getFormVersion ?? zeroVersion)

  const snap = useSyncExternalStore(
    form ? (listener) => form.subscribe(listener) : noopSubscribe,
    () => (form ? form.getSnapshot() : UNAVAILABLE_SNAP),
    () => (form ? form.getSnapshot() : UNAVAILABLE_SNAP),
  )

  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const showNotice = (text: string, tone: 'ok' | 'error', autoClearMs?: number) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setStatusNotice({ text, tone })
    if (autoClearMs) {
      timerRef.current = setTimeout(() => {
        setStatusNotice(null)
        timerRef.current = null
      }, autoClearMs)
    }
  }

  if (!form || snap.status === 'unavailable') {
    return (
      <div className="dsh-iui-root dsh-iui-settings">
        <div className="dsh-iui-settings-head">
          <h3 className="dsh-iui-settings-title">智能 UI 配置</h3>
        </div>
        <p className="dsh-iui-settings-empty">暂未连接到插件配置服务，请确认插件已启用。</p>
      </div>
    )
  }

  const raw = snap.value
  const current: IntelligentUiConfigSnapshot = {
    enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : DEFAULT_CONFIG.enabled,
    promptMode: raw?.promptMode === 'full' ? 'full' : DEFAULT_CONFIG.promptMode,
    showSourceToggle:
      typeof raw?.showSourceToggle === 'boolean' ? raw.showSourceToggle : DEFAULT_CONFIG.showSourceToggle,
    packs: {
      general: typeof raw?.packs?.general === 'boolean' ? raw.packs.general : DEFAULT_CONFIG.packs.general,
      bi: typeof raw?.packs?.bi === 'boolean' ? raw.packs.bi : DEFAULT_CONFIG.packs.bi,
      devops: typeof raw?.packs?.devops === 'boolean' ? raw.packs.devops : DEFAULT_CONFIG.packs.devops,
      finance: typeof raw?.packs?.finance === 'boolean' ? raw.packs.finance : DEFAULT_CONFIG.packs.finance,
      product: typeof raw?.packs?.product === 'boolean' ? raw.packs.product : DEFAULT_CONFIG.packs.product,
      amc: typeof raw?.packs?.amc === 'boolean' ? raw.packs.amc : DEFAULT_CONFIG.packs.amc,
      ...(raw?.packs ?? {}),
    },
  }

  const isDisabled = snap.status === 'loading' || !snap.writable || savingKey !== null

  const runUpdate = async (rowKey: string, task: () => Promise<boolean>) => {
    setSavingKey(rowKey)
    setStatusNotice(null)
    try {
      const ok = await task()
      if (ok) {
        showNotice('已保存', 'ok', 1800)
      } else {
        showNotice('保存失败，请重试', 'error')
      }
    } catch {
      showNotice('保存失败，请重试', 'error')
    } finally {
      setSavingKey(null)
    }
  }

  const rows: SettingRowSpec[] = [
    {
      key: 'enabled',
      title: '启用智能 UI',
      description: '开启后渲染对话中的 dsh-ui / iui 交互组件并注入系统提示词',
      checked: current.enabled,
      onToggle: (next) => form.set('enabled', next),
    },
    {
      key: 'promptMode',
      title: '渐进式按需披露 (Progressive)',
      description: '常驻通用包，按对话意图、工具嗅探或按需工具动态唤醒 BI / DevOps / Finance / Product / AMC 完整 Schema，大幅节省 System Prompt Token',
      checked: current.promptMode === 'progressive',
      dimWhenDisabled: true,
      onToggle: (next) => form.set('promptMode', next ? 'progressive' : 'full'),
    },
    {
      key: 'packs.general',
      title: '通用对话组件包 (general)',
      description: '时间线、步骤条、对比、表单滑块、Quiz、受控沙盒 HTML 等 31 个通用原语',
      checked: current.packs.general,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'general'], value: next }]),
    },
    {
      key: 'packs.bi',
      title: 'BI 数据分析组件包 (bi)',
      description: 'KPI 网格、双轴/散点图表、指标树、透视表、留存队列、子弹图、桑基图、归因卡片、SQL 下钻等 14 个原语（关闭后零 Token 开销）',
      checked: current.packs.bi,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'bi'], value: next }]),
    },
    {
      key: 'packs.devops',
      title: 'DevTools & Ops 研发运维组件包 (devops)',
      description: '服务拓扑、链路瀑布、API 调试器、日志诊断、文件树、Schema ERD、SLO、监控时序与审批制 Runbook 等 9 个原语（关闭后零 Token 开销）',
      checked: current.packs.devops,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'devops'], value: next }]),
    },
    {
      key: 'packs.finance',
      title: '金融投研与估值组件包 (finance)',
      description: 'K 线图、DCF 敏感性矩阵、财务三表、资产配置调仓、估值分位带、现金流 IRR/NPV、风险收益有效前沿、宏观日历与合规模板等 9 个原语（关闭后零 Token 开销）',
      checked: current.packs.finance,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'finance'], value: next }]),
    },
    {
      key: 'packs.product',
      title: '产品规划与交付组件包 (product)',
      description: '甘特图、加权决策矩阵、RICE 四象限、WIP 看板、OKR 树、用户旅程、发布门禁与 RACI 权责矩阵等 8 个原语（关闭后零 Token 开销）',
      checked: current.packs.product,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'product'], value: next }]),
    },
    {
      key: 'packs.amc',
      title: 'AMC 不良资产处置组件包 (amc)',
      description: '投决摘要、债权担保穿透、双模式资产包 IRR 试算、清收瀑布、司法时效、债务重组对比、抵质押估值、清收矩阵与风险预警等 9 个原语（关闭后零 Token 开销）',
      checked: current.packs.amc,
      dimWhenDisabled: true,
      onToggle: (next) => form.mutate([{ op: 'set', path: ['packs', 'amc'], value: next }]),
    },
    {
      key: 'showSourceToggle',
      title: '显示「源码」调试按钮',
      description: '在组件右上角悬浮工具栏显示「源码」切换按钮，独立于全局代码工作视图',
      checked: current.showSourceToggle,
      dimWhenDisabled: true,
      onToggle: (next) => form.set('showSourceToggle', next),
    },
  ]

  let badgeText: string | null = null
  let badgeClass = 'dsh-iui-settings-badge'
  if (savingKey !== null) {
    badgeText = '保存中…'
  } else if (statusNotice) {
    badgeText = statusNotice.text
    badgeClass += statusNotice.tone === 'ok' ? ' dsh-iui-settings-badge--ok' : ' dsh-iui-settings-badge--error'
  } else if (snap.status === 'ready' && !snap.writable) {
    badgeText = '只读模式'
    badgeClass += ' dsh-iui-settings-badge--muted'
  }

  return (
    <div className="dsh-iui-root dsh-iui-settings">
      <div className="dsh-iui-settings-head">
        <h3 className="dsh-iui-settings-title">智能 UI 配置</h3>
        {badgeText ? (
          <span className={badgeClass} role="status" aria-live="polite">
            {badgeText}
          </span>
        ) : null}
      </div>

      <div className="dsh-iui-settings-list">
        {rows.map((row) => (
          <div
            key={row.key}
            className="dsh-iui-settings-row"
            data-dimmed={row.dimWhenDisabled && !current.enabled ? 'true' : undefined}
          >
            <div className="dsh-iui-settings-meta">
              <div className="dsh-iui-settings-label">{row.title}</div>
              <div className="dsh-iui-settings-desc">{row.description}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={row.checked}
              aria-label={row.title}
              disabled={isDisabled}
              className="dsh-iui-settings-switch"
              onClick={() => {
                void runUpdate(row.key, () => row.onToggle(!row.checked))
              }}
            >
              <span className="dsh-iui-settings-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

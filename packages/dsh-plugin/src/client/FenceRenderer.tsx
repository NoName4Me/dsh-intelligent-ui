import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import {
  extractReadableMarkdown,
  extractReferencedDatasetIds,
  IntelligentUiRenderer,
  type PackRegistry,
  type StateController,
  type UiActionEvent,
} from '@dsh-iui/core'

export interface ActionFeedback {
  message: string
  tone?: 'ok' | 'warn'
}

export interface IntelligentUiFenceProps {
  lang: string
  code: string
  streaming: boolean
  children?: ReactNode
  registry: PackRegistry
  enabled: boolean
  /** Only true in developer mode or when explicitly configured. */
  showSourceToggle: boolean
  onAction?: (event: UiActionEvent) => ActionFeedback | void | Promise<ActionFeedback | void>
  /** Optional pre-supplied datasets accessible via `dataset("<id>")`. */
  datasets?: Record<string, unknown[]>
  /** Optional lazy resolver invoked when `code` references `dataset("<id>")`. */
  resolveDataset?: (id: string) => Promise<unknown[] | undefined>
  /** Optional hook for deterministic clipboard testing. */
  onCopyText?: (text: string) => void
}

function IconFullscreen() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
    </svg>
  )
}

function IconExitFullscreen() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4" />
    </svg>
  )
}

function IconCopy() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="5" width="9" height="9" rx="1.8" />
      <path d="M11 5V3.8A1.8 1.8 0 0 0 9.2 2H3.8A1.8 1.8 0 0 0 2 3.8v5.4A1.8 1.8 0 0 0 3.8 11H5" />
    </svg>
  )
}

function IconCheck() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" />
    </svg>
  )
}

function IconReset() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7L2.5 6" />
      <path d="M2.5 2.5V6H6" />
    </svg>
  )
}

function IconCode() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" />
    </svg>
  )
}

/**
 * Plan B Editorial Calm fence wrapper for `dsh-ui` / `iui` Markdown blocks:
 * - Zero outer border and zero permanent header bar.
 * - Hover pill exposes ONLY user-facing actions:
 *   1. Conditional Reset (appears only after user mutates interactive state)
 *   2. Copy readable Markdown (reflects live slider/filter/checklist state, NOT raw JSX)
 *   3. True Fullscreen (100vw × 100dvh Portal into document.body with synced state)
 *   4. Source toggle (HIDDEN by default; visible only in dsh Developer Tools mode or explicit override)
 */
export function IntelligentUiFence({
  code,
  streaming,
  children,
  registry,
  enabled,
  showSourceToggle,
  onAction,
  datasets,
  resolveDataset,
  onCopyText,
}: IntelligentUiFenceProps): ReactNode {
  const inlineBodyRef = useRef<HTMLDivElement | null>(null)
  const fullscreenBodyRef = useRef<HTMLDivElement | null>(null)

  const [view, setView] = useState<'preview' | 'source'>('preview')
  const [fullscreen, setFullscreen] = useState(false)
  const [toast, setToast] = useState<ActionFeedback | null>(null)
  const [copied, setCopied] = useState(false)
  const [sharedState, setSharedState] = useState<Record<string, unknown>>({})
  const [resetToken, setResetToken] = useState(0)
  const [isDirty, setIsDirty] = useState(false)
  const [fetchedDatasets, setFetchedDatasets] = useState<Record<string, unknown[]>>({})

  const referencedDatasetIds = useMemo(() => extractReferencedDatasetIds(code), [code])

  useEffect(() => {
    if (!resolveDataset || referencedDatasetIds.length === 0) return
    let cancelled = false
    const missing = referencedDatasetIds.filter(
      (id) =>
        !(datasets && Object.prototype.hasOwnProperty.call(datasets, id)) &&
        !Object.prototype.hasOwnProperty.call(fetchedDatasets, id),
    )
    if (missing.length === 0) return
    void Promise.all(
      missing.map(async (id) => {
        try {
          const rows = await resolveDataset(id)
          return rows ? ([id, rows] as const) : null
        } catch {
          return null
        }
      }),
    ).then((results) => {
      if (cancelled) return
      const entries = results.filter((item): item is readonly [string, unknown[]] => item !== null)
      if (entries.length === 0) return
      setFetchedDatasets((prev) => {
        const next = { ...prev }
        for (const [id, rows] of entries) next[id] = rows
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [datasets, fetchedDatasets, referencedDatasetIds, resolveDataset])

  const mergedDatasets = useMemo(() => {
    if (Object.keys(fetchedDatasets).length === 0 && !datasets) return undefined
    return { ...fetchedDatasets, ...(datasets ?? {}) }
  }, [datasets, fetchedDatasets])

  const stateController = useMemo<StateController>(
    () => ({ state: sharedState, setState: setSharedState, resetToken }),
    [resetToken, sharedState],
  )

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  // Lock page scroll and listen for Escape while fullscreen overlay is active.
  useEffect(() => {
    if (!fullscreen || typeof document === 'undefined') return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [fullscreen])

  const handleAction = useCallback(
    async (event: UiActionEvent) => {
      if (onAction) {
        const result = await onAction(event)
        if (result) {
          setToast(result)
          return
        }
      }
      if (event.name === 'bi.drilldown') {
        const payload = event.payload as { title?: string } | undefined
        setToast({ message: `已触发下钻：${payload?.title ?? 'SQL 查询'}`, tone: 'ok' })
      } else if (event.name === 'bi.export_csv') {
        const payload = event.payload as { rowCount?: number } | undefined
        setToast({ message: `已导出 CSV（${payload?.rowCount ?? 0} 行）`, tone: 'ok' })
      } else if (event.name === 'devops.inspect_service') {
        const payload = event.payload as { label?: string; id?: string } | undefined
        setToast({ message: `已选择排查服务：${payload?.label ?? payload?.id ?? '服务'}`, tone: 'ok' })
      } else if (event.name === 'devops.inspect_file') {
        const payload = event.payload as { name?: string; path?: string } | undefined
        setToast({ message: `已选择审查文件：${payload?.name ?? payload?.path ?? '文件'}`, tone: 'ok' })
      } else if (event.name === 'devops.analyze_log') {
        const payload = event.payload as { matchedCount?: number } | undefined
        setToast({ message: `已触发日志诊断（${payload?.matchedCount ?? 0} 条）`, tone: 'ok' })
      } else if (event.name === 'devops.run_step') {
        const payload = event.payload as { stepTitle?: string } | undefined
        setToast({ message: `等待审批执行：${payload?.stepTitle ?? 'Runbook 步骤'}`, tone: 'warn' })
      } else if (event.name === 'finance.drilldown_ticker') {
        const payload = event.payload as { label?: string; ticker?: string } | undefined
        setToast({ message: `已选择下钻标的：${payload?.label ?? payload?.ticker ?? '标的'}`, tone: 'ok' })
      } else if (event.name === 'finance.save_model_snapshot') {
        const payload = event.payload as { modelName?: string } | undefined
        setToast({ message: `等待审批保存快照：${payload?.modelName ?? '估值模型'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'finance.draft_rebalance_order') {
        const payload = event.payload as { title?: string } | undefined
        setToast({ message: `等待审批调仓草案：${payload?.title ?? '资产配置'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'product.export_prd_section') {
        const payload = event.payload as { title?: string } | undefined
        setToast({ message: `已导出 PRD 章节：${payload?.title ?? '决策矩阵'}`, tone: 'ok' })
      } else if (event.name === 'product.create_issue') {
        const payload = event.payload as { title?: string; opportunity?: string } | undefined
        setToast({ message: `等待审批创建 Issue：${payload?.title ?? payload?.opportunity ?? '需求项'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'product.update_status') {
        const payload = event.payload as { cardTitle?: string; toColumnId?: string } | undefined
        setToast({ message: `等待审批变更状态：${payload?.cardTitle ?? '任务'} → ${payload?.toColumnId ?? ''}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'product.sync_roadmap') {
        const payload = event.payload as { release?: string; taskLabel?: string; title?: string } | undefined
        setToast({ message: `等待审批同步路线图：${payload?.release ?? payload?.taskLabel ?? payload?.title ?? '路线图'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'amc.inspect_asset') {
        const payload = event.payload as { label?: string; id?: string } | undefined
        setToast({ message: `已选择穿透排查资产：${payload?.label ?? payload?.id ?? '资产'}`, tone: 'ok' })
      } else if (event.name === 'amc.escalate_risk') {
        const payload = event.payload as { title?: string; stageLabel?: string } | undefined
        setToast({ message: `等待审批升级风险：${payload?.title ?? payload?.stageLabel ?? '风险事项'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'amc.export_ic_memo') {
        const payload = event.payload as { title?: string; scenarioName?: string } | undefined
        setToast({ message: `等待审批导出投决备忘录：${payload?.title ?? payload?.scenarioName ?? '投决草案'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'amc.request_valuation_update') {
        const payload = event.payload as { name?: string } | undefined
        setToast({ message: `等待审批重估申请：${payload?.name ?? '抵押物'}（未自动执行）`, tone: 'warn' })
      } else if (event.name === 'dsh.followup') {
        setToast({ message: '已提交追问', tone: 'ok' })
      } else {
        setToast({ message: `Action: ${event.name}`, tone: 'ok' })
      }
    },
    [onAction],
  )

  const handleCopyReadable = useCallback(() => {
    const activeEl = fullscreen ? fullscreenBodyRef.current : inlineBodyRef.current
    const text = view === 'source' ? code : extractReadableMarkdown(activeEl) || code
    onCopyText?.(text)
    try {
      void navigator.clipboard?.writeText(text)
    } catch {
      // Clipboard may be unavailable in jsdom.
    }
    setCopied(true)
    setToast({ message: view === 'source' ? '已复制源码' : '已复制可读内容', tone: 'ok' })
    setTimeout(() => setCopied(false), 1500)
  }, [code, fullscreen, onCopyText, view])

  const handleReset = useCallback(() => {
    setResetToken((t) => t + 1)
    setToast({ message: '已恢复默认参数', tone: 'ok' })
  }, [])

  // Graceful fallback to native dsh code block when Intelligent UI is switched off.
  if (!enabled) {
    return children ?? <pre>{code}</pre>
  }

  // Developer-only source view with clean static header (zero overlap).
  if (view === 'source') {
    return (
      <div className="dsh-iui-root dsh-iui-fence">
        <div className="dsh-iui-fence-source">
          <div className="dsh-iui-fence-source-bar">
            <span className="dsh-iui-fence-source-label">dsh-ui 源码</span>
            <div className="dsh-iui-fence-source-actions">
              <button
                type="button"
                className="dsh-iui-fence-btn dsh-iui-fence-btn--active"
                onClick={() => setView('preview')}
              >
                返回预览
              </button>
              <button type="button" className="dsh-iui-fence-btn" onClick={handleCopyReadable}>
                {copied ? '已复制' : '复制源码'}
              </button>
            </div>
          </div>
          <pre className="dsh-iui-sql-pre"><code>{code}</code></pre>
        </div>
      </div>
    )
  }

  const pinned = streaming || toast !== null

  const fullscreenOverlay =
    fullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="dsh-iui-root dsh-iui-fullscreen-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="全屏查看"
          >
            <div className="dsh-iui-fullscreen-bar">
              <div className="dsh-iui-fullscreen-title">
                <span>全屏交互视图</span>
                {toast && (
                  <span
                    className={toast.tone === 'warn' ? 'dsh-iui-fence-toast dsh-iui-fence-toast--warn' : 'dsh-iui-fence-toast'}
                    role="status"
                  >
                    {toast.message}
                  </span>
                )}
              </div>
              <div className="dsh-iui-fullscreen-actions">
                {isDirty && (
                  <button
                    type="button"
                    className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
                    onClick={handleReset}
                  >
                    <IconReset /> 重置
                  </button>
                )}
                <button
                  type="button"
                  className="dsh-iui-btn dsh-iui-btn--sm"
                  onClick={handleCopyReadable}
                >
                  {copied ? <IconCheck /> : <IconCopy />} {copied ? '已复制' : '复制内容'}
                </button>
                <button
                  type="button"
                  className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--primary"
                  onClick={() => setFullscreen(false)}
                >
                  <IconExitFullscreen /> 退出全屏
                </button>
              </div>
            </div>
            <div className="dsh-iui-fullscreen-scroll">
              <div className="dsh-iui-fullscreen-content" ref={fullscreenBodyRef}>
                <IntelligentUiRenderer
                  code={code}
                  streaming={streaming}
                  registry={registry}
                  datasets={mergedDatasets}
                  showStreamingHint={false}
                  stateController={stateController}
                  onDirtyChange={setIsDirty}
                  onAction={(evt) => {
                    void handleAction(evt)
                  }}
                />
              </div>
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <div className={pinned ? 'dsh-iui-root dsh-iui-fence dsh-iui-fence--pinned' : 'dsh-iui-root dsh-iui-fence'}>
      <div className="dsh-iui-fence-chrome" aria-label="视图操作">
        {streaming && (
          <span className="dsh-iui-streaming-node" style={{ padding: '2px 8px', fontSize: 11 }}>
            <span className="dsh-iui-pulse-dot" /> 生成中
          </span>
        )}
        {toast && (
          <span
            className={toast.tone === 'warn' ? 'dsh-iui-fence-toast dsh-iui-fence-toast--warn' : 'dsh-iui-fence-toast'}
            role="status"
          >
            {toast.message}
          </span>
        )}
        {isDirty && (
          <button
            type="button"
            className="dsh-iui-icon-btn"
            aria-label="重置"
            title="重置为初始参数"
            onClick={handleReset}
          >
            <IconReset />
          </button>
        )}
        <button
          type="button"
          className="dsh-iui-icon-btn"
          aria-label="复制内容"
          title="复制当前可读内容（Markdown）"
          onClick={handleCopyReadable}
        >
          {copied ? <IconCheck /> : <IconCopy />}
        </button>
        <button
          type="button"
          className="dsh-iui-icon-btn"
          aria-label="全屏查看"
          title="全屏查看"
          onClick={() => setFullscreen(true)}
        >
          <IconFullscreen />
        </button>
        {showSourceToggle && (
          <button
            type="button"
            className="dsh-iui-icon-btn"
            aria-label="源码"
            title="查看 dsh-ui 源码（开发者模式）"
            onClick={() => setView('source')}
          >
            <IconCode />
          </button>
        )}
      </div>

      <div className="dsh-iui-fence-body" ref={inlineBodyRef}>
        <IntelligentUiRenderer
          code={code}
          streaming={streaming}
          registry={registry}
          datasets={mergedDatasets}
          showStreamingHint={false}
          stateController={stateController}
          onDirtyChange={setIsDirty}
          onAction={(evt) => {
            void handleAction(evt)
          }}
        />
      </div>

      {fullscreenOverlay}
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  compileSystemPrompt,
  IntelligentUiRenderer,
  PackRegistry,
  parseIntelligentUi,
  type UiActionEvent,
} from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { SCENARIOS } from './scenarios'

type RightTab = 'preview' | 'prompt' | 'source'

export function App() {
  const registry = useMemo(() => {
    const r = new PackRegistry()
    r.registerPack(generalPack, true)
    r.registerPack(biPack, true)
    return r
  }, [])

  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id)
  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]

  const [rawCode, setRawCode] = useState(scenario.code)
  const [packFlags, setPackFlags] = useState<Record<string, boolean>>({
    general: true,
    bi: true,
  })
  const [dark, setDark] = useState(false)
  const [tab, setTab] = useState<RightTab>('preview')
  const [actions, setActions] = useState<UiActionEvent[]>([])

  // Streaming simulator state
  const [streaming, setStreaming] = useState(false)
  const [streamPos, setStreamPos] = useState(scenario.code.length)
  const [chunkSize, setChunkSize] = useState(18)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])

  useEffect(() => {
    registry.setPackEnabled('general', packFlags.general)
    registry.setPackEnabled('bi', packFlags.bi)
  }, [packFlags, registry])

  useEffect(() => {
    if (!streaming) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
      }
      return
    }
    timerRef.current = window.setInterval(() => {
      setStreamPos((prev) => {
        const next = prev + chunkSize
        if (next >= rawCode.length) {
          setStreaming(false)
          return rawCode.length
        }
        return next
      })
    }, 35)
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current)
    }
  }, [chunkSize, rawCode.length, streaming])

  const selectScenario = (id: string) => {
    const found = SCENARIOS.find((s) => s.id === id)
    if (!found) return
    setStreaming(false)
    setScenarioId(id)
    setRawCode(found.code)
    setStreamPos(found.code.length)
  }

  const startStream = () => {
    setStreamPos(0)
    setStreaming(true)
  }

  const visibleCode = streaming || streamPos < rawCode.length ? rawCode.slice(0, streamPos) : rawCode

  const compiledPrompt = useMemo(
    () =>
      compileSystemPrompt(registry, {
        fenceTag: 'dsh-ui',
        includeExamples: true,
        includeDisabledSummaries: false,
      }),
    // Recompute whenever pack toggles change.
    [packFlags, registry],
  )

  const parsedDoc = useMemo(() => parseIntelligentUi(visibleCode), [visibleCode])

  return (
    <div className="pg-shell">
      <header className="pg-header">
        <div className="pg-brand">
          <span className="pg-logo">◈</span>
          <div>
            <h1>DSH Intelligent UI Playground</h1>
            <p>流式 JSX + 安全 AST 求值 + 可插拔 Domain Pack（General / BI）</p>
          </div>
        </div>
        <div className="pg-header-actions">
          <span className="pg-stat">
            Prompt: <strong>{compiledPrompt.charCount}</strong> chars · ~<strong>{compiledPrompt.estimatedTokens}</strong> tokens
          </span>
          <button type="button" className="pg-btn" onClick={() => setDark((d) => !d)}>
            {dark ? '☀️ 浅色' : '🌙 深色'}
          </button>
        </div>
      </header>

      <div className="pg-layout">
        <aside className="pg-sidebar">
          <section className="pg-panel">
            <h3>领域包开关 (Domain Packs)</h3>
            <p className="pg-muted">关闭 BI 包后：Prompt 自动归零对应 token，画布中的 BI 组件平滑降级。</p>
            <label className="pg-switch-row">
              <input
                type="checkbox"
                checked={packFlags.general}
                onChange={(e) => setPackFlags((prev) => ({ ...prev, general: e.target.checked }))}
              />
              <span>
                <strong>pack-general</strong>
                <small>通用对话原语 (31 个组件)</small>
              </span>
            </label>
            <label className="pg-switch-row">
              <input
                type="checkbox"
                checked={packFlags.bi}
                onChange={(e) => setPackFlags((prev) => ({ ...prev, bi: e.target.checked }))}
              />
              <span>
                <strong>pack-bi</strong>
                <small>BI 数据分析包 (8 个组件)</small>
              </span>
            </label>
          </section>

          <section className="pg-panel">
            <h3>预设场景</h3>
            <div className="pg-scenario-list">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  className={sc.id === scenarioId ? 'pg-scenario-item pg-scenario-item--active' : 'pg-scenario-item'}
                  onClick={() => selectScenario(sc.id)}
                >
                  <div className="pg-scenario-top">
                    <span>{sc.title}</span>
                    <code>{sc.badge}</code>
                  </div>
                  <small>{sc.description}</small>
                </button>
              ))}
            </div>
          </section>

          <section className="pg-panel">
            <h3>流式模拟器</h3>
            <div className="pg-stream-controls">
              <button type="button" className="pg-btn pg-btn--primary" onClick={startStream}>
                ▶ 从头流式播放
              </button>
              <button type="button" className="pg-btn" onClick={() => setStreaming((s) => !s)}>
                {streaming ? '⏸ 暂停' : '继续'}
              </button>
              <button
                type="button"
                className="pg-btn"
                onClick={() => {
                  setStreaming(false)
                  setStreamPos(rawCode.length)
                }}
              >
                完整
              </button>
            </div>
            <label className="pg-range-label">
              <span>进度: {streamPos} / {rawCode.length} 字符</span>
              <input
                type="range"
                min={0}
                max={rawCode.length}
                value={streamPos}
                onChange={(e) => {
                  setStreaming(false)
                  setStreamPos(Number(e.target.value))
                }}
              />
            </label>
            <label className="pg-range-label">
              <span>速度: {chunkSize} 字符/帧</span>
              <input
                type="range"
                min={4}
                max={60}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value))}
              />
            </label>
          </section>

          <section className="pg-panel">
            <h3>Host Action 日志 ({actions.length})</h3>
            {actions.length === 0 ? (
              <p className="pg-muted">点击“下钻分析”或“Export CSV”查看事件桥接。</p>
            ) : (
              <div className="pg-action-log">
                {actions.slice(0, 6).map((act, i) => (
                  <div key={i} className="pg-action-entry">
                    <code>{act.name}</code>
                    <small>{JSON.stringify(act.payload)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        <main className="pg-main">
          <div className="pg-tabs">
            <button
              type="button"
              className={tab === 'preview' ? 'pg-tab pg-tab--active' : 'pg-tab'}
              onClick={() => setTab('preview')}
            >
              实时渲染预览
            </button>
            <button
              type="button"
              className={tab === 'prompt' ? 'pg-tab pg-tab--active' : 'pg-tab'}
              onClick={() => setTab('prompt')}
            >
              动态 System Prompt ({compiledPrompt.componentCount} 组件)
            </button>
            <button
              type="button"
              className={tab === 'source' ? 'pg-tab pg-tab--active' : 'pg-tab'}
              onClick={() => setTab('source')}
            >
              源码编辑器 & AST 诊断
            </button>
          </div>

          {tab === 'preview' && (
            <div className="pg-preview-card">
              <IntelligentUiRenderer
                key={scenarioId}
                code={visibleCode}
                streaming={streaming || streamPos < rawCode.length}
                registry={registry}
                onAction={(evt) => setActions((prev) => [evt, ...prev])}
              />
            </div>
          )}

          {tab === 'prompt' && (
            <div className="pg-code-panel">
              <div className="pg-code-meta">
                <span>启用包: {compiledPrompt.enabledPackIds.join(', ') || '（全部关闭）'}</span>
                <span>{compiledPrompt.charCount} 字符 · 估算 {compiledPrompt.estimatedTokens} tokens</span>
              </div>
              <pre>{compiledPrompt.text || '// 当前没有启用的 UI Domain Pack，向 DeepSeek 注入 0 tokens。'}</pre>
            </div>
          )}

          {tab === 'source' && (
            <div className="pg-editor-grid">
              <textarea
                className="pg-textarea"
                value={rawCode}
                onChange={(e) => {
                  setRawCode(e.target.value)
                  setStreamPos(e.target.value.length)
                }}
                spellCheck={false}
              />
              <div className="pg-ast-panel">
                <h4>解析诊断 ({parsedDoc.diagnostics.length})</h4>
                {parsedDoc.incompleteTail && <div className="pg-pill-warn">检测到流式未闭合尾部（已自动容错）</div>}
                <ul>
                  {parsedDoc.diagnostics.map((d, i) => (
                    <li key={i}>
                      <code>[{d.level}]</code> @{d.offset}: {d.message}
                    </li>
                  ))}
                  {parsedDoc.diagnostics.length === 0 && <li className="pg-muted">零解析警告</li>}
                </ul>
                <h4>State 声明 ({parsedDoc.stateDecls.length})</h4>
                <pre>{JSON.stringify(parsedDoc.stateDecls, null, 2)}</pre>
                <h4>AST 根节点 ({parsedDoc.root.length})</h4>
                <pre>{JSON.stringify(parsedDoc.root, null, 2)}</pre>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

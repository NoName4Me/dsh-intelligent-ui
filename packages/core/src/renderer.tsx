import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { PackRegistry, UiActionHandler } from './catalog.js'
import {
  exposeSafeFn,
  safeAstRuntime,
  unwrapEvalValue,
  type EvalScope,
  type RuntimeEngine,
} from './evaluator.js'
import { parseIntelligentUi, type ElementNode, type ParsedDocument, type UiNode } from './parser.js'

/** Optional shared state controller so inline and fullscreen views stay perfectly synced. */
export interface StateController {
  state: Record<string, unknown>
  setState: Dispatch<SetStateAction<Record<string, unknown>>>
  resetToken?: number
}

export interface IntelligentUiRendererProps {
  code: string
  streaming?: boolean
  registry: PackRegistry
  onAction?: UiActionHandler
  /** Optional named datasets accessible inside UI expressions via `dataset(id)`. */
  datasets?: Record<string, unknown[]>
  /** Optional pluggable sandbox runtime (defaults to zero-eval safe AST interpreter). */
  runtime?: RuntimeEngine
  /** Optional CSS class applied to the outer container. */
  className?: string
  /** Show subtle indicator when a partial trailing tag is being streamed. */
  showStreamingHint?: boolean
  /** Share interactive state across inline and fullscreen portal instances. */
  stateController?: StateController
  /** Called whenever interactive state differs from evaluated initial values. */
  onDirtyChange?: (dirty: boolean) => void
}

interface ErrorBoundaryProps {
  label: string
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

class NodeErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (prevProps.children !== this.props.children && this.state.error !== null) {
      this.setState({ error: null })
    }
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="dsh-iui-fallback" role="alert">
          <div className="dsh-iui-fallback-title">Component error: {this.props.label}</div>
          <details>
            <summary>Details</summary>
            <pre className="dsh-iui-fallback-pre">{this.state.error.message}</pre>
          </details>
        </div>
      )
    }
    return this.props.children
  }
}

/**
 * Streaming-aware Intelligent UI renderer.
 *
 * Key guarantees:
 * 1. Maintains `lastGoodAstRef` so mid-stream flicker never blanks already-rendered UI.
 * 2. Preserves interactive local state (`useState`) across streaming updates — newly
 *    arrived state declarations are initialized without overwriting keys the user touched.
 * 3. Validates every component's props via Zod `safeParse`; invalid or unknown nodes
 *    degrade gracefully without breaking the entire message.
 */
export function IntelligentUiRenderer({
  code,
  streaming = false,
  registry,
  onAction,
  datasets,
  runtime = safeAstRuntime,
  className,
  showStreamingHint = true,
  stateController,
  onDirtyChange,
}: IntelligentUiRendererProps): ReactNode {
  // Re-render whenever packs are enabled/disabled or hot-registered.
  useSyncExternalStore(registry.subscribe, registry.getSnapshot, registry.getSnapshot)

  const lastGoodDocRef = useRef<ParsedDocument>({
    stateDecls: [],
    constDecls: [],
    root: [],
    diagnostics: [],
    incompleteTail: false,
  })

  const doc = useMemo(() => {
    const parsed = parseIntelligentUi(code)
    if (parsed.root.length > 0 || parsed.stateDecls.length > 0 || parsed.constDecls.length > 0) {
      lastGoodDocRef.current = parsed
      return parsed
    }
    if (streaming && lastGoodDocRef.current.root.length > 0) {
      return lastGoodDocRef.current
    }
    return parsed
  }, [code, streaming])

  // Local reactive state store with streaming preservation (or shared external controller for fullscreen).
  const [internalState, setInternalState] = useState<Record<string, unknown>>({})
  const stateMap = stateController ? stateController.state : internalState
  const setStateMap = stateController ? stateController.setState : setInternalState
  const initializedKeysRef = useRef<Set<string>>(new Set())
  const initialSnapshotRef = useRef<Record<string, unknown>>({})
  const lastResetTokenRef = useRef<number | undefined>(stateController?.resetToken)

  useEffect(() => {
    if (doc.stateDecls.length === 0) return
    let changed = false
    const additions: Record<string, unknown> = {}

    for (const decl of doc.stateDecls) {
      if (initializedKeysRef.current.has(decl.name)) continue
      try {
        const initScope: EvalScope = { ...stateMap, ...additions }
        const val = runtime.evaluate(decl.initialExpr, initScope)
        if (!Object.prototype.hasOwnProperty.call(initialSnapshotRef.current, decl.name)) {
          initialSnapshotRef.current[decl.name] = val
        }
        initializedKeysRef.current.add(decl.name)
        // When sharing a `stateController` (e.g. entering fullscreen), never overwrite existing live state.
        if (!Object.prototype.hasOwnProperty.call(stateMap, decl.name)) {
          additions[decl.name] = val
          changed = true
        }
      } catch {
        // Initializer may still be incomplete while streaming; retry on next chunk.
      }
    }

    if (changed) {
      setStateMap((prev) => ({ ...prev, ...additions }))
    }
  }, [doc.stateDecls, runtime, setStateMap, stateMap])

  // Restore evaluated initial state when parent bumps `resetToken`.
  useEffect(() => {
    const token = stateController?.resetToken
    if (token !== undefined && token !== lastResetTokenRef.current) {
      lastResetTokenRef.current = token
      setStateMap({ ...initialSnapshotRef.current })
      onDirtyChange?.(false)
    }
  }, [onDirtyChange, setStateMap, stateController?.resetToken])

  // Report whether any declared state value differs from its initial value.
  useEffect(() => {
    if (!onDirtyChange) return
    const keys = Object.keys(initialSnapshotRef.current)
    const dirty = keys.some((k) => !Object.is(stateMap[k], initialSnapshotRef.current[k]))
    onDirtyChange(dirty)
  }, [onDirtyChange, stateMap])

  const emitAction = useCallback(
    (name: string, payload?: unknown, sourceComponent?: string, packId?: string) => {
      onAction?.({ name, payload, sourceComponent, packId })
    },
    [onAction],
  )

  const evalOptions = useMemo(
    () => ({
      datasets,
      onAction: (name: string, payload?: unknown) => {
        const registered = registry.getAction(name)
        emitAction(name, payload, undefined, registered?.pack.id)
      },
    }),
    [datasets, emitAction, registry],
  )

  const scope = useMemo<EvalScope>(() => {
    const s: EvalScope = { ...stateMap }
    for (const decl of doc.stateDecls) {
      const key = decl.name
      s[decl.setter] = exposeSafeFn((nextOrUpdater: unknown) => {
        setStateMap((prev) => {
          const current = prev[key]
          const next = typeof nextOrUpdater === 'function'
            ? (nextOrUpdater as (v: unknown) => unknown)(current)
            : nextOrUpdater
          if (Object.is(current, next)) return prev
          return { ...prev, [key]: next }
        })
      })
    }
    // Evaluate derived `const` values & pure helper functions once per render.
    for (const decl of doc.constDecls) {
      try {
        s[decl.name] = runtime.evaluate(decl.expr, s, evalOptions)
      } catch {
        // Ignore partial mid-stream declarations gracefully.
      }
    }
    return s
  }, [doc.constDecls, doc.stateDecls, evalOptions, runtime, stateMap])

  const renderNode = useCallback(
    (node: UiNode): ReactNode => {
      if (node.kind === 'text') {
        return <span key={node.pathKey} className="dsh-iui-inline-text">{node.value}</span>
      }

      if (node.kind === 'expr') {
        try {
          const val = runtime.evaluate(node.expr, scope, evalOptions)
          if (val === null || val === undefined || typeof val === 'boolean') return null
          return <span key={node.pathKey} className="dsh-iui-inline-text">{String(val)}</span>
        } catch {
          return streaming ? null : (
            <span key={node.pathKey} className="dsh-iui-fallback-inline">{`{${node.expr}}`}</span>
          )
        }
      }

      return renderElement(node)
    },
    [evalOptions, registry, runtime, scope, streaming],
  )

  const renderElement = useCallback(
    (el: ElementNode): ReactNode => {
      const entry = registry.getComponent(el.tag)
      if (!entry) {
        // Fallback when component is unknown or its domain pack is disabled.
        return (
          <div key={el.pathKey} className="dsh-iui-fallback">
            <div className="dsh-iui-fallback-title">
              Unavailable component: <code>{`<${el.tag}>`}</code>
            </div>
            {el.children.length > 0 && (
              <div className="dsh-iui-fallback-children">{el.children.map(renderNode)}</div>
            )}
          </div>
        )
      }

      const rawProps: Record<string, unknown> = { ...(entry.component.defaultProps ?? {}) }
      const propErrors: string[] = []

      for (const [k, attr] of Object.entries(el.attrs)) {
        if (attr.kind === 'string') {
          rawProps[k] = attr.value
        } else if (attr.kind === 'bool') {
          rawProps[k] = attr.value
        } else {
          try {
            rawProps[k] = unwrapEvalValue(runtime.evaluate(attr.expr, scope, evalOptions))
          } catch (err) {
            propErrors.push(`${k}: ${(err as Error).message}`)
          }
        }
      }

      const parsed = entry.component.props.safeParse(rawProps)
      if (!parsed.success) {
        if (streaming) {
          // During streaming, keep rendering a lightweight placeholder rather than flashing errors.
          return (
            <div key={el.pathKey} className="dsh-iui-streaming-node" aria-busy="true">
              {el.tag}…
            </div>
          )
        }
        return (
          <div key={el.pathKey} className="dsh-iui-fallback">
            <div className="dsh-iui-fallback-title">
              Invalid props for <code>{`<${el.tag}>`}</code>
            </div>
            <details>
              <summary>Validation details</summary>
              <pre className="dsh-iui-fallback-pre">
                {[
                  ...propErrors,
                  ...parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
                ].join('\n')}
              </pre>
            </details>
          </div>
        )
      }

      const renderedChildren = el.children.length > 0 ? el.children.map(renderNode) : undefined
      const rendered = entry.component.render(parsed.data as Record<string, unknown>, {
        children: renderedChildren,
        streaming,
        pathKey: el.pathKey,
        emitAction: (name, payload, sourceComponent) => {
          emitAction(name, payload, sourceComponent ?? el.tag, entry.pack.id)
        },
      })

      return (
        <NodeErrorBoundary key={el.pathKey} label={el.tag}>
          {rendered}
        </NodeErrorBoundary>
      )
    },
    [emitAction, evalOptions, registry, renderNode, runtime, scope, streaming],
  )

  return (
    <div className={className ? `dsh-iui-root ${className}` : 'dsh-iui-root'}>
      {doc.root.length === 0 ? (
        streaming ? (
          <div className="dsh-iui-streaming-node" aria-busy="true">
            <span className="dsh-iui-pulse-dot" /> Generating interface…
          </div>
        ) : (
          <div className="dsh-iui-empty">Empty UI block</div>
        )
      ) : (
        <div className="dsh-iui-body">{doc.root.map(renderNode)}</div>
      )}
      {streaming && showStreamingHint && doc.incompleteTail && (
        <div className="dsh-iui-stream-hint" aria-live="polite">
          <span className="dsh-iui-pulse-dot" /> Streaming…
        </div>
      )}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'
import { buildCurlCommand, copyToClipboard, formatDurationMs, formatPrettyValue, httpStatusTone } from './utils.js'

type InspectorTab = 'response' | 'request' | 'headers'

function HeaderTable({ title, headers }: { title: string; headers?: Record<string, string> }) {
  const entries = headers ? Object.entries(headers) : []
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--dsh-iui-text-muted)' }}>{title}</div>
      {entries.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--dsh-iui-text-muted)' }}>—</div>
      ) : (
        <div style={{ borderRadius: 'var(--dsh-iui-radius-sm)', border: '1px solid var(--dsh-iui-hairline)', background: 'var(--dsh-iui-code-bg)', overflowX: 'auto' }}>
          <table className="dsh-iui-api-headers">
            <tbody>
              {entries.map(([k, v]) => (
                <tr key={k}>
                  <td className="dsh-iui-api-header-key">{k}</td>
                  <td className="dsh-iui-ops-mono" style={{ wordBreak: 'break-word' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function ApiInspectorView(props: {
  method: string
  url: string
  status: number
  latencyMs?: number
  requestHeaders?: Record<string, string>
  requestBody?: unknown
  responseHeaders?: Record<string, string>
  responseBody?: unknown
  curl?: string
}) {
  const [tab, setTab] = useState<InspectorTab>('response')
  const [copied, setCopied] = useState(false)

  const curlText = useMemo(() => buildCurlCommand(props), [props])
  const formattedReq = useMemo(() => formatPrettyValue(props.requestBody), [props.requestBody])
  const formattedRes = useMemo(() => formatPrettyValue(props.responseBody), [props.responseBody])
  const tone = httpStatusTone(props.status)

  const handleCopyCurl = () => {
    void copyToClipboard(curlText)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div className="dsh-iui-api-line" style={{ flex: 1 }}>
          <span className="dsh-iui-api-method">{props.method.toUpperCase()}</span>
          <span className="dsh-iui-api-url" title={props.url}>{props.url}</span>
          <span className={`dsh-iui-badge dsh-iui-badge--${tone} dsh-iui-ops-mono`}>{props.status}</span>
          {props.latencyMs !== undefined && (
            <span className="dsh-iui-badge dsh-iui-badge--neutral dsh-iui-ops-mono">
              {formatDurationMs(props.latencyMs)}
            </span>
          )}
        </div>
        <button type="button" className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost" onClick={handleCopyCurl}>
          {copied ? '已复制 curl' : 'Copy curl'}
        </button>
      </div>

      <div className="dsh-iui-api-tabs" role="tablist" aria-label="API inspector views">
        {(
          [
            ['response', 'Response'],
            ['request', 'Request'],
            ['headers', 'Headers'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`dsh-iui-api-tab${tab === key ? ' dsh-iui-api-tab--active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'response' && (
        formattedRes ? (
          <pre className="dsh-iui-api-pre"><code>{formattedRes}</code></pre>
        ) : (
          <div className="dsh-iui-empty">Empty response body</div>
        )
      )}

      {tab === 'request' && (
        formattedReq ? (
          <pre className="dsh-iui-api-pre"><code>{formattedReq}</code></pre>
        ) : (
          <div className="dsh-iui-empty">No request body</div>
        )
      )}

      {tab === 'headers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <HeaderTable title="Request Headers" headers={props.requestHeaders} />
          <HeaderTable title="Response Headers" headers={props.responseHeaders} />
        </div>
      )}
    </div>
  )
}

export const ApiInspector = defineComponent({
  name: 'ApiInspector',
  category: 'domain',
  description:
    'Structured HTTP / GraphQL / RPC request-response inspector with tabbed Response/Request/Headers views, status code tone badge, and one-click Copy curl.',
  acceptsChildren: false,
  props: z.object({
    method: z.string(),
    url: z.string(),
    status: z.coerce.number().int(),
    latencyMs: z.number().nonnegative().optional(),
    requestHeaders: z.record(z.string()).optional(),
    requestBody: z.any().optional(),
    responseHeaders: z.record(z.string()).optional(),
    responseBody: z.any().optional(),
    curl: z.string().optional(),
  }),
  render(props) {
    return (
      <ApiInspectorView
        method={props.method}
        url={props.url}
        status={props.status}
        latencyMs={props.latencyMs}
        requestHeaders={props.requestHeaders}
        requestBody={props.requestBody}
        responseHeaders={props.responseHeaders}
        responseBody={props.responseBody}
        curl={props.curl}
      />
    )
  },
})

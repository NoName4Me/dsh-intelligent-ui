/**
 * Strict CSP sandboxed HTML/SVG/Canvas escape hatch aligned with OpenAI Intelligent UI.
 *
 * Security invariants:
 * - iframe uses `sandbox="allow-scripts"` ONLY (NO `allow-same-origin`, NO `allow-top-navigation`,
 *   NO `allow-popups`, NO `allow-forms`).
 * - `referrerPolicy="no-referrer"`.
 * - Embedded CSP blocks all outbound network requests (`default-src 'none'`).
 */
export const SANDBOX_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:;"

export function buildSandboxedSrcDoc(html: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}" />
<style>
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;padding:12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;font-size:13px;line-height:1.5;color:#0f172a;background:#ffffff}
  canvas,svg{max-width:100%;display:block}
</style>
</head>
<body>${html}</body>
</html>`
}

export function SandboxHtmlView({
  title,
  html,
  height,
}: {
  title?: string
  html: string
  height: number
}) {
  return (
    <div className="dsh-iui-sandbox">
      {title && (
        <div className="dsh-iui-sandbox-head">
          <span>{title}</span>
          <span className="dsh-iui-badge dsh-iui-badge--neutral">Isolated Sandbox</span>
        </div>
      )}
      <iframe
        className="dsh-iui-sandbox-frame"
        title={title ?? 'Sandboxed interactive view'}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        style={{ height: `${height}px` }}
        srcDoc={buildSandboxedSrcDoc(html)}
      />
    </div>
  )
}

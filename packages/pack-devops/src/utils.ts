// Shared helpers and Editorial Calm palette for @dsh-iui/pack-devops

export const OPS_PALETTE = ['#4d6bfe', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899']

export function serviceColor(service: string, knownServices?: string[]): string {
  if (knownServices && knownServices.length > 0) {
    const idx = knownServices.indexOf(service)
    if (idx >= 0) return OPS_PALETTE[idx % OPS_PALETTE.length]
  }
  let hash = 0
  for (let i = 0; i < service.length; i += 1) {
    hash = (hash * 31 + service.charCodeAt(i)) | 0
  }
  return OPS_PALETTE[Math.abs(hash) % OPS_PALETTE.length]
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Clipboard may be unavailable or denied in headless environments.
  }
  return false
}

export function formatPrettyValue(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2)
      } catch {
        return value
      }
    }
    return value
  }
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export function statusTone(
  status?: 'healthy' | 'degraded' | 'down' | 'unknown' | 'ok' | 'warn' | 'error' | 'warning' | 'breached',
): 'positive' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'healthy':
    case 'ok':
      return 'positive'
    case 'degraded':
    case 'warn':
    case 'warning':
      return 'warning'
    case 'down':
    case 'error':
    case 'breached':
      return 'danger'
    default:
      return 'neutral'
  }
}

export function httpStatusTone(status: number): 'positive' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status >= 200 && status < 300) return 'positive'
  if (status >= 300 && status < 400) return 'info'
  if (status >= 400 && status < 500) return 'warning'
  if (status >= 500) return 'danger'
  return 'neutral'
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`
  if (ms < 1 && ms > 0) return `${ms.toFixed(2)}ms`
  return `${Math.round(ms)}ms`
}

export function buildCurlCommand(props: {
  method: string
  url: string
  requestHeaders?: Record<string, string>
  requestBody?: unknown
  curl?: string
}): string {
  if (props.curl && props.curl.trim() !== '') return props.curl.trim()
  const parts = [`curl -X ${props.method.toUpperCase()} '${props.url}'`]
  if (props.requestHeaders) {
    for (const [k, v] of Object.entries(props.requestHeaders)) {
      parts.push(`  -H '${k}: ${v}'`)
    }
  }
  if (props.requestBody !== undefined && props.requestBody !== null && props.requestBody !== '') {
    const raw = typeof props.requestBody === 'string' ? props.requestBody : JSON.stringify(props.requestBody)
    parts.push(`  -d '${raw.replace(/'/g, "'\\''")}'`)
  }
  return parts.join(' \\\n')
}

import type { ReactNode } from 'react'
import { sanitizeUrl } from '@dsh-iui/core'

/**
 * Render safe inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `[text](url)`).
 * Never uses `dangerouslySetInnerHTML`, and validates every link via `sanitizeUrl`.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let idx = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${keyPrefix}-${idx++}`
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (m) {
        const href = sanitizeUrl(m[2])
        if (href) {
          nodes.push(
            <a key={key} href={href} target="_blank" rel="noopener noreferrer">
              {m[1]}
            </a>,
          )
        } else {
          nodes.push(<span key={key}>{m[1]}</span>)
        }
      } else {
        nodes.push(token)
      }
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (trimmed === '') {
      i += 1
      continue
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="dsh-iui-divider" />)
      i += 1
      continue
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      const level = heading[1].length
      const inner = renderInline(heading[2], `h-${i}`)
      if (level === 1) blocks.push(<h1 key={`h-${i}`}>{inner}</h1>)
      else if (level === 2) blocks.push(<h2 key={`h-${i}`}>{inner}</h2>)
      else blocks.push(<h3 key={`h-${i}`}>{inner}</h3>)
      i += 1
      continue
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: ReactNode[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(
          <li key={`li-${i}`}>{renderInline(lines[i].trim().replace(/^[-*]\s+/, ''), `ul-${i}`)}</li>,
        )
        i += 1
      }
      blocks.push(<ul key={`ul-${i}`}>{items}</ul>)
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: ReactNode[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(
          <li key={`oli-${i}`}>{renderInline(lines[i].trim().replace(/^\d+\.\s+/, ''), `ol-${i}`)}</li>,
        )
        i += 1
      }
      blocks.push(<ol key={`ol-${i}`}>{items}</ol>)
      continue
    }

    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|[-*]\s+|\d+\.\s+|-{3,}$|\*{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i += 1
    }
    blocks.push(<p key={`p-${i}`}>{renderInline(paraLines.join(' '), `p-${i}`)}</p>)
  }

  return <div className="dsh-iui-md">{blocks}</div>
}

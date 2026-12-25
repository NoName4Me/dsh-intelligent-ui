/**
 * Extract clean, human-readable Markdown from a rendered Intelligent UI DOM tree.
 * Reflects the user's *current* interactive state (after dragging sliders, checking
 * checklist items, filtering BI tables, etc.) instead of copying raw JSX source.
 */

function cleanText(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim()
}

function escapePipe(raw: string): string {
  return raw.replace(/\|/g, '\\|')
}

const MAX_EXPORT_TABLE_ROWS = 25

function tableToMarkdown(table: HTMLTableElement): string {
  const lines: string[] = []
  const headRows = Array.from(table.querySelectorAll('thead tr'))
  const bodyRows = Array.from(table.querySelectorAll('tbody tr'))
  const footRows = Array.from(table.querySelectorAll('tfoot tr'))

  const toCells = (tr: Element) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) => escapePipe(cleanText(cell.textContent)))

  if (headRows.length > 0) {
    const header = toCells(headRows[0])
    if (header.length > 0) {
      lines.push(`| ${header.join(' | ')} |`)
      lines.push(`| ${header.map(() => '---').join(' | ')} |`)
    }
  }
  const visibleBodyRows = bodyRows.length > MAX_EXPORT_TABLE_ROWS ? bodyRows.slice(0, MAX_EXPORT_TABLE_ROWS) : bodyRows
  for (const tr of visibleBodyRows) {
    const cells = toCells(tr)
    if (cells.length > 0) lines.push(`| ${cells.join(' | ')} |`)
  }
  for (const tr of footRows) {
    const cells = toCells(tr)
    if (cells.length > 0) lines.push(`| ${cells.map((c) => (c ? `**${c}**` : '')).join(' | ')} |`)
  }
  let md = lines.join('\n')
  if (bodyRows.length > MAX_EXPORT_TABLE_ROWS) {
    md += `\n\n> … 已省略其余 ${bodyRows.length - MAX_EXPORT_TABLE_ROWS} 行（共 ${bodyRows.length} 行）`
  }
  return md
}

function serializeNode(el: Element, out: string[]): void {
  const cls = el.classList

  // Skip decorative/chrome UI that shouldn't appear in copied text
  if (
    cls.contains('dsh-iui-fence-chrome') ||
    cls.contains('dsh-iui-stream-hint') ||
    cls.contains('dsh-iui-streaming-node') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return
  }

  // Titles / headings
  if (
    cls.contains('dsh-iui-text--heading') ||
    cls.contains('dsh-iui-text--subheading') ||
    cls.contains('dsh-iui-card-title') ||
    cls.contains('dsh-iui-chart-title')
  ) {
    const t = cleanText(el.textContent)
    if (t) out.push(`### ${t}`)
    return
  }

  // Subtitles / captions directly describing a card or chart
  if (cls.contains('dsh-iui-card-subtitle') || cls.contains('dsh-iui-chart-subtitle')) {
    const t = cleanText(el.textContent)
    if (t) out.push(`*${t}*`)
    return
  }

  // Quiet Metric & BI KPI card
  if (cls.contains('dsh-iui-metric')) {
    const label = cleanText(el.querySelector('.dsh-iui-metric-label')?.textContent)
    const value = cleanText(el.querySelector('.dsh-iui-metric-value')?.textContent)
    const delta = cleanText(el.querySelector('.dsh-iui-badge')?.textContent)
    if (label || value) {
      out.push(`- **${label || '指标'}**: ${value}${delta ? ` (${delta})` : ''}`)
    }
    return
  }
  if (cls.contains('dsh-iui-kpi-card')) {
    const label = cleanText(el.querySelector('.dsh-iui-kpi-label')?.textContent)
    const value = cleanText(el.querySelector('.dsh-iui-kpi-value')?.textContent)
    const delta = cleanText(el.querySelector('.dsh-iui-badge')?.textContent)
    if (label || value) {
      out.push(`- **${label || 'KPI'}**: ${value}${delta ? ` (${delta})` : ''}`)
    }
    return
  }

  // Slider current reading
  if (cls.contains('dsh-iui-field')) {
    const label = cleanText(el.querySelector('.dsh-iui-field-label')?.textContent)
    const value = cleanText(el.querySelector('.dsh-iui-field-value')?.textContent)
    const activeSeg = cleanText(el.querySelector('.dsh-iui-seg-btn--active')?.textContent)
    if (label && value) {
      out.push(`- **${label}**: ${value}`)
      return
    }
    if (label && activeSeg) {
      out.push(`- **${label}**: ${activeSeg}`)
      return
    }
  }

  // Active FilterBar summary
  if (cls.contains('dsh-iui-filterbar')) {
    const parts: string[] = []
    for (const item of Array.from(el.querySelectorAll('.dsh-iui-filter-item'))) {
      const label = cleanText(item.querySelector('.dsh-iui-field-label')?.textContent).replace(/:$/, '')
      const activeChip = cleanText(item.querySelector('.dsh-iui-chip--active')?.textContent)
      const select = item.querySelector('select') as HTMLSelectElement | null
      const val = activeChip || select?.value || ''
      if (label && val) parts.push(`${label}=${val}`)
    }
    if (parts.length > 0) out.push(`> 筛选条件：${parts.join('，')}`)
    return
  }

  // KeyValue rows
  if (cls.contains('dsh-iui-kv-row')) {
    const key = cleanText(el.querySelector('.dsh-iui-kv-key')?.textContent)
    const val = cleanText(el.querySelector('.dsh-iui-kv-val')?.textContent)
    if (key || val) out.push(`- **${key}**: ${val}`)
    return
  }

  // Timeline item
  if (cls.contains('dsh-iui-timeline-item')) {
    const time = cleanText(el.querySelector('.dsh-iui-timeline-time')?.textContent)
    const title = cleanText(el.querySelector('.dsh-iui-timeline-title')?.textContent)
    const desc = cleanText(el.querySelector('.dsh-iui-timeline-desc')?.textContent)
    const head = [time, title].filter(Boolean).join(' · ')
    out.push(`- **${head}**${desc ? `：${desc}` : ''}`)
    return
  }

  // Steps
  if (cls.contains('dsh-iui-steps')) {
    const steps = Array.from(el.querySelectorAll('.dsh-iui-step'))
    steps.forEach((step, idx) => {
      const title = cleanText(step.querySelector('.dsh-iui-step-title')?.textContent)
      const desc = cleanText(step.querySelector('.dsh-iui-step-desc')?.textContent)
      out.push(`${idx + 1}. **${title}**${desc ? `：${desc}` : ''}`)
    })
    return
  }

  // Checklist item
  if (cls.contains('dsh-iui-check-item')) {
    const input = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null
    const label = cleanText(el.querySelector('.dsh-iui-check-label')?.textContent)
    const note = cleanText(el.querySelector('.dsh-iui-check-note')?.textContent)
    if (label) {
      out.push(`- [${input?.checked ? 'x' : ' '}] ${label}${note ? `（${note}）` : ''}`)
    }
    return
  }

  // BarList rows
  if (cls.contains('dsh-iui-barlist-row')) {
    const meta = el.querySelector('.dsh-iui-barlist-meta')
    if (meta) {
      const val = cleanText(meta.querySelector('.dsh-iui-barlist-val')?.textContent)
      const labelClone = meta.cloneNode(true) as Element
      labelClone.querySelector('.dsh-iui-barlist-val')?.remove()
      const label = cleanText(labelClone.textContent)
      if (label || val) out.push(`- **${label}**: ${val}`)
    }
    return
  }

  // Funnel rows
  if (cls.contains('dsh-iui-funnel-row')) {
    const cols = Array.from(el.children)
      .filter((c) => !c.classList.contains('dsh-iui-funnel-bar-track'))
      .map((c) => cleanText(c.textContent))
    if (cols.length >= 2) out.push(`- **${cols[0]}**: ${cols[1]}`)
    return
  }

  // Compare card
  if (cls.contains('dsh-iui-compare-card')) {
    const title = cleanText(el.querySelector('.dsh-iui-compare-title')?.textContent)
    const value = cleanText(el.querySelector('.dsh-iui-compare-value')?.textContent)
    const pts = Array.from(el.querySelectorAll('li')).map((li) => `  - ${cleanText(li.textContent)}`)
    out.push(`#### ${title}${value ? ` — ${value}` : ''}`)
    if (pts.length > 0) out.push(pts.join('\n'))
    return
  }

  // Tables (DataTable / Table / Heatmap)
  if (el.tagName === 'TABLE' && (cls.contains('dsh-iui-table') || cls.contains('dsh-iui-heatmap'))) {
    const md = tableToMarkdown(el as HTMLTableElement)
    if (md) out.push(md)
    return
  }

  // SQL block
  if (cls.contains('dsh-iui-sql')) {
    const meta = cleanText(el.querySelector('.dsh-iui-sql-meta')?.textContent)
    const sql = el.querySelector('pre code')?.textContent?.trim() ?? ''
    if (meta) out.push(`**${meta}**`)
    if (sql) out.push(`\`\`\`sql\n${sql}\n\`\`\``)
    return
  }

  // CodeDiff block
  if (cls.contains('dsh-iui-diff')) {
    const title = cleanText(el.querySelector('.dsh-iui-diff-head span')?.textContent)
    const lines = Array.from(el.querySelectorAll('.dsh-iui-diff-line')).map((l) => l.textContent ?? '')
    if (title) out.push(`**${title}**`)
    if (lines.length > 0) out.push(`\`\`\`diff\n${lines.join('\n')}\n\`\`\``)
    return
  }

  // Quote & Callout
  if (cls.contains('dsh-iui-quote')) {
    const text = cleanText(el.querySelector('.dsh-iui-quote-text')?.textContent)
    const meta = cleanText(el.querySelector('.dsh-iui-quote-meta')?.textContent)
    if (text) out.push(`> ${text}${meta ? `\n> ${meta}` : ''}`)
    return
  }
  if (cls.contains('dsh-iui-callout')) {
    const title = cleanText(el.querySelector('.dsh-iui-callout-title')?.textContent)
    const body = cleanText(el.textContent).replace(title, '').trim()
    out.push(`> ${title ? `**${title}**：` : ''}${body}`)
    return
  }

  // Quiz
  if (cls.contains('dsh-iui-quiz')) {
    const q = cleanText(el.querySelector('.dsh-iui-quiz-q')?.textContent)
    const opts = Array.from(el.querySelectorAll('.dsh-iui-quiz-opt')).map((o) => `- ${cleanText(o.textContent)}`)
    const exp = cleanText(el.querySelector('.dsh-iui-quiz-explain')?.textContent)
    if (q) out.push(`**Q: ${q}**`)
    if (opts.length > 0) out.push(opts.join('\n'))
    if (exp) out.push(`> ${exp}`)
    return
  }

  // LinkCard
  if (cls.contains('dsh-iui-linkcard')) {
    const title = cleanText(el.querySelector('.dsh-iui-linkcard-title')?.textContent)
    const href = (el as HTMLAnchorElement).getAttribute?.('href')
    if (title) out.push(href ? `- [${title}](${href})` : `- ${title}`)
    return
  }

  // SandboxHtml iframe fallback note
  if (cls.contains('dsh-iui-sandbox')) {
    const title = cleanText(el.querySelector('.dsh-iui-sandbox-head span')?.textContent)
    out.push(`[交互演示：${title || 'Sandbox'}]`)
    return
  }

  // Skip interactive button-only bars & legends
  if (el.tagName === 'BUTTON' || cls.contains('dsh-iui-chart-legend') || cls.contains('dsh-iui-tablist') || cls.contains('dsh-iui-pagination')) {
    return
  }

  // Plain leaf text elements
  if (el.children.length === 0) {
    const t = cleanText(el.textContent)
    if (t && el.tagName !== 'STYLE' && el.tagName !== 'SCRIPT') {
      out.push(t)
    }
    return
  }

  // Recurse into layout containers
  for (const child of Array.from(el.children)) {
    serializeNode(child, out)
  }
}

export function extractReadableMarkdown(rootEl: HTMLElement | null): string {
  if (!rootEl) return ''
  const target = rootEl.querySelector('.dsh-iui-body') ?? rootEl
  const parts: string[] = []
  serializeNode(target, parts)
  return parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

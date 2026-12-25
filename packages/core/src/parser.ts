export interface StateDecl {
  name: string
  setter: string
  initialExpr: string
}

export interface ConstDecl {
  name: string
  expr: string
}

export interface AttrString {
  kind: 'string'
  value: string
}

export interface AttrExpr {
  kind: 'expr'
  expr: string
}

export interface AttrBool {
  kind: 'bool'
  value: boolean
}

export type AttrValue = AttrString | AttrExpr | AttrBool

export interface ElementNode {
  kind: 'element'
  tag: string
  attrs: Record<string, AttrValue>
  children: UiNode[]
  /** Stable structural key derived from position so streaming never resets state. */
  pathKey: string
  /** True when the tag was auto-closed at EOF while streaming. */
  autoClosed?: boolean
}

export interface TextNode {
  kind: 'text'
  value: string
  pathKey: string
}

export interface ExprNode {
  kind: 'expr'
  expr: string
  pathKey: string
}

export type UiNode = ElementNode | TextNode | ExprNode

export interface ParseDiagnostic {
  level: 'info' | 'warn'
  message: string
  offset: number
}

export interface ParsedDocument {
  stateDecls: StateDecl[]
  constDecls: ConstDecl[]
  root: UiNode[]
  diagnostics: ParseDiagnostic[]
  /** True when trailing partial syntax was safely ignored mid-stream. */
  incompleteTail: boolean
}

const IDENT_START = /[A-Za-z_$]/
const IDENT_PART = /[A-Za-z0-9_$-]/
const TAG_START = /[A-Za-z_]/
const TAG_PART = /[A-Za-z0-9_.:-]/

/**
 * Scan a balanced `{ ... }` block starting at `start` (where `src[start] === '{'`).
 * Respects nested braces, single/double quotes, and template strings.
 * Returns the index of the matching `}` or `-1` if incomplete/unclosed.
 */
export function findMatchingBrace(src: string, start: number): number {
  let depth = 0
  let i = start
  while (i < src.length) {
    const ch = src[i]
    if (ch === '{') {
      depth += 1
      i += 1
      continue
    }
    if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipString(src, i, ch)
      if (i < 0) return -1
      continue
    }
    if (ch === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i + 2)
      i = nl < 0 ? src.length : nl + 1
      continue
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      i = end < 0 ? src.length : end + 2
      continue
    }
    i += 1
  }
  return -1
}

function skipString(src: string, start: number, quote: string): number {
  let i = start + 1
  while (i < src.length) {
    const ch = src[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (quote === '`' && ch === '$' && src[i + 1] === '{') {
      const close = findMatchingBrace(src, i + 1)
      if (close < 0) return -1
      i = close + 1
      continue
    }
    if (ch === quote) return i + 1
    i += 1
  }
  return -1
}

function skipWsAndComments(src: string, pos: number): number {
  let i = pos
  while (i < src.length) {
    const ch = src[i]
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1
      continue
    }
    if (ch === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i + 2)
      i = nl < 0 ? src.length : nl + 1
      continue
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) return src.length
      i = end + 2
      continue
    }
    break
  }
  return i
}

/**
 * Find the matching closing `)` starting at `start` (where `src[start] === '('`).
 */
function findMatchingParen(src: string, start: number): number {
  let depth = 0
  let i = start
  while (i < src.length) {
    const ch = src[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipString(src, i, ch)
      if (i < 0) return -1
      continue
    }
    if (ch === '{') {
      const close = findMatchingBrace(src, i)
      if (close < 0) return -1
      i = close + 1
      continue
    }
    if (ch === '(') {
      depth += 1
      i += 1
      continue
    }
    if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
      i += 1
      continue
    }
    i += 1
  }
  return -1
}

/**
 * Parse top-level preamble declarations before JSX nodes:
 * - `const [x, setX] = useState(init)` / `let [x, setX] = useState(init)`
 * - `state x = init`
 * - `const x = <expr>` / `let x = <expr>` (derived values & arrow helpers)
 * - `function name(params) { body }` (rewritten as an arrow function binding)
 */
function parseLeadingPreamble(
  src: string,
  diagnostics: ParseDiagnostic[],
): { stateDecls: StateDecl[]; constDecls: ConstDecl[]; restStart: number; incomplete: boolean } {
  const stateDecls: StateDecl[] = []
  const constDecls: ConstDecl[] = []
  let i = skipWsAndComments(src, 0)
  let incomplete = false

  while (i < src.length) {
    const slice = src.slice(i)
    // Pattern 1: const/let [name, setter] = useState(init)
    const hookMatch = slice.match(/^(?:const|let)\s*\[\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*,\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\]\s*=\s*(?:React\.)?useState\s*\(/)
    if (hookMatch) {
      const parenStart = i + hookMatch[0].length - 1
      const parenEnd = findMatchingParen(src, parenStart)
      if (parenEnd < 0) {
        incomplete = true
        diagnostics.push({
          level: 'warn',
          message: `Incomplete useState initializer for "${hookMatch[1]}"`,
          offset: i,
        })
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const initialExpr = src.slice(parenStart + 1, parenEnd).trim()
      stateDecls.push({
        name: hookMatch[1],
        setter: hookMatch[2],
        initialExpr: initialExpr === '' ? 'null' : initialExpr,
      })
      i = parenEnd + 1
      if (src[i] === ';') i += 1
      i = skipWsAndComments(src, i)
      continue
    }

    // Check for partially streamed `const [` line at EOF
    if (/^(?:const|let)\s*\[/.test(slice) && !slice.includes('\n')) {
      incomplete = true
      return { stateDecls, constDecls, restStart: src.length, incomplete }
    }

    // Pattern 2: state x = init
    const stateMatch = slice.match(/^state\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*/)
    if (stateMatch) {
      const exprStart = i + stateMatch[0].length
      const end = readStatementExprEnd(src, exprStart)
      if (end < 0) {
        incomplete = true
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const initialExpr = src.slice(exprStart, end).trim()
      const setter = `set${stateMatch[1].charAt(0).toUpperCase()}${stateMatch[1].slice(1)}`
      if (initialExpr !== '') {
        stateDecls.push({ name: stateMatch[1], setter, initialExpr })
      }
      i = end
      if (src[i] === ';') i += 1
      i = skipWsAndComments(src, i)
      continue
    }

    // Pattern 3: function name(params) { body }
    const fnMatch = slice.match(/^function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/)
    if (fnMatch) {
      const parenStart = i + fnMatch[0].length - 1
      const parenEnd = findMatchingParen(src, parenStart)
      if (parenEnd < 0) {
        incomplete = true
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const params = src.slice(parenStart + 1, parenEnd).trim()
      const braceStart = skipWsAndComments(src, parenEnd + 1)
      if (src[braceStart] !== '{') {
        incomplete = true
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const braceEnd = findMatchingBrace(src, braceStart)
      if (braceEnd < 0) {
        incomplete = true
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const body = src.slice(braceStart, braceEnd + 1)
      constDecls.push({ name: fnMatch[1], expr: `(${params}) => ${body}` })
      i = braceEnd + 1
      if (src[i] === ';') i += 1
      i = skipWsAndComments(src, i)
      continue
    }

    // Partial `function` declaration at EOF
    if (/^function(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?$/.test(slice.trimEnd()) && !slice.includes('\n')) {
      incomplete = true
      return { stateDecls, constDecls, restStart: src.length, incomplete }
    }

    // Pattern 4: const/let name = <expr> (derived values & arrow helpers)
    const constMatch = slice.match(/^(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*/)
    if (constMatch) {
      const exprStart = i + constMatch[0].length
      const end = readStatementExprEnd(src, exprStart)
      if (end < 0) {
        incomplete = true
        return { stateDecls, constDecls, restStart: src.length, incomplete }
      }
      const expr = src.slice(exprStart, end).trim()
      if (expr !== '') {
        constDecls.push({ name: constMatch[1], expr })
      }
      i = end
      if (src[i] === ';') i += 1
      i = skipWsAndComments(src, i)
      continue
    }

    // Partial `const`/`let` line at EOF
    if (/^(?:const|let)(?:\s+[A-Za-z_$][A-Za-z0-9_$]*)?(?:\s*=\s*)?$/.test(slice.trimEnd()) && !slice.includes('\n')) {
      incomplete = true
      return { stateDecls, constDecls, restStart: src.length, incomplete }
    }

    break
  }

  return { stateDecls, constDecls, restStart: i, incomplete }
}

function isContinuationLineStart(src: string, pos: number): boolean {
  const next = skipWsAndComments(src, pos)
  if (next >= src.length) return false
  const rest = src.slice(next)
  // Never continue into a JSX tag or another declaration keyword
  if (/^<[A-Za-z_/]/.test(rest)) return false
  if (/^(?:const|let|state|function)\b/.test(rest)) return false
  // Common multiline expression continuations
  return /^(?:\?\s|:|\.(?!\.)|\?\.|&&|\|\||\?\?|[+\-*/%](?![>]))/.test(rest)
}

function readStatementExprEnd(src: string, start: number): number {
  let braceDepth = 0
  let bracketDepth = 0
  let parenDepth = 0
  let i = start

  while (i < src.length) {
    const ch = src[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipString(src, i, ch)
      if (i < 0) return -1
      continue
    }
    if (ch === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i + 2)
      i = nl < 0 ? src.length : nl
      continue
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) return -1
      i = end + 2
      continue
    }
    if (ch === '{') braceDepth += 1
    else if (ch === '}') braceDepth -= 1
    else if (ch === '[') bracketDepth += 1
    else if (ch === ']') bracketDepth -= 1
    else if (ch === '(') parenDepth += 1
    else if (ch === ')') parenDepth -= 1
    else if (braceDepth === 0 && bracketDepth === 0 && parenDepth === 0) {
      if (ch === ';') return i
      if (ch === '\n') {
        // Handle trailing binary/ternary/member operator continuing to next line
        const beforeTrim = src.slice(start, i).trimEnd()
        const endsWithContOp = /(?:[=?:+\-*/%,.(]|&&|\|\||\?\?|=>)$/.test(beforeTrim)
        if (!endsWithContOp && !isContinuationLineStart(src, i + 1)) {
          return i
        }
      }
    }
    i += 1
  }

  if (braceDepth !== 0 || bracketDepth !== 0 || parenDepth !== 0) return -1
  return i
}

/**
 * Parse a `dsh-ui` block into a fault-tolerant AST suitable for real-time streaming.
 * Never throws on partial or malformed input.
 */
export function parseIntelligentUi(source: string): ParsedDocument {
  const diagnostics: ParseDiagnostic[] = []
  const { stateDecls, constDecls, restStart, incomplete: stateIncomplete } = parseLeadingPreamble(source, diagnostics)

  let pos = restStart
  let incompleteTail = stateIncomplete

  function parseChildren(parentTag: string | null, parentPath: string): UiNode[] {
    const children: UiNode[] = []

    while (pos < source.length) {
      // Closing tag?
      if (source[pos] === '<' && source[pos + 1] === '/') {
        const closeStart = pos
        let j = pos + 2
        while (j < source.length && TAG_PART.test(source[j])) j += 1
        const closeTag = source.slice(pos + 2, j)
        j = skipWsAndComments(source, j)
        if (source[j] !== '>') {
          incompleteTail = true
          pos = source.length
          return children
        }
        pos = j + 1
        if (parentTag === null) {
          diagnostics.push({
            level: 'warn',
            message: `Unexpected closing tag </${closeTag}>`,
            offset: closeStart,
          })
          continue
        }
        if (closeTag === parentTag || closeTag === '') {
          return children
        }
        // Mismatched close tag: auto-close current parent and let outer re-check
        diagnostics.push({
          level: 'warn',
          message: `Expected </${parentTag}> but saw </${closeTag}>; auto-closing`,
          offset: closeStart,
        })
        pos = closeStart
        return children
      }

      // JSX Comment `{/* ... */}` or expression `{...}`
      if (source[pos] === '{') {
        const close = findMatchingBrace(source, pos)
        if (close < 0) {
          incompleteTail = true
          pos = source.length
          return children
        }
        const inner = source.slice(pos + 1, close).trim()
        pos = close + 1
        if (inner === '' || (inner.startsWith('/*') && inner.endsWith('*/'))) {
          continue
        }
        const pathKey = parentPath ? `${parentPath}.${children.length}` : `${children.length}`
        children.push({ kind: 'expr', expr: inner, pathKey })
        continue
      }

      // Opening tag?
      if (source[pos] === '<') {
        // Check if JSX comment `<!-- ... -->`
        if (source.startsWith('<!--', pos)) {
          const end = source.indexOf('-->', pos + 4)
          if (end < 0) {
            incompleteTail = true
            pos = source.length
            return children
          }
          pos = end + 3
          continue
        }
        // Partial `<` at end of stream
        if (pos + 1 >= source.length) {
          incompleteTail = true
          pos = source.length
          return children
        }
        if (TAG_START.test(source[pos + 1])) {
          const el = parseElement(parentPath, children.length)
          if (el) children.push(el)
          continue
        }
        // Literal `<` in text (e.g. `a < b`)
        const pathKey = parentPath ? `${parentPath}.${children.length}` : `${children.length}`
        children.push({ kind: 'text', value: '<', pathKey })
        pos += 1
        continue
      }

      // Plain text up to next `<` or `{`
      const textStart = pos
      while (pos < source.length && source[pos] !== '<' && source[pos] !== '{') {
        pos += 1
      }
      const raw = source.slice(textStart, pos)
      const cleaned = raw.replace(/\s+/g, ' ')
      if (cleaned.trim() !== '') {
        const pathKey = parentPath ? `${parentPath}.${children.length}` : `${children.length}`
        children.push({ kind: 'text', value: cleaned.trim(), pathKey })
      }
    }

    return children
  }

  function parseElement(parentPath: string, index: number): ElementNode | null {
    const startOffset = pos
    pos += 1 // skip '<'
    const tagStart = pos
    while (pos < source.length && TAG_PART.test(source[pos])) pos += 1
    const tag = source.slice(tagStart, pos)
    if (!tag) {
      incompleteTail = true
      pos = source.length
      return null
    }

    // Check if the tag name itself is still streaming right at EOF
    if (pos >= source.length) {
      incompleteTail = true
      return null
    }

    const attrs: Record<string, AttrValue> = {}
    let selfClosing = false
    let closedOpenTag = false

    while (pos < source.length) {
      pos = skipWsAndComments(source, pos)
      if (pos >= source.length) break

      if (source[pos] === '/' && source[pos + 1] === '>') {
        selfClosing = true
        closedOpenTag = true
        pos += 2
        break
      }
      if (source[pos] === '>') {
        closedOpenTag = true
        pos += 1
        break
      }

      if (!IDENT_START.test(source[pos])) {
        diagnostics.push({
          level: 'warn',
          message: `Skipped unexpected char "${source[pos]}" in <${tag}>`,
          offset: pos,
        })
        pos += 1
        continue
      }

      const attrStart = pos
      while (pos < source.length && IDENT_PART.test(source[pos])) pos += 1
      const attrName = source.slice(attrStart, pos)
      pos = skipWsAndComments(source, pos)

      if (pos >= source.length) {
        // Attribute name without `=` or `>` at EOF during streaming
        incompleteTail = true
        break
      }

      if (source[pos] !== '=') {
        // Boolean shorthand attribute, e.g. `sortable`
        attrs[attrName] = { kind: 'bool', value: true }
        continue
      }

      pos += 1 // skip '='
      pos = skipWsAndComments(source, pos)
      if (pos >= source.length) {
        incompleteTail = true
        break
      }

      const ch = source[pos]
      if (ch === '"' || ch === "'") {
        const endStr = skipString(source, pos, ch)
        if (endStr < 0) {
          incompleteTail = true
          pos = source.length
          break
        }
        const value = unescapeString(source.slice(pos + 1, endStr - 1))
        attrs[attrName] = { kind: 'string', value }
        pos = endStr
        continue
      }

      if (ch === '{') {
        const closeBrace = findMatchingBrace(source, pos)
        if (closeBrace < 0) {
          incompleteTail = true
          pos = source.length
          break
        }
        const expr = source.slice(pos + 1, closeBrace).trim()
        attrs[attrName] = { kind: 'expr', expr }
        pos = closeBrace + 1
        continue
      }

      // Bare unquoted value fallback
      const bareStart = pos
      while (pos < source.length && !/[\s/>]/.test(source[pos])) pos += 1
      attrs[attrName] = { kind: 'string', value: source.slice(bareStart, pos) }
    }

    if (!closedOpenTag) {
      // Mid-stream partial opening tag like `<Chart titl`: ignore this tail fragment
      // so preceding complete siblings stay rendered without flicker.
      incompleteTail = true
      diagnostics.push({
        level: 'info',
        message: `Skipped incomplete opening tag <${tag}> at stream tail`,
        offset: startOffset,
      })
      pos = source.length
      return null
    }

    const pathKey = parentPath ? `${parentPath}.${index}` : `${index}`
    if (selfClosing) {
      return { kind: 'element', tag, attrs, children: [], pathKey }
    }

    const children = parseChildren(tag, pathKey)
    const endedAtEof = pos >= source.length && !source.slice(startOffset).trimEnd().endsWith(`</${tag}>`)
    return {
      kind: 'element',
      tag,
      attrs,
      children,
      pathKey,
      ...(endedAtEof ? { autoClosed: true } : {}),
    }
  }

  const root = parseChildren(null, '')
  return { stateDecls, constDecls, root, diagnostics, incompleteTail }
}

function unescapeString(str: string): string {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\')
}

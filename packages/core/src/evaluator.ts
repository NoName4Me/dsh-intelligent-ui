/**
 * Safe, zero-eval AST expression parser and evaluator.
 *
 * Security guarantees:
 * - NEVER calls `eval`, `new Function`, `window`, `globalThis`, or `fetch`.
 * - Strictly blocks prototype/constructor property traversal.
 * - Caps evaluation steps to prevent runaway/DoS expressions.
 * - Exposes a minimal whitelisted standard library (Math, Number, String, Boolean,
 *   Object.keys/values/entries, Array.isArray, safe array/string/number methods).
 */

const BLOCKED_PROPS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
])

const SAFE_MATH = new Set([
  'round', 'floor', 'ceil', 'abs', 'min', 'max', 'pow', 'sqrt', 'trunc', 'sign',
  'log', 'log10', 'exp', 'PI', 'E',
])

const SAFE_STRING_METHODS = new Set([
  'toLowerCase', 'toUpperCase', 'trim', 'trimStart', 'trimEnd',
  'includes', 'startsWith', 'endsWith', 'slice', 'substring',
  'split', 'replace', 'replaceAll', 'padStart', 'padEnd', 'indexOf', 'lastIndexOf',
  'repeat',
])

const SAFE_NUMBER_METHODS = new Set(['toFixed', 'toLocaleString', 'toPrecision', 'toString'])

const SAFE_ARRAY_METHODS = new Set([
  'map', 'filter', 'reduce', 'find', 'findIndex', 'some', 'every',
  'slice', 'sort', 'reverse', 'concat', 'flat', 'includes', 'indexOf',
  'join', 'at',
])

const MAX_STEPS = 50000

export interface EvalScope {
  [key: string]: unknown
}

export interface EvalOptions {
  /** Maximum AST evaluation steps before aborting (default: 50000). */
  maxSteps?: number
  /** Callback for `action(name, payload)` calls inside UI expressions. */
  onAction?: (name: string, payload?: unknown) => void
  /** Named tabular datasets accessible via `dataset(id)` without inlining rows as LLM tokens. */
  datasets?: Record<string, unknown[]>
}

/**
 * Abstraction layer for expression/event execution so a future V2 can swap in
 * an isolated Web Worker + QuickJS sandbox without touching the renderer.
 */
export interface RuntimeEngine {
  evaluate(expr: string, scope: EvalScope, options?: EvalOptions): unknown
}

// ── Tokenizer ────────────────────────────────────────────────────────────────

type TokenType =
  | 'number'
  | 'string'
  | 'template'
  | 'ident'
  | 'op'
  | 'punct'
  | 'eof'

interface Token {
  type: TokenType
  value: string
  pos: number
}

const MULTI_OPS = ['===', '!==', '...', '??', '==', '!=', '<=', '>=', '&&', '||', '=>', '?.']

function tokenize(input: string): Token[] {
  const tokens: Token[] = []
  let i = 0

  while (i < input.length) {
    const ch = input[i]
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1
      continue
    }
    if (ch === '/' && input[i + 1] === '/') {
      while (i < input.length && input[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && input[i + 1] === '*') {
      const end = input.indexOf('*/', i + 2)
      i = end < 0 ? input.length : end + 2
      continue
    }

    // Number literal
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] ?? ''))) {
      const start = i
      while (i < input.length && /[0-9_]/.test(input[i])) i += 1
      if (input[i] === '.' && /[0-9]/.test(input[i + 1] ?? '')) {
        i += 1
        while (i < input.length && /[0-9_]/.test(input[i])) i += 1
      }
      if ((input[i] === 'e' || input[i] === 'E') && /[0-9+-]/.test(input[i + 1] ?? '')) {
        i += 1
        if (input[i] === '+' || input[i] === '-') i += 1
        while (i < input.length && /[0-9]/.test(input[i])) i += 1
      }
      tokens.push({ type: 'number', value: input.slice(start, i).replace(/_/g, ''), pos: start })
      continue
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const start = i
      const quote = ch
      i += 1
      let val = ''
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i += 1
          const esc = input[i]
          if (esc === 'n') val += '\n'
          else if (esc === 'r') val += '\r'
          else if (esc === 't') val += '\t'
          else val += esc
        } else {
          val += input[i]
        }
        i += 1
      }
      if (input[i] !== quote) {
        throw new Error(`Unterminated string literal at position ${start}`)
      }
      i += 1
      tokens.push({ type: 'string', value: val, pos: start })
      continue
    }

    // Template literal (raw captured for nested expression parsing)
    if (ch === '`') {
      const start = i
      i += 1
      let raw = ''
      let braceDepth = 0
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          raw += input[i] + input[i + 1]
          i += 2
          continue
        }
        if (braceDepth === 0 && input[i] === '`') break
        if (input[i] === '$' && input[i + 1] === '{') {
          braceDepth += 1
          raw += '${'
          i += 2
          continue
        }
        if (braceDepth > 0 && input[i] === '}') {
          braceDepth -= 1
        }
        raw += input[i]
        i += 1
      }
      if (input[i] !== '`') {
        throw new Error(`Unterminated template literal at position ${start}`)
      }
      i += 1
      tokens.push({ type: 'template', value: raw, pos: start })
      continue
    }

    // Identifier
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i
      while (i < input.length && /[A-Za-z0-9_$]/.test(input[i])) i += 1
      tokens.push({ type: 'ident', value: input.slice(start, i), pos: start })
      continue
    }

    // Multi-char operators
    let matchedMulti = false
    for (const op of MULTI_OPS) {
      if (input.startsWith(op, i)) {
        tokens.push({ type: 'op', value: op, pos: i })
        i += op.length
        matchedMulti = true
        break
      }
    }
    if (matchedMulti) continue

    // Single-char operators
    if ('+-*/%<>!=&|?:'.includes(ch)) {
      tokens.push({ type: 'op', value: ch, pos: i })
      i += 1
      continue
    }

    // Punctuation
    if ('()[]{},.;'.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, pos: i })
      i += 1
      continue
    }

    throw new Error(`Unexpected character "${ch}" at position ${i}`)
  }

  tokens.push({ type: 'eof', value: '', pos: i })
  return tokens
}

// ── AST Nodes ────────────────────────────────────────────────────────────────

type ExprAst =
  | { type: 'lit'; value: unknown }
  | { type: 'template'; parts: Array<{ kind: 'str'; value: string } | { kind: 'expr'; ast: ExprAst }> }
  | { type: 'ident'; name: string }
  | { type: 'array'; items: Array<{ spread: boolean; expr: ExprAst }> }
  | { type: 'object'; props: Array<{ spread: boolean; key?: string; value: ExprAst }> }
  | { type: 'member'; obj: ExprAst; prop: ExprAst; computed: boolean; optional: boolean }
  | { type: 'call'; callee: ExprAst; args: ExprAst[]; optional: boolean }
  | { type: 'unary'; op: string; arg: ExprAst }
  | { type: 'binary'; op: string; left: ExprAst; right: ExprAst }
  | { type: 'ternary'; test: ExprAst; consequent: ExprAst; alternate: ExprAst }
  | { type: 'arrow'; params: string[]; body: ExprAst | BlockStmt[] }

type BlockStmt =
  | { kind: 'decl'; name: string; expr: ExprAst }
  | { kind: 'return'; expr: ExprAst }
  | { kind: 'if'; test: ExprAst; consequent: BlockStmt[]; alternate: BlockStmt[] }
  | { kind: 'expr'; expr: ExprAst }

function parseTemplateParts(raw: string): Array<{ kind: 'str'; value: string } | { kind: 'expr'; ast: ExprAst }> {
  const parts: Array<{ kind: 'str'; value: string } | { kind: 'expr'; ast: ExprAst }> = []
  let i = 0
  let buf = ''

  while (i < raw.length) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      const esc = raw[i + 1]
      if (esc === 'n') buf += '\n'
      else if (esc === 'r') buf += '\r'
      else if (esc === 't') buf += '\t'
      else buf += esc
      i += 2
      continue
    }
    if (raw[i] === '$' && raw[i + 1] === '{') {
      if (buf !== '') {
        parts.push({ kind: 'str', value: buf })
        buf = ''
      }
      i += 2
      let depth = 1
      const exprStart = i
      while (i < raw.length && depth > 0) {
        if (raw[i] === '{') depth += 1
        else if (raw[i] === '}') depth -= 1
        if (depth > 0) i += 1
      }
      if (depth !== 0) throw new Error('Unterminated template expression')
      const inner = raw.slice(exprStart, i)
      parts.push({ kind: 'expr', ast: parseExpression(inner) })
      i += 1
      continue
    }
    buf += raw[i]
    i += 1
  }

  if (buf !== '') parts.push({ kind: 'str', value: buf })
  return parts
}

class ExprParser {
  private pos = 0

  constructor(private readonly tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1]
  }

  private consume(): Token {
    const tok = this.peek()
    if (tok.type !== 'eof') this.pos += 1
    return tok
  }

  private match(value: string): boolean {
    if (this.peek().value === value) {
      this.consume()
      return true
    }
    return false
  }

  private expect(value: string): Token {
    const tok = this.peek()
    if (tok.value !== value) {
      throw new Error(`Expected "${value}" but got "${tok.value || tok.type}" at position ${tok.pos}`)
    }
    return this.consume()
  }

  parseRoot(): ExprAst {
    const ast = this.parseExpr()
    if (this.peek().type === 'punct' && this.peek().value === ';') {
      this.consume()
    }
    return ast
  }

  private parseExpr(): ExprAst {
    return this.parseArrow() ?? this.parseTernary()
  }

  private parseArrow(): ExprAst | null {
    const save = this.pos
    // Case 1: `x => ...`
    if (this.peek().type === 'ident' && this.peek(1).value === '=>') {
      const param = this.consume().value
      this.consume() // '=>'
      const body = this.parseArrowBody()
      return { type: 'arrow', params: [param], body }
    }
    // Case 2: `() => ...` or `(a, b) => ...`
    if (this.peek().value === '(') {
      this.consume()
      const params: string[] = []
      if (this.peek().value === ')') {
        this.consume()
      } else {
        let valid = true
        while (true) {
          const t = this.peek()
          if (t.type !== 'ident') {
            valid = false
            break
          }
          params.push(this.consume().value)
          if (!this.match(',')) break
        }
        if (!valid || this.peek().value !== ')') {
          this.pos = save
          return null
        }
        this.consume()
      }
      if (this.peek().value === '=>') {
        this.consume()
        const body = this.parseArrowBody()
        return { type: 'arrow', params, body }
      }
      this.pos = save
    }
    return null
  }

  private parseArrowBody(): ExprAst | BlockStmt[] {
    if (this.peek().value === '{') {
      return this.parseBlock()
    }
    return this.parseTernary()
  }

  private parseBlock(): BlockStmt[] {
    this.expect('{')
    const stmts: BlockStmt[] = []
    while (this.peek().value !== '}' && this.peek().type !== 'eof') {
      stmts.push(this.parseStmt())
      while (this.match(';')) {
        // Consume optional semicolons between statements.
      }
    }
    this.expect('}')
    return stmts
  }

  private parseStmt(): BlockStmt {
    const tok = this.peek()
    if (tok.type === 'ident' && (tok.value === 'const' || tok.value === 'let')) {
      this.consume()
      const nameTok = this.consume()
      if (nameTok.type !== 'ident') {
        throw new Error(`Expected variable name at position ${nameTok.pos}`)
      }
      if (BLOCKED_PROPS.has(nameTok.value) || BLOCKED_GLOBALS.has(nameTok.value)) {
        throw new Error(`Blocked identifier name "${nameTok.value}"`)
      }
      this.expect('=')
      const expr = this.parseExpr()
      return { kind: 'decl', name: nameTok.value, expr }
    }
    if (tok.type === 'ident' && tok.value === 'return') {
      this.consume()
      if (this.peek().value === ';' || this.peek().value === '}') {
        return { kind: 'return', expr: { type: 'lit', value: undefined } }
      }
      return { kind: 'return', expr: this.parseExpr() }
    }
    if (tok.type === 'ident' && tok.value === 'if') {
      this.consume()
      this.expect('(')
      const test = this.parseExpr()
      this.expect(')')
      const consequent = this.peek().value === '{' ? this.parseBlock() : [this.parseStmt()]
      let alternate: BlockStmt[] = []
      if (this.peek().type === 'ident' && this.peek().value === 'else') {
        this.consume()
        alternate = this.peek().value === '{' ? this.parseBlock() : [this.parseStmt()]
      }
      return { kind: 'if', test, consequent, alternate }
    }
    return { kind: 'expr', expr: this.parseExpr() }
  }

  private parseTernary(): ExprAst {
    const test = this.parseNullish()
    if (this.match('?')) {
      const consequent = this.parseExpr()
      this.expect(':')
      const alternate = this.parseExpr()
      return { type: 'ternary', test, consequent, alternate }
    }
    return test
  }

  private parseNullish(): ExprAst {
    let left = this.parseOr()
    while (this.peek().value === '??') {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseOr() }
    }
    return left
  }

  private parseOr(): ExprAst {
    let left = this.parseAnd()
    while (this.peek().value === '||') {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseAnd() }
    }
    return left
  }

  private parseAnd(): ExprAst {
    let left = this.parseEquality()
    while (this.peek().value === '&&') {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseEquality() }
    }
    return left
  }

  private parseEquality(): ExprAst {
    let left = this.parseComparison()
    while (['===', '!==', '==', '!='].includes(this.peek().value)) {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseComparison() }
    }
    return left
  }

  private parseComparison(): ExprAst {
    let left = this.parseAdditive()
    while (['<', '<=', '>', '>='].includes(this.peek().value)) {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseAdditive() }
    }
    return left
  }

  private parseAdditive(): ExprAst {
    let left = this.parseMultiplicative()
    while (this.peek().value === '+' || this.peek().value === '-') {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseMultiplicative() }
    }
    return left
  }

  private parseMultiplicative(): ExprAst {
    let left = this.parseUnary()
    while (['*', '/', '%'].includes(this.peek().value)) {
      const op = this.consume().value
      left = { type: 'binary', op, left, right: this.parseUnary() }
    }
    return left
  }

  private parseUnary(): ExprAst {
    if (this.peek().type === 'ident' && this.peek().value === 'typeof') {
      this.consume()
      return { type: 'unary', op: 'typeof', arg: this.parseUnary() }
    }
    if (['!', '-', '+'].includes(this.peek().value)) {
      const op = this.consume().value
      return { type: 'unary', op, arg: this.parseUnary() }
    }
    return this.parsePostfix()
  }

  private parsePostfix(): ExprAst {
    let node = this.parsePrimary()
    while (true) {
      if (this.match('.')) {
        const key = this.consume()
        if (key.type !== 'ident') {
          throw new Error(`Expected property name after "." at position ${key.pos}`)
        }
        node = { type: 'member', obj: node, prop: { type: 'lit', value: key.value }, computed: false, optional: false }
        continue
      }
      if (this.match('?.')) {
        if (this.match('[')) {
          const prop = this.parseExpr()
          this.expect(']')
          node = { type: 'member', obj: node, prop, computed: true, optional: true }
        } else if (this.match('(')) {
          const args = this.parseArgs()
          node = { type: 'call', callee: node, args, optional: true }
        } else {
          const key = this.consume()
          if (key.type !== 'ident') {
            throw new Error(`Expected property name after "?." at position ${key.pos}`)
          }
          node = { type: 'member', obj: node, prop: { type: 'lit', value: key.value }, computed: false, optional: true }
        }
        continue
      }
      if (this.match('[')) {
        const prop = this.parseExpr()
        this.expect(']')
        node = { type: 'member', obj: node, prop, computed: true, optional: false }
        continue
      }
      if (this.match('(')) {
        const args = this.parseArgs()
        node = { type: 'call', callee: node, args, optional: false }
        continue
      }
      break
    }
    return node
  }

  private parseArgs(): ExprAst[] {
    const args: ExprAst[] = []
    if (this.match(')')) return args
    while (true) {
      args.push(this.parseExpr())
      if (!this.match(',')) break
      if (this.peek().value === ')') break
    }
    this.expect(')')
    return args
  }

  private parsePrimary(): ExprAst {
    const tok = this.peek()

    if (tok.type === 'number') {
      this.consume()
      return { type: 'lit', value: Number(tok.value) }
    }
    if (tok.type === 'string') {
      this.consume()
      return { type: 'lit', value: tok.value }
    }
    if (tok.type === 'template') {
      this.consume()
      return { type: 'template', parts: parseTemplateParts(tok.value) }
    }
    if (tok.type === 'ident') {
      this.consume()
      if (tok.value === 'true') return { type: 'lit', value: true }
      if (tok.value === 'false') return { type: 'lit', value: false }
      if (tok.value === 'null') return { type: 'lit', value: null }
      if (tok.value === 'undefined') return { type: 'lit', value: undefined }
      return { type: 'ident', name: tok.value }
    }
    if (this.match('(')) {
      const expr = this.parseExpr()
      this.expect(')')
      return expr
    }
    if (this.match('[')) {
      const items: Array<{ spread: boolean; expr: ExprAst }> = []
      while (this.peek().value !== ']' && this.peek().type !== 'eof') {
        const spread = this.match('...')
        items.push({ spread, expr: this.parseExpr() })
        if (!this.match(',')) break
      }
      this.expect(']')
      return { type: 'array', items }
    }
    if (this.match('{')) {
      const props: Array<{ spread: boolean; key?: string; value: ExprAst }> = []
      while (this.peek().value !== '}' && this.peek().type !== 'eof') {
        if (this.match('...')) {
          props.push({ spread: true, value: this.parseExpr() })
        } else {
          const keyTok = this.consume()
          if (keyTok.type !== 'ident' && keyTok.type !== 'string' && keyTok.type !== 'number') {
            throw new Error(`Expected object key at position ${keyTok.pos}`)
          }
          const key = keyTok.value
          if (this.match(':')) {
            props.push({ spread: false, key, value: this.parseExpr() })
          } else {
            props.push({ spread: false, key, value: { type: 'ident', name: key } })
          }
        }
        if (!this.match(',')) break
      }
      this.expect('}')
      return { type: 'object', props }
    }

    throw new Error(`Unexpected token "${tok.value || tok.type}" at position ${tok.pos}`)
  }
}

export function parseExpression(expr: string): ExprAst {
  const tokens = tokenize(expr)
  return new ExprParser(tokens).parseRoot()
}

// ── Safe Evaluator ───────────────────────────────────────────────────────────

interface SafeClosure {
  __dshSafeClosure: true
  fn: (...args: unknown[]) => unknown
}

function isSafeClosure(value: unknown): value is SafeClosure {
  return typeof value === 'object' && value !== null && (value as SafeClosure).__dshSafeClosure === true
}

function makeClosure(fn: (...args: unknown[]) => unknown): SafeClosure {
  return { __dshSafeClosure: true, fn }
}

const SAFE_GLOBALS: Record<string, unknown> = {
  Math: new Proxy(Math, {
    get(target, prop) {
      if (typeof prop !== 'string' || !SAFE_MATH.has(prop)) {
        throw new Error(`Access to Math.${String(prop)} is not allowed`)
      }
      const val = (target as unknown as Record<string, unknown>)[prop]
      return typeof val === 'function' ? makeClosure((...a) => (val as Function)(...a)) : val
    },
  }),
  Number: Object.assign(
    makeClosure((v: unknown) => Number(v)),
    {},
  ),
  String: makeClosure((v: unknown) => String(v)),
  Boolean: makeClosure((v: unknown) => Boolean(v)),
  Object: {
    keys: makeClosure((o: unknown) => (o && typeof o === 'object' ? Object.keys(o) : [])),
    values: makeClosure((o: unknown) => (o && typeof o === 'object' ? Object.values(o) : [])),
    entries: makeClosure((o: unknown) => (o && typeof o === 'object' ? Object.entries(o) : [])),
    fromEntries: makeClosure((e: unknown) => (Array.isArray(e) ? Object.fromEntries(e) : {})),
  },
  Array: {
    isArray: makeClosure((v: unknown) => Array.isArray(v)),
  },
  isNaN: makeClosure((v: unknown) => Number.isNaN(Number(v))),
  isFinite: makeClosure((v: unknown) => Number.isFinite(Number(v))),
  parseInt: makeClosure((v: unknown, radix?: unknown) => Number.parseInt(String(v), radix as number | undefined)),
  parseFloat: makeClosure((v: unknown) => Number.parseFloat(String(v))),
}

const BLOCKED_GLOBALS = new Set([
  'window', 'document', 'globalThis', 'global', 'self', 'process',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'eval', 'Function',
  'require', 'import', 'localStorage', 'sessionStorage', 'cookie',
  'setTimeout', 'setInterval', 'location', 'navigator',
])

function safeGetProp(obj: unknown, prop: unknown): unknown {
  if (obj === null || obj === undefined) return undefined
  const key = String(prop)
  if (BLOCKED_PROPS.has(key)) {
    throw new Error(`Blocked unsafe property access: "${key}"`)
  }

  // Array safe methods & length
  if (Array.isArray(obj)) {
    if (key === 'length') return obj.length
    if (SAFE_ARRAY_METHODS.has(key)) {
      return makeClosure((...args: unknown[]) => invokeSafeArrayMethod(obj, key, args))
    }
    if (/^\d+$/.test(key)) return obj[Number(key)]
    return undefined
  }

  // String safe methods & length
  if (typeof obj === 'string') {
    if (key === 'length') return obj.length
    if (SAFE_STRING_METHODS.has(key)) {
      return makeClosure((...args: unknown[]) => (obj as unknown as Record<string, Function>)[key](...args))
    }
    if (/^\d+$/.test(key)) return obj[Number(key)]
    return undefined
  }

  // Number safe methods
  if (typeof obj === 'number') {
    if (SAFE_NUMBER_METHODS.has(key)) {
      return makeClosure((...args: unknown[]) => (obj as unknown as Record<string, Function>)[key](...args))
    }
    return undefined
  }

  // Safe global helpers / plain objects
  if (typeof obj === 'object') {
    // Allow SAFE_GLOBALS.Math / Object / Array proxies
    if (obj === SAFE_GLOBALS.Math) {
      return (obj as Record<string, unknown>)[key]
    }
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      return (obj as Record<string, unknown>)[key]
    }
    return undefined
  }

  return undefined
}

function invokeSafeArrayMethod(arr: unknown[], method: string, args: unknown[]): unknown {
  const unwrap = (fn: unknown) => (isSafeClosure(fn) ? fn.fn : undefined)
  switch (method) {
    case 'map': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.map requires a callback')
      return arr.map((item, idx) => cb(item, idx, arr))
    }
    case 'filter': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.filter requires a callback')
      return arr.filter((item, idx) => Boolean(cb(item, idx, arr)))
    }
    case 'reduce': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.reduce requires a callback')
      if (args.length >= 2) {
        return arr.reduce((acc, item, idx) => cb(acc, item, idx, arr), args[1])
      }
      return arr.reduce((acc, item, idx) => cb(acc, item, idx, arr))
    }
    case 'find': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.find requires a callback')
      return arr.find((item, idx) => Boolean(cb(item, idx, arr)))
    }
    case 'findIndex': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.findIndex requires a callback')
      return arr.findIndex((item, idx) => Boolean(cb(item, idx, arr)))
    }
    case 'some': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.some requires a callback')
      return arr.some((item, idx) => Boolean(cb(item, idx, arr)))
    }
    case 'every': {
      const cb = unwrap(args[0])
      if (!cb) throw new Error('Array.every requires a callback')
      return arr.every((item, idx) => Boolean(cb(item, idx, arr)))
    }
    case 'sort': {
      // Always operate on a shallow copy so model expressions stay pure.
      const copy = [...arr]
      const cb = unwrap(args[0])
      if (cb) {
        return copy.sort((a, b) => Number(cb(a, b)))
      }
      return copy.sort()
    }
    case 'reverse':
      return [...arr].reverse()
    case 'slice':
      return arr.slice(args[0] as number | undefined, args[1] as number | undefined)
    case 'concat':
      return arr.concat(...args)
    case 'flat':
      return arr.flat(args[0] as number | undefined)
    case 'includes':
      return arr.includes(args[0])
    case 'indexOf':
      return arr.indexOf(args[0])
    case 'join':
      return arr.join(args[0] !== undefined ? String(args[0]) : ',')
    case 'at':
      return arr.at(Number(args[0]))
    default:
      throw new Error(`Unsupported array method "${method}"`)
  }
}

interface EvalBudget {
  steps: number
  maxSteps: number
}

function evalNode(node: ExprAst, scope: EvalScope, budget: EvalBudget): unknown {
  budget.steps += 1
  if (budget.steps > budget.maxSteps) {
    throw new Error('Expression evaluation exceeded maximum step budget')
  }

  switch (node.type) {
    case 'lit':
      return node.value

    case 'template':
      return node.parts
        .map((p) => (p.kind === 'str' ? p.value : String(evalNode(p.ast, scope, budget) ?? '')))
        .join('')

    case 'ident': {
      if (BLOCKED_GLOBALS.has(node.name)) {
        throw new Error(`Access to global "${node.name}" is blocked`)
      }
      if (Object.prototype.hasOwnProperty.call(scope, node.name)) {
        return scope[node.name]
      }
      if (Object.prototype.hasOwnProperty.call(SAFE_GLOBALS, node.name)) {
        return SAFE_GLOBALS[node.name]
      }
      return undefined
    }

    case 'array': {
      const out: unknown[] = []
      for (const item of node.items) {
        const val = evalNode(item.expr, scope, budget)
        if (item.spread && Array.isArray(val)) out.push(...val)
        else out.push(val)
      }
      return out
    }

    case 'object': {
      const out: Record<string, unknown> = {}
      for (const prop of node.props) {
        if (prop.spread) {
          const val = evalNode(prop.value, scope, budget)
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
              if (!BLOCKED_PROPS.has(k)) out[k] = v
            }
          }
        } else if (prop.key !== undefined && !BLOCKED_PROPS.has(prop.key)) {
          out[prop.key] = evalNode(prop.value, scope, budget)
        }
      }
      return out
    }

    case 'member': {
      const obj = evalNode(node.obj, scope, budget)
      if (node.optional && (obj === null || obj === undefined)) return undefined
      const prop = node.computed ? evalNode(node.prop, scope, budget) : (node.prop as { type: 'lit'; value: unknown }).value
      return safeGetProp(obj, prop)
    }

    case 'call': {
      const callee = evalNode(node.callee, scope, budget)
      if (node.optional && (callee === null || callee === undefined)) return undefined
      const args = node.args.map((a) => evalNode(a, scope, budget))
      if (isSafeClosure(callee)) {
        return callee.fn(...args)
      }
      throw new Error('Only whitelisted safe functions and callbacks may be invoked')
    }

    case 'unary': {
      const arg = evalNode(node.arg, scope, budget)
      if (node.op === 'typeof') return typeof arg
      if (node.op === '!') return !arg
      if (node.op === '-') return -Number(arg)
      if (node.op === '+') return Number(arg)
      throw new Error(`Unsupported unary op "${node.op}"`)
    }

    case 'binary': {
      if (node.op === '&&') {
        const l = evalNode(node.left, scope, budget)
        return l ? evalNode(node.right, scope, budget) : l
      }
      if (node.op === '||') {
        const l = evalNode(node.left, scope, budget)
        return l ? l : evalNode(node.right, scope, budget)
      }
      if (node.op === '??') {
        const l = evalNode(node.left, scope, budget)
        return l !== null && l !== undefined ? l : evalNode(node.right, scope, budget)
      }
      const l = evalNode(node.left, scope, budget)
      const r = evalNode(node.right, scope, budget)
      switch (node.op) {
        case '+': return (l as any) + (r as any)
        case '-': return Number(l) - Number(r)
        case '*': return Number(l) * Number(r)
        case '/': return Number(l) / Number(r)
        case '%': return Number(l) % Number(r)
        case '===': return l === r
        case '!==': return l !== r
        // eslint-disable-next-line eqeqeq
        case '==': return l == r
        // eslint-disable-next-line eqeqeq
        case '!=': return l != r
        case '<': return (l as any) < (r as any)
        case '<=': return (l as any) <= (r as any)
        case '>': return (l as any) > (r as any)
        case '>=': return (l as any) >= (r as any)
        default:
          throw new Error(`Unsupported binary op "${node.op}"`)
      }
    }

    case 'ternary': {
      const test = evalNode(node.test, scope, budget)
      return test ? evalNode(node.consequent, scope, budget) : evalNode(node.alternate, scope, budget)
    }

    case 'arrow': {
      return makeClosure((...args: unknown[]) => {
        const localScope: EvalScope = { ...scope }
        node.params.forEach((p, idx) => {
          localScope[p] = args[idx]
        })
        if (Array.isArray(node.body)) {
          const outcome = evalBlock(node.body, localScope, budget)
          return outcome.returned ? outcome.value : outcome.last
        }
        return evalNode(node.body, localScope, budget)
      })
    }
  }
}

function evalBlock(
  stmts: BlockStmt[],
  scope: EvalScope,
  budget: EvalBudget,
): { returned: boolean; value: unknown; last: unknown } {
  let last: unknown = undefined
  for (const stmt of stmts) {
    budget.steps += 1
    if (budget.steps > budget.maxSteps) {
      throw new Error('Expression evaluation exceeded maximum step budget')
    }
    if (stmt.kind === 'decl') {
      scope[stmt.name] = evalNode(stmt.expr, scope, budget)
      last = undefined
    } else if (stmt.kind === 'return') {
      return { returned: true, value: evalNode(stmt.expr, scope, budget), last: undefined }
    } else if (stmt.kind === 'if') {
      const branch = evalNode(stmt.test, scope, budget) ? stmt.consequent : stmt.alternate
      if (branch.length > 0) {
        const nested = evalBlock(branch, { ...scope }, budget)
        if (nested.returned) return nested
        last = nested.last
      }
    } else {
      last = evalNode(stmt.expr, scope, budget)
    }
  }
  return { returned: false, value: undefined, last }
}

/**
 * Unwrap safe closures into plain JS callback functions when handing props
 * (like `onClick` / `onChange`) to React primitive components.
 */
export function unwrapEvalValue(value: unknown): unknown {
  if (isSafeClosure(value)) {
    return value.fn
  }
  if (Array.isArray(value)) {
    return value.map((item) => unwrapEvalValue(item))
  }
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (!BLOCKED_PROPS.has(k)) {
        out[k] = unwrapEvalValue(v)
      }
    }
    return out
  }
  return value
}

/**
 * Wrap a trusted host function (such as a React state setter or `action` bridge)
 * so it can be placed into the evaluator scope and invoked safely.
 */
export function exposeSafeFn<T extends (...args: any[]) => any>(fn: T): unknown {
  return makeClosure(fn as (...args: unknown[]) => unknown)
}

/** Default safe AST evaluator implementing `RuntimeEngine`. */
export const safeAstRuntime: RuntimeEngine = {
  evaluate(expr: string, scope: EvalScope, options?: EvalOptions): unknown {
    const ast = parseExpression(expr)
    let runtimeScope: EvalScope = scope
    if (options?.onAction || options?.datasets) {
      runtimeScope = { ...scope }
      if (options.onAction) {
        runtimeScope.action = exposeSafeFn((name: unknown, payload?: unknown) => {
          if (typeof name === 'string') {
            options.onAction?.(name, payload)
          }
        })
      }
      if (options.datasets) {
        const ds = options.datasets
        runtimeScope.dataset = exposeSafeFn((id: unknown) => {
          if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(ds, id)) return []
          const rows = ds[id]
          return Array.isArray(rows) ? rows.slice() : []
        })
      }
    }
    const budget: EvalBudget = {
      steps: 0,
      maxSteps: options?.maxSteps ?? MAX_STEPS,
    }
    return evalNode(ast, runtimeScope, budget)
  },
}

export function evaluateSafe(expr: string, scope: EvalScope, options?: EvalOptions): unknown {
  return safeAstRuntime.evaluate(expr, scope, options)
}

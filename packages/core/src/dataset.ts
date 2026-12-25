export const DEFAULT_MAX_DATASET_ROWS = 10_000
export const DEFAULT_MAX_DATASET_BYTES = 5 * 1024 * 1024
export const DEFAULT_MAX_DATASETS_PER_SESSION = 32
export const DEFAULT_DATASET_TTL_MS = 2 * 60 * 60 * 1000

const SAFE_DATASET_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/
const DATASET_REF_RE = /\bdataset\(\s*(['"])([a-zA-Z0-9._-]{1,64})\1\s*\)/g
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?$/

export type DatasetColumnType = 'string' | 'number' | 'date' | 'boolean'

export interface DatasetColumn {
  key: string
  type: DatasetColumnType
}

export interface DatasetSummary {
  id: string
  title?: string
  source: string
  dataAsOf: string
  rowCount: number
  columns: DatasetColumn[]
  truncated?: boolean
}

export interface DatasetEnvelope extends DatasetSummary {
  rows: ReadonlyArray<Readonly<Record<string, unknown>>>
}

export interface PublishDatasetInput {
  id?: string
  title?: string
  source?: string
  dataAsOf?: string
  rows: ReadonlyArray<Record<string, unknown>>
}

export interface DatasetStoreOptions {
  maxRows?: number
  maxBytes?: number
  maxDatasetsPerSession?: number
  ttlMs?: number
  now?: () => number
}

interface StoredDatasetEntry {
  envelope: DatasetEnvelope
  expiresAt: number
  lastAccessedAt: number
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidDatasetId(id: string): boolean {
  return SAFE_DATASET_ID_RE.test(id)
}

function inferValueType(value: unknown): DatasetColumnType | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number' && Number.isFinite(value)) return 'number'
  if (value instanceof Date) return 'date'
  if (typeof value === 'string') {
    if (ISO_DATE_RE.test(value.trim())) return 'date'
    return 'string'
  }
  return 'string'
}

/**
 * Infer column names and coarse data types from up to the first 25 rows.
 */
export function inferDatasetColumns(rows: ReadonlyArray<Record<string, unknown>>): DatasetColumn[] {
  const sample = rows.slice(0, 25)
  const keys: string[] = []
  const seenKeys = new Set<string>()
  const typeSets = new Map<string, Set<DatasetColumnType>>()

  for (const row of sample) {
    if (!isPlainRecord(row)) continue
    for (const [key, val] of Object.entries(row)) {
      if (!seenKeys.has(key)) {
        seenKeys.add(key)
        keys.push(key)
        typeSets.set(key, new Set())
      }
      const inferred = inferValueType(val)
      if (inferred) typeSets.get(key)?.add(inferred)
    }
  }

  return keys.map((key) => {
    const types = typeSets.get(key)
    let type: DatasetColumnType = 'string'
    if (types && types.size === 1) {
      type = Array.from(types)[0]
    }
    return { key, type }
  })
}

/**
 * Extract unique literal `dataset("id")` / `dataset('id')` references from a `dsh-ui` block.
 */
export function extractReferencedDatasetIds(code: string): string[] {
  const found: string[] = []
  const seen = new Set<string>()
  DATASET_REF_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = DATASET_REF_RE.exec(code)) !== null) {
    const id = match[2]
    if (id && !seen.has(id) && isValidDatasetId(id)) {
      seen.add(id)
      found.push(id)
    }
  }
  return found
}

function estimateJsonBytes(value: unknown): number {
  const json = JSON.stringify(value)
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length
  }
  return json.length * 2
}

function freezeRow(row: Record<string, unknown>): Readonly<Record<string, unknown>> {
  return Object.freeze({ ...row })
}

/**
 * Session-isolated in-memory tabular dataset store with row/byte bounds,
 * shallow-frozen read-only rows, LRU eviction, and TTL expiration.
 */
export class DatasetStore {
  private readonly maxRows: number
  private readonly maxBytes: number
  private readonly maxDatasetsPerSession: number
  private readonly ttlMs: number
  private readonly now: () => number
  private readonly sessions = new Map<string, Map<string, StoredDatasetEntry>>()
  private nextId = 1

  constructor(options: DatasetStoreOptions = {}) {
    this.maxRows = Math.max(1, options.maxRows ?? DEFAULT_MAX_DATASET_ROWS)
    this.maxBytes = Math.max(64, options.maxBytes ?? DEFAULT_MAX_DATASET_BYTES)
    this.maxDatasetsPerSession = Math.max(1, options.maxDatasetsPerSession ?? DEFAULT_MAX_DATASETS_PER_SESSION)
    this.ttlMs = Math.max(1, options.ttlMs ?? DEFAULT_DATASET_TTL_MS)
    this.now = options.now ?? (() => Date.now())
  }

  put(sessionId: string, input: PublishDatasetInput): DatasetEnvelope {
    if (!sessionId) throw new Error('sessionId is required to publish a dataset')
    const now = this.now()
    this.pruneExpired(now)

    const id = input.id?.trim() || `ds_${this.nextId++}`
    if (!isValidDatasetId(id)) {
      throw new Error(`Invalid dataset id "${id}". Use 1-64 alphanumeric, ".", "_", or "-" characters.`)
    }

    const rawRows = Array.isArray(input.rows) ? input.rows : []
    let truncated = rawRows.length > this.maxRows
    let slicedRows = rawRows.slice(0, this.maxRows).map((r) => (isPlainRecord(r) ? r : { value: r }))

    // Enforce byte budget with binary search shrinking when necessary.
    if (slicedRows.length > 0 && estimateJsonBytes(slicedRows) > this.maxBytes) {
      truncated = true
      let lo = 0
      let hi = slicedRows.length
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        if (estimateJsonBytes(slicedRows.slice(0, mid)) <= this.maxBytes) {
          lo = mid
        } else {
          hi = mid - 1
        }
      }
      slicedRows = slicedRows.slice(0, lo)
    }

    const frozenRows = Object.freeze(slicedRows.map(freezeRow))
    const columns = inferDatasetColumns(frozenRows)
    const envelope: DatasetEnvelope = Object.freeze({
      id,
      title: input.title,
      source: input.source?.trim() || 'host:session',
      dataAsOf: input.dataAsOf?.trim() || new Date(now).toISOString(),
      rowCount: frozenRows.length,
      columns,
      truncated,
      rows: frozenRows,
    })

    let bucket = this.sessions.get(sessionId)
    if (!bucket) {
      bucket = new Map()
      this.sessions.set(sessionId, bucket)
    }

    // Re-insert so insertion order tracks recency alongside explicit lastAccessedAt.
    bucket.delete(id)
    bucket.set(id, {
      envelope,
      expiresAt: now + this.ttlMs,
      lastAccessedAt: now,
    })

    while (bucket.size > this.maxDatasetsPerSession) {
      let oldestKey: string | null = null
      let oldestTime = Infinity
      for (const [k, entry] of bucket.entries()) {
        if (entry.lastAccessedAt < oldestTime) {
          oldestTime = entry.lastAccessedAt
          oldestKey = k
        }
      }
      if (oldestKey === null) break
      bucket.delete(oldestKey)
    }

    return envelope
  }

  get(sessionId: string, id: string): DatasetEnvelope | undefined {
    const bucket = this.sessions.get(sessionId)
    if (!bucket) return undefined
    const entry = bucket.get(id)
    if (!entry) return undefined
    const now = this.now()
    if (entry.expiresAt <= now) {
      bucket.delete(id)
      if (bucket.size === 0) this.sessions.delete(sessionId)
      return undefined
    }
    entry.lastAccessedAt = now
    return entry.envelope
  }

  listSummaries(sessionId: string): DatasetSummary[] {
    const now = this.now()
    this.pruneExpired(now)
    const bucket = this.sessions.get(sessionId)
    if (!bucket) return []
    return Array.from(bucket.values()).map(({ envelope }) => ({
      id: envelope.id,
      title: envelope.title,
      source: envelope.source,
      dataAsOf: envelope.dataAsOf,
      rowCount: envelope.rowCount,
      columns: envelope.columns,
      truncated: envelope.truncated,
    }))
  }

  getRowMap(sessionId: string): Record<string, ReadonlyArray<Record<string, unknown>>> {
    const now = this.now()
    this.pruneExpired(now)
    const bucket = this.sessions.get(sessionId)
    const map: Record<string, ReadonlyArray<Record<string, unknown>>> = {}
    if (!bucket) return map
    for (const [id, entry] of bucket.entries()) {
      map[id] = entry.envelope.rows
    }
    return map
  }

  delete(sessionId: string, id: string): boolean {
    const bucket = this.sessions.get(sessionId)
    if (!bucket) return false
    const deleted = bucket.delete(id)
    if (bucket.size === 0) this.sessions.delete(sessionId)
    return deleted
  }

  clearSession(sessionId: string): void {
    this.sessions.delete(sessionId)
  }

  pruneExpired(now = this.now()): number {
    let removed = 0
    for (const [sessionId, bucket] of this.sessions.entries()) {
      for (const [id, entry] of bucket.entries()) {
        if (entry.expiresAt <= now) {
          bucket.delete(id)
          removed += 1
        }
      }
      if (bucket.size === 0) this.sessions.delete(sessionId)
    }
    return removed
  }
}

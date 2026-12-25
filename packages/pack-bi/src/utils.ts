import { z } from 'zod'

/** DeepSeek-harmonized, colorblind-conscious calm chart palette. */
export const CHART_PALETTE = ['#4d6bfe', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899']

export type MetricFormat = 'raw' | 'currency' | 'percent' | 'compact' | 'number'

export const metricFormatSchema = z.enum(['raw', 'currency', 'percent', 'compact'])

export function formatMetricValue(value: number | string, format?: MetricFormat): string {
  if (typeof value === 'string') return value
  if (!Number.isFinite(value)) return '—'
  switch (format) {
    case 'currency':
      if (Math.abs(value) >= 1_000_000) return `¥${(value / 10_000).toFixed(1)}万`
      return `¥${value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}`
    case 'percent':
      return `${value.toFixed(1)}%`
    case 'compact':
      if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
      if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}K`
      return value.toLocaleString('zh-CN', { maximumFractionDigits: 1 })
    default:
      return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  }
}

export function formatAxisTick(value: number, format?: MetricFormat): string {
  if (!Number.isFinite(value)) return '0'
  if (format === 'percent') return `${value.toFixed(value % 1 === 0 ? 0 : 1)}%`
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 1_000) return `${(value / 1_000).toFixed(value % 1000 === 0 ? 0 : 1)}K`
  if (abs > 0 && abs < 10 && value % 1 !== 0) return value.toFixed(1)
  return String(Math.round(value))
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '')
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`
  return str
}

export function downloadCsv(csv: string, filenameBase: string): void {
  try {
    if (typeof Blob !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${filenameBase.replace(/\s+/g, '_')}.csv`
      a.click()
      URL.revokeObjectURL(url)
    }
  } catch {
    // Ignore in headless tests.
  }
}

export const kpiItemSchema = z.object({
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  format: metricFormatSchema.optional(),
  delta: z.string().optional(),
  trend: z.enum(['up', 'down', 'flat']).optional(),
  sparkline: z.array(z.number()).optional(),
})

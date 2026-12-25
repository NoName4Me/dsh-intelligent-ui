import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PluginSettings, type ConfigFormLike, type ConfigFormSnapshotLike } from './PluginSettings.js'
import type { IntelligentUiConfigSnapshot } from '../shared.js'

function createMockForm(initial: ConfigFormSnapshotLike<IntelligentUiConfigSnapshot>) {
  let snapshot = initial
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }

  const form: ConfigFormLike<IntelligentUiConfigSnapshot> = {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set: vi.fn(async (field: string, value: unknown) => {
      if (snapshot.value) {
        snapshot = {
          ...snapshot,
          value: { ...snapshot.value, [field]: value } as IntelligentUiConfigSnapshot,
        }
        emit()
      }
      return true
    }),
    mutate: vi.fn(async (ops) => {
      if (snapshot.value) {
        const next: IntelligentUiConfigSnapshot = {
          ...snapshot.value,
          packs: { ...snapshot.value.packs },
        }
        for (const op of ops) {
          if (op.op === 'set' && op.path[0] === 'packs' && typeof op.path[1] === 'string') {
            next.packs[op.path[1]] = Boolean(op.value)
          }
        }
        snapshot = { ...snapshot, value: next }
        emit()
      }
      return true
    }),
  }
  return form
}

describe('PluginSettings (`plugins.bundle.config`)', () => {
  it('renders all 6 switches with expected default states', () => {
    const form = createMockForm({
      status: 'ready',
      writable: true,
      value: {
        enabled: true,
        promptMode: 'progressive',
        packs: { general: true, bi: true, devops: true },
        showSourceToggle: false,
      },
    })

    render(<PluginSettings form={form} />)

    expect(screen.getByRole('switch', { name: '启用智能 UI' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: '渐进式按需披露 (Progressive)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: '通用对话组件包 (general)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'BI 数据分析组件包 (bi)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'DevTools & Ops 研发运维组件包 (devops)' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: '显示「源码」调试按钮' })).toHaveAttribute('aria-checked', 'false')
  })

  it('calls form.set when toggling promptMode and showSourceToggle and displays 已保存', async () => {
    const form = createMockForm({
      status: 'ready',
      writable: true,
      value: {
        enabled: true,
        promptMode: 'progressive',
        packs: { general: true, bi: true, devops: true },
        showSourceToggle: false,
      },
    })

    render(<PluginSettings form={form} />)
    fireEvent.click(screen.getByRole('switch', { name: '渐进式按需披露 (Progressive)' }))
    await waitFor(() => {
      expect(form.set).toHaveBeenCalledWith('promptMode', 'full')
      expect(screen.getByText('已保存')).toBeInTheDocument()
    })
    expect(screen.getByRole('switch', { name: '渐进式按需披露 (Progressive)' })).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(screen.getByRole('switch', { name: '显示「源码」调试按钮' }))
    await waitFor(() => {
      expect(form.set).toHaveBeenCalledWith('showSourceToggle', true)
      expect(screen.getByText('已保存')).toBeInTheDocument()
    })
    expect(screen.getByRole('switch', { name: '显示「源码」调试按钮' })).toHaveAttribute('aria-checked', 'true')
  })

  it('calls form.mutate when toggling nested packs.bi and packs.devops', async () => {
    const form = createMockForm({
      status: 'ready',
      writable: true,
      value: {
        enabled: true,
        promptMode: 'progressive',
        packs: { general: true, bi: true, devops: true },
        showSourceToggle: false,
      },
    })

    render(<PluginSettings form={form} />)
    fireEvent.click(screen.getByRole('switch', { name: 'BI 数据分析组件包 (bi)' }))

    await waitFor(() => {
      expect(form.mutate).toHaveBeenCalledWith([{ op: 'set', path: ['packs', 'bi'], value: false }])
    })
    expect(screen.getByRole('switch', { name: 'BI 数据分析组件包 (bi)' })).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(screen.getByRole('switch', { name: 'DevTools & Ops 研发运维组件包 (devops)' }))

    await waitFor(() => {
      expect(form.mutate).toHaveBeenCalledWith([{ op: 'set', path: ['packs', 'devops'], value: false }])
    })
    expect(screen.getByRole('switch', { name: 'DevTools & Ops 研发运维组件包 (devops)' })).toHaveAttribute('aria-checked', 'false')
  })

  it('disables switches and shows 只读模式 notice when writable=false', () => {
    const form = createMockForm({
      status: 'ready',
      writable: false,
      value: {
        enabled: true,
        promptMode: 'progressive',
        packs: { general: true, bi: true, devops: true },
        showSourceToggle: false,
      },
    })

    render(<PluginSettings form={form} />)

    expect(screen.getByText('只读模式')).toBeInTheDocument()
    for (const sw of screen.getAllByRole('switch')) {
      expect(sw).toBeDisabled()
    }
  })
})

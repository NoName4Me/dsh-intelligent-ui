import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { extractReadableMarkdown, IntelligentUiRenderer, PackRegistry } from '@dsh-iui/core'
import { generalPack } from '@dsh-iui/pack-general'
import { biPack } from '@dsh-iui/pack-bi'
import { IntelligentUiFence } from './FenceRenderer.js'

describe('Plan B — Readable Markdown Copy, True Fullscreen, Conditional Reset, Hidden Source', () => {
  it('extractReadableMarkdown produces clean Markdown without raw JSX', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)
    registry.registerPack(biPack, true)

    const { container } = render(
      <IntelligentUiRenderer
        registry={registry}
        code={`<Stack>
  <Card title="儿童大脑发育">
    <Timeline items={[
      { time: "孕 3-4 周", title: "神经管形成", description: "脑和脊髓原基出现" }
    ]} />
  </Card>
  <KpiGrid items={[{ label: "季度 GMV", value: 1280000, format: "currency", delta: "+18%", trend: "up" }]} />
  <Checklist items={[{ label: "完成验收", checked: true }]} />
</Stack>`}
      />,
    )

    const md = extractReadableMarkdown(container)
    expect(md).toContain('### 儿童大脑发育')
    expect(md).toContain('孕 3-4 周 · 神经管形成')
    expect(md).toContain('季度 GMV')
    expect(md).toContain('- [x] 完成验收')
    expect(md).not.toContain('<Timeline')
    expect(md).not.toContain('<KpiGrid')
  })

  it('hides source toggle by default, copies live readable content, syncs state in fullscreen Portal, and resets cleanly', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)
    const copiedTexts: string[] = []
    const onCopyText = vi.fn((text: string) => copiedTexts.push(text))

    const code = `const [count, setCount] = useState(1)
<Card title="计数器">
  <Metric label="当前值" value={count} />
  <Button label="+1" onClick={() => setCount(count + 1)} />
</Card>`

    render(
      <IntelligentUiFence
        lang="dsh-ui"
        code={code}
        streaming={false}
        registry={registry}
        enabled={true}
        showSourceToggle={false}
        onCopyText={onCopyText}
      />,
    )

    // 1. Source button must NOT be rendered for regular users
    expect(screen.queryByRole('button', { name: '源码' })).toBeNull()
    // 2. Reset button is hidden until state is modified
    expect(screen.queryByRole('button', { name: '重置' })).toBeNull()

    // 3. Mutate state inline
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '重置' })).toBeInTheDocument()

    // 4. Copy exports readable Markdown reflecting LIVE state ("2"), NOT raw JSX
    fireEvent.click(screen.getByRole('button', { name: '复制内容' }))
    expect(onCopyText).toHaveBeenCalledTimes(1)
    expect(copiedTexts[0]).toContain('**当前值**: 2')
    expect(copiedTexts[0]).not.toContain('useState')

    // 5. Open true fullscreen Portal (rendered directly in document.body)
    fireEvent.click(screen.getByRole('button', { name: '全屏查看' }))
    const dialog = screen.getByRole('dialog', { name: '全屏查看' })
    expect(dialog.parentElement).toBe(document.body)
    expect(within(dialog).getByText('2')).toBeInTheDocument()

    // 6. Mutate inside fullscreen and exit via Escape -> inline view retains "3"
    fireEvent.click(within(dialog).getByRole('button', { name: '+1' }))
    expect(within(dialog).getByText('3')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('3')).toBeInTheDocument()

    // 7. Reset restores initial value "1" and hides Reset button
    fireEvent.click(screen.getByRole('button', { name: '重置' }))
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重置' })).toBeNull()
  })

  it('shows source toggle when developer mode enables showSourceToggle', () => {
    const registry = new PackRegistry()
    registry.registerPack(generalPack, true)

    render(
      <IntelligentUiFence
        lang="dsh-ui"
        code={`<Badge label="Dev" />`}
        streaming={false}
        registry={registry}
        enabled={true}
        showSourceToggle={true}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '源码' }))
    expect(screen.getByText('dsh-ui 源码')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '返回预览' })).toBeInTheDocument()
  })
})

import { useMemo, useState } from 'react'
import { z } from 'zod'
import { defineComponent } from '@dsh-iui/core'

export interface FileTreeNode {
  path: string
  name: string
  kind: 'dir' | 'file'
  status?: 'added' | 'modified' | 'deleted' | 'renamed' | 'warning'
  additions?: number
  deletions?: number
  note?: string
  children?: FileTreeNode[]
}

const fileTreeNodeSchema: z.ZodType<FileTreeNode> = z.lazy(() =>
  z.object({
    path: z.string(),
    name: z.string(),
    kind: z.enum(['dir', 'file']),
    status: z.enum(['added', 'modified', 'deleted', 'renamed', 'warning']).optional(),
    additions: z.number().int().nonnegative().optional(),
    deletions: z.number().int().nonnegative().optional(),
    note: z.string().optional(),
    children: z.array(fileTreeNodeSchema).optional(),
  }),
)

const STATUS_SHORT: Record<NonNullable<FileTreeNode['status']>, string> = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  warning: '!',
}

function collectDirPaths(nodes: FileTreeNode[]): string[] {
  const dirs: string[] = []
  for (const n of nodes) {
    if (n.kind === 'dir') {
      dirs.push(n.path)
      if (n.children) dirs.push(...collectDirPaths(n.children))
    }
  }
  return dirs
}

function summarizeDiff(nodes: FileTreeNode[]): { files: number; additions: number; deletions: number } {
  let files = 0
  let additions = 0
  let deletions = 0
  for (const n of nodes) {
    if (n.kind === 'file') {
      files += 1
      additions += n.additions ?? 0
      deletions += n.deletions ?? 0
    } else if (n.children) {
      const sub = summarizeDiff(n.children)
      files += sub.files
      additions += sub.additions
      deletions += sub.deletions
    }
  }
  return { files, additions, deletions }
}

function FileTreeView(props: {
  title?: string
  rootLabel?: string
  nodes: FileTreeNode[]
  onInspectFile: (node: FileTreeNode) => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [selectedPath, setSelectedPath] = useState<string | null>(null)

  const stats = useMemo(() => summarizeDiff(props.nodes), [props.nodes])
  const allDirPaths = useMemo(() => collectDirPaths(props.nodes), [props.nodes])

  const toggleDir = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const renderNodes = (nodes: FileTreeNode[], depth: number) =>
    nodes.map((node) => {
      const isDir = node.kind === 'dir'
      const isCollapsed = collapsed.has(node.path)
      const isSelected = selectedPath === node.path
      return (
        <div key={node.path}>
          <button
            type="button"
            aria-expanded={isDir ? !isCollapsed : undefined}
            className={`dsh-iui-filetree-row${isSelected ? ' dsh-iui-filetree-row--selected' : ''}`}
            style={{ paddingLeft: `${8 + depth * 16}px` }}
            onClick={() => {
              if (isDir) {
                toggleDir(node.path)
              } else {
                setSelectedPath(node.path)
                props.onInspectFile(node)
              }
            }}
          >
            <span className="dsh-iui-ops-mono" style={{ width: 12, textAlign: 'center', fontSize: 10, color: 'var(--dsh-iui-text-muted)', flexShrink: 0 }}>
              {isDir ? (isCollapsed ? '▸' : '▾') : '·'}
            </span>
            <span className={`dsh-iui-filetree-name${isDir ? ' dsh-iui-filetree-name--dir' : ''}`}>
              {node.name}{isDir ? '/' : ''}
            </span>
            {node.status && (
              <span className={`dsh-iui-filetree-status dsh-iui-filetree-status--${node.status}`}>
                {STATUS_SHORT[node.status]}
              </span>
            )}
            {node.note && <span className="dsh-iui-filetree-note">{node.note}</span>}
            {(node.additions !== undefined || node.deletions !== undefined) && (
              <span className="dsh-iui-filetree-diff">
                {node.additions !== undefined && node.additions > 0 && (
                  <span className="dsh-iui-filetree-add">+{node.additions}</span>
                )}
                {node.deletions !== undefined && node.deletions > 0 && (
                  <span className="dsh-iui-filetree-del">-{node.deletions}</span>
                )}
              </span>
            )}
          </button>
          {isDir && !isCollapsed && node.children && node.children.length > 0 && (
            <div>{renderNodes(node.children, depth + 1)}</div>
          )}
        </div>
      )
    })

  return (
    <div className="dsh-iui-ops-card">
      <div className="dsh-iui-ops-header">
        <div>
          <div className="dsh-iui-ops-title">{props.title ?? '变更文件树'}</div>
          <div className="dsh-iui-ops-subtitle dsh-iui-ops-mono">
            {props.rootLabel ? `${props.rootLabel} · ` : ''}{stats.files} files
            {stats.additions > 0 ? ` · +${stats.additions}` : ''}
            {stats.deletions > 0 ? ` · -${stats.deletions}` : ''}
          </div>
        </div>
        {allDirPaths.length > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
              onClick={() => setCollapsed(new Set())}
            >
              全部展开
            </button>
            <button
              type="button"
              className="dsh-iui-btn dsh-iui-btn--sm dsh-iui-btn--ghost"
              onClick={() => setCollapsed(new Set(allDirPaths))}
            >
              全部折叠
            </button>
          </div>
        )}
      </div>

      {props.nodes.length === 0 ? (
        <div className="dsh-iui-empty">No files</div>
      ) : (
        <div className="dsh-iui-filetree-list" role="tree" aria-label={props.title ?? 'File tree'}>
          {renderNodes(props.nodes, 0)}
        </div>
      )}
    </div>
  )
}

export const FileTree = defineComponent({
  name: 'FileTree',
  category: 'domain',
  description:
    'Interactive repository / PR change file tree with collapsible folders, diff +/- badges, status markers, and click-to-inspect file action.',
  acceptsChildren: false,
  props: z.object({
    title: z.string().optional(),
    rootLabel: z.string().optional(),
    nodes: z.array(fileTreeNodeSchema),
  }),
  render(props, ctx) {
    return (
      <FileTreeView
        title={props.title}
        rootLabel={props.rootLabel}
        nodes={props.nodes}
        onInspectFile={(node) => {
          ctx.emitAction(
            'devops.inspect_file',
            {
              path: node.path,
              name: node.name,
              status: node.status,
              additions: node.additions,
              deletions: node.deletions,
              note: node.note,
            },
            'FileTree',
          )
        }}
      />
    )
  },
})

'use client'

import {
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import type { DocTree } from '@/lib/types'
import { docTitle } from '@/lib/docs'

type Props = {
  tree: DocTree[]
  activeDocId: string | null
  onOpen: (id: string) => void
  onNewPage: (folderId: string | null) => void
  onNewFolder: (folderId: string | null) => void
  onRename: (id: string) => void
  onDelete: (id: string) => void
  onToggleFolder: (id: string) => void
}

const iconBtn =
  'flex h-6 w-6 items-center justify-center rounded text-neutral-400 hover:text-neutral-900'

export function Sidebar({
  tree,
  activeDocId,
  onOpen,
  onNewPage,
  onNewFolder,
  onRename,
  onDelete,
  onToggleFolder,
}: Props) {
  const row = (node: DocTree, depth: number) => {
    const pad = { marginLeft: depth * 14 }

    if (node.kind === 'folder') {
      return (
        <div key={node.id}>
          <div
            className="group flex items-center gap-0.5 rounded-md px-1 py-1 hover:bg-neutral-200/60"
            style={pad}
          >
            <button
              type="button"
              aria-label={node.collapsed ? 'Expand folder' : 'Collapse folder'}
              onClick={() => onToggleFolder(node.id)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-400 hover:text-neutral-900"
            >
              {node.collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <Folder className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-neutral-700">
              {node.title}
            </span>
            <span className="flex shrink-0 items-center gap-0.5 opacity-60 sm:opacity-0 sm:group-hover:opacity-100">
              <button
                type="button"
                aria-label="New page in folder"
                title="New page in folder"
                onClick={() => onNewPage(node.id)}
                className={iconBtn}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Rename folder"
                title="Rename"
                onClick={() => onRename(node.id)}
                className={iconBtn}
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label="Delete folder"
                title="Delete"
                onClick={() => onDelete(node.id)}
                className={iconBtn}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </span>
          </div>
          {!node.collapsed && (
            <div>{node.children.map((c) => row(c, depth + 1))}</div>
          )}
        </div>
      )
    }

    return (
      <div
        key={node.id}
        className={`group flex items-center gap-0.5 rounded-md px-1 py-1 ${
          activeDocId === node.id ? 'bg-neutral-200/80' : 'hover:bg-neutral-200/60'
        }`}
        style={pad}
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          <FileText
            className={`h-3.5 w-3.5 ${
              activeDocId === node.id ? 'text-neutral-700' : 'text-neutral-400'
            }`}
          />
        </span>
        <button
          type="button"
          onClick={() => onOpen(node.id)}
          className={`min-w-0 flex-1 truncate text-left text-[13px] ${
            activeDocId === node.id ? 'font-medium text-neutral-900' : 'text-neutral-700'
          }`}
        >
          {docTitle(node)}
        </button>
        <span className="flex shrink-0 items-center gap-0.5 opacity-60 sm:opacity-0 sm:group-hover:opacity-100">
          <button
            type="button"
            aria-label="Rename page"
            title="Rename"
            onClick={() => onRename(node.id)}
            className={iconBtn}
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            aria-label="Delete page"
            title="Delete"
            onClick={() => onDelete(node.id)}
            className={iconBtn}
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </span>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-neutral-50">
      <div className="flex items-center gap-1 px-3 pb-2 pt-3">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
          Pages
        </span>
        <button
          type="button"
          aria-label="New page"
          title="New page"
          onClick={() => onNewPage(null)}
          className={iconBtn}
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="New folder"
          title="New folder"
          onClick={() => onNewFolder(null)}
          className={iconBtn}
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4">
        {tree.length === 0 ? (
          <p className="px-2 py-4 text-[13px] text-neutral-400">
            No pages yet — create one with ＋.
          </p>
        ) : (
          tree.map((t) => row(t, 0))
        )}
      </nav>
      <p className="border-t border-neutral-200 px-3 py-2 text-[11px] leading-4 text-neutral-400">
        Saves to this browser (localStorage). Accounts & sync come later.
      </p>
    </div>
  )
}
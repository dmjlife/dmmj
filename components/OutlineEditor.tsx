'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  IndentDecrease,
  IndentIncrease,
  RotateCcw,
  ZoomIn,
} from 'lucide-react'
import { AutoTextarea } from '@/components/AutoTextarea'
import { seedRoot } from '@/lib/seed'
import * as op from '@/lib/ops'
import { clearDoc, loadDoc, saveDoc } from '@/lib/storage'
import type { FocusSpec, ONode } from '@/lib/types'
import { findNode, findPath, patchTree, visibleRows } from '@/lib/tree'
import type { FlatRow } from '@/lib/tree'

const isMod = (e: ReactKeyboardEvent) => e.metaKey || e.ctrlKey

export default function OutlineEditor() {
  const [root, setRoot] = useState<ONode | null>(null)
  const [zoomId, setZoomId] = useState<string | null>(null)
  const [focusSpec, setFocusSpec] = useState<FocusSpec | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const refs = useRef(new Map<string, HTMLTextAreaElement>())

  // ---- load once, on the client (localStorage is not available during SSR) ----
  useEffect(() => {
    const loaded = loadDoc()
    setRoot(loaded?.root ?? seedRoot())
    setZoomId(loaded?.zoomId ?? null)
  }, [])

  // ---- debounced autosave ----
  useEffect(() => {
    if (!root) return
    const t = setTimeout(() => saveDoc(root, zoomId), 300)
    return () => clearTimeout(t)
  }, [root, zoomId])

  const start = useMemo(() => {
    if (!root) return null
    return (zoomId ? findNode(root, zoomId) : root) ?? root
  }, [root, zoomId])

  const rows = useMemo(() => (start ? visibleRows(start) : []), [start])

  const crumbs = useMemo(() => {
    if (!root || !zoomId) return [] as ONode[]
    const path = findPath(root, zoomId)
    return path ? path.slice(1, -1) : [] // ancestors between the true root and the zoomed node
  }, [root, zoomId])

  // ---- move the caret after structural operations ----
  useEffect(() => {
    if (!focusSpec) return
    const key = focusSpec.note ? `${focusSpec.id}:note` : focusSpec.id
    const el = refs.current.get(key)
    if (el) {
      el.focus()
      const pos = focusSpec.pos === 'end' ? el.value.length : Math.min(focusSpec.pos, el.value.length)
      el.setSelectionRange(pos, pos)
    }
    setFocusSpec(null)
  }, [focusSpec])

  const reg = (key: string) => (el: HTMLTextAreaElement | null) => {
    if (el) refs.current.set(key, el)
    else refs.current.delete(key)
  }

  if (!root || !start) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-neutral-400">Loading…</main>
    )
  }

  const ctx: op.Ctx = { root, zoomId }

  const apply = (res: op.OpResult) => {
    if (!res) return
    setRoot(res.root)
    if (res.focus) setFocusSpec(res.focus)
  }

  const setNodeText = (id: string, text: string) => setRoot(patchTree(root, id, { text }))
  const setNodeNote = (id: string, note: string) => setRoot(patchTree(root, id, { note }))

  const zoomIn = (id: string) => {
    if (!findNode(root, id)) return
    setZoomId(id)
    setFocusSpec({ id, pos: 'end' }) // focus the new page title
  }

  const zoomOut = () => {
    setZoomId(null)
    setFocusSpec({ id: root.id, pos: 'end' })
  }

  const reset = () => {
    if (!confirm('Reset the outline to the welcome content? Your current outline will be deleted.')) return
    clearDoc()
    setRoot(seedRoot())
    setZoomId(null)
  }

  // ---- keyboard: bullets ----
  const onRowKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>, row: FlatRow) => {
    if (e.nativeEvent.isComposing) return // don't hijack IME (CJK) input
    const el = e.currentTarget
    const caret = el.selectionStart ?? 0
    const value = el.value
    const hasSelection = el.selectionStart !== el.selectionEnd
    const id = row.node.id

    if (e.key === 'Enter' && !e.shiftKey && !isMod(e)) {
      e.preventDefault()
      apply(op.split(ctx, id, caret))
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      apply(e.shiftKey ? op.outdent(ctx, id, caret) : op.indent(ctx, id, caret))
      return
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      apply(op.moveWithinParent(ctx, id, e.key === 'ArrowUp' ? -1 : 1, caret))
      return
    }
    if (isMod(e) && e.key === 'Enter') {
      e.preventDefault()
      apply(op.toggleDone(ctx, id))
      return
    }
    if (isMod(e) && e.key.toLowerCase() === 'j') {
      e.preventDefault()
      apply(op.addNote(ctx, id))
      return
    }
    if (e.key === 'Backspace' && !hasSelection && !isMod(e) && !e.altKey && caret === 0) {
      const res = value === '' ? op.removeEmpty(ctx, id) : op.mergeBackspace(ctx, id)
      if (res) {
        e.preventDefault()
        apply(res)
      }
      return
    }
    if (e.key === 'ArrowUp' && !value.slice(0, caret).includes('\n')) {
      const i = rows.findIndex((r) => r.node.id === id)
      if (i > 0) {
        e.preventDefault()
        setFocusSpec({ id: rows[i - 1].node.id, pos: 'end' })
      }
      return
    }
    if (e.key === 'ArrowDown' && !value.slice(caret).includes('\n')) {
      const i = rows.findIndex((r) => r.node.id === id)
      if (i >= 0 && i < rows.length - 1) {
        e.preventDefault()
        setFocusSpec({ id: rows[i + 1].node.id, pos: 0 })
      }
      return
    }
    if (e.key === 'Escape' && zoomId) {
      e.preventDefault()
      zoomOut()
    }
  }

  // ---- keyboard: notes ----
  const onNoteKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>, row: FlatRow) => {
    if (e.nativeEvent.isComposing) return
    const el = e.currentTarget
    const id = row.node.id
    if (e.key === 'Escape') {
      e.preventDefault()
      setFocusSpec({ id, pos: 'end' })
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      setFocusSpec({ id, pos: 0 })
      return
    }
    if (
      e.key === 'Backspace' &&
      el.value === '' &&
      el.selectionStart === 0 &&
      el.selectionEnd === 0
    ) {
      e.preventDefault()
      apply(op.deleteNote(ctx, id))
    }
  }

  // ---- keyboard: title ----
  const onTitleKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey && !isMod(e)) {
      e.preventDefault()
      if (rows.length > 0) setFocusSpec({ id: rows[0].node.id, pos: 'end' })
      else apply(op.appendChild(ctx))
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (rows.length > 0) setFocusSpec({ id: rows[0].node.id, pos: 'end' })
    }
  }

  // ---- mobile toolbar ----
  const act = (f: (c: op.Ctx, id: string, caret: number) => op.OpResult) => {
    if (!activeId) return
    const el = refs.current.get(activeId)
    const caret = el ? el.value.length : 0
    apply(f(ctx, activeId, caret))
  }

  const ToolButton = ({
    label,
    onClick,
    disabled,
    children,
  }: {
    label: string
    onClick: () => void
    disabled?: boolean
    children: ReactNode
  }) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      // keep the textarea's focus (and activeId) when tapping toolbar buttons
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-600 transition hover:bg-neutral-100 disabled:opacity-30"
    >
      {children}
    </button>
  )

  return (
    <div className="min-h-dvh bg-white">
      <header className="sticky top-0 z-10 border-b border-neutral-100 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2.5">
          <span className="text-sm font-semibold tracking-tight">DMMJ</span>
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">
            outliner · saves locally
          </span>
          <span className="ml-auto hidden text-[11px] text-neutral-400 sm:block">
            public build — accounts & sync coming
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-24 pt-6">
        {zoomId && (
          <nav className="mb-2 flex items-center gap-1 text-[13px] text-neutral-400">
            <button
              type="button"
              onClick={zoomOut}
              className="flex items-center gap-0.5 rounded px-1 py-0.5 hover:bg-neutral-100 hover:text-neutral-700"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>All</span>
            </button>
            {crumbs.map((n) => (
              <span key={n.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoomId(n.id)}
                  className="max-w-[12rem] truncate rounded px-1 py-0.5 hover:bg-neutral-100 hover:text-neutral-700"
                >
                  {n.text || 'Untitled'}
                </button>
                <span className="text-neutral-300">/</span>
              </span>
            ))}
          </nav>
        )}

        <AutoTextarea
          textareaRef={reg(start.id)}
          value={start.text}
          placeholder="Untitled"
          onChange={(e) => setNodeText(start.id, e.target.value)}
          onKeyDown={onTitleKey}
          className="text-[22px] font-semibold leading-8 tracking-tight"
        />

        <div className="mt-3 space-y-0.5">
          {rows.map((row) => {
            const n = row.node
            const hasChildren = n.children.length > 0
            return (
              <div
                key={n.id}
                className={`group relative flex items-start rounded-md px-1 ${
                  activeId === n.id ? 'bg-neutral-100/70' : ''
                }`}
                style={{ paddingLeft: row.depth * 22 }}
                onClick={(e) => {
                  if ((e.target as HTMLElement).tagName === 'TEXTAREA') return
                  const el2 = refs.current.get(n.id)
                  if (el2) {
                    el2.focus()
                    const p = el2.value.length
                    el2.setSelectionRange(p, p)
                  }
                }}
              >
                {row.depth > 0 &&
                  Array.from({ length: row.depth }).map((_, i) => (
                    <span
                      key={i}
                      aria-hidden
                      className="pointer-events-none absolute bottom-0 top-0 w-px bg-neutral-100"
                      style={{ left: 10 + i * 22 }}
                    />
                  ))}

                <div className="flex w-[42px] shrink-0 items-start pt-[8px]">
                  {hasChildren ? (
                    <button
                      type="button"
                      aria-label={n.collapsed ? 'Expand' : 'Collapse'}
                      onClick={(e) => {
                        e.stopPropagation()
                        apply(op.toggleCollapse(ctx, n.id))
                      }}
                      className="mt-[2px] flex h-[14px] w-[14px] items-center justify-center rounded text-neutral-400 hover:text-neutral-900"
                    >
                      {n.collapsed ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : (
                    <span className="mt-[2px] h-[14px] w-[14px]" aria-hidden />
                  )}
                  <button
                    type="button"
                    aria-label="Toggle done"
                    title="Done (Cmd/Ctrl+Enter)"
                    onClick={(e) => {
                      e.stopPropagation()
                      apply(op.toggleDone(ctx, n.id))
                    }}
                    className={`mt-[6px] ml-[6px] h-[7px] w-[7px] shrink-0 rounded-full border transition-colors ${
                      n.done
                        ? 'border-emerald-500 bg-emerald-500'
                        : hasChildren
                          ? 'border-neutral-500 bg-neutral-500 hover:border-neutral-800'
                          : 'border-neutral-300 bg-transparent hover:border-neutral-600'
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1 pt-[3px]">
                  <AutoTextarea
                    textareaRef={reg(n.id)}
                    value={n.text}
                    placeholder="…"
                    onChange={(e) => setNodeText(n.id, e.target.value)}
                    onKeyDown={(e) => onRowKey(e, row)}
                    onFocus={() => setActiveId(n.id)}
                    className={`text-[16px] leading-6 ${
                      n.done ? 'text-neutral-400 line-through decoration-neutral-300' : 'text-neutral-900'
                    }`}
                  />
                  {n.note !== undefined && (
                    <AutoTextarea
                      textareaRef={reg(`${n.id}:note`)}
                      value={n.note}
                      placeholder="note…"
                      onChange={(e) => setNodeNote(n.id, e.target.value)}
                      onKeyDown={(e) => onNoteKey(e, row)}
                      onFocus={() => setActiveId(n.id)}
                      className="mt-[2px] text-[16px] leading-6 text-neutral-400"
                    />
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Zoom into bullet"
                  title="Zoom"
                  onClick={(e) => {
                    e.stopPropagation()
                    zoomIn(n.id)
                  }}
                  className="mr-1 mt-[9px] h-4 w-4 shrink-0 text-neutral-400 opacity-60 transition hover:text-neutral-900 sm:opacity-0 sm:group-hover:opacity-60"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })}
        </div>

        {rows.length === 0 && (
          <button
            type="button"
            onClick={() => apply(op.appendChild(ctx))}
            className="mt-4 rounded-lg border border-dashed border-neutral-300 px-4 py-2 text-sm text-neutral-500 hover:bg-neutral-50"
          >
            Add your first bullet
          </button>
        )}
      </main>

      {/* mobile editing toolbar */}
      <div className="fixed inset-x-0 bottom-0 z-20 flex justify-center pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:hidden">
        <div className="flex items-center gap-0.5 rounded-2xl border border-neutral-200 bg-white/95 px-1.5 py-1 shadow-lg">
          <ToolButton label="New bullet below" disabled={!activeId} onClick={() => act(op.split)}>
            <CornerDownLeft className="h-4 w-4" />
          </ToolButton>
          <ToolButton label="Indent" disabled={!activeId} onClick={() => act(op.indent)}>
            <IndentIncrease className="h-4 w-4" />
          </ToolButton>
          <ToolButton label="Outdent" disabled={!activeId} onClick={() => act(op.outdent)}>
            <IndentDecrease className="h-4 w-4" />
          </ToolButton>
          <ToolButton
            label="Move up"
            disabled={!activeId}
            onClick={() => act((c, id, caret) => op.moveWithinParent(c, id, -1, caret))}
          >
            <ArrowUp className="h-4 w-4" />
          </ToolButton>
          <ToolButton
            label="Move down"
            disabled={!activeId}
            onClick={() => act((c, id, caret) => op.moveWithinParent(c, id, 1, caret))}
          >
            <ArrowDown className="h-4 w-4" />
          </ToolButton>
          <ToolButton
            label="Toggle done"
            disabled={!activeId}
            onClick={() => act((c, id) => op.toggleDone(c, id))}
          >
            <Check className="h-4 w-4" />
          </ToolButton>
        </div>
      </div>

      <footer className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-28 pt-8 text-xs text-neutral-400 sm:pb-10">
        <span className="hidden md:inline">
          Enter new bullet · Tab / Shift+Tab indent · Alt+↑↓ move · Cmd/Ctrl+Enter done · Cmd/Ctrl+J
          note · Esc zoom out
        </span>
        <span className="md:hidden">Tap a bullet, then use the toolbar.</span>
        <button
          type="button"
          onClick={reset}
          className="ml-auto flex items-center gap-1 rounded px-1 py-0.5 hover:text-neutral-600"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </footer>
    </div>
  )
}
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  ClipboardEvent as ReactClipboardEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Loader2,
  Menu,
  Mic,
  Palette,
  RotateCcw,
  Sparkles,
  StickyNote,
  Underline,
  X,
  ZoomIn,
  Link2,
  Type,
  Heading1,
  Heading2,
  Heading3,
  List,
} from 'lucide-react'
import { AutoEditable } from '@/components/AutoEditable'
import { AutoTextarea } from '@/components/AutoTextarea'
import { FlashingCaret } from '@/components/FlashingCaret'
import { Sidebar } from '@/components/Sidebar'
import * as op from '@/lib/ops'
import { clearWorkspace, loadWorkspace, saveWorkspace } from '@/lib/storage'
import { seedWorkspace } from '@/lib/seed'
import { plainText, sanitizeHTML } from '@/lib/html'
import {
  caretAtEnd,
  caretAtStart,
  getCaretPlainOffset,
  setCaretAtPlainOffset,
  splitHTMLAtCaret,
} from '@/lib/caret'
import { NeonPanel } from '@/components/neon/NeonPanel'
import { useNeon } from '@/components/neon/SyncProvider'
import { WorkspaceLive } from '@/components/neon/WorkspaceLive'
import { useWorkspaceSync } from '@/lib/client/useWorkspaceSync'
import { authedFetch, authedJson } from '@/lib/client/network'
import { compressImage, compressImageBlob } from '@/lib/image'
import {
  docTitle,
  findFirstDoc,
  findTree,
  insertInto,
  newDoc,
  newFolder,
  removeFromTree,
  setFolderTitle,
  toggleFolder,
  updateDoc,
} from '@/lib/docs'
import type { BlockSize, BulletStyle, FocusSpec, ONode, Workspace } from '@/lib/types'
import { findNode, findPath, mkNode, patchTree, visibleRows, withChildren } from '@/lib/tree'
import type { FlatRow } from '@/lib/tree'

const isMod = (e: ReactKeyboardEvent) => e.metaKey || e.ctrlKey

/** Brain Dump recordings stop automatically after this long (keeps the
 * base64 payload comfortably under Vercel's 4.5 MB request-body cap). */
const MAX_DUMP_SECONDS = 240

const dumpClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const COLORS = ['#dc2626', '#ea580c', '#d97706', '#16a34a', '#2563eb', '#7c3aed', '#db2777', '#525252']
const BULLETS: { value?: BulletStyle; label: string }[] = [
  { value: undefined, label: 'Auto' },
  { value: 'dot', label: '●' },
  { value: 'ring', label: '○' },
  { value: 'star', label: '★' },
  { value: 'chevron', label: '›' },
  { value: 'none', label: '—' },
]

/** Font size classes for text blocks (headline sizes). Bullets stay 16px. */
const SIZE_CLASS: Record<BlockSize, string> = {
  lg: 'text-[24px] font-bold leading-[32px]',
  md: 'text-[20px] font-semibold leading-[28px]',
  sm: 'text-[17px] font-semibold leading-[25px]',
}

/** Block presets shared by the slash menu, style popover and mobile toolbar. */
const BLOCKS: { label: string; slash: string; patch: Partial<ONode> }[] = [
  { label: 'Text', slash: 'Text — paragraph', patch: { type: 'text', size: undefined, bullet: undefined } },
  { label: 'H1', slash: 'H1 — large heading', patch: { type: 'text', size: 'lg', bullet: undefined } },
  { label: 'H2', slash: 'H2 — medium heading', patch: { type: 'text', size: 'md', bullet: undefined } },
  { label: 'H3', slash: 'H3 — small heading', patch: { type: 'text', size: 'sm', bullet: undefined } },
  { label: 'Bullet', slash: 'Bullet — list item', patch: { type: undefined, size: undefined } },
]

/** The palette popover's current-block label for a node. */
const blockLabelOf = (n: ONode): string =>
  n.type !== 'text'
    ? 'Bullet'
    : n.size === 'lg'
      ? 'H1'
      : n.size === 'md'
        ? 'H2'
        : n.size === 'sm'
          ? 'H3'
          : 'Text'

type MenuState = { kind: 'style' | 'image'; id: string; x: number; y: number }
type SlashState = { id: string; x: number; y: number; query: string; sel: number }

/** The zoomed page as plain text (for the AI Gateway summarizer). */
function outlineToText(node: ONode, depth = 0): string {
  const line = '  '.repeat(depth) + (plainText(node.text) || '…') + (node.done ? '  [done]' : '')
  return [line, ...node.children.flatMap((c) => [outlineToText(c, depth + 1)])].join('\n')
}

export default function OutlineEditor() {
  const [ws, setWs] = useState<Workspace | null>(null)
  const [focusSpec, setFocusSpec] = useState<FocusSpec | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [slash, setSlash] = useState<SlashState | null>(null)
  const [imageViewer, setImageViewer] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [saveWarn, setSaveWarn] = useState(false)
  const refs = useRef(new Map<string, HTMLElement>())
  const fileInput = useRef<HTMLInputElement | null>(null)
  const uploadTarget = useRef<string | null>(null)

  // ---- Brain Dump: voice → OpenRouter → nested items ----
  const [dump, setDump] = useState<{ state: 'recording' | 'sending'; seconds: number } | null>(null)
  const dumpRecorder = useRef<MediaRecorder | null>(null)
  const dumpChunks = useRef<Blob[]>([])
  const dumpStream = useRef<MediaStream | null>(null)
  const dumpTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const dumpStart = useRef(0)

  // ---- load once, on the client ----
  useEffect(() => {
    setWs(loadWorkspace() ?? seedWorkspace())
  }, [])

  // ---- debounced autosave ----
  useEffect(() => {
    if (!ws) return
    const t = setTimeout(() => setSaveWarn(!saveWorkspace(ws)), 300)
    return () => clearTimeout(t)
  }, [ws])

  const doc = useMemo(() => {
    if (!ws || !ws.activeDocId) return null
    const t = findTree(ws.tree, ws.activeDocId)
    return t && t.kind === 'doc' ? t : null
  }, [ws])

  const rootNode = doc?.root ?? null
  const zoomId = doc?.zoomId ?? null

  const start = useMemo(() => {
    if (!rootNode) return null
    return (zoomId ? findNode(rootNode, zoomId) : rootNode) ?? rootNode
  }, [rootNode, zoomId])

  const rows = useMemo(() => (start ? visibleRows(start) : []), [start])

  const crumbs = useMemo(() => {
    if (!rootNode || !zoomId) return [] as ONode[]
    const path = findPath(rootNode, zoomId)
    return path ? path.slice(1, -1) : []
  }, [rootNode, zoomId])

  // ---- caret after structural operations ----
  useEffect(() => {
    if (!focusSpec) return
    const spec = focusSpec
    const key = spec.title ? `${spec.id}:title` : spec.note ? `${spec.id}:note` : spec.id
    const el = refs.current.get(key)
    if (el) {
      if (el instanceof HTMLTextAreaElement) {
        el.focus()
        const pos = spec.pos === 'end' ? el.value.length : Math.min(spec.pos, el.value.length)
        el.setSelectionRange(pos, pos)
      } else {
        setCaretAtPlainOffset(el, spec.pos)
      }
    }
    setFocusSpec(null)
  }, [focusSpec])

  // ---- image viewer: Esc closes ----
  useEffect(() => {
    if (!imageViewer) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setImageViewer(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [imageViewer])

  // ---- Neon: Postgres workspace sync + Realtime (no-ops when signed out) ----
  const { user: neonUser } = useNeon()
  const sync = useWorkspaceSync(ws, setWs)

  const reg = (key: string) => (el: HTMLElement | null) => {
    if (el) refs.current.set(key, el)
    else refs.current.delete(key)
  }

  if (!ws) {
    return <main className="mx-auto max-w-3xl px-4 py-10 text-sm text-neutral-400">Loading…</main>
  }

  // ---- workspace mutation helpers ----
  const setTreeFn = (fn: (t: Workspace['tree']) => Workspace['tree']) =>
    setWs((w) => (w ? { ...w, tree: fn(w.tree) } : w))

  const setRoot = (newRoot: ONode) => {
    if (!doc) return
    setTreeFn((t) => updateDoc(t, doc.id, (d) => ({ ...d, root: newRoot })))
  }

  const setZoom = (z: string | null) => {
    if (!doc) return
    setTreeFn((t) => updateDoc(t, doc.id, (d) => ({ ...d, zoomId: z })))
  }

  const openDoc = (id: string) => {
    setWs((w) => (w ? { ...w, activeDocId: id } : w))
    setSidebarOpen(false)
    setFocusSpec({ id, pos: 'end', title: true })
  }

  const addPage = (folderId: string | null) => {
    const d = newDoc()
    setWs((w) => (w ? { ...w, tree: insertInto(w.tree, folderId, d), activeDocId: d.id } : w))
    setSidebarOpen(false)
    setFocusSpec({ id: d.root.id, pos: 'end', title: true })
  }

  const addFolder = (folderId: string | null) => {
    const title = prompt('Folder name', 'New folder')?.trim()
    if (!title) return
    setTreeFn((t) => insertInto(t, folderId, newFolder(title)))
  }

  const renameItem = (id: string) => {
    const t = findTree(ws.tree, id)
    if (!t) return
    if (t.kind === 'folder') {
      const title = prompt('Folder name', t.title)?.trim()
      if (!title) return
      setTreeFn((tree) => setFolderTitle(tree, id, title))
    } else {
      const title = prompt('Page name', docTitle(t))?.trim()
      if (!title) return
      setTreeFn((tree) => updateDoc(tree, id, (d) => ({ ...d, root: { ...d.root, text: title } })))
      if (id === ws.activeDocId) setFocusSpec({ id: t.root.id, pos: 'end', title: true })
    }
  }

  const deleteItem = (id: string) => {
    const t = findTree(ws.tree, id)
    if (!t) return
    const what = t.kind === 'folder' ? `folder "${t.title}" and everything in it` : `page "${docTitle(t)}"`
    if (!confirm(`Delete ${what}?`)) return
    setWs((w) => {
      if (!w) return w
      const tree = removeFromTree(w.tree, id)
      if (id === w.activeDocId) {
        const first = findFirstDoc(tree)
        return { tree, activeDocId: first ? first.id : null }
      }
      return { ...w, tree }
    })
    setMenu(null)
  }

  // ---- outline helpers ----
  const apply = (res: op.OpResult) => {
    if (!res) return
    if (res.root) setRoot(res.root)
    if (res.focus) setFocusSpec(res.focus)
  }

  const ctx: op.Ctx = { root: rootNode ?? { id: '', text: '', children: [] }, zoomId }

  /** The node the caret is on (null when none / title). */
  const activeNode = rootNode && activeId ? findNode(rootNode, activeId) : null

  const setNodeText = (id: string, text: string) => rootNode && setRoot(patchTree(rootNode, id, { text }))
  const setNodeNote = (id: string, note: string) => rootNode && setRoot(patchTree(rootNode, id, { note }))
  const setNodePatch = (id: string, patch: Partial<ONode>) => rootNode && setRoot(patchTree(rootNode, id, patch))

  const zoomIn = (id: string) => {
    setZoom(id)
    setFocusSpec({ id, pos: 'end', title: true })
  }
  const zoomOut = () => {
    setZoom(null)
    if (rootNode) setFocusSpec({ id: start?.id ?? rootNode.id, pos: 'end', title: true })
  }

  const reset = () => {
    if (!confirm('Reset to the welcome workspace? Everything you created will be deleted.')) return
    clearWorkspace()
    setWs(seedWorkspace())
    setZoom(null)
  }

  // ---- inline styling ----
  const styleCmd = (cmd: 'bold' | 'italic' | 'underline', id?: string | null) => {
    const target = id ?? activeId
    if (!target) return
    const el = refs.current.get(target)
    if (!el || !(el instanceof HTMLDivElement)) return
    el.focus()
    document.execCommand(cmd, false)
    setNodeText(target, sanitizeHTML(el.innerHTML))
  }

  const syncFromDOM = (id: string) => {
    const el = refs.current.get(id)
    if (el && el instanceof HTMLDivElement) setNodeText(id, sanitizeHTML(el.innerHTML))
  }

  const doSplit = (id: string) => {
    const el = refs.current.get(id)
    if (!el || !(el instanceof HTMLDivElement)) return
    const parts = splitHTMLAtCaret(el)
    if (!parts) return
    apply(op.splitHTML(ctx, id, parts.before, parts.after))
  }

  // ---- images ----
  const setImage = (id: string, src: string | null) => setNodePatch(id, src ? { image: { src } } : { image: undefined })

  const addImageFile = (id: string, file: File) => {
    if (!neonUser) {
      compressImage(file)
        .then((src) => setImage(id, src))
        .catch(() => alert('Could not load that image.'))
      return
    }
    // Signed in → store the compressed image in the Neon `uploads` bucket and
    // keep only its URL in the workspace (so every device can render it).
    void (async () => {
      try {
        const blob = await compressImageBlob(file)
        const fd = new FormData()
        fd.set('file', new File([blob], 'image.jpg', { type: blob.type || 'image/jpeg' }))
        const res = await authedFetch('/api/uploads', { method: 'POST', body: fd })
        if (!res) return // signed out mid-flight
        if (!res.ok) throw new Error(`upload failed (${res.status})`)
        const { url } = (await res.json()) as { key: string; url: string }
        setImage(id, url)
      } catch (err) {
        console.warn('[uploads] image upload failed; storing it inline instead', err)
        compressImage(file)
          .then((src) => setImage(id, src))
          .catch(() => alert('Could not load that image.'))
      }
    })()
  }

  const onFilePicked = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    const id = uploadTarget.current
    if (f && id) addImageFile(id, f)
    e.target.value = ''
  }

  // ---- Brain Dump: record with MediaRecorder, POST the audio to
  // /api/brain-dump (OpenRouter STT + structuring), insert the items ----
  const teardownDump = () => {
    if (dumpTimer.current) {
      clearInterval(dumpTimer.current)
      dumpTimer.current = null
    }
    dumpStream.current?.getTracks().forEach((t) => t.stop())
    dumpStream.current = null
  }

  const finishDump = async (blob: Blob, format: string) => {
    setDump({ state: 'sending', seconds: 0 })
    try {
      if (!doc || !start) return
      const buf = new Uint8Array(await blob.arrayBuffer())
      let bin = ''
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
      const res = await authedJson('/api/brain-dump', { audio: btoa(bin), format })
      if (!res) {
        // signed out — authedJson returns null without a session token
        alert('Sign in to use Brain Dump (it calls the OpenRouter API from the server).')
        return
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { detail?: string; error?: string } | null
        alert(body?.detail ?? body?.error ?? `Brain Dump failed (${res.status}).`)
        return
      }
      const body = (await res.json()) as { items: { text: string; depth: number }[] }
      if (!body.items.length) return

      // Flat {text, depth} list → nested ONodes (lastAt[d] = last node at depth d).
      const roots: ONode[] = []
      const lastAt: (ONode | undefined)[] = []
      let prevDepth = 0
      for (const it of body.items) {
        const depth = Math.max(0, Math.min(it.depth, prevDepth + 1))
        const node = mkNode({ text: it.text })
        const parent = depth > 0 ? lastAt[depth - 1] : undefined
        if (parent) parent.children.push(node)
        else roots.push(node)
        lastAt.length = depth + 1
        lastAt[depth] = node
        prevDepth = depth
      }
      // Just the items — no wrapper, no timestamp, no transcript note.
      // Functional update, so edits made while the request was in flight are
      // preserved (same pattern as the /ai slash command).
      const pageId = start.id
      setTreeFn((tree) =>
        doc
          ? updateDoc(tree, doc.id, (d) => ({
              ...d,
              root: withChildren(d.root, pageId, (cs) => [...cs, ...roots]),
            }))
          : tree,
      )
      if (roots[0]) setFocusSpec({ id: roots[0].id, pos: 0 })
    } catch (err) {
      // The @neon/auth wrapper throws AuthApiError on HTTP failures
      // (e.g. a mint token that expired mid-flight).
      console.error('[brain-dump] failed:', err)
      alert('Brain Dump failed — try again.')
    } finally {
      setDump(null)
    }
  }

  const toggleDump = () => {
    if (dump?.state === 'sending') return
    if (dump?.state === 'recording') {
      dumpRecorder.current?.stop() // onstop → teardown + finishDump
      return
    }
    if (!doc || !start) return
    // The OpenRouter key lives on the server, so the request must be signed.
    if (!neonUser) {
      alert('Sign in to use Brain Dump (it calls the OpenRouter API from the server).')
      return
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      alert('Audio recording is not supported in this browser.')
      return
    }
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        // webm/opus on Chrome/Android/Firefox, mp4/aac on iOS Safari.
        const mimes: [string, string][] = [
          ['audio/webm;codecs=opus', 'webm'],
          ['audio/webm', 'webm'],
          ['audio/mp4', 'mp4'],
          ['audio/aac', 'aac'],
          ['audio/ogg;codecs=opus', 'ogg'],
        ]
        const hit = mimes.find(([m]) => MediaRecorder.isTypeSupported(m))
        const rec = new MediaRecorder(stream, hit ? { mimeType: hit[0], audioBitsPerSecond: 32_000 } : undefined)
        dumpStream.current = stream
        dumpRecorder.current = rec
        dumpChunks.current = []
        const format = hit?.[1] ?? (rec.mimeType.startsWith('audio/mp4') ? 'mp4' : 'webm')
        rec.ondataavailable = (e) => {
          if (e.data.size) dumpChunks.current.push(e.data)
        }
        rec.onstop = () => {
          teardownDump()
          dumpRecorder.current = null
          const blob = new Blob(dumpChunks.current, { type: rec.mimeType || 'audio/webm' })
          dumpChunks.current = []
          if (!blob.size) {
            setDump(null)
            return
          }
          void finishDump(blob, format)
        }
        rec.start(500)
        dumpStart.current = Date.now()
        setDump({ state: 'recording', seconds: 0 })
        dumpTimer.current = setInterval(() => {
          const secs = Math.floor((Date.now() - dumpStart.current) / 1000)
          setDump((d) => (d && d.state === 'recording' ? { ...d, seconds: secs } : d))
          if (secs >= MAX_DUMP_SECONDS) dumpRecorder.current?.stop()
        }, 1000)
      } catch (err) {
        teardownDump()
        setDump(null)
        alert(
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone permission was denied.'
            : 'Could not start recording — check microphone access.',
        )
      }
    })()
  }

  // ---- input sync + slash menu ----
  const onRowInput = (el: HTMLDivElement, id: string) => {
    const text = sanitizeHTML(el.innerHTML)
    const plain = plainText(text)
    // Markdown-ish: "- " at the start of any block makes it a bullet item —
    // text blocks/headlines convert, bullets just drop the typed prefix.
    // One combined patch — clearing the typed prefix and switching the block
    // type must not derive from two renders (React batches this handler).
    const node = rootNode ? findNode(rootNode, id) : null
    if (node && /^-\s/.test(plain)) {
      setNodePatch(id, {
        text: text.replace(/^-(?:&nbsp;|&#160;|\u00A0| )/, ''),
        type: undefined,
        size: undefined,
      })
      setFocusSpec({ id, pos: 0 })
      setSlash((s) => (s?.id === id ? null : s))
      return
    }
    setNodeText(id, text)
    if (plain.startsWith('/')) {
      const r = el.getBoundingClientRect()
      setSlash((s) => ({
        id,
        x: r.left,
        y: r.bottom + 6,
        query: plain.slice(1).toLowerCase(),
        sel: s?.id === id ? s.sel : 0,
      }))
    } else {
      setSlash((s) => (s?.id === id ? null : s))
    }
  }

  /** Slash-command options, filtered by the text typed after "/". */
  const slashAll = slash
    ? [
        {
          key: 'img-upload',
          label: 'Image — upload',
          icon: ImageIcon,
          run: () => {
            setNodeText(slash.id, '')
            setSlash(null)
            uploadTarget.current = slash.id
            fileInput.current?.click()
          },
        },
        {
          key: 'img-url',
          label: 'Image — from URL',
          icon: Link2,
          run: () => {
            setSlash(null)
            const url = prompt('Image URL (https://…)')?.trim()
            if (url) {
              if (!/^https?:\/\//i.test(url)) alert('Please paste an http(s) URL.')
              // Single root update: clearing the typed "/…" and setting the
              // image must not derive from two stale renders (React batches
              // this handler) — patch both in one pass.
              else apply({ root: patchTree(ctx.root, slash.id, { image: { src: url }, text: '' }) })
            }
          },
        },
        {
          key: 'note',
          label: 'Note',
          icon: StickyNote,
          run: () => {
            setSlash(null)
            // Single root update (see img-url): clear the typed "/…" and add
            // the note in one pass so the two patches can't clobber each other.
            const cleared = patchTree(ctx.root, slash.id, { text: '' })
            apply(op.addNote({ root: cleared, zoomId }, slash.id))
          },
        },
        ...BLOCKS.map((b) => ({
          key: `block-${b.label.toLowerCase()}`,
          label: b.slash,
          icon: b.label === 'Text' ? Type : b.label === 'Bullet' ? List : b.label === 'H1' ? Heading1 : b.label === 'H2' ? Heading2 : Heading3,
          run: () => {
            setSlash(null)
            // Single root update (see img-url): clear the typed "/…" and
            // apply the block patch in one pass.
            apply({ root: patchTree(ctx.root, slash.id, { ...b.patch, text: '' }) })
          },
        })),
        {
          key: 'ai',
          label: 'AI — summarize page',
          icon: Sparkles,
          run: () => {
            setNodeText(slash.id, '')
            setSlash(null)
            void (async () => {
              try {
                const outlineText = outlineToText(start ?? { id: '', text: '', children: [] })
                if (!outlineText.trim()) return
                const res = await authedJson('/api/ai', { prompt: `Summarize this page of my outliner notes:\n\n${outlineText}` })
                if (!res) return // signed out
                if (!res.ok) {
                  const body = (await res.json().catch(() => null)) as { detail?: string; error?: string } | null
                  alert(body?.detail ?? body?.error ?? `AI request failed (${res.status}).`)
                  return
                }
                const { text } = (await res.json()) as { text: string }
                const summary = text.trim()
                if (!summary) return
                // Functional updates, so edits made while the request was in
                // flight are preserved.
                const fresh = mkNode({ text: summary })
                setTreeFn((tree) =>
                  doc
                    ? updateDoc(tree, doc.id, (d) => ({
                        ...d,
                        root: withChildren(d.root, slash.id, (cs) => [...cs, fresh]),
                      }))
                    : tree,
                )
                setFocusSpec({ id: fresh.id, pos: 0 })
              } catch (err) {
                // The @neon/auth wrapper throws AuthApiError on HTTP failures
                // (e.g. a mint token that expired mid-flight).
                console.error('[ai] summarize failed:', err)
                alert('AI request failed — try again.')
              }
            })()
          },
        },
        {
          key: 'done',
          label: 'Toggle done',
          icon: Check,
          run: () => {
            setSlash(null)
            // Single root update (see img-url).
            const cleared = patchTree(ctx.root, slash.id, { text: '' })
            apply(op.toggleDone({ root: cleared, zoomId }, slash.id))
          },
        },
        {
          key: 'zoom',
          label: 'Zoom in',
          icon: ZoomIn,
          run: () => {
            setNodeText(slash.id, '')
            setSlash(null)
            zoomIn(slash.id)
          },
        },
      ].filter((o) => o.label.toLowerCase().includes(slash.query))
    : []
  const slashSel = slash ? Math.min(slash.sel, Math.max(0, slashAll.length - 1)) : 0

  // ---- keyboard: bullets (contentEditable) ----
  const onRowKey = (e: ReactKeyboardEvent<HTMLDivElement>, row: FlatRow) => {
    if (e.nativeEvent.isComposing) return
    const el = e.currentTarget
    const id = row.node.id
    const caret = getCaretPlainOffset(el)

    if (imageViewer) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setImageViewer(null)
      }
      return
    }
    if (slash && slash.id === id) {
      if (e.key === 'ArrowDown' && slashAll.length) {
        e.preventDefault()
        setSlash({ ...slash, sel: (slash.sel + 1) % slashAll.length })
        return
      }
      if (e.key === 'ArrowUp' && slashAll.length) {
        e.preventDefault()
        setSlash({ ...slash, sel: (slash.sel - 1 + slashAll.length) % slashAll.length })
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        if (slashAll.length) slashAll[slashSel].run()
        else setSlash(null)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSlash(null)
        return
      }
    }

    if (isMod(e) && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k === 'b' || k === 'i' || k === 'u') {
        e.preventDefault()
        styleCmd(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline', id)
        return
      }
      if (k === 'j') {
        e.preventDefault()
        apply(op.addNote(ctx, id))
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        apply(op.toggleDone(ctx, id))
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !isMod(e)) {
      e.preventDefault()
      // Enter on an empty bullet exits list mode: the bullet becomes a
      // plain text block (like typing a paragraph) instead of spawning
      // another empty bullet.
      const n = row.node
      if (n.type !== 'text' && !plainText(n.text) && !n.image) {
        setNodePatch(id, BLOCKS[0].patch)
        setFocusSpec({ id, pos: 0 })
        return
      }
      doSplit(id)
      return
    }
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      el.focus()
      document.execCommand('insertHTML', false, '<br>')
      syncFromDOM(id)
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      setSlash(null)
      apply(e.shiftKey ? op.outdent(ctx, id, caret ?? 0) : op.indent(ctx, id, caret ?? 0))
      return
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      setSlash(null)
      apply(op.moveWithinParent(ctx, id, e.key === 'ArrowUp' ? -1 : 1, caret ?? 0))
      return
    }
    if (e.key === 'Backspace' && !isMod(e) && !e.altKey && caretAtStart(el)) {
      const n = row.node
      if ((n.text ? plainText(n.text).length : 0) === 0 && !n.image && !n.children.length) {
        e.preventDefault()
        apply(op.removeEmpty(ctx, id))
      } else if (n.text && plainText(n.text).length === 0) {
        // has image or children but no text — just delete the text part (nothing to merge)
        e.preventDefault()
        setNodeText(id, '')
      } else {
        e.preventDefault()
        apply(op.mergeBackspace(ctx, id))
      }
      return
    }
    if (e.key === 'ArrowUp' && caret !== null && caretAtStart(el)) {
      const i = rows.findIndex((r) => r.node.id === id)
      if (i > 0) {
        e.preventDefault()
        setFocusSpec({ id: rows[i - 1].node.id, pos: 'end' })
      }
      return
    }
    if (e.key === 'ArrowDown' && caret !== null && caretAtEnd(el)) {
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

  const onRowPaste = (e: ReactClipboardEvent<HTMLDivElement>, id: string) => {
    e.preventDefault()
    const cd = e.clipboardData
    const file = Array.from(cd.files ?? []).find((f) => f.type.startsWith('image/'))
    if (file) {
      addImageFile(id, file)
      return
    }
    const text = cd.getData('text/plain')
    if (text) {
      const el = e.currentTarget
      el.focus()
      document.execCommand('insertText', false, text)
      syncFromDOM(id)
    }
  }

  // ---- keyboard: notes (plain textareas) ----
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

  // ---- keyboard: title (plain textarea) ----
  const onTitleKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey && !isMod(e)) {
      e.preventDefault()
      if (rows.length > 0) setFocusSpec({ id: rows[0].node.id, pos: 'end' })
      else apply(op.appendChild(ctx))
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (rows.length > 0) setFocusSpec({ id: rows[0].node.id, pos: 'end' })
    } else if (e.key === 'Escape' && zoomId) {
      e.preventDefault()
      zoomOut()
    }
  }

  // ---- mobile toolbar ----
  const act = (f: (c: op.Ctx, id: string, caret: number) => op.OpResult) => {
    if (!activeId) return
    const el = refs.current.get(activeId)
    const caret = el && el instanceof HTMLDivElement ? getCaretPlainOffset(el) ?? 0 : 0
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
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-600 transition hover:bg-neutral-100 disabled:opacity-30"
    >
      {children}
    </button>
  )

  const openMenu = (kind: 'style' | 'image', id: string, e: ReactMouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({
      kind,
      id,
      x: Math.max(8, Math.min(r.left, window.innerWidth - 280)),
      y: r.bottom + 6,
    })
  }

  const menuNode = menu && rootNode ? findNode(rootNode, menu.id) : null

  // ---- bullet glyph ----
  const bulletSpan = (n: ONode, hasChildren: boolean) => {
    const b: BulletStyle | 'auto' = n.bullet ?? 'auto'
    if (b === 'none') {
      return <span className="mt-[6px] ml-[6px] h-[7px] w-[7px] shrink-0" />
    }
    if (b === 'star' || b === 'chevron') {
      return (
        <span
          className="mt-[4px] ml-[4px] w-[13px] shrink-0 text-center text-[11px] leading-[14px]"
          style={{ color: n.done ? '#10b981' : n.color }}
        >
          {b === 'star' ? '★' : '›'}
        </span>
      )
    }
    const filled = b === 'dot' || (b === 'auto' && (hasChildren || n.done))
    const c = n.done ? '#10b981' : n.color ? n.color : filled ? '#737373' : '#d4d4d4'
    return (
      <span
        className="mt-[6px] ml-[6px] h-[7px] w-[7px] shrink-0 rounded-full border"
        style={{ borderColor: c, backgroundColor: filled ? c : 'transparent' }}
      />
    )
  }

  return (
    <div className="flex min-h-dvh bg-white">
      {/* mobile sidebar */}
      <div
        className={`fixed inset-0 z-30 bg-black/25 sm:hidden ${sidebarOpen ? '' : 'hidden'}`}
        onClick={() => setSidebarOpen(false)}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-neutral-200 transition-transform sm:static sm:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <Sidebar
          tree={ws.tree}
          activeDocId={ws.activeDocId}
          onOpen={openDoc}
          onNewPage={addPage}
          onNewFolder={addFolder}
          onRename={renameItem}
          onDelete={deleteItem}
          onToggleFolder={(id) => setTreeFn((t) => toggleFolder(t, id))}
        />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 border-b border-neutral-100 bg-white/90 backdrop-blur-sm">
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-2.5">
            <button
              type="button"
              aria-label="Open pages"
              onClick={() => setSidebarOpen(true)}
              className="-ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 sm:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold tracking-tight">DMMJ</span>
            {dump && (
              <span
                className={`ml-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  dump.state === 'recording' ? 'bg-red-50 text-red-600' : 'bg-neutral-100 text-neutral-500'
                }`}
                aria-live="polite"
              >
                {dump.state === 'recording' ? (
                  <>
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
                    {dumpClock(dump.seconds)} · tap mic to stop
                  </>
                ) : (
                  'Transcribing…'
                )}
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {saveWarn && (
                <span
                  title="Browser storage is full — changes may not persist"
                  className="text-amber-600"
                >
                  <span className="text-xs">⚠</span>
                </span>
              )}
              <button
                type="button"
                onClick={toggleDump}
                disabled={!doc || dump?.state === 'sending'}
                title={
                  dump?.state === 'recording'
                    ? `Stop Brain Dump (${dumpClock(dump.seconds)})`
                    : 'Brain Dump — record a voice note, get outline items'
                }
                aria-label={
                  dump?.state === 'recording'
                    ? 'Stop Brain Dump'
                    : 'Record a Brain Dump voice note'
                }
                className="hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 disabled:opacity-40 sm:flex"
              >
                {dump?.state === 'sending' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mic
                    className={`h-3.5 w-3.5 ${dump?.state === 'recording' ? 'animate-pulse text-red-500' : ''}`}
                  />
                )}
                {dump?.state === 'recording' ? 'Stop' : 'Brain Dump'}
              </button>
              <button
                type="button"
                onClick={reset}
                title="Reset workspace"
                aria-label="Reset workspace"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <NeonPanel sync={sync} />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 pb-32 pt-6 sm:pb-12">
          {!doc ? (
            <div className="py-16 text-center">
              <p className="text-sm text-neutral-400">Nothing open.</p>
              <button
                type="button"
                onClick={() => addPage(null)}
                className="mt-4 rounded-lg border border-dashed border-neutral-300 px-4 py-2 text-sm text-neutral-500 hover:bg-neutral-50"
              >
                Create a page
              </button>
            </div>
          ) : (
            <>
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
                        onClick={() => setZoom(n.id)}
                        className="max-w-[12rem] truncate rounded px-1 py-0.5 hover:bg-neutral-100 hover:text-neutral-700"
                      >
                        {plainText(n.text) || 'Untitled'}
                      </button>
                      <span className="text-neutral-300">/</span>
                    </span>
                  ))}
                </nav>
              )}

              <AutoTextarea
                textareaRef={reg(`${start?.id ?? ''}:title`)}
                value={plainText(start?.text ?? '')}
                placeholder="Untitled"
                onChange={(e) => start && setNodeText(start.id, e.target.value)}
                onKeyDown={onTitleKey}
                className="text-[22px] font-semibold leading-8 tracking-tight"
              />

              <div className="mt-3 space-y-0.5">
                {rows.map((row) => {
                  const n = row.node
                  const hasChildren = n.children.length > 0
                  const isText = n.type === 'text'
                  const nodeColor = n.color ? { color: n.color } : undefined
                  // Text blocks (paragraphs / headlines) get breathing room via
                  // padding — the rows container uses space-y, so margins would fight it.
                  const spacing = isText
                    ? n.size === 'lg'
                      ? 'pt-3 pb-1'
                      : n.size
                        ? 'pt-2 pb-0.5'
                        : 'pt-0.5 pb-2'
                    : ''
                  return (
                    <div
                      key={n.id}
                      className={`group relative flex items-start rounded-md px-1 ${
                        !n.image && activeId === n.id ? 'bg-neutral-100/70' : ''
                      } ${spacing}`}
                      style={{ paddingLeft: row.depth * 22 }}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('[contenteditable],textarea,button,img')) return
                        const el2 = refs.current.get(n.id)
                        if (el2 && el2 instanceof HTMLDivElement) setCaretAtPlainOffset(el2, 'end')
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

                      {isText ? (
                        <div className="flex w-[18px] shrink-0 items-start pt-[6px]">
                          {hasChildren && (
                            <button
                              type="button"
                              aria-label={n.collapsed ? 'Expand' : 'Collapse'}
                              onClick={(e) => {
                                e.stopPropagation()
                                apply(op.toggleCollapse(ctx, n.id))
                              }}
                              className="flex h-[14px] w-[14px] items-center justify-center rounded text-neutral-400 hover:text-neutral-900"
                            >
                              {n.collapsed ? (
                                <ChevronRight className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      ) : (
                      <div className="flex w-[42px] shrink-0 items-start pt-[8px] text-neutral-900">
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
                          className="flex h-[14px] w-[14px] items-center justify-center"
                        >
                          {bulletSpan(n, hasChildren)}
                        </button>
                      </div>
                      )}

                      <div className="min-w-0 flex-1 pt-[3px]">
                        <AutoEditable
                          editableRef={reg(n.id)}
                          value={n.text}
                          placeholder="…"
                          onInput={(el) => onRowInput(el, n.id)}
                          onKeyDown={(e) => onRowKey(e, row)}
                          onPaste={(e) => onRowPaste(e, n.id)}
                          onFocus={() => setActiveId(n.id)}
                          style={nodeColor}
                          className={`${
                            isText
                              ? n.size
                                ? SIZE_CLASS[n.size]
                                : 'text-[16px] leading-[26px]'
                              : 'text-[16px] leading-6'
                          } ${
                            n.done ? 'text-neutral-400 line-through decoration-neutral-300' : ''
                          }`}
                        />
                        {n.image && (
                          <div className="relative mt-1.5 inline-block max-w-full">
                            <img
                              src={n.image.src}
                              alt={plainText(n.text) || 'image'}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (n.image) setImageViewer(n.image.src)
                              }}
                              className={`max-h-72 max-w-full cursor-zoom-in rounded-md object-contain ${
                                n.done ? 'opacity-60' : ''
                              }`}
                            />
                          </div>
                        )}
                        {n.note !== undefined && (
                          <AutoTextarea
                            textareaRef={reg(`${n.id}:note`)}
                            value={n.note}
                            placeholder="note…"
                            onChange={(e) => setNodeNote(n.id, e.target.value)}
                            onKeyDown={(e) => onNoteKey(e, row)}
                            onFocus={() => setActiveId(n.id)}
                            style={nodeColor}
                            className="mt-[2px] text-[16px] leading-6 opacity-70"
                          />
                        )}
                      </div>

                      <div className="mr-1 mt-[8px] flex shrink-0 items-center gap-0.5 text-neutral-400 opacity-60 transition hover:text-neutral-900 sm:opacity-0 sm:group-hover:opacity-60">
                        <button
                          type="button"
                          aria-label="Style"
                          title="Color & bullet"
                          onClick={(e) => {
                            e.stopPropagation()
                            openMenu('style', n.id, e)
                          }}
                          className="flex h-4 w-4 items-center justify-center"
                        >
                          <Palette className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Image"
                          title="Image"
                          onClick={(e) => {
                            e.stopPropagation()
                            openMenu('image', n.id, e)
                          }}
                          className="flex h-4 w-4 items-center justify-center"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Zoom into bullet"
                          title="Zoom"
                          onClick={(e) => {
                            e.stopPropagation()
                            zoomIn(n.id)
                          }}
                          className="flex h-4 w-4 items-center justify-center"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              {rows.length === 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => apply(op.appendChild(ctx))}
                    className="rounded-lg border border-dashed border-neutral-300 px-4 py-2 text-sm text-neutral-500 hover:bg-neutral-50"
                  >
                    Add your first bullet
                  </button>
                  <button
                    type="button"
                    onClick={() => apply(op.appendChild(ctx, { type: 'text' }))}
                    className="rounded-lg border border-dashed border-neutral-300 px-4 py-2 text-sm text-neutral-500 hover:bg-neutral-50"
                  >
                    Start writing text
                  </button>
                </div>
              )}
            </>
          )}
        </main>

        {/* popovers */}
        {menu && menuNode && (
          <>
            <div
              className="fixed inset-0 z-40"
              onMouseDown={() => setMenu(null)}
              aria-hidden
            />
            <div
              className="fixed z-50 w-64 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg"
              style={{
                left: menu.x,
                top: Math.min(menu.y, Math.max(60, window.innerHeight - 300)),
              }}
            >
              {menu.kind === 'style' ? (
                <div className="space-y-3">
                  <div>
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                      Block
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {BLOCKS.map((b) => {
                        const active = blockLabelOf(menuNode) === b.label
                        return (
                          <button
                            key={b.label}
                            type="button"
                            title={
                              b.label === 'Text'
                                ? 'Plain paragraph'
                                : b.label === 'Bullet'
                                  ? 'List item'
                                  : `Headline — ${b.label}`
                            }
                            onClick={() => {
                              setNodePatch(menu.id, b.patch)
                              setMenu(null)
                            }}
                            className={`h-7 min-w-7 rounded-md border px-2 text-[13px] ${
                              active
                                ? 'border-neutral-800 bg-neutral-100 font-semibold'
                                : 'border-neutral-200 hover:border-neutral-400'
                            }`}
                          >
                            {b.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                      Bullet
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {BULLETS.map((b) => (
                        <button
                          key={b.label}
                          type="button"
                          onClick={() => {
                            setNodePatch(menu.id, { bullet: b.value })
                            setMenu(null)
                          }}
                          className={`h-7 min-w-7 rounded-md border px-2 text-[13px] ${
                            menuNode.bullet === b.value
                              ? 'border-neutral-800 bg-neutral-100'
                              : 'border-neutral-200 hover:border-neutral-400'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                      Color
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Default color"
                        title="Default"
                        onClick={() => {
                          setNodePatch(menu.id, { color: undefined })
                          setMenu(null)
                        }}
                        className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] ${
                          !menuNode.color ? 'border-neutral-800 bg-neutral-100' : 'border-neutral-200 hover:border-neutral-400'
                        }`}
                      >
                        ×
                      </button>
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Color ${c}`}
                          onClick={() => {
                            setNodePatch(menu.id, { color: c })
                            setMenu(null)
                          }}
                          className={`h-6 w-6 rounded-full border-2 ${menuNode.color === c ? 'border-neutral-800' : 'border-transparent'}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      uploadTarget.current = menu.id
                      setMenu(null)
                      fileInput.current?.click()
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-neutral-700 hover:bg-neutral-100"
                  >
                    <ImageIcon className="h-3.5 w-3.5" /> Upload image…
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = prompt('Image URL (https://…)')?.trim()
                      if (url) {
                        if (!/^https?:\/\//i.test(url)) alert('Please paste an http(s) URL.')
                        else setImage(menu.id, url)
                      }
                      setMenu(null)
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-neutral-700 hover:bg-neutral-100"
                  >
                    <CornerDownLeft className="h-3.5 w-3.5" /> Image from URL…
                  </button>
                  {menuNode.image && (
                    <button
                      type="button"
                      onClick={() => {
                        setImage(menu.id, null)
                        setMenu(null)
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-red-600 hover:bg-red-50"
                    >
                      ✕ Remove image
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {/* slash command menu ("/" at start of a bullet) */}
        {slash && slashAll.length > 0 && (
          <>
            <div className="fixed inset-0 z-40" onMouseDown={() => setSlash(null)} aria-hidden />
            <div
              className="fixed z-50 w-60 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg"
              style={{
                left: Math.min(slash.x, window.innerWidth - 256),
                top: Math.min(slash.y, window.innerHeight - 240),
              }}
            >
              {slashAll.map((o, i) => (
                <button
                  key={o.key}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => o.run()}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] ${
                    i === slashSel ? 'bg-neutral-100 text-neutral-900' : 'text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  <o.icon className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
                  {o.label}
                </button>
              ))}
              <p className="px-2 pb-0.5 pt-1 text-[11px] text-neutral-400">↑↓ select · Enter run · Esc dismiss</p>
            </div>
          </>
        )}

        {/* image viewer modal */}
        {imageViewer && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Image viewer"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 sm:p-8"
            onClick={() => setImageViewer(null)}
          >
            <img
              src={imageViewer}
              alt=""
              className="max-h-full max-w-full rounded-md object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              type="button"
              aria-label="Close image viewer"
              onClick={(e) => {
                e.stopPropagation()
                setImageViewer(null)
              }}
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white/90 backdrop-blur hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onFilePicked(e)}
        />

        {/* Neon Realtime: live workspace row subscription (headless) */}
        {sync.sealedQuery && (
          <WorkspaceLive
            sealedQuery={sync.sealedQuery}
            refreshQuery={sync.refreshSealedQuery}
            onSnapshot={sync.onLiveSnapshot}
          />
        )}

        {/* Terminal-style flashing caret for the bullet editor (overlay) */}
        <FlashingCaret />

        {/* mobile editing toolbar */}
        <div className="fixed inset-x-0 bottom-0 z-20 flex justify-center pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:hidden">
          <div className="flex items-center gap-0.5 rounded-2xl border border-neutral-200 bg-white/95 px-1.5 py-1 shadow-lg">
            <ToolButton label="Bold" disabled={!activeId} onClick={() => styleCmd('bold')}>
              <Bold className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Italic" disabled={!activeId} onClick={() => styleCmd('italic')}>
              <Italic className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Underline" disabled={!activeId} onClick={() => styleCmd('underline')}>
              <Underline className="h-4 w-4" />
            </ToolButton>
            <span className="mx-0.5 h-5 w-px bg-neutral-200" />
            <ToolButton
              label={activeNode?.type === 'text' ? 'To bullet' : 'To text'}
              disabled={!activeId}
              onClick={() => {
                if (!activeId || !activeNode) return
                setNodePatch(activeId, activeNode.type === 'text' ? BLOCKS[4].patch : BLOCKS[0].patch)
              }}
            >
              {activeNode?.type === 'text' ? (
                <List className="h-4 w-4" />
              ) : (
                <Type className="h-4 w-4" />
              )}
            </ToolButton>
            <ToolButton label="New bullet below" disabled={!activeId} onClick={() => act((c, id) => {
              const el = refs.current.get(id)
              const parts = el && el instanceof HTMLDivElement ? splitHTMLAtCaret(el) : null
              if (!parts) return null
              return op.splitHTML(c, id, parts.before, parts.after)
            })}>
              <CornerDownLeft className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Indent" disabled={!activeId} onClick={() => act((c, id, caret) => op.indent(c, id, caret))}>
              <IndentIncrease className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Outdent" disabled={!activeId} onClick={() => act((c, id, caret) => op.outdent(c, id, caret))}>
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

        {/* Brain Dump: floating mic trigger (phones — hidden on sm+ where the
         * header's labeled button lives instead). Sits above the toolbar. */}
        <button
          type="button"
          onClick={toggleDump}
          disabled={!doc || dump?.state === 'sending'}
          title={
            dump?.state === 'recording'
              ? `Stop Brain Dump (${dumpClock(dump.seconds)})`
              : 'Brain Dump — record a voice note, get outline items'
          }
          aria-label={
            dump?.state === 'recording' ? 'Stop Brain Dump' : 'Record a Brain Dump voice note'
          }
          className={`fixed bottom-24 right-4 z-20 flex h-14 w-14 items-center justify-center rounded-full border shadow-lg transition active:scale-95 disabled:opacity-40 sm:hidden ${
            dump?.state === 'recording'
              ? 'animate-pulse border-red-300 bg-red-500 text-white'
              : 'border-neutral-200 bg-white text-neutral-600'
          }`}
        >
          {dump?.state === 'sending' ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <Mic className="h-6 w-6" />
          )}
        </button>

      </div>
    </div>
  )
}

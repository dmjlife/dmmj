import type { FocusSpec, ONode } from './types'
import { findNode, locate, mkNode, patchTree, removeNode, visibleRows, withChildren } from './tree'
import { plainText } from './html'

export type Ctx = { root: ONode; zoomId: string | null }
export type OpResult = { root: ONode; focus?: FocusSpec } | null

/** The subtree currently rendered as "the page": the real root, or the zoomed-in node. */
function startOf(ctx: Ctx): ONode {
  return ctx.zoomId ? findNode(ctx.root, ctx.zoomId) ?? ctx.root : ctx.root
}

/**
 * Enter: split a block at the caret. The component extracts both halves
 * (see lib/caret.ts) — children stay with the first half, like Workflowy.
 * The new sibling inherits the block type/size (Enter in a paragraph
 * creates another paragraph, in a headline another headline).
 */
export function splitHTML(ctx: Ctx, id: string, before: string, after: string): OpResult {
  const loc = locate(ctx.root, id)
  if (!loc?.parent) return null
  const me = loc.parent.children[loc.index]
  const fresh = mkNode({ text: after, type: me.type, size: me.size })
  const root = withChildren(ctx.root, loc.parent.id, (cs) => {
    const out = [...cs]
    out[loc.index] = { ...me, text: before }
    out.splice(loc.index + 1, 0, fresh)
    return out
  })
  return { root, focus: { id: fresh.id, pos: 0 } }
}

/** Tab: make this bullet a child of its previous sibling. */
export function indent(ctx: Ctx, id: string, caret: number): OpResult {
  const loc = locate(ctx.root, id)
  if (!loc?.parent || loc.index <= 0) return null
  const prev = loc.parent.children[loc.index - 1]
  const me = loc.parent.children[loc.index]
  const root = withChildren(ctx.root, loc.parent.id, (cs) => {
    const out = cs.filter((n) => n.id !== id)
    const i = out.findIndex((n) => n.id === prev.id)
    if (i === -1) return cs
    out[i] = { ...prev, collapsed: false, children: [...prev.children, me] }
    return out
  })
  return { root, focus: { id, pos: caret } }
}

/** Shift+Tab: move this bullet up a level, next to its parent. Respects the zoom boundary. */
export function outdent(ctx: Ctx, id: string, caret: number): OpResult {
  const loc = locate(ctx.root, id)
  if (!loc?.parent) return null
  const start = startOf(ctx)
  if (loc.parent.id === start.id) return null // already at top of the current page
  const gp = locate(ctx.root, loc.parent.id)
  if (!gp?.parent) return null
  const me = loc.parent.children[loc.index]
  const parent = loc.parent
  const root = withChildren(ctx.root, gp.parent.id, (cs) => {
    const out = [...cs]
    const pi = out.findIndex((n) => n.id === parent.id)
    if (pi === -1) return cs
    out[pi] = { ...parent, children: parent.children.filter((n) => n.id !== id) }
    out.splice(pi + 1, 0, me)
    return out
  })
  return { root, focus: { id, pos: caret } }
}

/** Backspace on an empty bullet: delete it, caret goes to the previous visible line. */
export function removeEmpty(ctx: Ctx, id: string): OpResult {
  const start = startOf(ctx)
  const rows = visibleRows(start)
  const i = rows.findIndex((r) => r.node.id === id)
  if (i === -1) return null
  const prev = i > 0 ? rows[i - 1].node : null
  const root = removeNode(ctx.root, id)
  return { root, focus: prev ? { id: prev.id, pos: 'end' } : { id: start.id, pos: 'end', title: true } }
}

/**
 * Backspace at start of a non-empty bullet: merge into the previous sibling
 * (or outdent if it's the first child). Caret lands at the old text length.
 */
export function mergeBackspace(ctx: Ctx, id: string): OpResult {
  const loc = locate(ctx.root, id)
  if (!loc?.parent) return null
  const { parent, index } = loc
  if (index === 0) return outdent(ctx, id, 0)
  const prev = parent.children[index - 1]
  const me = parent.children[index]
  const caret = plainText(prev.text).length
  const prevUpdated: ONode = {
    ...prev,
    text: prev.text + me.text,
    children: [...prev.children, ...me.children],
    collapsed: false,
  }
  const root = withChildren(ctx.root, parent.id, (cs) => {
    const out = [...cs]
    const pi = out.findIndex((n) => n.id === prev.id)
    if (pi === -1) return cs
    out[pi] = prevUpdated
    return out.filter((n) => n.id !== me.id)
  })
  return { root, focus: { id: prev.id, pos: caret } }
}

/** Alt+Up / Alt+Down: swap with the previous/next sibling. */
export function moveWithinParent(ctx: Ctx, id: string, dir: 1 | -1, caret: number): OpResult {
  const loc = locate(ctx.root, id)
  if (!loc?.parent) return null
  const { index } = loc
  const ni = index + dir
  if (ni < 0 || ni >= loc.parent.children.length) return null
  const root = withChildren(ctx.root, loc.parent.id, (cs) => {
    const out = [...cs]
    const tmp = out[index]
    out[index] = out[ni]
    out[ni] = tmp
    return out
  })
  return { root, focus: { id, pos: caret } }
}

export function toggleDone(ctx: Ctx, id: string): OpResult {
  const n = findNode(ctx.root, id)
  if (!n) return null
  return { root: patchTree(ctx.root, id, { done: !n.done }) }
}

export function toggleCollapse(ctx: Ctx, id: string): OpResult {
  const n = findNode(ctx.root, id)
  if (!n) return null
  return { root: patchTree(ctx.root, id, { collapsed: !n.collapsed }) }
}

/** Cmd/Ctrl+J: create the note (or focus it if it exists). */
export function addNote(ctx: Ctx, id: string): OpResult {
  const n = findNode(ctx.root, id)
  if (!n) return null
  if (n.note === undefined) {
    return {
      root: patchTree(ctx.root, id, { note: '' }),
      focus: { id, note: true, pos: 0 },
    }
  }
  return { root: ctx.root, focus: { id, note: true, pos: 'end' } }
}

/** Backspace on an empty note: delete the note, caret returns to the bullet text. */
export function deleteNote(ctx: Ctx, id: string): OpResult {
  if (!findNode(ctx.root, id)) return null
  return { root: patchTree(ctx.root, id, { note: undefined }), focus: { id, pos: 'end' } }
}

/** Append an empty block as the last child of the current page (title Enter / empty state). */
export function appendChild(ctx: Ctx, partial: Partial<ONode> = {}): OpResult {
  const start = startOf(ctx)
  const fresh = mkNode(partial)
  return {
    root: withChildren(ctx.root, start.id, (cs) => [...cs, fresh]),
    focus: { id: fresh.id, pos: 0 },
  }
}
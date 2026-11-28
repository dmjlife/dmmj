import type { DocNode, ONode, Workspace } from './types'
import { uid } from './tree'

const KEY_V2 = 'dmmj.workspace.v2'
const KEY_V1 = 'dmmj.outline.v1'
const KEY_SAVED_AT = 'dmmj.savedAt'

type AnyNode = Record<string, unknown>

function isONode(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false
  const n = x as AnyNode
  return (
    typeof n.id === 'string' &&
    typeof n.text === 'string' &&
    Array.isArray(n.children)
  )
}

function isValidTree(x: unknown): boolean {
  if (!Array.isArray(x)) return false
  return x.every((t) => {
    if (!t || typeof t !== 'object') return false
    const n = t as AnyNode
    if (n.kind === 'doc') return isONode(n.root)
    if (n.kind === 'folder') return typeof n.title === 'string' && isValidTree(n.children)
    return false
  })
}

export function loadWorkspace(): Workspace | null {
  if (typeof window === 'undefined') return null
  try {
    const raw2 = window.localStorage.getItem(KEY_V2)
    if (raw2) {
      const p = JSON.parse(raw2) as AnyNode
      if (p?.v === 2 && isValidTree(p.tree)) {
        return {
          tree: p.tree as Workspace['tree'],
          activeDocId: typeof p.activeDocId === 'string' ? p.activeDocId : null,
        }
      }
      return null
    }
    // Migrate v1 (single outline) into a one-page workspace.
    const raw1 = window.localStorage.getItem(KEY_V1)
    if (raw1) {
      const p = JSON.parse(raw1) as AnyNode
      if (p?.v === 1 && isONode(p.root)) {
        const doc: DocNode = {
          kind: 'doc',
          id: uid(),
          root: p.root as unknown as ONode,
          zoomId: typeof p.zoomId === 'string' ? p.zoomId : null,
        }
        const ws: Workspace = { tree: [doc], activeDocId: doc.id }
        saveWorkspace(ws) // persist the migration immediately
        return ws
      }
    }
  } catch {
    return null
  }
  return null
}

export function saveWorkspace(ws: Workspace): boolean {
  if (typeof window === 'undefined') return true
  try {
    window.localStorage.setItem(KEY_V2, JSON.stringify({ v: 2, ...ws }))
    window.localStorage.setItem(KEY_SAVED_AT, String(Date.now()))
    return true
  } catch {
    return false // quota exceeded (private mode / too many images)
  }
}

/** Wall-clock `Date.now()` of the last successful local save (for sync reconciliation). */
export function readSavedAt(): number {
  if (typeof window === 'undefined') return 0
  try {
    return Number(window.localStorage.getItem(KEY_SAVED_AT)) || 0
  } catch {
    return 0
  }
}

export function clearWorkspace(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(KEY_V2)
    window.localStorage.removeItem(KEY_V1)
    window.localStorage.removeItem(KEY_SAVED_AT)
  } catch {
    // ignore
  }
}
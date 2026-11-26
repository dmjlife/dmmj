import type { ONode } from './types'

export const STORAGE_KEY = 'dmmj.outline.v1'

export type Persisted = { v: 1; root: ONode; zoomId: string | null }

export function loadDoc(): Persisted | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Persisted
    if (!parsed || typeof parsed !== 'object' || !parsed.root || !Array.isArray(parsed.root.children)) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function saveDoc(root: ONode, zoomId: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const doc: Persisted = { v: 1, root, zoomId }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc))
  } catch {
    // storage unavailable (private mode / quota) — app still works in-memory
  }
}

export function clearDoc(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}
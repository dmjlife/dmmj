import type { DocNode, DocTree, FolderNode } from './types'
import { uid } from './tree'
import { plainText } from './html'

export function newDoc(): DocNode {
  return { kind: 'doc', id: uid(), root: { id: uid(), text: '', children: [] }, zoomId: null }
}

export function newFolder(title: string): FolderNode {
  return { kind: 'folder', id: uid(), title, children: [] }
}

export function findTree(list: DocTree[], id: string): DocTree | null {
  for (const t of list) {
    if (t.id === id) return t
    if (t.kind === 'folder') {
      const hit = findTree(t.children, id)
      if (hit) return hit
    }
  }
  return null
}

export function findDoc(list: DocTree[], id: string): DocNode | null {
  const t = findTree(list, id)
  return t && t.kind === 'doc' ? t : null
}

export function findFirstDoc(list: DocTree[]): DocNode | null {
  for (const t of list) {
    if (t.kind === 'doc') return t
    const hit = t.kind === 'folder' ? findFirstDoc(t.children) : null
    if (hit) return hit
  }
  return null
}

/** Immutably replace the node with `id` anywhere in the tree. */
export function mapTree(
  list: DocTree[],
  id: string,
  fn: (n: DocTree) => DocTree
): DocTree[] {
  return list.map((t) => {
    if (t.id === id) return fn(t)
    if (t.kind === 'folder') return { ...t, children: mapTree(t.children, id, fn) }
    return t
  })
}

export function updateDoc(
  list: DocTree[],
  docId: string,
  fn: (d: DocNode) => DocNode
): DocTree[] {
  return mapTree(list, docId, (n) => (n.kind === 'doc' ? fn(n) : n))
}

/** Insert a node into a folder (or at the root). Falls back to the root if the folder is gone. */
export function insertInto(list: DocTree[], folderId: string | null, node: DocTree): DocTree[] {
  if (!folderId) return [...list, node]
  if (!findTree(list, folderId)) return [...list, node]
  return mapTree(list, folderId, (n) =>
    n.kind === 'folder' ? { ...n, collapsed: false, children: [...n.children, node] } : n
  )
}

export function removeFromTree(list: DocTree[], id: string): DocTree[] {
  return list
    .filter((t) => t.id !== id)
    .map((t) => (t.kind === 'folder' ? { ...t, children: removeFromTree(t.children, id) } : t))
}

export function toggleFolder(list: DocTree[], folderId: string): DocTree[] {
  return mapTree(list, folderId, (n) => (n.kind === 'folder' ? { ...n, collapsed: !n.collapsed } : n))
}

export function setFolderTitle(list: DocTree[], folderId: string, title: string): DocTree[] {
  return mapTree(list, folderId, (n) => (n.kind === 'folder' ? { ...n, title } : n))
}

/** Sidebar label for a page: its plain-text title, or a fallback. */
export function docTitle(d: DocNode, fallback = 'Untitled'): string {
  const t = plainText(d.root.text).trim()
  return t || fallback
}
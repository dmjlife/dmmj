import type { ONode } from './types'

export function uid(): string {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)
}

export function mkNode(partial: Partial<ONode> = {}): ONode {
  return { id: uid(), text: '', children: [], ...partial }
}

export function findNode(root: ONode, id: string): ONode | null {
  if (root.id === id) return root
  for (const c of root.children) {
    const hit = findNode(c, id)
    if (hit) return hit
  }
  return null
}

/** Path from root to the node (inclusive), or null. */
export function findPath(root: ONode, id: string): ONode[] | null {
  if (root.id === id) return [root]
  for (const c of root.children) {
    const sub = findPath(c, id)
    if (sub) return [root, ...sub]
  }
  return null
}

/** Locate a node: its parent (null if the node is the root) and index among siblings. */
export function locate(
  root: ONode,
  id: string
): { parent: ONode | null; index: number } | null {
  const path = findPath(root, id)
  if (!path) return null
  if (path.length < 2) return { parent: null, index: -1 }
  const parent = path[path.length - 2]
  const index = parent.children.findIndex((n) => n.id === id)
  return { parent, index }
}

/** Immutably patch a single node (merged shallowly). */
export function patchTree(root: ONode, id: string, patch: Partial<ONode>): ONode {
  if (root.id === id) return { ...root, ...patch }
  return { ...root, children: root.children.map((c) => patchTree(c, id, patch)) }
}

/** Immutably replace the children array of the node with `parentId`. */
export function withChildren(
  root: ONode,
  parentId: string,
  fn: (children: ONode[]) => ONode[]
): ONode {
  const update = (n: ONode): ONode =>
    n.id === parentId
      ? { ...n, children: fn(n.children) }
      : { ...n, children: n.children.map(update) }
  return update(root)
}

/** Immutably remove the node with `id` from anywhere in the tree. */
export function removeNode(root: ONode, id: string): ONode {
  const update = (n: ONode): ONode => ({
    ...n,
    children: n.children.filter((c) => c.id !== id).map(update),
  })
  return update(root)
}

export type FlatRow = { node: ONode; depth: number; parentId: string }

/** Flatten the visible (non-collapsed) children of `start` for rendering/focus navigation. */
export function visibleRows(start: ONode): FlatRow[] {
  const out: FlatRow[] = []
  const walk = (parent: ONode, depth: number) => {
    for (const n of parent.children) {
      out.push({ node: n, depth, parentId: parent.id })
      if (!n.collapsed) walk(n, depth + 1)
    }
  }
  walk(start, 0)
  return out
}
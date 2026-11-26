export type ONode = {
  id: string
  text: string
  /** Secondary, smaller text shown under the bullet (like Workflowy/Dynalist notes). */
  note?: string
  done?: boolean
  collapsed?: boolean
  children: ONode[]
}

/** Where the caret should go after an operation. `note: true` targets the node's note textarea. */
export type FocusSpec = {
  id: string
  pos: number | 'end'
  note?: boolean
}
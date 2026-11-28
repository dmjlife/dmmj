export type BulletStyle = 'dot' | 'ring' | 'star' | 'chevron' | 'none'

/** Block type: 'bullet' (list item, the default) or 'text' (paragraph / headline). */
export type BlockType = 'bullet' | 'text'

/** Font size for text blocks — headline sizes. Undefined = normal body text. */
export type BlockSize = 'lg' | 'md' | 'sm'

export type ONode = {
  id: string
  /** Bullet text as sanitized HTML (b/strong/i/em/u/s/br allowed). */
  text: string
  /** Secondary, smaller plain text shown under the bullet (like Workflowy notes). */
  note?: string
  done?: boolean
  collapsed?: boolean
  children: ONode[]
  /** Inline image under the bullet text. `src` is a data: or https: URL. */
  image?: { src: string }
  /** Text/bullet color (hex). Undefined = theme default. */
  color?: string
  /** Bullet glyph override. Undefined = auto (filled when it has children). */
  bullet?: BulletStyle
  /** 'text' renders a plain paragraph / headline instead of a list item. */
  type?: BlockType
  /** Headline size for text blocks (lg/md/sm). Undefined = body text. */
  size?: BlockSize
}

/**
 * Where the caret should go after an operation.
 * `pos` is a plain-text offset (ignoring markup). `note`/`title` target those inputs.
 */
export type FocusSpec = {
  id: string
  pos: number | 'end'
  note?: boolean
  title?: boolean
}

/** A single page: `root.text` is the page title (rendered big on the page). */
export type DocNode = {
  kind: 'doc'
  id: string
  root: ONode
  zoomId: string | null
}

export type FolderNode = {
  kind: 'folder'
  id: string
  title: string
  collapsed?: boolean
  children: DocTree[]
}

export type DocTree = DocNode | FolderNode

export type Workspace = {
  tree: DocTree[]
  activeDocId: string | null
}
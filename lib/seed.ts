import type { DocNode, DocTree, FolderNode, ONode, Workspace } from './types'
import { uid } from './tree'

const n = (text: string, extra: Partial<ONode> = {}): ONode => ({
  id: uid(),
  text,
  children: [],
  ...extra,
})

const page = (root: ONode): DocNode => ({ kind: 'doc', id: uid(), root, zoomId: null })
const folder = (title: string, children: DocTree[]): FolderNode => ({
  kind: 'folder',
  id: uid(),
  title,
  collapsed: false,
  children,
})

/** First-run welcome workspace — doubles as a self-documenting tour. */
export function seedWorkspace(): Workspace {
  const welcome = page({
    id: uid(),
    text: 'DMMJ — personal hub',
    children: [
      n('Welcome to your hub', {
        note: 'Pages and folders live in the sidebar — everything saves to this device.',
        children: [
          n('Each page is an outline; the first line is the page title.'),
          n('Make folders to group pages; use ＋ in the sidebar to add more.'),
        ],
      }),
      n('Text can be <b>bold</b>, <i>italic</i> or <u>underline</u>', {
        note: 'Select text and press Cmd/Ctrl+B / I / U — or use B I U in the phone toolbar.',
      }),
      n('Style a bullet from the palette button', {
        note: 'Colors and bullet styles (● ○ ★ ›) apply to the whole bullet.',
      }),
      n('Add images from the image button', {
        note: 'Uploads are compressed and stored in this browser; use a URL to hotlink.',
      }),
      n('Keyboard', {
        children: [
          n('Enter new bullet · Tab / Shift+Tab indent'),
          n('Backspace merges · Alt+↑↓ moves a bullet'),
          n('Cmd/Ctrl+Enter done · Cmd/Ctrl+J note · Esc zooms out'),
          n('Type / at the start of a bullet for blocks — text, headings, images, notes…'),
          n('Type - at the start of a text line to make it a bullet'),
          n('Click the magnifier to zoom into a bullet', {
            children: [n('Zoomed in — you see only this branch')],
          }),
        ],
      }),
      n('Done items look like this', { done: true }),
    ],
  })

  const inbox = page({
    id: uid(),
    text: 'Ideas for the hub',
    children: [
      n('me@dmmj.app inbox'),
      n('Reading list'),
      n('Long-form writing'),
    ],
  })

  const tree: DocTree[] = [
    welcome,
    folder('Projects', [inbox, page({ id: uid(), text: 'Project notes', children: [n('…')] })]),
  ]

  return { tree, activeDocId: welcome.id }
}
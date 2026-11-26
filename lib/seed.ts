import type { ONode } from './types'
import { uid } from './tree'

const n = (text: string, extra: Partial<ONode> = {}): ONode => ({
  id: uid(),
  text,
  children: [],
  ...extra,
})

/** First-run welcome content — doubles as a self-documenting tour. */
export function seedRoot(): ONode {
  return {
    id: 'root',
    text: 'My outline',
    children: [
      n('Welcome to DMMJ', {
        note: 'A Workflowy-style outliner for your personal hub.',
        children: [
          n('Everything you type saves automatically to this device (browser storage).'),
          n('No accounts yet — cloud sync comes later, so this build is intentionally local.'),
        ],
      }),
      n('How it works', {
        children: [
          n('Click a line to edit it • Enter makes a new bullet'),
          n('Tab indents • Shift+Tab outdents • Backspace merges'),
          n('Alt+↑ / Alt+↓ moves a bullet up or down'),
          n('Cmd/Ctrl+Enter marks a bullet done', { done: true }),
          n('Cmd/Ctrl+J adds a note, like this one', {
            note: 'Notes are the smaller grey text under a bullet. Esc returns to the main text.',
          }),
          n('Click the chevron to collapse • the magnifier zooms into a bullet', {
            children: [
              n('Zoomed in — you are seeing only this branch'),
              n('Esc or ‹ All zooms back out'),
            ],
          }),
        ],
      }),
      n('Ideas for the hub', {
        children: [
          n('me@dmmj.app inbox'),
          n('Notes & long-form writing'),
          n('Reading list, bookmarks…'),
          n('Done items look like this', { done: true }),
        ],
      }),
    ],
  }
}
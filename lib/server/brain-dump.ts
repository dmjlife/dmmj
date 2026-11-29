import 'server-only'

/** One parsed outline line from a Brain Dump: item text + nesting depth (0 = top level). */
export type BrainDumpItem = { text: string; depth: number }

const MAX_ITEMS = 200
const MAX_ITEM_TEXT = 500

/** Escape HTML specials — item text is stored/rendered as HTML by the outliner. */
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function cleanItemText(t: string): string {
  return t
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/[`*_]+/g, '')
    .trim()
    .slice(0, MAX_ITEM_TEXT)
}

/**
 * Parse the model's outline (markdown-ish bullets, two spaces per nesting
 * level) into flat {text, depth} items. Lenient: strips fences/markdown,
 * treats stray non-bullet lines as continuations of the previous item, and
 * clamps depth jumps so the tree stays connected.
 */
export function parseOutline(raw: string): BrainDumpItem[] {
  const items: BrainDumpItem[] = []
  let inFence = false
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trimEnd()
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const m = line.match(/^(\s*)(?:[-*•–—]|\d+[.)])\s+(.*)$/u)
    if (m) {
      let width = 0
      for (const ch of m[1]) width += ch === '\t' ? 2 : 1
      const depth = Math.floor(width / 2)
      const prev = items[items.length - 1]
      const text = cleanItemText(m[2])
      if (text) items.push({ text: escapeHtml(text), depth: prev ? Math.min(depth, prev.depth + 1) : 0 })
    } else {
      const text = cleanItemText(line.trim())
      if (!text) continue
      if (/^(transcript|outline|items)\s*:\s*$/i.test(text)) continue
      const prev = items[items.length - 1]
      if (prev) prev.text = escapeHtml(`${prev.text} ${text}`.slice(0, MAX_ITEM_TEXT))
      else items.push({ text: escapeHtml(text), depth: 0 })
    }
    if (items.length >= MAX_ITEMS) break
  }
  return items
}

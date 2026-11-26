/** Caret offset within the element's plain text, or null if not inside it. */
export function getCaretPlainOffset(el: HTMLElement): number | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer)) return null
  const pre = document.createRange()
  pre.selectNodeContents(el)
  try {
    pre.setEnd(range.startContainer, range.startOffset)
  } catch {
    return null
  }
  return pre.toString().length
}

/** Focus the element and place the caret at a plain-text offset (or 'end'). */
export function setCaretAtPlainOffset(el: HTMLElement, pos: number | 'end'): void {
  if (document.activeElement !== el) el.focus()
  const total = (el.textContent ?? '').length
  let remaining = pos === 'end' ? total : Math.min(Math.max(pos, 0), total)
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let placed = false
  let node: Node | null
  while ((node = walker.nextNode())) {
    const len = node.textContent!.length
    if (remaining <= len) {
      range.setStart(node, remaining)
      placed = true
      break
    }
    remaining -= len
  }
  if (placed) range.collapse(true)
  else {
    range.selectNodeContents(el)
    range.collapse(false)
  }
  const sel = window.getSelection()
  if (!sel) return
  sel.removeAllRanges()
  sel.addRange(range)
}

/**
 * Split an element's HTML at the caret: mutates the DOM (extracts the part
 * after the caret) and returns both halves. React re-renders from state,
 * so the mutation is safe — it just saves us manual offset math.
 */
export function splitHTMLAtCaret(
  el: HTMLElement
): { before: string; after: string } | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const at = sel.getRangeAt(0)
  if (!el.contains(at.endContainer)) return null
  const tail = document.createRange()
  tail.selectNodeContents(el)
  try {
    tail.setStart(at.endContainer, at.endOffset)
  } catch {
    return null
  }
  const frag = tail.extractContents()
  const wrap = document.createElement('div')
  wrap.appendChild(frag)
  return { before: el.innerHTML, after: wrap.innerHTML }
}

/** True if the caret is at the very start of the element's plain text. */
export function caretAtStart(el: HTMLElement): boolean {
  return getCaretPlainOffset(el) === 0
}

/** True if the caret is at the very end of the element's plain text. */
export function caretAtEnd(el: HTMLElement): boolean {
  const off = getCaretPlainOffset(el)
  if (off === null) return false
  return off >= (el.textContent ?? '').length
}

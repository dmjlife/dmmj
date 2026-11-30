'use client'

import { useEffect, useState } from 'react'

type CaretRect = { left: number; top: number; height: number }

/**
 * Terminal-style flashing caret for the bullet contentEditables. The native
 * 1px caret is hidden via `caret-color: transparent` (globals.css) — this
 * 2px bar follows the collapsed selection instead, so the typing point is
 * always easy to see. Rendered once at the app root; viewport-fixed.
 */
export function FlashingCaret() {
  const [rect, setRect] = useState<CaretRect | null>(null)

  useEffect(() => {
    let raf = 0

    const place = () => {
      const sel = document.getSelection()
      if (!sel || sel.rangeCount === 0) return setRect(null)
      const range = sel.getRangeAt(0)
      if (!range.collapsed) return setRect(null) // a selection replaces the caret
      const node = range.startContainer
      const host = (
        node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement)
      )?.closest('[role="textbox"]') as HTMLElement | null
      if (!host || document.activeElement !== host) return setRect(null)
      let r = range.getBoundingClientRect()
      if (r.width === 0 && r.height === 0) {
        // empty element (or rect unavailable) — fall back to its box
        const hr = host.getBoundingClientRect()
        r = { left: hr.left, top: hr.top, height: hr.height } as DOMRect
      }
      if (r.left === 0 && r.top === 0 && r.height === 0) return setRect(null)
      setRect({ left: r.left, top: r.top, height: r.height || 24 })
    }

    // Selection changes on every keystroke and after our own caret
    // restoration (setCaretAtPlainOffset → addRange fires it too).
    const onLayout = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(place)
    }

    document.addEventListener('selectionchange', place)
    window.addEventListener('scroll', onLayout, true)
    window.addEventListener('resize', onLayout)
    window.addEventListener('blur', () => setRect(null))
    place()
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('selectionchange', place)
      window.removeEventListener('scroll', onLayout, true)
      window.removeEventListener('resize', onLayout)
    }
  }, [])

  if (!rect) return null
  return (
    <div
      aria-hidden
      data-flashing-caret
      className="pointer-events-none fixed z-30 w-[2px] rounded-full bg-neutral-700"
      style={{ left: rect.left, top: rect.top, height: rect.height, animation: 'caret-blink 1.1s infinite' }}
    />
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import type {
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { getCaretPlainOffset, setCaretAtPlainOffset } from '@/lib/caret'

type Props = {
  value: string
  placeholder?: string
  className?: string
  style?: CSSProperties
  /** Register the element for external focus control. */
  editableRef?: (el: HTMLDivElement | null) => void
  onInput?: (el: HTMLDivElement) => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  onPaste?: (e: ReactClipboardEvent<HTMLDivElement>) => void
  onFocus?: () => void
}

/**
 * Auto-growing contentEditable div for bullet text (sanitized HTML value).
 * The effect only touches the DOM when incoming HTML differs from what's
 * already rendered — so typing never resets the caret. When a rewrite is
 * unavoidable (the sanitizer stripped markup the browser inserted, e.g.
 * autocorrect/IME spans), the caret's plain-text offset is saved and
 * restored around it — otherwise Safari/iOS drops it to the start of the
 * line. Rewrites are also deferred while an IME composition is active,
 * since replacing innerHTML would cancel the composition session.
 */
export function AutoEditable({
  value,
  placeholder,
  className = '',
  style,
  editableRef,
  onInput,
  onKeyDown,
  onPaste,
  onFocus,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null)
  const composing = useRef(false)
  // Bumped after a composition ends so the effect re-runs and normalizes
  // any markup the IME left behind (the value alone may not have changed).
  const [postComposition, setPostComposition] = useState(0)

  // Native listeners (not React synthetic events) — the reliable way to
  // observe IME composition on contentEditable.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const start = () => {
      composing.current = true
    }
    const end = () => {
      composing.current = false
      setPostComposition((t) => t + 1)
    }
    el.addEventListener('compositionstart', start)
    el.addEventListener('compositionend', end)
    return () => {
      el.removeEventListener('compositionstart', start)
      el.removeEventListener('compositionend', end)
    }
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.innerHTML === value) return
    if (composing.current) return
    const doc = el.ownerDocument
    const focused = doc.activeElement === el
    const caret = focused ? getCaretPlainOffset(el) : null
    el.innerHTML = value
    if (caret !== null) setCaretAtPlainOffset(el, caret)
  }, [value, postComposition])

  return (
    <div
      ref={(el) => {
        ref.current = el
        editableRef?.(el)
      }}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      data-placeholder={placeholder}
      onInput={(e) => onInput?.(e.currentTarget)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onFocus={onFocus}
      style={style}
      className={`min-w-0 flex-1 whitespace-pre-wrap break-words outline-none ${className}`}
    />
  )
}

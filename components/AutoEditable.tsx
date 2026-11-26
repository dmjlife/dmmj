'use client'

import { useEffect, useRef } from 'react'
import type {
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react'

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
 * already rendered — so typing never resets the caret.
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

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.innerHTML !== value) el.innerHTML = value
  }, [value])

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
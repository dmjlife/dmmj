'use client'

import { useLayoutEffect, useRef } from 'react'
import type { TextareaHTMLAttributes } from 'react'

type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'rows'> & {
  value: string
  /** Register the element for external focus control. */
  textareaRef?: (el: HTMLTextAreaElement | null) => void
}

/** A textarea that grows with its content, for single- or multi-line bullets. */
export function AutoTextarea({ value, textareaRef, className = '', ...rest }: Props) {
  const inner = useRef<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      {...rest}
      rows={1}
      ref={(el) => {
        inner.current = el
        textareaRef?.(el)
      }}
      value={value}
      className={`w-full resize-none overflow-hidden bg-transparent outline-none ${className}`}
    />
  )
}
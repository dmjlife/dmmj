const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'BR'])

/** Plain text of an HTML string (for lengths, titles, labels). */
export function plainText(html: string): string {
  if (!html) return ''
  if (typeof document === 'undefined') return html.replace(/<[^>]*>/g, '')
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent ?? ''
}

/**
 * Strip everything except b/strong/i/em/u/s/br — no attributes, no empty
 * styling tags. Called on every save so stored HTML stays small and safe.
 */
export function sanitizeHTML(html: string): string {
  if (!html) return ''
  if (typeof document === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let guard = 0
  let unwrapped = true
  while (unwrapped && guard++ < 10) {
    unwrapped = false
    for (const el of Array.from(doc.body.querySelectorAll('*'))) {
      if (!ALLOWED_TAGS.has(el.tagName)) {
        el.replaceWith(...Array.from(el.childNodes))
        unwrapped = true
      }
    }
  }
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name)
    if (el.tagName !== 'BR' && el.children.length === 0 && (el.textContent ?? '') === '') {
      el.remove()
    }
  }
  return doc.body.innerHTML
}
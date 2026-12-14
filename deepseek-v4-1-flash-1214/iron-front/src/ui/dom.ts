/** Small DOM helpers shared by the UI modules. */

export function req<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector(selector)
  if (!el) throw new Error(`IRON FRONT UI: missing element ${selector}`)
  return el as T
}

export function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (className) el.className = className
  return el
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch)
}

/** A tiny value cache to skip redundant DOM writes in the 60 Hz update loop. */
export class Last<T> {
  value: T
  constructor(initial: T) {
    this.value = initial
  }
  /** returns true when the value changed (and stores it) */
  set(next: T): boolean {
    if (next === this.value) return false
    this.value = next
    return true
  }
}

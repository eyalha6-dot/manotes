// Note bodies are either plain text (older notes) or a small, safe subset of HTML
// produced by the rich editor (headings, bold, italic, underline, strike, lists).

const ALLOWED = new Set(['DIV', 'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'SPAN'])
const HTML_RE = /<\/?(div|p|br|b|strong|i|em|u|s|strike|h1|h2|h3|ul|ol|li|span)[\s>/]/i

export const isHtml = (body: string) => HTML_RE.test(body)

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Body → safe HTML for the editor. */
export function toHtml(body: string): string {
  if (!body) return ''
  if (!isHtml(body)) return body.split('\n').map((l) => `<div>${l ? esc(l) : '<br>'}</div>`).join('')
  return sanitize(body)
}

export function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const root = doc.body.firstElementChild as HTMLElement
  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      walk(child)
      if (!ALLOWED.has(child.tagName)) {
        // keep the text, drop the tag
        child.replaceWith(...child.childNodes)
        continue
      }
      for (const a of [...child.attributes]) child.removeAttribute(a.name)
    }
  }
  walk(root)
  return root.innerHTML
}

/** Body → plain text (for previews and search). */
export function toPlain(body: string): string {
  if (!body || !isHtml(body)) return body
  const doc = new DOMParser().parseFromString(`<div>${body.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|h1|h2|h3|li)>/gi, '\n$&')}</div>`, 'text/html')
  return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}

/** True when the HTML has no visible text. */
export const htmlEmpty = (html: string) => !toPlain(html).trim()

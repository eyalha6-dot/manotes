import type { ListItem, Note } from './types'
import { nowIso, uid } from './util'

/** Passwords are notes with kind 'password'; each item is a field (label + value, secret = hidden by default). */
export const isPassword = (n: Pick<Note, 'kind'>) => n.kind === 'password'

export function newField(label = '', secret = false): ListItem {
  return { id: uid(), label, text: '', secret, done: false }
}

export function newPassword(): Note {
  return {
    id: uid(), kind: 'password', title: '', body: '',
    items: [newField('שם משתמש'), newField('סיסמה', true), newField('אתר')],
    color: 'white', pinned: false, deleted: false, created_at: nowIso(), updated_at: nowIso()
  }
}

const USER_RE = /משתמש|מייל|אימייל|user|login|e-?mail|טלפון|ת\.?ז/i
const SITE_RE = /אתר|כתובת|site|url|web|link/i

/** The login (shown under the name and copied with the person button). */
export function loginField(n: Note): ListItem | undefined {
  const open = n.items.filter((f) => !f.secret && f.text.trim())
  return open.find((f) => USER_RE.test(f.label ?? '')) ?? open.find((f) => !SITE_RE.test(f.label ?? ''))
}
export function secretField(n: Note): ListItem | undefined {
  return n.items.find((f) => f.secret && f.text)
}
export function siteField(n: Note): ListItem | undefined {
  return n.items.find((f) => !f.secret && f.text.trim() && SITE_RE.test(f.label ?? ''))
}
/** Text that search may look at: never the secret values. */
export function searchable(n: Note): string[] {
  return [n.title, ...n.items.flatMap((f) => (f.secret ? [f.label ?? ''] : [f.label ?? '', f.text]))]
}

/** Same length for every hidden value, so the dots never hint at how long a password is. */
export const MASK = '••••••••'

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older Safari / no permission: fall back to a hidden textarea.
    const ta = document.createElement('textarea')
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'
    document.body.appendChild(ta); ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    ta.remove()
    return ok
  }
}

const SETS = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%&*?-_']
/** Strong random password (16 chars, every kind of character, no look-alikes like l/1/O/0). */
export function generatePassword(len = 16): string {
  const all = SETS.join('')
  const rnd = (max: number) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % max }
  const out = SETS.map((s) => s[rnd(s.length)])
  while (out.length < len) out.push(all[rnd(all.length)])
  for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]] }
  return out.join('')
}

/** Monogram letter + a calm tint picked from the name, so each service gets its own steady color. */
export function monogram(title: string): { letter: string; hue: number } {
  const t = title.trim()
  let h = 0
  for (const ch of t.toLowerCase()) h = (h * 31 + ch.codePointAt(0)!) % 360
  return { letter: t ? [...t][0].toUpperCase() : '?', hue: h }
}

/** A–Z / א–ת section for the list (digits and symbols go under #). */
export function letterOf(title: string): string {
  const c = [...title.trim()][0]?.toUpperCase() ?? ''
  return /[A-Zא-ת]/.test(c) ? c : '#'
}

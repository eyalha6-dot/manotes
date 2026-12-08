import type { Note, Reminder } from './types'
import { supabase } from './supabase'
import { getState, saveNote, saveReminder, deleteReminder, deleteNote } from './store'
import { fromInputs, fmtFullDate, fmtTime, nowIso, uid, alertLabel } from './util'

export type ChatMsg = { role: 'user' | 'assistant'; text: string; done?: Applied[] }
export type Action =
  | { type: 'create_reminder'; title: string; date: string; time: string; alerts: number[]; repeat: Reminder['repeat'] }
  | { type: 'add_to_list'; list: string; items: string[] }
  | { type: 'create_note'; title: string; body: string }
export type Applied = { label: string; detail: string; undo: () => void; open: { kind: 'reminder'; id: string } | { kind: 'note'; id: string } }

function context() {
  const s = getState()
  const reminders = s.reminders.filter((r) => !r.deleted && !r.done && r.kind !== 'timer').sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 40)
    .map((r) => ({ title: r.title, when: `${fmtFullDate(new Date(r.due_at))} ${fmtTime(new Date(r.due_at))}` }))
  const lists = s.notes.filter((n) => !n.deleted && n.kind === 'list')
    .map((n) => ({ title: n.title || 'רשימה', open: n.items.filter((i) => !i.done).map((i) => i.text) }))
  return { reminders, lists }
}

const ERR: Record<string, string> = {
  auth: 'צריך להתחבר לחשבון (בהגדרות) כדי להשתמש בעוזר.',
  not_allowed: 'העוזר פתוח רק לחשבון של אייל.',
  no_key: 'העוזר עוד לא מחובר: חסר מפתח Claude בהגדרות השרת.',
  upstream: 'לא הצלחתי להגיע ל-Claude כרגע. נסה שוב עוד רגע.'
}

export async function ask(history: ChatMsg[]): Promise<{ reply: string; actions: Action[] }> {
  if (!supabase) throw new Error('העוזר צריך חיבור לשרת.')
  const { data: sess } = await supabase.auth.getSession()
  if (!sess.session) throw new Error(ERR.auth)
  if (!navigator.onLine) throw new Error('אין חיבור לאינטרנט.')
  const { data, error } = await supabase.functions.invoke('assistant', {
    body: { messages: history.map((m) => ({ role: m.role, text: m.text })), context: context() }
  })
  if (error) {
    let code = ''
    try { code = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* ignore */ }
    throw new Error(ERR[code] ?? ERR.upstream)
  }
  return data as { reply: string; actions: Action[] }
}

const norm = (s: string) => s.replace(/[\s"'״׳-]/g, '').toLowerCase()

export function apply(actions: Action[]): Applied[] {
  const out: Applied[] = []
  for (const a of actions) {
    if (a.type === 'create_reminder' && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && /^\d{1,2}:\d{2}$/.test(a.time)) {
      const due = fromInputs(a.date, a.time)
      const alerts = [...new Set((a.alerts ?? [0]).filter((n) => Number.isInteger(n) && n >= -1))]
      const r: Reminder = { id: uid(), title: a.title.trim() || 'תזכורת', due_at: due.toISOString(), repeat: a.repeat ?? 'none',
        alerts: alerts.length ? alerts : [0], notified: [], done: false, deleted: false, created_at: nowIso(), updated_at: nowIso() }
      saveReminder(r)
      out.push({ label: r.title, detail: `${fmtFullDate(due)} · ${fmtTime(due)} · ${r.alerts.map(alertLabel).join(', ')}`,
        undo: () => deleteReminder(r.id), open: { kind: 'reminder', id: r.id } })
    } else if (a.type === 'add_to_list' && a.items?.length) {
      const lists = getState().notes.filter((n) => !n.deleted && n.kind === 'list')
      const existing = lists.find((n) => norm(n.title) === norm(a.list)) ?? lists.find((n) => norm(n.title).includes(norm(a.list)) || norm(a.list).includes(norm(n.title) || '§'))
      const items = a.items.map((t) => ({ id: uid(), text: t.trim(), done: false })).filter((i) => i.text)
      if (existing) {
        const before = existing
        saveNote({ ...existing, items: [...existing.items, ...items] })
        out.push({ label: `${existing.title || 'רשימה'}: נוסף`, detail: items.map((i) => i.text).join(', '),
          undo: () => { const cur = getState().notes.find((n) => n.id === before.id); if (cur) saveNote({ ...cur, items: cur.items.filter((i) => !items.some((x) => x.id === i.id)) }) },
          open: { kind: 'note', id: existing.id } })
      } else {
        const n: Note = { id: uid(), kind: 'list', title: a.list.trim() || 'רשימה', body: '', items, color: 'white', pinned: false, deleted: false, created_at: nowIso(), updated_at: nowIso() }
        saveNote(n)
        out.push({ label: `רשימה חדשה: ${n.title}`, detail: items.map((i) => i.text).join(', '), undo: () => deleteNote(n.id), open: { kind: 'note', id: n.id } })
      }
    } else if (a.type === 'create_note') {
      const n: Note = { id: uid(), kind: 'note', title: a.title.trim(), body: a.body ?? '', items: [], color: 'white', pinned: false, deleted: false, created_at: nowIso(), updated_at: nowIso() }
      saveNote(n)
      out.push({ label: `פתק: ${n.title || 'ללא כותרת'}`, detail: n.body.slice(0, 80), undo: () => deleteNote(n.id), open: { kind: 'note', id: n.id } })
    }
  }
  return out
}

// ---- voice ------------------------------------------------------------------
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const SRClass = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition
export const voiceSupported = !!SRClass

export function listen(onText: (text: string, final: boolean) => void, onEnd: (err?: string) => void): () => void {
  if (!SRClass) { onEnd('unsupported'); return () => undefined }
  const rec = new SRClass()
  rec.lang = 'he-IL'; rec.interimResults = true; rec.continuous = false
  let err: string | undefined
  rec.onresult = (e) => {
    let text = ''; let final = false
    for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; final = e.results[i].isFinal }
    onText(text, final)
  }
  rec.onerror = (e) => { err = e.error }
  rec.onend = () => onEnd(err)
  try { rec.start() } catch { onEnd('start') }
  return () => rec.stop()
}

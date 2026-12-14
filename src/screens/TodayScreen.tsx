import { useState } from 'react'
import type { Note, Reminder } from '../types'
import { IconBell, IconCheck, IconList, IconMic, IconNote, IconPlus, IconSparkle } from '../components/Icons'
import { AutoText } from '../components/AutoText'
import { SwipeRow } from '../components/SwipeRow'
import { StarButton, starredFirst } from '../components/StarButton'
import { toast } from '../components/Toast'
import { getState, saveNote, useJustSaved, useStore } from '../store'
import { fmtFullDate, greeting, savedClass, uid } from '../util'
import { useNickname } from '../nickname'
import { ReminderRow } from './ReminderRow'

// The AI assistant is on hold until Eyal adds an Anthropic API key (see README).
const ASSISTANT_ENABLED = false
const MAIN_TITLE = 'המשימות שלי'

export function TodayScreen({ onNewReminder, onNewNote, onOpenReminder, onOpenNote, onSettings, onAssistant, goto }: {
  onNewReminder: () => void; onNewNote: (k: Note['kind']) => void
  onOpenReminder: (r: Reminder) => void; onOpenNote: (n: Note) => void
  onSettings: () => void; onAssistant: () => void; goto: (t: 'reminders' | 'notes') => void
}) {
  const reminders = useStore((s) => s.reminders)
  const notes = useStore((s) => s.notes)
  const sync = useStore((s) => s.sync)
  const nick = useNickname()
  const [checking, setChecking] = useState<string[]>([])
  const [quick, setQuick] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const now = new Date()

  const upcoming = reminders.filter((r) => !r.deleted && !r.done && r.kind !== 'timer').sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 3)
  const lists = notes.filter((n) => !n.deleted && n.kind === 'list')
  // The main tasks board: one list note (synced like any list) that lives on the home screen.
  const main = lists.find((n) => n.title.trim() === MAIN_TITLE)
  const mainSaved = useJustSaved(main?.id ?? '')
  const [leaving, setLeaving] = useState<string[]>([])
  const open = main ? starredFirst(main.items.filter((i) => !i.done)) : []
  const doneCount = main ? main.items.filter((i) => i.done).length : 0

  const mutate = (fn: (items: Note['items']) => Note['items'], quiet = true) => {
    const cur = main && getState().notes.find((n) => n.id === main.id)
    if (cur) saveNote({ ...cur, items: fn(cur.items) }, { quiet })
  }
  function toggleStar(id: string) { navigator.vibrate?.(8); mutate((items) => items.map((x) => (x.id === id ? { ...x, star: !x.star } : x))) }
  /** Check off: tick + strike, then the row folds away and the task is kept as done (with undo). */
  function complete(id: string, text: string) {
    if (checking.includes(id) || leaving.includes(id)) return
    navigator.vibrate?.(8)
    setChecking((c) => [...c, id])
    setTimeout(() => setLeaving((l) => [...l, id]), 520)
    setTimeout(() => {
      mutate((items) => items.map((x) => (x.id === id ? { ...x, done: true } : x)))
      setChecking((c) => c.filter((x) => x !== id)); setLeaving((l) => l.filter((x) => x !== id))
      toast(`בוצע: ${text}`, () => mutate((items) => items.map((x) => (x.id === id ? { ...x, done: false } : x))))
    }, 900)
  }
  function removeItem(id: string) {
    const cur = main && getState().notes.find((n) => n.id === main.id)
    if (!cur) return
    const idx = cur.items.findIndex((x) => x.id === id), it = cur.items[idx]
    if (!it) return
    mutate((items) => items.filter((x) => x.id !== id))
    toast('המשימה נמחקה', () => mutate((items) => { const next = items.filter((x) => x.id !== id); next.splice(Math.min(idx, next.length), 0, it); return next }))
  }
  /** Tap a task to fix its text; Enter or tapping elsewhere saves, Esc cancels, emptying it deletes it (with undo). */
  function finishEdit() {
    const e = editing
    if (!e) return
    setEditing(null)
    const text = e.text.trim()
    const cur = main && getState().notes.find((n) => n.id === main.id)
    const before = cur?.items.find((x) => x.id === e.id)
    if (!before || text === before.text) return
    if (!text) { removeItem(e.id); return }
    mutate((items) => items.map((x) => (x.id === e.id ? { ...x, text } : x)), false)
  }
  /** Quick add: new task at the top. The board is created with its first task. */
  function addQuick() {
    const text = quick.trim()
    if (!text) return
    const item = { id: uid(), text, done: false }
    const cur = main && getState().notes.find((n) => n.id === main.id)
    if (cur) saveNote({ ...cur, items: [item, ...cur.items] })
    else {
      const t = new Date().toISOString()
      saveNote({ id: uid(), kind: 'list', title: MAIN_TITLE, body: '', items: [item], color: 'white', pinned: false, deleted: false, created_at: t, updated_at: t })
    }
    setQuick('')
    navigator.vibrate?.(8)
  }

  return (
    <>
      <header className="header">
        <div className="greet">
          <span className="eyebrow">{fmtFullDate(now)}</span>
          <h1 key={nick}>{greeting(now)}, <span className="nick">{nick}</span></h1>
        </div>
        <button className="avatar-btn" aria-label="הגדרות וחשבון" onClick={onSettings}>
          <span className="logo-glow"><img src={`${import.meta.env.BASE_URL}avatar-v3.png`} alt="" /></span>
          {sync === 'signed-out' && <span aria-hidden="true" style={{ position: 'absolute', top: 8, left: 8, width: 10, height: 10, borderRadius: 5, background: '#FFB547' }} />}
        </button>
      </header>

      {ASSISTANT_ENABLED && <button className="ask-bar" onClick={onAssistant}>
        <IconSparkle size={22} /><span style={{ flex: 1 }}>ספר לי מה לזכור…</span><IconMic size={20} />
      </button>}

      <div className="quick today-quick">
        <button onClick={onNewReminder}><IconBell />תזכורת</button>
        <button onClick={() => onNewNote('list')}><IconList />רשימה</button>
        <button onClick={() => onNewNote('note')}><IconNote />פתק</button>
      </div>

      <section className="section today-tasks">
        <div className="section-head">
          <h2>המשימות שלי</h2>
          {main && <button className="link" onClick={() => onOpenNote(main)}>{open.length ? `${open.length} פתוחות` : 'הכל'}{doneCount ? ` · ${doneCount} בוצעו` : ''}</button>}
        </div>
        <div className={`card list tasks-board${savedClass(mainSaved)}`} style={{ padding: '4px 0' }}>
          <div className="list-edit-row today-item add-row">
            <span className="circle-check add" aria-hidden="true"><IconPlus size={15} /></span>
            <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">משימה חדשה</span>
              <AutoText className="item-input" value={quick} placeholder="הוסף משימה…" enterKeyHint="done"
                onChange={(e) => setQuick(e.target.value)} onEnter={addQuick} onBlur={addQuick} /></label>
          </div>
          {open.map((i) => {
            const anim = checking.includes(i.id), out = leaving.includes(i.id)
            return (
              <div key={i.id} className={`task-wrap${out ? ' leaving' : ''}`}>
                <SwipeRow onDelete={() => removeItem(i.id)} deleteLabel={i.text}>
                  <div className={`list-edit-row today-item${anim ? ' just-checked' : ''}`} style={{ minHeight: 48 }}>
                    <button className={`circle-check${anim ? ' on burst' : ' off'}`} aria-label={`סמן כבוצע: ${i.text}`} onClick={() => complete(i.id, i.text)}>
                      {anim && <IconCheck size={16} />}
                    </button>
                    {editing?.id === i.id
                      ? <label className="item-edit"><span className="sr-only">עריכת משימה</span>
                          <AutoText className="item-input" value={editing.text} autoFocus enterKeyHint="done"
                            onFocus={(e) => { const el = e.currentTarget; el.setSelectionRange(el.value.length, el.value.length) }}
                            onChange={(e) => setEditing({ id: i.id, text: e.target.value })} onEnter={finishEdit} onBlur={finishEdit}
                            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }} /></label>
                      : <span className="item-text editable" role="button" tabIndex={0} aria-label={`ערוך: ${i.text}`} style={{ fontSize: 17, marginInlineEnd: 'auto' }}
                          onClick={() => !anim && setEditing({ id: i.id, text: i.text })}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditing({ id: i.id, text: i.text }) } }}>{i.text}</span>}
                    <StarButton on={!!i.star} text={i.text} onToggle={() => toggleStar(i.id)} />
                  </div>
                </SwipeRow>
              </div>
            )
          })}
          {open.length === 0 && (
            <div className="tasks-empty">{doneCount ? 'הכל בוצע. כל הכבוד 🎉' : 'כאן נמצאות המשימות שלך. כתוב משימה למעלה.'}</div>
          )}
        </div>
      </section>

      <section className="section today-next">
        <div className="section-head"><h2>הבא בתור</h2><button className="link" onClick={() => goto('reminders')}>הכל</button></div>
        {upcoming.length
          ? <div className="card list loop-stroke">{upcoming.map((r) => <ReminderRow key={r.id} r={r} onOpen={() => onOpenReminder(r)} />)}</div>
          : <div className="card empty">אין תזכורות קרובות. זמן טוב לנשום.</div>}
      </section>

      {lists.length === 0 && notes.filter((n) => !n.deleted).length > 0 && (
        <button className="link" onClick={() => goto('notes')}>לכל הפתקים</button>
      )}
    </>
  )
}

import { useState } from 'react'
import type { Note, Reminder } from '../types'
import { IconBell, IconCheck, IconList, IconMic, IconNote, IconPlus, IconSparkle } from '../components/Icons'
import { AutoText } from '../components/AutoText'
import { getState, saveNote, useJustSaved, useStore } from '../store'
import { fmtFullDate, greeting, savedClass, uid } from '../util'
import { useNickname } from '../nickname'
import { ReminderRow } from './ReminderRow'

// The AI assistant is on hold until Eyal adds an Anthropic API key (see README).
const ASSISTANT_ENABLED = false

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
  const now = new Date()

  const upcoming = reminders.filter((r) => !r.deleted && !r.done && r.kind !== 'timer').sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 3)
  const lists = notes.filter((n) => !n.deleted && n.kind === 'list')
  const list = lists.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))[0]
  const listSaved = useJustSaved(list?.id ?? '')
  // Natural order: items don't jump around when checked here.
  const listItems = list ? list.items.slice(0, 6) : []
  /** Quick add from the Today card: the new task goes to the top of the list. */
  function addQuick() {
    const text = quick.trim()
    if (!text || !list) return
    const cur = getState().notes.find((n) => n.id === list.id)
    if (!cur) return
    saveNote({ ...cur, items: [{ id: uid(), text, done: false }, ...cur.items] })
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
          <img src={`${import.meta.env.BASE_URL}avatar-v2.png`} alt="" />
          {sync === 'signed-out' && <span aria-hidden="true" style={{ position: 'absolute', top: 8, left: 8, width: 10, height: 10, borderRadius: 5, background: '#FFB547' }} />}
        </button>
      </header>

      {ASSISTANT_ENABLED && <button className="ask-bar" onClick={onAssistant}>
        <IconSparkle size={22} /><span style={{ flex: 1 }}>ספר לי מה לזכור…</span><IconMic size={20} />
      </button>}

      <div className="quick">
        <button onClick={onNewReminder}><IconBell />תזכורת</button>
        <button onClick={() => onNewNote('list')}><IconList />רשימה</button>
        <button onClick={() => onNewNote('note')}><IconNote />פתק</button>
      </div>

      <section className="section">
        <div className="section-head"><h2>הבא בתור</h2><button className="link" onClick={() => goto('reminders')}>הכל</button></div>
        {upcoming.length
          ? <div className="card list loop-stroke">{upcoming.map((r) => <ReminderRow key={r.id} r={r} onOpen={() => onOpenReminder(r)} />)}</div>
          : <div className="card empty">אין תזכורות קרובות. זמן טוב לנשום.</div>}
      </section>

      {list && (
        <section className="section">
          <div className="section-head">
            <h2>{list.title || 'רשימה'}</h2>
            <button className="link" onClick={() => onOpenNote(list)}>{list.items.filter((i) => i.done).length} מתוך {list.items.length}</button>
          </div>
          <div className={`card list${savedClass(listSaved)}`} style={{ padding: '4px 0' }}>
            <div className="list-edit-row today-item add-row">
              <span className="circle-check add" aria-hidden="true"><IconPlus size={15} /></span>
              <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">משימה חדשה ב{list.title || 'רשימה'}</span>
                <AutoText className="item-input" value={quick} placeholder="הוסף משימה…" enterKeyHint="done"
                  onChange={(e) => setQuick(e.target.value)} onEnter={addQuick} onBlur={addQuick} /></label>
            </div>
            {listItems.map((i) => {
              const anim = checking.includes(i.id)
              const toggle = () => {
                const cur = getState().notes.find((n) => n.id === list.id)
                if (!cur) return
                const nowDone = !i.done
                if (nowDone) { navigator.vibrate?.(8); setChecking((c) => [...c, i.id]); setTimeout(() => setChecking((c) => c.filter((x) => x !== i.id)), 700) }
                else setChecking((c) => c.filter((x) => x !== i.id))
                saveNote({ ...cur, items: cur.items.map((x) => (x.id === i.id ? { ...x, done: nowDone } : x)) }, { quiet: true })
              }
              return (
                <div key={i.id} className={`list-edit-row today-item${anim ? ' just-checked' : ''}${i.done ? ' done' : ''}`} style={{ minHeight: 48 }}>
                  <button className={`circle-check${i.done ? ' on' : ' off'}${anim ? ' burst' : ''}`} aria-label={i.done ? `בטל סימון: ${i.text}` : `סמן: ${i.text}`} onClick={toggle}>
                    {i.done && <IconCheck size={16} />}
                  </button>
                  <span className="item-text" style={{ fontSize: 17, marginInlineEnd: 'auto', color: i.done ? 'var(--muted)' : undefined, textDecoration: i.done && !anim ? 'line-through' : undefined }}>{i.text}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {!list && lists.length === 0 && notes.filter((n) => !n.deleted).length > 0 && (
        <button className="link" onClick={() => goto('notes')}>לכל הפתקים</button>
      )}
    </>
  )
}

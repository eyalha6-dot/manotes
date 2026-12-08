import { useState } from 'react'
import type { Reminder } from '../types'
import { IconPlus } from '../components/Icons'
import { useStore } from '../store'
import { dayDiff } from '../util'
import { ReminderRow } from './ReminderRow'

type Filter = 'upcoming' | 'repeating' | 'done'

function groupOf(r: Reminder, now: Date): string {
  const due = new Date(r.due_at)
  if (due < now) return 'באיחור'
  const d = dayDiff(due, now)
  if (d === 0) return 'היום'
  if (d === 1) return 'מחר'
  if (d < 7) return 'השבוע'
  return 'בהמשך'
}
const ORDER = ['באיחור', 'היום', 'מחר', 'השבוע', 'בהמשך']

export function RemindersScreen({ onNew, onOpen }: { onNew: () => void; onOpen: (r: Reminder) => void }) {
  const all = useStore((s) => s.reminders)
  const [filter, setFilter] = useState<Filter>('upcoming')
  const now = new Date()
  const live = all.filter((r) => !r.deleted && r.kind !== 'timer')
  const byDue = (a: Reminder, b: Reminder) => a.due_at.localeCompare(b.due_at)

  let body
  if (filter === 'done') {
    const done = live.filter((r) => r.done).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 50)
    body = done.length
      ? <div className="card list">{done.map((r) => <ReminderRow key={r.id} r={r} onOpen={() => onOpen(r)} />)}</div>
      : <p className="empty">עוד לא סימנת תזכורות כבוצעו.</p>
  } else if (filter === 'repeating') {
    const rep = live.filter((r) => !r.done && r.repeat !== 'none').sort(byDue)
    body = rep.length
      ? <div className="card list">{rep.map((r) => <ReminderRow key={r.id} r={r} onOpen={() => onOpen(r)} />)}</div>
      : <p className="empty">אין תזכורות חוזרות. אפשר להגדיר "כל יום" או "כל שבוע" בעריכת תזכורת.</p>
  } else {
    const upcoming = live.filter((r) => !r.done).sort(byDue)
    const groups = new Map<string, Reminder[]>()
    for (const r of upcoming) { const g = groupOf(r, now); groups.set(g, [...(groups.get(g) ?? []), r]) }
    body = upcoming.length
      ? ORDER.filter((g) => groups.has(g)).map((g) => (
        <section key={g} className="section">
          <h2 className="section-label" style={g === 'באיחור' ? { color: 'var(--danger)' } : undefined}>{g}</h2>
          <div className="card list">{groups.get(g)!.map((r) => <ReminderRow key={r.id} r={r} showDay={g !== 'היום' && g !== 'מחר'} onOpen={() => onOpen(r)} />)}</div>
        </section>
      ))
      : <p className="empty">אין תזכורות קרובות.<br />לחץ על + כדי להוסיף.</p>
  }

  return (
    <>
      <header className="header">
        <h1>תזכורות</h1>
        <button className="icon-btn" aria-label="תזכורת חדשה" onClick={onNew}><IconPlus /></button>
      </header>
      <div className="segmented" role="group" aria-label="סינון">
        <button aria-pressed={filter === 'upcoming'} onClick={() => setFilter('upcoming')}>קרובות</button>
        <button aria-pressed={filter === 'repeating'} onClick={() => setFilter('repeating')}>חוזרות</button>
        <button aria-pressed={filter === 'done'} onClick={() => setFilter('done')}>הושלמו</button>
      </div>
      <div key={filter} className="swap-in" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>{body}</div>
    </>
  )
}

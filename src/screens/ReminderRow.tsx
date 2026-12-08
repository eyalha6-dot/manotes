import type { Reminder } from '../types'
import { IconCheck, IconRepeat } from '../components/Icons'
import { toast } from '../components/Toast'
import { completeReminder, saveReminder, useJustSaved } from '../store'
import { alertLabel, fmtTime, relDay, repeatLabel, untilLabel, savedClass } from '../util'

export function ReminderRow({ r, onOpen, showDay = true }: { r: Reminder; onOpen: () => void; showDay?: boolean }) {
  const due = new Date(r.due_at)
  const saved = useJustSaved(r.id)
  const overdue = !r.done && due.getTime() < Date.now()
  const until = untilLabel(due)
  const sub = [showDay ? relDay(due) : null, fmtTime(due), r.repeat !== 'none' ? repeatLabel[r.repeat] : null].filter(Boolean).join(' · ')

  function toggle() {
    if (r.done) { saveReminder({ ...r, done: false }); return }
    const before = { ...r }
    completeReminder(r.id)
    toast(r.repeat === 'none' ? 'סומן כבוצע' : 'הועבר לפעם הבאה', () => saveReminder(before))
  }

  return (
    <div className={`row${savedClass(saved)}`}>
      <button className={`circle-check${r.done ? ' on' : ''}`} aria-label={r.done ? `בטל סימון: ${r.title}` : `סמן כבוצע: ${r.title}`} onClick={toggle}>
        {r.done && <IconCheck size={16} />}
      </button>
      <button className="row-main" onClick={onOpen}>
        <span className="row-title" style={r.done ? { color: 'var(--muted)', textDecoration: 'line-through' } : undefined}>{r.title}</span>
        <span className="row-sub" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {r.repeat !== 'none' && <IconRepeat size={14} />}{sub}
        </span>
        {r.alerts.some((a) => a !== 0) && !r.done && (
          <span className="chips" style={{ gap: 6, marginTop: 6 }}>
            {r.alerts.filter((a) => a !== 0).map((a) => <span key={a} className="pill accent">{alertLabel(a)}</span>)}
          </span>
        )}
      </button>
      {overdue ? <span className="pill danger">באיחור</span> : until && !r.done ? <span className="pill warm">{until}</span> : null}
    </div>
  )
}

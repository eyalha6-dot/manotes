import { useState } from 'react'
import type { Reminder, Repeat } from '../types'
import { Sheet, useSheetDismiss } from '../components/Sheet'
import { IconTrash } from '../components/Icons'
import { toast } from '../components/Toast'
import { deleteReminder, getState, saveReminder } from '../store'
import { addDays, alertLabel, fromInputs, nowIso, repeatLabel, toDateInput, toTimeInput, uid } from '../util'

const ALERT_OPTIONS = [0, 10, 60, -1, 1440]

export function newReminder(): Reminder {
  const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1)
  return { id: uid(), title: '', due_at: d.toISOString(), repeat: 'none', alerts: [0], notified: [], done: false, deleted: false, created_at: nowIso(), updated_at: nowIso() }
}

export function ReminderEditor({ reminder, onClose }: { reminder: Reminder; onClose: () => void }) {
  const [isNew] = useState(() => !getState().reminders.some((r) => r.id === reminder.id))
  const due = new Date(reminder.due_at)
  const [title, setTitle] = useState(reminder.title)
  const [date, setDate] = useState(toDateInput(due))
  const [time, setTime] = useState(toTimeInput(due))
  const [repeat, setRepeat] = useState<Repeat>(reminder.repeat)
  const [alerts, setAlerts] = useState<number[]>(reminder.alerts)
  const { leaving, dismiss } = useSheetDismiss(onClose)

  const today = new Date()
  const quickDays = [
    { label: 'היום', d: today },
    { label: 'מחר', d: addDays(today, 1) },
    { label: 'בעוד שבוע', d: addDays(today, 7) }
  ]

  function toggleAlert(a: number) {
    setAlerts((xs) => (xs.includes(a) ? xs.filter((x) => x !== a) : [...xs, a].sort((x, y) => x - y)))
  }

  function save() {
    if (!title.trim()) return
    const dueAt = fromInputs(date, time).toISOString()
    const changedTiming = dueAt !== reminder.due_at || JSON.stringify(alerts) !== JSON.stringify(reminder.alerts)
    saveReminder({ ...reminder, title: title.trim(), due_at: dueAt, repeat, alerts: alerts.length ? alerts : [0], notified: changedTiming ? [] : reminder.notified, done: changedTiming ? false : reminder.done })
    toast(isNew ? 'התזכורת נוצרה' : 'התזכורת עודכנה')
    dismiss()
  }

  function remove() {
    deleteReminder(reminder.id)
    toast('התזכורת נמחקה', () => saveReminder({ ...reminder, deleted: false }))
    dismiss()
  }

  return (
    <Sheet title={isNew ? 'תזכורת חדשה' : 'עריכת תזכורת'} onClose={dismiss} leaving={leaving} cancelLabel="ביטול"
      actions={<button className="save-btn" onClick={save} disabled={!title.trim()}>שמור</button>}>
      <label className="field">
        <span>מה להזכיר?</span>
        <input className="input big" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="למשל: תור לספר" autoFocus={isNew}
          onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
      </label>
      <div className="field">
        <span>מתי?</span>
        <div className="chips">
          {quickDays.map((q) => (
            <button key={q.label} className="chip" aria-pressed={date === toDateInput(q.d)} onClick={() => setDate(toDateInput(q.d))}>{q.label}</button>
          ))}
        </div>
        <div className="two">
          <label className="field"><span className="sr-only">תאריך</span><input className="input dt" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <label className="field"><span className="sr-only">שעה</span><input className="input dt" type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
        </div>
      </div>
      <div className="field">
        <span>התראות</span>
        <div className="chips">
          {ALERT_OPTIONS.map((a) => (
            <button key={a} className="chip" aria-pressed={alerts.includes(a)} onClick={() => toggleAlert(a)}>{alertLabel(a)}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span>חזרה</span>
        <div className="segmented" role="group" aria-label="חזרה">
          {(Object.keys(repeatLabel) as Repeat[]).map((r) => (
            <button key={r} aria-pressed={repeat === r} onClick={() => setRepeat(r)}>{repeatLabel[r]}</button>
          ))}
        </div>
      </div>
      {!isNew && <button className="btn danger" onClick={remove} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><IconTrash size={20} />מחק תזכורת</button>}
    </Sheet>
  )
}

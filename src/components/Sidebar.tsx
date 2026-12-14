import { useEffect, useState } from 'react'
import type { Note } from '../types'
import type { Tab } from './TabBar'
import { IconBell, IconClaude, IconClock, IconDownload, IconGear, IconHome, IconKeyboard, IconList, IconNote, IconWeather } from './Icons'
import { useStore, type SyncStatus } from '../store'
import { useClaude } from '../claudeInbox'
import { installApp, useCanInstall } from '../desktop'
import { WINDOWS_DOWNLOAD, desktopApp, isWindows } from '../desktopApp'

const NAV: { id: Tab; label: string; Icon: typeof IconHome }[] = [
  { id: 'today', label: 'היום', Icon: IconHome },
  { id: 'reminders', label: 'תזכורות', Icon: IconBell },
  { id: 'notes', label: 'פתקים', Icon: IconNote },
  { id: 'clock', label: 'שעון', Icon: IconClock },
  { id: 'weather', label: 'תחזית', Icon: IconWeather },
  { id: 'claude', label: 'קלוד', Icon: IconClaude }
]

const SYNC: Record<SyncStatus, string> = {
  local: 'שמור במחשב הזה', 'signed-out': 'לא מחובר: אין סנכרון', syncing: 'מסנכרן…', synced: 'מסונכרן עם הטלפון', offline: 'אין חיבור, יסונכרן אחר כך'
}

function useMinute() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let id = 0
    const tick = () => { setNow(new Date()); id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50) }
    id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50)
    return () => clearTimeout(id)
  }, [])
  return now
}

export function Sidebar({ current, onChange, onNewReminder, onNewNote, onSettings, onShortcuts }: {
  current: Tab; onChange: (t: Tab) => void; onNewReminder: () => void; onNewNote: (k: Note['kind']) => void
  onSettings: () => void; onShortcuts: () => void
}) {
  const reminders = useStore((s) => s.reminders)
  const notes = useStore((s) => s.notes)
  const sync = useStore((s) => s.sync)
  const claudeOpen = useClaude((s) => s.items.filter((i) => !i.deleted && i.status === 'open').length)
  const canInstall = useCanInstall()
  const now = useMinute()
  const idx = Math.max(0, NAV.findIndex((n) => n.id === current))

  const dayEnd = new Date(now); dayEnd.setHours(23, 59, 59, 999)
  const live = reminders.filter((r) => !r.deleted && !r.done && r.kind !== 'timer')
  const counts: Partial<Record<Tab, number>> = {
    today: live.filter((r) => new Date(r.due_at) <= dayEnd).length,
    reminders: live.length,
    notes: notes.filter((n) => !n.deleted && n.kind !== 'password').length,
    claude: claudeOpen
  }

  return (
    <aside className="side" aria-label="ניווט ראשי">
      <div className="side-brand">
        <span className="logo-glow"><img src={`${import.meta.env.BASE_URL}avatar-v3.png`} alt="" /></span>
        <div>
          <strong>MaNotes</strong>
          <span className="side-clock">
            {new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)}
            <b>{new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(now)}</b>
          </span>
        </div>
      </div>

      <div className="side-new" role="group" aria-label="יצירה">
        <button onClick={onNewReminder} title="תזכורת חדשה (R)"><IconBell size={19} /><span>תזכורת</span></button>
        <button onClick={() => onNewNote('list')} title="רשימה חדשה (L)"><IconList size={19} /><span>רשימה</span></button>
        <button onClick={() => onNewNote('note')} title="פתק חדש (N)"><IconNote size={19} /><span>פתק</span></button>
      </div>

      <nav className="side-nav" style={{ '--i': idx } as React.CSSProperties}>
        <span className="side-ind" aria-hidden="true" />
        {NAV.map(({ id, label, Icon }, i) => (
          <button key={id} className="side-item" aria-current={current === id ? 'page' : undefined} onClick={() => onChange(id)}>
            <Icon size={21} />
            <span className="side-label">{label}</span>
            {!!counts[id] && <span className="side-count">{counts[id]}</span>}
            <kbd aria-hidden="true">{i + 1}</kbd>
          </button>
        ))}
      </nav>

      <div className="side-foot">
        {!desktopApp && isWindows() ? (
          <a className="side-install" href={WINDOWS_DOWNLOAD}><IconDownload size={18} /><span>הורד את התוכנה ל־Windows</span></a>
        ) : canInstall && (
          <button className="side-install" onClick={installApp}><IconDownload size={18} /><span>התקן כאפליקציה במחשב</span></button>
        )}
        <div className="side-sync" data-state={sync}><span className="dot" aria-hidden="true" />{SYNC[sync]}</div>
        <div className="side-tools">
          <button onClick={onSettings} aria-label="הגדרות" title="הגדרות (,)"><IconGear size={19} /></button>
          <button onClick={onShortcuts} aria-label="קיצורי מקלדת" title="קיצורי מקלדת (?)"><IconKeyboard size={20} /></button>
        </div>
      </div>
    </aside>
  )
}

export const SHORTCUTS: [string, string][] = [
  ['1 – 6', 'מעבר בין המסכים'],
  ['N', 'פתק חדש'],
  ['L', 'רשימה חדשה'],
  ['P', 'סיסמה חדשה'],
  ['R', 'תזכורת חדשה'],
  ['/', 'חיפוש בפתקים'],
  ['Ctrl + S', 'שמירה וסגירה'],
  ['Esc', 'סגירה'],
  [',', 'הגדרות'],
  ['?', 'הרשימה הזאת']
]

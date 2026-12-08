import { useCallback, useEffect, useState } from 'react'
import type { Note, Reminder } from './types'
import { TabBar, type Tab } from './components/TabBar'
import { ToastHost, toast } from './components/Toast'
import { TodayScreen } from './screens/TodayScreen'
import { RemindersScreen } from './screens/RemindersScreen'
import { NotesScreen } from './screens/NotesScreen'
import { ReminderEditor, newReminder } from './screens/ReminderEditor'
import { NoteEditor, newNote } from './screens/NoteEditor'
import { SettingsSheet } from './screens/SettingsSheet'
import { AssistantSheet } from './screens/AssistantSheet'
import type { Applied } from './assistant'
import { ClockScreen } from './screens/ClockScreen'
import { WeatherScreen } from './screens/WeatherScreen'
import { getState, rollRepeating } from './store'
import { alertTime } from './util'
import { tickTimers } from './clock'

const TABS: Tab[] = ['today', 'reminders', 'notes', 'clock', 'weather']
const tabFromHash = (): Tab => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : 'today' }

/** While the app is open, show due alerts in-app (push covers the closed state). */
function useInAppAlerts() {
  useEffect(() => {
    const shown = new Set<string>()
    const tick = () => {
      const now = Date.now()
      for (const r of getState().reminders) {
        if (r.deleted || r.done || r.kind === 'timer') continue
        for (const a of r.alerts) {
          const key = `${r.id}:${a}:${r.due_at}`
          const t = alertTime(r, a).getTime()
          if (t <= now && t > now - 60_000 && !shown.has(key)) { shown.add(key); toast(`⏰ ${r.title}`) }
        }
      }
      rollRepeating()
    }
    tick()
    const id = setInterval(tick, 15_000)
    const timers = setInterval(() => tickTimers((t) => toast(`⏱ ${t.name || 'טיימר'}: הזמן נגמר`)), 500)
    return () => { clearInterval(id); clearInterval(timers) }
  }, [])
}

export function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [reminder, setReminder] = useState<Reminder | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [settings, setSettings] = useState(false)
  const [assistant, setAssistant] = useState(false)
  useInAppAlerts()

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (t: Tab) => { location.hash = t === 'today' ? '' : t; setTab(t); window.scrollTo(0, 0) }

  const closeReminder = useCallback(() => setReminder(null), [])
  const closeNote = useCallback(() => setNote(null), [])
  const closeSettings = useCallback(() => setSettings(false), [])
  const closeAssistant = useCallback(() => setAssistant(false), [])
  const openFromAssistant = useCallback((t: Applied['open']) => {
    const s = getState()
    if (t.kind === 'reminder') { const r = s.reminders.find((x) => x.id === t.id && !x.deleted); if (r) { setAssistant(false); setReminder(r) } }
    else { const n = s.notes.find((x) => x.id === t.id && !x.deleted); if (n) { setAssistant(false); setNote(n) } }
  }, [])

  return (
    <>
      <main className="app screen-in" key={tab}>
        {tab === 'today' && <TodayScreen onNewReminder={() => setReminder(newReminder())} onNewNote={(k) => setNote(newNote(k))}
          onOpenReminder={setReminder} onOpenNote={setNote} onSettings={() => setSettings(true)} onAssistant={() => setAssistant(true)} goto={go} />}
        {tab === 'reminders' && <RemindersScreen onNew={() => setReminder(newReminder())} onOpen={setReminder} />}
        {tab === 'notes' && <NotesScreen onNew={(k) => setNote(newNote(k))} onOpen={setNote} />}
        {tab === 'clock' && <ClockScreen />}
        {tab === 'weather' && <WeatherScreen />}
      </main>
      <TabBar current={tab} onChange={go} />
      {reminder && <ReminderEditor key={reminder.id} reminder={reminder} onClose={closeReminder} />}
      {note && <NoteEditor key={note.id} note={note} onClose={closeNote} />}
      {settings && <SettingsSheet onClose={closeSettings} />}
      {assistant && <AssistantSheet onClose={closeAssistant} onOpen={openFromAssistant} />}
      <ToastHost />
    </>
  )
}

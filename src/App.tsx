import { useCallback, useEffect, useState } from 'react'
import type { Note, Reminder } from './types'
import { TabBar, type Tab } from './components/TabBar'
import { ToastHost, toast } from './components/Toast'
import { TodayScreen } from './screens/TodayScreen'
import { RemindersScreen } from './screens/RemindersScreen'
import { NotesScreen } from './screens/NotesScreen'
import { ReminderEditor, newReminder } from './screens/ReminderEditor'
import { NoteEditor, newNote as newPlainNote } from './screens/NoteEditor'
import { PasswordEditor } from './screens/PasswordEditor'
import { newPassword } from './passwords'
import { SettingsSheet } from './screens/SettingsSheet'
import { AssistantSheet } from './screens/AssistantSheet'
import type { Applied } from './assistant'
import { ClockScreen } from './screens/ClockScreen'
import { WeatherScreen } from './screens/WeatherScreen'
import { ClaudeScreen } from './screens/ClaudeScreen'
import { refreshClaude } from './claudeInbox'
import { getState, rollRepeating } from './store'
import { alertTime } from './util'
import { tickTimers } from './clock'
import { Sidebar, SHORTCUTS } from './components/Sidebar'
import { Sheet } from './components/Sheet'
import { IconNote } from './components/Icons'
import { typingIn, useDesktop } from './desktop'
import { alertBody, desktopApp } from './desktopApp'
import { BgArt } from './components/BgArt'

const newNote = (kind: Note['kind']): Note => (kind === 'password' ? newPassword() : newPlainNote(kind))

const TABS: Tab[] = ['today', 'reminders', 'notes', 'clock', 'weather', 'claude']
const tabFromHash = (): Tab => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : 'today' }

/** While the app is open, show due alerts in-app (push covers the closed state).
 *  In the Windows program they also pop up as real Windows notifications (it keeps running in the tray). */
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
          if (t <= now && t > now - 60_000 && !shown.has(key)) {
            shown.add(key); toast(`⏰ ${r.title}`)
            desktopApp?.notify(r.title, alertBody(r, a), 'reminders')
          }
        }
      }
      rollRepeating()
    }
    tick()
    const id = setInterval(tick, 15_000)
    const timers = setInterval(() => tickTimers((t) => {
      toast(`⏱ ${t.name || 'טיימר'}: הזמן נגמר`)
      desktopApp?.notify(`⏱ ${t.name || 'טיימר'}`, 'הטיימר הסתיים', 'clock')
    }), 500)
    return () => { clearInterval(id); clearInterval(timers) }
  }, [])
}

export function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [reminder, setReminder] = useState<Reminder | null>(null)
  const [note, setNote] = useState<Note | null>(null)
  const [settings, setSettings] = useState(false)
  const [assistant, setAssistant] = useState(false)
  const [keys, setKeys] = useState(false)
  const desk = useDesktop()
  useInAppAlerts()
  // Load the Claude tab in the background so the sidebar can show how many notes wait for Claude.
  useEffect(() => { const t = setTimeout(() => void refreshClaude(), 2500); return () => clearTimeout(t) }, [])

  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((t: Tab) => {
    location.hash = t === 'today' ? '' : t; setTab(t); window.scrollTo(0, 0)
    // On the computer the sidebar stays visible, so leaving a screen closes the open note (it saves itself).
    if (document.documentElement.classList.contains('desk')) setNote(null)
  }, [])

  // Notes on the computer: list on one side, the open note beside it (like Apple Notes on the Mac).
  const split = desk && tab === 'notes'
  useEffect(() => { document.documentElement.classList.toggle('notes-split', split) }, [split])

  // Only one editor at a time: opening one quick-add closes the other (the note editor saves itself on close).
  const openReminder = useCallback((r: Reminder) => { setNote(null); setReminder(r) }, [])
  const openNote = useCallback((n: Note) => { setReminder(null); setNote(n) }, [])

  // Keyboard shortcuts (computer). Single keys only fire when not typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        const btns = document.querySelectorAll<HTMLButtonElement>('.sheet:not(.leaving) .save-btn:not(:disabled), .page:not(.leaving) .done-btn')
        if (btns.length) { e.preventDefault(); btns[btns.length - 1].click() }
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return
      if (document.querySelector('.sheet:not(.leaving)')) return
      const k = e.key.toLowerCase()
      const n = Number(e.key)
      if (n >= 1 && n <= TABS.length) { e.preventDefault(); go(TABS[n - 1]) }
      else if (k === 'n' || k === 'מ') { e.preventDefault(); openNote(newNote('note')) }
      else if (k === 'l' || k === 'ך') { e.preventDefault(); openNote(newNote('list')) }
      else if (k === 'p' || k === 'פ') { e.preventDefault(); openNote(newNote('password')) }
      else if (k === 'r' || k === 'ר') { e.preventDefault(); openReminder(newReminder()) }
      else if (k === ',' || k === 'ת') { e.preventDefault(); setSettings(true) }
      else if (e.key === '?') { e.preventDefault(); setKeys(true) }
      else if (e.key === '/' || e.key === '.') {
        e.preventDefault()
        if (tabFromHash() !== 'notes') go('notes')
        setTimeout(() => document.querySelector<HTMLInputElement>('.search input')?.focus(), 60)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [go, openNote, openReminder])

  const closeReminder = useCallback(() => setReminder(null), [])
  const closeNote = useCallback(() => setNote(null), [])
  const closeSettings = useCallback(() => setSettings(false), [])
  const closeAssistant = useCallback(() => setAssistant(false), [])
  const closeKeys = useCallback(() => setKeys(false), [])
  const openFromAssistant = useCallback((t: Applied['open']) => {
    const s = getState()
    if (t.kind === 'reminder') { const r = s.reminders.find((x) => x.id === t.id && !x.deleted); if (r) { setAssistant(false); openReminder(r) } }
    else { const n = s.notes.find((x) => x.id === t.id && !x.deleted); if (n) { setAssistant(false); openNote(n) } }
  }, [])

  return (
    <>
      <BgArt />
      {desk && <Sidebar current={tab} onChange={go} onNewReminder={() => openReminder(newReminder())} onNewNote={(k) => openNote(newNote(k))}
        onSettings={() => setSettings(true)} onShortcuts={() => setKeys(true)} />}
      <main className="app screen-in" key={tab} data-tab={tab}>
        {tab === 'today' && <TodayScreen onNewReminder={() => openReminder(newReminder())} onNewNote={(k) => openNote(newNote(k))}
          onOpenReminder={openReminder} onOpenNote={openNote} onSettings={() => setSettings(true)} onAssistant={() => setAssistant(true)} goto={go} />}
        {tab === 'reminders' && <RemindersScreen onNew={() => openReminder(newReminder())} onOpen={openReminder} />}
        {tab === 'notes' && <NotesScreen onNew={(k) => openNote(newNote(k))} onOpen={openNote} selectedId={split ? note?.id : undefined} />}
        {tab === 'clock' && <ClockScreen />}
        {tab === 'weather' && <WeatherScreen />}
        {tab === 'claude' && <ClaudeScreen />}
      </main>
      {!desk && <TabBar current={tab} onChange={go} />}
      {split && !note && (
        <div className="desk-empty" aria-hidden="true">
          <IconNote size={44} />
          <p>בחר פתק מהרשימה</p>
          <span>או לחץ <kbd>N</kbd> לפתק חדש, <kbd>L</kbd> לרשימה חדשה</span>
        </div>
      )}
      {reminder && <ReminderEditor key={reminder.id} reminder={reminder} onClose={closeReminder} />}
      {note && (note.kind === 'password'
        ? <PasswordEditor key={note.id} note={note} onClose={closeNote} />
        : <NoteEditor key={note.id} note={note} onClose={closeNote} />)}
      {settings && <SettingsSheet onClose={closeSettings} />}
      {assistant && <AssistantSheet onClose={closeAssistant} onOpen={openFromAssistant} />}
      {keys && (
        <Sheet title="קיצורי מקלדת" onClose={closeKeys}>
          <div className="card list keys-list">
            {SHORTCUTS.map(([k, label]) => <div key={k} className="row"><span className="row-title" style={{ flex: 1 }}>{label}</span><kbd>{k}</kbd></div>)}
          </div>
        </Sheet>
      )}
      <ToastHost />
    </>
  )
}

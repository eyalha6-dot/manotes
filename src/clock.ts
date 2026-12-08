// Timers, stopwatch and world clock state. Kept on this device (localStorage).
// A running timer is also saved as a hidden reminder (kind 'timer') so push can ring it
// when the app is closed.
import { useSyncExternalStore } from 'react'
import { deleteReminder, getState, saveReminder } from './store'
import { nowIso, uid } from './util'

export interface Preset { id: string; name: string; seconds: number }
export interface Running { id: string; name: string; total: number; endsAt: number | null; left: number; reminderId: string | null; finishedAt?: number }
export interface Stopwatch { startedAt: number | null; before: number; laps: number[] }
export interface City { tz: string; name: string; note?: string }

interface ClockState { presets: Preset[]; running: Running[]; stopwatch: Stopwatch; cities: City[] }

const KEY = 'manotes:clock:v1'
const DEFAULT: ClockState = {
  presets: [
    { id: 't1', name: 'טוסט', seconds: 2 * 60 + 10 },
    { id: 't2', name: 'מנוחה בין סטים', seconds: 75 }
  ],
  running: [],
  stopwatch: { startedAt: null, before: 0, laps: [] },
  cities: [{ tz: 'Europe/Berlin', name: 'אוגסבורג, גרמניה', note: 'השעה של מתן עכשיו' }, { tz: 'America/New_York', name: 'ניו יורק' }, { tz: 'Asia/Tokyo', name: 'טוקיו' }]
}

let state: ClockState = (() => {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULT }
})()
// One-time switch (Eyal, 2026-12-08): replace the old saved timers with toast + rest between sets.
if (!localStorage.getItem('manotes:clock:presets-v2')) {
  state = { ...state, presets: DEFAULT.presets }
  localStorage.setItem(KEY, JSON.stringify(state))
  localStorage.setItem('manotes:clock:presets-v2', '1')
}
// One-time (Eyal, 2026-12-08): Augsburg = Matan's time, drop London, add Tokyo.
if (!localStorage.getItem('manotes:clock:cities-v2')) {
  let cities = state.cities.filter((c) => c.tz !== 'Europe/London')
  if (!cities.some((c) => c.name.startsWith('אוגסבורג'))) cities = [{ tz: 'Europe/Berlin', name: 'אוגסבורג, גרמניה', note: 'השעה של מתן עכשיו' }, ...cities]
  if (!cities.some((c) => c.tz === 'Asia/Tokyo')) cities = [...cities, { tz: 'Asia/Tokyo', name: 'טוקיו' }]
  state = { ...state, cities }
  localStorage.setItem(KEY, JSON.stringify(state))
  localStorage.setItem('manotes:clock:cities-v2', '1')
}
const subs = new Set<() => void>()
function set(next: Partial<ClockState>) {
  state = { ...state, ...next }
  localStorage.setItem(KEY, JSON.stringify(state))
  subs.forEach((f) => f())
}
export function useClock<T>(sel: (s: ClockState) => T): T {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => sel(state))
}

// ---- sound (iOS needs the audio context unlocked by a tap, so we do it on Start) ----
let ctx: AudioContext | null = null
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch { /* no audio */ }
}
let ringing: number | undefined
function beepOnce() {
  if (!ctx) return
  const t = ctx.currentTime
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator(); const g = ctx.createGain()
    o.type = 'sine'; o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, t + i * 0.25)
    g.gain.exponentialRampToValueAtTime(0.4, t + i * 0.25 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.25 + 0.2)
    o.connect(g).connect(ctx.destination); o.start(t + i * 0.25); o.stop(t + i * 0.25 + 0.22)
  }
}
function startRinging() {
  if (ringing) return
  let n = 0
  const ring = () => { beepOnce(); navigator.vibrate?.([200, 100, 200]); if (++n >= 15) stopRinging() }
  ring(); ringing = window.setInterval(ring, 1500)
}
export function stopRinging() { if (ringing) { clearInterval(ringing); ringing = undefined } }

// ---- timers ----
function pushReminder(name: string, endsAt: number): string {
  const id = uid()
  saveReminder({ id, kind: 'timer', title: name || 'טיימר', due_at: new Date(endsAt).toISOString(), repeat: 'none', alerts: [0], notified: [], done: false, deleted: false, created_at: nowIso(), updated_at: nowIso() })
  return id
}
function dropReminder(id: string | null) {
  if (id && getState().reminders.some((r) => r.id === id && !r.deleted)) deleteReminder(id)
}

export function startTimer(name: string, seconds: number) {
  unlockAudio()
  const endsAt = Date.now() + seconds * 1000
  const t: Running = { id: uid(), name, total: seconds, endsAt, left: seconds * 1000, reminderId: pushReminder(name, endsAt) }
  set({ running: [t, ...state.running] })
}
export function pauseTimer(id: string) {
  set({ running: state.running.map((t) => {
    if (t.id !== id || t.endsAt === null) return t
    dropReminder(t.reminderId)
    return { ...t, left: Math.max(0, t.endsAt - Date.now()), endsAt: null, reminderId: null }
  }) })
}
export function resumeTimer(id: string) {
  unlockAudio()
  set({ running: state.running.map((t) => {
    if (t.id !== id || t.endsAt !== null || t.finishedAt) return t
    const endsAt = Date.now() + t.left
    return { ...t, endsAt, reminderId: pushReminder(t.name, endsAt) }
  }) })
}
export function cancelTimer(id: string) {
  const t = state.running.find((x) => x.id === id)
  if (t) dropReminder(t.reminderId)
  set({ running: state.running.filter((x) => x.id !== id) })
  if (!state.running.some((x) => x.finishedAt)) stopRinging()
}
export function addMinute(id: string) {
  set({ running: state.running.map((t) => {
    if (t.id !== id) return t
    dropReminder(t.reminderId)
    if (t.finishedAt) { const endsAt = Date.now() + 60_000; return { ...t, finishedAt: undefined, total: 60, endsAt, left: 60_000, reminderId: pushReminder(t.name, endsAt) } }
    if (t.endsAt === null) return { ...t, left: t.left + 60_000, total: t.total + 60 }
    const endsAt = t.endsAt + 60_000
    return { ...t, endsAt, total: t.total + 60, reminderId: pushReminder(t.name, endsAt) }
  }) })
  if (!state.running.some((x) => x.finishedAt)) stopRinging()
}
export const timeLeft = (t: Running, now = Date.now()) => (t.finishedAt ? 0 : t.endsAt === null ? t.left : Math.max(0, t.endsAt - now))

/** Called every ~250ms while the app is open. */
export function tickTimers(onDone: (t: Running) => void) {
  const now = Date.now()
  let changed = false
  let ring = false
  const running = state.running.map((t) => {
    if (t.finishedAt || t.endsAt === null || t.endsAt > now) return t
    changed = true
    // Rang in-app: retire the hidden reminder so push doesn't ring again later.
    dropReminder(t.reminderId)
    if (now - t.endsAt < 60_000) { ring = true; onDone(t) }
    return { ...t, finishedAt: now, reminderId: null }
  })
  if (changed) { set({ running }); if (ring) startRinging() }
}

export function savePreset(p: Omit<Preset, 'id'> & { id?: string }) {
  if (p.id) set({ presets: state.presets.map((x) => (x.id === p.id ? { ...x, ...p, id: x.id } : x)) })
  else set({ presets: [...state.presets, { ...p, id: uid() }] })
}
export function deletePreset(id: string) { set({ presets: state.presets.filter((p) => p.id !== id) }) }

// ---- stopwatch ----
export const swElapsed = (s: Stopwatch, now = Date.now()) => s.before + (s.startedAt ? now - s.startedAt : 0)
export function swToggle() {
  const s = state.stopwatch
  set({ stopwatch: s.startedAt ? { ...s, startedAt: null, before: swElapsed(s) } : { ...s, startedAt: Date.now() } })
}
export function swLap() { const s = state.stopwatch; if (s.startedAt) set({ stopwatch: { ...s, laps: [swElapsed(s), ...s.laps] } }) }
export function swReset() { set({ stopwatch: { startedAt: null, before: 0, laps: [] } }) }

// ---- world clock ----
export function addCity(c: City) { if (!state.cities.some((x) => x.tz === c.tz && x.name === c.name)) set({ cities: [...state.cities, c] }) }
export function removeCity(i: number) { set({ cities: state.cities.filter((_, j) => j !== i) }) }

export const CITIES: City[] = [
  ['ניו יורק', 'America/New_York'], ['לוס אנג׳לס', 'America/Los_Angeles'], ['שיקגו', 'America/Chicago'], ['מיאמי', 'America/New_York'],
  ['טורונטו', 'America/Toronto'], ['מקסיקו סיטי', 'America/Mexico_City'], ['בואנוס איירס', 'America/Argentina/Buenos_Aires'], ['סאו פאולו', 'America/Sao_Paulo'],
  ['לונדון', 'Europe/London'], ['פריז', 'Europe/Paris'], ['ברלין', 'Europe/Berlin'], ['אוגסבורג', 'Europe/Berlin'], ['מינכן', 'Europe/Berlin'], ['אמסטרדם', 'Europe/Amsterdam'], ['רומא', 'Europe/Rome'],
  ['מדריד', 'Europe/Madrid'], ['ברצלונה', 'Europe/Madrid'], ['אתונה', 'Europe/Athens'], ['קפריסין (לרנקה)', 'Asia/Nicosia'], ['פראג', 'Europe/Prague'],
  ['בודפשט', 'Europe/Budapest'], ['וינה', 'Europe/Vienna'], ['ורשה', 'Europe/Warsaw'], ['מוסקבה', 'Europe/Moscow'], ['קייב', 'Europe/Kyiv'],
  ['איסטנבול', 'Europe/Istanbul'], ['דובאי', 'Asia/Dubai'], ['אבו דאבי', 'Asia/Dubai'], ['קהיר', 'Africa/Cairo'], ['ירושלים', 'Asia/Jerusalem'],
  ['מומבאי', 'Asia/Kolkata'], ['ניו דלהי', 'Asia/Kolkata'], ['בנגקוק', 'Asia/Bangkok'], ['סינגפור', 'Asia/Singapore'], ['הונג קונג', 'Asia/Hong_Kong'],
  ['בייג׳ינג', 'Asia/Shanghai'], ['טוקיו', 'Asia/Tokyo'], ['סיאול', 'Asia/Seoul'], ['סידני', 'Australia/Sydney'], ['מלבורן', 'Australia/Melbourne'],
  ['אוקלנד', 'Pacific/Auckland'], ['הונולולו', 'Pacific/Honolulu'], ['קייפטאון', 'Africa/Johannesburg']
].map(([name, tz]) => ({ name, tz }))

/** Minutes the zone is ahead of this device right now. */
export function tzDiffMinutes(tz: string, at = new Date()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(at).map((x) => [x.type, Number(x.value)]))
  const there = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
  const here = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes())
  return Math.round((there - here) / 60_000)
}

export function fmtDuration(ms: number, cs = false): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
  const base = h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return cs ? `${base}.${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}` : base
}

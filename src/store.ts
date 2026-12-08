import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Note, Reminder } from './types'
import { supabase } from './supabase'
import { nextOccurrence, nowIso } from './util'

type Table = 'notes' | 'reminders'
interface State { notes: Note[]; reminders: Reminder[]; sync: SyncStatus; saved: { id: string; at: number; seq: number } | null }
export type SyncStatus = 'local' | 'signed-out' | 'syncing' | 'synced' | 'offline'

const KEY = 'manotes:data:v1'
const DIRTY_KEY = 'manotes:dirty:v1'

function load(): Pick<State, 'notes' | 'reminders'> {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore corrupt cache */ }
  return { notes: [], reminders: [] }
}

let state: State = { ...load(), sync: supabase ? 'signed-out' : 'local', saved: null }
let dirty: Record<Table, string[]> = (() => {
  try { return JSON.parse(localStorage.getItem(DIRTY_KEY) ?? '') } catch { return { notes: [], reminders: [] } }
})()
const listeners = new Set<() => void>()

function emit() { listeners.forEach((l) => l()) }
function persist() {
  localStorage.setItem(KEY, JSON.stringify({ notes: state.notes, reminders: state.reminders }))
  localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty))
}
function set(next: Partial<State>) { state = { ...state, ...next }; persist(); emit() }

export function useStore<T>(select: (s: State) => T): T {
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => state)
  return select(s)
}
export const getState = () => state

function upsertLocal<T extends { id: string }>(table: Table, row: T, markDirty: boolean) {
  const list = state[table] as unknown as T[]
  const i = list.findIndex((x) => x.id === row.id)
  const next = i === -1 ? [row, ...list] : list.map((x) => (x.id === row.id ? row : x))
  if (markDirty && !dirty[table].includes(row.id)) dirty = { ...dirty, [table]: [...dirty[table], row.id] }
  set({ [table]: next } as Partial<State>)
}

// ---- public mutations -------------------------------------------------------

/** quiet: skip the white "saved" stroke (used for quick checks, where the check has its own animation). */
export function saveNote(n: Note, opts?: { quiet?: boolean }) { upsertLocal('notes', { ...n, updated_at: nowIso() }, true); if (!opts?.quiet) markSaved(n.id); scheduleSync() }
const deviceTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return null } })()
export function saveReminder(r: Reminder) { upsertLocal('reminders', { ...r, tz: deviceTz ?? r.tz ?? null, updated_at: nowIso() }, true); markSaved(r.id); scheduleSync() }

/** Drives the white "saved" stroke effect on the item that was just written. */
let savedSeq = 0
function markSaved(id: string) { state = { ...state, saved: { id, at: Date.now(), seq: ++savedSeq } }; emit() }
export function useJustSaved(id: string): number | null {
  return useStore((s) => (s.saved && s.saved.id === id && Date.now() - s.saved.at < 2000 ? s.saved.seq : null))
}

export function deleteNote(id: string) {
  const n = state.notes.find((x) => x.id === id)
  if (n) saveNote({ ...n, deleted: true })
}
export function deleteReminder(id: string) {
  const r = state.reminders.find((x) => x.id === id)
  if (r) saveReminder({ ...r, deleted: true })
}

/** Completing a repeating reminder moves it to the next occurrence instead. */
export function completeReminder(id: string) {
  const r = state.reminders.find((x) => x.id === id)
  if (!r) return
  if (r.repeat === 'none') saveReminder({ ...r, done: true })
  else saveReminder({ ...r, due_at: nextOccurrence(new Date(r.due_at), r.repeat, new Date(Math.max(Date.now(), new Date(r.due_at).getTime()))).toISOString(), notified: [] })
}

/** Roll repeating reminders whose time passed a few minutes ago (server does this too). */
export function rollRepeating() {
  const cutoff = new Date(Date.now() - 5 * 60_000)
  for (const r of state.reminders) {
    if (r.deleted || r.done || r.repeat === 'none') continue
    if (new Date(r.due_at) < cutoff) saveReminder({ ...r, due_at: nextOccurrence(new Date(r.due_at), r.repeat, new Date()).toISOString(), notified: [] })
  }
}

// ---- sync -------------------------------------------------------------------

let syncTimer: number | undefined
let channel: RealtimeChannel | null = null

function scheduleSync() {
  if (!supabase) return
  clearTimeout(syncTimer)
  syncTimer = window.setTimeout(() => void pushDirty(), 400)
}

function mergeRemote<T extends { id: string; updated_at: string }>(table: Table, rows: T[]) {
  if (!rows.length) return
  const list = [...(state[table] as unknown as T[])]
  for (const row of rows) {
    const { user_id: _u, ...clean } = row as T & { user_id?: string }
    const i = list.findIndex((x) => x.id === row.id)
    if (i === -1) list.unshift(clean as T)
    else if (!dirty[table].includes(row.id) || list[i].updated_at <= row.updated_at) list[i] = clean as T
  }
  set({ [table]: list } as Partial<State>)
}

async function pushDirty() {
  if (!supabase || !navigator.onLine) return
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return
  set({ sync: 'syncing' })
  try {
    for (const table of ['notes', 'reminders'] as Table[]) {
      const ids = [...dirty[table]]
      if (!ids.length) continue
      const rows = (state[table] as { id: string }[]).filter((x) => ids.includes(x.id))
      const { error } = await supabase.from(table).upsert(rows)
      if (error) throw error
      dirty = { ...dirty, [table]: dirty[table].filter((id) => !ids.includes(id)) }
    }
    set({ sync: 'synced' })
  } catch (e) {
    console.warn('sync failed', e)
    set({ sync: 'offline' })
  }
}

async function pullAll() {
  if (!supabase) return
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return
  set({ sync: 'syncing' })
  const [n, r] = await Promise.all([
    supabase.from('notes').select('*'),
    supabase.from('reminders').select('*')
  ])
  if (n.error || r.error) { set({ sync: 'offline' }); return }
  mergeRemote('notes', n.data as Note[])
  mergeRemote('reminders', r.data as Reminder[])
  await pushDirty()
  set({ sync: 'synced' })
}

function subscribeRealtime() {
  if (!supabase || channel) return
  channel = supabase.channel('manotes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, (p) => { if (p.new && 'id' in p.new) mergeRemote('notes', [p.new as Note]) })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders' }, (p) => { if (p.new && 'id' in p.new) mergeRemote('reminders', [p.new as Reminder]) })
    .subscribe()
}

export function startSync() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((_evt, session) => {
    if (session) { void pullAll(); subscribeRealtime() }
    else {
      set({ sync: 'signed-out' })
      if (channel) { void supabase!.removeChannel(channel); channel = null }
    }
  })
  window.addEventListener('online', () => void pullAll())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void pullAll() })
}

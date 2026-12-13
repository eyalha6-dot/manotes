import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/** One event from a subscribed calendar (Apple Calendar via its public iCloud link). All-day events use YYYY-MM-DD dates (end exclusive). */
export interface CalEvent { id: string; feed: string; title: string; start: string; end: string; allDay: boolean; location?: string; notes?: string; cal: string; color: string }
export interface CalInfo { id: string; name: string; color: string; ok: boolean; why?: string; count: number }
export interface Feed { id: string; url: string; name: string; color: string }
interface Cache { fetchedAt: string; calendars: CalInfo[]; events: CalEvent[] }

const KEY = 'manotes:calendar:v1'
const STALE_MS = 10 * 60_000
const PALETTE = ['#3A4D9C', '#C2410C', '#0F766E', '#9D174D', '#7C5E10', '#4B5563']

let cache: Cache | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } })()
let loading = false
let lastError: string | null = null
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export async function refreshCalendar(force = false) {
  if (!supabase || loading) return
  if (!force && cache && Date.now() - new Date(cache.fetchedAt).getTime() < STALE_MS) return
  const { data: s } = await supabase.auth.getSession()
  if (!s.session) return
  loading = true; emit()
  try {
    const { data, error } = await supabase.functions.invoke<Cache>('calendar', { method: 'GET' })
    if (error || !data) throw error ?? new Error('no data')
    cache = data; lastError = null
    try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* full */ }
  } catch (e) {
    lastError = String((e as Error)?.message ?? e)
  } finally { loading = false; emit() }
}

/** Color for a calendar: Apple's own color when the feed has one, else a calm matte tone. */
export function calColor(c: { color?: string; id: string }, i = 0) {
  return /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color! : PALETTE[i % PALETTE.length]
}

export function useCalendar() {
  const [, force] = useState(0)
  useEffect(() => {
    const f = () => force((n) => n + 1)
    subs.add(f)
    refreshCalendar()
    const id = setInterval(() => refreshCalendar(), STALE_MS)
    const vis = () => { if (document.visibilityState === 'visible') refreshCalendar() }
    document.addEventListener('visibilitychange', vis)
    return () => { subs.delete(f); clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [])
  return { events: cache?.events ?? [], calendars: cache?.calendars ?? [], fetchedAt: cache?.fetchedAt ?? null, loading, error: lastError }
}

export async function listFeeds(): Promise<Feed[]> {
  if (!supabase) return []
  const { data } = await supabase.from('calendar_feeds').select('id,url,name,color').order('created_at')
  return (data ?? []) as Feed[]
}

/** Accepts webcal:// or https:// iCloud (or any ICS) links. Returns an error message, or null when saved. */
export async function addFeed(raw: string): Promise<string | null> {
  if (!supabase) return 'אין חיבור לשרת'
  const url = raw.trim().match(/(webcals?|https?):\/\/\S+/i)?.[0]
  if (!url) return 'זה לא נראה כמו קישור ליומן. הקישור מתחיל ב־webcal://'
  const { data: s } = await supabase.auth.getSession()
  if (!s.session) return 'צריך להתחבר לחשבון קודם (בהגדרות)'
  const { error } = await supabase.from('calendar_feeds').insert({ url })
  if (error) return 'השמירה נכשלה, נסה שוב'
  await refreshCalendar(true)
  return null
}

export async function removeFeed(id: string) {
  if (!supabase) return
  await supabase.from('calendar_feeds').delete().eq('id', id)
  await refreshCalendar(true)
}

export async function isSignedIn() {
  if (!supabase) return false
  const { data } = await supabase.auth.getSession()
  return !!data.session
}

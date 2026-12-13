// Calendar tab: reads the signed-in user's subscribed ICS feeds (iCloud public calendar links, webcal://)
// server-side (no CORS, link never reaches the client bundle) and returns upcoming events, recurrences expanded.
// verify_jwt off at the gateway; the user's token is checked here and RLS keeps feeds per user.
import { createClient } from 'npm:@supabase/supabase-js@2'
import ICAL from 'npm:ical.js@2.1.0'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: CORS })

const DAYS_AHEAD = 400

interface Out { id: string; feed: string; title: string; start: string; end: string; allDay: boolean; location?: string; notes?: string; cal: string; color: string }

const ymd = (t: ICAL.Time) => `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`
const iso = (t: ICAL.Time) => t.isDate ? ymd(t) : t.toJSDate().toISOString()

function parseFeed(text: string, feed: { id: string; name: string; color: string }, from: Date, to: Date) {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try { ICAL.TimezoneService.register(tz) } catch { /* already registered */ }
  }
  const calName = feed.name || String(root.getFirstPropertyValue('x-wr-calname') ?? '') || 'יומן'
  const calColor = feed.color || String(root.getFirstPropertyValue('x-apple-calendar-color') ?? '').slice(0, 7)
  const vevents = root.getAllSubcomponents('vevent')
  const masters = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const c of vevents) {
    const ev = new ICAL.Event(c)
    if (ev.isRecurrenceException()) exceptions.push(ev)
    else masters.set(ev.uid, ev)
  }
  for (const ex of exceptions) {
    const m = masters.get(ex.uid)
    if (m) m.relateException(ex)
    else masters.set(`${ex.uid}#${ex.recurrenceId}`, ex)
  }
  const out: Out[] = []
  const push = (ev: ICAL.Event, s: ICAL.Time, e: ICAL.Time, key: string) => {
    const startJs = s.toJSDate(), endJs = (e ?? s).toJSDate()
    if (endJs <= from && !(s.isDate && endJs.getTime() === startJs.getTime())) return
    if (startJs > to) return
    if (String(ev.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED') return
    out.push({
      id: `${feed.id}:${key}`, feed: feed.id, title: ev.summary || '(ללא כותרת)', start: iso(s), end: iso(e ?? s), allDay: s.isDate,
      location: ev.location || undefined, notes: ev.description ? String(ev.description).slice(0, 600) : undefined, cal: calName, color: calColor
    })
  }
  for (const ev of masters.values()) {
    if (!ev.startDate) continue
    if (ev.isRecurring()) {
      const it = ev.iterator()
      let n = 0, next: ICAL.Time | null
      while ((next = it.next()) && n++ < 20000) {
        if (next.toJSDate() > to) break
        const d = ev.getOccurrenceDetails(next)
        if (d.endDate.toJSDate() <= from) continue
        push(d.item, d.startDate, d.endDate, `${ev.uid}@${next.toString()}`)
        if (out.length > 5000) break
      }
    } else {
      push(ev, ev.startDate, ev.endDate, ev.uid)
    }
  }
  return { name: calName, color: calColor, events: out }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ''))
  if (!u?.user) return json({ error: 'auth' }, 401)

  const { data: feeds, error } = await sb.from('calendar_feeds').select('id,url,name,color').order('created_at')
  if (error) return json({ error: error.message }, 500)

  const now = new Date()
  const from = new Date(now); from.setUTCHours(0, 0, 0, 0); from.setUTCDate(from.getUTCDate() - 1)
  const to = new Date(now.getTime() + DAYS_AHEAD * 86400_000)

  const results = await Promise.all((feeds ?? []).map(async (f) => {
    const url = f.url.trim().replace(/^webcals?:\/\//i, 'https://')
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'MaNotes calendar' }, redirect: 'follow' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const r = parseFeed(await res.text(), f, from, to)
      return { id: f.id, name: r.name, color: r.color, ok: true, events: r.events }
    } catch (e) {
      return { id: f.id, name: f.name || 'יומן', color: f.color, ok: false, why: String(e).slice(0, 200), events: [] as Out[] }
    }
  }))

  const events = results.flatMap((r) => r.events).sort((a, b) => a.start.localeCompare(b.start))
  return json({ fetchedAt: now.toISOString(), calendars: results.map(({ events: _e, ...r }) => ({ ...r, count: _e.length })), events })
})

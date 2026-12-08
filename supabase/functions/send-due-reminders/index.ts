// Sends Web Push notifications for reminder alerts that are due.
// Called every minute by pg_cron (see supabase/migrations/0002_cron.sql).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:manotes@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!
)

const GRACE_MS = 15 * 60_000 // don't send alerts older than this (e.g. after downtime)

type Reminder = {
  id: string; user_id: string; title: string; due_at: string
  repeat: 'none' | 'daily' | 'weekly' | 'monthly'
  alerts: number[]; notified: number[]
}

const TZ = Deno.env.get('APP_TIMEZONE') ?? 'Asia/Jerusalem'

// Offset (ms) of TZ from UTC at the given instant.
function tzOffset(at: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric'
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at.getTime() / 1000) * 1000
}

// Repeats keep the same wall-clock time in TZ across DST changes.
function nextOccurrence(due: Date, repeat: Reminder['repeat'], after: Date): Date {
  let d = new Date(due)
  while (d <= after) {
    const wall = new Date(d.getTime() + tzOffset(d))
    if (repeat === 'daily') wall.setUTCDate(wall.getUTCDate() + 1)
    else if (repeat === 'weekly') wall.setUTCDate(wall.getUTCDate() + 7)
    else if (repeat === 'monthly') wall.setUTCMonth(wall.getUTCMonth() + 1)
    else break
    const guess = new Date(wall.getTime() - tzOffset(wall))
    d = new Date(wall.getTime() - tzOffset(guess))
  }
  return d
}

// Alert offsets are minutes before due_at; -1 means "the evening before at 20:00".
function fireTime(due: Date, offset: number): number {
  if (offset === -1) {
    const wall = new Date(due.getTime() + tzOffset(due))
    wall.setUTCDate(wall.getUTCDate() - 1)
    wall.setUTCHours(20, 0, 0, 0)
    const guess = new Date(wall.getTime() - tzOffset(wall))
    return wall.getTime() - tzOffset(guess)
  }
  return due.getTime() - offset * 60_000
}

function alertBody(offset: number, due: Date): string {
  const time = due.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
  if (offset === -1) return `מחר · ${time}`
  if (offset === 0) return `עכשיו · ${time}`
  if (offset < 60) return `בעוד ${offset} דקות · ${time}`
  if (offset === 60) return `בעוד שעה · ${time}`
  if (offset < 1440) return `בעוד ${Math.round(offset / 60)} שעות · ${time}`
  const date = due.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })
  return `${date} · ${time}`
}

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('forbidden', { status: 403 })
  }
  const db = createClient(SUPABASE_URL, SERVICE_KEY)
  const now = new Date()
  const horizon = new Date(now.getTime() + 8 * 86_400_000)

  const { data: reminders, error } = await db
    .from('reminders')
    .select('id,user_id,title,due_at,repeat,alerts,notified')
    .eq('done', false).eq('deleted', false)
    .lte('due_at', horizon.toISOString())
  if (error) return new Response(error.message, { status: 500 })

  const subsCache = new Map<string, { endpoint: string; subscription: webpush.PushSubscription }[]>()
  async function subsFor(userId: string) {
    if (!subsCache.has(userId)) {
      const { data } = await db.from('push_subscriptions').select('endpoint,subscription').eq('user_id', userId)
      subsCache.set(userId, data ?? [])
    }
    return subsCache.get(userId)!
  }

  let sent = 0
  for (const r of (reminders ?? []) as Reminder[]) {
    const due = new Date(r.due_at)
    const notified = new Set(r.notified ?? [])
    for (const offset of r.alerts ?? [0]) {
      if (notified.has(offset)) continue
      const fire = fireTime(due, offset)
      if (fire > now.getTime() || fire < now.getTime() - GRACE_MS) continue
      const payload = JSON.stringify({ title: r.title, body: alertBody(offset, due), tag: `${r.id}:${offset}`, url: './#reminders' })
      for (const s of await subsFor(r.user_id)) {
        try {
          await webpush.sendNotification(s.subscription, payload, { TTL: 3600, urgency: 'high' })
          sent++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        }
      }
      notified.add(offset)
    }

    const update: Record<string, unknown> = { notified: [...notified] }
    if (due < now && r.repeat !== 'none') {
      update.due_at = nextOccurrence(due, r.repeat, now).toISOString()
      update.notified = []
      update.updated_at = now.toISOString()
    }
    if (JSON.stringify(update.notified) !== JSON.stringify(r.notified ?? []) || update.due_at) {
      await db.from('reminders').update(update).eq('id', r.id)
    }
  }
  return Response.json({ ok: true, sent })
})

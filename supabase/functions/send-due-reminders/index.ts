// Sends Web Push notifications for reminder alerts that are due.
// Called every minute by pg_cron (see supabase/migrations/0002_cron.sql).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(SUPABASE_URL, SERVICE_KEY)

// VAPID keys and the cron secret live in public.app_config (service-role only).
// The keys are generated on first use, so no manual secret setup is needed.
async function loadConfig() {
  const { data } = await db.from('app_config').select('key,value')
  const cfg = Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Record<string, string>
  if (!cfg.vapid_public || !cfg.vapid_private) {
    const keys = webpush.generateVAPIDKeys()
    await db.from('app_config').upsert([
      { key: 'vapid_public', value: keys.publicKey },
      { key: 'vapid_private', value: keys.privateKey }
    ], { onConflict: 'key', ignoreDuplicates: true })
    const { data: again } = await db.from('app_config').select('key,value')
    Object.assign(cfg, Object.fromEntries((again ?? []).map((r) => [r.key, r.value])))
  }
  return cfg
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' }

const GRACE_MS = 15 * 60_000 // don't send alerts older than this (e.g. after downtime)

type Reminder = {
  id: string; user_id: string; title: string; due_at: string
  repeat: 'none' | 'daily' | 'weekly' | 'monthly'
  alerts: number[]; notified: number[]; tz?: string | null
}

// Default zone for rows saved before the app started storing each reminder's own zone.
const TZ = Deno.env.get('APP_TIMEZONE') ?? 'Europe/Paris'

function validTz(tz?: string | null): string | null {
  if (!tz) return null
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz } catch { return null }
}

// Offset (ms) of the zone from UTC at the given instant.
function tzOffset(at: Date, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric'
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at.getTime() / 1000) * 1000
}

// Repeats keep the same wall-clock time in TZ across DST changes.
function nextOccurrence(due: Date, repeat: Reminder['repeat'], after: Date, tz: string): Date {
  let d = new Date(due)
  while (d <= after) {
    const wall = new Date(d.getTime() + tzOffset(d, tz))
    if (repeat === 'daily') wall.setUTCDate(wall.getUTCDate() + 1)
    else if (repeat === 'weekly') wall.setUTCDate(wall.getUTCDate() + 7)
    else if (repeat === 'monthly') wall.setUTCMonth(wall.getUTCMonth() + 1)
    else break
    const guess = new Date(wall.getTime() - tzOffset(wall, tz))
    d = new Date(wall.getTime() - tzOffset(guess, tz))
  }
  return d
}

// Alert offsets are minutes before due_at; -1 means "the evening before at 20:00".
function fireTime(due: Date, offset: number, tz: string): number {
  if (offset === -1) {
    const wall = new Date(due.getTime() + tzOffset(due, tz))
    wall.setUTCDate(wall.getUTCDate() - 1)
    wall.setUTCHours(20, 0, 0, 0)
    const guess = new Date(wall.getTime() - tzOffset(wall, tz))
    return wall.getTime() - tzOffset(guess, tz)
  }
  return due.getTime() - offset * 60_000
}

function alertBody(offset: number, due: Date, tz: string): string {
  const time = due.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: tz })
  if (offset === -1) return `מחר · ${time}`
  if (offset === 0) return `עכשיו · ${time}`
  if (offset < 60) return `בעוד ${offset} דקות · ${time}`
  if (offset === 60) return `בעוד שעה · ${time}`
  if (offset < 1440) return `בעוד ${Math.round(offset / 60)} שעות · ${time}`
  const date = due.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz })
  return `${date} · ${time}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const cfg = await loadConfig()
  // Public: the app asks for the VAPID public key to subscribe to push.
  if (req.method === 'GET') return Response.json({ vapidPublicKey: cfg.vapid_public }, { headers: CORS })

  if (!cfg.cron_secret || req.headers.get('x-cron-secret') !== cfg.cron_secret) {
    return new Response('forbidden', { status: 403 })
  }
  webpush.setVapidDetails('mailto:manotes@users.noreply.github.com', cfg.vapid_public, cfg.vapid_private)
  const now = new Date()
  const horizon = new Date(now.getTime() + 8 * 86_400_000)

  const { data: reminders, error } = await db
    .from('reminders')
    .select('id,user_id,title,due_at,repeat,alerts,notified,kind,tz')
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
    const tz = validTz(r.tz) ?? TZ
    const notified = new Set(r.notified ?? [])
    for (const offset of r.alerts ?? [0]) {
      if (notified.has(offset)) continue
      const fire = fireTime(due, offset, tz)
      if (fire > now.getTime() || fire < now.getTime() - GRACE_MS) continue
      const isTimer = (r as { kind?: string }).kind === 'timer'
      const payload = JSON.stringify(isTimer
        ? { title: `⏱ ${r.title}`, body: 'הטיימר הסתיים', tag: `${r.id}:${offset}`, url: './#clock' }
        : { title: r.title, body: alertBody(offset, due, tz), tag: `${r.id}:${offset}`, url: './#reminders' })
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
      update.due_at = nextOccurrence(due, r.repeat, now, tz).toISOString()
      update.notified = []
      update.updated_at = now.toISOString()
    }
    if (JSON.stringify(update.notified) !== JSON.stringify(r.notified ?? []) || update.due_at) {
      await db.from('reminders').update(update).eq('id', r.id)
    }
  }
  return Response.json({ ok: true, sent })
})

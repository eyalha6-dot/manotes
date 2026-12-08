// MaNotes assistant: turns free Hebrew text ("קבעתי תור לספר ביום שני") into proposed actions.
// The phone applies the actions itself (so they sync and can be undone); this function only
// talks to Claude. Secret needed: ANTHROPIC_API_KEY. Only users listed in
// app_config.assistant_users may call it, so the key can't be used by strangers.
import Anthropic from 'npm:@anthropic-ai/sdk@^1.18'
import { createClient } from 'npm:@supabase/supabase-js@2'

const TZ = 'Asia/Jerusalem'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Msg = { role: 'user' | 'assistant'; text: string }
type Ctx = { reminders?: { title: string; when: string }[]; lists?: { title: string; open: string[] }[]; notes?: string[] }

const tools = [
  {
    name: 'create_reminder',
    description: 'Create a reminder in the app. Use for appointments, tasks, anything with a date/time the user wants to be reminded about.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      required: ['title', 'date', 'time', 'alerts', 'repeat'],
      properties: {
        title: { type: 'string', description: 'Short Hebrew title, e.g. "תור לספר"' },
        date: { type: 'string', description: 'YYYY-MM-DD in Israel time' },
        time: { type: 'string', description: 'HH:MM 24h Israel time. If the user gave no time use 09:00 and say so.' },
        alerts: { type: 'array', items: { type: 'integer' }, description: 'Minutes before to alert. -1 = evening before at 20:00, 0 = at the time. Default for appointments: [-1, 60]. Default for simple tasks: [0].' },
        repeat: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly'] }
      }
    }
  },
  {
    name: 'add_to_list',
    description: 'Add items to a checklist (e.g. shopping list). Use an existing list title when one fits, otherwise a new title (it will be created).',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['list', 'items'],
      properties: { list: { type: 'string' }, items: { type: 'array', items: { type: 'string' } } }
    }
  },
  {
    name: 'create_note',
    description: 'Save a free-text note.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['title', 'body'],
      properties: { title: { type: 'string' }, body: { type: 'string' } }
    }
  }
]

function calendar(): string {
  const days = []
  const dfmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
  const wfmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'long' })
  for (let i = 0; i < 21; i++) {
    const d = new Date(Date.now() + i * 86_400_000)
    days.push(`${dfmt.format(d)} ${wfmt.format(d)}${i === 0 ? ' (היום)' : i === 1 ? ' (מחר)' : ''}`)
  }
  return days.join('\n')
}

function systemPrompt(ctx: Ctx): string {
  const now = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, dateStyle: 'full', timeStyle: 'short' }).format(new Date())
  const rem = (ctx.reminders ?? []).slice(0, 40).map((r) => `- ${r.title} | ${r.when}`).join('\n') || '(אין)'
  const lists = (ctx.lists ?? []).slice(0, 20).map((l) => `- ${l.title}: ${l.open.slice(0, 30).join(', ') || '(ריקה)'}`).join('\n') || '(אין)'
  return `You are the assistant inside MaNotes, a personal Hebrew reminders/notes app of one user (Israel).
Always answer in short, warm, natural Hebrew (1-2 sentences). No markdown.

Current time in Israel: ${now}
Calendar for the coming 3 weeks (use it to resolve dates; never guess weekdays):
${calendar()}
"לעוד שבוע ביום X" / "שבוע הבא ביום X" = day X in the next calendar week (weeks start Sunday). "ביום X" alone = the nearest upcoming X (not today).

When the user tells you about something to remember (an appointment, a task, a meeting), call create_reminder right away without asking for confirmation. Turn what they said into a short title ("קבעתי תור לספר" → "תור לספר"). If a needed detail is missing, pick a sensible default and mention it in your reply so they can change it. You may call several tools in one turn.
When they ask what they have (today/this week), answer from the data below.
In your text reply, say briefly what you did (e.g. "קבעתי לך תזכורת: תור לספר, יום שני 15.12 ב-09:00. אזכיר בערב לפני ושעה לפני.").

User's upcoming reminders (title | when):
${rem}
User's checklists (open items):
${lists}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u } = await admin.auth.getUser(token)
    if (!u?.user) return json({ error: 'auth' }, 401)
    const { data: cfg } = await admin.from('app_config').select('value').eq('key', 'assistant_users').maybeSingle()
    const allowed = String(cfg?.value ?? '').split(',').map((s) => s.trim())
    if (!allowed.includes(u.user.id)) return json({ error: 'not_allowed' }, 403)

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    if (!apiKey) return json({ error: 'no_key' }, 503)

    const body = await req.json() as { messages: Msg[]; context?: Ctx }
    const messages = (body.messages ?? []).slice(-12)
      .filter((m) => m && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, content: m.text.slice(0, 2000) }))
    while (messages.length && messages[0].role !== 'user') messages.shift()
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ error: 'empty' }, 400)

    const client = new Anthropic({ apiKey })
    const params = {
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      output_config: { effort: 'low' },
      system: systemPrompt(body.context ?? {}),
      tools,
      tool_choice: { type: 'auto' },
      messages
    }
    let msg
    try {
      // Server-side fallback: if the request is declined, Anthropic reruns it on another model.
      // deno-lint-ignore no-explicit-any
      msg = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as any)
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError) msg = await client.messages.create(params as never)
      else throw e
    }
    // deno-lint-ignore no-explicit-any
    const m = msg as any
    if (m.stop_reason === 'refusal') return json({ reply: 'לא הצלחתי לעזור בזה. נסה לנסח אחרת.', actions: [] })
    // deno-lint-ignore no-explicit-any
    const content = (m.content ?? []) as any[]
    const reply = content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
    const actions = content.filter((b) => b.type === 'tool_use').map((b) => ({ type: b.name, ...b.input }))
    return json({ reply, actions })
  } catch (e) {
    console.error(e)
    const status = e instanceof Anthropic.APIError ? e.status : 500
    return json({ error: 'upstream', status }, 502)
  }
})

import type { Reminder, Repeat } from './types'

export const uid = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()

const timeFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long' })
const dateFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' })
const fullFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })

export const fmtTime = (d: Date) => timeFmt.format(d)
export const fmtFullDate = (d: Date) => fullFmt.format(d)

export function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export function dayDiff(a: Date, b: Date) { return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / 86_400_000) }

/** "היום", "מחר", "יום שני", "14 בדצמבר" */
export function relDay(d: Date, now = new Date()): string {
  const diff = dayDiff(d, now)
  if (diff === 0) return 'היום'
  if (diff === 1) return 'מחר'
  if (diff === -1) return 'אתמול'
  if (diff > 1 && diff < 7) return dayFmt.format(d)
  return dateFmt.format(d)
}

export function untilLabel(d: Date, now = new Date()): string | null {
  const mins = Math.round((d.getTime() - now.getTime()) / 60_000)
  if (mins < 0 || mins > 180) return null
  if (mins === 0) return 'עכשיו'
  if (mins < 60) return `עוד ${mins} דק׳`
  const h = Math.floor(mins / 60), m = mins % 60
  return m ? `עוד ${h}:${String(m).padStart(2, '0')} ש׳` : h === 1 ? 'עוד שעה' : `עוד ${h} שעות`
}

export const repeatLabel: Record<Repeat, string> = { none: 'פעם אחת', daily: 'כל יום', weekly: 'כל שבוע', monthly: 'כל חודש' }

export function alertLabel(offset: number): string {
  if (offset === -1) return 'ערב לפני'
  if (offset === 0) return 'בזמן'
  if (offset < 60) return `${offset} דק׳ לפני`
  if (offset === 60) return 'שעה לפני'
  if (offset === 120) return 'שעתיים לפני'
  if (offset % 1440 === 0) return offset === 1440 ? 'יום לפני' : `${offset / 1440} ימים לפני`
  return `${Math.round(offset / 60)} שעות לפני`
}

export function alertTime(r: Pick<Reminder, 'due_at'>, offset: number): Date {
  const due = new Date(r.due_at)
  if (offset === -1) { const x = addDays(due, -1); x.setHours(20, 0, 0, 0); return x }
  return new Date(due.getTime() - offset * 60_000)
}

export function nextOccurrence(due: Date, repeat: Repeat, after: Date): Date {
  const d = new Date(due)
  if (repeat === 'none') return d
  while (d <= after) {
    if (repeat === 'daily') d.setDate(d.getDate() + 1)
    else if (repeat === 'weekly') d.setDate(d.getDate() + 7)
    else d.setMonth(d.getMonth() + 1)
  }
  return d
}

export function greeting(d = new Date()): string {
  const h = d.getHours()
  if (h < 5) return 'לילה טוב'
  if (h < 12) return 'בוקר טוב'
  if (h < 17) return 'צהריים טובים'
  if (h < 21) return 'ערב טוב'
  return 'לילה טוב'
}

/** local yyyy-mm-dd and hh:mm for <input type=date|time> */
export function toDateInput(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export function toTimeInput(d: Date) { return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
export function fromInputs(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0)
}

/** CSS class for the white "saved" stroke; alternates so back-to-back saves restart the animation. */
export const savedClass = (at: number | null) => (at ? (at % 2 ? ' just-saved' : ' just-saved alt') : '')

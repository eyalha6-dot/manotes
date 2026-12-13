import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Reminder } from '../types'
import { useStore } from '../store'
import { Sheet } from '../components/Sheet'
import { IconBell, IconCalendar, IconChevron, IconClose, IconGear, IconPin2, IconRepeat, IconReset } from '../components/Icons'
import { addDays, fmtTime, startOfDay, toDateInput } from '../util'
import { addFeed, calColor, isSignedIn, listFeeds, refreshCalendar, removeFeed, useCalendar, type CalEvent, type Feed } from '../calendar'

/** One line in the calendar: an Apple Calendar event or a MaNotes reminder. */
interface Item {
  key: string; kind: 'event' | 'reminder'; title: string; start: Date; end: Date; allDay: boolean
  color: string; cal: string; location?: string; ev?: CalEvent; r?: Reminder
  /** multi-day event: which day of how many */
  part?: [number, number]
}

const WD = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
const monthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' })
const dayFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
const longFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const REMINDER_COLOR = 'var(--accent)'

const localDate = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

function dayTitle(d: Date, today: Date) {
  const diff = Math.round((startOfDay(d).getTime() - today.getTime()) / 86_400_000)
  const rel = diff === 0 ? 'היום' : diff === 1 ? 'מחר' : diff === 2 ? 'מחרתיים' : null
  const full = dayFmt.format(d)
  return { rel, full }
}

function durationLabel(a: Date, b: Date) {
  const m = Math.round((b.getTime() - a.getTime()) / 60_000)
  if (m <= 0) return ''
  if (m < 60) return `${m} דק׳`
  const h = Math.floor(m / 60), r = m % 60
  const hs = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שע׳`
  return r ? `${hs} ו־${r} דק׳` : hs
}

/** Spread events and reminders over the days they touch (future only). */
function useDays(events: CalEvent[], reminders: Reminder[], calIndex: Map<string, number>) {
  return useMemo(() => {
    const now = new Date()
    const today = startOfDay(now)
    const map = new Map<string, Item[]>()
    const add = (d: Date, it: Item) => { const k = toDateInput(d); const a = map.get(k); if (a) a.push(it); else map.set(k, [it]) }
    for (const ev of events) {
      const s = ev.allDay ? localDate(ev.start) : new Date(ev.start)
      let e = ev.allDay ? localDate(ev.end) : new Date(ev.end)
      if (e <= now && !(ev.allDay && e > today)) continue
      if (ev.allDay && e <= s) e = addDays(s, 1)
      const color = calColor({ id: ev.feed, color: ev.color }, calIndex.get(ev.feed) ?? 0)
      const base = { kind: 'event' as const, title: ev.title, start: s, end: e, allDay: ev.allDay, color, cal: ev.cal, location: ev.location, ev }
      // days covered (all-day end is exclusive; timed events ending at midnight don't spill over)
      const first = startOfDay(s)
      const lastIncl = ev.allDay ? addDays(startOfDay(e), -1) : startOfDay(new Date(e.getTime() - 1))
      const total = Math.max(1, Math.round((lastIncl.getTime() - first.getTime()) / 86_400_000) + 1)
      for (let i = 0; i < Math.min(total, 62); i++) {
        const d = addDays(first, i)
        if (d < today) continue
        add(d, { ...base, key: `${ev.id}#${i}`, part: total > 1 ? [i + 1, total] : undefined })
      }
    }
    for (const r of reminders) {
      const due = new Date(r.due_at)
      if (due < today) continue
      add(due, { key: `r:${r.id}`, kind: 'reminder', title: r.title, start: due, end: due, allDay: false, color: REMINDER_COLOR, cal: 'תזכורות MaNotes', r })
    }
    for (const list of map.values()) list.sort((a, b) =>
      (Number(b.allDay || !!b.part) - Number(a.allDay || !!a.part)) || a.start.getTime() - b.start.getTime() || a.title.localeCompare(b.title, 'he'))
    return map
  }, [events, reminders, calIndex])
}

export function CalendarScreen({ onOpenReminder }: { onOpenReminder: (r: Reminder) => void }) {
  const { events, calendars, fetchedAt, loading, error } = useCalendar()
  const allReminders = useStore((s) => s.reminders)
  const reminders = useMemo(() => allReminders.filter((r) => !r.deleted && !r.done && r.kind !== 'timer'), [allReminders])
  const calIndex = useMemo(() => new Map(calendars.map((c, i) => [c.id, i])), [calendars])
  const days = useDays(events, reminders, calIndex)

  const today = startOfDay(new Date())
  const [selected, setSelected] = useState<Date>(today)
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [dir, setDir] = useState<0 | 1 | -1>(0)
  const [open, setOpen] = useState<Item | null>(null)
  const [manage, setManage] = useState(false)
  const [limit, setLimit] = useState(21)
  const [signedIn, setSignedIn] = useState(true)
  useEffect(() => { isSignedIn().then(setSignedIn) }, [])

  function shiftMonth(n: 1 | -1) {
    const m = new Date(month.getFullYear(), month.getMonth() + n, 1)
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1)
    if (m < thisMonth) return
    setDir(n); setMonth(m)
  }
  function pick(d: Date) {
    if (d < today) return
    setSelected(d); setLimit(21)
    if (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()) { setDir(d > month ? 1 : -1); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)) }
    document.querySelector('.cv-agenda')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }
  function goToday() { setDir(today < month ? -1 : 0); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelected(today); setLimit(21) }

  // month grid (weeks start on Sunday)
  const gridStart = addDays(month, -month.getDay())
  const weeks = Math.ceil((month.getDay() + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7)
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i))

  // agenda: the selected day, then the following days that have something
  const agenda = useMemo(() => {
    const keys = [...days.keys()].filter((k) => k >= toDateInput(selected)).sort()
    const selKey = toDateInput(selected)
    if (!keys.includes(selKey)) keys.unshift(selKey)
    return keys
  }, [days, selected])

  // swipe the month on the phone
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current; touch.current = null
    if (!t) return
    const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1)
  }

  const connected = calendars.length > 0
  const failed = calendars.filter((c) => !c.ok)
  const isCurMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()
  const atToday = isCurMonth && selected.getTime() === today.getTime()

  return (
    <>
      <header className="header cv-header">
        <div className="cv-title">
          <h1>יומן</h1>
          <span className="cv-sub">{longFmt.format(new Date())}</span>
        </div>
        <div className="cv-head-btns">
          <button className={`cv-today${atToday ? ' hide' : ''}`} onClick={goToday} tabIndex={atToday ? -1 : 0}>היום</button>
          <button className="glass-btn cv-gear" aria-label="היומנים שלי" title="היומנים שלי" onClick={() => setManage(true)}><IconGear size={21} /></button>
        </div>
      </header>

      <section className="cv-month" aria-label="לוח חודשי" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="cv-month-head">
          <button className="cv-nav" aria-label="החודש הקודם" onClick={() => shiftMonth(-1)} disabled={isCurMonth}><IconChevron size={19} style={{ transform: 'scaleX(-1)' }} /></button>
          <h2 key={month.getTime()} className={`cv-month-name m-in${dir}`}>{monthFmt.format(month)}</h2>
          <button className="cv-nav" aria-label="החודש הבא" onClick={() => shiftMonth(1)}><IconChevron size={19} /></button>
        </div>
        <div className="cv-wd" aria-hidden="true">{WD.map((w, i) => <span key={w} className={i === 6 ? 'sat' : undefined}>{w}</span>)}</div>
        <div key={month.getTime()} className={`cv-grid m-in${dir}`} role="grid">
          {cells.map((d, i) => {
            const k = toDateInput(d)
            const items = days.get(k) ?? []
            const out = d.getMonth() !== month.getMonth()
            const past = d < today
            const isToday = d.getTime() === today.getTime()
            const on = d.getTime() === selected.getTime()
            const dots = [...new Set(items.map((x) => x.color))].slice(0, 3)
            return (
              <button key={k} className={`cv-day${out ? ' out' : ''}${past ? ' past' : ''}${isToday ? ' today' : ''}${on ? ' on' : ''}${items.length ? ' has' : ''}`}
                style={{ '--d': i } as React.CSSProperties} disabled={past} aria-pressed={on}
                aria-label={`${dayFmt.format(d)}${items.length ? `, ${items.length} אירועים` : ''}`} onClick={() => pick(d)}>
                <span className="cv-num">{d.getDate()}</span>
                <span className="cv-dots" aria-hidden="true">{!past && dots.map((c) => <i key={c} style={{ background: c }} />)}</span>
                {!past && items.length > 0 && (
                  <span className="cv-chips" aria-hidden="true">
                    {items.slice(0, 3).map((x) => <i key={x.key} style={{ '--c': x.color } as React.CSSProperties}>{x.title}</i>)}
                    {items.length > 3 && <em>+{items.length - 3}</em>}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>

      <section className="cv-agenda" aria-live="polite">
        {!connected && (
          <button className="cv-connect" onClick={() => setManage(true)}>
            <span className="cv-connect-icon"><IconCalendar size={26} /></span>
            <span className="cv-connect-text">
              <strong>חבר את Apple Calendar</strong>
              <span>האירועים הקרובים שלך יופיעו כאן ויתעדכנו לבד</span>
            </span>
            <IconChevron size={18} />
          </button>
        )}
        {failed.length > 0 && <p className="cv-warn">לא הצלחתי לקרוא את היומן "{failed[0].name}". אפשר לבדוק את הקישור ב־<button className="link" onClick={() => setManage(true)}>היומנים שלי</button></p>}

        <div key={toDateInput(selected)} className="cv-days">
          {agenda.slice(0, limit).map((k, gi) => {
            const d = localDate(k)
            const items = days.get(k) ?? []
            const { rel, full } = dayTitle(d, today)
            return (
              <section key={k} className={`cv-dayblock${rel === 'היום' ? ' is-today' : ''}`} style={{ '--g': Math.min(gi, 8) } as React.CSSProperties}>
                <h3 className="cv-day-title">{rel && <b>{rel}</b>}<span>{full}</span></h3>
                {items.length ? (
                  <div className="cv-list">
                    {items.map((it) => <Row key={it.key} it={it} onOpen={() => it.r ? onOpenReminder(it.r) : setOpen(it)} />)}
                  </div>
                ) : <p className="cv-free">{rel === 'היום' ? 'אין יותר אירועים היום' : 'יום פנוי'}</p>}
              </section>
            )
          })}
          {agenda.length > limit && <button className="cv-more" onClick={() => setLimit((n) => n + 21)}>הצג עוד ימים</button>}
          {agenda.length <= 1 && !(days.get(toDateInput(selected))?.length) && connected && <p className="empty">אין אירועים קרובים ביומן.</p>}
        </div>

        {connected && (
          <div className="cv-status">
            <span>{loading ? 'מעדכן…' : error && !fetchedAt ? 'אין חיבור, מוצג מה שנשמר' : fetchedAt ? `עודכן ${ago(fetchedAt)}` : ''}</span>
            <button className="cv-refresh" aria-label="רענן את היומן" onClick={() => refreshCalendar(true)} disabled={loading}><IconReset size={16} className={loading ? 'spin' : undefined} /></button>
          </div>
        )}
        {!signedIn && <p className="cv-warn">כדי לראות את היומן צריך להתחבר לחשבון (בהגדרות).</p>}
      </section>

      {/* sheets live on <body> so they sit above the tab bar (the screen's entrance animation makes its own layer) */}
      {open && createPortal(<EventSheet it={open} onClose={() => setOpen(null)} />, document.body)}
      {manage && createPortal(<FeedsSheet onClose={() => setManage(false)} calendars={calendars} />, document.body)}
    </>
  )
}

function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  return m < 1 ? 'עכשיו' : m < 60 ? `לפני ${m} דק׳` : m < 60 * 24 ? `לפני ${Math.round(m / 60)} שע׳` : 'לפני יותר מיום'
}

function Row({ it, onOpen }: { it: Item; onOpen: () => void }) {
  const allDay = it.allDay || (it.part && it.part[0] > 1 && it.part[0] < it.part[1])
  const live = !allDay && it.kind === 'event' && it.start.getTime() <= Date.now() && it.end.getTime() > Date.now()
  return (
    <button className={`cv-row${live ? ' live' : ''}`} style={{ '--c': it.color } as React.CSSProperties} onClick={onOpen}>
      <span className="cv-time">
        {allDay ? <b className="cv-allday">כל היום</b> : <>
          <b>{fmtTime(it.start)}</b>
          {it.kind === 'event' && it.end > it.start && <small>{fmtTime(it.end)}</small>}
        </>}
      </span>
      <span className="cv-bar" aria-hidden="true" />
      <span className="cv-body">
        <span className="cv-name">{it.kind === 'reminder' && <IconBell size={15} />}{it.title}</span>
        <span className="cv-meta">
          {live && <span className="cv-now">עכשיו</span>}
          {it.part && <span>יום {it.part[0]} מתוך {it.part[1]}</span>}
          {it.kind === 'reminder' && it.r!.repeat !== 'none' && <span className="cv-ic"><IconRepeat size={13} />חוזרת</span>}
          {it.location ? <span className="cv-ic"><IconPin2 size={13} />{it.location.split('\n')[0]}</span> : <span>{it.cal}</span>}
        </span>
      </span>
    </button>
  )
}

function EventSheet({ it, onClose }: { it: Item; onClose: () => void }) {
  const multi = it.part && it.part[1] > 1
  const lastDay = it.allDay ? addDays(it.end, -1) : it.end
  const when = it.allDay
    ? (multi ? `${dayFmt.format(it.start)} – ${dayFmt.format(lastDay)}` : longFmt.format(it.start))
    : multi ? `${dayFmt.format(it.start)}, ${fmtTime(it.start)} – ${dayFmt.format(it.end)}, ${fmtTime(it.end)}` : longFmt.format(it.start)
  return (
    <Sheet title={it.title} onClose={onClose}>
      <div className="cv-detail" style={{ '--c': it.color } as React.CSSProperties}>
        <div className="cv-detail-when">
          <span className="cv-detail-date">{when}</span>
          {!it.allDay && !multi && <span className="cv-detail-time">{fmtTime(it.start)} – {fmtTime(it.end)}<small>{durationLabel(it.start, it.end)}</small></span>}
          {it.allDay && !multi && <span className="cv-detail-time">כל היום</span>}
        </div>
        <div className="card list">
          <div className="row"><span className="cv-dot" /><span className="row-title" style={{ flex: 1 }}>{it.cal}</span></div>
          {it.location && (
            <a className="row cv-loc" href={`https://maps.apple.com/?q=${encodeURIComponent(it.location)}`} target="_blank" rel="noreferrer">
              <IconPin2 size={20} /><span className="row-title" style={{ flex: 1, whiteSpace: 'pre-line' }}>{it.location}</span>
            </a>
          )}
        </div>
        {it.ev?.notes && <p className="cv-notes">{it.ev.notes}</p>}
        <p className="cv-hint">האירוע מגיע מ־Apple Calendar. עריכה נעשית ביומן באייפון, והשינוי יופיע כאן תוך כמה דקות.</p>
      </div>
    </Sheet>
  )
}

function FeedsSheet({ onClose, calendars }: { onClose: () => void; calendars: { id: string; name: string; color: string; ok: boolean; count: number }[] }) {
  const [feeds, setFeeds] = useState<Feed[] | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => listFeeds().then(setFeeds)
  useEffect(() => { load() }, [])

  async function add() {
    setBusy(true); setMsg(null)
    const err = await addFeed(url)
    setBusy(false)
    if (err) setMsg(err); else { setUrl(''); load() }
  }
  async function remove(id: string) { await removeFeed(id); load() }

  return (
    <Sheet title="היומנים שלי" onClose={onClose}>
      <div className="cv-feeds">
        {feeds && feeds.length > 0 && (
          <div className="card list">
            {feeds.map((f, i) => {
              const info = calendars.find((c) => c.id === f.id)
              return (
                <div key={f.id} className="row">
                  <span className="cv-dot" style={{ '--c': calColor({ id: f.id, color: info?.color }, i) } as React.CSSProperties} />
                  <span className="row-main" style={{ cursor: 'default' }}>
                    <span className="row-title">{info?.name || f.name || 'יומן'}</span>
                    <span className="row-sub">{info ? (info.ok ? `${info.count} אירועים קרובים` : 'לא הצלחתי לקרוא את הקישור') : 'מתעדכן…'}</span>
                  </span>
                  <button className="soft-round danger" aria-label="הסר יומן" onClick={() => remove(f.id)}><IconClose size={18} /></button>
                </div>
              )
            })}
          </div>
        )}
        <div className="cv-add">
          <label htmlFor="cv-url" className="section-label">{feeds?.length ? 'הוסף עוד יומן' : 'חבר את Apple Calendar'}</label>
          <div className="search cv-input">
            <input id="cv-url" dir="ltr" inputMode="url" autoComplete="off" placeholder="webcal://p…-caldav.icloud.com/published/…" value={url} onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) add() }} />
          </div>
          <button className="btn primary" disabled={!url.trim() || busy} onClick={add}>{busy ? 'מחבר…' : 'חבר יומן'}</button>
          {msg && <p className="cv-warn">{msg}</p>}
        </div>
        <ol className="cv-steps">
          <li>באייפון: פותחים את <b>לוח שנה</b> ולוחצים למטה על <b>לוחות שנה</b>.</li>
          <li>לוחצים על <b>ⓘ</b> ליד היומן.</li>
          <li>מדליקים <b>לוח שנה ציבורי</b>, לוחצים <b>שתף קישור…</b> ואז <b>העתק</b>.</li>
          <li>מדביקים כאן ולוחצים <b>חבר יומן</b>.</li>
        </ol>
        <p className="cv-hint">הקישור נשמר רק בחשבון שלך. מוצגים רק אירועים מהיום והלאה, והם מתעדכנים לבד כל כמה דקות.</p>
      </div>
    </Sheet>
  )
}

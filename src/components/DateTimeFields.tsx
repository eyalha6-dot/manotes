import { useMemo, useState } from 'react'
import { IconChevron } from './Icons'
import { Wheel } from './Wheel'
import { toDateInput } from '../util'

const fine = () => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches
const WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
const parse = (d: string) => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day) }

/**
 * Date + time for a reminder. Phones keep the system pickers (the iPhone's own wheels);
 * computers get a calendar and time wheels that open right under the field instead of the browser's popups.
 */
export function DateTimeFields({ date, time, onDate, onTime }: { date: string; time: string; onDate: (d: string) => void; onTime: (t: string) => void }) {
  const [desk] = useState(fine)
  const [open, setOpen] = useState<'date' | 'time' | null>(null)
  if (!desk) return (
    <div className="two">
      <label className="field"><span className="sr-only">תאריך</span><input className="input dt" type="date" value={date} onChange={(e) => e.target.value && onDate(e.target.value)} /></label>
      <label className="field"><span className="sr-only">שעה</span><input className="input dt" type="time" value={time} onChange={(e) => e.target.value && onTime(e.target.value)} /></label>
    </div>
  )
  const d = parse(date)
  const [hh, mm] = time.split(':').map(Number)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    <>
      <div className="two">
        <button type="button" className={`input dt-btn${open === 'date' ? ' open' : ''}`} aria-expanded={open === 'date'} onClick={() => setOpen(open === 'date' ? null : 'date')}>
          {new Intl.DateTimeFormat('he-IL', { weekday: 'short', day: 'numeric', month: 'long', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }).format(d)}
        </button>
        <button type="button" className={`input dt-btn time${open === 'time' ? ' open' : ''}`} aria-expanded={open === 'time'} onClick={() => setOpen(open === 'time' ? null : 'time')}>
          {pad(hh)}:{pad(mm)}
        </button>
      </div>
      {open === 'date' && <Calendar value={date} onPick={(v) => { onDate(v); setOpen(null) }} />}
      {open === 'time' && (
        <div className="wheels two-wheels dt-pop" dir="ltr">
          <div className="wheels-band" aria-hidden="true" />
          <div className="wheel-col"><Wheel value={hh} count={24} onChange={(v) => onTime(`${pad(v)}:${pad(mm)}`)} label="שעה" /><span className="wheel-unit">שעה</span></div>
          <div className="wheel-col"><Wheel value={mm} count={60} onChange={(v) => onTime(`${pad(hh)}:${pad(v)}`)} label="דקות" /><span className="wheel-unit">דק׳</span></div>
        </div>
      )}
    </>
  )
}

function Calendar({ value, onPick }: { value: string; onPick: (d: string) => void }) {
  const sel = parse(value)
  const [month, setMonth] = useState(() => new Date(sel.getFullYear(), sel.getMonth(), 1))
  const today = toDateInput(new Date())
  const days = useMemo(() => {
    const first = new Date(month); const start = new Date(first); start.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => { const x = new Date(start); x.setDate(start.getDate() + i); return x })
  }, [month])
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
  return (
    <div className="cal dt-pop" key={month.toISOString()}>
      <div className="cal-head">
        <button type="button" className="cal-nav" aria-label="החודש הקודם" onClick={() => shift(-1)}><IconChevron size={18} style={{ transform: 'scaleX(-1)' }} /></button>
        <strong>{new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(month)}</strong>
        <button type="button" className="cal-nav" aria-label="החודש הבא" onClick={() => shift(1)}><IconChevron size={18} /></button>
      </div>
      <div className="cal-grid" role="grid">
        {WEEKDAYS.map((w) => <span key={w} className="cal-wd">{w}</span>)}
        {days.map((x) => {
          const v = toDateInput(x)
          return (
            <button type="button" key={v} className={`cal-day${x.getMonth() !== month.getMonth() ? ' out' : ''}${v === today ? ' today' : ''}${v === value ? ' on' : ''}`}
              aria-pressed={v === value} aria-label={new Intl.DateTimeFormat('he-IL', { dateStyle: 'full' }).format(x)} onClick={() => onPick(v)}>{x.getDate()}</button>
          )
        })}
      </div>
    </div>
  )
}

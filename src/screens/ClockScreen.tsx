import { useEffect, useMemo, useState } from 'react'
import { Wheel } from '../components/Wheel'
import { Sheet } from '../components/Sheet'
import { IconCheck, IconClose, IconFlag, IconPause, IconPlay, IconPlus, IconReset, IconSearch } from '../components/Icons'
import {
  CITIES, addCity, addMinute, cancelTimer, deletePreset, fmtDuration, pauseTimer, removeCity, resumeTimer, savePreset,
  startTimer, stopRinging, swElapsed, swLap, swReset, swToggle, timeLeft, tzDiffMinutes, useClock, type Running
} from '../clock'

type Mode = 'timer' | 'stopwatch' | 'world'
const MODES: { id: Mode; label: string }[] = [{ id: 'timer', label: 'טיימר' }, { id: 'stopwatch', label: 'סטופר' }, { id: 'world', label: 'עולמי' }]

/** Re-render every `ms` (or every frame when ms = 0) while `active`. */
function useNow(ms: number, active = true) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    if (ms === 0) { let raf = 0; const f = () => { setNow(Date.now()); raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf) }
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms, active])
  return now
}

export function ClockScreen() {
  const [mode, setMode] = useState<Mode>(() => (sessionStorage.getItem('manotes:clock-mode') as Mode) || 'timer')
  const pick = (m: Mode) => { setMode(m); sessionStorage.setItem('manotes:clock-mode', m) }
  return (
    <>
      <header className="header"><h1>שעון</h1></header>
      <div className="segmented" role="tablist" aria-label="סוג" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        {MODES.map((m) => <button key={m.id} role="tab" aria-selected={mode === m.id} onClick={() => pick(m.id)}>{m.label}</button>)}
      </div>
      {mode === 'timer' && <TimerTab />}
      {mode === 'stopwatch' && <StopwatchTab />}
      {mode === 'world' && <WorldTab />}
    </>
  )
}

// ---- timer ------------------------------------------------------------------

const ceilSec = (ms: number) => Math.ceil(ms / 1000) * 1000

function TimerCard({ t, now }: { t: Running; now: number }) {
  const left = timeLeft(t, now)
  const frac = t.total ? Math.min(1, left / (t.total * 1000)) : 0
  const C = 2 * Math.PI * 30
  const done = !!t.finishedAt
  const paused = t.endsAt === null && !done
  return (
    <div className={`timer-card${done ? ' done' : ''}`} role="group" aria-label={`טיימר ${t.name}`}>
      <svg width="72" height="72" viewBox="0 0 72 72" role="img" aria-label={done ? 'הסתיים' : `נותרו ${fmtDuration(ceilSec(left))}`}>
        <circle cx="36" cy="36" r="30" fill="none" stroke="#33363F" strokeWidth="7" />
        <circle cx="36" cy="36" r="30" fill="none" stroke={done ? '#FFFFFF' : '#8FA0FF'} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${C * frac} ${C}`} transform="rotate(-90 36 36)" style={{ transition: 'stroke-dasharray .25s linear' }} />
      </svg>
      <div className="timer-main">
        <span className="timer-name">{done ? `${t.name || 'טיימר'} · הזמן נגמר` : `${paused ? 'מושהה' : 'פעיל'} · ${t.name || 'טיימר'}`}</span>
        <span className="timer-time" aria-live="off">{done ? '00:00' : fmtDuration(ceilSec(left))}</span>
        <div className="timer-actions">
          <button onClick={() => addMinute(t.id)}>+1 דק׳</button>
          <button onClick={() => { cancelTimer(t.id); stopRinging() }}>{done ? 'סגור' : 'בטל'}</button>
        </div>
      </div>
      {!done && (
        <button className="round-btn" aria-label={paused ? 'המשך' : 'השהה'} onClick={() => (paused ? resumeTimer(t.id) : pauseTimer(t.id))}>
          {paused ? <IconPlay size={22} /> : <IconPause size={22} />}
        </button>
      )}
    </div>
  )
}

function TimerTab() {
  const running = useClock((s) => s.running)
  const presets = useClock((s) => s.presets)
  const now = useNow(250, running.length > 0)
  const [editing, setEditing] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  return (
    <>
      {running.map((t) => <TimerCard key={t.id} t={t} now={now} />)}

      <section className="section">
        <div className="section-head"><h2>התחלה מהירה</h2></div>
        <div className="chips-row">
          {[1, 3, 5, 10, 15, 30].map((m) => (
            <button key={m} className="chip-btn" onClick={() => startTimer(`${m} דקות`, m * 60)}>{m} דק׳</button>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>טיימרים שמורים</h2>
          <div>
            {presets.length > 0 && <button className="link" onClick={() => setEditing((e) => !e)}>{editing ? 'סיום' : 'ערוך'}</button>}
            <button className="link" onClick={() => setNewOpen(true)}>+ חדש</button>
          </div>
        </div>
        {presets.length === 0
          ? <div className="card empty">אין טיימרים שמורים עדיין.</div>
          : <div className="card list">
              {presets.map((p) => (
                <div key={p.id} className="row">
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <span className="preset-time">{fmtDuration(p.seconds * 1000)}</span>
                    <span className="row-sub">{p.name}</span>
                  </div>
                  {editing
                    ? <button className="soft-round danger" aria-label={`מחק ${p.name}`} onClick={() => deletePreset(p.id)}><IconClose size={20} /></button>
                    : <button className="soft-round" aria-label={`הפעל טיימר ${p.name}`} onClick={() => startTimer(p.name, p.seconds)}><IconPlay size={20} /></button>}
                </div>
              ))}
            </div>}
      </section>
      {newOpen && <NewTimerSheet onClose={() => setNewOpen(false)} />}
    </>
  )
}

function NewTimerSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [h, setH] = useState(0)
  const [m, setM] = useState(5)
  const [s, setS] = useState(0)
  const secs = h * 3600 + m * 60 + s
  return (
    <Sheet title="טיימר חדש" onClose={onClose}>
      <label className="field"><span>שם (לא חובה)</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל: עוף בתנור" />
      </label>
      <div className="field"><span>זמן</span>
        <div className="wheels" dir="ltr">
          <div className="wheels-band" aria-hidden="true" />
          <div className="wheel-col"><Wheel value={h} count={24} onChange={setH} label="שעות" format={(n) => String(n)} /><span className="wheel-unit">שעות</span></div>
          <div className="wheel-col"><Wheel value={m} count={60} onChange={setM} label="דקות" /><span className="wheel-unit">דק׳</span></div>
          <div className="wheel-col"><Wheel value={s} count={60} onChange={setS} label="שניות" /><span className="wheel-unit">שנ׳</span></div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button className="btn primary" disabled={!secs} onClick={() => { startTimer(name.trim(), secs); onClose() }}>התחל עכשיו</button>
        <button className="btn soft" disabled={!secs} onClick={() => { savePreset({ name: name.trim() || fmtDuration(secs * 1000), seconds: secs }); onClose() }}>שמור לרשימה</button>
      </div>
      <p className="hint">כשתתחבר לחשבון ותפעיל התראות, הטיימר יצלצל גם כשהאפליקציה סגורה (עד כ־20 שניות איחור).</p>
    </Sheet>
  )
}

// ---- stopwatch --------------------------------------------------------------

function StopwatchTab() {
  const sw = useClock((s) => s.stopwatch)
  const now = useNow(0, !!sw.startedAt)
  const elapsed = swElapsed(sw, now)
  const laps = sw.laps
  const splits = laps.map((t, i) => t - (laps[i + 1] ?? 0))
  const best = splits.length > 1 ? Math.min(...splits) : -1
  const worst = splits.length > 1 ? Math.max(...splits) : -1
  return (
    <>
      <div className="stopwatch" role="timer" aria-label={`זמן ${fmtDuration(elapsed)}`}>{fmtDuration(elapsed, true)}</div>
      <div className="sw-buttons">
        <button className="sw-btn" onClick={sw.startedAt ? swLap : swReset} disabled={!sw.startedAt && elapsed === 0}>
          {sw.startedAt ? <><IconFlag size={20} />הקפה</> : <><IconReset size={20} />איפוס</>}
        </button>
        <button className={`sw-btn main${sw.startedAt ? ' stop' : ''}`} onClick={swToggle}>
          {sw.startedAt ? <><IconPause size={20} />עצור</> : <><IconPlay size={20} />{elapsed ? 'המשך' : 'התחל'}</>}
        </button>
      </div>
      {laps.length > 0 && (
        <div className="card list">
          {laps.map((t, i) => (
            <div key={laps.length - i} className="row lap">
              <span className="row-sub" style={{ minWidth: 64 }}>הקפה {laps.length - i}</span>
              <span style={{ flex: 1, fontWeight: 600, color: splits[i] === best ? '#1F8A4C' : splits[i] === worst ? 'var(--danger)' : undefined }}>{fmtDuration(splits[i], true)}</span>
              <span className="row-sub" dir="ltr">{fmtDuration(t, true)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

// ---- world clock ------------------------------------------------------------

const timeIn = (tz: string, d: Date) => new Intl.DateTimeFormat('he-IL', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d)
function diffLabel(min: number, tz: string, d: Date): string {
  const dayThere = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d)
  const dayHere = new Intl.DateTimeFormat('en-CA').format(d)
  const day = dayThere > dayHere ? 'מחר, ' : dayThere < dayHere ? 'אתמול, ' : 'היום, '
  if (min === 0) return `${day}אותה שעה`
  const abs = Math.abs(min), h = Math.floor(abs / 60), m = abs % 60
  const hs = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : h ? `${h} שעות` : ''
  const ms = m ? `${h ? ' ו־' : ''}${m} דק׳` : ''
  return `${day}${hs}${ms} ${min > 0 ? 'יותר' : 'פחות'}`
}

function WorldTab() {
  const cities = useClock((s) => s.cities)
  const now = new Date(useNow(10_000))
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <>
      <div className="card world-here">
        <span className="row-sub">כאן · {new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' }).format(now)}</span>
        <span className="world-big">{timeIn(here, now)}</span>
      </div>
      <section className="section">
        <div className="section-head">
          <h2>ערים</h2>
          <div>
            {cities.length > 0 && <button className="link" onClick={() => setEditing((e) => !e)}>{editing ? 'סיום' : 'ערוך'}</button>}
            <button className="link" onClick={() => setAdding(true)}>+ הוסף עיר</button>
          </div>
        </div>
        {cities.length === 0
          ? <div className="card empty">לא נבחרו ערים.</div>
          : <div className="card list">
              {cities.map((c, i) => (
                <div key={`${c.tz}-${c.name}`} className="row">
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    {c.note && <span className="city-note">{c.note}</span>}
                    <span style={{ fontSize: 17, fontWeight: 700 }}>{c.name}</span>
                    <span className="row-sub">{diffLabel(tzDiffMinutes(c.tz, now), c.tz, now)}</span>
                  </div>
                  {editing
                    ? <button className="soft-round danger" aria-label={`הסר ${c.name}`} onClick={() => removeCity(i)}><IconClose size={20} /></button>
                    : <span className="world-time">{timeIn(c.tz, now)}</span>}
                </div>
              ))}
            </div>}
      </section>
      {adding && <AddCitySheet onClose={() => setAdding(false)} />}
    </>
  )
}

function AddCitySheet({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const added = useClock((s) => s.cities)
  const now = new Date(useNow(10_000))
  const list = useMemo(() => CITIES.filter((c) => c.name.includes(q.trim())), [q])
  return (
    <Sheet title="הוספת עיר" onClose={onClose} full>
      <div className="search"><IconSearch size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש עיר" aria-label="חיפוש עיר" autoFocus /></div>
      <div className="card list city-picks">
        {list.map((c, i) => {
          const has = added.some((x) => x.tz === c.tz && x.name === c.name)
          return (
            <button key={c.name} className="city-pick" disabled={has} style={{ ['--i' as string]: Math.min(i, 12) }}
              onClick={() => { addCity(c); onClose() }} aria-label={has ? `${c.name} כבר ברשימה` : `הוסף את ${c.name}`}>
              <span className="city-pick-text">
                <span className="city-pick-name">{c.name}</span>
                <span className="row-sub">{diffLabel(tzDiffMinutes(c.tz, now), c.tz, now)}</span>
              </span>
              <span className="city-pick-time">{timeIn(c.tz, now)}</span>
              <span className={`city-pick-add${has ? ' on' : ''}`} aria-hidden="true">{has ? <IconCheck size={17} /> : <IconPlus size={18} />}</span>
            </button>
          )
        })}
        {list.length === 0 && <div className="empty">לא מצאתי עיר כזו ברשימה.</div>}
      </div>
    </Sheet>
  )
}

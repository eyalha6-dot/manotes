import { useEffect, useState } from 'react'
import { Sheet } from '../components/Sheet'
import { IconPin2, IconReset, IconSearch } from '../components/Icons'
import { advice, describe, getMyLocation, localHourKey, searchCities, setPlace, useForecast, usePlace, type Kind, type Place } from '../weather'

export function WeatherIcon({ kind, day = true, size = 26, tone }: { kind: Kind; day?: boolean; size?: number; tone?: 'light' }) {
  const ink = tone === 'light' ? '#FFFFFF' : '#5B6070'
  const sun = tone === 'light' ? '#FFD36B' : '#C77700'
  const rain = tone === 'light' ? '#DDE2FF' : '#3347D1'
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', strokeWidth: tone === 'light' ? 1.5 : 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  const cloud = (y = 0) => <path d={`M7 ${19 + y}h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 ${19 + y}z`} stroke={ink} />
  if (kind === 'sun') return day
    ? <svg {...p}><circle cx="12" cy="12" r="4" stroke={sun} /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke={sun} /></svg>
    : <svg {...p}><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" stroke={ink} /></svg>
  if (kind === 'partly') return day
    ? <svg {...p}><circle cx="9" cy="9" r="3.5" stroke={sun} /><path d="M9 2v1.5M2 9h1.5M4.1 4.1l1 1M13.9 4.1l-1 1" stroke={sun} /><path d="M8 20h9a4 4 0 0 0 0-8 5 5 0 0 0-8.5 2.5A3 3 0 0 0 8 20z" stroke={ink} /></svg>
    : <svg {...p}><path d="M13 5.5A5 5 0 0 0 7 10" stroke={ink} /><path d="M8 20h9a4 4 0 0 0 0-8 5 5 0 0 0-8.5 2.5A3 3 0 0 0 8 20z" stroke={ink} /></svg>
  if (kind === 'fog') return <svg {...p}><path d="M4 9h16M3 13h18M5 17h14" stroke={ink} /></svg>
  if (kind === 'snow') return <svg {...p}>{cloud(-4)}<path d="M9 19v.01M13 21v.01M17 19v.01M11 17v.01" stroke={rain} strokeWidth={3} /></svg>
  if (kind === 'storm') return <svg {...p}>{cloud(-4)}<path d="M12 15l-2 4h3l-2 4" stroke={sun} /></svg>
  if (kind === 'rain' || kind === 'drizzle') return <svg {...p}><path d="M7 15h10a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.5A3.3 3.3 0 0 0 7 15z" stroke={tone === 'light' ? ink : rain} /><path d={kind === 'rain' ? 'M9 18l-1 3M13 18l-1 3M17 18l-1 3' : 'M10 18v1M14 18v1'} stroke={rain} /></svg>
  return <svg {...p}>{cloud()}</svg>
}

const dayName = (iso: string, i: number) => i === 0 ? 'היום' : i === 1 ? 'מחר' : new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(`${iso}T12:00:00`)).replace('יום ', '')
function ago(ts: number) {
  const m = Math.round((Date.now() - ts) / 60_000)
  return m < 1 ? 'עודכן עכשיו' : m < 60 ? `עודכן לפני ${m} דק׳` : `עודכן לפני ${Math.round(m / 60)} שע׳`
}

export function WeatherScreen() {
  const place = usePlace()
  const { data, error, loading, refresh } = useForecast(place)
  const [choose, setChoose] = useState(false)
  const [, force] = useState(0)
  useEffect(() => { const id = setInterval(() => force((n) => n + 1), 60_000); return () => clearInterval(id) }, [])

  if (!place) return (
    <>
      <header className="header"><h1>תחזית</h1></header>
      <PlacePicker onDone={() => undefined} />
    </>
  )

  const now = new Date()
  const cur = data?.current
  const d = cur ? describe(cur.code) : null
  const nowKey = data ? localHourKey(now, data.tz) : ''
  const hours = data ? data.hourly.filter((h) => h.time >= nowKey).slice(0, 24) : []
  const days = data ? data.daily.slice(0, 7) : []
  const lo = Math.min(...days.map((x) => x.min)), hi = Math.max(...days.map((x) => x.max))
  const tip = data ? advice(data, now) : null

  return (
    <>
      <div className="wx-hero">
        <div className="wx-top">
          <button className="wx-place" onClick={() => setChoose(true)} aria-label={`מיקום: ${place.name}. לחץ לשינוי`}>
            {place.mine && <IconPin2 size={18} />}<h1>{place.name}</h1>
          </button>
          <button className="wx-refresh" onClick={refresh} aria-label="רענן תחזית" disabled={loading}>
            <IconReset size={18} className={loading ? 'spin' : undefined} />
          </button>
        </div>
        <span className="wx-sub">{data ? ago(data.fetchedAt) : loading ? 'טוען…' : ''}</span>
        {cur && d && <>
          <div className="wx-now">
            <span className="wx-temp">{Math.round(cur.temp)}°</span>
            <WeatherIcon kind={d.kind} day={cur.isDay} size={84} tone="light" />
          </div>
          <span className="wx-label">{d.label}</span>
          <span className="wx-sub">מרגיש כמו {Math.round(cur.feels)}° · לחות {Math.round(cur.humidity)}% · רוח {Math.round(cur.wind)} קמ״ש</span>
        </>}
        {!data && !loading && error && <span className="wx-label">{error}</span>}
      </div>

      {error && data && <div className="wx-tip warn">{error}</div>}
      {tip && <div className="wx-tip">{tip}</div>}

      {hours.length > 0 && (
        <section className="card wx-hours" aria-label="תחזית שעתית">
          {hours.map((h, i) => {
            const k = describe(h.code)
            return (
              <div key={h.time} className="wx-hour">
                <span className="row-sub">{i === 0 ? 'עכשיו' : h.time.slice(11, 16)}</span>
                <WeatherIcon kind={k.kind} day={h.isDay} />
                <span className="wx-h-temp">{Math.round(h.temp)}°</span>
                <span className="wx-pop">{h.pop >= 20 ? `${h.pop}%` : ''}</span>
              </div>
            )
          })}
        </section>
      )}

      {days.length > 0 && (
        <section className="card list" aria-label="תחזית לימים הקרובים">
          {days.map((x, i) => {
            const k = describe(x.code)
            const left = ((x.min - lo) / Math.max(1, hi - lo)) * 100, width = ((x.max - x.min) / Math.max(1, hi - lo)) * 100
            return (
              <div key={x.date} className="row wx-day" aria-label={`${dayName(x.date, i)}: ${k.label}, ${Math.round(x.min)} עד ${Math.round(x.max)} מעלות${x.pop >= 20 ? `, סיכוי לגשם ${x.pop}%` : ''}`}>
                <span className="wx-dname">{dayName(x.date, i)}</span>
                <WeatherIcon kind={k.kind} />
                <span className="wx-pop">{x.pop >= 20 ? `${x.pop}%` : ''}</span>
                <span className="wx-min">{Math.round(x.min)}°</span>
                <div className="wx-bar" aria-hidden="true"><div style={{ insetInlineStart: `${left}%`, width: `${Math.max(width, 6)}%` }} /></div>
                <span className="wx-max">{Math.round(x.max)}°</span>
              </div>
            )
          })}
        </section>
      )}

      {data?.daily[0] && (
        <div className="card wx-sun">
          <div><span className="row-sub">זריחה</span><strong>{data.daily[0].sunrise.slice(11, 16)}</strong></div>
          <div><span className="row-sub">שקיעה</span><strong>{data.daily[0].sunset.slice(11, 16)}</strong></div>
        </div>
      )}
      <p className="hint" style={{ textAlign: 'center' }}>נתוני תחזית: Open-Meteo</p>

      {choose && <Sheet title="מיקום לתחזית" onClose={() => setChoose(false)} full><PlacePicker onDone={() => setChoose(false)} /></Sheet>}
    </>
  )
}

function PlacePicker({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setResults([]); return }
    const id = setTimeout(() => {
      searchCities(t).then((r) => { setResults(r); setMsg(r.length ? null : 'לא נמצאו תוצאות.') }).catch(() => setMsg('החיפוש לא עבד. בדוק חיבור לאינטרנט.'))
    }, 350)
    return () => clearTimeout(id)
  }, [q])

  async function mine() {
    setBusy(true); setMsg(null)
    try { setPlace(await getMyLocation()); onDone() }
    catch (e) { setMsg((e as Error).message === 'denied' ? 'אין הרשאת מיקום. אפשר לאשר בהגדרות > פרטיות > שירותי מיקום, או לחפש עיר.' : 'לא הצלחתי למצוא את המיקום. אפשר לחפש עיר.') }
    finally { setBusy(false) }
  }

  return (
    <>
      <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <strong style={{ fontSize: 18 }}>מאיפה להציג תחזית?</strong>
        <button className="btn primary" onClick={mine} disabled={busy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <IconPin2 size={20} />{busy ? 'מאתר…' : 'השתמש במיקום שלי'}
        </button>
      </div>
      <div className="search"><IconSearch size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="או חפש עיר, למשל חיפה" aria-label="חיפוש עיר" /></div>
      {msg && <p className="hint" role="status">{msg}</p>}
      {results.length > 0 && (
        <div className="card list">
          {results.map((r) => (
            <button key={`${r.lat},${r.lon}`} className="row row-main" style={{ width: '100%', border: 'none', background: 'none', textAlign: 'start', fontSize: 17 }}
              onClick={() => { setPlace(r); onDone() }}>{r.name}</button>
          ))}
        </div>
      )}
    </>
  )
}

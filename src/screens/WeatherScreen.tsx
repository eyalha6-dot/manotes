import { useEffect, useRef, useState } from 'react'
import { Sheet } from '../components/Sheet'
import { IconClose, IconHome, IconPin2, IconPlus, IconReset, IconSearch } from '../components/Icons'
import { WeatherScene, moodOf } from '../components/WeatherScene'
import MapPage, { MAP_LAYERS, type MapLayerId } from './WeatherMapPage'
import { addPlace, deg, setHome, advice, describe, getMyLocation, localHourKey, removePlace, samePlace, searchCities, selectPlace, useForecast, usePlaces, type Kind, type Place } from '../weather'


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
  const { list, current } = usePlaces()
  const place = list[current] ?? null
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const { data, error, loading, refresh } = useForecast(place)
  const [choose, setChoose] = useState(false)
  const [mapOpen, setMapOpen] = useState<MapLayerId | null>(null)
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

  const mood = cur && d ? moodOf(d.kind, cur.isDay, cur.temp) : null

  return (
    <>
      {mood && <WeatherScene key={`${place.lat},${place.lon},${mood}`} mood={mood} />}
      {list.length > 0 && (
        <div className="wx-places" role="tablist" aria-label="מיקומים שמורים">
          {list.map((p, i) => (
            <button key={`${p.lat},${p.lon}`} role="tab" aria-selected={i === current} className={`wx-place-chip${p.home ? ' home' : ''}`} onClick={() => selectPlace(i)}>
              {p.home ? <IconHome size={16} /> : p.mine && <IconPin2 size={15} />}{p.name.split(',')[0]}
            </button>
          ))}
          <button className="wx-place-chip add" aria-label="ניהול מיקומים" onClick={() => setChoose(true)}><IconPlus size={18} /></button>
        </div>
      )}
      <div className="wx-hero" key={`${place.lat},${place.lon}`}
        onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={(e) => {
          const s0 = swipe.current; swipe.current = null
          if (!s0 || list.length < 2) return
          const dx = e.changedTouches[0].clientX - s0.x, dy = e.changedTouches[0].clientY - s0.y
          if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return
          // RTL: the next place sits to the left, so dragging right brings it in
          selectPlace((current + (dx > 0 ? 1 : -1) + list.length) % list.length)
        }}>
        <div className="wx-top">
          <button className="wx-place" onClick={() => setChoose(true)} aria-label={`מיקום: ${place.name}. לחץ לניהול מיקומים`}>
            {place.mine && !place.home && <IconPin2 size={18} />}<h1>{place.name.split(',')[0]}</h1>
          </button>
          <button className="wx-refresh" onClick={refresh} aria-label="רענן תחזית" disabled={loading}>
            <IconReset size={18} className={loading ? 'spin' : undefined} />
          </button>
        </div>
        {place.home && <span className="wx-home-badge"><IconHome size={14} />הבית שלי · מיקום ראשי</span>}
        <span className="wx-sub">{data ? ago(data.fetchedAt) : loading ? 'טוען…' : ''}</span>
        {list.length > 1 && <div className="wx-dots" aria-hidden="true">{list.map((_, i) => <span key={i} className={i === current ? 'on' : ''} />)}</div>}
        {cur && d && <>
          <div className="wx-now">
            <span className="wx-temp">{deg(cur.temp)}</span>
            <WeatherIcon kind={d.kind} day={cur.isDay} size={84} tone="light" />
          </div>
          <span className="wx-label">{d.label}</span>
          {data?.obs && <span className="wx-obs" title={data.obs.raw}><i />נמדד בתחנה {stationName(data.obs.station)} · לפני {Math.max(1, Math.round(data.obs.ageMin + (Date.now() - data.obs.at) / 60000))} דק׳</span>}
          <span className="wx-sub">מרגיש כמו {deg(cur.feels)} · לחות {Math.round(cur.humidity)}% · רוח {Math.round(cur.wind)} קמ״ש</span>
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
                <span className="wx-h-temp">{deg(h.temp)}</span>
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
            const when = data ? rainWindow(data.hourly, x.date, i === 0 ? nowKey : '') : null
            return (
              <div key={x.date} className="row wx-day" aria-label={`${dayName(x.date, i)}: ${k.label}, ${deg(x.min)} עד ${deg(x.max)}${x.pop >= 20 ? `, סיכוי לגשם ${x.pop}%` : ''}${when ? `, ${when.label}` : ''}${x.agree ? `, ${AGREE[x.agree]}` : ''}`}>
                <span className="wx-dname">{dayName(x.date, i)}{x.agree && <i className={`wx-agree ${x.agree}`} title={AGREE[x.agree]} />}</span>
                <WeatherIcon kind={k.kind} />
                <span className="wx-pop-col"><span className="wx-pop">{x.pop >= 20 ? `${x.pop}%` : ''}</span>{when && <span className={`wx-when${/\d/.test(when.short) ? " num" : ""}`} aria-hidden="true">{when.short}</span>}</span>
                <span className="wx-min">{deg(x.min)}</span>
                <div className="wx-bar" aria-hidden="true"><div style={{ insetInlineStart: `${left}%`, width: `${Math.max(width, 6)}%` }} /></div>
                <span className="wx-max">{deg(x.max)}</span>
              </div>
            )
          })}
        </section>
      )}
      {days.some((x) => x.agree) && (
        <p className="wx-agree-note"><i className="wx-agree high" />בטוח<i className="wx-agree mid" />סביר<i className="wx-agree low" />לא ודאי · המעלות הן שקלול של {days[0].models ?? 5} מודלי מזג אוויר מובילים</p>
      )}

      <section className="card wx-map-card" aria-label="מפת מזג אוויר">
        <button className="wx-map-hero" onClick={() => setMapOpen('rain')}>
          <span className="wx-map-globe" aria-hidden="true"><span /><span /><span /></span>
          <span className="wx-map-text"><strong>מפת מזג אוויר</strong><span>כל העולם · גשם, סופות, עננים, שלג ורוח</span></span>
          <span className="wx-map-go" aria-hidden="true">פתח</span>
        </button>
        <div className="wx-map-chips">
          {MAP_LAYERS.slice(0, 5).map((l) => (
            <button key={l.id} className="wx-map-chip" onClick={() => setMapOpen(l.id)}><span aria-hidden="true">{l.emoji}</span>{l.label}</button>
          ))}
        </div>
      </section>

      {cur && data?.daily[0] && <DetailTiles f={data} />}
      <p className="hint" style={{ textAlign: 'center' }}>נתוני תחזית: Open-Meteo (מודלים של ECMWF, DWD, NOAA ועוד) · מפה: Windy</p>

      {mapOpen && <MapPage center={place} layer={mapOpen} onClose={() => setMapOpen(null)} />}
      {choose && <Sheet title="מיקומים" onClose={() => setChoose(false)} full><PlacePicker onDone={() => setChoose(false)} /></Sheet>}
    </>
  )
}

function PlacePicker({ onDone }: { onDone: () => void }) {
  const { list, current } = usePlaces()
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
    try { addPlace(await getMyLocation()); onDone() }
    catch (e) { setMsg((e as Error).message === 'denied' ? 'אין הרשאת מיקום. אפשר לאשר בהגדרות > פרטיות > שירותי מיקום, או לחפש עיר.' : 'לא הצלחתי למצוא את המיקום. אפשר לחפש עיר.') }
    finally { setBusy(false) }
  }

  return (
    <>
      {list.length > 0 && (
        <section className="section">
          <h3 className="section-label">המיקומים שלי</h3>
          <div className="card grouped">
            {list.map((p, i) => (
              <div key={`${p.lat},${p.lon}`} className="row" style={{ minHeight: 56, padding: '6px 8px 6px 16px' }}>
                <button className="row-main" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} onClick={() => { selectPlace(i); onDone() }}>
                  {p.home ? <span className="home-dot"><IconHome size={16} /></span> : p.mine && <IconPin2 size={18} style={{ color: 'var(--accent)' }} />}
                  <span className="row-title" style={{ fontWeight: i === current ? 800 : 600 }}>{p.name}</span>
                  {p.home && <span className="pill home">ראשי</span>}
                  {i === current && <span className="pill accent">מוצג</span>}
                </button>
                {!p.home && <button className="soft-round" aria-label={`קבע את ${p.name} כבית`} onClick={() => setHome(i)}><IconHome size={18} /></button>}
                <button className="soft-round danger" aria-label={`הסר ${p.name}`} onClick={() => removePlace(i)}><IconClose size={18} /></button>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <strong style={{ fontSize: 18 }}>{list.length ? 'הוסף מיקום' : 'מאיפה להציג תחזית?'}</strong>
        <button className="btn primary" onClick={mine} disabled={busy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <IconPin2 size={20} />{busy ? 'מאתר…' : list.some((x) => x.mine) ? 'עדכן את המיקום שלי' : 'השתמש במיקום שלי'}
        </button>
      </div>
      <div className="search"><IconSearch size={20} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="או חפש עיר, למשל חיפה" aria-label="חיפוש עיר" /></div>
      {msg && <p className="hint" role="status">{msg}</p>}
      {results.length > 0 && (
        <div className="card list">
          {results.map((r) => (
            <button key={`${r.lat},${r.lon}`} className="row" style={{ width: '100%', border: 'none', borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'start', fontSize: 17, color: 'var(--ink)' }}
              onClick={() => { addPlace(r); onDone() }}>
              <span style={{ flex: 1 }}>{r.name}</span>{list.some((x) => samePlace(x, r)) ? <span className="row-sub">שמור</span> : <IconPlus size={20} style={{ color: 'var(--accent)' }} />}</button>
          ))}
        </div>
      )}
    </>
  )
}

const stationName = (s: string) => s.split(',')[0].split('/')[0].trim()
const AGREE = { high: 'המודלים מסכימים: תחזית בטוחה', mid: 'הסכמה חלקית בין המודלים', low: 'המודלים חלוקים: תחזית לא ודאית' } as const
const uvLabel = (u: number) => u < 3 ? 'נמוך' : u < 6 ? 'בינוני' : u < 8 ? 'גבוה' : u < 11 ? 'גבוה מאוד' : 'קיצוני'
const dirName = (deg: number) => ['צפון', 'צפון־מזרח', 'מזרח', 'דרום־מזרח', 'דרום', 'דרום־מערב', 'מערב', 'צפון־מערב'][Math.round(deg / 45) % 8]
function DetailTiles({ f }: { f: import('../weather').Forecast }) {
  const c = f.current, d0 = f.daily[0]
  const toMin = (iso: string) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16)
  const nowMin = (() => { const k = localHourKey(new Date(), f.tz); return +k.slice(11, 13) * 60 + new Date().getMinutes() })()
  const rise = toMin(d0.sunrise), set = toMin(d0.sunset)
  const sunPos = clamp01((nowMin - rise) / Math.max(1, set - rise))
  const uv = c.uv ?? d0.uv ?? 0
  return (
    <div className="wx-tiles">
      <div className="card wx-tile">
        <span className="wx-tile-h">מדד UV</span>
        <strong>{Math.round(uv)}</strong><span className="wx-tile-sub">{uvLabel(uv)}</span>
        <div className="wx-uv"><i style={{ insetInlineStart: `${clamp01(uv / 11) * 100}%` }} /></div>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">רוח</span>
        <div className="wx-wind">
          <div className="wx-compass"><span className="n">צ</span>
            <svg viewBox="0 0 40 40" style={{ transform: `rotate(${(c.windDir ?? 0) + 180}deg)` }} aria-hidden="true"><path d="M20 4l6 14h-4.5v18h-3V18H14z" fill="currentColor" /></svg>
          </div>
          <div><strong>{Math.round(c.wind)}</strong><span className="wx-tile-sub">קמ״ש</span></div>
        </div>
        <span className="wx-tile-sub">{c.windDir !== undefined ? `מ${dirName(c.windDir)}` : ''}{c.gusts ? ` · משבים ${Math.round(c.gusts)}` : ''}</span>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">זריחה ושקיעה</span>
        <svg className="wx-sunarc" viewBox="0 0 100 46" aria-hidden="true">
          <path d="M6 42 Q50 -14 94 42" fill="none" stroke="var(--line-2)" strokeWidth="2.5" strokeDasharray="3 4" />
          <circle cx={6 + 88 * sunPos} cy={42 - 112 * sunPos * (1 - sunPos)} r="5" fill="#F2B233" />
        </svg>
        <div className="wx-sunrow"><span>↑ {d0.sunrise.slice(11, 16)}</span><span>↓ {d0.sunset.slice(11, 16)}</span></div>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">לחות</span>
        <strong>{Math.round(c.humidity)}%</strong>
        <span className="wx-tile-sub">{c.dew !== undefined ? `נקודת הטל ${deg(c.dew)}` : ''}</span>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">ראות</span>
        <strong>{c.visibility !== undefined ? `${Math.round(c.visibility / 1000)} ק״מ` : '–'}</strong>
        <span className="wx-tile-sub">{c.visibility === undefined ? '' : c.visibility >= 10000 ? 'ראות מצוינת' : c.visibility >= 4000 ? 'ראות טובה' : 'ראות מוגבלת'}</span>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">משקעים היום</span>
        <strong>{d0.rain !== undefined ? `${d0.rain.toFixed(d0.rain < 10 ? 1 : 0)} מ״מ` : '–'}</strong>
        <span className="wx-tile-sub">סיכוי {d0.pop}% · עננים {c.clouds ?? 0}%</span>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">מרגיש כמו</span>
        <strong>{deg(c.feels)}</strong>
        <span className="wx-tile-sub">{Math.abs(c.feels - c.temp) < 1.5 ? 'כמו הטמפרטורה האמיתית' : c.feels < c.temp ? 'קר יותר בגלל הרוח' : 'חם יותר בגלל הלחות'}</span>
      </div>
      <div className="card wx-tile">
        <span className="wx-tile-h">לחץ אוויר</span>
        <strong>{c.pressure !== undefined ? Math.round(c.pressure) : '–'}</strong>
        <span className="wx-tile-sub">הקטופסקל{c.pressure !== undefined ? (c.pressure < 1005 ? ' · נמוך' : c.pressure > 1022 ? ' · גבוה' : ' · רגיל') : ''}</span>
      </div>
    </div>
  )
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

const hh = (h: number) => `${String(h % 24).padStart(2, '0')}:00`
const PART = (h: number) => h < 6 ? 'בלילה' : h < 12 ? 'בבוקר' : h < 17 ? 'בצהריים' : h < 21 ? 'בערב' : 'בלילה'
/** When in the day the rain is expected: the hours where the chance is near the day's peak, merged into windows. */
function rainWindow(hourly: { time: string; pop: number; code: number }[], date: string, fromKey: string) {
  const hrs = hourly.filter((h) => h.time.startsWith(date) && (!fromKey || h.time >= fromKey))
  if (!hrs.length) return null
  const peak = Math.max(...hrs.map((h) => h.pop))
  if (peak < 30) return null
  const thr = Math.max(30, peak * 0.7)
  const runs: [number, number][] = []
  for (const h of hrs) {
    const hour = +h.time.slice(11, 13)
    if (h.pop < thr) continue
    const last = runs[runs.length - 1]
    if (last && hour - last[1] <= 2) last[1] = hour; else runs.push([hour, hour])
  }
  if (!runs.length) return null
  const total = runs.reduce((n, [a, b]) => n + b - a + 1, 0)
  const PS = (h: number) => h < 6 ? 'לילה' : h < 12 ? 'בוקר' : h < 17 ? 'צהריים' : h < 21 ? 'ערב' : 'לילה'
  const short = total >= 18 ? 'כל היום' : runs.length === 1 ? `${runs[0][0]}–${(runs[0][1] + 1) % 24}` : [...new Set(runs.map(([a]) => PS(a)))].join('·')
  let label: string
  if (total >= 18) label = 'גשם לאורך רוב היום'
  else if (runs.length === 1) label = `גשם בעיקר ${hh(runs[0][0])}–${hh(runs[0][1] + 1)}`
  else if (runs.length === 2) label = `גשם ${hh(runs[0][0])}–${hh(runs[0][1] + 1)} ו־${hh(runs[1][0])}–${hh(runs[1][1] + 1)}`
  else label = `גשם ${[...new Set(runs.map(([a]) => PART(a)))].join(' ו')}`
  return { label, short }
}

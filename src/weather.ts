// Forecast from Open-Meteo (free, no key). Place = device location or a chosen city.
import { useEffect, useState, useSyncExternalStore } from 'react'

export interface Place { name: string; lat: number; lon: number; mine?: boolean; home?: boolean }
export interface Forecast {
  fetchedAt: number; tz: string
  current: { temp: number; feels: number; humidity: number; wind: number; code: number; isDay: boolean; windDir?: number; gusts?: number; uv?: number; pressure?: number; visibility?: number; clouds?: number; dew?: number }
  hourly: { time: string; temp: number; code: number; pop: number; isDay: boolean }[]
  obs?: Obs
  daily: { date: string; code: number; max: number; min: number; pop: number; sunrise: string; sunset: string; uv?: number; rain?: number; models?: number; spread?: number; agree?: 'high' | 'mid' | 'low' }[]
}

const PLACES_KEY = 'manotes:weather-places'
const OLD_PLACE_KEY = 'manotes:weather-place'
const CACHE_KEY = 'manotes:weather-cache2'

interface PlacesState { list: Place[]; current: number }
let places: PlacesState = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(PLACES_KEY) ?? 'null') as PlacesState | null
    if (saved?.list) return saved
    const old = JSON.parse(localStorage.getItem(OLD_PLACE_KEY) ?? 'null') as Place | null
    return { list: old ? [old] : [], current: 0 }
  } catch { return { list: [], current: 0 } }
})()
// One-time: Eyal's preset places. Home = Petah Tikva (Em HaMoshavot area, approximate), always first.
const PRESET_FLAG = 'manotes:weather-places-v2'
const PRESETS: Place[] = [
  { name: 'פתח תקווה, אם המושבות', lat: 32.1, lon: 34.9, home: true },
  { name: 'טוקיו, יפן', lat: 35.6895, lon: 139.6917 },
  { name: 'ניו יורק, ארה״ב', lat: 40.7128, lon: -74.006 },
  { name: 'יער האמזונס, ברזיל', lat: -3.1, lon: -60.02 },
]
try {
  if (!localStorage.getItem(PRESET_FLAG)) {
    const rest = places.list.filter((x) => !PRESETS.some((p) => samePlaceKey(x) === samePlaceKey(p))).map((x) => ({ ...x, home: false }))
    places = { list: [...PRESETS, ...rest], current: 0 }
    localStorage.setItem(PLACES_KEY, JSON.stringify(places))
    localStorage.setItem(PRESET_FLAG, '1')
  }
} catch { /* storage unavailable */ }
// Names Eyal knows a place by (reverse geocoding gives the commune, e.g. La Léchère for Val Thorens)
const VAL_THORENS = { name: 'ואל טורנס, צרפת', lat: 45.2981, lon: 6.5803 }
function isLechere(name: string) { return /l[ée]ch[èe]re|לה ?לשר|לשר/i.test(name) }
export function friendlyName(name: string) { return isLechere(name) ? VAL_THORENS.name : name }
if (places.list.some((x) => isLechere(x.name))) {
  places = { ...places, list: places.list.map((x) => isLechere(x.name) ? { ...x, ...VAL_THORENS } : x) }
  try { localStorage.setItem(PLACES_KEY, JSON.stringify(places)) } catch { /* ignore */ }
}
// Every launch opens on home
{ const h = places.list.findIndex((x) => x.home); if (h >= 0) places = { ...places, current: h } }
function samePlaceKey(p: Place) { return `${p.lat.toFixed(2)},${p.lon.toFixed(2)}` }
const subs = new Set<() => void>()
function setPlaces(next: PlacesState) {
  places = { list: next.list, current: Math.max(0, Math.min(next.current, next.list.length - 1)) }
  localStorage.setItem(PLACES_KEY, JSON.stringify(places))
  subs.forEach((f) => f())
}
export const usePlaces = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => places)
export const samePlace = (a: Place, b: Place) => keyOf(a) === keyOf(b)
/** Add (or jump to, if already saved) a place and show it. "My location" replaces the previous one. */
export function addPlace(p: Place) {
  const list = places.list.filter((x) => !(p.mine && x.mine))
  const i = list.findIndex((x) => samePlace(x, p))
  if (i >= 0) { setPlaces({ list, current: i }); return }
  const at = p.mine ? (list[0]?.home ? 1 : 0) : list.length
  const next = [...list.slice(0, at), p, ...list.slice(at)]
  setPlaces({ list: next, current: at })
}
export function removePlace(i: number) {
  const list = places.list.filter((_, j) => j !== i)
  setPlaces({ list, current: places.current > i ? places.current - 1 : places.current })
}
/** Make a place home: it moves to the front and gets the home badge. */
export function setHome(i: number) {
  const p = places.list[i]; if (!p) return
  const shown = places.list[places.current]
  const list = [{ ...p, home: true }, ...places.list.filter((_, j) => j !== i).map((x) => ({ ...x, home: false }))]
  setPlaces({ list, current: Math.max(0, list.findIndex((x) => samePlace(x, shown))) })
}
export function selectPlace(i: number) { if (i >= 0 && i < places.list.length) setPlaces({ ...places, current: i }) }

type Cache = Record<string, Forecast>
function readCache(): Cache { try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') } catch { return {} } }
export function cached(p: Place): Forecast | null { return readCache()[keyOf(p)] ?? null }
const keyOf = (p: Place) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`

export async function fetchForecast(p: Place): Promise<Forecast> {
  const u = new URL('https://api.open-meteo.com/v1/forecast')
  u.search = new URLSearchParams({
    latitude: String(p.lat), longitude: String(p.lon), timezone: 'auto', forecast_days: '8', wind_speed_unit: 'kmh',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day,uv_index,pressure_msl,visibility,cloud_cover,dew_point_2m',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max,precipitation_sum'
  }).toString()
  const [r, ens, obs] = await Promise.all([fetch(u), fetchModels(p).catch(() => null), fetchObs(p).catch(() => null)])
  if (!r.ok) throw new Error(`weather ${r.status}`)
  const j = await r.json()
  const c = j.current
  const f: Forecast = {
    fetchedAt: Date.now(), tz: j.timezone,
    current: { temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, code: c.weather_code, isDay: !!c.is_day, windDir: c.wind_direction_10m, gusts: c.wind_gusts_10m, uv: c.uv_index, pressure: c.pressure_msl, visibility: c.visibility, clouds: c.cloud_cover, dew: c.dew_point_2m },
    hourly: j.hourly.time.map((t: string, i: number) => ({ time: t, temp: j.hourly.temperature_2m[i], code: j.hourly.weather_code[i], pop: j.hourly.precipitation_probability?.[i] ?? 0, isDay: !!j.hourly.is_day[i] })),
    daily: j.daily.time.map((d: string, i: number) => ({ date: d, code: j.daily.weather_code[i], max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i], pop: j.daily.precipitation_probability_max?.[i] ?? 0, sunrise: j.daily.sunrise[i], sunset: j.daily.sunset[i], uv: j.daily.uv_index_max?.[i], rain: j.daily.precipitation_sum?.[i] }))
  }
  if (ens) blend(f, ens)
  if (obs) applyObs(f, obs)
  const store = readCache()
  const keep = new Set(places.list.map(keyOf))
  for (const k of Object.keys(store)) if (!keep.has(k)) delete store[k]
  store[keyOf(p)] = f
  localStorage.setItem(CACHE_KEY, JSON.stringify(store))
  return f
}

/** Forecast for the saved place; shows the cached one right away and refreshes if older than 20 minutes. */
export function useForecast(p: Place | null) {
  const [data, setData] = useState<Forecast | null>(() => (p ? cached(p) : null))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!p) return
    const c = cached(p)
    setData(c); setError(null)
    if (nonce === 0 && c && c.current.uv !== undefined && Date.now() - c.fetchedAt < 20 * 60_000) return
    let alive = true
    setLoading(true)
    fetchForecast(p).then((f) => { if (alive) setData(f) })
      .catch(() => { if (alive) setError(navigator.onLine ? 'לא הצלחתי לטעון תחזית. נסה שוב.' : 'אין חיבור לאינטרנט. מוצגת התחזית האחרונה ששמורה.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [p?.lat, p?.lon, nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, refresh: () => setNonce((n) => n + 1) }
}

export async function searchCities(q: string): Promise<Place[]> {
  const u = new URL('https://geocoding-api.open-meteo.com/v1/search')
  u.search = new URLSearchParams({ name: q, count: '8', language: 'he', format: 'json' }).toString()
  const r = await fetch(u)
  if (!r.ok) throw new Error('geo')
  const j = await r.json()
  return (j.results ?? []).map((x: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }) => ({
    name: [x.name, x.admin1 && x.admin1 !== x.name ? x.admin1 : null, x.country].filter(Boolean).join(', '),
    lat: x.latitude, lon: x.longitude
  }))
}

async function placeName(lat: number, lon: number): Promise<string> {
  try {
    const u = new URL('https://api.bigdatacloud.net/data/reverse-geocode-client')
    u.search = new URLSearchParams({ latitude: String(lat), longitude: String(lon), localityLanguage: 'he' }).toString()
    const j = await (await fetch(u)).json()
    return friendlyName(j.city || j.locality || j.principalSubdivision || 'המיקום שלי')
  } catch { return 'המיקום שלי' }
}

export function getMyLocation(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'))
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = +pos.coords.latitude.toFixed(3), lon = +pos.coords.longitude.toFixed(3)
      resolve({ name: await placeName(lat, lon), lat, lon, mine: true })
    }, (e) => reject(new Error(e.code === 1 ? 'denied' : 'failed')), { enableHighAccuracy: false, timeout: 15_000, maximumAge: 30 * 60_000 })
  })
}

// WMO weather codes → Hebrew label + icon kind
export type Kind = 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'
export function describe(code: number): { label: string; kind: Kind } {
  if (code === 0) return { label: 'בהיר', kind: 'sun' }
  if (code === 1) return { label: 'בהיר ברובו', kind: 'sun' }
  if (code === 2) return { label: 'מעונן חלקית', kind: 'partly' }
  if (code === 3) return { label: 'מעונן', kind: 'cloud' }
  if (code === 45 || code === 48) return { label: 'ערפל', kind: 'fog' }
  if (code >= 51 && code <= 57) return { label: 'טפטוף', kind: 'drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: code >= 80 ? 'ממטרים' : code >= 65 ? 'גשם חזק' : 'גשם', kind: 'rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'שלג', kind: 'snow' }
  if (code >= 95) return { label: 'סופת רעמים', kind: 'storm' }
  return { label: '—', kind: 'cloud' }
}

/** One-line advice like the mockup: "גשם צפוי אחרי חצות. כדאי מטריה מחר בבוקר." */
export function advice(f: Forecast, now = new Date()): string | null {
  const nowKey = localHourKey(now, f.tz)
  const next = f.hourly.filter((h) => h.time >= nowKey).slice(0, 18)
  const rainy = next.find((h) => h.pop >= 50 || ['rain', 'storm', 'drizzle'].includes(describe(h.code).kind) && h.pop >= 30)
  if (rainy) {
    const hour = Number(rainy.time.slice(11, 13))
    const today = rainy.time.slice(0, 10) === nowKey.slice(0, 10)
    const when = rainy.time === next[0]?.time ? 'עכשיו' : `${today ? 'היום' : 'מחר'} בסביבות ${String(hour).padStart(2, '0')}:00`
    return `גשם צפוי ${when} (${rainy.pop}%). כדאי מטריה.`
  }
  const t = f.daily[1]
  if (t && f.daily[0] && t.max - f.daily[0].max >= 5) return `מחר יהיה חם יותר, עד ${deg(t.max)}.`
  if (t && f.daily[0] && f.daily[0].max - t.max >= 5) return `מחר יהיה קר יותר, עד ${deg(t.max)}. כדאי משהו חם.`
  return null
}

export function localHourKey(d: Date, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:00`
}

/** Temperature for display, kept left-to-right so "-5°" never flips to "5°-" in Hebrew text. */
export function deg(n: number): string {
  const v = Math.round(n)
  return `\u2066${v === 0 ? 0 : v < 0 ? `\u2212${-v}` : v}°\u2069`
}

// ---- Multi-model blend ----
// Several leading global/regional models (ECMWF, DWD ICON, NOAA GFS, Météo-France, UK Met Office) are fetched
// side by side. Daily highs/lows shown are the median of all models (a model consensus is, on average, more
// accurate than any single model), and the spread between them tells how sure the forecast is.
const MODEL_SETS = [
  ['best_match', 'ecmwf_ifs025', 'icon_seamless', 'gfs_seamless', 'meteofrance_seamless', 'ukmo_seamless'],
  ['best_match', 'ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'],
]
type Models = { time: string[]; max: number[][]; min: number[][]; rain: number[][] }
async function fetchModels(p: Place): Promise<Models | null> {
  for (const set of MODEL_SETS) {
    const u = new URL('https://api.open-meteo.com/v1/forecast')
    u.search = new URLSearchParams({ latitude: String(p.lat), longitude: String(p.lon), timezone: 'auto', forecast_days: '8',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum', models: set.join(',') }).toString()
    const r = await fetch(u)
    if (!r.ok) continue
    const d = (await r.json()).daily as Record<string, (number | null)[]> & { time: string[] }
    const pick = (v: string) => Object.keys(d).filter((k) => k.startsWith(`${v}_`) || k === v).map((k) => d[k] as (number | null)[])
    const cols = (v: string) => d.time.map((_, i) => pick(v).map((a) => a[i]).filter((x): x is number => typeof x === 'number'))
    return { time: d.time, max: cols('temperature_2m_max'), min: cols('temperature_2m_min'), rain: cols('precipitation_sum') }
  }
  return null
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
function blend(f: Forecast, m: Models) {
  for (const day of f.daily) {
    const i = m.time.indexOf(day.date)
    if (i < 0) continue
    const mx = m.max[i], mn = m.min[i], rn = m.rain[i]
    if (mx.length < 3 || mn.length < 3) continue
    day.max = median(mx); day.min = median(mn); day.models = mx.length
    const spread = Math.max(...mx) - Math.min(...mx)
    const wet = rn.filter((x) => x >= 1).length / Math.max(1, rn.length)
    // models split on rain = less certain, too
    const rainSplit = wet > 0.2 && wet < 0.8
    day.spread = spread
    day.agree = spread <= 2.5 && !rainSplit ? 'high' : spread <= 5 ? 'mid' : 'low'
    // rain chance: average of the ensemble probability and the share of models that bring ≥1 mm
    day.pop = Math.round((day.pop + wet * 100) / 2)
  }
}

// ---- Real observations ----
// The latest report from the nearest airport weather station (METAR, within 60 km, usually every 30-60 min),
// fetched through our server. When there is one, "now" shows what is actually being measured, not the model.
export interface Obs { station: string; icao: string; distKm: number; ageMin: number; temp: number | null; wx: string; clouds: { cover: string }[]; raw: string; at: number }
const SUPA = import.meta.env.VITE_SUPABASE_URL as string | undefined
async function fetchObs(p: Place): Promise<Obs | null> {
  if (!SUPA) return null
  const r = await fetch(`${SUPA}/functions/v1/observations?lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`)
  if (!r.ok) return null
  const j = await r.json()
  return j.obs ? { ...j.obs, at: Date.now() } : null
}
/** WMO-style weather code from a METAR present-weather string and cloud layers. */
export function metarCode(wx: string, clouds: { cover: string }[]): number | null {
  const w = ` ${wx} `
  if (/TS/.test(w)) return 95
  if (/SN|SG|PL/.test(w)) return /\+/.test(w) ? 75 : /-/.test(w) ? 71 : 73
  if (/SHRA/.test(w)) return /\+SHRA/.test(w) ? 82 : 80
  if (/RA/.test(w)) return /\+RA/.test(w) ? 65 : /-RA/.test(w) ? 61 : 63
  if (/DZ/.test(w)) return 51
  if (/FG/.test(w)) return 45
  const covers = clouds.map((c) => c.cover)
  if (covers.includes('OVC') || covers.includes('VV')) return 3
  if (covers.includes('BKN')) return 2
  if (covers.includes('SCT') || covers.includes('FEW')) return 1
  if (covers.some((c) => ['CLR', 'SKC', 'NSC', 'NCD', 'CAVOK'].includes(c)) || covers.length === 0) return wx ? null : 0
  return null
}
function applyObs(f: Forecast, o: Obs) {
  if (o.ageMin > 90) return
  f.obs = o
  if (typeof o.temp === 'number') f.current.temp = o.temp
  const code = metarCode(o.wx, o.clouds)
  // trust the station for rain/snow/storm/fog; for plain clouds keep the model if it already says it is wet
  if (code !== null && (code >= 45 || f.current.code < 45)) f.current.code = code
}

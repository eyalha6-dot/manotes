// Worldwide weather map data: a forecast grid (Open-Meteo, many points in one call) for whatever
// area the map shows, plus RainViewer radar frames (observed rain/snow, last 2 hours).

export interface Grid {
  south: number; north: number; west: number; east: number
  rows: number; cols: number
  times: number[] // unix seconds, hourly
  // [time][row*cols+col]; row 0 = north
  cloud: Float32Array[]; precip: Float32Array[]; snow: Float32Array[]; code: Uint8Array[]
  ws: Float32Array[]; wd: Float32Array[]
}

export const ROWS = 11, COLS = 9

const cache = new Map<string, { at: number; grid: Grid }>()

/** Fetches the hourly grid for a box (24 hours from now). Points are laid out evenly in lat/lon. */
export async function fetchGrid(b: { south: number; north: number; west: number; east: number }, signal?: AbortSignal): Promise<Grid> {
  const south = Math.max(-78, b.south), north = Math.min(78, b.north)
  let west = b.west, east = b.east
  if (east - west > 360) { west = -180; east = 180 }
  const key = [south, north, west, east].map((x) => x.toFixed(2)).join(',')
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.grid
  const lats: string[] = [], lons: string[] = []
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const lat = north - (r / (ROWS - 1)) * (north - south)
    let lon = west + (c / (COLS - 1)) * (east - west)
    lon = ((lon + 540) % 360) - 180
    lats.push(lat.toFixed(3)); lons.push(lon.toFixed(3))
  }
  const u = new URL('https://api.open-meteo.com/v1/forecast')
  u.search = new URLSearchParams({
    latitude: lats.join(','), longitude: lons.join(','), timeformat: 'unixtime', timezone: 'GMT',
    hourly: 'cloud_cover,precipitation,snowfall,weather_code,wind_speed_10m,wind_direction_10m',
    forecast_hours: '24', wind_speed_unit: 'kmh'
  }).toString()
  const r = await fetch(u, { signal })
  if (!r.ok) throw new Error(`grid ${r.status}`)
  let j = await r.json()
  if (!Array.isArray(j)) j = [j]
  const n = ROWS * COLS
  const times: number[] = j[0].hourly.time
  const mk = <T extends Float32Array | Uint8Array>(C: new (n: number) => T) => times.map(() => new C(n))
  const g: Grid = { south, north, west, east, rows: ROWS, cols: COLS, times,
    cloud: mk(Float32Array), precip: mk(Float32Array), snow: mk(Float32Array), code: mk(Uint8Array), ws: mk(Float32Array), wd: mk(Float32Array) }
  j.forEach((p: { hourly: Record<string, (number | null)[]> }, i: number) => {
    const h = p.hourly
    for (let t = 0; t < times.length; t++) {
      g.cloud[t][i] = h.cloud_cover[t] ?? 0
      g.precip[t][i] = h.precipitation[t] ?? 0
      g.snow[t][i] = h.snowfall[t] ?? 0
      g.code[t][i] = h.weather_code[t] ?? 0
      g.ws[t][i] = h.wind_speed_10m[t] ?? 0
      g.wd[t][i] = h.wind_direction_10m[t] ?? 0
    }
  })
  cache.set(key, { at: Date.now(), grid: g })
  return g
}

/** Bilinear sample of a grid field at lat/lon (null outside the grid). */
export function sample(g: Grid, f: ArrayLike<number>, lat: number, lon: number): number | null {
  const fy = (g.north - lat) / (g.north - g.south) * (g.rows - 1)
  let dl = lon - g.west
  if (g.east - g.west >= 359) dl = ((dl % 360) + 360) % 360
  const fx = dl / (g.east - g.west) * (g.cols - 1)
  if (fy < 0 || fx < 0 || fy > g.rows - 1 || fx > g.cols - 1) return null
  const r0 = Math.floor(fy), c0 = Math.floor(fx), r1 = Math.min(r0 + 1, g.rows - 1), c1 = Math.min(c0 + 1, g.cols - 1)
  const ty = fy - r0, tx = fx - c0
  const v = (r: number, c: number) => f[r * g.cols + c]
  return (v(r0, c0) * (1 - tx) + v(r0, c1) * tx) * (1 - ty) + (v(r1, c0) * (1 - tx) + v(r1, c1) * tx) * ty
}

/** Wind as u (east) / v (north) components, km/h, sampled bilinearly. */
export function windAt(g: Grid, t: number, lat: number, lon: number): [number, number] | null {
  // sample components, not angles, so directions blend correctly
  const n = g.rows * g.cols
  const key = `${t}`
  let uv = uvCache.get(g)?.get(key)
  if (!uv) {
    const u = new Float32Array(n), v = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const s = g.ws[t][i], d = g.wd[t][i] * Math.PI / 180
      u[i] = -s * Math.sin(d); v[i] = -s * Math.cos(d)
    }
    uv = { u, v }
    if (!uvCache.has(g)) uvCache.set(g, new Map())
    uvCache.get(g)!.set(key, uv)
  }
  const a = sample(g, uv.u, lat, lon), b = sample(g, uv.v, lat, lon)
  return a === null || b === null ? null : [a, b]
}
const uvCache = new WeakMap<Grid, Map<string, { u: Float32Array; v: Float32Array }>>()

export interface RadarFrames { host: string; frames: { time: number; path: string }[] }
let radarCache: { at: number; data: RadarFrames } | null = null
export async function fetchRadar(): Promise<RadarFrames> {
  if (radarCache && Date.now() - radarCache.at < 5 * 60_000) return radarCache.data
  const r = await fetch('https://api.rainviewer.com/public/weather-maps.json')
  if (!r.ok) throw new Error('radar')
  const j = await r.json()
  const data = { host: j.host as string, frames: (j.radar?.past ?? []) as { time: number; path: string }[] }
  radarCache = { at: Date.now(), data }
  return data
}

export const isStorm = (code: number) => code >= 95
export const isSnowCode = (code: number) => (code >= 71 && code <= 77) || code === 85 || code === 86

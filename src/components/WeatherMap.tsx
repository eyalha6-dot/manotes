import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { fetchGrid, fetchRadar, isSnowCode, isStorm, sample, windAt, type Grid, type RadarFrames } from '../wxmap'
import { IconPause, IconPlay, IconPin2 } from './Icons'

export type MapLayer = 'precip' | 'wind' | 'radar'
type Center = { lat: number; lon: number; name: string }

const dark = () => {
  const t = document.documentElement.dataset.theme
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
}
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
function ramp(stops: [number, string][], v: number): number[] {
  if (v <= stops[0][0]) return hex(stops[0][1])
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], t = (v - a) / (b - a)
    const x = hex(ca), y = hex(cb)
    return x.map((c, k) => c + (y[k] - c) * t)
  }
  return hex(stops[stops.length - 1][1])
}
export const RAIN: [number, string][] = [[0.1, '#8FC8FF'], [1, '#3D82FF'], [4, '#2338C8'], [10, '#8A2BE2'], [25, '#E0309A']]
export const WIND: [number, string][] = [[0, '#2E6FC4'], [12, '#24A7A0'], [25, '#8CC63F'], [40, '#F2B233'], [60, '#E5533D'], [85, '#B5179E']]
const RADAR_LEGEND = ['#88DDEE', '#0099CC', '#005588', '#FFEE00', '#FF8800', '#FF2200', '#C10000']

/** Soft value-noise texture, so clouds look like clouds rather than blurry squares. */
let noiseCanvas: HTMLCanvasElement | null = null
function noise(): HTMLCanvasElement {
  if (noiseCanvas) return noiseCanvas
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S
  const ctx = c.getContext('2d')!
  for (const [n, a] of [[8, .5], [16, .3], [32, .2], [64, .12]] as const) {
    const s = document.createElement('canvas'); s.width = s.height = n
    const sc = s.getContext('2d')!, img = sc.createImageData(n, n)
    for (let i = 0; i < n * n; i++) { const v = Math.random() * 255; img.data.set([v, v, v, 255], i * 4) }
    sc.putImageData(img, 0, 0)
    ctx.globalAlpha = a; ctx.imageSmoothingEnabled = true; ctx.drawImage(s, 0, 0, S, S)
  }
  noiseCanvas = c
  return c
}

/** Paints one hour of the forecast grid into a canvas positioned over the map. */
function paintField(cv: HTMLCanvasElement, map: L.Map, g: Grid, t: number, layer: MapLayer) {
  const size = map.getSize()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  if (cv.width !== size.x * dpr || cv.height !== size.y * dpr) { cv.width = size.x * dpr; cv.height = size.y * dpr }
  const ctx = cv.getContext('2d')!
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height)
  if (layer === 'radar' || t < 0 || t >= g.times.length) return
  const n = g.rows * g.cols, small = document.createElement('canvas')
  small.width = g.cols; small.height = g.rows
  const sc = small.getContext('2d')!, img = sc.createImageData(g.cols, g.rows)
  const isDark = dark()
  const cloudC = isDark ? [236, 239, 246] : [92, 102, 122]
  const snowC = isDark ? [246, 236, 255] : [150, 104, 230]
  for (let i = 0; i < n; i++) {
    let rgb: number[], a: number
    if (layer === 'wind') {
      const s = g.ws[t][i]; rgb = ramp(WIND, s); a = .5
    } else {
      const p = g.precip[t][i], sn = g.snow[t][i], cc = g.cloud[t][i]
      if (p >= 0.08 && (sn > 0.02 || isSnowCode(g.code[t][i]))) { rgb = snowC; a = .62 + clamp(sn / 3) * .3 }
      else if (p >= 0.08) { rgb = ramp(RAIN, p); a = .55 + clamp(Math.log10(p / .08) / 2.2) * .35 }
      else { rgb = cloudC; a = clamp((cc - 12) / 88) * (isDark ? .62 : .5) }
    }
    img.data.set([rgb[0], rgb[1], rgb[2], Math.round(a * 255)], i * 4)
  }
  sc.putImageData(img, 0, 0)
  // two-step upscale = smooth gradients
  const mid = document.createElement('canvas'); mid.width = g.cols * 8; mid.height = g.rows * 8
  const mc = mid.getContext('2d')!; mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = 'high'
  mc.drawImage(small, 0, 0, mid.width, mid.height)
  const nw = map.latLngToContainerPoint([g.north, g.west]), se = map.latLngToContainerPoint([g.south, g.east])
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(mid, nw.x, nw.y, se.x - nw.x, se.y - nw.y)
  if (layer === 'precip') {
    // cloud texture anchored to the map, so it moves with it
    const pat = ctx.createPattern(noise(), 'repeat')!
    const o = map.latLngToContainerPoint([0, 0])
    pat.setTransform(new DOMMatrix().translate(o.x % 256, o.y % 256))
    ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = .42
    ctx.fillStyle = pat; ctx.fillRect(0, 0, size.x, size.y)
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
  }
}

function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, a: number) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 24, s / 24); ctx.globalAlpha = a
  ctx.beginPath(); ctx.moveTo(13, 1); ctx.lineTo(4, 14); ctx.lineTo(11, 14); ctx.lineTo(9, 23); ctx.lineTo(20, 9); ctx.lineTo(13, 9); ctx.closePath()
  ctx.shadowColor = 'rgba(255,200,40,.9)'; ctx.shadowBlur = 14
  ctx.fillStyle = '#FFD23F'; ctx.fill(); ctx.shadowBlur = 0
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(40,30,0,.65)'; ctx.stroke()
  ctx.restore()
}

const hourLabel = (unix: number, i: number, first: number) => {
  if (i === first) return 'עכשיו'
  const d = new Date(unix * 1000)
  return `${String(d.getHours()).padStart(2, '0')}:00`
}

export function WeatherMap({ center, full, onOpen }: { center: Center; full?: boolean; onOpen?: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const mapEl = useRef<HTMLDivElement>(null)
  const fieldA = useRef<HTMLCanvasElement>(null), fieldB = useRef<HTMLCanvasElement>(null)
  const anim = useRef<HTMLCanvasElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const [layer, setLayer] = useState<MapLayer>('precip')
  const [grid, setGrid] = useState<Grid | null>(null)
  const [t, setT] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [radar, setRadar] = useState<RadarFrames | null>(null)
  const [rf, setRf] = useState(0)
  const [probe, setProbe] = useState<{ lat: number; lon: number } | null>(null)
  const [moving, setMoving] = useState(false)
  const front = useRef<'A' | 'B'>('A')
  const state = useRef({ grid, t, layer }); state.current = { grid, t, layer }

  // --- map
  useEffect(() => {
    const el = mapEl.current!
    const map = L.map(el, {
      center: [center.lat, center.lon], zoom: full ? 5.5 : 5, minZoom: 3, maxZoom: 11, zoomSnap: .5,
      zoomControl: false, attributionControl: true, dragging: !!full, touchZoom: !!full, scrollWheelZoom: !!full,
      doubleClickZoom: !!full, boxZoom: false, keyboard: false, worldCopyJump: true, fadeAnimation: true
    })
    const style = dark() ? 'dark' : 'light'
    map.createPane('labels'); map.getPane('labels')!.style.zIndex = '650'; map.getPane('labels')!.style.pointerEvents = 'none'
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/${style}_nolabels/{z}/{x}/{y}{r}.png`, { subdomains: 'abcd', maxZoom: 19, attribution: '© OpenStreetMap © CARTO' }).addTo(map)
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/${style}_only_labels/{z}/{x}/{y}{r}.png`, { subdomains: 'abcd', maxZoom: 19, pane: 'labels' }).addTo(map)
    map.attributionControl?.setPrefix(false)
    L.marker([center.lat, center.lon], { interactive: false, pane: 'labels', icon: L.divIcon({ className: 'wm-home', html: '<span></span>', iconSize: [18, 18] }) }).addTo(map)
    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [center.lat, center.lon, full]) // eslint-disable-line react-hooks/exhaustive-deps

  // --- forecast grid for whatever area is on screen (fetched with a margin; refetched when leaving it or zooming)
  useEffect(() => {
    const map = mapRef.current; if (!map) return
    let ctl: AbortController | null = null, timer = 0, gz = -1
    let have: L.LatLngBounds | null = null
    const load = () => {
      const v = map.getBounds(), z = map.getZoom()
      if (have && have.contains(v) && Math.abs(z - gz) < 1) return
      const pad = v.pad(.35)
      ctl?.abort(); ctl = new AbortController()
      setLoading(true)
      fetchGrid({ south: pad.getSouth(), north: pad.getNorth(), west: pad.getWest(), east: pad.getEast() }, ctl.signal)
        .then((g) => { have = L.latLngBounds([g.south, g.west], [g.north, g.east]); gz = z; setGrid(g); setErr(null)
          setT((cur) => cur >= 0 ? cur : Math.max(0, g.times.findIndex((x) => x * 1000 > Date.now() - 30 * 60_000))) })
        .catch((e) => { if (e?.name !== 'AbortError') setErr(navigator.onLine ? 'לא הצלחתי לטעון את המפה' : 'אין חיבור לאינטרנט') })
        .finally(() => setLoading(false))
    }
    const later = () => { clearTimeout(timer); timer = window.setTimeout(load, 450) }
    load()
    map.on('moveend', later)
    return () => { map.off('moveend', later); clearTimeout(timer); ctl?.abort() }
  }, [center.lat, center.lon, full])

  // --- paint field with a crossfade between hours
  const paint = (instant = false) => {
    const map = mapRef.current, s = state.current
    if (!map || !s.grid) return
    const next = front.current === 'A' ? fieldB.current! : fieldA.current!
    const cur = front.current === 'A' ? fieldA.current! : fieldB.current!
    paintField(next, map, s.grid, s.t, s.layer)
    next.style.transition = instant ? 'none' : ''; cur.style.transition = instant ? 'none' : ''
    next.style.opacity = '1'; cur.style.opacity = '0'
    front.current = front.current === 'A' ? 'B' : 'A'
  }
  useEffect(() => { paint() }, [grid, t, layer]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const map = mapRef.current; if (!map) return
    const start = () => setMoving(true)
    const end = () => { setMoving(false); paint(true) }
    map.on('zoomstart', start); map.on('moveend zoomend resize', end)
    return () => { map.off('zoomstart', start); map.off('moveend zoomend resize', end) }
  }, [full]) // eslint-disable-line react-hooks/exhaustive-deps
  // follow the panning finger: shift the field canvases while dragging
  useEffect(() => {
    const map = mapRef.current; if (!map) return
    let origin: L.Point | null = null
    const s = () => { origin = map.containerPointToLayerPoint([0, 0]) }
    const m = () => {
      if (!origin) return
      const p = map.containerPointToLayerPoint([0, 0]), dx = origin.x - p.x, dy = origin.y - p.y
      for (const c of [fieldA.current, fieldB.current]) if (c) c.style.transform = `translate(${dx}px,${dy}px)`
    }
    const e = () => { origin = null; for (const c of [fieldA.current, fieldB.current]) if (c) c.style.transform = '' }
    map.on('dragstart', s); map.on('drag', m); map.on('moveend', e)
    return () => { map.off('dragstart', s); map.off('drag', m); map.off('moveend', e) }
  }, [full])

  // --- animation canvas: wind particles, or pulsing storm bolts
  useEffect(() => {
    const map = mapRef.current, cv = anim.current; if (!map || !cv) return
    let raf = 0
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    type P = { x: number; y: number; age: number }
    let parts: P[] = []
    const fit = () => {
      const sz = map.getSize()
      cv.width = sz.x * dpr; cv.height = sz.y * dpr
      const count = Math.round(sz.x * sz.y / 1500)
      parts = Array.from({ length: count }, () => ({ x: Math.random() * sz.x, y: Math.random() * sz.y, age: Math.random() * 90 }))
    }
    fit()
    const ctx = cv.getContext('2d')!
    const clear = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height) }
    let busy = false
    const onStart = () => { busy = true; clear() }
    const onEnd = () => { busy = false; fit(); clear() }
    map.on('movestart zoomstart', onStart); map.on('moveend zoomend resize', onEnd)
    const ink = dark() ? 'rgba(255,255,255,.85)' : 'rgba(20,22,30,.7)'
    const tick = (ms: number) => {
      raf = requestAnimationFrame(tick)
      const { grid: g, t: hour, layer: ly } = state.current
      if (busy || !g || hour < 0) return
      const sz = map.getSize()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (ly === 'wind') {
        ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = 'rgba(0,0,0,.9)'; ctx.fillRect(0, 0, sz.x, sz.y)
        ctx.globalCompositeOperation = 'source-over'
        ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.lineCap = 'round'
        ctx.beginPath()
        for (const p of parts) {
          const ll = map.containerPointToLatLng([p.x, p.y])
          const w = windAt(g, hour, ll.lat, ll.lng)
          if (!w || p.age++ > 100) { p.x = Math.random() * sz.x; p.y = Math.random() * sz.y; p.age = 0; continue }
          const k = .045 * Math.pow(2, (map.getZoom() - 5) * .25)
          const nx = p.x + w[0] * k, ny = p.y - w[1] * k
          ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny)
          p.x = nx; p.y = ny
          if (nx < 0 || ny < 0 || nx > sz.x || ny > sz.y) { p.x = Math.random() * sz.x; p.y = Math.random() * sz.y; p.age = 0 }
        }
        ctx.stroke()
      } else {
        ctx.clearRect(0, 0, sz.x, sz.y)
        if (ly !== 'precip') return
        const pulse = .75 + .25 * Math.sin(ms / 260)
        for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
          if (!isStorm(g.code[hour][r * g.cols + c])) continue
          const lat = g.north - r / (g.rows - 1) * (g.north - g.south), lon = g.west + c / (g.cols - 1) * (g.east - g.west)
          const pt = map.latLngToContainerPoint([lat, lon])
          if (pt.x < -20 || pt.y < -20 || pt.x > sz.x + 20 || pt.y > sz.y + 20) continue
          bolt(ctx, pt.x - 11, pt.y - 12, 22 + pulse * 3, pulse)
        }
      }
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); map.off('movestart zoomstart', onStart); map.off('moveend zoomend resize', onEnd) }
  }, [full])
  useEffect(() => { const c = anim.current; c?.getContext('2d')?.clearRect(0, 0, c.width, c.height) }, [layer])

  // --- radar (observed, last ~2 hours)
  const radarLayers = useRef<L.TileLayer[]>([])
  useEffect(() => {
    const map = mapRef.current; if (!map || layer !== 'radar') return
    let alive = true
    fetchRadar().then((r) => {
      if (!alive) return
      setRadar(r); setRf(r.frames.length - 1)
      radarLayers.current = r.frames.map((f) => L.tileLayer(`${r.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        opacity: 0, maxNativeZoom: 7, maxZoom: 11, className: 'wm-radar', attribution: '<a href="https://www.rainviewer.com/">RainViewer</a>'
      }).addTo(map))
    }).catch(() => alive && setErr('המכ״ם לא זמין כרגע'))
    return () => { alive = false; radarLayers.current.forEach((l) => l.remove()); radarLayers.current = [] }
  }, [layer, full])
  useEffect(() => { radarLayers.current.forEach((l, i) => l.setOpacity(i === rf ? .82 : 0)) }, [rf, radar])

  // --- play
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => {
      if (layer === 'radar') setRf((x) => radar ? (x + 1) % radar.frames.length : x)
      else setT((x) => grid ? (x + 1 >= grid.times.length ? firstHour(grid) : x + 1) : x)
    }, layer === 'radar' ? 650 : 900)
    return () => clearInterval(id)
  }, [playing, layer, grid, radar])

  // --- tap to inspect
  useEffect(() => {
    const map = mapRef.current; if (!map || !full) return
    let mk: L.Marker | null = null
    const on = (e: L.LeafletMouseEvent) => {
      setProbe({ lat: e.latlng.lat, lon: e.latlng.lng })
      mk?.remove()
      mk = L.marker(e.latlng, { interactive: false, pane: 'labels', icon: L.divIcon({ className: 'wm-probe', html: '<span></span>', iconSize: [22, 22] }) }).addTo(map)
    }
    map.on('click', on)
    return () => { map.off('click', on); mk?.remove() }
  }, [full])

  const first = grid ? firstHour(grid) : 0
  const info = useMemo(() => probe && grid && t >= 0 ? inspect(grid, t, probe.lat, probe.lon) : null, [probe, grid, t])
  const frameLabel = layer === 'radar'
    ? radar?.frames[rf] ? radarAgo(radar.frames[rf].time) : ''
    : grid && t >= 0 ? hourLabel(grid.times[t], t, first) : ''

  return (
    <div ref={box} className={`wm${full ? ' full' : ''}${moving ? ' moving' : ''}`} dir="rtl">
      <div className="wm-stage" dir="ltr" onClick={full ? undefined : onOpen}>
        <div ref={mapEl} className="wm-map" />
        <canvas ref={fieldA} className="wm-field" />
        <canvas ref={fieldB} className="wm-field" style={{ opacity: 0 }} />
        <canvas ref={anim} className="wm-anim" />
        {loading && <div className="wm-loading" />}
      </div>

      {full && (
        <div className="wm-layers glass" role="tablist" aria-label="שכבת מפה">
          {([['precip', 'עננים וגשם'], ['wind', 'רוח'], ['radar', 'מכ״ם']] as const).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={layer === k} onClick={() => { setLayer(k); setPlaying(false) }}>{label}</button>
          ))}
        </div>
      )}
      {!full && (
        <div className="wm-mini-bar">
          <span className="wm-chip glass">עננים וגשם · עכשיו</span>
          <button className="wm-chip glass strong" onClick={onOpen}>פתח מפה</button>
        </div>
      )}

      {full && (
        <div className="wm-bottom">
          {info && (
            <div className="wm-probe-card glass" key={`${probe!.lat.toFixed(2)},${probe!.lon.toFixed(2)},${t}`}>
              <IconPin2 size={18} />
              <div><strong>{info.title}</strong><span>{info.detail}</span></div>
              <button aria-label="סגור" onClick={() => setProbe(null)}>×</button>
            </div>
          )}
          <div className="wm-panel glass">
            <div className="wm-time">
              <button className="wm-play" aria-label={playing ? 'עצור' : 'נגן'} onClick={() => setPlaying((p) => !p)}>
                {playing ? <IconPause size={20} /> : <IconPlay size={20} />}
              </button>
              <div className="wm-slider">
                <div className="wm-time-label"><strong key={frameLabel}>{frameLabel}</strong><span>{layer === 'radar' ? 'מכ״ם: מה שירד בפועל' : 'תחזית ל־24 השעות הקרובות'}</span></div>
                {layer === 'radar'
                  ? <input type="range" dir="ltr" min={0} max={Math.max(0, (radar?.frames.length ?? 1) - 1)} value={rf} onChange={(e) => { setPlaying(false); setRf(+e.target.value) }} aria-label="זמן" />
                  : <input type="range" dir="ltr" min={first} max={Math.max(first, (grid?.times.length ?? 1) - 1)} value={Math.max(t, first)} onChange={(e) => { setPlaying(false); setT(+e.target.value) }} aria-label="שעה" />}
              </div>
            </div>
            <Legend layer={layer} />
          </div>
        </div>
      )}
      {err && <div className="wm-err glass">{err}</div>}
    </div>
  )
}

function firstHour(g: Grid) { return Math.max(0, g.times.findIndex((x) => x * 1000 > Date.now() - 30 * 60_000)) }
function radarAgo(unix: number) {
  const m = Math.round((Date.now() / 1000 - unix) / 60)
  return m <= 5 ? 'עכשיו' : `לפני ${m} דק׳`
}
const compass = (deg: number) => ['צפון', 'צפון־מזרח', 'מזרח', 'דרום־מזרח', 'דרום', 'דרום־מערב', 'מערב', 'צפון־מערב'][Math.round(deg / 45) % 8]
function inspect(g: Grid, t: number, lat: number, lon: number) {
  const cc = sample(g, g.cloud[t], lat, lon), p = sample(g, g.precip[t], lat, lon), sn = sample(g, g.snow[t], lat, lon)
  const w = windAt(g, t, lat, lon)
  if (cc === null || p === null || sn === null || !w) return null
  // nearest cell for the weather code
  const r = Math.round((g.north - lat) / (g.north - g.south) * (g.rows - 1)), c = Math.round((lon - g.west) / (g.east - g.west) * (g.cols - 1))
  const code = g.code[t][clamp(r, 0, g.rows - 1) * g.cols + clamp(c, 0, g.cols - 1)]
  const speed = Math.hypot(w[0], w[1]), from = (Math.atan2(-w[0], -w[1]) * 180 / Math.PI + 360) % 360
  const title = isStorm(code) ? 'סופת רעמים' : sn > 0.02 && p > 0.08 ? 'שלג' : p >= 4 ? 'גשם חזק' : p >= 1 ? 'גשם' : p >= 0.08 ? 'גשם קל' : cc >= 80 ? 'מעונן' : cc >= 35 ? 'מעונן חלקית' : 'בהיר'
  const parts = [`עננים ${Math.round(cc)}%`]
  if (p >= 0.08) parts.push(sn > 0.02 ? `${sn.toFixed(1)} ס״מ שלג/שעה` : `${p.toFixed(1)} מ״מ/שעה`)
  parts.push(`רוח ${Math.round(speed)} קמ״ש מ${compass(from)}`)
  return { title, detail: parts.join(' · ') }
}

function Legend({ layer }: { layer: MapLayer }) {
  if (layer === 'wind') return (
    <div className="wm-legend">
      <div className="wm-grad" style={{ background: `linear-gradient(to left, ${WIND.map(([, c]) => c).join(',')})` }} />
      <div className="wm-grad-labels"><span>שקט</span><span>20</span><span>40</span><span>60</span><span>85+ קמ״ש</span></div>
      <p>הקווים הזזים מראים לאן הרוח נושבת. הצבע מראה כמה היא חזקה.</p>
    </div>
  )
  if (layer === 'radar') return (
    <div className="wm-legend">
      <div className="wm-grad" style={{ background: `linear-gradient(to left, ${RADAR_LEGEND.join(',')})` }} />
      <div className="wm-grad-labels"><span>חלש</span><span>בינוני</span><span>חזק</span><span>סוער</span></div>
      <p>גשם ושלג שנקלטו בפועל במכ״מים, בשעתיים האחרונות. שלג מופיע בגוונים בהירים. באזורים בלי מכ״ם (ים פתוח, חלק מאפריקה) אין נתונים.</p>
    </div>
  )
  return (
    <div className="wm-legend">
      <div className="wm-keys">
        <span><i className="k-cloud" />ענן</span>
        <span><i style={{ background: RAIN[0][1] }} />גשם קל</span>
        <span><i style={{ background: RAIN[2][1] }} />גשם חזק</span>
        <span><i style={{ background: RAIN[3][1] }} />שטפוני</span>
        <span><i className="k-snow" />שלג</span>
        <span><b className="k-bolt">⚡</b>סופה</span>
      </div>
      <p>הקש על נקודה במפה כדי לראות בדיוק מה צפוי שם.</p>
    </div>
  )
}
export default WeatherMap

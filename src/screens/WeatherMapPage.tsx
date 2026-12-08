import { useEffect, useRef, useState } from 'react'
import { Page } from '../components/Page'
import { useSheetDismiss } from '../components/Sheet'
import { IconBack } from '../components/Icons'

// Map by Windy (official free embed): worldwide, ECMWF model, with its own timeline and legend.
export const MAP_LAYERS = [
  { id: 'rain', label: 'גשם', emoji: '🌧️', help: 'המספרים בפס: מ״מ גשם בכל 3 שעות. כחול = מעט, ירוק־צהוב = הרבה, אדום־סגול = גשם חזק מאוד.' },
  { id: 'thunder', label: 'סופות', emoji: '⚡', help: 'איפה צפויות סופות רעמים וברקים. ככל שהצבע חזק יותר, הסופה חזקה יותר.' },
  { id: 'clouds', label: 'עננים', emoji: '☁️', help: 'לבן־אפור = עננים (בהיר יותר = מעונן יותר). כחול וירוק = גשם, ורוד־סגול = שלג.' },
  { id: 'snowAccu', label: 'שלג', emoji: '❄️', help: 'כמה שלג חדש יצטבר, בס״מ. צבע חזק יותר = יותר שלג.' },
  { id: 'wind', label: 'רוח', emoji: '💨', help: 'מהירות הרוח בקמ״ש. הקווים הזזים מראים לאן היא נושבת.' },
  { id: 'temp', label: 'טמפרטורה', emoji: '🌡️', help: 'טמפרטורה במעלות צלזיוס. כחול = קר, אדום = חם.' },
  { id: 'radar', label: 'מכ״ם', emoji: '📡', help: 'גשם שנקלט במכ״ם בפועל, בשעות האחרונות. צבע חזק = גשם חזק.' },
  { id: 'satellite', label: 'לוויין', emoji: '🛰️', help: 'תמונת לוויין אמיתית של העננים, מהשעות האחרונות.' },
] as const
export type MapLayerId = typeof MAP_LAYERS[number]['id']

function windyUrl(lat: number, lon: number, overlay: string) {
  const q = new URLSearchParams({
    type: 'map', location: 'coordinates', metricRain: 'mm', metricTemp: '°C', metricWind: 'km/h',
    zoom: '6', overlay, product: 'ecmwf', level: 'surface',
    lat: lat.toFixed(3), lon: lon.toFixed(3), detailLat: lat.toFixed(3), detailLon: lon.toFixed(3),
    marker: 'true', message: 'true', pressure: overlay === 'wind' ? 'true' : ''
  })
  return `https://embed.windy.com/embed.html?${q}`
}

export default function WeatherMapPage({ center, layer: initial, onClose }: { center: { lat: number; lon: number; name: string }; layer: MapLayerId; onClose: () => void }) {
  const { leaving, dismiss } = useSheetDismiss(onClose)
  const [layer, setLayer] = useState<MapLayerId>(initial)
  // keep the previous frame visible until the new one has loaded, then crossfade
  const [frames, setFrames] = useState<{ n: number; id: MapLayerId; ready: boolean }[]>([{ n: 0, id: initial, ready: false }])
  const pick = (id: MapLayerId) => {
    if (id === layer) return
    setLayer(id)
    setFrames((f) => [...f.filter((x) => x.ready).slice(-1), { n: f[f.length - 1].n + 1, id, ready: false }])
  }
  const loaded = (n: number) => {
    setFrames((f) => f.map((x) => x.n === n ? { ...x, ready: true } : x))
    setTimeout(() => setFrames((f) => f.filter((x) => x.n >= n)), 500)
  }
  const help = useRef<HTMLDivElement>(null)
  const [helpH, setHelpH] = useState(92)
  useEffect(() => {
    const el = help.current; if (!el) return
    const ro = new ResizeObserver(() => setHelpH(el.offsetHeight + 12))
    ro.observe(el); return () => ro.disconnect()
  }, [layer])
  const loading = frames.some((f) => !f.ready)

  return (
    <Page className="map-page" label="מפת מזג אוויר" onBack={dismiss} leaving={leaving}
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={dismiss}><IconBack size={22} /></button>
        <div className="map-title glass"><strong>מפת מזג אוויר</strong><span>{center.name.split(',')[0]}</span></div>
        <span style={{ width: 50 }} />
      </>}>
      <div className="wm-full" style={{ bottom: `calc(var(--safe-bottom) + ${helpH}px)` }}>
        {frames.map((f) => (
          <iframe key={f.n} className={`wm-frame${f.ready ? ' ready' : ''}`} title={`מפת ${MAP_LAYERS.find((l) => l.id === f.id)?.label}`}
            src={windyUrl(center.lat, center.lon, f.id)} onLoad={() => loaded(f.n)} allow="geolocation" />
        ))}
        {loading && <div className="wm-loading" />}
      </div>
      <div ref={help} className="wm-help glass" key={layer}>
        <p className="wm-help-main">{MAP_LAYERS.find((l) => l.id === layer)?.help}</p>
        <p className="wm-help-how">▶ מריץ את התחזית · גרירת הפס בוחרת שעה · הקשה על המפה מראה ערך מדויק</p>
      </div>
      <div className="wm-tabs-wrap">
        <div className="wm-tabs glass" role="tablist" aria-label="שכבת מפה">
          {MAP_LAYERS.map((l) => (
            <button key={l.id} role="tab" aria-selected={layer === l.id} onClick={() => pick(l.id)}
              ref={layer === l.id ? (el) => { el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" }) } : undefined}>
              <span aria-hidden="true">{l.emoji}</span>{l.label}
            </button>
          ))}
        </div>
      </div>
    </Page>
  )
}

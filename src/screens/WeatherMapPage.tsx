import { useState } from 'react'
import { Page } from '../components/Page'
import { useSheetDismiss } from '../components/Sheet'
import { IconBack } from '../components/Icons'

// Map by Windy (official free embed): worldwide, ECMWF model, with its own timeline and legend.
export const MAP_LAYERS = [
  { id: 'rain', label: 'גשם', emoji: '🌧️' },
  { id: 'thunder', label: 'סופות', emoji: '⚡' },
  { id: 'clouds', label: 'עננים', emoji: '☁️' },
  { id: 'snowAccu', label: 'שלג', emoji: '❄️' },
  { id: 'wind', label: 'רוח', emoji: '💨' },
  { id: 'temp', label: 'טמפרטורה', emoji: '🌡️' },
  { id: 'radar', label: 'מכ״ם', emoji: '📡' },
  { id: 'satellite', label: 'לוויין', emoji: '🛰️' },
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
  const loading = frames.some((f) => !f.ready)

  return (
    <Page className="map-page" label="מפת מזג אוויר" onBack={dismiss} leaving={leaving}
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={dismiss}><IconBack size={22} /></button>
        <div className="map-title glass"><strong>מפת מזג אוויר</strong><span>{center.name.split(',')[0]}</span></div>
        <span style={{ width: 50 }} />
      </>}>
      <div className="wm-full">
        {frames.map((f) => (
          <iframe key={f.n} className={`wm-frame${f.ready ? ' ready' : ''}`} title={`מפת ${MAP_LAYERS.find((l) => l.id === f.id)?.label}`}
            src={windyUrl(center.lat, center.lon, f.id)} onLoad={() => loaded(f.n)} allow="geolocation" />
        ))}
        {loading && <div className="wm-loading" />}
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

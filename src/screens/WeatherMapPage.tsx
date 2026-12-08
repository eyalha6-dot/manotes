import { Page } from '../components/Page'
import { useSheetDismiss } from '../components/Sheet'
import { IconBack } from '../components/Icons'
import { WeatherMap } from '../components/WeatherMap'

export default function WeatherMapPage({ center, onClose }: { center: { lat: number; lon: number; name: string }; onClose: () => void }) {
  const { leaving, dismiss } = useSheetDismiss(onClose)
  return (
    <Page className="map-page" label="מפת מזג אוויר" onBack={dismiss} leaving={leaving}
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={dismiss}><IconBack size={22} /></button>
        <div className="map-title glass"><strong>מפת מזג אוויר</strong><span>{center.name.split(',')[0]}</span></div>
        <span style={{ width: 44 }} />
      </>}>
      <WeatherMap center={center} full />
    </Page>
  )
}

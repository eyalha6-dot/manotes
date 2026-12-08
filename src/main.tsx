import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { startSync } from './store'
import { refreshPush } from './push'
import './styles.css'
import { initTheme } from './theme'

initTheme()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // iOS home-screen apps rarely look for a new version on their own: check on open and
  // whenever the app comes back to the foreground, then reload once the new version takes over.
  const hadController = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload() }
  })
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => { if (navigator.onLine) void reg.update().catch(() => undefined) }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
      setInterval(check, 30 * 60_000)
    }
  })
}
startSync()
void refreshPush()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

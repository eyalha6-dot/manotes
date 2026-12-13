import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { startSync } from './store'
import { refreshPush } from './push'
import '@fontsource-variable/heebo'
import './styles.css'
import { initTheme } from './theme'

initTheme()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // iOS home-screen apps rarely look for a new version on their own: check on open and
  // whenever the app comes back to the foreground, then reload once the new version takes over.
  // Reload right away only while the app is just opening (behind the launch screen) or in the background,
  // never in the middle of typing: otherwise wait until the app is next sent to the background.
  const hadController = !!navigator.serviceWorker.controller
  const openedAt = Date.now()
  let reloaded = false
  const reload = () => { if (!reloaded) { reloaded = true; location.reload() } }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return
    if (document.visibilityState === 'hidden' || Date.now() - openedAt < 4000) reload()
    else document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reload() })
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

// Opening: the background character shows on its own for a moment, then the app comes in over it.
const root = document.documentElement
root.classList.add('intro')
setTimeout(() => {
  root.classList.remove('intro'); root.classList.add('intro-in')
  setTimeout(() => root.classList.remove('intro-in'), 1200)
}, 1100)

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// Fade the launch screen out once the first frame of the app is painted (fonts are local, so this is quick).
const boot = document.getElementById('boot')
if (boot) {
  const fonts = document.fonts?.ready ?? Promise.resolve()
  void Promise.race([fonts, new Promise((r) => setTimeout(r, 300))]).then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      boot.classList.add('gone')
      setTimeout(() => boot.remove(), 400)
    }))
  })
}

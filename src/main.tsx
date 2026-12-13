import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErrorBoundary } from './components/ErrorBoundary'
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
  const reload = () => {
    if (reloaded) return
    // Never reload in a loop: at most once every 2 minutes.
    const last = Number(sessionStorage.getItem('manotes:sw-reload') || 0)
    if (Date.now() - last < 120_000) return
    reloaded = true
    sessionStorage.setItem('manotes:sw-reload', String(Date.now()))
    location.reload()
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return
    if (document.visibilityState === 'hidden' || Date.now() - openedAt < 4000) reload()
    else {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reload() })
      // The computer program (and a browser tab) can stay open for days without ever being hidden:
      // also switch when the window loses focus, or after a short idle with no editor open and nothing being typed.
      const busy = () => !!document.querySelector('.sheet, .page') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') || (document.activeElement as HTMLElement | null)?.isContentEditable
      window.addEventListener('blur', () => { if (!busy()) reload() })
      let last = Date.now()
      for (const ev of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(ev, () => { last = Date.now() }, { passive: true })
      setInterval(() => { if (Date.now() - last > 8000 && !busy()) reload() }, 2000)
    }
  })
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => { if (navigator.onLine) void reg.update().catch(() => undefined) }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
      window.addEventListener('focus', check)
      setInterval(check, (window.matchMedia('(pointer: fine)').matches ? 5 : 30) * 60_000)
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
  setTimeout(() => root.classList.remove('intro-in'), 1100)
}, 900)

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)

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

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { startSync } from './store'
import { refreshPush } from './push'
import './styles.css'

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  registerSW({ immediate: true })
}
startSync()
void refreshPush()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

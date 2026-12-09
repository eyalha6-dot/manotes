import { useSyncExternalStore } from 'react'

/** Desktop layout: sidebar + split views. Phones (and narrow windows) keep the phone layout. */
const mq = typeof matchMedia === 'function' ? matchMedia('(min-width: 1024px)') : null
const subs = new Set<() => void>()
function apply() { document.documentElement.classList.toggle('desk', !!mq?.matches); subs.forEach((f) => f()) }
mq?.addEventListener('change', apply)
apply()

export const isDesktop = () => !!mq?.matches
export const useDesktop = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, isDesktop)

/** True while the user is typing somewhere (single-key shortcuts must not fire then). */
export function typingIn(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}

/** Chrome / Edge "install app" prompt, so the computer gets its own MaNotes window. */
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let installEvt: BIP | null = null
const installSubs = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e as BIP; installSubs.forEach((f) => f()) })
window.addEventListener('appinstalled', () => { installEvt = null; installSubs.forEach((f) => f()) })
export const useCanInstall = () => useSyncExternalStore((f) => { installSubs.add(f); return () => installSubs.delete(f) }, () => !!installEvt)
export async function installApp() {
  const e = installEvt
  if (!e) return
  await e.prompt()
  await e.userChoice.catch(() => null)
  installEvt = null
  installSubs.forEach((f) => f())
}

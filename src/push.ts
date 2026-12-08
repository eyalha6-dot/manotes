import { supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent)

export type PushState = 'unsupported' | 'needs-install' | 'not-configured' | 'default' | 'granted' | 'denied'

export function pushState(): PushState {
  if (isIOS() && !isStandalone()) return 'needs-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (!supabase || !VAPID) return 'not-configured'
  return Notification.permission === 'default' ? 'default' : Notification.permission
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Must be called from a user gesture (iOS requirement). */
export async function enablePush(): Promise<PushState> {
  if (!supabase || !VAPID) return pushState()
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return pushState()
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID) }))
  const json = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, subscription: json })
  if (error) throw error
  return 'granted'
}

/** Re-save the subscription on launch, in case it rotated. */
export async function refreshPush() {
  if (pushState() !== 'granted' || !supabase) return
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) { const json = sub.toJSON(); await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, subscription: json }) }
}

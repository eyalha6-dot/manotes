import type { Reminder } from './types'

/** Bridge from the Windows program (desktop/preload.js). Null in a normal browser or on the phone. */
export interface DesktopBridge {
  isApp: true
  platform: string
  notify(title: string, body: string, hash?: string): void
  setTheme(mode: 'system' | 'light' | 'dark'): void
  getOpenAtLogin(): Promise<boolean>
  setOpenAtLogin(on: boolean): Promise<boolean>
}
export const desktopApp: DesktopBridge | null = (window as Window & { manotesDesktop?: DesktopBridge }).manotesDesktop ?? null

/** Latest Windows installer (built by .github/workflows/desktop.yml). */
export const WINDOWS_DOWNLOAD = 'https://github.com/eyalha6-dot/manotes/releases/latest/download/MaNotes-Setup.exe'
export const isWindows = () => /Windows/.test(navigator.userAgent)

/** Same wording as the phone's push notifications. */
export function alertBody(r: Pick<Reminder, 'due_at'>, offset: number): string {
  const due = new Date(r.due_at)
  const time = due.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
  if (offset === -1) return `מחר · ${time}`
  if (offset === 0) return `עכשיו · ${time}`
  if (offset < 60) return `בעוד ${offset} דקות · ${time}`
  if (offset === 60) return `בעוד שעה · ${time}`
  if (offset < 1440) return `בעוד ${Math.round(offset / 60)} שעות · ${time}`
  const date = due.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
  return `${date} · ${time}`
}

import { useSyncExternalStore } from 'react'
import { desktopApp } from './desktopApp'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'manotes:theme'
let theme: Theme = (localStorage.getItem(KEY) as Theme) || 'system'
const subs = new Set<() => void>()

function apply() {
  const root = document.documentElement
  if (theme === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme)
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111113' : '#EDEDEA')
  desktopApp?.setTheme(theme) // Windows program: title bar follows the app's theme
}
export function initTheme() {
  apply()
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply)
}
export function setTheme(t: Theme) { theme = t; localStorage.setItem(KEY, t); apply(); subs.forEach((f) => f()) }
export const useTheme = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => theme)

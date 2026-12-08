import { useEffect, useState } from 'react'

// Eyal's nicknames: one is picked at random each time the app is opened.
const NICKNAMES = ['מוגר', 'מלך', 'אורה פארמר', 'מלאך', 'נסיך האופל', 'מלך העולם', 'מתוק']
const LAST = 'manotes:last-nickname'

function pick(): string {
  const last = localStorage.getItem(LAST)
  const pool = NICKNAMES.filter((n) => n !== last)
  const n = pool[Math.floor(Math.random() * pool.length)]
  localStorage.setItem(LAST, n)
  return n
}

let current = pick()
let hiddenAt = 0
const subs = new Set<(n: string) => void>()
// A home-screen app is often resumed rather than restarted, so a return after a minute away counts as a new opening.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now()
  else if (hiddenAt && Date.now() - hiddenAt > 60_000) { current = pick(); subs.forEach((f) => f(current)) }
})

export function useNickname() {
  const [n, setN] = useState(current)
  useEffect(() => { subs.add(setN); return () => { subs.delete(setN) } }, [])
  return n
}

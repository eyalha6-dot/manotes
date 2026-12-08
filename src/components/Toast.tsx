import { useEffect, useRef, useState } from 'react'

type ToastMsg = { id: number; text: string; undo?: () => void }
let push: ((t: ToastMsg) => void) | null = null
let seq = 0

export function toast(text: string, undo?: () => void) { push?.({ id: ++seq, text, undo }) }

const EXIT_MS = 260

/** Splits a leading emoji (e.g. "⏰ ...") off the text so it can sit in the icon slot. */
function split(text: string): { icon: string | null; body: string } {
  const m = text.match(/^(\p{Extended_Pictographic}️?)\s*(.*)$/u)
  return m ? { icon: m[1], body: m[2] } : { icon: null, body: text }
}

export function ToastHost() {
  const [msg, setMsg] = useState<ToastMsg | null>(null)
  const [leaving, setLeaving] = useState(false)
  const timers = useRef<number[]>([])
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  const hide = () => {
    clear()
    setLeaving(true)
    timers.current.push(window.setTimeout(() => { setMsg(null); setLeaving(false) }, EXIT_MS))
  }

  useEffect(() => { push = (t) => { clear(); setLeaving(false); setMsg(t) }; return () => { push = null } }, [])
  useEffect(() => {
    if (!msg) return
    timers.current.push(window.setTimeout(hide, msg.undo ? 5500 : 2600))
    return clear
  }, [msg])

  // Swipe up to dismiss.
  const start = useRef<number | null>(null)
  const el = useRef<HTMLDivElement>(null)
  const onTouchStart = (e: React.TouchEvent) => { start.current = e.touches[0].clientY }
  const onTouchMove = (e: React.TouchEvent) => {
    if (start.current === null || !el.current) return
    const dy = Math.min(0, e.touches[0].clientY - start.current)
    el.current.style.transform = `translateY(${dy}px)`
    el.current.style.transition = 'none'
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (start.current === null || !el.current) return
    const dy = e.changedTouches[0].clientY - start.current
    start.current = null
    el.current.style.transition = ''
    el.current.style.transform = ''
    if (dy < -24) hide()
  }

  const parts = msg ? split(msg.text) : null
  return (
    <div aria-live="polite" className="toast-layer">
      {msg && parts && (
        <div ref={el} className={`toast${leaving ? ' leaving' : ''}`} role="status" key={msg.id}
          onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
          <span className={`toast-icon${parts.icon ? ' emoji' : msg.undo ? ' undo' : ''}`} aria-hidden="true">
            {parts.icon ?? (msg.undo
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path className="toast-check" d="M5 12.5l4.5 4.5L19 7" /></svg>)}
          </span>
          <span className="toast-text">{parts.body}</span>
          {msg.undo && <button className="toast-undo" onClick={() => { msg.undo!(); hide() }}>ביטול</button>}
          {msg.undo && <span className="toast-timer" aria-hidden="true" />}
        </div>
      )}
    </div>
  )
}

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

const ITEM = 44

/**
 * Apple-style scroll wheel for picking a number: drag/scroll (touch, trackpad, mouse wheel), click a number,
 * or use the keyboard (arrows, Page Up/Down, Home/End, typing digits). Snaps to the middle band.
 */
export function Wheel({ value, count, onChange, label, format = (n) => String(n).padStart(2, '0') }:
  { value: number; count: number; onChange: (v: number) => void; label: string; format?: (n: number) => string }) {
  const box = useRef<HTMLDivElement>(null)
  const settle = useRef<number | undefined>(undefined)
  const typed = useRef<{ s: string; t: number }>({ s: '', t: 0 })
  const internal = useRef(false)
  const target = useRef<number | null>(null) // while a click/keyboard glide is running, don't read the wheel mid-way

  // Curve the numbers like a real wheel: tilt + fade with distance from the middle.
  const paint = useCallback(() => {
    const el = box.current
    if (!el) return
    const mid = el.scrollTop / ITEM
    const kids = el.children
    for (let i = 0; i < kids.length; i++) {
      const d = Math.max(-3, Math.min(3, i - mid))
      const k = kids[i] as HTMLElement
      k.style.transform = `scale(${1 - Math.abs(d) * 0.08}, ${1 - Math.abs(d) * 0.16})`
      k.style.opacity = String(Math.max(0.12, 1 - Math.abs(d) * 0.32))
    }
  }, [])

  const scrollTo = useCallback((v: number, smooth: boolean) => {
    const el = box.current
    if (!el) return
    el.scrollTo({ top: v * ITEM, behavior: smooth ? 'smooth' : 'instant' as ScrollBehavior })
  }, [])

  // Start on the current value, and re-centre if the wheel only gets its size later (e.g. inside an opening sheet).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const sync = () => { el.scrollTop = value * ITEM; paint() }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Follow outside changes.
  useEffect(() => {
    if (internal.current) { internal.current = false; return }
    scrollTo(value, false); paint()
  }, [value, scrollTo, paint])

  // A real drag or wheel by the user cancels a pending glide.
  const userMoved = () => { target.current = null }

  const onScroll = () => {
    paint()
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      const el = box.current
      if (!el) return
      const v = Math.max(0, Math.min(count - 1, Math.round(el.scrollTop / ITEM)))
      if (target.current !== null) { if (v === target.current) target.current = null; return }
      if (v !== value) { internal.current = true; onChange(v); navigator.vibrate?.(6) }
    }, 90)
  }

  const set = (v: number) => { const c = Math.max(0, Math.min(count - 1, v)); target.current = c; scrollTo(c, true); if (c !== value) { internal.current = true; onChange(c) } }

  const onKey = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }
    if (e.key in step) { e.preventDefault(); set(value + step[e.key]) }
    else if (e.key === 'Home') { e.preventDefault(); set(0) }
    else if (e.key === 'End') { e.preventDefault(); set(count - 1) }
    else if (/^\d$/.test(e.key)) {
      const now = Date.now(), t = typed.current
      const s = now - t.t < 900 ? (t.s + e.key).slice(-2) : e.key
      typed.current = { s, t: now }
      const n = +s < count ? +s : +e.key
      set(n)
    }
  }

  return (
    <div className="wheel" ref={box} role="spinbutton" tabIndex={0} aria-label={label}
      aria-valuenow={value} aria-valuemin={0} aria-valuemax={count - 1} aria-valuetext={`${format(value)} ${label}`}
      onScroll={onScroll} onKeyDown={onKey} onWheel={userMoved} onTouchStart={userMoved} onPointerDown={userMoved}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`wheel-item${i === value ? ' on' : ''}`} onClick={() => set(i)}>{format(i)}</div>
      ))}
    </div>
  )
}

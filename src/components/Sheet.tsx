import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

const EXIT_MS = 240

/**
 * Lets a screen close its sheet with the exit animation (e.g. after Save).
 * Pass `leaving` and `dismiss` to <Sheet>.
 */
export function useSheetDismiss(onClose: () => void) {
  const [leaving, setLeaving] = useState(false)
  const ref = useRef(onClose)
  ref.current = onClose
  const busy = useRef(false)
  const dismiss = useCallback(() => {
    if (busy.current) return
    busy.current = true
    setLeaving(true)
    setTimeout(() => ref.current(), EXIT_MS)
  }, [])
  return { leaving, dismiss }
}

export function Sheet({ title, onClose, children, actions, full, leaving: leavingProp, cancelLabel = 'סגור', footer }: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; full?: boolean
  leaving?: boolean; cancelLabel?: string; footer?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const own = useSheetDismiss(onClose)
  const leaving = leavingProp || own.leaving
  // When the parent passes `leaving`, it owns the timing and onClose is already its dismiss().
  const close = leavingProp !== undefined ? onClose : own.dismiss
  const closeRef = useRef(close)
  closeRef.current = close

  // Runs once per open sheet. (Re-running it on every render stole focus from inputs
  // and closed the iOS keyboard after each typed letter.)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    if (!ref.current?.contains(document.activeElement)) (ref.current?.querySelector('.sheet-head h2') as HTMLElement | null)?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    document.documentElement.classList.add('sheet-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      if (!document.querySelector('.sheet:not(.leaving)')) document.documentElement.classList.remove('sheet-open')
      prev?.focus({ preventScroll: true })
    }
  }, [])

  // Drag down to dismiss: from the handle/header anywhere, or from the content when it is scrolled to the top.
  const drag = useRef<{ y: number; t: number; dy: number; active: boolean; fromHead: boolean } | null>(null)
  function onTouchStart(e: React.TouchEvent) {
    const el = ref.current
    if (!el) return
    const target = e.target as HTMLElement
    const fromHead = !!target.closest('.sheet-grab')
    if (!fromHead && (el.scrollTop > 0 || target.closest('input, textarea, select, .no-drag'))) { drag.current = null; return }
    drag.current = { y: e.touches[0].clientY, t: Date.now(), dy: 0, active: false, fromHead }
  }
  function onTouchMove(e: React.TouchEvent) {
    const d = drag.current, el = ref.current
    if (!d || !el) return
    const dy = e.touches[0].clientY - d.y
    if (!d.active) {
      if (dy < 6) { if (dy < -6) drag.current = null; return }
      d.active = true
      el.style.transition = 'none'
      el.style.animation = 'none' // so the inline drag transform isn't overridden by the open animation
    }
    d.dy = Math.max(0, dy)
    el.style.transform = `translateY(${d.dy}px)`
    const bd = el.previousElementSibling as HTMLElement | null
    if (bd) bd.style.opacity = String(Math.max(0, 1 - d.dy / 500))
  }
  function onTouchEnd() {
    const d = drag.current, el = ref.current
    drag.current = null
    if (!d?.active || !el) return
    const v = d.dy / Math.max(1, Date.now() - d.t)
    el.style.transition = ''
    const bd = el.previousElementSibling as HTMLElement | null
    if (d.dy > 110 || v > 0.6) {
      // the exit animation continues from where the finger let go
      el.style.setProperty('--drag-y', `${d.dy}px`)
      el.style.transform = ''
      el.style.animation = ''
      if (bd) { bd.style.setProperty('--bd-o', bd.style.opacity || '1'); bd.style.opacity = '' }
      closeRef.current()
    } else {
      el.style.transition = 'transform .3s cubic-bezier(.32,.72,0,1)'
      el.style.transform = ''
      // keep animation 'none' so the snap-back transition is visible
      if (bd) { bd.style.transition = 'opacity .3s ease'; bd.style.opacity = '' }
    }
  }

  return (
    <>
      <div className={`backdrop${leaving ? ' leaving' : ''}`} onClick={() => closeRef.current()} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`sheet${full ? ' full' : ''}${leaving ? ' leaving' : ''}`}
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
        <div className="sheet-grab">
          <div className="grabber" aria-hidden="true" />
          <div className="sheet-head">
            <button className="head-btn" onClick={() => closeRef.current()}>{cancelLabel}</button>
            <h2 tabIndex={-1}>{title}</h2>
            <div className="head-actions">{actions}</div>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </>
  )
}

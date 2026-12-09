import { useEffect, useRef, type ReactNode } from 'react'
import { useDesktop } from '../desktop'

/** Distance (px) of the iOS keyboard from the bottom, so floating toolbars sit above it. */
export function useKeyboardInset(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      ref.current?.style.setProperty('--kb', `${inset}px`)
    }
    update()
    vv.addEventListener('resize', update); vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [ref])
}

/**
 * Full-screen page that slides in like an iOS push. Swipe from the right edge (RTL "back")
 * to close. `leaving` + `onBack` come from useSheetDismiss.
 */
export function Page({ label, onBack, leaving, top, children, toolbar, className }: {
  className?: string; label: string; onBack: () => void; leaving: boolean; top: ReactNode; children: ReactNode; toolbar?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const backRef = useRef(onBack); backRef.current = onBack
  const desk = useDesktop()
  useKeyboardInset(ref)

  useEffect(() => {
    document.documentElement.classList.add('sheet-open')
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') backRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); if (!document.querySelector('.sheet:not(.leaving), .page:not(.leaving)')) document.documentElement.classList.remove('sheet-open') }
  }, [])

  // Edge swipe: start within 28px of the right edge, drag left.
  const drag = useRef<{ x: number; y: number; dx: number; active: boolean } | null>(null)
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    drag.current = t.clientX > window.innerWidth - 28 ? { x: t.clientX, y: t.clientY, dx: 0, active: false } : null
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const d = drag.current, el = ref.current
    if (!d || !el) return
    const t = e.touches[0]
    const dx = d.x - t.clientX
    if (!d.active) { if (Math.abs(t.clientY - d.y) > 12) { drag.current = null; return } if (dx < 8) return; d.active = true; el.style.transition = 'none'; el.style.animation = 'none' }
    d.dx = Math.max(0, dx)
    el.style.transform = `translateX(${-d.dx}px)`
  }
  const onTouchEnd = () => {
    const d = drag.current, el = ref.current
    drag.current = null
    if (!d?.active || !el) return
    el.style.transition = ''
    if (d.dx > window.innerWidth * 0.3) { el.style.setProperty('--drag-x', `${-d.dx}px`); el.style.transform = ''; el.style.animation = ''; backRef.current() } else { el.style.transition = 'transform .3s cubic-bezier(.32,.72,0,1)'; el.style.transform = '' }
  }

  return (
    <div ref={ref} className={`page${className ? ` ${className}` : ''}${leaving ? ' leaving' : ''}`} role="dialog" aria-modal={!desk} aria-label={label}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      <div className="page-top">{top}</div>
      <div className="page-body">{children}</div>
      {toolbar && <div className="page-toolbar">{toolbar}</div>}
    </div>
  )
}

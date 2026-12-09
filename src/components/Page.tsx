import { useEffect, useRef, type ReactNode } from 'react'
import { useDesktop } from '../desktop'

/**
 * Distance (px) of the iOS keyboard from the bottom, so floating toolbars sit above it.
 * Only while something is being typed into: iOS can leave the visual viewport values stale after
 * the keyboard closes or while scrolling, which used to leave the toolbar stuck mid-screen.
 */
export function useKeyboardInset(ref: React.RefObject<HTMLElement | null>, scrollRef?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const typing = () => {
      const a = document.activeElement as HTMLElement | null
      return !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'range'].includes((a as HTMLInputElement).type)))
    }
    let raf = 0
    const update = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const raw = window.innerHeight - vv.height - Math.max(0, vv.offsetTop)
        const inset = typing() && raw > 80 ? Math.round(raw) : 0
        ref.current?.style.setProperty('--kb', `${inset}px`)
      })
    }
    const later = () => { update(); setTimeout(update, 120); setTimeout(update, 420) }
    update()
    vv.addEventListener('resize', update); vv.addEventListener('scroll', update)
    document.addEventListener('focusin', later); document.addEventListener('focusout', later)
    const el = scrollRef?.current ?? ref.current
    el?.addEventListener('scroll', update, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update)
      document.removeEventListener('focusin', later); document.removeEventListener('focusout', later)
      el?.removeEventListener('scroll', update)
    }
  }, [ref, scrollRef])
}

/**
 * Full-screen page that slides in like an iOS push. Swipe from the right edge (RTL "back")
 * to close. `leaving` + `onBack` come from useSheetDismiss.
 */
export function Page({ label, onBack, leaving, top, children, toolbar, className }: {
  className?: string; label: string; onBack: () => void; leaving: boolean; top: ReactNode; children: ReactNode; toolbar?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const backRef = useRef(onBack); backRef.current = onBack
  const desk = useDesktop()
  useKeyboardInset(ref, scrollRef)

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
      {/* Only this part scrolls; the toolbar sits outside it so it can never ride along with the content. */}
      <div className="page-scroll" ref={scrollRef}>
        <div className="page-top">{top}</div>
        <div className="page-body">{children}</div>
      </div>
      {toolbar && <div className="page-toolbar">{toolbar}</div>}
    </div>
  )
}

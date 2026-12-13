import { useRef, useState, type ReactNode } from 'react'
import { IconTrash } from './Icons'

/**
 * Swipe a row to the right to delete it (Apple-style): the row slides, a red strip with a trash icon
 * shows behind it, a light buzz when you pass the point of no return, then the row flies out and folds away.
 * With deleteLabel, computers (mouse) also get a trash button that fades in on hover and does the same.
 */
export function SwipeRow({ onDelete, children, deleteLabel }: { onDelete: () => void; children: ReactNode; deleteLabel?: string }) {
  const row = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; dx: number; mode: 'idle' | 'swipe' | 'scroll'; armed: boolean } | null>(null)
  const [state, setState] = useState<'rest' | 'drag' | 'out'>('rest')
  const [armed, setArmed] = useState(false)

  const set = (dx: number) => { if (row.current) row.current.style.transform = dx ? `translateX(${dx}px)` : '' }
  const limit = () => Math.max(110, (wrap.current?.clientWidth ?? 360) * 0.38)

  const onTouchStart = (e: React.TouchEvent) => {
    if (state === 'out') return
    const t = e.touches[0]
    // Leave the screen's right edge to the "back" swipe.
    if (t.clientX > window.innerWidth - 28) { drag.current = null; return }
    drag.current = { x: t.clientX, y: t.clientY, dx: 0, mode: 'idle', armed: false }
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const d = drag.current
    if (!d) return
    const t = e.touches[0]
    const dx = t.clientX - d.x, dy = t.clientY - d.y
    if (d.mode === 'idle') {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { d.mode = 'scroll'; return }
      if (dx > 12 && dx > Math.abs(dy) * 1.4) { d.mode = 'swipe'; setState('drag'); (document.activeElement as HTMLElement | null)?.blur?.() }
      else return
    }
    if (d.mode !== 'swipe') return
    d.dx = Math.max(0, dx - 12)
    set(d.dx)
    const on = d.dx > limit()
    if (on !== d.armed) { d.armed = on; setArmed(on); if (on) navigator.vibrate?.(10) }
  }
  const onTouchEnd = () => {
    const d = drag.current
    drag.current = null
    if (!d || d.mode !== 'swipe') return
    if (d.armed) {
      setState('out')
      set((wrap.current?.clientWidth ?? 400) + 40)
      setTimeout(onDelete, 300)
    } else { setState('rest'); setArmed(false); set(0) }
  }

  const clickDelete = () => {
    if (state === 'out') return
    setState('out')
    set((wrap.current?.clientWidth ?? 400) + 40)
    setTimeout(onDelete, 300)
  }

  return (
    <div ref={wrap} className={`swipe-wrap ${state}${armed ? ' armed' : ''}${deleteLabel != null ? ' has-del' : ''}`}>
      <div className="swipe-bg" aria-hidden="true"><IconTrash size={22} /><span>מחיקה</span></div>
      <div ref={row} className="swipe-row"
        onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
        {children}
        {deleteLabel != null && (
          <button type="button" className="row-del" aria-label={`מחק: ${deleteLabel}`} title="מחיקה" onClick={clickDelete}><IconTrash size={17} /></button>
        )}
      </div>
    </div>
  )
}

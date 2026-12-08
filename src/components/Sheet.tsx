import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet({ title, onClose, children, actions, full }: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; full?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // Runs once per open sheet. (Re-running it on every render stole focus from inputs
  // and closed the iOS keyboard after each typed letter.)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus({ preventScroll: true }) }
  }, [])
  return (
    <>
      <div className="backdrop" onClick={() => closeRef.current()} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`sheet${full ? ' full' : ''}`}>
        <div className="grabber" aria-hidden="true" />
        <div className="sheet-head">
          <button className="link" onClick={() => closeRef.current()}>סגור</button>
          <h2>{title}</h2>
          <div style={{ minWidth: 52, display: 'flex', justifyContent: 'flex-end' }}>{actions}</div>
        </div>
        {children}
      </div>
    </>
  )
}

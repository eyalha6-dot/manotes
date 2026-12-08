import { useEffect, useRef, type ReactNode } from 'react'

export function Sheet({ title, onClose, children, actions, full }: {
  title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; full?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus() }
  }, [onClose])
  return (
    <>
      <div className="backdrop" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`sheet${full ? ' full' : ''}`}>
        <div className="grabber" aria-hidden="true" />
        <div className="sheet-head">
          <button className="link" onClick={onClose}>סגור</button>
          <h2>{title}</h2>
          <div style={{ minWidth: 52, display: 'flex', justifyContent: 'flex-end' }}>{actions}</div>
        </div>
        {children}
      </div>
    </>
  )
}

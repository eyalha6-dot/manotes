import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconCheck } from './Icons'
import { toast } from './Toast'
import { copyText } from '../passwords'

/** One-tap copy: the icon turns into a check for a moment, a light buzz, and a short toast. */
export function CopyButton({ value, label, done, icon, className = 'copy-btn', children }: {
  value: string; label: string; done: string; icon: ReactNode; className?: string; children?: ReactNode
}) {
  const [ok, setOk] = useState(false)
  const t = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(t.current), [])
  async function copy(e: React.MouseEvent) {
    e.stopPropagation()
    if (!value) return
    if (await copyText(value)) {
      navigator.vibrate?.(10)
      setOk(true); clearTimeout(t.current)
      t.current = window.setTimeout(() => setOk(false), 1500)
      toast(done)
    } else toast('לא הצלחתי להעתיק')
  }
  return (
    <button type="button" className={`${className}${ok ? ' copied' : ''}`} aria-label={label} title={label} disabled={!value} onClick={copy}>
      <span className="copy-ico" key={ok ? 'ok' : 'idle'}>{ok ? <IconCheck size={18} /> : icon}</span>
      {children}
    </button>
  )
}

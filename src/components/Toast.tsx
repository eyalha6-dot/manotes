import { useEffect, useState } from 'react'

type ToastMsg = { id: number; text: string; undo?: () => void }
let push: ((t: ToastMsg) => void) | null = null
let seq = 0

export function toast(text: string, undo?: () => void) { push?.({ id: ++seq, text, undo }) }

export function ToastHost() {
  const [msg, setMsg] = useState<ToastMsg | null>(null)
  useEffect(() => { push = setMsg; return () => { push = null } }, [])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), msg.undo ? 6000 : 3000)
    return () => clearTimeout(t)
  }, [msg])
  return (
    <div aria-live="polite">
      {msg && (
        <div className="toast" role="status" key={msg.id}>
          <span>{msg.text}</span>
          {msg.undo && <button onClick={() => { msg.undo!(); setMsg(null) }}>ביטול</button>}
        </div>
      )}
    </div>
  )
}

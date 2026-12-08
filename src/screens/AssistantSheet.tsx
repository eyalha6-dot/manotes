import { useEffect, useRef, useState } from 'react'
import { Sheet } from '../components/Sheet'
import { IconMic, IconSend, IconSparkle } from '../components/Icons'
import { toast } from '../components/Toast'
import { apply, ask, listen, voiceSupported, type Applied, type ChatMsg } from '../assistant'

// Kept while the app is open, so closing and reopening the assistant keeps the conversation.
let history: (ChatMsg & { id: number; undone?: boolean[] })[] = []
let seq = 0

const SUGGESTIONS = ['קבעתי תור לספר לעוד שבוע ביום שני', 'תוסיף לרשימת קניות חלב וביצים', 'מה יש לי השבוע?']

export function AssistantSheet({ onClose, onOpen, initial }: {
  onClose: () => void; onOpen: (t: Applied['open']) => void; initial?: string
}) {
  const [msgs, setMsgs] = useState(history)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const sentInitial = useRef(false)

  useEffect(() => { history = msgs; endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [msgs])
  useEffect(() => () => stopRef.current?.(), [])
  useEffect(() => { if (initial && !sentInitial.current) { sentInitial.current = true; void send(initial) } }, []) // eslint-disable-line

  async function send(raw: string) {
    const t = raw.trim()
    if (!t || busy) return
    const user = { id: ++seq, role: 'user' as const, text: t }
    const next = [...history, user]
    setMsgs(next); setText(''); setBusy(true)
    try {
      const res = await ask(next.slice(-12))
      const done = apply(res.actions ?? [])
      const reply = res.reply || (done.length ? 'בוצע.' : 'לא בטוח שהבנתי. אפשר לנסח שוב?')
      setMsgs((m) => [...m, { id: ++seq, role: 'assistant', text: reply, done, undone: done.map(() => false) }])
    } catch (e) {
      setMsgs((m) => [...m, { id: ++seq, role: 'assistant', text: (e as Error).message || 'משהו השתבש.' }])
    } finally { setBusy(false) }
  }

  function mic() {
    if (listening) { stopRef.current?.(); return }
    if (!voiceSupported) { toast('אפשר להכתיב: לחץ על המיקרופון במקלדת של האייפון'); return }
    let last = ''; let isFinal = false
    setListening(true)
    stopRef.current = listen((t, final) => { last = t; isFinal = final; setText(t) }, (err) => {
      setListening(false); stopRef.current = null
      if (err && err !== 'no-speech' && err !== 'aborted') toast(err === 'not-allowed' ? 'צריך לאשר גישה למיקרופון' : 'ההקלטה לא עבדה. אפשר להכתיב מהמקלדת')
      else if (isFinal && last.trim()) void send(last)
    })
  }

  function undo(msgId: number, i: number) {
    setMsgs((m) => m.map((x) => {
      if (x.id !== msgId || !x.done || x.undone?.[i]) return x
      x.done[i].undo()
      const undone = [...(x.undone ?? [])]; undone[i] = true
      return { ...x, undone }
    }))
    toast('בוטל')
  }

  return (
    <Sheet title="העוזר" onClose={onClose} full>
      <div className="chat" aria-live="polite">
        {msgs.length === 0 && (
          <div className="chat-empty">
            <span className="chat-spark"><IconSparkle size={28} /></span>
            <p>כתוב או אמור לי מה לזכור, ואני אסדר את זה.</p>
            <div className="chat-suggest">
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => void send(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            <p>{m.text}</p>
            {m.done?.map((a, i) => (
              <div key={i} className={`action-card${m.undone?.[i] ? ' undone' : ' just-saved'}`}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="action-title">{a.label}</div>
                  {a.detail && <div className="row-sub">{a.detail}</div>}
                </div>
                {m.undone?.[i]
                  ? <span className="row-sub">בוטל</span>
                  : <>
                      <button className="link" onClick={() => onOpen(a.open)}>פתח</button>
                      <button className="link" onClick={() => undo(m.id, i)}>בטל</button>
                    </>}
              </div>
            ))}
          </div>
        ))}
        {busy && <div className="bubble assistant typing" aria-label="חושב"><span /><span /><span /></div>}
        <div ref={endRef} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(text) }}>
        <button type="button" className={`mic${listening ? ' on' : ''}`} aria-label={listening ? 'עצור הקלטה' : 'דבר'} aria-pressed={listening} onClick={mic}>
          <IconMic size={22} />
        </button>
        <textarea className="composer-input" rows={1} value={text} placeholder={listening ? 'מקשיב…' : 'למשל: יש לי רופא ביום חמישי ב-10'}
          aria-label="הודעה לעוזר" enterKeyHint="send" dir="rtl"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(text) } }} />
        <button type="submit" className="icon-btn" aria-label="שלח" disabled={busy || !text.trim()}><IconSend size={22} /></button>
      </form>
    </Sheet>
  )
}

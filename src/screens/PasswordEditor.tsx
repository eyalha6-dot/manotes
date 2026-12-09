import { useEffect, useRef, useState } from 'react'
import type { ListItem, Note } from '../types'
import { useSheetDismiss } from '../components/Sheet'
import { Page } from '../components/Page'
import { CopyButton } from '../components/CopyButton'
import { IconBack, IconClose, IconCopy, IconEye, IconEyeOff, IconLock, IconPin, IconPlus, IconTrash, IconWand } from '../components/Icons'
import { toast } from '../components/Toast'
import { deleteNote, getState, saveNote, useJustSaved } from '../store'
import { MASK, generatePassword, monogram, newField } from '../passwords'
import { savedClass } from '../util'

const clean = (n: Note): Note => ({ ...n, title: n.title.trim(), items: n.items.filter((f) => (f.label ?? '').trim() || f.text) })
const isEmpty = (n: Note) => !n.title.trim() && !n.body.trim() && n.items.every((f) => !f.text)

export function PasswordEditor({ note: initial, onClose }: { note: Note; onClose: () => void }) {
  const [isNew] = useState(() => !getState().notes.some((n) => n.id === initial.id))
  const [note, setNote] = useState<Note>(initial)
  const [shown, setShown] = useState<string[]>([])
  const [fresh, setFresh] = useState<string | null>(null)
  const savedAt = useJustSaved(initial.id)
  const { leaving, dismiss } = useSheetDismiss(onClose)
  const empty = isEmpty(note)
  const { letter, hue } = monogram(note.title)

  // Autosave (debounced), like the other notes. Opening alone never changes the date.
  useEffect(() => {
    if (empty || note === initial) return
    const t = setTimeout(() => saveNote(clean(note), { quiet: true }), 700)
    return () => clearTimeout(t)
  }, [note, empty, initial])

  // Leaving another way (on the computer: picking another note) still keeps what was typed.
  const closing = useRef(false)
  const latest = useRef(note); latest.current = note
  useEffect(() => () => {
    if (closing.current) return
    const n = latest.current
    if (!isEmpty(n) && JSON.stringify(clean(n)) !== JSON.stringify(clean(initial))) saveNote(clean(n), { quiet: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (p: Partial<Note>) => setNote((n) => ({ ...n, ...p }))
  const patchField = (id: string, p: Partial<ListItem>) => setNote((n) => ({ ...n, items: n.items.map((f) => (f.id === id ? { ...f, ...p } : f)) }))
  const toggle = (id: string) => setShown((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  function addField(secret: boolean) {
    const f = newField('', secret)
    setNote((n) => ({ ...n, items: [...n.items, f] }))
    setFresh(f.id)
  }
  function generate(id: string) {
    patchField(id, { text: generatePassword() })
    setShown((s) => (s.includes(id) ? s : [...s, id]))
    navigator.vibrate?.(8)
    toast('נוצרה סיסמה חזקה')
  }
  function done() {
    closing.current = true
    if (!empty) { saveNote(clean(note)); toast('הסיסמה נשמרה') }
    dismiss()
  }
  function back() {
    closing.current = true
    if (!empty && JSON.stringify(clean(note)) !== JSON.stringify(clean(initial))) saveNote(clean(note))
    dismiss()
  }
  function discard() {
    closing.current = true
    if (getState().notes.some((n) => n.id === note.id)) deleteNote(note.id)
    dismiss()
  }
  function remove() {
    closing.current = true
    const keep = clean(note)
    deleteNote(note.id)
    toast('הסיסמה נמחקה', () => saveNote({ ...keep, deleted: false }))
    dismiss()
  }

  return (
    <Page label="סיסמה" onBack={back} leaving={leaving} className="pw-page"
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={back}><IconBack size={22} /></button>
        <div className="glass-group">
          {isNew && <button className="glass-btn" aria-label="מחק טיוטה" onClick={discard}><IconTrash size={20} /></button>}
          <button className="done-btn" onClick={done}>שמור</button>
        </div>
      </>}
      toolbar={
        <div className="toolbar-row">
          <div className="glass-group">
            <button className={`glass-btn${note.pinned ? ' on' : ''}`} aria-label={note.pinned ? 'הסר ממועדפים' : 'הוסף למועדפים'} aria-pressed={note.pinned} onClick={() => patch({ pinned: !note.pinned })}><IconPin size={21} filled={note.pinned} /></button>
          </div>
          {!isNew && <button className="glass-btn solo danger" aria-label="מחק" onClick={remove}><IconTrash size={21} /></button>}
        </div>
      }>
      <div className={`doc pw-doc${savedClass(savedAt)}`} data-color="white">
        <div className="pw-hero">
          <span className="pw-mono big" style={{ '--h': hue } as React.CSSProperties} aria-hidden="true">{note.title.trim() ? letter : <IconLock size={30} />}</span>
          <label className="pw-title-wrap"><span className="sr-only">שם השירות</span>
            <input className="pw-title" value={note.title} placeholder="שם השירות" autoFocus={isNew} autoComplete="off" spellCheck={false} enterKeyHint="next"
              onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <div className="doc-meta">{isNew ? 'חדש' : `נערך ${new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(note.updated_at))}`}</div>
        </div>

        <div className="card pw-fields">
          {note.items.map((f) => {
            const hidden = f.secret && !shown.includes(f.id)
            return (
              <div key={f.id} className={`pw-field item-in${f.secret ? ' secret' : ''}`}>
                <div className="pw-field-main">
                  <label className="pw-label"><span className="sr-only">שם השדה</span>
                    <input value={f.label ?? ''} placeholder={f.secret ? 'שדה סודי' : 'שם השדה'} autoComplete="off" spellCheck={false}
                      autoFocus={fresh === f.id} onChange={(e) => patchField(f.id, { label: e.target.value })} />
                  </label>
                  {hidden && f.text ? (
                    <button type="button" className="pw-masked" aria-label={`${f.label || 'סיסמה'} מוסתרת, הקש להצגה`} onClick={() => toggle(f.id)}>{MASK}</button>
                  ) : <label className="pw-value"><span className="sr-only">{f.label || 'ערך'}</span>
                    <input type={hidden ? 'password' : 'text'} value={f.text} dir="ltr" placeholder={f.secret ? 'סיסמה' : '—'}
                      autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true"
                      onChange={(e) => patchField(f.id, { text: e.target.value })} />
                  </label>}
                </div>
                <div className="pw-actions">
                  {f.secret && (
                    <button type="button" className="pw-act" aria-label={hidden ? 'הצג' : 'הסתר'} aria-pressed={!hidden} onClick={() => toggle(f.id)}>
                      {hidden ? <IconEye size={19} /> : <IconEyeOff size={19} />}
                    </button>
                  )}
                  <CopyButton className="pw-act copy" value={f.text} label={`העתק ${f.label || 'ערך'}`} done={`${f.secret ? '🔑' : '📋'} ${f.label || 'הערך'} הועתק`} icon={<IconCopy size={18} />} />
                  <button type="button" className="pw-act ghost" aria-label={`מחק את השדה ${f.label ?? ''}`} onClick={() => patch({ items: note.items.filter((x) => x.id !== f.id) })}><IconClose size={16} /></button>
                </div>
                {f.secret && !f.text && (
                  <div className="pw-gen-row"><button type="button" className="pw-gen" onClick={() => generate(f.id)}><IconWand size={16} />צור סיסמה חזקה</button></div>
                )}
              </div>
            )
          })}
          <div className="pw-add">
            <button type="button" onClick={() => addField(false)}><IconPlus size={16} />שדה</button>
            <button type="button" onClick={() => addField(true)}><IconLock size={16} />שדה סודי</button>
          </div>
        </div>

        <label className="pw-notes"><span>הערות</span>
          <textarea value={note.body} placeholder="שאלות אבטחה, קוד גיבוי, כל מה שחשוב לזכור…" dir={note.body.trim() ? "auto" : "rtl"} rows={3}
            onChange={(e) => patch({ body: e.target.value })} />
        </label>
        <p className="pw-private"><IconLock size={14} />הסיסמאות מוסתרות כברירת מחדל ונשמרות רק בחשבון שלך.</p>
      </div>
    </Page>
  )
}

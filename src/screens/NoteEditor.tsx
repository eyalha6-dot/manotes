import { useEffect, useRef, useState } from 'react'
import type { ListItem, Note, NoteColor } from '../types'
import { useSheetDismiss } from '../components/Sheet'
import { Page } from '../components/Page'
import { AutoText } from '../components/AutoText'
import { SwipeRow } from '../components/SwipeRow'
import { StarButton, starredFirst } from '../components/StarButton'
import { htmlEmpty, sanitize, toHtml } from '../richtext'
import { IconBack, IconBullets, IconCheck, IconClose, IconNumbers, IconPalette, IconPin, IconPlus, IconText, IconTrash } from '../components/Icons'
import { toast } from '../components/Toast'
import { deleteNote, getState, saveNote, useJustSaved } from '../store'
import { nowIso, uid, savedClass } from '../util'

export const COLORS: { id: NoteColor; label: string }[] = [
  { id: 'white', label: 'לבן' }, { id: 'green', label: 'ירוק' }, { id: 'amber', label: 'כתום' },
  { id: 'blue', label: 'כחול' }, { id: 'pink', label: 'ורוד' }
]

export function newNote(kind: Note['kind']): Note {
  return { id: uid(), kind, title: '', body: '', items: [], color: 'white', pinned: false, deleted: false, created_at: nowIso(), updated_at: nowIso() }
}

type Panel = null | 'format' | 'color'

const FORMATS: { label: string; cmd: string; arg?: string; cls?: string }[] = [
  { label: 'כותרת', cmd: 'formatBlock', arg: 'h2', cls: 'f-title' },
  { label: 'כותרת משנה', cmd: 'formatBlock', arg: 'h3', cls: 'f-sub' },
  { label: 'טקסט', cmd: 'formatBlock', arg: 'div', cls: 'f-body' }
]
const STYLES: { label: string; cmd: string; aria: string; style?: React.CSSProperties }[] = [
  { label: 'B', cmd: 'bold', aria: 'מודגש', style: { fontWeight: 800 } },
  { label: 'I', cmd: 'italic', aria: 'נטוי', style: { fontStyle: 'italic', fontFamily: 'Georgia, serif' } },
  { label: 'U', cmd: 'underline', aria: 'קו תחתון', style: { textDecoration: 'underline' } },
  { label: 'S', cmd: 'strikeThrough', aria: 'קו חוצה', style: { textDecoration: 'line-through' } }
]

export function NoteEditor({ note: initial, onClose }: { note: Note; onClose: () => void }) {
  const [isNew] = useState(() => !getState().notes.some((n) => n.id === initial.id))
  const [note, setNote] = useState<Note>(initial)
  const [newItem, setNewItem] = useState('')
  const [panel, setPanel] = useState<Panel>(null)
  const [checking, setChecking] = useState<string[]>([])
  const [active, setActive] = useState<Record<string, boolean>>({})
  const savedAt = useJustSaved(initial.id)
  const { leaving, dismiss } = useSheetDismiss(onClose)
  const bodyRef = useRef<HTMLDivElement>(null)
  const isList = note.kind === 'list'
  const empty = !note.title.trim() && (isList ? note.items.length === 0 : htmlEmpty(note.body)) && !newItem.trim()

  // Fill the editor once; after that the DOM is the source of truth (keeps the caret steady).
  useEffect(() => { if (bodyRef.current) bodyRef.current.innerHTML = toHtml(initial.body) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave (debounced) so nothing is lost even if the app is closed mid-typing.
  useEffect(() => {
    if (empty || note === initial) return // just opening a note must not change its date or order
    const t = setTimeout(() => saveNote(note), 600)
    return () => clearTimeout(t)
  }, [note, empty, initial])

  // Leaving without Save/Back (on the computer: picking another note or screen) still keeps what was written.
  const closing = useRef(false)
  const latest = useRef({ note, newItem })
  latest.current = { note, newItem }
  useEffect(() => () => {
    if (closing.current) return
    const { note: n, newItem: extra } = latest.current
    const t = extra.trim()
    const items = t ? [{ id: uid(), text: t, done: false }, ...n.items] : n.items
    const body = n.kind === 'list' ? n.body : (htmlEmpty(n.body) ? '' : sanitize(n.body))
    const pick = (x: Note) => JSON.stringify([x.title, x.kind === 'list' ? '' : x.body, x.items, x.color, x.pinned])
    const next = { ...n, body, items }
    if (!next.title.trim() && !items.length && !body) return
    if (pick(next) !== pick({ ...initial, body: initial.kind === 'list' ? initial.body : (htmlEmpty(initial.body) ? '' : sanitize(initial.body)) })) saveNote(next, { quiet: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Which styles apply at the caret (to light up the toolbar buttons).
  useEffect(() => {
    const onSel = () => {
      if (!bodyRef.current?.contains(document.getSelection()?.anchorNode ?? null)) return
      const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase()
      setActive({ bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'), insertUnorderedList: document.queryCommandState('insertUnorderedList'),
        insertOrderedList: document.queryCommandState('insertOrderedList'), h2: block === 'h2', h3: block === 'h3', div: block !== 'h2' && block !== 'h3' })
    }
    document.addEventListener('selectionchange', onSel)
    return () => document.removeEventListener('selectionchange', onSel)
  }, [])

  const current = (): Note => {
    const t = newItem.trim()
    const body = !isList && bodyRef.current ? sanitize(bodyRef.current.innerHTML) : note.body
    return { ...note, body: htmlEmpty(body) ? '' : body, items: t ? [{ id: uid(), text: t, done: false }, ...note.items] : note.items }
  }
  function done() {
    closing.current = true
    if (!empty) { saveNote(current()); toast(isList ? 'הרשימה נשמרה' : 'הפתק נשמר') }
    dismiss()
  }
  /** Back / edge swipe: keep what was written (never lose text). */
  function back() {
    closing.current = true
    if (!empty) saveNote(current())
    dismiss()
  }
  /** Discard a brand-new note. */
  function discard() {
    closing.current = true
    if (getState().notes.some((n) => n.id === note.id)) deleteNote(note.id)
    dismiss()
  }
  const patch = (p: Partial<Note>) => setNote((n) => ({ ...n, ...p }))
  const patchItem = (id: string, p: Partial<ListItem>) => patch({ items: note.items.map((i) => (i.id === id ? { ...i, ...p } : i)) })

  /** Check animation first (burst + strike-through), then the item moves to "סומנו". */
  function checkItem(id: string) {
    if (checking.includes(id)) return
    setChecking((c) => [...c, id])
    navigator.vibrate?.(8)
    setTimeout(() => {
      setChecking((c) => c.filter((x) => x !== id))
      setNote((n) => ({ ...n, items: n.items.map((i) => (i.id === id ? { ...i, done: true } : i)) }))
    }, 640)
  }

  function addItem() {
    const text = newItem.trim()
    if (!text) return
    patch({ items: [{ id: uid(), text, done: false }, ...note.items] })
    setNewItem('')
  }
  /** Swipe-to-delete for one task, with undo (works even after the note was closed). */
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])
  function removeItem(id: string) {
    const idx = note.items.findIndex((x) => x.id === id)
    const it = note.items[idx]
    if (!it) return
    setNote((n) => ({ ...n, items: n.items.filter((x) => x.id !== id) }))
    const put = (items: ListItem[]) => { const out = items.filter((x) => x.id !== it.id); out.splice(Math.min(idx, out.length), 0, it); return out }
    toast('המשימה נמחקה', () => {
      if (alive.current) setNote((n) => ({ ...n, items: put(n.items) }))
      else { const cur = getState().notes.find((n) => n.id === note.id); if (cur) saveNote({ ...cur, items: put(cur.items) }) }
    })
  }
  function remove() {
    closing.current = true
    deleteNote(note.id)
    toast(isList ? 'הרשימה נמחקה' : 'הפתק נמחק', () => saveNote({ ...current(), deleted: false }))
    dismiss()
  }
  function exec(cmd: string, arg?: string) {
    const el = bodyRef.current
    if (!el) return
    if (!el.contains(document.getSelection()?.anchorNode ?? null)) {
      el.focus()
      const r = document.createRange(); r.selectNodeContents(el); r.collapse(false)
      const sel = document.getSelection(); sel?.removeAllRanges(); sel?.addRange(r)
    }
    document.execCommand(cmd, false, arg ? `<${arg}>` : undefined)
    patch({ body: el.innerHTML })
    document.dispatchEvent(new Event('selectionchange'))
  }
  // Keep the caret in the text while tapping toolbar buttons (so iOS keeps the keyboard open).
  const keepFocus = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault()

  const open = starredFirst(note.items.filter((i) => !i.done))
  const doneItems = note.items.filter((i) => i.done)
  const edited = new Date(note.updated_at)

  return (
    <Page label={isList ? 'רשימה' : 'פתק'} onBack={back} leaving={leaving}
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={back}><IconBack size={22} /></button>
        <div className="glass-group">
          {isNew && <button className="glass-btn" aria-label="מחק טיוטה" onClick={discard}><IconTrash size={20} /></button>}
          <button className="done-btn" onClick={done}>שמור</button>
        </div>
      </>}
      toolbar={<>
        {panel === 'format' && !isList && (
          <div className="format-panel" onPointerDown={keepFocus} onMouseDown={keepFocus}>
            <div className="format-row">
              {FORMATS.map((f) => <button key={f.label} className={`fmt ${f.cls}`} aria-pressed={!!active[f.arg!]} onClick={() => exec(f.cmd, f.arg)}>{f.label}</button>)}
            </div>
            <div className="format-row">
              <div className="fmt-group">
                {STYLES.map((f) => <button key={f.cmd} className="fmt sq" aria-label={f.aria} aria-pressed={!!active[f.cmd]} style={f.style} onClick={() => exec(f.cmd)}>{f.label}</button>)}
              </div>
              <div className="fmt-group">
                <button className="fmt sq" aria-label="רשימת תבליטים" aria-pressed={!!active.insertUnorderedList} onClick={() => exec('insertUnorderedList')}><IconBullets size={20} /></button>
                <button className="fmt sq" aria-label="רשימה ממוספרת" aria-pressed={!!active.insertOrderedList} onClick={() => exec('insertOrderedList')}><IconNumbers size={20} /></button>
              </div>
            </div>
          </div>
        )}
        {panel === 'color' && (
          <div className="format-panel">
            <div className="swatches" role="group" aria-label="צבע">
              {COLORS.map((c) => (
                <button key={c.id} className="swatch" aria-label={c.label} aria-pressed={note.color === c.id} style={{ background: `var(--c-${c.id})` }} onClick={() => patch({ color: c.id })}>
                  {note.color === c.id && <IconCheck size={14} />}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="toolbar-row">
          <div className="glass-group">
            {!isList && <button className="glass-btn" aria-label="עיצוב טקסט" aria-expanded={panel === 'format'} onPointerDown={keepFocus} onMouseDown={keepFocus}
              onClick={() => setPanel((p) => (p === 'format' ? null : 'format'))}><IconText size={22} /></button>}
            {isList && <button className="glass-btn" aria-label="הוסף משימה" onClick={() => {
              const el = document.querySelector<HTMLTextAreaElement>('.page:not(.leaving) .add-row textarea')
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.focus({ preventScroll: true })
            }}><IconPlus size={22} /></button>}
            <button className="glass-btn" aria-label="צבע" aria-expanded={panel === 'color'} onClick={() => setPanel((p) => (p === 'color' ? null : 'color'))}><IconPalette size={22} /></button>
            <button className={`glass-btn${note.pinned ? ' on' : ''}`} aria-label={note.pinned ? 'בטל הצמדה' : 'הצמד למעלה'} aria-pressed={note.pinned} onClick={() => patch({ pinned: !note.pinned })}><IconPin size={21} filled={note.pinned} /></button>
          </div>
          {!isNew && <button className="glass-btn solo danger" aria-label="מחק" onClick={remove}><IconTrash size={21} /></button>}
        </div>
      </>}>
      <div className={`doc${savedClass(savedAt)}`} data-color={note.color}>
        <div className="doc-meta">{isNew ? 'חדש' : `נערך ${new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(edited)}`}</div>
        <label><span className="sr-only">כותרת</span>
          <textarea rows={1} className="doc-title" value={note.title} placeholder={isList ? 'שם הרשימה' : 'כותרת'} autoFocus={isNew} enterKeyHint="next"
            onChange={(e) => { patch({ title: e.target.value.replace(/\n/g, ' ') }); e.target.style.height = 'auto'; e.target.style.height = `${e.target.scrollHeight}px` }}
            ref={(el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` } }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (bodyRef.current ?? (e.currentTarget.closest('.doc')?.querySelector('.list-edit-row textarea') as HTMLElement | null))?.focus() } }} />
        </label>

        {!isList ? (
          <div ref={bodyRef} className="doc-body" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="תוכן"
            data-placeholder="כתוב כאן…" dir="auto" onInput={(e) => patch({ body: (e.target as HTMLDivElement).innerHTML })}
            onFocus={() => setPanel((p) => (p === 'color' ? null : p))} />
        ) : (
          <div className="list doc-list">
            <div className="list-edit-row add-row">
              <span className="circle-check add" aria-hidden="true"><IconPlus size={15} /></span>
              <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">משימה חדשה</span>
                <AutoText className="item-input" value={newItem} placeholder="הוסף משימה…" enterKeyHint="enter"
                  onChange={(e) => setNewItem(e.target.value)} onEnter={addItem} onBlur={addItem} /></label>
            </div>
            {open.map((i) => (
              <SwipeRow key={i.id} onDelete={() => removeItem(i.id)}>
              <div className={`list-edit-row item-in${checking.includes(i.id) ? ' checking' : ''}`}>
                <button className={`circle-check${checking.includes(i.id) ? ' on burst' : ''}`} aria-label={`סמן: ${i.text}`} onClick={() => checkItem(i.id)}>
                  {checking.includes(i.id) && <IconCheck size={16} />}
                </button>
                {checking.includes(i.id)
                  ? <span className="item-text item-text-check">{i.text}</span>
                  : <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">פריט</span>
                      <AutoText className="item-input" value={i.text} onChange={(e) => patchItem(i.id, { text: e.target.value })} /></label>}
                {!checking.includes(i.id) && <StarButton on={!!i.star} text={i.text} onToggle={() => { navigator.vibrate?.(8); patchItem(i.id, { star: !i.star }) }} />}
                <button className="icon-btn ghost small" aria-label={`מחק: ${i.text}`} onClick={() => patch({ items: note.items.filter((x) => x.id !== i.id) })}><IconClose size={18} /></button>
              </div>
              </SwipeRow>
            ))}
            {doneItems.length > 0 && (
              <>
                <div className="done-head">
                  <span>סומנו ({doneItems.length})</span>
                  <button className="link" onClick={() => patch({ items: open })}>נקה מסומנים</button>
                </div>
                {doneItems.map((i) => (
                  <SwipeRow key={i.id} onDelete={() => removeItem(i.id)} deleteLabel={i.text}>
                  <div className="list-edit-row done item-in">
                    <button className="circle-check on" aria-label={`בטל סימון: ${i.text}`} onClick={() => patchItem(i.id, { done: false })}><IconCheck size={16} /></button>
                    <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">פריט</span><AutoText className="item-input" value={i.text} onChange={(e) => patchItem(i.id, { text: e.target.value })} /></label>
                  </div>
                  </SwipeRow>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </Page>
  )
}

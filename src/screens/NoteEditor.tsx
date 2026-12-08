import { useEffect, useRef, useState } from 'react'
import type { ListItem, Note, NoteColor } from '../types'
import { Sheet } from '../components/Sheet'
import { IconCheck, IconClose, IconPin, IconTrash } from '../components/Icons'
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

export function NoteEditor({ note: initial, onClose }: { note: Note; onClose: () => void }) {
  const isNew = !getState().notes.some((n) => n.id === initial.id)
  const [note, setNote] = useState<Note>(initial)
  const [newItem, setNewItem] = useState('')
  const focusId = useRef<string | null>(null)
  const savedAt = useJustSaved(initial.id)
  const empty = !note.title.trim() && !note.body.trim() && note.items.length === 0

  // autosave (debounced) so nothing is lost
  useEffect(() => {
    if (empty) return
    const t = setTimeout(() => saveNote(note), 500)
    return () => clearTimeout(t)
  }, [note, empty])

  function close() {
    if (!empty) saveNote(note)
    onClose()
  }
  const patch = (p: Partial<Note>) => setNote((n) => ({ ...n, ...p }))
  const patchItem = (id: string, p: Partial<ListItem>) => patch({ items: note.items.map((i) => (i.id === id ? { ...i, ...p } : i)) })

  function addItem() {
    const text = newItem.trim()
    if (!text) return
    patch({ items: [...note.items, { id: uid(), text, done: false }] })
    setNewItem('')
  }

  function remove() {
    if (!isNew || !empty) {
      deleteNote(note.id)
      toast(note.kind === 'list' ? 'הרשימה נמחקה' : 'הפתק נמחק', () => saveNote({ ...note, deleted: false }))
    }
    onClose()
  }

  const open = note.items.filter((i) => !i.done)
  const done = note.items.filter((i) => i.done)

  return (
    <Sheet full title={note.kind === 'list' ? (isNew ? 'רשימה חדשה' : 'רשימה') : (isNew ? 'פתק חדש' : 'פתק')} onClose={close}
      actions={<button className="icon-btn ghost" aria-label={note.pinned ? 'בטל הצמדה' : 'הצמד למעלה'} aria-pressed={note.pinned} onClick={() => patch({ pinned: !note.pinned })} style={{ color: note.pinned ? 'var(--accent)' : undefined }}><IconPin filled={note.pinned} /></button>}>
      <label className="field">
        <span className="sr-only">כותרת</span>
        <input className={`input big${savedClass(savedAt)}`} value={note.title} onChange={(e) => patch({ title: e.target.value })} placeholder="כותרת" autoFocus={isNew} />
      </label>

      {note.kind === 'note' ? (
        <label className="field">
          <span className="sr-only">תוכן</span>
          <textarea className="input" value={note.body} onChange={(e) => patch({ body: e.target.value })} placeholder="כתוב כאן…" style={{ background: `var(--c-${note.color})` }} />
        </label>
      ) : (
        <>
          <div className="card list">
            {open.map((i) => (
              <div key={i.id} className="list-edit-row">
                <button className="circle-check" aria-label={`סמן: ${i.text}`} onClick={() => patchItem(i.id, { done: true })} />
                <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">פריט</span>
                  <input type="text" value={i.text} ref={(el) => { if (el && focusId.current === i.id) { el.focus(); focusId.current = null } }}
                    onChange={(e) => patchItem(i.id, { text: e.target.value })} /></label>
                <button className="icon-btn ghost" aria-label={`מחק: ${i.text}`} onClick={() => patch({ items: note.items.filter((x) => x.id !== i.id) })}><IconClose size={20} /></button>
              </div>
            ))}
            <div className="list-edit-row">
              <span className="circle-check" aria-hidden="true" style={{ borderStyle: 'dashed' }} />
              <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">פריט חדש</span>
                <input type="text" value={newItem} placeholder="הוסף פריט…" enterKeyHint="enter"
                  onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addItem() } }} onBlur={addItem} /></label>
            </div>
          </div>
          {done.length > 0 && (
            <section className="section">
              <div className="section-head">
                <h3 className="section-label">סומנו ({done.length})</h3>
                <button className="link" onClick={() => patch({ items: open })}>נקה מסומנים</button>
              </div>
              <div className="card list">
                {done.map((i) => (
                  <div key={i.id} className="list-edit-row done">
                    <button className="circle-check on" aria-label={`בטל סימון: ${i.text}`} onClick={() => patchItem(i.id, { done: false })}><IconCheck size={16} /></button>
                    <label style={{ flex: 1, display: 'flex' }}><span className="sr-only">פריט</span><input type="text" value={i.text} onChange={(e) => patchItem(i.id, { text: e.target.value })} /></label>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <div className="field">
        <span>צבע</span>
        <div className="swatches" role="group" aria-label="צבע">
          {COLORS.map((c) => (
            <button key={c.id} className="swatch" aria-label={c.label} aria-pressed={note.color === c.id} style={{ background: `var(--c-${c.id})` }} onClick={() => patch({ color: c.id })} />
          ))}
        </div>
      </div>
      <button className="btn danger" onClick={remove} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><IconTrash size={20} />מחק</button>
    </Sheet>
  )
}

import { useState } from 'react'
import type { Note } from '../types'
import { IconCheck, IconList, IconNote, IconPin, IconPlus, IconSearch } from '../components/Icons'
import { useJustSaved, useStore } from '../store'
import { savedClass } from '../util'

type Filter = 'all' | 'list' | 'note' | 'pinned'

export function NoteCard({ n, onOpen }: { n: Note; onOpen: () => void }) {
  const doneCount = n.items.filter((i) => i.done).length
  const saved = useJustSaved(n.id)
  const shown = [...n.items.filter((i) => !i.done), ...n.items.filter((i) => i.done)].slice(0, 5)
  return (
    <button className={`note-card${savedClass(saved)}`} style={{ background: `var(--c-${n.color})` }} onClick={onOpen}>
      <h3><span>{n.title || (n.kind === 'list' ? 'רשימה' : 'פתק')}</span>{n.pinned && <span style={{ color: 'var(--accent)' }}><IconPin filled size={18} aria-hidden={false} role="img" aria-label="מוצמד" /></span>}</h3>
      {n.kind === 'note' ? (n.body && <p>{n.body}</p>) : (
        <>
          {n.items.length > 0 && <div className="progress" aria-label={`${doneCount} מתוך ${n.items.length}`} role="img"><div style={{ width: `${(doneCount / n.items.length) * 100}%` }} /></div>}
          {shown.map((i) => (
            <span key={i.id} className={`note-item${i.done ? ' done' : ''}`}><span className="box">{i.done && <IconCheck size={12} />}</span>{i.text}</span>
          ))}
          {n.items.length > 5 && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-2)' }}>+ עוד {n.items.length - 5}</span>}
          {n.items.length === 0 && <span style={{ fontSize: 15, color: 'var(--muted)' }}>רשימה ריקה</span>}
        </>
      )}
    </button>
  )
}

export function NotesScreen({ onNew, onOpen }: { onNew: (kind: Note['kind']) => void; onOpen: (n: Note) => void }) {
  const notes = useStore((s) => s.notes)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [choosing, setChoosing] = useState(false)

  const needle = q.trim().toLowerCase()
  const shown = notes
    .filter((n) => !n.deleted)
    .filter((n) => filter === 'all' || (filter === 'pinned' ? n.pinned : n.kind === filter))
    .filter((n) => !needle || [n.title, n.body, ...n.items.map((i) => i.text)].some((t) => t.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: 'הכל' }, { id: 'list', label: 'רשימות' }, { id: 'note', label: 'פתקים' }, { id: 'pinned', label: 'מוצמדים' }
  ]

  return (
    <>
      <header className="header">
        <h1>פתקים</h1>
        <button className="icon-btn" aria-label="פתק או רשימה חדשים" aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}><IconPlus /></button>
      </header>
      {choosing && (
        <div className="two">
          <button className="btn plain" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 56 }} onClick={() => { setChoosing(false); onNew('list') }}><IconList size={22} />רשימה</button>
          <button className="btn plain" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 56 }} onClick={() => { setChoosing(false); onNew('note') }}><IconNote size={22} />פתק</button>
        </div>
      )}
      <label className="search">
        <IconSearch size={20} style={{ color: 'var(--muted)' }} />
        <span className="sr-only">חיפוש</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש בפתקים וברשימות" />
      </label>
      <div className="chips" role="group" aria-label="סינון">
        {chips.map((c) => <button key={c.id} className="chip" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>{c.label}</button>)}
      </div>
      {shown.length
        ? <div className="notes-grid">{shown.map((n) => <NoteCard key={n.id} n={n} onOpen={() => onOpen(n)} />)}</div>
        : <p className="empty">{needle ? 'לא נמצא כלום.' : 'עוד אין כאן פתקים.\nלחץ על + כדי להתחיל.'}</p>}
    </>
  )
}

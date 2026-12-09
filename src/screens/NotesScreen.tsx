import { useState } from 'react'
import type { Note } from '../types'
import { IconList, IconNote, IconPlus, IconSearch } from '../components/Icons'
import { toPlain } from '../richtext'
import { useJustSaved, useStore } from '../store'
import { savedClass } from '../util'

type Filter = 'all' | 'list' | 'note' | 'pinned'

function shortDate(iso: string) {
  const d = new Date(iso), now = new Date()
  if (d.toDateString() === now.toDateString()) return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(d)
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return 'אתמול'
  if (now.getTime() - d.getTime() < 6 * 86_400_000) return new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(d)
  return new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}

export function NoteRow({ n, onOpen, selected }: { n: Note; onOpen: () => void; selected?: boolean }) {
  const saved = useJustSaved(n.id)
  const doneCount = n.items.filter((i) => i.done).length
  const preview = n.kind === 'list'
    ? (n.items.length ? `${doneCount}/${n.items.length} · ${n.items.filter((i) => !i.done).map((i) => i.text).join(', ') || 'הכל סומן'}` : 'רשימה ריקה')
    : (toPlain(n.body).replace(/\s+/g, ' ').trim() || 'אין טקסט נוסף')
  return (
    <button className={`note-row${savedClass(saved)}`} aria-current={selected ? 'true' : undefined} onClick={onOpen}>
      {n.color !== 'white' && <span className="note-dot" style={{ background: `var(--c-${n.color}-ink, var(--c-${n.color}))` }} aria-hidden="true" />}
      <span className="note-row-main">
        <span className="note-row-title">
          {n.kind === 'list' && <IconList size={17} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
          <span>{n.title || (n.kind === 'list' ? 'רשימה' : 'פתק')}</span>
        </span>
        <span className="note-row-sub"><span className="note-row-date">{shortDate(n.updated_at)}</span><span className="note-row-preview">{preview}</span></span>
      </span>
    </button>
  )
}

function groupLabel(iso: string) {
  const d = new Date(iso), now = new Date()
  const days = (now.getTime() - d.getTime()) / 86_400_000
  if (days < 7) return 'השבוע'
  if (days < 30) return '30 הימים האחרונים'
  return new Intl.DateTimeFormat('he-IL', d.getFullYear() === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' }).format(d)
}

function groups(list: Note[]): [string, Note[]][] {
  const out = new Map<string, Note[]>()
  for (const n of list) {
    const k = n.pinned ? 'מוצמדים' : groupLabel(n.updated_at)
    out.set(k, [...(out.get(k) ?? []), n])
  }
  return [...out]
}

export function NotesScreen({ onNew, onOpen, selectedId }: { onNew: (kind: Note['kind']) => void; onOpen: (n: Note) => void; selectedId?: string }) {
  const notes = useStore((s) => s.notes)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [choosing, setChoosing] = useState(false)

  const needle = q.trim().toLowerCase()
  const shown = notes
    .filter((n) => !n.deleted)
    .filter((n) => filter === 'all' || (filter === 'pinned' ? n.pinned : n.kind === filter))
    .filter((n) => !needle || [n.title, toPlain(n.body), ...n.items.map((i) => i.text)].some((t) => t.toLowerCase().includes(needle)))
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
        ? groups(shown).map(([label, items]) => (
            <section key={`${filter}-${label}`} className="section swap-in">
              <h2 className="group-title">{label}</h2>
              <div className={`card grouped${label === 'מוצמדים' ? ' loop-stroke' : ''}`}>{items.map((n) => <NoteRow key={n.id} n={n} selected={n.id === selectedId} onOpen={() => onOpen(n)} />)}</div>
            </section>
          ))
        : <p className="empty">{needle ? 'לא נמצא כלום.' : 'עוד אין כאן פתקים.\nלחץ על + כדי להתחיל.'}</p>}
      <p className="count-line">{shown.length ? `${shown.length} ${shown.length === 1 ? 'פריט' : 'פריטים'}` : ''}</p>
    </>
  )
}

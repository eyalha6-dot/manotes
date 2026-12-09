import { useState } from 'react'
import type { Note } from '../types'
import { IconKey, IconList, IconLock, IconNote, IconPlus, IconSearch, IconUserSm } from '../components/Icons'
import { CopyButton } from '../components/CopyButton'
import { isPassword, letterOf, loginField, monogram, searchable, secretField, siteField } from '../passwords'
import { toPlain } from '../richtext'
import { useJustSaved, useStore } from '../store'
import { savedClass } from '../util'

type Filter = 'all' | 'list' | 'note' | 'pinned' | 'password'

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

/** A password entry: monogram, name, login, and one-tap copy for the login and the password. */
export function PasswordRow({ n, onOpen, selected }: { n: Note; onOpen: () => void; selected?: boolean }) {
  const saved = useJustSaved(n.id)
  const login = loginField(n), secret = secretField(n), site = siteField(n)
  const { letter, hue } = monogram(n.title)
  const name = n.title || 'ללא שם'
  return (
    <div className={`pw-row${savedClass(saved)}`} aria-current={selected ? 'true' : undefined}>
      <button className="pw-row-open" onClick={onOpen} aria-label={`${name}${login ? `, ${login.text}` : ''}`}>
        <span className="pw-mono" style={{ '--h': hue } as React.CSSProperties} aria-hidden="true">{letter}</span>
        <span className="note-row-main">
          <span className="note-row-title"><span>{name}</span></span>
          <span className="note-row-sub"><span className="note-row-preview" dir="auto">{login?.text || site?.text.replace(/^https?:\/\//, '') || 'אין שם משתמש'}</span></span>
        </span>
      </button>
      <div className="pw-quick">
        {login ? <CopyButton className="pw-act" value={login.text} label={`העתק שם משתמש של ${name}`} done="👤 שם המשתמש הועתק" icon={<IconUserSm size={19} />} /> : <span className="pw-act-space" aria-hidden="true" />}
        {secret && <CopyButton className="pw-act key" value={secret.text} label={`העתק סיסמה של ${name}`} done={`🔑 הסיסמה של ${name} הועתקה`} icon={<IconKey size={19} />} />}
      </div>
    </div>
  )
}

function letterGroups(list: Note[]): [string, Note[]][] {
  const fav = list.filter((n) => n.pinned)
  const rest = [...list.filter((n) => !n.pinned)].sort((a, b) => a.title.localeCompare(b.title, 'he', { sensitivity: 'base' }))
  const out = new Map<string, Note[]>()
  if (fav.length) out.set('מועדפים', [...fav].sort((a, b) => a.title.localeCompare(b.title, 'he')))
  // A few entries read best as one card; a long list gets A–Z / א–ת sections like Contacts.
  if (list.length <= 12) { if (rest.length) out.set(fav.length ? 'כל הסיסמאות' : '', rest); return [...out] }
  for (const n of rest) { const k = letterOf(n.title); out.set(k, [...(out.get(k) ?? []), n]) }
  return [...out]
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

const FILTER_KEY = 'manotes:notes-filter'

export function NotesScreen({ onNew, onOpen, selectedId }: { onNew: (kind: Note['kind']) => void; onOpen: (n: Note) => void; selectedId?: string }) {
  const notes = useStore((s) => s.notes)
  const [q, setQ] = useState('')
  const [filter, setFilterState] = useState<Filter>(() => (sessionStorage.getItem(FILTER_KEY) as Filter) || 'all')
  const setFilter = (f: Filter) => { sessionStorage.setItem(FILTER_KEY, f); setFilterState(f) }
  const [choosing, setChoosing] = useState(false)

  const needle = q.trim().toLowerCase()
  const pwMode = filter === 'password'
  const live = notes.filter((n) => !n.deleted)
  const passwords = live.filter(isPassword)
  const notesCount = live.length - passwords.length
  // Passwords live only in their own category: never mixed into the other lists.
  const shown = (pwMode ? passwords : live.filter((n) => !isPassword(n)))
    .filter((n) => pwMode || filter === 'all' || (filter === 'pinned' ? n.pinned : n.kind === filter))
    .filter((n) => !needle || (isPassword(n) ? searchable(n) : [n.title, toPlain(n.body), ...n.items.map((i) => i.text)]).some((t) => t.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))

  const chips: { id: Filter; label: string }[] = [
    { id: 'all', label: 'הכל' }, { id: 'list', label: 'רשימות' }, { id: 'note', label: 'פתקים' }, { id: 'pinned', label: 'מוצמדים' }
  ]
  const sections = pwMode ? letterGroups(shown) : groups(shown)

  return (
    <>
      <header className="header">
        <h1>{pwMode ? 'סיסמאות' : 'פתקים'}</h1>
        {pwMode
          ? <button className="icon-btn" aria-label="סיסמה חדשה" onClick={() => onNew('password')}><IconPlus /></button>
          : <button className="icon-btn" aria-label="פתק או רשימה חדשים" aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}><IconPlus /></button>}
      </header>
      <div className="section-switch" role="tablist" aria-label="חלק" data-on={pwMode ? 'pw' : 'notes'}>
        <span className="section-switch-pill" aria-hidden="true" />
        <button role="tab" aria-selected={!pwMode} onClick={() => { if (pwMode) { setFilter('all'); setQ('') } }}>
          <IconNote size={19} /><span>פתקים</span><small>{notesCount}</small>
        </button>
        <button role="tab" aria-selected={pwMode} onClick={() => { if (!pwMode) { setFilter('password'); setQ(''); setChoosing(false) } }}>
          <IconLock size={18} /><span>סיסמאות</span><small>{passwords.length}</small>
        </button>
      </div>
      {choosing && !pwMode && (
        <div className="new-choose">
          <button className="btn plain" onClick={() => { setChoosing(false); onNew('list') }}><IconList size={22} />רשימה</button>
          <button className="btn plain" onClick={() => { setChoosing(false); onNew('note') }}><IconNote size={22} />פתק</button>
        </div>
      )}
      <label className="search">
        <IconSearch size={20} style={{ color: 'var(--muted)' }} />
        <span className="sr-only">חיפוש</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={pwMode ? 'חיפוש לפי שירות, משתמש או אתר' : 'חיפוש בפתקים וברשימות'} />
      </label>
      {!pwMode && <div className="chips" role="group" aria-label="סינון">
        {chips.map((c) => <button key={c.id} className="chip" aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>{c.label}</button>)}
      </div>}
      {pwMode && !needle && passwords.length > 0 && (
        <button className="pw-add-btn swap-in" onClick={() => onNew('password')}>
          <span className="pw-add-ico" aria-hidden="true"><IconPlus size={20} /></span>
          <span className="pw-add-main"><strong>הוסף סיסמה</strong><span>שם השירות, שם משתמש וסיסמה</span></span>
        </button>
      )}
      {pwMode && passwords.length > 0 && !needle && (
        <p className="pw-tip swap-in">הקשה אחת מעתיקה: <IconKey size={15} /> סיסמה · <IconUserSm size={15} /> שם משתמש</p>
      )}
      {shown.length
        ? sections.map(([label, items]) => (
            <section key={`${filter}-${label}`} className="section swap-in">
              {label && <h2 className={`group-title${pwMode && label.length === 1 ? ' letter' : ''}`}>{label}</h2>}
              <div className={`card grouped${label === 'מוצמדים' ? ' loop-stroke' : ''}`}>
                {items.map((n) => isPassword(n)
                  ? <PasswordRow key={n.id} n={n} selected={n.id === selectedId} onOpen={() => onOpen(n)} />
                  : <NoteRow key={n.id} n={n} selected={n.id === selectedId} onOpen={() => onOpen(n)} />)}
              </div>
            </section>
          ))
        : pwMode
          ? (needle ? <p className="empty">לא נמצאה סיסמה.</p> : (
              <div className="pw-empty swap-in">
                <span className="pw-folder-ico big" aria-hidden="true"><IconLock size={30} /></span>
                <strong>עוד אין סיסמאות</strong>
                <span>שמור כאן שם משתמש וסיסמה לכל שירות,{'\n'}ותעתיק אותם בלחיצה אחת.</span>
                <button className="btn primary" onClick={() => onNew('password')}><IconPlus size={18} />סיסמה חדשה</button>
              </div>
            ))
          : <p className="empty">{needle ? 'לא נמצא כלום.' : 'עוד אין כאן פתקים.\nלחץ על + כדי להתחיל.'}</p>}
      <p className="count-line">{shown.length ? (pwMode ? `${shown.length} ${shown.length === 1 ? 'סיסמה' : 'סיסמאות'}` : `${shown.length} ${shown.length === 1 ? 'פריט' : 'פריטים'}`) : ''}</p>
    </>
  )
}

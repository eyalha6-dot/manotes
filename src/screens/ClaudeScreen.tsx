import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Page } from '../components/Page'
import { Sheet, useSheetDismiss } from '../components/Sheet'
import { CopyButton } from '../components/CopyButton'
import { toast } from '../components/Toast'
import { IconBack, IconCheck, IconClose, IconCopy, IconImage, IconPlus, IconReset, IconSend, IconSparkle, IconTrash, IconEdit } from '../components/Icons'
import { monogram } from '../passwords'
import { useDesktop } from '../desktop'
import { fmtTime, relDay } from '../util'
import {
  addProject, dropFailed, imageUrl, projectLogo, refreshClaude, retrySend, saveProject, sendToClaude, setItemDeleted, setItemDone, useClaude,
  type ClaudeProject, type InboxItem
} from '../claudeInbox'

/** What Eyal says to Claude (in any project) once he has usage again. */
export const ASK_CLAUDE = 'תבדוק את לשונית קלוד ב-MaNotes ותבצע מה שרשמתי לך שם'

const live = (i: InboxItem) => !i.deleted

export function ClaudeScreen() {
  const projects = useClaude((s) => s.projects)
  const items = useClaude((s) => s.items)
  const ready = useClaude((s) => s.ready)
  const error = useClaude((s) => s.error)
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  useEffect(() => { void refreshClaude() }, [])

  const list = useMemo(() => projects.filter((p) => !p.deleted).sort((a, b) => Number(b.is_general) - Number(a.is_general) || a.sort - b.sort || a.name.localeCompare(b.name)), [projects])
  const open = projects.find((p) => p.id === openId && !p.deleted) ?? null
  const totalOpen = items.filter((i) => live(i) && i.status === 'open').length

  return (
    <>
      <header className="header">
        <h1>קלוד</h1>
        <button className="icon-btn" aria-label="פרויקט חדש" onClick={() => setAdding(true)}><IconPlus /></button>
      </header>
      <p className="ci-lead">כל מה שעולה לך כשאין usage: רשום, הדבק צילומי מסך, וקלוד יטפל בזה כשיחזור.{totalOpen > 0 && <b> {totalOpen === 1 ? 'משימה אחת מחכה' : `${totalOpen} משימות מחכות`}.</b>}</p>

      {error === 'signed-out' && <p className="empty">צריך להתחבר (בהגדרות) כדי שקלוד יוכל לקרוא את מה שתרשום כאן.</p>}
      {error === 'offline' && !list.length && <p className="empty">אין חיבור כרגע. נסה שוב עוד רגע.</p>}
      {!ready && !list.length && !error && <div className="ci-grid" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="ci-tile skeleton" style={{ '--i': i } as React.CSSProperties} />)}</div>}

      {!!list.length && (
        <div className="ci-grid">
          {list.map((p, i) => <ProjectTile key={p.id} p={p} index={i} items={items.filter((x) => x.project_id === p.id && live(x))} onOpen={() => setOpenId(p.id)} />)}
          <button className="ci-tile add" style={{ '--i': list.length } as React.CSSProperties} onClick={() => setAdding(true)}>
            <span className="ci-add-ico"><IconPlus size={22} /></span>
            <span className="ci-tile-name">פרויקט חדש</span>
          </button>
        </div>
      )}

      {!!list.length && (
        <section className="ci-how card">
          <h2>כשחוזר לך ה-usage</h2>
          <p>כתוב לקלוד, מכל פרויקט:</p>
          <div className="ci-say">
            <span dir="rtl">„{ASK_CLAUDE}”</span>
            <CopyButton className="ci-say-copy" value={ASK_CLAUDE} label="העתק את המשפט" done="המשפט הועתק" icon={<IconCopy size={18} />} />
          </div>
          <p className="ci-how-small">קלוד קורא את הריבוע של הפרויקט שבו אתה מדבר איתו ואת הריבוע „כללי”, מבצע, ומסמן כאן ✓ עם הסבר קצר. פרויקט חדש אצל קלוד יתווסף לבד בפעם הראשונה שתגיד לו את המשפט, ואפשר גם להוסיף ידנית עם +.</p>
        </section>
      )}

      {adding && createPortal(<ProjectSheet onClose={() => setAdding(false)} onCreated={(p) => setOpenId(p.id)} />, document.body)}
      {/* outside the screen's animated container, so it covers the tab bar like the note editor does */}
      {open && createPortal(<ClaudeChat key={open.id} project={open} onClose={() => setOpenId(null)} />, document.body)}
    </>
  )
}

/** The project's own app icon when there is one, otherwise a coloured letter (General: a spark). */
function ProjectMark({ p, big }: { p: ClaudeProject; big?: boolean }) {
  const logo = projectLogo(p)
  const [broken, setBroken] = useState(false)
  if (logo && !broken) return <img className={`ci-logo${big ? ' big' : ''}`} src={logo} alt="" onError={() => setBroken(true)} />
  const { letter, hue } = monogram(p.name)
  return <span className={`ci-mono${big ? ' big' : ''}`} style={{ '--h': hue } as React.CSSProperties} aria-hidden="true">{p.is_general ? <IconSparkle size={big ? 30 : 24} /> : letter}</span>
}

function ProjectTile({ p, items, index, onOpen }: { p: ClaudeProject; items: InboxItem[]; index: number; onOpen: () => void }) {
  const openItems = items.filter((i) => i.status === 'open')
  const last = [...items].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const { hue } = monogram(p.name)
  const preview = last ? (last.body.trim().split('\n')[0] || (last.images.length || last.previews?.length ? '📷 תמונה' : '')) : ''
  return (
    <button className={`ci-tile${p.is_general ? ' general' : ''}`} style={{ '--i': index, '--h': hue } as React.CSSProperties} onClick={onOpen}
      aria-label={`${p.name}: ${openItems.length ? `${openItems.length} פתוחות` : 'אין משימות פתוחות'}`}>
      <ProjectMark p={p} />
      {openItems.length > 0 && <span className="ci-badge" key={openItems.length}>{openItems.length}</span>}
      <span className="ci-tile-foot">
        <span className="ci-tile-name">{p.name}</span>
        <span className="ci-tile-sub">{preview || (p.is_general ? 'דברים שלא שייכים לפרויקט' : 'עוד אין כאן כלום')}</span>
      </span>
    </button>
  )
}

/** New project, or rename / remove an existing one. */
function ProjectSheet({ project, onClose, onCreated, onRemoved }: { project?: ClaudeProject; onClose: () => void; onCreated?: (p: ClaudeProject) => void; onRemoved?: () => void }) {
  const [name, setName] = useState(project?.name ?? '')
  const [busy, setBusy] = useState(false)
  const { leaving, dismiss } = useSheetDismiss(onClose)
  async function save() {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    try {
      if (project) { await saveProject({ ...project, name: n }); toast('השם עודכן') }
      else { const p = await addProject(n); toast(`„${p.name}” נוסף`); onCreated?.(p) }
      dismiss()
    } catch { toast('לא הצלחתי לשמור, בדוק חיבור'); setBusy(false) }
  }
  async function remove() {
    if (!project) return
    try {
      await saveProject({ ...project, deleted: true })
      toast(`„${project.name}” הוסר`, () => void saveProject({ ...project, deleted: false }))
      onRemoved?.(); dismiss()
    } catch { toast('לא הצלחתי להסיר, בדוק חיבור') }
  }
  return (
    <Sheet title={project ? 'עריכת פרויקט' : 'פרויקט חדש'} onClose={dismiss} leaving={leaving} cancelLabel="ביטול"
      actions={<button className="save-btn" onClick={save} disabled={!name.trim() || busy}>{project ? 'שמור' : 'הוסף'}</button>}>
      <label className="field">
        <span>שם הפרויקט, כמו שהוא נקרא אצל קלוד</span>
        <input className="input big" value={name} onChange={(e) => setName(e.target.value)} placeholder="למשל: Chart Book" autoFocus={!project}
          onKeyDown={(e) => { if (e.key === 'Enter') void save() }} />
      </label>
      {project && !project.is_general && (
        <button className="ci-remove" onClick={remove}><IconTrash size={19} />הסר את הריבוע</button>
      )}
    </Sheet>
  )
}

const DRAFT = (id: string) => `manotes:claude-draft:${id}`
const dayKey = (iso: string) => new Date(iso).toDateString()

/** The big chat-like screen of one project. */
function ClaudeChat({ project, onClose }: { project: ClaudeProject; onClose: () => void }) {
  const all = useClaude((s) => s.items)
  const items = useMemo(() => all.filter((i) => i.project_id === project.id && live(i)).sort((a, b) => a.created_at.localeCompare(b.created_at)), [all, project.id])
  const [text, setText] = useState(() => localStorage.getItem(DRAFT(project.id)) ?? '')
  const [files, setFiles] = useState<{ file: File; url: string }[]>([])
  const [viewer, setViewer] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [drag, setDrag] = useState(false)
  const { leaving, dismiss } = useSheetDismiss(onClose)
  const desk = useDesktop()
  const endRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const openCount = items.filter((i) => i.status === 'open').length

  useEffect(() => { if (text) localStorage.setItem(DRAFT(project.id), text); else localStorage.removeItem(DRAFT(project.id)) }, [text, project.id])
  // newest at the bottom, like a chat
  const count = items.length
  const first = useRef(true)
  useLayoutEffect(() => {
    // scroll the page itself to the very bottom (its padding keeps the last note above the composer)
    const sc = endRef.current?.closest('.page-scroll')
    if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: first.current ? 'auto' : 'smooth' })
    first.current = false
  }, [count])
  useEffect(() => {
    const sc = endRef.current?.closest('.page-scroll')
    if (!sc) return
    const t0 = Date.now()
    const stick = (e: Event) => { if ((e.target as HTMLElement).tagName === 'IMG' && Date.now() - t0 < 2000) sc.scrollTo({ top: sc.scrollHeight }) }
    sc.addEventListener('load', stick, true)
    return () => sc.removeEventListener('load', stick, true)
  }, [])
  useEffect(() => () => files.forEach((f) => URL.revokeObjectURL(f.url)), []) // eslint-disable-line react-hooks/exhaustive-deps

  const fit = () => { const el = taRef.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px` }
  useLayoutEffect(fit, [text])

  function addFiles(list: FileList | File[] | null) {
    const imgs = [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
    if (!imgs.length) return
    setFiles((cur) => [...cur, ...imgs.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 10))
  }
  // Paste a screenshot anywhere on this screen (Ctrl+V on the computer, long-press → Paste on the phone).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (imgs.length) { e.preventDefault(); addFiles(imgs) }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  async function send() {
    const body = text.trim()
    if (!body && !files.length) return
    const f = files
    setText(''); setFiles([])
    navigator.vibrate?.(8)
    requestAnimationFrame(() => taRef.current?.focus({ preventScroll: true }))
    const ok = await sendToClaude(project.id, body, f.map((x) => x.file))
    if (!ok) toast('לא נשלח. לחץ „נסה שוב” על ההודעה')
  }

  async function toggleDone(i: InboxItem) {
    try { await setItemDone(i.id, i.status !== 'done'); navigator.vibrate?.(8) } catch { toast('לא הצלחתי לעדכן, בדוק חיבור') }
  }
  async function remove(i: InboxItem) {
    if (i.pending) { dropFailed(i.id); return }
    try { await setItemDeleted(i.id, true); toast('ההודעה נמחקה', () => void setItemDeleted(i.id, false)) } catch { toast('לא הצלחתי למחוק, בדוק חיבור') }
  }

  return (
    <Page label={project.name} onBack={dismiss} leaving={leaving} className={`ci-page${drag ? ' dropping' : ''}`}
      top={<>
        <button className="glass-btn" aria-label="חזרה" onClick={dismiss}><IconBack size={22} /></button>
        <div className="ci-chat-title">
          <strong>{projectLogo(project) && <img className="ci-logo tiny" src={projectLogo(project)!} alt="" />}{project.name}</strong>
          <span>{openCount ? (openCount === 1 ? 'משימה אחת פתוחה' : `${openCount} משימות פתוחות`) : items.length ? 'הכל טופל' : 'לקלוד, לכשיחזור'}</span>
        </div>
        <button className="glass-btn" aria-label="עריכת פרויקט" onClick={() => setEditing(true)}><IconEdit size={20} /></button>
      </>}
      toolbar={
        <div className="ci-composer" onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}>
          {files.length > 0 && (
            <div className="ci-thumbs">
              {files.map((f, i) => (
                <span key={f.url} className="ci-thumb" style={{ '--i': i } as React.CSSProperties}>
                  <img src={f.url} alt="" />
                  <button aria-label="הסר תמונה" onClick={() => { URL.revokeObjectURL(f.url); setFiles((c) => c.filter((x) => x !== f)) }}><IconClose size={14} /></button>
                </span>
              ))}
            </div>
          )}
          <div className="ci-compose-row">
            <button className="ci-attach" aria-label="הוסף תמונה או צילום מסך" onClick={() => fileRef.current?.click()}><IconImage size={22} /></button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
            <textarea ref={taRef} className="ci-input" rows={1} value={text} dir={text.trim() ? 'auto' : 'rtl'}
              placeholder={desk ? 'מה קלוד צריך לעשות? (Ctrl+V להדבקת צילום מסך)' : 'מה קלוד צריך לעשות?'}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (desk && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} />
            <button className="ci-send" aria-label="שלח" disabled={!text.trim() && !files.length} onClick={() => void send()}><IconSend size={20} /></button>
          </div>
        </div>
      }>
      <div className="ci-thread">
        {!items.length && (
          <div className="ci-empty">
            <ProjectMark p={project} big />
            <p>{project.is_general ? 'כאן רושמים דברים כלליים לקלוד, שלא שייכים לפרויקט מסוים.' : `כאן רושמים לקלוד הערות, תיקונים ורעיונות ל-${project.name}.`}</p>
            <span>אפשר לצרף צילומי מסך. כל הודעה היא משימה, וקלוד יסמן ✓ כשיסיים.</span>
          </div>
        )}
        {items.map((i, idx) => (
          <div key={i.id} className="ci-row">
            {(idx === 0 || dayKey(items[idx - 1].created_at) !== dayKey(i.created_at)) && <div className="ci-day">{relDay(new Date(i.created_at))}</div>}
            <Bubble i={i} onView={setViewer} onToggle={() => void toggleDone(i)} onRemove={() => void remove(i)} />
          </div>
        ))}
        <div ref={endRef} className="ci-end" />
      </div>
      {viewer && <Lightbox src={viewer} onClose={() => setViewer(null)} />}
      {editing && <ProjectSheet project={project} onClose={() => setEditing(false)} onRemoved={dismiss} />}
    </Page>
  )
}

function Bubble({ i, onView, onToggle, onRemove }: { i: InboxItem; onView: (src: string) => void; onToggle: () => void; onRemove: () => void }) {
  const srcs = i.previews?.length ? i.previews : i.images.map(imageUrl)
  const done = i.status === 'done'
  return (
    <>
      <div className={`ci-msg${done ? ' done' : ''}${i.pending ? ` ${i.pending}` : ''}`}>
        {srcs.length > 0 && (
          <div className={`ci-imgs n${Math.min(srcs.length, 3)}`}>
            {srcs.map((s, k) => <button key={k} className="ci-img" onClick={() => onView(s)} aria-label="הצג תמונה"><img src={s} alt="" loading="lazy" /></button>)}
          </div>
        )}
        {i.body && <p className="ci-text" dir="auto">{i.body}</p>}
        <div className="ci-meta">
          {i.pending === 'sending' && <span className="ci-state sending"><span className="ci-spin" aria-hidden="true" />שולח…</span>}
          {i.pending === 'failed' && <button className="ci-state failed" onClick={() => void retrySend(i)}><IconReset size={14} />לא נשלח · נסה שוב</button>}
          {!i.pending && (
            <button className={`ci-state ${done ? 'is-done' : 'is-open'}`} onClick={onToggle} aria-pressed={done}
              title={done ? 'סמן כפתוח שוב' : 'סמן שטופל'}>
              <span className="ci-tick" aria-hidden="true">{done && <IconCheck size={11} />}</span>{done ? 'טופל' : 'מחכה לקלוד'}
            </button>
          )}
          <span className="ci-time">{fmtTime(new Date(i.created_at))}</span>
          <button className="ci-del" aria-label="מחק הודעה" onClick={onRemove}><IconTrash size={16} /></button>
        </div>
      </div>
      {i.claude_note && (
        <div className="ci-reply">
          <span className="ci-reply-who"><IconSparkle size={14} />קלוד{i.done_at && <> · {relDay(new Date(i.done_at))} {fmtTime(new Date(i.done_at))}</>}</span>
          <p dir="auto">{i.claude_note}</p>
        </div>
      )}
    </>
  )
}

function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false)
  const close = () => { setLeaving(true); setTimeout(onClose, 200) }
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    document.addEventListener('keydown', k, true)
    return () => document.removeEventListener('keydown', k, true)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`ci-lightbox${leaving ? ' leaving' : ''}`} role="dialog" aria-label="תמונה" onClick={close}>
      <img src={src} alt="" />
      <button className="glass-btn solo" aria-label="סגור" onClick={close}><IconClose size={20} /></button>
    </div>
  )
}

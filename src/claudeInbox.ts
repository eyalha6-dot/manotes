import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { nowIso, uid } from './util'

/**
 * "Claude" tab: notes + screenshots Eyal leaves for Claude, one tile per Claude project (+ General).
 * Lives only in Supabase (tables claude_projects / claude_inbox, public bucket claude-inbox with
 * random file names) so any Claude session can read it through the Supabase connector and mark
 * items done. A copy is cached locally so the tab opens instantly.
 */
export interface ClaudeProject { id: string; name: string; slug: string; is_general: boolean; /** app icon: a path in the site (e.g. claude-logos/x.png) or a full URL */ logo?: string | null; sort: number; deleted: boolean; created_at: string; updated_at: string }
export interface InboxImage { path: string; w?: number; h?: number }
export interface InboxItem {
  id: string; project_id: string; body: string; images: InboxImage[]; status: 'open' | 'done'
  done_at: string | null; claude_note: string | null; deleted: boolean; created_at: string; updated_at: string
  /** local only: still uploading / failed to send */
  pending?: 'sending' | 'failed'
  /** local only: object URLs for images that are still uploading */
  previews?: string[]
}
interface State { projects: ClaudeProject[]; items: InboxItem[]; ready: boolean; error: 'signed-out' | 'offline' | null }

const KEY = 'manotes:claude:v1'
const BUCKET = 'claude-inbox'
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined

let state: State = (() => {
  try { const c = JSON.parse(localStorage.getItem(KEY) ?? ''); return { projects: c.projects ?? [], items: c.items ?? [], ready: false, error: null } } catch { return { projects: [], items: [], ready: false, error: null } }
})()
const subs = new Set<() => void>()
function set(next: Partial<State>) {
  state = { ...state, ...next }
  try { localStorage.setItem(KEY, JSON.stringify({ projects: state.projects, items: state.items.filter((i) => !i.pending).map(({ previews: _p, ...i }) => i) })) } catch { /* quota */ }
  subs.forEach((f) => f())
}
export function useClaude<T>(select: (s: State) => T): T {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)
  return select(s)
}

/** Built-in logos, used when a project has none set. */
const LOGOS: Record<string, string> = { manotes: 'icon-v3-192.png', 'chart-book': 'claude-logos/chart-book-v1.png' }
export function projectLogo(p: ClaudeProject): string | null {
  const l = p.logo || LOGOS[p.slug]
  return l ? (/^https?:/.test(l) ? l : `${import.meta.env.BASE_URL}${l}`) : null
}

export const imageUrl = (img: InboxImage) => `${SUPA_URL}/storage/v1/object/public/${BUCKET}/${img.path}`

const byId = <T extends { id: string; updated_at: string }>(list: T[], rows: T[]) => {
  const out = [...list]
  for (const r of rows) {
    const { user_id: _u, ...clean } = r as T & { user_id?: string }
    const i = out.findIndex((x) => x.id === r.id)
    if (i === -1) out.push(clean as T)
    else if (out[i].updated_at <= r.updated_at || (out[i] as { pending?: string }).pending) out[i] = clean as T
  }
  return out
}

let channel: RealtimeChannel | null = null
let loading: Promise<void> | null = null

/** Loads everything (called when the tab opens, on focus, and after coming back online). */
export function refreshClaude(): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    if (!supabase) { set({ ready: true, error: 'signed-out' }); return }
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { set({ ready: true, error: 'signed-out' }); return }
    const [p, i] = await Promise.all([
      supabase.from('claude_projects').select('*').order('sort'),
      supabase.from('claude_inbox').select('*').order('created_at')
    ])
    if (p.error || i.error) { set({ ready: true, error: 'offline' }); return }
    // server is the truth (anything removed there disappears here), except items still being sent
    set({ projects: p.data as ClaudeProject[], items: [...(i.data as InboxItem[]), ...state.items.filter((x) => x.pending)], ready: true, error: null })
    if (!channel) {
      channel = supabase.channel('manotes-claude')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'claude_projects' }, (e) => { if (e.new && 'id' in e.new) set({ projects: byId(state.projects, [e.new as ClaudeProject]) }) })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'claude_inbox' }, (e) => {
          if (e.eventType === 'DELETE') { const id = (e.old as { id?: string }).id; if (id) set({ items: state.items.filter((x) => x.id !== id) }); return }
          if (e.new && 'id' in e.new) set({ items: byId(state.items, [e.new as InboxItem]) })
        })
        .subscribe()
    }
  })().finally(() => { loading = null })
  return loading
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (state.ready) void refreshClaude() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.ready) void refreshClaude() })
}

// ---- images -------------------------------------------------------------------

/** Shrinks a photo/screenshot so it uploads fast but text in screenshots stays readable. */
async function prepare(file: File): Promise<{ blob: Blob; ext: string; w: number; h: number }> {
  if (file.type === 'image/gif') return { blob: file, ext: 'gif', w: 0, h: 0 }
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) return { blob: file, ext: (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg'), w: 0, h: 0 }
  const MAX = 2200
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k)
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h)
  g.drawImage(bmp, 0, 0, w, h); bmp.close?.()
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.86))
  return blob && blob.size < file.size * 1.2 ? { blob, ext: 'jpg', w, h } : { blob: file, ext: file.type === 'image/png' ? 'png' : 'jpg', w, h }
}

async function userId() {
  const { data: { session } } = await supabase!.auth.getSession()
  return session?.user.id ?? null
}

// ---- mutations ------------------------------------------------------------------

/** Sends a note (text and/or images) to a project. Shows at once; uploads in the background. */
export async function sendToClaude(projectId: string, body: string, files: File[], retryId?: string): Promise<boolean> {
  if (!supabase) return false
  const id = retryId ?? uid()
  const now = nowIso()
  const previews = files.map((f) => URL.createObjectURL(f))
  const local: InboxItem = { id, project_id: projectId, body, images: [], status: 'open', done_at: null, claude_note: null, deleted: false, created_at: now, updated_at: now, pending: 'sending', previews }
  set({ items: retryId ? state.items.map((x) => (x.id === id ? local : x)) : [...state.items, local] })
  try {
    const me = await userId()
    if (!me) throw new Error('signed out')
    const images: InboxImage[] = []
    for (const f of files) {
      const p = await prepare(f)
      const path = `${me}/${uid()}.${p.ext}`
      const { error } = await supabase.storage.from(BUCKET).upload(path, p.blob, { contentType: p.blob.type || `image/${p.ext}`, cacheControl: '31536000' })
      if (error) throw error
      images.push(p.w ? { path, w: p.w, h: p.h } : { path })
    }
    const row = { id, project_id: projectId, body, images, created_at: now, updated_at: now }
    const { data, error } = await supabase.from('claude_inbox').upsert(row).select().single()
    if (error) throw error
    // keep the local previews so the bubble doesn't flash while the uploaded copies load
    set({ items: state.items.map((x) => (x.id === id ? { ...(data as InboxItem), previews } : x)) })
    return true
  } catch (e) {
    console.warn('claude inbox send failed', e)
    failed.set(id, files)
    set({ items: state.items.map((x) => (x.id === id ? { ...x, pending: 'failed' } : x)) })
    return false
  }
}
const failed = new Map<string, File[]>()
export function retrySend(item: InboxItem) { return sendToClaude(item.project_id, item.body, failed.get(item.id) ?? [], item.id) }
export function dropFailed(id: string) { failed.delete(id); set({ items: state.items.filter((x) => x.id !== id) }) }

async function patchItem(id: string, patch: Partial<InboxItem>) {
  const prev = state.items.find((x) => x.id === id)
  if (!prev || !supabase) return
  const next = { ...prev, ...patch, updated_at: nowIso() }
  set({ items: state.items.map((x) => (x.id === id ? next : x)) })
  const { error } = await supabase.from('claude_inbox').update({ ...patch, updated_at: next.updated_at }).eq('id', id)
  if (error) { set({ items: state.items.map((x) => (x.id === id ? prev : x)) }); throw error }
}
export const setItemDone = (id: string, done: boolean) => patchItem(id, { status: done ? 'done' : 'open', done_at: done ? nowIso() : null })
export const setItemDeleted = (id: string, deleted: boolean) => patchItem(id, { deleted })
export const editItemText = (id: string, body: string) => patchItem(id, { body })

const slugify = (name: string) => name.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || uid().slice(0, 8)

export async function addProject(name: string) {
  if (!supabase) throw new Error('offline')
  const slug = slugify(name)
  const existing = state.projects.find((p) => p.slug === slug)
  if (existing) {
    if (!existing.deleted) return existing
    await saveProject({ ...existing, deleted: false, name: name.trim() })
    return existing
  }
  const now = nowIso()
  const row = { id: uid(), name: name.trim(), slug, is_general: false, sort: Math.max(10, ...state.projects.map((p) => p.sort)) + 10, deleted: false, created_at: now, updated_at: now }
  const { data, error } = await supabase.from('claude_projects').insert(row).select().single()
  if (error) throw error
  set({ projects: byId(state.projects, [data as ClaudeProject]) })
  return data as ClaudeProject
}
export async function saveProject(p: ClaudeProject) {
  if (!supabase) throw new Error('offline')
  const next = { ...p, updated_at: nowIso() }
  const { error } = await supabase.from('claude_projects').update({ name: next.name, deleted: next.deleted, updated_at: next.updated_at }).eq('id', p.id)
  if (error) throw error
  set({ projects: byId(state.projects, [next]) })
}

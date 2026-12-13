import { setTheme, useTheme, type Theme } from '../theme'
import { useEffect, useState } from 'react'
import { Sheet } from '../components/Sheet'
import { toast } from '../components/Toast'
import { supabase } from '../supabase'
import { getState, useStore, type SyncStatus } from '../store'
import { enablePush, pushState, type PushState } from '../push'
import { desktopApp } from '../desktopApp'

const syncText: Record<SyncStatus, string> = {
  local: 'הנתונים נשמרים רק במכשיר הזה (סנכרון עוד לא הוגדר).',
  'signed-out': 'לא מחובר. התחבר כדי לסנכרן בין הטלפון למחשב.',
  syncing: 'מסנכרן…',
  synced: 'מסונכרן ✓',
  offline: 'אין חיבור. השינויים יישמרו ויסונכרנו כשיחזור האינטרנט.'
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const theme = useTheme()
  const sync = useStore((s) => s.sync)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [push, setPush] = useState<PushState>(pushState())
  const [atLogin, setAtLogin] = useState<boolean | null>(null)
  useEffect(() => { void desktopApp?.getOpenAtLogin().then(setAtLogin) }, [])

  useEffect(() => {
    supabase?.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? null))
  }, [sync])

  async function auth(mode: 'in' | 'up') {
    if (!supabase) return
    setBusy(true)
    const { error } = mode === 'in'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password })
    setBusy(false)
    const he: Record<string, string> = {
      'Invalid login credentials': 'אימייל או סיסמה שגויים. אין לך עדיין חשבון? לחץ "צור חשבון".',
      'Email not confirmed': 'צריך לאשר את החשבון דרך הקישור שנשלח למייל.',
      'User already registered': 'כבר יש חשבון עם האימייל הזה. לחץ "התחבר".'
    }
    if (error) toast(he[error.message] ?? error.message)
    else if (mode === 'up') toast('החשבון נוצר. בדוק את המייל ולחץ על קישור האישור, ואז התחבר.')
    else { toast('התחברת ✓'); setPassword('') }
  }

  async function turnOnPush() {
    try { setPush(await enablePush()) } catch (e) { toast('לא הצלחתי להפעיל התראות'); console.error(e) }
  }

  function exportBackup() {
    const { notes, reminders } = getState()
    const blob = new Blob([JSON.stringify({ notes, reminders, exported_at: new Date().toISOString() }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `manotes-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Sheet title="הגדרות" onClose={onClose} full>
      <section className="section">
        <h3 className="section-label">מראה</h3>
        <div className="segmented" role="group" aria-label="מראה">
          {([['system', 'אוטומטי'], ['light', 'בהיר'], ['dark', 'כהה']] as [Theme, string][]).map(([t, l]) => (
            <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{l}</button>
          ))}
        </div>
      </section>
      <section className="section">
        <h3 className="section-label">סנכרון</h3>
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <span style={{ fontSize: 16 }}>{syncText[sync]}</span>
          {supabase && userEmail && (
            <>
              <span style={{ fontSize: 15, color: 'var(--ink-2)' }}>מחובר כ־{userEmail}</span>
              <button className="btn plain" onClick={() => supabase!.auth.signOut()}>התנתק</button>
            </>
          )}
          {supabase && !userEmail && (
            <form onSubmit={(e) => { e.preventDefault(); void auth('in') }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="field"><span>אימייל</span><input className="input" type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
              <label className="field"><span>סיסמה</span><input className="input" type="password" autoComplete="current-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required /></label>
              <div className="two">
                <button className="btn primary" type="submit" disabled={busy}>התחבר</button>
                <button className="btn soft" type="button" disabled={busy || !email || password.length < 6} onClick={() => void auth('up')}>צור חשבון</button>
              </div>
            </form>
          )}
        </div>
      </section>

      <section className="section">
        <h3 className="section-label">התראות</h3>
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 16, lineHeight: 1.55 }}>
          {desktopApp ? (
            <>
              <span>התראות Windows פעילות ✓ כל עוד MaNotes פועלת (גם כשהחלון סגור, היא ממשיכה לרוץ ליד השעון).</span>
              {atLogin !== null && (
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
                  <span>הפעל את MaNotes עם Windows</span>
                  <input type="checkbox" checked={atLogin} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }}
                    onChange={(e) => void desktopApp!.setOpenAtLogin(e.target.checked).then(setAtLogin)} />
                </label>
              )}
            </>
          ) : <>
          {push === 'needs-install' && (
            <div className="notice warm">כדי לקבל התראות באייפון, צריך להוסיף את האפליקציה למסך הבית: לחץ על כפתור השיתוף ב־Safari ואז "הוסף למסך הבית". אחר כך פתח אותה משם.</div>
          )}
          {push === 'not-configured' && <span>התראות יפעלו אחרי שנחבר את הסנכרון.</span>}
          {push === 'unsupported' && <span>הדפדפן הזה לא תומך בהתראות.</span>}
          {push === 'denied' && <span>ההתראות חסומות. אפשר להפעיל אותן בהגדרות הטלפון ← התראות ← MaNotes.</span>}
          {push === 'granted' && <span>התראות פעילות ✓</span>}
          {push === 'default' && (
            <>
              <span>תזכורות יגיעו כהתראה גם כשהאפליקציה סגורה.</span>
              <button className="btn primary" disabled={!userEmail} onClick={turnOnPush}>הפעל התראות</button>
              {!userEmail && <span style={{ fontSize: 14, color: 'var(--muted)' }}>צריך להתחבר קודם.</span>}
            </>
          )}
          </>}
        </div>
      </section>

      <section className="section">
        <h3 className="section-label">גיבוי</h3>
        <button className="btn plain" onClick={exportBackup}>הורד גיבוי (JSON)</button>
      </section>

      <p style={{ margin: 0, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>MaNotes · גרסה 0.1</p>
    </Sheet>
  )
}

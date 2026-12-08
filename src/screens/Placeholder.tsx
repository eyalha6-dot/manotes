import type { ReactNode } from 'react'

export function Placeholder({ title, icon, text }: { title: string; icon: ReactNode; text: string }) {
  return (
    <>
      <header className="header"><h1>{title}</h1></header>
      <div className="card placeholder">
        {icon}
        <strong style={{ fontSize: 20, color: 'var(--ink)' }}>בקרוב</strong>
        <span style={{ fontSize: 16, lineHeight: 1.6 }}>{text}</span>
      </div>
    </>
  )
}

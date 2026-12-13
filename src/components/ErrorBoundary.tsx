import { Component, type ReactNode } from 'react'

// If anything in the app throws while drawing, show a friendly screen (with the error, so it can be fixed)
// instead of an empty dark window.
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error('[MaNotes] render error', error) }
  render() {
    const e = this.state.error
    if (!e) return this.props.children
    const home = () => { location.hash = ''; location.reload() }
    return (
      <div className="crash" dir="rtl">
        <h1>משהו השתבש</h1>
        <p>אפשר לנסות שוב, או לחזור למסך הבית.</p>
        <div className="crash-btns">
          <button className="btn primary" onClick={() => location.reload()}>נסה שוב</button>
          <button className="btn" onClick={home}>למסך הבית</button>
        </div>
        <pre dir="ltr">{String(e?.message || e)}{'\n'}{(e?.stack || '').split('\n').slice(1, 6).join('\n')}</pre>
      </div>
    )
  }
}

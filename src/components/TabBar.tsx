import { IconBell, IconCalendar, IconClock, IconHome, IconNote, IconWeather } from './Icons'

export type Tab = 'today' | 'reminders' | 'notes' | 'clock' | 'weather' | 'calendar'
const tabs: { id: Tab; label: string; Icon: typeof IconHome }[] = [
  { id: 'today', label: 'היום', Icon: IconHome },
  { id: 'reminders', label: 'תזכורות', Icon: IconBell },
  { id: 'notes', label: 'פתקים', Icon: IconNote },
  { id: 'clock', label: 'שעון', Icon: IconClock },
  { id: 'weather', label: 'תחזית', Icon: IconWeather },
  { id: 'calendar', label: 'יומן', Icon: IconCalendar }
]

export function TabBar({ current, onChange }: { current: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="tabbar" aria-label="ניווט ראשי">
      <div className="tabbar-inner" style={{ '--i': Math.max(0, tabs.findIndex((t) => t.id === current)), '--n': tabs.length } as React.CSSProperties}>
        <span className="tab-ind" aria-hidden="true" />
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} className="tab" aria-current={current === id ? 'page' : undefined} aria-label={label} onClick={() => onChange(id)}>
            <Icon size={23} aria-hidden="true" /><span className="tab-label">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

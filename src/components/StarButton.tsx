import type { ListItem } from '../types'

const Star = ({ filled }: { filled: boolean }) => (
  <svg width="21" height="21" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9L3.4 9.5l6-.8z" />
  </svg>
)

/** Priority star: a starred task counts as important and moves to the top of the list. */
export function StarButton({ on, text, onToggle }: { on: boolean; text: string; onToggle: () => void }) {
  return (
    <button type="button" className={`star-btn${on ? ' on' : ''}`} aria-pressed={on} aria-label={on ? `בטל עדיפות: ${text}` : `סמן כמתועדפת: ${text}`}
      onClick={(e) => { e.stopPropagation(); onToggle() }}>
      <span key={on ? 'on' : 'off'} className="star-ico"><Star filled={on} /></span>
    </button>
  )
}

/** Starred tasks first, everything else keeps its order. */
export const starredFirst = (items: ListItem[]) => [...items.filter((i) => i.star), ...items.filter((i) => !i.star)]

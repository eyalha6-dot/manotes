export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly'

/** A checklist item, or (in a password entry) one field: label + value (text), secret = hidden by default. */
export interface ListItem { id: string; text: string; done: boolean; label?: string; secret?: boolean; /** priority task: shown at the top */ star?: boolean }

export type NoteColor = 'white' | 'green' | 'amber' | 'blue' | 'pink'

export interface Note {
  id: string
  kind: 'note' | 'list' | 'password'
  title: string
  body: string
  items: ListItem[]
  color: NoteColor
  pinned: boolean
  deleted: boolean
  created_at: string
  updated_at: string
}

/** alerts: minutes before due_at; -1 = the evening before at 20:00 */
export interface Reminder {
  id: string
  /** 'timer' rows are running clock timers: hidden from reminder lists, used so push can ring them. */
  kind?: 'reminder' | 'timer'
  /** IANA zone of the device that saved it (server uses it for evening-before and repeats). */
  tz?: string | null
  title: string
  due_at: string
  repeat: Repeat
  alerts: number[]
  notified: number[]
  done: boolean
  deleted: boolean
  created_at: string
  updated_at: string
}

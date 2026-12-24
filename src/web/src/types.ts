export type NoteCategory = 'short' | 'long'

export type ReminderFrequency = 'once' | 'daily' | 'weekly'

export interface ReminderSchedule {
  id: string
  title: string
  noteId?: string
  frequency: ReminderFrequency
  /** HH:mm (24h) */
  time: string
  /** For 'once': YYYY-MM-DD */
  date?: string
  /** For 'daily' / 'weekly': YYYY-MM-DD start date (advances by 1 day as each day completes) */
  startDate?: string
  /** For 'daily' / 'weekly': YYYY-MM-DD optional end date */
  endDate?: string
  /** For 'weekly': 1 (Mon) .. 7 (Sun) */
  daysOfWeek?: number[]
  enabled: boolean
  lastTriggeredAt?: string
  createdAt: string
}

export interface NoteImageItem {
  id: string
  src: string
  x: number
  y: number
  width: number
  height: number
}

export interface NoteItem {
  id: string
  /** Optional title used for long-term notes */
  title?: string
  content: string
  /** Optional minimal rich HTML preserving red/blue emphasis spans */
  richHtml?: string
  /** Interactive positioned/resized images (also supports legacy string[] data URLs) */
  images?: (NoteImageItem | string)[]
  category: NoteCategory
  starred: boolean
  /** For short-term notes: retention days (1..7) */
  ttlDays?: number
  createdAt: string
  updatedAt: string
}

export type ThemeMode = 'auto' | 'light' | 'dark'

export interface AppSettings {
  autoStart: boolean
  soundEnabled: boolean
  gameModeAutoHide: boolean
  theme: ThemeMode
  /** 'auto' follows day/night theme, or any hex color like '#E0F2FE' */
  botColor: string
}

export interface AppData {
  notes: NoteItem[]
  reminders: ReminderSchedule[]
  /** YYYY-MM-DD -> excitement / mood emoji */
  calendarEmojis?: Record<string, string>
  settings: AppSettings
}

export type ActiveTab = 'short' | 'long' | 'reminders'

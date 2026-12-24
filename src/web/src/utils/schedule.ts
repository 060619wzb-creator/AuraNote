import type { ReminderFrequency, ReminderSchedule } from '../types'

export const WEEKDAY_LABELS: Record<number, string> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '日',
}

export const FREQUENCY_LABELS: Record<ReminderFrequency, string> = {
  once: '单次',
  daily: '每日',
  weekly: '每周',
}

function shortDate(isoDate?: string): string {
  if (!isoDate) return ''
  const parts = isoDate.split('-')
  return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : isoDate
}

export function formatReminderLabel(r: ReminderSchedule): string {
  switch (r.frequency) {
    case 'once':
      return `${r.date ?? '指定日期'} ${r.time}`
    case 'daily': {
      const range =
        r.startDate && r.endDate
          ? `${shortDate(r.startDate)}~${shortDate(r.endDate)} `
          : r.startDate
            ? `${shortDate(r.startDate)}起 `
            : ''
      return `${range}每日 ${r.time}`
    }
    case 'weekly': {
      const days = (r.daysOfWeek ?? [1, 2, 3, 4, 5])
        .slice()
        .sort((a, b) => a - b)
        .map((d) => WEEKDAY_LABELS[d] ?? d)
        .join('·')
      const until = r.endDate ? ` (至${shortDate(r.endDate)})` : ''
      return `每周${days} ${r.time}${until}`
    }
  }
}

export function getTodayDateString(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getDefaultTimeString(): string {
  const now = new Date()
  now.setMinutes(now.getMinutes() + 10)
  const h = String(now.getHours()).padStart(2, '0')
  const m = String(now.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

export function getShortTermStatus(createdAt: string, ttlDays = 3): {
  label: string
  expired: boolean
  urgent: boolean
} {
  const created = new Date(createdAt).getTime()
  const expiresAt = created + ttlDays * 24 * 60 * 60 * 1000
  const diffMs = expiresAt - Date.now()

  if (diffMs <= 0) {
    return { label: '已到期 · 可清理', expired: true, urgent: true }
  }
  const diffHours = Math.ceil(diffMs / (1000 * 60 * 60))
  if (diffHours <= 24) {
    return { label: `剩 ${diffHours} 小时`, expired: false, urgent: true }
  }
  const diffDays = Math.ceil(diffHours / 24)
  return { label: `剩 ${diffDays} 天`, expired: false, urgent: false }
}

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天前`
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

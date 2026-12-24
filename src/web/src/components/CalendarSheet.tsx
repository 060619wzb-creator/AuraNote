import { memo, useMemo, useState } from 'react'
import { AlarmClock, ArrowLeft, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react'
import type { NoteItem, ReminderSchedule } from '../types'
import { formatReminderLabel, FREQUENCY_LABELS } from '../utils/schedule'
import { startWindowDrag } from '../bridge'

interface CalendarSheetProps {
  open: boolean
  notes: NoteItem[]
  reminders: ReminderSchedule[]
  calendarEmojis: Record<string, string>
  onSetDayEmoji: (dateKey: string, emoji: string | null) => void
  onClose: () => void
  onSelectNote: (note: NoteItem) => void
  onDeleteReminder: (id: string) => void
}

const WEEK_HEADERS = ['日', '一', '二', '三', '四', '五', '六']

const EXCITEMENT_EMOJIS: { emoji: string; label: string }[] = [
  { emoji: '🤩', label: '超兴奋' },
  { emoji: '🔥', label: '拉满' },
  { emoji: '🎉', label: '庆祝' },
  { emoji: '✨', label: '期待' },
  { emoji: '😊', label: '开心' },
  { emoji: '😌', label: '平静' },
  { emoji: '🥱', label: '一般' },
  { emoji: '🌧️', label: '低落' },
]

function toDateKey(year: number, month0: number, day: number): string {
  return `${year}-${String(month0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function reminderOccursOnDate(r: ReminderSchedule, year: number, month0: number, day: number): boolean {
  if (!r.enabled) return false
  const key = toDateKey(year, month0, day)
  switch (r.frequency) {
    case 'once':
      return r.date === key
    case 'daily':
      if (r.startDate && key < r.startDate) return false
      if (r.endDate && key > r.endDate) return false
      return true
    case 'weekly': {
      if (r.startDate && key < r.startDate) return false
      if (r.endDate && key > r.endDate) return false
      const jsDow = new Date(year, month0, day).getDay()
      const isoDow = jsDow === 0 ? 7 : jsDow
      return (r.daysOfWeek ?? [1, 2, 3, 4, 5]).includes(isoDow)
    }
  }
}

export const CalendarSheet = memo(function CalendarSheet({
  open,
  notes,
  reminders,
  calendarEmojis,
  onSetDayEmoji,
  onClose,
  onSelectNote,
  onDeleteReminder,
}: CalendarSheetProps) {
  const today = useMemo(() => new Date(), [])
  const [viewMode, setViewMode] = useState<'calendar' | 'all'>('calendar')
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth0, setViewMonth0] = useState(today.getMonth())
  const [selectedKey, setSelectedKey] = useState(() =>
    toDateKey(today.getFullYear(), today.getMonth(), today.getDate())
  )

  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate())

  const noteById = useMemo(() => {
    const map = new Map<string, NoteItem>()
    for (const n of notes) map.set(n.id, n)
    return map
  }, [notes])

  const cells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth0, 1).getDay()
    const daysInMonth = new Date(viewYear, viewMonth0 + 1, 0).getDate()
    const list: ({ day: number; key: string; count: number; emoji?: string } | null)[] = []
    for (let i = 0; i < firstDow; i++) list.push(null)
    for (let d = 1; d <= daysInMonth; d++) {
      const key = toDateKey(viewYear, viewMonth0, d)
      const count = reminders.filter((r) => reminderOccursOnDate(r, viewYear, viewMonth0, d)).length
      list.push({ day: d, key, count, emoji: calendarEmojis[key] })
    }
    return list
  }, [viewYear, viewMonth0, reminders, calendarEmojis])

  const selectedItems = useMemo(() => {
    const [yStr, mStr, dStr] = selectedKey.split('-')
    const y = Number(yStr)
    const m0 = Number(mStr) - 1
    const d = Number(dStr)
    if (!y || Number.isNaN(m0) || !d) return []
    return reminders
      .filter((r) => reminderOccursOnDate(r, y, m0, d))
      .sort((a, b) => a.time.localeCompare(b.time))
  }, [selectedKey, reminders])

  const selectedEmoji = calendarEmojis[selectedKey]

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth0 + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth0(next.getMonth())
  }

  return (
    <div
      style={{
        opacity: open ? 1 : 0,
        transition: 'opacity 170ms ease-out',
      }}
      className={`absolute inset-0 z-30 flex justify-end bg-black/22 ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      onClick={onClose}
    >
      <div
        style={{
          willChange: 'transform',
          contain: 'layout style paint',
          transform: open ? 'translate3d(0, 0, 0)' : 'translate3d(100%, 0, 0)',
          transition: open
            ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 170ms cubic-bezier(0.36, 0, 0.2, 1)',
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-[calc(100%-20px)] h-full bg-[var(--bg)] flex flex-col shadow-[-10px_0_28px_rgba(0,0,0,0.12)] border-l border-[var(--border)]"
      >
        {/* Draggable Header with 日历 / 定时总览 switcher */}
        <div
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return
            startWindowDrag()
          }}
          className="h-11 px-4 flex items-center justify-between border-b border-[var(--border)] shrink-0 cursor-move"
        >
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink)] cursor-pointer py-1 pr-2 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>返回</span>
          </button>

          <div className="flex items-center gap-0.5 bg-[var(--surface)] p-0.5 rounded-full border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] cursor-pointer transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-[var(--pill-active-bg)] text-[var(--ink)] font-medium shadow-xs'
                  : 'text-[var(--ink-faint)] hover:text-[var(--ink)]'
              }`}
            >
              日历
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-2.5 py-0.5 rounded-full text-[11px] cursor-pointer transition-colors ${
                viewMode === 'all'
                  ? 'bg-[var(--pill-active-bg)] text-[var(--ink)] font-medium shadow-xs'
                  : 'text-[var(--ink-faint)] hover:text-[var(--ink)]'
              }`}
            >
              定时总览 ({reminders.length})
            </button>
          </div>

          {viewMode === 'calendar' ? (
            <button
              type="button"
              onClick={() => {
                setViewYear(today.getFullYear())
                setViewMonth0(today.getMonth())
                setSelectedKey(todayKey)
              }}
              className="text-[11.5px] text-sky-500 hover:opacity-80 cursor-pointer"
            >
              今天
            </button>
          ) : (
            <div className="w-6" />
          )}
        </div>

        {viewMode === 'all' ? (
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-[var(--bg-subtle)]">
            {reminders.length === 0 ? (
              <div className="py-16 text-center text-[12px] text-[var(--ink-faint)]">
                暂无定时提醒
              </div>
            ) : (
              reminders.map((r) => {
                const linkedNote = r.noteId ? noteById.get(r.noteId) : undefined
                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      if (linkedNote) {
                        onSelectNote(linkedNote)
                        onClose()
                      }
                    }}
                    className={`rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      linkedNote ? 'cursor-pointer hover:border-[var(--ink-faint)]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-500 font-medium shrink-0">
                          {FREQUENCY_LABELS[r.frequency] ?? r.frequency}
                        </span>
                        <span className="text-[12.5px] font-medium text-[var(--ink)] truncate">
                          {linkedNote?.title?.trim() || r.title}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-[var(--ink-muted)] mt-1 flex items-center gap-1">
                        <AlarmClock className="w-3 h-3 text-sky-500 shrink-0" />
                        <span className="truncate">{formatReminderLabel(r)}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteReminder(r.id)
                      }}
                      title="删除此定时"
                      className="p-1.5 rounded-lg text-[var(--ink-faint)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        ) : (
          <>
            {/* Month switcher + calendar grid */}
            <div className="px-4 pt-3 pb-2 shrink-0">
              <div className="flex items-center justify-between mb-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[13px] font-semibold text-[var(--ink)]">
                  {viewYear} 年 {viewMonth0 + 1} 月
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 text-center text-[10.5px] text-[var(--ink-faint)] mb-1">
                {WEEK_HEADERS.map((w) => (
                  <div key={w} className="py-0.5">
                    {w}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center">
                {cells.map((cell, idx) => {
                  if (!cell) return <div key={`e-${idx}`} />
                  const isSelected = cell.key === selectedKey
                  const isToday = cell.key === todayKey
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => setSelectedKey(cell.key)}
                      className={`relative mx-auto w-9 h-9 rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] font-semibold'
                          : isToday
                            ? 'bg-[var(--surface)] text-sky-500 font-semibold'
                            : 'text-[var(--ink)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      <span className={cell.emoji ? 'text-[10.5px] leading-none' : 'text-[12px]'}>
                        {cell.day}
                      </span>
                      {cell.emoji && (
                        <span className="text-[12px] leading-none mt-0.5">{cell.emoji}</span>
                      )}
                      {cell.count > 0 && (
                        <span
                          className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-sky-400' : 'bg-[#D99B00]'
                          }`}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Day Excitement / Mood Emoji Picker Strip */}
            <div className="px-4 py-2 border-t border-[var(--border)] flex items-center justify-between gap-1 shrink-0 bg-[var(--bg)]">
              <div className="flex items-center gap-0.5">
                {EXCITEMENT_EMOJIS.map((item) => {
                  const active = selectedEmoji === item.emoji
                  return (
                    <button
                      key={item.emoji}
                      type="button"
                      title={item.label}
                      onClick={() =>
                        onSetDayEmoji(selectedKey, active ? null : item.emoji)
                      }
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-[15px] cursor-pointer transition-transform active:scale-90 ${
                        active
                          ? 'bg-[var(--surface)] ring-1 ring-sky-400 scale-105'
                          : 'hover:bg-[var(--surface)] opacity-75 hover:opacity-100'
                      }`}
                    >
                      {item.emoji}
                    </button>
                  )
                })}
              </div>
              {selectedEmoji && (
                <button
                  type="button"
                  onClick={() => onSetDayEmoji(selectedKey, null)}
                  title="清除当天表情"
                  className="p-1 rounded-md text-[var(--ink-faint)] hover:text-[var(--ink)] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Scheduled notes for selected date */}
            <div className="flex-1 overflow-y-auto border-t border-[var(--border)] px-4 py-2.5 space-y-2 bg-[var(--bg-subtle)]">
              <div className="text-[11px] font-medium text-[var(--ink-muted)] flex items-center gap-1.5">
                <span>{selectedKey}</span>
                {selectedEmoji && <span>{selectedEmoji}</span>}
                <span>· {selectedItems.length > 0 ? `${selectedItems.length} 项定时` : '无定时'}</span>
              </div>

              {selectedItems.map((r) => {
                const linkedNote = r.noteId ? noteById.get(r.noteId) : undefined
                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      if (linkedNote) {
                        onSelectNote(linkedNote)
                        onClose()
                      }
                    }}
                    className={`rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                      linkedNote ? 'cursor-pointer hover:border-[var(--ink-faint)]' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-medium text-[var(--ink)] truncate">
                        {linkedNote?.title?.trim() || r.title}
                      </div>
                      <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5 flex items-center gap-1">
                        <AlarmClock className="w-3 h-3 text-sky-500" />
                        <span>{formatReminderLabel(r)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onDeleteReminder(r.id)
                      }}
                      title="删除此定时"
                      className="p-1 rounded-md text-[var(--ink-faint)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
})

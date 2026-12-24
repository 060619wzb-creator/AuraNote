import { motion } from 'motion/react'
import type { ReminderFrequency } from '../types'
import { FREQUENCY_LABELS, WEEKDAY_LABELS } from '../utils/schedule'

export interface ScheduleDraft {
  frequency: ReminderFrequency
  time: string
  date: string
  daysOfWeek: number[]
  dayOfMonth: number
  monthOfYear: number
}

interface SchedulePickerProps {
  value: ScheduleDraft
  onChange: (next: ScheduleDraft) => void
  compact?: boolean
}

const FREQUENCIES: ReminderFrequency[] = ['daily', 'weekly', 'monthly', 'yearly', 'once']
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

export function SchedulePicker({ value, onChange, compact }: SchedulePickerProps) {
  const toggleWeekday = (day: number) => {
    const exists = value.daysOfWeek.includes(day)
    const next = exists
      ? value.daysOfWeek.filter((d) => d !== day)
      : [...value.daysOfWeek, day].sort((a, b) => a - b)
    onChange({ ...value, daysOfWeek: next.length > 0 ? next : [day] })
  }

  return (
    <div className={`rounded-xl bg-[#121216] border border-white/[0.07] ${compact ? 'p-2.5' : 'p-3'} space-y-2.5`}>
      {/* Frequency segmented control */}
      <div className="grid grid-cols-5 gap-1 rounded-lg bg-black/40 p-1 border border-white/[0.05]">
        {FREQUENCIES.map((freq) => {
          const active = value.frequency === freq
          return (
            <button
              key={freq}
              type="button"
              onClick={() => onChange({ ...value, frequency: freq })}
              className={`relative py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                active ? 'text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={compact ? 'freq-pill-compact' : 'freq-pill-main'}
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  className="absolute inset-0 rounded-md bg-zinc-100"
                />
              )}
              <span className="relative z-10">{FREQUENCY_LABELS[freq]}</span>
            </button>
          )
        })}
      </div>

      {/* Dynamic cadence parameters */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {value.frequency === 'once' && (
          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>日期</span>
            <input
              type="date"
              value={value.date}
              onChange={(e) => onChange({ ...value, date: e.target.value })}
              className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1 text-zinc-100 text-xs focus:outline-none focus:border-white/30"
            />
          </label>
        )}

        {value.frequency === 'weekly' && (
          <div className="flex items-center gap-1 w-full">
            <span className="text-zinc-500 mr-1 text-[11px]">周</span>
            {WEEKDAYS.map((day) => {
              const selected = value.daysOfWeek.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleWeekday(day)}
                  className={`w-7 h-7 rounded-lg text-[11px] font-medium transition-all cursor-pointer border ${
                    selected
                      ? 'bg-zinc-100 text-zinc-950 border-zinc-100 shadow-sm'
                      : 'bg-zinc-900/60 text-zinc-400 border-white/[0.06] hover:border-white/15 hover:text-zinc-200'
                  }`}
                >
                  {WEEKDAY_LABELS[day]}
                </button>
              )
            })}
          </div>
        )}

        {value.frequency === 'monthly' && (
          <label className="flex items-center gap-1.5 text-zinc-400">
            <span>每月</span>
            <select
              value={value.dayOfMonth}
              onChange={(e) => onChange({ ...value, dayOfMonth: Number(e.target.value) })}
              className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-zinc-100 text-xs focus:outline-none focus:border-white/30"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d} className="bg-zinc-900">
                  {d} 日
                </option>
              ))}
            </select>
          </label>
        )}

        {value.frequency === 'yearly' && (
          <div className="flex items-center gap-1.5 text-zinc-400">
            <span>每年</span>
            <select
              value={value.monthOfYear}
              onChange={(e) => onChange({ ...value, monthOfYear: Number(e.target.value) })}
              className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-zinc-100 text-xs focus:outline-none focus:border-white/30"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m} className="bg-zinc-900">
                  {m} 月
                </option>
              ))}
            </select>
            <select
              value={value.dayOfMonth}
              onChange={(e) => onChange({ ...value, dayOfMonth: Number(e.target.value) })}
              className="bg-zinc-900 border border-white/10 rounded-lg px-2 py-1 text-zinc-100 text-xs focus:outline-none focus:border-white/30"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d} className="bg-zinc-900">
                  {d} 日
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="flex items-center gap-1.5 text-zinc-400 ml-auto">
          <span>时刻</span>
          <input
            type="time"
            value={value.time}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            className="bg-zinc-900/90 border border-white/10 rounded-lg px-2 py-1 text-zinc-100 text-xs focus:outline-none focus:border-white/30"
          />
        </label>
      </div>
    </div>
  )
}

import { memo } from 'react'
import { AlarmClock, X } from 'lucide-react'
import type { ReminderFrequency } from '../types'
import { getTodayDateString, WEEKDAY_LABELS } from '../utils/schedule'

export interface NoteAlarmDraft {
  enabled: boolean
  frequency: ReminderFrequency
  date: string
  startDate: string
  endDate: string
  daysOfWeek: number[]
  time: string
}

interface AlarmPopoverProps {
  open: boolean
  value: NoteAlarmDraft
  onChange: (next: NoteAlarmDraft) => void
  onClose: () => void
  onClear: () => void
}

const FREQS: { id: ReminderFrequency; label: string }[] = [
  { id: 'once', label: '单次' },
  { id: 'daily', label: '每日' },
  { id: 'weekly', label: '每周' },
]

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

function getFutureDatePlusDays(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const AlarmPopover = memo(function AlarmPopover({
  open,
  value,
  onChange,
  onClose,
  onClear,
}: AlarmPopoverProps) {
  const now = new Date()
  const nowYear = now.getFullYear()
  const nowMonth = now.getMonth() + 1
  const nowDay = now.getDate()
  const nowHour = now.getHours()
  const nowMinute = now.getMinutes()
  const todayStr = getTodayDateString()

  const years = Array.from({ length: 10 }, (_, i) => nowYear + i)

  const [yStr, mStr, dStr] = (value.date || todayStr).split('-')
  const year = Math.max(nowYear, Number(yStr) || nowYear)
  const minMonth = year === nowYear ? nowMonth : 1
  const months = Array.from({ length: 12 - minMonth + 1 }, (_, i) => minMonth + i)
  const month = Math.max(minMonth, Math.min(12, Number(mStr) || minMonth))
  const maxDays = new Date(year, month, 0).getDate()
  const minDay = year === nowYear && month === nowMonth ? nowDay : 1
  const days = Array.from({ length: maxDays - minDay + 1 }, (_, i) => minDay + i)
  const day = Math.max(minDay, Math.min(maxDays, Number(dStr) || minDay))

  const isTodayOnce =
    value.frequency === 'once' && year === nowYear && month === nowMonth && day === nowDay

  const [hhStr, mmStr] = (value.time || '09:00').split(':')
  const minHour = isTodayOnce ? nowHour : 0
  const hours = Array.from({ length: 24 - minHour }, (_, i) => String(minHour + i).padStart(2, '0'))
  const parsedH = Number(hhStr)
  const safeHourNum = Number.isNaN(parsedH) ? minHour : Math.max(minHour, Math.min(23, parsedH))
  const hour = String(safeHourNum).padStart(2, '0')

  const minMinute = isTodayOnce && safeHourNum === nowHour ? nowMinute : 0
  const minutes = Array.from({ length: 60 - minMinute }, (_, i) => String(minMinute + i).padStart(2, '0'))
  const parsedM = Number(mmStr)
  const safeMinNum = Number.isNaN(parsedM) ? minMinute : Math.max(minMinute, Math.min(59, parsedM))
  const minute = String(safeMinNum).padStart(2, '0')

  const safeStartDate = value.startDate && value.startDate >= todayStr ? value.startDate : todayStr
  const safeEndDate =
    value.endDate && value.endDate >= safeStartDate
      ? value.endDate
      : getFutureDatePlusDays(6)

  const clampOnce = (nextY: number, nextM: number, nextD: number, nextH: number, nextMin: number) => {
    const cy = Math.max(nowYear, nextY)
    const cMinM = cy === nowYear ? nowMonth : 1
    const cm = Math.max(cMinM, Math.min(12, nextM))
    const cMaxD = new Date(cy, cm, 0).getDate()
    const cMinD = cy === nowYear && cm === nowMonth ? nowDay : 1
    const cd = Math.max(cMinD, Math.min(cMaxD, nextD))

    const todayFlag = cy === nowYear && cm === nowMonth && cd === nowDay
    const cMinH = todayFlag ? nowHour : 0
    const ch = Math.max(cMinH, Math.min(23, nextH))
    const cMinMin = todayFlag && ch === nowHour ? nowMinute : 0
    const cmin = Math.max(cMinMin, Math.min(59, nextMin))

    return {
      date: `${cy}-${String(cm).padStart(2, '0')}-${String(cd).padStart(2, '0')}`,
      time: `${String(ch).padStart(2, '0')}:${String(cmin).padStart(2, '0')}`,
    }
  }

  const toggleWeekday = (d: number) => {
    const cur = value.daysOfWeek.length > 0 ? value.daysOfWeek : [1, 2, 3, 4, 5]
    const next = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)
    onChange({ ...value, enabled: true, daysOfWeek: next.length > 0 ? next : [d] })
  }

  const selectCls =
    'bg-[var(--surface)] border border-[var(--border)] rounded-lg px-1.5 py-1 text-[11.5px] text-[var(--ink)] focus:outline-none cursor-pointer'

  return (
    <div
      style={{
        transformOrigin: '48px bottom',
        willChange: 'transform, opacity',
        contain: 'layout style paint',
        transform: open
          ? 'translate3d(0, 0, 0) scale(1)'
          : 'translate3d(-4px, 12px, 0) scale(0.72)',
        opacity: open ? 1 : 0,
        transition: open
          ? 'transform 220ms cubic-bezier(0.34, 1.46, 0.64, 1), opacity 140ms ease-out'
          : 'transform 155ms cubic-bezier(0.36, 0, 0.2, 1), opacity 125ms ease-in',
      }}
      className={`absolute bottom-10 left-0 z-20 w-[272px] rounded-2xl bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_14px_38px_rgba(0,0,0,0.22)] p-3 space-y-2.5 ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-[var(--ink)] flex items-center gap-1.5">
          <AlarmClock className="w-3.5 h-3.5 text-sky-500" />
          定时提醒
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded text-[var(--ink-faint)] hover:text-[var(--ink)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3 clean modes: 单次 / 每日 / 每周 */}
      <div className="grid grid-cols-3 gap-0.5 bg-[var(--surface)] p-0.5 rounded-lg border border-[var(--border)]">
        {FREQS.map((f) => {
          const active = value.frequency === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                if (f.id === 'once') {
                  const c = clampOnce(year, month, day, safeHourNum, safeMinNum)
                  onChange({ ...value, enabled: true, frequency: 'once', date: c.date, time: c.time })
                } else {
                  onChange({
                    ...value,
                    enabled: true,
                    frequency: f.id,
                    startDate: safeStartDate,
                    endDate: f.id === 'daily' ? safeEndDate : value.endDate,
                    daysOfWeek: value.daysOfWeek.length > 0 ? value.daysOfWeek : [1, 2, 3, 4, 5],
                  })
                }
              }}
              className={`py-1 rounded-md text-[11px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] font-medium'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {f.label}
            </button>
          )
        })}
      </div>

      {/* Mode 1: 单次 — exact future date */}
      {value.frequency === 'once' && (
        <div className="grid grid-cols-3 gap-1.5">
          <select
            value={year}
            onChange={(e) => {
              const c = clampOnce(Number(e.target.value), month, day, safeHourNum, safeMinNum)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            }}
            className={selectCls}
          >
            {years.map((y) => (
              <option key={y} value={y} className="bg-[var(--bg)] text-[var(--ink)]">
                {y}年
              </option>
            ))}
          </select>
          <select
            value={month}
            onChange={(e) => {
              const c = clampOnce(year, Number(e.target.value), day, safeHourNum, safeMinNum)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            }}
            className={selectCls}
          >
            {months.map((m) => (
              <option key={m} value={m} className="bg-[var(--bg)] text-[var(--ink)]">
                {m}月
              </option>
            ))}
          </select>
          <select
            value={day}
            onChange={(e) => {
              const c = clampOnce(year, month, Number(e.target.value), safeHourNum, safeMinNum)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            }}
            className={selectCls}
          >
            {days.map((d) => (
              <option key={d} value={d} className="bg-[var(--bg)] text-[var(--ink)]">
                {d}日
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Mode 2: 每日 — startDate to endDate */}
      {value.frequency === 'daily' && (
        <div className="space-y-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--ink-muted)] shrink-0">从</span>
            <input
              type="date"
              min={todayStr}
              value={safeStartDate}
              onChange={(e) => {
                const nextS = e.target.value < todayStr ? todayStr : e.target.value
                const nextE = safeEndDate < nextS ? nextS : safeEndDate
                onChange({ ...value, enabled: true, startDate: nextS, endDate: nextE })
              }}
              className={`${selectCls} flex-1`}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--ink-muted)] shrink-0">到</span>
            <input
              type="date"
              min={safeStartDate}
              value={safeEndDate}
              onChange={(e) => {
                const nextE = e.target.value < safeStartDate ? safeStartDate : e.target.value
                onChange({ ...value, enabled: true, startDate: safeStartDate, endDate: nextE })
              }}
              className={`${selectCls} flex-1`}
            />
          </div>
        </div>
      )}

      {/* Mode 3: 每周 — pick weekdays (e.g. Mon-Fri) */}
      {value.frequency === 'weekly' && (
        <div className="flex items-center justify-between gap-1">
          {WEEKDAYS.map((d) => {
            const on = (value.daysOfWeek.length > 0 ? value.daysOfWeek : [1, 2, 3, 4, 5]).includes(d)
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggleWeekday(d)}
                className={`w-7 h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                  on
                    ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] border-transparent'
                    : 'bg-[var(--surface)] text-[var(--ink-muted)] border-[var(--border)] hover:text-[var(--ink)]'
                }`}
              >
                {WEEKDAY_LABELS[d]}
              </button>
            )
          })}
        </div>
      )}

      {/* Bounded Time selects (Hour : Minute) */}
      <div className="flex items-center gap-1.5">
        <select
          value={hour}
          onChange={(e) => {
            const nh = Number(e.target.value)
            if (value.frequency === 'once') {
              const c = clampOnce(year, month, day, nh, safeMinNum)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            } else {
              onChange({
                ...value,
                enabled: true,
                time: `${String(nh).padStart(2, '0')}:${minute}`,
              })
            }
          }}
          className={`${selectCls} flex-1`}
        >
          {hours.map((h) => (
            <option key={h} value={h} className="bg-[var(--bg)] text-[var(--ink)]">
              {h} 时
            </option>
          ))}
        </select>
        <span className="text-[var(--ink-faint)] font-semibold">:</span>
        <select
          value={minute}
          onChange={(e) => {
            const nm = Number(e.target.value)
            if (value.frequency === 'once') {
              const c = clampOnce(year, month, day, safeHourNum, nm)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            } else {
              onChange({
                ...value,
                enabled: true,
                time: `${hour}:${String(nm).padStart(2, '0')}`,
              })
            }
          }}
          className={`${selectCls} flex-1`}
        >
          {minutes.map((m) => (
            <option key={m} value={m} className="bg-[var(--bg)] text-[var(--ink)]">
              {m} 分
            </option>
          ))}
        </select>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between pt-0.5">
        {value.enabled ? (
          <button
            type="button"
            onClick={onClear}
            className="text-[11.5px] text-red-500 hover:underline cursor-pointer"
          >
            取消定时
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => {
            if (value.frequency === 'once') {
              const c = clampOnce(year, month, day, safeHourNum, safeMinNum)
              onChange({ ...value, enabled: true, date: c.date, time: c.time })
            } else if (value.frequency === 'daily') {
              onChange({
                ...value,
                enabled: true,
                startDate: safeStartDate,
                endDate: safeEndDate,
                time: `${hour}:${minute}`,
              })
            } else {
              onChange({
                ...value,
                enabled: true,
                startDate: safeStartDate,
                daysOfWeek: value.daysOfWeek.length > 0 ? value.daysOfWeek : [1, 2, 3, 4, 5],
                time: `${hour}:${minute}`,
              })
            }
            onClose()
          }}
          className="px-3 py-1 rounded-lg text-[11.5px] font-medium bg-[var(--btn-bg)] text-[var(--btn-fg)] cursor-pointer hover:opacity-90"
        >
          确定
        </button>
      </div>
    </div>
  )
})

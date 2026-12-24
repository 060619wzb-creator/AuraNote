import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  BellRing,
  Gamepad2,
  Moon,
  Palette,
  Plus,
  Power,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { AppSettings, ReminderFrequency, ReminderSchedule, ThemeMode } from '../types'
import {
  createId,
  formatReminderLabel,
  getDefaultTimeString,
  getTodayDateString,
  WEEKDAY_LABELS,
} from '../utils/schedule'
import {
  applyAppearanceInHost,
  setAutoStartInHost,
  setModalLockInHost,
  startWindowDrag,
  triggerTestReminder,
} from '../bridge'

interface SettingsSheetProps {
  open: boolean
  reminders: ReminderSchedule[]
  settings: AppSettings
  onClose: () => void
  onAddReminder: (r: ReminderSchedule) => void
  onToggleReminder: (id: string) => void
  onDeleteReminder: (id: string) => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
}

const FREQ_OPTIONS: { id: ReminderFrequency; label: string }[] = [
  { id: 'once', label: '单次' },
  { id: 'daily', label: '每日' },
  { id: 'weekly', label: '每周' },
]

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

const BOT_PRESETS: { value: string; label: string; bg: string }[] = [
  { value: 'auto', label: '跟随主题', bg: 'linear-gradient(135deg, #ffffff 50%, #141416 50%)' },
  { value: '#FFFFFF', label: '瓷白', bg: '#FFFFFF' },
  { value: '#141416', label: '曜黑', bg: '#141416' },
  { value: '#E0F2FE', label: '冰蓝', bg: '#E0F2FE' },
  { value: '#FCE7F3', label: '樱粉', bg: '#FCE7F3' },
  { value: '#DCFCE7', label: '薄荷', bg: '#DCFCE7' },
  { value: '#EDE9FE', label: '柔紫', bg: '#EDE9FE' },
  { value: '#FEF3C7', label: '暖杏', bg: '#FEF3C7' },
]

export function SettingsSheet({
  open,
  reminders,
  settings,
  onClose,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  onUpdateSettings,
}: SettingsSheetProps) {
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [frequency, setFrequency] = useState<ReminderFrequency>('once')
  const [time, setTime] = useState(getDefaultTimeString)
  const [date, setDate] = useState(getTodayDateString)
  const [startDate, setStartDate] = useState(getTodayDateString)
  const [endDate, setEndDate] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 6)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5])

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) => {
      const next = prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
      return next.length > 0 ? next : [d]
    })
  }

  const handleSaveReminder = () => {
    const trimmed = title.trim()
    if (!trimmed) return
    const todayStr = getTodayDateString()
    const safeS = startDate < todayStr ? todayStr : startDate
    const safeE = endDate < safeS ? safeS : endDate
    onAddReminder({
      id: createId(),
      title: trimmed,
      frequency,
      time,
      date: frequency === 'once' ? (date < todayStr ? todayStr : date) : undefined,
      startDate: frequency === 'daily' || frequency === 'weekly' ? safeS : undefined,
      endDate: frequency === 'daily' ? safeE : undefined,
      daysOfWeek: frequency === 'weekly' ? daysOfWeek : undefined,
      enabled: true,
      createdAt: new Date().toISOString(),
    })
    setTitle('')
    setAdding(false)
  }

  const handleToggleAutoStart = () => {
    const next = !settings.autoStart
    onUpdateSettings({ autoStart: next })
    setAutoStartInHost(next)
  }

  const handleChangeTheme = (theme: ThemeMode) => {
    onUpdateSettings({ theme })
    applyAppearanceInHost(theme, settings.botColor)
  }

  const handleChangeBotColor = (botColor: string) => {
    onUpdateSettings({ botColor })
    applyAppearanceInHost(settings.theme, botColor)
  }

  const isCustomColor =
    settings.botColor !== 'auto' && !BOT_PRESETS.some((p) => p.value.toLowerCase() === settings.botColor.toLowerCase())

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
            {/* Draggable Sheet Header */}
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
              <span className="text-[12.5px] font-medium text-[var(--ink-muted)]">设置</span>
              <div className="w-10" />
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {/* Appearance: Day/Night theme + Bot color */}
              <section className="space-y-3">
                {/* Day / Night Theme Switch */}
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[var(--ink)] flex items-center gap-2">
                    {settings.theme === 'dark' ? (
                      <Moon className="w-4 h-4 text-[var(--ink-muted)]" />
                    ) : (
                      <Sun className="w-4 h-4 text-[var(--ink-muted)]" />
                    )}
                    外观主题
                  </span>

                  <div className="flex items-center gap-0.5 bg-[var(--surface)] p-0.5 rounded-full border border-[var(--border)]">
                    {(
                      [
                        { id: 'auto', label: '自动' },
                        { id: 'light', label: '白天' },
                        { id: 'dark', label: '夜晚' },
                      ] as const
                    ).map((t) => {
                      const active = settings.theme === t.id
                      return (
                        <button
                          key={t.id}
                          type="button"
                          title={t.id === 'auto' ? '18:00 自动切夜晚，06:00 自动切白天' : t.label}
                          onClick={() => handleChangeTheme(t.id)}
                          className={`relative px-2.5 py-1 rounded-full text-[11.5px] flex items-center gap-1 transition-colors cursor-pointer ${
                            active ? 'text-[var(--ink)] font-medium' : 'text-[var(--ink-faint)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="theme-mode-pill"
                              transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                              className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-xs"
                            />
                          )}
                          <span className="relative z-10">{t.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Custom Bot Icon Color */}
                <div className="space-y-2">
                  <span className="text-[12.5px] text-[var(--ink-muted)] flex items-center gap-2">
                    <Palette className="w-3.5 h-3.5" />
                    机器人图标颜色
                  </span>
                  <div className="flex items-center flex-wrap gap-2">
                    {BOT_PRESETS.map((p) => {
                      const active = settings.botColor.toLowerCase() === p.value.toLowerCase()
                      return (
                        <button
                          key={p.value}
                          type="button"
                          title={p.label}
                          onClick={() => handleChangeBotColor(p.value)}
                          style={{ background: p.bg }}
                          className={`w-6 h-6 rounded-full cursor-pointer transition-transform active:scale-90 border ${
                            active
                              ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[var(--bg)] border-black/20 scale-105'
                              : 'border-[var(--border-strong)] hover:scale-105'
                          }`}
                        />
                      )
                    })}

                    {/* Custom color wheel */}
                    <label
                      title="自定义任意颜色"
                      onClick={() => {
                        setModalLockInHost(true)
                        window.addEventListener(
                          'focus',
                          () => window.setTimeout(() => setModalLockInHost(false), 300),
                          { once: true }
                        )
                      }}
                      style={{
                        background: isCustomColor
                          ? settings.botColor
                          : 'conic-gradient(from 0deg, #f87171, #fbbf24, #34d399, #60a5fa, #a78bfa, #f472b6, #f87171)',
                      }}
                      className={`w-6 h-6 rounded-full cursor-pointer border transition-transform hover:scale-105 ${
                        isCustomColor
                          ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[var(--bg)] border-black/20'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      <input
                        type="color"
                        value={isCustomColor ? settings.botColor : '#7dd3fc'}
                        onChange={(e) => handleChangeBotColor(e.target.value)}
                        onBlur={() => setModalLockInHost(false)}
                        className="opacity-0 w-0 h-0"
                      />
                    </label>
                  </div>
                </div>
              </section>

              {/* Reminders section */}
              <section className="space-y-2.5 pt-3 border-t border-[var(--border)]">
                <div className="flex items-center justify-between">
                  <h2 className="text-[13px] font-semibold text-[var(--ink)]">定时提醒</h2>
                  <button
                    type="button"
                    onClick={() => setAdding((v) => !v)}
                    className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[var(--btn-bg)] text-[var(--btn-fg)] transition-opacity hover:opacity-90 cursor-pointer flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    添加
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {adding && (
                    <motion.div
                      initial={{ opacity: 0, height: 0, scale: 0.97 }}
                      animate={{ opacity: 1, height: 'auto', scale: 1 }}
                      exit={{ opacity: 0, height: 0, scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="overflow-hidden"
                    >
                      <div className="rounded-xl bg-[var(--surface)] p-3 space-y-2.5 border border-[var(--border)]">
                        <input
                          type="text"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="提醒内容或计划..."
                          autoFocus
                          className="w-full bg-[var(--bg)] rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] border border-[var(--border)] focus:outline-none"
                        />

                        <div className="grid grid-cols-3 gap-1 bg-[var(--bg)] p-1 rounded-lg border border-[var(--border)]">
                          {FREQ_OPTIONS.map((f) => {
                            const active = frequency === f.id
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => setFrequency(f.id)}
                                className={`relative py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                                  active ? 'text-[var(--btn-fg)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                                }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="settings-freq-pill"
                                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                                    className="absolute inset-0 rounded-md bg-[var(--btn-bg)]"
                                  />
                                )}
                                <span className="relative z-10">{f.label}</span>
                              </button>
                            )
                          })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          {frequency === 'once' && (
                            <input
                              type="date"
                              min={getTodayDateString()}
                              value={date < getTodayDateString() ? getTodayDateString() : date}
                              onChange={(e) => {
                                const todayStr = getTodayDateString()
                                setDate(e.target.value < todayStr ? todayStr : e.target.value)
                              }}
                              className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-2 py-1 text-[var(--ink)] focus:outline-none"
                            />
                          )}

                          {frequency === 'daily' && (
                            <div className="flex items-center gap-1.5 w-full">
                              <input
                                type="date"
                                min={getTodayDateString()}
                                value={startDate < getTodayDateString() ? getTodayDateString() : startDate}
                                onChange={(e) => {
                                  const s = e.target.value < getTodayDateString() ? getTodayDateString() : e.target.value
                                  setStartDate(s)
                                  if (endDate < s) setEndDate(s)
                                }}
                                className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-1.5 py-1 text-[11px] text-[var(--ink)] focus:outline-none"
                              />
                              <span className="text-[var(--ink-faint)]">~</span>
                              <input
                                type="date"
                                min={startDate}
                                value={endDate < startDate ? startDate : endDate}
                                onChange={(e) => setEndDate(e.target.value < startDate ? startDate : e.target.value)}
                                className="flex-1 bg-[var(--bg)] border border-[var(--border)] rounded-lg px-1.5 py-1 text-[11px] text-[var(--ink)] focus:outline-none"
                              />
                            </div>
                          )}

                          {frequency === 'weekly' && (
                            <div className="flex items-center gap-1 w-full">
                              {WEEKDAYS.map((d) => {
                                const on = daysOfWeek.includes(d)
                                return (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => toggleDay(d)}
                                    className={`w-7 h-7 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                                      on
                                        ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] border-transparent'
                                        : 'bg-[var(--bg)] text-[var(--ink-muted)] border-[var(--border)] hover:text-[var(--ink)]'
                                    }`}
                                  >
                                    {WEEKDAY_LABELS[d]}
                                  </button>
                                )
                              })}
                            </div>
                          )}

                          <div className="ml-auto flex items-center gap-1">
                            <select
                              value={(time || '09:00').split(':')[0]}
                              onChange={(e) => {
                                const mm = (time || '09:00').split(':')[1] ?? '00'
                                setTime(`${e.target.value}:${mm}`)
                              }}
                              className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-1.5 py-1 text-[var(--ink)] focus:outline-none cursor-pointer"
                            >
                              {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')).map((h) => (
                                <option key={h} value={h} className="bg-[var(--bg)] text-[var(--ink)]">
                                  {h}时
                                </option>
                              ))}
                            </select>
                            <span className="text-[var(--ink-faint)]">:</span>
                            <select
                              value={(time || '09:00').split(':')[1] ?? '00'}
                              onChange={(e) => {
                                const hh = (time || '09:00').split(':')[0] ?? '09'
                                setTime(`${hh}:${e.target.value}`)
                              }}
                              className="bg-[var(--bg)] border border-[var(--border)] rounded-lg px-1.5 py-1 text-[var(--ink)] focus:outline-none cursor-pointer"
                            >
                              {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                                <option key={m} value={m} className="bg-[var(--bg)] text-[var(--ink)]">
                                  {m}分
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setAdding(false)}
                            className="px-2.5 py-1 rounded-lg text-[12px] text-[var(--ink-muted)] hover:bg-[var(--surface-hover)] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveReminder}
                            disabled={!title.trim()}
                            className="px-3 py-1 rounded-lg text-[12px] font-medium bg-[var(--btn-bg)] text-[var(--btn-fg)] disabled:opacity-30 cursor-pointer"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {reminders.length === 0 ? (
                  <p className="text-[12px] text-[var(--ink-faint)] py-1">暂无定时</p>
                ) : (
                  <div className="divide-y divide-[var(--border)] border-t border-b border-[var(--border)]">
                    <AnimatePresence initial={false}>
                      {reminders.map((r) => (
                        <motion.div
                          key={r.id}
                          layout
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                          className={`py-2.5 flex items-center justify-between gap-3 ${
                            r.enabled ? '' : 'opacity-45'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-[var(--ink)] truncate">
                              {r.title}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                              {formatReminderLabel(r)}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onDeleteReminder(r.id)}
                              className="p-1.5 rounded-lg text-[var(--ink-faint)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => onToggleReminder(r.id)}
                              className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                                r.enabled ? 'bg-[var(--btn-bg)]' : 'bg-[var(--surface-hover)]'
                              }`}
                            >
                              <motion.div
                                layout
                                transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                                className={`w-4 h-4 rounded-full shadow-xs ${
                                  r.enabled
                                    ? 'bg-[var(--btn-fg)] ml-auto'
                                    : 'bg-[var(--ink-faint)]'
                                }`}
                              />
                            </button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </section>

              {/* System Preferences */}
              <section className="space-y-1 pt-2 border-t border-[var(--border)]">
                <div className="flex items-center justify-between py-2">
                  <span className="text-[13px] text-[var(--ink)] flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 text-[var(--ink-muted)]" />
                    全屏游戏自动隐藏
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ gameModeAutoHide: !settings.gameModeAutoHide })
                    }
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                      settings.gameModeAutoHide ? 'bg-[var(--btn-bg)]' : 'bg-[var(--surface-hover)]'
                    }`}
                  >
                    <motion.div
                      layout
                      transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                      className={`w-4 h-4 rounded-full shadow-xs ${
                        settings.gameModeAutoHide
                          ? 'bg-[var(--btn-fg)] ml-auto'
                          : 'bg-[var(--ink-faint)]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between py-2">
                  <span className="text-[13px] text-[var(--ink)] flex items-center gap-2">
                    <Power className="w-4 h-4 text-[var(--ink-muted)]" />
                    开机自动启动
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAutoStart}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                      settings.autoStart ? 'bg-[var(--btn-bg)]' : 'bg-[var(--surface-hover)]'
                    }`}
                  >
                    <motion.div
                      layout
                      transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                      className={`w-4 h-4 rounded-full shadow-xs ${
                        settings.autoStart ? 'bg-[var(--btn-fg)] ml-auto' : 'bg-[var(--ink-faint)]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between py-2">
                  <span className="text-[13px] text-[var(--ink)] flex items-center gap-2">
                    {settings.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-[var(--ink-muted)]" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-[var(--ink-faint)]" />
                    )}
                    提醒提示音
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                      settings.soundEnabled ? 'bg-[var(--btn-bg)]' : 'bg-[var(--surface-hover)]'
                    }`}
                  >
                    <motion.div
                      layout
                      transition={{ type: 'spring', stiffness: 550, damping: 34 }}
                      className={`w-4 h-4 rounded-full shadow-xs ${
                        settings.soundEnabled ? 'bg-[var(--btn-fg)] ml-auto' : 'bg-[var(--ink-faint)]'
                      }`}
                    />
                  </button>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => triggerTestReminder()}
                    className="w-full py-2 rounded-xl text-[12px] font-medium text-[var(--ink)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    测试桌面提醒
                  </button>
                </div>
              </section>
            </div>
          </div>
        </div>
  )
}

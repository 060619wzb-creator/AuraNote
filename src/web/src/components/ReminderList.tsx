import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bell, BellRing, CalendarClock, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { ReminderSchedule } from '../types'
import {
  createId,
  formatReminderLabel,
  FREQUENCY_LABELS,
  getDefaultTimeString,
  getTodayDateString,
} from '../utils/schedule'
import { SchedulePicker, type ScheduleDraft } from './SchedulePicker'
import { triggerTestReminder } from '../bridge'

interface ReminderListProps {
  reminders: ReminderSchedule[]
  onAdd: (reminder: ReminderSchedule) => void
  onToggle: (id: string) => void
  onDelete: (id: string) => void
}

export function ReminderList({ reminders, onAdd, onToggle, onDelete }: ReminderListProps) {
  const [composerOpen, setComposerOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [draft, setDraft] = useState<ScheduleDraft>({
    frequency: 'daily',
    time: getDefaultTimeString(),
    date: getTodayDateString(),
    daysOfWeek: [1, 2, 3, 4, 5],
    dayOfMonth: new Date().getDate(),
    monthOfYear: new Date().getMonth() + 1,
  })

  const handleCreate = () => {
    const trimmed = title.trim()
    if (!trimmed) return
    const next: ReminderSchedule = {
      id: createId(),
      title: trimmed,
      frequency: draft.frequency,
      time: draft.time,
      date: draft.frequency === 'once' ? draft.date : undefined,
      daysOfWeek: draft.frequency === 'weekly' ? draft.daysOfWeek : undefined,
      dayOfMonth:
        draft.frequency === 'monthly' || draft.frequency === 'yearly'
          ? draft.dayOfMonth
          : undefined,
      monthOfYear: draft.frequency === 'yearly' ? draft.monthOfYear : undefined,
      enabled: true,
      createdAt: new Date().toISOString(),
    }
    onAdd(next)
    setTitle('')
    setComposerOpen(false)
  }

  return (
    <div className="space-y-3">
      {/* Header action strip */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
          <CalendarClock className="w-3.5 h-3.5 text-zinc-500" />
          <span>支持每日 · 每周 · 每月 · 年度计划</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => triggerTestReminder()}
            className="px-2.5 py-1 rounded-lg text-[11px] text-zinc-400 hover:text-zinc-100 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors cursor-pointer flex items-center gap-1"
            title="发送一条桌面提醒测试"
          >
            <BellRing className="w-3 h-3" />
            测试提醒
          </button>
          <button
            type="button"
            onClick={() => setComposerOpen((v) => !v)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors cursor-pointer flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            新建计划
          </button>
        </div>
      </div>

      {/* Expandable creator */}
      <AnimatePresence initial={false}>
        {composerOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl bg-[#111114] border border-white/[0.09] p-3 space-y-2.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreate()
                }}
                placeholder="输入提醒事项或月度/年度计划..."
                autoFocus
                className="w-full bg-black/45 border border-white/[0.08] rounded-xl px-3 py-2 text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
              />

              <SchedulePicker value={draft} onChange={setDraft} />

              <div className="flex items-center justify-end gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="px-3 py-1.5 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/5 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleCreate}
                  disabled={!title.trim()}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  创建定时提醒
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reminders list */}
      {reminders.length === 0 ? (
        <div className="py-12 text-center space-y-2">
          <div className="w-10 h-10 mx-auto rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center text-zinc-500">
            <Sparkles className="w-4.5 h-4.5" />
          </div>
          <p className="text-xs text-zinc-400">暂无定时计划</p>
          <p className="text-[11px] text-zinc-600">
            可按每天、每周、每月或每年设定精准提醒，到点桌面弹出提示
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {reminders.map((r) => (
              <motion.div
                key={r.id}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: -20, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className={`group rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  r.enabled
                    ? 'bg-[#111114] border-white/[0.07] hover:border-white/[0.14]'
                    : 'bg-[#0D0D10] border-white/[0.04] opacity-55'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-md border font-medium ${
                        r.frequency === 'yearly'
                          ? 'bg-amber-500/12 text-amber-300 border-amber-500/20'
                          : 'bg-sky-500/10 text-sky-300 border-sky-500/20'
                      }`}
                    >
                      {FREQUENCY_LABELS[r.frequency]}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono">
                      {formatReminderLabel(r)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] text-zinc-100 truncate">{r.title}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => triggerTestReminder(r)}
                    title="预览此提醒弹窗"
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(r.id)}
                    title="删除提醒"
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>

                  {/* Animated switch */}
                  <button
                    type="button"
                    onClick={() => onToggle(r.id)}
                    aria-label="切换提醒开关"
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                      r.enabled ? 'bg-zinc-100' : 'bg-zinc-800'
                    }`}
                  >
                    <motion.div
                      layout
                      transition={{ type: 'spring', stiffness: 550, damping: 32 }}
                      className={`w-4 h-4 rounded-full ${
                        r.enabled ? 'bg-zinc-950 ml-auto' : 'bg-zinc-400'
                      }`}
                    />
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}

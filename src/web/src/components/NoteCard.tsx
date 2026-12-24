import { useState } from 'react'
import { motion } from 'motion/react'
import {
  ArrowLeftRight,
  Bell,
  Check,
  Copy,
  Pencil,
  Star,
  Trash2,
  X,
} from 'lucide-react'
import type { NoteItem, ReminderSchedule } from '../types'
import {
  formatRelativeTime,
  formatReminderLabel,
  getShortTermStatus,
} from '../utils/schedule'

interface NoteCardProps {
  note: NoteItem
  reminder?: ReminderSchedule
  onToggleStar: (id: string) => void
  onDelete: (note: NoteItem) => void
  onUpdate: (id: string, content: string) => void
  onMoveCategory: (id: string) => void
  onOpenReminderEditor: (note: NoteItem) => void
}

export function NoteCard({
  note,
  reminder,
  onToggleStar,
  onDelete,
  onUpdate,
  onMoveCategory,
  onOpenReminderEditor,
}: NoteCardProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(note.content)
  const [copied, setCopied] = useState(false)

  const shortStatus =
    note.category === 'short' ? getShortTermStatus(note.createdAt, note.ttlDays ?? 3) : null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(note.content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      // ignore clipboard errors
    }
  }

  const commitEdit = () => {
    const trimmed = draft.trim()
    if (trimmed && trimmed !== note.content) {
      onUpdate(note.id, trimmed)
    }
    setEditing(false)
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -24, scale: 0.95, transition: { duration: 0.16 } }}
      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
      className={`group relative rounded-2xl border px-3.5 py-3 transition-colors duration-200 ${
        note.starred
          ? 'bg-[#141310] border-amber-500/25 hover:border-amber-400/40 shadow-[0_0_24px_rgba(245,158,11,0.05)]'
          : 'bg-[#111114] border-white/[0.065] hover:bg-[#151519] hover:border-white/[0.12]'
      }`}
    >
      {/* Subtle amber left indicator for starred items */}
      {note.starred && (
        <span className="absolute left-0 top-3.5 bottom-3.5 w-[2.5px] rounded-r-full bg-amber-400/90" />
      )}

      <div className="flex items-start gap-2.5">
        {/* Star toggle */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.72 }}
          onClick={() => onToggleStar(note.id)}
          title={note.starred ? '取消星标重点' : '标星为重点'}
          className={`mt-0.5 p-1 -ml-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
            note.starred
              ? 'text-amber-400 hover:bg-amber-400/10'
              : 'text-zinc-600 hover:text-zinc-300 hover:bg-white/[0.05]'
          }`}
        >
          <Star
            className="w-3.5 h-3.5"
            fill={note.starred ? 'currentColor' : 'none'}
            strokeWidth={2}
          />
        </motion.button>

        {/* Body */}
        <div className="flex-1 min-w-0">
          {editing ? (
            <div className="space-y-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault()
                    commitEdit()
                  } else if (e.key === 'Escape') {
                    setDraft(note.content)
                    setEditing(false)
                  }
                }}
                autoFocus
                rows={Math.min(6, Math.max(2, draft.split('\n').length))}
                className="w-full bg-black/50 border border-white/15 rounded-xl px-2.5 py-2 text-[13px] text-zinc-100 leading-relaxed focus:outline-none focus:border-white/30 resize-none"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setDraft(note.content)
                    setEditing(false)
                  }}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={commitEdit}
                  className="px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-950 text-[11px] font-medium hover:bg-white cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  保存
                </button>
              </div>
            </div>
          ) : (
            <div
              onDoubleClick={() => {
                setDraft(note.content)
                setEditing(true)
              }}
              className="text-[13px] text-zinc-100/95 leading-relaxed whitespace-pre-wrap break-words cursor-text"
            >
              {note.content}
            </div>
          )}

          {/* Metadata & action bar */}
          {!editing && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                <span className="text-[11px] text-zinc-500">
                  {formatRelativeTime(note.updatedAt)}
                </span>

                {shortStatus && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md border ${
                      shortStatus.expired
                        ? 'text-red-300/90 bg-red-500/10 border-red-500/20'
                        : shortStatus.urgent
                          ? 'text-amber-300/90 bg-amber-500/10 border-amber-500/20'
                          : 'text-zinc-400 bg-white/[0.04] border-white/[0.06]'
                    }`}
                  >
                    {shortStatus.label}
                  </span>
                )}

                {reminder && reminder.enabled && (
                  <button
                    type="button"
                    onClick={() => onOpenReminderEditor(note)}
                    className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-500/20 hover:bg-sky-500/20 transition-colors cursor-pointer"
                  >
                    <Bell className="w-2.5 h-2.5" />
                    <span className="truncate max-w-[140px]">
                      {formatReminderLabel(reminder)}
                    </span>
                  </button>
                )}
              </div>

              {/* Hover actions */}
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  title="复制内容"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenReminderEditor(note)}
                  title="设置定时提醒"
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    reminder?.enabled
                      ? 'text-sky-400 hover:bg-sky-400/10'
                      : 'text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.07]'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft(note.content)
                    setEditing(true)
                  }}
                  title="编辑"
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveCategory(note.id)}
                  title={note.category === 'short' ? '转存至长久记事' : '移至短期记事'}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(note)}
                  title={note.category === 'long' ? '删除（受保护）' : '立即删除'}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

import { memo } from 'react'
import { AlarmClock, ArrowLeftRight, Image as ImageIcon, Star, Trash2 } from 'lucide-react'
import type { NoteItem, ReminderSchedule } from '../types'
import { formatReminderLabel } from '../utils/schedule'

interface NoteRowProps {
  note: NoteItem
  reminder?: ReminderSchedule
  selected: boolean
  onSelect: (note: NoteItem) => void
  onToggleStar: (id: string) => void
  onDelete: (note: NoteItem) => void
  onMoveCategory: (id: string) => void
}

function formatCreatedTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const mo = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (d.getFullYear() !== now.getFullYear()) {
    return `${d.getFullYear()}/${mo}/${day} ${hh}:${mm}`
  }
  return `${mo}/${day} ${hh}:${mm}`
}

export const NoteRow = memo(function NoteRow({
  note,
  reminder,
  selected,
  onSelect,
  onToggleStar,
  onDelete,
  onMoveCategory,
}: NoteRowProps) {
  const hasTitle = note.category === 'long' && Boolean(note.title?.trim())
  const firstLine = hasTitle
    ? note.title!.trim()
    : note.content.split('\n')[0] || (note.images?.length ? '[图片]' : '')
  const subLine = hasTitle
    ? note.content.split('\n')[0] || ''
    : note.content.split('\n')[1] || ''
  const hasImages = (note.images?.length ?? 0) > 0

  const firstImageSrc = hasImages
    ? typeof note.images![0] === 'string'
      ? note.images![0]
      : note.images![0].src
    : null

  return (
    <div
      style={{ contain: 'layout style' }}
      onClick={() => onSelect(note)}
      className={`group relative flex items-center gap-2.5 pl-3 pr-2.5 py-2 min-h-[48px] rounded-xl cursor-pointer transition-colors border ${
        note.starred
          ? selected
            ? 'bg-amber-500/14 border-amber-500/35'
            : 'bg-amber-500/[0.07] border-amber-500/20 hover:bg-amber-500/[0.11]'
          : selected
            ? 'bg-[var(--surface)] border-[var(--border-strong)]'
            : 'bg-transparent border-transparent hover:bg-[var(--surface)]/75'
      }`}
    >
      {note.starred && (
        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#F59E0B]" />
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onToggleStar(note.id)
        }}
        title={note.starred ? '取消重点星标' : '标为重点'}
        className={`p-0.5 rounded transition-transform active:scale-75 cursor-pointer shrink-0 ${
          note.starred ? 'text-[#F59E0B]' : 'text-[var(--ink-placeholder)] hover:text-[var(--ink-muted)]'
        }`}
      >
        <Star
          className="w-3.5 h-3.5"
          fill={note.starred ? 'currentColor' : 'none'}
          strokeWidth={2}
        />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          {note.starred && (
            <span className="text-[9.5px] px-1 py-0.2 rounded bg-amber-500/15 text-[#D97706] font-semibold shrink-0 leading-tight">
              重点
            </span>
          )}
          <span
            className={`text-[12.5px] truncate ${
              note.starred ? 'text-[var(--ink)] font-semibold' : 'text-[var(--ink-secondary)]'
            }`}
          >
            {firstLine}
          </span>
          {hasImages && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--ink-muted)] shrink-0">
              <ImageIcon className="w-2.5 h-2.5" />
              {note.images!.length}
            </span>
          )}
          {reminder?.enabled && (
            <span
              title={formatReminderLabel(reminder)}
              className="inline-flex items-center text-sky-500 shrink-0"
            >
              <AlarmClock className="w-3 h-3" />
            </span>
          )}
        </div>
        {subLine && (
          <div className="text-[10.5px] text-[var(--ink-faint)] truncate mt-0.5">
            {subLine}
          </div>
        )}
      </div>

      {firstImageSrc && (
        <img
          src={firstImageSrc}
          alt=""
          loading="lazy"
          className="w-7 h-7 rounded-md object-cover border border-[var(--border-strong)] shrink-0"
        />
      )}

      <div className="flex flex-col items-end justify-between self-stretch py-0.5 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onMoveCategory(note.id)
            }}
            title={note.category === 'short' ? '移至月亮（长久）' : '移至太阳（短期）'}
            className="p-0.5 rounded text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface-hover)] opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDelete(note)
            }}
            title={note.category === 'long' ? '删除（受保护）' : '删除'}
            className="p-0.5 rounded text-[var(--ink-faint)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="text-[9.5px] text-[var(--ink-faint)] leading-none tabular-nums mt-1">
          {formatCreatedTime(note.createdAt)}
        </span>
      </div>
    </div>
  )
})

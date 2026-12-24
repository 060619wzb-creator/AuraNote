import { memo, useState } from 'react'
import { EMOJI_GROUPS } from '../utils/emojis'

interface EmojiPickerProps {
  open: boolean
  onSelect: (emoji: string) => void
}

/**
 * Pre-composited GPU layer (`contain: layout style paint` + `translateZ(0)`)
 * with elastic BackEase exhale-open and crisp inhale-close matching the notepad.
 */
export const EmojiPicker = memo(function EmojiPicker({ open, onSelect }: EmojiPickerProps) {
  const [groupId, setGroupId] = useState(EMOJI_GROUPS[0].id)
  const activeGroup = EMOJI_GROUPS.find((g) => g.id === groupId) ?? EMOJI_GROUPS[0]

  return (
    <div
      style={{
        transformOrigin: '16px bottom',
        willChange: 'transform, opacity',
        contain: 'layout style paint',
        transform: open
          ? 'translate3d(0, 0, 0) scale(1)'
          : 'translate3d(-6px, 12px, 0) scale(0.68)',
        opacity: open ? 1 : 0,
        transition: open
          ? 'transform 230ms cubic-bezier(0.34, 1.46, 0.64, 1), opacity 140ms ease-out'
          : 'transform 160ms cubic-bezier(0.36, 0, 0.2, 1), opacity 130ms ease-in',
      }}
      className={`absolute bottom-10 left-0 z-20 w-[264px] rounded-2xl bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_14px_38px_rgba(0,0,0,0.22)] overflow-hidden ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
        {EMOJI_GROUPS.map((g) => {
          const active = g.id === groupId
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroupId(g.id)}
              className={`w-7 h-7 rounded-lg flex items-center justify-center text-[14px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--pill-active-bg)] shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                  : 'opacity-55 hover:opacity-100'
              }`}
            >
              {g.icon}
            </button>
          )
        })}
      </div>

      <div
        style={{ contain: 'strict', transform: 'translateZ(0)' }}
        className="p-2 h-[156px] overflow-y-auto grid grid-cols-8 gap-0.5 content-start"
      >
        {activeGroup.emojis.map((em, idx) => (
          <button
            key={`${groupId}-${idx}`}
            type="button"
            onClick={() => onSelect(em)}
            className="w-7 h-7 rounded-lg hover:bg-[var(--surface)] flex items-center justify-center text-[15px] cursor-pointer active:scale-90 transition-transform"
          >
            {em}
          </button>
        ))}
      </div>
    </div>
  )
})

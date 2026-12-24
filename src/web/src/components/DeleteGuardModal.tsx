import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShieldAlert } from 'lucide-react'
import type { NoteItem } from '../types'

interface DeleteGuardModalProps {
  note: NoteItem | null
  onCancel: () => void
  onConfirm: (id: string) => void
}

export function DeleteGuardModal({ note, onCancel, onConfirm }: DeleteGuardModalProps) {
  const [unlocked, setUnlocked] = useState(false)

  useEffect(() => {
    if (!note) {
      setUnlocked(false)
      return
    }
    setUnlocked(false)
    const timer = window.setTimeout(() => setUnlocked(true), 1000)
    return () => window.clearTimeout(timer)
  }, [note])

  return (
    <AnimatePresence>
      {note && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[6px] p-5"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-2xl bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_24px_60px_rgba(0,0,0,0.3)] overflow-hidden"
          >
            <div className="p-5 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-red-500/12 flex items-center justify-center text-red-500 shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                  请勿轻易删除长久记事
                </h3>
              </div>

              <div className="mt-3.5 rounded-xl bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--ink-secondary)] leading-relaxed max-h-24 overflow-y-auto whitespace-pre-wrap break-words">
                {note.content || '[图片]'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3.5 bg-[var(--bg-subtle)] border-t border-[var(--border)]">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium text-[var(--ink)] bg-[var(--bg)] border border-[var(--border-strong)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
              >
                保留
              </button>
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => onConfirm(note.id)}
                className={`relative overflow-hidden px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-all ${
                  unlocked
                    ? 'bg-red-600 hover:bg-red-700 text-white cursor-pointer'
                    : 'bg-red-500/20 text-red-400 cursor-not-allowed'
                }`}
              >
                {!unlocked && (
                  <motion.span
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 1.0, ease: 'linear' }}
                    style={{ transformOrigin: 'left' }}
                    className="absolute inset-0 bg-red-500/30"
                  />
                )}
                <span className="relative z-10">{unlocked ? '确认删除' : '确认中'}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

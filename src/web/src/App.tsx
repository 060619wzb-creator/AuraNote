import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlarmClock,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyStart,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Image as ImageIcon,
  Languages,
  Loader2,
  Maximize2,
  Minus,
  Moon,
  MoveHorizontal,
  MoveVertical,
  Plus,
  Search,
  Settings,
  Smile,
  Star,
  Sun,
  Undo2,
  X,
} from 'lucide-react'
import type { AppData, NoteCategory, NoteImageItem, NoteItem, ReminderSchedule } from './types'
import {
  applyAppearanceInHost,
  collapseToBubble,
  isDesktopHost,
  loadFallbackData,
  requestHostData,
  requestTranslationInHost,
  saveDataToHost,
  setModalLockInHost,
  startWindowDrag,
  subscribeHostMessages,
} from './bridge'
import { createId, getDefaultTimeString, getTodayDateString } from './utils/schedule'
import { compressImageFile } from './utils/image'
import { NoteRow } from './components/NoteRow'
import { DeleteGuardModal } from './components/DeleteGuardModal'
import { SettingsSheet } from './components/SettingsSheet'
import { CalendarSheet } from './components/CalendarSheet'
import { EmojiPicker } from './components/EmojiPicker'
import { AlarmPopover, type NoteAlarmDraft } from './components/AlarmPopover'
import {
  alignSelectedImages,
  normalizeImages,
  PhotoStage,
  type PhotoAlignMode,
} from './components/PhotoStage'

const DEFAULT_SETTINGS = {
  autoStart: false,
  soundEnabled: true,
  gameModeAutoHide: true,
  theme: 'auto' as const,
  botColor: 'auto',
}

const FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 28, 30, 32, 36, 40]

function resolveTheme(mode: 'auto' | 'light' | 'dark'): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  const h = new Date().getHours()
  return h >= 18 || h < 6 ? 'dark' : 'light'
}

function createDefaultAlarm(): NoteAlarmDraft {
  const today = getTodayDateString()
  const nextWeek = new Date()
  nextWeek.setDate(nextWeek.getDate() + 6)
  const endStr = `${nextWeek.getFullYear()}-${String(nextWeek.getMonth() + 1).padStart(2, '0')}-${String(nextWeek.getDate()).padStart(2, '0')}`
  return {
    enabled: false,
    frequency: 'once',
    date: today,
    startDate: today,
    endDate: endStr,
    daysOfWeek: [1, 2, 3, 4, 5],
    time: getDefaultTimeString(),
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
}

export function App() {
  const [data, setData] = useState<AppData>(() =>
    isDesktopHost()
      ? { notes: [], reminders: [], settings: DEFAULT_SETTINGS }
      : loadFallbackData()
  )
  const [hydrated, setHydrated] = useState(!isDesktopHost())
  const [activeTab, setActiveTab] = useState<NoteCategory>('short')
  const [starOnly, setStarOnly] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)

  // Main editor state
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [draft, setDraft] = useState('')
  const [draftImages, setDraftImages] = useState<NoteImageItem[]>([])
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([])
  const [notesCollapsed, setNotesCollapsed] = useState(true)
  const [overviewFilter, setOverviewFilter] = useState<'all' | 'starred' | 'normal'>('all')
  const [paperWidth, setPaperWidth] = useState(340)
  const [draftStar, setDraftStar] = useState(false)
  const [draftAlarm, setDraftAlarm] = useState<NoteAlarmDraft>(createDefaultAlarm)
  const [activeColor, setActiveColor] = useState<'default' | 'red' | 'blue'>('default')
  const [activeFontSize, setActiveFontSize] = useState<number>(15)
  const [fontPopoverOpen, setFontPopoverOpen] = useState(false)
  const [fontSizeMenu, setFontSizeMenu] = useState<{
    x: number
    y: number
    size: number
  } | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [alarmOpen, setAlarmOpen] = useState(false)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)

  // Bilingual ZH <-> EN Translator state
  const [translateOpen, setTranslateOpen] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translatedText, setTranslatedText] = useState('')
  const [translateDir, setTranslateDir] = useState('')
  const [translateError, setTranslateError] = useState('')
  const [copiedTrans, setCopiedTrans] = useState(false)
  const latestTranslateReqRef = useRef<string>('')
  const skipNextAutoTranslateRef = useRef<boolean>(false)

  // Modals & Undo
  const [deleteGuardNote, setDeleteGuardNote] = useState<NoteItem | null>(null)
  const [undoItem, setUndoItem] = useState<NoteItem | null>(null)
  const undoTimerRef = useRef<number | null>(null)

  const editorRef = useRef<HTMLDivElement | null>(null)
  const paperCanvasRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const toolbarLeftRef = useRef<HTMLDivElement | null>(null)
  const searchWrapRef = useRef<HTMLDivElement | null>(null)

  // Observe paper canvas width for photo drag/resize clamping
  useEffect(() => {
    const el = paperCanvasRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (w) setPaperWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Sync theme attribute to <html> + auto check 18:00 / 06:00 every 30s
  useEffect(() => {
    const apply = () => {
      const resolved = resolveTheme(data.settings.theme ?? 'auto')
      document.documentElement.setAttribute('data-theme', resolved)
    }
    apply()
    if ((data.settings.theme ?? 'auto') !== 'auto') return
    const timer = window.setInterval(apply, 30_000)
    return () => window.clearInterval(timer)
  }, [data.settings.theme])

  useEffect(() => {
    if (!isDesktopHost()) return

    const unsub = subscribeHostMessages((msg) => {
      if (msg.type === 'data:loaded' && msg.payload) {
        const incoming = msg.payload as AppData
        const mergedSettings = {
          ...DEFAULT_SETTINGS,
          ...(incoming.settings ?? {}),
        }
        setData({
          notes: incoming.notes ?? [],
          reminders: incoming.reminders ?? [],
          calendarEmojis: incoming.calendarEmojis ?? {},
          settings: mergedSettings,
        })
        setHydrated(true)
        applyAppearanceInHost(mergedSettings.theme, mergedSettings.botColor)
      } else if (msg.type === 'panel:open') {
        setNotesCollapsed(true)
        window.setTimeout(() => editorRef.current?.focus(), 160)
      } else if (msg.type === 'panel:requestClose') {
        setEmojiOpen(false)
        setAlarmOpen(false)
        setFontPopoverOpen(false)
      } else if (msg.type === 'reminder:openNote') {
        setCalendarOpen(true)
      } else if (msg.type === 'translate:result' && msg.payload) {
        const res = msg.payload as {
          id: string
          success: boolean
          translatedText: string
          direction: string
          error?: string
        }
        if (res.id !== latestTranslateReqRef.current) return
        setTranslating(false)
        setTranslateDir(res.direction ?? '')
        if (res.success) {
          setTranslatedText(res.translatedText)
          setTranslateError('')
        } else {
          setTranslateError(res.error ?? '翻译失败')
        }
      }
    })

    requestHostData()
    return unsub
  }, [])

  useEffect(() => {
    if (!hydrated) return
    saveDataToHost(data)
  }, [data, hydrated])

  // Trigger translation only for explicitly selected sentence (never the entire note!)
  const triggerTranslate = useCallback((sourceText: string) => {
    const trimmed = sourceText.trim()
    if (!trimmed) {
      setTranslatedText('')
      setTranslateError('')
      setTranslating(false)
      return
    }
    const reqId = createId()
    latestTranslateReqRef.current = reqId
    setTranslating(true)
    setTranslateError('')
    requestTranslationInHost(reqId, trimmed)
  }, [])

  // Click-outside handler for Emoji/Alarm/Font popovers & empty Search bar
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        (emojiOpen || alarmOpen || fontPopoverOpen) &&
        toolbarLeftRef.current &&
        !toolbarLeftRef.current.contains(target)
      ) {
        setEmojiOpen(false)
        setAlarmOpen(false)
        setFontPopoverOpen(false)
      }
      if (
        searchOpen &&
        !searchQuery.trim() &&
        searchWrapRef.current &&
        !searchWrapRef.current.contains(target) &&
        !(target as HTMLElement).closest?.('[data-search-toggle="true"]')
      ) {
        setSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [emojiOpen, alarmOpen, fontPopoverOpen, searchOpen, searchQuery])

  const reminderByNoteId = useMemo(() => {
    const map = new Map<string, ReminderSchedule>()
    for (const r of data.reminders) {
      if (r.noteId) map.set(r.noteId, r)
    }
    return map
  }, [data.reminders])

  const setEditorHtml = (html: string) => {
    if (editorRef.current) {
      editorRef.current.innerHTML = html
    }
  }

  const resetEditor = useCallback(() => {
    setEditingNoteId(null)
    setDraftTitle('')
    setDraft('')
    setEditorHtml('')
    setDraftImages([])
    setSelectedImageIds([])
    setDraftStar(false)
    setDraftAlarm(createDefaultAlarm())
    setActiveColor('default')
    setActiveFontSize(15)
    setFontPopoverOpen(false)
    setFontSizeMenu(null)
    setEmojiOpen(false)
    setAlarmOpen(false)
    setTranslatedText('')
    setTranslateError('')
  }, [])

  const handleSwitchTab = (tab: NoteCategory) => {
    setActiveTab(tab)
    resetEditor()
  }

  const handleCollapse = useCallback(() => {
    if (lightboxSrc) {
      setLightboxSrc(null)
      return
    }
    if (deleteGuardNote) {
      setDeleteGuardNote(null)
      return
    }
    if (emojiOpen || alarmOpen || fontPopoverOpen) {
      setEmojiOpen(false)
      setAlarmOpen(false)
      setFontPopoverOpen(false)
      return
    }
    if (calendarOpen) {
      setCalendarOpen(false)
      return
    }
    if (settingsOpen) {
      setSettingsOpen(false)
      return
    }
    if (isDesktopHost()) {
      setEmojiOpen(false)
      setAlarmOpen(false)
      collapseToBubble()
    }
  }, [alarmOpen, calendarOpen, deleteGuardNote, emojiOpen, lightboxSrc, settingsOpen])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCollapse()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleCollapse])

  const handleApplyFontSize = (px: number) => {
    const clamped = Math.max(10, Math.min(40, px))
    setActiveFontSize(clamped)
    const el = editorRef.current
    if (!el) return
    el.focus()

    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return

    const range = sel.getRangeAt(0)
    if (!el.contains(range.commonAncestorContainer)) return

    // If nothing is selected (user wants to type in this font size right now):
    if (sel.isCollapsed) {
      const span = document.createElement('span')
      span.dataset.fz = '1'
      span.style.fontSize = `${clamped}px`
      const zwsp = document.createTextNode('\u200B')
      span.appendChild(zwsp)
      range.insertNode(span)
      const nextRange = document.createRange()
      nextRange.setStart(zwsp, 1)
      nextRange.collapse(true)
      sel.removeAllRanges()
      sel.addRange(nextRange)
      return
    }

    // Wrap or update the selected text with an inline font-size span, keeping selection live!
    const parentEl =
      range.commonAncestorContainer.nodeType === Node.TEXT_NODE
        ? range.commonAncestorContainer.parentElement
        : (range.commonAncestorContainer as HTMLElement)

    if (
      parentEl &&
      parentEl.tagName === 'SPAN' &&
      parentEl.dataset.fz === '1' &&
      parentEl.textContent === sel.toString()
    ) {
      parentEl.style.fontSize = `${clamped}px`
    } else {
      const span = document.createElement('span')
      span.dataset.fz = '1'
      span.style.fontSize = `${clamped}px`
      try {
        range.surroundContents(span)
      } catch {
        const frag = range.extractContents()
        span.appendChild(frag)
        range.insertNode(span)
      }
      const nextRange = document.createRange()
      nextRange.selectNodeContents(span)
      sel.removeAllRanges()
      sel.addRange(nextRange)
    }

    setFontSizeMenu((prev) => (prev ? { ...prev, size: clamped } : null))
    setDraft(el.innerText.replace(/\r\n/g, '\n'))
  }

  const openSelectionBubble = () => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      setFontSizeMenu(null)
      return
    }
    const range = sel.getRangeAt(0)
    const el = editorRef.current
    if (!el || !el.contains(range.commonAncestorContainer)) {
      setFontSizeMenu(null)
      return
    }
    const rect = range.getBoundingClientRect()
    const containerRect = paperCanvasRef.current?.getBoundingClientRect()
    if (containerRect) {
      const anchorEl =
        range.commonAncestorContainer.nodeType === Node.TEXT_NODE
          ? range.commonAncestorContainer.parentElement
          : (range.commonAncestorContainer as HTMLElement)
      const computedPx = anchorEl
        ? Math.round(parseFloat(window.getComputedStyle(anchorEl).fontSize) || 15)
        : 15

      const scrollTop = paperCanvasRef.current?.scrollTop ?? 0
      const relTop = rect.top - containerRect.top
      const relBottom = rect.bottom - containerRect.top
      // Never obscure the selected text: place cleanly ABOVE if space >= 46px, otherwise flip cleanly BELOW!
      const bubbleY = relTop >= 46 ? relTop + scrollTop - 42 : relBottom + scrollTop + 10

      setActiveFontSize(computedPx)
      setFontSizeMenu({
        x: Math.max(4, Math.min(containerRect.width - 270, rect.left - containerRect.left)),
        y: Math.max(2, bubbleY),
        size: computedPx,
      })

      // If translate mode is active, translate ONLY the highlighted sentence!
      if (translateOpen) {
        triggerTranslate(sel.toString())
      }
    }
  }

  const handleEditorMouseUp = () => {
    openSelectionBubble()
  }

  const handleEditorContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed && sel.toString().trim()) {
      e.preventDefault()
      openSelectionBubble()
    }
  }

  const handleApplyTextColor = (mode: 'default' | 'red' | 'blue') => {
    const el = editorRef.current
    if (!el) return
    el.focus()

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
    const color =
      mode === 'red'
        ? '#EF4444'
        : mode === 'blue'
          ? isDark
            ? '#38BDF8'
            : '#2563EB'
          : isDark
            ? '#FFFFFF'
            : '#141416'

    document.execCommand('styleWithCSS', false, 'true')
    document.execCommand('foreColor', false, color)
    setActiveColor(mode)
    setDraft(el.innerText.replace(/\r\n/g, '\n'))
  }

  const handleAppendTranslation = () => {
    if (!translatedText) return
    const el = editorRef.current
    // Prevent auto-translate from re-translating the newly appended bilingual text!
    skipNextAutoTranslateRef.current = true
    latestTranslateReqRef.current = ''

    const currentPlain = (el?.innerText ?? draft).trimEnd()
    const nextPlain = currentPlain ? `${currentPlain}\n${translatedText}` : translatedText

    if (el) {
      const currentHtml = el.innerHTML.trim()
      el.innerHTML = currentHtml
        ? `${currentHtml}<br>${escapeHtml(translatedText)}`
        : escapeHtml(translatedText)
    }

    setDraft(nextPlain)
    setTranslatedText('')
    setTranslateError('')
    setTranslating(false)
  }

  const handleSaveNote = () => {
    const el = editorRef.current
    const plain = (el?.innerText ?? draft).replace(/\r\n/g, '\n').trim()
    const html = el?.innerHTML ?? ''
    const trimmedTitle = activeTab === 'long' ? draftTitle.trim() : ''
    if (!plain && !trimmedTitle && draftImages.length === 0) return

    const now = new Date().toISOString()
    const targetNoteId = editingNoteId ?? createId()
    const reminderTitle = (trimmedTitle || plain.split('\n')[0] || '定时记事').slice(0, 48)

    setData((prev) => {
      const nextNotes = editingNoteId
        ? prev.notes.map((n) =>
            n.id === editingNoteId
              ? {
                  ...n,
                  title: n.category === 'long' ? trimmedTitle || undefined : undefined,
                  content: plain,
                  richHtml: html || undefined,
                  images: draftImages.length > 0 ? draftImages : undefined,
                  starred: draftStar,
                  updatedAt: now,
                }
              : n
          )
        : [
            {
              id: targetNoteId,
              title: activeTab === 'long' ? trimmedTitle || undefined : undefined,
              content: plain,
              richHtml: html || undefined,
              images: draftImages.length > 0 ? draftImages : undefined,
              category: activeTab,
              starred: draftStar,
              createdAt: now,
              updatedAt: now,
            },
            ...prev.notes,
          ]

      let nextReminders = prev.reminders
      const existingRem = prev.reminders.find((r) => r.noteId === targetNoteId)

      if (draftAlarm.enabled) {
        const updatedRem: ReminderSchedule = {
          id: existingRem?.id ?? createId(),
          title: reminderTitle,
          noteId: targetNoteId,
          frequency: draftAlarm.frequency,
          time: draftAlarm.time,
          date: draftAlarm.frequency === 'once' ? draftAlarm.date : undefined,
          startDate:
            draftAlarm.frequency === 'daily' || draftAlarm.frequency === 'weekly'
              ? draftAlarm.startDate
              : undefined,
          endDate: draftAlarm.frequency === 'daily' ? draftAlarm.endDate : undefined,
          daysOfWeek: draftAlarm.frequency === 'weekly' ? draftAlarm.daysOfWeek : undefined,
          enabled: true,
          createdAt: existingRem?.createdAt ?? now,
        }
        nextReminders = existingRem
          ? prev.reminders.map((r) => (r.id === existingRem.id ? updatedRem : r))
          : [updatedRem, ...prev.reminders]
      } else if (existingRem) {
        nextReminders = prev.reminders.filter((r) => r.id !== existingRem.id)
      }

      return {
        ...prev,
        notes: nextNotes,
        reminders: nextReminders,
      }
    })

    resetEditor()
    setJustSaved(true)
    window.setTimeout(() => setJustSaved(false), 900)
  }

  const handleSelectNoteToEdit = (note: NoteItem) => {
    skipNextAutoTranslateRef.current = true
    setActiveTab(note.category)
    setEditingNoteId(note.id)
    setDraftTitle(note.title ?? '')
    setDraft(note.content)
    setEditorHtml(note.richHtml || escapeHtml(note.content))
    setDraftImages(normalizeImages(note.images))
    setSelectedImageIds([])
    setDraftStar(note.starred)
    setTranslatedText('')

    const rem = reminderByNoteId.get(note.id)
    if (rem && rem.enabled) {
      const def = createDefaultAlarm()
      setDraftAlarm({
        enabled: true,
        frequency: rem.frequency,
        date: rem.date ?? def.date,
        startDate: rem.startDate ?? def.startDate,
        endDate: rem.endDate ?? def.endDate,
        daysOfWeek: rem.daysOfWeek ?? def.daysOfWeek,
        time: rem.time,
      })
    } else {
      setDraftAlarm(createDefaultAlarm())
    }

    setEmojiOpen(false)
    setAlarmOpen(false)
    window.setTimeout(() => editorRef.current?.focus(), 40)
  }

  const handleInsertEmoji = (emoji: string) => {
    const el = editorRef.current
    if (!el) return
    el.focus()
    document.execCommand('insertText', false, emoji)
    setDraft(el.innerText.replace(/\r\n/g, '\n'))
  }

  const handleAddImageFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'))
    if (list.length === 0) return
    const compressed: string[] = []
    for (const f of list.slice(0, 6)) {
      try {
        compressed.push(await compressImageFile(f))
      } catch {
        // ignore invalid image
      }
    }
    if (compressed.length > 0) {
      setDraftImages((prev) => {
        const next = [...prev]
        for (const src of compressed) {
          if (next.length >= 8) break
          const idx = next.length
          next.push({
            id: createId(),
            src,
            x: (idx % 3) * 116 + 4,
            y: Math.floor(idx / 3) * 116 + 72,
            width: 106,
            height: 106,
          })
        }
        return next
      })
    }
  }

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items
    if (items) {
      const imageFiles: File[] = []
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) imageFiles.push(file)
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault()
        await handleAddImageFiles(imageFiles)
        return
      }
    }

    // Paste clean plain text (never messy foreign website styles)
    const plain = e.clipboardData?.getData('text/plain')
    if (plain !== undefined) {
      e.preventDefault()
      document.execCommand('insertText', false, plain)
      if (editorRef.current) {
        setDraft(editorRef.current.innerText.replace(/\r\n/g, '\n'))
      }
    }
  }

  const handleToggleStar = (id: string) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === id ? { ...n, starred: !n.starred, updatedAt: new Date().toISOString() } : n
      ),
    }))
    if (editingNoteId === id) {
      setDraftStar((v) => !v)
    }
  }

  const handleMoveCategory = (id: string) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => {
        if (n.id !== id) return n
        const nextCat: NoteCategory = n.category === 'short' ? 'long' : 'short'
        return {
          ...n,
          category: nextCat,
          updatedAt: new Date().toISOString(),
        }
      }),
    }))
    if (editingNoteId === id) resetEditor()
  }

  const executeDeleteNote = (note: NoteItem, showUndo: boolean) => {
    setData((prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== note.id),
      reminders: prev.reminders.filter((r) => r.noteId !== note.id),
    }))
    if (editingNoteId === note.id) resetEditor()

    if (showUndo) {
      setUndoItem(note)
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = window.setTimeout(() => setUndoItem(null), 4000)
    }
  }

  const handleRequestDelete = (note: NoteItem) => {
    if (note.category === 'long') {
      setDeleteGuardNote(note)
    } else {
      executeDeleteNote(note, true)
    }
  }

  const handleUndoDelete = () => {
    if (!undoItem) return
    setData((prev) => ({
      ...prev,
      notes: [undoItem, ...prev.notes],
    }))
    setUndoItem(null)
  }

  const activeReminderCount = useMemo(
    () => data.reminders.filter((r) => r.enabled).length,
    [data.reminders]
  )

  const tabNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return data.notes
      .filter((n) => n.category === activeTab)
      .filter((n) => (!starOnly ? true : n.starred))
      .filter((n) => {
        if (!q) return true
        const titleHit = (n.title ?? '').toLowerCase().includes(q)
        const contentHit = n.content.toLowerCase().includes(q)
        return titleHit || contentHit
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [data.notes, activeTab, starOnly, searchQuery])

  const starredTabCount = useMemo(() => tabNotes.filter((n) => n.starred).length, [tabNotes])
  const normalTabCount = tabNotes.length - starredTabCount

  const visibleNotes = useMemo(() => {
    if (overviewFilter === 'starred') return tabNotes.filter((n) => n.starred)
    if (overviewFilter === 'normal') return tabNotes.filter((n) => !n.starred)
    return tabNotes
  }, [tabNotes, overviewFilter])

  const canSave =
    draft.trim().length > 0 ||
    (activeTab === 'long' && draftTitle.trim().length > 0) ||
    draftImages.length > 0

  const anySheetOpen = settingsOpen || calendarOpen

  return (
    <div className="h-full w-full bg-[var(--bg)] text-[var(--ink)] flex flex-col overflow-hidden relative border border-[var(--border-strong)]">
      {/* Hidden file picker for images */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          setModalLockInHost(false)
          if (e.target.files) {
            void handleAddImageFiles(e.target.files)
            e.target.value = ''
          }
        }}
      />

      {/* Main Layer */}
      <motion.div
        animate={
          anySheetOpen
            ? { scale: 0.96, opacity: 0.55 }
            : { scale: 1, opacity: 1 }
        }
        transition={{ type: 'spring', stiffness: 400, damping: 34 }}
        className="h-full w-full flex flex-col"
      >
        {/* Ultra-clean top bar */}
        <header
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button, input')) return
            startWindowDrag()
          }}
          className="h-11 px-4 flex items-center justify-between border-b border-[var(--border)] shrink-0 cursor-move"
        >
          {/* Iconic Sun (Short-term) / Moon (Long-term) switcher */}
          <div className="flex items-center gap-1 bg-[var(--surface)] p-0.5 rounded-full">
            {(
              [
                { id: 'short', icon: Sun, title: '短期' },
                { id: 'long', icon: Moon, title: '长久' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.title}
                  onClick={() => handleSwitchTab(tab.id)}
                  className={`relative w-8 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    active ? 'text-[var(--ink)]' : 'text-[var(--ink-faint)] hover:text-[var(--ink)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sun-moon-pill"
                      transition={{ type: 'spring', stiffness: 520, damping: 36 }}
                      className="absolute inset-0 rounded-full bg-[var(--pill-active-bg)] shadow-[0_1px_3px_rgba(0,0,0,0.1)]"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" strokeWidth={2.1} />
                </button>
              )
            })}
          </div>

          {/* Minimal right toolbar */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setStarOnly((v) => !v)}
              title={starOnly ? '显示全部' : '仅看星标'}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                starOnly
                  ? 'text-[#D99B00] bg-amber-500/12'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
              }`}
            >
              <Star className="w-4 h-4" fill={starOnly ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              title="定时日历"
              className="relative p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
              {activeReminderCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-sky-500" />
              )}
            </button>

            <button
              type="button"
              data-search-toggle="true"
              onClick={() => {
                setSearchOpen((v) => !v)
                if (searchOpen) setSearchQuery('')
              }}
              title={activeTab === 'short' ? '搜索短期记事' : '搜索长久标题或内容'}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                searchOpen
                  ? 'text-[var(--ink)] bg-[var(--surface)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="设置"
              className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleCollapse}
              title="收起为机器人"
              className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sleek Search bar */}
        <AnimatePresence initial={false}>
          {searchOpen && (
            <motion.div
              ref={searchWrapRef}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ type: 'spring', stiffness: 460, damping: 36 }}
              className="overflow-hidden border-b border-[var(--border)] px-4 bg-[var(--bg-subtle)] shrink-0"
            >
              <div className="py-1.5 flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-[var(--ink-faint)] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={activeTab === 'long' ? '搜索标题或正文...' : '搜索...'}
                  autoFocus
                  className="flex-1 bg-transparent text-[12.5px] text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[var(--ink-faint)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Main Writing Area */}
        <section
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (e.dataTransfer.files?.length) {
              void handleAddImageFiles(e.dataTransfer.files)
            }
          }}
          className="flex-1 min-h-[120px] flex flex-col px-4 pt-3.5 pb-2.5 relative"
        >
          {activeTab === 'long' && (
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="标题..."
              className="w-full bg-transparent text-[15.5px] font-semibold text-[var(--ink)] placeholder:text-[var(--ink-placeholder)] pb-2 mb-2 border-b border-[var(--border)] focus:outline-none shrink-0"
            />
          )}

          {/* Scrollable rich paper canvas: text + trailing translation bubble + inline free-position photos */}
          <div
            ref={paperCanvasRef}
            onClick={(e) => {
              const target = e.target as HTMLElement
              if (target.closest('[data-no-editor-focus="true"]')) return
              if (fontSizeMenu) setFontSizeMenu(null)
              const ed = editorRef.current
              if (!ed) return
              if (!ed.contains(target)) {
                ed.focus()
                // If editor is empty, ensure caret starts cleanly on line 1
                if (!ed.innerText.trim()) {
                  const sel = window.getSelection()
                  const range = document.createRange()
                  range.selectNodeContents(ed)
                  range.collapse(true)
                  sel?.removeAllRanges()
                  sel?.addRange(range)
                }
              }
            }}
            className="flex-1 overflow-y-auto pr-0.5 cursor-text"
          >
            <div
              style={{
                minHeight:
                  draftImages.length > 0
                    ? `${Math.max(200, ...draftImages.map((i) => i.y + i.height + 24))}px`
                    : '100%',
              }}
              className="relative min-h-full"
            >
              <div className="relative">
                {!draft.trim() && (
                  <span className="pointer-events-none absolute top-0 left-0 text-[14.5px] text-[var(--ink-placeholder)] leading-[1.7]">
                    ...
                  </span>
                )}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onMouseUp={handleEditorMouseUp}
                  onContextMenu={handleEditorContextMenu}
                  onInput={() => {
                    if (editorRef.current) {
                      setDraft(editorRef.current.innerText.replace(/\u200B/g, '').replace(/\r\n/g, '\n'))
                    }
                  }}
                  onPaste={handlePaste}
                  className="min-h-[140px] w-full bg-transparent text-[14.5px] text-[var(--ink)] leading-[1.7] focus:outline-none whitespace-pre-wrap break-words select-text"
                />
              </div>

              {/* Floating Format Pill (All Font Sizes scrollable by wheel + Red/Blue/Default Color + Translate) */}
              {fontSizeMenu && (
                <div
                  data-no-editor-focus="true"
                  onMouseDown={(e) => e.preventDefault()}
                  style={{ left: `${fontSizeMenu.x}px`, top: `${fontSizeMenu.y}px` }}
                  className="absolute z-35 flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_8px_24px_rgba(0,0,0,0.18)] text-[11px] select-none max-w-[calc(100%-8px)]"
                >
                  <div
                    onWheel={(e) => {
                      e.preventDefault()
                      e.currentTarget.scrollLeft += e.deltaY
                    }}
                    title="滚轮左右滑动选择全部字号"
                    className="flex items-center gap-0.5 overflow-x-auto max-w-[148px] py-0.5"
                  >
                    {FONT_SIZES.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleApplyFontSize(sz)}
                        className={`px-1.5 py-0.5 rounded-full cursor-pointer transition-colors shrink-0 ${
                          fontSizeMenu.size === sz
                            ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] font-medium'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>

                  <div className="h-3.5 w-px bg-[var(--border)] mx-0.5 shrink-0" />

                  <button
                    type="button"
                    onClick={() => handleApplyTextColor('red')}
                    title="红色重点"
                    className="w-4 h-4 rounded-full bg-[#EF4444] cursor-pointer hover:scale-110 active:scale-90 transition-transform shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyTextColor('blue')}
                    title="蓝色重点"
                    className="w-4 h-4 rounded-full bg-[#2563EB] cursor-pointer hover:scale-110 active:scale-90 transition-transform shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyTextColor('default')}
                    title="恢复默认颜色"
                    className="w-4 h-4 rounded-full bg-[var(--ink)] opacity-75 hover:opacity-100 cursor-pointer hover:scale-110 active:scale-90 transition-transform shrink-0"
                  />

                  <div className="h-3.5 w-px bg-[var(--border)] mx-0.5 shrink-0" />

                  <button
                    type="button"
                    onClick={() => {
                      const selText = window.getSelection()?.toString().trim() ?? ''
                      if (!selText) return
                      setTranslateOpen(true)
                      triggerTranslate(selText)
                    }}
                    title="翻译选中句子"
                    className="p-0.5 rounded-full text-sky-500 hover:bg-sky-500/12 cursor-pointer transition-colors shrink-0"
                  >
                    <Languages className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Floating trailing translation bubble right behind your text */}
              <AnimatePresence>
                {translateOpen && (translating || translatedText || translateError) && (
                  <motion.div
                    data-no-editor-focus="true"
                    initial={{ opacity: 0, scale: 0.86, y: -4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.88, y: -4 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                    style={{ transformOrigin: 'top left' }}
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1.5 mb-2 inline-flex max-w-full flex-col gap-1 rounded-2xl rounded-tl-sm px-3 py-1.5 bg-[var(--saved-bg)]/70 border border-[var(--saved-border)] shadow-[0_2px_10px_rgba(2,132,199,0.08)] cursor-default"
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-[12.5px] text-[var(--saved-fg)] leading-relaxed whitespace-pre-wrap break-words select-text">
                        {translating ? (
                          <span className="inline-flex items-center gap-1.5 opacity-75">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>...</span>
                          </span>
                        ) : translateError ? (
                          <span className="text-red-500 text-[11.5px]">{translateError}</span>
                        ) : (
                          translatedText
                        )}
                      </span>

                      {translatedText && !translating && (
                        <div className="flex items-center gap-0.5 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(translatedText)
                                setCopiedTrans(true)
                                window.setTimeout(() => setCopiedTrans(false), 1200)
                              } catch {
                                // ignore
                              }
                            }}
                            title={`复制 (${translateDir || '译文'})`}
                            className="p-1 rounded-md text-[var(--saved-fg)]/70 hover:text-[var(--saved-fg)] hover:bg-sky-500/10 cursor-pointer transition-colors"
                          >
                            {copiedTrans ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleAppendTranslation}
                            title="写入正文"
                            className="p-1 rounded-md text-[var(--saved-fg)]/70 hover:text-[var(--saved-fg)] hover:bg-sky-500/10 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Photos overlaid directly on the writing paper */}
              <PhotoStage
                images={draftImages}
                selectedIds={selectedImageIds}
                onSelectAdd={(id) =>
                  setSelectedImageIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
                }
                onSelectRemove={(id) =>
                  setSelectedImageIds((prev) => prev.filter((x) => x !== id))
                }
                onChange={(next) => {
                  setDraftImages(next)
                  const existing = new Set(next.map((i) => i.id))
                  setSelectedImageIds((prev) => prev.filter((id) => existing.has(id)))
                }}
                onPreview={setLightboxSrc}
                containerWidth={paperWidth}
              />
            </div>
          </div>

          {/* Right-side vertical icon-only Photo Alignment Rail (appears only when photos are Ctrl+Selected) */}
          <AnimatePresence>
            {selectedImageIds.length >= 1 && (
              <motion.div
                initial={{ opacity: 0, x: 14, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 14, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute right-2 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-1 p-1 rounded-2xl bg-[var(--bg)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-[0_8px_28px_rgba(0,0,0,0.16)]"
              >
                {(
                  [
                    { mode: 'horizontal', icon: AlignHorizontalJustifyStart, title: '横对齐' },
                    { mode: 'vertical', icon: AlignVerticalJustifyStart, title: '竖对齐' },
                    { mode: 'size', icon: Maximize2, title: '大小对齐' },
                    { mode: 'width', icon: MoveHorizontal, title: '宽对齐' },
                    { mode: 'height', icon: MoveVertical, title: '长对齐' },
                  ] as { mode: PhotoAlignMode; icon: typeof Maximize2; title: string }[]
                ).map((btn) => {
                  const Icon = btn.icon
                  const enabled = selectedImageIds.length >= 2
                  return (
                    <button
                      key={btn.mode}
                      type="button"
                      disabled={!enabled}
                      title={btn.title}
                      onClick={() =>
                        setDraftImages((prev) =>
                          alignSelectedImages(prev, selectedImageIds, btn.mode)
                        )
                      }
                      className={`w-7 h-7 rounded-xl flex items-center justify-center transition-colors ${
                        enabled
                          ? 'text-sky-500 hover:bg-sky-500/15 cursor-pointer'
                          : 'text-[var(--ink-faint)] opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  )
                })}
                <div className="w-4 border-t border-[var(--border)] my-0.5" />
                <button
                  type="button"
                  onClick={() => setSelectedImageIds([])}
                  title="取消全部选中"
                  className="w-7 h-7 rounded-xl flex items-center justify-center text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact editor toolbar */}
          <div className="pt-2 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-0.5 relative" ref={toolbarLeftRef}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                onClick={() => setDraftStar((v) => !v)}
                title="标星重点"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  draftStar
                    ? 'text-[#D99B00] bg-amber-500/12'
                    : 'text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                <Star className="w-4 h-4" fill={draftStar ? 'currentColor' : 'none'} />
              </motion.button>

              <button
                type="button"
                onClick={() => {
                  setAlarmOpen(false)
                  setFontPopoverOpen(false)
                  setEmojiOpen((v) => !v)
                }}
                title="插入表情"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  emojiOpen
                    ? 'text-[var(--ink)] bg-[var(--surface)]'
                    : 'text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>

              {/* '字' Font Size & Color button right in the bottom toolbar */}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault()
                  setEmojiOpen(false)
                  setAlarmOpen(false)
                  setFontPopoverOpen((v) => !v)
                }}
                title="字体大小与颜色（支持边写边改或框选修改）"
                className={`w-7 h-7 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center ${
                  fontPopoverOpen || activeColor !== 'default' || activeFontSize !== 15
                    ? 'text-sky-500 bg-sky-500/12'
                    : 'text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                字
              </button>

              {/* Elastic '字' Popover above bottom toolbar (all font sizes scrollable by wheel + colors) */}
              <div
                onMouseDown={(e) => e.preventDefault()}
                style={{
                  transformOrigin: '44px bottom',
                  willChange: 'transform, opacity',
                  contain: 'layout style paint',
                  transform: fontPopoverOpen
                    ? 'translate3d(0, 0, 0) scale(1)'
                    : 'translate3d(-4px, 12px, 0) scale(0.72)',
                  opacity: fontPopoverOpen ? 1 : 0,
                  transition: fontPopoverOpen
                    ? 'transform 220ms cubic-bezier(0.34, 1.46, 0.64, 1), opacity 140ms ease-out'
                    : 'transform 155ms cubic-bezier(0.36, 0, 0.2, 1), opacity 125ms ease-in',
                }}
                className={`absolute bottom-10 left-0 z-25 flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_12px_34px_rgba(0,0,0,0.2)] text-[11.5px] select-none w-[268px] ${
                  fontPopoverOpen ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
              >
                <div
                  onWheel={(e) => {
                    e.preventDefault()
                    e.currentTarget.scrollLeft += e.deltaY
                  }}
                  title="滚轮滑动浏览全部字号 (10~40)"
                  className="flex items-center gap-0.5 overflow-x-auto flex-1 py-0.5"
                >
                  {FONT_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleApplyFontSize(sz)}
                      className={`px-1.5 py-0.5 rounded-full cursor-pointer transition-colors shrink-0 ${
                        activeFontSize === sz
                          ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] font-medium'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>

                <div className="h-3.5 w-px bg-[var(--border)] shrink-0" />

                <button
                  type="button"
                  onClick={() => handleApplyTextColor('red')}
                  title="红色"
                  className={`w-4 h-4 rounded-full bg-[#EF4444] cursor-pointer transition-transform hover:scale-110 shrink-0 ${
                    activeColor === 'red' ? 'ring-2 ring-[#EF4444]/40 ring-offset-1 ring-offset-[var(--bg)]' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleApplyTextColor('blue')}
                  title="蓝色"
                  className={`w-4 h-4 rounded-full bg-[#2563EB] cursor-pointer transition-transform hover:scale-110 shrink-0 ${
                    activeColor === 'blue' ? 'ring-2 ring-[#2563EB]/40 ring-offset-1 ring-offset-[var(--bg)]' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => handleApplyTextColor('default')}
                  title="默认色"
                  className={`w-4 h-4 rounded-full bg-[var(--ink)] cursor-pointer transition-transform hover:scale-110 shrink-0 ${
                    activeColor === 'default' ? 'ring-2 ring-[var(--ink)]/30 ring-offset-1 ring-offset-[var(--bg)]' : 'opacity-65'
                  }`}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setModalLockInHost(true)
                  fileInputRef.current?.click()
                  window.addEventListener(
                    'focus',
                    () => window.setTimeout(() => setModalLockInHost(false), 300),
                    { once: true }
                  )
                }}
                title="插入图片（支持拖动、缩放、右键取消）"
                className="p-1.5 rounded-lg text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setEmojiOpen(false)
                  setAlarmOpen((v) => !v)
                }}
                title={draftAlarm.enabled ? `已定时 ${draftAlarm.date} ${draftAlarm.time}` : '给此记事定时'}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  draftAlarm.enabled || alarmOpen
                    ? 'text-sky-500 bg-sky-500/12'
                    : 'text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                <AlarmClock className="w-4 h-4" />
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const selText = window.getSelection()?.toString().trim() ?? ''
                  if (translateOpen && !selText) {
                    setTranslateOpen(false)
                    setTranslatedText('')
                    setTranslateError('')
                  } else {
                    setTranslateOpen(true)
                    if (selText) triggerTranslate(selText)
                  }
                }}
                title="框选句子翻译（点亮后框选即自动翻译）"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  translateOpen
                    ? 'text-sky-500 bg-sky-500/12'
                    : 'text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)]'
                }`}
              >
                <Languages className="w-4 h-4" />
              </button>

              <EmojiPicker open={emojiOpen} onSelect={handleInsertEmoji} />
              <AlarmPopover
                open={alarmOpen}
                value={draftAlarm}
                onChange={setDraftAlarm}
                onClose={() => setAlarmOpen(false)}
                onClear={() => {
                  setDraftAlarm(createDefaultAlarm())
                  setAlarmOpen(false)
                }}
              />
            </div>

            <div className="flex items-center gap-1.5">
              {editingNoteId && (
                <button
                  type="button"
                  onClick={resetEditor}
                  title="新建记事"
                  className="px-2 py-1 rounded-lg text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer flex items-center gap-0.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新建
                </button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={!canSave && !justSaved}
                onClick={handleSaveNote}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all cursor-pointer flex items-center gap-1 border ${
                  justSaved
                    ? 'bg-[var(--saved-bg)] text-[var(--saved-fg)] border-[var(--saved-border)]'
                    : canSave
                      ? 'bg-[var(--btn-bg)] text-[var(--btn-fg)] border-transparent hover:opacity-90'
                      : 'bg-[var(--btn-disabled-bg)] text-[var(--btn-disabled-fg)] border-transparent cursor-not-allowed'
                }`}
              >
                {justSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    已保存
                  </>
                ) : (
                  '保存'
                )}
              </motion.button>
            </div>
          </div>
        </section>

        {/* Collapsible chronological overview strip with clear 重点 / 普通 filter */}
        {tabNotes.length > 0 && (
          <section className="flex flex-col border-t border-[var(--border)] bg-[var(--bg-subtle)] shrink-0 max-h-[50%]">
            <div className="h-7 px-3 flex items-center justify-between gap-2 shrink-0">
              {notesCollapsed ? (
                <button
                  type="button"
                  onClick={() => setNotesCollapsed(false)}
                  className="w-full h-full flex items-center justify-center gap-1 text-[10.5px] text-[var(--ink-faint)] hover:text-[var(--ink-muted)] transition-colors cursor-pointer"
                  title="展开记录总览"
                >
                  <ChevronUp className="w-3 h-3" />
                  <span>
                    {tabNotes.length} 条记录
                    {starredTabCount > 0 ? ` · ${starredTabCount} 重点` : ''}
                  </span>
                </button>
              ) : (
                <>
                  <div className="flex items-center gap-1 text-[10.5px]">
                    {(
                      [
                        { id: 'all', label: `全部 ${tabNotes.length}` },
                        { id: 'starred', label: `★ 重点 ${starredTabCount}` },
                        { id: 'normal', label: `普通 ${normalTabCount}` },
                      ] as const
                    ).map((f) => {
                      const active = overviewFilter === f.id
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setOverviewFilter(f.id)}
                          className={`px-2 py-0.5 rounded-full transition-colors cursor-pointer ${
                            active
                              ? f.id === 'starred'
                                ? 'bg-amber-500/15 text-[#D97706] font-medium'
                                : 'bg-[var(--btn-bg)] text-[var(--btn-fg)] font-medium'
                              : 'text-[var(--ink-faint)] hover:text-[var(--ink)]'
                          }`}
                        >
                          {f.label}
                        </button>
                      )
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotesCollapsed(true)}
                    title="收起记录总览"
                    className="p-1 rounded-md text-[var(--ink-faint)] hover:text-[var(--ink)] hover:bg-[var(--surface)] transition-colors cursor-pointer"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {/* Smooth pre-mounted CSS grid expand (zero JS FLIP/layout thrashing!) */}
            <div
              style={{
                display: 'grid',
                gridTemplateRows: notesCollapsed ? '0fr' : '1fr',
                opacity: notesCollapsed ? 0 : 1,
                transition: notesCollapsed
                  ? 'grid-template-rows 155ms cubic-bezier(0.36, 0, 0.2, 1), opacity 110ms ease-in'
                  : 'grid-template-rows 195ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease-out',
              }}
              className="min-h-0"
            >
              <div className="overflow-hidden min-h-0">
                <div className="max-h-[210px] overflow-y-auto px-2 pb-2 space-y-1">
                  {visibleNotes.length === 0 ? (
                    <div className="py-5 text-center text-[11px] text-[var(--ink-faint)]">
                      无匹配记录
                    </div>
                  ) : (
                    visibleNotes.map((note) => (
                      <NoteRow
                        key={note.id}
                        note={note}
                        reminder={reminderByNoteId.get(note.id)}
                        selected={editingNoteId === note.id}
                        onSelect={handleSelectNoteToEdit}
                        onToggleStar={handleToggleStar}
                        onDelete={handleRequestDelete}
                        onMoveCategory={handleMoveCategory}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </motion.div>

      {/* Undo toast */}
      <AnimatePresence>
        {undoItem && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[var(--btn-bg)] text-[var(--btn-fg)] shadow-lg text-[12px]"
          >
            <span>已删除</span>
            <button
              type="button"
              onClick={handleUndoDelete}
              className="flex items-center gap-1 text-sky-400 font-medium cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              撤销
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Image Lightbox */}
      <AnimatePresence>
        {lightboxSrc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxSrc(null)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 cursor-zoom-out"
          >
            <motion.img
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 440, damping: 32 }}
              src={lightboxSrc}
              alt=""
              className="max-w-full max-h-full rounded-xl shadow-2xl object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Corner resize indicator */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-1 right-1 w-3 h-3 opacity-30"
      >
        <svg viewBox="0 0 12 12" className="w-full h-full stroke-[var(--ink)]" strokeWidth="1.2">
          <line x1="11" y1="5" x2="5" y2="11" />
          <line x1="11" y1="8.5" x2="8.5" y2="11" />
        </svg>
      </div>

      {/* Sliding Calendar & Reminders Overview Sheet */}
      <CalendarSheet
        open={calendarOpen}
        notes={data.notes}
        reminders={data.reminders}
        calendarEmojis={data.calendarEmojis ?? {}}
        onSetDayEmoji={(dateKey, emoji) =>
          setData((prev) => {
            const next = { ...(prev.calendarEmojis ?? {}) }
            if (emoji) next[dateKey] = emoji
            else delete next[dateKey]
            return { ...prev, calendarEmojis: next }
          })
        }
        onClose={() => setCalendarOpen(false)}
        onSelectNote={handleSelectNoteToEdit}
        onDeleteReminder={(id) =>
          setData((prev) => ({
            ...prev,
            reminders: prev.reminders.filter((r) => r.id !== id),
          }))
        }
      />

      {/* Sliding Settings & Reminders Sheet */}
      <SettingsSheet
        open={settingsOpen}
        reminders={data.reminders}
        settings={data.settings}
        onClose={() => setSettingsOpen(false)}
        onAddReminder={(r) =>
          setData((prev) => ({ ...prev, reminders: [r, ...prev.reminders] }))
        }
        onToggleReminder={(id) =>
          setData((prev) => ({
            ...prev,
            reminders: prev.reminders.map((r) =>
              r.id === id ? { ...r, enabled: !r.enabled } : r
            ),
          }))
        }
        onDeleteReminder={(id) =>
          setData((prev) => ({
            ...prev,
            reminders: prev.reminders.filter((r) => r.id !== id),
          }))
        }
        onUpdateSettings={(patch) =>
          setData((prev) => ({
            ...prev,
            settings: { ...prev.settings, ...patch },
          }))
        }
      />

      {/* Long-term Delete Protection Modal */}
      <DeleteGuardModal
        note={deleteGuardNote}
        onCancel={() => setDeleteGuardNote(null)}
        onConfirm={(id) => {
          const target = data.notes.find((n) => n.id === id)
          if (target) executeDeleteNote(target, false)
          setDeleteGuardNote(null)
        }}
      />
    </div>
  )
}

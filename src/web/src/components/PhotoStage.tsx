import { useEffect, useRef, useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import type { NoteImageItem } from '../types'

interface PhotoStageProps {
  images: NoteImageItem[]
  selectedIds: string[]
  onSelectAdd: (id: string) => void
  onSelectRemove: (id: string) => void
  onChange: (next: NoteImageItem[]) => void
  onPreview: (src: string) => void
  containerWidth: number
}

interface ContextMenuState {
  imageId: string
  x: number
  y: number
}

export type PhotoAlignMode = 'horizontal' | 'vertical' | 'size' | 'width' | 'height'

export function normalizeImages(raw?: (NoteImageItem | string)[]): NoteImageItem[] {
  if (!raw || raw.length === 0) return []
  return raw.map((item, idx) => {
    if (typeof item === 'string') {
      return {
        id: `img-${idx}-${item.slice(-8)}`,
        src: item,
        x: idx * 116 + 4,
        y: 68,
        width: 104,
        height: 104,
      }
    }
    return item
  })
}

export function alignSelectedImages(
  images: NoteImageItem[],
  selectedIds: string[],
  mode: PhotoAlignMode
): NoteImageItem[] {
  if (selectedIds.length < 2) return images
  const byId = new Map(images.map((i) => [i.id, i]))
  const ordered = selectedIds
    .map((id) => byId.get(id))
    .filter((x): x is NoteImageItem => Boolean(x))

  if (ordered.length < 2) return images

  const anchor = ordered[0]
  const updates = new Map<string, Partial<NoteImageItem>>()

  if (mode === 'horizontal') {
    let cursorX = anchor.x + anchor.width + 10
    for (let i = 1; i < ordered.length; i++) {
      const item = ordered[i]
      updates.set(item.id, { x: cursorX, y: anchor.y })
      cursorX += item.width + 10
    }
  } else if (mode === 'vertical') {
    let cursorY = anchor.y + anchor.height + 10
    for (let i = 1; i < ordered.length; i++) {
      const item = ordered[i]
      updates.set(item.id, { x: anchor.x, y: cursorY })
      cursorY += item.height + 10
    }
  } else if (mode === 'size') {
    for (let i = 1; i < ordered.length; i++) {
      updates.set(ordered[i].id, { width: anchor.width, height: anchor.height })
    }
  } else if (mode === 'width') {
    for (let i = 1; i < ordered.length; i++) {
      updates.set(ordered[i].id, { width: anchor.width })
    }
  } else if (mode === 'height') {
    for (let i = 1; i < ordered.length; i++) {
      updates.set(ordered[i].id, { height: anchor.height })
    }
  }

  return images.map((img) => {
    const patch = updates.get(img.id)
    return patch ? { ...img, ...patch } : img
  })
}

export function PhotoStage({
  images,
  selectedIds,
  onSelectAdd,
  onSelectRemove,
  onChange,
  onPreview,
  containerWidth,
}: PhotoStageProps) {
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const imagesRef = useRef(images)
  imagesRef.current = images

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menu])

  if (images.length === 0) return null

  const handleDelete = (id: string) => {
    onChange(imagesRef.current.filter((i) => i.id !== id))
    setMenu(null)
  }

  const handleResetSize = (id: string) => {
    onChange(imagesRef.current.map((i) => (i.id === id ? { ...i, width: 106, height: 106 } : i)))
    setMenu(null)
  }

  /**
   * 1:1 cursor-locked GPU transform drag — zero React re-renders during drag,
   * commits final (x, y) cleanly once on pointerup.
   */
  const startDrag = (e: React.PointerEvent<HTMLDivElement>, img: NoteImageItem) => {
    if (e.button !== 0) return
    e.stopPropagation()
    setMenu(null)

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      onSelectAdd(img.id)
      return
    }

    const node = itemRefs.current.get(img.id)
    if (!node) return

    e.preventDefault()
    setDraggingId(img.id)

    const startX = e.clientX
    const startY = e.clientY
    const origX = img.x
    const origY = img.y
    const maxX = Math.max(0, Math.max(240, containerWidth) - img.width)

    let finalX = origX
    let finalY = origY
    let moved = false

    const onMove = (ev: PointerEvent) => {
      const rawDx = ev.clientX - startX
      const rawDy = ev.clientY - startY
      if (!moved && (Math.abs(rawDx) > 2 || Math.abs(rawDy) > 2)) {
        moved = true
      }
      if (!moved) return

      finalX = Math.round(Math.max(0, Math.min(maxX, origX + rawDx)))
      finalY = Math.round(Math.max(0, origY + rawDy))
      const tx = finalX - origX
      const ty = finalY - origY
      node.style.transform = `translate3d(${tx}px, ${ty}px, 0)`
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      node.style.transform = ''
      setDraggingId(null)

      if (moved && (finalX !== origX || finalY !== origY)) {
        onChange(
          imagesRef.current.map((it) =>
            it.id === img.id ? { ...it, x: finalX, y: finalY } : it
          )
        )
      }
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp)
  }

  /**
   * Direct DOM width/height resize — zero React re-renders during drag,
   * commits final (width, height) cleanly on pointerup.
   */
  const startResize = (e: React.PointerEvent<HTMLDivElement>, img: NoteImageItem) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setMenu(null)

    const node = itemRefs.current.get(img.id)
    if (!node) return

    setDraggingId(img.id)

    const startX = e.clientX
    const startY = e.clientY
    const origW = img.width
    const origH = img.height
    const maxW = Math.max(120, Math.max(240, containerWidth) - img.x - 4)

    let finalW = origW
    let finalH = origH

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const dy = ev.clientY - startY
      finalW = Math.round(Math.max(52, Math.min(maxW, origW + dx)))
      finalH = Math.round(Math.max(52, Math.min(420, origH + dy)))
      node.style.width = `${finalW}px`
      node.style.height = `${finalH}px`
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDraggingId(null)

      if (finalW !== origW || finalH !== origH) {
        onChange(
          imagesRef.current.map((it) =>
            it.id === img.id ? { ...it, width: finalW, height: finalH } : it
          )
        )
      }
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp)
  }

  return (
    <>
      {images.map((img) => {
        const selOrder = selectedIds.indexOf(img.id)
        const isAnchor = selOrder === 0
        const isFollower = selOrder > 0
        const isDragging = draggingId === img.id

        return (
          <div
            key={img.id}
            data-no-editor-focus="true"
            ref={(el) => {
              if (el) itemRefs.current.set(img.id, el)
              else itemRefs.current.delete(img.id)
            }}
            onPointerDown={(e) => startDrag(e, img)}
            onDoubleClick={(e) => {
              e.stopPropagation()
              onPreview(img.src)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              if (e.ctrlKey || e.metaKey) {
                setMenu(null)
                onSelectRemove(img.id)
                return
              }
              setMenu({
                imageId: img.id,
                x: Math.min(img.x + 12, Math.max(4, containerWidth - 130)),
                y: img.y + 12,
              })
            }}
            style={{
              left: `${img.x}px`,
              top: `${img.y}px`,
              width: `${img.width}px`,
              height: `${img.height}px`,
              zIndex: isDragging ? 25 : isAnchor ? 15 : isFollower ? 12 : 8,
              willChange: isDragging ? 'transform, width, height' : 'auto',
            }}
            title="Ctrl+左键选中 · Ctrl+右键取消选中 · 拖动摆放 · 右下角缩放 · 右键菜单 · 双击放大"
            className={`group absolute rounded-xl overflow-hidden transition-shadow select-none cursor-grab active:cursor-grabbing ${
              isAnchor
                ? 'ring-2 ring-[#F59E0B] shadow-[0_0_0_3px_rgba(245,158,11,0.28),0_0_20px_rgba(245,158,11,0.55)]'
                : isFollower
                  ? 'ring-2 ring-sky-400 shadow-[0_0_0_3px_rgba(56,189,248,0.26),0_0_18px_rgba(56,189,248,0.5)]'
                  : 'border border-[var(--border-strong)] hover:ring-1 hover:ring-sky-400/70 shadow-xs'
            }`}
          >
            <img
              src={img.src}
              alt=""
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
            />

            {selOrder >= 0 && (
              <div
                className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none shadow-sm pointer-events-none ${
                  isAnchor ? 'bg-[#F59E0B] text-white' : 'bg-sky-500 text-white'
                }`}
              >
                {isAnchor ? '基准 1' : `${selOrder + 1}`}
              </div>
            )}

            <div
              onPointerDown={(e) => startResize(e, img)}
              title="拖拽调整大小"
              className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-tl from-black/45 to-transparent"
            >
              <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 stroke-white" strokeWidth="1.4">
                <line x1="9" y1="3" x2="3" y2="9" />
                <line x1="9" y1="6.5" x2="6.5" y2="9" />
              </svg>
            </div>
          </div>
        )
      })}

      {menu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
          className="absolute z-40 w-32 rounded-xl bg-[var(--bg)] border border-[var(--border-strong)] shadow-[0_12px_32px_rgba(0,0,0,0.22)] py-1 text-[12px] select-none"
        >
          <button
            type="button"
            onClick={() => handleResetSize(menu.imageId)}
            className="w-full px-3 py-1.5 text-left text-[var(--ink)] hover:bg-[var(--surface)] flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
            复位大小
          </button>
          <div className="my-1 border-t border-[var(--border)]" />
          <button
            type="button"
            onClick={() => handleDelete(menu.imageId)}
            className="w-full px-3 py-1.5 text-left text-red-500 hover:bg-red-500/10 flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            取消照片
          </button>
        </div>
      )}
    </>
  )
}

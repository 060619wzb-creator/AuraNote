import type { AppData, ReminderSchedule, ThemeMode } from './types'

interface WebView2Bridge {
  postMessage: (message: unknown) => void
  addEventListener: (type: 'message', listener: (event: { data: unknown }) => void) => void
  removeEventListener: (type: 'message', listener: (event: { data: unknown }) => void) => void
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebView2Bridge
    }
  }
}

const STORAGE_KEY = 'auranote_data_v1'

export const isDesktopHost = (): boolean => Boolean(window.chrome?.webview)

export function sendToHost(type: string, payload?: unknown): void {
  if (window.chrome?.webview) {
    window.chrome.webview.postMessage({ type, payload })
  }
}

export function saveDataToHost(data: AppData): void {
  if (window.chrome?.webview) {
    sendToHost('data:save', data)
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // ignore storage errors
    }
  }
}

export function loadFallbackData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      return JSON.parse(raw) as AppData
    }
  } catch {
    // ignore parse error
  }
  return {
    notes: [],
    reminders: [],
    settings: {
      autoStart: false,
      soundEnabled: true,
      gameModeAutoHide: true,
      theme: 'auto',
      botColor: 'auto',
    },
  }
}

export function requestHostData(): void {
  sendToHost('data:load')
}

export function startWindowDrag(): void {
  sendToHost('window:drag')
}

export function collapseToBubble(): void {
  sendToHost('window:collapse')
}

export function setAutoStartInHost(enabled: boolean): void {
  sendToHost('settings:autoStart', { enabled })
}

export function setModalLockInHost(locked: boolean): void {
  sendToHost('window:modalLock', { locked })
}

export function applyAppearanceInHost(theme: ThemeMode, botColor: string): void {
  sendToHost('appearance:update', { theme, botColor })
}

export function requestTranslationInHost(id: string, text: string): void {
  sendToHost('translate:request', { id, text })
}

export function triggerTestReminder(reminder?: ReminderSchedule): void {
  sendToHost('reminder:test', reminder ?? {
    id: 'test',
    title: 'AuraNote 定时提醒测试 · 一切运行丝滑',
    frequency: 'once',
    time: '09:00',
    enabled: true,
    createdAt: new Date().toISOString(),
  })
}

export function subscribeHostMessages(
  handler: (msg: { type: string; payload?: unknown }) => void
): () => void {
  const webview = window.chrome?.webview
  if (!webview) return () => {}

  const listener = (event: { data: unknown }) => {
    const raw = event.data
    if (typeof raw === 'string') {
      try {
        handler(JSON.parse(raw))
      } catch {
        // ignore invalid json
      }
    } else if (raw && typeof raw === 'object') {
      handler(raw as { type: string; payload?: unknown })
    }
  }

  webview.addEventListener('message', listener)
  return () => webview.removeEventListener('message', listener)
}

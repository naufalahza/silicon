export const HOTKEY_ACTIONS = [
  {
    id: 'open-settings',
    label: 'Buka Setelan Aplikasi',
    category: 'Umum',
    defaultCombo: 'Ctrl + ,'
  },
  {
    id: 'new-note',
    label: 'Catatan: Buat Catatan Baru',
    category: 'Catatan',
    defaultCombo: 'Ctrl + N'
  },
  {
    id: 'save-note',
    label: 'Catatan: Simpan Catatan',
    category: 'Catatan',
    defaultCombo: 'Ctrl + S'
  },
  {
    id: 'find-in-note',
    label: 'Catatan: Cari dalam Catatan',
    category: 'Catatan',
    defaultCombo: 'Ctrl + F'
  },
  {
    id: 'replace-in-note',
    label: 'Catatan: Cari dan Ganti dalam Catatan',
    category: 'Catatan',
    defaultCombo: 'Ctrl + H'
  },
  {
    id: 'new-folder',
    label: 'File: Buat Folder Baru',
    category: 'File',
    defaultCombo: ''
  },
  {
    id: 'toggle-file-tree',
    label: 'Navigasi: Buka/Tutup Pohon Folder',
    category: 'Navigasi',
    defaultCombo: ''
  },
  {
    id: 'open-graph-view',
    label: 'Navigasi: Buka Graf Pemahaman',
    category: 'Navigasi',
    defaultCombo: ''
  },
  {
    id: 'open-library',
    label: 'Navigasi: Buka Perpustakaan',
    category: 'Navigasi',
    defaultCombo: ''
  },
  {
    id: 'open-practice',
    label: 'Navigasi: Buka Latihan',
    category: 'Navigasi',
    defaultCombo: ''
  },
  {
    id: 'close-tab',
    label: 'Navigasi: Tutup Tab Aktif',
    category: 'Navigasi',
    defaultCombo: 'Ctrl + W'
  },
  {
    id: 'toggle-ai-chat',
    label: 'AI: Buka/Tutup Chat AI',
    category: 'AI',
    defaultCombo: ''
  },
  {
    id: 'toggle-threads',
    label: 'AI: Buka/Tutup Semua Thread',
    category: 'AI',
    defaultCombo: ''
  },
  {
    id: 'new-ai-thread',
    label: 'AI: Buat Thread Baru',
    category: 'AI',
    defaultCombo: ''
  },
  {
    id: 'graph-zoom-in',
    label: 'Graf: Perbesar Tampilan',
    category: 'Graf',
    defaultCombo: ''
  },
  {
    id: 'graph-zoom-out',
    label: 'Graf: Perkecil Tampilan',
    category: 'Graf',
    defaultCombo: ''
  },
  {
    id: 'graph-reset-view',
    label: 'Graf: Reset Posisi Kanvas',
    category: 'Graf',
    defaultCombo: ''
  }
]

export const DEFAULT_HOTKEYS = Object.fromEntries(
  HOTKEY_ACTIONS.map((a) => [a.id, a.defaultCombo])
)

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta']
const MODIFIER_KEYS = new Set(['control', 'ctrl', 'shift', 'alt', 'meta', 'os', 'command', 'cmd'])

function normalizeKeyToken(rawKey = '') {
  const key = String(rawKey || '').trim()
  if (!key) return ''
  const lower = key.toLowerCase()
  if (MODIFIER_KEYS.has(lower)) return ''
  if (lower === ' ' || lower === 'space' || lower === 'spacebar') return 'Space'
  if (lower === 'esc' || lower === 'escape') return 'Escape'
  if (lower === 'return' || lower === 'enter') return 'Enter'
  if (lower === 'backspace') return 'Backspace'
  if (lower === 'delete' || lower === 'del') return 'Delete'
  if (lower === 'tab') return 'Tab'
  if (lower === 'arrowup' || lower === 'up') return 'ArrowUp'
  if (lower === 'arrowdown' || lower === 'down') return 'ArrowDown'
  if (lower === 'arrowleft' || lower === 'left') return 'ArrowLeft'
  if (lower === 'arrowright' || lower === 'right') return 'ArrowRight'
  if (lower === 'pageup') return 'PageUp'
  if (lower === 'pagedown') return 'PageDown'
  if (lower === 'home') return 'Home'
  if (lower === 'end') return 'End'
  if (/^f([1-9]|1[0-2])$/i.test(lower)) return lower.toUpperCase()
  if (lower === 'plus') return '+'
  if (key.length === 1) {
    return /^[a-z]$/i.test(key) ? key.toUpperCase() : key
  }
  return key[0].toUpperCase() + key.slice(1)
}

export function normalizeHotkeyCombo(raw = '') {
  if (!raw || typeof raw !== 'string') return ''
  // Handle single '+' key like "Ctrl + +"
  const trimmed = raw.trim()
  if (!trimmed) return ''

  let rawParts
  if (trimmed.endsWith('++') || trimmed.endsWith(' + +')) {
    const prefix = trimmed.replace(/\s*\+\s*\+$/, '')
    rawParts = [...prefix.split('+'), '+']
  } else {
    rawParts = trimmed.split('+')
  }

  const mods = new Set()
  let primaryKey = ''

  for (const part of rawParts) {
    const token = part.trim()
    if (!token) continue
    const lower = token.toLowerCase()
    if (lower === 'ctrl' || lower === 'control') {
      mods.add('Ctrl')
    } else if (lower === 'alt' || lower === 'option') {
      mods.add('Alt')
    } else if (lower === 'shift') {
      mods.add('Shift')
    } else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'win' || lower === 'super') {
      mods.add('Meta')
    } else {
      primaryKey = normalizeKeyToken(token)
    }
  }

  if (!primaryKey) return ''
  const orderedMods = MODIFIER_ORDER.filter((m) => mods.has(m))
  return [...orderedMods, primaryKey].join(' + ')
}

export function parseHotkeyCombo(combo = '') {
  const normalized = normalizeHotkeyCombo(combo)
  if (!normalized) return null
  const parts = normalized.split(' + ')
  const key = parts[parts.length - 1]
  const mods = new Set(parts.slice(0, -1))
  return {
    normalized,
    ctrl: mods.has('Ctrl'),
    alt: mods.has('Alt'),
    shift: mods.has('Shift'),
    meta: mods.has('Meta'),
    key
  }
}

export function formatHotkeyCompact(combo = '') {
  const normalized = normalizeHotkeyCombo(combo)
  if (!normalized) return ''
  return normalized.replace(/\s*\+\s*/g, '+')
}

export function resolveEventPrimaryKey(e) {
  if (!e) return ''
  const code = String(e.code || '')
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3)
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5)
  }
  if (code === 'Comma') return ','
  if (code === 'Period') return '.'
  if (code === 'Semicolon') return ';'
  if (code === 'Slash') return '/'
  if (code === 'Backslash') return '\\'
  if (code === 'BracketLeft') return '['
  if (code === 'BracketRight') return ']'
  if (code === 'Minus') return '-'
  if (code === 'Equal') return '='
  if (code === 'Backquote') return '`'
  if (code === 'Quote') return "'"
  return normalizeKeyToken(e.key || '')
}

export function eventToHotkeyCombo(e) {
  if (!e) return null
  const rawLower = String(e.key || '').toLowerCase()
  if (MODIFIER_KEYS.has(rawLower)) return null

  const primaryKey = resolveEventPrimaryKey(e)
  if (!primaryKey) return null

  const parts = []
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push(primaryKey)
  return normalizeHotkeyCombo(parts.join(' + '))
}

export function matchesHotkeyEvent(e, combo) {
  const parsed = parseHotkeyCombo(combo)
  if (!parsed || !e) return false

  const hasCtrlOrMeta = Boolean(e.ctrlKey || e.metaKey)
  if (parsed.ctrl !== hasCtrlOrMeta) return false
  if (parsed.alt !== Boolean(e.altKey)) return false
  if (parsed.shift !== Boolean(e.shiftKey)) return false

  const eventKey = resolveEventPrimaryKey(e)
  return eventKey === parsed.key
}

export function isTypingTarget(target) {
  if (!target || !(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = String(target.getAttribute('type') || 'text').toLowerCase()
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color'].includes(
      type
    )
  }
  return false
}

export function shouldTriggerHotkeyOnEvent(e, combo) {
  if (!matchesHotkeyEvent(e, combo)) return false
  const parsed = parseHotkeyCombo(combo)
  if (!parsed) return false
  const hasModifier = parsed.ctrl || parsed.alt || parsed.meta
  if (!hasModifier && isTypingTarget(e.target)) {
    return false
  }
  return true
}

export function resolveHotkeyMap(appSettings) {
  const raw = appSettings?.hotkeys || {}
  const resolved = {}
  for (const action of HOTKEY_ACTIONS) {
    if (Object.prototype.hasOwnProperty.call(raw, action.id)) {
      resolved[action.id] = normalizeHotkeyCombo(raw[action.id])
    } else {
      resolved[action.id] = normalizeHotkeyCombo(action.defaultCombo)
    }
  }
  return resolved
}

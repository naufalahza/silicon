const LAYOUT_STORAGE_KEY = 'silicon.codingPractice.layout.v1'

export const DEFAULT_DESC_WIDTH_PCT = 28
export const DEFAULT_AI_CHAT_WIDTH_PCT = 26
export const DEFAULT_CONSOLE_HEIGHT_PX = 325

function clampNumber(value, min, max, fallback) {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

export function loadPersistedCodingLayout() {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const hasConsoleHeight = Number.isFinite(Number(parsed.consoleHeightPx))
    return {
      descWidthPct: clampNumber(parsed.descWidthPct, 18, 55, DEFAULT_DESC_WIDTH_PCT),
      aiChatWidthPct: clampNumber(parsed.aiChatWidthPct, 18, 45, DEFAULT_AI_CHAT_WIDTH_PCT),
      consoleHeightPx: hasConsoleHeight
        ? Math.round(clampNumber(parsed.consoleHeightPx, 140, 900, DEFAULT_CONSOLE_HEIGHT_PX))
        : null
    }
  } catch {
    return null
  }
}

export function savePersistedCodingLayout({ descWidthPct, aiChatWidthPct, consoleHeightPx }) {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(
      LAYOUT_STORAGE_KEY,
      JSON.stringify({
        descWidthPct: Math.round(descWidthPct * 10) / 10,
        aiChatWidthPct: Math.round(aiChatWidthPct * 10) / 10,
        consoleHeightPx: Math.round(consoleHeightPx)
      })
    )
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

export function bindWindowDragResize({ onMove, onEnd }) {
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', cleanup)
    window.removeEventListener('blur', cleanup)
    onEnd?.()
  }
  window.addEventListener('mousemove', onMove)
  window.addEventListener('mouseup', cleanup)
  window.addEventListener('blur', cleanup)
  return cleanup
}

export function inferLanguageFromFileName(fileName, fallbackLang) {
  const lower = String(fileName || '').toLowerCase()
  if (lower.endsWith('.py')) return 'Python'
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'JavaScript'
  if (lower.endsWith('.ts')) return 'TypeScript'
  if (/\.(cpp|cc|cxx|hpp|hh|hxx|h)$/.test(lower)) {
    return fallbackLang === 'C' && lower.endsWith('.h') ? 'C' : 'C++'
  }
  if (lower.endsWith('.c')) return 'C'
  if (lower.endsWith('.go')) return 'Go'
  if (lower.endsWith('.java')) return 'Java'
  if (lower.endsWith('.rs')) return 'Rust'
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.md')) return 'markdown'
  return fallbackLang
}

export function buildEditableFilesMap(codingFiles, sourceMap) {
  const map = {}
  for (const file of codingFiles) {
    if (file.readOnly) continue
    map[file.name] = Object.prototype.hasOwnProperty.call(sourceMap, file.name)
      ? sourceMap[file.name]
      : String(file.content ?? '')
  }
  return map
}

export function computeInitialMultiFileBuffers(targetItem) {
  const rawFiles = Array.isArray(targetItem?.codingFiles) ? targetItem.codingFiles : []
  if (rawFiles.length > 0) {
    const fileContents = {}
    for (const file of rawFiles) {
      fileContents[file.name] = String(file.content ?? '')
    }
    const entry = rawFiles.find((f) => f.isEntry) || rawFiles.find((f) => !f.readOnly) || rawFiles[0]
    return {
      fileContents,
      activeFileName: entry?.name || '',
      code: entry ? fileContents[entry.name] : ''
    }
  }
  const fallbackName = targetItem?.meta?.solution_file
    ? targetItem.meta.solution_file.split('/').pop()
    : `solution (${targetItem?.meta?.language || targetItem?.spec?.language || 'Python'})`
  const initialCode = targetItem?.studentCode ?? targetItem?.spec?.starterCode ?? ''
  return {
    fileContents: { [fallbackName]: initialCode },
    activeFileName: fallbackName,
    code: initialCode
  }
}

export function buildCodingContextPayload({
  item,
  codingFiles,
  fileContents,
  code,
  codingMode,
  language,
  visibleTestCases,
  bugIdentification,
  activeRunResult
}) {
  if (!item) return null
  const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
  const currentCode = entryFile ? fileContents[entryFile.name] ?? code : code
  const files = codingFiles.map((file) => ({
    name: String(file.name || ''),
    content: file.readOnly
      ? String(file.content ?? '')
      : String(
          Object.prototype.hasOwnProperty.call(fileContents, file.name)
            ? fileContents[file.name]
            : file.content ?? ''
        ),
    readOnly: Boolean(file.readOnly),
    isEntry: Boolean(file.isEntry)
  }))
  return {
    filePath: String(item.path || ''),
    title: String(item.title || ''),
    field: String(item.field || ''),
    difficulty: item.difficulty ?? null,
    codingMode: String(codingMode || 'implementation'),
    language: String(language || ''),
    descriptionMarkdown: String(item.descriptionMarkdown || ''),
    visibleTestCases: (Array.isArray(visibleTestCases) ? visibleTestCases : []).map((tc) => ({
      description: String(tc?.description || ''),
      input: String(tc?.input ?? ''),
      expectedOutput: String(tc?.expectedOutput ?? '')
    })),
    bugIdentification: bugIdentification?.enabled
      ? { enabled: true, prompt: String(bugIdentification.prompt || '') }
      : null,
    currentCode: String(currentCode ?? ''),
    files,
    lastRun: activeRunResult
      ? {
          passed: Number(activeRunResult.passed) || 0,
          total: Number(activeRunResult.total) || 0,
          allPassed: Boolean(activeRunResult.allPassed)
        }
      : null
  }
}

export function createCodingLayoutResizers({
  getSplitContainerEl,
  getEditorPaneEl,
  getState,
  setState,
  onPersist
}) {
  let activeCleanup = null

  const runDrag = ({ onMove, onEnd }) => {
    activeCleanup?.()
    const cleanup = bindWindowDragResize({
      onMove,
      onEnd: () => {
        onEnd()
        onPersist()
        if (activeCleanup === cleanup) activeCleanup = null
      }
    })
    activeCleanup = cleanup
  }

  return {
    dispose() {
      activeCleanup?.()
      activeCleanup = null
    },
    startDescSplitResize(e) {
      e.preventDefault()
      setState({ isResizingDescSplit: true })
      runDrag({
        onMove: (moveEvent) => {
          const el = getSplitContainerEl()
          if (!el) return
          const rect = el.getBoundingClientRect()
          if (rect.width <= 0) return
          const { isAiChatOpen, aiChatWidthPct } = getState()
          const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
          const maxPct = isAiChatOpen ? Math.max(20, 72 - aiChatWidthPct) : 55
          setState({ descWidthPct: Math.min(maxPct, Math.max(18, pct)) })
        },
        onEnd: () => setState({ isResizingDescSplit: false })
      })
    },
    resetDescWidth() {
      setState({ descWidthPct: DEFAULT_DESC_WIDTH_PCT })
      onPersist()
    },
    startAiChatSplitResize(e) {
      e.preventDefault()
      setState({ isResizingAiChatSplit: true })
      runDrag({
        onMove: (moveEvent) => {
          const el = getSplitContainerEl()
          if (!el) return
          const rect = el.getBoundingClientRect()
          if (rect.width <= 0) return
          const { descWidthPct } = getState()
          const pct = ((rect.right - moveEvent.clientX) / rect.width) * 100
          const maxPct = Math.max(20, 72 - descWidthPct)
          setState({ aiChatWidthPct: Math.min(maxPct, Math.max(18, pct)) })
        },
        onEnd: () => setState({ isResizingAiChatSplit: false })
      })
    },
    resetAiChatWidth() {
      setState({ aiChatWidthPct: DEFAULT_AI_CHAT_WIDTH_PCT })
      onPersist()
    },
    startConsoleResize(e) {
      e.preventDefault()
      const editorEl = getEditorPaneEl()
      if (!editorEl) return
      const { consoleExpanded, consoleHeightPx } = getState()
      const startY = e.clientY
      const startHeight = consoleHeightPx
      setState({
        ...(consoleExpanded ? {} : { consoleExpanded: true }),
        isResizingConsole: true,
        hasUserResizedConsole: true
      })
      runDrag({
        onMove: (moveEvent) => {
          const el = getEditorPaneEl()
          if (!el) return
          const rect = el.getBoundingClientRect()
          const maxH = Math.max(220, rect.height - 150)
          const deltaY = startY - moveEvent.clientY
          setState({ consoleHeightPx: Math.round(Math.min(maxH, Math.max(140, startHeight + deltaY))) })
        },
        onEnd: () => setState({ isResizingConsole: false })
      })
    },
    resetConsoleHeight() {
      const editorEl = getEditorPaneEl()
      const nextHeight = editorEl
        ? Math.round(Math.min(390, Math.max(280, editorEl.getBoundingClientRect().height * 0.4)))
        : DEFAULT_CONSOLE_HEIGHT_PX
      setState({
        consoleExpanded: true,
        consoleHeightPx: nextHeight,
        hasUserResizedConsole: true
      })
      onPersist()
    }
  }
}

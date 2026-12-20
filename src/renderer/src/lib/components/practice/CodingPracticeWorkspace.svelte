<script>
  import { onMount, tick } from 'svelte'
  import { Lock } from 'lucide-svelte'
  import {
    CODING_LANGUAGES,
    getLanguageModeMeta,
    getDifficultyMeta,
    getFieldBadgeStyle,
    getStatusMeta
  } from './practiceUtils.js'
  import MonacoEditor from '../MonacoEditor.svelte'
  import CodingFileTabs from './CodingFileTabs.svelte'
  import CodingOutputConsole from './CodingOutputConsole.svelte'
  import CodingHeaderBar from './CodingHeaderBar.svelte'
  import CodingDescriptionPane from './CodingDescriptionPane.svelte'
  import AiFieldCreationChat from '../AiFieldCreationChat.svelte'

  let {
    item,
    workspacePath = null,
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
    selectedModel = $bindable(null),
    selectedThinking = $bindable('Medium'),
    selectedAgentMode = $bindable('default'),
    selectedExternalAgentId = $bindable(undefined),
    aiModels = [],
    acpAgents = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    editorSettings = null,
    onChooseExternalAgent = () => {},
    onRefreshModels = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onAiDefaultsChanged = () => {},
    onOpenAcpRegistry = () => {},
    onWorkspaceDataUpdated = () => {},
    onOpenRoadmap = () => {},
    onOpenPracticeFile = () => {},
    onThreadsUpdated = () => {},
    onPracticeCreated = () => {},
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenNoteFile = null,
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let code = $state('')
  let fileContents = $state({})
  let activeFileName = $state('')
  let dirtyFiles = $state({})
  let loadedFileId = $state('')
  let loadedLangKey = $state('')
  let saveState = $state('saved')
  let reviewThreadId = $state(null)
  let reviewChatRef = $state(null)
  let descPaneRef = $state(null)
  let consoleExpanded = $state(true)

  let isRunning = $state(false)
  let isSubmitting = $state(false)
  let isSwitchingLanguage = $state(false)
  let activeRunResult = $state(null)
  let totalTokensUsed = $state(0)

  function getCodingContextPayload() {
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
        ? {
            enabled: true,
            prompt: String(bugIdentification.prompt || '')
          }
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

  function recordUsageTokens(usage) {
    if (!usage) return
    const nextTokens =
      Number(usage.totalTokens) ||
      (Number(usage.inputTokens) || 0) + (Number(usage.outputTokens) || 0)
    if (nextTokens > 0) {
      totalTokensUsed += nextTokens
    }
  }

  const LAYOUT_STORAGE_KEY = 'silicon.codingPractice.layout.v1'
  const DEFAULT_DESC_WIDTH_PCT = 28
  const DEFAULT_AI_CHAT_WIDTH_PCT = 26
  const DEFAULT_CONSOLE_HEIGHT_PX = 325

  function clampNumber(value, min, max, fallback) {
    const num = Number(value)
    if (!Number.isFinite(num)) return fallback
    return Math.min(max, Math.max(min, num))
  }

  function loadPersistedLayout() {
    try {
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

  function savePersistedLayout() {
    try {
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

  const initialLayout = typeof window !== 'undefined' ? loadPersistedLayout() : null

  let bugSelectedOption = $state(null)
  let bugAnswerText = $state('')
  let isEvaluatingBug = $state(false)
  let bugEvalError = $state(null)

  let isAiChatOpen = $state(false)
  let hasOpenedAiChat = $state(false)
  let descWidthPct = $state(initialLayout?.descWidthPct ?? DEFAULT_DESC_WIDTH_PCT)
  let aiChatWidthPct = $state(initialLayout?.aiChatWidthPct ?? DEFAULT_AI_CHAT_WIDTH_PCT)
  let isResizingDescSplit = $state(false)
  let isResizingAiChatSplit = $state(false)
  let splitContainerEl = $state(null)

  let editorPaneEl = $state(null)
  let workspaceEl = $state(null)
  let consoleHeightPx = $state(initialLayout?.consoleHeightPx ?? DEFAULT_CONSOLE_HEIGHT_PX)
  let isResizingConsole = $state(false)
  let hasUserResizedConsole = initialLayout?.consoleHeightPx != null

  let saveTimer = null
  let pendingDraft = null
  let draftSaveSeq = 0
  let actionSeq = 0
  let activeResizeCleanup = null

  const spec = $derived(item?.spec || {})
  const codingMode = $derived(spec?.codingMode || item?.meta?.coding_mode || 'implementation')
  const isDebugging = $derived(codingMode === 'debugging')

  const language = $derived(item?.meta?.language || spec?.language || 'Python')
  const languageMode = $derived(spec?.languageMode || item?.meta?.language_mode || 'restricted')
  const allowedLanguages = $derived(
    Array.isArray(spec?.allowedLanguages) && spec.allowedLanguages.length > 0
      ? spec.allowedLanguages
      : Array.isArray(item?.meta?.allowed_languages) && item.meta.allowed_languages.length > 0
        ? item.meta.allowed_languages
        : [language]
  )
  const languageModeMeta = $derived(getLanguageModeMeta(languageMode, allowedLanguages, language))
  const selectableLanguages = $derived(
    languageMode === 'free' ? CODING_LANGUAGES : allowedLanguages
  )
  const canSwitchLanguage = $derived(
    !isDebugging && (languageMode === 'free' || selectableLanguages.length > 1)
  )
  const savedLanguages = $derived(Array.isArray(item?.savedLanguages) ? item.savedLanguages : [])

  const bugIdentification = $derived(isDebugging ? spec?.bugIdentification || null : null)
  const isBugGateActive = $derived(
    Boolean(isDebugging && bugIdentification?.enabled && !bugIdentification?.unlocked)
  )
  const bugOptionEntries = $derived.by(() => {
    const opts = bugIdentification?.options
    if (!opts || typeof opts !== 'object') return []
    return Object.entries(opts).filter(([, val]) => String(val ?? '').trim() !== '')
  })

  const difficultyMeta = $derived(getDifficultyMeta(item?.meta?.difficulty || 2))
  const statusMeta = $derived(getStatusMeta(item?.meta?.status || 'unanswered'))
  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || '', fields, roadmaps))
  const allTestCases = $derived(Array.isArray(spec?.testCases) ? spec.testCases : [])
  const visibleTestCases = $derived(allTestCases.filter((tc) => !tc.isHidden))
  const hiddenCount = $derived(allTestCases.filter((tc) => tc.isHidden).length)
  const hints = $derived(Array.isArray(spec?.hints) ? spec.hints : [])

  const solutionFileName = $derived.by(() => {
    if (item?.meta?.solution_file) {
      return item.meta.solution_file.split('/').pop()
    }
    return `solution (${language})`
  })

  const codingFiles = $derived.by(() => {
    const rawFiles = Array.isArray(item?.codingFiles) ? item.codingFiles : []
    if (rawFiles.length > 0) return rawFiles
    return [
      {
        name: solutionFileName,
        content: item?.studentCode ?? spec?.starterCode ?? '',
        starterContent: spec?.starterCodeByLanguage?.[language] ?? spec?.starterCode ?? '',
        readOnly: false,
        isEntry: true
      }
    ]
  })

  const activeFile = $derived(
    codingFiles.find((f) => f.name === activeFileName) ||
      codingFiles.find((f) => f.isEntry) ||
      codingFiles[0] ||
      null
  )

  const activeEditorCode = $derived.by(() => {
    if (!activeFile) return code
    if (Object.prototype.hasOwnProperty.call(fileContents, activeFile.name)) {
      return fileContents[activeFile.name]
    }
    return activeFile.content ?? code
  })

  const activeEditorReadOnly = $derived(
    Boolean(activeFile?.readOnly) ||
      isBugGateActive ||
      isRunning ||
      isSubmitting ||
      isSwitchingLanguage
  )

  function inferLanguageFromFileName(fileName, fallbackLang) {
    const lower = String(fileName || '').toLowerCase()
    if (lower.endsWith('.py')) return 'Python'
    if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'JavaScript'
    if (lower.endsWith('.ts')) return 'TypeScript'
    if (/\.(cpp|cc|cxx|hpp|hh|hxx|h)$/.test(lower)) return fallbackLang === 'C' && lower.endsWith('.h') ? 'C' : 'C++'
    if (lower.endsWith('.c')) return 'C'
    if (lower.endsWith('.go')) return 'Go'
    if (lower.endsWith('.java')) return 'Java'
    if (lower.endsWith('.rs')) return 'Rust'
    if (lower.endsWith('.json')) return 'json'
    if (lower.endsWith('.md')) return 'markdown'
    return fallbackLang
  }

  const activeEditorLanguage = $derived(
    inferLanguageFromFileName(activeFile?.name, language)
  )

  function buildEditableFilesMap(sourceMap = fileContents) {
    const map = {}
    for (const file of codingFiles) {
      if (file.readOnly) continue
      map[file.name] = Object.prototype.hasOwnProperty.call(sourceMap, file.name)
        ? sourceMap[file.name]
        : String(file.content ?? '')
    }
    return map
  }

  function initMultiFileBuffers(targetItem) {
    const rawFiles = Array.isArray(targetItem?.codingFiles) ? targetItem.codingFiles : []
    if (rawFiles.length > 0) {
      const nextMap = {}
      for (const file of rawFiles) {
        nextMap[file.name] = String(file.content ?? '')
      }
      const entry = rawFiles.find((f) => f.isEntry) || rawFiles.find((f) => !f.readOnly) || rawFiles[0]
      fileContents = nextMap
      activeFileName = entry?.name || ''
      dirtyFiles = {}
      code = entry ? nextMap[entry.name] : ''
      return
    }
    const fallbackName = targetItem?.meta?.solution_file
      ? targetItem.meta.solution_file.split('/').pop()
      : `solution (${targetItem?.meta?.language || targetItem?.spec?.language || 'Python'})`
    const initialCode = targetItem?.studentCode ?? targetItem?.spec?.starterCode ?? ''
    fileContents = { [fallbackName]: initialCode }
    activeFileName = fallbackName
    dirtyFiles = {}
    code = initialCode
  }

  function clearScheduledSave(clearPending = false) {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (clearPending) {
      pendingDraft = null
    }
  }

  onMount(() => {
    if (editorPaneEl && !hasUserResizedConsole) {
      const h = editorPaneEl.getBoundingClientRect().height
      if (h > 420) {
        consoleHeightPx = Math.round(Math.min(390, Math.max(280, h * 0.4)))
      }
    }
    return () => {
      activeResizeCleanup?.()
      activeResizeCleanup = null
      const draftToFlush = pendingDraft
      clearScheduledSave(true)
      if (draftToFlush) {
        void persistDraft(draftToFlush)
      }
    }
  })

  $effect(() => {
    const id = item?.id || item?.path || ''
    const nextLang = item?.meta?.language || item?.spec?.language || 'Python'
    const langKey = `${id}::${nextLang}`

    if (id && id !== loadedFileId) {
      const prevDraft = pendingDraft
      clearScheduledSave(true)
      if (prevDraft && prevDraft.filePath !== item?.path) {
        void persistDraft(prevDraft)
      }
      actionSeq += 1
      loadedFileId = id
      loadedLangKey = langKey
      initMultiFileBuffers(item)
      saveState = 'saved'
      isRunning = false
      isSubmitting = false
      isEvaluatingBug = false
      isSwitchingLanguage = false
      activeRunResult = item?.spec?.lastRun || null
      isAiChatOpen = false
      hasOpenedAiChat = false
      reviewThreadId = item?.aiSessionThreadId || null

      const bugId = item?.spec?.bugIdentification || null
      bugSelectedOption = bugId?.selected || null
      bugAnswerText = bugId?.type !== 'multiple_choice' ? bugId?.studentAnswer || '' : ''
      bugEvalError = null
    } else if (id && langKey !== loadedLangKey) {
      const prevDraft = pendingDraft
      clearScheduledSave(true)
      if (prevDraft && (prevDraft.filePath !== item?.path || prevDraft.language !== nextLang)) {
        void persistDraft(prevDraft)
      }
      loadedLangKey = langKey
      initMultiFileBuffers(item)
      saveState = 'saved'
    } else if (item?.spec?.lastRun && !activeRunResult) {
      activeRunResult = item.spec.lastRun
    }
  })

  function scheduleSaveDraft(nextCode, targetFileName = activeFile?.name) {
    if (!item?.path) return
    const nextFilesMap = {
      ...fileContents,
      ...(targetFileName ? { [targetFileName]: nextCode } : {})
    }
    const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
    const entryCode = entryFile ? nextFilesMap[entryFile.name] ?? nextCode : nextCode
    const snapshot = {
      workspacePath,
      filePath: item.path,
      language,
      code: entryCode,
      files: codingFiles.length > 1 ? buildEditableFilesMap(nextFilesMap) : null
    }
    pendingDraft = snapshot
    saveState = 'dirty'
    clearScheduledSave(false)
    saveTimer = setTimeout(async () => {
      saveTimer = null
      await persistDraft(snapshot)
    }, 850)
  }

  async function persistDraft(draftInput = null) {
    if (!window.api?.practice?.saveCodingDraft) return
    const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
    const snapshot =
      draftInput && typeof draftInput === 'object'
        ? draftInput
        : {
            workspacePath,
            filePath: item?.path,
            language,
            code: typeof draftInput === 'string' ? draftInput : entryFile ? fileContents[entryFile.name] ?? code : code,
            files: codingFiles.length > 1 ? buildEditableFilesMap(fileContents) : null
          }
    if (!snapshot.filePath) return

    const isStillActiveTarget = () =>
      snapshot.filePath === item?.path && snapshot.language === language

    if (
      pendingDraft &&
      pendingDraft.filePath === snapshot.filePath &&
      pendingDraft.language === snapshot.language &&
      pendingDraft.code === snapshot.code
    ) {
      pendingDraft = null
    }

    const seq = ++draftSaveSeq
    if (isStillActiveTarget()) {
      saveState = 'saving'
    }
    try {
      await window.api.practice.saveCodingDraft({
        workspacePath: snapshot.workspacePath,
        filePath: snapshot.filePath,
        code: snapshot.code,
        language: snapshot.language,
        files: snapshot.files || null
      })
      if (seq === draftSaveSeq && isStillActiveTarget()) {
        saveState = 'saved'
        dirtyFiles = {}
      }
    } catch {
      if (seq === draftSaveSeq && isStillActiveTarget()) {
        pendingDraft = snapshot
        saveState = 'dirty'
      }
    }
  }

  function handleSelectCodingFile(fileName) {
    if (!fileName || fileName === activeFileName) return
    activeFileName = fileName
  }

  function handleCodeChange(nextCode) {
    if (isBugGateActive || activeFile?.readOnly) return
    const targetName = activeFile?.name || solutionFileName
    fileContents = { ...fileContents, [targetName]: nextCode }
    dirtyFiles = { ...dirtyFiles, [targetName]: true }
    if (!activeFile || activeFile.isEntry) {
      code = nextCode
    }
    scheduleSaveDraft(nextCode, targetName)
  }

  function handleSaveDraftNow() {
    if (isBugGateActive || !item?.path) return
    clearScheduledSave(true)
    const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
    persistDraft({
      workspacePath,
      filePath: item.path,
      language,
      code: entryFile ? fileContents[entryFile.name] ?? code : code,
      files: codingFiles.length > 1 ? buildEditableFilesMap(fileContents) : null
    })
  }

  export async function flushSave() {
    if (isBugGateActive) return
    const draftToFlush = pendingDraft
    clearScheduledSave(true)
    if (draftToFlush) {
      await persistDraft(draftToFlush)
    } else if (saveState === 'dirty' && item?.path) {
      const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
      await persistDraft({
        workspacePath,
        filePath: item.path,
        language,
        code: entryFile ? fileContents[entryFile.name] ?? code : code,
        files: codingFiles.length > 1 ? buildEditableFilesMap(fileContents) : null
      })
    }
  }

  async function handleSwitchLanguage(nextLang) {
    if (
      !nextLang ||
      nextLang === language ||
      isSwitchingLanguage ||
      isRunning ||
      isSubmitting ||
      !window.api?.practice?.switchCodingLanguage ||
      !item?.path
    ) {
      return
    }

    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = ++actionSeq
    const currentCode = code
    clearScheduledSave(true)
    isSwitchingLanguage = true
    try {
      const res = await window.api.practice.switchCodingLanguage({
        workspacePath: targetWs,
        filePath: targetPath,
        targetLanguage: nextLang,
        currentCode
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      if (!res?.ok) {
        onNotify({
          type: 'error',
          message: res?.error?.message || `Gagal mengganti bahasa ke ${nextLang}.`
        })
        return
      }
      if (res.item) {
        draftSaveSeq += 1
        loadedLangKey = `${res.item.id || res.item.path}::${res.item.meta?.language || nextLang}`
        initMultiFileBuffers(res.item)
        saveState = 'saved'
        onItemUpdated(res.item, res.list || null)
        onNotify({
          type: 'info',
          message: `Bahasa pemrograman dialihkan ke ${nextLang}. Draft bahasa sebelumnya tetap tersimpan.`
        })
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      onNotify({
        type: 'error',
        message: err?.message || `Gagal mengganti bahasa ke ${nextLang}.`
      })
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isSwitchingLanguage = false
      }
    }
  }

  async function handleEvaluateBugIdentification() {
    if (
      isEvaluatingBug ||
      !window.api?.practice?.evaluateBugIdentification ||
      !item?.path ||
      !bugIdentification
    ) {
      return
    }

    const isMc = bugIdentification.type === 'multiple_choice'
    if (isMc && !bugSelectedOption) {
      onNotify({ type: 'warning', message: 'Pilih salah satu opsi identifikasi bug terlebih dahulu.' })
      return
    }
    if (!isMc && !String(bugAnswerText || '').trim()) {
      onNotify({ type: 'warning', message: 'Tuliskan analisis akar masalah terlebih dahulu.' })
      return
    }

    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = ++actionSeq
    isEvaluatingBug = true
    bugEvalError = null

    try {
      const res = await window.api.practice.evaluateBugIdentification({
        workspacePath: targetWs,
        filePath: targetPath,
        selected: isMc ? bugSelectedOption : null,
        answer: isMc ? '' : bugAnswerText,
        model: selectedExternalModel || selectedModel,
        thinkingLevel: selectedExternalThinking || selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return

      if (!res?.ok) {
        bugEvalError = res?.error || {
          message: 'Gagal mengevaluasi identifikasi bug. Periksa konfigurasi AI Anda.'
        }
        return
      }

      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }

      if (res.unlocked) {
        onNotify({
          type: 'success',
          message: 'Identifikasi bug tepat! Editor kode kini terbuka untuk kamu perbaiki.'
        })
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      bugEvalError = {
        message: err?.message || 'Terjadi kesalahan saat mengevaluasi identifikasi bug.'
      }
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isEvaluatingBug = false
      }
    }
  }

  function scrollToBugIdentification() {
    descPaneRef?.scrollToBugIdentification?.()
  }

  function handleResetStarterCode() {
    if (isBugGateActive) return
    if (codingFiles.length > 1) {
      if (activeFile?.readOnly) {
        onNotify({
          type: 'info',
          message: `File ${activeFile.name} bersifat read-only dan tidak dapat diubah.`
        })
        return
      }
      const nextMap = { ...fileContents }
      for (const file of codingFiles) {
        if (!file.readOnly) {
          nextMap[file.name] = String(file.starterContent ?? '')
        }
      }
      const entry = codingFiles.find((f) => f.isEntry) || codingFiles[0]
      fileContents = nextMap
      dirtyFiles = {}
      code = entry ? nextMap[entry.name] ?? '' : ''
      scheduleSaveDraft(code, entry?.name)
    } else {
      const starter = spec?.starterCodeByLanguage?.[language] ?? spec?.starterCode ?? ''
      const targetName = activeFile?.name || solutionFileName
      fileContents = { ...fileContents, [targetName]: starter }
      dirtyFiles = { ...dirtyFiles, [targetName]: true }
      code = starter
      scheduleSaveDraft(starter, targetName)
    }
    onNotify({
      type: 'info',
      message: isDebugging
        ? 'Kode dikembalikan ke versi bermasalah awal.'
        : 'Kode dikembalikan ke kerangka awal.'
    })
  }

  async function handleRunVisibleTests() {
    if (isRunning || isSubmitting || !window.api?.practice?.runCodingTests || !item?.path) return
    const targetWs = workspacePath
    const targetPath = item.path
    const targetLang = language
    const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
    const submittedCode = entryFile ? fileContents[entryFile.name] ?? code : code
    const submittedFiles = codingFiles.length > 1 ? buildEditableFilesMap(fileContents) : null
    const reqSeq = ++actionSeq
    clearScheduledSave(true)
    isRunning = true
    consoleExpanded = true

    try {
      const res = await window.api.practice.runCodingTests({
        workspacePath: targetWs,
        filePath: targetPath,
        code: submittedCode,
        files: submittedFiles,
        includeHidden: false
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      if (code === submittedCode && language === targetLang) {
        saveState = 'saved'
        dirtyFiles = {}
      }
      activeRunResult = res
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      activeRunResult = {
        ok: false,
        error: err?.message || 'Gagal menjalankan eksekusi lokal.',
        results: []
      }
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isRunning = false
      }
    }
  }

  async function handleSubmitSolution() {
    if (isBugGateActive) {
      scrollToBugIdentification()
      onNotify({
        type: 'warning',
        message: 'Selesaikan Tahap 1 (Identifikasi Masalah) terlebih dahulu sebelum mengirim perbaikan kode.'
      })
      return
    }
    if (isRunning || isSubmitting || !window.api?.practice?.submitCoding || !item?.path) return
    const targetWs = workspacePath
    const targetPath = item.path
    const targetLang = language
    const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
    const submittedCode = entryFile ? fileContents[entryFile.name] ?? code : code
    const submittedFiles = codingFiles.length > 1 ? buildEditableFilesMap(fileContents) : null
    const reqSeq = ++actionSeq
    clearScheduledSave(true)
    isSubmitting = true
    consoleExpanded = true

    try {
      const res = await window.api.practice.submitCoding({
        workspacePath: targetWs,
        filePath: targetPath,
        code: submittedCode,
        files: submittedFiles,
        model: selectedExternalModel || selectedModel,
        thinkingLevel: selectedExternalThinking || selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      recordUsageTokens(res?.usage)
      if (code === submittedCode && language === targetLang) {
        saveState = 'saved'
        dirtyFiles = {}
      }

      if (!res?.ok) {
        onNotify({
          type: 'error',
          message: res?.error?.message || 'Gagal mengirim dan mengevaluasi solusi kode.'
        })
        return
      }

      if (res.runResult) {
        activeRunResult = res.runResult
      }
      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }

      const appendRes = await window.api?.ai?.appendCodingReview?.({
        workspacePath: targetWs,
        threadId: reviewThreadId,
        codingContext: getCodingContextPayload(),
        runResult: res.runResult || null,
        review: res.review || null,
        aiError: res.aiError || null,
        model: selectedExternalModel || selectedModel,
        thinkingLevel: selectedExternalThinking || selectedThinking,
        externalAgentId: selectedExternalAgentId || null,
        usage: res.usage || null
      })

      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return

      if (appendRes?.ok && appendRes.thread) {
        reviewThreadId = appendRes.thread.id
        hasOpenedAiChat = true
        isAiChatOpen = true
        await tick()
        if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
        reviewChatRef?.applyExternalThread?.(appendRes.thread)
        onThreadsUpdated()
      } else if (res.aiError) {
        onNotify({
          type: 'error',
          message: res.aiError?.message || 'Evaluasi AI gagal diselesaikan.'
        })
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      onNotify({
        type: 'error',
        message: err?.message || 'Terjadi kesalahan saat mengevaluasi solusi kode.'
      })
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isSubmitting = false
      }
    }
  }

  function toggleAiChat() {
    if (!isAiChatOpen) {
      hasOpenedAiChat = true
    }
    isAiChatOpen = !isAiChatOpen
  }

  function startDescSplitResize(e) {
    e.preventDefault()
    activeResizeCleanup?.()
    isResizingDescSplit = true
    const onMove = (moveEvent) => {
      if (!splitContainerEl) return
      const rect = splitContainerEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
      const maxPct = isAiChatOpen ? Math.max(20, 72 - aiChatWidthPct) : 55
      descWidthPct = Math.min(maxPct, Math.max(18, pct))
    }
    const cleanup = () => {
      isResizingDescSplit = false
      savePersistedLayout()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', cleanup)
      window.removeEventListener('blur', cleanup)
      if (activeResizeCleanup === cleanup) activeResizeCleanup = null
    }
    activeResizeCleanup = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', cleanup)
    window.addEventListener('blur', cleanup)
  }

  function resetDescWidth() {
    descWidthPct = DEFAULT_DESC_WIDTH_PCT
    savePersistedLayout()
  }

  function startAiChatSplitResize(e) {
    e.preventDefault()
    activeResizeCleanup?.()
    isResizingAiChatSplit = true
    const onMove = (moveEvent) => {
      if (!splitContainerEl) return
      const rect = splitContainerEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((rect.right - moveEvent.clientX) / rect.width) * 100
      const maxPct = Math.max(20, 72 - descWidthPct)
      aiChatWidthPct = Math.min(maxPct, Math.max(18, pct))
    }
    const cleanup = () => {
      isResizingAiChatSplit = false
      savePersistedLayout()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', cleanup)
      window.removeEventListener('blur', cleanup)
      if (activeResizeCleanup === cleanup) activeResizeCleanup = null
    }
    activeResizeCleanup = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', cleanup)
    window.addEventListener('blur', cleanup)
  }

  function resetAiChatWidth() {
    aiChatWidthPct = DEFAULT_AI_CHAT_WIDTH_PCT
    savePersistedLayout()
  }

  function startConsoleResize(e) {
    e.preventDefault()
    if (!editorPaneEl) return
    activeResizeCleanup?.()
    if (!consoleExpanded) {
      consoleExpanded = true
    }
    isResizingConsole = true
    hasUserResizedConsole = true
    const startY = e.clientY
    const startHeight = consoleHeightPx

    const onMove = (moveEvent) => {
      if (!editorPaneEl) return
      const rect = editorPaneEl.getBoundingClientRect()
      const maxH = Math.max(220, rect.height - 150)
      const minH = 140
      const deltaY = startY - moveEvent.clientY
      consoleHeightPx = Math.round(Math.min(maxH, Math.max(minH, startHeight + deltaY)))
    }

    const cleanup = () => {
      isResizingConsole = false
      savePersistedLayout()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', cleanup)
      window.removeEventListener('blur', cleanup)
      if (activeResizeCleanup === cleanup) activeResizeCleanup = null
    }
    activeResizeCleanup = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', cleanup)
    window.addEventListener('blur', cleanup)
  }

  function resetConsoleHeight() {
    if (!consoleExpanded) {
      consoleExpanded = true
    }
    if (editorPaneEl) {
      const h = editorPaneEl.getBoundingClientRect().height
      consoleHeightPx = Math.round(Math.min(390, Math.max(280, h * 0.4)))
    } else {
      consoleHeightPx = DEFAULT_CONSOLE_HEIGHT_PX
    }
    hasUserResizedConsole = true
    savePersistedLayout()
  }

  function handleWorkspaceKeydown(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'r') {
      if (isRunning || isSubmitting || isBugGateActive) return
      e.preventDefault()
      handleResetStarterCode()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key === 'Enter') {
      if (isRunning || isSubmitting) return
      e.preventDefault()
      handleSubmitSolution()
      return
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === 'Enter') {
      if (isRunning || isSubmitting) return
      e.preventDefault()
      handleRunVisibleTests()
    }
  }

  $effect(() => {
    const el = workspaceEl
    if (!el) return
    el.addEventListener('keydown', handleWorkspaceKeydown)
    return () => el.removeEventListener('keydown', handleWorkspaceKeydown)
  })
</script>

<div
  bind:this={workspaceEl}
  role="region"
  aria-label="Ruang Latihan Coding"
  class="h-full w-full min-w-0 flex flex-col bg-[var(--bg-primary)] overflow-hidden {isResizingConsole
    ? 'select-none cursor-row-resize'
    : ''}"
>
  <CodingHeaderBar
    title={item?.meta?.title || 'Latihan Coding'}
    field={item?.meta?.field || ''}
    {fieldStyle}
    {difficultyMeta}
    {statusMeta}
    {languageModeMeta}
    {isBugGateActive}
    {isRunning}
    {isSubmitting}
    {acpAgents}
    {selectedExternalAgentId}
    {selectedModel}
    {selectedThinking}
    {thinkingLevels}
    {externalAgentModelsState}
    {selectedExternalModel}
    {selectedExternalThinking}
    {totalTokensUsed}
    {onChooseExternalAgent}
    {onRefreshModels}
    {onFetchExternalAgentModels}
    {onSelectExternalModel}
    {onSelectExternalThinking}
    {onAiDefaultsChanged}
    onOpenAiSettings={(tab = 'external-agents') => onOpenSettings(tab)}
    {onOpenAcpRegistry}
    {onBack}
    onReset={handleResetStarterCode}
    onRun={handleRunVisibleTests}
    onSubmit={handleSubmitSolution}
    {isAiChatOpen}
    onToggleAiChat={toggleAiChat}
  />

  <div
    bind:this={splitContainerEl}
    class="flex-1 min-h-0 flex overflow-hidden {isResizingDescSplit || isResizingAiChatSplit
      ? 'select-none cursor-col-resize'
      : ''}"
  >
    <section
      class="h-full shrink-0 flex flex-col border-r border-[var(--border-color)] bg-[var(--bg-primary)] min-w-[220px] overflow-hidden"
      style={`width: ${descWidthPct}%;`}
    >
      <CodingDescriptionPane
        bind:this={descPaneRef}
        {item}
        {workspacePath}
        {isDebugging}
        {bugIdentification}
        {bugOptionEntries}
        bind:bugSelectedOption
        bind:bugAnswerText
        {isEvaluatingBug}
        bind:bugEvalError
        {visibleTestCases}
        {hiddenCount}
        {hints}
        onEvaluateBug={handleEvaluateBugIdentification}
        {onOpenSettings}
        {onOpenNoteFile}
        {onNotify}
      />
    </section>

    <div class="relative w-0 shrink-0 z-20">
      <button
        type="button"
        aria-label="Ubah lebar panel deskripsi dan editor"
        onmousedown={startDescSplitResize}
        ondblclick={resetDescWidth}
        class="group absolute inset-y-0 -left-1 w-2 cursor-col-resize bg-transparent p-0 border-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <span
          class="pointer-events-none block mx-auto h-full w-[2px] transition-colors {isResizingDescSplit
            ? 'bg-[var(--accent-blue)]'
            : 'bg-transparent group-hover:bg-[var(--accent-blue)]/65'}"
        ></span>
      </button>
    </div>

    <section
      bind:this={editorPaneEl}
      class="flex-1 min-w-[320px] h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden"
    >
      <CodingFileTabs
        files={codingFiles}
        {activeFileName}
        {dirtyFiles}
        {language}
        {languageMode}
        {canSwitchLanguage}
        {selectableLanguages}
        {savedLanguages}
        {isSwitchingLanguage}
        {isRunning}
        {isSubmitting}
        {isBugGateActive}
        {saveState}
        onSelectFile={handleSelectCodingFile}
        onSwitchLanguage={handleSwitchLanguage}
      />

      {#if isBugGateActive}
        <div
          class="shrink-0 px-3.5 py-2 border-b flex items-center justify-between gap-3 text-xs"
          style="background-color: color-mix(in srgb, var(--accent-yellow) 10%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-yellow) 28%, transparent);"
        >
          <div class="flex items-center gap-2 min-w-0 text-[var(--text-primary)]">
            <Lock class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
            <span class="truncate">
              Telaah kode &amp; selesaikan identifikasi bug di panel kiri untuk membuka editor. Kamu tetap bisa klik <strong>Jalankan</strong> untuk melihat kegagalan test case.
            </span>
          </div>
          <button
            type="button"
            onclick={scrollToBugIdentification}
            class="shrink-0 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--accent-yellow)]/40 bg-[var(--accent-yellow)]/15 text-[var(--accent-yellow)] hover:bg-[var(--accent-yellow)]/25 transition-colors"
          >
            Ke Identifikasi
          </button>
        </div>
      {/if}

      <div class="flex-1 min-h-[140px] overflow-hidden bg-[var(--bg-primary)] relative">
        <MonacoEditor
          modelKey={`${item?.path || ''}::${activeLanguage || ''}::${activeFile?.name || ''}`}
          value={activeEditorCode}
          language={activeEditorLanguage}
          {editorSettings}
          placeholder={activeFile?.readOnly
            ? ''
            : `// Tulis solusi ${activeEditorLanguage} kamu di sini...`}
          readOnly={activeEditorReadOnly}
          onChange={handleCodeChange}
          onRunShortcut={handleRunVisibleTests}
          onSubmitShortcut={handleSubmitSolution}
          onSaveShortcut={handleSaveDraftNow}
        />
      </div>

      <div class="relative h-0 shrink-0 z-20">
        <button
          type="button"
          aria-label="Ubah tinggi panel output"
          onmousedown={startConsoleResize}
          ondblclick={resetConsoleHeight}
          title="Seret ke atas/bawah untuk mengubah tinggi panel output (klik ganda untuk reset)"
          class="group absolute inset-x-0 -top-1 h-2 cursor-row-resize bg-transparent p-0 border-0 flex items-center justify-center select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
        >
          <span
            class="pointer-events-none block w-full h-[2px] transition-colors {isResizingConsole
              ? 'bg-[var(--accent-blue)]'
              : 'bg-transparent group-hover:bg-[var(--accent-blue)]/65'}"
          ></span>
        </button>
      </div>

      <CodingOutputConsole
        runResult={activeRunResult}
        {isRunning}
        expanded={consoleExpanded}
        heightPx={consoleHeightPx}
        isResizing={isResizingConsole}
        onToggleExpand={() => (consoleExpanded = !consoleExpanded)}
        {onOpenSettings}
      />
    </section>

    {#if isAiChatOpen}
      <div class="relative w-0 shrink-0 z-20">
        <button
          type="button"
          aria-label="Ubah lebar panel editor dan chat AI"
          onmousedown={startAiChatSplitResize}
          ondblclick={resetAiChatWidth}
          class="group absolute inset-y-0 -left-1 w-2 cursor-col-resize bg-transparent p-0 border-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
        >
          <span
            class="pointer-events-none block mx-auto h-full w-[2px] transition-colors {isResizingAiChatSplit
              ? 'bg-[var(--accent-blue)]'
              : 'bg-transparent group-hover:bg-[var(--accent-blue)]/65'}"
          ></span>
        </button>
      </div>
    {/if}

    {#if hasOpenedAiChat}
      <aside
        class={isAiChatOpen
          ? 'h-full shrink-0 min-w-[260px] flex flex-col border-l border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden'
          : 'hidden'}
        style={`width: ${aiChatWidthPct}%;`}
      >
        <AiFieldCreationChat
          bind:this={reviewChatRef}
          workspacePath={workspacePath || ''}
          initialThreadId={reviewThreadId}
          codingContext={getCodingContextPayload}
          {fields}
          {allNotes}
          {roadmaps}
          {fileTree}
          isSidebarMode={true}
          isExpanded={false}
          isTabMode={true}
          bind:selectedModel
          bind:selectedThinking
          bind:selectedAgentMode
          bind:selectedExternalAgentId
          {aiModels}
          {acpAgents}
          {thinkingLevels}
          {externalAgentModelsState}
          {selectedExternalModel}
          {selectedExternalThinking}
          {onAiDefaultsChanged}
          {onFetchExternalAgentModels}
          {onSelectExternalModel}
          {onSelectExternalThinking}
          {onRefreshModels}
          onOpenAiSettings={(tab = 'ai') => onOpenSettings(tab)}
          {onOpenAcpRegistry}
          {onWorkspaceDataUpdated}
          {onOpenRoadmap}
          {onOpenNoteFile}
          {onOpenPracticeFile}
          {onNotify}
          {onPracticeCreated}
          {onThreadsUpdated}
          onThreadCleared={() => {
            reviewThreadId = null
          }}
          onActiveThreadChanged={(id) => {
            if (id) reviewThreadId = id
          }}
        />
      </aside>
    {/if}
  </div>
</div>

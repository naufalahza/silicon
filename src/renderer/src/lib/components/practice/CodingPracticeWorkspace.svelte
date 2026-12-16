<script>
  import { onMount } from 'svelte'
  import {
    ArrowLeft,
    Play,
    Send,
    RotateCcw,
    Code2,
    FileText,
    Lightbulb,
    Sparkles,
    WandSparkles,
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Settings,
    Loader2,
    Terminal,
    ChevronDown,
    ChevronUp,
    Clock,
    Cpu,
    Lock,
    Unlock,
    Globe,
    Bug,
    Eye,
    EyeOff,
    Check
  } from 'lucide-svelte'
  import {
    CODING_LANGUAGES,
    getCodingModeMeta,
    getLanguageModeMeta,
    getDifficultyMeta,
    getFieldBadgeStyle,
    getStatusMeta,
    stripBorderCss,
    renderPracticeMarkdown,
    renderInlineMarkdown
  } from './practiceUtils.js'
  import MonacoEditor from '../MonacoEditor.svelte'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'
  import { formatCodeSnippet } from '$lib/code/codeFormatter.js'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'

  let {
    item,
    workspacePath = null,
    fields = [],
    roadmaps = {},
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    editorSettings = null,
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenNoteFile = null,
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let code = $state('')
  let loadedFileId = $state('')
  let loadedLangKey = $state('')
  let saveState = $state('saved') // 'saved' | 'dirty' | 'saving'
  let leftTab = $state('description') // 'description' | 'hints' | 'review'
  let consoleTab = $state('tests') // 'tests' | 'custom' | 'raw'
  let consoleExpanded = $state(true)
  let selectedCaseIdx = $state(0)
  let customInput = $state('')
  let customRunResult = $state(null)
  let revealedHints = $state({})

  let isRunning = $state(false)
  let isSubmitting = $state(false)
  let isFormatting = $state(false)
  let isSwitchingLanguage = $state(false)
  let activeRunResult = $state(null)
  let activeReview = $state(null)
  let lastAiError = $state(null)

  // State Tahap 1 Debugging (Identifikasi Masalah)
  let bugSelectedOption = $state(null)
  let bugAnswerText = $state('')
  let bugPreviewMode = $state('write') // 'write' | 'preview'
  let isEvaluatingBug = $state(false)
  let bugEvalError = $state(null)
  let bugCardEl = $state(null)

  // Split pane resize state (horizontal kiri/kanan)
  let leftWidthPct = $state(44)
  let isResizingSplit = $state(false)
  let splitContainerEl = $state(null)

  // Console resize state (vertikal editor/konsol kanan bawah) — default dinaikkan agar lega
  let rightPaneEl = $state(null)
  let consoleHeightPx = $state(325)
  let isResizingConsole = $state(false)
  let hasUserResizedConsole = false

  let saveTimer = null
  let pendingDraft = null // { workspacePath, filePath, language, code }
  let draftSaveSeq = 0
  let actionSeq = 0
  let activeResizeCleanup = null

  const spec = $derived(item?.spec || {})
  const codingMode = $derived(spec?.codingMode || item?.meta?.coding_mode || 'implementation')
  const isDebugging = $derived(codingMode === 'debugging')
  const codingModeMeta = $derived(getCodingModeMeta(codingMode))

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
  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || 'Umum', fields, roadmaps))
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

  function clearScheduledSave(clearPending = false) {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (clearPending) {
      pendingDraft = null
    }
  }

  // Sesuaikan tinggi awal konsol secara proporsional (sekitar 40% tinggi panel kanan, min 280px, max 390px)
  onMount(() => {
    if (rightPaneEl && !hasUserResizedConsole) {
      const h = rightPaneEl.getBoundingClientRect().height
      if (h > 420) {
        consoleHeightPx = Math.round(Math.min(390, Math.max(280, h * 0.40)))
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

  // Inisialisasi kode & state saat membuka file latihan coding baru atau berpindah bahasa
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
      code = item?.studentCode ?? item?.spec?.starterCode ?? ''
      saveState = 'saved'
      isRunning = false
      isSubmitting = false
      isEvaluatingBug = false
      isFormatting = false
      isSwitchingLanguage = false
      activeRunResult = item?.spec?.lastRun || null
      activeReview = item?.spec?.lastReview || null
      lastAiError = null
      customRunResult = null
      revealedHints = {}
      selectedCaseIdx = 0
      leftTab = 'description'

      const firstVisible = (item?.spec?.testCases || []).find((tc) => !tc.isHidden)
      customInput = firstVisible?.input ?? ''

      const bugId = item?.spec?.bugIdentification || null
      bugSelectedOption = bugId?.selected || null
      bugAnswerText = bugId?.type !== 'multiple_choice' ? bugId?.studentAnswer || '' : ''
      bugPreviewMode = 'write'
      bugEvalError = null
    } else if (id && langKey !== loadedLangKey) {
      const prevDraft = pendingDraft
      clearScheduledSave(true)
      if (prevDraft && (prevDraft.filePath !== item?.path || prevDraft.language !== nextLang)) {
        void persistDraft(prevDraft)
      }
      loadedLangKey = langKey
      code = item?.studentCode ?? item?.spec?.starterCode ?? ''
      saveState = 'saved'
    } else if (item?.spec?.lastRun && !activeRunResult) {
      activeRunResult = item.spec.lastRun
    }
  })

  function scheduleSaveDraft(nextCode) {
    if (!item?.path) return
    const snapshot = {
      workspacePath,
      filePath: item.path,
      language,
      code: nextCode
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
    const snapshot =
      draftInput && typeof draftInput === 'object'
        ? draftInput
        : {
            workspacePath,
            filePath: item?.path,
            language,
            code: typeof draftInput === 'string' ? draftInput : code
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
        language: snapshot.language
      })
      if (seq === draftSaveSeq && isStillActiveTarget()) {
        saveState = 'saved'
      }
    } catch {
      if (seq === draftSaveSeq && isStillActiveTarget()) {
        pendingDraft = snapshot
        saveState = 'dirty'
      }
    }
  }

  function handleCodeChange(nextCode) {
    if (isBugGateActive) return
    code = nextCode
    scheduleSaveDraft(nextCode)
  }

  function handleSaveDraftNow() {
    if (isBugGateActive || !item?.path) return
    clearScheduledSave(true)
    persistDraft({
      workspacePath,
      filePath: item.path,
      language,
      code
    })
  }

  export async function flushSave() {
    if (isBugGateActive) return
    const draftToFlush = pendingDraft
    clearScheduledSave(true)
    if (draftToFlush) {
      await persistDraft(draftToFlush)
    } else if (saveState === 'dirty' && item?.path) {
      await persistDraft({
        workspacePath,
        filePath: item.path,
        language,
        code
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
        code = res.item.studentCode ?? res.item.spec?.starterCode ?? ''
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
        model: selectedModel,
        thinkingLevel: selectedThinking,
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
    leftTab = 'description'
    requestAnimationFrame(() => {
      bugCardEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  async function handleFormatCode() {
    if (isBugGateActive || isFormatting || isRunning || isSubmitting) return
    if (!String(code || '').trim()) {
      onNotify({ type: 'info', message: 'Editor kode masih kosong.' })
      return
    }
    const targetPath = item?.path || ''
    const targetLang = language
    const sourceCode = code
    const reqSeq = ++actionSeq
    isFormatting = true
    try {
      const res = await formatCodeSnippet(sourceCode, targetLang)
      if (reqSeq !== actionSeq || (item?.path || '') !== targetPath || language !== targetLang) return
      if (!res.ok) {
        onNotify({
          type: 'warning',
          message: res.error || `Gagal merapikan sintaks ${targetLang}.`
        })
        return
      }
      if (res.changed && code === sourceCode) {
        code = res.formatted
        scheduleSaveDraft(res.formatted)
        onNotify({ type: 'info', message: 'Kode berhasil dirapikan.' })
      } else if (!res.changed) {
        onNotify({ type: 'info', message: 'Format kode sudah rapi.' })
      }
    } catch (err) {
      if (reqSeq !== actionSeq || (item?.path || '') !== targetPath) return
      onNotify({
        type: 'warning',
        message: err?.message || 'Gagal menjalankan formatter kode.'
      })
    } finally {
      if (reqSeq === actionSeq && (item?.path || '') === targetPath) {
        isFormatting = false
      }
    }
  }

  function handleResetStarterCode() {
    if (isBugGateActive) return
    const starter = spec?.starterCodeByLanguage?.[language] ?? spec?.starterCode ?? ''
    code = starter
    scheduleSaveDraft(starter)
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
    const submittedCode = code
    const reqSeq = ++actionSeq
    clearScheduledSave(true)
    isRunning = true
    consoleExpanded = true
    consoleTab = 'tests'

    try {
      const res = await window.api.practice.runCodingTests({
        workspacePath: targetWs,
        filePath: targetPath,
        code: submittedCode,
        includeHidden: false
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      if (code === submittedCode && language === targetLang) {
        saveState = 'saved'
      }
      activeRunResult = res
      selectedCaseIdx = 0
      if (!res?.ok) {
        consoleTab = 'raw'
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      activeRunResult = {
        ok: false,
        error: err?.message || 'Gagal menjalankan eksekusi lokal.',
        results: []
      }
      consoleTab = 'raw'
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isRunning = false
      }
    }
  }

  async function handleRunCustomInput() {
    if (isRunning || isSubmitting || !window.api?.practice?.runCodingTests || !item?.path) return
    const targetWs = workspacePath
    const targetPath = item.path
    const targetLang = language
    const submittedCode = code
    const reqSeq = ++actionSeq
    clearScheduledSave(true)
    isRunning = true
    consoleExpanded = true
    consoleTab = 'custom'

    try {
      const res = await window.api.practice.runCodingTests({
        workspacePath: targetWs,
        filePath: targetPath,
        code: submittedCode,
        customInput
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      if (code === submittedCode && language === targetLang) {
        saveState = 'saved'
      }
      customRunResult = res
      if (!res?.ok) {
        activeRunResult = res
        consoleTab = 'raw'
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      customRunResult = {
        ok: false,
        error: err?.message || 'Gagal menjalankan input kustom.'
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
    const submittedCode = code
    const reqSeq = ++actionSeq
    clearScheduledSave(true)
    isSubmitting = true
    lastAiError = null
    consoleExpanded = true

    try {
      const res = await window.api.practice.submitCoding({
        workspacePath: targetWs,
        filePath: targetPath,
        code: submittedCode,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      if (code === submittedCode && language === targetLang) {
        saveState = 'saved'
      }

      if (!res?.ok) {
        lastAiError = res?.error || {
          message: 'Gagal mengirim dan mengevaluasi solusi kode.'
        }
        leftTab = 'review'
        return
      }

      if (res.runResult) {
        activeRunResult = res.runResult
        selectedCaseIdx = 0
        consoleTab = res.runResult.ok ? 'tests' : 'raw'
      }
      if (res.review) {
        activeReview = res.review
        leftTab = 'review'
      }
      if (res.aiError) {
        lastAiError = res.aiError
        leftTab = 'review'
      }
      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }
    } catch (err) {
      if (reqSeq !== actionSeq || item?.path !== targetPath) return
      lastAiError = {
        message: err?.message || 'Terjadi kesalahan saat mengevaluasi solusi kode.'
      }
      leftTab = 'review'
    } finally {
      if (reqSeq === actionSeq && item?.path === targetPath) {
        isSubmitting = false
      }
    }
  }

  function startSplitResize(e) {
    e.preventDefault()
    activeResizeCleanup?.()
    isResizingSplit = true
    const onMove = (moveEvent) => {
      if (!splitContainerEl) return
      const rect = splitContainerEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
      leftWidthPct = Math.min(65, Math.max(28, pct))
    }
    const cleanup = () => {
      isResizingSplit = false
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

  function startConsoleResize(e) {
    e.preventDefault()
    if (!rightPaneEl) return
    activeResizeCleanup?.()
    if (!consoleExpanded) {
      consoleExpanded = true
    }
    isResizingConsole = true
    hasUserResizedConsole = true
    const startY = e.clientY
    const startHeight = consoleHeightPx

    const onMove = (moveEvent) => {
      if (!rightPaneEl) return
      const rect = rightPaneEl.getBoundingClientRect()
      const maxH = Math.max(220, rect.height - 150)
      const minH = 140
      const deltaY = startY - moveEvent.clientY
      consoleHeightPx = Math.round(Math.min(maxH, Math.max(minH, startHeight + deltaY)))
    }

    const cleanup = () => {
      isResizingConsole = false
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
    if (rightPaneEl) {
      const h = rightPaneEl.getBoundingClientRect().height
      consoleHeightPx = Math.round(Math.min(390, Math.max(280, h * 0.40)))
    } else {
      consoleHeightPx = 325
    }
  }

  function toggleHint(idx) {
    revealedHints = { ...revealedHints, [idx]: !revealedHints[idx] }
  }
</script>

<div
  class="h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden {isResizingConsole
    ? 'select-none cursor-row-resize'
    : ''}"
>
  <!-- Header Bar Latihan Coding (selaras dengan Latihan Soal: Katalog -> Judul -> Tag tanpa border) -->
  <header
    class="shrink-0 px-6 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]"
  >
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-0 flex-1">
        <button
          type="button"
          onclick={onBack}
          class="inline-flex items-center gap-1.5 text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>Katalog</span>
        </button>

        <div class="mt-1.5 flex items-center gap-2 min-w-0">
          {#if statusMeta.key === 'solved'}
            <span title="Selesai" class="inline-flex shrink-0">
              <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
            </span>
          {/if}
          <h1 class="text-base font-semibold text-[var(--text-primary)] truncate">
            {item?.meta?.title || 'Latihan Coding'}
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2 mt-1.5">
          {#if item?.meta?.field}
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
              style={stripBorderCss(fieldStyle)}
            >
              {item.meta.field}
            </span>
          {/if}

          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
            style={stripBorderCss(difficultyMeta.badgeStyle)}
            title={`${difficultyMeta.label} (Level ${difficultyMeta.level})`}
          >
            <span class="font-sans font-semibold">Level {difficultyMeta.level}</span>
            <span class="opacity-85">· {difficultyMeta.shortLabel}</span>
          </span>

          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
            style={stripBorderCss(codingModeMeta.badgeStyle)}
            title={codingModeMeta.description}
          >
            {#if isDebugging}
              <Bug class="w-3 h-3" />
            {:else}
              <Code2 class="w-3 h-3" />
            {/if}
            <span>{codingModeMeta.label}</span>
          </span>

          {#if languageModeMeta.isFree}
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
              style={stripBorderCss(languageModeMeta.badgeStyle)}
              title={languageModeMeta.description}
            >
              <Globe class="w-3 h-3" />
              <span>Bahasa Bebas</span>
            </span>
          {/if}

          {#if statusMeta.key !== 'solved'}
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium {statusMeta.badgeClass}"
            >
              {statusMeta.label}
            </span>
          {/if}
        </div>
      </div>

      <!-- Tombol Aksi Utama (Kanan) -->
      <div class="flex items-center gap-2 shrink-0 pb-0.5">
        <button
          type="button"
          onclick={handleResetStarterCode}
          disabled={isRunning || isSubmitting || isBugGateActive}
          title={isBugGateActive
            ? 'Editor terkunci hingga identifikasi bug selesai'
            : isDebugging
              ? 'Kembalikan kode ke versi bermasalah awal'
              : 'Kembalikan kode ke kerangka awal'}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onclick={handleRunVisibleTests}
          disabled={isRunning || isSubmitting}
          title="Jalankan test case contoh (Ctrl+Enter)"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/14 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/22 transition-colors disabled:opacity-45"
        >
          {#if isRunning}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Menjalankan...</span>
          {:else}
            <Play class="w-3.5 h-3.5" />
            <span>Jalankan</span>
          {/if}
        </button>

        <button
          type="button"
          onclick={handleSubmitSolution}
          disabled={isRunning || isSubmitting}
          title={isBugGateActive
            ? 'Selesaikan Tahap 1 (Identifikasi Masalah) terlebih dahulu'
            : 'Uji seluruh kasus uji dan dapatkan review kode AI'}
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-45
            {isBugGateActive
              ? 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              : 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110'}"
        >
          {#if isSubmitting}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Mengevaluasi...</span>
          {:else if isBugGateActive}
            <Lock class="w-3.5 h-3.5" />
            <span>Identifikasi Dulu</span>
          {:else}
            <Send class="w-3.5 h-3.5" />
            <span>Kirim &amp; Review AI</span>
          {/if}
        </button>
      </div>
    </div>
  </header>

  <!-- Area Split Pane (Kiri: Deskripsi / Identifikasi Bug / Petunjuk / Review | Kanan: Editor + Konsol Resizable) -->
  <div
    bind:this={splitContainerEl}
    class="flex-1 min-h-0 flex overflow-hidden {isResizingSplit ? 'select-none cursor-col-resize' : ''}"
  >
    <!-- Panel Kiri -->
    <section
      class="h-full flex flex-col border-r border-[var(--border-color)] bg-[var(--bg-primary)] min-w-[260px]"
      style={`width: ${leftWidthPct}%;`}
    >
      <!-- Tabs Panel Kiri -->
      <div
        class="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60"
      >
        <div class="flex items-center gap-1">
          <button
            type="button"
            onclick={() => (leftTab = 'description')}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
              {leftTab === 'description'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <FileText class="w-3.5 h-3.5" />
            <span>Deskripsi</span>
          </button>

          <button
            type="button"
            onclick={() => (leftTab = 'hints')}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
              {leftTab === 'hints'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <Lightbulb class="w-3.5 h-3.5" />
            <span>Petunjuk</span>
            {#if hints.length > 0}
              <span class="text-[10px] font-sans px-1.5 rounded bg-[var(--bg-primary)] text-[var(--text-muted)]">
                {hints.length}
              </span>
            {/if}
          </button>

          <button
            type="button"
            onclick={() => (leftTab = 'review')}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
              {leftTab === 'review'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <Sparkles class="w-3.5 h-3.5" />
            <span>Review AI</span>
            {#if activeReview}
              <span
                class={`w-2 h-2 rounded-full ${
                  activeReview.verdict === 'accepted' ? 'bg-[var(--accent-green)]' : 'bg-[var(--accent-yellow)]'
                }`}
              ></span>
            {:else if lastAiError}
              <span class="w-2 h-2 rounded-full bg-[var(--accent-red)]"></span>
            {/if}
          </button>
        </div>

        <!-- Indikator 2 Tahap khusus Mode Debugging -->
        {#if isDebugging && bugIdentification?.enabled}
          <button
            type="button"
            onclick={scrollToBugIdentification}
            class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors"
            style={isBugGateActive
              ? 'background-color: color-mix(in srgb, var(--accent-yellow) 12%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 34%, transparent);'
              : 'background-color: color-mix(in srgb, var(--accent-green) 12%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);'}
          >
            {#if isBugGateActive}
              <Lock class="w-3 h-3" />
              <span>Tahap 1/2: Identifikasi</span>
            {:else}
              <Unlock class="w-3 h-3" />
              <span>Tahap 2/2: Perbaikan</span>
            {/if}
          </button>
        {/if}
      </div>

      <!-- Konten Panel Kiri -->
      <div use:mermaidAction use:embedAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile }} use:footnoteAction use:workspaceLinkAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile, onNotify }} class="flex-1 overflow-y-auto p-5 space-y-5">
        {#if leftTab === 'description'}
          <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
            {@html renderPracticeMarkdown(item?.descriptionMarkdown || '')}
          </div>

          <!-- Kartu Tahap 1: Identifikasi Masalah (khusus Mode Debugging) -->
          {#if isDebugging && bugIdentification?.enabled}
            {@const isBugCorrect = bugIdentification.status === 'correct' || bugIdentification.unlocked}
            {@const isBugIncorrect = bugIdentification.status === 'incorrect' && !bugIdentification.unlocked}
            <div
              bind:this={bugCardEl}
              class="rounded-xl border p-4 space-y-3.5 transition-colors"
              style={isBugCorrect
                ? 'background-color: color-mix(in srgb, var(--accent-green) 7%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-green) 36%, transparent);'
                : 'background-color: color-mix(in srgb, var(--accent-yellow) 6%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-yellow) 36%, transparent);'}
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span
                    class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border"
                    style={isBugCorrect
                      ? 'background-color: color-mix(in srgb, var(--accent-green) 16%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 36%, transparent);'
                      : 'background-color: color-mix(in srgb, var(--accent-yellow) 16%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 36%, transparent);'}
                  >
                    {#if isBugCorrect}
                      <Unlock class="w-3.5 h-3.5" />
                    {:else}
                      <Bug class="w-3.5 h-3.5" />
                    {/if}
                  </span>
                  <div>
                    <div class="text-xs font-semibold text-[var(--text-primary)]">
                      Tahap 1 · Identifikasi Masalah
                    </div>
                    <div class="text-[11px] text-[var(--text-muted)]">
                      {isBugCorrect
                        ? 'Akar masalah terverifikasi — editor kode kini terbuka untuk Tahap 2.'
                        : 'Identifikasi penyebab bug pada kode di sebelah kanan untuk membuka editor.'}
                    </div>
                  </div>
                </div>

                {#if isBugCorrect}
                  <span
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border shrink-0"
                    style="background-color: color-mix(in srgb, var(--accent-green) 14%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 34%, transparent);"
                  >
                    <Check class="w-3 h-3" />
                    <span>Terbuka</span>
                  </span>
                {:else}
                  <span
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border shrink-0"
                    style="background-color: color-mix(in srgb, var(--accent-yellow) 14%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 34%, transparent);"
                  >
                    <Lock class="w-3 h-3" />
                    <span>Wajib</span>
                  </span>
                {/if}
              </div>

              <div class="note-wysiwyg-prose text-[13px] leading-relaxed text-[var(--text-primary)]">
                {@html renderPracticeMarkdown(bugIdentification.prompt || '')}
              </div>

              {#if bugIdentification.hint && !isBugCorrect}
                <div class="text-[11.5px] text-[var(--text-muted)] flex items-start gap-1.5">
                  <Lightbulb class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                  <span>{bugIdentification.hint}</span>
                </div>
              {/if}

              <!-- Input Identifikasi Bug sesuai tipe -->
              {#if bugIdentification.type === 'multiple_choice' && bugOptionEntries.length > 0}
                <div class="space-y-2">
                  {#each bugOptionEntries as [optKey, optText] (optKey)}
                    {@const isSelected = bugSelectedOption === optKey}
                    {@const isSubmittedIncorrectOption = isBugIncorrect && bugIdentification.selected === optKey}
                    <button
                      type="button"
                      disabled={isBugCorrect || isEvaluatingBug}
                      onclick={() => {
                        bugSelectedOption = optKey
                        bugEvalError = null
                      }}
                      class="w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-lg border text-xs transition-colors disabled:cursor-default
                        {isSelected && isBugCorrect
                          ? 'border-[var(--accent-green)] bg-[var(--accent-green)]/12 text-[var(--text-primary)]'
                          : isSelected && isSubmittedIncorrectOption
                            ? 'border-[var(--accent-red)] bg-[var(--accent-red)]/12 text-[var(--text-primary)]'
                            : isSelected
                              ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/12 text-[var(--text-primary)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-primary)]/75 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                    >
                      <span
                        class="w-5 h-5 rounded-md flex items-center justify-center font-sans text-[11px] font-semibold shrink-0 border
                          {isSelected && isBugCorrect
                            ? 'bg-[var(--accent-green)] text-[var(--on-accent)] border-[var(--accent-green)]'
                            : isSelected && isSubmittedIncorrectOption
                              ? 'bg-[var(--accent-red)] text-[var(--on-accent)] border-[var(--accent-red)]'
                              : isSelected
                                ? 'bg-[var(--accent-blue)] text-[var(--on-accent)] border-[var(--accent-blue)]'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)]'}"
                      >
                        {optKey}
                      </span>
                      <div class="flex-1 min-w-0 leading-relaxed note-wysiwyg-prose text-[12.5px]">
                        {@html renderInlineMarkdown(optText)}
                      </div>
                    </button>
                  {/each}
                </div>
              {:else if bugIdentification.type === 'short_text'}
                <input
                  type="text"
                  bind:value={bugAnswerText}
                  disabled={isBugCorrect || isEvaluatingBug}
                  placeholder="Tuliskan letak & penyebab bug secara ringkas..."
                  onkeydown={(e) => {
                    if (e.key === 'Enter' && !isBugCorrect) handleEvaluateBugIdentification()
                  }}
                  class="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-75"
                />
              {:else}
                <!-- markdown_text -->
                <div class="space-y-2">
                  {#if !isBugCorrect}
                    <div class="flex items-center justify-end">
                      <div class="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onclick={() => (bugPreviewMode = 'write')}
                          class="px-2 py-0.5 rounded transition-colors {bugPreviewMode === 'write'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                        >
                          Tulis
                        </button>
                        <button
                          type="button"
                          onclick={() => (bugPreviewMode = 'preview')}
                          class="px-2 py-0.5 rounded transition-colors {bugPreviewMode === 'preview'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                        >
                          Pratinjau
                        </button>
                      </div>
                    </div>
                  {/if}

                  {#if isBugCorrect || bugPreviewMode === 'preview'}
                    <div class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)]/80 p-3 min-h-[72px] note-wysiwyg-prose text-[12.5px] text-[var(--text-primary)]">
                      {#if String(bugAnswerText || bugIdentification.studentAnswer || '').trim()}
                        {@html renderPracticeMarkdown(bugAnswerText || bugIdentification.studentAnswer || '')}
                      {:else}
                        <span class="text-[var(--text-muted)] italic">Belum ada jawaban untuk dipratinjau.</span>
                      {/if}
                    </div>
                  {:else}
                    <textarea
                      bind:value={bugAnswerText}
                      rows="4"
                      disabled={isEvaluatingBug}
                      placeholder="Jelaskan baris/bagian kode mana yang bermasalah dan mengapa menyebabkan hasil salah (mendukung Markdown & $LaTeX$)..."
                      class="w-full resize-y px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    ></textarea>
                  {/if}
                </div>
              {/if}

              <!-- Error AI Transparan -->
              {#if bugEvalError}
                <div
                  class="rounded-lg border p-3 flex items-start gap-2.5 text-xs"
                  style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);"
                >
                  <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
                  <div class="flex-1 min-w-0 space-y-1.5">
                    <div class="font-semibold text-[var(--accent-red)]">Evaluasi AI Gagal</div>
                    <p class="text-[var(--text-primary)] leading-relaxed">{bugEvalError.message}</p>
                    {#if bugEvalError.needsSettings}
                      <button
                        type="button"
                        onclick={() => onOpenSettings('external-agents')}
                        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Settings class="w-3.5 h-3.5" />
                        <span>Buka Setelan AI</span>
                      </button>
                    {/if}
                  </div>
                </div>
              {/if}

              <!-- Umpan Balik Evaluasi Identifikasi -->
              {#if bugIdentification.explanation}
                <div
                  class="rounded-lg border p-3 space-y-1.5 text-xs"
                  style={isBugCorrect
                    ? 'background-color: color-mix(in srgb, var(--accent-green) 10%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);'
                    : 'background-color: color-mix(in srgb, var(--accent-red) 9%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 32%, transparent);'}
                >
                  <div
                    class="flex items-center gap-1.5 font-semibold"
                    style={`color: ${isBugCorrect ? 'var(--accent-green)' : 'var(--accent-red)'};`}
                  >
                    {#if isBugCorrect}
                      <CheckCircle2 class="w-3.5 h-3.5" />
                      <span>Identifikasi Tepat — Editor Terbuka</span>
                    {:else}
                      <XCircle class="w-3.5 h-3.5" />
                      <span>Belum Tepat — Telaah Ulang &amp; Coba Lagi</span>
                    {/if}
                  </div>
                  <div class="note-wysiwyg-prose text-[12.5px] leading-relaxed text-[var(--text-primary)]">
                    {@html renderPracticeMarkdown(bugIdentification.explanation)}
                  </div>
                </div>
              {/if}

              <!-- Tombol Kirim Identifikasi -->
              {#if !isBugCorrect}
                <div class="flex items-center justify-end pt-0.5">
                  <button
                    type="button"
                    onclick={handleEvaluateBugIdentification}
                    disabled={isEvaluatingBug}
                    class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-yellow)] text-[var(--on-accent)] hover:brightness-110 transition-all disabled:opacity-45"
                  >
                    {#if isEvaluatingBug}
                      <Loader2 class="w-3.5 h-3.5 animate-spin" />
                      <span>Memeriksa Analisis...</span>
                    {:else}
                      <Unlock class="w-3.5 h-3.5" />
                      <span>{isBugIncorrect ? 'Kirim Ulang Identifikasi' : 'Verifikasi & Buka Editor'}</span>
                    {/if}
                  </button>
                </div>
              {/if}
            </div>
          {/if}

          {#if visibleTestCases.length > 0}
            <div class="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Contoh Uji (Stdin / Stdout)
                </h2>
                {#if hiddenCount > 0}
                  <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <Lock class="w-3 h-3" />
                    +{hiddenCount} kasus tersembunyi saat Kirim
                  </span>
                {/if}
              </div>

              {#each visibleTestCases as tc, idx (tc.id || idx)}
                <div
                  class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-3.5 space-y-2.5"
                >
                  <div class="text-xs font-medium text-[var(--text-primary)]">
                    Contoh {idx + 1}{tc.description ? ` — ${tc.description}` : ''}
                  </div>
                  <div class="grid grid-cols-1 gap-2">
                    <div>
                      <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        Input
                      </div>
                      <pre
                        class="text-xs font-mono p-2.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-primary)] overflow-x-auto whitespace-pre-wrap"
                      >{tc.input || '(kosong)'}</pre>
                    </div>
                    <div>
                      <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                        Output yang Diharapkan
                      </div>
                      <pre
                        class="text-xs font-mono p-2.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--accent-green)] overflow-x-auto whitespace-pre-wrap"
                      >{tc.expectedOutput || '(kosong)'}</pre>
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        {:else if leftTab === 'hints'}
          {#if hints.length === 0}
            <div class="py-10 text-center space-y-2">
              <Lightbulb class="w-7 h-7 mx-auto text-[var(--text-muted)]/60" />
              <p class="text-xs text-[var(--text-secondary)]">
                Belum ada petunjuk tambahan untuk tantangan ini.
              </p>
            </div>
          {:else}
            <div class="space-y-3">
              <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
                Buka petunjuk satu per satu apabila kamu membutuhkan arahan pendekatan tanpa membocorkan solusi penuh.
              </p>
              {#each hints as hintText, idx (idx)}
                {@const isOpen = Boolean(revealedHints[idx])}
                <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 overflow-hidden">
                  <button
                    type="button"
                    onclick={() => toggleHint(idx)}
                    class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <span class="inline-flex items-center gap-2">
                      <Lightbulb class="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
                      <span>Petunjuk {idx + 1}</span>
                    </span>
                    <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      {#if isOpen}
                        <EyeOff class="w-3.5 h-3.5" />
                        Sembunyikan
                      {:else}
                        <Eye class="w-3.5 h-3.5" />
                        Tampilkan
                      {/if}
                    </span>
                  </button>
                  {#if isOpen}
                    <div
                      class="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] note-wysiwyg-prose text-[13px] text-[var(--text-primary)]"
                    >
                      {@html renderPracticeMarkdown(hintText)}
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        {:else if leftTab === 'review'}
          {#if lastAiError}
            <div
              class="rounded-lg border p-4 flex items-start gap-3"
              style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);"
            >
              <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
              <div class="flex-1 min-w-0 space-y-2">
                <div class="text-xs font-semibold text-[var(--accent-red)]">
                  Review Kode AI Tidak Tersedia
                </div>
                <p class="text-xs text-[var(--text-primary)] leading-relaxed">
                  {lastAiError.message || 'Gagal menghubungi layanan AI untuk meninjau kode.'}
                </p>
                {#if lastAiError.needsSettings}
                  <button
                    type="button"
                    onclick={() => onOpenSettings('external-agents')}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Settings class="w-3.5 h-3.5" />
                    <span>Buka Setelan AI</span>
                  </button>
                {/if}
              </div>
            </div>
          {/if}

          {#if activeReview}
            {@const isAccepted = activeReview.verdict === 'accepted'}
            <div class="space-y-4">
              <div
                class="rounded-xl border p-4 space-y-2"
                style={`background-color: color-mix(in srgb, ${
                  isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'
                } 11%, var(--bg-secondary)); border-color: color-mix(in srgb, ${
                  isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'
                } 34%, transparent);`}
              >
                <div
                  class="flex items-center gap-2 text-xs font-semibold"
                  style={`color: ${isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'};`}
                >
                  {#if isAccepted}
                    <CheckCircle2 class="w-4 h-4" />
                    <span>Solusi Diterima &amp; Solid</span>
                  {:else}
                    <AlertTriangle class="w-4 h-4" />
                    <span>Perlu Penyempurnaan</span>
                  {/if}
                </div>
                <p class="text-[13px] text-[var(--text-primary)] leading-relaxed">
                  {activeReview.summary}
                </p>

                <div class="flex flex-wrap items-center gap-2 pt-1">
                  <span
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                  >
                    <Clock class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                    Waktu: {activeReview.timeComplexity || '-'}
                  </span>
                  <span
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                  >
                    <Cpu class="w-3.5 h-3.5 text-[var(--accent-purple)]" />
                    Ruang: {activeReview.spaceComplexity || '-'}
                  </span>
                </div>
              </div>

              {#if activeReview.strengths?.length > 0}
                <div class="space-y-1.5">
                  <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--accent-green)]">
                    Kelebihan Implementasi
                  </h3>
                  <ul class="space-y-1.5">
                    {#each activeReview.strengths as point, idx (idx)}
                      <li
                        class="text-[13px] text-[var(--text-primary)] flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-3 py-2"
                      >
                        <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                        <span>{point}</span>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/if}

              {#if activeReview.improvements?.length > 0}
                <div class="space-y-1.5">
                  <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--accent-yellow)]">
                    Saran Perbaikan &amp; Edge Case
                  </h3>
                  <ul class="space-y-1.5">
                    {#each activeReview.improvements as point, idx (idx)}
                      <li
                        class="text-[13px] text-[var(--text-primary)] flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-3 py-2"
                      >
                        <AlertTriangle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                        <span>{point}</span>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/if}

              {#if activeReview.guidance}
                <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Analisis &amp; Panduan Teknis
                  </h3>
                  <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                    {@html renderPracticeMarkdown(activeReview.guidance)}
                  </div>
                </div>
              {/if}
            </div>
          {:else if !lastAiError}
            <div class="py-12 text-center space-y-2.5">
              <Sparkles class="w-7 h-7 mx-auto text-[var(--accent-purple)]/70" />
              <div class="text-xs font-medium text-[var(--text-primary)]">
                Belum Ada Review Kode
              </div>
              <p class="text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                Klik <span class="text-[var(--text-primary)] font-medium">Kirim &amp; Review AI</span> untuk menguji semua kasus (termasuk kasus tersembunyi) serta mendapatkan analisis kompleksitas &amp; kualitas kode.
              </p>
            </div>
          {/if}
        {/if}
      </div>
    </section>

    <!-- Resize Sash Horizontal (Kiri / Kanan) -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      role="separator"
      aria-orientation="vertical"
      tabindex="-1"
      onmousedown={startSplitResize}
      class="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/50 transition-colors"
    ></div>

    <!-- Panel Kanan: Code Editor + Resizable Konsol Test Case -->
    <section
      bind:this={rightPaneEl}
      class="flex-1 min-w-[320px] h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden"
    >
      <!-- Editor Toolbar -->
      <div
        class="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60"
      >
        <div class="flex items-center gap-2.5 text-xs min-w-0">
          {#if canSwitchLanguage}
            <div class="inline-flex items-center gap-1.5">
              <Globe class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
              <select
                value={language}
                disabled={isSwitchingLanguage || isRunning || isSubmitting}
                onchange={(e) => handleSwitchLanguage(e.currentTarget.value)}
                title={languageMode === 'free'
                  ? 'Bahasa bebas — pilih bahasa pemrograman apa pun'
                  : `Pilih bahasa yang diizinkan (${selectableLanguages.join(', ')})`}
                class="px-2 py-0.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-sans font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] cursor-pointer disabled:opacity-50"
              >
                {#each selectableLanguages as langOpt (langOpt)}
                  <option value={langOpt}>
                    {langOpt}{savedLanguages.includes(langOpt) && langOpt !== language ? ' •' : ''}
                  </option>
                {/each}
              </select>
              {#if isSwitchingLanguage}
                <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)]" />
              {/if}
            </div>
            <span class="text-[var(--text-muted)] font-sans text-[11px] truncate hidden sm:inline">
              {solutionFileName}
            </span>
          {:else}
            <div class="inline-flex items-center gap-1.5 font-sans text-[var(--text-primary)] min-w-0">
              <Code2 class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
              <span class="truncate">{solutionFileName}</span>
            </div>
            <span
              class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)] shrink-0"
            >
              <ProgrammingLanguageIcon {language} sizeClass="w-3.5 h-3.5" />
              <span>{language}</span>
            </span>
          {/if}
        </div>

        <div class="flex items-center gap-2.5 text-[11px] text-[var(--text-muted)] shrink-0">
          <button
            type="button"
            onclick={handleFormatCode}
            disabled={isBugGateActive || isFormatting || isRunning || isSubmitting}
            title="Rapikan format kode (Shift+Alt+F)"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
          >
            {#if isFormatting}
              <Loader2 class="w-3 h-3 animate-spin" />
              <span>Merapikan...</span>
            {:else}
              <WandSparkles class="w-3 h-3 text-[var(--accent-purple)]" />
              <span>Rapikan</span>
            {/if}
          </button>

          <span class="hidden xl:inline">Shift+Alt+F: Rapikan · Ctrl+Enter: Jalankan</span>
          {#if isBugGateActive}
            <span class="inline-flex items-center gap-1 text-[var(--accent-yellow)]">
              <Lock class="w-3 h-3" />
              <span>Mode Baca</span>
            </span>
          {:else if saveState !== 'saved'}
            <span
              class={saveState === 'saving'
                ? 'text-[var(--accent-blue)]'
                : 'text-[var(--accent-yellow)]'}
            >
              {saveState === 'saving' ? 'Menyimpan...' : 'Belum disimpan'}
            </span>
          {/if}
        </div>
      </div>

      <!-- Strip Status Tahap 1 Debugging di atas Editor (non-intrusif, kode tetap mudah dibaca) -->
      {#if isBugGateActive}
        <div
          class="shrink-0 px-3.5 py-2 border-b flex items-center justify-between gap-3 text-xs"
          style="background-color: color-mix(in srgb, var(--accent-yellow) 10%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-yellow) 28%, transparent);"
        >
          <div class="flex items-center gap-2 min-w-0 text-[var(--text-primary)]">
            <Lock class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
            <span class="truncate">
              <strong class="font-medium text-[var(--accent-yellow)]">Tahap 1:</strong>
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

      <!-- Area Code Editor (Monaco Editor) -->
      <div class="flex-1 min-h-[140px] overflow-hidden bg-[var(--bg-primary)] relative">
        <MonacoEditor
          value={code}
          {language}
          {editorSettings}
          placeholder={`// Tulis solusi ${language} kamu di sini...`}
          readOnly={isBugGateActive || isRunning || isSubmitting || isSwitchingLanguage}
          onChange={handleCodeChange}
          onRunShortcut={handleRunVisibleTests}
          onSaveShortcut={handleSaveDraftNow}
          onFormatShortcut={handleFormatCode}
        />
      </div>

      <!-- Resize Sash Vertikal (Editor / Panel Test Case & Output) -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Ubah tinggi panel test case dan output"
        tabindex="-1"
        onmousedown={startConsoleResize}
        ondblclick={resetConsoleHeight}
        title="Seret ke atas/bawah untuk mengubah tinggi panel output (klik ganda untuk reset)"
        class="group relative h-2 shrink-0 cursor-row-resize bg-[var(--bg-secondary)] border-t border-[var(--border-color)] flex items-center justify-center select-none hover:border-[var(--accent-blue)]/60 transition-colors"
      >
        <div
          class="w-10 h-0.5 rounded-full transition-colors
            {isResizingConsole
              ? 'bg-[var(--accent-blue)]'
              : 'bg-[var(--text-muted)]/35 group-hover:bg-[var(--accent-blue)]/80'}"
        ></div>
      </div>

      <!-- Drawer Konsol & Test Case (Resizable & Posisi Lebih Nyaman) -->
      <div
        class="shrink-0 bg-[var(--bg-secondary)] flex flex-col {isResizingConsole ? '' : 'transition-[height] duration-150'}"
        style={consoleExpanded ? `height: ${consoleHeightPx}px;` : 'height: 38px;'}
      >
        <!-- Header Tabs Konsol -->
        <div
          class="shrink-0 h-[38px] px-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]"
        >
          <div class="flex items-center gap-1">
            <button
              type="button"
              onclick={() => {
                consoleTab = 'tests'
                consoleExpanded = true
              }}
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
                {consoleTab === 'tests' && consoleExpanded
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Test Case</span>
              {#if activeRunResult?.ok && activeRunResult.totalCount > 0}
                <span
                  class="text-[10px] font-sans px-1.5 py-0.2 rounded-full"
                  style={activeRunResult.allPassed
                    ? 'background-color: color-mix(in srgb, var(--accent-green) 16%, transparent); color: var(--accent-green);'
                    : 'background-color: color-mix(in srgb, var(--accent-red) 16%, transparent); color: var(--accent-red);'}
                >
                  {activeRunResult.passedCount}/{activeRunResult.totalCount}
                </span>
              {/if}
            </button>

            <button
              type="button"
              onclick={() => {
                consoleTab = 'custom'
                consoleExpanded = true
              }}
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
                {consoleTab === 'custom' && consoleExpanded
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
            >
              <Terminal class="w-3.5 h-3.5" />
              <span>Input Kustom</span>
            </button>

            <button
              type="button"
              onclick={() => {
                consoleTab = 'raw'
                consoleExpanded = true
              }}
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors
                {consoleTab === 'raw' && consoleExpanded
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
            >
              <AlertTriangle class="w-3.5 h-3.5" />
              <span>Output Mentah</span>
              {#if activeRunResult && !activeRunResult.ok}
                <span class="w-2 h-2 rounded-full bg-[var(--accent-red)]"></span>
              {/if}
            </button>
          </div>

          <button
            type="button"
            onclick={() => (consoleExpanded = !consoleExpanded)}
            title={consoleExpanded ? 'Ciutkan konsol' : 'Perluas konsol'}
            class="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            {#if consoleExpanded}
              <ChevronDown class="w-4 h-4" />
            {:else}
              <ChevronUp class="w-4 h-4" />
            {/if}
          </button>
        </div>

        <!-- Isi Konsol -->
        {#if consoleExpanded}
          <div class="flex-1 overflow-y-auto p-3.5 bg-[var(--bg-primary)]/70">
            {#if consoleTab === 'tests'}
              {#if !activeRunResult}
                <div class="h-full flex flex-col items-center justify-center text-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Terminal class="w-5 h-5 opacity-60" />
                  <p>
                    Klik <span class="text-[var(--text-primary)] font-medium">Jalankan</span> untuk menguji kode terhadap contoh test case lokal.
                  </p>
                </div>
              {:else if !activeRunResult.ok}
                <div
                  class="rounded-lg border p-3 text-xs space-y-1.5"
                  style="background-color: color-mix(in srgb, var(--accent-red) 10%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 32%, transparent);"
                >
                  <div class="font-semibold text-[var(--accent-red)]">
                    {activeRunResult.compileError
                      ? 'Galat Kompilasi'
                      : activeRunResult.runtimeMissing
                        ? 'Runtime Tidak Ditemukan'
                        : 'Eksekusi Gagal'}
                  </div>
                  <pre class="font-mono text-[11.5px] whitespace-pre-wrap text-[var(--text-primary)]">{activeRunResult.error}</pre>
                  {#if activeRunResult.runtimeMissing}
                    <div class="pt-1">
                      <button
                        type="button"
                        onclick={() => onOpenSettings('cli-tools')}
                        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <Settings class="w-3.5 h-3.5" />
                        <span>Konfigurasi Bahasa & CLI</span>
                      </button>
                    </div>
                  {/if}
                </div>
              {:else}
                {@const results = activeRunResult.results || []}
                {@const activeCase = results[selectedCaseIdx] || results[0]}

                <div class="space-y-3">
                  <!-- Bar Kasus Uji -->
                  <div class="flex flex-wrap items-center gap-1.5">
                    {#each results as resCase, idx (resCase.id || idx)}
                      <button
                        type="button"
                        onclick={() => (selectedCaseIdx = idx)}
                        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors
                          {selectedCaseIdx === idx
                            ? 'bg-[var(--bg-surface)] border-[var(--accent-blue)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                      >
                        {#if resCase.passed}
                          <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)]" />
                        {:else}
                          <XCircle class="w-3.5 h-3.5 text-[var(--accent-red)]" />
                        {/if}
                        {#if resCase.isHidden}
                          <Lock class="w-3 h-3 opacity-70" />
                          <span>Kasus #{idx + 1}</span>
                        {:else}
                          <span>Kasus {idx + 1}</span>
                        {/if}
                      </button>
                    {/each}
                  </div>

                  {#if activeCase}
                    <div class="space-y-2.5 text-xs">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span
                            class={`font-semibold ${
                              activeCase.passed ? 'text-[var(--accent-green)]' : 'text-[var(--accent-red)]'
                            }`}
                          >
                            {activeCase.passed
                              ? 'Lulus'
                              : activeCase.timedOut
                                ? 'Batas Waktu Terlampaui (TLE)'
                                : activeCase.exitCode !== 0
                                  ? `Runtime Error (Exit ${activeCase.exitCode})`
                                  : 'Output Tidak Sesuai'}
                          </span>
                          {#if activeCase.description && !activeCase.isHidden}
                            <span class="text-[var(--text-muted)]">· {activeCase.description}</span>
                          {/if}
                        </div>
                        <span class="font-sans text-[11px] text-[var(--text-muted)]">
                          {activeCase.durationMs ?? 0} ms
                        </span>
                      </div>

                      {#if activeCase.isHidden}
                        <div class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 p-3 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                          <Lock class="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                          <span>
                            Ini adalah kasus uji tersembunyi untuk memvalidasi ketangguhan solusi terhadap edge case.
                            {activeCase.passed ? 'Solusimu berhasil melewati kasus ini.' : 'Periksa kembali edge case atau batas input pada kode kamu.'}
                          </span>
                        </div>
                        {#if activeCase.stderr}
                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-red)] mb-1">
                              Stderr
                            </div>
                            <pre class="font-mono text-[11.5px] p-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--accent-red)]/30 text-[var(--accent-red)] whitespace-pre-wrap overflow-x-auto">{activeCase.stderr}</pre>
                          </div>
                        {/if}
                      {:else}
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-2">
                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              Input
                            </div>
                            <pre class="font-mono text-[11.5px] p-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)] whitespace-pre-wrap overflow-x-auto">{activeCase.input || '(kosong)'}</pre>
                          </div>
                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              Diharapkan
                            </div>
                            <pre class="font-mono text-[11.5px] p-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--accent-green)] whitespace-pre-wrap overflow-x-auto">{activeCase.expectedOutput || '(kosong)'}</pre>
                          </div>
                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                              Output Aktual
                            </div>
                            <pre
                              class="font-mono text-[11.5px] p-2 rounded-md bg-[var(--bg-secondary)] border whitespace-pre-wrap overflow-x-auto {activeCase.passed
                                ? 'border-[var(--accent-green)]/30 text-[var(--text-primary)]'
                                : 'border-[var(--accent-red)]/35 text-[var(--accent-red)]'}"
                            >{activeCase.actualOutput || '(kosong)'}</pre>
                          </div>
                        </div>

                        {#if activeCase.stderr}
                          <div>
                            <div class="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-red)] mb-1">
                              Stderr
                            </div>
                            <pre class="font-mono text-[11.5px] p-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--accent-red)]/30 text-[var(--accent-red)] whitespace-pre-wrap overflow-x-auto">{activeCase.stderr}</pre>
                          </div>
                        {/if}
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            {:else if consoleTab === 'custom'}
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3 h-full">
                <div class="flex flex-col gap-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Stdin Kustom
                    </span>
                    <button
                      type="button"
                      onclick={handleRunCustomInput}
                      disabled={isRunning || isSubmitting}
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110 disabled:opacity-45"
                    >
                      <Play class="w-3 h-3" />
                      <span>Jalankan</span>
                    </button>
                  </div>
                  <textarea
                    bind:value={customInput}
                    rows="5"
                    placeholder="Masukkan input stdin bebas di sini..."
                    class="flex-1 w-full resize-none rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-2.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                  ></textarea>
                </div>

                <div class="flex flex-col gap-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Hasil Eksekusi
                    </span>
                    {#if customRunResult?.ok}
                      <span class="text-[11px] font-sans text-[var(--text-muted)]">
                        Exit {customRunResult.exitCode} · {customRunResult.durationMs} ms
                      </span>
                    {/if}
                  </div>
                  <div class="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5 font-mono text-xs overflow-auto space-y-2">
                    {#if !customRunResult}
                      <span class="text-[var(--text-muted)]">Belum dijalankan.</span>
                    {:else if !customRunResult.ok}
                      <pre class="text-[var(--accent-red)] whitespace-pre-wrap">{customRunResult.error}</pre>
                    {:else}
                      {#if customRunResult.timedOut}
                        <div class="text-[var(--accent-red)] font-semibold">Batas waktu eksekusi terlampaui.</div>
                      {/if}
                      <pre class="text-[var(--text-primary)] whitespace-pre-wrap">{customRunResult.stdout || '(stdout kosong)'}</pre>
                      {#if customRunResult.stderr}
                        <pre class="text-[var(--accent-red)] whitespace-pre-wrap pt-2 border-t border-[var(--border-subtle)]">{customRunResult.stderr}</pre>
                      {/if}
                    {/if}
                  </div>
                </div>
              </div>
            {:else}
              {#if activeRunResult && !activeRunResult.ok}
                <pre class="font-mono text-xs text-[var(--accent-red)] whitespace-pre-wrap">{activeRunResult.error}</pre>
              {:else if activeRunResult?.results?.some((r) => r.stderr)}
                <div class="space-y-2">
                  {#each activeRunResult.results.filter((r) => r.stderr) as errCase, i (i)}
                    <div>
                      <div class="text-[11px] font-sans text-[var(--text-muted)] mb-1">Kasus {i + 1} Stderr:</div>
                      <pre class="font-mono text-xs text-[var(--accent-red)] whitespace-pre-wrap p-2 rounded bg-[var(--bg-secondary)]">{errCase.stderr}</pre>
                    </div>
                  {/each}
                </div>
              {:else}
                <div class="text-xs text-[var(--text-muted)] py-6 text-center">
                  Tidak ada pesan galat kompilasi atau stderr dari eksekusi terakhir.
                </div>
              {/if}
            {/if}
          </div>
        {/if}
      </div>
    </section>
  </div>
</div>

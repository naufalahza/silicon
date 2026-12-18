<script>
  import { onMount } from 'svelte'
  import {
    Code2,
    FileText,
    Lightbulb,
    Sparkles,
    Loader2,
    Lock,
    Unlock,
    Globe,
    Eye,
    EyeOff
  } from 'lucide-svelte'
  import {
    CODING_LANGUAGES,
    getCodingModeMeta,
    getLanguageModeMeta,
    getDifficultyMeta,
    getFieldBadgeStyle,
    getStatusMeta,
    renderPracticeMarkdown
  } from './practiceUtils.js'
  import MonacoEditor from '../MonacoEditor.svelte'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'
  import CodingOutputConsole from './CodingOutputConsole.svelte'
  import CodingHeaderBar from './CodingHeaderBar.svelte'
  import CodingBugIdentificationCard from './CodingBugIdentificationCard.svelte'
  import CodingReviewPanel from './CodingReviewPanel.svelte'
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
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenNoteFile = null,
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let code = $state('')
  let loadedFileId = $state('')
  let loadedLangKey = $state('')
  let saveState = $state('saved')
  let leftTab = $state('description')
  let consoleExpanded = $state(true)
  let revealedHints = $state({})

  let isRunning = $state(false)
  let isSubmitting = $state(false)
  let isSwitchingLanguage = $state(false)
  let activeRunResult = $state(null)
  let activeReview = $state(null)
  let lastAiError = $state(null)
  let totalTokensUsed = $state(0)

  function recordUsageTokens(usage) {
    if (!usage) return
    const nextTokens =
      Number(usage.totalTokens) ||
      (Number(usage.inputTokens) || 0) + (Number(usage.outputTokens) || 0)
    if (nextTokens > 0) {
      totalTokensUsed += nextTokens
    }
  }

  let bugSelectedOption = $state(null)
  let bugAnswerText = $state('')
  let isEvaluatingBug = $state(false)
  let bugEvalError = $state(null)
  let bugCardEl = $state(null)

  let leftWidthPct = $state(44)
  let isResizingSplit = $state(false)
  let splitContainerEl = $state(null)

  let rightPaneEl = $state(null)
  let consoleHeightPx = $state(325)
  let isResizingConsole = $state(false)
  let hasUserResizedConsole = false

  let saveTimer = null
  let pendingDraft = null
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

  onMount(() => {
    if (rightPaneEl && !hasUserResizedConsole) {
      const h = rightPaneEl.getBoundingClientRect().height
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
      code = item?.studentCode ?? item?.spec?.starterCode ?? ''
      saveState = 'saved'
      isRunning = false
      isSubmitting = false
      isEvaluatingBug = false
      isSwitchingLanguage = false
      activeRunResult = item?.spec?.lastRun || null
      activeReview = item?.spec?.lastReview || null
      lastAiError = null
      revealedHints = {}
      leftTab = 'description'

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
        model: selectedExternalModel || selectedModel,
        thinkingLevel: selectedExternalThinking || selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== actionSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      recordUsageTokens(res?.usage)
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
      consoleHeightPx = Math.round(Math.min(390, Math.max(280, h * 0.4)))
    } else {
      consoleHeightPx = 325
    }
  }

  function handleWorkspaceKeydown(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'r') {
      if (isRunning || isSubmitting || isBugGateActive) return
      e.preventDefault()
      handleResetStarterCode()
    }
  }

  function toggleHint(idx) {
    revealedHints = { ...revealedHints, [idx]: !revealedHints[idx] }
  }
</script>

<div
  role="region"
  aria-label="Ruang Latihan Coding"
  onkeydown={handleWorkspaceKeydown}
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
    {codingModeMeta}
    {languageModeMeta}
    {isDebugging}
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
  />

  <div
    bind:this={splitContainerEl}
    class="flex-1 min-h-0 flex overflow-hidden {isResizingSplit ? 'select-none cursor-col-resize' : ''}"
  >
    <section
      class="h-full flex flex-col border-r border-[var(--border-color)] bg-[var(--bg-primary)] min-w-[260px]"
      style={`width: ${leftWidthPct}%;`}
    >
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

      <div
        use:mermaidAction
        use:embedAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile }}
        use:footnoteAction
        use:workspaceLinkAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile, onNotify }}
        class="flex-1 overflow-y-auto p-5 space-y-5"
      >
        {#if leftTab === 'description'}
          <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
            {@html renderPracticeMarkdown(item?.descriptionMarkdown || '')}
          </div>

          {#if isDebugging && bugIdentification?.enabled}
            <CodingBugIdentificationCard
              {bugIdentification}
              {bugOptionEntries}
              bind:bugSelectedOption
              bind:bugAnswerText
              {isEvaluatingBug}
              bind:bugEvalError
              bind:cardEl={bugCardEl}
              onEvaluate={handleEvaluateBugIdentification}
              {onOpenSettings}
            />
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
          <CodingReviewPanel {activeReview} {lastAiError} {onOpenSettings} />
        {/if}
      </div>
    </section>

    <button
      type="button"
      aria-label="Ubah lebar panel deskripsi dan editor"
      onmousedown={startSplitResize}
      class="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/50 transition-colors p-0 border-0"
    ></button>

    <section
      bind:this={rightPaneEl}
      class="flex-1 min-w-[320px] h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden"
    >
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
          <span class="hidden xl:inline">Ctrl+Enter: Jalankan</span>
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
        />
      </div>

      <button
        type="button"
        aria-label="Ubah tinggi panel output"
        onmousedown={startConsoleResize}
        ondblclick={resetConsoleHeight}
        title="Seret ke atas/bawah untuk mengubah tinggi panel output (klik ganda untuk reset)"
        class="group relative h-2 shrink-0 cursor-row-resize bg-[var(--bg-secondary)] border-0 border-t border-[var(--border-color)] flex items-center justify-center select-none hover:border-[var(--accent-blue)]/60 transition-colors p-0"
      >
        <div
          class="w-10 h-0.5 rounded-full transition-colors
            {isResizingConsole
              ? 'bg-[var(--accent-blue)]'
              : 'bg-[var(--text-muted)]/35 group-hover:bg-[var(--accent-blue)]/80'}"
        ></div>
      </button>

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
  </div>
</div>

<script>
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
    Eye,
    EyeOff
  } from 'lucide-svelte'
  import {
    getDifficultyMeta,
    getFieldBadgeStyle,
    getStatusMeta,
    renderPracticeMarkdown
  } from './practiceUtils.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import CodeMirrorEditor from '../CodeMirrorEditor.svelte'
  import { formatCodeSnippet } from '$lib/code/codeFormatter.js'

  let {
    item,
    workspacePath = null,
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let code = $state('')
  let loadedFileId = $state('')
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
  let activeRunResult = $state(null)
  let activeReview = $state(null)
  let lastAiError = $state(null)

  // Split pane resize state
  let leftWidthPct = $state(44)
  let isResizingSplit = $state(false)
  let splitContainerEl = $state(null)

  let saveTimer = null

  const spec = $derived(item?.spec || {})
  const language = $derived(item?.meta?.language || spec?.language || 'Python')
  const difficultyMeta = $derived(getDifficultyMeta(item?.meta?.difficulty || 2))
  const statusMeta = $derived(getStatusMeta(item?.meta?.status || 'unanswered'))
  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || 'Umum'))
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

  // Inisialisasi kode & state saat membuka file latihan coding baru
  $effect(() => {
    const id = item?.id || item?.path || ''
    if (id && id !== loadedFileId) {
      loadedFileId = id
      code = item?.studentCode ?? item?.spec?.starterCode ?? ''
      saveState = 'saved'
      activeRunResult = item?.spec?.lastRun || null
      activeReview = item?.spec?.lastReview || null
      lastAiError = null
      customRunResult = null
      revealedHints = {}
      selectedCaseIdx = 0
      const firstVisible = (item?.spec?.testCases || []).find((tc) => !tc.isHidden)
      customInput = firstVisible?.input ?? ''
    } else if (item?.spec?.lastRun && !activeRunResult) {
      activeRunResult = item.spec.lastRun
    }
  })

  function scheduleSaveDraft(nextCode) {
    saveState = 'dirty'
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(async () => {
      await persistDraft(nextCode)
    }, 850)
  }

  async function persistDraft(codeToSave = code) {
    if (!window.api?.practice?.saveCodingDraft || !item?.path) return
    saveState = 'saving'
    try {
      await window.api.practice.saveCodingDraft({
        workspacePath,
        filePath: item.path,
        code: codeToSave
      })
      saveState = 'saved'
    } catch {
      saveState = 'dirty'
    }
  }

  function handleCodeChange(nextCode) {
    code = nextCode
    scheduleSaveDraft(nextCode)
  }

  function handleSaveDraftNow() {
    if (saveTimer) clearTimeout(saveTimer)
    persistDraft(code)
  }

  async function handleFormatCode() {
    if (isFormatting || isRunning || isSubmitting) return
    if (!String(code || '').trim()) {
      onNotify({ type: 'info', message: 'Editor kode masih kosong.' })
      return
    }
    isFormatting = true
    try {
      const res = await formatCodeSnippet(code, language)
      if (!res.ok) {
        onNotify({
          type: 'warning',
          message: res.error || `Gagal merapikan sintaks ${language}.`
        })
        return
      }
      if (res.changed) {
        code = res.formatted
        scheduleSaveDraft(res.formatted)
        onNotify({ type: 'info', message: 'Kode berhasil dirapikan.' })
      } else {
        onNotify({ type: 'info', message: 'Format kode sudah rapi.' })
      }
    } catch (err) {
      onNotify({
        type: 'warning',
        message: err?.message || 'Gagal menjalankan formatter kode.'
      })
    } finally {
      isFormatting = false
    }
  }

  function handleResetStarterCode() {
    const starter = spec?.starterCode || ''
    code = starter
    scheduleSaveDraft(starter)
    onNotify({ type: 'info', message: 'Kode dikembalikan ke kerangka awal.' })
  }

  async function handleRunVisibleTests() {
    if (isRunning || isSubmitting || !window.api?.practice?.runCodingTests || !item?.path) return
    if (saveTimer) clearTimeout(saveTimer)
    isRunning = true
    consoleExpanded = true
    consoleTab = 'tests'

    try {
      const res = await window.api.practice.runCodingTests({
        workspacePath,
        filePath: item.path,
        code,
        includeHidden: false
      })
      saveState = 'saved'
      activeRunResult = res
      selectedCaseIdx = 0
      if (!res?.ok) {
        consoleTab = 'raw'
      }
    } catch (err) {
      activeRunResult = {
        ok: false,
        error: err?.message || 'Gagal menjalankan eksekusi lokal.',
        results: []
      }
      consoleTab = 'raw'
    } finally {
      isRunning = false
    }
  }

  async function handleRunCustomInput() {
    if (isRunning || isSubmitting || !window.api?.practice?.runCodingTests || !item?.path) return
    if (saveTimer) clearTimeout(saveTimer)
    isRunning = true
    consoleExpanded = true
    consoleTab = 'custom'

    try {
      const res = await window.api.practice.runCodingTests({
        workspacePath,
        filePath: item.path,
        code,
        customInput
      })
      saveState = 'saved'
      customRunResult = res
      if (!res?.ok) {
        activeRunResult = res
        consoleTab = 'raw'
      }
    } catch (err) {
      customRunResult = {
        ok: false,
        error: err?.message || 'Gagal menjalankan input kustom.'
      }
    } finally {
      isRunning = false
    }
  }

  async function handleSubmitSolution() {
    if (isRunning || isSubmitting || !window.api?.practice?.submitCoding || !item?.path) return
    if (saveTimer) clearTimeout(saveTimer)
    isSubmitting = true
    lastAiError = null
    consoleExpanded = true

    try {
      const res = await window.api.practice.submitCoding({
        workspacePath,
        filePath: item.path,
        code,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      saveState = 'saved'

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
      lastAiError = {
        message: err?.message || 'Terjadi kesalahan saat mengevaluasi solusi kode.'
      }
      leftTab = 'review'
    } finally {
      isSubmitting = false
    }
  }

  function startSplitResize(e) {
    e.preventDefault()
    isResizingSplit = true
    const onMove = (moveEvent) => {
      if (!splitContainerEl) return
      const rect = splitContainerEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100
      leftWidthPct = Math.min(65, Math.max(28, pct))
    }
    const onUp = () => {
      isResizingSplit = false
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function toggleHint(idx) {
    revealedHints = { ...revealedHints, [idx]: !revealedHints[idx] }
  }
</script>

<div class="h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden">
  <!-- Header Bar Latihan Coding -->
  <header
    class="shrink-0 px-4 py-2.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-3"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <button
        type="button"
        onclick={onBack}
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>Katalog</span>
      </button>

      <div class="min-w-0 flex items-center gap-2 flex-wrap">
        <h1 class="text-sm font-semibold text-[var(--text-primary)] truncate max-w-[320px]">
          {item?.meta?.title || 'Latihan Coding'}
        </h1>
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium border"
          style="background-color: color-mix(in srgb, var(--accent-cyan) 14%, transparent); color: var(--accent-cyan); border-color: color-mix(in srgb, var(--accent-cyan) 32%, transparent);"
        >
          <Code2 class="w-3 h-3" />
          {language}
        </span>
        {#if item?.meta?.field}
          <span
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
            style={fieldStyle}
          >
            {item.meta.field}
          </span>
        {/if}
        <span
          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
          style={difficultyMeta.badgeStyle}
        >
          Kesulitan {difficultyMeta.level}/{difficultyMeta.level > 5 ? 10 : 5}
        </span>
        <span
          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border {statusMeta.badgeClass}"
        >
          {statusMeta.label}
        </span>
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onclick={handleResetStarterCode}
        disabled={isRunning || isSubmitting}
        title="Kembalikan kode ke kerangka awal"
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
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 transition-all disabled:opacity-45"
      >
        {#if isSubmitting}
          <Loader2 class="w-3.5 h-3.5 animate-spin" />
          <span>Mengevaluasi...</span>
        {:else}
          <Send class="w-3.5 h-3.5" />
          <span>Kirim &amp; Review AI</span>
        {/if}
      </button>
    </div>
  </header>

  <!-- Area Split Pane (Kiri: Deskripsi/Petunjuk/Review | Kanan: Editor + Konsol) -->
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
        class="shrink-0 flex items-center gap-1 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60"
      >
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
            <span class="text-[10px] font-mono px-1.5 rounded bg-[var(--bg-primary)] text-[var(--text-muted)]">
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

      <!-- Konten Panel Kiri -->
      <div class="flex-1 overflow-y-auto p-5 space-y-5">
        {#if leftTab === 'description'}
          <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
            {@html renderPracticeMarkdown(item?.descriptionMarkdown || '')}
          </div>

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
                Buka petunjuk satu per satu apabila kamu membutuhkan arahan pendekatan algoritma tanpa membocorkan solusi penuh.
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
                    onclick={() => onOpenSettings('llm-providers')}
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
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                  >
                    <Clock class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                    Waktu: {activeReview.timeComplexity || '-'}
                  </span>
                  <span
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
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

    <!-- Resize Sash -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      role="separator"
      aria-orientation="vertical"
      tabindex="-1"
      onmousedown={startSplitResize}
      class="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/50 transition-colors"
    ></div>

    <!-- Panel Kanan: Code Editor + Konsol Test Case -->
    <section class="flex-1 min-w-[320px] h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden">
      <!-- Editor Toolbar -->
      <div
        class="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60"
      >
        <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-primary)] min-w-0">
          <Code2 class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
          <span class="truncate">{solutionFileName}</span>
        </div>

        <div class="flex items-center gap-2.5 text-[11px] text-[var(--text-muted)] shrink-0">
          <button
            type="button"
            onclick={handleFormatCode}
            disabled={isFormatting || isRunning || isSubmitting}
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

          <span class="hidden lg:inline">Shift+Alt+F: Rapikan · Ctrl+Enter: Jalankan</span>
          <span
            class={saveState === 'saved'
              ? 'text-[var(--accent-green)]'
              : saveState === 'saving'
                ? 'text-[var(--accent-blue)]'
                : 'text-[var(--accent-yellow)]'}
          >
            {saveState === 'saved' ? 'Tersimpan' : saveState === 'saving' ? 'Menyimpan...' : 'Perubahan belum disimpan'}
          </span>
        </div>
      </div>

      <!-- Area Code Editor (CodeMirror 6 dengan Syntax Highlighting Atom One) -->
      <div class="flex-1 min-h-[180px] overflow-hidden bg-[var(--bg-primary)] relative">
        <CodeMirrorEditor
          value={code}
          {language}
          placeholder={`// Tulis solusi ${language} kamu di sini...`}
          readOnly={isRunning || isSubmitting}
          onChange={handleCodeChange}
          onRunShortcut={handleRunVisibleTests}
          onSaveShortcut={handleSaveDraftNow}
          onFormatShortcut={handleFormatCode}
        />
      </div>

      <!-- Drawer Konsol & Test Case -->
      <div
        class="shrink-0 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col transition-all"
        style={consoleExpanded ? 'height: 255px;' : 'height: 38px;'}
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
                  class="text-[10px] font-mono px-1.5 py-0.2 rounded-full"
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
                  <p>Klik <span class="text-[var(--text-primary)] font-medium">Jalankan</span> untuk menguji solusi terhadap contoh test case lokal.</p>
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
                        <span class="font-mono text-[11px] text-[var(--text-muted)]">
                          {activeCase.durationMs ?? 0} ms
                        </span>
                      </div>

                      {#if activeCase.isHidden}
                        <div class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 p-3 text-xs text-[var(--text-secondary)] flex items-center gap-2">
                          <Lock class="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                          <span>
                            Ini adalah kasus uji tersembunyi untuk memvalidasi ketangguhan solusi terhadap edge case.
                            {activeCase.passed ? 'Solusimu berhasil melewati kasus ini.' : 'Periksa kembali edge case atau batas input pada algoritma kamu.'}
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
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 disabled:opacity-45"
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
                      <span class="text-[11px] font-mono text-[var(--text-muted)]">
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
                      <div class="text-[11px] font-mono text-[var(--text-muted)] mb-1">Kasus {i + 1} Stderr:</div>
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

<script>
  import {
    ArrowLeft,
    BookOpen,
    CheckCircle2,
    XCircle,
    FileText,
    RotateCcw,
    Send,
    Loader2,
    AlertTriangle,
    Settings,
    ListTree
  } from 'lucide-svelte'
  import AnswerInputSection from './AnswerInputSection.svelte'
  import SubQuestionTreeNode from './SubQuestionTreeNode.svelte'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'
  import {
    getDifficultyMeta,
    getFieldBadgeStyle,
    getAnswerTypeMeta,
    getQuestionStyleMeta,
    stripBorderCss,
    isValidNumericInput,
    flattenQuestionAnswerTargets,
    flattenSubQuestionOutline,
    renderPracticeMarkdown
  } from './practiceUtils.js'

  let {
    item,
    workspacePath = null,
    fields = [],
    roadmaps = {},
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    navigatorPosition = 'left',
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenNoteFile = null,
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let draftMap = $state({})
  let evaluatingMap = $state({})
  let errorMap = $state({})
  let isSubmittingAll = $state(false)
  let isResettingAll = $state(false)
  let batchErrorInfo = $state(null)
  let activeOutlineId = $state('')
  let contentScrollEl = $state(null)
  let lastLoadedPath = ''
  let itemRequestSeq = 0

  const question = $derived(item?.question || null)
  const stats = $derived(
    item?.stats || {
      totalParts: 0,
      answeredParts: 0,
      correctParts: 0,
      incorrectParts: 0,
      subQuestionCount: 0,
      maxDepth: 0,
      answerTypes: []
    }
  )

  const answerTargets = $derived(question ? flattenQuestionAnswerTargets(question) : [])
  const outlineNodes = $derived(question ? flattenSubQuestionOutline(question) : [])
  const hasSubQuestions = $derived(outlineNodes.length > 0)
  const isDirectSingle = $derived(Boolean(question?.answer) && !hasSubQuestions)

  const rootPromptHtml = $derived(
    question?.prompt && String(question.prompt).trim()
      ? renderPracticeMarkdown(question.prompt)
      : ''
  )

  const difficultyMeta = $derived(getDifficultyMeta(item?.meta?.difficulty || question?.difficulty || 2))
  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || question?.field || 'Umum', fields, roadmaps))
  const styleMeta = $derived(getQuestionStyleMeta(question?.style || item?.meta?.style || 'to_the_point'))
  const directAnswerTypeMeta = $derived(
    isDirectSingle && question?.answer ? getAnswerTypeMeta(question.answer.type) : null
  )
  const sourceNotes = $derived(Array.isArray(item?.meta?.source_notes) ? item.meta.source_notes : [])

  const progressPct = $derived(
    stats.totalParts > 0 ? Math.round((stats.correctParts / stats.totalParts) * 100) : 0
  )
  const isCompleted = $derived(stats.totalParts > 0 && stats.correctParts === stats.totalParts)

  const normalizedNavigatorPosition = $derived(
    navigatorPosition === 'right' ? 'right' : 'left'
  )

  // Reset draft & scroll saat berpindah berkas latihan
  $effect(() => {
    const nextPath = item?.path || ''
    if (nextPath !== lastLoadedPath) {
      itemRequestSeq += 1
      lastLoadedPath = nextPath
      draftMap = {}
      evaluatingMap = {}
      errorMap = {}
      isSubmittingAll = false
      isResettingAll = false
      batchErrorInfo = null
      activeOutlineId = ''
      if (contentScrollEl) {
        contentScrollEl.scrollTop = 0
      }
    }
  })

  function buildSubmissionForTarget(target) {
    const draft = draftMap[target.targetId]
    const ans = target.answer
    if (!ans || (ans.status && ans.status !== 'unanswered')) return null

    const cleanProcess =
      ans.type !== 'markdown_text'
        ? String(draft?.working_process ?? ans.working_process ?? '').trim()
        : ''

    if (ans.type === 'multiple_choice') {
      const sel = draft?.selected ?? ans.selected ?? null
      if (!sel) return null
      return {
        targetId: target.targetId,
        type: 'multiple_choice',
        selected: sel,
        ...(cleanProcess ? { working_process: cleanProcess } : {})
      }
    }

    const rawVal =
      draft?.value !== undefined
        ? String(draft.value)
        : ans.value !== null && ans.value !== undefined
          ? String(ans.value)
          : ''

    if (ans.type === 'numeric') {
      if (!isValidNumericInput(rawVal)) return null
      return {
        targetId: target.targetId,
        type: 'numeric',
        value: rawVal.trim(),
        ...(cleanProcess ? { working_process: cleanProcess } : {})
      }
    }

    if (!rawVal.trim()) return null
    return {
      targetId: target.targetId,
      type: ans.type,
      value: ans.type === 'markdown_text' ? rawVal : rawVal.trim(),
      ...(cleanProcess ? { working_process: cleanProcess } : {})
    }
  }

  const readySubmissions = $derived.by(() => {
    const list = []
    for (const target of answerTargets) {
      const sub = buildSubmissionForTarget(target)
      if (sub) list.push(sub)
    }
    return list
  })

  const unansweredCount = $derived(
    answerTargets.filter((t) => !t.answer?.status || t.answer.status === 'unanswered').length
  )

  const anyEvaluating = $derived(
    isSubmittingAll || isResettingAll || Object.values(evaluatingMap).some(Boolean)
  )

  function handleDraftChange(targetId, nextDraft) {
    draftMap = {
      ...draftMap,
      [targetId]: nextDraft
    }
    if (errorMap[targetId]) {
      errorMap = { ...errorMap, [targetId]: null }
    }
    if (batchErrorInfo) {
      batchErrorInfo = null
    }
  }

  function clearDraftsForTargets(targetIds) {
    const next = { ...draftMap }
    for (const id of targetIds) {
      delete next[id]
    }
    draftMap = next
  }

  function scrollToTarget(nodeId) {
    activeOutlineId = nodeId
    const el = document.getElementById(`practice-target-${nodeId}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  async function handleSubmitTarget(targetId, submission) {
    if (
      !window.api?.practice?.evaluateQuestion ||
      !item?.path ||
      isSubmittingAll ||
      isResettingAll ||
      evaluatingMap[targetId]
    ) {
      return
    }
    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = itemRequestSeq
    evaluatingMap = { ...evaluatingMap, [targetId]: true }
    errorMap = { ...errorMap, [targetId]: null }
    batchErrorInfo = null

    try {
      const res = await window.api.practice.evaluateQuestion({
        workspacePath: targetWs,
        filePath: targetPath,
        submissions: [submission],
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath || workspacePath !== targetWs) return

      if (!res?.ok) {
        errorMap = {
          ...errorMap,
          [targetId]: res?.error || {
            message: 'Gagal mengevaluasi jawaban. Periksa konfigurasi AI Anda.'
          }
        }
        return
      }

      clearDraftsForTargets([targetId])
      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }
    } catch (err) {
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath) return
      errorMap = {
        ...errorMap,
        [targetId]: {
          message: err?.message || 'Terjadi kesalahan saat mengevaluasi jawaban.'
        }
      }
    } finally {
      if (reqSeq === itemRequestSeq && item?.path === targetPath) {
        evaluatingMap = { ...evaluatingMap, [targetId]: false }
      }
    }
  }

  async function handleSubmitAllReady() {
    if (!window.api?.practice?.evaluateQuestion || !item?.path || anyEvaluating) return
    const subs = readySubmissions
    if (subs.length === 0) return

    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = itemRequestSeq
    const ids = subs.map((s) => s.targetId)
    isSubmittingAll = true
    batchErrorInfo = null
    const nextEval = { ...evaluatingMap }
    const nextErr = { ...errorMap }
    for (const id of ids) {
      nextEval[id] = true
      nextErr[id] = null
    }
    evaluatingMap = nextEval
    errorMap = nextErr

    try {
      const res = await window.api.practice.evaluateQuestion({
        workspacePath: targetWs,
        filePath: targetPath,
        submissions: subs,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath || workspacePath !== targetWs) return

      if (!res?.ok) {
        batchErrorInfo = res?.error || {
          message: 'Gagal mengevaluasi jawaban. Periksa konfigurasi AI Anda.'
        }
        return
      }

      clearDraftsForTargets(ids)
      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }
    } catch (err) {
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath) return
      batchErrorInfo = {
        message: err?.message || 'Terjadi kesalahan saat mengevaluasi jawaban.'
      }
    } finally {
      if (reqSeq === itemRequestSeq && item?.path === targetPath) {
        const doneEval = { ...evaluatingMap }
        for (const id of ids) doneEval[id] = false
        evaluatingMap = doneEval
        isSubmittingAll = false
      }
    }
  }

  async function handleResetTarget(targetId) {
    if (
      !window.api?.practice?.resetQuestion ||
      !item?.path ||
      isSubmittingAll ||
      isResettingAll ||
      evaluatingMap[targetId]
    ) {
      return
    }
    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = itemRequestSeq
    evaluatingMap = { ...evaluatingMap, [targetId]: true }
    errorMap = { ...errorMap, [targetId]: null }

    try {
      const res = await window.api.practice.resetQuestion({
        workspacePath: targetWs,
        filePath: targetPath,
        targetId
      })
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      clearDraftsForTargets([targetId])
      if (res?.item) {
        onItemUpdated(res.item, res.list || null)
        onNotify({
          type: 'info',
          message:
            targetId === 'root'
              ? 'Jawaban direset untuk percobaan baru.'
              : `Bagian ${targetId} direset untuk percobaan baru.`
        })
      }
    } catch (err) {
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath) return
      onNotify({ type: 'error', message: err?.message || 'Gagal mereset jawaban.' })
    } finally {
      if (reqSeq === itemRequestSeq && item?.path === targetPath) {
        evaluatingMap = { ...evaluatingMap, [targetId]: false }
      }
    }
  }

  async function handleResetAll() {
    if (!window.api?.practice?.resetQuestion || !item?.path || anyEvaluating) return
    const targetWs = workspacePath
    const targetPath = item.path
    const reqSeq = itemRequestSeq
    isResettingAll = true
    batchErrorInfo = null
    errorMap = {}

    try {
      const res = await window.api.practice.resetQuestion({
        workspacePath: targetWs,
        filePath: targetPath,
        targetId: 'all'
      })
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath || workspacePath !== targetWs) return
      draftMap = {}
      if (res?.item) {
        onItemUpdated(res.item, res.list || null)
        onNotify({ type: 'info', message: 'Seluruh jawaban pada soal ini telah direset.' })
      }
    } catch (err) {
      if (reqSeq !== itemRequestSeq || item?.path !== targetPath) return
      onNotify({ type: 'error', message: err?.message || 'Gagal mereset soal.' })
    } finally {
      if (reqSeq === itemRequestSeq && item?.path === targetPath) {
        isResettingAll = false
      }
    }
  }

  function getOutlineDotClass(status) {
    if (status === 'correct') return 'bg-[var(--accent-green)]'
    if (status === 'incorrect') return 'bg-[var(--accent-red)]'
    if (status === 'partial') return 'bg-[var(--accent-blue)]'
    return 'bg-[var(--text-muted)]/40'
  }
</script>

<div class="h-full w-full flex flex-col bg-[var(--bg-primary)] overflow-hidden">
  <!-- Top Bar Solver -->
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
          {#if isCompleted}
            <span title="Selesai" class="inline-flex shrink-0">
              <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
            </span>
          {/if}
          <h1 class="text-base font-semibold text-[var(--text-primary)] truncate">
            {item?.meta?.title || 'Latihan Soal'}
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2 mt-1.5">
          {#if item?.meta?.field || question?.field}
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
              style={stripBorderCss(fieldStyle)}
            >
              {item?.meta?.field || question?.field}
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
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
            style={stripBorderCss(styleMeta.badgeStyle)}
          >
            {styleMeta.label}
          </span>

          {#if directAnswerTypeMeta}
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
              style={stripBorderCss(directAnswerTypeMeta.badgeStyle)}
            >
              {directAnswerTypeMeta.label}
            </span>
          {/if}

          {#if item?.meta?.language}
            <span
              class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            >
              <ProgrammingLanguageIcon language={item.meta.language} sizeClass="w-3 h-3" />
              <span>{item.meta.language}</span>
            </span>
          {/if}

          {#if sourceNotes.length > 0}
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                <BookOpen class="w-3 h-3" />
                Acuan:
              </span>
              {#each sourceNotes.slice(0, 3) as notePath (notePath)}
                {@const shortName = notePath.split('/').pop()?.replace(/\.md$/i, '') || notePath}
                <span
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[var(--bg-surface)] text-[var(--text-secondary)] max-w-[160px] truncate"
                  title={notePath}
                >
                  <FileText class="w-3 h-3 shrink-0" />
                  <span class="truncate">{shortName}</span>
                </span>
              {/each}
              {#if sourceNotes.length > 3}
                <span class="text-[11px] text-[var(--text-muted)]">+{sourceNotes.length - 3}</span>
              {/if}
            </div>
          {/if}
        </div>
      </div>

      <!-- Ringkasan Progres & Aksi Cepat -->
      <div class="flex items-center gap-3 shrink-0 pb-0.5">
        {#if stats.totalParts > 1}
          <div class="text-right">
            <div class="text-xs font-semibold text-[var(--text-primary)] font-sans">
              {stats.correctParts}/{stats.totalParts} Benar
            </div>
            <div class="text-[11px] text-[var(--text-muted)]">
              {stats.answeredParts}/{stats.totalParts} dievaluasi
            </div>
          </div>
          <div class="w-24 h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-subtle)]">
            <div
              class="h-full rounded-full transition-all duration-300"
              style={`width: ${progressPct}%; background-color: ${
                progressPct === 100 ? 'var(--accent-green)' : 'var(--accent-blue)'
              };`}
            ></div>
          </div>
        {:else if stats.totalParts === 1}
          {#if stats.correctParts === 1}
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
              style="background-color: color-mix(in srgb, var(--accent-green) 14%, transparent); color: var(--accent-green);"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Terjawab Benar</span>
            </span>
          {:else if stats.incorrectParts === 1}
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
              style="background-color: color-mix(in srgb, var(--accent-red) 14%, transparent); color: var(--accent-red);"
            >
              <XCircle class="w-3.5 h-3.5" />
              <span>Perlu Diperbaiki</span>
            </span>
          {:else}
            <span
              class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            >
              Belum Dijawab
            </span>
          {/if}
        {/if}

        {#if stats.totalParts > 1 && stats.answeredParts > 0}
          <button
            type="button"
            onclick={handleResetAll}
            disabled={anyEvaluating}
            title="Reset semua jawaban pada soal ini"
            class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            <span>Reset Semua</span>
          </button>
        {/if}
      </div>
    </div>
  </header>

  <!-- Area Split: Struktur Sub-Soal (hanya bila soal memiliki sub-soal) + Area Soal Utama -->
  <div
    class="flex-1 min-h-0 flex {normalizedNavigatorPosition === 'right'
      ? 'flex-row-reverse'
      : 'flex-row'} overflow-hidden"
  >
    {#if hasSubQuestions}
      <aside
        aria-label="Struktur Sub-Soal"
        class="w-64 shrink-0 h-full overflow-y-auto bg-[var(--bg-secondary)]/45 {normalizedNavigatorPosition === 'right'
          ? 'border-l'
          : 'border-r'} border-[var(--border-color)] p-4 flex flex-col gap-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <ListTree class="w-3.5 h-3.5" />
            <span>Struktur Sub-Soal</span>
          </span>
          <span class="text-[11px] font-sans text-[var(--text-muted)]">
            {stats.totalParts} bagian
          </span>
        </div>

        <nav class="space-y-1">
          {#each outlineNodes as node (node.id)}
            {@const isCurrent = activeOutlineId === node.id}
            {@const typeShort = node.answerType ? getAnswerTypeMeta(node.answerType).shortLabel : ''}
            <button
              type="button"
              onclick={() => scrollToTarget(node.id)}
              style={`padding-left: ${8 + Math.max(0, node.depth - 1) * 14}px;`}
              class="w-full pr-2.5 py-1.5 rounded-lg text-left transition-colors flex items-start gap-2 cursor-pointer border
                {isCurrent
                  ? 'border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/12 text-[var(--text-primary)]'
                  : 'border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
            >
              <span
                class="mt-1.5 w-2 h-2 rounded-full shrink-0 {getOutlineDotClass(node.status)}"
              ></span>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-1.5">
                  <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                    {node.label}.
                  </span>
                  {#if typeShort}
                    <span class="text-[10px] text-[var(--text-muted)] truncate">
                      {typeShort}
                    </span>
                  {/if}
                </div>
                {#if node.preview}
                  <div class="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                    {node.preview}
                  </div>
                {/if}
              </div>
            </button>
          {/each}
        </nav>

        {#if readySubmissions.length > 0}
          <div class="pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onclick={handleSubmitAllReady}
              disabled={anyEvaluating}
              class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110 transition-all disabled:opacity-50"
            >
              {#if isSubmittingAll}
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                <span>Mengevaluasi...</span>
              {:else}
                <Send class="w-3.5 h-3.5" />
                <span>Kirim {readySubmissions.length} Terisi</span>
              {/if}
            </button>
          </div>
        {/if}

        <div class="mt-auto pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--accent-green)]"></span>
            <span>Benar</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--accent-red)]"></span>
            <span>Salah</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--text-muted)]/40"></span>
            <span>Belum</span>
          </span>
        </div>
      </aside>
    {/if}

    <!-- Area Konten Soal Utama -->
    <div
      bind:this={contentScrollEl}
      use:mermaidAction
      use:embedAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile }}
      use:footnoteAction
      use:workspaceLinkAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile, onNotify }}
      class="flex-1 min-w-0 h-full overflow-y-auto px-6 py-6"
    >
      <div class="max-w-4xl mx-auto pb-12 space-y-5">
        {#if !question || stats.totalParts === 0}
          <div
            class="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-10 text-center space-y-2"
          >
            <p class="text-sm font-medium text-[var(--text-primary)]">
              Soal belum memiliki bagian jawaban terstruktur di berkas ini.
            </p>
            <p class="text-xs text-[var(--text-muted)]">
              Buat latihan baru lewat Chat AI (/create-soal) atau impor berkas soal yang valid.
            </p>
          </div>
        {:else if isDirectSingle}
          <!-- TAMPILAN SOAL LANGSUNG (TO-THE-POINT) -->
          <article
            id="practice-target-root"
            class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shadow-sm overflow-hidden"
          >
            <div class="px-6 pt-5 pb-4 border-b border-[var(--border-subtle)]/75">
              <div class="note-wysiwyg-prose text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                {@html rootPromptHtml}
              </div>
            </div>

            <div class="px-6 py-5">
              <AnswerInputSection
                targetId="root"
                answer={question.answer}
                draft={draftMap['root'] || null}
                isEvaluating={Boolean(evaluatingMap['root'])}
                errorInfo={errorMap['root'] || null}
                submitLabel="Kirim Jawaban"
                onDraftChange={handleDraftChange}
                onSubmit={handleSubmitTarget}
                onReset={handleResetTarget}
                {onOpenSettings}
              />
            </div>
          </article>
        {:else}
          <!-- TAMPILAN SOAL TEKS PANJANG / BERTINGKAT (MULTI-LEVEL SUB-SOAL) -->
          {#if rootPromptHtml || question.answer}
            <article
              id="practice-target-root"
              class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shadow-sm overflow-hidden"
            >
              <header class="px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/40 flex items-center justify-between gap-2">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Pernyataan Soal
                </span>
                {#if stats.maxDepth > 1}
                  <span class="text-[11px] font-sans text-[var(--text-muted)]">
                    {stats.maxDepth} lapis sub-soal
                  </span>
                {/if}
              </header>

              <div class="px-5 py-4 space-y-4">
                {#if rootPromptHtml}
                  <div class="note-wysiwyg-prose text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                    {@html rootPromptHtml}
                  </div>
                {/if}

                {#if question.answer}
                  <div class="pt-2 border-t border-[var(--border-subtle)]">
                    <AnswerInputSection
                      targetId="root"
                      answer={question.answer}
                      draft={draftMap['root'] || null}
                      isEvaluating={Boolean(evaluatingMap['root'])}
                      errorInfo={errorMap['root'] || null}
                      submitLabel="Periksa Jawaban Utama"
                      onDraftChange={handleDraftChange}
                      onSubmit={handleSubmitTarget}
                      onReset={handleResetTarget}
                      {onOpenSettings}
                    />
                  </div>
                {/if}
              </div>
            </article>
          {/if}

          <!-- Daftar Sub-Soal Rekursif -->
          <div class="space-y-4">
            {#each question.sub_questions as subNode (subNode.id)}
              <SubQuestionTreeNode
                node={subNode}
                depth={1}
                pathLabels={[]}
                {draftMap}
                {evaluatingMap}
                {errorMap}
                onDraftChange={handleDraftChange}
                onSubmitTarget={handleSubmitTarget}
                onResetTarget={handleResetTarget}
                {onOpenSettings}
              />
            {/each}
          </div>

          <!-- Banner Error Batch (Kirim Semua) -->
          {#if batchErrorInfo}
            <div
              class="rounded-xl border px-4 py-3.5 flex items-start gap-3"
              style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);"
            >
              <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
              <div class="flex-1 min-w-0 space-y-1.5">
                <div class="text-xs font-semibold text-[var(--accent-red)]">
                  Evaluasi Batch Gagal Dijalankan
                </div>
                <p class="text-xs text-[var(--text-primary)] leading-relaxed">
                  {batchErrorInfo.message || 'Terjadi kesalahan saat menghubungi layanan AI.'}
                </p>
                {#if batchErrorInfo.needsSettings}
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

          <!-- Bar Aksi Kolektif untuk Soal Multi-Bagian -->
          {#if stats.totalParts > 1 && unansweredCount > 0}
            <div
              class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div class="text-xs text-[var(--text-secondary)]">
                {#if readySubmissions.length > 0}
                  <span class="font-sans font-semibold text-[var(--text-primary)]">
                    {readySubmissions.length}
                  </span>
                  <span> dari {unansweredCount} bagian tersisa siap dievaluasi sekaligus.</span>
                {:else}
                  <span>Kamu dapat memeriksa tiap sub-soal satu per satu atau mengisi beberapa bagian lalu mengirim sekaligus.</span>
                {/if}
              </div>

              <button
                type="button"
                onclick={handleSubmitAllReady}
                disabled={anyEvaluating || readySubmissions.length === 0}
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {#if isSubmittingAll}
                  <Loader2 class="w-3.5 h-3.5 animate-spin" />
                  <span>Mengevaluasi...</span>
                {:else}
                  <Send class="w-3.5 h-3.5" />
                  <span>
                    {readySubmissions.length === unansweredCount && unansweredCount > 1
                      ? 'Kirim Semua Jawaban'
                      : `Kirim ${readySubmissions.length || ''} Jawaban Terisi`.trim()}
                  </span>
                {/if}
              </button>
            </div>
          {/if}
        {/if}

        <!-- Banner Penyelesaian -->
        {#if stats.totalParts > 0 && stats.correctParts === stats.totalParts}
          <div
            class="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4"
            style="background-color: color-mix(in srgb, var(--accent-green) 11%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-green) 34%, transparent);"
          >
            <div class="flex items-center gap-3">
              <CheckCircle2 class="w-5 h-5 text-[var(--accent-green)] shrink-0" />
              <div>
                <div class="text-sm font-semibold text-[var(--accent-green)]">
                  {stats.totalParts > 1
                    ? 'Seluruh sub-soal telah terjawab dengan benar!'
                    : 'Soal telah terjawab dengan benar!'}
                </div>
                <p class="text-xs text-[var(--text-secondary)]">
                  Status latihan ini sudah diperbarui menjadi Selesai di katalog latihan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onclick={onBack}
              class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-green)] text-[var(--on-accent)] hover:brightness-110 transition-colors shrink-0"
            >
              Kembali ke Katalog
            </button>
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

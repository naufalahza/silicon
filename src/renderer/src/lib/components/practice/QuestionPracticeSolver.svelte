<script>
  import {
    ArrowLeft,
    BookOpen,
    CheckCircle2,
    FileText,
    Layers,
    Sparkles
  } from 'lucide-svelte'
  import PracticeQuestionCard from './PracticeQuestionCard.svelte'
  import {
    getCategoryMeta,
    getDifficultyMeta,
    getFieldBadgeStyle,
    getStatusMeta,
    renderPracticeMarkdown
  } from './practiceUtils.js'
  import { mathHoverPreview } from '$lib/markdown/mathHover.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'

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

  let evaluatingMap = $state({})
  let errorMap = $state({})

  const questions = $derived(Array.isArray(item?.questions) ? item.questions : [])
  const stats = $derived(
    item?.stats || {
      questionCount: questions.length,
      totalParts: 0,
      answeredParts: 0,
      correctParts: 0,
      score: null
    }
  )

  const categoryMeta = $derived(getCategoryMeta(item?.category || 'questions'))
  const difficultyMeta = $derived(getDifficultyMeta(item?.meta?.difficulty || 2))
  const statusMeta = $derived(getStatusMeta(item?.meta?.status || 'unanswered'))
  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || 'Umum'))
  const sourceNotes = $derived(Array.isArray(item?.meta?.source_notes) ? item.meta.source_notes : [])

  const progressPct = $derived(
    stats.totalParts > 0 ? Math.round((stats.correctParts / stats.totalParts) * 100) : 0
  )

  function getQuestionDotClass(q) {
    const ans = Array.isArray(q?.answers) ? q.answers : []
    if (ans.length === 0 || ans.some((a) => !a.status || a.status === 'unanswered')) {
      return 'bg-[var(--text-muted)]/45'
    }
    if (ans.every((a) => a.status === 'correct')) return 'bg-[var(--accent-green)]'
    if (ans.some((a) => a.status === 'incorrect')) return 'bg-[var(--accent-red)]'
    return 'bg-[var(--accent-yellow)]'
  }

  function scrollToQuestion(idx) {
    const el = document.getElementById(`practice-question-${idx}`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  async function handleSubmitQuestion(questionIndex, submittedAnswers) {
    if (!window.api?.practice?.evaluateQuestion || !item?.path) return
    evaluatingMap = { ...evaluatingMap, [questionIndex]: true }
    errorMap = { ...errorMap, [questionIndex]: null }

    try {
      const res = await window.api.practice.evaluateQuestion({
        workspacePath,
        filePath: item.path,
        questionIndex,
        submittedAnswers,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })

      if (!res?.ok) {
        errorMap = {
          ...errorMap,
          [questionIndex]: res?.error || {
            message: 'Gagal mengevaluasi jawaban. Periksa konfigurasi AI Anda.'
          }
        }
        return
      }

      if (res.item) {
        onItemUpdated(res.item, res.list || null)
      }
    } catch (err) {
      errorMap = {
        ...errorMap,
        [questionIndex]: {
          message: err?.message || 'Terjadi kesalahan saat mengevaluasi jawaban.'
        }
      }
    } finally {
      evaluatingMap = { ...evaluatingMap, [questionIndex]: false }
    }
  }

  async function handleResetQuestion(questionIndex) {
    if (!window.api?.practice?.resetQuestion || !item?.path) return
    evaluatingMap = { ...evaluatingMap, [questionIndex]: true }
    errorMap = { ...errorMap, [questionIndex]: null }

    try {
      const res = await window.api.practice.resetQuestion({
        workspacePath,
        filePath: item.path,
        questionIndex
      })
      if (res?.item) {
        onItemUpdated(res.item, res.list || null)
        onNotify({ type: 'info', message: `Soal ${questionIndex + 1} direset untuk percobaan baru.` })
      }
    } catch (err) {
      onNotify({ type: 'error', message: err?.message || 'Gagal mereset soal.' })
    } finally {
      evaluatingMap = { ...evaluatingMap, [questionIndex]: false }
    }
  }
</script>

<div class="h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden">
  <!-- Top Bar Solver -->
  <header
    class="shrink-0 px-6 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/80 backdrop-blur-sm"
  >
    <div class="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onclick={onBack}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>Katalog</span>
        </button>

        <div class="min-w-0">
          <h1 class="text-base font-semibold text-[var(--text-primary)] truncate">
            {item?.meta?.title || 'Latihan Soal'}
          </h1>
          <div class="flex flex-wrap items-center gap-1.5 mt-1">
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            >
              <Layers class="w-3 h-3" />
              {categoryMeta.label}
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
              Kesulitan {difficultyMeta.level}/10 · {difficultyMeta.shortLabel}
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border {statusMeta.badgeClass}"
            >
              {statusMeta.label}
            </span>
          </div>
        </div>
      </div>

      <!-- Ringkasan Progres Soal -->
      <div class="flex items-center gap-3 shrink-0">
        <div class="text-right">
          <div class="text-xs font-semibold text-[var(--text-primary)] font-mono">
            {stats.correctParts}/{stats.totalParts} Benar
          </div>
          <div class="text-[11px] text-[var(--text-muted)]">
            {stats.answeredParts}/{stats.totalParts} terjawab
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
      </div>
    </div>

    <!-- Navigator Nomor Soal & Catatan Acuan -->
    <div class="max-w-4xl mx-auto mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] text-[var(--text-muted)] mr-1">Navigasi:</span>
        {#each questions as q, idx (idx)}
          <button
            type="button"
            onclick={() => scrollToQuestion(idx)}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span class={`w-2 h-2 rounded-full ${getQuestionDotClass(q)}`}></span>
            <span>{idx + 1}</span>
          </button>
        {/each}
      </div>

      {#if sourceNotes.length > 0}
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
            <BookOpen class="w-3 h-3" />
            Acuan:
          </span>
          {#each sourceNotes.slice(0, 3) as notePath (notePath)}
            {@const shortName = notePath.split('/').pop()?.replace(/\.md$/i, '') || notePath}
            <span
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] max-w-[160px] truncate"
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
  </header>

  <!-- Konten Utama Soal -->
  <div use:mathHoverPreview={getCompactInlineMathHover()} class="flex-1 overflow-y-auto px-6 py-6">
    <div class="max-w-4xl mx-auto space-y-5 pb-12">
      {#if item?.introMarkdown?.trim()}
        <section
          class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-5 space-y-2"
        >
          <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-blue)]">
            <Sparkles class="w-3.5 h-3.5" />
            <span>{item.category === 'study_cases' ? 'Konteks Studi Kasus' : 'Pengantar Latihan'}</span>
          </div>
          <div class="note-wysiwyg-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
            {@html renderPracticeMarkdown(item.introMarkdown)}
          </div>
        </section>
      {/if}

      {#if questions.length === 0}
        <div
          class="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-10 text-center space-y-2"
        >
          <p class="text-sm font-medium text-[var(--text-primary)]">
            Belum ada butir soal terstruktur di dalam berkas latihan ini.
          </p>
          <p class="text-xs text-[var(--text-muted)]">
            Buat latihan baru melalui tombol Buat Latihan atau impor berkas soal yang valid.
          </p>
        </div>
      {:else}
        {#each questions as question, idx (idx)}
          <PracticeQuestionCard
            {question}
            index={idx}
            total={questions.length}
            isEvaluating={Boolean(evaluatingMap[idx])}
            errorInfo={errorMap[idx] || null}
            onSubmit={(submitted) => handleSubmitQuestion(idx, submitted)}
            onReset={() => handleResetQuestion(idx)}
            {onOpenSettings}
          />
        {/each}

        {#if stats.totalParts > 0 && stats.correctParts === stats.totalParts}
          <div
            class="rounded-xl border p-4 flex items-center justify-between gap-4"
            style="background-color: color-mix(in srgb, var(--accent-green) 11%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-green) 34%, transparent);"
          >
            <div class="flex items-center gap-3">
              <CheckCircle2 class="w-5 h-5 text-[var(--accent-green)] shrink-0" />
              <div>
                <div class="text-sm font-semibold text-[var(--accent-green)]">
                  Semua butir soal telah terjawab dengan benar!
                </div>
                <p class="text-xs text-[var(--text-secondary)]">
                  Status latihan ini sudah diperbarui menjadi Selesai di katalog latihan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onclick={onBack}
              class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-green)] text-[#1E222A] hover:brightness-110 transition-all shrink-0"
            >
              Kembali ke Katalog
            </button>
          </div>
        {/if}
      {/if}
    </div>
  </div>
</div>

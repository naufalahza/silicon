<script>
  import { onDestroy, onMount, tick } from 'svelte'
  import {
    ArrowLeft,
    BookOpen,
    CheckCircle2,
    FileText
  } from 'lucide-svelte'
  import PracticeQuestionCard from './PracticeQuestionCard.svelte'
  import {
    getFieldBadgeStyle,
    renderPracticeMarkdown
  } from './practiceUtils.js'

  let {
    item,
    workspacePath = null,
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    navigatorPosition = 'left',
    onBack = () => {},
    onItemUpdated = () => {},
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  const VIRTUALIZE_THRESHOLD = 10
  const CARD_GAP_PX = 20
  const OVERSCAN_BEFORE = 2
  const OVERSCAN_AFTER = 4

  let evaluatingMap = $state({})
  let errorMap = $state({})
  let activeQuestionIdx = $state(0)
  let questionsScrollEl = $state(null)
  let introSectionEl = $state(null)

  let windowStart = $state(0)
  let windowEnd = $state(7)
  let heightsVersion = $state(0)

  // Cache tinggi aktual per indeks soal (non-reaktif agar tidak memicu loop $effect)
  const measuredHeights = new Map()
  let lastLoadedPath = ''
  let scrollRafId = null
  let heightsRafId = null
  let cardResizeObserver = null

  const questions = $derived(Array.isArray(item?.questions) ? item.questions : [])
  const isVirtualized = $derived(questions.length > VIRTUALIZE_THRESHOLD)
  const introHtml = $derived(
    item?.introMarkdown?.trim() ? renderPracticeMarkdown(item.introMarkdown) : ''
  )
  const stats = $derived(
    item?.stats || {
      questionCount: questions.length,
      totalParts: 0,
      answeredParts: 0,
      correctParts: 0,
      score: null
    }
  )

  const fieldStyle = $derived(getFieldBadgeStyle(item?.meta?.field || 'Umum'))
  const sourceNotes = $derived(Array.isArray(item?.meta?.source_notes) ? item.meta.source_notes : [])

  const progressPct = $derived(
    stats.totalParts > 0 ? Math.round((stats.correctParts / stats.totalParts) * 100) : 0
  )

  const normalizedNavigatorPosition = $derived(
    navigatorPosition === 'right' ? 'right' : 'left'
  )

  function estimateQuestionHeight(q) {
    const ans = Array.isArray(q?.answers) ? q.answers : []
    const isEval = ans.length > 0 && ans.every((a) => a.status && a.status !== 'unanswered')
    const base = isEval ? 580 : 380
    return base + Math.max(0, ans.length - 1) * 220
  }

  const layoutMetrics = $derived.by(() => {
    void heightsVersion
    const count = questions.length
    const offsets = new Float64Array(count)
    const heights = new Float64Array(count)
    let cursor = 0
    for (let i = 0; i < count; i += 1) {
      offsets[i] = cursor
      const h = measuredHeights.get(i) ?? estimateQuestionHeight(questions[i])
      heights[i] = h
      cursor += h + (i < count - 1 ? CARD_GAP_PX : 0)
    }
    return { offsets, heights, totalHeight: cursor }
  })

  const effectiveStart = $derived(
    isVirtualized ? Math.max(0, Math.min(windowStart, Math.max(0, questions.length - 1))) : 0
  )
  const effectiveEnd = $derived(
    isVirtualized
      ? Math.max(effectiveStart, Math.min(windowEnd, Math.max(0, questions.length - 1)))
      : Math.max(0, questions.length - 1)
  )

  const visibleQuestions = $derived.by(() => {
    if (questions.length === 0) return []
    const slice = []
    for (let i = effectiveStart; i <= effectiveEnd; i += 1) {
      if (questions[i]) {
        slice.push({ question: questions[i], idx: i })
      }
    }
    return slice
  })

  const topSpacerHeight = $derived(
    isVirtualized && effectiveStart > 0 ? layoutMetrics.offsets[effectiveStart] || 0 : 0
  )

  const bottomSpacerHeight = $derived.by(() => {
    if (!isVirtualized || questions.length === 0 || effectiveEnd >= questions.length - 1) {
      return 0
    }
    const lastRenderedBottom =
      (layoutMetrics.offsets[effectiveEnd] || 0) + (layoutMetrics.heights[effectiveEnd] || 0)
    return Math.max(0, layoutMetrics.totalHeight - lastRenderedBottom - CARD_GAP_PX)
  })

  function findIndexAtOffset(offsets, heights, targetY) {
    let lo = 0
    let hi = offsets.length - 1
    let ans = 0
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      const top = offsets[mid]
      const bottom = top + heights[mid]
      if (bottom < targetY) {
        lo = mid + 1
      } else if (top > targetY) {
        ans = mid
        hi = mid - 1
      } else {
        return mid
      }
    }
    return Math.min(offsets.length - 1, Math.max(0, lo < offsets.length ? lo : ans))
  }

  function updateViewportWindowFromScroll() {
    if (!questionsScrollEl || questions.length === 0) return
    const { offsets, heights } = layoutMetrics
    const introOffset = introSectionEl ? introSectionEl.offsetHeight + CARD_GAP_PX : 0
    const scrollTop = questionsScrollEl.scrollTop
    const viewHeight = questionsScrollEl.clientHeight || 640
    const relTop = Math.max(0, scrollTop - introOffset)

    const firstVisible = findIndexAtOffset(offsets, heights, relTop)
    const lastVisible = findIndexAtOffset(offsets, heights, relTop + viewHeight)

    const activeIdx = findIndexAtOffset(offsets, heights, relTop + 88)
    if (activeQuestionIdx !== activeIdx) {
      activeQuestionIdx = activeIdx
    }

    if (isVirtualized) {
      const nextStart = Math.max(0, firstVisible - OVERSCAN_BEFORE)
      const nextEnd = Math.min(questions.length - 1, lastVisible + OVERSCAN_AFTER)
      if (nextStart !== windowStart || nextEnd !== windowEnd) {
        windowStart = nextStart
        windowEnd = nextEnd
      }
    }
  }

  function observeVirtualCard(node, idx) {
    let currentIdx = idx
    if (cardResizeObserver) {
      node.dataset.qIdx = String(currentIdx)
      cardResizeObserver.observe(node)
    }
    return {
      update(newIdx) {
        currentIdx = newIdx
        node.dataset.qIdx = String(currentIdx)
      },
      destroy() {
        cardResizeObserver?.unobserve(node)
      }
    }
  }

  onMount(() => {
    if (typeof ResizeObserver !== 'undefined') {
      cardResizeObserver = new ResizeObserver((entries) => {
        let changed = false
        for (const entry of entries) {
          const idx = Number(entry.target?.dataset?.qIdx)
          if (!Number.isInteger(idx) || idx < 0) continue
          const nextH = Math.round(entry.contentRect?.height || entry.target.offsetHeight || 0)
          if (nextH > 0) {
            const prevH = measuredHeights.get(idx)
            if (prevH === undefined || Math.abs(prevH - nextH) >= 2) {
              measuredHeights.set(idx, nextH)
              changed = true
            }
          }
        }
        if (changed && heightsRafId === null) {
          heightsRafId = requestAnimationFrame(() => {
            heightsRafId = null
            heightsVersion += 1
          })
        }
      })
    }
  })

  onDestroy(() => {
    if (scrollRafId !== null) cancelAnimationFrame(scrollRafId)
    if (heightsRafId !== null) cancelAnimationFrame(heightsRafId)
    cardResizeObserver?.disconnect()
    cardResizeObserver = null
  })

  $effect(() => {
    const nextPath = item?.path || ''
    if (nextPath !== lastLoadedPath) {
      lastLoadedPath = nextPath
      measuredHeights.clear()
      heightsVersion += 1
      activeQuestionIdx = 0
      windowStart = 0
      windowEnd = Math.min(Math.max(0, questions.length - 1), OVERSCAN_AFTER + 3)
      if (questionsScrollEl) {
        questionsScrollEl.scrollTop = 0
      }
    }
  })

  function getQuestionStatus(q) {
    const ans = Array.isArray(q?.answers) ? q.answers : []
    if (ans.length === 0 || ans.some((a) => !a.status || a.status === 'unanswered')) {
      return 'unanswered'
    }
    if (ans.every((a) => a.status === 'correct')) return 'correct'
    if (ans.some((a) => a.status === 'incorrect')) return 'incorrect'
    return 'idontknow'
  }

  function getQuestionDotClass(q) {
    const status = getQuestionStatus(q)
    if (status === 'correct') return 'bg-[var(--accent-green)]'
    if (status === 'incorrect') return 'bg-[var(--accent-red)]'
    if (status === 'idontknow') return 'bg-[var(--accent-yellow)]'
    return 'bg-[var(--text-muted)]/40'
  }

  function getQuestionNavButtonStyle(q) {
    const status = getQuestionStatus(q)
    if (status === 'correct') {
      return 'background-color: color-mix(in srgb, var(--accent-green) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-green) 42%, transparent); color: var(--accent-green);'
    }
    if (status === 'incorrect') {
      return 'background-color: color-mix(in srgb, var(--accent-red) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 42%, transparent); color: var(--accent-red);'
    }
    if (status === 'idontknow') {
      return 'background-color: color-mix(in srgb, var(--accent-yellow) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-yellow) 42%, transparent); color: var(--accent-yellow);'
    }
    return ''
  }

  function getQuestionStatusLabel(q) {
    const status = getQuestionStatus(q)
    if (status === 'correct') return 'Benar'
    if (status === 'incorrect') return 'Salah'
    if (status === 'idontknow') return 'Dipandu'
    return 'Belum dijawab'
  }

  async function scrollToQuestion(idx) {
    activeQuestionIdx = idx
    if (isVirtualized) {
      windowStart = Math.max(0, idx - OVERSCAN_BEFORE)
      windowEnd = Math.min(questions.length - 1, idx + OVERSCAN_AFTER)
      if (questionsScrollEl) {
        const introOffset = introSectionEl ? introSectionEl.offsetHeight + CARD_GAP_PX : 0
        questionsScrollEl.scrollTop = introOffset + (layoutMetrics.offsets[idx] || 0)
      }
      await tick()
    }
    const el = document.getElementById(`practice-question-${idx}`)
    if (el) {
      el.scrollIntoView({ behavior: isVirtualized ? 'auto' : 'smooth', block: 'start' })
    }
  }

  function handleQuestionsScroll() {
    if (scrollRafId !== null) return
    scrollRafId = requestAnimationFrame(() => {
      scrollRafId = null
      updateViewportWindowFromScroll()
    })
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
          class="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>Katalog</span>
        </button>

        <h1 class="mt-1.5 text-base font-semibold text-[var(--text-primary)] truncate">
          {item?.meta?.title || 'Latihan Soal'}
        </h1>

        {#if item?.meta?.field || sourceNotes.length > 0}
          <div class="flex flex-wrap items-center gap-2 mt-1.5">
            {#if item?.meta?.field}
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                style={fieldStyle}
              >
                {item.meta.field}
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
        {/if}
      </div>

      <!-- Ringkasan Progres Soal -->
      <div class="flex items-center gap-3 shrink-0 pb-0.5">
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
  </header>

  <!-- Area Split: Navigasi Soal (Tetap / Tidak Ikut Scroll) + Daftar Soal (Scrollable) -->
  <div
    class="flex-1 min-h-0 flex {normalizedNavigatorPosition === 'right'
      ? 'flex-row-reverse'
      : 'flex-row'} overflow-hidden"
  >
    {#if questions.length > 0}
      <aside
        aria-label="Navigasi Soal"
        class="w-60 shrink-0 h-full overflow-y-auto bg-[var(--bg-secondary)]/45 {normalizedNavigatorPosition === 'right'
          ? 'border-l'
          : 'border-r'} border-[var(--border-color)] p-4 flex flex-col gap-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Navigasi Soal
          </span>
          <span class="text-[11px] font-mono text-[var(--text-muted)]">
            {questions.length}
          </span>
        </div>

        <div class="grid grid-cols-5 gap-1.5">
          {#each questions as q, idx (idx)}
            {@const isCurrent = activeQuestionIdx === idx}
            {@const status = getQuestionStatus(q)}
            <button
              type="button"
              onclick={() => scrollToQuestion(idx)}
              title={`Soal ${idx + 1} — ${getQuestionStatusLabel(q)}`}
              aria-label={`Lompat ke Soal ${idx + 1}`}
              aria-current={isCurrent ? 'true' : undefined}
              style={getQuestionNavButtonStyle(q)}
              class="relative h-8 rounded-md text-xs font-mono font-medium border flex items-center justify-center transition-colors cursor-pointer {status === 'unanswered'
                ? 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                : 'hover:brightness-110'} {isCurrent
                ? 'ring-1 ring-[var(--accent-blue)] ring-offset-1 ring-offset-[var(--bg-secondary)]'
                : ''}"
            >
              <span>{idx + 1}</span>
              <span
                class="absolute top-1 right-1 w-1.5 h-1.5 rounded-full {getQuestionDotClass(q)}"
              ></span>
            </button>
          {/each}
        </div>

        <div class="mt-auto pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-x-2 gap-y-1.5 text-[10px] text-[var(--text-muted)]">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--accent-green)]"></span>
            <span>Benar</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--accent-red)]"></span>
            <span>Salah</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--accent-yellow)]"></span>
            <span>Dipandu</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-[var(--text-muted)]/40"></span>
            <span>Belum</span>
          </span>
        </div>
      </aside>
    {/if}

    <!-- Konten Utama Soal (Scroll Independen + Virtualized Windowing) -->
    <div
      bind:this={questionsScrollEl}
      onscroll={handleQuestionsScroll}
      class="flex-1 min-w-0 h-full overflow-y-auto px-6 py-6"
    >
      <div class="max-w-4xl mx-auto pb-12">
        {#if introHtml}
          <section
            bind:this={introSectionEl}
            class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-5 mb-5"
          >
            <div class="note-wysiwyg-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
              {@html introHtml}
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
              Buat latihan baru atau impor berkas soal yang valid.
            </p>
          </div>
        {:else}
          <div class="flex flex-col">
            {#if topSpacerHeight > 0}
              <div aria-hidden="true" class="shrink-0" style={`height: ${topSpacerHeight}px;`}></div>
            {/if}

            <div class="space-y-5">
              {#each visibleQuestions as entry (entry.idx)}
                <div
                  use:observeVirtualCard={entry.idx}
                  style="contain: layout style;"
                >
                  <PracticeQuestionCard
                    question={entry.question}
                    index={entry.idx}
                    total={questions.length}
                    isEvaluating={Boolean(evaluatingMap[entry.idx])}
                    errorInfo={errorMap[entry.idx] || null}
                    onSubmit={(submitted) => handleSubmitQuestion(entry.idx, submitted)}
                    onReset={() => handleResetQuestion(entry.idx)}
                    {onOpenSettings}
                  />
                </div>
              {/each}
            </div>

            {#if bottomSpacerHeight > 0}
              <div aria-hidden="true" class="shrink-0" style={`height: ${bottomSpacerHeight}px;`}></div>
            {/if}
          </div>

          {#if stats.totalParts > 0 && stats.correctParts === stats.totalParts}
            <div
              class="mt-5 rounded-xl border p-4 flex items-center justify-between gap-4"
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
                class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-green)] text-[#1E222A] hover:brightness-110 transition-colors shrink-0"
              >
                Kembali ke Katalog
              </button>
            </div>
          {/if}
        {/if}
      </div>
    </div>
  </div>
</div>

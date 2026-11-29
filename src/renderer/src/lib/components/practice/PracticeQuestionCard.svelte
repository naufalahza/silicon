<script>
  import {
    CheckCircle2,
    XCircle,
    HelpCircle,
    Send,
    RotateCcw,
    Loader2,
    AlertTriangle,
    Settings
  } from 'lucide-svelte'
  import {
    getDifficultyMeta,
    getFieldBadgeStyle,
    renderPracticeMarkdown,
    renderInlineMarkdown
  } from './practiceUtils.js'

  let {
    question,
    index = 0,
    total = 1,
    isEvaluating = false,
    errorInfo = null,
    onSubmit = () => {},
    onReset = () => {},
    onOpenSettings = () => {}
  } = $props()

  let draftAnswers = $state([])

  const difficultyMeta = $derived(getDifficultyMeta(question?.difficulty || 2))
  const fieldStyle = $derived(getFieldBadgeStyle(question?.field || 'Umum'))
  const answers = $derived(Array.isArray(question?.answers) ? question.answers : [])
  const promptHtml = $derived(renderPracticeMarkdown(question?.prompt || ''))
  const renderedAnswersMeta = $derived.by(() =>
    answers.map((ans) => {
      const options =
        ans?.type === 'multiple_choice' && ans.options && typeof ans.options === 'object'
          ? Object.entries(ans.options).map(([optKey, optText]) => [
              optKey,
              renderInlineMarkdown(optText)
            ])
          : []
      const partEvaluated = Boolean(ans?.status && ans.status !== 'unanswered')
      const explanationHtml =
        partEvaluated && ans?.explanation ? renderPracticeMarkdown(ans.explanation) : ''
      return { options, explanationHtml }
    })
  )

  const isEvaluated = $derived(
    answers.length > 0 && answers.every((a) => a.status && a.status !== 'unanswered')
  )

  const overallStatus = $derived.by(() => {
    if (!isEvaluated) return 'unanswered'
    if (answers.every((a) => a.status === 'correct')) return 'correct'
    if (answers.some((a) => a.status === 'incorrect')) return 'incorrect'
    return 'idontknow'
  })

  // Sinkronkan draft jawaban lokal setiap kali data soal berubah atau direset
  $effect(() => {
    const currentAnswers = Array.isArray(question?.answers) ? question.answers : []
    draftAnswers = currentAnswers.map((ans) => {
      if (ans.type === 'numeric') {
        const isIdk = ans.status === 'idontknow'
        return {
          type: 'numeric',
          value: ans.value !== null && ans.value !== undefined ? String(ans.value) : '',
          idontknow: isIdk
        }
      }
      return {
        type: 'multiple_choice',
        selected: ans.selected || null
      }
    })
  })

  const canSubmit = $derived.by(() => {
    if (isEvaluating || isEvaluated || draftAnswers.length === 0) return false
    return draftAnswers.every((d) => {
      if (d.type === 'numeric') {
        return d.idontknow || String(d.value ?? '').trim() !== ''
      }
      return Boolean(d.selected)
    })
  })

  function selectMcOption(partIdx, optKey) {
    if (isEvaluated || isEvaluating) return
    draftAnswers = draftAnswers.map((d, i) =>
      i === partIdx ? { ...d, selected: optKey } : d
    )
  }

  function updateNumericValue(partIdx, rawVal) {
    if (isEvaluated || isEvaluating) return
    draftAnswers = draftAnswers.map((d, i) =>
      i === partIdx ? { ...d, value: rawVal, idontknow: false } : d
    )
  }

  function toggleNumericIdk(partIdx) {
    if (isEvaluated || isEvaluating) return
    draftAnswers = draftAnswers.map((d, i) =>
      i === partIdx ? { ...d, idontknow: !d.idontknow, value: !d.idontknow ? '' : d.value } : d
    )
  }

  function handleSubmit() {
    if (!canSubmit) return
    const payload = draftAnswers.map((d) => {
      if (d.type === 'numeric') {
        return d.idontknow
          ? { type: 'numeric', idontknow: true, value: null }
          : { type: 'numeric', idontknow: false, value: String(d.value ?? '').trim() }
      }
      return { type: 'multiple_choice', selected: d.selected }
    })
    onSubmit(payload)
  }

  function getCalloutMeta(status) {
    if (status === 'correct') {
      return {
        title: 'Jawaban Benar',
        colorVar: 'var(--accent-green)',
        icon: CheckCircle2
      }
    }
    if (status === 'incorrect') {
      return {
        title: 'Jawaban Kurang Tepat',
        colorVar: 'var(--accent-red)',
        icon: XCircle
      }
    }
    return {
      title: 'Pembahasan Konsep',
      colorVar: 'var(--accent-yellow)',
      icon: HelpCircle
    }
  }
</script>

<article
  id={`practice-question-${index}`}
  class="scroll-mt-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shadow-sm overflow-hidden transition-colors"
>
  <!-- Header Kartu Soal -->
  <header
    class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/45"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <span class="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
        Soal {index + 1}
      </span>

      {#if overallStatus === 'correct'}
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style="background-color: color-mix(in srgb, var(--accent-green) 14%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);"
        >
          <CheckCircle2 class="w-3 h-3" />
          Benar
        </span>
      {:else if overallStatus === 'incorrect'}
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style="background-color: color-mix(in srgb, var(--accent-red) 14%, transparent); color: var(--accent-red); border-color: color-mix(in srgb, var(--accent-red) 32%, transparent);"
        >
          <XCircle class="w-3 h-3" />
          Salah
        </span>
      {:else if overallStatus === 'idontknow'}
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style="background-color: color-mix(in srgb, var(--accent-yellow) 14%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 32%, transparent);"
        >
          <HelpCircle class="w-3 h-3" />
          Dipandu
        </span>
      {/if}
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <span
        class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium"
        style={difficultyMeta.badgeStyle}
        title={`${difficultyMeta.label} (${difficultyMeta.mode === 'masokis' ? 'Masokis' : 'Normal'})`}
      >
        Kesulitan: {difficultyMeta.level}
      </span>
      {#if question?.field}
        <span
          class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium max-w-[180px] truncate"
          style={fieldStyle}
          title={question.field}
        >
          {question.field}
        </span>
      {/if}
    </div>
  </header>

  <!-- Isi Pertanyaan (Markdown + KaTeX + Blok Kode) -->
  <div class="px-5 pt-4 pb-3">
    <div class="note-wysiwyg-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
      {@html promptHtml}
    </div>
  </div>

  <!-- Bagian Input Jawaban (Mendukung Single & Multi-Bagian) -->
  <div class="px-5 pb-4 space-y-4">
    {#each answers as ans, partIdx (partIdx)}
      {@const draft = draftAnswers[partIdx] || { type: ans.type, selected: null, value: '', idontknow: false }}
      {@const partEvaluated = ans.status && ans.status !== 'unanswered'}
      {@const renderMeta = renderedAnswersMeta[partIdx] || { options: [], explanationHtml: '' }}

      <div
        class={answers.length > 1
          ? 'rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)]/55 p-4 space-y-3'
          : 'space-y-2.5'}
      >
        {#if answers.length > 1}
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Bagian {partIdx + 1} · {ans.type === 'numeric' ? 'Isian Numerik' : 'Pilihan Ganda'}
            </span>
          </div>
        {/if}

        {#if ans.type === 'multiple_choice'}
          {@const optionEntries = renderMeta.options}
          {@const isIdkSelected = (partEvaluated ? ans.selected : draft.selected) === 'idontknow'}
          <div class="space-y-2">
            <div class="text-xs font-medium text-[var(--text-secondary)]">Pilih Satu:</div>
            <div class="grid grid-cols-1 gap-2">
              {#each optionEntries as [optKey, optHtml] (optKey)}
                {@const isSelected = (partEvaluated ? ans.selected : draft.selected) === optKey}
                {@const isCorrectSel = partEvaluated && isSelected && ans.status === 'correct'}
                {@const isIncorrectSel = partEvaluated && isSelected && ans.status === 'incorrect'}

                <button
                  type="button"
                  disabled={partEvaluated || isEvaluating}
                  onclick={() => selectMcOption(partIdx, optKey)}
                  class="group w-full flex items-start gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors duration-150 disabled:cursor-default
                    {isCorrectSel
                      ? 'border-[var(--accent-green)] bg-[var(--accent-green)]/12 text-[var(--text-primary)]'
                      : isIncorrectSel
                        ? 'border-[var(--accent-red)] bg-[var(--accent-red)]/12 text-[var(--text-primary)]'
                        : isSelected
                          ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/12 text-[var(--text-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-primary)]/70 hover:bg-[var(--bg-hover)] hover:border-[var(--text-muted)] text-[var(--text-primary)]'}"
                >
                  <span
                    class="shrink-0 mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md font-mono text-xs font-semibold border transition-colors
                      {isCorrectSel
                        ? 'bg-[var(--accent-green)] text-[#1E222A] border-[var(--accent-green)]'
                        : isIncorrectSel
                          ? 'bg-[var(--accent-red)] text-[#1E222A] border-[var(--accent-red)]'
                          : isSelected
                            ? 'bg-[var(--accent-blue)] text-[#1E222A] border-[var(--accent-blue)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)] group-hover:text-[var(--text-primary)]'}"
                  >
                    {optKey}
                  </span>
                  <div class="flex-1 min-w-0 text-[13.5px] leading-snug pt-0.5 practice-inline-prose">
                    {@html optHtml}
                  </div>
                </button>
              {/each}

              <!-- Opsi "Saya tidak tau" -->
              <button
                type="button"
                disabled={partEvaluated || isEvaluating}
                onclick={() => selectMcOption(partIdx, 'idontknow')}
                class="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg border border-dashed text-left text-xs transition-colors duration-150 disabled:cursor-default
                  {isIdkSelected
                    ? 'border-[var(--accent-yellow)] bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)] font-medium'
                    : 'border-[var(--border-color)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}"
              >
                <HelpCircle class="w-3.5 h-3.5 shrink-0" />
                <span>Saya tidak tau — tunjukkan pembahasan konsepnya</span>
              </button>
            </div>
          </div>
        {:else if ans.type === 'numeric'}
          <div class="space-y-2">
            {#if ans.hint}
              <label
                for={`num-input-${index}-${partIdx}`}
                class="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Petunjuk: <span class="text-[var(--text-primary)]">{ans.hint}</span>
              </label>
            {:else}
              <label
                for={`num-input-${index}-${partIdx}`}
                class="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Masukkan nilai jawaban numerik:
              </label>
            {/if}

            <div class="flex flex-wrap items-center gap-2">
              <input
                id={`num-input-${index}-${partIdx}`}
                type="text"
                inputmode="decimal"
                disabled={partEvaluated || isEvaluating || draft.idontknow}
                value={partEvaluated ? (ans.value ?? '') : draft.value}
                oninput={(e) => updateNumericValue(partIdx, e.currentTarget.value)}
                onkeydown={(e) => {
                  if (e.key === 'Enter' && canSubmit) handleSubmit()
                }}
                placeholder={draft.idontknow ? 'Dipilih: Saya tidak tau' : 'Contoh: 64 atau 3.14'}
                class="flex-1 min-w-[200px] px-3.5 py-2 rounded-lg border bg-[var(--bg-primary)] text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors disabled:opacity-70
                  {partEvaluated && ans.status === 'correct'
                    ? 'border-[var(--accent-green)]'
                    : partEvaluated && ans.status === 'incorrect'
                      ? 'border-[var(--accent-red)]'
                      : 'border-[var(--border-color)]'}"
              />

              <button
                type="button"
                disabled={partEvaluated || isEvaluating}
                onclick={() => toggleNumericIdk(partIdx)}
                class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed text-xs transition-colors disabled:cursor-default
                  {(partEvaluated ? ans.status === 'idontknow' : draft.idontknow)
                    ? 'border-[var(--accent-yellow)] bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)] font-medium'
                    : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}"
              >
                <HelpCircle class="w-3.5 h-3.5" />
                <span>Saya tidak tau</span>
              </button>
            </div>
          </div>
        {/if}

        <!-- Panel Penjelasan & Feedback Hasil Evaluasi -->
        {#if partEvaluated}
          {@const callout = getCalloutMeta(ans.status)}
          {@const CalloutIcon = callout.icon}
          <div
            class="mt-3 rounded-lg border p-4 space-y-2"
            style={`background-color: color-mix(in srgb, ${callout.colorVar} 10%, var(--bg-primary)); border-color: color-mix(in srgb, ${callout.colorVar} 34%, transparent);`}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-xs font-semibold" style={`color: ${callout.colorVar};`}>
                <CalloutIcon class="w-4 h-4 shrink-0" />
                <span>{callout.title}</span>
              </div>
              <div class="text-[11px] font-mono text-[var(--text-secondary)]">
                {#if ans.type === 'multiple_choice'}
                  Jawabanmu:
                  <span class="text-[var(--text-primary)] font-semibold">
                    {ans.selected === 'idontknow' ? 'Saya tidak tau' : ans.selected || '—'}
                  </span>
                {:else}
                  Jawabanmu:
                  <span class="text-[var(--text-primary)] font-semibold">
                    {ans.status === 'idontknow' ? 'Saya tidak tau' : ans.value ?? '—'}
                  </span>
                {/if}
              </div>
            </div>

            {#if renderMeta.explanationHtml}
              <div class="pt-1.5 border-t border-[var(--border-subtle)]/70">
                <div class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                  Penjelasan
                </div>
                <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                  {@html renderMeta.explanationHtml}
                </div>
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/each}

    <!-- Banner Error AI yang Transparan (Zero-Fallback) -->
    {#if errorInfo}
      <div
        class="rounded-lg border px-4 py-3 flex items-start gap-3"
        style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);"
      >
        <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
        <div class="flex-1 min-w-0 space-y-1.5">
          <div class="text-xs font-semibold text-[var(--accent-red)]">
            Evaluasi AI Gagal Dijalankan
          </div>
          <p class="text-xs text-[var(--text-primary)] leading-relaxed">
            {errorInfo.message || 'Terjadi kesalahan saat menghubungi layanan AI.'}
          </p>
          {#if errorInfo.needsSettings}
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
  </div>

  <!-- Footer Aksi Soal -->
  <footer
    class="flex items-center justify-between gap-3 px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/30"
  >
    <div class="text-[11px] text-[var(--text-muted)]">
      {#if isEvaluating}
        AI sedang memeriksa ketepatan jawaban dan menyusun pembahasan...
      {:else if isEvaluated}
        Hasil evaluasi telah tersimpan otomatis ke file latihan.
      {:else}
        Pilih atau isi semua bagian jawaban untuk dikirim ke evaluator AI.
      {/if}
    </div>

    <div class="flex items-center gap-2 shrink-0">
      {#if isEvaluated}
        <button
          type="button"
          onclick={onReset}
          disabled={isEvaluating}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-50"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Coba Ulang</span>
        </button>
      {:else}
        <button
          type="button"
          onclick={handleSubmit}
          disabled={!canSubmit}
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {#if isEvaluating}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Mengevaluasi...</span>
          {:else}
            <Send class="w-3.5 h-3.5" />
            <span>Kirim Jawaban</span>
          {/if}
        </button>
      {/if}
    </div>
  </footer>
</article>

<style>
  .practice-inline-prose :global(code) {
    font-family: var(--font-mono);
    font-size: 0.85em;
    padding: 0.1em 0.35em;
    border-radius: 4px;
    background-color: var(--bg-surface);
  }
  .practice-inline-prose :global(p) {
    margin: 0;
  }
</style>

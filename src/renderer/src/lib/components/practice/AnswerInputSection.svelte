<script>
  import {
    CheckCircle2,
    XCircle,
    Send,
    RotateCcw,
    Loader2,
    AlertTriangle,
    Settings,
    Hash,
    Type,
    FileCode2,
    Bold,
    Italic,
    Code,
    Sigma,
    List,
    Eye,
    PenLine
  } from 'lucide-svelte'
  import {
    isValidNumericInput,
    renderPracticeMarkdown,
    renderInlineMarkdown
  } from './practiceUtils.js'

  let {
    targetId = 'root',
    answer,
    draft = null,
    isEvaluating = false,
    errorInfo = null,
    submitLabel = 'Kirim Jawaban',
    onDraftChange = () => {},
    onSubmit = () => {},
    onReset = () => {},
    onOpenSettings = () => {}
  } = $props()

  // Mode editor untuk markdown_text: 'write' | 'preview'
  let mdTab = $state('write')
  let mdTextareaEl = $state(null)

  const answerType = $derived(answer?.type || 'short_text')
  const isEvaluated = $derived(Boolean(answer?.status && answer.status !== 'unanswered'))
  const isCorrect = $derived(answer?.status === 'correct')

  const renderedOptions = $derived.by(() => {
    if (answerType !== 'multiple_choice' || !answer?.options || typeof answer.options !== 'object') {
      return []
    }
    return Object.entries(answer.options).map(([optKey, optText]) => [
      optKey,
      renderInlineMarkdown(optText)
    ])
  })

  const explanationHtml = $derived(
    isEvaluated && answer?.explanation ? renderPracticeMarkdown(answer.explanation) : ''
  )

  const currentSelected = $derived(
    isEvaluated ? (answer?.selected || null) : (draft?.selected ?? answer?.selected ?? null)
  )

  const currentValue = $derived(
    isEvaluated
      ? answer?.value !== null && answer?.value !== undefined
        ? String(answer.value)
        : ''
      : draft?.value !== null && draft?.value !== undefined
        ? String(draft.value)
        : answer?.value !== null && answer?.value !== undefined
          ? String(answer.value)
          : ''
  )

  const currentWorkingProcess = $derived(
    answerType === 'markdown_text'
      ? ''
      : isEvaluated
        ? String(answer?.working_process ?? answer?.workingProcess ?? '')
        : draft?.working_process !== undefined
          ? String(draft.working_process)
          : String(answer?.working_process ?? answer?.workingProcess ?? '')
  )

  const markdownPreviewHtml = $derived(
    answerType === 'markdown_text' && (isEvaluated || mdTab === 'preview') && currentValue.trim()
      ? renderPracticeMarkdown(currentValue)
      : ''
  )

  const numericHasInvalidChars = $derived(
    answerType === 'numeric' &&
      !isEvaluated &&
      currentValue.trim().length > 0 &&
      !isValidNumericInput(currentValue)
  )

  const canSubmit = $derived.by(() => {
    if (isEvaluating || isEvaluated) return false
    if (answerType === 'multiple_choice') {
      return Boolean(currentSelected)
    }
    if (answerType === 'numeric') {
      return isValidNumericInput(currentValue)
    }
    return currentValue.trim().length > 0
  })

  function handleSelectOption(optKey) {
    if (isEvaluated || isEvaluating) return
    onDraftChange(targetId, {
      ...(draft && typeof draft === 'object' ? draft : {}),
      type: 'multiple_choice',
      selected: optKey
    })
  }

  function handleTextChange(rawVal) {
    if (isEvaluated || isEvaluating) return
    onDraftChange(targetId, {
      ...(draft && typeof draft === 'object' ? draft : {}),
      type: answerType,
      value: rawVal
    })
  }

  function handleWorkingProcessChange(rawVal) {
    if (isEvaluated || isEvaluating || answerType === 'markdown_text') return
    onDraftChange(targetId, {
      ...(draft && typeof draft === 'object' ? draft : {}),
      type: answerType,
      ...(answerType === 'multiple_choice' ? { selected: currentSelected } : { value: currentValue }),
      working_process: rawVal
    })
  }

  function insertMarkdownSnippet(before, after = '', placeholder = '') {
    if (isEvaluated || isEvaluating) return
    mdTab = 'write'
    const current = currentValue
    const el = mdTextareaEl
    if (!el) {
      handleTextChange(`${current}${before}${placeholder}${after}`)
      return
    }
    const start = el.selectionStart ?? current.length
    const end = el.selectionEnd ?? current.length
    const selected = current.slice(start, end) || placeholder
    const next = `${current.slice(0, start)}${before}${selected}${after}${current.slice(end)}`
    handleTextChange(next)
    requestAnimationFrame(() => {
      if (!mdTextareaEl) return
      mdTextareaEl.focus()
      const cursorStart = start + before.length
      const cursorEnd = cursorStart + selected.length
      mdTextareaEl.setSelectionRange(cursorStart, cursorEnd)
    })
  }

  function handleSubmit() {
    if (!canSubmit) return
    const cleanProcess = answerType !== 'markdown_text' ? currentWorkingProcess.trim() : ''
    if (answerType === 'multiple_choice') {
      onSubmit(targetId, {
        targetId,
        type: 'multiple_choice',
        selected: currentSelected,
        ...(cleanProcess ? { working_process: cleanProcess } : {})
      })
      return
    }
    onSubmit(targetId, {
      targetId,
      type: answerType,
      value: answerType === 'markdown_text' ? currentValue : currentValue.trim(),
      ...(cleanProcess ? { working_process: cleanProcess } : {})
    })
  }
</script>

<div class="space-y-3">
  <!-- 1. PILIHAN GANDA (5 OPSI A-E, TANPA SAYA TIDAK TAU) -->
  {#if answerType === 'multiple_choice'}
    <div class="space-y-2">
      <div class="text-xs font-medium text-[var(--text-secondary)]">
        Pilih satu jawaban yang paling tepat:
      </div>
      <div class="grid grid-cols-1 gap-2">
        {#each renderedOptions as [optKey, optHtml] (optKey)}
          {@const isSelected = currentSelected === optKey}
          {@const isCorrectSel = isEvaluated && isSelected && isCorrect}
          {@const isIncorrectSel = isEvaluated && isSelected && !isCorrect}

          <button
            type="button"
            disabled={isEvaluated || isEvaluating}
            onclick={() => handleSelectOption(optKey)}
            class="group w-full flex items-start gap-3 px-3.5 py-2.5 rounded-lg border text-left transition-colors duration-150 disabled:cursor-default
              {isCorrectSel
                ? 'border-[var(--accent-green)] bg-[var(--accent-green)]/12 text-[var(--text-primary)]'
                : isIncorrectSel
                  ? 'border-[var(--accent-red)] bg-[var(--accent-red)]/12 text-[var(--text-primary)]'
                  : isSelected
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/12 text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-primary)]/75 hover:bg-[var(--bg-hover)] hover:border-[var(--text-muted)] text-[var(--text-primary)]'}"
          >
            <span
              class="shrink-0 mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-md font-sans text-xs font-semibold border transition-colors
                {isCorrectSel
                  ? 'bg-[var(--accent-green)] text-[var(--on-accent)] border-[var(--accent-green)]'
                  : isIncorrectSel
                    ? 'bg-[var(--accent-red)] text-[var(--on-accent)] border-[var(--accent-red)]'
                    : isSelected
                      ? 'bg-[var(--accent-blue)] text-[var(--on-accent)] border-[var(--accent-blue)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)] group-hover:text-[var(--text-primary)]'}"
            >
              {optKey}
            </span>
            <div class="flex-1 min-w-0 text-[13.5px] leading-snug pt-0.5 practice-inline-prose">
              {@html optHtml}
            </div>
          </button>
        {/each}
      </div>
    </div>

  <!-- 2. ISIAN BILANGAN -->
  {:else if answerType === 'numeric'}
    <div class="space-y-1.5">
      <label
        for={`ans-num-${targetId}`}
        class="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
      >
        <Hash class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
        {#if answer?.hint}
          <span>Petunjuk: <span class="text-[var(--text-primary)]">{answer.hint}</span></span>
        {:else}
          <span>Masukkan jawaban berupa bilangan:</span>
        {/if}
      </label>

      <div class="relative">
        <input
          id={`ans-num-${targetId}`}
          type="text"
          inputmode="decimal"
          disabled={isEvaluated || isEvaluating}
          value={currentValue}
          oninput={(e) => handleTextChange(e.currentTarget.value)}
          onkeydown={(e) => {
            if (e.key === 'Enter' && canSubmit) handleSubmit()
          }}
          placeholder="Contoh: 6, -3.14, atau 3/2"
          class="w-full px-3.5 py-2 rounded-lg border bg-[var(--bg-primary)] text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors disabled:opacity-80
            {isEvaluated && isCorrect
              ? 'border-[var(--accent-green)]'
              : isEvaluated && !isCorrect
                ? 'border-[var(--accent-red)]'
                : numericHasInvalidChars
                  ? 'border-[var(--accent-yellow)]'
                  : 'border-[var(--border-color)]'}"
        />
      </div>

      {#if numericHasInvalidChars}
        <p class="text-[11px] text-[var(--accent-yellow)]">
          Masukkan bilangan valid (bilangan bulat, desimal seperti 3.14, notasi ilmiah 1e-3, atau pecahan sederhana seperti 3/2).
        </p>
      {/if}
    </div>

  <!-- 3. ISIAN SINGKAT -->
  {:else if answerType === 'short_text'}
    <div class="space-y-1.5">
      <label
        for={`ans-short-${targetId}`}
        class="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
      >
        <Type class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
        {#if answer?.hint}
          <span>Petunjuk: <span class="text-[var(--text-primary)]">{answer.hint}</span></span>
        {:else}
          <span>Masukkan jawaban singkat:</span>
        {/if}
      </label>

      <input
        id={`ans-short-${targetId}`}
        type="text"
        disabled={isEvaluated || isEvaluating}
        value={currentValue}
        oninput={(e) => handleTextChange(e.currentTarget.value)}
        onkeydown={(e) => {
          if (e.key === 'Enter' && canSubmit) handleSubmit()
        }}
        placeholder="Tulis jawaban singkatmu di sini..."
        class="w-full px-3.5 py-2 rounded-lg border bg-[var(--bg-primary)] text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors disabled:opacity-80
          {isEvaluated && isCorrect
            ? 'border-[var(--accent-green)]'
            : isEvaluated && !isCorrect
              ? 'border-[var(--accent-red)]'
              : 'border-[var(--border-color)]'}"
      />
    </div>

  <!-- 4. TEKS MARKDOWN -->
  {:else}
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label
          for={`ans-md-${targetId}`}
          class="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]"
        >
          <FileCode2 class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
          {#if answer?.hint}
            <span>Petunjuk: <span class="text-[var(--text-primary)]">{answer.hint}</span></span>
          {:else}
            <span>Tulis jawaban dalam format Markdown (mendukung rumus $LaTeX$ &amp; blok kode):</span>
          {/if}
        </label>

        {#if !isEvaluated}
          <div class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-0.5 text-[11px]">
            <button
              type="button"
              onclick={() => (mdTab = 'write')}
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors
                {mdTab === 'write'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
            >
              <PenLine class="w-3 h-3" />
              <span>Tulis</span>
            </button>
            <button
              type="button"
              onclick={() => (mdTab = 'preview')}
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors
                {mdTab === 'preview'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
            >
              <Eye class="w-3 h-3" />
              <span>Pratinjau</span>
            </button>
          </div>
        {/if}
      </div>

      {#if isEvaluated}
        <!-- Tampilan jawaban Markdown pelajar yang sudah dievaluasi -->
        <div
          class="rounded-lg border p-3.5 bg-[var(--bg-primary)]/80 space-y-1.5
            {isCorrect ? 'border-[var(--accent-green)]/50' : 'border-[var(--accent-red)]/50'}"
        >
          <div class="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Jawabanmu
          </div>
          {#if markdownPreviewHtml}
            <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
              {@html markdownPreviewHtml}
            </div>
          {:else}
            <p class="text-xs italic text-[var(--text-muted)]">(Kosong)</p>
          {/if}
        </div>
      {:else}
        <div
          class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)] transition-colors"
        >
          {#if mdTab === 'write'}
            <!-- Mini Markdown Toolbar -->
            <div
              class="flex flex-wrap items-center gap-1 px-2.5 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/45"
            >
              <button
                type="button"
                title="Tebal (**teks**)"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('**', '**', 'teks tebal')}
                class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Bold class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Miring (*teks*)"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('*', '*', 'teks miring')}
                class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Italic class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Kode inline (`kode`)"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('`', '`', 'kode')}
                class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Code class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Blok kode"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('\n```\n', '\n```\n', '// kode')}
                class="px-1.5 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                {'</>'}
              </button>
              <span class="w-px h-4 bg-[var(--border-subtle)] mx-0.5"></span>
              <button
                type="button"
                title="Rumus LaTeX inline ($...$)"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('$', '$', '\\Theta(n \\lg n)')}
                class="inline-flex items-center gap-1 px-1.5 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Sigma class="w-3.5 h-3.5" />
                <span>$..$</span>
              </button>
              <button
                type="button"
                title="Rumus LaTeX blok ($$...$$)"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('\n$$\n', '\n$$\n', 'T(n) = 2T(n/2) + \\Theta(n)')}
                class="px-1.5 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                $$
              </button>
              <span class="w-px h-4 bg-[var(--border-subtle)] mx-0.5"></span>
              <button
                type="button"
                title="Daftar poin"
                disabled={isEvaluating}
                onclick={() => insertMarkdownSnippet('\n- ', '', 'Poin argumen')}
                class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <List class="w-3.5 h-3.5" />
              </button>
            </div>

            <textarea
              bind:this={mdTextareaEl}
              id={`ans-md-${targetId}`}
              rows="6"
              disabled={isEvaluating}
              value={currentValue}
              oninput={(e) => handleTextChange(e.currentTarget.value)}
              placeholder="Tuliskan penjelasan, langkah pembuktian, atau analisis jawabanmu dengan Markdown dan $LaTeX$..."
              class="w-full min-h-[140px] max-h-[420px] resize-y px-3.5 py-2.5 bg-transparent text-[13.5px] font-mono leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-70"
            ></textarea>
          {:else}
            <div class="min-h-[140px] px-4 py-3">
              {#if markdownPreviewHtml}
                <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                  {@html markdownPreviewHtml}
                </div>
              {:else}
                <p class="text-xs italic text-[var(--text-muted)]">
                  Belum ada teks untuk dipratinjau. Kembali ke tab Tulis untuk menulis jawaban Markdown.
                </p>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  <!-- RUANG PROSES BERPIKIR OPSIONAL (UNTUK SOAL NON-TEKS PANJANG) -->
  {#if answerType !== 'markdown_text' && !isEvaluated}
    <div class="space-y-1.5 pt-1">
      <label
        for={`ans-proc-${targetId}`}
        class="block text-xs font-medium text-[var(--text-secondary)]"
      >
        Proses Berpikir / Langkah Penyelesaian (Opsional)
      </label>
      <textarea
        id={`ans-proc-${targetId}`}
        rows="3"
        disabled={isEvaluating}
        value={currentWorkingProcess}
        oninput={(e) => handleWorkingProcessChange(e.currentTarget.value)}
        placeholder="Tuliskan diketahui, ditanya, dan langkah penyelesaianmu agar evaluator AI dapat menilai alur berpikirmu (opsional)..."
        class="w-full min-h-[76px] max-h-[220px] resize-y px-3.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[13px] font-sans leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors disabled:opacity-70"
      ></textarea>
    </div>
  {/if}

  <!-- PANEL HASIL EVALUASI & PEMBAHASAN (HANYA BENAR / KURANG TEPAT) -->
  {#if isEvaluated}
    {@const accentVar = isCorrect ? 'var(--accent-green)' : 'var(--accent-red)'}
    <div
      class="rounded-lg border p-4 space-y-2.5"
      style={`background-color: color-mix(in srgb, ${accentVar} 9%, var(--bg-primary)); border-color: color-mix(in srgb, ${accentVar} 34%, transparent);`}
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs font-semibold" style={`color: ${accentVar};`}>
          {#if isCorrect}
            <CheckCircle2 class="w-4 h-4 shrink-0" />
            <span>Jawaban Benar</span>
          {:else}
            <XCircle class="w-4 h-4 shrink-0" />
            <span>Jawaban Kurang Tepat</span>
          {/if}
        </div>

        {#if answerType !== 'markdown_text'}
          <div class="text-[11px] font-sans text-[var(--text-secondary)]">
            Jawabanmu:
            <span class="text-[var(--text-primary)] font-semibold">
              {answerType === 'multiple_choice'
                ? answer?.selected || '—'
                : answer?.value ?? '—'}
            </span>
          </div>
        {/if}
      </div>

      {#if answerType !== 'markdown_text' && currentWorkingProcess.trim()}
        <div class="pt-2 border-t border-[var(--border-subtle)]/70">
          <div class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
            Proses Berpikir Pelajar
          </div>
          <div class="text-xs font-sans text-[var(--text-secondary)] whitespace-pre-wrap break-words leading-relaxed">
            {currentWorkingProcess}
          </div>
        </div>
      {/if}

      {#if explanationHtml}
        <div class="pt-2 border-t border-[var(--border-subtle)]/70">
          <div class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
            Pembahasan
          </div>
          <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
            {@html explanationHtml}
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- BANNER ERROR AI TRANSPARAN (ZERO-FALLBACK) -->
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

  <!-- AKSI PER BAGIAN JAWABAN -->
  <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
    <div class="text-[11px] text-[var(--text-muted)]">
      {#if isEvaluating}
        Evaluator AI sedang memeriksa jawaban dan menyusun pembahasan...
      {:else if isEvaluated}
        Evaluasi tersimpan otomatis ke berkas latihan.
      {:else if answerType === 'numeric'}
        Jawaban bilangan diverifikasi secara komputasional oleh evaluator AI.
      {:else if answerType === 'markdown_text'}
        Gunakan tab Pratinjau untuk memastikan format Markdown &amp; rumus terbaca rapi.
      {:else}
        Isi atau pilih jawaban lalu kirim untuk dievaluasi.
      {/if}
    </div>

    <div class="flex items-center gap-2 shrink-0">
      {#if isEvaluated}
        <button
          type="button"
          onclick={() => onReset(targetId)}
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
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {#if isEvaluating}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Mengevaluasi...</span>
          {:else}
            <Send class="w-3.5 h-3.5" />
            <span>{submitLabel}</span>
          {/if}
        </button>
      {/if}
    </div>
  </div>
</div>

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

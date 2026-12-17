<script>
  import {
    Bug,
    Unlock,
    Lock,
    Check,
    Lightbulb,
    AlertTriangle,
    Settings,
    CheckCircle2,
    XCircle,
    Loader2
  } from 'lucide-svelte'
  import { renderPracticeMarkdown, renderInlineMarkdown } from './practiceUtils.js'
  import LiveMarkdownEditor from '../LiveMarkdownEditor.svelte'

  let {
    bugIdentification,
    bugOptionEntries = [],
    bugSelectedOption = $bindable(null),
    bugAnswerText = $bindable(''),
    bugPreviewMode = $bindable('write'),
    isEvaluatingBug = false,
    bugEvalError = $bindable(null),
    cardEl = $bindable(null),
    onEvaluate = () => {},
    onOpenSettings = () => {}
  } = $props()

  const isBugCorrect = $derived(
    Boolean(bugIdentification?.status === 'correct' || bugIdentification?.unlocked)
  )
  const isBugIncorrect = $derived(
    Boolean(bugIdentification?.status === 'incorrect' && !bugIdentification?.unlocked)
  )
</script>

<div
  bind:this={cardEl}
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
        if (e.key === 'Enter' && !isBugCorrect) onEvaluate()
      }}
      class="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-75"
    />
  {:else}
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
        <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)] transition-colors">
          <LiveMarkdownEditor
            bind:value={bugAnswerText}
            disabled={isEvaluatingBug}
            minRows={4}
            maxRows={10}
            ariaLabel="Identifikasi bug dalam format Markdown"
            placeholder="Jelaskan baris/bagian kode mana yang bermasalah dan mengapa menyebabkan hasil salah (mendukung Markdown & $LaTeX$)..."
          />
        </div>
      {/if}
    </div>
  {/if}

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

  {#if !isBugCorrect}
    <div class="flex items-center justify-end pt-0.5">
      <button
        type="button"
        onclick={onEvaluate}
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

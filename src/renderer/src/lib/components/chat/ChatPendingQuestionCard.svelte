<script>
  import { ChevronDown, ChevronUp, CornerDownLeft } from 'lucide-svelte'
  import { renderChatMarkdown, renderChatInlineMarkdown } from './chatHelpers.js'
  import LiveMarkdownEditor from '../LiveMarkdownEditor.svelte'

  let {
    pendingQuestion,
    isMinimized = false,
    isSidebarMode = false,
    isBusy = false,
    customAnswerInput = $bindable(''),
    probingWorkingProcessInput = $bindable(''),
    onExpand = () => {},
    onMinimize = () => {},
    onSelectOption = () => {},
    onSelectIDontKnow = () => {},
    onSubmitCustomAnswer = () => {}
  } = $props()
</script>

{#if isMinimized}
  <button
    type="button"
    onclick={onExpand}
    aria-label="Tampilkan permintaan jawaban pilihan ganda"
    class="w-full rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)]/70 px-3.5 py-2.5 shadow-lg transition-colors flex items-center justify-between gap-3 text-left"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <span
        class="inline-flex items-center text-[11px] font-sans uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-blue)] shrink-0"
      >
        {pendingQuestion.badge || 'Pertanyaan'}
      </span>
      <span class="text-xs font-sans text-[var(--text-secondary)] truncate">
        {String(pendingQuestion.prompt || '').replace(/\s+/g, ' ').trim()}
      </span>
    </div>
    <span class="inline-flex items-center gap-1 text-xs font-sans font-medium text-[var(--accent-blue)] shrink-0">
      <span>Tampilkan</span>
      <ChevronUp class="w-3.5 h-3.5" />
    </span>
  </button>
{:else}
  <div
    class="rounded-xl bg-[var(--bg-secondary)] p-4 shadow-2xl flex flex-col gap-3 max-h-[70vh] overflow-hidden"
  >
    <div class="flex items-center justify-between gap-2 shrink-0">
      {#if pendingQuestion.badge}
        <span
          class="inline-flex items-center text-[11px] font-sans uppercase tracking-wider px-2.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-blue)]"
        >
          {pendingQuestion.badge}
        </span>
      {:else}
        <span></span>
      {/if}
      <button
        type="button"
        onclick={onMinimize}
        title="Perkecil kartu pertanyaan"
        aria-label="Perkecil kartu pertanyaan"
        class="inline-flex items-center justify-center p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <ChevronDown class="w-4 h-4" />
      </button>
    </div>

    <div class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-0.5">
      <div class="ai-markdown ai-markdown-compact w-full min-w-0 text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
        {@html renderChatMarkdown(pendingQuestion.prompt)}
      </div>

      {#if Array.isArray(pendingQuestion.options) && pendingQuestion.options.length > 0}
        <div class="flex flex-col gap-1.5">
          {#each pendingQuestion.options as opt (opt.key)}
            <button
              type="button"
              onclick={() => onSelectOption(opt)}
              disabled={isBusy}
              class="group w-full text-left rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] px-3.5 py-2.5 transition-all flex items-center gap-3 focus:outline-none disabled:opacity-50"
            >
              {#if pendingQuestion.kind === 'probing'}
                <span
                  class="w-6 h-6 rounded text-xs font-sans font-semibold flex items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)] group-hover:bg-[var(--accent-blue)] group-hover:text-[var(--on-accent)] transition-colors shrink-0"
                >
                  {opt.key}
                </span>
              {/if}
              <div class="min-w-0 flex-1">
                <div class="ai-markdown-inline text-sm font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug break-words">
                  {@html renderChatInlineMarkdown(opt.title)}
                </div>
                {#if pendingQuestion.kind !== 'probing' && opt.description}
                  <div class="ai-markdown-inline text-xs font-sans text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                    {@html renderChatInlineMarkdown(opt.description)}
                  </div>
                {/if}
              </div>
            </button>
          {/each}

          {#if pendingQuestion.showIDontKnow}
            <button
              type="button"
              onclick={onSelectIDontKnow}
              disabled={isBusy}
              class="w-full text-left rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-hover)] px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 text-sm font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <span>Saya belum tahu bagian ini</span>
              {#if !isSidebarMode}
                <span class="text-xs font-sans text-[var(--text-muted)]">Identifikasi sebagai fokus dasar</span>
              {/if}
            </button>
          {/if}
        </div>
      {/if}

      {#if pendingQuestion.kind === 'probing'}
        <div class="space-y-1">
          <label
            for="probing-working-process"
            class="block text-[11px] font-sans text-[var(--text-secondary)]"
          >
            Proses Berpikir (Opsional)
          </label>
          <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)] transition-colors">
            <LiveMarkdownEditor
              id="probing-working-process"
              bind:value={probingWorkingProcessInput}
              disabled={isBusy}
              minRows={2}
              maxRows={10}
              ariaLabel="Proses Berpikir"
              placeholder="Tuliskan diketahui, ditanya, dan langkah penyelesaianmu sebelum memilih jawaban (mendukung Markdown & $LaTeX$)..."
            />
          </div>
        </div>
      {/if}

      {#if pendingQuestion.allowCustom}
        <form onsubmit={onSubmitCustomAnswer} class="mt-0.5">
          <div
            class="h-11 flex items-center rounded-lg bg-[var(--bg-primary)] transition-colors {customAnswerInput.trim() ? 'pr-2' : ''}"
          >
            <input
              type="text"
              bind:value={customAnswerInput}
              disabled={isBusy}
              placeholder={pendingQuestion.customPlaceholder || 'Tulis pilihan custom..'}
              class="flex-1 min-w-0 h-full bg-transparent pl-3.5 {customAnswerInput.trim() ? 'pr-2' : 'pr-3.5'} text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
            />
            {#if customAnswerInput.trim()}
              <button
                type="submit"
                disabled={isBusy}
                class="inline-flex items-center gap-1 px-2.5 h-6 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
              >
                <span>Kirim</span>
                <CornerDownLeft class="w-3 h-3" />
              </button>
            {/if}
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

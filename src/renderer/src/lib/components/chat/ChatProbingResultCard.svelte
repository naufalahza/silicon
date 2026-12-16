<script>
  import { Check, CheckCircle2, XCircle, HelpCircle } from 'lucide-svelte'
  import { renderChatMarkdown, renderChatInlineMarkdown } from './chatHelpers.js'

  let { result } = $props()

  let outcome = $derived(result?.outcome || 'answered')
</script>

<div class="w-full rounded-xl bg-[var(--bg-surface)] p-4 shadow-sm flex flex-col gap-3">
  <div class="flex items-center justify-between gap-2 flex-wrap">
    <span class="text-[11px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
      {result.badge || 'Pertanyaan Probing'}
    </span>
    {#if outcome === 'correct'}
      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--accent-green)]">
        <CheckCircle2 class="w-3 h-3" />
        <span>Benar</span>
      </span>
    {:else if outcome === 'incorrect'}
      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--accent-red)]">
        <XCircle class="w-3 h-3" />
        <span>Kurang Tepat</span>
      </span>
    {:else if outcome === 'idontknow'}
      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-yellow)_10%,transparent)] text-[var(--accent-yellow)]">
        <HelpCircle class="w-3 h-3" />
        <span>Belum Tahu</span>
      </span>
    {:else}
      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)]">
        <Check class="w-3 h-3" />
        <span>Terjawab</span>
      </span>
    {/if}
  </div>

  <div class="ai-markdown ai-markdown-compact text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
    {@html renderChatMarkdown(result.prompt)}
  </div>

  {#if Array.isArray(result.options) && result.options.length > 0}
    <div class="flex flex-col gap-1.5">
      {#each result.options as opt (opt.key)}
        {@const isCorrectOpt = Boolean(result.correctKey && opt.key === result.correctKey)}
        {@const isSelectedOpt = opt.key === result.selectedKey}
        {@const isWrongSelected = isSelectedOpt && !isCorrectOpt && Boolean(result.correctKey)}
        {@const isNeutralSelected = isSelectedOpt && !result.correctKey}
        <div
          class="w-full rounded-lg px-3 py-2 flex items-center justify-between gap-2.5 transition-colors {isCorrectOpt
            ? ' bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)]'
            : isWrongSelected
              ? ' bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)]'
              : isNeutralSelected
                ? ' bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)]'
                : ' bg-[var(--bg-secondary)] opacity-75'}"
        >
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            {#if result.kind === 'probing'}
              <span
                class="w-6 h-6 rounded text-xs font-sans font-semibold flex items-center justify-center shrink-0 {isCorrectOpt
                  ? 'bg-[var(--accent-green)] text-[var(--on-accent)]'
                  : isWrongSelected
                    ? 'bg-[var(--accent-red)] text-[var(--on-accent)]'
                    : isNeutralSelected
                      ? 'bg-[var(--accent-blue)] text-[var(--on-accent)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
              >
                {opt.key}
              </span>
            {/if}
            <div class="min-w-0 flex-1">
              <div
                class="ai-markdown-inline text-sm font-sans leading-snug break-words {isCorrectOpt || isWrongSelected || isNeutralSelected
                  ? 'text-[var(--text-primary)] font-medium'
                  : 'text-[var(--text-secondary)]'}"
              >
                {@html renderChatInlineMarkdown(opt.title)}
              </div>
              {#if result.kind !== 'probing' && opt.description}
                <div class="ai-markdown-inline text-xs font-sans text-[var(--text-muted)] mt-0.5 leading-snug break-words">
                  {@html renderChatInlineMarkdown(opt.description)}
                </div>
              {/if}
            </div>
          </div>

          {#if isCorrectOpt}
            <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-green)] shrink-0">
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>{isSelectedOpt ? 'Benar' : 'Jawaban Benar'}</span>
            </span>
          {:else if isWrongSelected}
            <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-red)] shrink-0">
              <XCircle class="w-3.5 h-3.5" />
              <span>Pilihan Anda</span>
            </span>
          {:else if isNeutralSelected}
            <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-blue)] shrink-0">
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Dipilih</span>
            </span>
          {/if}
        </div>
      {/each}

      {#if result.showIDontKnow || result.selectedKey === 'idontknow'}
        {@const isIdkSelected = result.selectedKey === 'idontknow'}
        <div
          class="w-full rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {isIdkSelected
            ? ' bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs'
            : ' bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-75'}"
        >
          <div class="flex items-center gap-2 min-w-0">
            <HelpCircle class="w-3.5 h-3.5 shrink-0 {isIdkSelected ? 'text-[var(--accent-yellow)]' : 'text-[var(--text-muted)]'}" />
            <span class="truncate">Saya belum tahu bagian ini</span>
          </div>
          {#if isIdkSelected}
            <span class="text-[10px] font-sans font-medium text-[var(--accent-yellow)] shrink-0">
              Dipilih
            </span>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  {#if result.selectedKey === 'custom' && result.selectedText}
    <div
      class="w-full rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {outcome === 'correct'
        ? ' bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--text-primary)]'
        : outcome === 'incorrect'
          ? ' bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--text-primary)]'
          : ' bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--text-primary)]'}"
    >
      <span class="ai-markdown-inline min-w-0 break-words">Jawaban Anda: {@html renderChatInlineMarkdown(result.selectedText)}</span>
      {#if outcome === 'correct'}
        <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
      {:else if outcome === 'incorrect'}
        <XCircle class="w-3.5 h-3.5 text-[var(--accent-red)] shrink-0" />
      {:else}
        <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-blue)] shrink-0">
          <CheckCircle2 class="w-3.5 h-3.5" />
          <span>Dijawab</span>
        </span>
      {/if}
    </div>
  {/if}

  {#if result.workingProcess}
    <div class="rounded-lg bg-[var(--bg-primary)]/75 border border-[var(--border-color)]/60 px-3 py-2 space-y-1">
      <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
        Proses Berpikir Pelajar
      </div>
      <div class="text-xs font-sans text-[var(--text-secondary)] whitespace-pre-wrap break-words leading-relaxed">
        {result.workingProcess}
      </div>
    </div>
  {/if}

  {#if result.explanation}
    <div class="ai-markdown ai-markdown-compact pt-2.5 text-[13px] font-sans text-[var(--text-secondary)] leading-relaxed break-words">
      {@html renderChatMarkdown(result.explanation)}
    </div>
  {/if}
</div>

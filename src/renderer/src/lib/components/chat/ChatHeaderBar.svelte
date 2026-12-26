<script>
  import { Sparkles, ArrowUpRight, Plus, Trash2, Maximize2, Minimize2, X } from 'lucide-svelte'
  import AcpAgentIcon from '../AcpAgentIcon.svelte'

  let {
    activeExternalAgent = null,
    headerTitle = 'Thread Baru',
    proposedFieldName = '',
    linkedTopicName = null,
    isBusy = false,
    isConfirmingPlan = false,
    isTabMode = false,
    isExpanded = false,
    showClearSession = false,
    canClearSession = false,
    onConfirmPlan = () => {},
    onNewThread = () => {},
    onClearSession = () => {},
    onToggleExpand = () => {},
    onClose = () => {}
  } = $props()
</script>

<div
  class="h-9 px-3 bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0 select-none"
>
  <div class="flex items-center gap-2 flex-1 min-w-0">
    {#if activeExternalAgent}
      <AcpAgentIcon
        agent={activeExternalAgent}
        sizeClass="w-3.5 h-3.5"
        fallbackClass="text-[var(--text-primary)]"
      />
    {:else}
      <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
    {/if}
    <span
      class="flex-1 min-w-0 text-[13px] font-sans font-medium text-[var(--text-primary)] overflow-hidden whitespace-nowrap thread-title-fade"
      title={headerTitle}
    >
      {headerTitle}
    </span>
  </div>

  <div class="flex items-center gap-1 shrink-0">
    {#if proposedFieldName && !linkedTopicName}
      <button
        type="button"
        onclick={() => onConfirmPlan(proposedFieldName)}
        disabled={isBusy}
        class="inline-flex items-center gap-1 px-2 py-0.5 mr-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        <span>{isConfirmingPlan ? 'Membuat...' : 'Buat Bidang'}</span>
        <ArrowUpRight class="w-3 h-3" />
      </button>
    {/if}

    {#if showClearSession}
      <button
        type="button"
        onclick={onClearSession}
        disabled={isBusy || !canClearSession}
        title="Bersihkan Sesi"
        aria-label="Bersihkan Sesi"
        class="p-1 rounded bg-transparent text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors"
      >
        <Trash2 class="w-3.5 h-3.5" />
      </button>
    {:else}
      <button
        type="button"
        onclick={onNewThread}
        disabled={isBusy}
        title="Thread Baru"
        aria-label="Thread Baru"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors"
      >
        <Plus class="w-3.5 h-3.5" />
      </button>
    {/if}

    {#if !isTabMode}
      <button
        type="button"
        onclick={onToggleExpand}
        title={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
        aria-label={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        {#if isExpanded}
          <Minimize2 class="w-3.5 h-3.5" />
        {:else}
          <Maximize2 class="w-3.5 h-3.5" />
        {/if}
      </button>

      <button
        type="button"
        onclick={onClose}
        title="Tutup Chat AI"
        aria-label="Tutup Chat AI"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    {/if}
  </div>
</div>

<style>
  .thread-title-fade {
    mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
    -webkit-mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
  }
</style>

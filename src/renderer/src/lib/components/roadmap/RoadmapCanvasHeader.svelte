<script>
  import { ArrowLeft, Check, Pencil, Trash2 } from 'lucide-svelte'

  let {
    activeField = '',
    progress = { completed: 0, total: 0 },
    isEditorMode = false,
    onCloseField = () => {},
    onToggleEditorMode = () => {},
    onRequestDeleteField = () => {}
  } = $props()

  let progressPct = $derived(
    progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0
  )
</script>

<div class="flex items-end justify-between gap-2.5 shrink-0 flex-wrap">
  <div class="min-w-0">
    <button
      type="button"
      onclick={onCloseField}
      class="inline-flex items-center gap-1.5 text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      <span>Kembali</span>
    </button>

    <h1 class="mt-1.5 text-xl font-sans font-semibold text-[var(--text-primary)] tracking-tight truncate">
      {activeField}
    </h1>

    <div class="mt-2.5 w-[240px] max-w-full">
      <div class="flex items-center justify-between text-xs font-sans mb-1.5">
        <span class="text-[var(--text-primary)]">Progress</span>
        <span class="text-[var(--text-primary)]">{progress.completed}/{progress.total}</span>
      </div>
      <div class="h-3 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]">
        <div
          class="h-full rounded-full bg-[var(--accent-green)] transition-all duration-300"
          style="width: {progressPct}%"
        ></div>
      </div>
    </div>
  </div>

  <div class="flex items-center gap-3 pb-0.5 shrink-0 flex-wrap">
    <div class="hidden sm:flex items-center gap-3 text-[11px] font-sans text-[var(--text-secondary)]">
      <span class="inline-flex items-center gap-1.5">
        <span
          class="w-2.5 h-2.5 rounded-sm border"
          style="background-color: color-mix(in srgb, var(--accent-green) 18%, var(--bg-primary)); border-color: var(--accent-green);"
        ></span>
        <span>Selesai</span>
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span
          class="w-2.5 h-2.5 rounded-sm border"
          style="background-color: color-mix(in srgb, var(--accent-blue) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-blue) 55%, var(--border-color));"
        ></span>
        <span>Belum Selesai</span>
      </span>
    </div>

    <button
      type="button"
      onclick={() => onToggleEditorMode()}
      aria-pressed={isEditorMode}
      title={isEditorMode
        ? 'Keluar dari Mode Editor Roadmap'
        : 'Aktifkan Mode Editor untuk menambah, menggeser, dan menghubungkan node'}
      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-sans transition-colors cursor-pointer {isEditorMode
        ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-[var(--on-accent)] font-medium'
        : 'roadmap-hover-blue-border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:text-[var(--accent-blue)]'}"
    >
      {#if isEditorMode}
        <Check class="w-3.5 h-3.5" />
        <span>Selesai Edit</span>
      {:else}
        <Pencil class="w-3.5 h-3.5" />
        <span>Mode Editor</span>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => onRequestDeleteField(activeField)}
      title="Hapus bidang {activeField}"
      aria-label="Hapus bidang {activeField}"
      class="roadmap-danger-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-sans text-[var(--text-secondary)] transition-colors"
    >
      <Trash2 class="w-3.5 h-3.5" />
      <span>Hapus Bidang</span>
    </button>
  </div>
</div>

<style>
  .roadmap-hover-blue-border:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 60%, var(--border-color));
  }

  .roadmap-danger-btn:hover {
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 45%, var(--border-color));
    background-color: color-mix(in srgb, var(--accent-red) 12%, transparent);
  }
</style>

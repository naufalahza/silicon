<script>
  import { Plus, Trash2 } from 'lucide-svelte'
  import { getFieldCardMeta } from '../../roadmap/roadmapGraphHelpers.js'

  let {
    fields = [],
    roadmaps = {},
    onOpenField = () => {},
    onRequestCreateEmptyField = () => {},
    onRequestDeleteField = () => {}
  } = $props()
</script>

<div class="h-12 px-8 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-4 shrink-0">
  <div class="flex items-center gap-2.5 min-w-0">
    <h1 class="text-sm font-sans font-semibold text-[var(--text-primary)] tracking-tight truncate">
      Perpustakaan
    </h1>
  </div>

  <div class="flex items-center gap-2 shrink-0">
    <button
      type="button"
      onclick={onRequestCreateEmptyField}
      class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-sans font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Buat Kosong</span>
    </button>
  </div>
</div>

{#if fields.length > 0}
  <div
    class="flex-1 min-h-0 overflow-auto px-8 py-8 flex items-start"
    onwheel={(e) => {
      const el = e.currentTarget
      if (
        el.scrollWidth > el.clientWidth &&
        el.scrollHeight <= el.clientHeight &&
        Math.abs(e.deltaY) > Math.abs(e.deltaX)
      ) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
      }
    }}
  >
    <div class="mx-auto w-max grid grid-cols-[repeat(3,300px)] gap-6">
      {#each fields as field (field.name)}
        {@const meta = getFieldCardMeta(roadmaps, field.name)}
        <div
          role="button"
          tabindex="0"
          onclick={() => onOpenField(field.name)}
          onkeydown={(e) => e.key === 'Enter' && onOpenField(field.name)}
          class="roadmap-field-card group w-[300px] h-[204px] shrink-0 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] p-6 flex flex-col justify-between transition-all duration-150 cursor-pointer shadow-sm"
        >
          <div>
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h2 class="text-base font-sans font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug break-words">
                  {field.name}
                </h2>
              </div>
              <button
                type="button"
                onclick={(e) => {
                  e.stopPropagation()
                  onRequestDeleteField(field.name)
                }}
                onkeydown={(e) => e.stopPropagation()}
                title="Hapus bidang {field.name}"
                aria-label="Hapus bidang {field.name}"
                class="roadmap-danger-icon-btn p-1.5 -mr-1.5 -mt-1 rounded-lg text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--accent-red)] transition-all shrink-0"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
            <p
              class="mt-2.5 text-xs font-sans leading-relaxed line-clamp-2 {meta.isDescriptionEmpty
                ? 'italic text-[var(--text-muted)]'
                : 'text-[var(--text-secondary)]'}"
            >
              {meta.description}
            </p>
          </div>

          <div class="mt-4">
            <div class="flex items-center justify-between gap-4 text-xs font-sans mb-2">
              <span class="text-[var(--text-primary)]">Progress</span>
              <span class="text-[var(--text-primary)]">{meta.completed}/{meta.total}</span>
            </div>
            <div class="h-2.5 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]">
              <div
                class="h-full rounded-full bg-[var(--accent-green)] transition-all duration-300"
                style="width: {meta.pct}%"
              ></div>
            </div>
          </div>
        </div>
      {/each}
    </div>
  </div>
{:else}
  <div class="flex-1 min-h-0 overflow-y-auto px-8 py-8">
    <div class="max-w-lg mx-auto mt-12 rounded-2xl border border-[var(--border-color)]/70 bg-[var(--bg-surface)]/55 px-8 py-12 text-center">
      <h2 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
        Belum ada bidang pembelajaran
      </h2>
      <p class="mt-2 text-xs font-sans text-[var(--text-secondary)] leading-relaxed">
        Buat bidang kosong untuk merancang peta topik sendiri secara manual, atau minta AI menyusun kurikulum melalui Graf Pemahaman dan Chat AI.
      </p>
      <div class="mt-6 flex items-center justify-center gap-2.5 flex-wrap">
        <button
          type="button"
          onclick={onRequestCreateEmptyField}
          class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-sans font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Buat Kosong</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .roadmap-field-card:hover,
  .roadmap-hover-blue-border:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 60%, var(--border-color));
  }

  .roadmap-danger-icon-btn:hover {
    background-color: color-mix(in srgb, var(--accent-red) 12%, transparent);
  }
</style>

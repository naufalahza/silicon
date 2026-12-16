<script>
  import { Plus, ChevronDown, Check, ArrowUpRight } from 'lucide-svelte'
  import { getDifficultyBadgeClass } from '../../roadmap/roadmapGraphHelpers.js'

  let {
    title = '',
    mode = 'questions',
    items = [],
    activeField = '',
    subtopic = '',
    isOpen = $bindable(true),
    onOpenPractice = () => {}
  } = $props()

  let isCoding = $derived(mode === 'coding')
  let createTitle = $derived(
    isCoding
      ? 'Buat latihan coding via Chat AI (/create-soal)'
      : 'Buat latihan soal via Chat AI (/create-soal)'
  )
  let createAriaLabel = $derived(isCoding ? 'Buat latihan coding' : 'Buat latihan soal')
  let itemTitle = $derived(
    isCoding
      ? 'Buka latihan coding ini di halaman Latihan'
      : 'Buka latihan ini di halaman Latihan'
  )
  let emptyText = $derived(isCoding ? 'Belum ada latihan coding.' : 'Belum ada latihan soal.')
  let hoverColorClass = $derived(
    isCoding ? 'group-hover:text-[var(--accent-cyan)]' : 'group-hover:text-[var(--accent-blue)]'
  )
</script>

<div>
  <div class="flex items-center justify-between">
    <button
      type="button"
      onclick={() => (isOpen = !isOpen)}
      class="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors whitespace-nowrap"
    >
      <ChevronDown
        class="w-3.5 h-3.5 transition-transform duration-150 {isOpen ? 'rotate-0' : '-rotate-90'}"
      />
      <span>{title}</span>
    </button>

    <button
      type="button"
      onclick={() =>
        onOpenPractice({
          mode,
          field: activeField || '',
          subtopic: subtopic || ''
        })}
      title={createTitle}
      aria-label={createAriaLabel}
      class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <Plus class="w-3.5 h-3.5" />
    </button>
  </div>

  {#if isOpen}
    <div class="mt-2.5">
      {#if Array.isArray(items) && items.length > 0}
        <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-sans text-[var(--text-secondary)]">
          <span>Judul</span>
          <span class="text-center">Kesulitan</span>
          <span class="text-right">Selesai</span>
        </div>

        <div class="roadmap-practice-divide-y">
          {#each items as item (item.id)}
            <button
              type="button"
              onclick={() =>
                onOpenPractice({
                  action: item.filePath ? 'open' : 'browse',
                  filePath: item.filePath || '',
                  mode: isCoding ? 'coding' : item.category || 'questions',
                  category: isCoding ? 'coding' : item.category || 'questions',
                  field: activeField || '',
                  subtopic: subtopic || ''
                })}
              title={itemTitle}
              class="w-full text-left grid grid-cols-[1fr_76px_52px] items-center gap-2 py-2 text-xs font-sans hover:bg-[var(--bg-surface)] rounded px-1 -mx-1 transition-colors group"
            >
              <span class="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)] {hoverColorClass} transition-colors">
                <span class="truncate" title={item.title}>{item.title}</span>
                <ArrowUpRight class="w-3 h-3 opacity-0 group-hover:opacity-80 shrink-0 transition-opacity" />
              </span>
              <div class="flex justify-center">
                <span
                  class="px-2 py-0.5 rounded-full text-[10px] font-sans border {getDifficultyBadgeClass(
                    item.difficulty
                  )}"
                >
                  {item.difficulty}
                </span>
              </div>
              <div class="flex justify-end pr-1">
                <span
                  title={item.completed
                    ? 'Selesai'
                    : item.status === 'attempted'
                      ? 'Dicoba'
                      : 'Belum dijawab'}
                  class="w-4 h-4 rounded border flex items-center justify-center {item.completed
                    ? 'bg-[var(--accent-green)] border-[var(--accent-green)] text-[var(--bg-primary)]'
                    : item.status === 'attempted'
                      ? 'roadmap-check-attempted'
                      : 'roadmap-check-idle'}"
                >
                  {#if item.completed}
                    <Check class="w-3 h-3 stroke-[2.5]" />
                  {:else if item.status === 'attempted'}
                    <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-yellow)]"></span>
                  {/if}
                </span>
              </div>
            </button>
          {/each}
        </div>
      {:else}
        <div class="px-2 py-2 flex items-center justify-between gap-2 text-[11px] font-sans text-[var(--text-muted)]">
          <span class="truncate">{emptyText}</span>
          <button
            type="button"
            onclick={() =>
              onOpenPractice({
                action: 'browse',
                category: mode,
                field: activeField || '',
                subtopic: ''
              })}
            class="text-[var(--accent-blue)] hover:underline shrink-0 whitespace-nowrap"
          >
            Buka Latihan
          </button>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .roadmap-practice-divide-y > :not([hidden]) ~ :not([hidden]) {
    border-top: 1px solid color-mix(in srgb, var(--border-color) 60%, transparent);
  }

  .roadmap-check-attempted {
    border-color: var(--accent-yellow);
    background-color: color-mix(in srgb, var(--accent-yellow) 20%, transparent);
    color: var(--accent-yellow);
  }

  .roadmap-check-idle {
    border-color: color-mix(in srgb, var(--text-secondary) 60%, transparent);
    background-color: transparent;
  }
</style>

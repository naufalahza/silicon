<script>
  import { Trash2, X } from 'lucide-svelte'

  let {
    groupBy = { property: 'field', direction: 'asc' },
    propertyOptions = [],
    activeGroups = [],
    onchange = () => {},
    onclose = () => {}
  } = $props()

  function handlePropertyChange(e) {
    onchange({
      ...groupBy,
      property: e.currentTarget.value
    })
  }

  function handleDirectionChange(e) {
    onchange({
      ...groupBy,
      direction: e.currentTarget.value === 'desc' ? 'desc' : 'asc'
    })
  }

  function handleClearGroup() {
    onchange({
      property: '',
      direction: groupBy?.direction === 'desc' ? 'desc' : 'asc'
    })
  }
</script>

<div
  role="dialog"
  aria-label="Pengelompokan Node Graf Pemahaman"
  class="absolute top-full right-0 mt-1.5 w-80 max-w-[75vw] max-h-[min(460px,calc(100vh-11rem))] flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden z-50"
>
  <div class="flex items-center justify-between px-3 py-2 border-b border-[var(--border-color)]/75 bg-[var(--bg-secondary)]/70">
    <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
      Kelompokkan berdasarkan
    </span>
    <button
      type="button"
      onclick={onclose}
      aria-label="Tutup pengelompokan"
      class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
    >
      <X class="w-3.5 h-3.5" />
    </button>
  </div>

  <div class="p-3 space-y-3">
    <div class="flex items-center gap-2">
      <div class="flex-1 min-w-0 flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)] transition-colors">
        <select
          aria-label="Atribut pengelompokan"
          value={groupBy?.property || ''}
          onchange={handlePropertyChange}
          class="flex-1 min-w-0 h-8 px-2.5 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] cursor-pointer truncate"
        >
          <option value="" class="bg-[var(--bg-surface)] text-[var(--text-muted)]">
            Tanpa kelompok
          </option>
          {#each propertyOptions as opt (opt.id)}
            <option value={opt.id} class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
              {opt.label}
            </option>
          {/each}
        </select>

        <div class="w-px h-5 bg-[var(--border-color)] shrink-0"></div>

        <select
          aria-label="Urutan pengelompokan"
          value={groupBy?.direction === 'desc' ? 'desc' : 'asc'}
          onchange={handleDirectionChange}
          disabled={!groupBy?.property}
          class="h-8 px-2 bg-transparent text-xs font-sans text-[var(--text-primary)] disabled:opacity-45 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] cursor-pointer shrink-0"
        >
          <option value="asc" class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
            A → Z
          </option>
          <option value="desc" class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
            Z → A
          </option>
        </select>
      </div>

      <button
        type="button"
        onclick={handleClearGroup}
        disabled={!groupBy?.property}
        title="Hapus pengelompokan"
        aria-label="Hapus pengelompokan"
        class="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:border-[var(--accent-red)]/50 disabled:opacity-40 disabled:pointer-events-none transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <Trash2 class="w-3.5 h-3.5" />
      </button>
    </div>

    {#if groupBy?.property}
      {#if activeGroups.length > 0}
        <div class="max-h-48 overflow-y-auto space-y-1 pt-1 border-t border-[var(--border-color)]/60">
          {#each activeGroups as grp (grp.key)}
            <div class="flex items-center justify-between gap-2 px-1.5 py-1 rounded text-[11px] font-sans">
              <span class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0"
                  style="background-color: {grp.color.hex};"
                ></span>
                <span class="truncate text-[var(--text-primary)]" title={grp.name}>
                  {grp.name}
                </span>
              </span>
              <span class="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                {grp.nodeCount}
              </span>
            </div>
          {/each}
        </div>
      {:else}
        <div class="text-[11px] font-sans text-[var(--text-muted)] pt-1 border-t border-[var(--border-color)]/60">
          Belum ada topik yang memiliki nilai atribut ini.
        </div>
      {/if}
    {:else}
      <div class="text-[11px] font-sans text-[var(--text-muted)]">
        Pilih atribut Roadmap untuk mengelompokkan dan mewarnai node pada Graf Pemahaman.
      </div>
    {/if}
  </div>
</div>

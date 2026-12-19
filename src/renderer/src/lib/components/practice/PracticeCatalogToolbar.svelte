<script>
  import {
    Search,
    ArrowUpDown,
    Filter,
    Plus,
    X,
    RotateCcw,
    ArrowUp,
    ArrowDown
  } from 'lucide-svelte'
  import { CODING_LANGUAGES, getDifficultyMeta } from './practiceUtils.js'

  let {
    searchQuery = $bindable(''),
    sortBy = 'default',
    sortDir = 'desc',
    showFieldTags = $bindable(true),
    showSortPopover = $bindable(false),
    showFilterPopover = $bindable(false),
    filterMatchMode = $bindable('all'),
    filterRules = [],
    availableFieldNames = [],
    onSelectSort = () => {},
    onAddFilterRule = () => {},
    onUpdateFilterRule = () => {},
    onRemoveFilterRule = () => {},
    onClearFilterRules = () => {}
  } = $props()

  const activeRules = $derived(
    filterRules.filter((r) => Boolean(r.value) && r.field !== 'category')
  )
  const activeFilterCount = $derived(activeRules.length)

  const SORT_OPTIONS = [
    { id: 'default', label: 'Default (Terbaru)' },
    { id: 'difficulty', label: 'Kesulitan' },
    { id: 'status', label: 'Status' },
    { id: 'title', label: 'Judul (A–Z)' },
    { id: 'lastSubmitted', label: 'Terakhir Dikerjakan' }
  ]

  function formatRuleLabel(rule) {
    const fieldLabels = {
      status: 'Status',
      difficulty: 'Kesulitan',
      field: 'Bidang',
      language: 'Bahasa'
    }
    const op = rule.operator === 'is_not' ? '≠' : '='
    if (rule.field === 'difficulty') {
      const dm = getDifficultyMeta(Number(rule.value))
      return `${fieldLabels.difficulty} ${op} Level ${dm.level} (${dm.shortLabel})`
    }
    const valLabels = {
      solved: 'Selesai',
      attempted: 'Dicoba',
      unanswered: 'Belum Dijawab',
      free: 'Bahasa Bebas',
      agnostik: 'Agnostik'
    }
    return `${fieldLabels[rule.field] || rule.field} ${op} ${valLabels[rule.value] || rule.value}`
  }
</script>

<div class="flex flex-wrap items-center gap-2">
  <div class="relative flex-1 min-w-[220px] max-w-md">
    <Search class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
    <input
      type="text"
      bind:value={searchQuery}
      placeholder="Cari soal, bidang, atau bahasa..."
      class="w-full pl-8 pr-8 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
    />
    {#if searchQuery}
      <button
        type="button"
        onclick={() => (searchQuery = '')}
        class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    {/if}
  </div>

  <div class="relative" data-practice-sort-popover>
    <button
      type="button"
      onclick={() => {
        showSortPopover = !showSortPopover
        showFilterPopover = false
      }}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors
        {showSortPopover || sortBy !== 'default'
          ? 'border-[var(--accent-blue)]/45 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]'
          : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
    >
      <ArrowUpDown class="w-3.5 h-3.5" />
      <span>Urutkan</span>
    </button>

    {#if showSortPopover}
      <div
        class="absolute left-0 mt-1.5 w-60 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl p-2 z-30 space-y-1"
      >
        <div class="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Urutkan Berdasarkan
        </div>
        {#each SORT_OPTIONS as opt (opt.id)}
          {@const active = sortBy === opt.id}
          <button
            type="button"
            onclick={() => onSelectSort(opt.id)}
            class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors
              {active
                ? 'bg-[var(--accent-blue)]/14 text-[var(--accent-blue)] font-medium'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <span>{opt.label}</span>
            {#if active}
              {#if sortDir === 'asc'}
                <ArrowUp class="w-3.5 h-3.5" />
              {:else}
                <ArrowDown class="w-3.5 h-3.5" />
              {/if}
            {/if}
          </button>
        {/each}

        <div class="my-1 border-t border-[var(--border-subtle)]"></div>

        <button
          type="button"
          onclick={() => (showFieldTags = !showFieldTags)}
          class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <span>Tampilkan Tag Bidang</span>
          <span
            class="w-8 h-4 rounded-full p-0.5 transition-colors flex items-center {showFieldTags
              ? 'bg-[var(--accent-blue)] justify-end'
              : 'bg-[var(--bg-surface)] border border-[var(--border-color)] justify-start'}"
          >
            <span class="w-3 h-3 rounded-full bg-white shadow-sm"></span>
          </span>
        </button>
      </div>
    {/if}
  </div>

  <div class="relative" data-practice-filter-popover>
    <button
      type="button"
      onclick={() => {
        showFilterPopover = !showFilterPopover
        showSortPopover = false
      }}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors
        {showFilterPopover || activeFilterCount > 0
          ? 'border-[var(--accent-blue)]/45 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]'
          : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
    >
      <Filter class="w-3.5 h-3.5" />
      <span>Filter</span>
      {#if activeFilterCount > 0}
        <span
          class="text-[10px] font-sans font-semibold px-1.5 py-0.2 rounded-full bg-[var(--accent-blue)] text-[var(--on-accent)]"
        >
          {activeFilterCount}
        </span>
      {/if}
    </button>

    {#if showFilterPopover}
      <div
        class="absolute left-0 mt-1.5 w-[440px] max-w-[90vw] rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl p-3.5 z-30 space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <span>Cocokkan</span>
            <select
              bind:value={filterMatchMode}
              class="px-2 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
            >
              <option value="all">Semua</option>
              <option value="any">Salah Satu</option>
            </select>
            <span>kriteria berikut:</span>
          </div>

          {#if filterRules.length > 0}
            <button
              type="button"
              onclick={onClearFilterRules}
              class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw class="w-3 h-3" />
              <span>Reset</span>
            </button>
          {/if}
        </div>

        <div class="space-y-2 max-h-56 overflow-y-auto">
          {#if filterRules.length === 0}
            <p class="py-2 text-xs text-[var(--text-muted)]">
              Belum ada filter aktif. Klik <span class="font-medium text-[var(--text-secondary)]">Tambah Filter</span> untuk menyaring latihan.
            </p>
          {:else}
            {#each filterRules as rule (rule.id)}
            <div class="flex items-center gap-1.5">
              <select
                value={rule.field}
                onchange={(e) => onUpdateFilterRule(rule.id, { field: e.currentTarget.value })}
                class="w-32 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
              >
                <option value="status">Status</option>
                <option value="difficulty">Kesulitan</option>
                <option value="field">Bidang</option>
                <option value="language">Bahasa</option>
              </select>

              <select
                value={rule.operator}
                onchange={(e) => onUpdateFilterRule(rule.id, { operator: e.currentTarget.value })}
                class="w-24 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
              >
                <option value="is">adalah</option>
                <option value="is_not">bukan</option>
              </select>

              <select
                value={rule.value}
                onchange={(e) => onUpdateFilterRule(rule.id, { value: e.currentTarget.value })}
                class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
              >
                {#if rule.field === 'status'}
                  <option value="unanswered">Belum Dijawab</option>
                  <option value="attempted">Dicoba</option>
                  <option value="solved">Selesai</option>
                {:else if rule.field === 'difficulty'}
                  {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as lv (lv)}
                    {@const dm = getDifficultyMeta(lv)}
                    <option value={String(lv)}>Level {dm.level} — {dm.shortLabel}</option>
                  {/each}
                {:else if rule.field === 'language'}
                  <option value="agnostik">Agnostik</option>
                  <option value="free">Bahasa Bebas</option>
                  {#each CODING_LANGUAGES as lang (lang)}
                    <option value={lang}>{lang}</option>
                  {/each}
                {:else if availableFieldNames.length === 0}
                  <option value="">(Belum ada bidang)</option>
                {:else}
                  {#each availableFieldNames as fName (fName)}
                    <option value={fName}>{fName}</option>
                  {/each}
                {/if}
              </select>

              <button
                type="button"
                onclick={() => onRemoveFilterRule(rule.id)}
                class="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)]"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </div>
            {/each}
          {/if}
        </div>

        <div class="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <button
            type="button"
            onclick={onAddFilterRule}
            class="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-blue)] hover:underline"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah Filter</span>
          </button>

          <button
            type="button"
            onclick={() => (showFilterPopover = false)}
            class="px-3 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Selesai
          </button>
        </div>
      </div>
    {/if}
  </div>

  {#if activeFilterCount > 0}
    <div class="flex flex-wrap items-center gap-1.5">
      {#each activeRules as rule (rule.id)}
        <span
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
        >
          <span>{formatRuleLabel(rule)}</span>
          <button
            type="button"
            onclick={() => onRemoveFilterRule(rule.id)}
            class="hover:text-[var(--text-primary)]"
          >
            <X class="w-3 h-3" />
          </button>
        </span>
      {/each}
    </div>
  {/if}
</div>

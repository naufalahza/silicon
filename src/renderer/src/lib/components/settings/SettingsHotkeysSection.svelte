<script>
  import { Search, X, Keyboard, RotateCcw, Plus } from 'lucide-svelte'
  import {
    HOTKEY_ACTIONS,
    DEFAULT_HOTKEYS,
    eventToHotkeyCombo,
    normalizeHotkeyCombo
  } from '../../hotkeys.js'

  let { settings, isVisible = false } = $props()

  let hotkeyFilterQuery = $state('')
  let hotkeyFilterMode = $state('all')
  let isFilterByHotkeyActive = $state(false)
  let hotkeyFilterCombo = $state('')
  let capturingActionId = $state(null)
  let hotkeyFilterInputEl = $state(null)

  const FILTER_TABS = [
    { id: 'all', label: 'Semua' },
    { id: 'assigned', label: 'Terpasang' },
    { id: 'custom', label: 'Ditetapkan oleh saya' },
    { id: 'unassigned', label: 'Belum dipasang' }
  ]

  let hotkeyCounts = $derived.by(() => {
    const counts = {}
    const map = settings?.hotkeys || {}
    for (const action of HOTKEY_ACTIONS) {
      const combo = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      if (!combo) continue
      counts[combo] = (counts[combo] || 0) + 1
    }
    return counts
  })

  let hasCustomHotkeys = $derived.by(() => {
    const map = settings?.hotkeys || {}
    return HOTKEY_ACTIONS.some((action) => {
      const current = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      const def = normalizeHotkeyCombo(action.defaultCombo)
      return current !== def
    })
  })

  let filteredHotkeyActions = $derived.by(() => {
    const q = hotkeyFilterQuery.trim().toLowerCase()
    const targetCombo = normalizeHotkeyCombo(hotkeyFilterCombo)
    const map = settings?.hotkeys || {}

    return HOTKEY_ACTIONS.filter((action) => {
      const current = normalizeHotkeyCombo(map[action.id] ?? action.defaultCombo)
      const def = normalizeHotkeyCombo(action.defaultCombo)
      const isAssigned = Boolean(current)
      const isCustom = current !== def

      if (hotkeyFilterMode === 'assigned' && !isAssigned) return false
      if (hotkeyFilterMode === 'custom' && !isCustom) return false
      if (hotkeyFilterMode === 'unassigned' && isAssigned) return false

      if (targetCombo && current !== targetCombo) return false
      if (q) {
        const hay = `${action.label} ${action.category} ${current}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  })

  function assignHotkeyCombo(actionId, combo) {
    if (!actionId) return
    const next = normalizeHotkeyCombo(combo)
    settings.hotkeys = {
      ...(settings.hotkeys || {}),
      [actionId]: next
    }
  }

  function clearHotkeyCombo(actionId) {
    assignHotkeyCombo(actionId, '')
    if (capturingActionId === actionId) capturingActionId = null
  }

  function resetSingleHotkey(action) {
    assignHotkeyCombo(action.id, action.defaultCombo)
    if (capturingActionId === action.id) capturingActionId = null
  }

  function resetAllHotkeys() {
    settings.hotkeys = { ...DEFAULT_HOTKEYS }
    capturingActionId = null
  }

  function startHotkeyCapture(actionId) {
    isFilterByHotkeyActive = false
    capturingActionId = capturingActionId === actionId ? null : actionId
  }

  function toggleFilterByHotkeyMode() {
    capturingActionId = null
    if (isFilterByHotkeyActive) {
      isFilterByHotkeyActive = false
      hotkeyFilterCombo = ''
    } else {
      isFilterByHotkeyActive = true
    }
  }

  export function handleWindowKeydown(e) {
    if (capturingActionId) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        capturingActionId = null
        return
      }
      const combo = eventToHotkeyCombo(e)
      if (!combo) return
      assignHotkeyCombo(capturingActionId, combo)
      capturingActionId = null
      return
    }

    if (isFilterByHotkeyActive) {
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        e.preventDefault()
        e.stopPropagation()
        isFilterByHotkeyActive = false
        hotkeyFilterCombo = ''
        return
      }
      const combo = eventToHotkeyCombo(e)
      if (!combo) return
      e.preventDefault()
      e.stopPropagation()
      hotkeyFilterCombo = combo
      hotkeyFilterInputEl?.focus()
    }
  }

  $effect(() => {
    if (!isVisible) {
      capturingActionId = null
      isFilterByHotkeyActive = false
    }
  })
</script>

<div class="space-y-4">
  <div class="space-y-3">
    <div
      class="flex items-center gap-2 rounded-lg border px-3 py-1.5 bg-[var(--bg-secondary)] transition-colors {isFilterByHotkeyActive
        ? 'border-[var(--accent-blue)]'
        : 'border-[var(--border-color)] focus-within:border-[var(--accent-blue)]'}"
    >
      <Search class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
      {#if hotkeyFilterCombo}
        <span
          class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/35 text-[11px] font-sans text-[var(--accent-blue)] shrink-0"
        >
          <span>{hotkeyFilterCombo}</span>
          <button
            type="button"
            onclick={() => (hotkeyFilterCombo = '')}
            aria-label="Hapus filter pintasan"
            class="hover:text-[var(--text-primary)]"
          >
            <X class="w-3 h-3" />
          </button>
        </span>
      {/if}
      <input
        bind:this={hotkeyFilterInputEl}
        type="text"
        bind:value={hotkeyFilterQuery}
        placeholder={isFilterByHotkeyActive
          ? 'Tekan kombinasi tombol pintasan untuk memfilter...'
          : 'Filter...'}
        class="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />
      {#if hotkeyFilterQuery}
        <button
          type="button"
          onclick={() => (hotkeyFilterQuery = '')}
          aria-label="Bersihkan filter teks"
          class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      {/if}
      <button
        type="button"
        onclick={toggleFilterByHotkeyMode}
        title={isFilterByHotkeyActive
          ? 'Matikan filter dengan tombol pintasan'
          : 'Filter berdasarkan kombinasi tombol pintasan'}
        aria-label="Filter berdasarkan pintasan"
        aria-pressed={isFilterByHotkeyActive}
        class="p-1 rounded-md transition-colors shrink-0 {isFilterByHotkeyActive
          ? 'bg-[var(--accent-blue)] text-[var(--on-accent)]'
          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <Keyboard class="w-4 h-4" />
      </button>
    </div>

    <div class="flex items-center justify-between gap-3 flex-wrap">
      <div class="flex items-center gap-1.5 flex-wrap">
        {#each FILTER_TABS as filterTab (filterTab.id)}
          <button
            type="button"
            onclick={() => (hotkeyFilterMode = filterTab.id)}
            class="px-3 py-1 rounded-full text-[11px] font-medium transition-colors {hotkeyFilterMode === filterTab.id
              ? 'bg-[var(--accent-blue)] text-[var(--on-accent)]'
              : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            {filterTab.label}
          </button>
        {/each}
      </div>

      {#if hasCustomHotkeys}
        <button
          type="button"
          onclick={resetAllHotkeys}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Reset Semua</span>
        </button>
      {/if}
    </div>
  </div>

  <div class="divide-y divide-[var(--border-color)]/60 border-t border-b border-[var(--border-color)]/60">
    {#if filteredHotkeyActions.length === 0}
      <div class="py-8 text-center text-xs text-[var(--text-muted)]">
        Tidak ada aksi pintasan yang cocok dengan filter saat ini.
      </div>
    {:else}
      {#each filteredHotkeyActions as action (action.id)}
        {@const combo = normalizeHotkeyCombo(settings.hotkeys?.[action.id] ?? action.defaultCombo)}
        {@const isDefault = combo === normalizeHotkeyCombo(action.defaultCombo)}
        {@const isCapturing = capturingActionId === action.id}
        {@const isConflict = Boolean(combo) && (hotkeyCounts[combo] || 0) > 1}
        <div class="py-2.5 px-1 flex items-center justify-between gap-4 hover:bg-[var(--bg-surface)]/45 transition-colors">
          <div class="min-w-0 flex items-center gap-2">
            <span class="text-xs font-medium text-[var(--text-primary)] truncate">
              {action.label}
            </span>
            {#if isConflict}
              <span
                class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-red)]/15 text-[var(--accent-red)] border border-[var(--accent-red)]/30 shrink-0"
              >
                Bentrok
              </span>
            {/if}
          </div>

          <div class="flex items-center gap-2 shrink-0">
            {#if isCapturing}
              <button
                type="button"
                onclick={() => (capturingActionId = null)}
                class="px-2.5 py-1 rounded-md border border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[11px] font-sans text-[var(--accent-blue)] animate-pulse"
                title="Tekan kombinasi tombol atau Esc untuk batal"
              >
                Tekan pintasan...
              </button>
            {:else if combo}
              <div
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-sans {isConflict
                  ? 'border-[var(--accent-red)]/60 bg-[var(--accent-red)]/12 text-[var(--accent-red)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]'}"
              >
                <span>{combo}</span>
                <button
                  type="button"
                  onclick={() => clearHotkeyCombo(action.id)}
                  title="Hapus pintasan"
                  aria-label="Hapus pintasan {action.label}"
                  class="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
            {:else}
              <span
                class="inline-flex items-center px-2.5 py-1 rounded-md border border-[var(--border-color)]/70 bg-[var(--bg-secondary)] text-[11px] font-sans text-[var(--text-muted)]"
              >
                Kosong
              </span>
            {/if}

            {#if !isDefault}
              <button
                type="button"
                onclick={() => resetSingleHotkey(action)}
                title="Kembalikan ke bawaan"
                aria-label="Kembalikan pintasan {action.label}"
                class="w-6 h-6 rounded-full border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <RotateCcw class="w-3 h-3" />
              </button>
            {/if}

            <button
              type="button"
              onclick={() => startHotkeyCapture(action.id)}
              title={isCapturing ? 'Batalkan perekaman pintasan' : 'Atur pintasan baru'}
              aria-label="Atur pintasan {action.label}"
              class="w-6 h-6 rounded-full border flex items-center justify-center transition-colors {isCapturing
                ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-[var(--on-accent)]'
                : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-blue)] hover:bg-[var(--bg-hover)]'}"
            >
              <Plus class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

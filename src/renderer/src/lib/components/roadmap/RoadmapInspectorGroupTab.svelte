<script>
  import { Plus, Trash2, ArrowUpRight, Unlink } from 'lucide-svelte'
  import {
    GROUP_MIN_WIDTH,
    GROUP_MIN_HEIGHT,
    normalizeGroupDimensions,
    computeGroupMemberBounds
  } from '../../roadmapGroupResize.js'
  import RoadmapInspectorNumberInput from './RoadmapInspectorNumberInput.svelte'

  let {
    allNodes = [],
    allGroups = [],
    selectedGroup = null,
    liveDragPos = null,
    liveGroupResize = null,
    onAddNode = () => {},
    onChangeNodeGroup = () => {},
    onSelectNode = () => {},
    onAddGroup = () => {},
    onUpdateGroup = () => {},
    onDeleteGroup = () => {},
    onSelectGroup = () => {}
  } = $props()

  let groupTitleInputEl = $state(null)
  let pendingDeleteGroupId = $state(null)

  let lastGroupId = ''
  $effect(() => {
    const id = selectedGroup?.id || ''
    if (id !== lastGroupId) {
      lastGroupId = id
      pendingDeleteGroupId = null
    }
  })

  export function focusTitle() {
    groupTitleInputEl?.focus()
    groupTitleInputEl?.select?.()
  }

  let displayedGroupX = $derived.by(() => {
    if (!selectedGroup) return 0
    if (liveGroupResize && liveGroupResize.id === selectedGroup.id) {
      return Math.round(liveGroupResize.x)
    }
    if (liveDragPos && liveDragPos.id === selectedGroup.id) {
      return Math.round(liveDragPos.x)
    }
    return Math.round(selectedGroup.position?.x ?? 0)
  })

  let displayedGroupY = $derived.by(() => {
    if (!selectedGroup) return 0
    if (liveGroupResize && liveGroupResize.id === selectedGroup.id) {
      return Math.round(liveGroupResize.y)
    }
    if (liveDragPos && liveDragPos.id === selectedGroup.id) {
      return Math.round(liveDragPos.y)
    }
    return Math.round(selectedGroup.position?.y ?? 0)
  })

  let displayedGroupW = $derived.by(() => {
    if (!selectedGroup) return GROUP_MIN_WIDTH
    if (liveGroupResize && liveGroupResize.id === selectedGroup.id) {
      return Math.max(GROUP_MIN_WIDTH, Math.round(liveGroupResize.width))
    }
    return normalizeGroupDimensions(selectedGroup).width
  })

  let displayedGroupH = $derived.by(() => {
    if (!selectedGroup) return GROUP_MIN_HEIGHT
    if (liveGroupResize && liveGroupResize.id === selectedGroup.id) {
      return Math.max(GROUP_MIN_HEIGHT, Math.round(liveGroupResize.height))
    }
    return normalizeGroupDimensions(selectedGroup).height
  })

  let groupMemberNodes = $derived.by(() => {
    if (!selectedGroup) return []
    return allNodes.filter((n) => n.groupId === selectedGroup.id)
  })

  let selectedGroupBounds = $derived.by(() => {
    if (!selectedGroup) {
      return { minWidthForRightEdge: GROUP_MIN_WIDTH, minHeightForBottomEdge: GROUP_MIN_HEIGHT }
    }
    return computeGroupMemberBounds(selectedGroup, groupMemberNodes)
  })

  function stepGroupMetric(key, delta, shiftKey = false) {
    if (!selectedGroup) return
    const mult = shiftKey ? 16 : 1
    if (key === 'x') {
      onUpdateGroup(selectedGroup.id, {
        position: { x: displayedGroupX + delta * mult, y: displayedGroupY }
      })
    } else if (key === 'y') {
      onUpdateGroup(selectedGroup.id, {
        position: { x: displayedGroupX, y: displayedGroupY + delta * mult }
      })
    } else if (key === 'w') {
      const minW = Math.max(GROUP_MIN_WIDTH, selectedGroupBounds.minWidthForRightEdge)
      const nextW = Math.max(minW, Math.round(displayedGroupW + delta * mult))
      onUpdateGroup(selectedGroup.id, { width: nextW })
    } else if (key === 'h') {
      const minH = Math.max(GROUP_MIN_HEIGHT, selectedGroupBounds.minHeightForBottomEdge)
      const nextH = Math.max(minH, Math.round(displayedGroupH + delta * mult))
      onUpdateGroup(selectedGroup.id, { height: nextH })
    }
  }
</script>

{#if selectedGroup}
  <section class="space-y-3.5">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-blue)]">
          Inspektor Kelompok
        </div>
        <div class="text-[10px] font-sans text-[var(--text-muted)] truncate mt-0.5">
          {selectedGroup.title || 'Kelompok Modul'}
        </div>
      </div>

      {#if pendingDeleteGroupId === selectedGroup.id}
        <div class="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onclick={() => (pendingDeleteGroupId = null)}
            class="px-2 py-1 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => {
              const gId = selectedGroup.id
              pendingDeleteGroupId = null
              onDeleteGroup(gId)
            }}
            class="px-2 py-1 rounded text-[10px] font-sans font-medium bg-[var(--accent-red)] text-[var(--on-accent)] hover:opacity-90"
          >
            Hapus
          </button>
        </div>
      {:else}
        <button
          type="button"
          onclick={() => (pendingDeleteGroupId = selectedGroup.id)}
          title="Hapus wadah kelompok (node di dalamnya tetap dipertahankan)"
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-sans text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span>Hapus</span>
        </button>
      {/if}
    </div>

    <div>
      <label
        for="editor-group-title"
        class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1"
      >
        Nama Kelompok
      </label>
      <input
        bind:this={groupTitleInputEl}
        id="editor-group-title"
        type="text"
        value={selectedGroup.title || ''}
        oninput={(e) => onUpdateGroup(selectedGroup.id, { title: e.currentTarget.value })}
        placeholder="Nama kelompok..."
        class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
      />
    </div>

    <div>
      <label
        for="editor-group-level"
        class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1"
      >
        Level / Label (Opsional)
      </label>
      <input
        id="editor-group-level"
        type="text"
        value={selectedGroup.level || ''}
        oninput={(e) => onUpdateGroup(selectedGroup.id, { level: e.currentTarget.value })}
        placeholder="Contoh: Fondasi, Inti, Lanjut..."
        class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
      />
    </div>
  </section>

  <section class="pt-4 border-t border-[var(--border-color)] space-y-2.5">
    <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
      Posisi & Ukuran
    </h3>

    <div class="grid grid-cols-2 gap-2">
      <RoadmapInspectorNumberInput
        label="X"
        ariaLabel="Posisi X Kelompok"
        incrementAriaLabel="Tambah posisi X kelompok"
        decrementAriaLabel="Kurangi posisi X kelompok"
        value={displayedGroupX}
        onChange={(nextX) =>
          onUpdateGroup(selectedGroup.id, { position: { x: nextX, y: displayedGroupY } })
        }
        onStep={(delta, shiftKey) => stepGroupMetric('x', delta, shiftKey)}
      />

      <RoadmapInspectorNumberInput
        label="Y"
        ariaLabel="Posisi Y Kelompok"
        incrementAriaLabel="Tambah posisi Y kelompok"
        decrementAriaLabel="Kurangi posisi Y kelompok"
        value={displayedGroupY}
        onChange={(nextY) =>
          onUpdateGroup(selectedGroup.id, { position: { x: displayedGroupX, y: nextY } })
        }
        onStep={(delta, shiftKey) => stepGroupMetric('y', delta, shiftKey)}
      />

      <RoadmapInspectorNumberInput
        label="W"
        ariaLabel="Lebar Kelompok"
        incrementAriaLabel="Tambah lebar kelompok"
        decrementAriaLabel="Kurangi lebar kelompok"
        min={Math.max(GROUP_MIN_WIDTH, selectedGroupBounds.minWidthForRightEdge)}
        value={displayedGroupW}
        onChange={(parsedW) => {
          const minW = Math.max(GROUP_MIN_WIDTH, selectedGroupBounds.minWidthForRightEdge)
          onUpdateGroup(selectedGroup.id, { width: Math.max(minW, parsedW) })
        }}
        onStep={(delta, shiftKey) => stepGroupMetric('w', delta, shiftKey)}
      />

      <RoadmapInspectorNumberInput
        label="H"
        ariaLabel="Tinggi Kelompok"
        incrementAriaLabel="Tambah tinggi kelompok"
        decrementAriaLabel="Kurangi tinggi kelompok"
        min={Math.max(GROUP_MIN_HEIGHT, selectedGroupBounds.minHeightForBottomEdge)}
        value={displayedGroupH}
        onChange={(parsedH) => {
          const minH = Math.max(GROUP_MIN_HEIGHT, selectedGroupBounds.minHeightForBottomEdge)
          onUpdateGroup(selectedGroup.id, { height: Math.max(minH, parsedH) })
        }}
        onStep={(delta, shiftKey) => stepGroupMetric('h', delta, shiftKey)}
      />
    </div>
  </section>

  <section class="pt-4 border-t border-[var(--border-color)] space-y-2">
    <div class="flex items-center justify-between">
      <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Node di Kelompok ({groupMemberNodes.length})
      </h3>
      <button
        type="button"
        onclick={() => onAddNode({ groupId: selectedGroup.id })}
        title="Tambah node di dalam kelompok ini"
        class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)]"
      >
        <Plus class="w-3 h-3" />
        <span>Tambah Node</span>
      </button>
    </div>

    {#if groupMemberNodes.length > 0}
      <div class="space-y-1">
        {#each groupMemberNodes as member (member.id)}
          <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
            <button
              type="button"
              onclick={() => onSelectNode(member.id)}
              class="flex-1 min-w-0 text-left text-xs font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] truncate"
            >
              {member.title}
            </button>
            <button
              type="button"
              onclick={() => onChangeNodeGroup(member.id, null)}
              title="Keluarkan dari kelompok (jadikan node bebas)"
              class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-yellow)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <Unlink class="w-3 h-3" />
            </button>
          </div>
        {/each}
      </div>
    {:else}
      <div class="px-2.5 py-2 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
        Kelompok ini belum memiliki node.
      </div>
    {/if}
  </section>
{:else}
  <section class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-blue)]">
          Elemen Kelompok
        </div>
        <div class="text-xs font-sans text-[var(--text-secondary)] mt-0.5">
          Pilih wadah kelompok di kanvas atau dari daftar
        </div>
      </div>
      <button
        type="button"
        onclick={() => onAddGroup()}
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 shrink-0"
      >
        <Plus class="w-3.5 h-3.5" />
        <span>Tambah</span>
      </button>
    </div>

    {#if allGroups.length > 0}
      <div class="space-y-1">
        {#each allGroups as grp (grp.id)}
          {@const memberCount = allNodes.filter((n) => n.groupId === grp.id).length}
          <button
            type="button"
            onclick={() => onSelectGroup(grp.id)}
            class="w-full text-left px-2.5 py-2 rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-surface)] hover:border-[var(--accent-blue)]/50 transition-colors flex items-center justify-between gap-2"
          >
            <div class="min-w-0 flex-1">
              <div class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
                {grp.title}
              </div>
              <div class="text-[10px] font-sans text-[var(--text-muted)] truncate mt-0.5">
                {memberCount} node · {Math.round(grp.width ?? 320)}×{Math.round(grp.height ?? 220)}
              </div>
            </div>
            <ArrowUpRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>
        {/each}
      </div>
    {:else}
      <div class="px-3 py-6 rounded-lg border border-[var(--border-color)]/70 text-center">
        <p class="text-xs font-sans text-[var(--text-muted)]">
          Belum ada kelompok di bidang ini.
        </p>
      </div>
    {/if}
  </section>
{/if}

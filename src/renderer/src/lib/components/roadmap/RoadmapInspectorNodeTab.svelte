<script>
  import {
    Plus,
    Trash2,
    X,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    Search,
    Check
  } from 'lucide-svelte'
  import RoadmapInspectorNumberInput from './RoadmapInspectorNumberInput.svelte'
  import RoadmapInspectorNodeContentSection from './RoadmapInspectorNodeContentSection.svelte'

  let {
    activeField = '',
    allNodes = [],
    allGroups = [],
    allEdges = [],
    allNotes = [],
    practiceItems = [],
    selectedNode = null,
    selectedNodeReferences = [],
    selectedNodeRelations = { initialNodes: [], terminalNodes: [] },
    selectedNodeProgress = null,
    liveDragPos = null,
    nodeListSearch = $bindable(''),
    onAddNode = () => {},
    onAddChildNode = () => {},
    onUpdateNode = () => {},
    onChangeNodeGroup = () => {},
    onDeleteNode = () => {},
    onSelectNode = () => {},
    onAddEdge = () => {},
    onDeleteEdge = () => {},
    onAddReference = () => {},
    onRemoveReference = () => {},
    onAddNoteLink = () => {},
    onRemoveNoteLink = () => {},
    onAddPracticeLink = () => {},
    onRemovePracticeLink = () => {},
    onOpenWebSource = () => {},
    onOpenPractice = () => {}
  } = $props()

  let titleInputEl = $state(null)
  let pendingDeleteNodeId = $state(null)
  let selectedPrereqToAdd = $state('')
  let selectedNextToAdd = $state('')

  let lastNodeId = ''
  $effect(() => {
    const id = selectedNode?.id || ''
    if (id !== lastNodeId) {
      lastNodeId = id
      pendingDeleteNodeId = null
      selectedPrereqToAdd = ''
      selectedNextToAdd = ''
    }
  })

  export function focusTitle() {
    titleInputEl?.focus()
    titleInputEl?.select?.()
  }

  let filteredNodes = $derived.by(() => {
    const q = nodeListSearch.trim().toLowerCase()
    if (!q) return allNodes
    return allNodes.filter((n) => {
      const title = String(n?.title || '').toLowerCase()
      const group = String(n?.group || '').toLowerCase()
      return title.includes(q) || group.includes(q)
    })
  })

  let selectedNodeParentGroup = $derived.by(() => {
    if (!selectedNode?.groupId) return null
    return allGroups.find((g) => g.id === selectedNode.groupId) || null
  })

  let displayedNodeX = $derived.by(() => {
    if (!selectedNode) return 0
    if (liveDragPos && liveDragPos.id === selectedNode.id) {
      return Math.round(liveDragPos.x)
    }
    return Math.round(selectedNode.position?.x ?? 0)
  })

  let displayedNodeY = $derived.by(() => {
    if (!selectedNode) return 0
    if (liveDragPos && liveDragPos.id === selectedNode.id) {
      return Math.round(liveDragPos.y)
    }
    return Math.round(selectedNode.position?.y ?? 0)
  })

  let candidatePrereqNodes = $derived.by(() => {
    if (!selectedNode) return []
    const existingIds = new Set(selectedNodeRelations.initialNodes.map((r) => r.id))
    return allNodes.filter((n) => n.id !== selectedNode.id && !existingIds.has(n.id))
  })

  let candidateNextNodes = $derived.by(() => {
    if (!selectedNode) return []
    const existingIds = new Set(selectedNodeRelations.terminalNodes.map((r) => r.id))
    return allNodes.filter((n) => n.id !== selectedNode.id && !existingIds.has(n.id))
  })

  let nodeHasTrackableItems = $derived.by(() => {
    if (!selectedNode) return false
    const qs = Array.isArray(selectedNode.questions) ? selectedNode.questions.length : 0
    const cs = Array.isArray(selectedNode.coding) ? selectedNode.coding.length : 0
    const refs = Array.isArray(selectedNodeReferences)
      ? selectedNodeReferences.filter((r) => !r?.optional && !r?.paid).length
      : 0
    return qs + cs + refs > 0
  })

  function findEdgeBetween(sourceId, targetId) {
    return allEdges.find((e) => e.source === sourceId && e.target === targetId) || null
  }

  function handleAddPrereqSubmit() {
    if (!selectedNode || !selectedPrereqToAdd) return
    onAddEdge(selectedPrereqToAdd, selectedNode.id)
    selectedPrereqToAdd = ''
  }

  function handleAddNextSubmit() {
    if (!selectedNode || !selectedNextToAdd) return
    onAddEdge(selectedNode.id, selectedNextToAdd)
    selectedNextToAdd = ''
  }

  function stepNodeCoord(axis, delta, shiftKey = false) {
    if (!selectedNode) return
    const mult = shiftKey ? 16 : 1
    const rawNextX = axis === 'x' ? displayedNodeX + delta * mult : displayedNodeX
    const rawNextY = axis === 'y' ? displayedNodeY + delta * mult : displayedNodeY
    const nextX = selectedNodeParentGroup ? Math.max(12, rawNextX) : rawNextX
    const nextY = selectedNodeParentGroup ? Math.max(50, rawNextY) : rawNextY
    onUpdateNode(selectedNode.id, { position: { x: nextX, y: nextY } })
  }
</script>

{#if selectedNode}
  <section class="space-y-3.5">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-blue)]">
          Inspektor Node
        </div>
        <div class="text-[10px] font-sans text-[var(--text-muted)] truncate mt-0.5">
          {selectedNode.title || 'Topik Roadmap'}
        </div>
      </div>

      {#if pendingDeleteNodeId === selectedNode.id}
        <div class="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onclick={() => (pendingDeleteNodeId = null)}
            class="px-2 py-1 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={() => {
              const idToDelete = selectedNode.id
              pendingDeleteNodeId = null
              onDeleteNode(idToDelete)
            }}
            class="px-2 py-1 rounded text-[10px] font-sans font-medium bg-[var(--accent-red)] text-[var(--on-accent)] hover:opacity-90"
          >
            Hapus
          </button>
        </div>
      {:else}
        <button
          type="button"
          onclick={() => (pendingDeleteNodeId = selectedNode.id)}
          title="Hapus node ini"
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-sans text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span>Hapus</span>
        </button>
      {/if}
    </div>

    <div>
      <label
        for="editor-node-title"
        class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1"
      >
        Judul Topik
      </label>
      <input
        bind:this={titleInputEl}
        id="editor-node-title"
        type="text"
        value={selectedNode.title || ''}
        oninput={(e) => onUpdateNode(selectedNode.id, { title: e.currentTarget.value })}
        placeholder="Nama topik..."
        class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
      />
    </div>

    <div>
      <div class="flex items-center justify-between mb-1">
        <label
          for="editor-node-desc"
          class="text-[11px] font-sans text-[var(--text-secondary)]"
        >
          Deskripsi
        </label>
        <span class="text-[10px] font-sans text-[var(--text-muted)]">Markdown & LaTeX</span>
      </div>
      <textarea
        id="editor-node-desc"
        rows="4"
        value={selectedNode.description ?? ''}
        oninput={(e) => onUpdateNode(selectedNode.id, { description: e.currentTarget.value })}
        placeholder="Jelaskan konsep inti, tujuan belajar, atau cakupan topik ini..."
        class="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-none leading-relaxed select-text"
      ></textarea>
    </div>

    <div>
      <label
        for="editor-node-group"
        class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1"
      >
        Kelompok Topik
      </label>
      <select
        id="editor-node-group"
        value={selectedNode.groupId || ''}
        onchange={(e) => onChangeNodeGroup(selectedNode.id, e.currentTarget.value || null)}
        class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
      >
        <option value="">Tanpa Kelompok (Bebas di Kanvas)</option>
        {#each allGroups as grp (grp.id)}
          <option value={grp.id}>{grp.title}</option>
        {/each}
      </select>
    </div>

    <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/60 px-3 py-2.5 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="text-[10px] font-sans text-[var(--text-muted)]">Progres Topik</div>
        <div class="text-xs font-sans text-[var(--text-primary)] mt-0.5">
          {selectedNodeProgress
            ? `${selectedNodeProgress.completed}/${selectedNodeProgress.total} (${selectedNodeProgress.pct}%)`
            : selectedNode.completed
              ? 'Selesai (100%)'
              : 'Belum Selesai (0%)'}
        </div>
      </div>

      {#if !nodeHasTrackableItems}
        <button
          type="button"
          role="checkbox"
          aria-checked={Boolean(selectedNode.completed)}
          onclick={() =>
            onUpdateNode(selectedNode.id, { completed: !selectedNode.completed }, { immediate: true })}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-sans transition-colors {selectedNode.completed
            ? 'border-[var(--accent-green)] bg-[var(--accent-green)]/15 text-[var(--accent-green)]'
            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          <Check class="w-3 h-3" />
          <span>{selectedNode.completed ? 'Selesai' : 'Tandai Selesai'}</span>
        </button>
      {/if}
    </div>
  </section>

  <section class="pt-4 border-t border-[var(--border-color)] space-y-2.5">
    <div class="flex items-center justify-between">
      <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Posisi Node
      </h3>
      <span class="text-[10px] font-sans text-[var(--text-muted)]">
        {selectedNodeParentGroup ? 'Relatif Kelompok' : 'Koordinat Kanvas'}
      </span>
    </div>

    <div class="grid grid-cols-2 gap-2">
      <RoadmapInspectorNumberInput
        label="X"
        ariaLabel="Posisi X Node"
        incrementAriaLabel="Tambah posisi X"
        decrementAriaLabel="Kurangi posisi X"
        incrementTitle="Naikkan X (+1, tahan Shift untuk +16)"
        decrementTitle="Turunkan X (-1, tahan Shift untuk -16)"
        min={selectedNodeParentGroup ? 12 : undefined}
        value={displayedNodeX}
        onChange={(parsedX) => {
          const nextX = selectedNodeParentGroup ? Math.max(12, parsedX) : parsedX
          onUpdateNode(selectedNode.id, { position: { x: nextX, y: displayedNodeY } })
        }}
        onStep={(delta, shiftKey) => stepNodeCoord('x', delta, shiftKey)}
      />

      <RoadmapInspectorNumberInput
        label="Y"
        ariaLabel="Posisi Y Node"
        incrementAriaLabel="Tambah posisi Y"
        decrementAriaLabel="Kurangi posisi Y"
        incrementTitle="Naikkan Y (+1, tahan Shift untuk +16)"
        decrementTitle="Turunkan Y (-1, tahan Shift untuk -16)"
        min={selectedNodeParentGroup ? 50 : undefined}
        value={displayedNodeY}
        onChange={(parsedY) => {
          const nextY = selectedNodeParentGroup ? Math.max(50, parsedY) : parsedY
          onUpdateNode(selectedNode.id, { position: { x: displayedNodeX, y: nextY } })
        }}
        onStep={(delta, shiftKey) => stepNodeCoord('y', delta, shiftKey)}
      />
    </div>

    {#if selectedNodeParentGroup}
      <div class="text-[10px] font-sans text-[var(--text-muted)]">
        Posisi absolut di kanvas: X={Math.round((selectedNodeParentGroup.position?.x ?? 0) + displayedNodeX)},
        Y={Math.round((selectedNodeParentGroup.position?.y ?? 0) + displayedNodeY)}
      </div>
    {/if}
  </section>

  <section class="pt-4 border-t border-[var(--border-color)] space-y-3.5">
    <div class="flex items-center justify-between">
      <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Relasi Topik
      </h3>
      <button
        type="button"
        onclick={() => onAddChildNode(selectedNode.id)}
        title="Buat node topik baru dan hubungkan sebagai topik lanjutan"
        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan)]/10 text-[10px] font-sans text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan)]/20 transition-colors"
      >
        <Plus class="w-3 h-3" />
        <span>Node Lanjutan</span>
      </button>
    </div>

    <div class="space-y-1.5">
      <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
        <span class="inline-flex items-center gap-1.5">
          <ArrowLeft class="w-3 h-3 text-[var(--accent-blue)]" />
          <span>Prasyarat (Initial)</span>
        </span>
        <span class="text-[10px] text-[var(--text-muted)]">
          {selectedNodeRelations.initialNodes.length}
        </span>
      </div>

      {#if selectedNodeRelations.initialNodes.length > 0}
        <div class="space-y-1">
          {#each selectedNodeRelations.initialNodes as rel (rel.id)}
            {@const edgeObj = findEdgeBetween(rel.id, selectedNode.id)}
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
              <button
                type="button"
                onclick={() => onSelectNode(rel.id)}
                class="flex-1 min-w-0 text-left text-xs font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] truncate transition-colors"
                title="Pilih node {rel.title}"
              >
                {rel.title}
              </button>
              {#if edgeObj}
                <button
                  type="button"
                  onclick={() => onDeleteEdge(edgeObj.id)}
                  title="Hapus relasi prasyarat ini"
                  aria-label="Hapus relasi dari {rel.title}"
                  class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
          Tidak ada prasyarat.
        </div>
      {/if}

      {#if candidatePrereqNodes.length > 0}
        <div class="flex items-center gap-1.5 pt-0.5">
          <select
            bind:value={selectedPrereqToAdd}
            aria-label="Pilih topik prasyarat"
            class="flex-1 min-w-0 px-2 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            <option value="">+ Hubungkan prasyarat...</option>
            {#each candidatePrereqNodes as cand (cand.id)}
              <option value={cand.id}>{cand.title}</option>
            {/each}
          </select>
          <button
            type="button"
            disabled={!selectedPrereqToAdd}
            onclick={handleAddPrereqSubmit}
            class="px-2 py-1 rounded-md text-[11px] font-sans bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40 hover:opacity-90 shrink-0"
          >
            Tambah
          </button>
        </div>
      {/if}
    </div>

    <div class="space-y-1.5">
      <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
        <span class="inline-flex items-center gap-1.5">
          <ArrowRight class="w-3 h-3 text-[var(--accent-cyan)]" />
          <span>Topik Lanjutan (Terminal)</span>
        </span>
        <span class="text-[10px] text-[var(--text-muted)]">
          {selectedNodeRelations.terminalNodes.length}
        </span>
      </div>

      {#if selectedNodeRelations.terminalNodes.length > 0}
        <div class="space-y-1">
          {#each selectedNodeRelations.terminalNodes as rel (rel.id)}
            {@const edgeObj = findEdgeBetween(selectedNode.id, rel.id)}
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
              <button
                type="button"
                onclick={() => onSelectNode(rel.id)}
                class="flex-1 min-w-0 text-left text-xs font-sans text-[var(--text-primary)] hover:text-[var(--accent-cyan)] truncate transition-colors"
                title="Pilih node {rel.title}"
              >
                {rel.title}
              </button>
              {#if edgeObj}
                <button
                  type="button"
                  onclick={() => onDeleteEdge(edgeObj.id)}
                  title="Hapus relasi lanjutan ini"
                  aria-label="Hapus relasi ke {rel.title}"
                  class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
          Belum ada topik lanjutan.
        </div>
      {/if}

      {#if candidateNextNodes.length > 0}
        <div class="flex items-center gap-1.5 pt-0.5">
          <select
            bind:value={selectedNextToAdd}
            aria-label="Pilih topik lanjutan"
            class="flex-1 min-w-0 px-2 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
          >
            <option value="">+ Hubungkan lanjutan...</option>
            {#each candidateNextNodes as cand (cand.id)}
              <option value={cand.id}>{cand.title}</option>
            {/each}
          </select>
          <button
            type="button"
            disabled={!selectedNextToAdd}
            onclick={handleAddNextSubmit}
            class="px-2 py-1 rounded-md text-[11px] font-sans bg-[var(--accent-cyan)] text-[var(--on-accent)] disabled:opacity-40 hover:opacity-90 shrink-0"
          >
            Tambah
          </button>
        </div>
      {/if}
    </div>
  </section>

  <RoadmapInspectorNodeContentSection
    {activeField}
    {selectedNode}
    {selectedNodeReferences}
    {allNotes}
    {practiceItems}
    {onAddReference}
    {onRemoveReference}
    {onAddNoteLink}
    {onRemoveNoteLink}
    {onAddPracticeLink}
    {onRemovePracticeLink}
    {onOpenWebSource}
    {onOpenPractice}
  />
{:else}
  <section class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-blue)]">
          Elemen Node
        </div>
        <div class="text-xs font-sans text-[var(--text-secondary)] mt-0.5">
          Pilih node di kanvas atau dari daftar
        </div>
      </div>
      <button
        type="button"
        onclick={() => onAddNode()}
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 shrink-0"
      >
        <Plus class="w-3.5 h-3.5" />
        <span>Tambah</span>
      </button>
    </div>

    {#if allNodes.length > 3}
      <div class="relative">
        <Search class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          bind:value={nodeListSearch}
          placeholder="Cari node topik..."
          class="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
      </div>
    {/if}

    {#if filteredNodes.length > 0}
      <div class="space-y-1">
        {#each filteredNodes as item (item.id)}
          <button
            type="button"
            onclick={() => onSelectNode(item.id)}
            class="w-full text-left px-2.5 py-2 rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-surface)] hover:border-[var(--accent-blue)]/50 transition-colors flex items-center justify-between gap-2"
          >
            <div class="min-w-0 flex-1">
              <div class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
                {item.title}
              </div>
              <div class="text-[10px] font-sans text-[var(--text-muted)] truncate mt-0.5">
                {item.group ? `${item.group} · ` : ''}({Math.round(item.position?.x ?? 0)}, {Math.round(item.position?.y ?? 0)})
              </div>
            </div>
            <ArrowUpRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>
        {/each}
      </div>
    {:else}
      <div class="px-3 py-6 rounded-lg border border-[var(--border-color)]/70 text-center space-y-2">
        <p class="text-xs font-sans text-[var(--text-muted)]">
          {allNodes.length === 0 ? 'Belum ada node topik di bidang ini.' : 'Tidak ada node yang cocok.'}
        </p>
      </div>
    {/if}
  </section>
{/if}

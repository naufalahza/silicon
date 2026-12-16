<script>
  import { Plus, Box, Layers, Magnet, Pencil } from 'lucide-svelte'

  let {
    isEditorMode = false,
    isSnapToGrid = true,
    nodeCount = 0,
    groupCount = 0,
    hoveredNodeId = null,
    hasSelectedNode = false,
    roadmapHoverEdgeMode = 'both',
    onAddNode = () => {},
    onAddGroup = () => {},
    onToggleSnapToGrid = () => {},
    onAutoLayout = () => {},
    onEnableEditorMode = () => {}
  } = $props()

  let isCanvasEmpty = $derived(nodeCount === 0 && groupCount === 0)
</script>

<svg aria-hidden="true" class="pointer-events-none absolute w-0 h-0 overflow-hidden">
  <defs>
    <marker
      id="roadmap-arrow-initial"
      viewBox="-10 -10 20 20"
      refX="0"
      refY="0"
      markerWidth="14"
      markerHeight="14"
      markerUnits="strokeWidth"
      orient="auto-start-reverse"
    >
      <polyline
        points="-5,-4 0,0 -5,4 -5,-4"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="1"
        style="stroke: var(--accent-blue); fill: var(--accent-blue);"
      />
    </marker>
    <marker
      id="roadmap-arrow-terminal"
      viewBox="-10 -10 20 20"
      refX="0"
      refY="0"
      markerWidth="14"
      markerHeight="14"
      markerUnits="strokeWidth"
      orient="auto-start-reverse"
    >
      <polyline
        points="-5,-4 0,0 -5,4 -5,-4"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="1"
        style="stroke: var(--accent-cyan); fill: var(--accent-cyan);"
      />
    </marker>
    <marker
      id="roadmap-arrow-neutral"
      viewBox="-10 -10 20 20"
      refX="0"
      refY="0"
      markerWidth="13"
      markerHeight="13"
      markerUnits="strokeWidth"
      orient="auto-start-reverse"
    >
      <polyline
        points="-5,-4 0,0 -5,4 -5,-4"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="1"
        style="stroke: var(--roadmap-edge-color); fill: var(--roadmap-edge-color);"
      />
    </marker>
    <marker
      id="roadmap-arrow-selected"
      viewBox="-10 -10 20 20"
      refX="0"
      refY="0"
      markerWidth="14"
      markerHeight="14"
      markerUnits="strokeWidth"
      orient="auto-start-reverse"
    >
      <polyline
        points="-5,-4 0,0 -5,4 -5,-4"
        stroke-linecap="round"
        stroke-linejoin="round"
        stroke-width="1"
        style="stroke: var(--accent-yellow); fill: var(--accent-yellow);"
      />
    </marker>
  </defs>
</svg>

{#if isEditorMode}
  <div class="roadmap-editor-toolbar absolute top-3 left-3 z-20 flex items-center gap-1 p-1 rounded-xl border border-[var(--border-color)] backdrop-blur-sm shadow-lg">
    <button
      type="button"
      onclick={() => onAddNode()}
      title="Tambah node topik baru"
      class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Node</span>
    </button>

    <button
      type="button"
      onclick={onAddGroup}
      title="Tambah kelompok / wadah topik baru"
      class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
    >
      <Box class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
      <span>Kelompok</span>
    </button>

    <div class="w-px h-4 bg-[var(--border-color)] mx-0.5"></div>

    <button
      type="button"
      onclick={onToggleSnapToGrid}
      aria-pressed={isSnapToGrid}
      title={isSnapToGrid ? 'Nonaktifkan snap ke grid (16px)' : 'Aktifkan snap ke grid (16px)'}
      class="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-sans transition-colors cursor-pointer {isSnapToGrid
        ? 'roadmap-toolbar-toggle-active'
        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
    >
      <Magnet class="w-3.5 h-3.5" />
      <span>Snap</span>
    </button>

    <button
      type="button"
      onclick={onAutoLayout}
      disabled={nodeCount === 0}
      title="Susun ulang posisi node secara otomatis"
      class="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
    >
      <Layers class="w-3.5 h-3.5" />
      <span>Rapikan</span>
    </button>
  </div>
{/if}

{#if isCanvasEmpty}
  <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
    <div class="pointer-events-auto max-w-sm rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-sm p-6 text-center shadow-xl">
      <div class="w-10 h-10 mx-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-blue)] mb-3">
        <Layers class="w-5 h-5" />
      </div>
      <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
        Kanvas roadmap masih kosong
      </h3>
      <p class="mt-1.5 text-xs font-sans text-[var(--text-secondary)] leading-relaxed">
        {#if isEditorMode}
          Tambahkan node topik atau kelompok pertama Anda, lalu hubungkan relasi prasyarat langsung di kanvas.
        {:else}
          Aktifkan Mode Editor untuk mulai menyusun node materi, kelompok, deskripsi, dan relasi topik.
        {/if}
      </p>
      <div class="mt-4 flex items-center justify-center gap-2 flex-wrap">
        {#if isEditorMode}
          <button
            type="button"
            onclick={() => onAddNode()}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah Node Pertama</span>
          </button>
          <button
            type="button"
            onclick={onAddGroup}
            class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-sans text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Box class="w-3.5 h-3.5" />
            <span>Tambah Kelompok</span>
          </button>
        {:else}
          <button
            type="button"
            onclick={onEnableEditorMode}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Pencil class="w-3.5 h-3.5" />
            <span>Aktifkan Mode Editor</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

{#if hoveredNodeId}
  <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm flex items-center gap-3">
    {#if isEditorMode || roadmapHoverEdgeMode !== 'terminal'}
      <span class="inline-flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full bg-[var(--accent-blue)]"></span>
        <span>Initial Node (Prasyarat)</span>
      </span>
    {/if}
    {#if isEditorMode || roadmapHoverEdgeMode !== 'initial'}
      <span class="inline-flex items-center gap-1.5">
        <span class="w-2 h-2 rounded-full bg-[var(--accent-cyan)]"></span>
        <span>Terminal Node (Lanjutan)</span>
      </span>
    {/if}
  </div>
{:else if isEditorMode}
  <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
    Seret node untuk memindahkan · Tarik titik sambung untuk relasi · Klik garis untuk edit
  </div>
{:else if !hasSelectedNode && nodeCount > 0}
  <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
    Arahkan kursor ke topik untuk melihat relasi · Klik untuk detail
  </div>
{/if}

<style>
  .roadmap-editor-toolbar {
    background-color: color-mix(in srgb, var(--bg-secondary) 94%, transparent);
  }

  .roadmap-toolbar-toggle-active {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
  }

  .roadmap-hover-blue-border:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 60%, var(--border-color));
  }

  .roadmap-floating-pill {
    background-color: color-mix(in srgb, var(--bg-secondary) 90%, transparent);
  }
</style>

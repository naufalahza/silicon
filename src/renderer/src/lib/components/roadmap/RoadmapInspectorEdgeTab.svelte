<script>
  import { Plus, Trash2, X, ArrowRight, ArrowLeftRight } from 'lucide-svelte'

  let {
    allNodes = [],
    allEdges = [],
    selectedEdge = null,
    onSelectNode = () => {},
    onAddEdge = () => {},
    onDeleteEdge = () => {},
    onReverseEdge = () => {}
  } = $props()

  let quickEdgeSourceId = $state('')
  let quickEdgeTargetId = $state('')

  let nodeById = $derived(new Map(allNodes.map((n) => [n.id, n])))

  let selectedEdgeEndpoints = $derived.by(() => {
    if (!selectedEdge) return null
    const src = nodeById.get(selectedEdge.source) || null
    const dst = nodeById.get(selectedEdge.target) || null
    return { src, dst }
  })

  let canCreateQuickEdge = $derived.by(() => {
    if (!quickEdgeSourceId || !quickEdgeTargetId) return false
    if (quickEdgeSourceId === quickEdgeTargetId) return false
    return !allEdges.some(
      (e) => e.source === quickEdgeSourceId && e.target === quickEdgeTargetId
    )
  })

  function handleQuickEdgeSubmit(e) {
    e?.preventDefault()
    if (!canCreateQuickEdge) return
    const ok = onAddEdge(quickEdgeSourceId, quickEdgeTargetId)
    if (ok !== false) {
      quickEdgeSourceId = ''
      quickEdgeTargetId = ''
    }
  }
</script>

{#if selectedEdge}
  <section class="space-y-4">
    <div>
      <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-cyan)]">
        Inspektor Relasi Topik
      </div>
      <div class="text-[10px] font-sans text-[var(--text-muted)] truncate mt-0.5">
        Koneksi Prasyarat
      </div>
    </div>

    <div class="space-y-2">
      <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 p-3">
        <div class="text-[10px] font-sans text-[var(--accent-blue)] uppercase tracking-wider mb-1">
          Prasyarat (Source)
        </div>
        {#if selectedEdgeEndpoints?.src}
          <button
            type="button"
            onclick={() => onSelectNode(selectedEdgeEndpoints.src.id)}
            class="text-xs font-sans font-semibold text-[var(--text-primary)] hover:text-[var(--accent-blue)] text-left break-words"
          >
            {selectedEdgeEndpoints.src.title}
          </button>
        {:else}
          <span class="text-xs font-sans text-[var(--text-muted)]">{selectedEdge.source}</span>
        {/if}
      </div>

      <div class="flex justify-center text-[var(--text-muted)]">
        <ArrowRight class="w-4 h-4 rotate-90" />
      </div>

      <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 p-3">
        <div class="text-[10px] font-sans text-[var(--accent-cyan)] uppercase tracking-wider mb-1">
          Topik Lanjutan (Target)
        </div>
        {#if selectedEdgeEndpoints?.dst}
          <button
            type="button"
            onclick={() => onSelectNode(selectedEdgeEndpoints.dst.id)}
            class="text-xs font-sans font-semibold text-[var(--text-primary)] hover:text-[var(--accent-cyan)] text-left break-words"
          >
            {selectedEdgeEndpoints.dst.title}
          </button>
        {:else}
          <span class="text-xs font-sans text-[var(--text-muted)]">{selectedEdge.target}</span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-2 pt-1">
      <button
        type="button"
        onclick={() => onReverseEdge(selectedEdge.id)}
        class="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ArrowLeftRight class="w-3.5 h-3.5" />
        <span>Balik Arah</span>
      </button>
      <button
        type="button"
        onclick={() => onDeleteEdge(selectedEdge.id)}
        class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-sans border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/12 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/20 transition-colors"
      >
        <Trash2 class="w-3.5 h-3.5" />
        <span>Hapus</span>
      </button>
    </div>
  </section>
{:else}
  <section class="space-y-4">
    <div>
      <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--accent-cyan)]">
        Elemen Relasi
      </div>
      <div class="text-xs font-sans text-[var(--text-secondary)] mt-0.5">
        Hubungkan prasyarat antar node atau klik garis di kanvas
      </div>
    </div>

    {#if allNodes.length >= 2}
      <form
        onsubmit={handleQuickEdgeSubmit}
        class="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 space-y-2"
      >
        <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
          Hubungkan Node
        </div>
        <select
          bind:value={quickEdgeSourceId}
          aria-label="Pilih node prasyarat"
          class="w-full px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        >
          <option value="">Prasyarat (Source)...</option>
          {#each allNodes as n (n.id)}
            <option value={n.id}>{n.title}</option>
          {/each}
        </select>
        <select
          bind:value={quickEdgeTargetId}
          aria-label="Pilih node lanjutan"
          class="w-full px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]"
        >
          <option value="">Topik Lanjutan (Target)...</option>
          {#each allNodes as n (n.id)}
            <option value={n.id}>{n.title}</option>
          {/each}
        </select>
        <button
          type="submit"
          disabled={!canCreateQuickEdge}
          class="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40 hover:opacity-90"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Tambah Relasi</span>
        </button>
      </form>
    {/if}

    <div class="space-y-1.5">
      <div class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Daftar Relasi ({allEdges.length})
      </div>

      {#if allEdges.length > 0}
        <div class="space-y-1">
          {#each allEdges as edge (edge.id)}
            {@const srcNode = nodeById.get(edge.source)}
            {@const dstNode = nodeById.get(edge.target)}
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/60">
              <div class="flex-1 min-w-0 flex items-center gap-1 text-[11px] font-sans">
                <button
                  type="button"
                  onclick={() => srcNode && onSelectNode(srcNode.id)}
                  class="truncate text-[var(--accent-blue)] hover:underline max-w-[45%]"
                  title={srcNode?.title || edge.source}
                >
                  {srcNode?.title || edge.source}
                </button>
                <ArrowRight class="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                <button
                  type="button"
                  onclick={() => dstNode && onSelectNode(dstNode.id)}
                  class="truncate text-[var(--accent-cyan)] hover:underline max-w-[45%]"
                  title={dstNode?.title || edge.target}
                >
                  {dstNode?.title || edge.target}
                </button>
              </div>
              <button
                type="button"
                onclick={() => onReverseEdge(edge.id)}
                title="Balik arah relasi"
                class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <ArrowLeftRight class="w-3 h-3" />
              </button>
              <button
                type="button"
                onclick={() => onDeleteEdge(edge.id)}
                title="Hapus relasi"
                class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {/each}
        </div>
      {:else}
        <div class="px-3 py-5 rounded-lg border border-[var(--border-color)]/70 text-center text-xs font-sans text-[var(--text-muted)]">
          Belum ada relasi antar node.
        </div>
      {/if}
    </div>
  </section>
{/if}

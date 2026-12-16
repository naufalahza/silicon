<script>
  import {
    Plus,
    X,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    ChevronDown,
    Check,
    FileText
  } from 'lucide-svelte'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { renderMarkdownWithMath } from '../../markdown/markdownRenderer.js'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'
  import { isReferenceCountedForProgress } from '../../roadmapReferences.js'
  import { getReferenceTagClass } from '../../roadmap/roadmapGraphHelpers.js'
  import { backdropDismiss } from '../../actions/backdropDismiss.js'
  import RoadmapDrawerPracticeSection from './RoadmapDrawerPracticeSection.svelte'

  let {
    workspacePath = '',
    activeField = '',
    selectedNode = null,
    selectedNodeDescription = '',
    selectedNodeReferences = [],
    selectedNodeProgress = null,
    selectedNodeRelations = { initialNodes: [], terminalNodes: [] },
    onClose = () => {},
    onSelectNode = () => {},
    onToggleReferenceCompleted = () => {},
    onAddReference = async () => {},
    onOpenReference = () => {},
    onAddSubtopicNote = async () => {},
    onOpenNoteInEditor = () => {},
    onOpenNoteFile = null,
    onOpenPractice = () => {},
    onNotify = () => {}
  } = $props()

  let isRelationsSectionOpen = $state(true)
  let isReferencesSectionOpen = $state(true)
  let isNotesSectionOpen = $state(true)
  let isQuestionsSectionOpen = $state(true)
  let isCodingSectionOpen = $state(true)

  let isAddingNote = $state(false)
  let newNoteTitle = $state('')
  let isSavingNote = $state(false)

  let isAddingReference = $state(false)
  let newRefTitle = $state('')
  let newRefUrl = $state('')
  let newRefType = $state('Article')
  let newRefOptional = $state(false)
  let newRefPaid = $state(false)

  let lastNodeId = ''
  $effect(() => {
    const id = selectedNode?.id || ''
    if (id !== lastNodeId) {
      lastNodeId = id
      isAddingNote = false
      isAddingReference = false
    }
  })

  let renderedNodeDescription = $derived(
    renderMarkdownWithMath(selectedNodeDescription, {
      inline: false,
      wrapTables: false,
      compactInlineFractions: getCompactInlineMathHover()
    })
  )

  async function submitSubtopicNote(e) {
    e?.preventDefault()
    const cleanTitle = newNoteTitle.trim()
    if (!cleanTitle || !selectedNode || isSavingNote) return
    isSavingNote = true
    try {
      await onAddSubtopicNote(selectedNode.id, cleanTitle)
      newNoteTitle = ''
      isAddingNote = false
    } finally {
      isSavingNote = false
    }
  }

  async function submitNodeReference(e) {
    e?.preventDefault()
    const cleanTitle = newRefTitle.trim()
    if (!cleanTitle || !selectedNode) return
    await onAddReference(selectedNode.id, {
      title: cleanTitle,
      url: newRefUrl.trim(),
      type: newRefType,
      optional: newRefOptional,
      paid: newRefPaid
    })
    newRefTitle = ''
    newRefUrl = ''
    newRefType = 'Article'
    newRefOptional = false
    newRefPaid = false
    isAddingReference = false
  }
</script>

{#if selectedNode}
  <div
    aria-label="Tutup drawer detail subtopik"
    use:backdropDismiss={onClose}
    class="roadmap-drawer-backdrop absolute inset-0 z-30"
  ></div>

  <aside
    aria-label="Detail Subtopik Roadmap"
    class="roadmap-drawer-panel absolute top-0 right-0 bottom-0 z-40 w-[460px] max-w-[90vw] border-l border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-2xl flex flex-col overflow-y-auto"
  >
    <div class="px-5 pt-5 pb-3.5 border-b border-[var(--border-color)] flex items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        {#if selectedNode.group}
          <span class="inline-block mb-1 text-[10px] font-sans uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]">
            {selectedNode.group}
          </span>
        {/if}
        <h2 class="text-sm font-sans font-bold text-[var(--text-primary)] break-words">
          {selectedNode.title}
        </h2>
        {#if renderedNodeDescription}
          <div
            use:mermaidAction
            use:embedAction={{ workspacePath, onOpenNoteFile }}
            use:footnoteAction
            use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
            class="roadmap-node-desc mt-2 text-xs font-sans text-[var(--text-secondary)] leading-relaxed break-words"
          >
            {@html renderedNodeDescription}
          </div>
        {/if}
        {#if selectedNodeProgress}
          <div class="mt-2 text-[11px] font-sans text-[var(--text-muted)]">
            Progres: {selectedNodeProgress.completed}/{selectedNodeProgress.total} ({selectedNodeProgress.pct}%)
          </div>
        {/if}
      </div>

      <button
        type="button"
        onclick={onClose}
        title="Tutup panel subtopik"
        class="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <div class="p-5 space-y-6 flex-1">
      <div>
        <div class="flex items-center justify-between">
          <button
            type="button"
            onclick={() => (isRelationsSectionOpen = !isRelationsSectionOpen)}
            class="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
          >
            <ChevronDown
              class="w-3.5 h-3.5 transition-transform duration-150 {isRelationsSectionOpen
                ? 'rotate-0'
                : '-rotate-90'}"
            />
            <span>Relasi Topik</span>
          </button>
        </div>

        {#if isRelationsSectionOpen}
          <div class="mt-2.5 space-y-3">
            <div>
              <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)] mb-1.5">
                <span class="inline-flex items-center gap-1.5">
                  <ArrowLeft class="w-3 h-3 text-[var(--accent-blue)]" />
                  <span>Prasyarat (Initial Node)</span>
                </span>
                <span class="text-[10px] text-[var(--text-muted)]">
                  {selectedNodeRelations.initialNodes.length}
                </span>
              </div>

              {#if selectedNodeRelations.initialNodes.length > 0}
                <div class="space-y-1">
                  {#each selectedNodeRelations.initialNodes as rel (rel.id)}
                    <button
                      type="button"
                      onclick={() => onSelectNode(rel.id)}
                      title="Buka detail topik prasyarat: {rel.title}"
                      class="roadmap-rel-card roadmap-rel-card-initial w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between gap-2 group"
                    >
                      <div class="flex items-center gap-2 min-w-0">
                        <span
                          class="w-2 h-2 rounded-full shrink-0 {rel.isCompleted
                            ? 'bg-[var(--accent-green)]'
                            : 'bg-[var(--accent-blue)]'}"
                        ></span>
                        <div class="min-w-0">
                          <div class="text-xs font-sans text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] truncate">
                            {rel.title}
                          </div>
                          {#if rel.group}
                            <div class="text-[10px] font-sans text-[var(--text-muted)] truncate">
                              {rel.group}
                            </div>
                          {/if}
                        </div>
                      </div>
                      <ArrowUpRight class="w-3 h-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-90 shrink-0 transition-opacity" />
                    </button>
                  {/each}
                </div>
              {:else}
                <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
                  Tidak ada prasyarat (topik dasar).
                </div>
              {/if}
            </div>

            <div>
              <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)] mb-1.5">
                <span class="inline-flex items-center gap-1.5">
                  <ArrowRight class="w-3 h-3 text-[var(--accent-cyan)]" />
                  <span>Topik Lanjutan (Terminal Node)</span>
                </span>
                <span class="text-[10px] text-[var(--text-muted)]">
                  {selectedNodeRelations.terminalNodes.length}
                </span>
              </div>

              {#if selectedNodeRelations.terminalNodes.length > 0}
                <div class="space-y-1">
                  {#each selectedNodeRelations.terminalNodes as rel (rel.id)}
                    <button
                      type="button"
                      onclick={() => onSelectNode(rel.id)}
                      title="Buka detail topik lanjutan: {rel.title}"
                      class="roadmap-rel-card roadmap-rel-card-terminal w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between gap-2 group"
                    >
                      <div class="flex items-center gap-2 min-w-0">
                        <span
                          class="w-2 h-2 rounded-full shrink-0 {rel.isCompleted
                            ? 'bg-[var(--accent-green)]'
                            : 'bg-[var(--accent-cyan)]'}"
                        ></span>
                        <div class="min-w-0">
                          <div class="text-xs font-sans text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)] truncate">
                            {rel.title}
                          </div>
                          {#if rel.group}
                            <div class="text-[10px] font-sans text-[var(--text-muted)] truncate">
                              {rel.group}
                            </div>
                          {/if}
                        </div>
                      </div>
                      <ArrowUpRight class="w-3 h-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-90 shrink-0 transition-opacity" />
                    </button>
                  {/each}
                </div>
              {:else}
                <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
                  Belum ada topik yang membutuhkan prasyarat ini.
                </div>
              {/if}
            </div>
          </div>
        {/if}
      </div>

      <div>
        <div class="flex items-center justify-between">
          <button
            type="button"
            onclick={() => (isReferencesSectionOpen = !isReferencesSectionOpen)}
            class="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
          >
            <ChevronDown
              class="w-3.5 h-3.5 transition-transform duration-150 {isReferencesSectionOpen
                ? 'rotate-0'
                : '-rotate-90'}"
            />
            <span>Rujukan</span>
          </button>

          <button
            type="button"
            onclick={() => {
              isReferencesSectionOpen = true
              isAddingReference = !isAddingReference
            }}
            title="Tambah rujukan sumber belajar"
            aria-label="Tambah rujukan sumber belajar"
            class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Plus class="w-3.5 h-3.5" />
          </button>
        </div>

        {#if isReferencesSectionOpen}
          {#if isAddingReference}
            <form
              onsubmit={submitNodeReference}
              class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2"
            >
              <input
                type="text"
                bind:value={newRefTitle}
                placeholder="Judul sumber (mis. MIT 18.01, Artikel, Video)..."
                class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
              />
              <div class="flex items-center gap-2">
                <select
                  bind:value={newRefType}
                  aria-label="Jenis rujukan"
                  class="px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                >
                  <option value="Article">Article</option>
                  <option value="Video">Video</option>
                  <option value="Docs">Docs</option>
                  <option value="Book">Book</option>
                  <option value="Course">Course</option>
                  <option value="Blog">Blog</option>
                  <option value="Paper">Paper</option>
                </select>
                <input
                  type="text"
                  bind:value={newRefUrl}
                  placeholder="https://... (opsional)"
                  class="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
              </div>
              <div class="flex items-center justify-between gap-2 pt-0.5">
                <div class="flex items-center gap-3 text-[11px] font-sans text-[var(--text-secondary)]">
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" bind:checked={newRefOptional} class="rounded border-[var(--border-color)]" />
                    <span>Opsional</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" bind:checked={newRefPaid} class="rounded border-[var(--border-color)]" />
                    <span>Berbayar</span>
                  </label>
                </div>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onclick={() => (isAddingReference = false)}
                    class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!newRefTitle.trim()}
                    class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-50"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </form>
          {/if}

          <div class="mt-2.5">
            {#if selectedNodeReferences.length > 0}
              <div class="grid grid-cols-[74px_1fr_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-sans text-[var(--text-secondary)]">
                <span>Jenis</span>
                <span>Sumber</span>
                <span class="text-right">Selesai</span>
              </div>

              <div class="roadmap-divide-y">
                {#each selectedNodeReferences as ref (ref.id)}
                  {@const countsForProgress = isReferenceCountedForProgress(ref)}
                  <div class="grid grid-cols-[74px_1fr_52px] items-center gap-2 py-2 text-xs font-sans">
                    <div class="flex items-center">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-sans border truncate max-w-full {getReferenceTagClass(ref.type)}">
                        {ref.type}
                      </span>
                    </div>

                    <div class="min-w-0">
                      <button
                        type="button"
                        onclick={() => onOpenReference(ref)}
                        title={ref.sourceKind === 'workspace' ? `Berkas workspace: ${ref.workspacePath}${ref.locator ? ` (${ref.locator})` : ''}` : ref.url}
                        class="inline-flex items-baseline gap-1 text-left max-w-full text-xs font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors group"
                      >
                        <span class="underline decoration-[var(--text-muted)] group-hover:decoration-[var(--accent-blue)] underline-offset-2 break-words">
                          {ref.title}{ref.locator ? ` (${ref.locator})` : ''}
                        </span>
                      </button>
                      {#if !countsForProgress}
                        <div class="mt-0.5 text-[10px] font-sans text-[var(--text-muted)]">
                          {ref.paid && ref.optional
                            ? 'Opsional & Berbayar · tidak dihitung progres'
                            : ref.paid
                              ? 'Berbayar · tidak dihitung progres'
                              : 'Opsional · tidak dihitung progres'}
                        </div>
                      {/if}
                    </div>

                    <div class="flex justify-end pr-1">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={Boolean(ref.completed)}
                        aria-label="Tandai rujukan {ref.title} sebagai selesai"
                        onclick={() => onToggleReferenceCompleted(selectedNode.id, ref)}
                        title={ref.completed
                          ? countsForProgress
                            ? 'Selesai (dihitung progres)'
                            : 'Sudah dibaca (tidak dihitung progres)'
                          : countsForProgress
                            ? 'Tandai selesai'
                            : 'Tandai dibaca (opsional/berbayar, tidak memengaruhi progres)'}
                        class="w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer {ref.completed
                          ? 'bg-[var(--accent-green)] border-[var(--accent-green)] text-[var(--bg-primary)]'
                          : 'roadmap-check-idle hover:border-[var(--accent-blue)]'}"
                      >
                        {#if ref.completed}
                          <Check class="w-3 h-3 stroke-[2.5]" />
                        {/if}
                      </button>
                    </div>
                  </div>
                {/each}
              </div>
            {:else}
              <div class="px-2 py-2 text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada rujukan.
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <div>
        <div class="flex items-center justify-between">
          <button
            type="button"
            onclick={() => (isNotesSectionOpen = !isNotesSectionOpen)}
            class="inline-flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
          >
            <ChevronDown
              class="w-3.5 h-3.5 transition-transform duration-150 {isNotesSectionOpen
                ? 'rotate-0'
                : '-rotate-90'}"
            />
            <span>Catatan</span>
          </button>

          <button
            type="button"
            onclick={() => {
              isNotesSectionOpen = true
              isAddingNote = !isAddingNote
            }}
            title="Tambah catatan untuk subtopik ini"
            class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Plus class="w-3.5 h-3.5" />
          </button>
        </div>

        {#if isNotesSectionOpen}
          {#if isAddingNote}
            <form
              onsubmit={submitSubtopicNote}
              class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2"
            >
              <input
                type="text"
                bind:value={newNoteTitle}
                placeholder="Judul catatan baru..."
                class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
              />
              <div class="flex justify-end gap-1.5">
                <button
                  type="button"
                  onclick={() => (isAddingNote = false)}
                  class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!newNoteTitle.trim() || isSavingNote}
                  class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-50"
                >
                  {isSavingNote ? 'Menyimpan...' : 'Tambah'}
                </button>
              </div>
            </form>
          {/if}

          <div class="mt-2.5 space-y-1.5">
            {#if Array.isArray(selectedNode.notes) && selectedNode.notes.length > 0}
              {#each selectedNode.notes as note (note.id || note.title)}
                <button
                  type="button"
                  onclick={() =>
                    onOpenNoteInEditor({
                      title: note.title,
                      subtopic: selectedNode.title,
                      field: activeField
                    })}
                  class="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-surface)] text-xs font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors flex items-center gap-2"
                >
                  <FileText class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  <span class="truncate">{note.title}</span>
                </button>
              {/each}
            {:else}
              <div class="px-2 py-2 text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada catatan.
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <RoadmapDrawerPracticeSection
        title="Latihan Soal"
        mode="questions"
        items={selectedNode.questions || []}
        {activeField}
        subtopic={selectedNode?.title || ''}
        bind:isOpen={isQuestionsSectionOpen}
        {onOpenPractice}
      />

      <RoadmapDrawerPracticeSection
        title="Latihan Coding"
        mode="coding"
        items={selectedNode.coding || []}
        {activeField}
        subtopic={selectedNode?.title || ''}
        bind:isOpen={isCodingSectionOpen}
        {onOpenPractice}
      />
    </div>
  </aside>
{/if}

<style>
  .roadmap-rel-card {
    border: 1px solid var(--border-color);
    background-color: color-mix(in srgb, var(--bg-surface) 75%, transparent);
  }

  .roadmap-rel-card:hover {
    background-color: var(--bg-surface);
  }

  .roadmap-rel-card-initial:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 55%, var(--border-color));
  }

  .roadmap-rel-card-terminal:hover {
    border-color: color-mix(in srgb, var(--accent-cyan) 55%, var(--border-color));
  }

  .roadmap-divide-y > :not([hidden]) ~ :not([hidden]) {
    border-top: 1px solid color-mix(in srgb, var(--border-color) 60%, transparent);
  }

  :global(.roadmap-badge-mudah) {
    background-color: color-mix(in srgb, var(--accent-green) 15%, transparent);
    color: var(--accent-green);
    border-color: color-mix(in srgb, var(--accent-green) 35%, transparent);
  }

  :global(.roadmap-badge-sedang) {
    background-color: color-mix(in srgb, var(--accent-yellow) 15%, transparent);
    color: var(--accent-yellow);
    border-color: color-mix(in srgb, var(--accent-yellow) 35%, transparent);
  }

  :global(.roadmap-badge-sulit) {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);
  }

  .roadmap-ref-tag-article {
    background-color: color-mix(in srgb, var(--accent-green) 15%, transparent);
    color: var(--accent-green);
    border-color: color-mix(in srgb, var(--accent-green) 35%, transparent);
  }

  .roadmap-ref-tag-video {
    background-color: color-mix(in srgb, var(--accent-purple) 16%, transparent);
    color: var(--accent-purple);
    border-color: color-mix(in srgb, var(--accent-purple) 36%, transparent);
  }

  .roadmap-ref-tag-course {
    background-color: color-mix(in srgb, var(--accent-yellow) 16%, transparent);
    color: var(--accent-yellow);
    border-color: color-mix(in srgb, var(--accent-yellow) 36%, transparent);
  }

  .roadmap-ref-tag-docs {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
    border-color: color-mix(in srgb, var(--accent-blue) 36%, transparent);
  }

  .roadmap-ref-tag-book {
    background-color: color-mix(in srgb, var(--accent-cyan) 16%, transparent);
    color: var(--accent-cyan);
    border-color: color-mix(in srgb, var(--accent-cyan) 36%, transparent);
  }

  .roadmap-ref-tag-paper {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);
  }

  .roadmap-ref-tag-blog {
    background-color: color-mix(in srgb, var(--text-secondary) 14%, transparent);
    color: var(--text-secondary);
    border-color: color-mix(in srgb, var(--text-secondary) 32%, transparent);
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

  .roadmap-drawer-backdrop {
    background-color: rgba(0, 0, 0, 0.45);
    backdrop-filter: none;
    animation: roadmapBackdropFade 150ms ease-out;
  }

  .roadmap-drawer-panel {
    animation: roadmapDrawerSlideIn 160ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .roadmap-node-desc {
    user-select: text;
    -webkit-user-select: text;
  }

  .roadmap-node-desc :global(p) {
    margin: 0 0 0.4rem 0;
  }

  .roadmap-node-desc :global(p:last-child) {
    margin-bottom: 0;
  }

  .roadmap-node-desc :global(strong) {
    font-weight: 600;
    color: var(--text-primary);
  }

  .roadmap-node-desc :global(em) {
    font-style: italic;
  }

  .roadmap-node-desc :global(ul),
  .roadmap-node-desc :global(ol) {
    margin: 0.3rem 0;
    padding-left: 1.15rem;
  }

  .roadmap-node-desc :global(ul) {
    list-style: disc;
  }

  .roadmap-node-desc :global(ol) {
    list-style: decimal;
  }

  .roadmap-node-desc :global(code:not(pre code)) {
    font-family: var(--font-mono);
    font-size: 0.9em;
    padding: 0.05rem 0.28rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    color: var(--accent-blue);
  }

  .roadmap-node-desc :global(pre:not(.wysiwyg-code-block pre)) {
    margin: 0.4rem 0;
    padding: 0.5rem 0.65rem;
    border-radius: 0.45rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    overflow-x: auto;
  }

  .roadmap-node-desc :global(pre:not(.wysiwyg-code-block pre) code) {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
  }

  .roadmap-node-desc :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .roadmap-node-desc :global(.katex) {
    font-size: 1.03em;
    line-height: 1.2;
  }

  @keyframes roadmapBackdropFade {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes roadmapDrawerSlideIn {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
</style>

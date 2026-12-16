<script>
  import { Plus, X, FileText, BookOpen, Code2, HelpCircle } from 'lucide-svelte'

  let {
    activeField = '',
    selectedNode = null,
    selectedNodeReferences = [],
    allNotes = [],
    practiceItems = [],
    onAddReference = () => {},
    onRemoveReference = () => {},
    onAddNoteLink = () => {},
    onRemoveNoteLink = () => {},
    onAddPracticeLink = () => {},
    onRemovePracticeLink = () => {},
    onOpenWebSource = () => {},
    onOpenPractice = () => {}
  } = $props()

  let isAddingRef = $state(false)
  let newRefTitle = $state('')
  let newRefUrl = $state('')
  let newRefType = $state('Article')
  let newRefOptional = $state(false)
  let newRefPaid = $state(false)

  let isAddingNoteLink = $state(false)
  let selectedNoteToLink = $state('')
  let customNoteTitleInput = $state('')

  let isAddingQuestionLink = $state(false)
  let selectedQuestionToLink = $state('')

  let isAddingCodingLink = $state(false)
  let selectedCodingToLink = $state('')

  let lastNodeId = ''
  $effect(() => {
    const id = selectedNode?.id || ''
    if (id !== lastNodeId) {
      lastNodeId = id
      isAddingRef = false
      isAddingNoteLink = false
      isAddingQuestionLink = false
      isAddingCodingLink = false
      selectedNoteToLink = ''
      customNoteTitleInput = ''
      selectedQuestionToLink = ''
      selectedCodingToLink = ''
    }
  })

  let availableNotesToLink = $derived.by(() => {
    if (!selectedNode) return []
    const linked = Array.isArray(selectedNode.notes) ? selectedNode.notes : []
    const linkedRels = new Set(
      linked
        .map((n) => String(n?.relativePath || '').replace(/\\/g, '/').toLowerCase())
        .filter(Boolean)
    )
    const linkedTitles = new Set(
      linked.map((n) => String(n?.title || '').trim().toLowerCase()).filter(Boolean)
    )
    const list = Array.isArray(allNotes) ? allNotes : []
    return list
      .filter((note) => {
        const rel = String(note?.relativePath || '').replace(/\\/g, '/').toLowerCase()
        const title = String(note?.title || '').trim().toLowerCase()
        if (rel && linkedRels.has(rel)) return false
        if (title && linkedTitles.has(title)) return false
        return Boolean(title || rel)
      })
      .sort((a, b) => {
        const aSame = String(a?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        const bSame = String(b?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        if (aSame !== bSame) return aSame ? -1 : 1
        return String(a?.title || '').localeCompare(String(b?.title || ''))
      })
  })

  let availableQuestionsToLink = $derived.by(() => {
    if (!selectedNode) return []
    const linked = Array.isArray(selectedNode.questions) ? selectedNode.questions : []
    const linkedKeys = new Set(
      linked
        .map((q) => String(q?.relativePath || q?.id || '').replace(/\\/g, '/').toLowerCase())
        .filter(Boolean)
    )
    return (Array.isArray(practiceItems) ? practiceItems : [])
      .filter((item) => {
        if (item?.category === 'coding') return false
        const k = String(item?.relativePath || item?.id || '').replace(/\\/g, '/').toLowerCase()
        return Boolean(k) && !linkedKeys.has(k)
      })
      .sort((a, b) => {
        const aSame = String(a?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        const bSame = String(b?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        if (aSame !== bSame) return aSame ? -1 : 1
        return String(a?.title || '').localeCompare(String(b?.title || ''))
      })
  })

  let availableCodingToLink = $derived.by(() => {
    if (!selectedNode) return []
    const linked = Array.isArray(selectedNode.coding) ? selectedNode.coding : []
    const linkedKeys = new Set(
      linked
        .map((c) => String(c?.relativePath || c?.id || '').replace(/\\/g, '/').toLowerCase())
        .filter(Boolean)
    )
    return (Array.isArray(practiceItems) ? practiceItems : [])
      .filter((item) => {
        if (item?.category !== 'coding') return false
        const k = String(item?.relativePath || item?.id || '').replace(/\\/g, '/').toLowerCase()
        return Boolean(k) && !linkedKeys.has(k)
      })
      .sort((a, b) => {
        const aSame = String(a?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        const bSame = String(b?.field || '').toLowerCase() === String(activeField || '').toLowerCase()
        if (aSame !== bSame) return aSame ? -1 : 1
        return String(a?.title || '').localeCompare(String(b?.title || ''))
      })
  })

  function submitAddReference(e) {
    e?.preventDefault()
    if (!selectedNode) return
    if (!newRefTitle.trim() && !newRefUrl.trim()) return
    onAddReference(selectedNode.id, {
      title: newRefTitle.trim(),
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
    isAddingRef = false
  }

  function submitAddNoteLink(e) {
    e?.preventDefault()
    if (!selectedNode) return
    if (selectedNoteToLink) {
      const found = availableNotesToLink.find(
        (n) => (n.relativePath || n.id || n.title) === selectedNoteToLink
      )
      if (found) {
        onAddNoteLink(selectedNode.id, {
          id: found.id,
          title: found.title,
          relativePath: found.relativePath || ''
        })
        selectedNoteToLink = ''
        isAddingNoteLink = false
        return
      }
    }
    const manualTitle = customNoteTitleInput.trim()
    if (manualTitle) {
      onAddNoteLink(selectedNode.id, { title: manualTitle })
      customNoteTitleInput = ''
      isAddingNoteLink = false
    }
  }

  function submitAddQuestionLink(e) {
    e?.preventDefault()
    if (!selectedNode || !selectedQuestionToLink) return
    const found = availableQuestionsToLink.find(
      (item) => (item.relativePath || item.id) === selectedQuestionToLink
    )
    if (found) {
      onAddPracticeLink(selectedNode.id, 'questions', found)
      selectedQuestionToLink = ''
      isAddingQuestionLink = false
    }
  }

  function submitAddCodingLink(e) {
    e?.preventDefault()
    if (!selectedNode || !selectedCodingToLink) return
    const found = availableCodingToLink.find(
      (item) => (item.relativePath || item.id) === selectedCodingToLink
    )
    if (found) {
      onAddPracticeLink(selectedNode.id, 'coding', found)
      selectedCodingToLink = ''
      isAddingCodingLink = false
    }
  }
</script>

<section class="pt-4 border-t border-[var(--border-color)] space-y-4">
  <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
    Konten Terkait
  </h3>

  <div class="space-y-1.5">
    <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
      <span class="inline-flex items-center gap-1.5">
        <BookOpen class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
        <span>Rujukan ({selectedNodeReferences.length})</span>
      </span>
      <button
        type="button"
        onclick={() => (isAddingRef = !isAddingRef)}
        title="Tambah kaitan rujukan"
        aria-label="Tambah kaitan rujukan"
        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Plus class="w-3 h-3" />
        <span>Tambah</span>
      </button>
    </div>

    {#if isAddingRef}
      <form
        onsubmit={submitAddReference}
        class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/90 space-y-2"
      >
        <input
          type="text"
          bind:value={newRefTitle}
          placeholder="Judul sumber rujukan..."
          class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
        />
        <div class="flex items-center gap-1.5">
          <select
            bind:value={newRefType}
            aria-label="Jenis rujukan"
            class="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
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
            class="flex-1 min-w-0 px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
          />
        </div>
        <div class="flex items-center justify-between gap-2 text-[10px] font-sans text-[var(--text-secondary)]">
          <div class="flex items-center gap-2.5">
            <label class="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" bind:checked={newRefOptional} />
              <span>Opsional</span>
            </label>
            <label class="inline-flex items-center gap-1 cursor-pointer">
              <input type="checkbox" bind:checked={newRefPaid} />
              <span>Berbayar</span>
            </label>
          </div>
          <div class="flex items-center gap-1">
            <button
              type="button"
              onclick={() => (isAddingRef = false)}
              class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!newRefTitle.trim() && !newRefUrl.trim()}
              class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40"
            >
              Simpan
            </button>
          </div>
        </div>
      </form>
    {/if}

    {#if selectedNodeReferences.length > 0}
      <div class="space-y-1">
        {#each selectedNodeReferences as ref (ref.id || ref.title)}
          <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
            <span class="px-1.5 py-0.5 rounded text-[9.5px] font-sans border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
              {ref.type || 'Article'}
            </span>
            <button
              type="button"
              onclick={() => ref.url && onOpenWebSource(ref.url)}
              title={ref.url || ref.title}
              class="flex-1 min-w-0 text-left text-[11px] font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] truncate transition-colors"
            >
              {ref.title}
            </button>
            <button
              type="button"
              onclick={() => onRemoveReference(selectedNode.id, ref)}
              title="Hapus kaitan rujukan"
              aria-label="Hapus rujukan {ref.title}"
              class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        {/each}
      </div>
    {:else if !isAddingRef}
      <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
        Belum ada rujukan terkait.
      </div>
    {/if}
  </div>

  <div class="space-y-1.5">
    <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
      <span class="inline-flex items-center gap-1.5">
        <FileText class="w-3.5 h-3.5 text-[var(--accent-green)]" />
        <span>Catatan ({Array.isArray(selectedNode.notes) ? selectedNode.notes.length : 0})</span>
      </span>
      <button
        type="button"
        onclick={() => (isAddingNoteLink = !isAddingNoteLink)}
        title="Tambah kaitan catatan"
        aria-label="Tambah kaitan catatan"
        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Plus class="w-3 h-3" />
        <span>Kaitkan</span>
      </button>
    </div>

    {#if isAddingNoteLink}
      <form
        onsubmit={submitAddNoteLink}
        class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/90 space-y-2"
      >
        {#if availableNotesToLink.length > 0}
          <select
            bind:value={selectedNoteToLink}
            aria-label="Pilih catatan workspace"
            class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            <option value="">Pilih catatan dari workspace...</option>
            {#each availableNotesToLink as noteItem (noteItem.relativePath || noteItem.id || noteItem.title)}
              <option value={noteItem.relativePath || noteItem.id || noteItem.title}>
                {noteItem.title}{noteItem.field ? ` (${noteItem.field})` : ''}
              </option>
            {/each}
          </select>
        {/if}
        <input
          type="text"
          bind:value={customNoteTitleInput}
          disabled={Boolean(selectedNoteToLink)}
          placeholder={availableNotesToLink.length > 0
            ? 'Atau tulis judul catatan baru...'
            : 'Tulis judul catatan...'}
          class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-50 select-text"
        />
        <div class="flex justify-end gap-1">
          <button
            type="button"
            onclick={() => (isAddingNoteLink = false)}
            class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!selectedNoteToLink && !customNoteTitleInput.trim()}
            class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40"
          >
            Tambah
          </button>
        </div>
      </form>
    {/if}

    {#if Array.isArray(selectedNode.notes) && selectedNode.notes.length > 0}
      <div class="space-y-1">
        {#each selectedNode.notes as note (note.id || note.relativePath || note.title)}
          <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
            <FileText class="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <div class="flex-1 min-w-0">
              <div class="text-[11px] font-sans text-[var(--text-primary)] truncate">
                {note.title}
              </div>
              {#if note.relativePath}
                <div class="text-[9.5px] font-sans text-[var(--text-muted)] truncate">
                  {note.relativePath}
                </div>
              {/if}
            </div>
            <button
              type="button"
              onclick={() => onRemoveNoteLink(selectedNode.id, note)}
              title="Kurangi kaitan catatan"
              aria-label="Hapus kaitan catatan {note.title}"
              class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        {/each}
      </div>
    {:else if !isAddingNoteLink}
      <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
        Belum ada catatan terkait.
      </div>
    {/if}
  </div>

  <div class="space-y-1.5">
    <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
      <span class="inline-flex items-center gap-1.5">
        <HelpCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
        <span>Soal ({Array.isArray(selectedNode.questions) ? selectedNode.questions.length : 0})</span>
      </span>
      <button
        type="button"
        onclick={() => (isAddingQuestionLink = !isAddingQuestionLink)}
        title="Tambah kaitan latihan soal"
        aria-label="Tambah kaitan latihan soal"
        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Plus class="w-3 h-3" />
        <span>Kaitkan</span>
      </button>
    </div>

    {#if isAddingQuestionLink}
      <form
        onsubmit={submitAddQuestionLink}
        class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/90 space-y-2"
      >
        {#if availableQuestionsToLink.length > 0}
          <select
            bind:value={selectedQuestionToLink}
            aria-label="Pilih latihan soal"
            class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            <option value="">Pilih latihan soal...</option>
            {#each availableQuestionsToLink as qItem (qItem.relativePath || qItem.id)}
              <option value={qItem.relativePath || qItem.id}>
                {qItem.title}{qItem.field ? ` (${qItem.field})` : ''}
              </option>
            {/each}
          </select>
          <div class="flex items-center justify-end gap-1">
            <button
              type="button"
              onclick={() => (isAddingQuestionLink = false)}
              class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!selectedQuestionToLink}
              class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40"
            >
              Tambah
            </button>
          </div>
        {:else}
          <div class="text-[11px] font-sans text-[var(--text-muted)]">
            Belum ada soal lain di workspace untuk dikaitkan.
          </div>
          <div class="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onclick={() =>
                onOpenPractice({
                  mode: 'questions',
                  field: activeField || '',
                  subtopic: selectedNode?.title || ''
                })}
              class="text-[10px] font-sans text-[var(--accent-blue)] hover:underline"
            >
              + Buat Soal via AI
            </button>
            <button
              type="button"
              onclick={() => (isAddingQuestionLink = false)}
              class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Tutup
            </button>
          </div>
        {/if}
      </form>
    {/if}

    {#if Array.isArray(selectedNode.questions) && selectedNode.questions.length > 0}
      <div class="space-y-1">
        {#each selectedNode.questions as q (q.id || q.relativePath || q.title)}
          <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
            <span
              class="w-1.5 h-1.5 rounded-full shrink-0 {q.completed
                ? 'bg-[var(--accent-green)]'
                : q.status === 'attempted'
                  ? 'bg-[var(--accent-yellow)]'
                  : 'bg-[var(--text-muted)]'}"
            ></span>
            <button
              type="button"
              onclick={() =>
                onOpenPractice({
                  action: q.filePath ? 'open' : 'browse',
                  filePath: q.filePath || '',
                  mode: q.category || 'questions',
                  category: q.category || 'questions',
                  field: activeField || '',
                  subtopic: selectedNode?.title || ''
                })}
              class="flex-1 min-w-0 text-left text-[11px] font-sans text-[var(--text-primary)] hover:text-[var(--accent-blue)] truncate transition-colors"
            >
              {q.title}
            </button>
            {#if q.difficulty}
              <span class="px-1.5 py-0.5 rounded text-[9.5px] font-sans border border-[var(--border-color)] text-[var(--text-muted)] shrink-0">
                {q.difficulty}
              </span>
            {/if}
            <button
              type="button"
              onclick={() => onRemovePracticeLink(selectedNode.id, 'questions', q)}
              title="Kurangi kaitan soal"
              aria-label="Hapus kaitan soal {q.title}"
              class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        {/each}
      </div>
    {:else if !isAddingQuestionLink}
      <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
        Belum ada soal terkait.
      </div>
    {/if}
  </div>

  <div class="space-y-1.5">
    <div class="flex items-center justify-between text-[11px] font-sans text-[var(--text-secondary)]">
      <span class="inline-flex items-center gap-1.5">
        <Code2 class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
        <span>Coding ({Array.isArray(selectedNode.coding) ? selectedNode.coding.length : 0})</span>
      </span>
      <button
        type="button"
        onclick={() => (isAddingCodingLink = !isAddingCodingLink)}
        title="Tambah kaitan latihan coding"
        aria-label="Tambah kaitan latihan coding"
        class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Plus class="w-3 h-3" />
        <span>Kaitkan</span>
      </button>
    </div>

    {#if isAddingCodingLink}
      <form
        onsubmit={submitAddCodingLink}
        class="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/90 space-y-2"
      >
        {#if availableCodingToLink.length > 0}
          <select
            bind:value={selectedCodingToLink}
            aria-label="Pilih latihan coding"
            class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            <option value="">Pilih latihan coding...</option>
            {#each availableCodingToLink as cItem (cItem.relativePath || cItem.id)}
              <option value={cItem.relativePath || cItem.id}>
                {cItem.title}{cItem.language ? ` [${cItem.language}]` : ''}
              </option>
            {/each}
          </select>
          <div class="flex items-center justify-end gap-1">
            <button
              type="button"
              onclick={() => (isAddingCodingLink = false)}
              class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!selectedCodingToLink}
              class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-40"
            >
              Tambah
            </button>
          </div>
        {:else}
          <div class="text-[11px] font-sans text-[var(--text-muted)]">
            Belum ada latihan coding lain di workspace untuk dikaitkan.
          </div>
          <div class="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onclick={() =>
                onOpenPractice({
                  mode: 'coding',
                  field: activeField || '',
                  subtopic: selectedNode?.title || ''
                })}
              class="text-[10px] font-sans text-[var(--accent-blue)] hover:underline"
            >
              + Buat Coding via AI
            </button>
            <button
              type="button"
              onclick={() => (isAddingCodingLink = false)}
              class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Tutup
            </button>
          </div>
        {/if}
      </form>
    {/if}

    {#if Array.isArray(selectedNode.coding) && selectedNode.coding.length > 0}
      <div class="space-y-1">
        {#each selectedNode.coding as c (c.id || c.relativePath || c.title)}
          <div class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70">
            <span
              class="w-1.5 h-1.5 rounded-full shrink-0 {c.completed
                ? 'bg-[var(--accent-green)]'
                : c.status === 'attempted'
                  ? 'bg-[var(--accent-yellow)]'
                  : 'bg-[var(--text-muted)]'}"
            ></span>
            <button
              type="button"
              onclick={() =>
                onOpenPractice({
                  action: c.filePath ? 'open' : 'browse',
                  filePath: c.filePath || '',
                  mode: 'coding',
                  category: 'coding',
                  field: activeField || '',
                  subtopic: selectedNode?.title || ''
                })}
              class="flex-1 min-w-0 text-left text-[11px] font-sans text-[var(--text-primary)] hover:text-[var(--accent-cyan)] truncate transition-colors"
            >
              {c.title}
            </button>
            {#if c.language}
              <span class="px-1.5 py-0.5 rounded text-[9.5px] font-sans border border-[var(--border-color)] text-[var(--text-muted)] shrink-0">
                {c.language}
              </span>
            {/if}
            <button
              type="button"
              onclick={() => onRemovePracticeLink(selectedNode.id, 'coding', c)}
              title="Kurangi kaitan coding"
              aria-label="Hapus kaitan coding {c.title}"
              class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors shrink-0"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        {/each}
      </div>
    {:else if !isAddingCodingLink}
      <div class="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
        Belum ada latihan coding terkait.
      </div>
    {/if}
  </div>
</section>

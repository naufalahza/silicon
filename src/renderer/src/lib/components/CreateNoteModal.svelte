<script>
  import { onMount, tick } from 'svelte'
  import {
    FilePlus2,
    X,
    Tag,
    ArrowRight
  } from 'lucide-svelte'

  let {
    defaultField = null,
    targetDirPath = '',
    targetDirLabel = '',
    isSubmitting = false,
    onClose = () => {},
    onCreate = async () => {}
  } = $props()

  let title = $state('')
  let selectedField = $state('')
  let customTags = $state([])
  let tagInput = $state('')
  let errorMsg = $state('')
  let titleInputEl = $state(null)

  function sanitizePreviewName(raw) {
    const clean = String(raw || '')
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
    return clean || 'Catatan Baru'
  }

  let pathPreview = $derived.by(() => {
    const fileName = `${sanitizePreviewName(title)}.md`
    const cleanDir = String(targetDirLabel || '')
      .replace(/\\/g, '/')
      .replace(/^\/+|\/+$/g, '')
    return cleanDir ? `${cleanDir}/${fileName}` : fileName
  })

  function addTagFromInput() {
    const clean = tagInput.trim()
    if (!clean) return
    if (!customTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      customTags = [...customTags, clean]
    }
    tagInput = ''
  }

  function handleTagKeydown(e) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTagFromInput()
    } else if (e.key === 'Backspace' && !tagInput && customTags.length > 0) {
      customTags = customTags.slice(0, -1)
    }
  }

  function removeCustomTag(tagToRemove) {
    customTags = customTags.filter((t) => t !== tagToRemove)
  }

  async function handleSubmit(e) {
    e?.preventDefault()
    errorMsg = ''
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      errorMsg = 'Judul catatan wajib diisi.'
      titleInputEl?.focus()
      return
    }
    if (tagInput.trim()) {
      addTagFromInput()
    }

    try {
      await onCreate({
        title: cleanTitle,
        field: selectedField || null,
        targetDirPath: targetDirPath || null,
        tags: customTags.map((t) => String(t)),
        body: ''
      })
    } catch (err) {
      errorMsg = err?.message || 'Gagal membuat catatan baru.'
    }
  }

  function handleBackdropKeydown(e) {
    if (e.key === 'Escape' && !isSubmitting) {
      onClose()
    }
  }

  onMount(async () => {
    if (defaultField) {
      selectedField = defaultField
      customTags = [defaultField]
    }
    await tick()
    titleInputEl?.focus()
  })
</script>

<svelte:window onkeydown={handleBackdropKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  onclick={() => !isSubmitting && onClose()}
  class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
>
  <div
    onclick={(e) => e.stopPropagation()}
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-labelledby="create-note-modal-title"
    class="w-full max-w-[540px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden flex flex-col"
  >
    <!-- Header -->
    <div class="px-5 py-4 border-b border-[var(--border-color)]/80 bg-[var(--bg-secondary)]/70 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/30 flex items-center justify-center text-[var(--accent-blue)] shrink-0">
          <FilePlus2 class="w-4 h-4" />
        </div>
        <div class="min-w-0">
          <h2 id="create-note-modal-title" class="text-sm font-sans font-semibold text-[var(--text-primary)] leading-tight">
            Tambah Catatan Baru
          </h2>
          <p class="text-[11px] font-sans text-[var(--text-secondary)] mt-0.5 truncate">
            Buat catatan Markdown baru dan buka langsung di editor visual
          </p>
        </div>
      </div>

      <button
        type="button"
        onclick={() => !isSubmitting && onClose()}
        aria-label="Tutup dialog"
        class="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <!-- Form Body -->
    <form onsubmit={handleSubmit} class="p-5 space-y-4">
      <!-- Judul Catatan -->
      <div>
        <label for="new-note-title-input" class="block text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
          Judul Catatan
        </label>
        <input
          id="new-note-title-input"
          bind:this={titleInputEl}
          bind:value={title}
          type="text"
          disabled={isSubmitting}
          placeholder="Contoh: Memori Cache, Virtual Memory, Indeks B-Tree..."
          class="w-full h-10 px-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors select-text"
        />
        {#if errorMsg}
          <p class="mt-1.5 text-xs font-sans text-[var(--accent-red)]">{errorMsg}</p>
        {/if}
      </div>

      <!-- Topik / Tags -->
      <div>
        <span class="flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
          <Tag class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>Topik & Tag</span>
        </span>
        <div class="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-wrap items-center gap-1.5 focus-within:border-[var(--accent-blue)] transition-colors">
          {#each customTags as tag (tag)}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25">
              <span>{tag}</span>
              <button
                type="button"
                onclick={() => removeCustomTag(tag)}
                aria-label="Hapus topik {tag}"
                class="hover:text-[var(--accent-red)] transition-colors"
              >
                <X class="w-3 h-3" />
              </button>
            </span>
          {/each}
          <input
            type="text"
            bind:value={tagInput}
            onkeydown={handleTagKeydown}
            onblur={addTagFromInput}
            disabled={isSubmitting}
            placeholder={customTags.length === 0 ? 'Ketik topik lalu tekan Enter...' : 'Tambah tag...'}
            class="flex-1 min-w-[120px] bg-transparent text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text py-0.5"
          />
        </div>
      </div>

      <!-- Lokasi File Preview -->
      <div class="flex flex-col gap-0.5 pt-0.5">
        <span class="text-[11px] font-sans text-[var(--text-muted)]">Lokasi file</span>
        <span class="text-[11px] font-sans text-[var(--text-secondary)] break-all" title={pathPreview}>
          {pathPreview}
        </span>
      </div>

      <!-- Footer Actions -->
      <div class="pt-1 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={onClose}
          disabled={isSubmitting}
          class="px-3.5 py-2 rounded-lg text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={!title.trim() || isSubmitting}
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-45 transition-opacity"
        >
          {#if isSubmitting}
            <span>Membuat...</span>
          {:else}
            <span>Buat & Buka Catatan</span>
            <ArrowRight class="w-3.5 h-3.5" />
          {/if}
        </button>
      </div>
    </form>
  </div>
</div>

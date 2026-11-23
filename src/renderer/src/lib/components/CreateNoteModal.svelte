<script>
  import { onMount, tick } from 'svelte'
  import {
    FilePlus2,
    X,
    Folder,
    Tag,
    Plus,
    FileText,
    BookOpen,
    Layers,
    ArrowRight
  } from 'lucide-svelte'
  import { NOTE_TEMPLATES } from '$lib/markdown/noteSerializer.js'

  let {
    fields = [],
    defaultField = null,
    isSubmitting = false,
    onClose = () => {},
    onCreate = async () => {}
  } = $props()

  let title = $state('')
  let selectedField = $state('')
  let customTags = $state([])
  let tagInput = $state('')
  let selectedTemplateId = $state('blank')
  let errorMsg = $state('')
  let titleInputEl = $state(null)

  const TEMPLATE_ICONS = {
    blank: FileText,
    summary: BookOpen,
    concept: Layers
  }

  function sanitizePreviewName(raw) {
    const clean = String(raw || '')
      .replace(/[<>:"/\\|?*]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
    return clean || 'Catatan Baru'
  }

  let effectiveTags = $derived.by(() => {
    const list = []
    const seen = new Set()
    if (selectedField) {
      list.push(selectedField)
      seen.add(selectedField.toLowerCase())
    }
    for (const t of customTags) {
      const k = t.toLowerCase()
      if (!seen.has(k)) {
        seen.add(k)
        list.push(t)
      }
    }
    return list
  })

  let pathPreview = $derived.by(() => {
    const fileName = `${sanitizePreviewName(title)}.md`
    if (selectedField) {
      return `notes/${sanitizePreviewName(selectedField)}/${fileName}`
    }
    return `notes/${fileName}`
  })

  function addTagFromInput() {
    const clean = tagInput.trim()
    if (!clean) return
    if (
      clean.toLowerCase() !== selectedField.toLowerCase() &&
      !customTags.some((t) => t.toLowerCase() === clean.toLowerCase())
    ) {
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
    if (tagToRemove.toLowerCase() === selectedField.toLowerCase()) {
      selectedField = ''
    } else {
      customTags = customTags.filter((t) => t !== tagToRemove)
    }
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

    const template = NOTE_TEMPLATES.find((t) => t.id === selectedTemplateId) || NOTE_TEMPLATES[0]
    const body = template.buildBody(cleanTitle)

    try {
      await onCreate({
        title: cleanTitle,
        field: selectedField || null,
        tags: effectiveTags,
        body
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
    if (defaultField) selectedField = defaultField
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

      <!-- Bidang / Folder Penyimpanan -->
      <div>
        <label for="new-note-field-select" class="flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
          <Folder class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>Bidang / Folder</span>
        </label>
        <select
          id="new-note-field-select"
          bind:value={selectedField}
          disabled={isSubmitting}
          class="w-full h-9 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
        >
          <option value="">Catatan Umum (notes/)</option>
          {#each fields as f (f.name)}
            <option value={f.name}>{f.name}</option>
          {/each}
        </select>
      </div>

      <!-- Topik / Tags -->
      <div>
        <span class="flex items-center gap-1.5 text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
          <Tag class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>Topik & Tag</span>
        </span>
        <div class="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] flex flex-wrap items-center gap-1.5 focus-within:border-[var(--accent-blue)] transition-colors">
          {#each effectiveTags as tag (tag)}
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
            placeholder={effectiveTags.length === 0 ? 'Ketik topik lalu tekan Enter...' : 'Tambah tag...'}
            class="flex-1 min-w-[120px] bg-transparent text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text py-0.5"
          />
        </div>
      </div>

      <!-- Struktur Awal / Template -->
      <div>
        <span class="block text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
          Struktur Awal
        </span>
        <div class="grid grid-cols-3 gap-2.5">
          {#each NOTE_TEMPLATES as tpl (tpl.id)}
            {@const TplIcon = TEMPLATE_ICONS[tpl.id] || FileText}
            {@const active = selectedTemplateId === tpl.id}
            <button
              type="button"
              onclick={() => (selectedTemplateId = tpl.id)}
              disabled={isSubmitting}
              class="text-left p-2.5 rounded-xl border transition-all duration-150 flex flex-col gap-1.5 {active
                ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
                : 'border-[var(--border-color)] bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-hover)]/60'}"
            >
              <div class="flex items-center gap-1.5">
                <TplIcon class="w-3.5 h-3.5 shrink-0 {active ? 'text-[var(--accent-blue)]' : 'text-[var(--text-secondary)]'}" />
                <span class="text-xs font-sans font-medium truncate {active ? 'text-[var(--accent-blue)]' : 'text-[var(--text-primary)]'}">
                  {tpl.name}
                </span>
              </div>
              <p class="text-[10.5px] font-sans text-[var(--text-secondary)] leading-snug line-clamp-2">
                {tpl.description}
              </p>
            </button>
          {/each}
        </div>
      </div>

      <!-- Lokasi File Preview -->
      <div class="px-3 py-2 rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)]/60 flex items-center justify-between gap-2">
        <span class="text-[11px] font-sans text-[var(--text-muted)] shrink-0">Lokasi file</span>
        <span class="text-[11px] font-mono text-[var(--text-secondary)] truncate" title={pathPreview}>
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
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-45 transition-opacity"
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

<script>
  import { onDestroy } from 'svelte'
  import {
    Plus,
    X,
    ArrowUpRight,
    Box,
    Sparkles,
    Search,
    Check,
    Palette,
    RotateCcw
  } from 'lucide-svelte'
  import { FIELD_COLOR_PRESETS, normalizeHexColor } from '../../fieldColors.js'

  let {
    activeField = '',
    roadmap = null,
    allNodes = [],
    allGroups = [],
    allEdges = [],
    selectedNode = null,
    selectedGroup = null,
    defaultGraphColor = '#61AFEF',
    nodeListSearch = $bindable(''),
    onRenameField = async () => null,
    onUpdateFieldDescription = () => {},
    onUpdateFieldColor = () => {},
    onAddNode = () => {},
    onAddGroup = () => {},
    onSelectNode = () => {},
    onSelectGroup = () => {},
    onAutoLayout = () => {}
  } = $props()

  let colorPickerEl = $state(null)
  let customColorHexInput = $state('')
  let draggingColor = $state('')
  let draggingColorField = ''

  let savedGraphColor = $derived(normalizeHexColor(roadmap?.graphColor || ''))
  let resolvedGraphColor = $derived(
    savedGraphColor || normalizeHexColor(defaultGraphColor) || '#61AFEF'
  )
  let effectiveGraphColor = $derived(draggingColor || resolvedGraphColor)

  let lastActiveFieldForColor = ''
  let fieldTitleDraft = $state('')
  let fieldTitleError = $state('')
  let isRenamingField = $state(false)
  let fieldTitleInputEl = $state(null)
  let isFieldTitleDirty = $derived(
    fieldTitleDraft.trim() !== String(activeField || '').trim()
  )

  let filteredNodes = $derived.by(() => {
    const q = nodeListSearch.trim().toLowerCase()
    if (!q) return allNodes
    return allNodes.filter((n) => {
      const title = String(n?.title || '').toLowerCase()
      const group = String(n?.group || '').toLowerCase()
      return title.includes(q) || group.includes(q)
    })
  })

  $effect(() => {
    if (activeField !== lastActiveFieldForColor) {
      lastActiveFieldForColor = activeField
      draggingColor = ''
      draggingColorField = ''
      fieldTitleDraft = activeField || ''
      fieldTitleError = ''
    }
  })

  $effect(() => {
    if (!draggingColor) {
      customColorHexInput = resolvedGraphColor
    }
  })

  $effect(() => {
    if (
      colorPickerEl &&
      !draggingColor &&
      colorPickerEl.value?.toUpperCase?.() !== resolvedGraphColor
    ) {
      colorPickerEl.value = resolvedGraphColor
    }
  })

  function formatRenameError(err) {
    const raw = String(err?.message || err || '').trim()
    const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '').trim()
    return cleaned || 'Gagal mengganti judul bidang.'
  }

  function cancelFieldRename() {
    fieldTitleDraft = activeField || ''
    fieldTitleError = ''
  }

  async function commitFieldRename() {
    if (isRenamingField) return
    const currentName = String(activeField || '').trim()
    const cleanNext = fieldTitleDraft.trim()
    if (!cleanNext) {
      fieldTitleError = 'Judul bidang tidak boleh kosong.'
      return
    }
    if (cleanNext === currentName) {
      fieldTitleDraft = currentName
      fieldTitleError = ''
      return
    }
    isRenamingField = true
    fieldTitleError = ''
    try {
      const res = await onRenameField(cleanNext)
      if (res?.newFieldName) {
        fieldTitleDraft = res.newFieldName
      }
    } catch (err) {
      fieldTitleError = formatRenameError(err)
    } finally {
      isRenamingField = false
    }
  }

  function handleNativeColorInput(e) {
    const normalized = normalizeHexColor(e.currentTarget.value)
    if (!normalized) return
    draggingColor = normalized
    draggingColorField = activeField
    customColorHexInput = normalized
  }

  function handleNativeColorChange(e) {
    const normalized = normalizeHexColor(e.currentTarget.value)
    draggingColor = ''
    draggingColorField = ''
    if (!normalized) return
    customColorHexInput = normalized
    onUpdateFieldColor(normalized, { immediate: true })
  }

  function commitFieldColorImmediate(nextColor) {
    draggingColor = ''
    draggingColorField = ''
    onUpdateFieldColor(nextColor, { immediate: true })
  }

  function handleCustomHexCommit() {
    const normalized = normalizeHexColor(customColorHexInput)
    if (normalized) {
      customColorHexInput = normalized
      commitFieldColorImmediate(normalized)
    } else {
      draggingColor = ''
      draggingColorField = ''
      customColorHexInput = resolvedGraphColor
    }
  }

  onDestroy(() => {
    if (draggingColor && draggingColorField === activeField) {
      const pending = draggingColor
      draggingColor = ''
      draggingColorField = ''
      onUpdateFieldColor(pending, { immediate: true })
    }
  })
</script>

<section class="space-y-3">
  <div class="min-w-0 space-y-2">
    <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
      Informasi Bidang
    </div>

    <div>
      <label
        for="editor-field-title"
        class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1.5"
      >
        Judul Bidang
      </label>
      <div class="flex items-center gap-1.5">
        <input
          bind:this={fieldTitleInputEl}
          id="editor-field-title"
          type="text"
          bind:value={fieldTitleDraft}
          disabled={isRenamingField}
          oninput={() => {
            if (fieldTitleError) fieldTitleError = ''
          }}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitFieldRename()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              cancelFieldRename()
              fieldTitleInputEl?.blur?.()
            }
          }}
          onblur={() => {
            if (isFieldTitleDirty && !isRenamingField) {
              commitFieldRename()
            }
          }}
          placeholder="Nama bidang pembelajaran..."
          class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border {fieldTitleError
            ? 'border-[var(--accent-red)]'
            : 'border-[var(--border-color)] focus:border-[var(--accent-blue)]'} bg-[var(--bg-primary)] text-xs font-sans font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text disabled:opacity-60"
        />
        {#if isFieldTitleDirty}
          <button
            type="button"
            disabled={isRenamingField}
            onmousedown={(e) => e.preventDefault()}
            onclick={commitFieldRename}
            title="Simpan judul bidang"
            aria-label="Simpan judul bidang"
            class="w-7 h-7 rounded-lg flex items-center justify-center bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity shrink-0 disabled:opacity-50"
          >
            <Check class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={isRenamingField}
            onmousedown={(e) => e.preventDefault()}
            onclick={cancelFieldRename}
            title="Batalkan perubahan judul"
            aria-label="Batalkan perubahan judul"
            class="w-7 h-7 rounded-lg flex items-center justify-center border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0 disabled:opacity-50"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        {/if}
      </div>
      {#if fieldTitleError}
        <p class="mt-1 text-[11px] font-sans text-[var(--accent-red)] leading-snug">
          {fieldTitleError}
        </p>
      {/if}
    </div>
  </div>

  <div>
    <label
      for="editor-field-description"
      class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1.5"
    >
      Deskripsi Bidang
    </label>
    <textarea
      id="editor-field-description"
      rows="3"
      value={roadmap?.description || ''}
      oninput={(e) => onUpdateFieldDescription(e.currentTarget.value)}
      placeholder="Tambahkan deskripsi singkat cakupan materi dan tujuan belajar bidang ini..."
      class="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-none leading-relaxed select-text"
    ></textarea>
  </div>

  <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)]/60 p-3 space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <span class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)]">
        <Palette class="w-3.5 h-3.5 text-[var(--text-muted)]" />
        <span>Warna Bidang</span>
      </span>
      {#if savedGraphColor || draggingColor}
        <button
          type="button"
          onclick={() => commitFieldColorImmediate('')}
          title="Kembalikan warna otomatis"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <RotateCcw class="w-2.5 h-2.5" />
          <span>Otomatis</span>
        </button>
      {:else}
        <span class="text-[10px] font-sans text-[var(--text-muted)]">Otomatis</span>
      {/if}
    </div>

    <div
      class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border"
      style="background-color: color-mix(in srgb, {effectiveGraphColor} 14%, var(--bg-primary)); border-color: color-mix(in srgb, {effectiveGraphColor} 38%, var(--border-color));"
    >
      <div class="flex items-center gap-2 min-w-0">
        <span
          class="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
          style="background-color: {effectiveGraphColor};"
        ></span>
        <span
          class="text-xs font-sans font-medium truncate"
          style="color: {effectiveGraphColor};"
        >
          {activeField}
        </span>
      </div>
      <span class="text-[10px] font-sans text-[var(--text-muted)] shrink-0">
        {effectiveGraphColor}
      </span>
    </div>

    <div class="flex items-center justify-between gap-1.5 pt-0.5">
      {#each FIELD_COLOR_PRESETS as preset (preset.hex)}
        {@const isSelected = draggingColor
          ? draggingColor === preset.hex
          : savedGraphColor === preset.hex || (!savedGraphColor && resolvedGraphColor === preset.hex)}
        <button
          type="button"
          onclick={() => commitFieldColorImmediate(preset.hex)}
          title="{preset.name} ({preset.hex})"
          aria-label="Pilih warna {preset.name}"
          aria-pressed={isSelected}
          class="w-6 h-6 rounded-full flex items-center justify-center transition-transform hover:scale-110 focus:outline-none {isSelected
            ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-secondary)] ring-[var(--text-primary)] scale-105'
            : 'ring-1 ring-black/15 dark:ring-white/15'}"
          style="background-color: {preset.hex};"
        >
          {#if isSelected}
            <Check class="w-3 h-3 text-[var(--on-accent)] stroke-[2.6]" />
          {/if}
        </button>
      {/each}
    </div>

    <div class="flex items-center gap-2 pt-0.5">
      <label
        title="Pilih warna kustom"
        class="relative w-7 h-7 rounded-lg border border-[var(--border-color)] overflow-hidden cursor-pointer shrink-0 flex items-center justify-center bg-[var(--bg-surface)] hover:border-[var(--accent-blue)] transition-colors"
      >
        <span
          class="w-4 h-4 rounded-sm border border-black/15 dark:border-white/15"
          style="background-color: {effectiveGraphColor};"
        ></span>
        <input
          bind:this={colorPickerEl}
          type="color"
          aria-label="Pilih warna kustom bidang"
          oninput={handleNativeColorInput}
          onchange={handleNativeColorChange}
          class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
        />
      </label>
      <input
        type="text"
        aria-label="Kode warna hex bidang"
        bind:value={customColorHexInput}
        onblur={handleCustomHexCommit}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            handleCustomHexCommit()
            e.currentTarget.blur()
          }
        }}
        maxlength="7"
        placeholder="#61AFEF"
        class="flex-1 min-w-0 h-7 px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] uppercase focus:outline-none focus:border-[var(--accent-blue)] select-text"
      />
    </div>
  </div>

  <div class="grid grid-cols-3 gap-2">
    <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 px-2.5 py-2">
      <div class="text-[10px] font-sans text-[var(--text-muted)]">Node</div>
      <div class="text-sm font-sans font-semibold text-[var(--text-primary)] mt-0.5">
        {allNodes.length}
      </div>
    </div>
    <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 px-2.5 py-2">
      <div class="text-[10px] font-sans text-[var(--text-muted)]">Relasi</div>
      <div class="text-sm font-sans font-semibold text-[var(--text-primary)] mt-0.5">
        {allEdges.length}
      </div>
    </div>
    <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 px-2.5 py-2">
      <div class="text-[10px] font-sans text-[var(--text-muted)]">Kelompok</div>
      <div class="text-sm font-sans font-semibold text-[var(--text-primary)] mt-0.5">
        {allGroups.length}
      </div>
    </div>
  </div>

  <div class="flex items-center gap-2 pt-0.5">
    <button
      type="button"
      onclick={() => onAddNode()}
      class="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Node</span>
    </button>
    <button
      type="button"
      onclick={() => onAddGroup()}
      class="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <Box class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
      <span>Kelompok</span>
    </button>
  </div>

  {#if allNodes.length > 1}
    <button
      type="button"
      onclick={() => onAutoLayout()}
      class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:border-[var(--accent-blue)]/50 transition-colors"
    >
      <Sparkles class="w-3.5 h-3.5" />
      <span>Rapikan Tata Letak Otomatis</span>
    </button>
  {/if}
</section>

<section class="pt-4 border-t border-[var(--border-color)] space-y-2.5">
  <div class="flex items-center justify-between">
    <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
      Kelompok ({allGroups.length})
    </h3>
    <button
      type="button"
      onclick={() => onAddGroup()}
      title="Tambah kelompok baru"
      class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <Plus class="w-3.5 h-3.5" />
    </button>
  </div>

  {#if allGroups.length > 0}
    <div class="space-y-1">
      {#each allGroups as grp (grp.id)}
        {@const memberCount = allNodes.filter((n) => n.groupId === grp.id).length}
        <button
          type="button"
          onclick={() => onSelectGroup(grp.id)}
          class="w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors flex items-center justify-between gap-2 {selectedGroup?.id ===
          grp.id
            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
            : 'border-[var(--border-color)]/75 bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-surface)] text-[var(--text-primary)]'}"
        >
          <div class="flex items-center gap-2 min-w-0">
            <Box class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span class="text-xs font-sans truncate">{grp.title}</span>
          </div>
          <span class="text-[10px] font-sans text-[var(--text-muted)] shrink-0">
            {memberCount} node
          </span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="px-2.5 py-2 rounded-lg border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)]">
      Belum ada kelompok. Node dapat ditempatkan bebas di kanvas atau dikelompokkan.
    </div>
  {/if}
</section>

<section class="pt-4 border-t border-[var(--border-color)] space-y-2.5">
  <div class="flex items-center justify-between">
    <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
      Daftar Node ({allNodes.length})
    </h3>
    <button
      type="button"
      onclick={() => onAddNode()}
      title="Tambah node topik baru"
      class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <Plus class="w-3.5 h-3.5" />
    </button>
  </div>

  {#if allNodes.length > 4}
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
          class="w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 {selectedNode?.id ===
          item.id
            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
            : 'border-[var(--border-color)]/75 bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-surface)]'}"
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
  {:else if allNodes.length === 0}
    <div class="px-3 py-5 rounded-lg border border-[var(--border-color)]/70 text-center space-y-2">
      <p class="text-xs font-sans text-[var(--text-muted)]">Belum ada node topik.</p>
      <button
        type="button"
        onclick={() => onAddNode()}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90"
      >
        <Plus class="w-3.5 h-3.5" />
        <span>Tambah Node Pertama</span>
      </button>
    </div>
  {:else}
    <div class="px-2.5 py-2 text-[11px] font-sans text-[var(--text-muted)]">
      Tidak ada node yang cocok.
    </div>
  {/if}
</section>

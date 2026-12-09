<script>
  import { tick } from 'svelte'
  import {
    Tag,
    Plus,
    X,
    List,
    AlignLeft,
    Hash,
    CheckSquare,
    Calendar,
    CornerUpRight,
    ChevronDown,
    ChevronRight,
    Trash2,
    Check
  } from 'lucide-svelte'
  import {
    PROPERTY_TYPES,
    coercePropertyValue,
    collectWorkspacePropertyCatalog
  } from '../markdown/noteProperties.js'

  let {
    frontmatter = { title: '', tags: [], links: [], properties: [], extraLines: [] },
    fields = [],
    allNotes = [],
    readonly = false,
    onUpdate = () => {}
  } = $props()

  let isCollapsed = $state(false)

  // Tags inline input state
  let isAddingTag = $state(false)
  let newTagInput = $state('')
  let tagInputEl = $state(null)

  // Custom properties local UI state
  let draftNewProp = $state(null) // { key, type, value } while user is naming a brand-new row
  let draftKeyInputEl = $state(null)
  let activeKeyDropdownTarget = $state(null) // 'draft' | index (number) | null
  let keyFilterQuery = $state('')
  let openTypeMenuIdx = $state(null) // index (number) | null

  // Per-list-property inline chip input state
  let activeListInputIdx = $state(null)
  let listChipDraft = $state('')
  let listChipInputEls = $state({})
  let valueInputEls = $state({})

  let workspaceCatalog = $derived(collectWorkspacePropertyCatalog(allNotes))

  let existingPropKeysLower = $derived(
    new Set([
      'title',
      'tags',
      'links',
      'connections',
      ...(frontmatter.properties || []).map((p) => String(p?.key || '').trim().toLowerCase()).filter(Boolean)
    ])
  )

  let tagSuggestions = $derived.by(() => {
    const existing = new Set((frontmatter.tags || []).map((t) => String(t || '').toLowerCase()))
    const q = newTagInput.trim().toLowerCase()
    const pool = new Set()
    for (const f of fields || []) {
      if (f?.name) pool.add(f.name)
    }
    for (const n of allNotes || []) {
      for (const t of Array.isArray(n?.tags) ? n.tags : []) {
        if (t) pool.add(t)
      }
    }
    return Array.from(pool)
      .filter((name) => !existing.has(name.toLowerCase()) && (!q || name.toLowerCase().includes(q)))
      .slice(0, 8)
  })

  function getPropertyIcon(key, type) {
    if (String(key || '').trim().toLowerCase() === 'aliases') return CornerUpRight
    if (type === 'list') return List
    if (type === 'number') return Hash
    if (type === 'checkbox') return CheckSquare
    if (type === 'date') return Calendar
    return AlignLeft
  }

  function filteredKeySuggestions(currentKey = '') {
    const q = keyFilterQuery.trim().toLowerCase()
    const currentLower = String(currentKey || '').trim().toLowerCase()
    return workspaceCatalog.filter((item) => {
      const itemLower = item.key.toLowerCase()
      if (itemLower !== currentLower && existingPropKeysLower.has(itemLower)) return false
      if (!q) return true
      return itemLower.includes(q)
    })
  }

  function getSampleValuesForKey(key) {
    const lower = String(key || '').trim().toLowerCase()
    const hit = workspaceCatalog.find((c) => c.key.toLowerCase() === lower)
    return hit ? hit.sampleValues : []
  }

  function emitUpdate(patch) {
    onUpdate({
      ...frontmatter,
      ...patch
    })
  }

  // --- Tag Handlers ---
  async function openAddTagInput() {
    if (readonly) return
    isAddingTag = true
    await tick()
    tagInputEl?.focus()
  }

  function addTag(rawTag) {
    const clean = String(rawTag || '').trim()
    if (!clean) return
    const currentTags = Array.isArray(frontmatter.tags) ? frontmatter.tags : []
    if (!currentTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      emitUpdate({ tags: [...currentTags, clean] })
    }
    newTagInput = ''
    isAddingTag = false
  }

  function removeTag(tagToRemove) {
    if (readonly) return
    const currentTags = Array.isArray(frontmatter.tags) ? frontmatter.tags : []
    emitUpdate({ tags: currentTags.filter((t) => t !== tagToRemove) })
  }

  // --- Custom Property Handlers ---
  async function startAddProperty() {
    if (readonly) return
    isCollapsed = false
    openTypeMenuIdx = null
    if (!draftNewProp) {
      draftNewProp = { key: '', type: 'text', value: '' }
    }
    keyFilterQuery = draftNewProp.key || ''
    activeKeyDropdownTarget = 'draft'
    await tick()
    draftKeyInputEl?.focus()
  }

  async function commitDraftProperty(chosenKey = null, suggestedType = null) {
    if (!draftNewProp) return
    const cleanKey = String(chosenKey ?? draftNewProp.key ?? '').trim()
    if (!cleanKey) {
      draftNewProp = null
      activeKeyDropdownTarget = null
      return
    }
    const lower = cleanKey.toLowerCase()
    if (lower === 'title' || lower === 'links' || lower === 'connections') {
      draftNewProp = null
      activeKeyDropdownTarget = null
      return
    }
    if (lower === 'tags') {
      draftNewProp = null
      activeKeyDropdownTarget = null
      openAddTagInput()
      return
    }

    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const existingIdx = currentProps.findIndex((p) => p.key.toLowerCase() === lower)
    if (existingIdx !== -1) {
      draftNewProp = null
      activeKeyDropdownTarget = null
      await tick()
      focusPropertyValue(existingIdx)
      return
    }

    const catalogHit = workspaceCatalog.find((c) => c.key.toLowerCase() === lower)
    const resolvedType = suggestedType || catalogHit?.type || (lower === 'aliases' ? 'list' : 'text')
    const initialValue =
      resolvedType === 'list' ? [] : resolvedType === 'checkbox' ? false : ''

    const nextProps = [...currentProps, { key: cleanKey, type: resolvedType, value: initialValue }]
    const newIdx = nextProps.length - 1
    draftNewProp = null
    activeKeyDropdownTarget = null
    keyFilterQuery = ''
    emitUpdate({ properties: nextProps })

    await tick()
    focusPropertyValue(newIdx)
  }

  async function focusPropertyValue(idx) {
    const prop = (frontmatter.properties || [])[idx]
    if (!prop) return
    if (prop.type === 'list') {
      activeListInputIdx = idx
      listChipDraft = ''
      await tick()
      listChipInputEls[idx]?.focus()
    } else {
      valueInputEls[idx]?.focus()
    }
  }

  function updatePropertyAt(idx, nextProp) {
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const nextProps = currentProps.map((p, i) => (i === idx ? nextProp : p))
    emitUpdate({ properties: nextProps })
  }

  function renamePropertyAt(idx, newKeyRaw) {
    const cleanKey = String(newKeyRaw || '').trim()
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const target = currentProps[idx]
    if (!target) return
    if (!cleanKey) return
    const lower = cleanKey.toLowerCase()
    if (['title', 'tags', 'links', 'connections'].includes(lower)) return
    const duplicate = currentProps.some((p, i) => i !== idx && p.key.toLowerCase() === lower)
    if (duplicate) return

    updatePropertyAt(idx, { ...target, key: cleanKey })
    activeKeyDropdownTarget = null
  }

  function changePropertyType(idx, nextType) {
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const target = currentProps[idx]
    if (!target) return
    openTypeMenuIdx = null
    if (target.type === nextType) return
    updatePropertyAt(idx, coercePropertyValue(target, nextType))
  }

  function deletePropertyAt(idx) {
    if (readonly) return
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    openTypeMenuIdx = null
    activeKeyDropdownTarget = null
    emitUpdate({ properties: currentProps.filter((_, i) => i !== idx) })
  }

  async function openListChipInput(idx) {
    if (readonly) return
    activeListInputIdx = idx
    listChipDraft = ''
    await tick()
    listChipInputEls[idx]?.focus()
  }

  function addListChip(idx, rawItem) {
    const clean = String(rawItem || '').trim()
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const target = currentProps[idx]
    if (!target) return
    if (clean) {
      const items = Array.isArray(target.value) ? target.value : []
      if (!items.some((v) => v.toLowerCase() === clean.toLowerCase())) {
        updatePropertyAt(idx, { ...target, value: [...items, clean] })
      }
    }
    listChipDraft = ''
    activeListInputIdx = null
  }

  function removeListChip(idx, itemToRemove) {
    if (readonly) return
    const currentProps = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    const target = currentProps[idx]
    if (!target) return
    const items = Array.isArray(target.value) ? target.value : []
    updatePropertyAt(idx, { ...target, value: items.filter((v) => v !== itemToRemove) })
  }

  let visibleProperties = $derived.by(() => {
    const props = Array.isArray(frontmatter.properties) ? frontmatter.properties : []
    if (!readonly) return props.map((prop, index) => ({ prop, index }))
    return props
      .map((prop, index) => ({ prop, index }))
      .filter(({ prop }) => {
        if (prop.type === 'list') return Array.isArray(prop.value) && prop.value.length > 0
        if (prop.type === 'checkbox') return true
        return prop.value !== '' && prop.value !== null && prop.value !== undefined
      })
  })

  let totalPropertyCount = $derived(
    (frontmatter.tags?.length ? 1 : 0) + (frontmatter.properties?.length || 0)
  )
</script>

<svelte:window
  onmousedown={(e) => {
    const target = e.target
    if (!(target instanceof Element)) return
    if (!target.closest('[data-prop-type-menu]')) {
      openTypeMenuIdx = null
    }
    if (!target.closest('[data-prop-key-combo]')) {
      if (activeKeyDropdownTarget === 'draft' && draftNewProp && !draftNewProp.key.trim()) {
        draftNewProp = null
      }
      activeKeyDropdownTarget = null
    }
  }}
/>

<div class="mt-4 mb-6 py-2.5 border-y border-[var(--border-color)]/50 select-none">
  <!-- Header Collapsible Properti -->
  <div class="flex items-center justify-between mb-1.5">
    <button
      type="button"
      onclick={() => (isCollapsed = !isCollapsed)}
      class="inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors rounded px-1 py-0.5 -ml-1 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
    >
      {#if isCollapsed}
        <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)]" />
      {:else}
        <ChevronDown class="w-3.5 h-3.5 text-[var(--text-muted)]" />
      {/if}
      <span>Properti</span>
      {#if isCollapsed && totalPropertyCount > 0}
        <span class="px-1.5 py-0.2 rounded text-[10px] font-medium bg-[var(--bg-surface)] text-[var(--text-muted)]">
          {totalPropertyCount}
        </span>
      {/if}
    </button>
  </div>

  {#if !isCollapsed}
    <div class="space-y-1">
      <!-- Baris Bawaan: tags (Topik / Bidang) -->
      <div class="group flex items-start gap-2 rounded-md px-1 py-1 hover:bg-[var(--bg-surface)]/45 transition-colors text-xs">
        <div class="w-36 sm:w-44 shrink-0 flex items-center gap-2 text-[var(--text-muted)] pt-0.5 font-sans">
          <Tag class="w-3.5 h-3.5 shrink-0" />
          <span class="truncate">tags</span>
        </div>

        <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
          {#each frontmatter.tags || [] as tag (tag)}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25">
              <span>{tag}</span>
              {#if !readonly}
                <button
                  type="button"
                  onclick={() => removeTag(tag)}
                  aria-label="Hapus tag {tag}"
                  class="opacity-70 hover:opacity-100 hover:text-[var(--accent-red)] transition-opacity rounded focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
                >
                  <X class="w-3 h-3" />
                </button>
              {/if}
            </span>
          {/each}

          {#if !readonly}
            {#if isAddingTag}
              <div class="relative">
                <input
                  bind:this={tagInputEl}
                  type="text"
                  bind:value={newTagInput}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addTag(newTagInput)
                    } else if (e.key === 'Escape') {
                      isAddingTag = false
                      newTagInput = ''
                    }
                  }}
                  onblur={() => {
                    setTimeout(() => {
                      if (newTagInput.trim()) addTag(newTagInput)
                      else isAddingTag = false
                    }, 150)
                  }}
                  placeholder="Nama tag atau bidang..."
                  class="w-40 px-2 py-0.5 rounded-md border border-[var(--accent-blue)] bg-[var(--bg-secondary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
                />

                {#if tagSuggestions.length > 0}
                  <div class="absolute left-0 top-full mt-1 w-56 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-xl z-30">
                    {#each tagSuggestions as sug (sug)}
                      <button
                        type="button"
                        onmousedown={(e) => {
                          e.preventDefault()
                          addTag(sug)
                        }}
                        class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-blue)] transition-colors truncate"
                      >
                        {sug}
                      </button>
                    {/each}
                  </div>
                {/if}
              </div>
            {:else}
              <button
                type="button"
                onclick={openAddTagInput}
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              >
                {#if (frontmatter.tags || []).length === 0}
                  <span>Kosong</span>
                {:else}
                  <Plus class="w-3 h-3" />
                  <span>Tambah</span>
                {/if}
              </button>
            {/if}
          {:else if (frontmatter.tags || []).length === 0}
            <span class="text-xs font-sans text-[var(--text-muted)] italic pt-0.5">Kosong</span>
          {/if}
        </div>
      </div>

      <!-- Baris Properti Custom -->
      {#each visibleProperties as { prop, index } (prop.key + ':' + index)}
        {@const TypeIcon = getPropertyIcon(prop.key, prop.type)}
        {@const suggestions = activeKeyDropdownTarget === index ? filteredKeySuggestions(prop.key) : []}
        {@const sampleVals = prop.type === 'list' ? getSampleValuesForKey(prop.key).filter((v) => !(prop.value || []).some((e) => e.toLowerCase() === v.toLowerCase())) : []}
        <div class="group flex items-start gap-2 rounded-md px-1 py-1 hover:bg-[var(--bg-surface)]/45 transition-colors text-xs">
          <!-- Kolom Nama & Tipe Properti -->
          <div class="w-36 sm:w-44 shrink-0 flex items-center gap-1.5 pt-0.5 relative" data-prop-key-combo data-prop-type-menu>
            {#if !readonly}
              <button
                type="button"
                onclick={() => (openTypeMenuIdx = openTypeMenuIdx === index ? null : index)}
                title="Ubah tipe atau hapus properti"
                aria-label="Opsi properti {prop.key}"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              >
                <TypeIcon class="w-3.5 h-3.5" />
              </button>
            {:else}
              <span class="p-0.5 text-[var(--text-muted)] shrink-0">
                <TypeIcon class="w-3.5 h-3.5" />
              </span>
            {/if}

            {#if openTypeMenuIdx === index && !readonly}
              <div
                class="absolute left-0 top-full mt-1 w-44 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-40"
              >
                <div class="px-2.5 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Tipe Properti
                </div>
                {#each PROPERTY_TYPES as tOpt (tOpt.id)}
                  {@const OptIcon = getPropertyIcon(prop.key, tOpt.id)}
                  <button
                    type="button"
                    onclick={() => changePropertyType(index, tOpt.id)}
                    class="w-full px-2.5 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {prop.type === tOpt.id
                      ? 'text-[var(--accent-blue)] font-medium'
                      : 'text-[var(--text-primary)]'}"
                  >
                    <span class="flex items-center gap-2">
                      <OptIcon class="w-3.5 h-3.5 opacity-80" />
                      <span>{tOpt.label}</span>
                    </span>
                    {#if prop.type === tOpt.id}
                      <Check class="w-3 h-3 text-[var(--accent-blue)]" />
                    {/if}
                  </button>
                {/each}
                <div class="my-1 border-t border-[var(--border-color)]/60"></div>
                <button
                  type="button"
                  onclick={() => deletePropertyAt(index)}
                  class="w-full px-2.5 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                  <span>Hapus properti</span>
                </button>
              </div>
            {/if}

            {#if !readonly}
              <input
                type="text"
                value={prop.key}
                onfocus={(e) => {
                  keyFilterQuery = ''
                  activeKeyDropdownTarget = index
                  e.currentTarget.select()
                }}
                oninput={(e) => {
                  keyFilterQuery = e.currentTarget.value
                  activeKeyDropdownTarget = index
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    renamePropertyAt(index, e.currentTarget.value)
                    focusPropertyValue(index)
                  } else if (e.key === 'Escape') {
                    e.currentTarget.value = prop.key
                    activeKeyDropdownTarget = null
                    e.currentTarget.blur()
                  }
                }}
                onblur={(e) => {
                  const inputEl = e.currentTarget
                  const val = inputEl.value
                  setTimeout(() => {
                    if (val.trim() && val.trim() !== prop.key) {
                      renamePropertyAt(index, val)
                    } else if (inputEl) {
                      inputEl.value = prop.key
                    }
                    if (activeKeyDropdownTarget === index) {
                      activeKeyDropdownTarget = null
                    }
                  }, 140)
                }}
                aria-label="Nama properti"
                class="w-full min-w-0 bg-transparent px-1 py-0.5 rounded text-xs font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] focus:text-[var(--text-primary)] focus:bg-[var(--bg-secondary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] truncate select-text"
              />
            {:else}
              <span class="px-1 py-0.5 text-xs font-sans text-[var(--text-muted)] truncate" title={prop.key}>
                {prop.key}
              </span>
            {/if}

            {#if activeKeyDropdownTarget === index && suggestions.length > 0 && !readonly}
              <div class="absolute left-0 top-full mt-1 w-56 max-h-52 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-40">
                {#each suggestions as sug (sug.key)}
                  {@const SugIcon = getPropertyIcon(sug.key, sug.type)}
                  <button
                    type="button"
                    onmousedown={(e) => {
                      e.preventDefault()
                      renamePropertyAt(index, sug.key)
                    }}
                    class="w-full px-2.5 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-blue)] transition-colors"
                  >
                    <SugIcon class="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span class="truncate">{sug.key}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <!-- Kolom Nilai Properti -->
          <div class="flex-1 flex items-center gap-1.5 min-w-0">
            {#if prop.type === 'list'}
              <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
                {#each Array.isArray(prop.value) ? prop.value : [] as item (item)}
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-sans bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)]/80">
                    <span>{item}</span>
                    {#if !readonly}
                      <button
                        type="button"
                        onclick={() => removeListChip(index, item)}
                        aria-label="Hapus item {item}"
                        class="opacity-65 hover:opacity-100 hover:text-[var(--accent-red)] transition-opacity rounded focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
                      >
                        <X class="w-3 h-3" />
                      </button>
                    {/if}
                  </span>
                {/each}

                {#if !readonly}
                  {#if activeListInputIdx === index}
                    <div class="relative">
                      <input
                        bind:this={listChipInputEls[index]}
                        type="text"
                        bind:value={listChipDraft}
                        onkeydown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault()
                            addListChip(index, listChipDraft)
                          } else if (e.key === 'Escape') {
                            listChipDraft = ''
                            activeListInputIdx = null
                          }
                        }}
                        onblur={() => {
                          setTimeout(() => {
                            if (listChipDraft.trim()) addListChip(index, listChipDraft)
                            else if (activeListInputIdx === index) activeListInputIdx = null
                          }, 140)
                        }}
                        placeholder="Tambah item..."
                        class="w-36 px-2 py-0.5 rounded-md border border-[var(--accent-blue)] bg-[var(--bg-secondary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
                      />
                      {#if sampleVals.length > 0}
                        {@const qVal = listChipDraft.trim().toLowerCase()}
                        {@const valMatches = sampleVals.filter((v) => !qVal || v.toLowerCase().includes(qVal)).slice(0, 6)}
                        {#if valMatches.length > 0}
                          <div class="absolute left-0 top-full mt-1 w-52 max-h-40 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-xl z-30">
                            {#each valMatches as sv (sv)}
                              <button
                                type="button"
                                onmousedown={(e) => {
                                  e.preventDefault()
                                  addListChip(index, sv)
                                }}
                                class="w-full px-2.5 py-1 text-left text-xs font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] truncate"
                              >
                                {sv}
                              </button>
                            {/each}
                          </div>
                        {/if}
                      {/if}
                    </div>
                  {:else}
                    <button
                      type="button"
                      onclick={() => openListChipInput(index)}
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
                    >
                      {#if !prop.value || prop.value.length === 0}
                        <span>Kosong</span>
                      {:else}
                        <Plus class="w-3 h-3" />
                      {/if}
                    </button>
                  {/if}
                {/if}
              </div>
            {:else if prop.type === 'checkbox'}
              <label class="inline-flex items-center gap-2 py-0.5 cursor-pointer">
                <input
                  bind:this={valueInputEls[index]}
                  type="checkbox"
                  checked={Boolean(prop.value)}
                  disabled={readonly}
                  onchange={(e) => updatePropertyAt(index, { ...prop, value: e.currentTarget.checked })}
                  class="w-3.5 h-3.5 rounded border-[var(--border-color)] accent-[var(--accent-blue)] cursor-pointer disabled:cursor-default"
                />
                <span class="text-xs font-sans text-[var(--text-secondary)]">
                  {prop.value ? 'Benar' : 'Salah'}
                </span>
              </label>
            {:else if prop.type === 'number'}
              {#if !readonly}
                <input
                  bind:this={valueInputEls[index]}
                  type="number"
                  step="any"
                  value={prop.value ?? ''}
                  oninput={(e) => updatePropertyAt(index, { ...prop, value: e.currentTarget.value })}
                  placeholder="Kosong"
                  aria-label="Nilai angka untuk {prop.key}"
                  class="w-full px-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--bg-surface)]/70 focus:bg-[var(--bg-secondary)] border border-transparent focus:border-[var(--accent-blue)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text transition-colors"
                />
              {:else}
                <span class="px-2 py-0.5 text-xs font-sans text-[var(--text-primary)]">{prop.value}</span>
              {/if}
            {:else if prop.type === 'date'}
              {#if !readonly}
                <input
                  bind:this={valueInputEls[index]}
                  type="date"
                  value={prop.value ?? ''}
                  onchange={(e) => updatePropertyAt(index, { ...prop, value: e.currentTarget.value })}
                  aria-label="Tanggal untuk {prop.key}"
                  class="px-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--bg-surface)]/70 focus:bg-[var(--bg-secondary)] border border-transparent focus:border-[var(--accent-blue)] text-xs font-sans text-[var(--text-primary)] focus:outline-none transition-colors"
                />
              {:else}
                <span class="px-2 py-0.5 text-xs font-sans text-[var(--text-primary)]">{prop.value}</span>
              {/if}
            {:else}
              {#if !readonly}
                <input
                  bind:this={valueInputEls[index]}
                  type="text"
                  value={prop.value ?? ''}
                  oninput={(e) => updatePropertyAt(index, { ...prop, value: e.currentTarget.value })}
                  placeholder="Kosong"
                  aria-label="Nilai teks untuk {prop.key}"
                  class="w-full px-2 py-0.5 rounded-md bg-transparent hover:bg-[var(--bg-surface)]/70 focus:bg-[var(--bg-secondary)] border border-transparent focus:border-[var(--accent-blue)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text transition-colors"
                />
              {:else}
                <span class="px-2 py-0.5 text-xs font-sans text-[var(--text-primary)] select-text">{prop.value}</span>
              {/if}
            {/if}

            {#if !readonly}
              <button
                type="button"
                onclick={() => deletePropertyAt(index)}
                title="Hapus properti {prop.key}"
                aria-label="Hapus properti {prop.key}"
                class="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-all shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              >
                <X class="w-3 h-3" />
              </button>
            {/if}
          </div>
        </div>
      {/each}

      <!-- Baris Draft Properti Baru (seperti Screenshot Obsidian) -->
      {#if draftNewProp && !readonly}
        {@const draftSuggestions = filteredKeySuggestions(draftNewProp.key)}
        <div class="flex items-start gap-2 rounded-md px-1 py-1 bg-[var(--bg-surface)]/40 border border-[var(--border-color)]/70 text-xs">
          <div class="w-36 sm:w-44 shrink-0 flex items-center gap-1.5 relative" data-prop-key-combo>
            <AlignLeft class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              bind:this={draftKeyInputEl}
              type="text"
              bind:value={draftNewProp.key}
              onfocus={() => {
                keyFilterQuery = draftNewProp.key || ''
                activeKeyDropdownTarget = 'draft'
              }}
              oninput={() => {
                keyFilterQuery = draftNewProp.key || ''
                activeKeyDropdownTarget = 'draft'
              }}
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const exactOrFirst =
                    draftSuggestions.find(
                      (s) => s.key.toLowerCase() === draftNewProp.key.trim().toLowerCase()
                    ) || null
                  commitDraftProperty(
                    exactOrFirst ? exactOrFirst.key : draftNewProp.key,
                    exactOrFirst?.type || null
                  )
                } else if (e.key === 'Escape') {
                  draftNewProp = null
                  activeKeyDropdownTarget = null
                }
              }}
              placeholder="Nama properti..."
              aria-label="Nama properti baru"
              class="w-full min-w-0 px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--accent-blue)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
            />

            {#if activeKeyDropdownTarget === 'draft' && draftSuggestions.length > 0}
              <div class="absolute left-0 top-full mt-1 w-60 max-h-56 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-40">
                {#each draftSuggestions as sug (sug.key)}
                  {@const SugIcon = getPropertyIcon(sug.key, sug.type)}
                  <button
                    type="button"
                    onmousedown={(e) => {
                      e.preventDefault()
                      commitDraftProperty(sug.key, sug.type)
                    }}
                    class="w-full px-2.5 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-blue)] transition-colors"
                  >
                    <span class="flex items-center gap-2 min-w-0">
                      <SugIcon class="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span class="truncate">{sug.key}</span>
                    </span>
                    {#if sug.count > 0}
                      <span class="text-[10px] text-[var(--text-muted)] shrink-0">{sug.count}</span>
                    {/if}
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <div class="flex-1 flex items-center justify-between gap-2 text-[var(--text-muted)] pt-0.5">
            <span class="text-xs font-sans italic">Kosong</span>
            <button
              type="button"
              onclick={() => {
                draftNewProp = null
                activeKeyDropdownTarget = null
              }}
              aria-label="Batalkan tambah properti"
              class="p-0.5 rounded hover:text-[var(--text-primary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      {/if}

      <!-- Tombol + Tambah properti -->
      {#if !readonly}
        <div class="pt-0.5">
          <button
            type="button"
            onclick={startAddProperty}
            class="inline-flex items-center gap-1.5 px-1.5 py-1 rounded-md text-xs font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah properti</span>
          </button>
        </div>
      {/if}
    </div>
  {/if}
</div>

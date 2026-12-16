<script>
  import { onDestroy, tick } from 'svelte'
  import {
    Plus,
    Trash2,
    X,
    ArrowDownLeft,
    ArrowLeft,
    ArrowRight,
    ArrowUpRight,
    ArrowLeftRight,
    Layers,
    Box,
    GitBranch,
    Sparkles,
    Search,
    Check,
    Unlink,
    Move,
    FileText,
    BookOpen,
    Code2,
    HelpCircle,
    ChevronUp,
    ChevronDown,
    Palette,
    RotateCcw
  } from 'lucide-svelte'
  import { FIELD_COLOR_PRESETS, normalizeHexColor } from '../fieldColors.js'
  import {
    GROUP_MIN_WIDTH,
    GROUP_MIN_HEIGHT,
    normalizeGroupDimensions,
    computeGroupMemberBounds
  } from '../roadmapGroupResize.js'

  let {
    activeField = '',
    roadmap = null,
    allNotes = [],
    practiceItems = [],
    selectedNode = null,
    selectedNodeReferences = [],
    selectedGroup = null,
    selectedEdge = null,
    selectedNodeRelations = { initialNodes: [], terminalNodes: [] },
    selectedNodeProgress = null,
    liveDragPos = null,
    liveGroupResize = null,
    defaultGraphColor = '#61AFEF',
    onRenameField = async () => null,
    onUpdateFieldDescription = () => {},
    onUpdateFieldColor = () => {},
    onAddNode = () => {},
    onAddChildNode = () => {},
    onUpdateNode = () => {},
    onChangeNodeGroup = () => {},
    onDeleteNode = () => {},
    onSelectNode = () => {},
    onAddGroup = () => {},
    onUpdateGroup = () => {},
    onDeleteGroup = () => {},
    onSelectGroup = () => {},
    onAddEdge = () => {},
    onDeleteEdge = () => {},
    onReverseEdge = () => {},
    onAutoLayout = () => {},
    onAddReference = () => {},
    onRemoveReference = () => {},
    onAddNoteLink = () => {},
    onRemoveNoteLink = () => {},
    onAddPracticeLink = () => {},
    onRemovePracticeLink = () => {},
    onOpenWebSource = () => {},
    onOpenPractice = () => {}
  } = $props()

  // 'field' | 'node' | 'group' | 'edge'
  let activeTab = $state('field')
  let nodeListSearch = $state('')
  let pendingDeleteNodeId = $state(null)
  let pendingDeleteGroupId = $state(null)

  let selectedPrereqToAdd = $state('')
  let selectedNextToAdd = $state('')
  let quickEdgeSourceId = $state('')
  let quickEdgeTargetId = $state('')

  // Form & pemilih untuk Konten Terkait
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

  let titleInputEl = $state(null)
  let groupTitleInputEl = $state(null)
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

  $effect(() => {
    if (activeField !== lastActiveFieldForColor) {
      lastActiveFieldForColor = activeField
      draggingColor = ''
      draggingColorField = ''
      fieldTitleDraft = activeField || ''
      fieldTitleError = ''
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

  let allNodes = $derived(Array.isArray(roadmap?.nodes) ? roadmap.nodes : [])
  let allGroups = $derived(Array.isArray(roadmap?.groups) ? roadmap.groups : [])
  let allEdges = $derived(Array.isArray(roadmap?.edges) ? roadmap.edges : [])

  let nodeById = $derived(new Map(allNodes.map((n) => [n.id, n])))

  // Otomatis pindah ke tab elemen terkait saat pengguna memilih node/kelompok/relasi baru di kanvas
  let lastSelectionKey = ''
  $effect(() => {
    const key = selectedNode
      ? `node:${selectedNode.id}`
      : selectedGroup
        ? `group:${selectedGroup.id}`
        : selectedEdge
          ? `edge:${selectedEdge.id}`
          : ''
    if (key && key !== lastSelectionKey) {
      if (selectedNode) activeTab = 'node'
      else if (selectedGroup) activeTab = 'group'
      else if (selectedEdge) activeTab = 'edge'

      pendingDeleteNodeId = null
      pendingDeleteGroupId = null
      selectedPrereqToAdd = ''
      selectedNextToAdd = ''
      isAddingRef = false
      isAddingNoteLink = false
      isAddingQuestionLink = false
      isAddingCodingLink = false
      selectedNoteToLink = ''
      customNoteTitleInput = ''
      selectedQuestionToLink = ''
      selectedCodingToLink = ''
    }
    lastSelectionKey = key
  })

  export async function focusNodeTitle() {
    activeTab = 'node'
    await tick()
    titleInputEl?.focus()
    titleInputEl?.select?.()
  }

  export async function focusGroupTitle() {
    activeTab = 'group'
    await tick()
    groupTitleInputEl?.focus()
    groupTitleInputEl?.select?.()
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

  let selectedEdgeEndpoints = $derived.by(() => {
    if (!selectedEdge) return null
    const src = allNodes.find((n) => n.id === selectedEdge.source) || null
    const dst = allNodes.find((n) => n.id === selectedEdge.target) || null
    return { src, dst }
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

  // Kandidat catatan, soal, dan coding yang belum dikaitkan pada node terpilih
  let availableNotesToLink = $derived.by(() => {
    if (!selectedNode) return []
    const linked = Array.isArray(selectedNode.notes) ? selectedNode.notes : []
    const linkedRels = new Set(
      linked.map((n) => String(n?.relativePath || '').replace(/\\/g, '/').toLowerCase()).filter(Boolean)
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

  let canCreateQuickEdge = $derived.by(() => {
    if (!quickEdgeSourceId || !quickEdgeTargetId) return false
    if (quickEdgeSourceId === quickEdgeTargetId) return false
    return !allEdges.some(
      (e) => e.source === quickEdgeSourceId && e.target === quickEdgeTargetId
    )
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

  function handleQuickEdgeSubmit(e) {
    e?.preventDefault()
    if (!canCreateQuickEdge) return
    const ok = onAddEdge(quickEdgeSourceId, quickEdgeTargetId)
    if (ok !== false) {
      quickEdgeSourceId = ''
      quickEdgeTargetId = ''
    }
  }

  function parseNumberInput(rawValue, fallback = 0) {
    const parsed = Number(rawValue)
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback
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

<aside
  aria-label="Inspektor Editor Roadmap"
  class="w-[372px] max-w-[44vw] shrink-0 h-full border-l border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col min-h-0 select-none z-20"
>
  <!-- Top Menubar: Bidang, Node, Kelompok, Relasi (tanpa indikator Tersimpan) -->
  <div class="px-3 pt-2.5 pb-2 border-b border-[var(--border-color)] shrink-0">
    <div class="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
      <button
        type="button"
        onclick={() => (activeTab = 'field')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'field'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Layers class="w-3 h-3 shrink-0" />
        <span class="truncate">Bidang</span>
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'node')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'node'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Move class="w-3 h-3 shrink-0" />
        <span class="truncate">Node</span>
        {#if selectedNode}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'group')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'group'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Box class="w-3 h-3 shrink-0" />
        <span class="truncate">Kelompok</span>
        {#if selectedGroup}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'edge')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'edge'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <GitBranch class="w-3 h-3 shrink-0" />
        <span class="truncate">Relasi</span>
        {#if selectedEdge}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>
    </div>
  </div>

  <!-- Body Scrollable -->
  <div class="flex-1 overflow-y-auto p-4 space-y-5 min-h-0">
    {#if activeTab === 'field'}
      <!-- ============================================================= -->
      <!-- TAB 1: INFORMASI BIDANG                                       -->
      <!-- ============================================================= -->
      <section class="space-y-3">
        <div class="min-w-0 space-y-2">
          <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
            Informasi Bidang
          </div>

          <!-- Judul Bidang -->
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

        <!-- Deskripsi Bidang -->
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

        <!-- Pengaturan Warna Bidang -->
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

          <!-- Pratinjau Klaster -->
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

          <!-- Pilihan Preset Warna -->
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

          <!-- Pemilih Warna Kustom + Input Hex -->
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

        <!-- Statistik Ringkas -->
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

        <!-- Aksi Cepat Bidang -->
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

      <!-- Daftar Kelompok -->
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
          <div class="px-2.5 py-2 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
            Belum ada kelompok. Node dapat ditempatkan bebas di kanvas atau dikelompokkan.
          </div>
        {/if}
      </section>

      <!-- Daftar Node Topik -->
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
          <div class="px-3 py-5 rounded-lg border border-dashed border-[var(--border-color)] text-center space-y-2">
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
    {:else if activeTab === 'node'}
      <!-- ============================================================= -->
      <!-- TAB 2: NODE                                                   -->
      <!-- ============================================================= -->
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

          <!-- Judul Node -->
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

          <!-- Deskripsi Node -->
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
              class="w-full px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-y leading-relaxed select-text"
            ></textarea>
          </div>

          <!-- Kelompok -->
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

          <!-- Progres & Status Selesai -->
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

        <!-- Posisi (Koordinat X, Y dengan Styled Spinner) -->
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
            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">X</span>
                <input
                  type="number"
                  min={selectedNodeParentGroup ? 12 : undefined}
                  aria-label="Posisi X Node"
                  value={displayedNodeX}
                  oninput={(e) => {
                    const parsedX = parseNumberInput(e.currentTarget.value, displayedNodeX)
                    const nextX = selectedNodeParentGroup ? Math.max(12, parsedX) : parsedX
                    onUpdateNode(selectedNode.id, {
                      position: { x: nextX, y: displayedNodeY }
                    })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah posisi X"
                  title="Naikkan X (+1, tahan Shift untuk +16)"
                  onclick={(e) => stepNodeCoord('x', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi posisi X"
                  title="Turunkan X (-1, tahan Shift untuk -16)"
                  onclick={(e) => stepNodeCoord('x', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">Y</span>
                <input
                  type="number"
                  min={selectedNodeParentGroup ? 50 : undefined}
                  aria-label="Posisi Y Node"
                  value={displayedNodeY}
                  oninput={(e) => {
                    const parsedY = parseNumberInput(e.currentTarget.value, displayedNodeY)
                    const nextY = selectedNodeParentGroup ? Math.max(50, parsedY) : parsedY
                    onUpdateNode(selectedNode.id, {
                      position: { x: displayedNodeX, y: nextY }
                    })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah posisi Y"
                  title="Naikkan Y (+1, tahan Shift untuk +16)"
                  onclick={(e) => stepNodeCoord('y', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi posisi Y"
                  title="Turunkan Y (-1, tahan Shift untuk -16)"
                  onclick={(e) => stepNodeCoord('y', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
          </div>

          {#if selectedNodeParentGroup}
            <div class="text-[10px] font-sans text-[var(--text-muted)]">
              Posisi absolut di kanvas: X={Math.round((selectedNodeParentGroup.position?.x ?? 0) + displayedNodeX)},
              Y={Math.round((selectedNodeParentGroup.position?.y ?? 0) + displayedNodeY)}
            </div>
          {/if}
        </section>

        <!-- Relasi Topik (Prasyarat & Lanjutan) -->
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

          <!-- Initial Nodes (Prasyarat) -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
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

          <!-- Terminal Nodes (Lanjutan) -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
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

        <!-- Konten Terkait (Tambah / Kurangi Kaitan Rujukan, Catatan, Soal, Coding) -->
        <section class="pt-4 border-t border-[var(--border-color)] space-y-4">
          <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Konten Terkait
          </h3>

          <!-- 1. Rujukan -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada rujukan terkait.
              </div>
            {/if}
          </div>

          <!-- 2. Catatan -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada catatan terkait.
              </div>
            {/if}
          </div>

          <!-- 3. Soal -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada soal terkait.
              </div>
            {/if}
          </div>

          <!-- 4. Coding -->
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
              <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
                Belum ada latihan coding terkait.
              </div>
            {/if}
          </div>
        </section>
      {:else}
        <!-- Daftar / Pemilih Node ketika belum ada node terpilih -->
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
            <div class="px-3 py-6 rounded-lg border border-dashed border-[var(--border-color)] text-center space-y-2">
              <p class="text-xs font-sans text-[var(--text-muted)]">
                {allNodes.length === 0 ? 'Belum ada node topik di bidang ini.' : 'Tidak ada node yang cocok.'}
              </p>
            </div>
          {/if}
        </section>
      {/if}
    {:else if activeTab === 'group'}
      <!-- ============================================================= -->
      <!-- TAB 3: KELOMPOK                                               -->
      <!-- ============================================================= -->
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

        <!-- Posisi & Ukuran Kelompok (dengan Styled Spinner) -->
        <section class="pt-4 border-t border-[var(--border-color)] space-y-2.5">
          <h3 class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Posisi & Ukuran
          </h3>

          <div class="grid grid-cols-2 gap-2">
            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">X</span>
                <input
                  type="number"
                  aria-label="Posisi X Kelompok"
                  value={displayedGroupX}
                  oninput={(e) => {
                    const nextX = parseNumberInput(e.currentTarget.value, displayedGroupX)
                    onUpdateGroup(selectedGroup.id, {
                      position: { x: nextX, y: displayedGroupY }
                    })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah posisi X kelompok"
                  onclick={(e) => stepGroupMetric('x', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi posisi X kelompok"
                  onclick={(e) => stepGroupMetric('x', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">Y</span>
                <input
                  type="number"
                  aria-label="Posisi Y Kelompok"
                  value={displayedGroupY}
                  oninput={(e) => {
                    const nextY = parseNumberInput(e.currentTarget.value, displayedGroupY)
                    onUpdateGroup(selectedGroup.id, {
                      position: { x: displayedGroupX, y: nextY }
                    })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah posisi Y kelompok"
                  onclick={(e) => stepGroupMetric('y', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi posisi Y kelompok"
                  onclick={(e) => stepGroupMetric('y', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">W</span>
                <input
                  type="number"
                  min={Math.max(GROUP_MIN_WIDTH, selectedGroupBounds.minWidthForRightEdge)}
                  aria-label="Lebar Kelompok"
                  value={displayedGroupW}
                  oninput={(e) => {
                    const minW = Math.max(GROUP_MIN_WIDTH, selectedGroupBounds.minWidthForRightEdge)
                    const nextW = Math.max(minW, parseNumberInput(e.currentTarget.value, displayedGroupW))
                    onUpdateGroup(selectedGroup.id, { width: nextW })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah lebar kelompok"
                  onclick={(e) => stepGroupMetric('w', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi lebar kelompok"
                  onclick={(e) => stepGroupMetric('w', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>

            <div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
              <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
                <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">H</span>
                <input
                  type="number"
                  min={Math.max(GROUP_MIN_HEIGHT, selectedGroupBounds.minHeightForBottomEdge)}
                  aria-label="Tinggi Kelompok"
                  value={displayedGroupH}
                  oninput={(e) => {
                    const minH = Math.max(GROUP_MIN_HEIGHT, selectedGroupBounds.minHeightForBottomEdge)
                    const nextH = Math.max(minH, parseNumberInput(e.currentTarget.value, displayedGroupH))
                    onUpdateGroup(selectedGroup.id, { height: nextH })
                  }}
                  class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
                />
              </div>
              <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Tambah tinggi kelompok"
                  onclick={(e) => stepGroupMetric('h', 1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
                >
                  <ChevronUp class="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  tabindex="-1"
                  aria-label="Kurangi tinggi kelompok"
                  onclick={(e) => stepGroupMetric('h', -1, e.shiftKey)}
                  class="inspector-spinner-btn flex-1 flex items-center justify-center"
                >
                  <ChevronDown class="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Anggota Kelompok -->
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
            <div class="px-2.5 py-2 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-sans text-[var(--text-muted)]">
              Kelompok ini belum memiliki node.
            </div>
          {/if}
        </section>
      {:else}
        <!-- Daftar / Pemilih Kelompok ketika belum ada kelompok terpilih -->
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
            <div class="px-3 py-6 rounded-lg border border-dashed border-[var(--border-color)] text-center">
              <p class="text-xs font-sans text-[var(--text-muted)]">
                Belum ada kelompok di bidang ini.
              </p>
            </div>
          {/if}
        </section>
      {/if}
    {:else if activeTab === 'edge'}
      <!-- ============================================================= -->
      <!-- TAB 4: RELASI                                                 -->
      <!-- ============================================================= -->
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
        <!-- Daftar Relasi & Tambah Relasi Cepat -->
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
              <div class="px-3 py-5 rounded-lg border border-dashed border-[var(--border-color)] text-center text-xs font-sans text-[var(--text-muted)]">
                Belum ada relasi antar node.
              </div>
            {/if}
          </div>
        </section>
      {/if}
    {/if}
  </div>
</aside>

<style>
  .inspector-number-input::-webkit-inner-spin-button,
  .inspector-number-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .inspector-number-input {
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .inspector-spinner-btn {
    color: var(--text-muted);
    background-color: transparent;
    transition:
      background-color 120ms ease,
      color 120ms ease;
    cursor: pointer;
  }

  .inspector-spinner-btn:hover {
    background-color: var(--bg-hover);
    color: var(--accent-blue);
  }

  .inspector-spinner-btn:active {
    background-color: color-mix(in srgb, var(--accent-blue) 18%, var(--bg-surface));
  }
</style>

<script>
  import { untrack, tick, onDestroy } from 'svelte'
  import { X } from 'lucide-svelte'
  import RoadmapEditorInspector from './RoadmapEditorInspector.svelte'
  import RoadmapFieldLibraryView from './roadmap/RoadmapFieldLibraryView.svelte'
  import RoadmapCanvasHeader from './roadmap/RoadmapCanvasHeader.svelte'
  import RoadmapFlowCanvas from './roadmap/RoadmapFlowCanvas.svelte'
  import RoadmapNodeDetailDrawer from './roadmap/RoadmapNodeDetailDrawer.svelte'
  import RoadmapFieldModals from './roadmap/RoadmapFieldModals.svelte'
  import { resolveNodeDescriptionAndReferences } from '../roadmapReferences.js'
  import { normalizeHexColor, resolveDefaultFieldColor } from '../fieldColors.js'
  import {
    GROUP_DEFAULT_WIDTH,
    GROUP_DEFAULT_HEIGHT,
    GROUP_MIN_WIDTH,
    GROUP_MIN_HEIGHT,
    applyGroupResizeToRoadmap
  } from '../roadmapGroupResize.js'
  import {
    computeNodeProgress,
    computeLocalRoadmapProgress,
    computeSelectedNodeRelations
  } from '../roadmap/roadmapGraphHelpers.js'
  import {
    createNodeInRoadmap,
    createChildNodeInRoadmap,
    updateNodeInRoadmap,
    changeNodeGroupInRoadmap,
    deleteNodeInRoadmap,
    createGroupInRoadmap,
    updateGroupInRoadmap,
    deleteGroupInRoadmap,
    addEdgeInRoadmap,
    deleteEdgeInRoadmap,
    reverseEdgeInRoadmap,
    applyNodeDragStopToRoadmap,
    addNodeReferenceInRoadmap,
    removeNodeReferenceInRoadmap,
    toggleNodeReferenceCompletedInRoadmap,
    addNodeNoteLinkInRoadmap,
    removeNodeNoteLinkInRoadmap,
    addNodePracticeLinkInRoadmap,
    removeNodePracticeLinkInRoadmap
  } from '../roadmap/roadmapMutations.js'

  let {
    workspacePath = '',
    fields = [],
    roadmaps = {},
    allNotes = [],
    activeField = null,
    focusNodeRequest = null,
    hideTabBar = false,
    onSelectField = () => {},
    onFocusNodeHandled = () => {},
    onCreateEmptyField = async () => {},
    onRenameField = async () => null,
    onDeleteField = async () => {},
    onCreateNoteInWorkspace = async () => {},
    onOpenNoteInEditor = async () => {},
    onOpenNoteFile = null,
    roadmapHoverEdgeMode = 'both',
    onRoadmapUpdated = () => {},
    onFileTreeUpdated = () => {},
    onOpenPractice = () => {},
    onNotify = () => {}
  } = $props()

  let selectedNodeId = $state(null)
  let hoveredNodeId = $state(null)

  let isEditorMode = $state(false)
  let selectedGroupId = $state(null)
  let selectedEdgeId = $state(null)
  let liveDragPos = $state(null)
  let liveGroupResize = $state(null)
  let activeResizeCursor = $state('')
  let isSnapToGrid = $state(true)
  let editorInspectorRef = $state(null)
  let flowCanvasRef = $state(null)
  let fieldModalsRef = $state(null)
  let workspacePracticeItems = $state([])

  let isEmptyFieldModalOpen = $state(false)
  let isCreatingEmptyField = $state(false)
  let fieldPendingDelete = $state(null)
  let isDeletingField = $state(false)

  let pendingPersistTimer = null
  let pendingPersistPayload = null
  const saveRequestSeqByField = new Map()
  let activePersistPromise = null
  let practiceListSeq = 0

  let currentRoadmap = $derived(activeField && roadmaps?.[activeField] ? roadmaps[activeField] : null)
  let hasCurrentRoadmap = $derived(Boolean(currentRoadmap))
  let currentRoadmapNodes = $derived(Array.isArray(currentRoadmap?.nodes) ? currentRoadmap.nodes : null)
  let currentRoadmapGroups = $derived(Array.isArray(currentRoadmap?.groups) ? currentRoadmap.groups : null)
  let currentRoadmapEdges = $derived(Array.isArray(currentRoadmap?.edges) ? currentRoadmap.edges : null)

  let selectedNode = $derived.by(() => {
    if (!hasCurrentRoadmap || !selectedNodeId) return null
    return (currentRoadmapNodes || []).find((n) => n.id === selectedNodeId) || null
  })

  let selectedGroup = $derived.by(() => {
    if (!hasCurrentRoadmap || !selectedGroupId) return null
    return (currentRoadmapGroups || []).find((g) => g.id === selectedGroupId) || null
  })

  let selectedEdge = $derived.by(() => {
    if (!hasCurrentRoadmap || !selectedEdgeId) return null
    return (currentRoadmapEdges || []).find((e) => e.id === selectedEdgeId) || null
  })

  let selectedNodeResolved = $derived(
    selectedNode
      ? resolveNodeDescriptionAndReferences(selectedNode, activeField, {
          allowEmptyDescription: Boolean(currentRoadmap?.isManual)
        })
      : { cleanDescription: '', references: [] }
  )
  let selectedNodeDescription = $derived(selectedNodeResolved.cleanDescription)
  let selectedNodeReferences = $derived(selectedNodeResolved.references)
  let selectedNodeProgress = $derived(
    selectedNode
      ? computeNodeProgress({ ...selectedNode, references: selectedNodeReferences }, activeField)
      : null
  )
  let selectedNodeRelations = $derived(
    hasCurrentRoadmap
      ? computeSelectedNodeRelations(currentRoadmapNodes, currentRoadmapEdges, selectedNode, activeField)
      : { initialNodes: [], terminalNodes: [] }
  )

  async function refreshWorkspacePracticeItems() {
    const targetWs = workspacePath
    const reqSeq = ++practiceListSeq
    if (!targetWs) {
      workspacePracticeItems = []
      return
    }
    try {
      const items = await window.api?.practice?.list?.(targetWs)
      if (reqSeq !== practiceListSeq || workspacePath !== targetWs) return
      if (Array.isArray(items)) {
        workspacePracticeItems = items
      }
    } catch {
      // Non-critical refresh failure; keep previous items
    }
  }

  $effect(() => {
    if (workspacePath && activeField) {
      refreshWorkspacePracticeItems()
    }
  })

  export async function flushPendingPersist() {
    if (pendingPersistTimer) {
      clearTimeout(pendingPersistTimer)
      pendingPersistTimer = null
    }
    let flushedPromise = null
    if (pendingPersistPayload) {
      const payload = pendingPersistPayload
      pendingPersistPayload = null
      flushedPromise = persistCurrentRoadmap(payload.roadmap, {
        fieldNameOverride: payload.fieldName,
        metadataOnly: Boolean(payload.metadataOnly)
      })
    }
    const pending = [flushedPromise, activePersistPromise].filter(Boolean)
    if (pending.length > 0) {
      await Promise.allSettled(pending)
    }
  }

  onDestroy(() => {
    flushPendingPersist()
  })

  let prevObservedField = null
  let nextEditorModeOverride = null
  let preservedRenameTarget = null

  $effect(() => {
    const f = activeField || null
    if (f !== prevObservedField) {
      prevObservedField = f
      if (preservedRenameTarget && f === preservedRenameTarget) {
        preservedRenameTarget = null
        return
      }
      clearTransientSelectionState()
      if (nextEditorModeOverride !== null) {
        isEditorMode = nextEditorModeOverride
        nextEditorModeOverride = null
      } else {
        isEditorMode = false
      }
    }
  })

  let lastHandledFocusToken = null

  $effect(() => {
    const req = focusNodeRequest
    if (!req || !req.nodeId || req.token === lastHandledFocusToken) return
    const targetField = String(req.fieldName || '').trim().toLowerCase()
    const currentField = String(activeField || '').trim().toLowerCase()
    if (!targetField || targetField !== currentField) return
    const nodes = currentRoadmapNodes || []
    if (!nodes.some((n) => n.id === req.nodeId)) return
    lastHandledFocusToken = req.token
    isEditorMode = false
    selectedNodeId = req.nodeId
    selectedGroupId = null
    selectedEdgeId = null
    untrack(() => onFocusNodeHandled(req.token))
  })

  function clearTransientSelectionState() {
    selectedNodeId = null
    selectedGroupId = null
    selectedEdgeId = null
    hoveredNodeId = null
    liveDragPos = null
    liveGroupResize = null
    activeResizeCursor = ''
  }

  function openFieldRoadmap(fieldName, { editorMode = false } = {}) {
    flushPendingPersist()
    const targetField = fieldName || null
    nextEditorModeOverride = targetField !== (activeField || null) ? Boolean(editorMode) : null
    isEditorMode = Boolean(editorMode)
    clearTransientSelectionState()
    onSelectField(fieldName)
  }

  function closeFieldRoadmap() {
    flushPendingPersist()
    nextEditorModeOverride = null
    isEditorMode = false
    clearTransientSelectionState()
    onSelectField(null)
  }

  function toggleEditorMode(nextMode = !isEditorMode) {
    const targetMode = Boolean(nextMode)
    if (targetMode === isEditorMode) return
    if (!targetMode) {
      flushPendingPersist()
      selectedGroupId = null
      selectedEdgeId = null
      liveDragPos = null
      liveGroupResize = null
      activeResizeCursor = ''
    } else {
      refreshWorkspacePracticeItems()
    }
    isEditorMode = targetMode
  }

  function selectRoadmapNode(nodeId) {
    if (!nodeId) return
    selectedNodeId = nodeId
    selectedGroupId = null
    selectedEdgeId = null
  }

  function selectRoadmapGroup(groupId) {
    if (!groupId) return
    selectedGroupId = groupId
    selectedNodeId = null
    selectedEdgeId = null
  }

  function selectRoadmapEdge(edgeId) {
    if (!edgeId) return
    selectedEdgeId = edgeId
    selectedNodeId = null
    selectedGroupId = null
  }

  function getLiveMeasuredMap() {
    return flowCanvasRef?.getLiveMeasuredMap?.() || new Map()
  }

  async function persistCurrentRoadmap(
    mutatedRoadmap,
    { autoLayout = false, fieldNameOverride = null, metadataOnly = false } = {}
  ) {
    const targetWs = workspacePath
    const targetField = fieldNameOverride || activeField
    if (!targetWs || !targetField || !mutatedRoadmap) return
    const reqId = (saveRequestSeqByField.get(targetField) || 0) + 1
    saveRequestSeqByField.set(targetField, reqId)

    const task = (async () => {
      try {
        const plainRoadmap = $state.snapshot(mutatedRoadmap)
        const payload = {
          ...plainRoadmap,
          preserveManualDescriptions: true,
          ...(autoLayout ? { autoLayout: true } : {})
        }
        const saved = await window.api?.workspace?.saveRoadmap({
          workspacePath: targetWs,
          fieldName: targetField,
          roadmap: payload
        })
        if (
          saved &&
          workspacePath === targetWs &&
          reqId === saveRequestSeqByField.get(targetField)
        ) {
          if (metadataOnly && roadmaps?.[targetField]) {
            const latest = roadmaps[targetField]
            onRoadmapUpdated(targetField, {
              ...latest,
              graphColor: saved.graphColor || '',
              description: saved.description ?? latest.description ?? ''
            })
          } else {
            onRoadmapUpdated(targetField, saved)
          }
        }
      } catch (err) {
        onNotify('Gagal menyimpan perubahan roadmap', err?.message || 'Terjadi kesalahan.')
      }
    })()

    activePersistPromise = task
    try {
      await task
    } finally {
      if (activePersistPromise === task) {
        activePersistPromise = null
      }
    }
  }

  function commitRoadmapMutation(
    mutatedRoadmap,
    { immediate = false, autoLayout = false, skipProgressRecompute = false, metadataOnly = false } = {}
  ) {
    if (!activeField || !mutatedRoadmap) return
    const targetField = activeField
    if (!skipProgressRecompute) {
      mutatedRoadmap.progress = computeLocalRoadmapProgress(mutatedRoadmap, targetField)
    }
    onRoadmapUpdated(targetField, mutatedRoadmap)

    if (pendingPersistTimer) {
      clearTimeout(pendingPersistTimer)
      pendingPersistTimer = null
    }

    if (immediate || autoLayout) {
      pendingPersistPayload = null
      persistCurrentRoadmap(mutatedRoadmap, {
        autoLayout,
        fieldNameOverride: targetField,
        metadataOnly
      })
      return
    }

    pendingPersistPayload = { fieldName: targetField, roadmap: mutatedRoadmap, metadataOnly }
    pendingPersistTimer = setTimeout(() => {
      const payload = pendingPersistPayload
      pendingPersistTimer = null
      pendingPersistPayload = null
      if (payload) {
        persistCurrentRoadmap(payload.roadmap, {
          fieldNameOverride: payload.fieldName,
          metadataOnly: Boolean(payload.metadataOnly)
        })
      }
    }, 340)
  }

  async function handleRenameField(nextFieldName) {
    const currentName = String(activeField || '').trim()
    const cleanNext = String(nextFieldName || '').trim()
    if (!currentName || !cleanNext) {
      throw new Error('Judul bidang tidak boleh kosong.')
    }
    if (currentName === cleanNext) {
      return { oldFieldName: currentName, newFieldName: cleanNext, unchanged: true }
    }
    await flushPendingPersist()
    const res = await onRenameField(currentName, cleanNext)
    if (res?.newFieldName) {
      preservedRenameTarget = res.newFieldName
      await tick()
      if (preservedRenameTarget === res.newFieldName) {
        preservedRenameTarget = null
      }
    }
    return res
  }

  function handleUpdateFieldDescription(nextDescription) {
    if (!currentRoadmap) return
    commitRoadmapMutation(
      { ...currentRoadmap, description: String(nextDescription ?? '') },
      { immediate: false, skipProgressRecompute: true, metadataOnly: true }
    )
  }

  function handleUpdateFieldColor(nextColor, { immediate = true } = {}) {
    if (!currentRoadmap) return
    const normalized = normalizeHexColor(nextColor)
    if (normalizeHexColor(currentRoadmap.graphColor || '') === normalized) {
      if (immediate && pendingPersistPayload?.fieldName === activeField) {
        flushPendingPersist()
      }
      return
    }
    commitRoadmapMutation(
      { ...currentRoadmap, graphColor: normalized },
      { immediate, skipProgressRecompute: true, metadataOnly: true }
    )
  }

  async function handleAddNode(options = {}) {
    if (!currentRoadmap) return null
    const { next, createdId } = createNodeInRoadmap(currentRoadmap, options)
    commitRoadmapMutation(next, { immediate: true })
    selectRoadmapNode(createdId)
    await tick()
    editorInspectorRef?.focusNodeTitle?.()
    return createdId
  }

  async function handleAddChildNode(parentNodeId) {
    if (!currentRoadmap || !parentNodeId) return null
    const result = createChildNodeInRoadmap(currentRoadmap, parentNodeId)
    if (!result) return null
    commitRoadmapMutation(result.next, { immediate: true })
    selectRoadmapNode(result.createdId)
    await tick()
    editorInspectorRef?.focusNodeTitle?.()
    return result.createdId
  }

  function handleUpdateNode(nodeId, patch, { immediate = false } = {}) {
    if (!currentRoadmap || !nodeId || !patch) return
    const next = updateNodeInRoadmap(currentRoadmap, nodeId, patch)
    if (next) commitRoadmapMutation(next, { immediate })
  }

  function handleChangeNodeGroup(nodeId, targetGroupId) {
    if (!currentRoadmap || !nodeId) return
    const next = changeNodeGroupInRoadmap(currentRoadmap, nodeId, targetGroupId)
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleDeleteNode(nodeId) {
    if (!currentRoadmap || !nodeId) return
    const { next, removedEdgeIds } = deleteNodeInRoadmap(currentRoadmap, nodeId)
    if (selectedNodeId === nodeId) selectedNodeId = null
    if (hoveredNodeId === nodeId) hoveredNodeId = null
    if (selectedEdgeId && removedEdgeIds.has(selectedEdgeId)) selectedEdgeId = null
    commitRoadmapMutation(next, { immediate: true })
  }

  async function handleAddGroup() {
    if (!currentRoadmap) return null
    const { next, createdId } = createGroupInRoadmap(currentRoadmap)
    commitRoadmapMutation(next, { immediate: true })
    selectRoadmapGroup(createdId)
    await tick()
    editorInspectorRef?.focusGroupTitle?.()
    return createdId
  }

  function handleUpdateGroup(groupId, patch, { immediate = false } = {}) {
    if (!currentRoadmap || !groupId || !patch) return
    const next = updateGroupInRoadmap(currentRoadmap, groupId, patch, getLiveMeasuredMap())
    if (next) commitRoadmapMutation(next, { immediate })
  }

  function handleResizeGroupStart(groupId, params, event) {
    if (!isEditorMode || !groupId || !params) return
    let resolvedCursor = ''
    const srcTarget = event?.sourceEvent?.currentTarget || event?.sourceEvent?.target
    if (srcTarget && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const cssCursor = window.getComputedStyle(srcTarget).cursor
      if (cssCursor && cssCursor !== 'auto' && cssCursor !== 'default') {
        resolvedCursor = cssCursor
      }
    }
    activeResizeCursor = resolvedCursor || 'nwse-resize'
    liveGroupResize = {
      id: groupId,
      x: Math.round(params.x ?? 0),
      y: Math.round(params.y ?? 0),
      width: Math.max(GROUP_MIN_WIDTH, Math.round(params.width ?? GROUP_DEFAULT_WIDTH)),
      height: Math.max(GROUP_MIN_HEIGHT, Math.round(params.height ?? GROUP_DEFAULT_HEIGHT))
    }
  }

  function handleResizeGroup(groupId, params) {
    if (!isEditorMode || !groupId || !params) return
    if (
      !Number.isFinite(params.x) ||
      !Number.isFinite(params.y) ||
      !Number.isFinite(params.width) ||
      !Number.isFinite(params.height)
    ) {
      return
    }
    liveGroupResize = {
      id: groupId,
      x: Math.round(params.x),
      y: Math.round(params.y),
      width: Math.max(GROUP_MIN_WIDTH, Math.round(params.width)),
      height: Math.max(GROUP_MIN_HEIGHT, Math.round(params.height))
    }
  }

  function handleResizeGroupEnd(groupId, params) {
    liveGroupResize = null
    activeResizeCursor = ''
    if (!isEditorMode || !currentRoadmap || !groupId || !params) return
    const next = applyGroupResizeToRoadmap(currentRoadmap, groupId, params, getLiveMeasuredMap())
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleDeleteGroup(groupId) {
    if (!currentRoadmap || !groupId) return
    const next = deleteGroupInRoadmap(currentRoadmap, groupId)
    if (!next) return
    if (selectedGroupId === groupId) selectedGroupId = null
    if (liveGroupResize?.id === groupId) {
      liveGroupResize = null
      activeResizeCursor = ''
    }
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleAddEdge(sourceId, targetId) {
    if (!currentRoadmap) return false
    const next = addEdgeInRoadmap(currentRoadmap, sourceId, targetId)
    if (!next) return false
    commitRoadmapMutation(next, { immediate: true })
    return true
  }

  function handleConnectNodes(connection) {
    if (!isEditorMode) return
    handleAddEdge(connection?.source, connection?.target)
  }

  function handleDeleteEdge(edgeId) {
    if (!currentRoadmap || !edgeId) return
    const next = deleteEdgeInRoadmap(currentRoadmap, edgeId)
    if (selectedEdgeId === edgeId) selectedEdgeId = null
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleReverseEdge(edgeId) {
    if (!currentRoadmap || !edgeId) return
    const result = reverseEdgeInRoadmap(currentRoadmap, edgeId)
    if (result.status === 'duplicate') {
      onNotify('Relasi sudah ada', 'Relasi dengan arah sebaliknya sudah tersedia pada roadmap ini.')
      return
    }
    if (result.status === 'ok') {
      commitRoadmapMutation(result.next, { immediate: true })
    }
  }

  function handleAddNodeReferenceLink(nodeId, refInput) {
    if (!currentRoadmap || !nodeId || !refInput) return
    const next = addNodeReferenceInRoadmap(currentRoadmap, nodeId, refInput, activeField, {
      markManual: true,
      dedupe: true
    })
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodeReferenceLink(nodeId, targetRef) {
    if (!currentRoadmap || !nodeId || !targetRef) return
    const next = removeNodeReferenceInRoadmap(currentRoadmap, nodeId, targetRef, activeField)
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleAddNodeNoteLink(nodeId, noteInput) {
    if (!currentRoadmap || !nodeId || !noteInput) return
    const next = addNodeNoteLinkInRoadmap(currentRoadmap, nodeId, noteInput)
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodeNoteLink(nodeId, targetNote) {
    if (!currentRoadmap || !nodeId || !targetNote) return
    const next = removeNodeNoteLinkInRoadmap(currentRoadmap, nodeId, targetNote)
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleAddNodePracticeLink(nodeId, kind, practiceItem) {
    if (!currentRoadmap || !nodeId || !practiceItem) return
    const next = addNodePracticeLinkInRoadmap(
      currentRoadmap,
      nodeId,
      kind,
      practiceItem,
      activeField
    )
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodePracticeLink(nodeId, kind, targetEntry) {
    if (!currentRoadmap || !nodeId || !targetEntry) return
    const next = removeNodePracticeLinkInRoadmap(
      currentRoadmap,
      nodeId,
      kind,
      targetEntry,
      activeField
    )
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  function handleAutoLayoutRoadmap() {
    if (!currentRoadmap) return
    if (persistTimer) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
    pendingPersistPayload = null
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    commitRoadmapMutation(next, { immediate: true, autoLayout: true })
  }

  function handleNodeDrag({ targetNode, nodes }) {
    if (!isEditorMode) return
    const list = Array.isArray(nodes) && nodes.length > 0 ? nodes : targetNode ? [targetNode] : []
    const activeId = selectedNodeId || selectedGroupId || targetNode?.id
    const tracked = list.find((n) => n.id === activeId) || targetNode || list[0]
    if (tracked?.id && tracked.position) {
      liveDragPos = {
        id: tracked.id,
        x: Math.round(tracked.position.x),
        y: Math.round(tracked.position.y)
      }
    }
  }

  function handleNodeDragStop({ targetNode, nodes }) {
    liveDragPos = null
    if (!isEditorMode || !currentRoadmap) return
    const movedList =
      Array.isArray(nodes) && nodes.length > 0 ? nodes : targetNode ? [targetNode] : []
    if (movedList.length === 0) return
    const next = applyNodeDragStopToRoadmap(currentRoadmap, movedList)
    if (next) commitRoadmapMutation(next, { immediate: true })
  }

  async function handleAddSubtopicNote(nodeId, cleanTitle) {
    if (!cleanTitle || !currentRoadmap || !nodeId) return
    await onCreateNoteInWorkspace({
      title: cleanTitle,
      field: activeField,
      summary: `Catatan materi untuk subtopik **${selectedNode?.title || cleanTitle}** pada bidang *${activeField}*.`,
      openAfterCreate: true
    })
    const next = addNodeNoteLinkInRoadmap(currentRoadmap, nodeId, { title: cleanTitle })
    if (next) {
      await persistCurrentRoadmap(next)
    }
  }

  async function toggleNodeReferenceCompleted(nodeId, targetRef) {
    if (!currentRoadmap || !nodeId || !targetRef) return
    const next = toggleNodeReferenceCompletedInRoadmap(
      currentRoadmap,
      nodeId,
      targetRef,
      activeField
    )
    if (!next) return
    next.progress = computeLocalRoadmapProgress(next, activeField)
    onRoadmapUpdated(activeField, next)
    await persistCurrentRoadmap(next)
  }

  async function handleDrawerAddNodeReference(nodeId, refInput) {
    if (!currentRoadmap || !nodeId || !refInput) return
    const next = addNodeReferenceInRoadmap(currentRoadmap, nodeId, refInput, activeField, {
      markManual: false,
      dedupe: false
    })
    if (!next) return
    next.progress = computeLocalRoadmapProgress(next, activeField)
    onRoadmapUpdated(activeField, next)
    await persistCurrentRoadmap(next)
  }

  function handleOpenWebSource(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  function handleOpenReference(ref) {
    if (!ref) return
    if (ref.sourceKind === 'workspace' && ref.workspacePath) {
      window.api?.workspace?.openInDefaultApp?.({
        workspacePath,
        filePath: ref.workspacePath
      })
      return
    }
    if (ref.url) {
      handleOpenWebSource(ref.url)
    }
  }

  async function handleCreateEmptyFieldFromModal(payload) {
    const createdName = await onCreateEmptyField(payload)
    if (createdName) {
      openFieldRoadmap(createdName, { editorMode: true })
    }
    return createdName
  }

  async function confirmDeleteField() {
    const targetField = fieldPendingDelete
    if (!targetField || isDeletingField) return
    isDeletingField = true
    try {
      await onDeleteField(targetField)
      if (activeField && activeField.trim().toLowerCase() === targetField.trim().toLowerCase()) {
        isEditorMode = false
        clearTransientSelectionState()
      }
      fieldPendingDelete = null
    } catch (err) {
      onNotify('Gagal menghapus bidang', err?.message || 'Terjadi kesalahan saat menghapus bidang.')
    } finally {
      isDeletingField = false
    }
  }
</script>

<svelte:window
  onblur={() => {
    liveGroupResize = null
    liveDragPos = null
    activeResizeCursor = ''
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      if (isEmptyFieldModalOpen && !isCreatingEmptyField) {
        isEmptyFieldModalOpen = false
        return
      }
      if (!fieldPendingDelete && (selectedNodeId || selectedGroupId || selectedEdgeId)) {
        selectedNodeId = null
        selectedGroupId = null
        selectedEdgeId = null
      }
      return
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && isEditorMode && selectedEdgeId) {
      const tag = String(document.activeElement?.tagName || '').toUpperCase()
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        document.activeElement?.isContentEditable
      if (!isTyping) {
        e.preventDefault()
        handleDeleteEdge(selectedEdgeId)
      }
    }
  }}
/>

<div class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden select-none min-w-0">
  {#if !activeField}
    <RoadmapFieldLibraryView
      {fields}
      {roadmaps}
      onOpenField={(fieldName) => openFieldRoadmap(fieldName)}
      onRequestCreateEmptyField={() => fieldModalsRef?.openCreateEmptyFieldModal?.()}
      onRequestDeleteField={(fieldName) => (fieldPendingDelete = fieldName)}
    />
  {:else}
    {@const progress = currentRoadmap?.progress || { completed: 0, total: 0 }}

    {#if !hideTabBar}
      <div class="h-9 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-stretch justify-between pr-3 shrink-0">
        <div class="flex items-stretch">
          <div class="inline-flex items-center gap-2.5 px-3.5 bg-[var(--bg-surface)] border-r border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)]">
            <span class="truncate max-w-[320px]">Roadmap {activeField}</span>
            {#if isEditorMode}
              <span class="roadmap-editor-tab-badge px-1.5 py-0.5 rounded text-[10px] font-sans">
                Editor
              </span>
            {/if}
            <button
              type="button"
              onclick={closeFieldRoadmap}
              title="Tutup tab Roadmap"
              aria-label="Tutup tab Roadmap"
              class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    {/if}

    <div class="relative flex-1 flex overflow-hidden min-h-0">
      <div class="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden px-5 pt-4 pb-5">
        <RoadmapCanvasHeader
          {activeField}
          {progress}
          {isEditorMode}
          onCloseField={closeFieldRoadmap}
          onToggleEditorMode={toggleEditorMode}
          onRequestDeleteField={(fieldName) => (fieldPendingDelete = fieldName)}
        />

        <RoadmapFlowCanvas
          bind:this={flowCanvasRef}
          bind:hoveredNodeId
          {activeField}
          {currentRoadmap}
          {isEditorMode}
          {isSnapToGrid}
          {roadmapHoverEdgeMode}
          {selectedNodeId}
          {selectedGroupId}
          {selectedEdgeId}
          {liveDragPos}
          {liveGroupResize}
          {activeResizeCursor}
          onSelectNode={selectRoadmapNode}
          onSelectGroup={selectRoadmapGroup}
          onSelectEdge={selectRoadmapEdge}
          onClearSelection={() => {
            selectedNodeId = null
            selectedGroupId = null
            selectedEdgeId = null
            hoveredNodeId = null
          }}
          onConnect={handleConnectNodes}
          onNodeDrag={handleNodeDrag}
          onNodeDragStop={handleNodeDragStop}
          onResizeGroupStart={handleResizeGroupStart}
          onResizeGroup={handleResizeGroup}
          onResizeGroupEnd={handleResizeGroupEnd}
          onAddNode={handleAddNode}
          onAddGroup={handleAddGroup}
          onToggleSnapToGrid={() => (isSnapToGrid = !isSnapToGrid)}
          onAutoLayout={handleAutoLayoutRoadmap}
          onEnableEditorMode={() => toggleEditorMode(true)}
        />
      </div>

      {#if isEditorMode}
        <RoadmapEditorInspector
          bind:this={editorInspectorRef}
          {activeField}
          roadmap={currentRoadmap}
          {allNotes}
          practiceItems={workspacePracticeItems}
          {selectedNode}
          {selectedNodeReferences}
          {selectedGroup}
          {selectedEdge}
          {selectedNodeRelations}
          {selectedNodeProgress}
          {liveDragPos}
          {liveGroupResize}
          defaultGraphColor={resolveDefaultFieldColor(activeField, fields).hex}
          onRenameField={handleRenameField}
          onUpdateFieldDescription={handleUpdateFieldDescription}
          onUpdateFieldColor={handleUpdateFieldColor}
          onAddNode={handleAddNode}
          onAddChildNode={handleAddChildNode}
          onUpdateNode={handleUpdateNode}
          onChangeNodeGroup={handleChangeNodeGroup}
          onDeleteNode={handleDeleteNode}
          onSelectNode={selectRoadmapNode}
          onAddGroup={handleAddGroup}
          onUpdateGroup={handleUpdateGroup}
          onDeleteGroup={handleDeleteGroup}
          onSelectGroup={selectRoadmapGroup}
          onAddEdge={handleAddEdge}
          onDeleteEdge={handleDeleteEdge}
          onReverseEdge={handleReverseEdge}
          onAutoLayout={handleAutoLayoutRoadmap}
          onAddReference={handleAddNodeReferenceLink}
          onRemoveReference={handleRemoveNodeReferenceLink}
          onAddNoteLink={handleAddNodeNoteLink}
          onRemoveNoteLink={handleRemoveNodeNoteLink}
          onAddPracticeLink={handleAddNodePracticeLink}
          onRemovePracticeLink={handleRemoveNodePracticeLink}
          onOpenWebSource={handleOpenWebSource}
          {onOpenPractice}
        />
      {:else if selectedNode}
        <RoadmapNodeDetailDrawer
          {workspacePath}
          {activeField}
          {selectedNode}
          {selectedNodeDescription}
          {selectedNodeReferences}
          {selectedNodeProgress}
          {selectedNodeRelations}
          onClose={() => (selectedNodeId = null)}
          onSelectNode={selectRoadmapNode}
          onToggleReferenceCompleted={toggleNodeReferenceCompleted}
          onAddReference={handleDrawerAddNodeReference}
          onOpenReference={handleOpenReference}
          onAddSubtopicNote={handleAddSubtopicNote}
          {onOpenNoteInEditor}
          {onOpenNoteFile}
          {onOpenPractice}
          {onNotify}
        />
      {/if}
    </div>
  {/if}

  <RoadmapFieldModals
    bind:this={fieldModalsRef}
    bind:isEmptyFieldModalOpen
    bind:fieldPendingDelete
    bind:isCreatingEmptyField
    {fields}
    {isDeletingField}
    onCreateEmptyField={handleCreateEmptyFieldFromModal}
    onConfirmDeleteField={confirmDeleteField}
  />
</div>

<style>
  .roadmap-editor-tab-badge {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
    border: 1px solid color-mix(in srgb, var(--accent-blue) 35%, transparent);
  }
</style>

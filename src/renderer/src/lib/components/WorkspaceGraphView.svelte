<script>
  import { onMount, onDestroy, tick, untrack } from 'svelte'
  import WorkspaceActivityRail from './workspace/WorkspaceActivityRail.svelte'
  import WorkspaceFileTreeSidebar from './workspace/WorkspaceFileTreeSidebar.svelte'
  import WorkspaceTabBar from './workspace/WorkspaceTabBar.svelte'
  import WorkspaceMainPane from './workspace/WorkspaceMainPane.svelte'
  import UnderstandingGraphCanvas from './workspace/UnderstandingGraphCanvas.svelte'
  import WorkspaceThreadsSidebar from './workspace/WorkspaceThreadsSidebar.svelte'
  import FileTreeContextMenu from './workspace/FileTreeContextMenu.svelte'
  import WorkspaceTreeModals from './workspace/WorkspaceTreeModals.svelte'
  import { resolveFieldColor } from '../fieldColors.js'
  import { buildUnderstandingGraphData } from '../graph/understandingGraph.js'
  import { createDefaultGraphFilter } from '../graph/graphFilter.js'
  import { invalidateEmbedAssetCache } from '../markdown/embedRenderer.js'
  import { resolveHotkeyMap } from '../hotkeys.js'
  import {
    computeSidebarBudget,
    normalizeTreeFolderKey,
    resolveDropTargetDirectory,
    isValidFileDrop
  } from '../graph/workspaceLayoutHelpers.js'
  import {
    buildWorkspaceSessionSnapshotData,
    restoreSavedSessionTabs,
    resolveRestoredActivePane,
    parseRestoredSessionPanelsAndGraph
  } from '../graph/workspaceSessionHelpers.js'
  import { remapStateAfterMoveOrRename } from '../graph/workspaceTabHelpers.js'
  import { handleWorkspaceKeydownEvent, computeResizedSidebarWidth } from '../graph/workspaceKeydownHandler.js'
  import { performCreateEmptyField, performRenameField, performDeleteField } from '../graph/workspaceFieldActions.js'
  import { createLazyViewRegistry } from '../graph/workspaceLazyViews.svelte.js'
  import { createWorkspaceAcpController } from '../graph/workspaceAcpController.svelte.js'
  import { createWorkspaceThreadsController } from '../graph/workspaceThreadsController.svelte.js'
  import { createWorkspaceTabController } from '../graph/workspaceTabController.svelte.js'
  import { createGraphCanvasController } from '../graph/workspaceGraphCanvasController.svelte.js'
  import {
    performTreeDrop, performTreeRename, performTreeDuplicate, performTreeDelete,
    performCreateNewFolder, performInlineCreateNote, performCreateTopicNote,
    performOpenFileTreeItem, computeTreeContextMenuState,
    performCopyTreeRelativePath, performRevealTreeInExplorer
  } from '../graph/workspaceTreeActions.js'

  let { workspace, appSettings = null, onNotify = () => {}, onOpenSettings = () => {} } = $props()

  let resolvedHotkeys = $derived(resolveHotkeyMap(appSettings))
  let threadButtonPosition = $derived(appSettings?.ai?.threadButtonPosition === 'left' ? 'left' : 'right')
  let hasRightRailButtons = $derived(threadButtonPosition === 'right')
  let practiceNavigatorPosition = $derived(
    appSettings?.appearance?.practiceNavigatorPosition === 'right' ? 'right' : 'left'
  )

  let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280)
  let isFileTreeOpen = $state(false)
  let fileTreeWidth = $state(230)
  let isThreadsPanelOpen = $state(false)
  let leftAiSidebarWidth = $state(460)
  let rightAiSidebarWidth = $state(480)
  let activeResizer = $state(null)
  let hoveredRailId = $state(null)

  let leftActivePanel = $derived(
    isThreadsPanelOpen && threadButtonPosition === 'left' ? 'threads' : isFileTreeOpen ? 'file-tree' : null
  )
  let rightActivePanel = $derived(isThreadsPanelOpen && threadButtonPosition === 'right' ? 'threads' : null)
  let hasLeftDockedPanel = $derived(leftActivePanel !== null)
  let hasRightDockedPanel = $derived(rightActivePanel !== null)
  let sidebarBudgetInfo = $derived(
    computeSidebarBudget({
      viewportWidth, hasRightRailButtons, leftActivePanel, rightActivePanel,
      fileTreeWidth, leftAiSidebarWidth, rightAiSidebarWidth
    })
  )

  let isLoading = $state(true)
  let fileTree = $state([])
  let fields = $state([])
  let rawNodes = $state.raw([])
  let roadmaps = $state({})

  let understandingGraph = $derived(buildUnderstandingGraphData(roadmaps, fields))
  let understandingNodes = $derived(understandingGraph.nodes)
  let understandingLinks = $derived(understandingGraph.links)
  let understandingSummary = $derived(understandingGraph.summary)

  let aiChatRef = $state(null)
  let noteEditorRef = $state(null)
  let fieldRoadmapRef = $state(null)
  let practiceHubRef = $state(null)
  let codingWorkspaceRefs = $state({})

  let hydratedWorkspacePath = $state(null)
  let pendingPracticeSessionState = $state(null)
  let lastPracticeSessionState = null
  let sessionSaveTimer = null
  let lastSavedSessionJson = ''

  let pendingNewNote = $state(null)
  let isCreatingNote = $state(false)
  let isCreatingNoteAtRoot = $derived(Boolean(pendingNewNote && !pendingNewNote.targetDirRelativePath))
  let rootFirstFileIdx = $derived(fileTree.findIndex((c) => c.type !== 'directory'))
  let selectedTreePath = $state(null)
  let expandedTreeFolders = $state([])
  let renamingTreePath = $state(null)
  let draggedTreeItem = $state(null)
  let dropTargetDirPath = $state(null)
  let treeContextMenu = $state({ visible: false, x: 0, y: 0, item: null })
  let pendingDeleteTreeItem = $state(null)
  let isDeletingTreeItem = $state(false)
  let newFolderModal = $state({
    open: false, parentDirPath: '', parentLabel: '', name: '', error: '', isSubmitting: false
  })
  let newFolderInputEl = $state(null)

  let refreshTreeSeq = 0
  let unsubAcpAgents = null
  let lastLoadedWorkspacePath = null
  let appliedDefaultsForWorkspace = null

  function getFieldColor(fieldName) {
    return resolveFieldColor(fieldName, fields, roadmaps)
  }

  const lazyRegistry = createLazyViewRegistry()
  const acp = createWorkspaceAcpController({ getWorkspacePath: () => workspace?.path || '' })
  const threads = createWorkspaceThreadsController({
    getWorkspacePath: () => workspace?.path || '',
    getAiChatRef: () => aiChatRef
  })
  const tabs = createWorkspaceTabController({
    getWorkspacePath: () => workspace?.path || '',
    getRefs: () => ({ noteEditorRef, fieldRoadmapRef, practiceHubRef, aiChatRef, codingWorkspaceRefs }),
    getThreads: () => threads,
    refreshWorkspaceRoadmapsAndTree,
    syncWorkspaceDataSnapshot,
    onNotify: (t, m) => onNotify(t, m)
  })
  const graph = createGraphCanvasController({
    getUnderstandingNodes: () => understandingNodes,
    getUnderstandingLinks: () => understandingLinks,
    getFields: () => fields,
    getFieldColor,
    onNodeClickOpenRoadmap: (field, roadmapNodeId) => tabs.openFieldRoadmapPage(field, { focusNodeId: roadmapNodeId })
  })

  export async function openSkillTab(opts) { return tabs.openSkillTab(opts) }
  export async function openPracticeTab() { return tabs.openPracticeTab() }
  export async function openPracticeItemTab(filePathOrItem) { return tabs.openPracticeItemTab(filePathOrItem) }
  export async function openAcpRegistryTab() { return tabs.openAcpRegistryTab() }

  let activeFileTreeOpenPath = $derived(
    tabs.activeMainPane === 'note'
      ? tabs.activeNoteTab?.relativePath || null
      : tabs.activeMainPane === 'practice-item'
        ? tabs.openPracticeItemTabs.find((t) => t.path === tabs.activePracticePath)?.relativePath || null
        : null
  )

  $effect(() => {
    if (tabs.activeMainPane === 'note' || tabs.activeMainPane === 'skill') lazyRegistry.ensureLoaded('noteEditor')
    else if (tabs.activeMainPane === 'field-menu' || tabs.activeMainPane === 'roadmap') lazyRegistry.ensureLoaded('roadmap')
    else if (tabs.activeMainPane === 'acp-registry') lazyRegistry.ensureLoaded('acpRegistry')
    if (tabs.hasPracticeTab) lazyRegistry.ensureLoaded('practiceHub')
    for (const pTab of tabs.openPracticeItemTabs) {
      lazyRegistry.ensureLoaded(pTab.category === 'coding' ? 'codingPractice' : 'questionPractice')
    }
  })

  function buildWorkspaceSessionSnapshot() {
    return buildWorkspaceSessionSnapshotData({
      workspaceTabs: tabs.workspaceTabs,
      activeAiTabTitle: threads.activeAiTabTitle,
      pendingCameraRestore: graph.pendingCameraRestore,
      panX: graph.panX, panY: graph.panY, canvasWidth: graph.canvasWidth, canvasHeight: graph.canvasHeight,
      activeMainPane: tabs.activeMainPane,
      activeNotePath: tabs.activeNotePath,
      activePracticePath: tabs.activePracticePath,
      activeRoadmapField: tabs.activeRoadmapField,
      activeSkillId: tabs.activeSkillId,
      isFileTreeOpen, fileTreeWidth, selectedTreePath, expandedTreeFolders, isThreadsPanelOpen,
      leftAiSidebarWidth, rightAiSidebarWidth,
      noteViewModes: tabs.noteViewModes, lastNoteViewMode: tabs.lastNoteViewMode,
      activeAiThreadId: threads.activeAiThreadId,
      singleSelectedField: graph.singleSelectedField,
      graphFilter: graph.graphFilter, graphGroupBy: graph.graphGroupBy, graphSettings: graph.graphSettings,
      scale: graph.scale,
      practiceSessionState: tabs.hasPracticeTab
        ? (practiceHubRef?.getSessionState?.() || lastPracticeSessionState || pendingPracticeSessionState || null)
        : null
    })
  }

  function scheduleSessionSave() {
    const wsPath = workspace?.path
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    if (sessionSaveTimer) clearTimeout(sessionSaveTimer)
    sessionSaveTimer = setTimeout(async () => {
      sessionSaveTimer = null
      if (!workspace?.path || hydratedWorkspacePath !== workspace.path) return
      try {
        const serialized = JSON.stringify(buildWorkspaceSessionSnapshot())
        if (serialized === lastSavedSessionJson) return
        // Plain object avoids DataCloneError from Svelte 5 $state Proxy across Electron IPC
        const res = await window.api?.workspace?.saveSession?.(workspace.path, JSON.parse(serialized))
        if (res?.ok !== false) lastSavedSessionJson = serialized
      } catch {}
    }, 320)
  }

  export async function flushSessionState({ sync = false } = {}) {
    if (sessionSaveTimer) { clearTimeout(sessionSaveTimer); sessionSaveTimer = null }
    const wsPath = workspace?.path
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    if (sync) {
      tabs.flushAllEditors().catch(() => {})
    } else {
      try { await tabs.flushAllEditors() } catch {}
    }
    try {
      const serialized = JSON.stringify(buildWorkspaceSessionSnapshot())
      const plainSnapshot = JSON.parse(serialized)
      if (sync && window.api?.workspace?.saveSessionSync) {
        const res = window.api.workspace.saveSessionSync(wsPath, plainSnapshot)
        if (res?.ok !== false) lastSavedSessionJson = serialized
      } else {
        const res = await window.api?.workspace?.saveSession?.(wsPath, plainSnapshot)
        if (res?.ok !== false) lastSavedSessionJson = serialized
      }
    } catch {}
  }

  async function restoreWorkspaceSession(session, targetWs) {
    if (!session || typeof session !== 'object' || workspace?.path !== targetWs) return
    appliedDefaultsForWorkspace = targetWs
    const parsed = parseRestoredSessionPanelsAndGraph(session, fields)
    if (parsed.fileTreeWidth !== null) fileTreeWidth = parsed.fileTreeWidth
    if (parsed.leftAiSidebarWidth !== null) leftAiSidebarWidth = parsed.leftAiSidebarWidth
    if (parsed.rightAiSidebarWidth !== null) rightAiSidebarWidth = parsed.rightAiSidebarWidth
    selectedTreePath = parsed.selectedTreePath
    expandedTreeFolders = parsed.expandedTreeFolders
    tabs.noteViewModes = parsed.noteViewModes
    tabs.lastNoteViewMode = parsed.lastNoteViewMode
    isFileTreeOpen = parsed.isFileTreeOpen
    isThreadsPanelOpen = parsed.isThreadsPanelOpen
    graph.graphFilter = parsed.graphFilter
    graph.graphGroupBy = parsed.graphGroupBy
    graph.graphSettings = parsed.graphSettings
    threads.activeAiThreadId = parsed.activeAiThreadId

    const validTabs = await restoreSavedSessionTabs(Array.isArray(session.tabs) ? session.tabs : [], {
      targetWs, fields, roadmaps,
      onPracticeTabFound: () => {
        pendingPracticeSessionState = session.practice || null
        lastPracticeSessionState = session.practice || null
      }
    })
    if (workspace?.path !== targetWs) return
    tabs.workspaceTabs = validTabs
    const resolved = resolveRestoredActivePane(session, validTabs)
    tabs.activeNotePath = resolved.activeNotePath
    tabs.activePracticePath = resolved.activePracticePath
    tabs.activeSkillId = resolved.activeSkillId
    tabs.activeRoadmapField = resolved.activeRoadmapField
    tabs.activeMainPane = resolved.activeMainPane

    await tick()
    if (workspace?.path !== targetWs) return
    graph.restoreCamera(session.camera, resolved.activeMainPane === 'graph')
  }

  async function loadWorkspaceGraph() {
    const targetWs = workspace?.path
    if (!targetWs) return
    invalidateEmbedAssetCache(targetWs)
    isLoading = true; hydratedWorkspacePath = null; pendingNewNote = null; renamingTreePath = null
    try {
      const data = await window.api?.workspace?.loadData(targetWs)
      if (data && workspace?.path === targetWs) {
        fileTree = data.fileTree || []
        fields = data.fields || []
        rawNodes = data.nodes || []
        roadmaps = data.roadmaps || {}
        if (data.settings?.aiDefaults) {
          const wsModel = data.settings.aiDefaults.model
          acp.selectedModel = wsModel && !String(wsModel).startsWith('acp:') ? wsModel : 'gemini-4-hydrogen'
          acp.selectedThinking = data.settings.aiDefaults.thinkingLevel || 'Medium'
          const wsMode = String(data.settings.aiDefaults.agentMode || '').toLowerCase()
          acp.selectedAgentMode = ['default', 'accept-edit', 'auto', 'plan'].includes(wsMode) ? wsMode : 'default'
        } else {
          acp.selectedAgentMode = 'default'
        }
        if (data.session) await restoreWorkspaceSession(data.session, targetWs)
        else {
          graph.resetForWorkspace()
          if (appSettings) applyWorkspaceDefaultPanels(targetWs)
          graph.resetCameraView()
        }
        graph.applyFieldFilterToSimulation()
      }
    } catch (err) {
      onNotify('Gagal memuat graf workspace', err?.message || 'Terjadi kesalahan pembacaan data.')
    } finally {
      if (workspace?.path === targetWs) {
        hydratedWorkspacePath = targetWs
        lastSavedSessionJson = JSON.stringify(buildWorkspaceSessionSnapshot())
      }
      isLoading = false
    }
  }

  async function refreshWorkspaceRoadmapsAndTree() {
    const targetWs = workspace?.path
    if (!targetWs) return
    invalidateEmbedAssetCache(targetWs)
    const reqSeq = ++refreshTreeSeq
    try {
      const [tree, data] = await Promise.all([
        window.api?.workspace?.readTree?.(targetWs),
        window.api?.workspace?.loadData?.(targetWs)
      ])
      if (reqSeq !== refreshTreeSeq || workspace?.path !== targetWs) return
      if (Array.isArray(tree)) fileTree = tree
      if (data) syncWorkspaceDataSnapshot(data)
    } catch {}
  }

  function syncWorkspaceDataSnapshot(data) {
    if (!data) return
    if (data.fileTree) fileTree = data.fileTree
    if (data.fields) fields = data.fields
    if (data.nodes) rawNodes = data.nodes
    if (data.roadmaps) roadmaps = data.roadmaps
    if (
      graph.singleSelectedField &&
      !fields.some((f) => String(f?.name || '').toLowerCase() === graph.singleSelectedField.toLowerCase())
    ) {
      graph.graphFilter = createDefaultGraphFilter()
    }
    graph.applyFieldFilterToSimulation()
  }

  function closeConflictingPanelsOnSide(side, keepPanel) {
    if (side === 'left') {
      if (keepPanel !== 'file-tree') isFileTreeOpen = false
      if (keepPanel !== 'threads' && threadButtonPosition === 'left') isThreadsPanelOpen = false
    } else if (side === 'right' && keepPanel !== 'threads' && threadButtonPosition === 'right') {
      isThreadsPanelOpen = false
    }
  }

  function handleToggleFileTree() {
    if (isFileTreeOpen) { isFileTreeOpen = false; return }
    closeConflictingPanelsOnSide('left', 'file-tree')
    isFileTreeOpen = true
  }

  function handleThreadsRailClick() {
    if (isThreadsPanelOpen) { isThreadsPanelOpen = false; return }
    threads.clearTransientMenus()
    closeConflictingPanelsOnSide(threadButtonPosition, 'threads')
    isThreadsPanelOpen = true
    threads.loadThreads()
  }

  function startInlineCreateNote(defaultField = null, targetDir = null) {
    if (!workspace?.path || isCreatingNote) return
    closeTreeContextMenu()
    renamingTreePath = null
    closeConflictingPanelsOnSide('left', 'file-tree')
    isFileTreeOpen = true
    pendingNewNote = {
      targetDirPath: targetDir?.path || workspace.path,
      targetDirRelativePath: targetDir?.relativePath || '',
      defaultField: defaultField ?? (tabs.activeMainPane === 'roadmap' ? tabs.activeRoadmapField : null) ?? (graph.singleSelectedField || null)
    }
  }

  async function handleConfirmInlineCreateNote(title) {
    if (!workspace?.path || !pendingNewNote || isCreatingNote) return false
    isCreatingNote = true
    try {
      return await performInlineCreateNote({
        workspacePath: workspace.path, pendingNewNote, title,
        flushActiveNote: () => noteEditorRef?.flushSave?.(),
        syncWorkspaceDataSnapshot,
        onCreatedNote: (res, cleanTitle) => {
          pendingNewNote = null
          if (res.note) {
            if (res.note.path) tabs.setRememberedNoteMode(res.note.path, { mainMode: 'editor', viewMode: 'visual' }, { updateLast: false })
            selectedTreePath = res.note.relativePath || null
            tabs.openNoteTabFromPayload({ ...res.note, title: res.note.title || cleanTitle })
          }
        },
        onNotify
      })
    } finally {
      isCreatingNote = false
    }
  }

  function toggleTreeFolder(relativePath, nextExpanded = null) {
    const norm = normalizeTreeFolderKey(relativePath)
    if (!norm) return
    const isOpen = expandedTreeFolders.includes(norm)
    const shouldOpen = typeof nextExpanded === 'boolean' ? nextExpanded : !isOpen
    if (shouldOpen !== isOpen) expandedTreeFolders = shouldOpen ? [...expandedTreeFolders, norm] : expandedTreeFolders.filter((p) => p !== norm)
  }

  function handleFileTreeOpen(item, { preview = false } = {}) {
    return performOpenFileTreeItem({
      item, preview, workspacePath: workspace?.path,
      onSelectRelativePath: (rp) => { selectedTreePath = rp },
      openNoteByFilePath: tabs.openNoteByFilePath, onNotify
    })
  }

  function syncMovedOrRenamedPaths(payload) {
    const mapped = remapStateAfterMoveOrRename({
      workspaceTabs: tabs.workspaceTabs, activeNotePath: tabs.activeNotePath,
      activePracticePath: tabs.activePracticePath, selectedTreePath, expandedTreeFolders,
      noteViewModes: tabs.noteViewModes, ...payload
    })
    selectedTreePath = mapped.nextSelectedTreePath
    tabs.workspaceTabs = mapped.nextTabs
    tabs.activeNotePath = mapped.nextActiveNotePath
    tabs.activePracticePath = mapped.nextActivePracticePath
    expandedTreeFolders = mapped.nextExpandedTreeFolders
    tabs.noteViewModes = mapped.nextNoteViewModes
  }

  function openTreeContextMenu(e, item = null) {
    e.preventDefault(); e.stopPropagation()
    if (item) selectedTreePath = item.relativePath || null
    treeContextMenu = computeTreeContextMenuState(e, item)
  }

  function handleStartTreeRename(item) {
    if (!item) return
    closeTreeContextMenu()
    selectedTreePath = item.relativePath || null
    renamingTreePath = item.relativePath || null
  }

  function handleTreeDropOnTarget(targetItem) {
    const src = draggedTreeItem; draggedTreeItem = null; dropTargetDirPath = null
    performTreeDrop({
      source: src, targetItem, workspacePath: workspace?.path, activeNotePath: tabs.activeNotePath,
      flushActiveNote: () => noteEditorRef?.flushSave?.(), syncMovedOrRenamedPaths, syncWorkspaceDataSnapshot, onNotify
    })
  }

  function closeTreeContextMenu() {
    if (treeContextMenu.visible) treeContextMenu = { visible: false, x: 0, y: 0, item: null }
  }

  async function confirmDeleteTreeEntry() {
    const item = pendingDeleteTreeItem
    if (!item || !workspace?.path || isDeletingTreeItem) return
    isDeletingTreeItem = true
    try {
      const ok = await performTreeDelete({
        item, workspacePath: workspace.path, tabs, selectedTreePath, expandedTreeFolders, codingWorkspaceRefs,
        onUpdateAfterDelete: ({ tabDelta, nextSelectedTreePath, nextExpandedFolders, delNorm, isDir }) => {
          if (tabDelta.changed) {
            tabs.workspaceTabs = tabDelta.remainingTabs
            if (tabDelta.activeNoteWasRemoved) {
              if (tabs.activeMainPane === 'note') tabs.activateFallbackTabAfterClose(0, tabDelta.remainingTabs)
              else tabs.activeNotePath = tabDelta.remainingTabs.find((t) => t.kind === 'note')?.path || null
            }
            if (tabDelta.activePracticeWasRemoved) {
              if (tabs.activeMainPane === 'practice-item') tabs.activateFallbackTabAfterClose(0, tabDelta.remainingTabs)
              else tabs.activePracticePath = tabDelta.remainingTabs.find((t) => t.kind === 'practice-item')?.path || null
            }
          }
          selectedTreePath = nextSelectedTreePath
          expandedTreeFolders = nextExpandedFolders
          tabs.removeRememberedNoteModesForPath(delNorm, { isDirectory: isDir })
        },
        syncWorkspaceDataSnapshot, onNotify
      })
      if (ok) pendingDeleteTreeItem = null
    } catch (err) {
      onNotify('Gagal menghapus', err?.message || 'Tidak dapat menghapus item.')
    } finally {
      isDeletingTreeItem = false
    }
  }

  async function openNewFolderModal(parentDirItem = null) {
    closeTreeContextMenu()
    newFolderModal = {
      open: true, parentDirPath: parentDirItem?.path || workspace?.path || '',
      parentLabel: parentDirItem?.relativePath || '/', name: '', error: '', isSubmitting: false
    }
    await tick()
    newFolderInputEl?.focus()
  }

  async function submitNewFolderModal(e) {
    e?.preventDefault()
    if (!workspace?.path || newFolderModal.isSubmitting) return
    const cleanName = newFolderModal.name.trim()
    if (!cleanName) {
      newFolderModal = { ...newFolderModal, error: 'Nama folder wajib diisi.' }
      newFolderInputEl?.focus()
      return
    }
    newFolderModal = { ...newFolderModal, isSubmitting: true, error: '' }
    try {
      const ok = await performCreateNewFolder({
        workspacePath: workspace.path, parentDirPath: newFolderModal.parentDirPath, cleanName,
        syncWorkspaceDataSnapshot,
        onFolderCreated: ({ relativePath, parentFolder }) => {
          if (relativePath) selectedTreePath = relativePath
          if (parentFolder) toggleTreeFolder(parentFolder, true)
        },
        onNotify
      })
      if (ok) newFolderModal = { open: false, parentDirPath: '', parentLabel: '', name: '', error: '', isSubmitting: false }
    } catch (err) {
      newFolderModal = { ...newFolderModal, isSubmitting: false, error: err?.message || 'Gagal membuat folder baru.' }
    }
  }

  async function handleActivityRailClick(actionId) {
    if (actionId === 'graph-view') { await tabs.flushAllEditors(); tabs.activeMainPane = 'graph' }
    else if (actionId === 'file-tree') handleToggleFileTree()
    else if (actionId === 'topic-menu') {
      await tabs.flushAllEditors()
      if (tabs.activeMainPane === 'field-menu') tabs.activeMainPane = 'graph'
      else { tabs.activeMainPane = 'field-menu'; refreshWorkspaceRoadmapsAndTree() }
    } else if (actionId === 'practice') await tabs.openPracticeTab()
  }

  function handleGlobalMouseMove(e) {
    if (activeResizer) {
      const resized = computeResizedSidebarWidth({
        activeResizer, clientX: e.clientX, viewportWidth, hasRightRailButtons,
        hasLeftDockedPanel, hasRightDockedPanel, sidebarBudgetInfo
      })
      if (resized?.target === 'fileTreeWidth') fileTreeWidth = resized.value
      else if (resized?.target === 'leftAiSidebarWidth') leftAiSidebarWidth = resized.value
      else if (resized?.target === 'rightAiSidebarWidth') rightAiSidebarWidth = resized.value
      return
    }
    graph.handlePointerMove(e)
  }

  function handleGlobalMouseUp(options = {}) {
    if (activeResizer) activeResizer = null
    graph.handlePointerUp(Boolean(options?.cancelled))
  }

  async function handleCreateTopicNote(payload) {
    if (!workspace?.path || !payload?.title || isCreatingNote) return
    isCreatingNote = true
    try {
      await performCreateTopicNote({
        workspacePath: workspace.path, payload,
        fallbackField: tabs.activeRoadmapField || (graph.singleSelectedField || null),
        syncWorkspaceDataSnapshot, openNoteTabFromPayload: tabs.openNoteTabFromPayload, onNotify
      })
    } finally {
      isCreatingNote = false
    }
  }

  function applyWorkspaceDefaultPanels(wsPath) {
    if (!wsPath || appliedDefaultsForWorkspace === wsPath) return
    appliedDefaultsForWorkspace = wsPath
    threads.isDraftingNewThread = false; isFileTreeOpen = false; isThreadsPanelOpen = false
    if (appSettings?.ai?.openThreadByDefault !== false) isThreadsPanelOpen = true
    if (appSettings?.ai?.openChatByDefault === true) tabs.openAiChatTab({ mode: 'last' })
    if (appSettings?.general?.defaultWorkspaceView === 'graph-with-tree' && !(isThreadsPanelOpen && threadButtonPosition === 'left')) isFileTreeOpen = true
  }

  onMount(() => {
    graph.mountResizeObserver()
    acp.refreshAvailableModels()
    unsubAcpAgents = window.api?.acp?.onAgentsUpdated?.(() => acp.refreshAvailableModels())
  })

  onDestroy(() => { flushSessionState({ sync: true }); graph.destroy(); unsubAcpAgents?.() })

  $effect(() => {
    const wsPath = workspace?.path || null
    if (wsPath && wsPath !== lastLoadedWorkspacePath) {
      lastLoadedWorkspacePath = wsPath
      appliedDefaultsForWorkspace = null; hydratedWorkspacePath = null
      pendingPracticeSessionState = null; lastPracticeSessionState = null; lastSavedSessionJson = ''
      invalidateEmbedAssetCache()
      expandedTreeFolders = []; codingWorkspaceRefs = {}
      graph.resetForWorkspace()
      tabs.resetForWorkspace()
      threads.resetForWorkspace()
      loadWorkspaceGraph()
      threads.loadThreads()
    }
  })

  $effect(() => {
    const wsPath = workspace?.path || null
    if (wsPath && hydratedWorkspacePath === wsPath && appSettings && appliedDefaultsForWorkspace !== wsPath) applyWorkspaceDefaultPanels(wsPath)
  })

  $effect(() => {
    const wsPath = workspace?.path || null
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    void tabs.activeMainPane; void tabs.activeNotePath; void tabs.activePracticePath
    void tabs.activeRoadmapField; void tabs.activeSkillId; void tabs.workspaceTabs
    void tabs.noteViewModes; void tabs.lastNoteViewMode; void threads.activeAiThreadId
    void isFileTreeOpen; void fileTreeWidth; void selectedTreePath; void expandedTreeFolders
    void isThreadsPanelOpen; void leftAiSidebarWidth; void rightAiSidebarWidth
    void graph.graphFilter; void graph.graphGroupBy; void graph.graphSettings
    void graph.scale; void graph.panX; void graph.panY
    untrack(() => scheduleSessionSave())
  })

  $effect(() => {
    if (isFileTreeOpen && isThreadsPanelOpen && threadButtonPosition === 'left') isFileTreeOpen = false
  })

  $effect(() => {
    if (appSettings?.ai) { acp.selectedExternalAgentId = appSettings.ai.acp?.activeAgentId || null; acp.refreshAvailableModels() }
  })
</script>

<svelte:window
  bind:innerWidth={viewportWidth}
  onbeforeunload={() => flushSessionState({ sync: true })}
  onmousemove={handleGlobalMouseMove}
  onmouseup={() => handleGlobalMouseUp({ cancelled: false })}
  onblur={() => handleGlobalMouseUp({ cancelled: true })}
  onkeydown={(e) =>
    handleWorkspaceKeydownEvent(e, {
      pendingNewNote, isCreatingNote, cancelInlineCreateNote: () => { if (!isCreatingNote) pendingNewNote = null },
      threadMenuOpenId: threads.threadMenuOpenId, setThreadMenuOpenId: (v) => { threads.threadMenuOpenId = v },
      renamingThreadId: threads.renamingThreadId, cancelRenameThread: threads.cancelRename,
      activeGraphPopover: graph.activeGraphPopover, setActiveGraphPopover: (v) => { graph.activeGraphPopover = v },
      treeContextMenuVisible: treeContextMenu.visible, closeTreeContextMenu,
      pendingDeleteTreeItem, isDeletingTreeItem, setPendingDeleteTreeItem: (v) => { pendingDeleteTreeItem = v },
      newFolderModal, setNewFolderModal: (v) => { newFolderModal = v },
      resolvedHotkeys, startInlineCreateNote, openNewFolderModal, handleToggleFileTree, handleActivityRailClick,
      activeMainPane: tabs.activeMainPane, closeAiChatTab: tabs.closeAiChatTab, openAiChatTab: tabs.openAiChatTab,
      handleThreadsRailClick,
      startFreshThreadFromSidebar: () => { threads.clearTransientMenus(); tabs.openAiChatTab({ mode: 'draft' }) },
      zoomIn: () => { graph.scale = Math.min(2.4, graph.scale * 1.15) },
      zoomOut: () => { graph.scale = Math.max(0.35, graph.scale * 0.85) },
      resetCameraView: graph.resetCameraView,
      activateTabByIndex: tabs.activateTabByIndex,
      closeActiveTab: tabs.closeActiveTab
    })}
  onclick={(e) => {
    if (graph.activeGraphPopover && !e.target?.closest?.('[data-graph-popover-root]')) graph.activeGraphPopover = null
    if (threads.threadMenuOpenId && !e.target?.closest?.('[data-thread-action-menu]')) threads.threadMenuOpenId = null
  }}
/>

{#snippet threadsSidebar()}
  <WorkspaceThreadsSidebar
    workspaceThreads={threads.workspaceThreads}
    filteredThreads={threads.filteredThreads}
    acpAgents={acp.acpAgents}
    isLoadingThreads={threads.isLoadingThreads}
    bind:threadSearchQuery={threads.threadSearchQuery}
    activeAiThreadId={threads.activeAiThreadId}
    isDraftingNewThread={threads.isDraftingNewThread}
    renamingThreadId={threads.renamingThreadId}
    bind:renamingThreadTitle={threads.renamingThreadTitle}
    bind:threadRenameInputEl={threads.threadRenameInputEl}
    bind:threadMenuOpenId={threads.threadMenuOpenId}
    bind:confirmDeleteThreadId={threads.confirmDeleteThreadId}
    onStartFreshThread={() => { threads.clearTransientMenus(); tabs.openAiChatTab({ mode: 'draft' }) }}
    onReloadThreads={threads.loadThreads}
    onClosePanel={() => (isThreadsPanelOpen = false)}
    onOpenThread={(id) => { threads.clearTransientMenus(); tabs.openAiChatTab({ mode: 'thread', threadId: id }) }}
    onStartRename={threads.startRename}
    onCommitRename={threads.commitRename}
    onCancelRename={threads.cancelRename}
    onDeleteThread={threads.deleteThread}
  />
{/snippet}

<div class="flex-1 w-full h-full flex overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] relative">
  <WorkspaceActivityRail
    side="left"
    activeMainPane={tabs.activeMainPane}
    {isFileTreeOpen}
    {isThreadsPanelOpen}
    {threadButtonPosition}
    {resolvedHotkeys}
    bind:hoveredRailId
    onActivityClick={handleActivityRailClick}
    onThreadsClick={handleThreadsRailClick}
    {onOpenSettings}
  />

  {#if leftActivePanel !== null}
    <section
      aria-label={leftActivePanel === 'threads' ? 'Sidebar Semua Thread' : 'Pohon File Workspace'}
      style="width: {sidebarBudgetInfo.left}px"
      class="shrink-0 border-r border-[var(--border-color)] h-full min-w-0 overflow-hidden {leftActivePanel === 'file-tree'
        ? 'bg-[var(--bg-secondary)] select-none'
        : 'bg-[var(--bg-primary)]'} flex flex-col z-20"
    >
      {#if leftActivePanel === 'file-tree'}
        <WorkspaceFileTreeSidebar
          workspacePath={workspace?.path || ''}
          {isLoading}
          {fileTree}
          {expandedTreeFolders}
          activeOpenPath={activeFileTreeOpenPath}
          {selectedTreePath}
          {renamingTreePath}
          {pendingNewNote}
          {isCreatingNote}
          {isCreatingNoteAtRoot}
          {rootFirstFileIdx}
          {draggedTreeItem}
          {dropTargetDirPath}
          {resolvedHotkeys}
          onStartCreateNote={startInlineCreateNote}
          onOpenNewFolderModal={openNewFolderModal}
          onRefresh={refreshWorkspaceRoadmapsAndTree}
          onClose={() => (isFileTreeOpen = false)}
          onCloseContextMenu={closeTreeContextMenu}
          onOpenContextMenu={openTreeContextMenu}
          onRootDragOver={(e) => {
            if (!draggedTreeItem || !workspace?.path) return
            e.preventDefault()
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
            dropTargetDirPath = isValidFileDrop(draggedTreeItem, workspace.path) ? workspace.path : null
          }}
          onRootDragLeave={(e) => {
            if (e.currentTarget && !e.currentTarget.contains(e.relatedTarget) && dropTargetDirPath === workspace?.path) {
              dropTargetDirPath = null
            }
          }}
          onRootDrop={(e) => { if (draggedTreeItem && workspace?.path) { e.preventDefault(); handleTreeDropOnTarget(null) } }}
          onToggleFolder={toggleTreeFolder}
          onSelectItem={(item) => { if (item) selectedTreePath = item.relativePath || null }}
          onOpenFile={handleFileTreeOpen}
          onStartRename={handleStartTreeRename}
          onCommitRename={(item, nextName) => {
            renamingTreePath = null
            performTreeRename({
              item, nextName, workspacePath: workspace?.path, activeNotePath: tabs.activeNotePath,
              flushActiveNote: () => noteEditorRef?.flushSave?.(), syncMovedOrRenamedPaths, syncWorkspaceDataSnapshot, onNotify
            })
          }}
          onCancelRename={() => (renamingTreePath = null)}
          onConfirmNewNote={handleConfirmInlineCreateNote}
          onCancelNewNote={() => { if (!isCreatingNote) pendingNewNote = null }}
          onDragStartItem={(_e, item) => { closeTreeContextMenu(); draggedTreeItem = item; dropTargetDirPath = null }}
          onDragEndItem={() => { draggedTreeItem = null; dropTargetDirPath = null }}
          onDragOverTarget={(_e, targetItem) => {
            if (!draggedTreeItem) return
            const candidateDir = resolveDropTargetDirectory(targetItem, workspace?.path)
            dropTargetDirPath = isValidFileDrop(draggedTreeItem, candidateDir) ? candidateDir : null
          }}
          onDragLeaveTarget={(_e, targetItem) => {
            if (dropTargetDirPath === resolveDropTargetDirectory(targetItem, workspace?.path)) dropTargetDirPath = null
          }}
          onDropOnTarget={(_e, targetItem) => handleTreeDropOnTarget(targetItem)}
        />
      {:else if leftActivePanel === 'threads'}
        {@render threadsSidebar()}
      {/if}
    </section>

    <button
      type="button"
      aria-label="Ubah lebar panel kiri"
      onmousedown={() => (activeResizer = leftActivePanel === 'file-tree' ? 'filetree' : 'leftai')}
      class="w-1 -mx-[2px] h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20 p-0 border-0"
    ></button>
  {/if}

  <div class="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--bg-primary)]">
    <WorkspaceTabBar
      workspaceTabs={tabs.workspaceTabs}
      activeMainPane={tabs.activeMainPane}
      activeNotePath={tabs.activeNotePath}
      activeRoadmapField={tabs.activeRoadmapField}
      activeSkillId={tabs.activeSkillId}
      activePracticePath={tabs.activePracticePath}
      activeAiTabTitle={threads.activeAiTabTitle}
      onActivateTab={tabs.activateTab}
      onPinNoteTab={tabs.pinNoteTab}
      onCloseNoteTab={tabs.closeNoteTab}
      onCloseRoadmapTab={tabs.closeRoadmapTab}
      onCloseSkillTab={tabs.closeSkillTab}
      onClosePracticeTab={(e) => tabs.closeSimpleTab('practice', e)}
      onClosePracticeItemTab={tabs.closePracticeItemTab}
      onCloseAcpRegistryTab={(e) => tabs.closeSimpleTab('acp-registry', e)}
      onCloseAiChatTab={tabs.closeAiChatTab}
    />

    <WorkspaceMainPane
      activeMainPane={tabs.activeMainPane}
      workspacePath={workspace?.path || ''}
      {appSettings}
      {resolvedHotkeys}
      {fields}
      {rawNodes}
      {roadmaps}
      {fileTree}
      lazyViews={lazyRegistry.views}
      lazyViewErrors={lazyRegistry.errors}
      onRetryLazyView={lazyRegistry.ensureLoaded}
      activeNoteTab={tabs.activeNoteTab}
      activeSkillTab={tabs.activeSkillTab}
      activeRoadmapField={tabs.activeRoadmapField}
      bind:pendingRoadmapFocusNode={tabs.pendingRoadmapFocusNode}
      bind:pendingNoteScroll={tabs.pendingNoteScroll}
      hasPracticeTab={tabs.hasPracticeTab}
      openPracticeItemTabs={tabs.openPracticeItemTabs}
      activePracticePath={tabs.activePracticePath}
      {practiceNavigatorPosition}
      {pendingPracticeSessionState}
      hasAiChatTab={tabs.hasAiChatTab}
      bind:isDraftingNewThread={threads.isDraftingNewThread}
      bind:activeAiThreadId={threads.activeAiThreadId}
      bind:selectedModel={acp.selectedModel}
      bind:selectedThinking={acp.selectedThinking}
      bind:selectedAgentMode={acp.selectedAgentMode}
      bind:selectedExternalAgentId={acp.selectedExternalAgentId}
      availableModels={acp.availableModels}
      acpAgents={acp.acpAgents}
      activeExternalModelState={acp.activeExternalModelState}
      activeExternalModelValue={acp.activeExternalModelValue}
      activeExternalThinkingValue={acp.activeExternalThinkingValue}
      bind:noteEditorRef
      bind:fieldRoadmapRef
      bind:practiceHubRef
      bind:aiChatRef
      bind:codingWorkspaceRefs
      getRememberedNoteMode={tabs.getRememberedNoteMode}
      onNoteSaved={tabs.handleNoteSaved}
      onNoteModeChange={(p, m) => tabs.setRememberedNoteMode(p, m, { updateLast: true })}
      onNoteDirtyChange={tabs.setNoteDirty}
      onNoteDraftChange={tabs.setNoteDraft}
      onNoteDeleted={tabs.handleNoteDeleted}
      onOpenNoteFile={tabs.openNoteByFilePath}
      onOpenOrCreateNoteByTitle={tabs.openOrCreateNoteByTitle}
      onSkillModeChange={(p, m) => tabs.setRememberedNoteMode(p, m, { updateLast: false })}
      onSkillSaved={tabs.handleSkillSaved}
      onSkillDirtyChange={tabs.setSkillDirty}
      onSkillDraftChange={tabs.setSkillDraft}
      onSkillDeleted={tabs.handleSkillDeleted}
      onSelectRoadmapField={(fieldName) => { if (fieldName) tabs.openFieldRoadmapPage(fieldName); else tabs.activeMainPane = 'field-menu' }}
      onCreateEmptyField={(payload) => performCreateEmptyField({ ...payload, workspacePath: workspace?.path, syncWorkspaceDataSnapshot, onNotify })}
      onRenameField={(oldName, newName) => performRenameField({ workspacePath: workspace?.path, oldFieldName: oldName, newFieldName: newName, tabs, graph, aiChatRef, syncWorkspaceDataSnapshot, onNotify })}
      onDeleteField={(fieldName) => performDeleteField({ workspacePath: workspace?.path, fieldName, tabs, graph, aiChatRef, syncWorkspaceDataSnapshot, onNotify })}
      onCreateTopicNote={handleCreateTopicNote}
      onRoadmapUpdated={(fieldName, updatedRoadmap) => {
        if (!fieldName || !updatedRoadmap) return
        roadmaps = { ...roadmaps, [fieldName]: updatedRoadmap }
        graph.applyFieldFilterToSimulation()
      }}
      onFileTreeUpdated={(nextTree) => { fileTree = nextTree }}
      onOpenPracticeFromRoadmap={tabs.openPracticeFromRoadmap}
      onPracticeSessionStateChange={(st) => { lastPracticeSessionState = st; scheduleSessionSave() }}
      onOpenPracticeTab={tabs.openPracticeTab}
      onOpenPracticeItemTab={tabs.openPracticeItemTab}
      onPracticeItemUpdated={tabs.handlePracticeItemUpdated}
      onPracticeItemDeleted={(deletedPath) => tabs.closePracticeItemTab(deletedPath)}
      onRefreshWorkspace={refreshWorkspaceRoadmapsAndTree}
      onPracticeNotify={(p, m) => onNotify(typeof p === 'object' && p ? (p.title || (p.type === 'error' ? 'Latihan' : 'Info Latihan')) : p, typeof p === 'object' && p ? (p.message || '') : m)}
      onAiDefaultsChanged={(m = acp.selectedModel, t = acp.selectedThinking, mode = acp.selectedAgentMode) => {
        if (workspace?.path) window.api?.workspace?.saveAiDefaults?.({ workspacePath: workspace.path, model: m, thinkingLevel: t, agentMode: mode })?.catch?.(() => {})
      }}
      onFetchExternalAgentModels={(agentId, force = false) => acp.fetchModels(agentId, { forceRefresh: force })}
      onSelectExternalModel={acp.selectModel}
      onSelectExternalThinking={acp.selectThinking}
      onRefreshModels={acp.refreshAvailableModels}
      onCloseAiChatTab={tabs.closeAiChatTab}
      onOpenAcpRegistry={tabs.openAcpRegistryTab}
      onAiWorkspaceDataUpdated={({ workspaceData, notifyTitle, notifySubtitle } = {}) => {
        if (workspaceData) syncWorkspaceDataSnapshot(workspaceData)
        if (notifyTitle) onNotify(notifyTitle, notifySubtitle || '')
      }}
      onOpenPracticeFile={tabs.openPracticeItemTab}
      onThreadsUpdated={threads.loadThreads}
      {onOpenSettings}
      {onNotify}
    >
      {#snippet graphCanvas()}
        <UnderstandingGraphCanvas
          bind:canvasContainer={graph.canvasContainer}
          isVisible={tabs.activeMainPane === 'graph'}
          {isLoading}
          isPanning={graph.isPanning}
          panX={graph.panX}
          panY={graph.panY}
          bind:scale={graph.scale}
          simNodes={graph.simNodes}
          simLinks={graph.simLinks}
          simTickVersion={graph.simTickVersion}
          nodeGroups={graph.nodeGroups}
          groupColorByKey={graph.groupColorByKey}
          {fields}
          {understandingNodes}
          {understandingSummary}
          hoverContext={graph.hoverContext}
          bind:hoveredNodeId={graph.hoveredNodeId}
          hoveredNode={graph.hoveredNode}
          draggedNodeId={graph.draggedNodeId}
          labelBaseOpacity={graph.labelBaseOpacity}
          graphFilter={graph.graphFilter}
          graphGroupBy={graph.graphGroupBy}
          graphSettings={graph.graphSettings}
          bind:activeGraphPopover={graph.activeGraphPopover}
          activeFilterCount={graph.activeFilterCount}
          singleSelectedField={graph.singleSelectedField}
          activeGroupLabel={graph.activeGroupLabel}
          filterableProperties={graph.filterableProperties}
          groupableProperties={graph.groupableProperties}
          {getFieldColor}
          onCanvasWheel={graph.handleCanvasWheel}
          onCanvasMouseDown={graph.handleCanvasMouseDown}
          onNodeMouseDown={graph.handleNodeMouseDown}
          onOpenFieldRoadmap={tabs.openFieldRoadmapPage}
          onTogglePopover={(name) => { graph.activeGraphPopover = graph.activeGraphPopover === name ? null : name }}
          onFilterChange={graph.onFilterChange}
          onGroupByChange={graph.onGroupByChange}
          onSettingsChange={graph.onSettingsChange}
          onRestartAnimation={graph.restartAnimation}
          onResetCamera={graph.resetCameraView}
        />
      {/snippet}
    </WorkspaceMainPane>
  </div>

  {#if rightActivePanel !== null}
    <button
      type="button"
      aria-label="Ubah lebar panel kanan"
      onmousedown={() => (activeResizer = 'rightai')}
      class="w-1 -mx-[2px] h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20 p-0 border-0"
    ></button>

    <section
      aria-label="Sidebar Semua Thread"
      style="width: {sidebarBudgetInfo.right}px"
      class="shrink-0 border-l border-[var(--border-color)] h-full min-w-0 overflow-hidden flex flex-col z-20 bg-[var(--bg-primary)]"
    >
      {#if rightActivePanel === 'threads'}
        {@render threadsSidebar()}
      {/if}
    </section>
  {/if}

  {#if hasRightRailButtons}
    <WorkspaceActivityRail
      side="right"
      {isThreadsPanelOpen}
      {threadButtonPosition}
      bind:hoveredRailId
      onThreadsClick={handleThreadsRailClick}
    />
  {/if}

  <FileTreeContextMenu
    {treeContextMenu}
    {fields}
    onClose={closeTreeContextMenu}
    onOpenFile={handleFileTreeOpen}
    onStartRename={handleStartTreeRename}
    onDuplicateFile={(item) => {
      closeTreeContextMenu()
      performTreeDuplicate({
        item, workspacePath: workspace?.path, syncWorkspaceDataSnapshot,
        onSelectRelativePath: (rp) => { selectedTreePath = rp }, onNotify
      })
    }}
    onCopyRelativePath={(item) => { closeTreeContextMenu(); performCopyTreeRelativePath(item, onNotify) }}
    onRevealInExplorer={(item) => { closeTreeContextMenu(); performRevealTreeInExplorer(item, workspace?.path, onNotify) }}
    onRequestDelete={(item) => { closeTreeContextMenu(); if (item) pendingDeleteTreeItem = item }}
    onStartCreateNote={startInlineCreateNote}
    onOpenNewFolderModal={openNewFolderModal}
    onReloadWorkspace={loadWorkspaceGraph}
  />

  <WorkspaceTreeModals
    bind:pendingDeleteTreeItem
    {isDeletingTreeItem}
    bind:newFolderModal
    bind:newFolderInputEl
    onConfirmDelete={confirmDeleteTreeEntry}
    onSubmitNewFolder={submitNewFolderModal}
  />
</div>

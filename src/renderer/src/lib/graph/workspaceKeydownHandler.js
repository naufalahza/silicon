import { shouldTriggerHotkeyOnEvent, resolveEventPrimaryKey } from '../hotkeys.js'
import {
  RAIL_WIDTH,
  FILE_TREE_MIN_WIDTH,
  FILE_TREE_MAX_WIDTH,
  AI_SIDEBAR_MIN_WIDTH,
  AI_SIDEBAR_MAX_WIDTH
} from './workspaceLayoutHelpers.js'

export function handleWorkspaceKeydownEvent(e, ctx) {
  const {
    pendingNewNote,
    isCreatingNote,
    cancelInlineCreateNote,
    threadMenuOpenId,
    setThreadMenuOpenId,
    renamingThreadId,
    cancelRenameThread,
    activeGraphPopover,
    setActiveGraphPopover,
    treeContextMenuVisible,
    closeTreeContextMenu,
    pendingDeleteTreeItem,
    isDeletingTreeItem,
    setPendingDeleteTreeItem,
    newFolderModal,
    setNewFolderModal,
    resolvedHotkeys,
    startInlineCreateNote,
    openNewFolderModal,
    handleToggleFileTree,
    handleActivityRailClick,
    activeMainPane,
    closeAiChatTab,
    openAiChatTab,
    handleThreadsRailClick,
    startFreshThreadFromSidebar,
    zoomIn,
    zoomOut,
    resetCameraView,
    activateTabByIndex,
    closeActiveTab
  } = ctx

  if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
    if (pendingNewNote && !isCreatingNote) {
      e.preventDefault()
      cancelInlineCreateNote()
      return
    }
  }
  if (e.key === 'Escape') {
    if (threadMenuOpenId) { setThreadMenuOpenId(null); return }
    if (renamingThreadId) { cancelRenameThread(); return }
    if (activeGraphPopover) { setActiveGraphPopover(null); return }
    if (treeContextMenuVisible) { closeTreeContextMenu(); return }
    if (pendingDeleteTreeItem && !isDeletingTreeItem) { setPendingDeleteTreeItem(null); return }
    if (newFolderModal.open && !newFolderModal.isSubmitting) {
      setNewFolderModal({ ...newFolderModal, open: false })
      return
    }
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-note'])) {
    e.preventDefault(); startInlineCreateNote(); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-folder'])) {
    e.preventDefault(); openNewFolderModal(null); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-file-tree'])) {
    e.preventDefault(); handleToggleFileTree(); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-graph-view'])) {
    e.preventDefault(); handleActivityRailClick('graph-view'); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-library'])) {
    e.preventDefault(); handleActivityRailClick('topic-menu'); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-practice'])) {
    e.preventDefault(); handleActivityRailClick('practice'); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-ai-chat'])) {
    e.preventDefault()
    if (activeMainPane === 'ai-chat') closeAiChatTab()
    else openAiChatTab({ mode: 'last' })
    return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-threads'])) {
    e.preventDefault(); handleThreadsRailClick(); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-ai-thread'])) {
    e.preventDefault(); startFreshThreadFromSidebar(); return
  }
  if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['close-tab'])) {
    e.preventDefault()
    if (!e.repeat) closeActiveTab?.()
    return
  }
  if (activeMainPane === 'graph') {
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-zoom-in'])) {
      e.preventDefault(); zoomIn(); return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-zoom-out'])) {
      e.preventDefault(); zoomOut(); return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-reset-view'])) {
      e.preventDefault(); resetCameraView(); return
    }
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    const primaryKey = resolveEventPrimaryKey(e)
    if (/^[1-9]$/.test(primaryKey)) {
      e.preventDefault()
      if (!e.repeat) activateTabByIndex?.(Number(primaryKey) - 1)
      return
    }
  }
}

export function computeResizedSidebarWidth({
  activeResizer,
  clientX,
  viewportWidth,
  hasRightRailButtons,
  hasLeftDockedPanel,
  hasRightDockedPanel,
  sidebarBudgetInfo
}) {
  if (activeResizer === 'filetree') {
    const rightReserved = hasRightDockedPanel ? sidebarBudgetInfo.right : 0
    const maxWidth = Math.min(
      FILE_TREE_MAX_WIDTH,
      Math.max(FILE_TREE_MIN_WIDTH, sidebarBudgetInfo.totalBudget - rightReserved)
    )
    return { target: 'fileTreeWidth', value: Math.min(maxWidth, Math.max(FILE_TREE_MIN_WIDTH, clientX - RAIL_WIDTH)) }
  }
  if (activeResizer === 'leftai') {
    const rightReserved = hasRightDockedPanel ? sidebarBudgetInfo.right : 0
    const maxWidth = Math.min(
      AI_SIDEBAR_MAX_WIDTH,
      Math.max(AI_SIDEBAR_MIN_WIDTH, sidebarBudgetInfo.totalBudget - rightReserved)
    )
    return { target: 'leftAiSidebarWidth', value: Math.min(maxWidth, Math.max(AI_SIDEBAR_MIN_WIDTH, clientX - RAIL_WIDTH)) }
  }
  if (activeResizer === 'rightai') {
    const rightRailOffset = hasRightRailButtons ? RAIL_WIDTH : 0
    const leftReserved = hasLeftDockedPanel ? sidebarBudgetInfo.left : 0
    const maxWidth = Math.min(
      AI_SIDEBAR_MAX_WIDTH,
      Math.max(AI_SIDEBAR_MIN_WIDTH, sidebarBudgetInfo.totalBudget - leftReserved)
    )
    return {
      target: 'rightAiSidebarWidth',
      value: Math.min(maxWidth, Math.max(AI_SIDEBAR_MIN_WIDTH, viewportWidth - clientX - rightRailOffset))
    }
  }
  return null
}

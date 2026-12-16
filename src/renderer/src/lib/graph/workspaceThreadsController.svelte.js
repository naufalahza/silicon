import { tick } from 'svelte'

export function createWorkspaceThreadsController({ getWorkspacePath, getAiChatRef }) {
  let workspaceThreads = $state([])
  let isLoadingThreads = $state(false)
  let threadSearchQuery = $state('')
  let activeAiThreadId = $state(null)
  let isDraftingNewThread = $state(false)
  let confirmDeleteThreadId = $state(null)
  let threadMenuOpenId = $state(null)
  let renamingThreadId = $state(null)
  let renamingThreadTitle = $state('')
  let threadRenameInputEl = $state(null)
  let loadThreadsSeq = 0

  let filteredThreads = $derived.by(() => {
    const q = threadSearchQuery.trim().toLowerCase()
    if (!q) return workspaceThreads
    return workspaceThreads.filter((t) =>
      [t.title, t.topicName, t.lastMessagePreview].filter(Boolean).join(' ').toLowerCase().includes(q)
    )
  })

  let activeAiTabTitle = $derived.by(() => {
    if (isDraftingNewThread) return 'Thread Baru'
    const matched = activeAiThreadId ? workspaceThreads.find((t) => t.id === activeAiThreadId) : null
    return matched?.title || 'Chat AI'
  })

  function clearTransientMenus() {
    confirmDeleteThreadId = null
    threadMenuOpenId = null
    renamingThreadId = null
    renamingThreadTitle = ''
  }

  function resetForWorkspace() {
    activeAiThreadId = null
    isDraftingNewThread = false
    threadSearchQuery = ''
    clearTransientMenus()
  }

  async function loadThreads() {
    const targetWs = getWorkspacePath()
    const reqSeq = ++loadThreadsSeq
    if (!targetWs) {
      workspaceThreads = []
      isLoadingThreads = false
      return
    }
    isLoadingThreads = true
    try {
      const list = await window.api?.ai?.listThreads?.(targetWs)
      if (reqSeq !== loadThreadsSeq || getWorkspacePath() !== targetWs) return
      workspaceThreads = Array.isArray(list) ? list : []
    } catch {
      if (reqSeq !== loadThreadsSeq || getWorkspacePath() !== targetWs) return
      workspaceThreads = []
    } finally {
      if (reqSeq === loadThreadsSeq && getWorkspacePath() === targetWs) isLoadingThreads = false
    }
  }

  async function ensureLastOpenedLoaded() {
    const wsPath = getWorkspacePath()
    if (workspaceThreads.length === 0 && wsPath) await loadThreads()
    const targetThreadId =
      activeAiThreadId && workspaceThreads.some((t) => t.id === activeAiThreadId)
        ? activeAiThreadId
        : workspaceThreads[0]?.id || null
    if (targetThreadId) {
      activeAiThreadId = targetThreadId
      await tick()
      const aiChatRef = getAiChatRef()
      if (aiChatRef?.getActiveThreadId?.() !== targetThreadId) {
        await aiChatRef?.openThreadById?.(targetThreadId)
      }
    }
    return targetThreadId
  }

  async function startRename(thread) {
    if (!thread?.id) return
    threadMenuOpenId = null
    confirmDeleteThreadId = null
    renamingThreadId = thread.id
    renamingThreadTitle = thread.title || ''
    await tick()
    threadRenameInputEl?.focus?.()
    threadRenameInputEl?.select?.()
  }

  function cancelRename() {
    renamingThreadId = null
    renamingThreadTitle = ''
  }

  async function commitRename(threadId) {
    const wsPath = getWorkspacePath()
    const cleanTitle = renamingThreadTitle.replace(/\s+/g, ' ').trim()
    if (!wsPath || !threadId || !cleanTitle) {
      cancelRename()
      return
    }
    try {
      const res = await window.api?.ai?.renameThread?.({
        workspacePath: wsPath,
        threadId,
        title: cleanTitle
      })
      if (res?.ok) {
        const finalTitle = res.title || cleanTitle
        workspaceThreads = workspaceThreads.map((t) => (t.id === threadId ? { ...t, title: finalTitle } : t))
        getAiChatRef()?.syncThreadTitle?.(threadId, finalTitle)
      }
    } catch {} finally {
      cancelRename()
    }
  }

  async function deleteThread(threadId) {
    const wsPath = getWorkspacePath()
    if (!wsPath || !threadId) return
    try {
      await window.api?.ai?.deleteThread?.({ workspacePath: wsPath, threadId })
      workspaceThreads = workspaceThreads.filter((t) => t.id !== threadId)
      if (renamingThreadId === threadId) cancelRename()
      if (activeAiThreadId === threadId) {
        const nextThreadId = workspaceThreads[0]?.id || null
        activeAiThreadId = nextThreadId
        const aiChatRef = getAiChatRef()
        if (nextThreadId) await aiChatRef?.openThreadById?.(nextThreadId)
        else aiChatRef?.clearActiveThread?.()
      }
    } catch {} finally {
      confirmDeleteThreadId = null
      threadMenuOpenId = null
    }
  }

  return {
    get workspaceThreads() { return workspaceThreads },
    get isLoadingThreads() { return isLoadingThreads },
    get threadSearchQuery() { return threadSearchQuery },
    set threadSearchQuery(v) { threadSearchQuery = v },
    get activeAiThreadId() { return activeAiThreadId },
    set activeAiThreadId(v) { activeAiThreadId = v },
    get isDraftingNewThread() { return isDraftingNewThread },
    set isDraftingNewThread(v) { isDraftingNewThread = v },
    get confirmDeleteThreadId() { return confirmDeleteThreadId },
    set confirmDeleteThreadId(v) { confirmDeleteThreadId = v },
    get threadMenuOpenId() { return threadMenuOpenId },
    set threadMenuOpenId(v) { threadMenuOpenId = v },
    get renamingThreadId() { return renamingThreadId },
    get renamingThreadTitle() { return renamingThreadTitle },
    set renamingThreadTitle(v) { renamingThreadTitle = v },
    get threadRenameInputEl() { return threadRenameInputEl },
    set threadRenameInputEl(v) { threadRenameInputEl = v },
    get filteredThreads() { return filteredThreads },
    get activeAiTabTitle() { return activeAiTabTitle },
    clearTransientMenus,
    resetForWorkspace,
    loadThreads,
    ensureLastOpenedLoaded,
    startRename,
    cancelRename,
    commitRename,
    deleteThread
  }
}

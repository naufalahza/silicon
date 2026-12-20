import { tick } from 'svelte'
import { invalidateEmbedAssetCache } from '../markdown/embedRenderer.js'
import { normalizeSlashes } from './workspaceLayoutHelpers.js'
import {
  findNoteModeEntry,
  getRememberedNoteModeFromMap,
  setRememberedNoteModeInMap,
  removeRememberedNoteModesInMap
} from './workspaceSessionHelpers.js'
import {
  upsertNoteTabInList,
  resolveFallbackTabSelection,
  upsertSkillTabInList,
  upsertPracticeItemTabInList
} from './workspaceTabHelpers.js'

export function createWorkspaceTabController({
  getWorkspacePath,
  getRefs,
  getThreads,
  refreshWorkspaceRoadmapsAndTree,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  let activeMainPane = $state('graph')
  let workspaceTabs = $state([])
  let activeNotePath = $state(null)
  let activePracticePath = $state(null)
  let activeSkillId = $state(null)
  let activeRoadmapField = $state(null)
  let pendingRoadmapFocusNode = $state(null)
  let pendingNoteScroll = $state({ path: '', fragment: '', seq: 0 })
  let noteViewModes = $state({})
  let lastNoteViewMode = $state(null)

  let roadmapFocusSeq = 0
  let latestRequestedNotePath = null
  const pendingNoteOpenPreview = new Map()
  const inFlightNoteReads = new Set()

  let openNoteTabs = $derived(workspaceTabs.filter((t) => t.kind === 'note'))
  let openPracticeItemTabs = $derived(workspaceTabs.filter((t) => t.kind === 'practice-item'))
  let hasPracticeTab = $derived(workspaceTabs.some((t) => t.kind === 'practice'))
  let hasAiChatTab = $derived(workspaceTabs.some((t) => t.kind === 'ai-chat'))
  let activeNoteTab = $derived(openNoteTabs.find((t) => t.path === activeNotePath) || null)
  let activeSkillTab = $derived(
    workspaceTabs.find((t) => t.kind === 'skill' && t.skillId === activeSkillId) || null
  )

  async function flushActiveCodingPracticeSave() {
    if (activeMainPane === 'practice-item' && activePracticePath) {
      try { await getRefs().codingWorkspaceRefs[activePracticePath]?.flushSave?.() } catch {}
    }
  }

  async function flushAllEditors() {
    const refs = getRefs()
    await refs.noteEditorRef?.flushSave?.()
    await refs.fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
  }

  function resetForWorkspace() {
    noteViewModes = {}
    lastNoteViewMode = null
    pendingRoadmapFocusNode = null
    workspaceTabs = []
    activeNotePath = null
    activePracticePath = null
    activeRoadmapField = null
    activeSkillId = null
    activeMainPane = 'graph'
    inFlightNoteReads.clear()
    pendingNoteOpenPreview.clear()
    latestRequestedNotePath = null
  }

  function getRememberedNoteMode(filePath, opts) {
    return getRememberedNoteModeFromMap(noteViewModes, lastNoteViewMode, filePath, opts)
  }

  function setRememberedNoteMode(filePath, mode, { updateLast = true } = {}) {
    const { nextMap, clean } = setRememberedNoteModeInMap(noteViewModes, filePath, mode)
    if (!clean) return
    noteViewModes = nextMap
    if (updateLast) lastNoteViewMode = clean
  }

  function removeRememberedNoteModesForPath(targetPath, opts) {
    const { nextMap, changed } = removeRememberedNoteModesInMap(noteViewModes, targetPath, opts)
    if (changed) noteViewModes = nextMap
  }

  function activateFallbackTabAfterClose(closedIdx, nextTabs) {
    const next = resolveFallbackTabSelection(closedIdx, nextTabs)
    if (next.clearAll) {
      activeNotePath = null
      activePracticePath = null
      activeSkillId = null
      activeRoadmapField = null
    } else {
      if ('activeNotePath' in next) activeNotePath = next.activeNotePath
      if ('activePracticePath' in next) activePracticePath = next.activePracticePath
      if ('activeSkillId' in next) activeSkillId = next.activeSkillId
      if ('activeRoadmapField' in next) activeRoadmapField = next.activeRoadmapField
    }
    activeMainPane = next.activeMainPane
  }

  async function activateTab(tab) {
    if (!tab) return
    const refs = getRefs()
    if (
      (activeMainPane === 'note' || activeMainPane === 'skill') &&
      !(tab.kind === activeMainPane && ((tab.kind === 'note' && tab.path === activeNotePath) || (tab.kind === 'skill' && tab.skillId === activeSkillId)))
    ) {
      await refs.noteEditorRef?.flushSave?.()
    }
    if (activeMainPane === 'roadmap' && (tab.kind !== 'roadmap' || tab.fieldName !== activeRoadmapField)) {
      await refs.fieldRoadmapRef?.flushPendingPersist?.()
    }
    if (activeMainPane === 'practice-item' && (tab.kind !== 'practice-item' || tab.path !== activePracticePath)) {
      await flushActiveCodingPracticeSave()
    }
    if (tab.kind === 'note') activeNotePath = tab.path
    else if (tab.kind === 'skill') activeSkillId = tab.skillId
    else if (tab.kind === 'roadmap') activeRoadmapField = tab.fieldName
    else if (tab.kind === 'practice-item') activePracticePath = tab.path
    activeMainPane = tab.kind
  }

  async function activateTabByIndex(index) {
    if (!Number.isInteger(index) || index < 0 || index >= workspaceTabs.length) return
    await activateTab(workspaceTabs[index])
  }

  async function closeActiveTab() {
    if (activeMainPane === 'note' && activeNotePath) {
      await closeNoteTab(activeNotePath)
    } else if (activeMainPane === 'roadmap' && activeRoadmapField) {
      closeRoadmapTab(activeRoadmapField)
    } else if (activeMainPane === 'skill' && activeSkillId) {
      await closeSkillTab(activeSkillId)
    } else if (activeMainPane === 'practice-item' && activePracticePath) {
      await closePracticeItemTab(activePracticePath)
    } else if (activeMainPane === 'ai-chat') {
      closeAiChatTab()
    } else if (activeMainPane === 'practice' || activeMainPane === 'acp-registry') {
      closeSimpleTab(activeMainPane)
    }
  }

  function openNoteTabFromPayload(noteObj, { preview = false } = {}) {
    if (!noteObj?.path) return
    workspaceTabs = upsertNoteTabInList(workspaceTabs, noteObj, { preview })
    activeNotePath = noteObj.path
    activeMainPane = 'note'
  }

  function pinNoteTab(tabPath) {
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === tabPath)
    if (idx === -1 || !workspaceTabs[idx].isPreview) return
    const nextTabs = [...workspaceTabs]
    nextTabs[idx] = { ...workspaceTabs[idx], isPreview: false }
    workspaceTabs = nextTabs
  }

  function queueNoteScrollFragment(filePath, fragment = '') {
    const cleanFrag = String(fragment || '').trim().replace(/^#/, '')
    if (!filePath || !cleanFrag) return
    pendingNoteScroll = { path: filePath, fragment: cleanFrag, seq: pendingNoteScroll.seq + 1 }
  }

  async function openNoteByFilePath(filePath, { preview = false, fragment = '' } = {}) {
    const wsPath = getWorkspacePath()
    if (!filePath || !wsPath) return
    const targetNorm = normalizeSlashes(filePath).toLowerCase()
    latestRequestedNotePath = targetNorm
    const existingIdx = workspaceTabs.findIndex(
      (t) => t.kind === 'note' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (existingIdx !== -1) {
      pendingNoteOpenPreview.delete(targetNorm)
      const existing = workspaceTabs[existingIdx]
      if (!preview && existing.isPreview) pinNoteTab(existing.path)
      if (activeNotePath !== existing.path || activeMainPane !== 'note') await flushAllEditors()
      if (latestRequestedNotePath === targetNorm) {
        activeNotePath = existing.path
        activeMainPane = 'note'
        if (fragment) queueNoteScrollFragment(existing.path, fragment)
      }
      return
    }
    const prevWanted = pendingNoteOpenPreview.get(targetNorm)
    pendingNoteOpenPreview.set(targetNorm, prevWanted === false ? false : Boolean(preview))
    if (inFlightNoteReads.has(targetNorm)) return
    inFlightNoteReads.add(targetNorm)
    try {
      await flushAllEditors()
      const readRes = await window.api?.workspace?.readNote({ workspacePath: wsPath, filePath })
      const finalPreview = pendingNoteOpenPreview.get(targetNorm) ?? Boolean(preview)
      if (readRes?.path && latestRequestedNotePath === targetNorm) {
        openNoteTabFromPayload(readRes, { preview: finalPreview })
        if (fragment) queueNoteScrollFragment(readRes.path, fragment)
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'File catatan tidak dapat dibaca.')
    } finally {
      inFlightNoteReads.delete(targetNorm)
      pendingNoteOpenPreview.delete(targetNorm)
    }
  }

  async function openOrCreateNoteByTitle({ title, field = null, subtopic = null, currentFilePath = null } = {}) {
    const wsPath = getWorkspacePath()
    if (!wsPath || !title) return
    await getRefs().noteEditorRef?.flushSave?.()
    try {
      const res = await window.api?.workspace?.openOrCreateNote({
        workspacePath: wsPath, title, field: field || null, currentFilePath: currentFilePath || null,
        summary: subtopic ? `Catatan materi untuk subtopik **${subtopic}**${field ? ` pada bidang *${field}*` : ''}.` : ''
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.note) {
          if (res.created && res.note.path) {
            setRememberedNoteMode(res.note.path, { mainMode: 'editor', viewMode: 'visual' }, { updateLast: false })
          }
          openNoteTabFromPayload({ ...res.note, title: res.note.title || title })
          if (res.note.fragment) queueNoteScrollFragment(res.note.path, res.note.fragment)
        }
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'Tidak dapat membuka atau membuat catatan.')
    }
  }

  async function openFieldRoadmapPage(fieldName = null, { focusNodeId = null } = {}) {
    await flushAllEditors()
    const cleanField = String(fieldName || '').trim()
    if (!cleanField) {
      pendingRoadmapFocusNode = null
      activeRoadmapField = null
      activeMainPane = 'field-menu'
      refreshWorkspaceRoadmapsAndTree()
      return
    }
    const existingTab = workspaceTabs.find(
      (t) => t.kind === 'roadmap' && t.fieldName.toLowerCase() === cleanField.toLowerCase()
    )
    const resolvedFieldName = existingTab?.fieldName || cleanField
    if (!existingTab) {
      workspaceTabs = [...workspaceTabs, { id: `roadmap:${resolvedFieldName}`, kind: 'roadmap', fieldName: resolvedFieldName }]
    }
    pendingRoadmapFocusNode = focusNodeId
      ? { fieldName: resolvedFieldName, nodeId: String(focusNodeId), token: ++roadmapFocusSeq }
      : null
    activeRoadmapField = resolvedFieldName
    activeMainPane = 'roadmap'
  }

  async function openSkillTab({ workspacePath: targetWsPath = '', skillId = '' } = {}) {
    const wsPath = getWorkspacePath()
    if (!wsPath || !skillId) return
    if (targetWsPath && targetWsPath.toLowerCase() !== wsPath.toLowerCase()) return
    await flushAllEditors()
    try {
      const res = await window.api?.settings?.readSkillFile({ workspacePath: wsPath, skillId })
      if (!res?.skill) return
      workspaceTabs = upsertSkillTabInList(workspaceTabs, res.skill, res.content)
      activeSkillId = res.skill.id
      activeMainPane = 'skill'
    } catch (err) {
      onNotify('Gagal membuka skill', err?.message || 'Definisi skill tidak dapat dimuat.')
    }
  }

  async function closeSkillTab(skillId, e) {
    e?.stopPropagation()
    const isCurrent = activeMainPane === 'skill' && skillId === activeSkillId
    if (isCurrent) await getRefs().noteEditorRef?.flushSave?.()
    const idx = workspaceTabs.findIndex((t) => t.kind === 'skill' && t.skillId === skillId)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'skill' && t.skillId === skillId))
    workspaceTabs = nextTabs
    if (activeSkillId === skillId) activeSkillId = nextTabs.find((t) => t.kind === 'skill')?.skillId || null
    if (isCurrent) activateFallbackTabAfterClose(idx, nextTabs)
  }

  function handleSkillSaved({ previousPath, note }) {
    if (!note) return
    const nextSkillId = note.skillId || note.skillData?.id
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'skill' && (t.path === previousPath || t.path === note.path || t.skillId === nextSkillId)
        ? {
            ...t, id: `skill:${nextSkillId}`, path: `skill:${nextSkillId}`, skillId: nextSkillId,
            fileName: `/${nextSkillId}`, title: note.title || nextSkillId,
            skillData: note.skillData || t.skillData, content: note.content ?? t.content, isDirty: false
          }
        : t
    )
    if (`skill:${activeSkillId}` === previousPath || activeSkillId === nextSkillId) activeSkillId = nextSkillId
  }

  function handleSkillDeleted({ deletedPath }) {
    const idx = workspaceTabs.findIndex((t) => t.kind === 'skill' && t.path === deletedPath)
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'skill' && t.path === deletedPath))
    workspaceTabs = nextTabs
    const wasActive = activeMainPane === 'skill' && `skill:${activeSkillId}` === deletedPath
    if (`skill:${activeSkillId}` === deletedPath) activeSkillId = nextTabs.find((t) => t.kind === 'skill')?.skillId || null
    if (wasActive) activateFallbackTabAfterClose(idx, nextTabs)
    onNotify('Skill dihapus', 'Definisi skill telah dihapus dari workspace.')
  }

  async function openPracticeTab() {
    await flushAllEditors()
    getRefs().practiceHubRef?.clearActiveItem?.()
    if (!workspaceTabs.some((t) => t.kind === 'practice')) {
      workspaceTabs = [...workspaceTabs, { id: 'practice', kind: 'practice', title: 'Latihan' }]
    }
    activeMainPane = 'practice'
  }

  function closeSimpleTab(kind, e) {
    e?.stopPropagation()
    const idx = workspaceTabs.findIndex((t) => t.kind === kind)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => t.kind !== kind)
    workspaceTabs = nextTabs
    if (activeMainPane === kind) activateFallbackTabAfterClose(idx, nextTabs)
  }

  async function openPracticeItemTab(filePathOrItem) {
    const wsPath = getWorkspacePath()
    if (!wsPath || !filePathOrItem) return
    const prefetchedDoc = typeof filePathOrItem === 'object' && filePathOrItem?.path ? filePathOrItem : null
    const targetPath = prefetchedDoc ? prefetchedDoc.path : String(filePathOrItem || '').trim()
    if (!targetPath) return
    await flushAllEditors()
    const targetNorm = normalizeSlashes(targetPath).toLowerCase()
    const existingIdx = workspaceTabs.findIndex(
      (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (existingIdx !== -1) {
      const existing = workspaceTabs[existingIdx]
      if (prefetchedDoc) workspaceTabs = upsertPracticeItemTabInList(workspaceTabs, prefetchedDoc)
      activePracticePath = existing.path
      activeMainPane = 'practice-item'
      return
    }
    if (!window.api?.practice?.read && !prefetchedDoc) return
    try {
      const doc = prefetchedDoc || (await window.api.practice.read({ workspacePath: wsPath, filePath: targetPath }))
      if (!doc?.path) return
      workspaceTabs = upsertPracticeItemTabInList(workspaceTabs, doc)
      activePracticePath = doc.path
      activeMainPane = 'practice-item'
    } catch (err) {
      onNotify('Gagal membuka latihan', err?.message || 'Berkas latihan tidak dapat dimuat.')
    }
  }

  async function closePracticeItemTab(tabPath, e) {
    e?.stopPropagation()
    const targetNorm = normalizeSlashes(tabPath).toLowerCase()
    const isCurrent = activeMainPane === 'practice-item' && normalizeSlashes(activePracticePath).toLowerCase() === targetNorm
    if (isCurrent) { try { await getRefs().codingWorkspaceRefs[tabPath]?.flushSave?.() } catch {} }
    const idx = workspaceTabs.findIndex(
      (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (idx === -1) return
    delete getRefs().codingWorkspaceRefs[workspaceTabs[idx].path]
    const nextTabs = workspaceTabs.filter(
      (t) => !(t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm)
    )
    workspaceTabs = nextTabs
    if (activePracticePath && normalizeSlashes(activePracticePath).toLowerCase() === targetNorm) {
      activePracticePath = nextTabs.find((t) => t.kind === 'practice-item')?.path || null
    }
    if (isCurrent) activateFallbackTabAfterClose(idx, nextTabs)
  }

  function handlePracticeItemUpdated(nextItem, nextList) {
    if (nextItem?.path) workspaceTabs = upsertPracticeItemTabInList(workspaceTabs, nextItem)
    const hub = getRefs().practiceHubRef
    if (Array.isArray(nextList)) hub?.syncList?.(nextList)
    else hub?.refreshList?.()
    refreshWorkspaceRoadmapsAndTree()
  }

  async function openAcpRegistryTab() {
    await flushAllEditors()
    if (!workspaceTabs.some((t) => t.kind === 'acp-registry')) {
      workspaceTabs = [...workspaceTabs, { id: 'acp-registry', kind: 'acp-registry' }]
    }
    activeMainPane = 'acp-registry'
  }

  async function openAiChatTab({ mode = 'last', threadId = null } = {}) {
    await flushAllEditors()
    const threads = getThreads()
    threads.isDraftingNewThread = mode === 'draft'
    if (!workspaceTabs.some((t) => t.kind === 'ai-chat')) {
      workspaceTabs = [...workspaceTabs, { id: 'ai-chat', kind: 'ai-chat', title: threads.activeAiTabTitle || 'Chat AI' }]
    }
    activeMainPane = 'ai-chat'
    await tick()
    const aiChatRef = getRefs().aiChatRef
    if (mode === 'draft') await aiChatRef?.startFreshIdleThread?.()
    else if (mode === 'thread' && threadId) await aiChatRef?.openThreadById?.(threadId)
    else if (!threads.isDraftingNewThread) await threads.ensureLastOpenedLoaded()
  }

  function closeAiChatTab(e) {
    const threads = getThreads()
    const aiChatRef = getRefs().aiChatRef
    if (threads.isDraftingNewThread && !aiChatRef?.getActiveThreadId?.()) {
      threads.isDraftingNewThread = false
      aiChatRef?.cancelDraftThread?.()
    }
    closeSimpleTab('ai-chat', e)
  }

  function closeRoadmapTab(fieldName, e) {
    e?.stopPropagation()
    const isCurrent = activeMainPane === 'roadmap' && activeRoadmapField === fieldName
    if (isCurrent) getRefs().fieldRoadmapRef?.flushPendingPersist?.()
    const idx = workspaceTabs.findIndex((t) => t.kind === 'roadmap' && t.fieldName === fieldName)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'roadmap' && t.fieldName === fieldName))
    workspaceTabs = nextTabs
    if (activeRoadmapField === fieldName) activeRoadmapField = nextTabs.find((t) => t.kind === 'roadmap')?.fieldName || null
    if (isCurrent) activateFallbackTabAfterClose(idx, nextTabs)
  }

  async function closeNoteTab(tabPath, e) {
    e?.stopPropagation()
    const isCurrent = activeMainPane === 'note' && tabPath === activeNotePath
    if (isCurrent) await getRefs().noteEditorRef?.flushSave?.()
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === tabPath)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'note' && t.path === tabPath))
    workspaceTabs = nextTabs
    if (activeNotePath === tabPath) activeNotePath = nextTabs.find((t) => t.kind === 'note')?.path || null
    if (isCurrent) activateFallbackTabAfterClose(idx, nextTabs)
  }

  function handleNoteSaved({ previousPath, note, workspaceData }) {
    if (note) {
      if (previousPath && note.path && normalizeSlashes(previousPath).toLowerCase() !== normalizeSlashes(note.path).toLowerCase()) {
        invalidateEmbedAssetCache(getWorkspacePath())
        const existingMode = findNoteModeEntry(noteViewModes, previousPath)
        if (existingMode?.mode) {
          removeRememberedNoteModesForPath(previousPath)
          setRememberedNoteMode(note.path, existingMode.mode, { updateLast: false })
        }
      }
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'note' && (t.path === previousPath || t.path === note.path)
          ? {
              ...t, id: `note:${note.path}`, path: note.path, relativePath: note.relativePath,
              fileName: note.fileName, title: note.title || t.title, content: note.content, isDirty: false
            }
          : t
      )
      if (activeNotePath === previousPath) activeNotePath = note.path
    }
    if (workspaceData) syncWorkspaceDataSnapshot(workspaceData)
  }

  function handleNoteDeleted({ deletedPath, workspaceData }) {
    invalidateEmbedAssetCache(getWorkspacePath())
    removeRememberedNoteModesForPath(deletedPath)
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === deletedPath)
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'note' && t.path === deletedPath))
    workspaceTabs = nextTabs
    const wasActive = activeMainPane === 'note' && activeNotePath === deletedPath
    if (activeNotePath === deletedPath) activeNotePath = nextTabs.find((t) => t.kind === 'note')?.path || null
    if (wasActive) activateFallbackTabAfterClose(idx, nextTabs)
    if (workspaceData) syncWorkspaceDataSnapshot(workspaceData)
    onNotify('Catatan dihapus', 'File catatan telah dihapus dari workspace.')
  }

  async function openPracticeFromRoadmap({ action = 'create', filePath = '', mode = 'questions', category = 'all', field = '', subtopic = '' } = {}) {
    await getRefs().noteEditorRef?.flushSave?.()
    await flushActiveCodingPracticeSave()
    if (filePath) { await openPracticeItemTab(filePath); return }
    if (action === 'browse') {
      await openPracticeTab()
      await tick()
      getRefs().practiceHubRef?.openBrowseWithFilter?.({ field, category: category || mode || 'all', search: subtopic || '' })
      return
    }
    const cleanSubtopic = String(subtopic || '').trim()
    const cleanField = String(field || '').trim()
    const topicPart = cleanSubtopic ? (cleanField ? `${cleanSubtopic} (bidang ${cleanField})` : cleanSubtopic) : cleanField
    const typePrefix = mode === 'coding' ? 'latihan coding ' : ''
    const promptText = topicPart
      ? `/create-soal ${typePrefix}${topicPart}`
      : mode === 'coding' ? '/create-soal latihan coding' : '/create-soal'
    await openAiChatTab({ mode: getThreads().isDraftingNewThread ? 'draft' : 'last' })
    await getRefs().aiChatRef?.dispatchPrompt?.(promptText)
  }

  return {
    get activeMainPane() { return activeMainPane },
    set activeMainPane(v) { activeMainPane = v },
    get workspaceTabs() { return workspaceTabs },
    set workspaceTabs(v) { workspaceTabs = v },
    get activeNotePath() { return activeNotePath },
    set activeNotePath(v) { activeNotePath = v },
    get activePracticePath() { return activePracticePath },
    set activePracticePath(v) { activePracticePath = v },
    get activeSkillId() { return activeSkillId },
    set activeSkillId(v) { activeSkillId = v },
    get activeRoadmapField() { return activeRoadmapField },
    set activeRoadmapField(v) { activeRoadmapField = v },
    get pendingRoadmapFocusNode() { return pendingRoadmapFocusNode },
    set pendingRoadmapFocusNode(v) { pendingRoadmapFocusNode = v },
    get pendingNoteScroll() { return pendingNoteScroll },
    set pendingNoteScroll(v) { pendingNoteScroll = v },
    get noteViewModes() { return noteViewModes },
    set noteViewModes(v) { noteViewModes = v },
    get lastNoteViewMode() { return lastNoteViewMode },
    set lastNoteViewMode(v) { lastNoteViewMode = v },
    get openNoteTabs() { return openNoteTabs },
    get openPracticeItemTabs() { return openPracticeItemTabs },
    get hasPracticeTab() { return hasPracticeTab },
    get hasAiChatTab() { return hasAiChatTab },
    get activeNoteTab() { return activeNoteTab },
    get activeSkillTab() { return activeSkillTab },
    flushAllEditors,
    flushActiveCodingPracticeSave,
    resetForWorkspace,
    getRememberedNoteMode,
    setRememberedNoteMode,
    removeRememberedNoteModesForPath,
    activateFallbackTabAfterClose,
    activateTab,
    activateTabByIndex,
    closeActiveTab,
    openNoteTabFromPayload,
    pinNoteTab,
    openNoteByFilePath,
    openOrCreateNoteByTitle,
    openFieldRoadmapPage,
    openSkillTab,
    closeSkillTab,
    handleSkillSaved,
    handleSkillDeleted,
    openPracticeTab,
    closeSimpleTab,
    openPracticeItemTab,
    closePracticeItemTab,
    handlePracticeItemUpdated,
    openAcpRegistryTab,
    openAiChatTab,
    closeAiChatTab,
    closeRoadmapTab,
    closeNoteTab,
    handleNoteSaved,
    handleNoteDeleted,
    openPracticeFromRoadmap,
    setNoteDirty(tabPath, dirty) {
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'note' && t.path === tabPath
          ? { ...t, isDirty: dirty, isPreview: dirty ? false : t.isPreview }
          : t
      )
    },
    setNoteDraft(tabPath, content, lastSavedContent) {
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'note' && t.path === tabPath
          ? { ...t, content, lastSavedContent: t.lastSavedContent ?? lastSavedContent, isDirty: true, isPreview: false }
          : t
      )
    },
    setSkillDirty(tabPath, dirty) {
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'skill' && t.path === tabPath ? { ...t, isDirty: dirty } : t
      )
    },
    setSkillDraft(tabPath, content, lastSavedContent) {
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'skill' && t.path === tabPath
          ? { ...t, content, lastSavedContent: t.lastSavedContent ?? lastSavedContent, isDirty: true }
          : t
      )
    }
  }
}

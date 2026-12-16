import { normalizeSlashes } from './workspaceLayoutHelpers.js'

export function upsertNoteTabInList(workspaceTabs, noteObj, { preview = false } = {}) {
  const targetNorm = normalizeSlashes(noteObj.path).toLowerCase()
  const existingIdx = workspaceTabs.findIndex(
    (t) => t.kind === 'note' && normalizeSlashes(t.path).toLowerCase() === targetNorm
  )
  const fallbackTitle = (noteObj.fileName || 'Catatan').replace(/\.md$/i, '')
  if (existingIdx !== -1) {
    const existing = workspaceTabs[existingIdx]
    const nextIsPreview = preview ? Boolean(existing.isPreview) : false
    const shouldUpdateContent = !existing.isDirty && typeof noteObj.content === 'string'
    if (!shouldUpdateContent && nextIsPreview === Boolean(existing.isPreview)) {
      return workspaceTabs
    }
    const nextTabs = [...workspaceTabs]
    nextTabs[existingIdx] = {
      ...existing,
      fileName: noteObj.fileName || existing.fileName,
      relativePath: noteObj.relativePath || existing.relativePath,
      title: noteObj.title || existing.title || fallbackTitle,
      content: shouldUpdateContent ? noteObj.content : existing.content,
      isPreview: nextIsPreview
    }
    return nextTabs
  }

  const newTab = {
    id: `note:${noteObj.path}`,
    kind: 'note',
    path: noteObj.path,
    relativePath: noteObj.relativePath || noteObj.fileName || '',
    fileName: noteObj.fileName || 'Catatan.md',
    title: noteObj.title || fallbackTitle,
    content: noteObj.content || '',
    isDirty: false,
    isPreview: Boolean(preview)
  }
  if (preview) {
    const previewIdx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.isPreview && !t.isDirty)
    if (previewIdx !== -1) {
      const nextTabs = [...workspaceTabs]
      nextTabs[previewIdx] = newTab
      return nextTabs
    }
  }
  return [...workspaceTabs, newTab]
}

export function resolveFallbackTabSelection(closedIdx, nextTabs) {
  if (nextTabs.length === 0) {
    return {
      activeMainPane: 'graph',
      activeNotePath: null,
      activePracticePath: null,
      activeSkillId: null,
      activeRoadmapField: null,
      clearAll: true
    }
  }
  const nextIdx = Math.min(Math.max(closedIdx, 0), nextTabs.length - 1)
  const fallback = nextTabs[nextIdx]
  if (fallback.kind === 'note') return { activeMainPane: 'note', activeNotePath: fallback.path }
  if (fallback.kind === 'skill') return { activeMainPane: 'skill', activeSkillId: fallback.skillId }
  if (fallback.kind === 'roadmap') return { activeMainPane: 'roadmap', activeRoadmapField: fallback.fieldName }
  if (fallback.kind === 'practice') return { activeMainPane: 'practice' }
  if (fallback.kind === 'practice-item') return { activeMainPane: 'practice-item', activePracticePath: fallback.path }
  if (fallback.kind === 'acp-registry') return { activeMainPane: 'acp-registry' }
  if (fallback.kind === 'ai-chat') return { activeMainPane: 'ai-chat' }
  return { activeMainPane: 'graph' }
}

export function remapStateAfterMoveOrRename({
  workspaceTabs,
  activeNotePath,
  activePracticePath,
  selectedTreePath,
  expandedTreeFolders,
  noteViewModes,
  oldPath,
  newPath,
  oldRelativePath,
  newRelativePath,
  newFileName,
  isDirectory
}) {
  const oldNorm = normalizeSlashes(oldPath)
  const newNorm = normalizeSlashes(newPath)
  const oldRelNorm = normalizeSlashes(oldRelativePath)
  const newRelNorm = normalizeSlashes(newRelativePath)

  let nextSelectedTreePath = selectedTreePath
  if (selectedTreePath) {
    const selNorm = normalizeSlashes(selectedTreePath)
    if (!isDirectory && selNorm === oldRelNorm) {
      nextSelectedTreePath = newRelNorm
    } else if (isDirectory && (selNorm === oldRelNorm || selNorm.startsWith(`${oldRelNorm}/`))) {
      nextSelectedTreePath = `${newRelNorm}${selNorm.slice(oldRelNorm.length)}`
    }
  }

  let nextActiveNotePath = activeNotePath
  let nextActivePracticePath = activePracticePath
  const nextTabs = workspaceTabs.map((tab) => {
    if (tab.kind !== 'note' && tab.kind !== 'practice-item') return tab
    const tabNorm = normalizeSlashes(tab.path)
    const idPrefix = tab.kind === 'practice-item' ? 'practice-item' : 'note'
    if (!isDirectory && tabNorm === oldNorm) {
      if (tab.kind === 'note' && activeNotePath === tab.path) nextActiveNotePath = newPath
      if (tab.kind === 'practice-item' && activePracticePath === tab.path) nextActivePracticePath = newPath
      const nextTab = { ...tab, id: `${idPrefix}:${newPath}`, path: newPath, relativePath: newRelativePath }
      if (tab.kind === 'note') {
        nextTab.fileName = newFileName || tab.fileName
      } else if (tab.item) {
        nextTab.item = { ...tab.item, path: newPath, relativePath: newRelativePath }
      }
      return nextTab
    }
    if (isDirectory && tabNorm.startsWith(`${oldNorm}/`)) {
      const suffix = tab.path.slice(oldPath.length)
      const nextTabPath = `${newPath}${suffix}`
      const tabRelNorm = normalizeSlashes(tab.relativePath)
      const nextRelPath = tabRelNorm.startsWith(`${oldRelNorm}/`)
        ? `${newRelNorm}${tabRelNorm.slice(oldRelNorm.length)}`
        : tab.relativePath
      if (tab.kind === 'note' && activeNotePath === tab.path) nextActiveNotePath = nextTabPath
      if (tab.kind === 'practice-item' && activePracticePath === tab.path) nextActivePracticePath = nextTabPath
      return {
        ...tab,
        id: `${idPrefix}:${nextTabPath}`,
        path: nextTabPath,
        relativePath: nextRelPath,
        item:
          tab.kind === 'practice-item' && tab.item
            ? { ...tab.item, path: nextTabPath, relativePath: nextRelPath }
            : tab.item
      }
    }
    return tab
  })

  let nextExpandedTreeFolders = expandedTreeFolders
  if (isDirectory && oldRelNorm && newRelNorm) {
    const nextExpanded = []
    const seen = new Set()
    for (const dir of expandedTreeFolders) {
      let mapped = dir
      if (dir === oldRelNorm) mapped = newRelNorm
      else if (dir.startsWith(`${oldRelNorm}/`)) mapped = `${newRelNorm}${dir.slice(oldRelNorm.length)}`
      if (mapped && !seen.has(mapped)) {
        seen.add(mapped)
        nextExpanded.push(mapped)
      }
    }
    nextExpandedTreeFolders = nextExpanded
  }

  let nextNoteViewModes = noteViewModes
  if (oldNorm && newNorm) {
    const oldNormLower = oldNorm.toLowerCase()
    const nextModes = {}
    let modesChanged = false
    for (const [k, v] of Object.entries(noteViewModes)) {
      const kLower = k.toLowerCase()
      if (!isDirectory && kLower === oldNormLower) {
        nextModes[newNorm] = v
        modesChanged = true
      } else if (isDirectory && kLower.startsWith(`${oldNormLower}/`)) {
        nextModes[`${newNorm}${k.slice(oldNorm.length)}`] = v
        modesChanged = true
      } else {
        nextModes[k] = v
      }
    }
    if (modesChanged) nextNoteViewModes = nextModes
  }

  return {
    nextSelectedTreePath,
    nextTabs,
    nextActiveNotePath,
    nextActivePracticePath,
    nextExpandedTreeFolders,
    nextNoteViewModes
  }
}

export function upsertSkillTabInList(workspaceTabs, skill, content) {
  const nextTab = {
    id: `skill:${skill.id}`,
    kind: 'skill',
    path: `skill:${skill.id}`,
    skillId: skill.id,
    fileName: `/${skill.id}`,
    title: skill.name || skill.id,
    skillData: skill,
    content: content || '',
    isDirty: false
  }
  const existingIdx = workspaceTabs.findIndex((t) => t.kind === 'skill' && t.skillId === skill.id)
  if (existingIdx !== -1) {
    const nextTabs = [...workspaceTabs]
    const prev = nextTabs[existingIdx]
    nextTabs[existingIdx] = {
      ...prev,
      ...nextTab,
      content: prev.isDirty ? prev.content : nextTab.content,
      isDirty: prev.isDirty
    }
    return nextTabs
  }
  return [...workspaceTabs, nextTab]
}

export function upsertPracticeItemTabInList(workspaceTabs, doc) {
  const docNorm = normalizeSlashes(doc.path).toLowerCase()
  const raceIdx = workspaceTabs.findIndex(
    (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === docNorm
  )
  const nextTab = {
    id: `practice-item:${doc.path}`,
    kind: 'practice-item',
    path: doc.path,
    relativePath: doc.relativePath || '',
    title: doc.meta?.title || 'Latihan',
    category: doc.category || 'questions',
    language: doc.meta?.language || '',
    codingMode: doc.spec?.codingMode || '',
    item: doc
  }
  if (raceIdx !== -1) {
    const nextTabs = [...workspaceTabs]
    nextTabs[raceIdx] = nextTab
    return nextTabs
  }
  return [...workspaceTabs, nextTab]
}

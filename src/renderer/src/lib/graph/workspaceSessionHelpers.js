import { normalizeSlashes, normalizeTreeFolderKey } from './workspaceLayoutHelpers.js'
import { createDefaultGraphFilter, migrateLegacyFieldFilter, sanitizeGraphFilterTree } from './graphFilter.js'
import { DEFAULT_GRAPH_SETTINGS, DEFAULT_GRAPH_GROUP_BY, sanitizeGraphSettings, sanitizeGraphGroupBy } from './graphSettings.js'

export function sanitizeClientNoteMode(raw) {
  if (!raw || typeof raw !== 'object') return null
  const mainMode = raw.mainMode === 'read' ? 'read' : raw.mainMode === 'editor' ? 'editor' : null
  const viewMode = ['visual', 'markdown', 'raw'].includes(raw.viewMode) ? raw.viewMode : null
  if (!mainMode && !viewMode) return null
  return {
    mainMode: mainMode || 'editor',
    viewMode: viewMode || 'visual'
  }
}

export function restoreNoteViewModesMap(rawMap) {
  const next = {}
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return next
  for (const [k, v] of Object.entries(rawMap)) {
    if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue
    const normKey = normalizeSlashes(k).trim()
    const clean = sanitizeClientNoteMode(v)
    if (normKey && clean) next[normKey] = clean
  }
  return next
}

export function findNoteModeEntry(noteViewModes, filePath) {
  const key = normalizeSlashes(filePath).trim()
  if (!key) return null
  if (Object.prototype.hasOwnProperty.call(noteViewModes, key)) {
    return { key, mode: noteViewModes[key] }
  }
  const lower = key.toLowerCase()
  for (const [k, v] of Object.entries(noteViewModes)) {
    if (k.toLowerCase() === lower) {
      return { key: k, mode: v }
    }
  }
  return null
}

export function getRememberedNoteModeFromMap(
  noteViewModes,
  lastNoteViewMode,
  filePath,
  { fallbackToLast = true } = {}
) {
  const found = findNoteModeEntry(noteViewModes, filePath)
  if (found?.mode) return found.mode
  if (fallbackToLast && lastNoteViewMode) return lastNoteViewMode
  return { mainMode: 'editor', viewMode: 'visual' }
}

export function setRememberedNoteModeInMap(noteViewModes, filePath, mode) {
  const key = normalizeSlashes(filePath).trim()
  const clean = sanitizeClientNoteMode(mode)
  if (!key || !clean) return { nextMap: noteViewModes, clean: null }
  const nextMap = { ...noteViewModes }
  const lower = key.toLowerCase()
  for (const existingKey of Object.keys(nextMap)) {
    if (existingKey !== key && existingKey.toLowerCase() === lower) {
      delete nextMap[existingKey]
    }
  }
  nextMap[key] = clean
  return { nextMap, clean }
}

export function removeRememberedNoteModesInMap(noteViewModes, targetPath, { isDirectory = false } = {}) {
  const norm = normalizeSlashes(targetPath).trim()
  if (!norm) return { nextMap: noteViewModes, changed: false }
  const normLower = norm.toLowerCase()
  const nextMap = {}
  let changed = false
  for (const [k, v] of Object.entries(noteViewModes)) {
    const kLower = k.toLowerCase()
    const match = isDirectory
      ? kLower === normLower || kLower.startsWith(`${normLower}/`)
      : kLower === normLower
    if (match) {
      changed = true
    } else {
      nextMap[k] = v
    }
  }
  return { nextMap, changed }
}

export function buildWorkspaceSessionSnapshotData(state) {
  const tabs = state.workspaceTabs
    .map((t) => {
      if (t.kind === 'note') {
        return {
          kind: 'note',
          path: t.path,
          relativePath: t.relativePath || '',
          fileName: t.fileName || '',
          title: t.title || '',
          isPreview: Boolean(t.isPreview)
        }
      }
      if (t.kind === 'roadmap') return { kind: 'roadmap', fieldName: t.fieldName }
      if (t.kind === 'skill') return { kind: 'skill', skillId: t.skillId, title: t.title || t.skillId }
      if (t.kind === 'practice') return { kind: 'practice', title: t.title || 'Latihan' }
      if (t.kind === 'practice-item') {
        return {
          kind: 'practice-item',
          path: t.path,
          relativePath: t.relativePath || '',
          title: t.title || '',
          category: t.category || 'questions',
          language: t.language || '',
          codingMode: t.codingMode || ''
        }
      }
      if (t.kind === 'acp-registry') return { kind: 'acp-registry' }
      if (t.kind === 'ai-chat') return { kind: 'ai-chat', title: state.activeAiTabTitle || t.title || 'Chat AI' }
      return null
    })
    .filter(Boolean)

  const camOffsetX =
    state.pendingCameraRestore && Number.isFinite(state.pendingCameraRestore.offsetX)
      ? state.pendingCameraRestore.offsetX
      : state.panX - state.canvasWidth / 2
  const camOffsetY =
    state.pendingCameraRestore && Number.isFinite(state.pendingCameraRestore.offsetY)
      ? state.pendingCameraRestore.offsetY
      : state.panY - state.canvasHeight / 2

  return {
    activeMainPane: state.activeMainPane,
    activeNotePath: state.activeNotePath,
    activePracticePath: state.activePracticePath,
    activeRoadmapField: state.activeRoadmapField,
    activeSkillId: state.activeSkillId,
    tabs,
    panels: {
      isFileTreeOpen: state.isFileTreeOpen,
      fileTreeWidth: state.fileTreeWidth,
      selectedTreePath: state.selectedTreePath,
      expandedTreeFolders: [...state.expandedTreeFolders],
      isThreadsPanelOpen: state.isThreadsPanelOpen,
      leftAiSidebarWidth: state.leftAiSidebarWidth,
      rightAiSidebarWidth: state.rightAiSidebarWidth
    },
    noteViewModes: { ...state.noteViewModes },
    lastNoteViewMode: state.lastNoteViewMode ? { ...state.lastNoteViewMode } : null,
    activeAiThreadId: state.activeAiThreadId,
    selectedFieldFilter: state.singleSelectedField,
    graphFilter: state.graphFilter,
    graphGroupBy: state.graphGroupBy,
    graphSettings: state.graphSettings,
    camera: {
      scale: state.scale,
      panX: state.panX,
      panY: state.panY,
      offsetX: camOffsetX,
      offsetY: camOffsetY
    },
    practice: state.practiceSessionState
  }
}

export async function restoreSavedSessionTabs(savedTabs, { targetWs, fields, roadmaps, onPracticeTabFound }) {
  const restoredResults = await Promise.all(
    savedTabs.map(async (t) => {
      if (!t || typeof t !== 'object') return null
      if (t.kind === 'note' && t.path) {
        try {
          const readRes = await window.api?.workspace?.readNote?.({ workspacePath: targetWs, filePath: t.path })
          if (!readRes?.path) return null
          const fallbackTitle = (readRes.fileName || 'Catatan').replace(/\.md$/i, '')
          return {
            id: `note:${readRes.path}`,
            kind: 'note',
            path: readRes.path,
            relativePath: readRes.relativePath || t.relativePath || readRes.fileName || '',
            fileName: readRes.fileName || t.fileName || 'Catatan.md',
            title: readRes.title || t.title || fallbackTitle,
            content: readRes.content || '',
            isDirty: false,
            isPreview: Boolean(t.isPreview)
          }
        } catch {
          return null
        }
      }
      if (t.kind === 'skill' && t.skillId) {
        try {
          const res = await window.api?.settings?.readSkillFile?.({ workspacePath: targetWs, skillId: t.skillId })
          if (!res?.skill) return null
          const s = res.skill
          return {
            id: `skill:${s.id}`,
            kind: 'skill',
            path: `skill:${s.id}`,
            skillId: s.id,
            fileName: `/${s.id}`,
            title: s.name || s.id,
            skillData: s,
            content: res.content || '',
            isDirty: false
          }
        } catch {
          return null
        }
      }
      if (t.kind === 'roadmap' && t.fieldName) {
        const targetLower = String(t.fieldName).trim().toLowerCase()
        const matchedField = fields.find((f) => String(f?.name || '').trim().toLowerCase() === targetLower)
        const matchedRoadmapKey = Object.keys(roadmaps || {}).find((k) => k.trim().toLowerCase() === targetLower)
        const resolvedFieldName = matchedField?.name || matchedRoadmapKey
        if (!resolvedFieldName) return null
        return { id: `roadmap:${resolvedFieldName}`, kind: 'roadmap', fieldName: resolvedFieldName }
      }
      if (t.kind === 'practice') {
        onPracticeTabFound?.()
        return { id: 'practice', kind: 'practice', title: t.title || 'Latihan' }
      }
      if (t.kind === 'practice-item' && t.path) {
        try {
          const doc = await window.api?.practice?.read?.({ workspacePath: targetWs, filePath: t.path })
          if (!doc?.path) return null
          return {
            id: `practice-item:${doc.path}`,
            kind: 'practice-item',
            path: doc.path,
            relativePath: doc.relativePath || t.relativePath || '',
            title: doc.meta?.title || t.title || 'Latihan',
            category: doc.category || t.category || 'questions',
            language: doc.meta?.language || t.language || '',
            codingMode: doc.spec?.codingMode || t.codingMode || '',
            item: doc
          }
        } catch {
          return null
        }
      }
      if (t.kind === 'acp-registry') return { id: 'acp-registry', kind: 'acp-registry' }
      if (t.kind === 'ai-chat') return { id: 'ai-chat', kind: 'ai-chat', title: t.title || 'Chat AI' }
      return null
    })
  )
  return restoredResults.filter(Boolean)
}

export function resolveRestoredActivePane(session, validTabs) {
  let resolvedPane = session.activeMainPane || 'graph'
  let resolvedNotePath = null
  let resolvedPracticePath = null
  let resolvedRoadmapField = null
  let resolvedSkillId = null

  if (resolvedPane === 'note') {
    const targetNote =
      validTabs.find((t) => t.kind === 'note' && t.path === session.activeNotePath) ||
      validTabs.find((t) => t.kind === 'note')
    if (targetNote) resolvedNotePath = targetNote.path
    else resolvedPane = 'graph'
  } else if (resolvedPane === 'skill') {
    const targetSkill =
      validTabs.find((t) => t.kind === 'skill' && t.skillId === session.activeSkillId) ||
      validTabs.find((t) => t.kind === 'skill')
    if (targetSkill) resolvedSkillId = targetSkill.skillId
    else resolvedPane = 'graph'
  } else if (resolvedPane === 'roadmap') {
    const targetLower = String(session.activeRoadmapField || '').toLowerCase()
    const targetRoadmap =
      validTabs.find((t) => t.kind === 'roadmap' && t.fieldName.toLowerCase() === targetLower) ||
      validTabs.find((t) => t.kind === 'roadmap')
    if (targetRoadmap) resolvedRoadmapField = targetRoadmap.fieldName
    else resolvedPane = 'graph'
  } else if (resolvedPane === 'practice') {
    if (!validTabs.some((t) => t.kind === 'practice')) resolvedPane = 'graph'
  } else if (resolvedPane === 'practice-item') {
    const targetPractice =
      validTabs.find((t) => t.kind === 'practice-item' && t.path === session.activePracticePath) ||
      validTabs.find((t) => t.kind === 'practice-item')
    if (targetPractice) resolvedPracticePath = targetPractice.path
    else resolvedPane = 'graph'
  } else if (resolvedPane === 'acp-registry') {
    if (!validTabs.some((t) => t.kind === 'acp-registry')) resolvedPane = 'graph'
  } else if (resolvedPane === 'ai-chat') {
    if (!validTabs.some((t) => t.kind === 'ai-chat')) resolvedPane = 'graph'
  } else if (resolvedPane !== 'field-menu') {
    resolvedPane = 'graph'
  }

  return {
    activeMainPane: resolvedPane,
    activeNotePath: resolvedNotePath || validTabs.find((t) => t.kind === 'note')?.path || null,
    activePracticePath: resolvedPracticePath || validTabs.find((t) => t.kind === 'practice-item')?.path || null,
    activeSkillId: resolvedSkillId || validTabs.find((t) => t.kind === 'skill')?.skillId || null,
    activeRoadmapField: resolvedRoadmapField || validTabs.find((t) => t.kind === 'roadmap')?.fieldName || null
  }
}

export function parseRestoredSessionPanelsAndGraph(session, fields) {
  const p = session.panels && typeof session.panels === 'object' ? session.panels : {}
  const fileTreeWidth = Number.isFinite(Number(p.fileTreeWidth))
    ? Math.min(420, Math.max(180, Number(p.fileTreeWidth)))
    : null
  const leftAiSidebarWidth = Number.isFinite(Number(p.leftAiSidebarWidth))
    ? Math.min(620, Math.max(280, Number(p.leftAiSidebarWidth)))
    : null
  const rightAiSidebarWidth = Number.isFinite(Number(p.rightAiSidebarWidth))
    ? Math.min(620, Math.max(280, Number(p.rightAiSidebarWidth)))
    : null
  const expandedTreeFolders = Array.isArray(p.expandedTreeFolders)
    ? Array.from(new Set(p.expandedTreeFolders.map((d) => normalizeTreeFolderKey(d)).filter(Boolean)))
    : []

  let graphFilter
  if (session.graphFilter && typeof session.graphFilter === 'object') {
    graphFilter = sanitizeGraphFilterTree(session.graphFilter)
  } else if (
    session.selectedFieldFilter &&
    fields.some((f) => String(f?.name || '').toLowerCase() === session.selectedFieldFilter.toLowerCase())
  ) {
    graphFilter = migrateLegacyFieldFilter(session.selectedFieldFilter)
  } else {
    graphFilter = createDefaultGraphFilter()
  }

  return {
    fileTreeWidth,
    leftAiSidebarWidth,
    rightAiSidebarWidth,
    selectedTreePath: p.selectedTreePath || null,
    expandedTreeFolders,
    noteViewModes: restoreNoteViewModesMap(session.noteViewModes),
    lastNoteViewMode: sanitizeClientNoteMode(session.lastNoteViewMode),
    isFileTreeOpen: Boolean(p.isFileTreeOpen),
    isThreadsPanelOpen: Boolean(p.isThreadsPanelOpen),
    graphFilter,
    graphGroupBy: session.graphGroupBy ? sanitizeGraphGroupBy(session.graphGroupBy) : { ...DEFAULT_GRAPH_GROUP_BY },
    graphSettings: session.graphSettings ? sanitizeGraphSettings(session.graphSettings) : { ...DEFAULT_GRAPH_SETTINGS },
    activeAiThreadId: session.activeAiThreadId || null
  }
}

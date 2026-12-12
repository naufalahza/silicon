import { isHiddenAppPath } from './pathGuard.js'
import { isForbiddenYamlKey } from './yamlLite.js'

const VALID_MAIN_MODES = new Set(['editor', 'read'])
const VALID_VIEW_MODES = new Set(['visual', 'markdown', 'raw'])
const VALID_GRAPH_FILTER_MATCH = new Set(['all', 'any', 'none'])
const VALID_GRAPH_FILTER_PROPS = new Set([
  'topic',
  'field',
  'group',
  'level',
  'status',
  'progress',
  'notesCount',
  'solvedPracticeCount',
  'totalPracticeCount',
  'completedReferencesCount',
  'hasNotes',
  'completed'
])
const VALID_GRAPH_GROUP_PROPS = new Set(['', 'field', 'group', 'status', 'level'])
const VALID_GRAPH_COLOR_MODES = new Set(['group', 'progress', 'level'])
const VALID_GRAPH_FILTER_OPS = new Set([
  'links_to',
  'linked_from',
  'contains',
  'does_not_contain',
  'is',
  'is_not',
  'starts_with',
  'ends_with',
  'is_empty',
  'is_not_empty',
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'is_true',
  'is_false'
])

function sanitizeNoteModeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const mainMode = VALID_MAIN_MODES.has(raw.mainMode) ? raw.mainMode : null
  const viewMode = VALID_VIEW_MODES.has(raw.viewMode) ? raw.viewMode : null
  if (!mainMode && !viewMode) return null
  return {
    mainMode: mainMode || 'editor',
    viewMode: viewMode || 'visual'
  }
}

function clampFloat(val, min, max, fallback) {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function sanitizeGraphFilterNode(raw, depth = 0) {
  if (!raw || typeof raw !== 'object' || depth > 4) {
    return depth === 0 ? { id: 'root', type: 'group', match: 'all', items: [] } : null
  }
  if (raw.type === 'rule') {
    const prop = typeof raw.property === 'string' ? raw.property.trim().slice(0, 128) : ''
    if (!prop || isForbiddenYamlKey(prop) || !VALID_GRAPH_FILTER_PROPS.has(prop)) {
      return null
    }
    const operator = VALID_GRAPH_FILTER_OPS.has(raw.operator) ? raw.operator : 'contains'
    const value =
      raw.value !== undefined && raw.value !== null ? String(raw.value).slice(0, 240) : ''
    return {
      id: raw.id ? String(raw.id).slice(0, 48) : 'rule-' + Math.random().toString(36).slice(2, 8),
      type: 'rule',
      property: prop,
      operator,
      value
    }
  }
  const match = VALID_GRAPH_FILTER_MATCH.has(raw.match) ? raw.match : 'all'
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 40) : []
  const items = []
  for (const child of rawItems) {
    if (!child || typeof child !== 'object') continue
    if (child.type === 'group' && depth >= 4) continue
    const clean = sanitizeGraphFilterNode(child, depth + 1)
    if (clean) items.push(clean)
  }
  return {
    id: depth === 0 ? 'root' : raw.id ? String(raw.id).slice(0, 48) : 'grp-' + Math.random().toString(36).slice(2, 8),
    type: 'group',
    match,
    items
  }
}

function sanitizeGraphGroupBy(raw) {
  if (!raw || typeof raw !== 'object') {
    return { property: 'field', direction: 'asc' }
  }
  const direction = raw.direction === 'desc' ? 'desc' : 'asc'
  const prop = typeof raw.property === 'string' ? raw.property.trim().slice(0, 120) : ''
  if (isForbiddenYamlKey(prop) || (prop.startsWith('prop:') && isForbiddenYamlKey(prop.slice(5)))) {
    return { property: '', direction }
  }
  if (VALID_GRAPH_GROUP_PROPS.has(prop)) {
    return { property: prop, direction }
  }
  return {
    property: 'field',
    direction
  }
}

function sanitizeGraphSettings(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      colorMode: 'group',
      scaleByProgress: true,
      progressScaleStrength: 1.0,
      showProgressRing: true,
      showClusterAura: true,
      arrows: false,
      textFadeThreshold: 0,
      nodeSize: 1.0,
      linkThickness: 1.0,
      centerForce: 0.52,
      repelForce: 10.0,
      linkForce: 1.0,
      linkDistance: 165
    }
  }
  return {
    colorMode: VALID_GRAPH_COLOR_MODES.has(raw.colorMode) ? raw.colorMode : 'group',
    scaleByProgress: raw.scaleByProgress === undefined ? true : Boolean(raw.scaleByProgress),
    progressScaleStrength: clampFloat(raw.progressScaleStrength, 0.5, 2.0, 1.0),
    showProgressRing: raw.showProgressRing === undefined ? true : Boolean(raw.showProgressRing),
    showClusterAura: raw.showClusterAura === undefined ? true : Boolean(raw.showClusterAura),
    arrows: Boolean(raw.arrows),
    textFadeThreshold: clampFloat(raw.textFadeThreshold, -3, 3, 0),
    nodeSize: clampFloat(raw.nodeSize, 0.4, 2.5, 1.0),
    linkThickness: clampFloat(raw.linkThickness, 0.3, 3.0, 1.0),
    centerForce: clampFloat(raw.centerForce, 0, 1, 0.52),
    repelForce: clampFloat(raw.repelForce, 0, 20, 10.0),
    linkForce: clampFloat(raw.linkForce, 0, 1, 1.0),
    linkDistance: Math.round(clampFloat(raw.linkDistance, 40, 500, 165))
  }
}

export function sanitizeWorkspaceSession(raw) {
  if (!raw || typeof raw !== 'object') return null
  const clampNum = (val, min, max, fallback) => {
    const n = Number(val)
    if (!Number.isFinite(n)) return fallback
    return Math.min(max, Math.max(min, Math.round(n)))
  }
  const allowedPanes = new Set([
    'graph',
    'field-menu',
    'roadmap',
    'note',
    'practice',
    'practice-item',
    'skill',
    'acp-registry',
    'ai-chat'
  ])
  const activeMainPane = allowedPanes.has(raw.activeMainPane) ? raw.activeMainPane : 'graph'

  const rawTabs = Array.isArray(raw.tabs) ? raw.tabs.slice(0, 40) : []
  const tabs = []
  const seenTabIds = new Set()
  for (const t of rawTabs) {
    if (!t || typeof t !== 'object') continue
    if (t.kind === 'note' && t.path) {
      const id = 'note:' + t.path
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'note',
        path: String(t.path),
        relativePath: String(t.relativePath || ''),
        fileName: String(t.fileName || ''),
        title: String(t.title || ''),
        isPreview: Boolean(t.isPreview)
      })
    } else if (t.kind === 'roadmap' && t.fieldName) {
      const id = 'roadmap:' + String(t.fieldName).toLowerCase()
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'roadmap',
        fieldName: String(t.fieldName)
      })
    } else if (t.kind === 'skill' && t.skillId) {
      const id = 'skill:' + t.skillId
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'skill',
        skillId: String(t.skillId),
        title: String(t.title || t.skillId)
      })
    } else if (t.kind === 'practice') {
      if (seenTabIds.has('practice')) continue
      seenTabIds.add('practice')
      tabs.push({
        kind: 'practice',
        title: String(t.title || 'Latihan')
      })
    } else if (t.kind === 'practice-item' && t.path) {
      const id = 'practice-item:' + t.path
      if (seenTabIds.has(id)) continue
      seenTabIds.add(id)
      tabs.push({
        kind: 'practice-item',
        path: String(t.path),
        relativePath: String(t.relativePath || ''),
        title: String(t.title || ''),
        category: String(t.category || 'questions'),
        language: String(t.language || ''),
        codingMode: String(t.codingMode || '')
      })
    } else if (t.kind === 'acp-registry') {
      if (seenTabIds.has('acp-registry')) continue
      seenTabIds.add('acp-registry')
      tabs.push({ kind: 'acp-registry' })
    } else if (t.kind === 'ai-chat') {
      if (seenTabIds.has('ai-chat')) continue
      seenTabIds.add('ai-chat')
      tabs.push({
        kind: 'ai-chat',
        title: String(t.title || 'Chat AI').slice(0, 120)
      })
    }
  }

  const p = raw.panels && typeof raw.panels === 'object' ? raw.panels : {}
  const expandedTreeFolders = []
  const seenExpanded = new Set()
  if (Array.isArray(p.expandedTreeFolders)) {
    for (const entry of p.expandedTreeFolders.slice(0, 500)) {
      if (typeof entry !== 'string') continue
      const norm = entry.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim()
      if (!norm || norm === '.' || norm === '..' || isHiddenAppPath(norm) || seenExpanded.has(norm)) {
        continue
      }
      seenExpanded.add(norm)
      expandedTreeFolders.push(norm)
    }
  }

  const panels = {
    isFileTreeOpen: Boolean(p.isFileTreeOpen),
    fileTreeWidth: clampNum(p.fileTreeWidth, 180, 420, 230),
    selectedTreePath: p.selectedTreePath ? String(p.selectedTreePath) : null,
    expandedTreeFolders,
    isChatPanelOpen: Boolean(p.isChatPanelOpen),
    isThreadsPanelOpen: Boolean(p.isThreadsPanelOpen),
    isAiChatExpanded: Boolean(p.isAiChatExpanded),
    leftAiSidebarWidth: clampNum(p.leftAiSidebarWidth, 280, 620, 460),
    rightAiSidebarWidth: clampNum(p.rightAiSidebarWidth, 280, 620, 480)
  }

  const noteViewModes = {}
  if (raw.noteViewModes && typeof raw.noteViewModes === 'object' && !Array.isArray(raw.noteViewModes)) {
    const entries = Object.entries(raw.noteViewModes).slice(0, 500)
    for (const [rawKey, rawVal] of entries) {
      if (!rawKey || rawKey === '__proto__' || rawKey === 'constructor' || rawKey === 'prototype') {
        continue
      }
      const normKey = String(rawKey).replace(/\\/g, '/').trim()
      if (!normKey) continue
      const cleanMode = sanitizeNoteModeEntry(rawVal)
      if (cleanMode) {
        noteViewModes[normKey] = cleanMode
      }
    }
  }

  const lastNoteViewMode = sanitizeNoteModeEntry(raw.lastNoteViewMode)

  let camera = null
  if (raw.camera && typeof raw.camera === 'object') {
    const sc = Number(raw.camera.scale)
    const px = Number(raw.camera.panX)
    const py = Number(raw.camera.panY)
    const ox = Number(raw.camera.offsetX)
    const oy = Number(raw.camera.offsetY)
    if (Number.isFinite(sc) && Number.isFinite(px) && Number.isFinite(py)) {
      camera = {
        scale: Math.min(2.4, Math.max(0.35, sc)),
        panX: px,
        panY: py,
        ...(Number.isFinite(ox) && Number.isFinite(oy) ? { offsetX: ox, offsetY: oy } : {})
      }
    }
  }

  let practice = null
  if (raw.practice && typeof raw.practice === 'object') {
    const pr = raw.practice
    practice = {
      activeFilePath: pr.activeFilePath ? String(pr.activeFilePath) : null,
      activeCategory: ['all', 'questions', 'coding'].includes(pr.activeCategory)
        ? pr.activeCategory
        : 'all',
      searchQuery: typeof pr.searchQuery === 'string' ? pr.searchQuery : '',
      sortBy: ['default', 'difficulty', 'status', 'title', 'lastSubmitted'].includes(pr.sortBy)
        ? pr.sortBy
        : 'default',
      sortDir: pr.sortDir === 'asc' ? 'asc' : 'desc',
      showFieldTags: pr.showFieldTags !== false,
      filterMatchMode: pr.filterMatchMode === 'any' ? 'any' : 'all',
      filterRules: Array.isArray(pr.filterRules)
        ? pr.filterRules
            .filter((r) => r && typeof r === 'object' && r.field)
            .slice(0, 20)
            .map((r) => ({
              id: String(r.id || 'rule-' + Math.random().toString(36).slice(2, 7)),
              field: String(r.field),
              operator: r.operator === 'is_not' ? 'is_not' : 'is',
              value: String(r.value ?? '')
            }))
        : []
    }
  }

  const graphFilter = raw.graphFilter ? sanitizeGraphFilterNode(raw.graphFilter, 0) : null
  const graphGroupBy = raw.graphGroupBy ? sanitizeGraphGroupBy(raw.graphGroupBy) : null
  const graphSettings = raw.graphSettings ? sanitizeGraphSettings(raw.graphSettings) : null

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeMainPane,
    activeNotePath: raw.activeNotePath ? String(raw.activeNotePath) : null,
    activePracticePath: raw.activePracticePath ? String(raw.activePracticePath) : null,
    activeRoadmapField: raw.activeRoadmapField ? String(raw.activeRoadmapField) : null,
    activeSkillId: raw.activeSkillId ? String(raw.activeSkillId) : null,
    tabs,
    panels,
    noteViewModes,
    lastNoteViewMode,
    activeAiThreadId: raw.activeAiThreadId ? String(raw.activeAiThreadId) : null,
    selectedFieldFilter: typeof raw.selectedFieldFilter === 'string' ? raw.selectedFieldFilter : '',
    graphFilter,
    graphGroupBy,
    graphSettings,
    camera,
    practice
  }
}

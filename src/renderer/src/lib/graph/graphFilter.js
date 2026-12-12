import { isForbiddenYamlKey } from '../../../../main/utils/yamlLite.js'
import {
  UNDERSTANDING_LEVEL_LABELS,
  UNDERSTANDING_STATUS_LABELS
} from './understandingGraph.js'

export const GRAPH_FILTER_MAX_DEPTH = 4
export const GRAPH_FILTER_MAX_ITEMS = 40

const VALUE_LESS_OPERATORS = new Set(['is_empty', 'is_not_empty', 'is_true', 'is_false'])

export const VALID_FILTER_PROPERTIES = new Set([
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

export const OPERATOR_LABELS = {
  links_to: 'mengarah ke',
  linked_from: 'prasyarat dari',
  contains: 'mengandung',
  does_not_contain: 'tidak mengandung',
  is: 'sama dengan',
  is_not: 'bukan',
  starts_with: 'diawali',
  ends_with: 'diakhiri',
  is_empty: 'kosong',
  is_not_empty: 'tidak kosong',
  eq: '=',
  neq: '≠',
  gt: '>',
  gte: '≥',
  lt: '<',
  lte: '≤',
  is_true: 'ya',
  is_false: 'tidak'
}

export const MATCH_MODE_LABELS = {
  all: 'Semua kondisi terpenuhi',
  any: 'Salah satu kondisi terpenuhi',
  none: 'Tidak ada kondisi terpenuhi'
}

const VALID_MATCH_MODES = new Set(['all', 'any', 'none'])
const VALID_OPERATORS = new Set(Object.keys(OPERATOR_LABELS))

function makeFilterId(prefix = 'flt') {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`
}

export function createFilterRule(overrides = {}) {
  const rawProp = typeof overrides.property === 'string' && overrides.property ? overrides.property : 'topic'
  const property = VALID_FILTER_PROPERTIES.has(rawProp) ? rawProp : 'topic'
  const defaultOp = getDefaultOperatorForPropertyId(property)
  return {
    id: overrides.id ? String(overrides.id) : makeFilterId('rule'),
    type: 'rule',
    property,
    operator: VALID_OPERATORS.has(overrides.operator) ? overrides.operator : defaultOp,
    value: overrides.value !== undefined && overrides.value !== null ? String(overrides.value) : ''
  }
}

export function createFilterGroup(overrides = {}) {
  return {
    id: overrides.id ? String(overrides.id) : makeFilterId('grp'),
    type: 'group',
    match: VALID_MATCH_MODES.has(overrides.match) ? overrides.match : 'all',
    items: Array.isArray(overrides.items) ? overrides.items : []
  }
}

export function createDefaultGraphFilter() {
  return {
    id: 'root',
    type: 'group',
    match: 'all',
    items: []
  }
}

export function migrateLegacyFieldFilter(fieldName) {
  const clean = String(fieldName || '').trim()
  if (!clean) return createDefaultGraphFilter()
  return {
    id: 'root',
    type: 'group',
    match: 'all',
    items: [
      createFilterRule({
        property: 'field',
        operator: 'is',
        value: clean
      })
    ]
  }
}

export function operatorRequiresValue(operator) {
  return !VALUE_LESS_OPERATORS.has(String(operator || ''))
}

export function isFilterRuleActive(rule) {
  if (!rule || rule.type !== 'rule') return false
  if (!operatorRequiresValue(rule.operator)) return true
  return String(rule.value ?? '').trim() !== ''
}

export function countActiveFilterRules(node) {
  if (!node || typeof node !== 'object') return 0
  if (node.type === 'rule') {
    return isFilterRuleActive(node) ? 1 : 0
  }
  if (node.type === 'group' && Array.isArray(node.items)) {
    let total = 0
    for (const child of node.items) {
      total += countActiveFilterRules(child)
    }
    return total
  }
  return 0
}

export function countTotalFilterRules(node) {
  if (!node || typeof node !== 'object') return 0
  if (node.type === 'rule') return 1
  if (node.type === 'group' && Array.isArray(node.items)) {
    let total = 0
    for (const child of node.items) {
      total += countTotalFilterRules(child)
    }
    return total
  }
  return 0
}

export function getSingleActiveFieldFilter(group, fields = []) {
  if (!group || group.type !== 'group' || group.match !== 'all') return ''
  const activeItems = (group.items || []).filter((item) =>
    item?.type === 'rule' ? isFilterRuleActive(item) : countActiveFilterRules(item) > 0
  )
  if (activeItems.length !== 1) return ''
  const only = activeItems[0]
  if (only.type !== 'rule' || only.property !== 'field' || only.operator !== 'is') return ''
  const rawVal = String(only.value || '').trim()
  if (!rawVal) return ''
  const lower = rawVal.toLowerCase()
  const matchedField = Array.isArray(fields)
    ? fields.find((f) => String(f?.name || '').trim().toLowerCase() === lower)
    : null
  return matchedField ? matchedField.name : rawVal
}

export function getOperatorsForPropertyType(propType) {
  switch (propType) {
    case 'topic':
      return [
        'contains',
        'does_not_contain',
        'is',
        'is_not',
        'starts_with',
        'ends_with',
        'links_to',
        'linked_from'
      ]
    case 'field':
      return ['is', 'is_not', 'contains', 'does_not_contain', 'is_empty', 'is_not_empty']
    case 'enum':
      return ['is', 'is_not']
    case 'number':
      return ['gte', 'lte', 'gt', 'lt', 'eq', 'neq']
    case 'checkbox':
      return ['is_true', 'is_false']
    case 'text':
    default:
      return [
        'contains',
        'does_not_contain',
        'is',
        'is_not',
        'starts_with',
        'ends_with',
        'is_empty',
        'is_not_empty'
      ]
  }
}

export function getDefaultOperatorForPropertyType(propType) {
  if (propType === 'topic') return 'contains'
  if (propType === 'field' || propType === 'enum') return 'is'
  if (propType === 'number') return 'gte'
  if (propType === 'checkbox') return 'is_true'
  return 'contains'
}

function getDefaultOperatorForPropertyId(propId) {
  if (propId === 'field' || propId === 'status' || propId === 'level') return 'is'
  if (
    propId === 'progress' ||
    propId === 'notesCount' ||
    propId === 'solvedPracticeCount' ||
    propId === 'totalPracticeCount' ||
    propId === 'completedReferencesCount'
  ) {
    return 'gte'
  }
  if (propId === 'hasNotes' || propId === 'completed') return 'is_true'
  return 'contains'
}

export function getFilterableProperties(nodes = [], fields = []) {
  const topicSuggestions = new Set()
  const fieldSuggestions = new Set()
  const groupSuggestions = new Set()
  const levelSuggestions = new Set(Object.values(UNDERSTANDING_LEVEL_LABELS))

  for (const f of Array.isArray(fields) ? fields : []) {
    const name = String(typeof f === 'string' ? f : f?.name || '').trim()
    if (name) fieldSuggestions.add(name)
  }

  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node) continue
    if (node.title) topicSuggestions.add(String(node.title))
    if (node.field) fieldSuggestions.add(String(node.field))
    if (node.group) groupSuggestions.add(String(node.group))
    if (node.levelLabel) levelSuggestions.add(String(node.levelLabel))
  }

  return [
    {
      id: 'topic',
      key: 'topic',
      label: 'Topik',
      type: 'topic',
      builtIn: true,
      suggestions: Array.from(topicSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'field',
      key: 'field',
      label: 'Bidang',
      type: 'field',
      builtIn: true,
      suggestions: Array.from(fieldSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'group',
      key: 'group',
      label: 'Modul / Grup',
      type: 'text',
      builtIn: true,
      suggestions: Array.from(groupSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'status',
      key: 'status',
      label: 'Status Progres',
      type: 'enum',
      builtIn: true,
      suggestions: [
        UNDERSTANDING_STATUS_LABELS.completed,
        UNDERSTANDING_STATUS_LABELS.in_progress,
        UNDERSTANDING_STATUS_LABELS.not_started
      ]
    },
    {
      id: 'level',
      key: 'level',
      label: 'Tingkat',
      type: 'enum',
      builtIn: true,
      suggestions: Array.from(levelSuggestions)
    },
    {
      id: 'progress',
      key: 'progress',
      label: 'Progres (%)',
      type: 'number',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'notesCount',
      key: 'notesCount',
      label: 'Jumlah Catatan',
      type: 'number',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'solvedPracticeCount',
      key: 'solvedPracticeCount',
      label: 'Latihan Selesai',
      type: 'number',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'totalPracticeCount',
      key: 'totalPracticeCount',
      label: 'Total Latihan',
      type: 'number',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'completedReferencesCount',
      key: 'completedReferencesCount',
      label: 'Referensi Selesai',
      type: 'number',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'hasNotes',
      key: 'hasNotes',
      label: 'Memiliki Catatan',
      type: 'checkbox',
      builtIn: true,
      suggestions: []
    },
    {
      id: 'completed',
      key: 'completed',
      label: 'Tuntas',
      type: 'checkbox',
      builtIn: true,
      suggestions: []
    }
  ]
}

export function buildLinkAdjacency(links = []) {
  const outgoing = new Map()
  const incoming = new Map()

  const addDir = (map, fromId, toId) => {
    let set = map.get(fromId)
    if (!set) {
      set = new Set()
      map.set(fromId, set)
    }
    set.add(toId)
  }

  for (const link of Array.isArray(links) ? links : []) {
    if (!link || link.isImplicitClusterLink) continue
    const sId = typeof link.source === 'object' ? link.source?.id : link.source
    const tId = typeof link.target === 'object' ? link.target?.id : link.target
    if (!sId || !tId) continue
    addDir(outgoing, sId, tId)
    addDir(incoming, tId, sId)
    if (link.bidirectional) {
      addDir(outgoing, tId, sId)
      addDir(incoming, sId, tId)
    }
  }

  return { outgoing, incoming }
}

function getPropertyRawValue(node, propId) {
  if (!node) return undefined
  switch (propId) {
    case 'topic':
      return node.title || ''
    case 'field':
      return node.field || ''
    case 'group':
      return node.group || ''
    case 'level':
      return node.levelLabel || node.level || ''
    case 'status':
      return node.statusLabel || node.status || ''
    case 'progress':
      return Number(node.progressPct ?? 0)
    case 'notesCount':
      return Number(node.notesCount ?? 0)
    case 'solvedPracticeCount':
      return Number(node.solvedPracticeCount ?? 0)
    case 'totalPracticeCount':
      return Number(node.totalPracticeCount ?? 0)
    case 'completedReferencesCount':
      return Number(node.completedReferencesCount ?? 0)
    case 'hasNotes':
      return Boolean(node.hasNotes || (node.notesCount || 0) > 0)
    case 'completed':
      return Boolean(node.completed || node.status === 'completed')
    default:
      return undefined
  }
}

function isEmptyRawValue(raw) {
  if (raw === undefined || raw === null) return true
  if (Array.isArray(raw)) return raw.filter((v) => String(v ?? '').trim() !== '').length === 0
  return String(raw).trim() === ''
}

function nodeMatchesTopicQuery(targetNode, cleanQuery) {
  if (!targetNode || !cleanQuery) return false
  const candidates = [targetNode.title, targetNode.group]
  for (const c of candidates) {
    const lower = String(c || '').trim().toLowerCase()
    if (!lower) continue
    if (lower === cleanQuery || lower.includes(cleanQuery)) return true
  }
  return false
}

function evaluateStringCompare(candidateStr, op, queryLower) {
  const lower = String(candidateStr || '').trim().toLowerCase()
  switch (op) {
    case 'is':
      return lower === queryLower
    case 'is_not':
      return lower !== queryLower
    case 'contains':
      return lower.includes(queryLower)
    case 'does_not_contain':
      return !lower.includes(queryLower)
    case 'starts_with':
      return lower.startsWith(queryLower)
    case 'ends_with':
      return lower.endsWith(queryLower)
    default:
      return true
  }
}

function normalizeStatusQuery(rawQuery) {
  const lower = String(rawQuery || '').trim().toLowerCase()
  if (lower === 'completed' || lower === 'selesai' || lower === 'tuntas') {
    return UNDERSTANDING_STATUS_LABELS.completed.toLowerCase()
  }
  if (lower === 'in_progress' || lower === 'sedang dipelajari' || lower === 'berjalan') {
    return UNDERSTANDING_STATUS_LABELS.in_progress.toLowerCase()
  }
  if (lower === 'not_started' || lower === 'belum dimulai') {
    return UNDERSTANDING_STATUS_LABELS.not_started.toLowerCase()
  }
  return lower
}

export function evaluateFilterRule(node, rule, context = {}) {
  if (!rule || rule.type !== 'rule') return true
  if (!isFilterRuleActive(rule)) return true

  const propId = rule.property || 'topic'
  if (!VALID_FILTER_PROPERTIES.has(propId)) return true
  const op = rule.operator || 'contains'
  const queryRaw = String(rule.value ?? '').trim()
  const queryLower = propId === 'status' ? normalizeStatusQuery(queryRaw) : queryRaw.toLowerCase()

  if (propId === 'topic' && (op === 'links_to' || op === 'linked_from')) {
    if (!queryLower) return true
    const adjacency = context.adjacency || { outgoing: new Map(), incoming: new Map() }
    const nodeById = context.nodeById || new Map()
    const peerIds =
      op === 'links_to' ? adjacency.outgoing.get(node.id) : adjacency.incoming.get(node.id)
    if (!peerIds || peerIds.size === 0) return false
    for (const peerId of peerIds) {
      const peerNode = nodeById.get(peerId)
      if (nodeMatchesTopicQuery(peerNode, queryLower)) return true
    }
    return false
  }

  const raw = getPropertyRawValue(node, propId)

  if (op === 'is_empty') return isEmptyRawValue(raw)
  if (op === 'is_not_empty') return !isEmptyRawValue(raw)

  if (op === 'is_true') {
    return raw === true || String(raw).trim().toLowerCase() === 'true'
  }
  if (op === 'is_false') {
    if (raw === undefined || raw === null || raw === '') return false
    return raw === false || String(raw).trim().toLowerCase() === 'false'
  }

  if (op === 'eq' || op === 'neq' || op === 'gt' || op === 'gte' || op === 'lt' || op === 'lte') {
    const targetNum = Number(queryRaw)
    if (!Number.isFinite(targetNum)) return false
    if (raw === undefined || raw === null || raw === '' || typeof raw === 'boolean') {
      return op === 'neq'
    }
    const valNum = Number(raw)
    if (!Number.isFinite(valNum)) return op === 'neq'
    if (op === 'eq') return valNum === targetNum
    if (op === 'neq') return valNum !== targetNum
    if (op === 'gt') return valNum > targetNum
    if (op === 'gte') return valNum >= targetNum
    if (op === 'lt') return valNum < targetNum
    if (op === 'lte') return valNum <= targetNum
  }

  if (raw === undefined || raw === null) {
    return op === 'does_not_contain' || op === 'is_not'
  }

  return evaluateStringCompare(String(raw), op, queryLower)
}

export function evaluateGraphFilter(node, filterTree, context = {}) {
  if (!filterTree || typeof filterTree !== 'object') return true
  if (filterTree.type === 'rule') {
    return evaluateFilterRule(node, filterTree, context)
  }
  if (filterTree.type !== 'group') return true

  const activeChildren = (Array.isArray(filterTree.items) ? filterTree.items : []).filter((child) => {
    if (!child || typeof child !== 'object') return false
    if (child.type === 'rule') return isFilterRuleActive(child)
    if (child.type === 'group') return countActiveFilterRules(child) > 0
    return false
  })

  if (activeChildren.length === 0) return true

  const match = VALID_MATCH_MODES.has(filterTree.match) ? filterTree.match : 'all'
  if (match === 'all') {
    return activeChildren.every((child) => evaluateGraphFilter(node, child, context))
  }
  if (match === 'any') {
    return activeChildren.some((child) => evaluateGraphFilter(node, child, context))
  }
  return !activeChildren.some((child) => evaluateGraphFilter(node, child, context))
}

export function filterGraphData(nodes = [], links = [], filterTree = null) {
  const nodeList = Array.isArray(nodes) ? nodes : []
  const linkList = Array.isArray(links) ? links : []
  if (!filterTree || countActiveFilterRules(filterTree) === 0) {
    return {
      nodes: nodeList,
      links: linkList
    }
  }

  const nodeById = new Map(nodeList.map((n) => [n.id, n]))
  const adjacency = buildLinkAdjacency(linkList)
  const context = { nodeById, adjacency }

  const filteredNodes = nodeList.filter((n) => evaluateGraphFilter(n, filterTree, context))
  const allowedIds = new Set(filteredNodes.map((n) => n.id))
  const filteredLinks = linkList.filter((l) => {
    const sId = typeof l.source === 'object' ? l.source?.id : l.source
    const tId = typeof l.target === 'object' ? l.target?.id : l.target
    return allowedIds.has(sId) && allowedIds.has(tId)
  })

  return {
    nodes: filteredNodes,
    links: filteredLinks
  }
}

export function sanitizeGraphFilterTree(raw, depth = 0) {
  if (!raw || typeof raw !== 'object' || depth > GRAPH_FILTER_MAX_DEPTH) {
    return depth === 0 ? createDefaultGraphFilter() : null
  }
  if (raw.type === 'rule') {
    const prop = typeof raw.property === 'string' ? raw.property.trim().slice(0, 128) : ''
    if (!prop || isForbiddenYamlKey(prop) || !VALID_FILTER_PROPERTIES.has(prop)) {
      return null
    }
    const op = VALID_OPERATORS.has(raw.operator) ? raw.operator : getDefaultOperatorForPropertyId(prop)
    const value =
      raw.value !== undefined && raw.value !== null ? String(raw.value).slice(0, 240) : ''
    return {
      id: raw.id ? String(raw.id).slice(0, 48) : makeFilterId('rule'),
      type: 'rule',
      property: prop,
      operator: op,
      value
    }
  }

  const match = VALID_MATCH_MODES.has(raw.match) ? raw.match : 'all'
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, GRAPH_FILTER_MAX_ITEMS) : []
  const items = []
  for (const child of rawItems) {
    if (!child || typeof child !== 'object') continue
    if (child.type === 'group' && depth >= GRAPH_FILTER_MAX_DEPTH) continue
    const clean = sanitizeGraphFilterTree(child, depth + 1)
    if (clean) items.push(clean)
  }
  return {
    id: depth === 0 ? 'root' : raw.id ? String(raw.id).slice(0, 48) : makeFilterId('grp'),
    type: 'group',
    match,
    items
  }
}

import { isForbiddenYamlKey } from '../../../../main/utils/yamlLite.js'
import { inferPropertyType } from '../markdown/noteProperties.js'

export const GRAPH_FILTER_MAX_DEPTH = 4
export const GRAPH_FILTER_MAX_ITEMS = 40

const VALUE_LESS_OPERATORS = new Set(['is_empty', 'is_not_empty', 'is_true', 'is_false'])

export const OPERATOR_LABELS = {
  links_to: 'terhubung ke',
  linked_from: 'dihubungkan dari',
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
  is_true: 'dicentang',
  is_false: 'tidak dicentang',
  before: 'sebelum',
  after: 'setelah'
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
  const property = typeof overrides.property === 'string' && overrides.property ? overrides.property : 'file'
  const defaultOp = property === 'file' ? 'links_to' : property === 'field' ? 'is' : 'contains'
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
    case 'file':
      return [
        'links_to',
        'linked_from',
        'contains',
        'does_not_contain',
        'is',
        'is_not',
        'starts_with',
        'ends_with'
      ]
    case 'field':
      return ['is', 'is_not', 'contains', 'does_not_contain', 'is_empty', 'is_not_empty']
    case 'list':
      return ['contains', 'does_not_contain', 'is_empty', 'is_not_empty']
    case 'number':
      return ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty']
    case 'checkbox':
      return ['is_true', 'is_false', 'is_empty', 'is_not_empty']
    case 'date':
      return ['is', 'is_not', 'before', 'after', 'is_empty', 'is_not_empty']
    case 'folder':
    case 'path':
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
  if (propType === 'file') return 'links_to'
  if (propType === 'field') return 'is'
  if (propType === 'number') return 'eq'
  if (propType === 'checkbox') return 'is_true'
  if (propType === 'date') return 'is'
  return 'contains'
}

export function getFilterableProperties(nodes = [], fields = []) {
  const fileSuggestions = new Set()
  const folderSuggestions = new Set()
  const pathSuggestions = new Set()
  const fieldSuggestions = new Set()
  const tagSuggestions = new Set()
  const aliasSuggestions = new Set()

  for (const f of Array.isArray(fields) ? fields : []) {
    const name = String(f?.name || '').trim()
    if (name) fieldSuggestions.add(name)
  }

  const customMap = new Map()

  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node) continue
    if (node.title) fileSuggestions.add(String(node.title))
    if (node.folder) folderSuggestions.add(String(node.folder))
    if (node.relativePath) pathSuggestions.add(String(node.relativePath))
    if (node.field) fieldSuggestions.add(String(node.field))
    for (const t of Array.isArray(node.tags) ? node.tags : []) {
      const clean = String(t || '').trim()
      if (clean) tagSuggestions.add(clean)
    }
    for (const a of Array.isArray(node.aliases) ? node.aliases : []) {
      const clean = String(a || '').trim()
      if (clean) aliasSuggestions.add(clean)
    }

    const props = node.properties && typeof node.properties === 'object' ? node.properties : null
    if (!props) continue
    for (const [rawKey, rawVal] of Object.entries(props)) {
      if (!rawKey || isForbiddenYamlKey(rawKey)) continue
      const lower = rawKey.toLowerCase()
      if (lower === 'tags' || lower === 'aliases') continue
      let entry = customMap.get(lower)
      if (!entry) {
        entry = {
          id: `prop:${rawKey}`,
          key: rawKey,
          label: rawKey,
          type: inferPropertyType(rawKey, rawVal),
          builtIn: false,
          suggestions: new Set()
        }
        customMap.set(lower, entry)
      } else {
        const inferred = inferPropertyType(rawKey, rawVal)
        if (entry.type === 'text' && inferred !== 'text') {
          entry.type = inferred
        }
      }
      if (Array.isArray(rawVal)) {
        for (const item of rawVal) {
          const clean = String(item ?? '').trim()
          if (clean) entry.suggestions.add(clean)
        }
      } else if (rawVal !== null && rawVal !== undefined && typeof rawVal !== 'boolean') {
        const clean = String(rawVal).trim()
        if (clean) entry.suggestions.add(clean)
      }
    }
  }

  const builtIns = [
    {
      id: 'file',
      key: 'file',
      label: 'Catatan (file)',
      type: 'file',
      builtIn: true,
      suggestions: Array.from(fileSuggestions).sort((a, b) => a.localeCompare(b))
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
      id: 'folder',
      key: 'folder',
      label: 'Folder',
      type: 'folder',
      builtIn: true,
      suggestions: Array.from(folderSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'path',
      key: 'path',
      label: 'Path',
      type: 'path',
      builtIn: true,
      suggestions: Array.from(pathSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'tags',
      key: 'tags',
      label: 'Topik (tags)',
      type: 'list',
      builtIn: true,
      suggestions: Array.from(tagSuggestions).sort((a, b) => a.localeCompare(b))
    },
    {
      id: 'aliases',
      key: 'aliases',
      label: 'Aliases',
      type: 'list',
      builtIn: true,
      suggestions: Array.from(aliasSuggestions).sort((a, b) => a.localeCompare(b))
    }
  ]

  const customs = Array.from(customMap.values())
    .map((entry) => ({
      id: entry.id,
      key: entry.key,
      label: entry.label,
      type: entry.type,
      builtIn: false,
      suggestions: Array.from(entry.suggestions).sort((a, b) => a.localeCompare(b))
    }))
    .sort((a, b) => a.label.localeCompare(b.label))

  return [...builtIns, ...customs]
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
  if (propId === 'file') {
    return node.title || String(node.fileName || '').replace(/\.(?:md|markdown)$/i, '') || node.id || ''
  }
  if (propId === 'folder') {
    return node.folder || ''
  }
  if (propId === 'path') {
    return node.relativePath || node.id || ''
  }
  if (propId === 'field') {
    return node.field || ''
  }
  if (propId === 'tags') {
    return Array.isArray(node.tags) ? node.tags : []
  }
  if (propId === 'aliases') {
    if (Array.isArray(node.aliases)) return node.aliases
    return node.properties?.aliases
  }
  if (String(propId).startsWith('prop:')) {
    const key = propId.slice(5)
    if (!key || isForbiddenYamlKey(key)) return undefined
    const props = node.properties && typeof node.properties === 'object' ? node.properties : null
    if (!props) return undefined
    if (Object.prototype.hasOwnProperty.call(props, key)) {
      return props[key]
    }
    const lower = key.toLowerCase()
    for (const [k, v] of Object.entries(props)) {
      if (k.toLowerCase() === lower) return v
    }
  }
  return undefined
}

function isEmptyRawValue(raw) {
  if (raw === undefined || raw === null) return true
  if (Array.isArray(raw)) return raw.filter((v) => String(v ?? '').trim() !== '').length === 0
  return String(raw).trim() === ''
}

function normalizeLinkQuery(rawQuery) {
  return String(rawQuery || '')
    .trim()
    .replace(/^\[\[/, '')
    .replace(/\]\]$/, '')
    .split('|')[0]
    .split('#')[0]
    .replace(/\.(?:md|markdown)$/i, '')
    .trim()
    .toLowerCase()
}

function nodeMatchesLinkQuery(targetNode, cleanQuery) {
  if (!targetNode || !cleanQuery) return false
  const candidates = [
    targetNode.title,
    String(targetNode.fileName || '').replace(/\.(?:md|markdown)$/i, ''),
    String(targetNode.relativePath || '').replace(/\.(?:md|markdown)$/i, ''),
    String(targetNode.id || '').replace(/\.(?:md|markdown)$/i, '')
  ]
  if (Array.isArray(targetNode.aliases)) {
    for (const a of targetNode.aliases) {
      candidates.push(a)
    }
  }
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

export function evaluateFilterRule(node, rule, context = {}) {
  if (!rule || rule.type !== 'rule') return true
  if (!isFilterRuleActive(rule)) return true

  const propId = rule.property || 'file'
  const op = rule.operator || 'contains'
  const queryRaw = String(rule.value ?? '').trim()
  const queryLower = queryRaw.toLowerCase()

  if (propId === 'file' && (op === 'links_to' || op === 'linked_from')) {
    const cleanQ = normalizeLinkQuery(queryRaw)
    if (!cleanQ) return true
    const adjacency = context.adjacency || { outgoing: new Map(), incoming: new Map() }
    const nodeById = context.nodeById || new Map()
    const peerIds =
      op === 'links_to' ? adjacency.outgoing.get(node.id) : adjacency.incoming.get(node.id)
    if (!peerIds || peerIds.size === 0) return false
    for (const peerId of peerIds) {
      const peerNode = nodeById.get(peerId)
      if (nodeMatchesLinkQuery(peerNode, cleanQ)) return true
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

  if (op === 'before' || op === 'after') {
    const valStr = String(raw ?? '').trim().slice(0, 10)
    const targetDate = queryRaw.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valStr) || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
      return false
    }
    return op === 'before' ? valStr < targetDate : valStr > targetDate
  }

  if (Array.isArray(raw)) {
    const items = raw.map((item) => String(item ?? '').trim()).filter(Boolean)
    if (op === 'contains' || op === 'is' || op === 'starts_with' || op === 'ends_with') {
      return items.some((item) => evaluateStringCompare(item, op, queryLower))
    }
    if (op === 'does_not_contain' || op === 'is_not') {
      const inverseOp = op === 'does_not_contain' ? 'contains' : 'is'
      return !items.some((item) => evaluateStringCompare(item, inverseOp, queryLower))
    }
    return false
  }

  if (propId === 'file') {
    const candidates = [
      node.title,
      String(node.fileName || '').replace(/\.(?:md|markdown)$/i, '')
    ].filter(Boolean)
    if (op === 'does_not_contain' || op === 'is_not') {
      const posOp = op === 'does_not_contain' ? 'contains' : 'is'
      return !candidates.some((c) => evaluateStringCompare(c, posOp, queryLower))
    }
    return candidates.some((c) => evaluateStringCompare(c, op, queryLower))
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
  // 'none'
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
    const prop = typeof raw.property === 'string' ? raw.property.trim().slice(0, 128) : 'file'
    if (prop.startsWith('prop:') && isForbiddenYamlKey(prop.slice(5))) {
      return null
    }
    const op = VALID_OPERATORS.has(raw.operator) ? raw.operator : 'contains'
    const value =
      raw.value !== undefined && raw.value !== null ? String(raw.value).slice(0, 240) : ''
    return {
      id: raw.id ? String(raw.id).slice(0, 48) : makeFilterId('rule'),
      type: 'rule',
      property: prop || 'file',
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

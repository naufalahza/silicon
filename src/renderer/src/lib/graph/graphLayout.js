/**
 * Helper geometri murni untuk tata letak klaster & inisialisasi posisi Graph View (`d3-force`).
 * Diekstrak dari WorkspaceGraphView.svelte agar mudah diuji dan tidak membebani komponen UI.
 */

import { FIELD_COLOR_PRESETS, hexToRgbString } from '../fieldColors.js'
import { isForbiddenYamlKey } from '../../../../main/utils/yamlLite.js'

const STANDALONE_OFFSETS = [
  { x: -120, y: -70 },
  { x: -200, y: 80 },
  { x: -240, y: -20 },
  { x: -150, y: 155 }
]

const CLUSTER_RING_OFFSETS = [
  { x: 110, y: -20 },
  { x: -50, y: -110 },
  { x: 190, y: -155 },
  { x: -125, y: 30 },
  { x: -235, y: 145 }
]

export function computeFieldCenters(fieldList = []) {
  const map = new Map()
  if (!Array.isArray(fieldList) || fieldList.length === 0) return map

  if (fieldList.length === 1) {
    map.set(fieldList[0].name, { x: 110, y: 10 })
    return map
  }

  const radius = Math.min(340, 175 + fieldList.length * 32)
  fieldList.forEach((f, idx) => {
    const angle = (idx / fieldList.length) * Math.PI * 2 - Math.PI / 4
    map.set(f.name, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * 0.78
    })
  })
  return map
}

export function prepareForceGraphData(nodesData = [], linksData = [], fieldList = [], prevNodes = []) {
  const prevPos = new Map(
    (Array.isArray(prevNodes) ? prevNodes : []).map((n) => [n.id, { x: n.x, y: n.y }])
  )
  const fieldCenters = computeFieldCenters(fieldList)

  let standaloneIdx = 0
  const fieldMemberCounter = new Map()

  const preparedNodes = (Array.isArray(nodesData) ? nodesData : []).map((n) => {
    const existing = prevPos.get(n.id)
    if (existing && Number.isFinite(existing.x) && Number.isFinite(existing.y)) {
      return { ...n, x: existing.x, y: existing.y }
    }

    if (n.field && fieldCenters.has(n.field)) {
      const center = fieldCenters.get(n.field)
      const idxInField = fieldMemberCounter.get(n.field) || 0
      fieldMemberCounter.set(n.field, idxInField + 1)
      const preset =
        CLUSTER_RING_OFFSETS[idxInField % CLUSTER_RING_OFFSETS.length] || {
          x: Math.cos(idxInField) * 90,
          y: Math.sin(idxInField) * 90
        }
      return {
        ...n,
        x: center.x + preset.x,
        y: center.y + preset.y
      }
    }

    const preset = STANDALONE_OFFSETS[standaloneIdx % STANDALONE_OFFSETS.length]
    standaloneIdx += 1
    return {
      ...n,
      x: preset.x,
      y: preset.y
    }
  })

  const preparedLinks = (Array.isArray(linksData) ? linksData : []).map((l) => ({
    ...l,
    source: l.source,
    target: l.target
  }))

  return {
    preparedNodes,
    preparedLinks,
    fieldCenters
  }
}

function computeEllipseForNodes(name, memberNodes, color, extra = {}) {
  const count = memberNodes.length
  let sumX = 0
  let sumY = 0
  for (const n of memberNodes) {
    sumX += n.x
    sumY += n.y
  }
  const cx = sumX / count
  const cy = sumY / count

  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const n of memberNodes) {
    const dx = n.x - cx
    const dy = n.y - cy
    sxx += dx * dx
    syy += dy * dy
    sxy += dx * dy
  }
  sxx /= count
  syy /= count
  sxy /= count

  const angleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  const angleDeg = (angleRad * 180) / Math.PI
  const cosA = Math.cos(-angleRad)
  const sinA = Math.sin(-angleRad)

  let maxAlong = 70
  let maxPerp = 55
  for (const n of memberNodes) {
    const dx = n.x - cx
    const dy = n.y - cy
    const rx = Math.abs(dx * cosA - dy * sinA)
    const ry = Math.abs(dx * sinA + dy * cosA)
    if (rx > maxAlong) maxAlong = rx
    if (ry > maxPerp) maxPerp = ry
  }

  const rx = maxAlong + 95
  const ry = Math.max(115, maxPerp + 85)

  const words = String(name || '').split(/\s+/)
  let line1 = name
  let line2 = ''
  if (words.length >= 3) {
    const mid = Math.ceil(words.length / 2)
    line1 = words.slice(0, mid).join(' ')
    line2 = words.slice(mid).join(' ')
  }

  return {
    name,
    cx,
    cy,
    rx,
    ry,
    angleDeg,
    color,
    line1,
    line2,
    nodeCount: count,
    ...extra
  }
}

export function computeFieldClusters({
  fields = [],
  simNodes = [],
  selectedFieldFilter = '',
  getFieldColor = () => ({ hex: '#61AFEF' })
} = {}) {
  const result = []
  const activeFilterLower = String(selectedFieldFilter || '').trim().toLowerCase()
  const visibleFields = activeFilterLower
    ? fields.filter((f) => String(f?.name || '').trim().toLowerCase() === activeFilterLower)
    : fields

  for (const f of visibleFields) {
    const memberNodes = simNodes.filter(
      (n) => n.field === f.name && Number.isFinite(n.x) && Number.isFinite(n.y)
    )
    if (memberNodes.length === 0) continue
    result.push(computeEllipseForNodes(f.name, memberNodes, getFieldColor(f.name)))
  }

  return result
}

export function getGroupableProperties(nodes = []) {
  const builtIns = [
    { id: 'field', label: 'Bidang' },
    { id: 'folder', label: 'Folder' },
    { id: 'tags', label: 'Topik (tags)' },
    { id: 'aliases', label: 'Aliases' }
  ]

  const customKeys = new Map()
  for (const node of Array.isArray(nodes) ? nodes : []) {
    const props = node?.properties && typeof node.properties === 'object' ? node.properties : null
    if (!props) continue
    for (const key of Object.keys(props)) {
      if (!key || isForbiddenYamlKey(key)) continue
      const lower = key.toLowerCase()
      if (lower === 'tags' || lower === 'aliases') continue
      if (!customKeys.has(lower)) {
        customKeys.set(lower, key)
      }
    }
  }

  const customs = Array.from(customKeys.values())
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map((key) => ({ id: `prop:${key}`, label: key }))

  return [...builtIns, ...customs]
}

export function getNodeGroupKey(node, groupByProperty = '') {
  const prop = String(groupByProperty || '').trim()
  if (!prop || !node) return ''

  if (prop === 'field') {
    return String(node.field || '').trim()
  }
  if (prop === 'folder') {
    return String(node.folder || '').trim()
  }
  if (prop === 'tags') {
    if (!Array.isArray(node.tags)) return ''
    const first = node.tags.find((t) => String(t || '').trim())
    return first ? String(first).trim() : ''
  }
  if (prop === 'aliases') {
    const list = Array.isArray(node.aliases)
      ? node.aliases
      : Array.isArray(node.properties?.aliases)
        ? node.properties.aliases
        : []
    const first = list.find((a) => String(a || '').trim())
    return first ? String(first).trim() : ''
  }
  if (prop.startsWith('prop:')) {
    const key = prop.slice(5)
    if (!key || isForbiddenYamlKey(key)) return ''
    const props = node.properties && typeof node.properties === 'object' ? node.properties : null
    if (!props) return ''
    let raw
    if (Object.prototype.hasOwnProperty.call(props, key)) {
      raw = props[key]
    } else {
      const lower = key.toLowerCase()
      for (const [k, v] of Object.entries(props)) {
        if (k.toLowerCase() === lower) {
          raw = v
          break
        }
      }
    }
    if (raw === undefined || raw === null) return ''
    if (typeof raw === 'boolean') return raw ? 'Ya (true)' : 'Tidak (false)'
    if (Array.isArray(raw)) {
      const first = raw.find((item) => String(item ?? '').trim() !== '')
      return first !== undefined ? String(first).trim() : ''
    }
    return String(raw).trim()
  }

  return ''
}

export function sortGroupKeys(keys = [], direction = 'asc') {
  const unique = Array.from(new Set(keys.filter(Boolean)))
  unique.sort((a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }))
  if (direction === 'desc') {
    unique.reverse()
  }
  return unique
}

export function computeGroupColorMap(
  groupKeys = [],
  groupByProperty = '',
  getFieldColor = () => ({ hex: '#61AFEF', rgb: '97, 175, 239' })
) {
  const colorMap = new Map()
  if (groupByProperty === 'field') {
    for (const key of groupKeys) {
      const c = getFieldColor(key)
      colorMap.set(key, {
        hex: c?.hex || '#61AFEF',
        rgb: c?.rgb || hexToRgbString(c?.hex || '#61AFEF')
      })
    }
    return colorMap
  }

  groupKeys.forEach((key, idx) => {
    const preset = FIELD_COLOR_PRESETS[idx % FIELD_COLOR_PRESETS.length] || FIELD_COLOR_PRESETS[0]
    colorMap.set(key, {
      hex: preset.hex,
      rgb: hexToRgbString(preset.hex)
    })
  })
  return colorMap
}

export function prepareGroupedForceData(
  nodesData = [],
  linksData = [],
  groupBy = { property: 'field', direction: 'asc' },
  fields = [],
  prevNodes = [],
  getFieldColor = () => ({ hex: '#61AFEF', rgb: '97, 175, 239' })
) {
  const prop = String(groupBy?.property || '').trim()
  const direction = groupBy?.direction === 'desc' ? 'desc' : 'asc'
  const prevPos = new Map(
    (Array.isArray(prevNodes) ? prevNodes : []).map((n) => [n.id, { x: n.x, y: n.y }])
  )

  const nodeGroupMap = new Map()
  const rawKeys = []
  if (prop === 'field') {
    for (const f of Array.isArray(fields) ? fields : []) {
      if (f?.name) rawKeys.push(String(f.name).trim())
    }
  }
  for (const n of Array.isArray(nodesData) ? nodesData : []) {
    const key = prop ? getNodeGroupKey(n, prop) : ''
    if (key) {
      nodeGroupMap.set(n.id, key)
      rawKeys.push(key)
    }
  }

  const sortedKeys = prop ? sortGroupKeys(rawKeys, direction) : []
  const groupCenters = computeFieldCenters(sortedKeys.map((name) => ({ name })))
  const groupColorMap = computeGroupColorMap(sortedKeys, prop, getFieldColor)

  let standaloneIdx = 0
  const groupMemberCounter = new Map()

  const preparedNodes = (Array.isArray(nodesData) ? nodesData : []).map((n) => {
    const groupKey = nodeGroupMap.get(n.id) || ''
    const existing = prevPos.get(n.id)
    if (existing && Number.isFinite(existing.x) && Number.isFinite(existing.y)) {
      return { ...n, x: existing.x, y: existing.y, _groupKey: groupKey }
    }

    if (groupKey && groupCenters.has(groupKey)) {
      const center = groupCenters.get(groupKey)
      const idxInGroup = groupMemberCounter.get(groupKey) || 0
      groupMemberCounter.set(groupKey, idxInGroup + 1)
      const preset =
        CLUSTER_RING_OFFSETS[idxInGroup % CLUSTER_RING_OFFSETS.length] || {
          x: Math.cos(idxInGroup) * 90,
          y: Math.sin(idxInGroup) * 90
        }
      return {
        ...n,
        _groupKey: groupKey,
        x: center.x + preset.x,
        y: center.y + preset.y
      }
    }

    const preset = STANDALONE_OFFSETS[standaloneIdx % STANDALONE_OFFSETS.length]
    standaloneIdx += 1
    return {
      ...n,
      _groupKey: groupKey,
      x: preset.x,
      y: preset.y
    }
  })

  const preparedLinks = (Array.isArray(linksData) ? linksData : []).map((l) => ({
    ...l,
    source: l.source,
    target: l.target
  }))

  return {
    preparedNodes,
    preparedLinks,
    groupCenters,
    nodeGroupMap,
    groupColorMap,
    sortedKeys
  }
}

export function computeNodeGroups({
  simNodes = [],
  groupBy = { property: 'field', direction: 'asc' },
  getFieldColor = () => ({ hex: '#61AFEF', rgb: '97, 175, 239' })
} = {}) {
  const prop = String(groupBy?.property || '').trim()
  if (!prop) return []
  const direction = groupBy?.direction === 'desc' ? 'desc' : 'asc'

  const buckets = new Map()
  for (const n of Array.isArray(simNodes) ? simNodes : []) {
    if (!Number.isFinite(n?.x) || !Number.isFinite(n?.y)) continue
    const key = getNodeGroupKey(n, prop)
    if (!key) continue
    let arr = buckets.get(key)
    if (!arr) {
      arr = []
      buckets.set(key, arr)
    }
    arr.push(n)
  }

  const sortedKeys = sortGroupKeys(Array.from(buckets.keys()), direction)
  const colorMap = computeGroupColorMap(sortedKeys, prop, getFieldColor)

  const result = []
  for (const key of sortedKeys) {
    const memberNodes = buckets.get(key) || []
    if (memberNodes.length === 0) continue
    const color = colorMap.get(key) || { hex: '#61AFEF', rgb: '97, 175, 239' }
    result.push(
      computeEllipseForNodes(key, memberNodes, color, {
        key,
        isFieldGroup: prop === 'field'
      })
    )
  }
  return result
}

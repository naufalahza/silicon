/**
 * Helper geometri murni untuk tata letak klaster & inisialisasi posisi Graf Pemahaman (`d3-force`).
 */

import { FIELD_COLOR_PRESETS, hexToRgbString } from '../fieldColors.js'
import {
  UNDERSTANDING_LEVEL_LABELS,
  UNDERSTANDING_STATUS_LABELS
} from './understandingGraph.js'

const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5))

const STATUS_ORDER = [
  UNDERSTANDING_STATUS_LABELS.completed,
  UNDERSTANDING_STATUS_LABELS.in_progress,
  UNDERSTANDING_STATUS_LABELS.not_started
]

const LEVEL_ORDER = [
  UNDERSTANDING_LEVEL_LABELS.dasar,
  UNDERSTANDING_LEVEL_LABELS.menengah,
  UNDERSTANDING_LEVEL_LABELS.lanjut
]

const STATUS_COLOR_MAP = {
  [UNDERSTANDING_STATUS_LABELS.completed]: '#98C379',
  [UNDERSTANDING_STATUS_LABELS.in_progress]: '#61AFEF',
  [UNDERSTANDING_STATUS_LABELS.not_started]: '#828997'
}

const LEVEL_COLOR_MAP = {
  [UNDERSTANDING_LEVEL_LABELS.dasar]: '#56B6C2',
  [UNDERSTANDING_LEVEL_LABELS.menengah]: '#E5C07B',
  [UNDERSTANDING_LEVEL_LABELS.lanjut]: '#C678DD'
}

/**
 * Distribusi phyllotaxis deterministik agar puluhan node roadmap tidak bertumpuk di satu titik awal.
 */
function computeSpiralOffset(index, spacing = 34) {
  const i = Math.max(0, Number(index) || 0)
  const r = spacing * Math.sqrt(i + 0.5)
  const theta = i * GOLDEN_ANGLE_RAD
  return {
    x: Math.cos(theta) * r,
    y: Math.sin(theta) * r
  }
}

export function computeFieldCenters(fieldList = []) {
  const map = new Map()
  if (!Array.isArray(fieldList) || fieldList.length === 0) return map

  if (fieldList.length === 1) {
    map.set(fieldList[0].name, { x: 0, y: 0 })
    return map
  }

  const radius = Math.min(620, 220 + fieldList.length * 46)
  fieldList.forEach((f, idx) => {
    const angle = (idx / fieldList.length) * Math.PI * 2 - Math.PI / 4
    map.set(f.name, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * 0.8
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
      const offset = computeSpiralOffset(idxInField, 32)
      return {
        ...n,
        x: center.x + offset.x,
        y: center.y + offset.y
      }
    }

    const offset = computeSpiralOffset(standaloneIdx, 36)
    standaloneIdx += 1
    return {
      ...n,
      x: offset.x,
      y: offset.y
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

  const rx = maxAlong + 90
  const ry = Math.max(110, maxPerp + 80)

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

export function getGroupableProperties() {
  return [
    { id: 'field', label: 'Bidang' },
    { id: 'group', label: 'Modul / Grup' },
    { id: 'status', label: 'Status Progres' },
    { id: 'level', label: 'Tingkat' }
  ]
}

export function getNodeGroupKey(node, groupByProperty = '') {
  const prop = String(groupByProperty || '').trim()
  if (!prop || !node) return ''

  if (prop === 'field') {
    return String(node.field || '').trim()
  }
  if (prop === 'group') {
    return String(node.group || '').trim()
  }
  if (prop === 'status') {
    return String(node.statusLabel || '').trim()
  }
  if (prop === 'level') {
    return String(node.levelLabel || '').trim()
  }

  return ''
}

export function sortGroupKeys(keys = [], direction = 'asc', groupByProperty = '') {
  const unique = Array.from(new Set(keys.filter(Boolean)))
  if (groupByProperty === 'status' || groupByProperty === 'level') {
    const order = groupByProperty === 'status' ? STATUS_ORDER : LEVEL_ORDER
    unique.sort((a, b) => {
      const ia = order.indexOf(a)
      const ib = order.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return String(a).localeCompare(String(b), undefined, { sensitivity: 'base' })
    })
  } else {
    unique.sort((a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }))
  }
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
      const hex = c?.hex || '#61AFEF'
      colorMap.set(key, {
        hex,
        rgb: c?.rgb || hexToRgbString(hex)
      })
    }
    return colorMap
  }

  if (groupByProperty === 'status') {
    for (const key of groupKeys) {
      const hex = STATUS_COLOR_MAP[key] || '#61AFEF'
      colorMap.set(key, { hex, rgb: hexToRgbString(hex) })
    }
    return colorMap
  }

  if (groupByProperty === 'level') {
    for (const key of groupKeys) {
      const hex = LEVEL_COLOR_MAP[key] || '#61AFEF'
      colorMap.set(key, { hex, rgb: hexToRgbString(hex) })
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

  const sortedKeys = prop ? sortGroupKeys(rawKeys, direction, prop) : []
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
      const offset = computeSpiralOffset(idxInGroup, 32)
      return {
        ...n,
        _groupKey: groupKey,
        x: center.x + offset.x,
        y: center.y + offset.y
      }
    }

    const offset = computeSpiralOffset(standaloneIdx, 36)
    standaloneIdx += 1
    return {
      ...n,
      _groupKey: groupKey,
      x: offset.x,
      y: offset.y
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

  const sortedKeys = sortGroupKeys(Array.from(buckets.keys()), direction, prop)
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

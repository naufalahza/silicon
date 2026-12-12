/**
 * Pembuat data & kalkulator visual untuk Graf Pemahaman (Understanding Graph)
 * berbasis node kurikulum Roadmap.
 */

import {
  isReferenceCountedForProgress,
  resolveNodeDescriptionAndReferences
} from '../roadmapReferences.js'

export const UNDERSTANDING_STATUS_LABELS = {
  completed: 'Selesai',
  in_progress: 'Sedang Dipelajari',
  not_started: 'Belum Dimulai'
}

export const UNDERSTANDING_LEVEL_LABELS = {
  dasar: 'Dasar',
  menengah: 'Menengah',
  lanjut: 'Lanjut'
}

export function normalizeUnderstandingLevel(rawLevel = '') {
  const clean = String(rawLevel || '').trim()
  const lower = clean.toLowerCase()
  if (lower === 'dasar' || lower === 'basic' || lower === 'beginner' || lower === 'fundamental') {
    return { key: 'dasar', label: UNDERSTANDING_LEVEL_LABELS.dasar }
  }
  if (lower === 'menengah' || lower === 'intermediate' || lower === 'medium') {
    return { key: 'menengah', label: UNDERSTANDING_LEVEL_LABELS.menengah }
  }
  if (lower === 'lanjut' || lower === 'lanjutan' || lower === 'advanced' || lower === 'mahir') {
    return { key: 'lanjut', label: UNDERSTANDING_LEVEL_LABELS.lanjut }
  }
  if (!clean) {
    return { key: 'dasar', label: UNDERSTANDING_LEVEL_LABELS.dasar }
  }
  return {
    key: lower,
    label: clean[0].toUpperCase() + clean.slice(1)
  }
}

export function computeUnderstandingNodeProgress(node, fieldName = '') {
  const qs = Array.isArray(node?.questions) ? node.questions : []
  const cs = Array.isArray(node?.coding) ? node.coding : []
  const notes = Array.isArray(node?.notes) ? node.notes : []
  const { cleanDescription, references: resolvedRefs } = resolveNodeDescriptionAndReferences(
    node,
    fieldName,
    { allowEmptyDescription: true }
  )
  const countableRefs = resolvedRefs.filter((r) => isReferenceCountedForProgress(r))

  const completedQuestionsCount = qs.filter((q) => Boolean(q?.completed)).length
  const completedCodingCount = cs.filter((c) => Boolean(c?.completed)).length
  const completedReferencesCount = countableRefs.filter((r) => Boolean(r?.completed)).length
  const totalTrackable = qs.length + cs.length + countableRefs.length

  let completedItems = 0
  let totalItems = 0
  let progressPct = 0
  let isCompleted = false

  if (totalTrackable === 0) {
    isCompleted = Boolean(node?.completed)
    completedItems = isCompleted ? 1 : 0
    totalItems = 1
    progressPct = isCompleted ? 100 : 0
  } else {
    completedItems = completedQuestionsCount + completedCodingCount + completedReferencesCount
    totalItems = totalTrackable
    progressPct = Math.round((completedItems / totalItems) * 100)
    isCompleted = progressPct >= 100
  }

  const notesCount = notes.length
  const noteTitles = notes
    .map((n) => String(n?.title || n?.relativePath || '').trim())
    .filter(Boolean)

  const solvedPracticeCount = completedQuestionsCount + completedCodingCount
  const totalPracticeCount = qs.length + cs.length

  let status = 'not_started'
  if (isCompleted) {
    status = 'completed'
  } else if (progressPct > 0 || notesCount > 0 || completedItems > 0) {
    status = 'in_progress'
  }

  return {
    cleanDescription,
    progressPct,
    isCompleted,
    status,
    statusLabel: UNDERSTANDING_STATUS_LABELS[status],
    completedItems,
    totalItems,
    notesCount,
    noteTitles,
    completedQuestionsCount,
    totalQuestionsCount: qs.length,
    completedCodingCount,
    totalCodingCount: cs.length,
    solvedPracticeCount,
    totalPracticeCount,
    completedReferencesCount,
    totalReferencesCount: countableRefs.length
  }
}

/**
 * Menghitung skor pertumbuhan ukuran node [0..1] dari gabungan progres tuntas,
 * latihan yang diselesaikan, referensi yang dipelajari, dan catatan terkait.
 */
export function computeUnderstandingGrowthFactor(metrics = {}) {
  const progressPct = Math.max(0, Math.min(100, Number(metrics.progressPct) || 0))
  const notesCount = Math.max(0, Number(metrics.notesCount) || 0)
  const completedQuestionsCount = Math.max(0, Number(metrics.completedQuestionsCount) || 0)
  const completedCodingCount = Math.max(0, Number(metrics.completedCodingCount) || 0)
  const completedReferencesCount = Math.max(0, Number(metrics.completedReferencesCount) || 0)
  const isCompleted = Boolean(metrics.isCompleted || metrics.completed)

  const activityUnits =
    notesCount * 1.2 +
    completedQuestionsCount * 1.4 +
    completedCodingCount * 1.8 +
    completedReferencesCount * 0.8

  if (progressPct === 0 && activityUnits === 0 && !isCompleted) {
    return { activityUnits: 0, growthFactor: 0 }
  }

  const progressFactor = progressPct / 100
  const artifactBoost = Math.min(1, Math.log1p(activityUnits) / Math.log1p(12))
  const growthFactor = Math.min(
    1,
    progressFactor * 0.65 + artifactBoost * 0.45 + (isCompleted ? 0.15 : 0)
  )

  return {
    activityUnits: Number(activityUnits.toFixed(2)),
    growthFactor: Number(growthFactor.toFixed(4))
  }
}

/**
 * Menghitung radius visual node Graf Pemahaman berdasarkan progres & setelan graf.
 */
export function computeUnderstandingNodeRadius(
  node,
  settings = {},
  { isHovered = false } = {}
) {
  const nodeSize = Math.min(2.5, Math.max(0.4, Number(settings?.nodeSize ?? 1) || 1))
  const scaleByProgress = settings?.scaleByProgress !== false
  const strength = Math.min(2.0, Math.max(0.5, Number(settings?.progressScaleStrength ?? 1) || 1))
  const growth = Math.min(1, Math.max(0, Number(node?.growthFactor ?? 0) || 0))

  const baseR = scaleByProgress ? 6.5 + growth * 11.5 * strength : 10.5
  const hoverBonus = isHovered ? 2.0 : 0
  return Number(((baseR + hoverBonus) * nodeSize).toFixed(2))
}

/**
 * Menentukan warna & opasitas isian node berdasarkan mode warna aktif.
 */
export function resolveUnderstandingNodeVisual(
  node,
  {
    colorMode = 'group',
    groupByProperty = 'field',
    groupKey = '',
    groupColorByKey = null,
    getFieldColor = () => ({ hex: '#61AFEF' }),
    isHovered = false
  } = {}
) {
  const status = node?.status || 'not_started'
  const levelKey = node?.level || 'dasar'

  if (colorMode === 'progress') {
    if (status === 'completed') {
      return { fill: 'var(--accent-green)', fillOpacity: 1 }
    }
    if (status === 'in_progress') {
      return { fill: 'var(--accent-blue)', fillOpacity: 0.95 }
    }
    return {
      fill: isHovered ? 'var(--accent-blue)' : 'var(--text-secondary)',
      fillOpacity: isHovered ? 0.95 : 0.58
    }
  }

  if (colorMode === 'level') {
    if (levelKey === 'lanjut') {
      return { fill: 'var(--accent-purple)', fillOpacity: status === 'not_started' ? 0.72 : 1 }
    }
    if (levelKey === 'menengah') {
      return { fill: 'var(--accent-yellow)', fillOpacity: status === 'not_started' ? 0.76 : 1 }
    }
    return { fill: 'var(--accent-cyan)', fillOpacity: status === 'not_started' ? 0.72 : 1 }
  }

  // Default: 'group' — mengikuti warna grup aktif atau warna Bidang
  let hex = ''
  if (groupKey && groupColorByKey && typeof groupColorByKey.get === 'function') {
    hex = groupColorByKey.get(groupKey) || ''
  }
  if (!hex && node?.field) {
    hex = getFieldColor(node.field)?.hex || ''
  }
  const fill = hex || (isHovered ? 'var(--accent-blue)' : 'var(--text-secondary)')
  const fillOpacity =
    isHovered || groupByProperty === 'status'
      ? 1
      : status === 'completed'
        ? 1
        : status === 'in_progress'
          ? 0.88
          : 0.62

  return { fill, fillOpacity }
}

/**
 * Membangun seluruh node & edge Graf Pemahaman dari peta roadmaps dan daftar fields workspace.
 */
export function buildUnderstandingGraphData(roadmaps = {}, fields = []) {
  const nodes = []
  const links = []
  const fieldOrder = []
  const seenFieldLower = new Set()

  for (const f of Array.isArray(fields) ? fields : []) {
    const name = String(typeof f === 'string' ? f : f?.name || '').trim()
    if (!name) continue
    const lower = name.toLowerCase()
    if (!seenFieldLower.has(lower)) {
      seenFieldLower.add(lower)
      fieldOrder.push(name)
    }
  }

  if (roadmaps && typeof roadmaps === 'object') {
    for (const key of Object.keys(roadmaps)) {
      const name = String(key || '').trim()
      if (!name) continue
      const lower = name.toLowerCase()
      if (!seenFieldLower.has(lower)) {
        seenFieldLower.add(lower)
        fieldOrder.push(name)
      }
    }
  }

  const roadmapByLower = new Map()
  if (roadmaps && typeof roadmaps === 'object') {
    for (const [k, rm] of Object.entries(roadmaps)) {
      if (rm && typeof rm === 'object') {
        roadmapByLower.set(String(k || '').trim().toLowerCase(), rm)
      }
    }
  }

  const nodeById = new Map()

  for (const fieldName of fieldOrder) {
    const rm = roadmapByLower.get(fieldName.toLowerCase())
    if (!rm || !Array.isArray(rm.nodes) || rm.nodes.length === 0) continue

    const groupById = new Map()
    for (const grp of Array.isArray(rm.groups) ? rm.groups : []) {
      if (!grp?.id) continue
      groupById.set(String(grp.id), grp)
    }

    const fieldNodeIds = new Set()

    for (const rawNode of rm.nodes) {
      if (!rawNode || !rawNode.id) continue
      const roadmapNodeId = String(rawNode.id)
      const compositeId = `${fieldName}::${roadmapNodeId}`
      if (nodeById.has(compositeId)) continue

      const groupObj = rawNode.groupId ? groupById.get(String(rawNode.groupId)) : null
      const groupTitle = String(rawNode.group || groupObj?.title || '').trim()
      const levelInfo = normalizeUnderstandingLevel(rawNode.level || groupObj?.level || '')
      const metrics = computeUnderstandingNodeProgress(rawNode, fieldName)
      const { activityUnits, growthFactor } = computeUnderstandingGrowthFactor(metrics)

      const gx = Number(groupObj?.position?.x)
      const gy = Number(groupObj?.position?.y)
      const nx = Number(rawNode?.position?.x)
      const ny = Number(rawNode?.position?.y)
      const hasPos = Number.isFinite(nx) && Number.isFinite(ny)
      const roadmapPos = hasPos
        ? {
            x: Number.isFinite(gx) ? gx + nx : nx,
            y: Number.isFinite(gy) ? gy + ny : ny
          }
        : null

      const graphNode = {
        id: compositeId,
        roadmapNodeId,
        title: String(rawNode.title || 'Topik').trim() || 'Topik',
        field: fieldName,
        group: groupTitle,
        groupId: rawNode.groupId ? String(rawNode.groupId) : '',
        level: levelInfo.key,
        levelLabel: levelInfo.label,
        description: metrics.cleanDescription,
        status: metrics.status,
        statusLabel: metrics.statusLabel,
        completed: metrics.isCompleted,
        progressPct: metrics.progressPct,
        completedItems: metrics.completedItems,
        totalItems: metrics.totalItems,
        notesCount: metrics.notesCount,
        noteTitles: metrics.noteTitles,
        hasNotes: metrics.notesCount > 0,
        completedQuestionsCount: metrics.completedQuestionsCount,
        totalQuestionsCount: metrics.totalQuestionsCount,
        completedCodingCount: metrics.completedCodingCount,
        totalCodingCount: metrics.totalCodingCount,
        solvedPracticeCount: metrics.solvedPracticeCount,
        totalPracticeCount: metrics.totalPracticeCount,
        completedReferencesCount: metrics.completedReferencesCount,
        totalReferencesCount: metrics.totalReferencesCount,
        activityUnits,
        growthFactor,
        prereqCount: 0,
        nextCount: 0,
        roadmapPos
      }

      nodes.push(graphNode)
      nodeById.set(compositeId, graphNode)
      fieldNodeIds.add(roadmapNodeId)
    }

    const seenEdgeKeys = new Set()
    for (const rawEdge of Array.isArray(rm.edges) ? rm.edges : []) {
      const srcRaw = String(rawEdge?.source || '').trim()
      const dstRaw = String(rawEdge?.target || '').trim()
      if (!srcRaw || !dstRaw || srcRaw === dstRaw) continue
      if (!fieldNodeIds.has(srcRaw) || !fieldNodeIds.has(dstRaw)) continue

      const srcId = `${fieldName}::${srcRaw}`
      const dstId = `${fieldName}::${dstRaw}`
      const edgeKey = `${srcId}->${dstId}`
      if (seenEdgeKeys.has(edgeKey)) continue
      seenEdgeKeys.add(edgeKey)

      links.push({
        id: edgeKey,
        source: srcId,
        target: dstId,
        field: fieldName,
        bidirectional: false,
        isImplicitClusterLink: false,
        kind: 'prerequisite'
      })

      const srcNode = nodeById.get(srcId)
      const dstNode = nodeById.get(dstId)
      if (srcNode) srcNode.nextCount += 1
      if (dstNode) dstNode.prereqCount += 1
    }
  }

  let completedNodes = 0
  let inProgressNodes = 0
  let progressSum = 0
  for (const n of nodes) {
    if (n.status === 'completed') completedNodes += 1
    else if (n.status === 'in_progress') inProgressNodes += 1
    progressSum += n.progressPct
  }

  return {
    nodes,
    links,
    summary: {
      totalNodes: nodes.length,
      completedNodes,
      inProgressNodes,
      notStartedNodes: Math.max(0, nodes.length - completedNodes - inProgressNodes),
      avgProgressPct: nodes.length > 0 ? Math.round(progressSum / nodes.length) : 0
    }
  }
}

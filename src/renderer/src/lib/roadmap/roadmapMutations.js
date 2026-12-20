import {
  isReferenceCountedForProgress,
  normalizeReferenceItem,
  resolveNodeDescriptionAndReferences
} from '../roadmapReferences.js'
import {
  GROUP_DEFAULT_WIDTH,
  GROUP_DEFAULT_HEIGHT,
  GROUP_MIN_WIDTH,
  GROUP_MIN_HEIGHT,
  GROUP_MIN_CHILD_X,
  GROUP_MIN_CHILD_Y,
  computeGroupMemberBounds
} from '../roadmapGroupResize.js'
import { computeNodeProgress, validateEdgeConnection } from './roadmapGraphHelpers.js'

function cloneRoadmap(roadmap) {
  return JSON.parse(JSON.stringify(roadmap))
}

export function ensureGroupFitsNode(group, pos) {
  if (!group || !pos) return
  const minW = Math.max(288, Math.round((pos.x ?? GROUP_MIN_CHILD_X) + 252))
  const minH = Math.max(152, Math.round((pos.y ?? GROUP_MIN_CHILD_Y) + 86))
  if (!Number.isFinite(group.width) || group.width < minW) {
    group.width = minW
  }
  if (!Number.isFinite(group.height) || group.height < minH) {
    group.height = minH
  }
}

export function computeNewFreeNodePosition(roadmapObj) {
  const rawNodes = Array.isArray(roadmapObj?.nodes) ? roadmapObj.nodes : []
  const rawGroups = Array.isArray(roadmapObj?.groups) ? roadmapObj.groups : []
  const freeNodes = rawNodes.filter((n) => !n.groupId)
  if (freeNodes.length > 0) {
    const last = freeNodes[freeNodes.length - 1]
    const lx = Math.round(last.position?.x ?? 100)
    const ly = Math.round(last.position?.y ?? 100)
    const col = freeNodes.length % 3
    return col === 0 ? { x: 100, y: ly + 96 } : { x: lx + 256, y: ly }
  }
  if (rawGroups.length > 0) {
    const maxBottom = rawGroups.reduce(
      (acc, g) => Math.max(acc, (g.position?.y ?? 0) + (g.height ?? 200)),
      80
    )
    return { x: 100, y: Math.round(maxBottom + 64) }
  }
  return { x: 120, y: 120 }
}

function updateNodeCompletionFlag(targetNode, activeField = '') {
  if (!targetNode) return
  const qs = Array.isArray(targetNode.questions) ? targetNode.questions : []
  const cs = Array.isArray(targetNode.coding) ? targetNode.coding : []
  const refs = Array.isArray(targetNode.references) ? targetNode.references : []
  const countableRefs = refs.filter((r) => isReferenceCountedForProgress(r))
  if (qs.length + cs.length + countableRefs.length > 0) {
    targetNode.completed = computeNodeProgress(targetNode, activeField).pct >= 100
  }
}

export function createNodeInRoadmap(roadmap, { groupId = null, position = null, title = '' } = {}) {
  const next = cloneRoadmap(roadmap)
  if (!Array.isArray(next.nodes)) next.nodes = []
  if (!Array.isArray(next.groups)) next.groups = []

  const targetGroup = groupId ? next.groups.find((g) => g.id === groupId) || null : null
  const createdId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const cleanTitle = String(title || '').trim() || `Topik ${next.nodes.length + 1}`

  let pos
  if (targetGroup) {
    const members = next.nodes.filter((n) => n.groupId === targetGroup.id)
    pos = position
      ? {
          x: Math.max(GROUP_MIN_CHILD_X, Math.round(position.x)),
          y: Math.max(GROUP_MIN_CHILD_Y, Math.round(position.y))
        }
      : { x: 18, y: GROUP_MIN_CHILD_Y + members.length * 68 }
    ensureGroupFitsNode(targetGroup, pos)
  } else if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
    pos = { x: Math.round(position.x), y: Math.round(position.y) }
  } else {
    pos = computeNewFreeNodePosition(next)
  }

  next.nodes.push({
    id: createdId,
    title: cleanTitle,
    group: targetGroup ? targetGroup.title || '' : '',
    ...(targetGroup ? { groupId: targetGroup.id } : {}),
    description: '',
    completed: false,
    position: pos,
    references: [],
    notes: [],
    questions: [],
    coding: []
  })

  return { next, createdId }
}

export function createChildNodeInRoadmap(roadmap, parentNodeId) {
  const next = cloneRoadmap(roadmap)
  if (!Array.isArray(next.nodes)) next.nodes = []
  if (!Array.isArray(next.edges)) next.edges = []
  if (!Array.isArray(next.groups)) next.groups = []

  const parent = next.nodes.find((n) => n.id === parentNodeId)
  if (!parent) return null

  const targetGroup = parent.groupId
    ? next.groups.find((g) => g.id === parent.groupId) || null
    : null
  const outgoingCount = next.edges.filter((e) => e.source === parentNodeId).length
  const baseX = Math.round(parent.position?.x ?? 120)
  const baseY = Math.round(parent.position?.y ?? 120)

  let pos
  if (targetGroup) {
    pos = {
      x: Math.max(GROUP_MIN_CHILD_X, baseX + (outgoingCount > 0 ? outgoingCount * 28 : 0)),
      y: Math.max(GROUP_MIN_CHILD_Y, baseY + 86)
    }
    ensureGroupFitsNode(targetGroup, pos)
  } else {
    pos = {
      x: baseX + outgoingCount * 240,
      y: baseY + 116
    }
  }

  const createdId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  next.nodes.push({
    id: createdId,
    title: `Topik ${next.nodes.length + 1}`,
    group: targetGroup ? targetGroup.title || '' : '',
    ...(targetGroup ? { groupId: targetGroup.id } : {}),
    description: '',
    completed: false,
    position: pos,
    references: [],
    notes: [],
    questions: [],
    coding: []
  })

  next.edges.push({
    id: `edge_${parentNodeId}__${createdId}_${Date.now().toString(36)}`,
    source: parentNodeId,
    target: createdId
  })

  return { next, createdId }
}

export function updateNodeInRoadmap(roadmap, nodeId, patch) {
  const nodes = Array.isArray(roadmap.nodes) ? roadmap.nodes : []
  const targetIdx = nodes.findIndex((n) => n.id === nodeId)
  if (targetIdx === -1) return null

  const orig = nodes[targetIdx]
  const updatedNode = { ...orig }
  let nextGroups = roadmap.groups

  if ('title' in patch) {
    updatedNode.title = String(patch.title ?? '')
  }
  if ('description' in patch) {
    updatedNode.description = String(patch.description ?? '')
  }
  if ('completed' in patch) {
    updatedNode.completed = Boolean(patch.completed)
  }
  if (patch.position && typeof patch.position === 'object') {
    const groupsArr = Array.isArray(roadmap.groups) ? roadmap.groups : []
    const parentIdx = updatedNode.groupId
      ? groupsArr.findIndex((g) => g.id === updatedNode.groupId)
      : -1
    const rawX = Number.isFinite(patch.position.x)
      ? Math.round(patch.position.x)
      : Math.round(updatedNode.position?.x ?? 0)
    const rawY = Number.isFinite(patch.position.y)
      ? Math.round(patch.position.y)
      : Math.round(updatedNode.position?.y ?? 0)
    updatedNode.position =
      parentIdx >= 0
        ? { x: Math.max(GROUP_MIN_CHILD_X, rawX), y: Math.max(GROUP_MIN_CHILD_Y, rawY) }
        : { x: rawX, y: rawY }
    if (parentIdx >= 0) {
      const clonedGroup = { ...groupsArr[parentIdx] }
      ensureGroupFitsNode(clonedGroup, updatedNode.position)
      nextGroups = groupsArr.map((g, i) => (i === parentIdx ? clonedGroup : g))
    }
  }

  return {
    ...roadmap,
    nodes: nodes.map((n, i) => (i === targetIdx ? updatedNode : n)),
    groups: nextGroups
  }
}

export function changeNodeGroupInRoadmap(roadmap, nodeId, targetGroupId) {
  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const oldGroup = target.groupId
    ? (next.groups || []).find((g) => g.id === target.groupId) || null
    : null
  const newGroup = targetGroupId
    ? (next.groups || []).find((g) => g.id === targetGroupId) || null
    : null

  if ((oldGroup?.id || null) === (newGroup?.id || null)) return null

  const absX = Math.round((oldGroup?.position?.x ?? 0) + (target.position?.x ?? 0))
  const absY = Math.round((oldGroup?.position?.y ?? 0) + (target.position?.y ?? 0))

  if (newGroup) {
    const members = (next.nodes || []).filter((n) => n.groupId === newGroup.id && n.id !== nodeId)
    const relPos = {
      x: 18,
      y: GROUP_MIN_CHILD_Y + members.length * 68
    }
    target.groupId = newGroup.id
    target.group = newGroup.title || ''
    target.position = relPos
    ensureGroupFitsNode(newGroup, relPos)
  } else {
    delete target.groupId
    target.group = ''
    target.position = { x: absX, y: absY }
  }

  return next
}

export function deleteNodeInRoadmap(roadmap, nodeId) {
  const next = cloneRoadmap(roadmap)
  next.nodes = (next.nodes || []).filter((n) => n.id !== nodeId)
  const removedEdgeIds = new Set(
    (next.edges || [])
      .filter((e) => e.source === nodeId || e.target === nodeId)
      .map((e) => e.id)
  )
  next.edges = (next.edges || []).filter((e) => !removedEdgeIds.has(e.id))
  return { next, removedEdgeIds }
}

export function createGroupInRoadmap(roadmap) {
  const next = cloneRoadmap(roadmap)
  if (!Array.isArray(next.groups)) next.groups = []

  const createdId = `group_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  let pos = { x: 80, y: 80 }
  if (next.groups.length > 0) {
    const last = next.groups[next.groups.length - 1]
    const col = next.groups.length % 3
    pos =
      col === 0
        ? {
            x: 80,
            y: Math.round((last.position?.y ?? 80) + (last.height ?? 220) + 56)
          }
        : {
            x: Math.round((last.position?.x ?? 80) + (last.width ?? 320) + 48),
            y: Math.round(last.position?.y ?? 80)
          }
  }

  next.groups.push({
    id: createdId,
    title: `Kelompok ${next.groups.length + 1}`,
    level: '',
    position: pos,
    width: GROUP_DEFAULT_WIDTH,
    height: GROUP_DEFAULT_HEIGHT
  })

  return { next, createdId }
}

export function updateGroupInRoadmap(roadmap, groupId, patch, liveMeasuredMap) {
  if (!roadmap || !Array.isArray(roadmap.groups)) return null
  const groupIdx = roadmap.groups.findIndex((g) => g.id === groupId)
  if (groupIdx === -1) return null

  const target = {
    ...roadmap.groups[groupIdx],
    position: roadmap.groups[groupIdx].position
      ? { ...roadmap.groups[groupIdx].position }
      : { x: 0, y: 0 }
  }
  const nextGroups = roadmap.groups.slice()
  nextGroups[groupIdx] = target

  let nextNodes = roadmap.nodes || []
  if ('title' in patch) {
    const nextTitle = String(patch.title ?? '')
    target.title = nextTitle
    nextNodes = nextNodes.map((node) =>
      node.groupId === groupId ? { ...node, group: nextTitle } : node
    )
  }
  if ('level' in patch) {
    target.level = String(patch.level ?? '')
  }
  if (patch.position && typeof patch.position === 'object') {
    target.position = {
      x: Number.isFinite(patch.position.x)
        ? Math.round(patch.position.x)
        : Math.round(target.position?.x ?? 0),
      y: Number.isFinite(patch.position.y)
        ? Math.round(patch.position.y)
        : Math.round(target.position?.y ?? 0)
    }
  }

  const members = nextNodes.filter((n) => n.groupId === groupId)
  const memberBounds = computeGroupMemberBounds(target, members, liveMeasuredMap)

  if ('width' in patch && Number.isFinite(patch.width)) {
    const minW = Math.max(GROUP_MIN_WIDTH, memberBounds.minWidthForRightEdge)
    target.width = Math.max(minW, Math.round(patch.width))
  }
  if ('height' in patch && Number.isFinite(patch.height)) {
    const minH = Math.max(GROUP_MIN_HEIGHT, memberBounds.minHeightForBottomEdge)
    target.height = Math.max(minH, Math.round(patch.height))
  }

  return {
    ...roadmap,
    groups: nextGroups,
    nodes: nextNodes
  }
}

export function deleteGroupInRoadmap(roadmap, groupId) {
  const next = cloneRoadmap(roadmap)
  const targetGroup = (next.groups || []).find((g) => g.id === groupId)
  if (!targetGroup) return null

  const gx = Math.round(targetGroup.position?.x ?? 0)
  const gy = Math.round(targetGroup.position?.y ?? 0)

  for (const node of next.nodes || []) {
    if (node.groupId === groupId) {
      node.position = {
        x: gx + Math.round(node.position?.x ?? 0),
        y: gy + Math.round(node.position?.y ?? 0)
      }
      delete node.groupId
      node.group = ''
    }
  }

  next.groups = (next.groups || []).filter((g) => g.id !== groupId)
  return next
}

export function addEdgeInRoadmap(roadmap, sourceId, targetId) {
  if (!validateEdgeConnection(roadmap, { source: sourceId, target: targetId })) {
    return null
  }
  const next = cloneRoadmap(roadmap)
  if (!Array.isArray(next.edges)) next.edges = []
  next.edges.push({
    id: `edge_${sourceId}__${targetId}_${Date.now().toString(36)}`,
    source: sourceId,
    target: targetId
  })
  return next
}

export function deleteEdgeInRoadmap(roadmap, edgeId) {
  const next = cloneRoadmap(roadmap)
  next.edges = (next.edges || []).filter((e) => e.id !== edgeId)
  return next
}

export function reverseEdgeInRoadmap(roadmap, edgeId) {
  const next = cloneRoadmap(roadmap)
  const edge = (next.edges || []).find((e) => e.id === edgeId)
  if (!edge) return { status: 'not_found' }
  const alreadyExists = (next.edges || []).some(
    (e) => e.id !== edgeId && e.source === edge.target && e.target === edge.source
  )
  if (alreadyExists) {
    return { status: 'duplicate' }
  }
  const prevSource = edge.source
  edge.source = edge.target
  edge.target = prevSource
  return { status: 'ok', next }
}

export function applyNodeDragStopToRoadmap(roadmap, movedList) {
  const posMap = new Map(movedList.map((n) => [n.id, n.position]))
  let changed = false
  const next = cloneRoadmap(roadmap)

  for (const rGroup of next.groups || []) {
    const newPos = posMap.get(rGroup.id)
    if (!newPos) continue
    const nx = Math.round(newPos.x)
    const ny = Math.round(newPos.y)
    const ox = Math.round(rGroup.position?.x ?? 0)
    const oy = Math.round(rGroup.position?.y ?? 0)
    if (Math.abs(nx - ox) > 1 || Math.abs(ny - oy) > 1) {
      rGroup.position = { x: nx, y: ny }
      changed = true
    }
  }

  for (const rNode of next.nodes || []) {
    const newPos = posMap.get(rNode.id)
    if (!newPos) continue
    let nx = Math.round(newPos.x)
    let ny = Math.round(newPos.y)
    if (rNode.groupId) {
      nx = Math.max(GROUP_MIN_CHILD_X, nx)
      ny = Math.max(GROUP_MIN_CHILD_Y, ny)
    }
    const ox = Math.round(rNode.position?.x ?? 0)
    const oy = Math.round(rNode.position?.y ?? 0)
    if (Math.abs(nx - ox) > 1 || Math.abs(ny - oy) > 1) {
      rNode.position = { x: nx, y: ny }
      if (rNode.groupId) {
        const parentGroup = (next.groups || []).find((g) => g.id === rNode.groupId)
        if (parentGroup) ensureGroupFitsNode(parentGroup, rNode.position)
      }
      changed = true
    }
  }

  return changed ? next : null
}

function resolveRefUrl(cleanTitle, rawUrl, type) {
  let cleanUrl = String(rawUrl || '').trim()
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`
  }
  if (!cleanUrl) {
    cleanUrl =
      type === 'Video'
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanTitle)}`
        : `https://duckduckgo.com/?q=${encodeURIComponent(cleanTitle)}`
  }
  return cleanUrl
}

export function addNodeReferenceInRoadmap(
  roadmap,
  nodeId,
  refInput,
  activeField,
  { markManual = true, dedupe = true } = {}
) {
  const cleanTitle = String(refInput?.title || '').trim()
  const rawUrl = String(refInput?.url || '').trim()
  if (!cleanTitle && !rawUrl) return null

  const cleanUrl = resolveRefUrl(cleanTitle, rawUrl, refInput?.type)
  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
    allowEmptyDescription: Boolean(next?.isManual)
  })
  target.description = resolved.cleanDescription
  target.references = [...resolved.references]
  if (markManual) {
    target.manualReferences = true
  }

  const created = normalizeReferenceItem(
    {
      id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle || cleanUrl,
      url: cleanUrl,
      type: refInput?.type || 'Article',
      optional: Boolean(refInput?.optional),
      paid: Boolean(refInput?.paid),
      completed: false
    },
    target.references.length
  )
  if (created) {
    const exists =
      dedupe &&
      target.references.some(
        (r) =>
          (created.url && r.url && r.url.toLowerCase() === created.url.toLowerCase()) ||
          r.title.toLowerCase() === created.title.toLowerCase()
      )
    if (!exists) {
      target.references.push(created)
    }
  }

  updateNodeCompletionFlag(target, activeField)
  return next
}

export function removeNodeReferenceInRoadmap(roadmap, nodeId, targetRef, activeField) {
  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
    allowEmptyDescription: Boolean(next?.isManual)
  })
  target.description = resolved.cleanDescription
  target.manualReferences = true
  target.references = resolved.references.filter((r) => {
    if (targetRef.id && r.id === targetRef.id) return false
    if (targetRef.url && r.url && r.url.toLowerCase() === targetRef.url.toLowerCase()) return false
    if (targetRef.title && r.title.toLowerCase() === String(targetRef.title).toLowerCase()) {
      return false
    }
    return true
  })

  updateNodeCompletionFlag(target, activeField)
  return next
}

export function toggleNodeReferenceCompletedInRoadmap(roadmap, nodeId, targetRef, activeField) {
  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
    allowEmptyDescription: Boolean(next?.isManual)
  })
  target.description = resolved.cleanDescription
  target.references = resolved.references.map((r) => {
    const sameId = targetRef.id && r.id === targetRef.id
    const sameUrl = targetRef.url && r.url && r.url.toLowerCase() === targetRef.url.toLowerCase()
    const sameTitle = r.title.toLowerCase() === String(targetRef.title || '').toLowerCase()
    if (sameId || sameUrl || sameTitle) {
      return { ...r, completed: !r.completed }
    }
    return r
  })

  updateNodeCompletionFlag(target, activeField)
  return next
}

export function addNodeNoteLinkInRoadmap(roadmap, nodeId, noteInput) {
  const cleanTitle = String(noteInput?.title || '').trim()
  const relPath = String(noteInput?.relativePath || '').trim() || null
  if (!cleanTitle && !relPath) return null

  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null
  if (!Array.isArray(target.notes)) target.notes = []

  const relLower = relPath ? relPath.replace(/\\/g, '/').toLowerCase() : ''
  const titleLower = cleanTitle.toLowerCase()
  const duplicate = target.notes.some(
    (n) =>
      (relLower && String(n.relativePath || '').replace(/\\/g, '/').toLowerCase() === relLower) ||
      (titleLower && String(n.title || '').trim().toLowerCase() === titleLower)
  )
  if (!duplicate) {
    target.notes.push({
      id: noteInput.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle || relPath,
      ...(relPath ? { relativePath: relPath } : {})
    })
  }

  if (Array.isArray(next.unlinkedNoteKeys) && next.unlinkedNoteKeys.length > 0) {
    next.unlinkedNoteKeys = next.unlinkedNoteKeys.filter((k) => {
      const keyLower = String(k || '').replace(/\\/g, '/').trim().toLowerCase()
      return keyLower !== relLower && keyLower !== titleLower
    })
  }

  return next
}

export function removeNodeNoteLinkInRoadmap(roadmap, nodeId, targetNote) {
  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const relLower = String(targetNote.relativePath || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase()
  const titleLower = String(targetNote.title || '').trim().toLowerCase()

  target.notes = (Array.isArray(target.notes) ? target.notes : []).filter((n) => {
    if (targetNote.id && n.id === targetNote.id) return false
    const nRel = String(n.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
    if (relLower && nRel === relLower) return false
    if (titleLower && String(n.title || '').trim().toLowerCase() === titleLower) return false
    return true
  })

  const stillLinkedSomewhere = (next.nodes || []).some((node) =>
    (Array.isArray(node.notes) ? node.notes : []).some((n) => {
      const nRel = String(n.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
      const nTitle = String(n.title || '').trim().toLowerCase()
      return (relLower && nRel === relLower) || (titleLower && nTitle === titleLower)
    })
  )
  if (!stillLinkedSomewhere) {
    if (!Array.isArray(next.unlinkedNoteKeys)) next.unlinkedNoteKeys = []
    const keyToStore = relLower || titleLower
    if (keyToStore && !next.unlinkedNoteKeys.includes(keyToStore)) {
      next.unlinkedNoteKeys.push(keyToStore)
    }
  }

  return next
}

export function addNodePracticeLinkInRoadmap(roadmap, nodeId, kind, practiceItem, activeField) {
  const itemKey = String(practiceItem?.relativePath || practiceItem?.id || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase()
  if (!itemKey) return null

  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  if (!Array.isArray(target.linkedPracticeKeys)) target.linkedPracticeKeys = []
  if (!target.linkedPracticeKeys.some((k) => String(k || '').toLowerCase() === itemKey)) {
    target.linkedPracticeKeys.push(itemKey)
  }
  if (Array.isArray(target.unlinkedPracticeKeys)) {
    target.unlinkedPracticeKeys = target.unlinkedPracticeKeys.filter(
      (k) => String(k || '').toLowerCase() !== itemKey
    )
  }

  const listKey = kind === 'coding' ? 'coding' : 'questions'
  if (!Array.isArray(target[listKey])) target[listKey] = []
  const diffNum = Number(practiceItem.difficulty) || 2
  const diffLabel = diffNum <= 3 ? 'Mudah' : diffNum <= 6 ? 'Sedang' : 'Sulit'
  const exists = target[listKey].some(
    (entry) =>
      String(entry.relativePath || entry.id || '')
        .replace(/\\/g, '/')
        .trim()
        .toLowerCase() === itemKey
  )
  if (!exists) {
    target[listKey].push({
      id: practiceItem.relativePath || practiceItem.id,
      title: practiceItem.title || 'Latihan',
      category: practiceItem.category || listKey,
      difficulty: diffLabel,
      difficultyLevel: diffNum,
      completed: practiceItem.status === 'solved',
      status: practiceItem.status || 'unanswered',
      score: practiceItem.score ?? null,
      filePath: practiceItem.path || '',
      relativePath: practiceItem.relativePath || '',
      language: practiceItem.language || '',
      subtopic: practiceItem.subtopic || ''
    })
  }

  updateNodeCompletionFlag(target, activeField)
  return next
}

export function removeNodePracticeLinkInRoadmap(roadmap, nodeId, kind, targetEntry, activeField) {
  const itemKey = String(targetEntry?.relativePath || targetEntry?.id || '')
    .replace(/\\/g, '/')
    .trim()
    .toLowerCase()

  const next = cloneRoadmap(roadmap)
  const target = (next.nodes || []).find((n) => n.id === nodeId)
  if (!target) return null

  const listKey = kind === 'coding' ? 'coding' : 'questions'
  target[listKey] = (Array.isArray(target[listKey]) ? target[listKey] : []).filter((entry) => {
    if (targetEntry.id && entry.id === targetEntry.id) return false
    const eKey = String(entry.relativePath || entry.id || '')
      .replace(/\\/g, '/')
      .trim()
      .toLowerCase()
    return !itemKey || eKey !== itemKey
  })

  if (itemKey) {
    if (Array.isArray(target.linkedPracticeKeys)) {
      target.linkedPracticeKeys = target.linkedPracticeKeys.filter(
        (k) => String(k || '').toLowerCase() !== itemKey
      )
    }
    if (!Array.isArray(target.unlinkedPracticeKeys)) target.unlinkedPracticeKeys = []
    if (!target.unlinkedPracticeKeys.some((k) => String(k || '').toLowerCase() === itemKey)) {
      target.unlinkedPracticeKeys.push(itemKey)
    }
  }

  updateNodeCompletionFlag(target, activeField)
  return next
}

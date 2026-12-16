import {
  isReferenceCountedForProgress,
  resolveNodeDescriptionAndReferences
} from '../roadmapReferences.js'
import {
  GROUP_MIN_WIDTH,
  GROUP_MIN_HEIGHT,
  GROUP_MIN_CHILD_X,
  GROUP_MIN_CHILD_Y,
  GROUP_PAD_RIGHT,
  GROUP_PAD_BOTTOM,
  normalizeGroupDimensions,
  computeGroupMemberBounds,
  canResizeGroupTo
} from '../roadmapGroupResize.js'

export function computeNodeProgress(node, activeField = '') {
  const qs = Array.isArray(node?.questions) ? node.questions : []
  const cs = Array.isArray(node?.coding) ? node.coding : []
  const resolvedRefs = resolveNodeDescriptionAndReferences(node, activeField).references
  const countableRefs = resolvedRefs.filter((r) => isReferenceCountedForProgress(r))
  const totalItems = qs.length + cs.length + countableRefs.length

  if (totalItems === 0) {
    return {
      completed: node?.completed ? 1 : 0,
      total: 1,
      pct: node?.completed ? 100 : 0
    }
  }

  let done = 0
  for (const q of qs) {
    if (q.completed) done += 1
  }
  for (const c of cs) {
    if (c.completed) done += 1
  }
  for (const r of countableRefs) {
    if (r.completed) done += 1
  }

  return {
    completed: done,
    total: totalItems,
    pct: Math.round((done / totalItems) * 100)
  }
}

export function computeLocalRoadmapProgress(roadmap, activeField = '') {
  const nodes = Array.isArray(roadmap?.nodes) ? roadmap.nodes : []
  if (nodes.length === 0) return { completed: 0, total: 0 }
  let completed = 0
  let total = 0
  for (const node of nodes) {
    const progress = computeNodeProgress(node, activeField)
    completed += progress.completed
    total += progress.total
  }
  return { completed, total: Math.max(total, 1) }
}

export function computeSelectedNodeRelations(nodes, edges, selectedNode, activeField = '') {
  if (!selectedNode) {
    return { initialNodes: [], terminalNodes: [] }
  }
  const rawNodes = Array.isArray(nodes) ? nodes : []
  const rawEdges = Array.isArray(edges) ? edges : []
  const nodeById = new Map(rawNodes.map((n) => [n.id, n]))

  const initialSeen = new Set()
  const terminalSeen = new Set()
  const initialNodes = []
  const terminalNodes = []

  const toRelationItem = (node) => {
    const progress = computeNodeProgress(node, activeField)
    return {
      id: node.id,
      title: node.title,
      group: node.group || '',
      isCompleted: progress.pct >= 100 || Boolean(node.completed),
      pct: progress.pct
    }
  }

  for (const edge of rawEdges) {
    if (edge?.target === selectedNode.id && edge?.source && !initialSeen.has(edge.source)) {
      const srcNode = nodeById.get(edge.source)
      if (srcNode) {
        initialSeen.add(edge.source)
        initialNodes.push(toRelationItem(srcNode))
      }
    }
    if (edge?.source === selectedNode.id && edge?.target && !terminalSeen.has(edge.target)) {
      const dstNode = nodeById.get(edge.target)
      if (dstNode) {
        terminalSeen.add(edge.target)
        terminalNodes.push(toRelationItem(dstNode))
      }
    }
  }

  return { initialNodes, terminalNodes }
}

export function computeFlowFitViewOptions(groups, nodes) {
  const rawGroups = Array.isArray(groups) ? groups : []
  const rawNodes = Array.isArray(nodes) ? nodes : []
  if (rawNodes.length > 12 && rawGroups.length > 0) {
    const topGroupIds = [...rawGroups]
      .sort(
        (a, b) =>
          (a.position?.y ?? 0) - (b.position?.y ?? 0) ||
          (a.position?.x ?? 0) - (b.position?.x ?? 0)
      )
      .slice(0, 4)
      .map((g) => ({ id: g.id }))
    return { padding: 0.18, maxZoom: 0.96, nodes: topGroupIds }
  }
  return { padding: 0.2, maxZoom: 1.04 }
}

export function buildFlowNodes({
  groups,
  nodes,
  activeField,
  isEditorMode,
  selectedNodeId,
  selectedGroupId,
  prevMeasuredById,
  prevNodePositionsById,
  activeResize,
  activeDrag,
  resizeHandlers
}) {
  const rawGroups = Array.isArray(groups) ? groups : []
  const rawNodes = Array.isArray(nodes) ? nodes : []
  const validGroupIds = new Set(rawGroups.map((g) => g?.id).filter(Boolean))

  const groupStats = new Map()
  const groupMembersMap = new Map()
  for (const n of rawNodes) {
    if (!n.groupId || !validGroupIds.has(n.groupId)) continue
    const progress = computeNodeProgress(n, activeField)
    const isDone = progress.pct >= 100 || Boolean(n.completed)
    const prev = groupStats.get(n.groupId) || { completed: 0, total: 0 }
    prev.total += 1
    if (isDone) prev.completed += 1
    groupStats.set(n.groupId, prev)

    const members = groupMembersMap.get(n.groupId) || []
    members.push(n)
    groupMembersMap.set(n.groupId, members)
  }

  const groupFlowNodes = rawGroups.map((g) => {
    const stats = groupStats.get(g.id) || { completed: 0, total: 0 }
    const members = groupMembersMap.get(g.id) || []
    const { width: baseGroupW, height: baseGroupH } = normalizeGroupDimensions(g)
    const liveResize = activeResize?.id === g.id ? activeResize : null
    const liveDrag = !liveResize && activeDrag?.id === g.id ? activeDrag : null
    const groupX = liveResize
      ? Math.round(liveResize.x)
      : liveDrag
        ? Math.round(liveDrag.x)
        : Number.isFinite(g.position?.x)
          ? g.position.x
          : 0
    const groupY = liveResize
      ? Math.round(liveResize.y)
      : liveDrag
        ? Math.round(liveDrag.y)
        : Number.isFinite(g.position?.y)
          ? g.position.y
          : 0
    const groupW = liveResize
      ? Math.max(GROUP_MIN_WIDTH, Math.round(liveResize.width))
      : baseGroupW
    const groupH = liveResize
      ? Math.max(GROUP_MIN_HEIGHT, Math.round(liveResize.height))
      : baseGroupH
    const preservedMeasured = prevMeasuredById.get(g.id)
    const seededMeasured = liveResize
      ? { width: groupW, height: groupH }
      : preservedMeasured &&
          Math.abs(preservedMeasured.width - groupW) < 2 &&
          Math.abs(preservedMeasured.height - groupH) < 2
        ? preservedMeasured
        : { width: groupW, height: groupH }

    const memberBounds = computeGroupMemberBounds(g, members, prevMeasuredById)

    return {
      id: g.id,
      type: 'roadmapGroup',
      position: { x: groupX, y: groupY },
      width: groupW,
      height: groupH,
      measured: seededMeasured,
      ...(liveResize ? { resizing: true } : {}),
      zIndex: -1,
      selectable: isEditorMode,
      connectable: false,
      draggable: isEditorMode,
      selected: isEditorMode && g.id === selectedGroupId,
      data: {
        title: g.title,
        level: g.level || '',
        completedNodes: stats.completed,
        totalNodes: stats.total,
        isEditorMode,
        minWidth: memberBounds.minSpanWidth,
        minHeight: memberBounds.minSpanHeight,
        shouldResize: (_id, params) => canResizeGroupTo(params, memberBounds),
        onResizeStart: resizeHandlers.onResizeStart,
        onResize: resizeHandlers.onResize,
        onResizeEnd: resizeHandlers.onResizeEnd
      }
    }
  })

  const groupById = new Map(rawGroups.map((g) => [g.id, g]))
  const topicFlowNodes = rawNodes.map((n) => {
    const progress = computeNodeProgress(n, activeField)
    const preservedMeasured = prevMeasuredById.get(n.id)
    const parentGroup =
      n.groupId && validGroupIds.has(n.groupId) ? groupById.get(n.groupId) : null
    const hasValidParent = Boolean(parentGroup)
    const liveParentResize = hasValidParent && activeResize?.id === n.groupId ? activeResize : null
    const liveNodeDrag = activeDrag?.id === n.id ? activeDrag : null
    const prevLiveChildPos = liveParentResize ? prevNodePositionsById.get(n.id) : null
    const rawX = liveNodeDrag
      ? liveNodeDrag.x
      : prevLiveChildPos && Number.isFinite(prevLiveChildPos.x)
        ? prevLiveChildPos.x
        : Number.isFinite(n.position?.x)
          ? n.position.x
          : 0
    const rawY = liveNodeDrag
      ? liveNodeDrag.y
      : prevLiveChildPos && Number.isFinite(prevLiveChildPos.y)
        ? prevLiveChildPos.y
        : Number.isFinite(n.position?.y)
          ? n.position.y
          : 0
    const childPos = hasValidParent
      ? {
          x: Math.max(GROUP_MIN_CHILD_X, rawX),
          y: Math.max(GROUP_MIN_CHILD_Y, rawY)
        }
      : { x: rawX, y: rawY }
    const { width: baseParentW, height: baseParentH } = normalizeGroupDimensions(parentGroup)
    const groupW = liveParentResize
      ? Math.max(GROUP_MIN_WIDTH, Math.round(liveParentResize.width))
      : baseParentW
    const groupH = liveParentResize
      ? Math.max(GROUP_MIN_HEIGHT, Math.round(liveParentResize.height))
      : baseParentH
    const childExtent = hasValidParent
      ? [
          [GROUP_MIN_CHILD_X, GROUP_MIN_CHILD_Y],
          [
            Math.max(GROUP_MIN_CHILD_X + 252, groupW - GROUP_PAD_RIGHT),
            Math.max(GROUP_MIN_CHILD_Y + 86, groupH - GROUP_PAD_BOTTOM)
          ]
        ]
      : undefined
    return {
      id: n.id,
      type: 'roadmapTopic',
      ...(hasValidParent ? { parentId: n.groupId, extent: childExtent } : {}),
      zIndex: 2,
      position: childPos,
      ...(preservedMeasured ? { measured: preservedMeasured } : {}),
      draggable: isEditorMode,
      connectable: isEditorMode,
      selected: n.id === selectedNodeId,
      data: {
        title: n.title,
        group: n.group || '',
        progressPct: progress.pct,
        isCompleted: progress.pct >= 100 || Boolean(n.completed),
        completedCount: progress.completed,
        totalCount: progress.total,
        isEditorMode
      }
    }
  })

  // Svelte Flow requires parent group nodes to appear before their child topic nodes
  return [...groupFlowNodes, ...topicFlowNodes]
}

export function buildFlowEdges({
  edges,
  roadmapHoverEdgeMode,
  hoveredNodeId,
  isEditorMode,
  selectedEdgeId,
  selectedNodeId
}) {
  const rawEdges = Array.isArray(edges) ? edges : []
  const mode = roadmapHoverEdgeMode || 'both'
  const editorFocusNodeId = hoveredNodeId || selectedNodeId

  return rawEdges.map((e) => {
    if (isEditorMode) {
      const isSelected = Boolean(selectedEdgeId && e.id === selectedEdgeId)
      const isIncoming = Boolean(editorFocusNodeId && e.target === editorFocusNodeId)
      const isOutgoing = Boolean(editorFocusNodeId && e.source === editorFocusNodeId)
      const edgeClass = isSelected
        ? 'roadmap-edge-visible roadmap-edge-editor roadmap-edge-selected'
        : isIncoming
          ? 'roadmap-edge-visible roadmap-edge-editor roadmap-edge-incoming'
          : isOutgoing
            ? 'roadmap-edge-visible roadmap-edge-editor roadmap-edge-outgoing'
            : 'roadmap-edge-visible roadmap-edge-editor'

      const markerEnd = isSelected
        ? 'roadmap-arrow-selected'
        : isIncoming
          ? 'roadmap-arrow-initial'
          : isOutgoing
            ? 'roadmap-arrow-terminal'
            : 'roadmap-arrow-neutral'

      const style = isSelected
        ? 'stroke: var(--accent-yellow); stroke-width: 2.8px;'
        : isIncoming
          ? 'stroke: var(--accent-blue); stroke-width: 2.3px;'
          : isOutgoing
            ? 'stroke: var(--accent-cyan); stroke-width: 2.3px;'
            : 'stroke: var(--roadmap-edge-color); stroke-width: 1.8px; opacity: 0.72;'

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'default',
        zIndex: isSelected ? 3 : 1,
        class: edgeClass,
        markerEnd,
        selectable: true,
        focusable: true,
        selected: isSelected,
        style
      }
    }

    const isIncoming = Boolean(hoveredNodeId && e.target === hoveredNodeId)
    const isOutgoing = Boolean(hoveredNodeId && e.source === hoveredNodeId)
    const isVisible =
      Boolean(hoveredNodeId) &&
      (mode === 'initial'
        ? isIncoming
        : mode === 'terminal'
          ? isOutgoing
          : isIncoming || isOutgoing)

    const edgeClass = !isVisible
      ? 'roadmap-edge-hidden'
      : isIncoming
        ? 'roadmap-edge-visible roadmap-edge-incoming'
        : 'roadmap-edge-visible roadmap-edge-outgoing'

    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'default',
      zIndex: 1,
      class: edgeClass,
      markerEnd: isIncoming ? 'roadmap-arrow-initial' : 'roadmap-arrow-terminal',
      selectable: false,
      focusable: false,
      style: isVisible
        ? isIncoming
          ? 'stroke: var(--accent-blue); stroke-width: 2.3px;'
          : 'stroke: var(--accent-cyan); stroke-width: 2.3px;'
        : 'stroke: var(--roadmap-edge-color); stroke-width: 2px;'
    }
  })
}

export function getFieldCardMeta(roadmaps, fieldName) {
  const rm = roadmaps?.[fieldName]
  const completed = rm?.progress?.completed ?? 0
  const total = rm?.progress?.total ?? 0
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0
  const isManual = Boolean(rm?.isManual)
  const rawDesc = typeof rm?.description === 'string' ? rm.description.trim() : ''
  const isDescriptionEmpty = isManual && !rawDesc
  const description =
    rawDesc ||
    (isManual
      ? 'Belum ada deskripsi bidang. Buka Mode Editor untuk menambahkan.'
      : `Kurikulum pembelajaran terstruktur untuk bidang ${fieldName} dalam Software Engineering.`)
  return {
    completed,
    total,
    pct,
    description,
    isDescriptionEmpty,
    isManual
  }
}

export function getDifficultyBadgeClass(difficulty) {
  const d = String(difficulty || 'Sedang').toLowerCase()
  if (d === 'mudah') return 'roadmap-badge-mudah'
  if (d === 'sulit') return 'roadmap-badge-sulit'
  return 'roadmap-badge-sedang'
}

export function getReferenceTagClass(type) {
  const t = String(type || 'Article').trim().toLowerCase()
  if (t === 'video') return 'roadmap-ref-tag-video'
  if (t === 'course') return 'roadmap-ref-tag-course'
  if (t === 'docs') return 'roadmap-ref-tag-docs'
  if (t === 'book') return 'roadmap-ref-tag-book'
  if (t === 'paper') return 'roadmap-ref-tag-paper'
  if (t === 'blog') return 'roadmap-ref-tag-blog'
  if (t === 'file' || t === 'slide' || t === 'note') return 'roadmap-ref-tag-docs'
  return 'roadmap-ref-tag-article'
}

export function validateEdgeConnection(roadmap, connection) {
  if (!roadmap || !connection?.source || !connection?.target) return false
  if (connection.source === connection.target) return false
  const rawNodes = Array.isArray(roadmap.nodes) ? roadmap.nodes : []
  const nodeIds = new Set(rawNodes.map((n) => n.id))
  if (!nodeIds.has(connection.source) || !nodeIds.has(connection.target)) return false
  const rawEdges = Array.isArray(roadmap.edges) ? roadmap.edges : []
  return !rawEdges.some(
    (e) => e.source === connection.source && e.target === connection.target
  )
}

const ROADMAP_NODE_W = 240
const ROADMAP_NODE_H_EST = 84
const ROADMAP_DUMMY_W = 48
const MICRO_H_GAP = 32
const MICRO_V_GAP = 124
const GROUP_PAD_X = 24
const GROUP_HEADER_H = 54
const GROUP_PAD_BOTTOM = 24
const GROUP_H_GAP = 72
const GROUP_V_GAP = 92
const ROADMAP_CENTER_X = 320
const ROADMAP_TOP_Y = 20

export function buildLinearEdges(nodes = []) {
  const edges = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const src = nodes[i]?.id
    const dst = nodes[i + 1]?.id
    if (src && dst && src !== dst) {
      edges.push({
        id: `e_${src}_${dst}`,
        source: src,
        target: dst
      })
    }
  }
  return edges
}

export function isLegacySyntheticGridEdges(nodes = [], edges = []) {
  if (!Array.isArray(nodes) || nodes.length < 3 || !Array.isArray(edges) || edges.length === 0) {
    return false
  }
  const layerPattern = [1, 2, 3, 2, 3]
  const layers = []
  let idx = 0
  let pIdx = 0
  while (idx < nodes.length) {
    const cap = layerPattern[pIdx % layerPattern.length]
    layers.push(nodes.slice(idx, idx + cap))
    idx += cap
    pIdx += 1
  }

  const syntheticPairs = new Set()
  for (let r = 0; r < layers.length - 1; r++) {
    const parents = layers[r]
    const children = layers[r + 1]
    children.forEach((child, cIdx) => {
      const parentIdx = Math.min(
        parents.length - 1,
        Math.floor((cIdx / Math.max(children.length, 1)) * parents.length)
      )
      const parent = parents[parentIdx]
      if (parent && child) {
        syntheticPairs.add(`${parent.id}->${child.id}`)
      }
    })
  }

  if (edges.length !== syntheticPairs.size) return false
  return edges.every((e) => syntheticPairs.has(`${e.source}->${e.target}`))
}

export function sanitizeAndReduceDagEdges(nodes = [], rawEdges = []) {
  const indexById = new Map(nodes.map((n, i) => [n.id, i]))
  const rawPairSet = new Set()
  const filtered = []

  for (const e of rawEdges || []) {
    if (!e?.source || !e?.target || e.source === e.target) continue
    if (!indexById.has(e.source) || !indexById.has(e.target)) continue
    const key = `${e.source}->${e.target}`
    if (rawPairSet.has(key)) continue
    rawPairSet.add(key)
    filtered.push({
      id: e.id || `e_${e.source}_${e.target}`,
      source: e.source,
      target: e.target
    })
  }

  const directed = []
  for (const e of filtered) {
    const reverseKey = `${e.target}->${e.source}`
    if (rawPairSet.has(reverseKey)) {
      if ((indexById.get(e.source) ?? 0) < (indexById.get(e.target) ?? 0)) {
        directed.push(e)
      }
    } else {
      directed.push(e)
    }
  }

  const adjRaw = new Map(nodes.map((n) => [n.id, []]))
  for (const e of directed) {
    adjRaw.get(e.source).push(e)
  }
  for (const list of adjRaw.values()) {
    list.sort((a, b) => (indexById.get(a.target) ?? 0) - (indexById.get(b.target) ?? 0))
  }

  // 0 = unvisited, 1 = visiting (active recursion stack), 2 = done
  const visitState = new Map()
  const acyclicEdges = []

  function dfs(u) {
    visitState.set(u, 1)
    for (const edge of adjRaw.get(u) || []) {
      const v = edge.target
      const st = visitState.get(v) || 0
      if (st === 1) continue
      acyclicEdges.push(edge)
      if (st === 0) {
        dfs(v)
      }
    }
    visitState.set(u, 2)
  }

  for (const n of nodes) {
    if ((visitState.get(n.id) || 0) === 0) {
      dfs(n.id)
    }
  }

  // Transitive reduction: drop direct edge u->w when an indirect path u -> v ->* w exists
  const adj = new Map(nodes.map((n) => [n.id, []]))
  for (const e of acyclicEdges) {
    adj.get(e.source).push(e.target)
  }

  const reachableIndirect = new Map()
  for (const n of nodes) {
    const indirectSet = new Set()
    const directNeighbors = adj.get(n.id) || []
    const queue = []
    for (const v of directNeighbors) {
      for (const w of adj.get(v) || []) {
        if (!indirectSet.has(w)) {
          indirectSet.add(w)
          queue.push(w)
        }
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()
      for (const nxt of adj.get(cur) || []) {
        if (!indirectSet.has(nxt)) {
          indirectSet.add(nxt)
          queue.push(nxt)
        }
      }
    }
    reachableIndirect.set(n.id, indirectSet)
  }

  return acyclicEdges.filter((e) => !reachableIndirect.get(e.source)?.has(e.target))
}

function computeSugiyamaLayersAndOrder(items = [], edges = [], indexById = new Map()) {
  if (items.length === 0) {
    return { layerMap: new Map(), maxLayer: 0, layerItems: [[]], posInLayer: new Map() }
  }

  const parentsMap = new Map(items.map((n) => [n.id, []]))
  const childrenMap = new Map(items.map((n) => [n.id, []]))
  const inDegree = new Map(items.map((n) => [n.id, 0]))

  for (const e of edges) {
    if (!parentsMap.has(e.target) || !childrenMap.has(e.source)) continue
    parentsMap.get(e.target).push(e.source)
    childrenMap.get(e.source).push(e.target)
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1)
  }

  const ready = items
    .filter((n) => (inDegree.get(n.id) || 0) === 0)
    .map((n) => n.id)
    .sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))

  const topoOrder = []
  const visited = new Set()
  while (ready.length > 0) {
    const u = ready.shift()
    if (visited.has(u)) continue
    visited.add(u)
    topoOrder.push(u)
    for (const v of childrenMap.get(u) || []) {
      const nextDeg = (inDegree.get(v) || 0) - 1
      inDegree.set(v, nextDeg)
      if (nextDeg === 0) {
        ready.push(v)
        ready.sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))
      }
    }
  }
  for (const n of items) {
    if (!visited.has(n.id)) topoOrder.push(n.id)
  }

  const layerMap = new Map()
  for (const id of topoOrder) {
    const ps = parentsMap.get(id) || []
    if (ps.length === 0) {
      layerMap.set(id, 0)
    } else {
      let maxParentLayer = 0
      for (const p of ps) {
        maxParentLayer = Math.max(maxParentLayer, layerMap.get(p) ?? 0)
      }
      layerMap.set(id, maxParentLayer + 1)
    }
  }

  for (const id of topoOrder) {
    const ps = parentsMap.get(id) || []
    const cs = childrenMap.get(id) || []
    if (ps.length === 0 && cs.length > 0) {
      let minChildLayer = Infinity
      for (const c of cs) {
        minChildLayer = Math.min(minChildLayer, layerMap.get(c) ?? 0)
      }
      if (Number.isFinite(minChildLayer) && minChildLayer > 1) {
        layerMap.set(id, minChildLayer - 1)
      }
    }
  }

  let minLayer = Infinity
  for (const l of layerMap.values()) {
    if (l < minLayer) minLayer = l
  }
  if (!Number.isFinite(minLayer)) minLayer = 0
  let maxLayer = 0
  for (const [id, l] of layerMap.entries()) {
    const shifted = l - minLayer
    layerMap.set(id, shifted)
    if (shifted > maxLayer) maxLayer = shifted
  }

  const layerItems = Array.from({ length: maxLayer + 1 }, () => [])
  const vParents = new Map()
  const vChildren = new Map()

  for (const n of items) {
    const l = layerMap.get(n.id) ?? 0
    layerItems[l].push({ id: n.id, isDummy: false, orderHint: indexById.get(n.id) ?? 0 })
    vParents.set(n.id, [])
    vChildren.set(n.id, [])
  }

  for (const e of edges) {
    const lSrc = layerMap.get(e.source)
    const lDst = layerMap.get(e.target)
    if (lSrc === undefined || lDst === undefined) continue
    if (lDst - lSrc <= 1) {
      vChildren.get(e.source).push(e.target)
      vParents.get(e.target).push(e.source)
    } else {
      let prevId = e.source
      const hint = ((indexById.get(e.source) ?? 0) + (indexById.get(e.target) ?? 0)) / 2
      for (let l = lSrc + 1; l < lDst; l++) {
        const dummyId = `__dummy_${e.source}_${e.target}_${l}`
        layerItems[l].push({ id: dummyId, isDummy: true, orderHint: hint })
        vParents.set(dummyId, [prevId])
        vChildren.set(dummyId, [])
        vChildren.get(prevId).push(dummyId)
        prevId = dummyId
      }
      vChildren.get(prevId).push(e.target)
      vParents.get(e.target).push(prevId)
    }
  }

  for (const list of layerItems) {
    list.sort((a, b) => a.orderHint - b.orderHint)
  }

  const posInLayer = new Map()
  const refreshLayerIndices = (l) => {
    layerItems[l].forEach((item, idx) => posInLayer.set(item.id, idx))
  }
  for (let l = 0; l <= maxLayer; l++) refreshLayerIndices(l)

  for (let pass = 0; pass < 4; pass++) {
    for (let l = 1; l <= maxLayer; l++) {
      const decorated = layerItems[l].map((item, curIdx) => {
        const ps = vParents.get(item.id) || []
        const score =
          ps.length > 0
            ? ps.reduce((acc, p) => acc + (posInLayer.get(p) ?? curIdx), 0) / ps.length
            : curIdx
        return { item, score, curIdx }
      })
      decorated.sort((a, b) => a.score - b.score || a.curIdx - b.curIdx)
      layerItems[l] = decorated.map((d) => d.item)
      refreshLayerIndices(l)
    }

    for (let l = maxLayer - 1; l >= 0; l--) {
      const decorated = layerItems[l].map((item, curIdx) => {
        const cs = vChildren.get(item.id) || []
        const hasChildren = cs.length > 0
        const score = hasChildren
          ? cs.reduce((acc, c) => acc + (posInLayer.get(c) ?? curIdx), 0) / cs.length
          : Number.POSITIVE_INFINITY
        return { item, score, hasChildren, curIdx }
      })
      decorated.sort((a, b) => {
        if (a.hasChildren !== b.hasChildren) return a.hasChildren ? -1 : 1
        return a.score - b.score || a.curIdx - b.curIdx
      })
      layerItems[l] = decorated.map((d) => d.item)
      refreshLayerIndices(l)
    }
  }

  return { layerMap, maxLayer, layerItems, posInLayer }
}

function buildCleanGroupTitleFromLead(rawTitle = '', fallback = 'Kelompok Materi') {
  const stripped = String(rawTitle || '')
    .trim()
    .replace(/^\d+[.)\s-]+/, '')
    .trim()
  if (!stripped) return fallback
  if (stripped.length <= 30) return stripped
  const words = stripped.split(/\s+/)
  let acc = ''
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w
    if (next.length > 28) break
    acc = next
  }
  return acc || stripped.slice(0, 28).trim()
}

function assignAutoGroups(nodes = [], edges = []) {
  if (nodes.length === 0) return new Map()
  if (nodes.length < 4) {
    const title = buildCleanGroupTitleFromLead(nodes[0]?.level || nodes[0]?.title, 'Fondasi Materi')
    return new Map(nodes.map((n) => [n.id, title]))
  }

  const indexById = new Map(nodes.map((n, i) => [n.id, i]))
  const { layerMap, posInLayer } = computeSugiyamaLayersAndOrder(nodes, edges, indexById)

  const childrenMap = new Map(nodes.map((n) => [n.id, []]))
  const parentsMap = new Map(nodes.map((n) => [n.id, []]))
  for (const e of edges) {
    if (childrenMap.has(e.source) && parentsMap.has(e.target)) {
      childrenMap.get(e.source).push(e.target)
      parentsMap.get(e.target).push(e.source)
    }
  }

  const distinctLevels = new Set(nodes.map((n) => String(n.level || '').trim()).filter(Boolean))
  const useLevelStages = distinctLevels.size >= 2

  const stageKeyOf = (node) => {
    if (useLevelStages) {
      return String(node.level || 'Inti').trim()
    }
    const layer = layerMap.get(node.id) ?? 0
    return `band_${Math.floor(layer / 4)}`
  }

  const sortedIds = [...nodes]
    .sort((a, b) => {
      const la = layerMap.get(a.id) ?? 0
      const lb = layerMap.get(b.id) ?? 0
      if (la !== lb) return la - lb
      const pa = posInLayer.get(a.id) ?? 0
      const pb = posInLayer.get(b.id) ?? 0
      if (pa !== pb) return pa - pb
      return (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0)
    })
    .map((n) => n.id)

  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const targetMaxSize = nodes.length >= 30 ? 5 : 4
  const clusters = []
  const nodeClusterIdx = new Map()

  for (const seedId of sortedIds) {
    if (nodeClusterIdx.has(seedId)) continue
    const seedStage = stageKeyOf(nodeById.get(seedId))
    const seedCol = posInLayer.get(seedId) ?? 0
    const cluster = [seedId]
    const clusterIdx = clusters.length
    nodeClusterIdx.set(seedId, clusterIdx)

    let cursor = seedId
    while (cluster.length < targetMaxSize) {
      const outSameStage = (childrenMap.get(cursor) || []).filter(
        (cid) => !nodeClusterIdx.has(cid) && stageKeyOf(nodeById.get(cid)) === seedStage
      )
      if (outSameStage.length === 0) break

      if (cluster.length === 1 && outSameStage.length >= 3 && (parentsMap.get(seedId) || []).length === 0) {
        break
      }

      outSameStage.sort((a, b) => {
        const da = Math.abs((posInLayer.get(a) ?? 0) - seedCol)
        const db = Math.abs((posInLayer.get(b) ?? 0) - seedCol)
        if (da !== db) return da - db
        return (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0)
      })

      const picked = outSameStage[0]
      cluster.push(picked)
      nodeClusterIdx.set(picked, clusterIdx)
      cursor = picked
    }

    clusters.push(cluster)
  }

  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const cluster = clusters[cIdx]
    if (cluster.length !== 1) continue
    const lonelyId = cluster[0]
    const outDeg = (childrenMap.get(lonelyId) || []).length
    const inDeg = (parentsMap.get(lonelyId) || []).length
    if (outDeg >= 2 || inDeg >= 2) continue

    const lonelyStage = stageKeyOf(nodeById.get(lonelyId))
    const neighbors = [...(parentsMap.get(lonelyId) || []), ...(childrenMap.get(lonelyId) || [])]
    let bestTargetCluster = -1
    let bestScore = Infinity

    for (const nbId of neighbors) {
      const nbClusterIdx = nodeClusterIdx.get(nbId)
      if (nbClusterIdx === undefined || nbClusterIdx === cIdx) continue
      const nbCluster = clusters[nbClusterIdx]
      if (!nbCluster || nbCluster.length === 0 || nbCluster.length >= 6) continue
      if (stageKeyOf(nodeById.get(nbId)) !== lonelyStage) continue
      const score = nbCluster.length + Math.abs((posInLayer.get(nbId) ?? 0) - (posInLayer.get(lonelyId) ?? 0)) * 0.25
      if (score < bestScore) {
        bestScore = score
        bestTargetCluster = nbClusterIdx
      }
    }

    if (bestTargetCluster >= 0) {
      clusters[bestTargetCluster].push(lonelyId)
      nodeClusterIdx.set(lonelyId, bestTargetCluster)
      clusters[cIdx] = []
    }
  }

  const usedTitles = new Map()
  const groupTitleByNodeId = new Map()

  for (const cluster of clusters) {
    if (cluster.length === 0) continue
    cluster.sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))
    const leadNode = nodeById.get(cluster[0])
    const baseTitle = buildCleanGroupTitleFromLead(leadNode?.title, leadNode?.level || 'Kelompok Materi')
    const count = (usedTitles.get(baseTitle.toLowerCase()) || 0) + 1
    usedTitles.set(baseTitle.toLowerCase(), count)
    const uniqueTitle = count === 1 ? baseTitle : `${baseTitle} (${count})`

    for (const id of cluster) {
      groupTitleByNodeId.set(id, uniqueTitle)
    }
  }

  return groupTitleByNodeId
}

function layoutSingleGroupContent(groupNodes = [], intraEdges = [], globalIndexById = new Map()) {
  if (groupNodes.length === 0) {
    return {
      width: ROADMAP_NODE_W + GROUP_PAD_X * 2,
      height: GROUP_HEADER_H + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM,
      relPositions: new Map()
    }
  }

  const sortedNodes = [...groupNodes].sort(
    (a, b) => (globalIndexById.get(a.id) ?? 0) - (globalIndexById.get(b.id) ?? 0)
  )

  if (sortedNodes.length === 1) {
    return {
      width: ROADMAP_NODE_W + GROUP_PAD_X * 2,
      height: GROUP_HEADER_H + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM,
      relPositions: new Map([[sortedNodes[0].id, { x: GROUP_PAD_X, y: GROUP_HEADER_H }]])
    }
  }

  if (intraEdges.length === 0) {
    const cols = sortedNodes.length > 5 ? 2 : 1
    const rowGap = ROADMAP_NODE_H_EST + 24
    const relPositions = new Map()
    let maxRow = 0
    sortedNodes.forEach((n, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      if (row > maxRow) maxRow = row
      relPositions.set(n.id, {
        x: Math.round(GROUP_PAD_X + col * (ROADMAP_NODE_W + MICRO_H_GAP)),
        y: Math.round(GROUP_HEADER_H + row * rowGap)
      })
    })
    return {
      width: Math.round(GROUP_PAD_X * 2 + cols * ROADMAP_NODE_W + (cols - 1) * MICRO_H_GAP),
      height: Math.round(GROUP_HEADER_H + maxRow * rowGap + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM),
      relPositions
    }
  }

  const undirAdj = new Map(sortedNodes.map((n) => [n.id, []]))
  for (const e of intraEdges) {
    if (undirAdj.has(e.source) && undirAdj.has(e.target)) {
      undirAdj.get(e.source).push(e.target)
      undirAdj.get(e.target).push(e.source)
    }
  }

  const visited = new Set()
  const components = []

  for (const n of sortedNodes) {
    if (visited.has(n.id)) continue
    const compIds = []
    const queue = [n.id]
    visited.add(n.id)
    while (queue.length > 0) {
      const cur = queue.shift()
      compIds.push(cur)
      for (const nb of undirAdj.get(cur) || []) {
        if (!visited.has(nb)) {
          visited.add(nb)
          queue.push(nb)
        }
      }
    }
    const compSet = new Set(compIds)
    const compNodes = sortedNodes.filter((item) => compSet.has(item.id))
    const compEdges = intraEdges.filter((e) => compSet.has(e.source) && compSet.has(e.target))
    components.push({ compNodes, compEdges })
  }

  const laidOutComponents = components.map(({ compNodes, compEdges }) => {
    const localIdx = new Map(compNodes.map((n, i) => [n.id, globalIndexById.get(n.id) ?? i]))
    const { maxLayer, layerItems } = computeSugiyamaLayersAndOrder(compNodes, compEdges, localIdx)

    const rawPos = new Map()
    let minX = Infinity
    let maxX = -Infinity
    let maxY = 0

    for (let l = 0; l <= maxLayer; l++) {
      const items = layerItems[l] || []
      if (items.length === 0) continue
      const widths = items.map((it) => (it.isDummy ? ROADMAP_DUMMY_W : ROADMAP_NODE_W))
      const totalW =
        widths.reduce((acc, w) => acc + w, 0) + Math.max(0, items.length - 1) * MICRO_H_GAP
      let cx = -totalW / 2
      const cy = l * MICRO_V_GAP

      items.forEach((it, idx) => {
        if (!it.isDummy) {
          rawPos.set(it.id, { x: cx, y: cy })
          if (cx < minX) minX = cx
          if (cx + ROADMAP_NODE_W > maxX) maxX = cx + ROADMAP_NODE_W
          if (cy + ROADMAP_NODE_H_EST > maxY) maxY = cy + ROADMAP_NODE_H_EST
        }
        cx += widths[idx] + MICRO_H_GAP
      })
    }

    if (!Number.isFinite(minX)) minX = 0
    if (!Number.isFinite(maxX) || maxX <= minX) maxX = minX + ROADMAP_NODE_W
    if (maxY <= 0) maxY = ROADMAP_NODE_H_EST

    const normalized = new Map()
    for (const [id, p] of rawPos.entries()) {
      normalized.set(id, { x: Math.round(p.x - minX), y: Math.round(p.y) })
    }

    return {
      width: Math.round(maxX - minX),
      height: Math.round(maxY),
      positions: normalized
    }
  })

  const relPositions = new Map()
  const maxContentRowWidth = 600
  let cursorX = GROUP_PAD_X
  let cursorY = GROUP_HEADER_H
  let rowMaxH = 0
  let maxUsedRight = GROUP_PAD_X + ROADMAP_NODE_W
  let maxUsedBottom = GROUP_HEADER_H + ROADMAP_NODE_H_EST

  laidOutComponents.forEach((comp, idx) => {
    if (idx > 0 && cursorX + comp.width > GROUP_PAD_X + maxContentRowWidth) {
      cursorX = GROUP_PAD_X
      cursorY += rowMaxH + 36
      rowMaxH = 0
    }

    for (const [id, p] of comp.positions.entries()) {
      relPositions.set(id, { x: Math.round(cursorX + p.x), y: Math.round(cursorY + p.y) })
    }

    maxUsedRight = Math.max(maxUsedRight, cursorX + comp.width)
    maxUsedBottom = Math.max(maxUsedBottom, cursorY + comp.height)
    rowMaxH = Math.max(rowMaxH, comp.height)
    cursorX += comp.width + MICRO_H_GAP
  })

  return {
    width: Math.round(maxUsedRight + GROUP_PAD_X),
    height: Math.round(maxUsedBottom + GROUP_PAD_BOTTOM),
    relPositions
  }
}

export function layoutRoadmapGraph(
  rawNodes = [],
  rawEdges = [],
  { fallbackToLinear = true, existingGroups = [] } = {}
) {
  const nodes = Array.isArray(rawNodes) ? rawNodes.map((n) => ({ ...n })) : []
  if (nodes.length === 0) return { groups: [], nodes: [], edges: [] }

  let edges = sanitizeAndReduceDagEdges(nodes, rawEdges)
  if (edges.length === 0 && nodes.length > 1 && fallbackToLinear) {
    edges = buildLinearEdges(nodes)
  }

  const globalIndexById = new Map(nodes.map((n, i) => [n.id, i]))
  const existingGroupTitleById = new Map(
    (Array.isArray(existingGroups) ? existingGroups : [])
      .filter((g) => g && g.id && g.title)
      .map((g) => [g.id, String(g.title).trim()])
  )

  const explicitGroupById = new Map()
  const distinctExplicitGroups = new Set()
  for (const n of nodes) {
    const rawGroup = String(n.group || existingGroupTitleById.get(n.groupId) || '').trim()
    if (rawGroup) {
      explicitGroupById.set(n.id, rawGroup)
      distinctExplicitGroups.add(rawGroup.toLowerCase())
    }
  }

  const shouldUseExplicit =
    (nodes.length < 4 && explicitGroupById.size === nodes.length) ||
    (distinctExplicitGroups.size >= 2 && explicitGroupById.size >= Math.ceil(nodes.length * 0.6))

  const resolvedGroupTitleByNodeId = new Map()
  if (shouldUseExplicit) {
    const parentsMap = new Map(nodes.map((n) => [n.id, []]))
    const childrenMap = new Map(nodes.map((n) => [n.id, []]))
    for (const e of edges) {
      parentsMap.get(e.target)?.push(e.source)
      childrenMap.get(e.source)?.push(e.target)
    }

    for (const n of nodes) {
      let gTitle = explicitGroupById.get(n.id) || ''
      if (!gTitle) {
        const neighbors = [...(parentsMap.get(n.id) || []), ...(childrenMap.get(n.id) || [])]
        for (const nbId of neighbors) {
          if (explicitGroupById.has(nbId)) {
            gTitle = explicitGroupById.get(nbId)
            break
          }
        }
      }
      resolvedGroupTitleByNodeId.set(n.id, gTitle || buildCleanGroupTitleFromLead(n.level || n.title, 'Materi Terkait'))
    }
  } else {
    const autoMap = assignAutoGroups(nodes, edges)
    for (const n of nodes) {
      resolvedGroupTitleByNodeId.set(n.id, autoMap.get(n.id) || 'Materi Utama')
    }
  }

  const bucketMap = new Map()
  const groupBuckets = []
  for (const n of nodes) {
    const title = resolvedGroupTitleByNodeId.get(n.id)
    const key = title.toLowerCase()
    if (!bucketMap.has(key)) {
      const slug =
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 24) || 'group'
      const bucket = {
        id: `grp_${groupBuckets.length}_${slug}`,
        key,
        title,
        level: String(n.level || '').trim(),
        nodes: [],
        orderIndex: globalIndexById.get(n.id) ?? groupBuckets.length
      }
      bucketMap.set(key, bucket)
      groupBuckets.push(bucket)
    }
    bucketMap.get(key).nodes.push(n)
  }

  const nodeToGroupId = new Map()
  for (const g of groupBuckets) {
    for (const n of g.nodes) {
      nodeToGroupId.set(n.id, g.id)
    }
  }

  const relPosByNodeId = new Map()
  for (const g of groupBuckets) {
    const memberSet = new Set(g.nodes.map((n) => n.id))
    const intraEdges = edges.filter((e) => memberSet.has(e.source) && memberSet.has(e.target))
    const micro = layoutSingleGroupContent(g.nodes, intraEdges, globalIndexById)
    g.width = micro.width
    g.height = micro.height
    for (const [id, relPos] of micro.relPositions.entries()) {
      relPosByNodeId.set(id, relPos)
    }
  }

  const macroPairSet = new Set()
  const rawMacroEdges = []
  for (const e of edges) {
    const gSrc = nodeToGroupId.get(e.source)
    const gDst = nodeToGroupId.get(e.target)
    if (!gSrc || !gDst || gSrc === gDst) continue
    const key = `${gSrc}->${gDst}`
    if (macroPairSet.has(key)) continue
    macroPairSet.add(key)
    rawMacroEdges.push({ id: `me_${gSrc}_${gDst}`, source: gSrc, target: gDst })
  }

  const macroEdges = sanitizeAndReduceDagEdges(groupBuckets, rawMacroEdges)
  const groupPosById = new Map()

  if (macroEdges.length === 0 && groupBuckets.length > 1) {
    const cols = Math.min(3, Math.max(2, Math.ceil(Math.sqrt(groupBuckets.length))))
    let curY = ROADMAP_TOP_Y
    for (let r = 0; r < groupBuckets.length; r += cols) {
      const rowGroups = groupBuckets.slice(r, r + cols)
      const totalW =
        rowGroups.reduce((acc, g) => acc + g.width, 0) + Math.max(0, rowGroups.length - 1) * GROUP_H_GAP
      let cx = ROADMAP_CENTER_X - totalW / 2
      let rowMaxH = 0
      for (const g of rowGroups) {
        groupPosById.set(g.id, { x: Math.round(cx), y: Math.round(curY) })
        cx += g.width + GROUP_H_GAP
        if (g.height > rowMaxH) rowMaxH = g.height
      }
      curY += rowMaxH + GROUP_V_GAP
    }
  } else {
    const groupIdxById = new Map(groupBuckets.map((g, i) => [g.id, i]))
    const groupById = new Map(groupBuckets.map((g) => [g.id, g]))
    const { maxLayer, layerItems } = computeSugiyamaLayersAndOrder(
      groupBuckets,
      macroEdges,
      groupIdxById
    )

    let curY = ROADMAP_TOP_Y
    for (let l = 0; l <= maxLayer; l++) {
      const items = layerItems[l] || []
      if (items.length === 0) continue

      const widths = items.map((it) => (it.isDummy ? ROADMAP_DUMMY_W : groupById.get(it.id)?.width || 288))
      const totalW =
        widths.reduce((acc, w) => acc + w, 0) + Math.max(0, items.length - 1) * GROUP_H_GAP
      let cx = ROADMAP_CENTER_X - totalW / 2
      let layerMaxH = 0

      items.forEach((it, idx) => {
        if (!it.isDummy) {
          const g = groupById.get(it.id)
          groupPosById.set(it.id, { x: Math.round(cx), y: Math.round(curY) })
          if (g && g.height > layerMaxH) layerMaxH = g.height
        }
        cx += widths[idx] + GROUP_H_GAP
      })

      if (layerMaxH > 0) {
        curY += layerMaxH + GROUP_V_GAP
      }
    }
  }

  const positionedGroups = groupBuckets.map((g) => ({
    id: g.id,
    title: g.title,
    level: g.level || '',
    position: groupPosById.get(g.id) || { x: ROADMAP_TOP_Y, y: ROADMAP_TOP_Y },
    width: g.width,
    height: g.height
  }))

  const positionedNodes = nodes.map((n) => ({
    ...n,
    groupId: nodeToGroupId.get(n.id),
    group: resolvedGroupTitleByNodeId.get(n.id) || '',
    position: relPosByNodeId.get(n.id) || { x: GROUP_PAD_X, y: GROUP_HEADER_H }
  }))

  return { groups: positionedGroups, nodes: positionedNodes, edges }
}

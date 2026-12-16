import { computeNodeGroups, prepareGroupedForceData, getGroupableProperties } from './graphLayout.js'
import {
  createDefaultGraphFilter,
  countActiveFilterRules,
  getSingleActiveFieldFilter,
  getFilterableProperties,
  filterGraphData,
  sanitizeGraphFilterTree
} from './graphFilter.js'
import {
  DEFAULT_GRAPH_SETTINGS,
  DEFAULT_GRAPH_GROUP_BY,
  sanitizeGraphSettings,
  sanitizeGraphGroupBy,
  computeLabelOpacity
} from './graphSettings.js'
import { computeHoverContext } from './workspaceLayoutHelpers.js'
import {
  createUnderstandingForceSimulation,
  applyForceSettingsToSimulation
} from './workspaceForceSimulation.js'

export function createGraphCanvasController({
  getUnderstandingNodes,
  getUnderstandingLinks,
  getFields,
  getFieldColor,
  onNodeClickOpenRoadmap
}) {
  let simNodes = $state.raw([])
  let simLinks = $state.raw([])
  let simTickVersion = $state(0)
  let simulation = null
  let graphTickRafId = null
  let activeGroupCenters = new Map()
  let activeNodeGroupMap = new Map()

  let canvasContainer = $state(null)
  let canvasWidth = $state(960)
  let canvasHeight = $state(640)
  let panX = $state(0)
  let panY = $state(0)
  let scale = $state(1)
  let isPanning = $state(false)
  let panStart = { x: 0, y: 0 }
  let draggedNodeId = $state(null)
  let nodeDragOrigin = { x: 0, y: 0, moved: false }
  let pendingCameraRestore = null

  let hoveredNodeId = $state(null)
  let graphFilter = $state(createDefaultGraphFilter())
  let graphGroupBy = $state({ ...DEFAULT_GRAPH_GROUP_BY })
  let graphSettings = $state({ ...DEFAULT_GRAPH_SETTINGS })
  let activeGraphPopover = $state(null)

  let filterableProperties = $derived(getFilterableProperties(getUnderstandingNodes(), getFields()))
  let groupableProperties = $derived(getGroupableProperties())
  let hoveredNode = $derived(hoveredNodeId ? simNodes.find((n) => n.id === hoveredNodeId) || null : null)
  let activeFilterCount = $derived(countActiveFilterRules(graphFilter))
  let singleSelectedField = $derived(getSingleActiveFieldFilter(graphFilter, getFields()))
  let activeGroupLabel = $derived.by(() => {
    const prop = graphGroupBy?.property || ''
    if (!prop) return ''
    return groupableProperties.find((p) => p.id === prop)?.label || prop.replace(/^prop:/, '')
  })
  let labelBaseOpacity = $derived(computeLabelOpacity(scale, graphSettings.textFadeThreshold, false))
  let hoverContext = $derived(computeHoverContext(hoveredNodeId, simLinks))
  let nodeGroups = $derived.by(() => {
    void simTickVersion
    return computeNodeGroups({ simNodes, groupBy: graphGroupBy, getFieldColor })
  })
  let groupColorByKey = $derived(new Map(nodeGroups.map((g) => [g.key, g.color.hex])))

  let resizeObserver = null

  function cancelPendingGraphTick() {
    if (graphTickRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(graphTickRafId)
      graphTickRafId = null
    }
  }

  function scheduleGraphFrameSync() {
    if (graphTickRafId !== null) return
    if (typeof requestAnimationFrame !== 'function') { simTickVersion += 1; return }
    graphTickRafId = requestAnimationFrame(() => {
      graphTickRafId = null
      simTickVersion += 1
    })
  }

  function initOrUpdateForceSimulation(nodesData, linksData, fieldList) {
    cancelPendingGraphTick()
    if (simulation) simulation.stop()
    const { preparedNodes, preparedLinks, groupCenters, nodeGroupMap } = prepareGroupedForceData(
      nodesData, linksData, graphGroupBy, fieldList, simNodes, getFieldColor
    )
    activeGroupCenters = groupCenters
    activeNodeGroupMap = nodeGroupMap
    simNodes = preparedNodes
    simLinks = preparedLinks
    simTickVersion += 1
    simulation = createUnderstandingForceSimulation({
      simNodes, simLinks, activeGroupCenters, activeNodeGroupMap, graphGroupBy, graphSettings,
      onTick: scheduleGraphFrameSync
    })
  }

  function applyFieldFilterToSimulation({ recenter = false } = {}) {
    const { nodes: filteredNodes, links: filteredLinks } = filterGraphData(
      getUnderstandingNodes(), getUnderstandingLinks(), graphFilter
    )
    initOrUpdateForceSimulation(filteredNodes, filteredLinks, getFields() || [])
    if (recenter) resetCameraView()
  }

  function resetCameraView() {
    pendingCameraRestore = null
    scale = 1
    panX = canvasWidth / 2
    panY = canvasHeight / 2 - 20
  }

  function restoreCamera(cam, isGraphActive) {
    if (!cam || !Number.isFinite(cam.scale)) {
      resetCameraView()
      return
    }
    const rect = canvasContainer?.getBoundingClientRect?.()
    if (rect && rect.width > 0 && rect.height > 0 && isGraphActive) {
      canvasWidth = rect.width
      canvasHeight = rect.height
      scale = cam.scale
      panX = Number.isFinite(cam.offsetX) ? rect.width / 2 + cam.offsetX : cam.panX
      panY = Number.isFinite(cam.offsetY) ? rect.height / 2 + cam.offsetY : cam.panY
      pendingCameraRestore = null
    } else {
      scale = cam.scale
      panX = cam.panX
      panY = cam.panY
      pendingCameraRestore = {
        scale: cam.scale, panX: cam.panX, panY: cam.panY,
        offsetX: Number.isFinite(cam.offsetX) ? cam.offsetX : null,
        offsetY: Number.isFinite(cam.offsetY) ? cam.offsetY : null
      }
    }
  }

  function handleCanvasWheel(e) {
    if (e.target instanceof Element && e.target.closest('[data-graph-overlay]')) return
    e.preventDefault()
    if (!canvasContainer) return
    const rect = canvasContainer.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top
    const nextScale = Math.min(2.4, Math.max(0.35, scale * (e.deltaY < 0 ? 1.1 : 0.9)))
    panX = mouseX - ((mouseX - panX) / scale) * nextScale
    panY = mouseY - ((mouseY - panY) / scale) * nextScale
    scale = nextScale
  }

  function handleCanvasMouseDown(e) {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest('[data-graph-overlay]'))) return
    activeGraphPopover = null
    isPanning = true
    panStart = { x: e.clientX - panX, y: e.clientY - panY }
  }

  function handleNodeMouseDown(e, node) {
    e.stopPropagation()
    if (e.button !== 0) return
    draggedNodeId = node.id
    nodeDragOrigin = { x: e.clientX, y: e.clientY, moved: false }
    node.fx = node.x
    node.fy = node.y
  }

  function handlePointerMove(e) {
    if (draggedNodeId && canvasContainer) {
      if (!nodeDragOrigin.moved && Math.hypot(e.clientX - nodeDragOrigin.x, e.clientY - nodeDragOrigin.y) > 4) {
        nodeDragOrigin.moved = true
        simulation?.alphaTarget(0.25).restart()
      }
      if (nodeDragOrigin.moved) {
        const node = simNodes.find((n) => n.id === draggedNodeId)
        if (node) {
          const rect = canvasContainer.getBoundingClientRect()
          const worldX = (e.clientX - rect.left - panX) / scale
          const worldY = (e.clientY - rect.top - panY) / scale
          node.fx = worldX; node.fy = worldY; node.x = worldX; node.y = worldY
          scheduleGraphFrameSync()
        }
      }
      return true
    }
    if (isPanning) {
      panX = e.clientX - panStart.x
      panY = e.clientY - panStart.y
      return true
    }
    return false
  }

  function handlePointerUp(cancelled = false) {
    if (draggedNodeId) {
      const node = simNodes.find((n) => n.id === draggedNodeId)
      const wasClick = !cancelled && !nodeDragOrigin.moved
      if (node) { node.fx = null; node.fy = null }
      if (simulation && nodeDragOrigin.moved) simulation.alphaTarget(0)
      draggedNodeId = null
      if (wasClick && node?.field) onNodeClickOpenRoadmap(node.field, node.roadmapNodeId)
    }
    isPanning = false
  }

  function mountResizeObserver() {
    if (!canvasContainer) return
    const rect = canvasContainer.getBoundingClientRect()
    canvasWidth = rect.width || 960
    canvasHeight = rect.height || 640
    resetCameraView()
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width
        const h = entry.contentRect.height
        if (w > 0 && h > 0) {
          if (pendingCameraRestore) {
            const cam = pendingCameraRestore
            pendingCameraRestore = null
            canvasWidth = w; canvasHeight = h; scale = cam.scale
            panX = Number.isFinite(cam.offsetX) ? w / 2 + cam.offsetX : cam.panX
            panY = Number.isFinite(cam.offsetY) ? h / 2 + cam.offsetY : cam.panY
          } else {
            panX += (w - canvasWidth) / 2
            panY += (h - canvasHeight) / 2
            canvasWidth = w; canvasHeight = h
          }
        }
      }
    })
    resizeObserver.observe(canvasContainer)
  }

  function resetForWorkspace() {
    pendingCameraRestore = null
    graphFilter = createDefaultGraphFilter()
    graphGroupBy = { ...DEFAULT_GRAPH_GROUP_BY }
    graphSettings = { ...DEFAULT_GRAPH_SETTINGS }
    activeGraphPopover = null
    hoveredNodeId = null
  }

  function destroy() {
    cancelPendingGraphTick()
    simulation?.stop()
    resizeObserver?.disconnect()
  }

  return {
    get simNodes() { return simNodes },
    get simLinks() { return simLinks },
    get simTickVersion() { return simTickVersion },
    get canvasContainer() { return canvasContainer },
    set canvasContainer(v) { canvasContainer = v },
    get canvasWidth() { return canvasWidth },
    get canvasHeight() { return canvasHeight },
    get panX() { return panX },
    get panY() { return panY },
    get scale() { return scale },
    set scale(v) { scale = v },
    get isPanning() { return isPanning },
    get draggedNodeId() { return draggedNodeId },
    get pendingCameraRestore() { return pendingCameraRestore },
    get hoveredNodeId() { return hoveredNodeId },
    set hoveredNodeId(v) { hoveredNodeId = v },
    get hoveredNode() { return hoveredNode },
    get graphFilter() { return graphFilter },
    set graphFilter(v) { graphFilter = v },
    get graphGroupBy() { return graphGroupBy },
    set graphGroupBy(v) { graphGroupBy = v },
    get graphSettings() { return graphSettings },
    set graphSettings(v) { graphSettings = v },
    get activeGraphPopover() { return activeGraphPopover },
    set activeGraphPopover(v) { activeGraphPopover = v },
    get filterableProperties() { return filterableProperties },
    get groupableProperties() { return groupableProperties },
    get activeFilterCount() { return activeFilterCount },
    get singleSelectedField() { return singleSelectedField },
    get activeGroupLabel() { return activeGroupLabel },
    get labelBaseOpacity() { return labelBaseOpacity },
    get hoverContext() { return hoverContext },
    get nodeGroups() { return nodeGroups },
    get groupColorByKey() { return groupColorByKey },
    applyFieldFilterToSimulation,
    resetCameraView,
    restoreCamera,
    handleCanvasWheel,
    handleCanvasMouseDown,
    handleNodeMouseDown,
    handlePointerMove,
    handlePointerUp,
    onFilterChange: (nextFilter) => {
      graphFilter = sanitizeGraphFilterTree(nextFilter)
      hoveredNodeId = null
      applyFieldFilterToSimulation()
    },
    onGroupByChange: (nextGroupBy) => {
      graphGroupBy = sanitizeGraphGroupBy(nextGroupBy)
      hoveredNodeId = null
      applyFieldFilterToSimulation()
    },
    onSettingsChange: (nextSettings, { isForce = false } = {}) => {
      graphSettings = sanitizeGraphSettings(nextSettings)
      if (isForce) {
        applyForceSettingsToSimulation({ simulation, graphSettings, activeNodeGroupMap, restartAlpha: 0.38 })
      }
    },
    restartAnimation: () => simulation?.alpha(0.95).restart(),
    mountResizeObserver,
    resetForWorkspace,
    destroy
  }
}

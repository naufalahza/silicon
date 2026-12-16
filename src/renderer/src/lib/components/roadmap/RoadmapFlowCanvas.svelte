<script>
  import { untrack } from 'svelte'
  import {
    SvelteFlow,
    Background,
    BackgroundVariant,
    Controls
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import RoadmapFlowNode from '../RoadmapFlowNode.svelte'
  import RoadmapGroupNode from '../RoadmapGroupNode.svelte'
  import RoadmapCanvasOverlays from './RoadmapCanvasOverlays.svelte'
  import {
    computeFlowFitViewOptions,
    buildFlowNodes,
    buildFlowEdges,
    validateEdgeConnection
  } from '../../roadmap/roadmapGraphHelpers.js'

  const nodeTypes = {
    roadmapTopic: RoadmapFlowNode,
    roadmapGroup: RoadmapGroupNode
  }

  let {
    activeField = null,
    currentRoadmap = null,
    isEditorMode = false,
    isSnapToGrid = true,
    roadmapHoverEdgeMode = 'both',
    selectedNodeId = null,
    selectedGroupId = null,
    selectedEdgeId = null,
    hoveredNodeId = $bindable(null),
    liveDragPos = null,
    liveGroupResize = null,
    activeResizeCursor = '',
    onSelectNode = () => {},
    onSelectGroup = () => {},
    onSelectEdge = () => {},
    onClearSelection = () => {},
    onConnect = () => {},
    onNodeDrag = () => {},
    onNodeDragStop = () => {},
    onResizeGroupStart = () => {},
    onResizeGroup = () => {},
    onResizeGroupEnd = () => {},
    onAddNode = () => {},
    onAddGroup = () => {},
    onToggleSnapToGrid = () => {},
    onAutoLayout = () => {},
    onEnableEditorMode = () => {}
  } = $props()

  // @xyflow/svelte v2 requires $state.raw for nodes and edges arrays
  let flowNodes = $state.raw([])
  let flowEdges = $state.raw([])
  let lastSyncedField = null

  let hasCurrentRoadmap = $derived(Boolean(currentRoadmap))
  let currentRoadmapNodes = $derived(
    Array.isArray(currentRoadmap?.nodes) ? currentRoadmap.nodes : null
  )
  let currentRoadmapGroups = $derived(
    Array.isArray(currentRoadmap?.groups) ? currentRoadmap.groups : null
  )
  let currentRoadmapEdges = $derived(
    Array.isArray(currentRoadmap?.edges) ? currentRoadmap.edges : null
  )
  let flowFitViewOptions = $derived(
    computeFlowFitViewOptions(currentRoadmapGroups, currentRoadmapNodes)
  )

  export function getLiveMeasuredMap() {
    return new Map(
      flowNodes
        .filter((fn) => Number(fn?.measured?.width) > 0 && Number(fn?.measured?.height) > 0)
        .map((fn) => [fn.id, fn.measured])
    )
  }

  $effect.pre(() => {
    const fieldKey = activeField || null
    if (!hasCurrentRoadmap) {
      lastSyncedField = null
      hoveredNodeId = null
      flowNodes = []
      return
    }

    const isSameMountedField = fieldKey !== null && fieldKey === lastSyncedField
    if (!isSameMountedField) {
      hoveredNodeId = null
    }
    const prevFlowNodes = isSameMountedField ? untrack(() => flowNodes) : []
    const prevMeasuredById = new Map(
      prevFlowNodes
        .filter((fn) => Number(fn?.measured?.width) > 0 && Number(fn?.measured?.height) > 0)
        .map((fn) => [fn.id, fn.measured])
    )
    const prevNodePositionsById = new Map(
      prevFlowNodes
        .filter((fn) => fn?.id && fn?.position)
        .map((fn) => [fn.id, fn.position])
    )
    const activeResize = isSameMountedField ? untrack(() => liveGroupResize) : null
    const activeDrag = isSameMountedField ? untrack(() => liveDragPos) : null
    lastSyncedField = fieldKey

    flowNodes = buildFlowNodes({
      groups: currentRoadmapGroups,
      nodes: currentRoadmapNodes,
      activeField,
      isEditorMode,
      selectedNodeId,
      selectedGroupId,
      prevMeasuredById,
      prevNodePositionsById,
      activeResize,
      activeDrag,
      resizeHandlers: {
        onResizeStart: onResizeGroupStart,
        onResize: onResizeGroup,
        onResizeEnd: onResizeGroupEnd
      }
    })
  })

  $effect.pre(() => {
    if (!hasCurrentRoadmap) {
      flowEdges = []
      return
    }

    flowEdges = buildFlowEdges({
      edges: currentRoadmapEdges,
      roadmapHoverEdgeMode,
      hoveredNodeId,
      isEditorMode,
      selectedEdgeId,
      selectedNodeId
    })
  })
</script>

<div
  class="roadmap-flow-wrapper {liveGroupResize ? 'is-resizing-group' : ''} mt-3.5 flex-1 min-h-0 relative rounded-2xl border border-[var(--border-color)] overflow-hidden"
  style={activeResizeCursor ? `--roadmap-resize-cursor: ${activeResizeCursor};` : ''}
>
  <RoadmapCanvasOverlays
    {isEditorMode}
    {isSnapToGrid}
    nodeCount={currentRoadmap?.nodes?.length || 0}
    groupCount={currentRoadmap?.groups?.length || 0}
    {hoveredNodeId}
    hasSelectedNode={Boolean(selectedNodeId)}
    {roadmapHoverEdgeMode}
    {onAddNode}
    {onAddGroup}
    {onToggleSnapToGrid}
    {onAutoLayout}
    {onEnableEditorMode}
  />

  {#key activeField}
    <SvelteFlow
      bind:nodes={flowNodes}
      bind:edges={flowEdges}
      {nodeTypes}
      fitView={(currentRoadmapNodes?.length || 0) + (currentRoadmapGroups?.length || 0) > 0}
      fitViewOptions={flowFitViewOptions}
      minZoom={0.08}
      maxZoom={1.8}
      nodesDraggable={isEditorMode}
      nodesConnectable={isEditorMode}
      elementsSelectable={isEditorMode}
      edgesFocusable={isEditorMode}
      snapGrid={isEditorMode && isSnapToGrid ? [16, 16] : undefined}
      isValidConnection={(conn) => validateEdgeConnection(currentRoadmap, conn)}
      onconnect={onConnect}
      deleteKey={null}
      proOptions={{ hideAttribution: true }}
      onnodeclick={({ node }) => {
        if (node?.type === 'roadmapTopic') {
          onSelectNode(node.id)
        } else if (isEditorMode && node?.type === 'roadmapGroup') {
          onSelectGroup(node.id)
        }
      }}
      onedgeclick={({ edge }) => {
        if (isEditorMode && edge?.id) {
          onSelectEdge(edge.id)
        }
      }}
      onnodepointerenter={({ node }) => {
        if (node?.type === 'roadmapTopic') {
          hoveredNodeId = node.id
        }
      }}
      onnodepointerleave={({ node }) => {
        if (node?.type === 'roadmapTopic' && hoveredNodeId === node.id) {
          hoveredNodeId = null
        }
      }}
      onnodedrag={onNodeDrag}
      onnodedragstop={onNodeDragStop}
      onpaneclick={onClearSelection}
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={22}
        size={1.6}
        bgColor="var(--roadmap-canvas-bg)"
        patternColor="var(--roadmap-dot-color)"
      />
      <Controls showLock={false} position="bottom-left" />
    </SvelteFlow>
  {/key}
</div>

<style>
  .roadmap-flow-wrapper {
    --roadmap-canvas-bg: #ffffff;
    --roadmap-dot-color: var(--border-color);
    --roadmap-edge-color: var(--text-secondary);
    --xy-background-color: var(--roadmap-canvas-bg);
    background-color: var(--roadmap-canvas-bg);
  }

  :global(html.dark) .roadmap-flow-wrapper {
    --roadmap-canvas-bg: color-mix(in srgb, var(--bg-secondary) 45%, var(--bg-primary));
    --roadmap-dot-color: var(--border-color);
    --xy-background-color: var(--roadmap-canvas-bg);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__edge) {
    transition: opacity 150ms ease;
    pointer-events: none;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__edge.roadmap-edge-hidden) {
    opacity: 0;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__edge.roadmap-edge-visible) {
    opacity: 1;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__edge.roadmap-edge-editor) {
    pointer-events: all;
    cursor: pointer;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__edge.roadmap-edge-editor:hover .svelte-flow__edge-path) {
    stroke: var(--accent-yellow) !important;
    stroke-width: 2.6px !important;
    opacity: 1 !important;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__connection-path) {
    stroke: var(--accent-blue);
    stroke-width: 2.2px;
    stroke-dasharray: 5 4;
  }

  .roadmap-flow-wrapper :global(.svelte-flow) {
    color-scheme: light;
    background-color: var(--roadmap-canvas-bg);
  }

  :global(html.dark) .roadmap-flow-wrapper :global(.svelte-flow) {
    color-scheme: dark;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__background) {
    background-color: var(--roadmap-canvas-bg);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls) {
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    overflow: hidden;
    background: var(--bg-secondary);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button) {
    background-color: var(--bg-secondary);
    border-bottom: 1px solid var(--border-color);
    color: var(--text-secondary);
    fill: currentColor;
    width: 28px;
    height: 28px;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button:hover) {
    background-color: var(--bg-hover);
    color: var(--text-primary);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button:last-child) {
    border-bottom: none;
  }

  .roadmap-flow-wrapper.is-resizing-group :global(.svelte-flow__pane.draggable::before),
  .roadmap-flow-wrapper.is-resizing-group :global(.svelte-flow__node) {
    cursor: var(--roadmap-resize-cursor, nwse-resize) !important;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__node-roadmapGroup .svelte-flow__resize-control.handle) {
    width: 8px;
    height: 8px;
    border-radius: 2px;
    border: 1.5px solid var(--bg-primary);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent-blue) 45%, transparent);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__node-roadmapGroup .svelte-flow__resize-control::before) {
    content: '';
    position: absolute;
    inset: -5px;
  }
</style>

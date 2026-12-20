<script>
  import { Filter, Layers, Settings, ZoomIn, ZoomOut, Maximize2 } from 'lucide-svelte'
  import GraphFilterPopover from '../GraphFilterPopover.svelte'
  import GraphGroupPopover from '../GraphGroupPopover.svelte'
  import GraphSettingsPanel from '../GraphSettingsPanel.svelte'
  import UnderstandingGraphNodeCard from '../UnderstandingGraphNodeCard.svelte'
  import {
    computeUnderstandingNodeRadius,
    resolveUnderstandingNodeVisual
  } from '../../graph/understandingGraph.js'
  import { getNodeGroupKey } from '../../graph/graphLayout.js'

  let {
    canvasContainer = $bindable(null),
    isVisible = true,
    isLoading = false,
    isPanning = false,
    panX = 0,
    panY = 0,
    scale = $bindable(1),
    simNodes = [],
    simLinks = [],
    simTickVersion = 0,
    nodeGroups = [],
    groupColorByKey = new Map(),
    fields = [],
    understandingNodes = [],
    understandingSummary = null,
    hoverContext = { active: false, neighborNodes: new Set(), incomingLinks: new Set(), outgoingLinks: new Set() },
    hoveredNodeId = $bindable(null),
    hoveredNode = null,
    draggedNodeId = null,
    labelBaseOpacity = 1,
    graphFilter,
    graphGroupBy,
    graphSettings,
    activeGraphPopover = $bindable(null),
    activeFilterCount = 0,
    singleSelectedField = null,
    activeGroupLabel = '',
    filterableProperties = [],
    groupableProperties = [],
    getFieldColor = () => ({ hex: '#61AFEF' }),
    onCanvasWheel = () => {},
    onCanvasMouseDown = () => {},
    onNodeMouseDown = () => {},
    onOpenFieldRoadmap = () => {},
    onTogglePopover = () => {},
    onFilterChange = () => {},
    onGroupByChange = () => {},
    onSettingsChange = () => {},
    onRestartAnimation = () => {},
    onResetCamera = () => {}
  } = $props()

  function getLinkCoord(linkEnd, axis, _tick) {
    return linkEnd && typeof linkEnd === 'object' ? linkEnd[axis] ?? 0 : 0
  }

  function getNodeCoord(node, axis, _tick) {
    return node ? node[axis] || 0 : 0
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  bind:this={canvasContainer}
  onwheel={onCanvasWheel}
  onmousedown={onCanvasMouseDown}
  role="application"
  aria-label="Graf Pemahaman Workspace"
  class="flex-1 h-full relative overflow-hidden bg-[var(--bg-primary)] {!isVisible
    ? 'hidden'
    : ''} {isPanning ? 'cursor-grabbing' : 'cursor-grab'}"
>
  <svg class="w-full h-full block pointer-events-auto">
    <defs>
      <pattern id="workspace-dot-grid" width="28" height="28" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" fill="var(--border-color)" opacity="0.45" />
      </pattern>

      {#each nodeGroups as cluster, idx (cluster.key)}
        <radialGradient id="aura-grad-{idx}-{cluster.name.replace(/[^a-zA-Z0-9]/g, '-')}">
          <stop offset="0%" stop-color={cluster.color.hex} stop-opacity="0.28" />
          <stop offset="45%" stop-color={cluster.color.hex} stop-opacity="0.14" />
          <stop offset="78%" stop-color={cluster.color.hex} stop-opacity="0.04" />
          <stop offset="100%" stop-color={cluster.color.hex} stop-opacity="0" />
        </radialGradient>
      {/each}

      <marker id="graph-arrow-default" viewBox="0 0 8 8" markerWidth="6.5" markerHeight="6.5" refX="7" refY="4" orient="auto" markerUnits="strokeWidth">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--text-secondary)" opacity="0.8" />
      </marker>
      <marker id="graph-arrow-incoming" viewBox="0 0 8 8" markerWidth="6.5" markerHeight="6.5" refX="7" refY="4" orient="auto" markerUnits="strokeWidth">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--accent-blue)" opacity="0.95" />
      </marker>
      <marker id="graph-arrow-outgoing" viewBox="0 0 8 8" markerWidth="6.5" markerHeight="6.5" refX="7" refY="4" orient="auto" markerUnits="strokeWidth">
        <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--accent-cyan)" opacity="0.95" />
      </marker>
    </defs>

    <rect width="100%" height="100%" fill="url(#workspace-dot-grid)" />

    <g transform="translate({panX}, {panY}) scale({scale})">
      {#if graphSettings.showClusterAura !== false}
        {#each nodeGroups as cluster, idx (cluster.key)}
          {@const gradId = `aura-grad-${idx}-${cluster.name.replace(/[^a-zA-Z0-9]/g, '-')}`}
          {@const isSelectedCluster = Boolean(cluster.isFieldGroup && singleSelectedField && singleSelectedField.toLowerCase() === cluster.name.toLowerCase())}
          <g class="transition-opacity duration-300">
            <ellipse
              cx={cluster.cx}
              cy={cluster.cy}
              rx={cluster.rx}
              ry={cluster.ry}
              transform="rotate({cluster.angleDeg} {cluster.cx} {cluster.cy})"
              fill="url(#{gradId})"
              opacity={isSelectedCluster ? 1 : 0.85}
            />
          </g>
        {/each}
      {/if}

      {#each simLinks as link (link.id)}
        {@const isIncoming = hoverContext.active && hoverContext.incomingLinks.has(link.id)}
        {@const isOutgoing = hoverContext.active && hoverContext.outgoingLinks.has(link.id)}
        {@const isIncident = isIncoming || isOutgoing}
        {@const isDimmed = hoverContext.active && !isIncident}
        {@const x1 = getLinkCoord(link.source, 'x', simTickVersion)}
        {@const y1 = getLinkCoord(link.source, 'y', simTickVersion)}
        {@const x2 = getLinkCoord(link.target, 'x', simTickVersion)}
        {@const y2 = getLinkCoord(link.target, 'y', simTickVersion)}
        {@const tId = typeof link.target === 'object' ? link.target?.id : link.target}
        {@const showArrow = Boolean(graphSettings.arrows && !link.isImplicitClusterLink)}
        {@const dx = x2 - x1}
        {@const dy = y2 - y1}
        {@const dist = Math.hypot(dx, dy)}
        {@const targetNodeObj = typeof link.target === 'object' ? link.target : null}
        {@const targetHasRing = graphSettings.showProgressRing !== false && (targetNodeObj?.progressPct || 0) > 0}
        {@const targetR = computeUnderstandingNodeRadius(targetNodeObj, graphSettings, { isHovered: hoveredNodeId === tId })}
        {@const endTrim = showArrow ? targetR + (targetHasRing ? 6.5 : 4) : 0}
        {@const canTrim = showArrow && dist > endTrim + 6}
        {@const ux = canTrim ? dx / dist : 0}
        {@const uy = canTrim ? dy / dist : 0}
        {@const ax2 = canTrim ? x2 - ux * endTrim : x2}
        {@const ay2 = canTrim ? y2 - uy * endTrim : y2}
        {@const linkThick = Number(graphSettings.linkThickness ?? 1)}
        {@const edgeStroke = isIncoming ? 'var(--accent-blue)' : isOutgoing ? 'var(--accent-cyan)' : 'var(--text-secondary)'}
        {@const edgeMarker = isIncoming ? 'url(#graph-arrow-incoming)' : isOutgoing ? 'url(#graph-arrow-outgoing)' : 'url(#graph-arrow-default)'}
        <line
          x1={x1}
          y1={y1}
          x2={ax2}
          y2={ay2}
          stroke={edgeStroke}
          stroke-width={(isIncident ? 2.3 : 1.45) * linkThick}
          stroke-opacity={isIncident ? 0.95 : isDimmed ? 0.16 : 0.55}
          marker-end={canTrim ? edgeMarker : undefined}
          class="transition-[stroke,stroke-opacity,stroke-width] duration-150"
        />
      {/each}

      {#each simNodes as node (node.id)}
        {@const isHovered = hoveredNodeId === node.id}
        {@const isNeighbor = hoverContext.active && hoverContext.neighborNodes.has(node.id)}
        {@const isDimmed = hoverContext.active && !isNeighbor}
        {@const baseR = computeUnderstandingNodeRadius(node, graphSettings, { isHovered })}
        {@const hasRing = graphSettings.showProgressRing !== false && (node.progressPct || 0) > 0}
        {@const ringR = baseR + 3.2}
        {@const ringCirc = 2 * Math.PI * ringR}
        {@const ringOffset = ringCirc * (1 - Math.min(100, Math.max(0, node.progressPct || 0)) / 100)}
        {@const gKey = graphGroupBy?.property ? getNodeGroupKey(node, graphGroupBy.property) : ''}
        {@const visual = resolveUnderstandingNodeVisual(node, {
          colorMode: graphSettings.colorMode || 'group',
          groupByProperty: graphGroupBy?.property || '',
          groupKey: gKey,
          groupColorByKey,
          getFieldColor,
          isHovered
        })}
        {@const labelOpacity = isHovered || isNeighbor ? 1 : isDimmed ? 0 : labelBaseOpacity}
        <g
          role="button"
          tabindex="-1"
          aria-label={node.title || 'Topik Roadmap'}
          transform="translate({getNodeCoord(node, 'x', simTickVersion)}, {getNodeCoord(node, 'y', simTickVersion)})"
          onmousedown={(e) => onNodeMouseDown(e, node)}
          onmouseenter={() => {
            if (!draggedNodeId) hoveredNodeId = node.id
          }}
          onmouseleave={() => {
            if (!draggedNodeId && hoveredNodeId === node.id) hoveredNodeId = null
          }}
          class="cursor-pointer transition-opacity duration-150 outline-none focus:outline-none focus-visible:outline-none"
          style="opacity: {isDimmed ? 0.22 : 1}"
        >
          {#if isHovered}
            <circle r={baseR + 6.5} fill={visual.fill} fill-opacity="0.22" />
          {/if}

          {#if hasRing}
            <circle r={ringR} fill="none" stroke="var(--border-color)" stroke-opacity="0.45" stroke-width="2" />
            <circle
              r={ringR}
              fill="none"
              stroke={node.progressPct >= 100 ? 'var(--accent-green)' : 'var(--accent-blue)'}
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-dasharray={ringCirc}
              stroke-dashoffset={ringOffset}
              transform="rotate(-90)"
            />
          {/if}

          <circle r={baseR} fill={visual.fill} fill-opacity={visual.fillOpacity} class="transition-[fill] duration-150" />
          {#if node.title && labelOpacity > 0.02}
            <text
              y={baseR + (hasRing ? 15.5 : 13.5)}
              text-anchor="middle"
              fill={isHovered ? 'var(--text-primary)' : 'var(--text-secondary)'}
              fill-opacity={labelOpacity}
              class="pointer-events-none select-none font-sans text-[11px] font-medium transition-colors duration-150"
            >
              {node.title.length > 26 ? `${node.title.slice(0, 24)}…` : node.title}
            </text>
          {/if}
        </g>
      {/each}

      {#if graphSettings.showClusterAura !== false}
        {#each nodeGroups as cluster (cluster.key)}
          {#if cluster.isFieldGroup}
            <g
              role="button"
              tabindex="-1"
              aria-label="Buka roadmap {cluster.name}"
              onclick={(e) => {
                e.stopPropagation()
                onOpenFieldRoadmap(cluster.name)
              }}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onOpenFieldRoadmap(cluster.name)
                }
              }}
              class="select-none cursor-pointer hover:opacity-100 outline-none focus:outline-none focus-visible:outline-none"
            >
              <text
                x={cluster.cx + 22}
                y={cluster.cy + 14}
                text-anchor="middle"
                fill={cluster.color.hex}
                class="font-sans text-[13px] font-medium tracking-tight opacity-90"
              >
                {#if cluster.line2}
                  <tspan x={cluster.cx + 22} dy="-0.4em">{cluster.line1}</tspan>
                  <tspan x={cluster.cx + 22} dy="1.3em">{cluster.line2}</tspan>
                {:else}
                  <tspan x={cluster.cx + 22} dy="0">{cluster.line1}</tspan>
                {/if}
              </text>
            </g>
          {:else}
            <g class="select-none pointer-events-none">
              <text
                x={cluster.cx + 22}
                y={cluster.cy + 14}
                text-anchor="middle"
                fill={cluster.color.hex}
                class="font-sans text-[13px] font-medium tracking-tight opacity-85"
              >
                {#if cluster.line2}
                  <tspan x={cluster.cx + 22} dy="-0.4em">{cluster.line1}</tspan>
                  <tspan x={cluster.cx + 22} dy="1.3em">{cluster.line2}</tspan>
                {:else}
                  <tspan x={cluster.cx + 22} dy="0">{cluster.line1}</tspan>
                {/if}
              </text>
            </g>
          {/if}
        {/each}
      {/if}
    </g>
  </svg>

  <UnderstandingGraphNodeCard
    summary={understandingSummary}
    visibleCount={simNodes.length}
    {hoveredNode}
    fieldColorHex={hoveredNode?.field ? getFieldColor(hoveredNode.field).hex : '#61AFEF'}
  />

  {#if !isLoading && simNodes.length === 0 && fields.length === 0}
    <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-16 text-center px-6">
      <p class="text-sm font-sans font-medium text-[var(--text-secondary)]">
        Workspace masih kosong
      </p>
      <p class="mt-1 text-xs font-sans text-[var(--text-muted)]">
        Mulai dengan membuat Bidang kosong di Perpustakaan atau membuatnya dengan AI.
      </p>
    </div>
  {:else if !isLoading && simNodes.length === 0 && (fields.length > 0 || activeFilterCount > 0)}
    <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-16 text-center px-6">
      <p class="text-sm font-sans font-medium text-[var(--text-secondary)]">
        {activeFilterCount > 0
          ? 'Tidak ada topik yang cocok dengan filter aktif'
          : 'Belum ada topik pada Graf Pemahaman'}
      </p>
      <p class="mt-1 max-w-md text-xs font-sans text-[var(--text-muted)] leading-relaxed">
        {activeFilterCount > 0
          ? 'Ubah atau reset aturan pada panel Filter di pojok kanan atas untuk menampilkan node pemahaman.'
          : `${fields.length} bidang tersedia (${fields.map((f) => f.name).slice(0, 3).join(', ')}${fields.length > 3 ? ', ...' : ''}). Buka Perpustakaan di bilah kiri untuk menyusun node topik pada roadmap.`}
      </p>
    </div>
  {/if}

  <div
    data-graph-overlay
    onmousedown={(e) => e.stopPropagation()}
    onwheel={(e) => e.stopPropagation()}
    role="toolbar"
    tabindex="-1"
    aria-label="Kontrol Kanvas Graf Pemahaman"
    class="absolute top-3.5 right-4 z-30 flex items-center gap-2 cursor-default"
  >
    <div class="relative flex items-center gap-1.5" data-graph-popover-root>
      <button
        type="button"
        aria-expanded={activeGraphPopover === 'filter'}
        aria-label="Filter Topik pada Graf Pemahaman"
        onclick={() => onTogglePopover('filter')}
        class="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-sans shadow-md backdrop-blur transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {activeFilterCount > 0 || activeGraphPopover === 'filter'
          ? 'border-[var(--accent-blue)]/55 bg-[var(--bg-secondary)]/95 text-[var(--accent-blue)] font-medium'
          : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        {#if singleSelectedField}
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: {getFieldColor(singleSelectedField).hex};"></span>
          <span class="max-w-[140px] truncate">{singleSelectedField}</span>
        {:else}
          <Filter class="w-3.5 h-3.5 shrink-0 opacity-85" />
          <span>Filter</span>
          {#if activeFilterCount > 0}
            <span class="px-1.5 py-0.2 rounded-full text-[10px] bg-[var(--accent-blue)]/20 text-[var(--accent-blue)] font-semibold">
              {activeFilterCount}
            </span>
          {/if}
        {/if}
      </button>

      <button
        type="button"
        aria-expanded={activeGraphPopover === 'group'}
        aria-label="Kelompokkan Node Graf Pemahaman"
        onclick={() => onTogglePopover('group')}
        class="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-sans shadow-md backdrop-blur transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {activeGraphPopover === 'group'
          ? 'border-[var(--accent-blue)]/55 bg-[var(--bg-secondary)]/95 text-[var(--accent-blue)] font-medium'
          : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <Layers class="w-3.5 h-3.5 shrink-0 opacity-85" />
        <span class="max-w-[130px] truncate">
          {graphGroupBy.property ? `Grup: ${activeGroupLabel}` : 'Grup'}
        </span>
      </button>

      <button
        type="button"
        aria-expanded={activeGraphPopover === 'settings'}
        aria-label="Setelan Graf Pemahaman"
        title="Setelan Graf Pemahaman"
        onclick={() => onTogglePopover('settings')}
        class="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-sans shadow-md backdrop-blur transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {activeGraphPopover === 'settings'
          ? 'border-[var(--accent-blue)]/55 bg-[var(--bg-secondary)]/95 text-[var(--accent-blue)] font-medium'
          : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <Settings class="w-3.5 h-3.5 shrink-0 opacity-85" />
        <span class="hidden sm:inline">Setelan</span>
      </button>

      {#if activeGraphPopover === 'filter'}
        <GraphFilterPopover
          filter={graphFilter}
          propertyOptions={filterableProperties}
          matchedCount={simNodes.length}
          totalCount={understandingNodes.length}
          onchange={onFilterChange}
          onclose={() => (activeGraphPopover = null)}
        />
      {:else if activeGraphPopover === 'group'}
        <GraphGroupPopover
          groupBy={graphGroupBy}
          propertyOptions={groupableProperties}
          activeGroups={nodeGroups}
          onchange={onGroupByChange}
          onclose={() => (activeGraphPopover = null)}
        />
      {:else if activeGraphPopover === 'settings'}
        <GraphSettingsPanel
          settings={graphSettings}
          onchange={onSettingsChange}
          onanimate={onRestartAnimation}
          onclose={() => (activeGraphPopover = null)}
        />
      {/if}
    </div>

    <div class="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/90 backdrop-blur px-1 py-0.5 shadow-md">
      <button
        type="button"
        onclick={() => (scale = Math.min(2.4, scale * 1.15))}
        title="Perbesar Graf"
        aria-label="Perbesar Graf"
        class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ZoomIn class="w-3.5 h-3.5" />
      </button>
      <span class="px-1.5 text-[11px] font-sans text-[var(--text-secondary)] min-w-[44px] text-center">
        {Math.round(scale * 100)}%
      </span>
      <button
        type="button"
        onclick={() => (scale = Math.max(0.35, scale * 0.85))}
        title="Perkecil Graf"
        aria-label="Perkecil Graf"
        class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ZoomOut class="w-3.5 h-3.5" />
      </button>
      <div class="w-[1px] h-3.5 bg-[var(--border-color)] mx-0.5"></div>
      <button
        type="button"
        onclick={onResetCamera}
        title="Reset Posisi Kanvas"
        aria-label="Reset Posisi Kanvas"
        class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Maximize2 class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
</div>

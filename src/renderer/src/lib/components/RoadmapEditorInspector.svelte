<script>
  import { tick } from 'svelte'
  import { Layers, Box, GitBranch, Move } from 'lucide-svelte'
  import RoadmapInspectorFieldTab from './roadmap/RoadmapInspectorFieldTab.svelte'
  import RoadmapInspectorNodeTab from './roadmap/RoadmapInspectorNodeTab.svelte'
  import RoadmapInspectorGroupTab from './roadmap/RoadmapInspectorGroupTab.svelte'
  import RoadmapInspectorEdgeTab from './roadmap/RoadmapInspectorEdgeTab.svelte'

  let {
    activeField = '',
    roadmap = null,
    allNotes = [],
    practiceItems = [],
    selectedNode = null,
    selectedNodeReferences = [],
    selectedGroup = null,
    selectedEdge = null,
    selectedNodeRelations = { initialNodes: [], terminalNodes: [] },
    selectedNodeProgress = null,
    liveDragPos = null,
    liveGroupResize = null,
    defaultGraphColor = '#61AFEF',
    onRenameField = async () => null,
    onUpdateFieldDescription = () => {},
    onUpdateFieldColor = () => {},
    onAddNode = () => {},
    onAddChildNode = () => {},
    onUpdateNode = () => {},
    onChangeNodeGroup = () => {},
    onDeleteNode = () => {},
    onSelectNode = () => {},
    onAddGroup = () => {},
    onUpdateGroup = () => {},
    onDeleteGroup = () => {},
    onSelectGroup = () => {},
    onAddEdge = () => {},
    onDeleteEdge = () => {},
    onReverseEdge = () => {},
    onAutoLayout = () => {},
    onAddReference = () => {},
    onRemoveReference = () => {},
    onAddNoteLink = () => {},
    onRemoveNoteLink = () => {},
    onAddPracticeLink = () => {},
    onRemovePracticeLink = () => {},
    onOpenWebSource = () => {},
    onOpenPractice = () => {}
  } = $props()

  let activeTab = $state('field')
  let nodeListSearch = $state('')
  let nodeTabRef = $state(null)
  let groupTabRef = $state(null)

  let allNodes = $derived(Array.isArray(roadmap?.nodes) ? roadmap.nodes : [])
  let allGroups = $derived(Array.isArray(roadmap?.groups) ? roadmap.groups : [])
  let allEdges = $derived(Array.isArray(roadmap?.edges) ? roadmap.edges : [])

  let lastSelectionKey = ''
  $effect(() => {
    const key = selectedNode
      ? `node:${selectedNode.id}`
      : selectedGroup
        ? `group:${selectedGroup.id}`
        : selectedEdge
          ? `edge:${selectedEdge.id}`
          : ''
    if (key && key !== lastSelectionKey) {
      if (selectedNode) activeTab = 'node'
      else if (selectedGroup) activeTab = 'group'
      else if (selectedEdge) activeTab = 'edge'
    }
    lastSelectionKey = key
  })

  export async function focusNodeTitle() {
    activeTab = 'node'
    await tick()
    nodeTabRef?.focusTitle?.()
  }

  export async function focusGroupTitle() {
    activeTab = 'group'
    await tick()
    groupTabRef?.focusTitle?.()
  }
</script>

<aside
  aria-label="Inspektor Editor Roadmap"
  class="w-[372px] max-w-[44vw] shrink-0 h-full border-l border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col min-h-0 select-none z-20"
>
  <div class="px-3 pt-2.5 pb-2 border-b border-[var(--border-color)] shrink-0">
    <div class="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
      <button
        type="button"
        onclick={() => (activeTab = 'field')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'field'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Layers class="w-3 h-3 shrink-0" />
        <span class="truncate">Bidang</span>
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'node')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'node'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Move class="w-3 h-3 shrink-0" />
        <span class="truncate">Node</span>
        {#if selectedNode}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'group')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'group'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Box class="w-3 h-3 shrink-0" />
        <span class="truncate">Kelompok</span>
        {#if selectedGroup}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>

      <button
        type="button"
        onclick={() => (activeTab = 'edge')}
        class="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-sans font-medium transition-colors {activeTab ===
        'edge'
          ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-xs'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <GitBranch class="w-3 h-3 shrink-0" />
        <span class="truncate">Relasi</span>
        {#if selectedEdge}
          <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"></span>
        {/if}
      </button>
    </div>
  </div>

  <div class="flex-1 overflow-y-auto p-4 space-y-5 min-h-0">
    {#if activeTab === 'field'}
      <RoadmapInspectorFieldTab
        {activeField}
        {roadmap}
        {allNodes}
        {allGroups}
        {allEdges}
        {selectedNode}
        {selectedGroup}
        {defaultGraphColor}
        bind:nodeListSearch
        {onRenameField}
        {onUpdateFieldDescription}
        {onUpdateFieldColor}
        {onAddNode}
        {onAddGroup}
        {onSelectNode}
        {onSelectGroup}
        {onAutoLayout}
      />
    {:else if activeTab === 'node'}
      <RoadmapInspectorNodeTab
        bind:this={nodeTabRef}
        {activeField}
        {allNodes}
        {allGroups}
        {allEdges}
        {allNotes}
        {practiceItems}
        {selectedNode}
        {selectedNodeReferences}
        {selectedNodeRelations}
        {selectedNodeProgress}
        {liveDragPos}
        bind:nodeListSearch
        {onAddNode}
        {onAddChildNode}
        {onUpdateNode}
        {onChangeNodeGroup}
        {onDeleteNode}
        {onSelectNode}
        {onAddEdge}
        {onDeleteEdge}
        {onAddReference}
        {onRemoveReference}
        {onAddNoteLink}
        {onRemoveNoteLink}
        {onAddPracticeLink}
        {onRemovePracticeLink}
        {onOpenWebSource}
        {onOpenPractice}
      />
    {:else if activeTab === 'group'}
      <RoadmapInspectorGroupTab
        bind:this={groupTabRef}
        {allNodes}
        {allGroups}
        {selectedGroup}
        {liveDragPos}
        {liveGroupResize}
        {onAddNode}
        {onChangeNodeGroup}
        {onSelectNode}
        {onAddGroup}
        {onUpdateGroup}
        {onDeleteGroup}
        {onSelectGroup}
      />
    {:else if activeTab === 'edge'}
      <RoadmapInspectorEdgeTab
        {allNodes}
        {allEdges}
        {selectedEdge}
        {onSelectNode}
        {onAddEdge}
        {onDeleteEdge}
        {onReverseEdge}
      />
    {/if}
  </div>
</aside>

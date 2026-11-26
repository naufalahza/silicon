<script>
  import { untrack } from 'svelte'
  import {
    SvelteFlow,
    Background,
    BackgroundVariant,
    Controls
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import {
    Plus,
    X,
    ArrowLeft,
    ChevronDown,
    Check,
    ExternalLink,
    FileText,
    Upload,
    Trash2,
    ArrowUpRight,
    ArrowDownLeft,
    ArrowRight,
    Sparkles
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'
  import RoadmapFlowNode from './RoadmapFlowNode.svelte'
  import RoadmapGroupNode from './RoadmapGroupNode.svelte'

  const nodeTypes = {
    roadmapTopic: RoadmapFlowNode,
    roadmapGroup: RoadmapGroupNode
  }

  let {
    workspacePath = '',
    fields = [],
    roadmaps = {},
    activeField = $bindable(null),
    onSelectField = () => {},
    onCreateNewFieldPrompt = () => {},
    onDeleteField = async () => {},
    onCreateNoteInWorkspace = async () => {},
    onOpenNoteInEditor = async () => {},
    roadmapHoverEdgeMode = 'both',
    onRoadmapUpdated = () => {},
    onFileTreeUpdated = () => {},
    onOpenPractice = () => {},
    onNotify = () => {}
  } = $props()

  // Node subtopik yang sedang dipilih atau di-hover pada kanvas roadmap
  let selectedNodeId = $state(null)
  let hoveredNodeId = $state(null)

  // State accordion pada sidebar kanan subtopik
  let isRelationsSectionOpen = $state(true)
  let isNotesSectionOpen = $state(true)
  let isQuestionsSectionOpen = $state(true)
  let isCodingSectionOpen = $state(true)

  // Form inline di sidebar kanan subtopik
  let isAddingNote = $state(false)
  let newNoteTitle = $state('')
  let isSavingNote = $state(false)

  // Latihan soal & coding terhubung langsung ke halaman Latihan

  // Form inline untuk menambah Sumber Web di sidebar kiri Roadmap
  let isAddingWebSource = $state(false)
  let newWebTitle = $state('')
  let newWebUrl = $state('')

  // Modal tambah bidang baru dari kartu "+"
  let isNewFieldModalOpen = $state(false)
  let newFieldInput = $state('')

  // Modal konfirmasi hapus bidang
  let fieldPendingDelete = $state(null)
  let isDeletingField = $state(false)

  // State Svelte Flow (wajib $state.raw untuk @xyflow/svelte v2)
  let flowNodes = $state.raw([])
  let flowEdges = $state.raw([])
  let lastSyncedField = null

  let currentRoadmap = $derived(activeField && roadmaps?.[activeField] ? roadmaps[activeField] : null)

  let selectedNode = $derived.by(() => {
    if (!currentRoadmap || !selectedNodeId) return null
    return (currentRoadmap.nodes || []).find((n) => n.id === selectedNodeId) || null
  })

  function computeNodeProgress(node) {
    const qs = Array.isArray(node?.questions) ? node.questions : []
    const cs = Array.isArray(node?.coding) ? node.coding : []
    const totalExercises = qs.length + cs.length

    if (totalExercises === 0) {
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

    return {
      completed: done,
      total: totalExercises,
      pct: Math.round((done / totalExercises) * 100)
    }
  }

  let selectedNodeProgress = $derived(selectedNode ? computeNodeProgress(selectedNode) : null)

  let selectedNodeDescription = $derived.by(() => {
    if (!selectedNode) return ''
    const raw = String(selectedNode.description || selectedNode.summary || '').trim()
    if (raw) return raw
    const groupPart =
      selectedNode.group && selectedNode.group.toLowerCase() !== String(selectedNode.title || '').toLowerCase()
        ? ` dalam lingkup ${selectedNode.group}`
        : ''
    const fieldPart = activeField ? ` pada bidang ${activeField}` : ''
    return `Mempelajari konsep inti, mekanisme kerja, dan penerapan ${selectedNode.title}${groupPart}${fieldPart}.`
  })

  let selectedNodeRelations = $derived.by(() => {
    if (!currentRoadmap || !selectedNode) {
      return { initialNodes: [], terminalNodes: [] }
    }
    const rawNodes = Array.isArray(currentRoadmap.nodes) ? currentRoadmap.nodes : []
    const rawEdges = Array.isArray(currentRoadmap.edges) ? currentRoadmap.edges : []
    const nodeById = new Map(rawNodes.map((n) => [n.id, n]))

    const initialSeen = new Set()
    const terminalSeen = new Set()
    const initialNodes = []
    const terminalNodes = []

    const toRelationItem = (node) => {
      const prog = computeNodeProgress(node)
      return {
        id: node.id,
        title: node.title,
        group: node.group || '',
        isCompleted: prog.pct >= 100 || Boolean(node.completed),
        pct: prog.pct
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
  })

  // Sinkronkan data DAG roadmap ke nodes Svelte Flow sebelum mount/update DOM
  $effect.pre(() => {
    const fieldKey = activeField || null
    if (!currentRoadmap) {
      lastSyncedField = null
      hoveredNodeId = null
      flowNodes = []
      return
    }

    const isSameMountedField = fieldKey !== null && fieldKey === lastSyncedField
    if (!isSameMountedField) {
      hoveredNodeId = null
    }
    const prevMeasuredById = isSameMountedField
      ? new Map(
          untrack(() => flowNodes)
            .filter((fn) => fn?.measured?.width && fn?.measured?.height)
            .map((fn) => [fn.id, fn.measured])
        )
      : new Map()
    lastSyncedField = fieldKey

    const rawGroups = Array.isArray(currentRoadmap.groups) ? currentRoadmap.groups : []
    const rawNodes = Array.isArray(currentRoadmap.nodes) ? currentRoadmap.nodes : []
    const validGroupIds = new Set(rawGroups.map((g) => g?.id).filter(Boolean))

    // Hitung progres per kelompok agar header group container menampilkan ringkasan selesai
    const groupStats = new Map()
    for (const n of rawNodes) {
      if (!n.groupId || !validGroupIds.has(n.groupId)) continue
      const prog = computeNodeProgress(n)
      const isDone = prog.pct >= 100 || Boolean(n.completed)
      const prev = groupStats.get(n.groupId) || { completed: 0, total: 0 }
      prev.total += 1
      if (isDone) prev.completed += 1
      groupStats.set(n.groupId, prev)
    }

    const groupFlowNodes = rawGroups.map((g) => {
      const stats = groupStats.get(g.id) || { completed: 0, total: 0 }
      return {
        id: g.id,
        type: 'roadmapGroup',
        position: {
          x: Number.isFinite(g.position?.x) ? g.position.x : 0,
          y: Number.isFinite(g.position?.y) ? g.position.y : 0
        },
        width: Number.isFinite(g.width) ? g.width : 288,
        height: Number.isFinite(g.height) ? g.height : 200,
        zIndex: -1,
        selectable: false,
        connectable: false,
        draggable: true,
        data: {
          title: g.title,
          level: g.level || '',
          completedNodes: stats.completed,
          totalNodes: stats.total
        }
      }
    })

    const topicFlowNodes = rawNodes.map((n) => {
      const prog = computeNodeProgress(n)
      const preservedMeasured = prevMeasuredById.get(n.id)
      const hasValidParent = Boolean(n.groupId && validGroupIds.has(n.groupId))
      return {
        id: n.id,
        type: 'roadmapTopic',
        ...(hasValidParent ? { parentId: n.groupId, extent: 'parent' } : {}),
        zIndex: 2,
        position: {
          x: Number.isFinite(n.position?.x) ? n.position.x : 0,
          y: Number.isFinite(n.position?.y) ? n.position.y : 0
        },
        ...(preservedMeasured ? { measured: preservedMeasured } : {}),
        selected: n.id === selectedNodeId,
        data: {
          title: n.title,
          group: n.group || '',
          progressPct: prog.pct,
          isCompleted: prog.pct >= 100 || Boolean(n.completed),
          completedCount: prog.completed,
          totalCount: prog.total
        }
      }
    })

    // Parent group nodes wajib diletakkan lebih dahulu sebelum child topic nodes
    flowNodes = [...groupFlowNodes, ...topicFlowNodes]
  })

  // Sinkronkan visibilitas edge agar hanya edge tetangga dari node yang di-hover yang terlihat
  $effect.pre(() => {
    if (!currentRoadmap) {
      flowEdges = []
      return
    }

    const rawEdges = Array.isArray(currentRoadmap.edges) ? currentRoadmap.edges : []
    const mode = roadmapHoverEdgeMode || 'both'
    const activeHoverId = hoveredNodeId

    flowEdges = rawEdges.map((e) => {
      const isIncoming = Boolean(activeHoverId && e.target === activeHoverId)
      const isOutgoing = Boolean(activeHoverId && e.source === activeHoverId)
      const isVisible =
        Boolean(activeHoverId) &&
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
  })

  function getFieldCardMeta(fieldName) {
    const rm = roadmaps?.[fieldName]
    const completed = rm?.progress?.completed ?? 0
    const total = rm?.progress?.total ?? 1
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0
    const description =
      rm?.description ||
      `Kurikulum pembelajaran terstruktur untuk bidang ${fieldName} dalam Software Engineering.`
    return {
      completed,
      total,
      pct,
      description
    }
  }

  function getDifficultyBadgeClass(difficulty) {
    const d = String(difficulty || 'Sedang').toLowerCase()
    if (d === 'mudah') return 'roadmap-badge-mudah'
    if (d === 'sulit') return 'roadmap-badge-sulit'
    return 'roadmap-badge-sedang'
  }

  function openFieldRoadmap(fieldName) {
    activeField = fieldName
    selectedNodeId = null
    hoveredNodeId = null
    isAddingNote = false
    onSelectField(fieldName)
  }

  function closeFieldRoadmap() {
    activeField = null
    selectedNodeId = null
    hoveredNodeId = null
    onSelectField(null)
  }

  function selectRoadmapNode(nodeId) {
    if (!nodeId) return
    selectedNodeId = nodeId
    isAddingNote = false
  }

  async function persistCurrentRoadmap(mutatedRoadmap) {
    if (!workspacePath || !activeField || !mutatedRoadmap) return
    try {
      const saved = await window.api?.workspace?.saveRoadmap({
        workspacePath,
        fieldName: activeField,
        roadmap: mutatedRoadmap
      })
      if (saved) {
        onRoadmapUpdated(activeField, saved)
      }
    } catch (err) {
      onNotify('Gagal menyimpan perubahan roadmap', err?.message || 'Terjadi kesalahan.')
    }
  }

  async function handleNodeDragStop({ targetNode, nodes }) {
    if (!currentRoadmap) return
    const movedList = Array.isArray(nodes) && nodes.length > 0 ? nodes : targetNode ? [targetNode] : []
    if (movedList.length === 0) return

    const posMap = new Map(movedList.map((n) => [n.id, n.position]))
    let changed = false
    const next = JSON.parse(JSON.stringify(currentRoadmap))

    for (const rGroup of next.groups || []) {
      const newPos = posMap.get(rGroup.id)
      if (!newPos) continue
      const nx = Math.round(newPos.x)
      const ny = Math.round(newPos.y)
      const ox = Math.round(rGroup.position?.x ?? 0)
      const oy = Math.round(rGroup.position?.y ?? 0)
      if (Math.abs(nx - ox) > 2 || Math.abs(ny - oy) > 2) {
        rGroup.position = { x: nx, y: ny }
        changed = true
      }
    }

    for (const rNode of next.nodes || []) {
      const newPos = posMap.get(rNode.id)
      if (!newPos) continue
      const nx = Math.round(newPos.x)
      const ny = Math.round(newPos.y)
      const ox = Math.round(rNode.position?.x ?? 0)
      const oy = Math.round(rNode.position?.y ?? 0)
      if (Math.abs(nx - ox) > 2 || Math.abs(ny - oy) > 2) {
        rNode.position = { x: nx, y: ny }
        changed = true
      }
    }

    if (changed) {
      await persistCurrentRoadmap(next)
    }
  }


  async function handleAddSubtopicNote(e) {
    e?.preventDefault()
    const cleanTitle = newNoteTitle.trim()
    if (!cleanTitle || !currentRoadmap || !selectedNodeId || isSavingNote) return
    isSavingNote = true
    try {
      await onCreateNoteInWorkspace({
        title: cleanTitle,
        field: activeField,
        summary: `Catatan materi untuk subtopik **${selectedNode?.title || cleanTitle}** pada bidang *${activeField}*.`,
        openAfterCreate: true
      })

      const next = JSON.parse(JSON.stringify(currentRoadmap))
      const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
      if (target) {
        if (!Array.isArray(target.notes)) target.notes = []
        if (!target.notes.some((n) => n.title.toLowerCase() === cleanTitle.toLowerCase())) {
          target.notes.push({
            id: `note_${Date.now()}`,
            title: cleanTitle
          })
        }
      }
      await persistCurrentRoadmap(next)
      newNoteTitle = ''
      isAddingNote = false
    } finally {
      isSavingNote = false
    }
  }

  async function handleAddWebSource(e) {
    e?.preventDefault()
    const cleanTitle = newWebTitle.trim()
    let cleanUrl = newWebUrl.trim()
    if (!cleanTitle || !cleanUrl || !currentRoadmap) return
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`
    }
    let domain = cleanUrl.replace(/^https?:\/\//i, '')
    if (domain.length > 34) {
      domain = `${domain.slice(0, 32)}...`
    }

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.webSources)) next.webSources = []
    next.webSources.push({
      id: `web_${Date.now()}`,
      title: cleanTitle,
      url: cleanUrl,
      domain
    })
    await persistCurrentRoadmap(next)
    newWebTitle = ''
    newWebUrl = ''
    isAddingWebSource = false
  }

  async function handleImportSourceFiles() {
    if (!workspacePath || !activeField) return
    try {
      const res = await window.api?.workspace?.importSourceFiles({
        workspacePath,
        fieldName: activeField
      })
      if (res) {
        if (res.fileTree) {
          onFileTreeUpdated(res.fileTree)
        }
        if (currentRoadmap && res.fileSources) {
          onRoadmapUpdated(activeField, {
            ...currentRoadmap,
            fileSources: res.fileSources
          })
        }
        onNotify(
          'Sumber file ditambahkan',
          `${res.importedCount} file disimpan ke folder sources/${activeField}`
        )
      }
    } catch (err) {
      onNotify('Gagal mengimpor file sumber', err?.message || 'Terjadi kesalahan.')
    }
  }

  function handleOpenWebSource(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  function handleNewFieldSubmit(e) {
    e?.preventDefault()
    const clean = newFieldInput.trim()
    if (!clean) return
    isNewFieldModalOpen = false
    newFieldInput = ''
    onCreateNewFieldPrompt(clean)
  }

  async function confirmDeleteField() {
    const targetField = fieldPendingDelete
    if (!targetField || isDeletingField) return
    isDeletingField = true
    try {
      await onDeleteField(targetField)
      if (activeField && activeField.trim().toLowerCase() === targetField.trim().toLowerCase()) {
        activeField = null
        selectedNodeId = null
        hoveredNodeId = null
      }
      fieldPendingDelete = null
    } catch (err) {
      onNotify('Gagal menghapus bidang', err?.message || 'Terjadi kesalahan saat menghapus bidang.')
    } finally {
      isDeletingField = false
    }
  }
</script>

<div class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden select-none min-w-0">
  {#if !activeField}
    <!-- ===================================================================== -->
    <!-- STATE 1: HALAMAN MENU BIDANG / PILIHAN BIDANG                         -->
    <!-- ===================================================================== -->
    <div class="flex-1 overflow-y-auto px-10 py-10">
      <div class="max-w-[1140px] mx-auto">
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {#each fields as field (field.name)}
            {@const meta = getFieldCardMeta(field.name)}
            <div
              role="button"
              tabindex="0"
              onclick={() => openFieldRoadmap(field.name)}
              onkeydown={(e) => e.key === 'Enter' && openFieldRoadmap(field.name)}
              class="roadmap-field-card group min-h-[196px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] p-6 flex flex-col justify-between transition-all duration-150 cursor-pointer shadow-sm"
            >
              <div>
                <div class="flex items-start justify-between gap-2">
                  <h2 class="text-base font-mono font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug">
                    {field.name}
                  </h2>
                  <button
                    type="button"
                    onclick={(e) => {
                      e.stopPropagation()
                      fieldPendingDelete = field.name
                    }}
                    onkeydown={(e) => e.stopPropagation()}
                    title="Hapus bidang {field.name}"
                    aria-label="Hapus bidang {field.name}"
                    class="roadmap-danger-icon-btn p-1.5 -mr-1.5 -mt-1 rounded-lg text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--accent-red)] transition-all shrink-0"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
                <p class="mt-2.5 text-xs font-mono text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                  {meta.description}
                </p>
              </div>

              <div class="mt-6">
                <div class="flex items-center justify-between text-xs font-mono mb-2">
                  <span class="text-[var(--text-primary)]">Progress</span>
                  <span class="text-[var(--text-primary)]">{meta.completed}/{meta.total}</span>
                </div>
                <div class="h-2.5 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]">
                  <div
                    class="h-full rounded-full bg-[var(--accent-green)] transition-all duration-300"
                    style="width: {meta.pct}%"
                  ></div>
                </div>
              </div>
            </div>
          {/each}

          <!-- Kartu "+" untuk Membuat Bidang Pembelajaran Baru -->
          <button
            type="button"
            onclick={() => (isNewFieldModalOpen = true)}
            aria-label="Tambah Bidang Pembelajaran Baru"
            class="roadmap-field-card roadmap-new-field-card group min-h-[196px] rounded-2xl border border-[var(--border-color)] hover:bg-[var(--bg-surface)] p-6 flex flex-col items-center justify-center gap-2 transition-all duration-150 cursor-pointer shadow-sm focus:outline-none"
          >
            <Plus class="w-10 h-10 stroke-[1.5] text-[var(--text-secondary)] group-hover:text-[var(--accent-blue)] group-hover:scale-105 transition-all" />
            <span class="text-xs font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
              Tambah Bidang Baru
            </span>
          </button>
        </div>
      </div>
    </div>
  {:else}
    <!-- ===================================================================== -->
    <!-- STATE 2 & 3: HALAMAN ROADMAP (SVELTE FLOW) & SIDEBAR KANAN SUBTOPIK   -->
    <!-- ===================================================================== -->
    {@const progress = currentRoadmap?.progress || { completed: 0, total: 1 }}
    {@const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0}

    <!-- Top Tab Bar: Roadmap [Nama_Topik] x -->
    <div class="h-9 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-stretch justify-between pr-3 shrink-0">
      <div class="flex items-stretch">
        <div class="inline-flex items-center gap-2.5 px-3.5 bg-[var(--bg-surface)] border-r border-[var(--border-color)] text-xs font-mono font-medium text-[var(--text-primary)]">
          <span class="truncate max-w-[320px]">Roadmap {activeField}</span>
          <button
            type="button"
            onclick={closeFieldRoadmap}
            title="Tutup tab Roadmap"
            aria-label="Tutup tab Roadmap"
            class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Main 3-Pane Body: [Panel Kiri: Progress & Sumber] | [Tengah: Svelte Flow DAG] | [Kanan: Detail Subtopik] -->
    <div class="flex-1 flex overflow-hidden min-h-0">
      <!-- 1. Kolom Kiri: Progress & Panel Sumber (File Tree + Web) -->
      <aside class="w-[244px] shrink-0 h-full px-4 py-4 flex flex-col gap-4 border-r border-[var(--border-color)] bg-[var(--bg-primary)]">
        <!-- Progress Bar Bidang -->
        <div>
          <div class="flex items-center justify-between text-xs font-mono mb-1.5">
            <span class="text-[var(--text-primary)]">Progress</span>
            <span class="text-[var(--text-primary)]">{progress.completed}/{progress.total}</span>
          </div>
          <div class="h-3 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]">
            <div
              class="h-full rounded-full bg-[var(--accent-green)] transition-all duration-300"
              style="width: {progressPct}%"
            ></div>
          </div>
        </div>

        <!-- Kotak "Sumber" (File & Web) -->
        <div class="roadmap-sources-box flex-1 rounded-2xl border border-[var(--border-color)] p-3.5 flex flex-col gap-3 min-h-0">
          <div class="text-xs font-mono font-bold text-[var(--text-primary)]">
            Sumber
          </div>

          <!-- Seksi File -->
          <div class="flex-1 flex flex-col min-h-0">
            <div class="pb-1 border-b border-[var(--border-color)] flex items-center justify-between">
              <span class="text-[11px] font-mono text-[var(--text-secondary)]">File</span>
              <button
                type="button"
                onclick={handleImportSourceFiles}
                title="Impor file sumber ke folder sources"
                class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Plus class="w-3.5 h-3.5" />
              </button>
            </div>

            <div class="roadmap-sources-tree mt-2 flex-1 rounded-lg border border-dashed border-[var(--border-color)] p-1.5 overflow-y-auto min-h-[150px]">
              {#if Array.isArray(currentRoadmap?.fileSources) && currentRoadmap.fileSources.length > 0}
                <div class="space-y-0.5">
                  {#each currentRoadmap.fileSources as item (item.relativePath)}
                    <FileTreeItem {item} selectedPath={null} />
                  {/each}
                </div>
              {:else}
                <div class="h-full flex flex-col items-center justify-center text-center px-3 py-6">
                  <span class="text-xs font-mono text-[var(--text-secondary)] mb-2">File Tree</span>
                  <button
                    type="button"
                    onclick={handleImportSourceFiles}
                    class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <Upload class="w-3 h-3" />
                    <span>Impor File</span>
                  </button>
                </div>
              {/if}
            </div>
          </div>

          <!-- Seksi Web -->
          <div class="flex flex-col shrink-0">
            <div class="pb-1 border-b border-[var(--border-color)] flex items-center justify-between">
              <span class="text-[11px] font-mono text-[var(--text-secondary)]">Web</span>
              <button
                type="button"
                onclick={() => (isAddingWebSource = !isAddingWebSource)}
                title="Tambah tautan referensi web"
                class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Plus class="w-3.5 h-3.5" />
              </button>
            </div>

            {#if isAddingWebSource}
              <form onsubmit={handleAddWebSource} class="mt-2 space-y-1.5 p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                <input
                  type="text"
                  bind:value={newWebTitle}
                  placeholder="Judul referensi web..."
                  class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <input
                  type="text"
                  bind:value={newWebUrl}
                  placeholder="https://..."
                  class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <div class="flex justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onclick={() => (isAddingWebSource = false)}
                    class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B]"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            {/if}

            <div class="mt-2 space-y-2 max-h-[150px] overflow-y-auto">
              {#if Array.isArray(currentRoadmap?.webSources) && currentRoadmap.webSources.length > 0}
                {#each currentRoadmap.webSources as web (web.id)}
                  <button
                    type="button"
                    onclick={() => handleOpenWebSource(web.url)}
                    title={web.url}
                    class="roadmap-hover-blue-border group w-full text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 transition-colors"
                  >
                    <div class="flex items-center justify-between gap-1.5">
                      <span class="text-xs font-mono font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] truncate">
                        {web.title}
                      </span>
                      <ExternalLink class="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--accent-blue)] shrink-0" />
                    </div>
                    <div class="text-[11px] font-mono text-[var(--text-secondary)] truncate mt-0.5">
                      {web.domain || web.url}
                    </div>
                  </button>
                {/each}
              {:else}
                <div class="py-3 text-center text-[11px] font-mono text-[var(--text-muted)]">
                  Belum ada tautan web.
                </div>
              {/if}
            </div>
          </div>
        </div>
      </aside>

      <!-- 2. Area Tengah: Header & Kanvas Svelte Flow DAG -->
      <div class="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden px-5 pt-4 pb-5">
        <div class="flex items-end justify-between gap-2.5 shrink-0 flex-wrap">
          <div class="min-w-0">
            <button
              type="button"
              onclick={closeFieldRoadmap}
              class="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft class="w-3.5 h-3.5" />
              <span>Kembali</span>
            </button>

            <h1 class="mt-1.5 text-xl font-mono font-semibold text-[var(--text-primary)] tracking-tight truncate">
              {activeField}
            </h1>
          </div>

          <div class="flex items-center gap-3 pb-0.5 shrink-0 flex-wrap">
            <!-- Legenda Status Ringkas (sesuai warna tema sistem) -->
            <div class="hidden sm:flex items-center gap-3 text-[11px] font-mono text-[var(--text-secondary)]">
              <span class="inline-flex items-center gap-1.5">
                <span
                  class="w-2.5 h-2.5 rounded-sm border"
                  style="background-color: color-mix(in srgb, var(--accent-green) 18%, var(--bg-primary)); border-color: var(--accent-green);"
                ></span>
                <span>Selesai</span>
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span
                  class="w-2.5 h-2.5 rounded-sm border"
                  style="background-color: color-mix(in srgb, var(--accent-blue) 14%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-blue) 55%, var(--border-color));"
                ></span>
                <span>Belum Selesai</span>
              </span>
            </div>

            <button
              type="button"
              onclick={() => (fieldPendingDelete = activeField)}
              title="Hapus bidang {activeField}"
              aria-label="Hapus bidang {activeField}"
              class="roadmap-danger-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-secondary)] transition-colors"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>Hapus Bidang</span>
            </button>
          </div>
        </div>

        <!-- Kanvas Interaktif Svelte Flow -->
        <div class="roadmap-flow-wrapper mt-3.5 flex-1 min-h-0 relative rounded-2xl border border-[var(--border-color)] overflow-hidden">
          <!-- Definisi panah SVG berbasis token warna tema sistem -->
          <svg aria-hidden="true" class="pointer-events-none absolute w-0 h-0 overflow-hidden">
            <defs>
              <marker
                id="roadmap-arrow-initial"
                viewBox="-10 -10 20 20"
                refX="0"
                refY="0"
                markerWidth="14"
                markerHeight="14"
                markerUnits="strokeWidth"
                orient="auto-start-reverse"
              >
                <polyline
                  points="-5,-4 0,0 -5,4 -5,-4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1"
                  style="stroke: var(--accent-blue); fill: var(--accent-blue);"
                />
              </marker>
              <marker
                id="roadmap-arrow-terminal"
                viewBox="-10 -10 20 20"
                refX="0"
                refY="0"
                markerWidth="14"
                markerHeight="14"
                markerUnits="strokeWidth"
                orient="auto-start-reverse"
              >
                <polyline
                  points="-5,-4 0,0 -5,4 -5,-4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1"
                  style="stroke: var(--accent-cyan); fill: var(--accent-cyan);"
                />
              </marker>
            </defs>
          </svg>

          {#key activeField}
            <SvelteFlow
              bind:nodes={flowNodes}
              bind:edges={flowEdges}
              {nodeTypes}
              fitView
              fitViewOptions={(() => {
                const groups = currentRoadmap?.groups || []
                const topics = currentRoadmap?.nodes || []
                if (topics.length > 12 && groups.length > 0) {
                  const topGroupIds = [...groups]
                    .sort((a, b) => (a.position?.y ?? 0) - (b.position?.y ?? 0) || (a.position?.x ?? 0) - (b.position?.x ?? 0))
                    .slice(0, 4)
                    .map((g) => ({ id: g.id }))
                  return { padding: 0.18, maxZoom: 0.96, nodes: topGroupIds }
                }
                return { padding: 0.2, maxZoom: 1.04 }
              })()}
              minZoom={0.08}
              maxZoom={1.8}
              nodesConnectable={false}
              edgesFocusable={false}
              deleteKey={null}
              proOptions={{ hideAttribution: true }}
              onnodeclick={({ node }) => {
                if (node?.type === 'roadmapTopic') {
                  selectRoadmapNode(node.id)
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
              onnodedragstop={handleNodeDragStop}
              onpaneclick={() => {
                selectedNodeId = null
                hoveredNodeId = null
              }}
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

          {#if hoveredNodeId}
            <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-mono text-[var(--text-secondary)] shadow-sm flex items-center gap-3">
              {#if roadmapHoverEdgeMode !== 'terminal'}
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full bg-[var(--accent-blue)]"></span>
                  <span>Initial Node (Prasyarat)</span>
                </span>
              {/if}
              {#if roadmapHoverEdgeMode !== 'initial'}
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full bg-[var(--accent-cyan)]"></span>
                  <span>Terminal Node (Lanjutan)</span>
                </span>
              {/if}
            </div>
          {:else if !selectedNode}
            <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
              Arahkan kursor ke topik untuk melihat relasi · Klik untuk detail
            </div>
          {/if}
        </div>
      </div>

      <!-- 3. Sidebar Kanan Detail Subtopik -->
      {#if selectedNode}
        <aside
          aria-label="Detail Subtopik Roadmap"
          class="relative z-10 w-[330px] shrink-0 h-full border-l border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col overflow-y-auto"
        >
          <!-- Header Nama Subtopik -->
          <div class="px-5 pt-5 pb-3.5 border-b border-[var(--border-color)] flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              {#if selectedNode.group}
                <span class="inline-block mb-1 text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                  {selectedNode.group}
                </span>
              {/if}
              <h2 class="text-sm font-mono font-bold text-[var(--text-primary)] break-words">
                {selectedNode.title}
              </h2>
              {#if selectedNodeDescription}
                <p class="mt-2 text-xs font-sans text-[var(--text-secondary)] leading-relaxed break-words">
                  {selectedNodeDescription}
                </p>
              {/if}
              {#if selectedNodeProgress}
                <div class="mt-2 text-[11px] font-mono text-[var(--text-muted)]">
                  Progres: {selectedNodeProgress.completed}/{selectedNodeProgress.total} ({selectedNodeProgress.pct}%)
                </div>
              {/if}
            </div>

            <button
              type="button"
              onclick={() => (selectedNodeId = null)}
              title="Tutup panel subtopik"
              class="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-5 space-y-6 flex-1">
            <!-- SEKSI 0: Relasi Prasyarat (Initial Node) & Lanjutan (Terminal Node) -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isRelationsSectionOpen = !isRelationsSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isRelationsSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Relasi Topik</span>
                </button>
              </div>

              {#if isRelationsSectionOpen}
                <div class="mt-2.5 space-y-3">
                  <!-- Initial Nodes (Prasyarat) -->
                  <div>
                    <div class="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)] mb-1.5">
                      <span class="inline-flex items-center gap-1.5">
                        <ArrowDownLeft class="w-3 h-3 text-[var(--accent-blue)]" />
                        <span>Prasyarat (Initial Node)</span>
                      </span>
                      <span class="text-[10px] text-[var(--text-muted)]">
                        {selectedNodeRelations.initialNodes.length}
                      </span>
                    </div>

                    {#if selectedNodeRelations.initialNodes.length > 0}
                      <div class="space-y-1">
                        {#each selectedNodeRelations.initialNodes as rel (rel.id)}
                          <button
                            type="button"
                            onclick={() => selectRoadmapNode(rel.id)}
                            title="Buka detail topik prasyarat: {rel.title}"
                            class="roadmap-rel-card roadmap-rel-card-initial w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between gap-2 group"
                          >
                            <div class="flex items-center gap-2 min-w-0">
                              <span
                                class="w-2 h-2 rounded-full shrink-0 {rel.isCompleted
                                  ? 'bg-[var(--accent-green)]'
                                  : 'bg-[var(--accent-blue)]'}"
                              ></span>
                              <div class="min-w-0">
                                <div class="text-xs font-mono text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] truncate">
                                  {rel.title}
                                </div>
                                {#if rel.group}
                                  <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">
                                    {rel.group}
                                  </div>
                                {/if}
                              </div>
                            </div>
                            <ArrowUpRight class="w-3 h-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-90 shrink-0 transition-opacity" />
                          </button>
                        {/each}
                      </div>
                    {:else}
                      <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-mono text-[var(--text-muted)]">
                        Tidak ada prasyarat (topik dasar).
                      </div>
                    {/if}
                  </div>

                  <!-- Terminal Nodes (Node lain yang memiliki prasyarat node ini) -->
                  <div>
                    <div class="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)] mb-1.5">
                      <span class="inline-flex items-center gap-1.5">
                        <ArrowRight class="w-3 h-3 text-[var(--accent-cyan)]" />
                        <span>Topik Lanjutan (Terminal Node)</span>
                      </span>
                      <span class="text-[10px] text-[var(--text-muted)]">
                        {selectedNodeRelations.terminalNodes.length}
                      </span>
                    </div>

                    {#if selectedNodeRelations.terminalNodes.length > 0}
                      <div class="space-y-1">
                        {#each selectedNodeRelations.terminalNodes as rel (rel.id)}
                          <button
                            type="button"
                            onclick={() => selectRoadmapNode(rel.id)}
                            title="Buka detail topik lanjutan: {rel.title}"
                            class="roadmap-rel-card roadmap-rel-card-terminal w-full text-left px-2.5 py-1.5 rounded-lg transition-colors flex items-center justify-between gap-2 group"
                          >
                            <div class="flex items-center gap-2 min-w-0">
                              <span
                                class="w-2 h-2 rounded-full shrink-0 {rel.isCompleted
                                  ? 'bg-[var(--accent-green)]'
                                  : 'bg-[var(--accent-cyan)]'}"
                              ></span>
                              <div class="min-w-0">
                                <div class="text-xs font-mono text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)] truncate">
                                  {rel.title}
                                </div>
                                {#if rel.group}
                                  <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">
                                    {rel.group}
                                  </div>
                                {/if}
                              </div>
                            </div>
                            <ArrowUpRight class="w-3 h-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-90 shrink-0 transition-opacity" />
                          </button>
                        {/each}
                      </div>
                    {:else}
                      <div class="px-2.5 py-1.5 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] font-mono text-[var(--text-muted)]">
                        Belum ada topik yang membutuhkan prasyarat ini.
                      </div>
                    {/if}
                  </div>
                </div>
              {/if}
            </div>

            <!-- SEKSI 1: Catatan -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isNotesSectionOpen = !isNotesSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isNotesSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Catatan</span>
                </button>

                <button
                  type="button"
                  onclick={() => {
                    isNotesSectionOpen = true
                    isAddingNote = !isAddingNote
                  }}
                  title="Tambah catatan untuk subtopik ini"
                  class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                </button>
              </div>

              {#if isNotesSectionOpen}
                {#if isAddingNote}
                  <form onsubmit={handleAddSubtopicNote} class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                    <input
                      type="text"
                      bind:value={newNoteTitle}
                      placeholder="Judul catatan baru..."
                      class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <div class="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onclick={() => (isAddingNote = false)}
                        class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={!newNoteTitle.trim() || isSavingNote}
                        class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] disabled:opacity-50"
                      >
                        {isSavingNote ? 'Menyimpan...' : 'Tambah'}
                      </button>
                    </div>
                  </form>
                {/if}

                <div class="mt-2.5 space-y-1.5">
                  {#if Array.isArray(selectedNode.notes) && selectedNode.notes.length > 0}
                    {#each selectedNode.notes as note (note.id || note.title)}
                      <button
                        type="button"
                        onclick={() =>
                          onOpenNoteInEditor({
                            title: note.title,
                            subtopic: selectedNode.title,
                            field: activeField
                          })}
                        class="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors flex items-center gap-2"
                      >
                        <FileText class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                        <span class="truncate">{note.title}</span>
                      </button>
                    {/each}
                  {:else}
                    <div class="px-2 py-2 text-[11px] font-mono text-[var(--text-muted)]">
                      Belum ada catatan. Klik + untuk membuat catatan.
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <!-- SEKSI 2: Latihan Soal -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isQuestionsSectionOpen = !isQuestionsSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors whitespace-nowrap"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isQuestionsSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Latihan Soal</span>
                </button>

                <button
                  type="button"
                  onclick={() =>
                    onOpenPractice({
                      mode: 'questions',
                      field: activeField || '',
                      subtopic: selectedNode?.title || ''
                    })}
                  title="Buat latihan soal di halaman Latihan"
                  aria-label="Buat latihan soal"
                  class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                </button>
              </div>

              {#if isQuestionsSectionOpen}
                <div class="mt-2.5">
                  <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                    <span>Judul</span>
                    <span class="text-center">Kesulitan</span>
                    <span class="text-right">Selesai</span>
                  </div>

                  {#if Array.isArray(selectedNode.questions) && selectedNode.questions.length > 0}
                    <div class="roadmap-divide-y">
                      {#each selectedNode.questions as q (q.id)}
                        <button
                          type="button"
                          onclick={() =>
                            onOpenPractice({
                              action: q.filePath ? 'open' : 'browse',
                              filePath: q.filePath || '',
                              mode: q.category || 'questions',
                              category: q.category || 'questions',
                              field: activeField || '',
                              subtopic: selectedNode?.title || ''
                            })}
                          title="Buka latihan ini di halaman Latihan"
                          class="w-full text-left grid grid-cols-[1fr_76px_52px] items-center gap-2 py-2 text-xs font-mono hover:bg-[var(--bg-surface)] rounded px-1 -mx-1 transition-colors group"
                        >
                          <span class="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors">
                            <span class="truncate" title={q.title}>{q.title}</span>
                            <ArrowUpRight class="w-3 h-3 opacity-0 group-hover:opacity-80 shrink-0 transition-opacity" />
                          </span>
                          <div class="flex justify-center">
                            <span
                              class="px-2 py-0.5 rounded-full text-[10px] font-mono border {getDifficultyBadgeClass(
                                q.difficulty
                              )}"
                            >
                              {q.difficulty}
                            </span>
                          </div>
                          <div class="flex justify-end pr-1">
                            <span
                              title={q.completed ? 'Selesai' : q.status === 'attempted' ? 'Dicoba' : 'Belum dijawab'}
                              class="w-4 h-4 rounded border flex items-center justify-center {q.completed
                                ? 'bg-[var(--accent-green)] border-[var(--accent-green)] text-[var(--bg-primary)]'
                                : q.status === 'attempted'
                                  ? 'roadmap-check-attempted'
                                  : 'roadmap-check-idle'}"
                            >
                              {#if q.completed}
                                <Check class="w-3 h-3 stroke-[2.5]" />
                              {:else if q.status === 'attempted'}
                                <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-yellow)]"></span>
                              {/if}
                            </span>
                          </div>
                        </button>
                      {/each}
                    </div>
                  {:else}
                    <div class="py-2.5 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                      <span class="truncate">Belum ada latihan soal.</span>
                      <button
                        type="button"
                        onclick={() =>
                          onOpenPractice({
                            action: 'browse',
                            category: 'questions',
                            field: activeField || '',
                            subtopic: ''
                          })}
                        class="text-[var(--accent-blue)] hover:underline shrink-0 whitespace-nowrap"
                      >
                        Buka Latihan
                      </button>
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <!-- SEKSI 3: Latihan Coding -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isCodingSectionOpen = !isCodingSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors whitespace-nowrap"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isCodingSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Latihan Coding</span>
                </button>

                <button
                  type="button"
                  onclick={() =>
                    onOpenPractice({
                      mode: 'coding',
                      field: activeField || '',
                      subtopic: selectedNode?.title || ''
                    })}
                  title="Buat latihan coding di halaman Latihan"
                  aria-label="Buat latihan coding"
                  class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                </button>
              </div>

              {#if isCodingSectionOpen}
                <div class="mt-2.5">
                  <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                    <span>Judul</span>
                    <span class="text-center">Kesulitan</span>
                    <span class="text-right">Selesai</span>
                  </div>

                  {#if Array.isArray(selectedNode.coding) && selectedNode.coding.length > 0}
                    <div class="roadmap-divide-y">
                      {#each selectedNode.coding as c (c.id)}
                        <button
                          type="button"
                          onclick={() =>
                            onOpenPractice({
                              action: c.filePath ? 'open' : 'browse',
                              filePath: c.filePath || '',
                              mode: 'coding',
                              category: 'coding',
                              field: activeField || '',
                              subtopic: selectedNode?.title || ''
                            })}
                          title="Buka latihan coding ini di halaman Latihan"
                          class="w-full text-left grid grid-cols-[1fr_76px_52px] items-center gap-2 py-2 text-xs font-mono hover:bg-[var(--bg-surface)] rounded px-1 -mx-1 transition-colors group"
                        >
                          <span class="flex items-center gap-1.5 min-w-0 text-[var(--text-primary)] group-hover:text-[var(--accent-cyan)] transition-colors">
                            <span class="truncate" title={c.title}>{c.title}</span>
                            <ArrowUpRight class="w-3 h-3 opacity-0 group-hover:opacity-80 shrink-0 transition-opacity" />
                          </span>
                          <div class="flex justify-center">
                            <span
                              class="px-2 py-0.5 rounded-full text-[10px] font-mono border {getDifficultyBadgeClass(
                                c.difficulty
                              )}"
                            >
                              {c.difficulty}
                            </span>
                          </div>
                          <div class="flex justify-end pr-1">
                            <span
                              title={c.completed ? 'Selesai' : c.status === 'attempted' ? 'Dicoba' : 'Belum dijawab'}
                              class="w-4 h-4 rounded border flex items-center justify-center {c.completed
                                ? 'bg-[var(--accent-green)] border-[var(--accent-green)] text-[var(--bg-primary)]'
                                : c.status === 'attempted'
                                  ? 'roadmap-check-attempted'
                                  : 'roadmap-check-idle'}"
                            >
                              {#if c.completed}
                                <Check class="w-3 h-3 stroke-[2.5]" />
                              {:else if c.status === 'attempted'}
                                <span class="w-1.5 h-1.5 rounded-full bg-[var(--accent-yellow)]"></span>
                              {/if}
                            </span>
                          </div>
                        </button>
                      {/each}
                    </div>
                  {:else}
                    <div class="py-2.5 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                      <span class="truncate">Belum ada latihan coding.</span>
                      <button
                        type="button"
                        onclick={() =>
                          onOpenPractice({
                            action: 'browse',
                            category: 'coding',
                            field: activeField || '',
                            subtopic: ''
                          })}
                        class="text-[var(--accent-blue)] hover:underline shrink-0 whitespace-nowrap"
                      >
                        Buka Latihan
                      </button>
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          </div>
        </aside>
      {/if}
    </div>
  {/if}

  <!-- Modal Tambah Bidang Baru (saat klik Kartu "+") -->
  {#if isNewFieldModalOpen}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => (isNewFieldModalOpen = false)}
      class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onclick={(e) => e.stopPropagation()}
        class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-mono font-semibold text-[var(--text-primary)]">
            Buat Bidang Pembelajaran Baru
          </h3>
          <button
            type="button"
            onclick={() => (isNewFieldModalOpen = false)}
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <p class="text-xs font-sans text-[var(--text-secondary)] mb-4 leading-relaxed">
          Masukkan nama bidang ilmu yang ingin dipelajari. Tutor AI akan membantu menyusun silabus, memetakan pemahaman awal, dan membuat roadmap kurikulumnya.
        </p>
        <form onsubmit={handleNewFieldSubmit} class="space-y-4">
          <input
            type="text"
            bind:value={newFieldInput}
            placeholder="Contoh: Bahasa Pemrograman C++, Sistem Terdistribusi..."
            class="w-full h-10 px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          />
          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              onclick={() => (isNewFieldModalOpen = false)}
              class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!newFieldInput.trim()}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles class="w-3.5 h-3.5" />
              <span>Susun Kurikulum & Roadmap</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  <!-- Modal Konfirmasi Hapus Bidang -->
  {#if fieldPendingDelete}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => {
        if (!isDeletingField) fieldPendingDelete = null
      }}
      class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-labelledby="delete-field-modal-title"
        onclick={(e) => e.stopPropagation()}
        class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div class="flex items-start justify-between gap-3 mb-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="roadmap-delete-modal-icon w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
              <Trash2 class="w-4 h-4" />
            </div>
            <h3 id="delete-field-modal-title" class="text-sm font-mono font-semibold text-[var(--text-primary)] truncate">
              Hapus Bidang "{fieldPendingDelete}"?
            </h3>
          </div>
          <button
            type="button"
            disabled={isDeletingField}
            onclick={() => (fieldPendingDelete = null)}
            aria-label="Tutup dialog konfirmasi"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <p class="text-xs font-sans text-[var(--text-secondary)] mb-5 leading-relaxed">
          Tindakan ini akan menghapus bidang <span class="font-mono font-medium text-[var(--text-primary)]">{fieldPendingDelete}</span> beserta seluruh catatan, file sumber belajar, dan data roadmap terkait secara permanen dari workspace.
        </p>
        <div class="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isDeletingField}
            onclick={() => (fieldPendingDelete = null)}
            class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isDeletingField}
            onclick={confirmDeleteField}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-red)] text-[#21252B] hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            <Trash2 class="w-3.5 h-3.5" />
            <span>{isDeletingField ? 'Menghapus...' : 'Hapus Bidang'}</span>
          </button>
        </div>
      </div>
    </div>
  {/if}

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

  .roadmap-field-card:hover,
  .roadmap-hover-blue-border:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 60%, var(--border-color));
  }

  .roadmap-new-field-card {
    background-color: color-mix(in srgb, var(--bg-surface) 60%, transparent);
  }

  .roadmap-danger-icon-btn:hover {
    background-color: color-mix(in srgb, var(--accent-red) 12%, transparent);
  }

  .roadmap-danger-btn:hover {
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 45%, var(--border-color));
    background-color: color-mix(in srgb, var(--accent-red) 12%, transparent);
  }

  .roadmap-delete-modal-icon {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent-red) 35%, transparent);
    color: var(--accent-red);
  }

  .roadmap-sources-box {
    background-color: color-mix(in srgb, var(--bg-secondary) 55%, transparent);
  }

  .roadmap-sources-tree {
    background-color: color-mix(in srgb, var(--bg-primary) 45%, transparent);
  }

  .roadmap-floating-pill {
    background-color: color-mix(in srgb, var(--bg-secondary) 90%, transparent);
  }

  .roadmap-rel-card {
    border: 1px solid var(--border-color);
    background-color: color-mix(in srgb, var(--bg-surface) 75%, transparent);
  }

  .roadmap-rel-card:hover {
    background-color: var(--bg-surface);
  }

  .roadmap-rel-card-initial:hover {
    border-color: color-mix(in srgb, var(--accent-blue) 55%, var(--border-color));
  }

  .roadmap-rel-card-terminal:hover {
    border-color: color-mix(in srgb, var(--accent-cyan) 55%, var(--border-color));
  }

  .roadmap-divide-y > :not([hidden]) ~ :not([hidden]) {
    border-top: 1px solid color-mix(in srgb, var(--border-color) 60%, transparent);
  }

  :global(.roadmap-badge-mudah) {
    background-color: color-mix(in srgb, var(--accent-green) 15%, transparent);
    color: var(--accent-green);
    border-color: color-mix(in srgb, var(--accent-green) 35%, transparent);
  }

  :global(.roadmap-badge-sedang) {
    background-color: color-mix(in srgb, var(--accent-yellow) 15%, transparent);
    color: var(--accent-yellow);
    border-color: color-mix(in srgb, var(--accent-yellow) 35%, transparent);
  }

  :global(.roadmap-badge-sulit) {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);
  }

  .roadmap-check-attempted {
    border-color: var(--accent-yellow);
    background-color: color-mix(in srgb, var(--accent-yellow) 20%, transparent);
    color: var(--accent-yellow);
  }

  .roadmap-check-idle {
    border-color: color-mix(in srgb, var(--text-secondary) 60%, transparent);
    background-color: transparent;
  }
</style>

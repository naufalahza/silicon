<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import {
    forceSimulation,
    forceLink,
    forceManyBody,
    forceCollide,
    forceX,
    forceY
  } from 'd3-force'
  import {
    FolderTree,
    PanelLeft,
    FilePlus2,
    ListChecks,
    ChevronDown,
    ZoomIn,
    ZoomOut,
    Maximize2,
    RefreshCw,
    Sparkles,
    X,
    Check,
    ArrowUpRight,
    Settings,
    Plug
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'
  import AiFieldCreationChat from './AiFieldCreationChat.svelte'
  import TopicDashboardView from './TopicDashboardView.svelte'

  let {
    workspace,
    appSettings = null,
    onNotify = () => {},
    onOpenSettings = () => {}
  } = $props()

  const DEFAULT_CLOUD_MODELS = [
    'Gemini 4 Neon',
    'Gemini 4 Argon',
    'Gemini 4 Hydrogen',
    'Gemini 3.8 Flash',
    'Claude Opus 5.5',
    'Claude Sonnet 5.5'
  ]

  let availableModels = $state([...DEFAULT_CLOUD_MODELS])
  let acpAgents = $state([])
  let selectedExternalAgentId = $state(null)
  let isExternalAgentDropdownOpen = $state(false)
  let activeExternalAgent = $derived(acpAgents.find((a) => a.id === selectedExternalAgentId) || null)

  function getModelTriggerLabel(val) {
    return val
  }

  async function selectExternalAgent(agentId) {
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    isExternalAgentDropdownOpen = false
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Abaikan bila di luar Electron
    }
  }

  const THINKING_LEVELS = ['Low', 'Medium', 'High']

  // Activity Rail & Dual Sidebar states
  let isFileTreeOpen = $state(false)
  let isTopicSidebarOpen = $state(false)
  let fileTreeWidth = $state(230)
  let topicSidebarWidth = $state(220)
  let activeResizer = $state(null) // 'filetree' | 'topic' | null
  let hoveredRailId = $state(null)

  // Data Workspace
  let isLoading = $state(true)
  let fileTree = $state([])
  let fields = $state([])
  let rawNodes = $state([])
  let rawLinks = $state([])

  // Graph Simulation State (d3-force)
  let simNodes = $state([])
  let simLinks = $state([])
  let simulation = null

  // Interactive Canvas State (Pan, Zoom, Drag, Hover)
  let canvasContainer = $state(null)
  let canvasWidth = $state(960)
  let canvasHeight = $state(640)
  let panX = $state(0)
  let panY = $state(0)
  let scale = $state(1)

  let isPanning = $state(false)
  let panStart = { x: 0, y: 0 }
  let draggedNodeId = $state(null)

  let hoveredNodeId = $state(null)
  let selectedFieldName = $state(null)

  // Mode tampilan tengah: 'graph' | 'topic' | 'ai-chat'
  let activeMainPane = $state('graph')
  let chatReturnPane = $state('graph')
  let aiChatRef = $state(null)

  // Floating AI Prompt Bar State (Buat Bidang yang ingin dipelajari)
  let fieldPromptText = $state('')
  let selectedModel = $state('Gemini 3.8 Flash')
  let selectedThinking = $state('Medium')
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)
  let isCreatingField = $state(false)
  let isCreatingNote = $state(false)

  const ACTIVITY_ITEMS = [
    {
      id: 'file-tree',
      label: 'Buka Pohon Folder',
      icon: FolderTree
    },
    {
      id: 'topic-menu',
      label: 'Menu Bidang',
      icon: PanelLeft
    },
    {
      id: 'new-note',
      label: 'Catatan Baru',
      icon: FilePlus2
    },
    {
      id: 'practice',
      label: 'Latihan',
      icon: ListChecks
    }
  ]

  // Warna aksen klaster Field (Atom One Dark/Light compatible)
  const CLUSTER_COLORS = [
    { hex: '#61AFEF', rgb: '97, 175, 239' }, // Accent Blue
    { hex: '#56B6C2', rgb: '86, 182, 194' }, // Accent Cyan
    { hex: '#C678DD', rgb: '198, 120, 221' }, // Accent Purple
    { hex: '#98C379', rgb: '152, 195, 121' }, // Accent Green
    { hex: '#E5C07B', rgb: '229, 192, 123' } // Accent Yellow
  ]

  let selectedFieldNodes = $derived(
    selectedFieldName ? rawNodes.filter((n) => n.field === selectedFieldName) : []
  )

  function getFieldColor(fieldName) {
    if (!fieldName) return CLUSTER_COLORS[0]
    const idx = fields.findIndex((f) => f.name === fieldName)
    if (idx <= 0) return CLUSTER_COLORS[0]
    return CLUSTER_COLORS[idx % CLUSTER_COLORS.length]
  }

  function getMasteryStyle(mastery) {
    const m = (mastery || 'MAHIR').toUpperCase()
    if (m === 'MAHIR') {
      return {
        label: 'MAHIR',
        textClass: 'text-[var(--accent-green)]'
      }
    }
    if (m === 'MENENGAH') {
      return {
        label: 'MENENGAH',
        textClass: 'text-[var(--accent-yellow)]'
      }
    }
    if (m === 'PEMULA') {
      return {
        label: 'PEMULA',
        textClass: 'text-[var(--accent-blue)]'
      }
    }
    return {
      label: m,
      textClass: 'text-[var(--text-secondary)]'
    }
  }

  // Himpunan node tetangga dan garis yang terhubung langsung ke hoveredNode
  let hoverContext = $derived.by(() => {
    if (!hoveredNodeId) {
      return {
        active: false,
        neighborNodes: new Set(),
        incidentLinks: new Set()
      }
    }
    const neighborNodes = new Set([hoveredNodeId])
    const incidentLinks = new Set()

    for (const l of simLinks) {
      const sId = typeof l.source === 'object' ? l.source.id : l.source
      const tId = typeof l.target === 'object' ? l.target.id : l.target
      if (sId === hoveredNodeId) {
        neighborNodes.add(tId)
        incidentLinks.add(l.id)
      } else if (tId === hoveredNodeId) {
        neighborNodes.add(sId)
        incidentLinks.add(l.id)
      }
    }

    return {
      active: true,
      neighborNodes,
      incidentLinks
    }
  })

  let hoveredNode = $derived(simNodes.find((n) => n.id === hoveredNodeId) || null)

  // Posisi layar untuk kartu popover saat hover node
  let hoveredPopoverScreenPos = $derived.by(() => {
    if (!hoveredNode) return null
    const sx = hoveredNode.x * scale + panX
    const sy = hoveredNode.y * scale + panY
    const cardW = 240
    const cardH = 88
    let left = sx + 18
    let top = sy + 14
    if (left + cardW > canvasWidth - 16) {
      left = sx - cardW - 18
    }
    if (top + cardH > canvasHeight - 90) {
      top = sy - cardH - 14
    }
    return {
      left: Math.max(16, left),
      top: Math.max(16, top)
    }
  })

  /**
   * Menghitung geometri aura klaster Field (elips miring yang membungkus node-node dalam Field tersebut)
   */
  let fieldClusters = $derived.by(() => {
    const result = []
    for (const f of fields) {
      const memberNodes = simNodes.filter(
        (n) => n.field === f.name && Number.isFinite(n.x) && Number.isFinite(n.y)
      )
      if (memberNodes.length === 0) continue

      const count = memberNodes.length
      const cx = memberNodes.reduce((acc, n) => acc + n.x, 0) / count
      const cy = memberNodes.reduce((acc, n) => acc + n.y, 0) / count

      // Hitung arah sumbu utama klaster dengan kovariansi (PCA 2D) agar elips aura mengikuti orientasi node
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

      const rx = maxAlong + 95
      const ry = Math.max(115, maxPerp + 85)
      const color = getFieldColor(f.name)

      // Bagi judul panjang menjadi maksimal 2 baris agar rapi seperti "Organisasi dan / Arsitektur Komputer"
      const words = f.name.split(/\s+/)
      let line1 = f.name
      let line2 = ''
      if (words.length >= 3) {
        const mid = Math.ceil(words.length / 2)
        line1 = words.slice(0, mid).join(' ')
        line2 = words.slice(mid).join(' ')
      }

      result.push({
        name: f.name,
        cx,
        cy,
        rx,
        ry,
        angleDeg,
        color,
        line1,
        line2,
        nodeCount: count
      })
    }
    return result
  })

  function computeFieldCenters(fieldList) {
    const map = new Map()
    if (!fieldList || fieldList.length === 0) return map

    if (fieldList.length === 1) {
      map.set(fieldList[0].name, { x: 110, y: 10 })
      return map
    }

    const radius = Math.min(340, 175 + fieldList.length * 32)
    fieldList.forEach((f, idx) => {
      const angle = (idx / fieldList.length) * Math.PI * 2 - Math.PI / 4
      map.set(f.name, {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.78
      })
    })
    return map
  }

  function initOrUpdateForceSimulation(nodesData, linksData, fieldList) {
    if (simulation) {
      simulation.stop()
    }

    const prevPos = new Map(simNodes.map((n) => [n.id, { x: n.x, y: n.y }]))
    const fieldCenters = computeFieldCenters(fieldList)

    // Penempatan awal terstruktur
    const standaloneOffsets = [
      { x: -120, y: -70 },
      { x: -200, y: 80 },
      { x: -240, y: -20 },
      { x: -150, y: 155 }
    ]
    const clusterRingOffsets = [
      { x: 110, y: -20 }, // Hub utama
      { x: -50, y: -110 }, // Cabang atas-kiri
      { x: 190, y: -155 }, // Cabang kanan-atas
      { x: -125, y: 30 }, // Cabang tengah-kiri
      { x: -235, y: 145 } // Cabang bawah-kiri
    ]

    let standaloneIdx = 0
    const fieldMemberCounter = new Map()

    const preparedNodes = nodesData.map((n) => {
      const existing = prevPos.get(n.id)
      if (existing && Number.isFinite(existing.x) && Number.isFinite(existing.y)) {
        return { ...n, x: existing.x, y: existing.y }
      }

      if (n.field && fieldCenters.has(n.field)) {
        const center = fieldCenters.get(n.field)
        const idxInField = fieldMemberCounter.get(n.field) || 0
        fieldMemberCounter.set(n.field, idxInField + 1)
        const preset =
          clusterRingOffsets[idxInField % clusterRingOffsets.length] || {
            x: Math.cos(idxInField) * 90,
            y: Math.sin(idxInField) * 90
          }
        return {
          ...n,
          x: center.x + preset.x,
          y: center.y + preset.y
        }
      } else {
        const preset = standaloneOffsets[standaloneIdx % standaloneOffsets.length]
        standaloneIdx += 1
        return {
          ...n,
          x: preset.x,
          y: preset.y
        }
      }
    })

    const preparedLinks = linksData.map((l) => ({
      ...l,
      source: l.source,
      target: l.target
    }))

    simNodes = preparedNodes
    simLinks = preparedLinks

    simulation = forceSimulation(simNodes)
      .force(
        'link',
        forceLink(simLinks)
          .id((d) => d.id)
          .distance(135)
          .strength(0.55)
      )
      .force('charge', forceManyBody().strength(-320))
      .force('collide', forceCollide(36))
      .force(
        'x',
        forceX((d) => {
          if (d.field && fieldCenters.has(d.field)) {
            return fieldCenters.get(d.field).x
          }
          return -170
        }).strength((d) => (d.field ? 0.14 : 0.12))
      )
      .force(
        'y',
        forceY((d) => {
          if (d.field && fieldCenters.has(d.field)) {
            return fieldCenters.get(d.field).y
          }
          return 10
        }).strength((d) => (d.field ? 0.14 : 0.12))
      )
      .alphaDecay(0.035)
      .on('tick', () => {
        simNodes = [...simNodes]
        simLinks = [...simLinks]
      })
  }

  async function refreshAvailableModels() {
    try {
      const res = await window.api?.ai?.listModels()
      if (Array.isArray(res?.models) && res.models.length > 0) {
        availableModels = res.models
      }
      if (Array.isArray(res?.acpAgents)) {
        acpAgents = res.acpAgents
      }
      if (res && 'activeExternalAgentId' in res) {
        const nextId = res.activeExternalAgentId || null
        if (nextId && acpAgents.some((a) => a.id === nextId)) {
          selectedExternalAgentId = nextId
        } else if (!nextId) {
          selectedExternalAgentId = null
        } else if (selectedExternalAgentId && !acpAgents.some((a) => a.id === selectedExternalAgentId)) {
          selectedExternalAgentId = null
        }
      }
    } catch {
      // Pertahankan daftar default bila di luar Electron
    }
  }

  async function loadWorkspaceGraph() {
    if (!workspace?.path) return
    isLoading = true
    try {
      const data = await window.api?.workspace?.loadData(workspace.path)
      if (data) {
        fileTree = data.fileTree || []
        fields = data.fields || []
        rawNodes = data.nodes || []
        rawLinks = data.links || []
        if (data.settings?.aiDefaults) {
          const wsModel = data.settings.aiDefaults.model
          selectedModel = wsModel && !String(wsModel).startsWith('acp:') ? wsModel : 'Gemini 3.8 Flash'
          selectedThinking = data.settings.aiDefaults.thinkingLevel || 'Medium'
        }
        initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
      }
    } catch (err) {
      onNotify('Gagal memuat graf workspace', err?.message || 'Terjadi kesalahan pembacaan data.')
    } finally {
      isLoading = false
    }
  }

  function resetCameraView() {
    scale = 1
    panX = canvasWidth / 2
    panY = canvasHeight / 2 - 20
  }

  function openTopicPage(fieldName) {
    selectedFieldName = fieldName
    activeMainPane = 'topic'
  }

  function focusNodeInGraph(node) {
    if (!node) return
    activeMainPane = 'graph'
    selectedFieldName = node.field || null
    const targetSimNode = simNodes.find((n) => n.id === node.id)
    if (targetSimNode && Number.isFinite(targetSimNode.x) && Number.isFinite(targetSimNode.y)) {
      scale = 1.15
      panX = canvasWidth / 2 - targetSimNode.x * scale
      panY = canvasHeight / 2 - targetSimNode.y * scale - 20
      hoveredNodeId = node.id
    }
  }

  function handleActivityRailClick(actionId) {
    if (actionId === 'file-tree') {
      isFileTreeOpen = !isFileTreeOpen
    } else if (actionId === 'topic-menu') {
      isTopicSidebarOpen = !isTopicSidebarOpen
    }
  }

  // Canvas Mouse Interactions (Pan, Zoom, Node Drag)
  function handleCanvasWheel(e) {
    e.preventDefault()
    if (!canvasContainer) return
    const rect = canvasContainer.getBoundingClientRect()
    const mouseX = e.clientX - rect.left
    const mouseY = e.clientY - rect.top

    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9
    const nextScale = Math.min(2.4, Math.max(0.35, scale * zoomFactor))

    panX = mouseX - ((mouseX - panX) / scale) * nextScale
    panY = mouseY - ((mouseY - panY) / scale) * nextScale
    scale = nextScale
  }

  function handleCanvasMouseDown(e) {
    if (e.button !== 0) return
    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
    isPanning = true
    panStart = { x: e.clientX - panX, y: e.clientY - panY }
  }

  function handleNodeMouseDown(e, node) {
    e.stopPropagation()
    if (e.button !== 0) return
    draggedNodeId = node.id
    if (simulation) {
      simulation.alphaTarget(0.25).restart()
    }
    node.fx = node.x
    node.fy = node.y
  }

  function handleGlobalMouseMove(e) {
    if (activeResizer === 'filetree') {
      const nextW = Math.min(400, Math.max(170, e.clientX - 44))
      fileTreeWidth = nextW
      return
    }
    if (activeResizer === 'topic') {
      const offsetLeft = 44 + (isFileTreeOpen ? fileTreeWidth : 0)
      const nextW = Math.min(380, Math.max(170, e.clientX - offsetLeft))
      topicSidebarWidth = nextW
      return
    }

    if (draggedNodeId && canvasContainer) {
      const node = simNodes.find((n) => n.id === draggedNodeId)
      if (node) {
        const rect = canvasContainer.getBoundingClientRect()
        const mouseX = e.clientX - rect.left
        const mouseY = e.clientY - rect.top
        node.fx = (mouseX - panX) / scale
        node.fy = (mouseY - panY) / scale
        simNodes = [...simNodes]
      }
      return
    }

    if (isPanning) {
      panX = e.clientX - panStart.x
      panY = e.clientY - panStart.y
    }
  }

  function handleGlobalMouseUp() {
    if (activeResizer) {
      activeResizer = null
    }
    if (draggedNodeId) {
      const node = simNodes.find((n) => n.id === draggedNodeId)
      if (node) {
        node.fx = null
        node.fy = null
      }
      if (simulation) {
        simulation.alphaTarget(0)
      }
      draggedNodeId = null
    }
    isPanning = false
  }

  // Membuka antarmuka Chat AI pembuatan bidang saat user mengirim prompt dari Floating Bar
  async function handleCreateFieldSubmit(e) {
    e?.preventDefault()
    const clean = fieldPromptText.trim()
    if (!clean || isCreatingField) return

    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
    fieldPromptText = ''
    chatReturnPane = 'graph'
    activeMainPane = 'ai-chat'
    await tick()
    aiChatRef?.startNewFieldThread?.(clean)
  }

  // Membuka Chat AI kontekstual dari halaman Topik (tersambung dengan thread pembentukan topik)
  async function handleOpenTopicAiChat(fieldName) {
    const nodesInField = rawNodes.filter((n) => n.field === fieldName)
    chatReturnPane = 'topic'
    activeMainPane = 'ai-chat'
    await tick()
    aiChatRef?.openLinkedTopicThread?.(fieldName, nodesInField)
  }

  // Sinkronisasi Graph View & File Tree ketika AI membuat bidang/catatan melalui function calling atau konfirmasi
  function handleAiWorkspaceDataUpdated({ workspaceData, linkedTopic, notifyTitle, notifySubtitle } = {}) {
    if (workspaceData) {
      fileTree = workspaceData.fileTree || fileTree
      fields = workspaceData.fields || fields
      rawNodes = workspaceData.nodes || rawNodes
      rawLinks = workspaceData.links || rawLinks
      initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
    }
    if (linkedTopic) {
      selectedFieldName = linkedTopic
    }
    if (notifyTitle) {
      onNotify(notifyTitle, notifySubtitle || '')
    }
  }

  // Membuat node catatan baru dari halaman Topik
  async function handleCreateTopicNote(payload) {
    if (!workspace?.path || !payload?.title || isCreatingNote) return
    isCreatingNote = true
    try {
      const res = await window.api?.workspace?.createNote({
        workspacePath: workspace.path,
        title: payload.title,
        field: payload.field || selectedFieldName,
        summary: payload.summary || ''
      })
      if (res) {
        fileTree = res.fileTree || fileTree
        fields = res.fields || fields
        rawNodes = res.nodes || rawNodes
        rawLinks = res.links || rawLinks
        initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
        onNotify(`Catatan "${payload.title}" ditambahkan`, `Disimpan di topik ${payload.field}`)
      }
    } catch (err) {
      onNotify('Gagal membuat catatan', err?.message || 'Terjadi kesalahan saat menyimpan catatan.')
    } finally {
      isCreatingNote = false
    }
  }

  let resizeObserver = null
  let unsubAcpAgents = null

  onMount(() => {
    if (canvasContainer) {
      const rect = canvasContainer.getBoundingClientRect()
      canvasWidth = rect.width || 960
      canvasHeight = rect.height || 640
      resetCameraView()

      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect.width
          const h = entry.contentRect.height
          if (w > 0 && h > 0) {
            const dx = (w - canvasWidth) / 2
            const dy = (h - canvasHeight) / 2
            canvasWidth = w
            canvasHeight = h
            panX += dx
            panY += dy
          }
        }
      })
      resizeObserver.observe(canvasContainer)
    }

    loadWorkspaceGraph()
    refreshAvailableModels()
    unsubAcpAgents = window.api?.acp?.onAgentsUpdated?.(() => {
      refreshAvailableModels()
    })
  })

  onDestroy(() => {
    if (simulation) {
      simulation.stop()
    }
    if (resizeObserver) {
      resizeObserver.disconnect()
    }
    unsubAcpAgents?.()
  })

  $effect(() => {
    if (workspace?.path) {
      loadWorkspaceGraph()
    }
  })

  $effect(() => {
    if (appSettings?.ai) {
      const candidateModel = appSettings.ai.defaultModel
      if (candidateModel && !String(candidateModel).startsWith('acp:')) {
        selectedModel = candidateModel
      } else if (String(selectedModel || '').startsWith('acp:')) {
        selectedModel = 'Gemini 3.8 Flash'
      }
      selectedThinking = appSettings.ai.defaultThinkingLevel || selectedThinking
      selectedExternalAgentId = appSettings.ai.acp?.activeAgentId || null
      refreshAvailableModels()
    }
  })

  $effect(() => {
    if (appSettings?.general?.defaultWorkspaceView === 'graph-with-tree') {
      isFileTreeOpen = true
    }
  })
</script>

<svelte:window onmousemove={handleGlobalMouseMove} onmouseup={handleGlobalMouseUp} />

<div class="flex-1 w-full h-full flex overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] relative">
  <!-- 1. Left Activity Rail (44px) -->
  <aside
    aria-label="Navigasi Workspace"
    class="w-11 shrink-0 h-full bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col items-center justify-between py-2.5 z-30 select-none"
  >
    <div class="flex flex-col items-center gap-1.5 w-full">
      {#each ACTIVITY_ITEMS as item (item.id)}
        {@const IconComponent = item.icon}
        {@const isActive =
          (item.id === 'file-tree' && isFileTreeOpen) ||
          (item.id === 'topic-menu' && isTopicSidebarOpen)}
        <div class="relative w-full flex justify-center">
          {#if isActive}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}

          <button
            type="button"
            onclick={() => handleActivityRailClick(item.id)}
            onmouseenter={() => (hoveredRailId = item.id)}
            onmouseleave={() => {
              if (hoveredRailId === item.id) hoveredRailId = null
            }}
            aria-label={item.label}
            class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isActive
              ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <IconComponent class="w-4 h-4 stroke-[1.85]" />
          </button>

          <!-- Floating Hover Tooltip -->
          {#if hoveredRailId === item.id}
            <div
              role="tooltip"
              class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              {item.label}
            </div>
          {/if}
        </div>
      {/each}
    </div>

    <div class="flex flex-col items-center gap-1.5 w-full">
      <button
        type="button"
        onclick={() => {
          activeMainPane = 'graph'
          resetCameraView()
        }}
        title="Pusatkan tampilan Graph View"
        aria-label="Pusatkan tampilan Graph View"
        class="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Maximize2 class="w-3.5 h-3.5" />
      </button>
      <div class="relative w-full flex justify-center">
        <button
          type="button"
          onclick={() => onOpenSettings('general')}
          onmouseenter={() => (hoveredRailId = 'settings')}
          onmouseleave={() => {
            if (hoveredRailId === 'settings') hoveredRailId = null
          }}
          aria-label="Setelan"
          class="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none"
        >
          <Settings class="w-4 h-4 stroke-[1.85]" />
        </button>
        {#if hoveredRailId === 'settings'}
          <div
            role="tooltip"
            class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
          >
            Setelan (Ctrl+,)
          </div>
        {/if}
      </div>
    </div>
  </aside>

  <!-- 2. Collapsible & Resizable File Tree Sidebar (.app disembunyikan) -->
  {#if isFileTreeOpen}
    <section
      aria-label="Pohon File Workspace"
      style="width: {fileTreeWidth}px"
      class="shrink-0 h-full bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col select-none z-20"
    >
      <div class="h-9 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <span class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
          Pohon Folder
        </span>
        <div class="flex items-center gap-1">
          <button
            type="button"
            onclick={loadWorkspaceGraph}
            title="Muat ulang pohon folder"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <RefreshCw class="w-3 h-3" />
          </button>
          <button
            type="button"
            onclick={() => (isFileTreeOpen = false)}
            title="Tutup Pohon Folder"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      </div>

      <div class="flex-1 overflow-y-auto py-2 px-1.5 space-y-0.5">
        {#if isLoading}
          <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Memuat struktur folder...
          </div>
        {:else if fileTree.length === 0}
          <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Workspace masih kosong.
          </div>
        {:else}
          {#each fileTree as item (item.relativePath)}
            <FileTreeItem
              {item}
              selectedPath={null}
            />
          {/each}
        {/if}
      </div>
    </section>

    <!-- Resize Sash File Tree -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      role="separator"
      aria-orientation="vertical"
      onmousedown={() => (activeResizer = 'filetree')}
      class="w-1 h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20"
    ></div>
  {/if}

  <!-- 3. Collapsible & Resizable Topik / Menu Bidang Sidebar -->
  {#if isTopicSidebarOpen}
    <section
      aria-label="Daftar Topik dan Bidang"
      style="width: {topicSidebarWidth}px"
      class="shrink-0 h-full bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col select-none z-20"
    >
      <div class="h-9 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <span class="text-xs font-sans font-medium text-[var(--text-primary)]">
          Topik
        </span>
        <span class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
          {fields.length}
        </span>
      </div>

      <div class="flex-1 overflow-y-auto divide-y divide-[var(--border-color)]/50">
        {#if fields.length === 0}
          <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Belum ada topik bidang. Gunakan bar di bawah untuk membuat bidang baru.
          </div>
        {:else}
          {#each fields as field (field.name)}
            {@const isSelectedField = selectedFieldName === field.name}
            <button
              type="button"
              onclick={() => openTopicPage(field.name)}
              class="group relative w-full text-left px-3.5 py-3 transition-colors focus:outline-none {isSelectedField
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                : 'hover:bg-[var(--bg-surface)]/60 text-[var(--text-primary)]'}"
            >
              {#if isSelectedField}
                <span
                  class="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--accent-blue)]"
                  aria-hidden="true"
                ></span>
              {/if}
              <div class="flex items-center justify-between gap-2">
                <span
                  class="text-xs font-sans font-medium leading-snug {isSelectedField
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-primary)] group-hover:text-[var(--accent-blue)]'} transition-colors"
                >
                  {field.name}
                </span>
              </div>
              <div class="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <span>{field.nodeCount} node catatan</span>
              </div>
            </button>
          {/each}
        {/if}
      </div>
    </section>

    <!-- Resize Sash Topik Sidebar -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      role="separator"
      aria-orientation="vertical"
      onmousedown={() => (activeResizer = 'topic')}
      class="w-1 h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20"
    ></div>
  {/if}

  <!-- 4. Area Utama: Halaman Khusus Topik ATAU Chat AI ATAU Kanvas Graph View -->
  {#if activeMainPane === 'topic' && selectedFieldName}
    <TopicDashboardView
      fieldName={selectedFieldName}
      fieldNodes={selectedFieldNodes}
      isSubmittingNote={isCreatingNote}
      onBackToGraph={() => (activeMainPane = 'graph')}
      onOpenAiChat={handleOpenTopicAiChat}
      onOpenRoadmap={(topicName) =>
        onNotify(`Roadmap "${topicName}"`, 'Tampilan peta kurikulum interaktif siap dikembangkan pada tahap berikutnya.')}
      onOpenPractice={(topicName) =>
        onNotify(`Latihan "${topicName}"`, 'Katalog soal latihan topik siap dikembangkan pada tahap berikutnya.')}
      onAddSource={(topicName) =>
        onNotify(`Tambahkan Sumber untuk "${topicName}"`, 'Impor referensi eksternal siap dikembangkan pada tahap berikutnya.')}
      onFocusNodeInGraph={focusNodeInGraph}
      onCreateNote={handleCreateTopicNote}
    />
  {/if}

  {#if activeMainPane === 'ai-chat'}
    <AiFieldCreationChat
      bind:this={aiChatRef}
      workspacePath={workspace?.path || ''}
      backLabel={chatReturnPane === 'topic' ? 'Kembali ke Topik' : 'Kembali ke Graf'}
      bind:selectedModel
      bind:selectedThinking
      bind:selectedExternalAgentId
      aiModels={availableModels}
      {acpAgents}
      thinkingLevels={THINKING_LEVELS}
      onRefreshModels={refreshAvailableModels}
      onBackToGraph={() => (activeMainPane = chatReturnPane)}
      onOpenAiSettings={() => onOpenSettings('ai')}
      onWorkspaceDataUpdated={handleAiWorkspaceDataUpdated}
      onOpenTopicPage={(topicName) => openTopicPage(topicName)}
    />
  {/if}

  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={canvasContainer}
    onwheel={handleCanvasWheel}
    onmousedown={handleCanvasMouseDown}
    role="application"
    aria-label="Graph View Workspace"
    class="flex-1 h-full relative overflow-hidden bg-[var(--bg-primary)] {activeMainPane !== 'graph'
      ? 'hidden'
      : ''} {isPanning ? 'cursor-grabbing' : 'cursor-grab'}"
  >
    <!-- Subtle Dot Grid Pattern khas Obsidian / Miro -->
    <svg class="w-full h-full block pointer-events-auto">
      <defs>
        <pattern
          id="workspace-dot-grid"
          width="28"
          height="28"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="1" fill="var(--border-color)" opacity="0.45" />
        </pattern>

        <!-- Filter Gaussian Blur lembut untuk Aura Klaster Field -->
        <filter id="field-aura-blur" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="38" />
        </filter>

        {#each fieldClusters as cluster (cluster.name)}
          <radialGradient id="aura-grad-{cluster.name.replace(/[^a-zA-Z0-9]/g, '-')}">
            <stop offset="0%" stop-color={cluster.color.hex} stop-opacity="0.30" />
            <stop offset="55%" stop-color={cluster.color.hex} stop-opacity="0.16" />
            <stop offset="100%" stop-color={cluster.color.hex} stop-opacity="0" />
          </radialGradient>
        {/each}
      </defs>

      <!-- Latar belakang dot grid -->
      <rect width="100%" height="100%" fill="url(#workspace-dot-grid)" />

      <!-- Transform Group untuk Zoom & Pan -->
      <g transform="translate({panX}, {panY}) scale({scale})">
        <!-- Layer 1: Klaster Aura Field -->
        {#each fieldClusters as cluster (cluster.name)}
          {@const gradId = `aura-grad-${cluster.name.replace(/[^a-zA-Z0-9]/g, '-')}`}
          {@const isSelectedCluster = selectedFieldName === cluster.name}
          <g class="transition-opacity duration-300">
            <ellipse
              cx={cluster.cx}
              cy={cluster.cy}
              rx={cluster.rx}
              ry={cluster.ry}
              transform="rotate({cluster.angleDeg} {cluster.cx} {cluster.cy})"
              fill="url(#{gradId})"
              filter="url(#field-aura-blur)"
              opacity={isSelectedCluster ? 1 : 0.88}
            />
          </g>
        {/each}

        <!-- Layer 2: Garis Koneksi Antar-Node (Edges) -->
        {#each simLinks as link (link.id)}
          {@const sx = typeof link.source === 'object' ? link.source.x : 0}
          {@const sy = typeof link.source === 'object' ? link.source.y : 0}
          {@const tx = typeof link.target === 'object' ? link.target.x : 0}
          {@const ty = typeof link.target === 'object' ? link.target.y : 0}
          {@const isIncident = hoverContext.active && hoverContext.incidentLinks.has(link.id)}
          {@const isDimmed = hoverContext.active && !isIncident}
          <line
            x1={sx}
            y1={sy}
            x2={tx}
            y2={ty}
            stroke={isIncident ? 'var(--accent-blue)' : 'var(--text-secondary)'}
            stroke-width={isIncident ? 2.4 : 1.75}
            stroke-opacity={isIncident ? 0.95 : isDimmed ? 0.2 : 0.65}
            class="transition-all duration-150"
          />
        {/each}

        <!-- Layer 3: Node Catatan (Nodes, tanpa outline) -->
        {#each simNodes as node (node.id)}
          {@const isHovered = hoveredNodeId === node.id}
          {@const isNeighbor = hoverContext.active && hoverContext.neighborNodes.has(node.id)}
          {@const isDimmed = hoverContext.active && !isNeighbor}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g
            transform="translate({node.x || 0}, {node.y || 0})"
            onmousedown={(e) => handleNodeMouseDown(e, node)}
            onmouseenter={() => (hoveredNodeId = node.id)}
            onmouseleave={() => {
              if (hoveredNodeId === node.id) hoveredNodeId = null
            }}
            class="cursor-pointer transition-opacity duration-150"
            style="opacity: {isDimmed ? 0.25 : 1}"
          >
            <!-- Halo luar saat node di-hover -->
            {#if isHovered}
              <circle
                r={17}
                fill="var(--accent-blue)"
                fill-opacity="0.2"
              />
            {/if}

            <!-- Lingkaran utama node tanpa outline -->
            <circle
              r={isHovered ? 12 : 10.5}
              fill={isHovered ? 'var(--accent-blue)' : 'var(--text-secondary)'}
              class="transition-all duration-150"
            />
          </g>
        {/each}

        <!-- Layer 4: Label Nama Field di Depan Node -->
        {#each fieldClusters as cluster (cluster.name)}
          <g class="select-none pointer-events-none">
            <text
              x={cluster.cx + 22}
              y={cluster.cy + 14}
              text-anchor="middle"
              fill={cluster.color.hex}
              class="font-mono text-[13px] font-medium tracking-tight opacity-90"
            >
              {#if cluster.line2}
                <tspan x={cluster.cx + 22} dy="-0.4em">{cluster.line1}</tspan>
                <tspan x={cluster.cx + 22} dy="1.3em">{cluster.line2}</tspan>
              {:else}
                <tspan x={cluster.cx + 22} dy="0">{cluster.line1}</tspan>
              {/if}
            </text>
          </g>
        {/each}
      </g>
    </svg>

    {#if !isLoading && simNodes.length === 0 && fields.length === 0}
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-16 text-center px-6">
        <p class="text-sm font-sans font-medium text-[var(--text-secondary)]">
          Workspace masih kosong
        </p>
        <p class="mt-1 text-xs font-sans text-[var(--text-muted)]">
          Mulai dengan membuat Bidang yang ingin dipelajari di bawah.
        </p>
      </div>
    {/if}

    <!-- 5. Floating Node Hover Popover Card -->
    {#if hoveredNode && hoveredPopoverScreenPos}
      {@const masteryMeta = getMasteryStyle(hoveredNode.mastery)}
      <div
        style="left: {hoveredPopoverScreenPos.left}px; top: {hoveredPopoverScreenPos.top}px"
        class="pointer-events-none absolute z-30 min-w-[220px] max-w-[290px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md px-4 py-3.5 shadow-2xl transition-all duration-100"
      >
        <div class="text-sm font-sans font-bold text-[var(--text-primary)] leading-snug">
          {hoveredNode.title}
        </div>
        {#if hoveredNode.field}
          <div class="text-[11px] font-sans text-[var(--accent-blue)] mt-0.5 truncate">
            {hoveredNode.field}
          </div>
        {/if}
        <div class="mt-2.5 flex items-center gap-1.5 text-xs font-mono">
          <span class="text-[var(--text-secondary)]">Penguasaan Materi:</span>
          <span class="font-semibold {masteryMeta.textClass}">
            {masteryMeta.label}
          </span>
        </div>
      </div>
    {/if}

    <!-- 6. Top-Right Canvas Controls -->
    <div
      onmousedown={(e) => e.stopPropagation()}
      role="toolbar"
      tabindex="-1"
      aria-label="Kontrol Kanvas Graf"
      class="absolute top-3.5 right-4 z-20 flex items-center gap-2"
    >
      {#if selectedFieldName}
        <button
          type="button"
          onclick={() => {
            selectedFieldName = null
            resetCameraView()
          }}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/40 text-xs font-sans font-medium text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/25 transition-colors"
        >
          <span>Bidang: {selectedFieldName}</span>
          <X class="w-3 h-3" />
        </button>
      {/if}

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
        <span class="px-1.5 text-[11px] font-mono text-[var(--text-secondary)] min-w-[44px] text-center">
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
          onclick={resetCameraView}
          title="Reset Posisi Kanvas"
          aria-label="Reset Posisi Kanvas"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Maximize2 class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- 7. Floating AI Field Creation Bar di Bagian Bawah Tengah -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onmousedown={(e) => e.stopPropagation()}
      class="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 w-full max-w-[650px] px-4"
    >
      <form onsubmit={handleCreateFieldSubmit} class="flex flex-col">
        <!-- Kotak Input Utama "Buat Bidang yang ingin dipelajari" (Tinggi konsisten h-11 baik saat kosong maupun ada teks) -->
        <div
          class="h-11 flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md px-4 shadow-2xl focus-within:border-[var(--accent-blue)] transition-colors"
        >
          <Sparkles class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
          <input
            type="text"
            bind:value={fieldPromptText}
            disabled={isCreatingField}
            placeholder="Buat Bidang yang ingin dipelajari"
            class="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          {#if fieldPromptText.trim()}
            <button
              type="submit"
              disabled={isCreatingField}
              class="inline-flex items-center gap-1 px-2.5 h-7 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
            >
              <span>{isCreatingField ? 'Membuat...' : 'Buat Bidang'}</span>
              <ArrowUpRight class="w-3.5 h-3.5" />
            </button>
          {/if}
        </div>

        <!-- Baris Bawah: Kiri = Indikator Agen Eksternal, Kanan = Pilihan Model AI & Level Thinking -->
        <div class="flex items-center justify-between gap-4 mt-1.5 px-1.5 text-xs font-mono text-[var(--text-secondary)]">
          <!-- Selector & Indikator Agen Eksternal (Kiri Bawah) -->
          <div class="relative min-w-0">
            <button
              type="button"
              onclick={() => {
                const nextOpen = !isExternalAgentDropdownOpen
                isExternalAgentDropdownOpen = nextOpen
                isModelDropdownOpen = false
                isThinkingDropdownOpen = false
                if (nextOpen) refreshAvailableModels()
              }}
              class="inline-flex items-center gap-1.5 max-w-[280px] transition-colors focus:outline-none {activeExternalAgent
                ? 'text-[var(--accent-purple)] hover:opacity-85'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
              title={activeExternalAgent
                ? `Menggunakan agen eksternal: ${activeExternalAgent.name}`
                : 'Menggunakan agen bawaan aplikasi'}
            >
              <Plug class="w-3 h-3 shrink-0" />
              <span class="truncate">
                {activeExternalAgent ? `${activeExternalAgent.name} (External Agent)` : 'Agen Bawaan'}
              </span>
              <ChevronDown class="w-3 h-3 opacity-70 shrink-0" />
            </button>

            {#if isExternalAgentDropdownOpen}
              <div
                class="absolute left-0 bottom-full mb-2 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
              >
                <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Agen Eksekutor
                </div>
                <button
                  type="button"
                  onclick={() => selectExternalAgent(null)}
                  class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {!selectedExternalAgentId
                    ? 'text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-primary)]'}"
                >
                  <span class="truncate pr-2">Agen Bawaan (Internal)</span>
                  {#if !selectedExternalAgentId}
                    <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                  {/if}
                </button>
                {#if acpAgents.length > 0}
                  <div class="my-1 border-t border-[var(--border-color)]/60"></div>
                  <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Agen Eksternal (ACP)
                  </div>
                  {#each acpAgents as agent (agent.id)}
                    <button
                      type="button"
                      onclick={() => selectExternalAgent(agent.id)}
                      class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedExternalAgentId ===
                      agent.id
                        ? 'text-[var(--accent-purple)] font-medium'
                        : 'text-[var(--text-primary)]'}"
                    >
                      <span class="truncate pr-2" title={agent.name}>{agent.name} (External Agent)</span>
                      {#if selectedExternalAgentId === agent.id}
                        <Check class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
                      {/if}
                    </button>
                  {/each}
                {/if}
                <div class="my-1 border-t border-[var(--border-color)]/60"></div>
                <button
                  type="button"
                  onclick={() => {
                    isExternalAgentDropdownOpen = false
                    onOpenSettings('ai')
                  }}
                  class="w-full px-3 py-1.5 text-left text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-1.5"
                >
                  <Settings class="w-3 h-3 shrink-0" />
                  <span>Kelola Agen Eksternal...</span>
                </button>
              </div>
            {/if}
          </div>

          <!-- Kanan: Pilihan Model AI & Level Thinking -->
          <div class="flex items-center gap-4 shrink-0">
          <!-- Selector Model AI -->
          <div class="relative">
            <button
              type="button"
              onclick={() => {
                const nextOpen = !isModelDropdownOpen
                isModelDropdownOpen = nextOpen
                isThinkingDropdownOpen = false
                isExternalAgentDropdownOpen = false
                if (nextOpen) refreshAvailableModels()
              }}
              class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors focus:outline-none"
            >
              <span>{getModelTriggerLabel(selectedModel)}</span>
              <ChevronDown class="w-3 h-3 opacity-70" />
            </button>

            {#if isModelDropdownOpen}
              <div
                class="absolute right-0 bottom-full mb-2 w-56 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
              >
                <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Pilih Model AI
                </div>
                {#each availableModels as modelName (modelName)}
                  <button
                    type="button"
                    onclick={() => {
                      selectedModel = modelName
                      isModelDropdownOpen = false
                    }}
                    class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedModel ===
                    modelName
                      ? 'text-[var(--accent-blue)] font-medium'
                      : 'text-[var(--text-primary)]'}"
                  >
                    <span class="truncate pr-2" title={modelName}>{modelName}</span>
                    {#if selectedModel === modelName}
                      <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                    {/if}
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <!-- Selector Level Thinking -->
          <div class="relative">
            <button
              type="button"
              onclick={() => {
                isThinkingDropdownOpen = !isThinkingDropdownOpen
                isModelDropdownOpen = false
                isExternalAgentDropdownOpen = false
              }}
              class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors focus:outline-none"
            >
              <span>{selectedThinking}</span>
              <ChevronDown class="w-3 h-3 opacity-70" />
            </button>

            {#if isThinkingDropdownOpen}
              <div
                class="absolute right-0 bottom-full mb-2 w-36 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
              >
                <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Thinking Level
                </div>
                {#each THINKING_LEVELS as lvl (lvl)}
                  <button
                    type="button"
                    onclick={() => {
                      selectedThinking = lvl
                      isThinkingDropdownOpen = false
                    }}
                    class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedThinking ===
                    lvl
                      ? 'text-[var(--accent-blue)] font-medium'
                      : 'text-[var(--text-primary)]'}"
                  >
                    <span>{lvl}</span>
                    {#if selectedThinking === lvl}
                      <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                    {/if}
                  </button>
                {/each}
              </div>
            {/if}
          </div>
          </div>
        </div>
      </form>
    </div>
  </div>
</div>

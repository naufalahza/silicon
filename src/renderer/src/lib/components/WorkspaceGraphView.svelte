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
    LayoutGrid,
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
    Plug,
    FileText,
    Plus,
    Share2
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'
  import AiFieldCreationChat from './AiFieldCreationChat.svelte'
  import FieldRoadmapView from './FieldRoadmapView.svelte'
  import CreateNoteModal from './CreateNoteModal.svelte'
  import NoteWysiwygEditor from './NoteWysiwygEditor.svelte'
  import PracticeHubView from './practice/PracticeHubView.svelte'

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

  // Activity Rail & Sidebar states
  let isFileTreeOpen = $state(false)
  let fileTreeWidth = $state(230)
  let isAiChatOpen = $state(false)
  let isAiChatExpanded = $state(false)
  let aiChatSidebarWidth = $state(390)
  let activeResizer = $state(null) // 'filetree' | 'aichat' | null
  let hoveredRailId = $state(null)

  // Data Workspace
  let isLoading = $state(true)
  let fileTree = $state([])
  let fields = $state([])
  let rawNodes = $state([])
  let rawLinks = $state([])
  let roadmaps = $state({})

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
  let activeRoadmapField = $state(null)

  // Mode tampilan tengah: 'graph' | 'field-menu' | 'note' | 'practice'
  let activeMainPane = $state('graph')
  let aiChatRef = $state(null)
  let noteEditorRef = $state(null)
  let practiceHubRef = $state(null)

  // Multi-tab Catatan & Modal Tambah Catatan
  let openNoteTabs = $state([])
  let activeNotePath = $state(null)
  let activeNoteTab = $derived(openNoteTabs.find((t) => t.path === activeNotePath) || null)
  let isCreateNoteModalOpen = $state(false)
  let createNoteDefaultField = $state(null)
  let nodeDragOrigin = { x: 0, y: 0, moved: false }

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
      icon: LayoutGrid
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

    const standaloneOffsets = [
      { x: -120, y: -70 },
      { x: -200, y: 80 },
      { x: -240, y: -20 },
      { x: -150, y: 155 }
    ]
    const clusterRingOffsets = [
      { x: 110, y: -20 },
      { x: -50, y: -110 },
      { x: 190, y: -155 },
      { x: -125, y: 30 },
      { x: -235, y: 145 }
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
        roadmaps = data.roadmaps || {}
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

  function openFieldRoadmapPage(fieldName = null) {
    selectedFieldName = fieldName
    activeRoadmapField = fieldName
    activeMainPane = 'field-menu'
    isAiChatExpanded = false
  }

  function syncWorkspaceDataSnapshot(data) {
    if (!data) return
    if (data.fileTree) fileTree = data.fileTree
    if (data.fields) fields = data.fields
    if (data.nodes) rawNodes = data.nodes
    if (data.links) rawLinks = data.links
    if (data.roadmaps) roadmaps = data.roadmaps
    initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
  }

  function openCreateNoteModal(defaultField = null) {
    createNoteDefaultField = defaultField ?? activeRoadmapField ?? selectedFieldName ?? null
    isCreateNoteModalOpen = true
  }

  function openNoteTabFromPayload(noteObj) {
    if (!noteObj?.path) return
    const existingIdx = openNoteTabs.findIndex((t) => t.path === noteObj.path)
    const fallbackTitle = (noteObj.fileName || 'Catatan').replace(/.md$/i, '')
    if (existingIdx !== -1) {
      const existing = openNoteTabs[existingIdx]
      if (!existing.isDirty && typeof noteObj.content === 'string') {
        const nextTabs = [...openNoteTabs]
        nextTabs[existingIdx] = {
          ...existing,
          fileName: noteObj.fileName || existing.fileName,
          relativePath: noteObj.relativePath || existing.relativePath,
          title: noteObj.title || existing.title || fallbackTitle,
          content: noteObj.content
        }
        openNoteTabs = nextTabs
      }
    } else {
      openNoteTabs = [
        ...openNoteTabs,
        {
          path: noteObj.path,
          relativePath: noteObj.relativePath || noteObj.fileName || '',
          fileName: noteObj.fileName || 'Catatan.md',
          title: noteObj.title || fallbackTitle,
          content: noteObj.content || '',
          isDirty: false
        }
      ]
    }
    activeNotePath = noteObj.path
    activeMainPane = 'note'
    isAiChatExpanded = false
  }

  async function openNoteByFilePath(filePath) {
    if (!filePath || !workspace?.path) return
    await noteEditorRef?.flushSave?.()
    const existing = openNoteTabs.find((t) => t.path === filePath)
    if (existing) {
      activeNotePath = existing.path
      activeMainPane = 'note'
      isAiChatExpanded = false
      return
    }
    try {
      const readRes = await window.api?.workspace?.readNote({
        workspacePath: workspace.path,
        filePath
      })
      if (readRes?.path) {
        openNoteTabFromPayload(readRes)
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'File catatan tidak dapat dibaca.')
    }
  }

  async function openOrCreateNoteByTitle({ title, field = null, subtopic = null } = {}) {
    if (!workspace?.path || !title) return
    await noteEditorRef?.flushSave?.()
    try {
      const res = await window.api?.workspace?.openOrCreateNote({
        workspacePath: workspace.path,
        title,
        field: field || null,
        summary: subtopic
          ? `Catatan materi untuk subtopik **${subtopic}**${field ? ` pada bidang *${field}*` : ''}.`
          : ''
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.note) {
          openNoteTabFromPayload({ ...res.note, title })
        }
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'Tidak dapat membuka atau membuat catatan.')
    }
  }

  async function handleQuickCreateBlankNote() {
    if (!workspace?.path || isCreatingNote) return
    isCreatingNote = true
    try {
      await noteEditorRef?.flushSave?.()
      const res = await window.api?.workspace?.createNote({
        workspacePath: workspace.path,
        title: 'Catatan Baru',
        field: null,
        tags: [],
        mastery: 'BELUM DIUJI',
        body: '',
        syncTitleToFileName: true
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.note) {
          openNoteTabFromPayload(res.note)
        }
      }
    } catch (err) {
      onNotify('Gagal membuat catatan', err?.message || 'Terjadi kesalahan saat membuat catatan baru.')
    } finally {
      isCreatingNote = false
    }
  }

  async function handleCreateNoteFromModal({ title, field = null, tags = [], body = '' }) {
    if (!workspace?.path || !title || isCreatingNote) return
    isCreatingNote = true
    try {
      await noteEditorRef?.flushSave?.()
      const res = await window.api?.workspace?.createNote({
        workspacePath: workspace.path,
        title,
        field,
        tags,
        body
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        isCreateNoteModalOpen = false
        if (res.note) {
          openNoteTabFromPayload({ ...res.note, title })
        }
        onNotify(
          `Catatan "${title}" dibuat`,
          res.note?.relativePath || (field ? `Disimpan di bidang ${field}` : 'Disimpan di folder notes')
        )
      }
    } finally {
      isCreatingNote = false
    }
  }

  async function openPracticeFileFromTree(filePath) {
    await noteEditorRef?.flushSave?.()
    isAiChatExpanded = false
    activeMainPane = 'practice'
    await tick()
    practiceHubRef?.openPracticeFile?.(filePath)
  }

  async function openPracticeFromRoadmap({ mode = 'questions', field = '', subtopic = '' } = {}) {
    await noteEditorRef?.flushSave?.()
    isAiChatExpanded = false
    activeMainPane = 'practice'
    await tick()
    practiceHubRef?.openCreateWithPreset?.({ mode, field, subtopic })
  }

  function handlePracticeNotify(payloadOrTitle, maybeMsg) {
    if (typeof payloadOrTitle === 'object' && payloadOrTitle !== null) {
      const title = payloadOrTitle.title || (payloadOrTitle.type === 'error' ? 'Latihan' : 'Info Latihan')
      onNotify(title, payloadOrTitle.message || '')
    } else {
      onNotify(payloadOrTitle, maybeMsg)
    }
  }

  function handleFileTreeSelect(item) {
    if (!item || item.type !== 'file') return
    if (item.extension === '.md' || item.name?.toLowerCase().endsWith('.md')) {
      const rel = String(item.relativePath || '').replace(/\\/g, '/').toLowerCase()
      if (rel.startsWith('practice/')) {
        openPracticeFileFromTree(item.path)
        return
      }
      openNoteByFilePath(item.path)
    }
  }

  async function closeNoteTab(tabPath, e) {
    e?.stopPropagation()
    if (tabPath === activeNotePath) {
      await noteEditorRef?.flushSave?.()
    }
    const idx = openNoteTabs.findIndex((t) => t.path === tabPath)
    if (idx === -1) return
    const nextTabs = openNoteTabs.filter((t) => t.path !== tabPath)
    openNoteTabs = nextTabs

    if (activeNotePath === tabPath) {
      if (nextTabs.length > 0) {
        const nextIdx = Math.min(idx, nextTabs.length - 1)
        activeNotePath = nextTabs[nextIdx].path
        activeMainPane = 'note'
      } else {
        activeNotePath = null
        activeMainPane = 'graph'
      }
    }
  }

  function handleNoteSaved({ previousPath, note, workspaceData }) {
    if (note) {
      openNoteTabs = openNoteTabs.map((t) =>
        t.path === previousPath || t.path === note.path
          ? {
              ...t,
              path: note.path,
              relativePath: note.relativePath,
              fileName: note.fileName,
              title: note.title || t.title,
              content: note.content,
              isDirty: false
            }
          : t
      )
      if (activeNotePath === previousPath) {
        activeNotePath = note.path
      }
    }
    if (workspaceData) {
      syncWorkspaceDataSnapshot(workspaceData)
    }
  }

  function handleNoteDirtyChange(tabPath, dirty) {
    openNoteTabs = openNoteTabs.map((t) => (t.path === tabPath ? { ...t, isDirty: dirty } : t))
  }

  function handleNoteDeleted({ deletedPath, workspaceData }) {
    const idx = openNoteTabs.findIndex((t) => t.path === deletedPath)
    const nextTabs = openNoteTabs.filter((t) => t.path !== deletedPath)
    openNoteTabs = nextTabs
    if (activeNotePath === deletedPath) {
      if (nextTabs.length > 0) {
        activeNotePath = nextTabs[Math.min(Math.max(idx, 0), nextTabs.length - 1)].path
        activeMainPane = 'note'
      } else {
        activeNotePath = null
        activeMainPane = 'graph'
      }
    }
    if (workspaceData) {
      syncWorkspaceDataSnapshot(workspaceData)
    }
    onNotify('Catatan dihapus', 'File catatan telah dihapus dari workspace.')
  }

  function handleWorkspaceKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
      e.preventDefault()
      openCreateNoteModal()
    }
  }

  function handleActivityRailClick(actionId) {
    if (actionId === 'file-tree') {
      isFileTreeOpen = !isFileTreeOpen
    } else if (actionId === 'topic-menu') {
      isAiChatExpanded = false
      if (activeMainPane === 'field-menu') {
        if (activeRoadmapField) {
          activeRoadmapField = null
        } else {
          activeMainPane = 'graph'
        }
      } else {
        activeRoadmapField = null
        activeMainPane = 'field-menu'
      }
    } else if (actionId === 'new-note') {
      handleQuickCreateBlankNote()
    } else if (actionId === 'practice') {
      isAiChatExpanded = false
      if (activeMainPane === 'practice') {
        activeMainPane = 'graph'
      } else {
        noteEditorRef?.flushSave?.()
        activeMainPane = 'practice'
      }
    }
  }

  // Menekan ribbon kanan "Chat AI" selalu membuka/menutup panel Chat AI sebagai sidebar kanan
  function handleRightAiRailClick() {
    if (isAiChatOpen) {
      isAiChatOpen = false
      isAiChatExpanded = false
      return
    }
    isAiChatExpanded = false
    isAiChatOpen = true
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
    nodeDragOrigin = { x: e.clientX, y: e.clientY, moved: false }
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

    if (activeResizer === 'aichat') {
      const nextW = Math.min(680, Math.max(300, window.innerWidth - e.clientX - 44))
      aiChatSidebarWidth = nextW
      return
    }

    if (draggedNodeId && canvasContainer) {
      if (
        !nodeDragOrigin.moved &&
        Math.hypot(e.clientX - nodeDragOrigin.x, e.clientY - nodeDragOrigin.y) > 5
      ) {
        nodeDragOrigin.moved = true
      }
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
      const wasClick = !nodeDragOrigin.moved
      if (node) {
        node.fx = null
        node.fy = null
      }
      if (simulation) {
        simulation.alphaTarget(0)
      }
      draggedNodeId = null
      if (wasClick && node?.path) {
        openNoteByFilePath(node.path)
      }
    }
    isPanning = false
  }

  // Membuka sidebar Chat AI pembuatan bidang saat user mengirim prompt dari Floating Bar
  async function handleCreateFieldSubmit(e) {
    e?.preventDefault()
    const clean = fieldPromptText.trim()
    if (!clean || isCreatingField) return

    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
    fieldPromptText = ''
    isAiChatOpen = true
    isAiChatExpanded = false
    await tick()
    aiChatRef?.startNewFieldThread?.(clean)
  }

  // Memulai pembuatan bidang baru dari Kartu "+" di halaman Menu Bidang
  async function handleCreateNewFieldFromRoadmapMenu(promptName) {
    const clean = String(promptName || '').trim()
    if (!clean) return
    isAiChatOpen = true
    isAiChatExpanded = false
    await tick()
    aiChatRef?.startNewFieldThread?.(clean)
  }

  // Sinkronisasi Graph View, File Tree, & Roadmaps ketika AI membuat bidang/catatan
  function handleAiWorkspaceDataUpdated({ workspaceData, linkedTopic, notifyTitle, notifySubtitle } = {}) {
    if (workspaceData) {
      fileTree = workspaceData.fileTree || fileTree
      fields = workspaceData.fields || fields
      rawNodes = workspaceData.nodes || rawNodes
      rawLinks = workspaceData.links || rawLinks
      if (workspaceData.roadmaps) {
        roadmaps = workspaceData.roadmaps
      }
      initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
    }
    if (linkedTopic) {
      selectedFieldName = linkedTopic
    }
    if (notifyTitle) {
      onNotify(notifyTitle, notifySubtitle || '')
    }
  }

  // Membuat node catatan baru dari halaman Roadmap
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
        if (res.roadmaps) {
          roadmaps = res.roadmaps
        }
        initOrUpdateForceSimulation(rawNodes, rawLinks, fields)
        if (payload.openAfterCreate && res.note) {
          openNoteTabFromPayload({ ...res.note, title: payload.title })
        }
        onNotify(`Catatan "${payload.title}" ditambahkan`, `Disimpan di bidang ${payload.field}`)
      }
    } catch (err) {
      onNotify('Gagal membuat catatan', err?.message || 'Terjadi kesalahan saat menyimpan catatan.')
    } finally {
      isCreatingNote = false
    }
  }

  function handleRoadmapUpdated(fieldName, updatedRoadmap) {
    if (!fieldName || !updatedRoadmap) return
    roadmaps = {
      ...roadmaps,
      [fieldName]: updatedRoadmap
    }
  }

  function sanitizeFolderName(rawName) {
    return String(rawName || '')
      .replace(/[<>:"/\\|?*]/g, '-')
      .trim()
  }

  function isNoteInsideDeletedField(tab, fieldName) {
    const rel = String(tab?.relativePath || '').replace(/\\/g, '/').toLowerCase()
    const clean = String(fieldName || '').trim().toLowerCase()
    const sanitized = sanitizeFolderName(fieldName).toLowerCase()
    if (clean && rel.startsWith(`notes/${clean}/`)) return true
    if (sanitized && rel.startsWith(`notes/${sanitized}/`)) return true
    return false
  }

  async function handleDeleteField(fieldName) {
    const cleanField = String(fieldName || '').trim()
    if (!workspace?.path || !cleanField) return

    const res = await window.api?.workspace?.deleteField({
      workspacePath: workspace.path,
      fieldName: cleanField
    })

    const lowerField = cleanField.toLowerCase()
    const removedDirs = (res?.removedNoteDirs || []).map((d) =>
      String(d).replace(/\\/g, '/').toLowerCase()
    )

    const shouldCloseTab = (tab) => {
      if (isNoteInsideDeletedField(tab, cleanField)) return true
      const tabPath = String(tab?.path || '').replace(/\\/g, '/').toLowerCase()
      return removedDirs.some((dir) => tabPath.startsWith(`${dir}/`))
    }

    const remainingTabs = openNoteTabs.filter((tab) => !shouldCloseTab(tab))
    if (remainingTabs.length !== openNoteTabs.length) {
      const activeWasRemoved = activeNotePath && !remainingTabs.some((t) => t.path === activeNotePath)
      openNoteTabs = remainingTabs
      if (activeWasRemoved) {
        if (remainingTabs.length > 0) {
          activeNotePath = remainingTabs[0].path
        } else {
          activeNotePath = null
          if (activeMainPane === 'note') {
            activeMainPane = 'graph'
          }
        }
      }
    }

    if (selectedFieldName && selectedFieldName.trim().toLowerCase() === lowerField) {
      selectedFieldName = null
    }
    if (activeRoadmapField && activeRoadmapField.trim().toLowerCase() === lowerField) {
      activeRoadmapField = null
    }

    if (res) {
      syncWorkspaceDataSnapshot(res)
    }

    aiChatRef?.handleFieldDeleted?.(cleanField)

    onNotify(
      `Bidang "${cleanField}" dihapus`,
      'Bidang beserta catatan, sumber belajar, dan roadmap telah dihapus.'
    )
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
      openNoteTabs = []
      activeNotePath = null
      activeMainPane = 'graph'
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

<svelte:window onmousemove={handleGlobalMouseMove} onmouseup={handleGlobalMouseUp} onkeydown={handleWorkspaceKeydown} />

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
          (item.id === 'topic-menu' && activeMainPane === 'field-menu' && !(isAiChatOpen && isAiChatExpanded)) ||
          (item.id === 'practice' && activeMainPane === 'practice' && !(isAiChatOpen && isAiChatExpanded))}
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
          isAiChatExpanded = false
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

  <!-- 2. Collapsible & Resizable File Tree Sidebar -->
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
            onclick={() => openCreateNoteModal()}
            title="Tambah Catatan Baru (Ctrl+N)"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Plus class="w-3.5 h-3.5" />
          </button>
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
              selectedPath={activeMainPane === 'note' ? activeNoteTab?.relativePath || null : null}
              onSelectFile={handleFileTreeSelect}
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

  <!-- 3. Area Utama Tengah: Workspace Tab Bar + Editor Catatan / Menu Bidang / Graph View -->
  <div
    class="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--bg-primary)] {isAiChatOpen &&
    isAiChatExpanded
      ? 'hidden'
      : ''}"
  >
    {#if openNoteTabs.length > 0}
      <div
        role="tablist"
        aria-label="Tab Workspace"
        class="h-9 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] flex items-stretch overflow-x-auto shrink-0 select-none"
      >
        <!-- Tab Graf -->
        <button
          type="button"
          role="tab"
          aria-selected={activeMainPane === 'graph'}
          onclick={async () => {
            await noteEditorRef?.flushSave?.()
            activeMainPane = 'graph'
          }}
          class="inline-flex items-center gap-1.5 px-3 border-r border-[var(--border-color)] text-xs font-sans transition-colors shrink-0 {activeMainPane ===
          'graph'
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <Share2 class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
          <span>Graf</span>
        </button>

        <!-- Tab Catatan Terbuka -->
        {#each openNoteTabs as tab (tab.path)}
          {@const isTabActive = activeMainPane === 'note' && activeNotePath === tab.path}
          <div
            role="tab"
            tabindex="0"
            aria-selected={isTabActive}
            onclick={async () => {
              if (activeNotePath !== tab.path) {
                await noteEditorRef?.flushSave?.()
              }
              activeNotePath = tab.path
              activeMainPane = 'note'
            }}
            onkeydown={async (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (activeNotePath !== tab.path) {
                  await noteEditorRef?.flushSave?.()
                }
                activeNotePath = tab.path
                activeMainPane = 'note'
              }
            }}
            onauxclick={(e) => {
              if (e.button === 1) closeNoteTab(tab.path, e)
            }}
            class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-mono cursor-pointer transition-colors shrink-0 max-w-[220px] {isTabActive
              ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
          >
            <FileText
              class="w-3.5 h-3.5 shrink-0 {isTabActive
                ? 'text-[var(--accent-blue)]'
                : 'text-[var(--text-muted)]'}"
            />
            <span class="truncate" title={tab.relativePath || tab.fileName}>{tab.fileName}</span>
            {#if tab.isDirty}
              <span
                class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"
                title="Perubahan belum tersimpan"
              ></span>
            {/if}
            <button
              type="button"
              onclick={(e) => closeNoteTab(tab.path, e)}
              title="Tutup tab"
              aria-label="Tutup tab {tab.fileName}"
              class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <X class="w-3 h-3" />
            </button>
          </div>
        {/each}

        <!-- Tombol Cepat Tambah Catatan di Tab Bar -->
        <button
          type="button"
          onclick={() => openCreateNoteModal()}
          title="Tambah Catatan Baru (Ctrl+N)"
          aria-label="Tambah Catatan Baru"
          class="px-2.5 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)]/60 transition-colors shrink-0"
        >
          <Plus class="w-3.5 h-3.5" />
        </button>
      </div>
    {/if}

    <div class="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
      {#if activeMainPane === 'note' && activeNoteTab}
        <NoteWysiwygEditor
          bind:this={noteEditorRef}
          note={activeNoteTab}
          workspacePath={workspace?.path || ''}
          {fields}
          allNotes={rawNodes}
          onSaved={handleNoteSaved}
          onDirtyChange={handleNoteDirtyChange}
          onOpenWikilink={(targetTitle, fieldHint) =>
            openOrCreateNoteByTitle({ title: targetTitle, field: fieldHint })}
          onDeleted={handleNoteDeleted}
          {onNotify}
        />
      {:else if activeMainPane === 'field-menu'}
        <FieldRoadmapView
          workspacePath={workspace?.path || ''}
          {fields}
          {roadmaps}
          bind:activeField={activeRoadmapField}
          onSelectField={(fieldName) => {
            selectedFieldName = fieldName
          }}
          onCreateNewFieldPrompt={handleCreateNewFieldFromRoadmapMenu}
          onDeleteField={handleDeleteField}
          onCreateNoteInWorkspace={handleCreateTopicNote}
          onOpenNoteInEditor={openOrCreateNoteByTitle}
          onRoadmapUpdated={handleRoadmapUpdated}
          onFileTreeUpdated={(nextTree) => {
            fileTree = nextTree
          }}
          onOpenPractice={openPracticeFromRoadmap}
          {onNotify}
        />
      {:else if activeMainPane === 'practice'}
        <PracticeHubView
          bind:this={practiceHubRef}
          workspacePath={workspace?.path || ''}
          {fields}
          allNotes={rawNodes}
          {selectedModel}
          {selectedThinking}
          {selectedExternalAgentId}
          onFileTreeUpdated={(nextTree) => {
            fileTree = nextTree
          }}
          {onOpenSettings}
          onNotify={handlePracticeNotify}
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
            {#if isHovered}
              <circle
                r={17}
                fill="var(--accent-blue)"
                fill-opacity="0.2"
              />
            {/if}

            <circle
              r={isHovered ? 12 : 10.5}
              fill={isHovered ? 'var(--accent-blue)' : 'var(--text-secondary)'}
              class="transition-all duration-150"
            />
          </g>
        {/each}

        <!-- Layer 4: Label Nama Field di Depan Node (Klik untuk membuka Roadmap Bidang) -->
        {#each fieldClusters as cluster (cluster.name)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g
            onclick={(e) => {
              e.stopPropagation()
              openFieldRoadmapPage(cluster.name)
            }}
            class="select-none cursor-pointer hover:opacity-100"
          >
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
    {:else if !isLoading && simNodes.length === 0 && fields.length > 0}
      {@const targetField = selectedFieldName || fields[0]?.name}
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-20 text-center px-6">
        <p class="text-sm font-sans font-medium text-[var(--text-secondary)]">
          Belum ada catatan pada graf
        </p>
        <p class="mt-1 max-w-md text-xs font-sans text-[var(--text-muted)] leading-relaxed">
          {fields.length} bidang sudah siap ({fields.map((f) => f.name).slice(0, 3).join(', ')}{fields.length > 3 ? ', ...' : ''}). Buka Roadmap untuk mempelajari sumber dan membuat catatan pertamamu.
        </p>
        <div class="pointer-events-auto mt-3.5 flex items-center gap-2">
          {#if targetField}
            <button
              type="button"
              onclick={() => openFieldRoadmapPage(targetField)}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-blue)] text-[#21252B] text-xs font-sans font-medium hover:opacity-90 transition-opacity shadow-sm"
            >
              <span>Buka Roadmap {targetField}</span>
            </button>
          {/if}
          <button
            type="button"
            onclick={() => {
              activeRoadmapField = null
              activeMainPane = 'field-menu'
            }}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-xs font-sans font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span>Menu Bidang</span>
          </button>
        </div>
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
  </div>

  <!-- 8. Docked / Expandable Right AI Chat Sidebar -->
  {#if isAiChatOpen}
    {#if !isAiChatExpanded}
      <!-- Resize Sash AI Chat Sidebar -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        role="separator"
        aria-orientation="vertical"
        onmousedown={() => (activeResizer = 'aichat')}
        class="w-1 h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20"
      ></div>
    {/if}

    <section
      aria-label="Sidebar Chat AI"
      style={isAiChatExpanded ? '' : `width: ${aiChatSidebarWidth}px`}
      class="{isAiChatExpanded
        ? 'flex-1 min-w-0'
        : 'shrink-0 border-l border-[var(--border-color)]'} h-full flex flex-col z-20 bg-[var(--bg-primary)]"
    >
      <AiFieldCreationChat
        bind:this={aiChatRef}
        workspacePath={workspace?.path || ''}
        isSidebarMode={!isAiChatExpanded}
        isExpanded={isAiChatExpanded}
        bind:selectedModel
        bind:selectedThinking
        bind:selectedExternalAgentId
        aiModels={availableModels}
        {acpAgents}
        thinkingLevels={THINKING_LEVELS}
        onRefreshModels={refreshAvailableModels}
        onToggleExpand={() => (isAiChatExpanded = !isAiChatExpanded)}
        onClose={() => {
          isAiChatOpen = false
          isAiChatExpanded = false
        }}
        onOpenAiSettings={() => onOpenSettings('ai')}
        onWorkspaceDataUpdated={handleAiWorkspaceDataUpdated}
        onOpenRoadmap={(topicName) => openFieldRoadmapPage(topicName)}
      />
    </section>
  {/if}

  <!-- 9. Right Activity Rail (AI Assistant Sidebar Toggle) -->
  <aside
    aria-label="Panel Asisten AI"
    class="w-11 shrink-0 h-full bg-[var(--bg-secondary)] border-l border-[var(--border-color)] flex flex-col items-center justify-between py-2.5 z-30 select-none"
  >
    <div class="relative w-full flex justify-center">
      {#if isAiChatOpen}
        <span
          class="absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-l bg-[var(--accent-blue)]"
          aria-hidden="true"
        ></span>
      {/if}
      <button
        type="button"
        onclick={handleRightAiRailClick}
        onmouseenter={() => (hoveredRailId = 'ai-assistant')}
        onmouseleave={() => {
          if (hoveredRailId === 'ai-assistant') hoveredRailId = null
        }}
        aria-label="Chat AI"
        class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isAiChatOpen
          ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <Sparkles class="w-4 h-4 stroke-[1.85]" />
      </button>

      {#if hoveredRailId === 'ai-assistant'}
        <div
          role="tooltip"
          class="pointer-events-none absolute right-full mr-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
        >
          Chat AI
        </div>
      {/if}
    </div>
  </aside>

  {#if isCreateNoteModalOpen}
    <CreateNoteModal
      {fields}
      defaultField={createNoteDefaultField}
      isSubmitting={isCreatingNote}
      onClose={() => (isCreateNoteModalOpen = false)}
      onCreate={handleCreateNoteFromModal}
    />
  {/if}
</div>

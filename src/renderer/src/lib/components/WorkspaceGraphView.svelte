<script>
  import { onMount, onDestroy, tick, untrack } from 'svelte'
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
    Settings,
    Plug,
    FileText,
    Plus,
    Share2,
    Pencil,
    Trash2,
    FolderPlus,
    FolderOpen,
    Copy,
    ClipboardCopy,
    ExternalLink,
    MessagesSquare,
    MessageSquare,
    Search,
    Layers,
    Map as MapIcon,
    HelpCircle,
    Loader2,
    Code2,
    ClipboardCheck,
    Library,
    MoreHorizontal,
    Filter
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'
  import AiFieldCreationChat from './AiFieldCreationChat.svelte'
  import AiChatComposer from './AiChatComposer.svelte'
  import FileTreeNewNoteRow from './FileTreeNewNoteRow.svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'
  import GraphFilterPopover from './GraphFilterPopover.svelte'
  import GraphGroupPopover from './GraphGroupPopover.svelte'
  import GraphSettingsPanel from './GraphSettingsPanel.svelte'
  import UnderstandingGraphNodeCard from './UnderstandingGraphNodeCard.svelte'
  import { resolveFieldColor } from '../fieldColors.js'
  import {
    buildUnderstandingGraphData,
    computeUnderstandingNodeRadius,
    resolveUnderstandingNodeVisual
  } from '../graph/understandingGraph.js'
  import {
    computeNodeGroups,
    prepareGroupedForceData,
    getGroupableProperties,
    getNodeGroupKey
  } from '../graph/graphLayout.js'
  import {
    createDefaultGraphFilter,
    countActiveFilterRules,
    getSingleActiveFieldFilter,
    getFilterableProperties,
    filterGraphData,
    migrateLegacyFieldFilter,
    sanitizeGraphFilterTree
  } from '../graph/graphFilter.js'
  import {
    DEFAULT_GRAPH_SETTINGS,
    DEFAULT_GRAPH_GROUP_BY,
    sanitizeGraphSettings,
    sanitizeGraphGroupBy,
    computeLabelOpacity,
    getEffectiveRepelStrength,
    getEffectiveLinkStrength,
    getEffectiveCenterStrength,
    getEffectiveCollideRadius
  } from '../graph/graphSettings.js'
  import { invalidateEmbedAssetCache } from '../markdown/embedRenderer.js'

  // Lazy-load komponen berat (editor catatan, @xyflow/svelte, monaco-editor/practice, ACP registry) agar startup chunk tetap ringan
  const LAZY_VIEW_LOADERS = {
    noteEditor: () => import('./NoteWysiwygEditor.svelte'),
    roadmap: () => import('./FieldRoadmapView.svelte'),
    practiceHub: () => import('./practice/PracticeHubView.svelte'),
    codingPractice: () => import('./practice/CodingPracticeWorkspace.svelte'),
    questionPractice: () => import('./practice/QuestionPracticeSolver.svelte'),
    acpRegistry: () => import('./AcpRegistryView.svelte')
  }
  let lazyViews = $state.raw({
    noteEditor: null,
    roadmap: null,
    practiceHub: null,
    codingPractice: null,
    questionPractice: null,
    acpRegistry: null
  })
  const pendingLazyViewLoads = new Map()

  function ensureLazyViewLoaded(key) {
    if (lazyViews[key] || pendingLazyViewLoads.has(key)) return
    const loader = LAZY_VIEW_LOADERS[key]
    if (!loader) return
    const p = loader()
      .then((mod) => {
        const Comp = mod?.default || null
        if (Comp) {
          lazyViews = { ...lazyViews, [key]: Comp }
        }
      })
      .catch(() => {})
      .finally(() => {
        pendingLazyViewLoads.delete(key)
      })
    pendingLazyViewLoads.set(key, p)
  }
  import {
    resolveHotkeyMap,
    shouldTriggerHotkeyOnEvent,
    formatHotkeyCompact
  } from '../hotkeys.js'

  let {
    workspace,
    appSettings = null,
    onNotify = () => {},
    onOpenSettings = () => {}
  } = $props()

  let resolvedHotkeys = $derived(resolveHotkeyMap(appSettings))

  const DEFAULT_CLOUD_MODELS = [
    'gemini-4-hydrogen',
    'Gemini 2.5 Pro',
    'Gemini 2.5 Flash',
    'Gemini 2.5 Flash-Lite',
    'claude-sonnet-5-5',
    'Claude Opus 4.1',
    'Claude Sonnet 4.5',
    'Claude Haiku 4.5',
    'gpt-6.2-sol',
    'GPT-4.1',
    'GPT-4o',
    'o4-mini'
  ]

  let availableModels = $state([...DEFAULT_CLOUD_MODELS])
  let acpAgents = $state([])
  let selectedExternalAgentId = $state(null)
  let activeExternalAgent = $derived(acpAgents.find((a) => a.id === selectedExternalAgentId) || null)

  let externalModelsByAgent = $state({})
  let selectedExternalModelByAgent = $state({})
  let selectedExternalThinkingByAgent = $state({})
  let lastBackendPreferredModelByAgent = {}
  let lastBackendPreferredThinkingByAgent = {}

  let activeExternalModelState = $derived(
    selectedExternalAgentId ? externalModelsByAgent[selectedExternalAgentId] || null : null
  )
  let activeExternalModelList = $derived(
    Array.isArray(activeExternalModelState?.models) ? activeExternalModelState.models : []
  )
  let activeExternalModelValue = $derived.by(() => {
    if (!selectedExternalAgentId) return ''
    const chosen = selectedExternalModelByAgent[selectedExternalAgentId]
    if (chosen) return chosen
    if (activeExternalAgent?.preferredModel) return activeExternalAgent.preferredModel
    if (activeExternalModelState?.currentModelId) return activeExternalModelState.currentModelId
    return activeExternalModelList[0]?.id || ''
  })
  let activeExternalModelObj = $derived.by(() => {
    if (!activeExternalModelValue || activeExternalModelList.length === 0) return null
    const lower = activeExternalModelValue.toLowerCase()
    return (
      activeExternalModelList.find(
        (m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower
      ) || null
    )
  })
  let effectiveThinkingOptions = $derived.by(() => {
    if (!selectedExternalAgentId) return THINKING_LEVELS
    if (activeExternalModelObj?.thinkingLevels?.length > 0) {
      return activeExternalModelObj.thinkingLevels
    }
    if (activeExternalModelState?.thinkingLevels?.length > 0) {
      return activeExternalModelState.thinkingLevels
    }
    if (activeExternalModelState && activeExternalModelState.supportsThinkingSelection === false) {
      return []
    }
    return THINKING_LEVELS
  })
  let activeExternalThinkingValue = $derived.by(() => {
    if (!selectedExternalAgentId) return selectedThinking
    const opts = effectiveThinkingOptions
    const saved =
      selectedExternalThinkingByAgent[selectedExternalAgentId] ||
      activeExternalAgent?.preferredThinkingLevel ||
      activeExternalModelState?.currentThinkingLevel ||
      selectedThinking
    if (opts.length > 0 && !opts.some((o) => o.toLowerCase() === String(saved).toLowerCase())) {
      return opts.includes('Medium') ? 'Medium' : opts[0]
    }
    return saved
  })

  function seedExternalModelsFromAgents(agentsList) {
    if (!Array.isArray(agentsList)) return
    const nextModels = { ...externalModelsByAgent }
    const nextSelModels = { ...selectedExternalModelByAgent }
    const nextSelThinking = { ...selectedExternalThinkingByAgent }
    let changedModels = false
    let changedSelM = false
    let changedSelT = false

    for (const a of agentsList) {
      if (!a?.id) continue
      if (a.modelsCatalog && Array.isArray(a.modelsCatalog.models) && a.authenticated !== false) {
        if (!nextModels[a.id]?.loading) {
          nextModels[a.id] = {
            loading: false,
            ok: true,
            requiresAuth: false,
            authMethods: [],
            error: '',
            models: a.modelsCatalog.models || [],
            thinkingLevels: a.modelsCatalog.thinkingLevels || [],
            supportsModelSelection: a.modelsCatalog.supportsModelSelection !== false,
            supportsThinkingSelection: a.modelsCatalog.supportsThinkingSelection !== false,
            tier: a.modelsCatalog.tier || null,
            currentModelId: a.modelsCatalog.currentModelId || '',
            currentThinkingLevel: a.modelsCatalog.currentThinkingLevel || ''
          }
          changedModels = true
        }
      } else if (nextModels[a.id] && !nextModels[a.id]?.loading) {
        delete nextModels[a.id]
        changedModels = true
      }

      const backendPrefM = String(a.preferredModel || '').trim()
      if (backendPrefM && (!nextSelModels[a.id] || backendPrefM !== lastBackendPreferredModelByAgent[a.id])) {
        nextSelModels[a.id] = backendPrefM
        lastBackendPreferredModelByAgent[a.id] = backendPrefM
        changedSelM = true
      }
      const backendPrefT = String(a.preferredThinkingLevel || '').trim()
      if (backendPrefT && (!nextSelThinking[a.id] || backendPrefT !== lastBackendPreferredThinkingByAgent[a.id])) {
        nextSelThinking[a.id] = backendPrefT
        lastBackendPreferredThinkingByAgent[a.id] = backendPrefT
        changedSelT = true
      }
    }

    if (changedModels) externalModelsByAgent = nextModels
    if (changedSelM) selectedExternalModelByAgent = nextSelModels
    if (changedSelT) selectedExternalThinkingByAgent = nextSelThinking
  }

  async function fetchExternalAgentModels(agentId, { forceRefresh = false } = {}) {
    if (!agentId) return
    const prev = externalModelsByAgent[agentId] || {}
    if (prev.loading && !forceRefresh) return

    externalModelsByAgent = {
      ...externalModelsByAgent,
      [agentId]: {
        ...prev,
        loading: true,
        error: ''
      }
    }

    try {
      const res = await window.api?.acp?.listModels?.({
        agentId,
        workspacePath: workspace?.path || null,
        forceRefresh
      })
      if (Array.isArray(res?.installed)) {
        acpAgents = res.installed
          .filter((a) => a.enabled !== false)
          .map((a) => ({
            ...a,
            authenticated: Boolean(a.auth?.authenticated)
          }))
      }
      if (!res) return

      externalModelsByAgent = {
        ...externalModelsByAgent,
        [agentId]: {
          loading: false,
          ok: Boolean(res.ok),
          requiresAuth: Boolean(res.requiresAuth),
          authMethods: Array.isArray(res.authMethods) ? res.authMethods : [],
          error: res.ok ? '' : res.message || 'Gagal memuat daftar model agen eksternal.',
          models: Array.isArray(res.models) ? res.models : [],
          thinkingLevels: Array.isArray(res.thinkingLevels) ? res.thinkingLevels : [],
          supportsModelSelection: res.supportsModelSelection !== false,
          supportsThinkingSelection: res.supportsThinkingSelection !== false,
          tier: res.tier || null,
          currentModelId: res.currentModelId || '',
          currentThinkingLevel: res.currentThinkingLevel || ''
        }
      }

      if (res.ok && Array.isArray(res.models) && res.models.length > 0) {
        const curSel = selectedExternalModelByAgent[agentId]
        const validCur =
          curSel &&
          res.models.some(
            (m) =>
              m.id.toLowerCase() === curSel.toLowerCase() ||
              m.name.toLowerCase() === curSel.toLowerCase()
          )
        if (!validCur) {
          selectedExternalModelByAgent = {
            ...selectedExternalModelByAgent,
            [agentId]: res.preferredModel || res.currentModelId || res.models[0].id
          }
        }
      }
      if (res.ok && Array.isArray(res.thinkingLevels) && res.thinkingLevels.length > 0) {
        const curThink = selectedExternalThinkingByAgent[agentId]
        const validThink =
          curThink &&
          res.thinkingLevels.some((t) => t.toLowerCase() === curThink.toLowerCase())
        if (!validThink && (res.preferredThinkingLevel || res.currentThinkingLevel)) {
          selectedExternalThinkingByAgent = {
            ...selectedExternalThinkingByAgent,
            [agentId]: res.preferredThinkingLevel || res.currentThinkingLevel
          }
        }
      }
    } catch (err) {
      externalModelsByAgent = {
        ...externalModelsByAgent,
        [agentId]: {
          ...prev,
          loading: false,
          ok: false,
          requiresAuth: false,
          error: err?.message || 'Gagal mengambil daftar model agen eksternal.',
          models: prev.models || []
        }
      }
    }
  }

  async function selectExternalAgentModel(agentId, modelId) {
    if (!agentId || !modelId) return
    lastBackendPreferredModelByAgent[agentId] = modelId
    selectedExternalModelByAgent = {
      ...selectedExternalModelByAgent,
      [agentId]: modelId
    }
    try {
      await window.api?.acp?.setPreferredModel?.({ agentId, model: modelId })
    } catch {
      // Abaikan bila gagal menyimpan preferensi
    }
  }

  async function selectExternalAgentThinking(agentId, level) {
    if (!agentId || !level) return
    lastBackendPreferredThinkingByAgent[agentId] = level
    selectedExternalThinkingByAgent = {
      ...selectedExternalThinkingByAgent,
      [agentId]: level
    }
    try {
      await window.api?.acp?.setPreferredModel?.({ agentId, thinkingLevel: level })
    } catch {
      // Abaikan bila gagal menyimpan preferensi
    }
  }

  async function selectExternalAgent(agentId) {
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Abaikan bila di luar Electron
    }
    if (nextId) {
      fetchExternalAgentModels(nextId, { forceRefresh: false })
    }
  }

  const THINKING_LEVELS = ['Low', 'Medium', 'High']

  // AI Panel Placement & Default Visibility from Settings
  let chatButtonPosition = $derived(
    appSettings?.ai?.chatButtonPosition === 'left' ? 'left' : 'right'
  )
  let threadButtonPosition = $derived(
    appSettings?.ai?.threadButtonPosition === 'left' ? 'left' : 'right'
  )
  let hasRightRailButtons = $derived(
    chatButtonPosition === 'right' || threadButtonPosition === 'right'
  )

  // Activity Rail & Sidebar states
  const RAIL_WIDTH = 44
  const SASH_WIDTH = 4
  const MIN_CENTER_WORKSPACE_WIDTH = 120
  const FILE_TREE_MIN_WIDTH = 170
  const FILE_TREE_MAX_WIDTH = 400
  const AI_SIDEBAR_MIN_WIDTH = 280
  const AI_SIDEBAR_MAX_WIDTH = 820

  let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280)
  let isFileTreeOpen = $state(false)
  let fileTreeWidth = $state(230)
  let isChatPanelOpen = $state(false)
  let isThreadsPanelOpen = $state(false)
  let isAiChatExpanded = $state(false)
  let leftAiSidebarWidth = $state(460)
  let rightAiSidebarWidth = $state(480)
  let activeResizer = $state(null) // 'filetree' | 'leftai' | 'rightai' | null
  let hoveredRailId = $state(null)

  let leftActivePanel = $derived.by(() => {
    if (isChatPanelOpen && chatButtonPosition === 'left') return 'chat'
    if (isThreadsPanelOpen && threadButtonPosition === 'left') return 'threads'
    if (isFileTreeOpen) return 'file-tree'
    return null
  })
  let rightActivePanel = $derived.by(() => {
    if (isChatPanelOpen && chatButtonPosition === 'right') return 'chat'
    if (isThreadsPanelOpen && threadButtonPosition === 'right') return 'threads'
    return null
  })
  let isLeftExpandedChat = $derived(
    isAiChatExpanded && isChatPanelOpen && chatButtonPosition === 'left'
  )
  let isRightExpandedChat = $derived(
    isAiChatExpanded && isChatPanelOpen && chatButtonPosition === 'right'
  )
  let shouldMountLeftChat = $derived(
    chatButtonPosition === 'left' &&
      (isChatPanelOpen || (isThreadsPanelOpen && threadButtonPosition === 'left'))
  )
  let shouldMountRightChat = $derived(
    chatButtonPosition === 'right' &&
      (isChatPanelOpen || (isThreadsPanelOpen && threadButtonPosition === 'right'))
  )
  let hasLeftDockedPanel = $derived(
    leftActivePanel !== null && !isLeftExpandedChat && !isRightExpandedChat
  )
  let hasRightDockedPanel = $derived(
    rightActivePanel !== null && !isRightExpandedChat && !isLeftExpandedChat
  )
  let sidebarBudgetInfo = $derived.by(() => {
    const fixedChrome =
      RAIL_WIDTH +
      (hasRightRailButtons ? RAIL_WIDTH : 0) +
      (hasLeftDockedPanel ? SASH_WIDTH : 0) +
      (hasRightDockedPanel ? SASH_WIDTH : 0)
    const totalBudget = Math.max(0, viewportWidth - fixedChrome - MIN_CENTER_WORKSPACE_WIDTH)
    const rawLeft = leftActivePanel === 'file-tree' ? fileTreeWidth : leftAiSidebarWidth
    const rawRight = rightAiSidebarWidth

    if (!hasLeftDockedPanel && !hasRightDockedPanel) {
      return { totalBudget, left: rawLeft, right: rawRight }
    }
    if (hasLeftDockedPanel && !hasRightDockedPanel) {
      return { totalBudget, left: Math.max(0, Math.min(rawLeft, totalBudget)), right: rawRight }
    }
    if (!hasLeftDockedPanel && hasRightDockedPanel) {
      return { totalBudget, left: rawLeft, right: Math.max(0, Math.min(rawRight, totalBudget)) }
    }

    if (rawLeft + rawRight <= totalBudget) {
      return { totalBudget, left: rawLeft, right: rawRight }
    }

    const leftMin = leftActivePanel === 'file-tree' ? FILE_TREE_MIN_WIDTH : AI_SIDEBAR_MIN_WIDTH
    const rightMin = AI_SIDEBAR_MIN_WIDTH

    if (leftMin + rightMin >= totalBudget) {
      const ratio = totalBudget / Math.max(1, rawLeft + rawRight)
      const left = Math.floor(rawLeft * ratio)
      const right = Math.max(0, totalBudget - left)
      return { totalBudget, left, right }
    }

    const extraBudget = totalBudget - leftMin - rightMin
    const leftExcess = Math.max(0, rawLeft - leftMin)
    const rightExcess = Math.max(0, rawRight - rightMin)
    const totalExcess = leftExcess + rightExcess
    if (totalExcess <= 0) {
      return { totalBudget, left: leftMin, right: rightMin }
    }
    const left = Math.floor(leftMin + extraBudget * (leftExcess / totalExcess))
    const right = Math.max(rightMin, totalBudget - left)
    return { totalBudget, left, right }
  })

  // Daftar semua thread AI pada workspace
  let workspaceThreads = $state([])
  let isLoadingThreads = $state(false)
  let threadSearchQuery = $state('')
  let activeAiThreadId = $state(null)
  let isDraftingNewThread = $state(false)
  let confirmDeleteThreadId = $state(null)
  let threadMenuOpenId = $state(null)
  let renamingThreadId = $state(null)
  let renamingThreadTitle = $state('')
  let threadRenameInputEl = $state(null)
  let filteredThreads = $derived.by(() => {
    const q = threadSearchQuery.trim().toLowerCase()
    if (!q) return workspaceThreads
    return workspaceThreads.filter((t) => {
      const haystack = [t.title, t.topicName, t.lastMessagePreview]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  })

  // Data Workspace
  let isLoading = $state(true)
  let fileTree = $state([])
  let fields = $state([])
  let rawNodes = $state.raw([])
  let roadmaps = $state({})

  // Graf Pemahaman diturunkan langsung dari node & edge Roadmap seluruh Bidang
  let understandingGraph = $derived.by(() => buildUnderstandingGraphData(roadmaps, fields))
  let understandingNodes = $derived(understandingGraph.nodes)
  let understandingLinks = $derived(understandingGraph.links)
  let understandingSummary = $derived(understandingGraph.summary)

  // Graph Simulation State (d3-force) — menggunakan $state.raw + simTickVersion agar posisi node/edge reaktif 60fps tanpa kloning array
  let simNodes = $state.raw([])
  let simLinks = $state.raw([])
  let simTickVersion = $state(0)
  let simulation = null
  let graphTickRafId = null

  $effect(() => {
    if (activeMainPane === 'note' || activeMainPane === 'skill') {
      ensureLazyViewLoaded('noteEditor')
    } else if (activeMainPane === 'field-menu' || activeMainPane === 'roadmap') {
      ensureLazyViewLoaded('roadmap')
    } else if (activeMainPane === 'acp-registry') {
      ensureLazyViewLoaded('acpRegistry')
    }
    if (hasPracticeTab) {
      ensureLazyViewLoaded('practiceHub')
    }
    for (const pTab of openPracticeItemTabs) {
      if (pTab.category === 'coding') {
        ensureLazyViewLoaded('codingPractice')
      } else {
        ensureLazyViewLoaded('questionPractice')
      }
    }
  })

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
  let graphFilter = $state(createDefaultGraphFilter())
  let graphGroupBy = $state({ ...DEFAULT_GRAPH_GROUP_BY })
  let graphSettings = $state({ ...DEFAULT_GRAPH_SETTINGS })
  /** @type {null | 'filter' | 'group' | 'settings'} */
  let activeGraphPopover = $state(null)

  let filterableProperties = $derived.by(() => getFilterableProperties(understandingNodes, fields))
  let groupableProperties = $derived.by(() => getGroupableProperties())
  let hoveredNode = $derived(
    hoveredNodeId ? simNodes.find((n) => n.id === hoveredNodeId) || null : null
  )
  let activeFilterCount = $derived(countActiveFilterRules(graphFilter))
  let singleSelectedField = $derived(getSingleActiveFieldFilter(graphFilter, fields))
  let activeGroupLabel = $derived.by(() => {
    const prop = graphGroupBy?.property || ''
    if (!prop) return ''
    return groupableProperties.find((p) => p.id === prop)?.label || prop.replace(/^prop:/, '')
  })
  let labelBaseOpacity = $derived(computeLabelOpacity(scale, graphSettings.textFadeThreshold, false))
  let activeRoadmapField = $state(null)
  let pendingRoadmapFocusNode = $state(null)
  let roadmapFocusSeq = 0

  // Mode tampilan tengah: 'graph' | 'field-menu' | 'roadmap' | 'note' | 'practice' | 'practice-item' | 'acp-registry'
  let activeMainPane = $state('graph')
  let aiChatRef = $state(null)
  let noteEditorRef = $state(null)
  let fieldRoadmapRef = $state(null)
  let practiceHubRef = $state(null)
  let codingWorkspaceRefs = $state({})

  // Tab Terpadu Workspace (Catatan, Roadmap Bidang, Skill, Latihan, & ACP Registry)
  let workspaceTabs = $state([])
  let openNoteTabs = $derived(workspaceTabs.filter((t) => t.kind === 'note'))
  let openPracticeItemTabs = $derived(workspaceTabs.filter((t) => t.kind === 'practice-item'))
  let hasPracticeTab = $derived(workspaceTabs.some((t) => t.kind === 'practice'))
  let practiceNavigatorPosition = $derived(
    appSettings?.appearance?.practiceNavigatorPosition === 'right' ? 'right' : 'left'
  )
  let activeNotePath = $state(null)
  let activeNoteTab = $derived(openNoteTabs.find((t) => t.path === activeNotePath) || null)
  let activePracticePath = $state(null)
  let activeSkillId = $state(null)
  let activeSkillTab = $derived(
    workspaceTabs.find((t) => t.kind === 'skill' && t.skillId === activeSkillId) || null
  )
  let hydratedWorkspacePath = $state(null)
  let pendingPracticeSessionState = $state(null)
  let lastPracticeSessionState = null
  let pendingCameraRestore = null
  let sessionSaveTimer = null
  let lastSavedSessionJson = ''

  let latestRequestedNotePath = null
  const pendingNoteOpenPreview = new Map()
  const inFlightNoteReads = new Set()
  let pendingNewNote = $state(null)
  let isCreatingNoteAtRoot = $derived(
    Boolean(pendingNewNote && !pendingNewNote.targetDirRelativePath)
  )
  let rootFirstFileIdx = $derived(fileTree.findIndex((c) => c.type !== 'directory'))
  let nodeDragOrigin = { x: 0, y: 0, moved: false }

  // Floating AI Prompt Composer State
  let graphComposerRef = $state(null)
  let selectedModel = $state('gemini-4-hydrogen')
  let selectedThinking = $state('Medium')
  let isCreatingNote = $state(false)

  // File Tree Selection, Expanded Folders, Drag & Drop, Rename, & Context Menu State
  let selectedTreePath = $state(null)
  let expandedTreeFolders = $state([])
  let noteViewModes = $state({})
  let lastNoteViewMode = $state(null)
  let renamingTreePath = $state(null)
  let draggedTreeItem = $state(null)
  let dropTargetDirPath = $state(null)
  let treeContextMenu = $state({ visible: false, x: 0, y: 0, item: null })
  let pendingDeleteTreeItem = $state(null)
  let isDeletingTreeItem = $state(false)
  let newFolderModal = $state({
    open: false,
    parentDirPath: '',
    parentLabel: '',
    name: '',
    error: '',
    isSubmitting: false
  })
  let newFolderInputEl = $state(null)

  const ACTIVITY_ITEMS = [
    {
      id: 'file-tree',
      label: 'Buka Pohon Folder',
      icon: FolderTree
    },
    {
      id: 'graph-view',
      label: 'Graf Pemahaman',
      icon: Share2
    },
    {
      id: 'topic-menu',
      label: 'Perpustakaan',
      icon: Library
    },
    {
      id: 'practice',
      label: 'Latihan',
      icon: ListChecks
    }
  ]

  function getFieldColor(fieldName) {
    return resolveFieldColor(fieldName, fields, roadmaps)
  }

  // Himpunan node tetangga dan garis prasyarat/lanjutan yang terhubung langsung ke hoveredNode
  let hoverContext = $derived.by(() => {
    if (!hoveredNodeId) {
      return {
        active: false,
        neighborNodes: new Set(),
        incidentLinks: new Set(),
        incomingLinks: new Set(),
        outgoingLinks: new Set()
      }
    }
    const neighborNodes = new Set([hoveredNodeId])
    const incidentLinks = new Set()
    const incomingLinks = new Set()
    const outgoingLinks = new Set()

    for (const l of simLinks) {
      const sId = typeof l.source === 'object' ? l.source.id : l.source
      const tId = typeof l.target === 'object' ? l.target.id : l.target
      if (sId === hoveredNodeId) {
        neighborNodes.add(tId)
        incidentLinks.add(l.id)
        outgoingLinks.add(l.id)
      } else if (tId === hoveredNodeId) {
        neighborNodes.add(sId)
        incidentLinks.add(l.id)
        incomingLinks.add(l.id)
      }
    }

    return {
      active: true,
      neighborNodes,
      incidentLinks,
      incomingLinks,
      outgoingLinks
    }
  })

  /**
   * Menghitung geometri aura kelompok node berdasarkan properti aktif (Field, Folder, Topik, dll.)
   */
  let nodeGroups = $derived.by(() => {
    void simTickVersion
    return computeNodeGroups({
      simNodes,
      groupBy: graphGroupBy,
      getFieldColor
    })
  })
  let groupColorByKey = $derived(new Map(nodeGroups.map((g) => [g.key, g.color.hex])))

  function cancelPendingGraphTick() {
    if (graphTickRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(graphTickRafId)
      graphTickRafId = null
    }
  }

  function scheduleGraphFrameSync() {
    if (graphTickRafId !== null) return
    if (typeof requestAnimationFrame !== 'function') {
      simTickVersion += 1
      return
    }
    graphTickRafId = requestAnimationFrame(() => {
      graphTickRafId = null
      simTickVersion += 1
    })
  }

  function getLinkCoord(linkEnd, axis, _tick) {
    return linkEnd && typeof linkEnd === 'object' ? linkEnd[axis] ?? 0 : 0
  }

  function getNodeCoord(node, axis, _tick) {
    return node ? node[axis] || 0 : 0
  }

  let activeGroupCenters = new Map()
  let activeNodeGroupMap = new Map()

  function initOrUpdateForceSimulation(nodesData, linksData, fieldList) {
    cancelPendingGraphTick()
    if (simulation) {
      simulation.stop()
    }

    const { preparedNodes, preparedLinks, groupCenters, nodeGroupMap } = prepareGroupedForceData(
      nodesData,
      linksData,
      graphGroupBy,
      fieldList,
      simNodes,
      getFieldColor
    )
    activeGroupCenters = groupCenters
    activeNodeGroupMap = nodeGroupMap

    simNodes = preparedNodes
    simLinks = preparedLinks
    simTickVersion += 1

    const linkDist = Math.max(24, Number(graphSettings.linkDistance ?? DEFAULT_GRAPH_SETTINGS.linkDistance) * 0.65)
    const linkStr = getEffectiveLinkStrength(graphSettings.linkForce)
    const repelStr = getEffectiveRepelStrength(graphSettings.repelForce)
    const activeSettings = graphSettings

    simulation = forceSimulation(simNodes)
      .force(
        'link',
        forceLink(simLinks)
          .id((d) => d.id)
          .distance(linkDist)
          .strength(linkStr)
      )
      .force('charge', forceManyBody().strength(repelStr))
      .force('collide', forceCollide((d) => getEffectiveCollideRadius(d, activeSettings)))
      .force(
        'x',
        forceX((d) => {
          const gKey = activeNodeGroupMap.get(d.id)
          if (gKey && activeGroupCenters.has(gKey)) {
            return activeGroupCenters.get(gKey).x
          }
          return graphGroupBy?.property ? -170 : 0
        }).strength((d) =>
          getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
        )
      )
      .force(
        'y',
        forceY((d) => {
          const gKey = activeNodeGroupMap.get(d.id)
          if (gKey && activeGroupCenters.has(gKey)) {
            return activeGroupCenters.get(gKey).y
          }
          return graphGroupBy?.property ? 10 : 0
        }).strength((d) =>
          getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
        )
      )
      .alphaDecay(0.035)
      .on('tick', () => {
        scheduleGraphFrameSync()
      })
  }

  function updateSimulationForces({ restartAlpha = 0.35 } = {}) {
    if (!simulation) return
    const linkDist = Math.max(24, Number(graphSettings.linkDistance ?? DEFAULT_GRAPH_SETTINGS.linkDistance) * 0.65)
    const linkStr = getEffectiveLinkStrength(graphSettings.linkForce)
    const repelStr = getEffectiveRepelStrength(graphSettings.repelForce)
    const activeSettings = graphSettings

    const linkForceObj = simulation.force('link')
    if (linkForceObj) {
      linkForceObj.distance(linkDist).strength(linkStr)
    }
    const chargeForceObj = simulation.force('charge')
    if (chargeForceObj) {
      chargeForceObj.strength(repelStr)
    }
    const collideForceObj = simulation.force('collide')
    if (collideForceObj) {
      collideForceObj.radius((d) => getEffectiveCollideRadius(d, activeSettings))
    }
    const xForceObj = simulation.force('x')
    if (xForceObj) {
      xForceObj.strength((d) =>
        getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
      )
    }
    const yForceObj = simulation.force('y')
    if (yForceObj) {
      yForceObj.strength((d) =>
        getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
      )
    }
    simulation.alpha(restartAlpha).restart()
  }

  function restartGraphAnimation() {
    if (!simulation) return
    simulation.alpha(0.95).restart()
  }

  async function refreshAvailableModels() {
    try {
      const res = await window.api?.ai?.listModels()
      if (Array.isArray(res?.models) && res.models.length > 0) {
        availableModels = res.models
      }
      if (Array.isArray(res?.acpAgents)) {
        acpAgents = res.acpAgents
        seedExternalModelsFromAgents(res.acpAgents)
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
      if (selectedExternalAgentId && !externalModelsByAgent[selectedExternalAgentId]?.models?.length) {
        fetchExternalAgentModels(selectedExternalAgentId, { forceRefresh: false })
      }
    } catch {
      // Pertahankan daftar default bila di luar Electron
    }
  }

  function getFilteredGraphInputs(
    nodesList = understandingNodes,
    linksList = understandingLinks,
    fieldList = fields,
    activeFilter = graphFilter
  ) {
    const { nodes: filteredNodes, links: filteredLinks } = filterGraphData(
      nodesList,
      linksList,
      activeFilter
    )
    return {
      nodes: filteredNodes,
      links: filteredLinks,
      fields: fieldList || []
    }
  }

  function applyFieldFilterToSimulation({ recenter = false } = {}) {
    const filtered = getFilteredGraphInputs()
    initOrUpdateForceSimulation(filtered.nodes, filtered.links, filtered.fields)
    if (recenter) {
      resetCameraView()
    }
  }

  function handleGraphFilterChange(nextFilter) {
    graphFilter = sanitizeGraphFilterTree(nextFilter)
    hoveredNodeId = null
    applyFieldFilterToSimulation({ recenter: false })
  }

  function handleGraphGroupByChange(nextGroupBy) {
    graphGroupBy = sanitizeGraphGroupBy(nextGroupBy)
    hoveredNodeId = null
    applyFieldFilterToSimulation({ recenter: false })
  }

  function handleGraphSettingsChange(nextSettings, { isForce = false } = {}) {
    graphSettings = sanitizeGraphSettings(nextSettings)
    if (isForce) {
      updateSimulationForces({ restartAlpha: 0.38 })
    }
  }

  function toggleGraphPopover(name) {
    activeGraphPopover = activeGraphPopover === name ? null : name
  }

  function buildWorkspaceSessionSnapshot() {
    const tabs = workspaceTabs.map((t) => {
      if (t.kind === 'note') {
        return {
          kind: 'note',
          path: t.path,
          relativePath: t.relativePath || '',
          fileName: t.fileName || '',
          title: t.title || '',
          isPreview: Boolean(t.isPreview)
        }
      }
      if (t.kind === 'roadmap') {
        return { kind: 'roadmap', fieldName: t.fieldName }
      }
      if (t.kind === 'skill') {
        return { kind: 'skill', skillId: t.skillId, title: t.title || t.skillId }
      }
      if (t.kind === 'practice') {
        return { kind: 'practice', title: t.title || 'Latihan' }
      }
      if (t.kind === 'practice-item') {
        return {
          kind: 'practice-item',
          path: t.path,
          relativePath: t.relativePath || '',
          title: t.title || '',
          category: t.category || 'questions',
          language: t.language || '',
          codingMode: t.codingMode || ''
        }
      }
      if (t.kind === 'acp-registry') {
        return { kind: 'acp-registry' }
      }
      return null
    }).filter(Boolean)

    const camOffsetX = pendingCameraRestore && Number.isFinite(pendingCameraRestore.offsetX)
      ? pendingCameraRestore.offsetX
      : panX - canvasWidth / 2
    const camOffsetY = pendingCameraRestore && Number.isFinite(pendingCameraRestore.offsetY)
      ? pendingCameraRestore.offsetY
      : panY - canvasHeight / 2

    return {
      activeMainPane,
      activeNotePath,
      activePracticePath,
      activeRoadmapField,
      activeSkillId,
      tabs,
      panels: {
        isFileTreeOpen,
        fileTreeWidth,
        selectedTreePath,
        expandedTreeFolders: [...expandedTreeFolders],
        isChatPanelOpen,
        isThreadsPanelOpen,
        isAiChatExpanded,
        leftAiSidebarWidth,
        rightAiSidebarWidth
      },
      noteViewModes: { ...noteViewModes },
      lastNoteViewMode: lastNoteViewMode ? { ...lastNoteViewMode } : null,
      activeAiThreadId,
      selectedFieldFilter: singleSelectedField,
      graphFilter,
      graphGroupBy,
      graphSettings,
      camera: {
        scale,
        panX,
        panY,
        offsetX: camOffsetX,
        offsetY: camOffsetY
      },
      practice: hasPracticeTab
        ? (practiceHubRef?.getSessionState?.() || lastPracticeSessionState || pendingPracticeSessionState || null)
        : null
    }
  }

  function scheduleSessionSave() {
    const wsPath = workspace?.path
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    if (sessionSaveTimer) clearTimeout(sessionSaveTimer)
    sessionSaveTimer = setTimeout(async () => {
      sessionSaveTimer = null
      if (!workspace?.path || hydratedWorkspacePath !== workspace.path) return
      try {
        const snapshot = buildWorkspaceSessionSnapshot()
        const serialized = JSON.stringify(snapshot)
        if (serialized === lastSavedSessionJson) return
        lastSavedSessionJson = serialized
        await window.api?.workspace?.saveSession?.(workspace.path, snapshot)
      } catch {
        // Abaikan kegagalan penyimpanan sesi latar belakang
      }
    }, 320)
  }

  export async function flushSessionState({ sync = false } = {}) {
    if (sessionSaveTimer) {
      clearTimeout(sessionSaveTimer)
      sessionSaveTimer = null
    }
    const wsPath = workspace?.path
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    if (!sync) {
      try {
        await noteEditorRef?.flushSave?.()
        await fieldRoadmapRef?.flushPendingPersist?.()
        await flushActiveCodingPracticeSave()
      } catch {
        // Lanjutkan menyimpan snapshot sesi
      }
    }
    try {
      const snapshot = buildWorkspaceSessionSnapshot()
      lastSavedSessionJson = JSON.stringify(snapshot)
      if (sync && window.api?.workspace?.saveSessionSync) {
        window.api.workspace.saveSessionSync(wsPath, snapshot)
      } else {
        await window.api?.workspace?.saveSession?.(wsPath, snapshot)
      }
    } catch {
      // Abaikan kegagalan flush sesi
    }
  }

  async function restoreWorkspaceSession(session, targetWs) {
    if (!session || typeof session !== 'object' || workspace?.path !== targetWs) return

    appliedDefaultsForWorkspace = targetWs
    const p = session.panels && typeof session.panels === 'object' ? session.panels : {}
    if (Number.isFinite(Number(p.fileTreeWidth))) {
      fileTreeWidth = Math.min(420, Math.max(180, Number(p.fileTreeWidth)))
    }
    if (Number.isFinite(Number(p.leftAiSidebarWidth))) {
      leftAiSidebarWidth = Math.min(620, Math.max(280, Number(p.leftAiSidebarWidth)))
    }
    if (Number.isFinite(Number(p.rightAiSidebarWidth))) {
      rightAiSidebarWidth = Math.min(620, Math.max(280, Number(p.rightAiSidebarWidth)))
    }
    selectedTreePath = p.selectedTreePath || null
    expandedTreeFolders = Array.isArray(p.expandedTreeFolders)
      ? Array.from(new Set(p.expandedTreeFolders.map((d) => normalizeTreeFolderKey(d)).filter(Boolean)))
      : []
    noteViewModes = restoreNoteViewModesMap(session.noteViewModes)
    lastNoteViewMode = sanitizeClientNoteMode(session.lastNoteViewMode)
    isFileTreeOpen = Boolean(p.isFileTreeOpen)
    isChatPanelOpen = Boolean(p.isChatPanelOpen)
    isThreadsPanelOpen = Boolean(p.isThreadsPanelOpen)
    isAiChatExpanded = Boolean(p.isAiChatExpanded)

    if (session.graphFilter && typeof session.graphFilter === 'object') {
      graphFilter = sanitizeGraphFilterTree(session.graphFilter)
    } else if (
      session.selectedFieldFilter &&
      fields.some((f) => String(f?.name || '').toLowerCase() === session.selectedFieldFilter.toLowerCase())
    ) {
      graphFilter = migrateLegacyFieldFilter(session.selectedFieldFilter)
    } else {
      graphFilter = createDefaultGraphFilter()
    }
    graphGroupBy = session.graphGroupBy
      ? sanitizeGraphGroupBy(session.graphGroupBy)
      : { ...DEFAULT_GRAPH_GROUP_BY }
    graphSettings = session.graphSettings
      ? sanitizeGraphSettings(session.graphSettings)
      : { ...DEFAULT_GRAPH_SETTINGS }

    activeAiThreadId = session.activeAiThreadId || null

    const savedTabs = Array.isArray(session.tabs) ? session.tabs : []
    const restoredResults = await Promise.all(
      savedTabs.map(async (t) => {
        if (!t || typeof t !== 'object') return null
        if (t.kind === 'note' && t.path) {
          try {
            const readRes = await window.api?.workspace?.readNote?.({
              workspacePath: targetWs,
              filePath: t.path
            })
            if (!readRes?.path) return null
            const fallbackTitle = (readRes.fileName || 'Catatan').replace(/\.md$/i, '')
            return {
              id: `note:${readRes.path}`,
              kind: 'note',
              path: readRes.path,
              relativePath: readRes.relativePath || t.relativePath || readRes.fileName || '',
              fileName: readRes.fileName || t.fileName || 'Catatan.md',
              title: readRes.title || t.title || fallbackTitle,
              content: readRes.content || '',
              isDirty: false,
              isPreview: Boolean(t.isPreview)
            }
          } catch {
            return null
          }
        }
        if (t.kind === 'skill' && t.skillId) {
          try {
            const res = await window.api?.settings?.readSkillFile?.({
              workspacePath: targetWs,
              skillId: t.skillId
            })
            if (!res?.skill) return null
            const s = res.skill
            return {
              id: `skill:${s.id}`,
              kind: 'skill',
              path: `skill:${s.id}`,
              skillId: s.id,
              fileName: `/${s.id}`,
              title: s.name || s.id,
              skillData: s,
              content: res.content || '',
              isDirty: false
            }
          } catch {
            return null
          }
        }
        if (t.kind === 'roadmap' && t.fieldName) {
          const targetLower = String(t.fieldName).trim().toLowerCase()
          const matchedField = fields.find((f) => String(f?.name || '').trim().toLowerCase() === targetLower)
          const matchedRoadmapKey = Object.keys(roadmaps || {}).find(
            (k) => k.trim().toLowerCase() === targetLower
          )
          const resolvedFieldName = matchedField?.name || matchedRoadmapKey
          if (!resolvedFieldName) return null
          return {
            id: `roadmap:${resolvedFieldName}`,
            kind: 'roadmap',
            fieldName: resolvedFieldName
          }
        }
        if (t.kind === 'practice') {
          pendingPracticeSessionState = session.practice || null
          lastPracticeSessionState = session.practice || null
          return {
            id: 'practice',
            kind: 'practice',
            title: t.title || 'Latihan'
          }
        }
        if (t.kind === 'practice-item' && t.path) {
          try {
            const doc = await window.api?.practice?.read?.({
              workspacePath: targetWs,
              filePath: t.path
            })
            if (!doc?.path) return null
            return {
              id: `practice-item:${doc.path}`,
              kind: 'practice-item',
              path: doc.path,
              relativePath: doc.relativePath || t.relativePath || '',
              title: doc.meta?.title || t.title || 'Latihan',
              category: doc.category || t.category || 'questions',
              language: doc.meta?.language || t.language || '',
              codingMode: doc.spec?.codingMode || t.codingMode || '',
              item: doc
            }
          } catch {
            return null
          }
        }
        if (t.kind === 'acp-registry') {
          return { id: 'acp-registry', kind: 'acp-registry' }
        }
        return null
      })
    )

    if (workspace?.path !== targetWs) return
    const validTabs = restoredResults.filter(Boolean)
    workspaceTabs = validTabs

    let resolvedPane = session.activeMainPane || 'graph'
    let resolvedNotePath = null
    let resolvedPracticePath = null
    let resolvedRoadmapField = null
    let resolvedSkillId = null

    if (resolvedPane === 'note') {
      const targetNote =
        validTabs.find((t) => t.kind === 'note' && t.path === session.activeNotePath) ||
        validTabs.find((t) => t.kind === 'note')
      if (targetNote) {
        resolvedNotePath = targetNote.path
      } else {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane === 'skill') {
      const targetSkill =
        validTabs.find((t) => t.kind === 'skill' && t.skillId === session.activeSkillId) ||
        validTabs.find((t) => t.kind === 'skill')
      if (targetSkill) {
        resolvedSkillId = targetSkill.skillId
      } else {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane === 'roadmap') {
      const targetLower = String(session.activeRoadmapField || '').toLowerCase()
      const targetRoadmap =
        validTabs.find((t) => t.kind === 'roadmap' && t.fieldName.toLowerCase() === targetLower) ||
        validTabs.find((t) => t.kind === 'roadmap')
      if (targetRoadmap) {
        resolvedRoadmapField = targetRoadmap.fieldName
      } else {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane === 'practice') {
      if (!validTabs.some((t) => t.kind === 'practice')) {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane === 'practice-item') {
      const targetPractice =
        validTabs.find((t) => t.kind === 'practice-item' && t.path === session.activePracticePath) ||
        validTabs.find((t) => t.kind === 'practice-item')
      if (targetPractice) {
        resolvedPracticePath = targetPractice.path
      } else {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane === 'acp-registry') {
      if (!validTabs.some((t) => t.kind === 'acp-registry')) {
        resolvedPane = 'graph'
      }
    } else if (resolvedPane !== 'field-menu') {
      resolvedPane = 'graph'
    }

    activeNotePath = resolvedNotePath || validTabs.find((t) => t.kind === 'note')?.path || null
    activePracticePath =
      resolvedPracticePath || validTabs.find((t) => t.kind === 'practice-item')?.path || null
    activeSkillId = resolvedSkillId || validTabs.find((t) => t.kind === 'skill')?.skillId || null
    activeRoadmapField = resolvedRoadmapField || validTabs.find((t) => t.kind === 'roadmap')?.fieldName || null
    activeMainPane = resolvedPane

    await tick()
    if (workspace?.path !== targetWs) return

    if (session.camera && Number.isFinite(session.camera.scale)) {
      const cam = session.camera
      const rect = canvasContainer?.getBoundingClientRect?.()
      if (rect && rect.width > 0 && rect.height > 0 && resolvedPane === 'graph') {
        canvasWidth = rect.width
        canvasHeight = rect.height
        scale = cam.scale
        if (Number.isFinite(cam.offsetX) && Number.isFinite(cam.offsetY)) {
          panX = rect.width / 2 + cam.offsetX
          panY = rect.height / 2 + cam.offsetY
        } else {
          panX = cam.panX
          panY = cam.panY
        }
        pendingCameraRestore = null
      } else {
        scale = cam.scale
        panX = cam.panX
        panY = cam.panY
        pendingCameraRestore = {
          scale: cam.scale,
          panX: cam.panX,
          panY: cam.panY,
          offsetX: Number.isFinite(cam.offsetX) ? cam.offsetX : null,
          offsetY: Number.isFinite(cam.offsetY) ? cam.offsetY : null
        }
      }
    } else {
      resetCameraView()
    }
  }

  async function loadWorkspaceGraph() {
    const targetWs = workspace?.path
    if (!targetWs) return
    invalidateEmbedAssetCache(targetWs)
    isLoading = true
    hydratedWorkspacePath = null
    pendingNewNote = null
    renamingTreePath = null
    try {
      const data = await window.api?.workspace?.loadData(targetWs)
      if (data && workspace?.path === targetWs) {
        fileTree = data.fileTree || []
        fields = data.fields || []
        rawNodes = data.nodes || []
        roadmaps = data.roadmaps || {}
        if (data.settings?.aiDefaults) {
          const wsModel = data.settings.aiDefaults.model
          selectedModel = wsModel && !String(wsModel).startsWith('acp:') ? wsModel : 'gemini-4-hydrogen'
          selectedThinking = data.settings.aiDefaults.thinkingLevel || 'Medium'
        }
        if (data.session) {
          await restoreWorkspaceSession(data.session, targetWs)
        } else {
          graphFilter = createDefaultGraphFilter()
          graphGroupBy = { ...DEFAULT_GRAPH_GROUP_BY }
          graphSettings = { ...DEFAULT_GRAPH_SETTINGS }
          if (appSettings) {
            applyWorkspaceDefaultPanels(targetWs)
          }
          resetCameraView()
        }
        applyFieldFilterToSimulation()
      }
    } catch (err) {
      onNotify('Gagal memuat graf workspace', err?.message || 'Terjadi kesalahan pembacaan data.')
    } finally {
      if (workspace?.path === targetWs) {
        hydratedWorkspacePath = targetWs
        lastSavedSessionJson = JSON.stringify(buildWorkspaceSessionSnapshot())
      }
      isLoading = false
    }
  }

  let refreshTreeSeq = 0

  async function refreshWorkspaceRoadmapsAndTree() {
    const targetWs = workspace?.path
    if (!targetWs) return
    invalidateEmbedAssetCache(targetWs)
    const reqSeq = ++refreshTreeSeq
    try {
      const [tree, data] = await Promise.all([
        window.api?.workspace?.readTree?.(targetWs),
        window.api?.workspace?.loadData?.(targetWs)
      ])
      if (reqSeq !== refreshTreeSeq || workspace?.path !== targetWs) return
      if (Array.isArray(tree)) fileTree = tree
      if (data) syncWorkspaceDataSnapshot(data)
    } catch {
      // Abaikan kegagalan sinkronisasi latar belakang
    }
  }

  function resetCameraView() {
    pendingCameraRestore = null
    scale = 1
    panX = canvasWidth / 2
    panY = canvasHeight / 2 - 20
  }

  async function openFieldRoadmapPage(fieldName = null, { focusNodeId = null } = {}) {
    await noteEditorRef?.flushSave?.()
    await fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false
    const cleanField = String(fieldName || '').trim()
    if (!cleanField) {
      pendingRoadmapFocusNode = null
      activeRoadmapField = null
      activeMainPane = 'field-menu'
      refreshWorkspaceRoadmapsAndTree()
      return
    }
    const existingTab = workspaceTabs.find(
      (t) => t.kind === 'roadmap' && t.fieldName.toLowerCase() === cleanField.toLowerCase()
    )
    const resolvedFieldName = existingTab?.fieldName || cleanField
    if (!existingTab) {
      workspaceTabs = [
        ...workspaceTabs,
        {
          id: `roadmap:${resolvedFieldName}`,
          kind: 'roadmap',
          fieldName: resolvedFieldName
        }
      ]
    }
    pendingRoadmapFocusNode = focusNodeId
      ? {
          fieldName: resolvedFieldName,
          nodeId: String(focusNodeId),
          token: ++roadmapFocusSeq
        }
      : null
    activeRoadmapField = resolvedFieldName
    activeMainPane = 'roadmap'
  }

  function syncWorkspaceDataSnapshot(data) {
    if (!data) return
    if (data.fileTree) fileTree = data.fileTree
    if (data.fields) fields = data.fields
    if (data.nodes) rawNodes = data.nodes
    if (data.roadmaps) roadmaps = data.roadmaps
    if (
      singleSelectedField &&
      !fields.some((f) => String(f?.name || '').toLowerCase() === singleSelectedField.toLowerCase())
    ) {
      graphFilter = createDefaultGraphFilter()
    }
    applyFieldFilterToSimulation()
  }

  function startInlineCreateNote(defaultField = null, targetDir = null) {
    if (!workspace?.path || isCreatingNote) return
    closeTreeContextMenu()
    renamingTreePath = null
    if (isLeftExpandedChat) isAiChatExpanded = false
    closeConflictingPanelsOnSide('left', 'file-tree')
    isFileTreeOpen = true

    const resolvedField =
      defaultField ??
      (activeMainPane === 'roadmap' ? activeRoadmapField : null) ??
      (singleSelectedField || null)

    pendingNewNote = {
      targetDirPath: targetDir?.path || workspace.path,
      targetDirRelativePath: targetDir?.relativePath || '',
      defaultField: resolvedField
    }
  }

  function cancelInlineCreateNote() {
    if (isCreatingNote) return
    pendingNewNote = null
  }

  function openNoteTabFromPayload(noteObj, { preview = false } = {}) {
    if (!noteObj?.path) return
    const targetNorm = normalizeSlashes(noteObj.path).toLowerCase()
    const existingIdx = workspaceTabs.findIndex(
      (t) => t.kind === 'note' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    const fallbackTitle = (noteObj.fileName || 'Catatan').replace(/\.md$/i, '')
    if (existingIdx !== -1) {
      const existing = workspaceTabs[existingIdx]
      const nextIsPreview = preview ? Boolean(existing.isPreview) : false
      const shouldUpdateContent = !existing.isDirty && typeof noteObj.content === 'string'
      if (shouldUpdateContent || nextIsPreview !== Boolean(existing.isPreview)) {
        const nextTabs = [...workspaceTabs]
        nextTabs[existingIdx] = {
          ...existing,
          fileName: noteObj.fileName || existing.fileName,
          relativePath: noteObj.relativePath || existing.relativePath,
          title: noteObj.title || existing.title || fallbackTitle,
          content: shouldUpdateContent ? noteObj.content : existing.content,
          isPreview: nextIsPreview
        }
        workspaceTabs = nextTabs
      }
    } else {
      const newTab = {
        id: `note:${noteObj.path}`,
        kind: 'note',
        path: noteObj.path,
        relativePath: noteObj.relativePath || noteObj.fileName || '',
        fileName: noteObj.fileName || 'Catatan.md',
        title: noteObj.title || fallbackTitle,
        content: noteObj.content || '',
        isDirty: false,
        isPreview: Boolean(preview)
      }
      if (preview) {
        const previewIdx = workspaceTabs.findIndex(
          (t) => t.kind === 'note' && t.isPreview && !t.isDirty
        )
        if (previewIdx !== -1) {
          const nextTabs = [...workspaceTabs]
          nextTabs[previewIdx] = newTab
          workspaceTabs = nextTabs
        } else {
          workspaceTabs = [...workspaceTabs, newTab]
        }
      } else {
        workspaceTabs = [...workspaceTabs, newTab]
      }
    }
    activeNotePath = noteObj.path
    activeMainPane = 'note'
    isAiChatExpanded = false
  }

  function pinNoteTab(tabPath) {
    if (!tabPath) return
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === tabPath)
    if (idx === -1 || !workspaceTabs[idx].isPreview) return
    const nextTabs = [...workspaceTabs]
    nextTabs[idx] = { ...workspaceTabs[idx], isPreview: false }
    workspaceTabs = nextTabs
  }

  let pendingNoteScroll = $state({ path: '', fragment: '', seq: 0 })

  function queueNoteScrollFragment(filePath, fragment = '') {
    const cleanFrag = String(fragment || '').trim().replace(/^#/, '')
    if (!filePath || !cleanFrag) return
    pendingNoteScroll = {
      path: filePath,
      fragment: cleanFrag,
      seq: pendingNoteScroll.seq + 1
    }
  }

  async function openNoteByFilePath(filePath, { preview = false, fragment = '' } = {}) {
    if (!filePath || !workspace?.path) return
    const targetNorm = normalizeSlashes(filePath).toLowerCase()
    latestRequestedNotePath = targetNorm
    const existingIdx = workspaceTabs.findIndex(
      (t) => t.kind === 'note' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (existingIdx !== -1) {
      pendingNoteOpenPreview.delete(targetNorm)
      const existing = workspaceTabs[existingIdx]
      if (!preview && existing.isPreview) {
        pinNoteTab(existing.path)
      }
      if (activeNotePath !== existing.path || activeMainPane !== 'note') {
        await noteEditorRef?.flushSave?.()
        fieldRoadmapRef?.flushPendingPersist?.()
        await flushActiveCodingPracticeSave()
      }
      if (latestRequestedNotePath === targetNorm) {
        activeNotePath = existing.path
        activeMainPane = 'note'
        isAiChatExpanded = false
        if (fragment) {
          queueNoteScrollFragment(existing.path, fragment)
        }
      }
      return
    }

    const prevWanted = pendingNoteOpenPreview.get(targetNorm)
    pendingNoteOpenPreview.set(targetNorm, prevWanted === false ? false : Boolean(preview))
    if (inFlightNoteReads.has(targetNorm)) {
      return
    }
    inFlightNoteReads.add(targetNorm)

    try {
      await noteEditorRef?.flushSave?.()
      fieldRoadmapRef?.flushPendingPersist?.()
      await flushActiveCodingPracticeSave()
      const readRes = await window.api?.workspace?.readNote({
        workspacePath: workspace.path,
        filePath
      })
      const finalPreview = pendingNoteOpenPreview.get(targetNorm) ?? Boolean(preview)
      if (readRes?.path && latestRequestedNotePath === targetNorm) {
        openNoteTabFromPayload(readRes, { preview: finalPreview })
        if (fragment) {
          queueNoteScrollFragment(readRes.path, fragment)
        }
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'File catatan tidak dapat dibaca.')
    } finally {
      inFlightNoteReads.delete(targetNorm)
      pendingNoteOpenPreview.delete(targetNorm)
    }
  }

  async function openOrCreateNoteByTitle({ title, field = null, subtopic = null, currentFilePath = null } = {}) {
    if (!workspace?.path || !title) return
    await noteEditorRef?.flushSave?.()
    try {
      const res = await window.api?.workspace?.openOrCreateNote({
        workspacePath: workspace.path,
        title,
        field: field || null,
        currentFilePath: currentFilePath || null,
        summary: subtopic
          ? `Catatan materi untuk subtopik **${subtopic}**${field ? ` pada bidang *${field}*` : ''}.`
          : ''
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.note) {
          if (res.created && res.note.path) {
            setRememberedNoteMode(res.note.path, { mainMode: 'editor', viewMode: 'visual' }, { updateLast: false })
          }
          openNoteTabFromPayload({ ...res.note, title: res.note.title || title })
          if (res.note.fragment) {
            queueNoteScrollFragment(res.note.path, res.note.fragment)
          }
        }
      }
    } catch (err) {
      onNotify('Gagal membuka catatan', err?.message || 'Tidak dapat membuka atau membuat catatan.')
    }
  }

  async function handleConfirmInlineCreateNote(title) {
    if (!workspace?.path || !pendingNewNote || isCreatingNote) return false
    const cleanTitle = String(title || '').trim()
    if (!cleanTitle) return false
    const { targetDirPath, defaultField } = pendingNewNote
    isCreatingNote = true
    try {
      await noteEditorRef?.flushSave?.()
      const res = await window.api?.workspace?.createNote({
        workspacePath: String(workspace.path),
        targetDirPath: targetDirPath || null,
        title: cleanTitle,
        field: defaultField ? String(defaultField) : null,
        tags: defaultField ? [String(defaultField)] : [],
        body: ''
      })
      if (res) {
        pendingNewNote = null
        syncWorkspaceDataSnapshot(res)
        if (res.note) {
          if (res.note.path) {
            setRememberedNoteMode(res.note.path, { mainMode: 'editor', viewMode: 'visual' }, { updateLast: false })
          }
          selectedTreePath = res.note.relativePath || null
          openNoteTabFromPayload({ ...res.note, title: res.note.title || cleanTitle })
        }
        onNotify(
          `Catatan "${res.note?.title || cleanTitle}" dibuat`,
          res.note?.relativePath || 'Disimpan di workspace'
        )
        return true
      }
      return false
    } catch (err) {
      onNotify('Gagal membuat catatan', err?.message || 'Tidak dapat membuat catatan baru.')
      return false
    } finally {
      isCreatingNote = false
    }
  }

  async function openPracticeFileFromTree(filePath) {
    await openPracticeItemTab(filePath)
  }

  async function openPracticeFromRoadmap({
    action = 'create',
    filePath = '',
    mode = 'questions',
    category = 'all',
    field = '',
    subtopic = ''
  } = {}) {
    await noteEditorRef?.flushSave?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false
    if (filePath) {
      await openPracticeItemTab(filePath)
    } else if (action === 'browse') {
      await openPracticeTab()
      await tick()
      practiceHubRef?.openBrowseWithFilter?.({
        field,
        category: category || mode || 'all',
        search: subtopic || ''
      })
    } else {
      const cleanSubtopic = String(subtopic || '').trim()
      const cleanField = String(field || '').trim()
      const topicPart = cleanSubtopic
        ? cleanField
          ? `${cleanSubtopic} (bidang ${cleanField})`
          : cleanSubtopic
        : cleanField
      const typePrefix = mode === 'coding' ? 'latihan coding ' : ''
      const promptText = topicPart
        ? `/create-soal ${typePrefix}${topicPart}`
        : mode === 'coding'
          ? '/create-soal latihan coding'
          : '/create-soal'
      isAiChatExpanded = false
      closeConflictingPanelsOnSide(chatButtonPosition, 'chat')
      isChatPanelOpen = true
      await tick()
      if (!isDraftingNewThread) {
        await ensureLastOpenedChatThreadLoaded()
      }
      await aiChatRef?.dispatchPrompt?.(promptText)
    }
  }

  function handlePracticeNotify(payloadOrTitle, maybeMsg) {
    if (typeof payloadOrTitle === 'object' && payloadOrTitle !== null) {
      const title = payloadOrTitle.title || (payloadOrTitle.type === 'error' ? 'Latihan' : 'Info Latihan')
      onNotify(title, payloadOrTitle.message || '')
    } else {
      onNotify(payloadOrTitle, maybeMsg)
    }
  }

  function normalizeSlashes(p) {
    return String(p || '').replace(/\\/g, '/')
  }

  function normalizeTreeFolderKey(rawPath) {
    return normalizeSlashes(rawPath).replace(/^\/+|\/+$/g, '').trim()
  }

  function toggleTreeFolder(relativePath, nextExpanded = null) {
    const norm = normalizeTreeFolderKey(relativePath)
    if (!norm) return
    const currentlyOpen = expandedTreeFolders.includes(norm)
    const shouldOpen = typeof nextExpanded === 'boolean' ? nextExpanded : !currentlyOpen
    if (shouldOpen === currentlyOpen) return
    if (shouldOpen) {
      expandedTreeFolders = [...expandedTreeFolders, norm]
    } else {
      expandedTreeFolders = expandedTreeFolders.filter((p) => p !== norm)
    }
  }

  function sanitizeClientNoteMode(raw) {
    if (!raw || typeof raw !== 'object') return null
    const mainMode = raw.mainMode === 'read' ? 'read' : raw.mainMode === 'editor' ? 'editor' : null
    const viewMode = ['visual', 'markdown', 'raw'].includes(raw.viewMode) ? raw.viewMode : null
    if (!mainMode && !viewMode) return null
    return {
      mainMode: mainMode || 'editor',
      viewMode: viewMode || 'visual'
    }
  }

  function restoreNoteViewModesMap(rawMap) {
    const next = {}
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return next
    for (const [k, v] of Object.entries(rawMap)) {
      if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      const normKey = normalizeSlashes(k).trim()
      const clean = sanitizeClientNoteMode(v)
      if (normKey && clean) next[normKey] = clean
    }
    return next
  }

  function findNoteModeEntry(filePath) {
    const key = normalizeSlashes(filePath).trim()
    if (!key) return null
    if (Object.prototype.hasOwnProperty.call(noteViewModes, key)) {
      return { key, mode: noteViewModes[key] }
    }
    const lower = key.toLowerCase()
    for (const [k, v] of Object.entries(noteViewModes)) {
      if (k.toLowerCase() === lower) {
        return { key: k, mode: v }
      }
    }
    return null
  }

  function getRememberedNoteMode(filePath, { fallbackToLast = true } = {}) {
    const found = findNoteModeEntry(filePath)
    if (found?.mode) return found.mode
    if (fallbackToLast && lastNoteViewMode) return lastNoteViewMode
    return { mainMode: 'editor', viewMode: 'visual' }
  }

  function setRememberedNoteMode(filePath, mode, { updateLast = true } = {}) {
    const key = normalizeSlashes(filePath).trim()
    const clean = sanitizeClientNoteMode(mode)
    if (!key || !clean) return
    const nextMap = { ...noteViewModes }
    const lower = key.toLowerCase()
    for (const existingKey of Object.keys(nextMap)) {
      if (existingKey !== key && existingKey.toLowerCase() === lower) {
        delete nextMap[existingKey]
      }
    }
    nextMap[key] = clean
    noteViewModes = nextMap
    if (updateLast) {
      lastNoteViewMode = clean
    }
  }

  function removeRememberedNoteModesForPath(targetPath, { isDirectory = false } = {}) {
    const norm = normalizeSlashes(targetPath).trim()
    if (!norm) return
    const normLower = norm.toLowerCase()
    const nextMap = {}
    let changed = false
    for (const [k, v] of Object.entries(noteViewModes)) {
      const kLower = k.toLowerCase()
      const match = isDirectory
        ? kLower === normLower || kLower.startsWith(`${normLower}/`) 
        : kLower === normLower
      if (match) {
        changed = true
      } else {
        nextMap[k] = v
      }
    }
    if (changed) noteViewModes = nextMap
  }

  function handleNoteModeChange(filePath, mode) {
    setRememberedNoteMode(filePath, mode, { updateLast: true })
  }

  function handleSkillModeChange(filePath, mode) {
    setRememberedNoteMode(filePath, mode, { updateLast: false })
  }

  function getParentDirPath(filePath) {
    const str = String(filePath || '')
    const idx = Math.max(str.lastIndexOf('\\'), str.lastIndexOf('/'))
    return idx > 0 ? str.slice(0, idx) : ''
  }

  function extractFieldFromFolderItem(dirItem) {
    const rel = normalizeSlashes(dirItem?.relativePath || '')
    if (!rel) return null
    const segments = rel.split('/').filter(Boolean)
    const registered = Array.isArray(fields) ? fields : []
    for (const seg of segments) {
      const segLower = seg.toLowerCase()
      const matched = registered.find((f) => {
        const name = String(f?.name || '').trim()
        return (
          name.toLowerCase() === segLower ||
          sanitizeFolderName(name).toLowerCase() === segLower
        )
      })
      if (matched?.name) return matched.name
    }
    return null
  }

  function handleFileTreeSelect(item) {
    if (!item) return
    selectedTreePath = item.relativePath || null
  }

  async function handleFileTreeOpen(item, { preview = false } = {}) {
    if (!item || item.type !== 'file') return
    selectedTreePath = item.relativePath || null
    if (item.extension === '.md' || item.name?.toLowerCase().endsWith('.md')) {
      openNoteByFilePath(item.path, { preview })
    } else if (!preview) {
      try {
        await window.api?.workspace?.openInDefaultApp?.({
          workspacePath: workspace?.path,
          filePath: item.path
        })
      } catch (err) {
        onNotify('Gagal membuka file', err?.message || 'Tidak dapat membuka file dengan aplikasi default.')
      }
    }
  }

  function syncMovedOrRenamedPaths({
    oldPath,
    newPath,
    oldRelativePath,
    newRelativePath,
    newFileName,
    isDirectory
  }) {
    const oldNorm = normalizeSlashes(oldPath)
    const oldRelNorm = normalizeSlashes(oldRelativePath)
    const newRelNorm = normalizeSlashes(newRelativePath)

    if (selectedTreePath) {
      const selNorm = normalizeSlashes(selectedTreePath)
      if (!isDirectory && selNorm === oldRelNorm) {
        selectedTreePath = newRelNorm
      } else if (isDirectory && (selNorm === oldRelNorm || selNorm.startsWith(`${oldRelNorm}/`))) {
        selectedTreePath = `${newRelNorm}${selNorm.slice(oldRelNorm.length)}`
      }
    }

    let updatedActivePath = activeNotePath
    let updatedActivePracticePath = activePracticePath
    workspaceTabs = workspaceTabs.map((tab) => {
      if (tab.kind !== 'note' && tab.kind !== 'practice-item') return tab
      const tabNorm = normalizeSlashes(tab.path)
      const idPrefix = tab.kind === 'practice-item' ? 'practice-item' : 'note'
      if (!isDirectory && tabNorm === oldNorm) {
        if (tab.kind === 'note' && activeNotePath === tab.path) updatedActivePath = newPath
        if (tab.kind === 'practice-item' && activePracticePath === tab.path) {
          updatedActivePracticePath = newPath
        }
        const nextTab = {
          ...tab,
          id: `${idPrefix}:${newPath}`,
          path: newPath,
          relativePath: newRelativePath
        }
        if (tab.kind === 'note') {
          nextTab.fileName = newFileName || tab.fileName
        } else if (tab.item) {
          nextTab.item = { ...tab.item, path: newPath, relativePath: newRelativePath }
        }
        return nextTab
      }
      if (isDirectory && tabNorm.startsWith(`${oldNorm}/`)) {
        const suffix = tab.path.slice(oldPath.length)
        const nextTabPath = `${newPath}${suffix}`
        const tabRelNorm = normalizeSlashes(tab.relativePath)
        const nextRelPath = tabRelNorm.startsWith(`${oldRelNorm}/`)
          ? `${newRelNorm}${tabRelNorm.slice(oldRelNorm.length)}`
          : tab.relativePath
        if (tab.kind === 'note' && activeNotePath === tab.path) updatedActivePath = nextTabPath
        if (tab.kind === 'practice-item' && activePracticePath === tab.path) {
          updatedActivePracticePath = nextTabPath
        }
        return {
          ...tab,
          id: `${idPrefix}:${nextTabPath}`,
          path: nextTabPath,
          relativePath: nextRelPath,
          item: tab.kind === 'practice-item' && tab.item
            ? { ...tab.item, path: nextTabPath, relativePath: nextRelPath }
            : tab.item
        }
      }
      return tab
    })
    activeNotePath = updatedActivePath
    activePracticePath = updatedActivePracticePath

    const newNorm = normalizeSlashes(newPath)
    if (isDirectory && oldRelNorm && newRelNorm) {
      const nextExpanded = []
      const seen = new Set()
      for (const dir of expandedTreeFolders) {
        let mapped = dir
        if (dir === oldRelNorm) {
          mapped = newRelNorm
        } else if (dir.startsWith(`${oldRelNorm}/`)) {
          mapped = `${newRelNorm}${dir.slice(oldRelNorm.length)}`
        }
        if (mapped && !seen.has(mapped)) {
          seen.add(mapped)
          nextExpanded.push(mapped)
        }
      }
      expandedTreeFolders = nextExpanded
    }

    if (oldNorm && newNorm) {
      const oldNormLower = oldNorm.toLowerCase()
      const nextModes = {}
      let modesChanged = false
      for (const [k, v] of Object.entries(noteViewModes)) {
        const kLower = k.toLowerCase()
        if (!isDirectory && kLower === oldNormLower) {
          nextModes[newNorm] = v
          modesChanged = true
        } else if (isDirectory && kLower.startsWith(`${oldNormLower}/`)) {
          nextModes[`${newNorm}${k.slice(oldNorm.length)}`] = v
          modesChanged = true
        } else {
          nextModes[k] = v
        }
      }
      if (modesChanged) noteViewModes = nextModes
    }
  }

  function resolveDropTargetDirectory(targetItem) {
    if (!workspace?.path) return null
    if (!targetItem) return workspace.path
    if (targetItem.type === 'directory') return targetItem.path
    return getParentDirPath(targetItem.path) || workspace.path
  }

  function isValidFileDrop(sourceItem, targetDirPath) {
    if (!sourceItem || sourceItem.type !== 'file' || !targetDirPath) return false
    const sourceParent = normalizeSlashes(getParentDirPath(sourceItem.path)).toLowerCase()
    const targetNorm = normalizeSlashes(targetDirPath).toLowerCase()
    return Boolean(targetNorm && sourceParent !== targetNorm)
  }

  function handleTreeDragStart(_e, item) {
    closeTreeContextMenu()
    draggedTreeItem = item
    dropTargetDirPath = null
  }

  function handleTreeDragEnd() {
    draggedTreeItem = null
    dropTargetDirPath = null
  }

  function handleTreeDragOver(_e, targetItem) {
    if (!draggedTreeItem) return
    const candidateDir = resolveDropTargetDirectory(targetItem)
    dropTargetDirPath = isValidFileDrop(draggedTreeItem, candidateDir) ? candidateDir : null
  }

  function handleTreeDragLeave(_e, targetItem) {
    const candidateDir = resolveDropTargetDirectory(targetItem)
    if (dropTargetDirPath === candidateDir) {
      dropTargetDirPath = null
    }
  }

  async function handleTreeDrop(_e, targetItem) {
    const source = draggedTreeItem
    const targetDir = resolveDropTargetDirectory(targetItem)
    draggedTreeItem = null
    dropTargetDirPath = null
    if (!source || !workspace?.path || !isValidFileDrop(source, targetDir)) return

    try {
      if (activeNotePath === source.path) {
        await noteEditorRef?.flushSave?.()
      }
      const res = await window.api?.workspace?.moveEntry({
        workspacePath: workspace.path,
        sourcePath: source.path,
        targetDirPath: targetDir
      })
      if (res?.moved) {
        invalidateEmbedAssetCache(workspace.path)
        syncMovedOrRenamedPaths({
          oldPath: res.oldPath,
          newPath: res.newPath,
          oldRelativePath: res.oldRelativePath,
          newRelativePath: res.newRelativePath,
          newFileName: res.fileName,
          isDirectory: res.isDirectory
        })
        syncWorkspaceDataSnapshot(res)
        onNotify('File dipindahkan', `${res.fileName} dipindahkan ke ${res.newRelativePath}`)
      }
    } catch (err) {
      onNotify('Gagal memindahkan file', err?.message || 'Tidak dapat memindahkan file.')
    }
  }

  function handleTreeRootDragOver(e) {
    if (!draggedTreeItem || !workspace?.path) return
    e.preventDefault()
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move'
    }
    dropTargetDirPath = isValidFileDrop(draggedTreeItem, workspace.path) ? workspace.path : null
  }

  function handleTreeRootDragLeave(e) {
    if (e.currentTarget && !e.currentTarget.contains(e.relatedTarget)) {
      if (dropTargetDirPath === workspace?.path) {
        dropTargetDirPath = null
      }
    }
  }

  async function handleTreeRootDrop(e) {
    if (!draggedTreeItem || !workspace?.path) return
    e.preventDefault()
    await handleTreeDrop(e, null)
  }

  function handleTabBarWheel(e) {
    const el = e.currentTarget
    if (!el || el.scrollWidth <= el.clientWidth) return
    const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (rawDelta !== 0) {
      e.preventDefault()
      const multiplier = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? el.clientWidth : 1
      el.scrollLeft += rawDelta * multiplier
    }
  }

  async function activateWorkspaceTab(tab) {
    if (!tab) return
    if (
      (activeMainPane === 'note' || activeMainPane === 'skill') &&
      !(
        tab.kind === activeMainPane &&
        ((tab.kind === 'note' && tab.path === activeNotePath) ||
          (tab.kind === 'skill' && tab.skillId === activeSkillId))
      )
    ) {
      await noteEditorRef?.flushSave?.()
    }
    if (
      activeMainPane === 'roadmap' &&
      (tab.kind !== 'roadmap' || tab.fieldName !== activeRoadmapField)
    ) {
      fieldRoadmapRef?.flushPendingPersist?.()
    }
    if (
      activeMainPane === 'practice-item' &&
      (tab.kind !== 'practice-item' || tab.path !== activePracticePath)
    ) {
      await flushActiveCodingPracticeSave()
    }
    isAiChatExpanded = false
    if (tab.kind === 'note') {
      activeNotePath = tab.path
      activeMainPane = 'note'
    } else if (tab.kind === 'skill') {
      activeSkillId = tab.skillId
      activeMainPane = 'skill'
    } else if (tab.kind === 'roadmap') {
      activeRoadmapField = tab.fieldName
      activeMainPane = 'roadmap'
    } else if (tab.kind === 'practice') {
      activeMainPane = 'practice'
    } else if (tab.kind === 'practice-item') {
      activePracticePath = tab.path
      activeMainPane = 'practice-item'
    } else if (tab.kind === 'acp-registry') {
      activeMainPane = 'acp-registry'
    }
  }

  function activateFallbackTabAfterClose(closedIdx, nextTabs) {
    if (nextTabs.length > 0) {
      const nextIdx = Math.min(Math.max(closedIdx, 0), nextTabs.length - 1)
      const fallback = nextTabs[nextIdx]
      if (fallback.kind === 'note') {
        activeNotePath = fallback.path
        activeMainPane = 'note'
      } else if (fallback.kind === 'skill') {
        activeSkillId = fallback.skillId
        activeMainPane = 'skill'
      } else if (fallback.kind === 'roadmap') {
        activeRoadmapField = fallback.fieldName
        activeMainPane = 'roadmap'
      } else if (fallback.kind === 'practice') {
        activeMainPane = 'practice'
      } else if (fallback.kind === 'practice-item') {
        activePracticePath = fallback.path
        activeMainPane = 'practice-item'
      } else if (fallback.kind === 'acp-registry') {
        activeMainPane = 'acp-registry'
      }
    } else {
      activeNotePath = null
      activePracticePath = null
      activeSkillId = null
      activeRoadmapField = null
      activeMainPane = 'graph'
    }
  }

  export async function openSkillTab({ workspacePath: targetWsPath = '', skillId = '' } = {}) {
    if (!workspace?.path || !skillId) return
    if (targetWsPath && targetWsPath.toLowerCase() !== workspace.path.toLowerCase()) return
    await noteEditorRef?.flushSave?.()
    fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false
    try {
      const res = await window.api?.settings?.readSkillFile({
        workspacePath: workspace.path,
        skillId
      })
      if (!res?.skill) return
      const s = res.skill
      const nextTab = {
        id: `skill:${s.id}`,
        kind: 'skill',
        path: `skill:${s.id}`,
        skillId: s.id,
        fileName: `/${s.id}`,
        title: s.name || s.id,
        skillData: s,
        content: res.content || '',
        isDirty: false
      }
      const existingIdx = workspaceTabs.findIndex(
        (t) => t.kind === 'skill' && t.skillId === s.id
      )
      if (existingIdx !== -1) {
        const nextTabs = [...workspaceTabs]
        const prev = nextTabs[existingIdx]
        nextTabs[existingIdx] = {
          ...prev,
          ...nextTab,
          content: prev.isDirty ? prev.content : nextTab.content,
          isDirty: prev.isDirty
        }
        workspaceTabs = nextTabs
      } else {
        workspaceTabs = [...workspaceTabs, nextTab]
      }
      activeSkillId = s.id
      activeMainPane = 'skill'
    } catch (err) {
      onNotify('Gagal membuka skill', err?.message || 'Definisi skill tidak dapat dimuat.')
    }
  }

  async function closeSkillTab(skillId, e) {
    e?.stopPropagation()
    const isCurrentSkill = activeMainPane === 'skill' && skillId === activeSkillId
    if (isCurrentSkill) {
      await noteEditorRef?.flushSave?.()
    }
    const idx = workspaceTabs.findIndex((t) => t.kind === 'skill' && t.skillId === skillId)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'skill' && t.skillId === skillId))
    workspaceTabs = nextTabs
    if (activeSkillId === skillId) {
      const nextSkill = nextTabs.find((t) => t.kind === 'skill')
      activeSkillId = nextSkill ? nextSkill.skillId : null
    }
    if (isCurrentSkill) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  function handleSkillSaved({ previousPath, note }) {
    if (!note) return
    const nextSkillId = note.skillId || note.skillData?.id
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'skill' && (t.path === previousPath || t.path === note.path || t.skillId === nextSkillId)
        ? {
            ...t,
            id: `skill:${nextSkillId}`,
            path: `skill:${nextSkillId}`,
            skillId: nextSkillId,
            fileName: `/${nextSkillId}`,
            title: note.title || nextSkillId,
            skillData: note.skillData || t.skillData,
            content: note.content ?? t.content,
            isDirty: false
          }
        : t
    )
    if (`skill:${activeSkillId}` === previousPath || activeSkillId === nextSkillId) {
      activeSkillId = nextSkillId
    }
  }

  function handleSkillDirtyChange(tabPath, dirty) {
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'skill' && t.path === tabPath ? { ...t, isDirty: dirty } : t
    )
  }

  function handleSkillDraftChange(tabPath, content, lastSavedContent) {
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'skill' && t.path === tabPath
        ? {
            ...t,
            content,
            lastSavedContent: t.lastSavedContent ?? lastSavedContent,
            isDirty: true
          }
        : t
    )
  }

  function handleSkillDeleted({ deletedPath }) {
    const idx = workspaceTabs.findIndex((t) => t.kind === 'skill' && t.path === deletedPath)
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'skill' && t.path === deletedPath))
    workspaceTabs = nextTabs
    const wasActive = activeMainPane === 'skill' && `skill:${activeSkillId}` === deletedPath
    if (`skill:${activeSkillId}` === deletedPath) {
      const nextSkill = nextTabs.find((t) => t.kind === 'skill')
      activeSkillId = nextSkill ? nextSkill.skillId : null
    }
    if (wasActive) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
    onNotify('Skill dihapus', 'Definisi skill telah dihapus dari workspace.')
  }

  async function flushActiveCodingPracticeSave() {
    if (activeMainPane === 'practice-item' && activePracticePath) {
      try {
        await codingWorkspaceRefs[activePracticePath]?.flushSave?.()
      } catch {
        // Abaikan error flush coding draft
      }
    }
  }

  export async function openPracticeTab() {
    await noteEditorRef?.flushSave?.()
    fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false
    practiceHubRef?.clearActiveItem?.()
    if (!workspaceTabs.some((t) => t.kind === 'practice')) {
      workspaceTabs = [
        ...workspaceTabs,
        { id: 'practice', kind: 'practice', title: 'Latihan' }
      ]
    }
    activeMainPane = 'practice'
  }

  function closePracticeTab(e) {
    e?.stopPropagation()
    const idx = workspaceTabs.findIndex((t) => t.kind === 'practice')
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => t.kind !== 'practice')
    workspaceTabs = nextTabs
    if (activeMainPane === 'practice') {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  export async function openPracticeItemTab(filePathOrItem) {
    if (!workspace?.path || !filePathOrItem) return
    const prefetchedDoc =
      typeof filePathOrItem === 'object' && filePathOrItem?.path ? filePathOrItem : null
    const targetPath = prefetchedDoc ? prefetchedDoc.path : String(filePathOrItem || '').trim()
    if (!targetPath) return

    await noteEditorRef?.flushSave?.()
    fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false

    const targetNorm = normalizeSlashes(targetPath).toLowerCase()
    const existingIdx = workspaceTabs.findIndex(
      (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (existingIdx !== -1) {
      const existing = workspaceTabs[existingIdx]
      if (prefetchedDoc) {
        const nextTabs = [...workspaceTabs]
        nextTabs[existingIdx] = {
          ...existing,
          title: prefetchedDoc.meta?.title || existing.title || 'Latihan',
          category: prefetchedDoc.category || existing.category || 'questions',
          language: prefetchedDoc.meta?.language || '',
          codingMode: prefetchedDoc.spec?.codingMode || existing.codingMode || '',
          item: prefetchedDoc
        }
        workspaceTabs = nextTabs
      }
      activePracticePath = existing.path
      activeMainPane = 'practice-item'
      return
    }

    if (!window.api?.practice?.read && !prefetchedDoc) return
    try {
      const doc =
        prefetchedDoc ||
        (await window.api.practice.read({
          workspacePath: workspace.path,
          filePath: targetPath
        }))
      if (!doc?.path) return
      const docNorm = normalizeSlashes(doc.path).toLowerCase()
      const raceIdx = workspaceTabs.findIndex(
        (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === docNorm
      )
      const nextTab = {
        id: `practice-item:${doc.path}`,
        kind: 'practice-item',
        path: doc.path,
        relativePath: doc.relativePath || '',
        title: doc.meta?.title || 'Latihan',
        category: doc.category || 'questions',
        language: doc.meta?.language || '',
        codingMode: doc.spec?.codingMode || '',
        item: doc
      }
      if (raceIdx !== -1) {
        const nextTabs = [...workspaceTabs]
        nextTabs[raceIdx] = nextTab
        workspaceTabs = nextTabs
      } else {
        workspaceTabs = [...workspaceTabs, nextTab]
      }
      activePracticePath = doc.path
      activeMainPane = 'practice-item'
    } catch (err) {
      onNotify('Gagal membuka latihan', err?.message || 'Berkas latihan tidak dapat dimuat.')
    }
  }

  async function closePracticeItemTab(tabPath, e) {
    e?.stopPropagation()
    const isCurrent =
      activeMainPane === 'practice-item' &&
      normalizeSlashes(activePracticePath).toLowerCase() === normalizeSlashes(tabPath).toLowerCase()
    if (isCurrent) {
      try {
        await codingWorkspaceRefs[tabPath]?.flushSave?.()
      } catch {
        // Abaikan error flush saat menutup tab latihan
      }
    }
    const targetNorm = normalizeSlashes(tabPath).toLowerCase()
    const idx = workspaceTabs.findIndex(
      (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (idx === -1) return
    const removedTab = workspaceTabs[idx]
    const nextTabs = workspaceTabs.filter(
      (t) => !(t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm)
    )
    workspaceTabs = nextTabs
    delete codingWorkspaceRefs[removedTab.path]
    if (
      activePracticePath &&
      normalizeSlashes(activePracticePath).toLowerCase() === targetNorm
    ) {
      const nextPractice = nextTabs.find((t) => t.kind === 'practice-item')
      activePracticePath = nextPractice ? nextPractice.path : null
    }
    if (isCurrent) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  function handlePracticeItemUpdated(nextItem, nextList) {
    if (nextItem?.path) {
      const targetNorm = normalizeSlashes(nextItem.path).toLowerCase()
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
          ? {
              ...t,
              title: nextItem.meta?.title || t.title || 'Latihan',
              category: nextItem.category || t.category || 'questions',
              language: nextItem.meta?.language || '',
              codingMode: nextItem.spec?.codingMode || t.codingMode || '',
              item: nextItem
            }
          : t
      )
    }
    if (Array.isArray(nextList)) {
      practiceHubRef?.syncList?.(nextList)
    } else {
      practiceHubRef?.refreshList?.()
    }
    refreshWorkspaceRoadmapsAndTree()
  }

  function handlePracticeItemDeleted(deletedPath) {
    if (!deletedPath) return
    const targetNorm = normalizeSlashes(deletedPath).toLowerCase()
    const idx = workspaceTabs.findIndex(
      (t) => t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm
    )
    if (idx === -1) return
    const removedTab = workspaceTabs[idx]
    const wasCurrent =
      activeMainPane === 'practice-item' &&
      activePracticePath &&
      normalizeSlashes(activePracticePath).toLowerCase() === targetNorm
    const nextTabs = workspaceTabs.filter(
      (t) => !(t.kind === 'practice-item' && normalizeSlashes(t.path).toLowerCase() === targetNorm)
    )
    workspaceTabs = nextTabs
    delete codingWorkspaceRefs[removedTab.path]
    if (
      activePracticePath &&
      normalizeSlashes(activePracticePath).toLowerCase() === targetNorm
    ) {
      const nextPractice = nextTabs.find((t) => t.kind === 'practice-item')
      activePracticePath = nextPractice ? nextPractice.path : null
    }
    if (wasCurrent) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  export async function openAcpRegistryTab() {
    await noteEditorRef?.flushSave?.()
    fieldRoadmapRef?.flushPendingPersist?.()
    await flushActiveCodingPracticeSave()
    isAiChatExpanded = false
    if (!workspaceTabs.some((t) => t.kind === 'acp-registry')) {
      workspaceTabs = [...workspaceTabs, { id: 'acp-registry', kind: 'acp-registry' }]
    }
    activeMainPane = 'acp-registry'
  }

  function closeAcpRegistryTab(e) {
    e?.stopPropagation()
    const idx = workspaceTabs.findIndex((t) => t.kind === 'acp-registry')
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => t.kind !== 'acp-registry')
    workspaceTabs = nextTabs
    if (activeMainPane === 'acp-registry') {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  function closeRoadmapTab(fieldName, e) {
    e?.stopPropagation()
    const isCurrentRoadmap = activeMainPane === 'roadmap' && activeRoadmapField === fieldName
    if (isCurrentRoadmap) {
      fieldRoadmapRef?.flushPendingPersist?.()
    }
    const idx = workspaceTabs.findIndex((t) => t.kind === 'roadmap' && t.fieldName === fieldName)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter(
      (t) => !(t.kind === 'roadmap' && t.fieldName === fieldName)
    )
    workspaceTabs = nextTabs
    if (activeRoadmapField === fieldName) {
      const nextRoadmap = nextTabs.find((t) => t.kind === 'roadmap')
      activeRoadmapField = nextRoadmap ? nextRoadmap.fieldName : null
    }
    if (isCurrentRoadmap) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  async function closeNoteTab(tabPath, e) {
    e?.stopPropagation()
    const isCurrentNote = activeMainPane === 'note' && tabPath === activeNotePath
    if (isCurrentNote) {
      await noteEditorRef?.flushSave?.()
    }
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === tabPath)
    if (idx === -1) return
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'note' && t.path === tabPath))
    workspaceTabs = nextTabs

    if (activeNotePath === tabPath) {
      const nextNote = nextTabs.find((t) => t.kind === 'note')
      activeNotePath = nextNote ? nextNote.path : null
    }
    if (isCurrentNote) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
  }

  function handleNoteSaved({ previousPath, note, workspaceData }) {
    if (note) {
      if (
        previousPath &&
        note.path &&
        normalizeSlashes(previousPath).toLowerCase() !== normalizeSlashes(note.path).toLowerCase()
      ) {
        invalidateEmbedAssetCache(workspace?.path)
        const existingMode = findNoteModeEntry(previousPath)
        if (existingMode?.mode) {
          removeRememberedNoteModesForPath(previousPath)
          setRememberedNoteMode(note.path, existingMode.mode, { updateLast: false })
        }
      }
      workspaceTabs = workspaceTabs.map((t) =>
        t.kind === 'note' && (t.path === previousPath || t.path === note.path)
          ? {
              ...t,
              id: `note:${note.path}`,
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
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'note' && t.path === tabPath
        ? { ...t, isDirty: dirty, isPreview: dirty ? false : t.isPreview }
        : t
    )
  }

  function handleNoteDraftChange(tabPath, content, lastSavedContent) {
    workspaceTabs = workspaceTabs.map((t) =>
      t.kind === 'note' && t.path === tabPath
        ? {
            ...t,
            content,
            lastSavedContent: t.lastSavedContent ?? lastSavedContent,
            isDirty: true,
            isPreview: false
          }
        : t
    )
  }

  function handleNoteDeleted({ deletedPath, workspaceData }) {
    invalidateEmbedAssetCache(workspace?.path)
    removeRememberedNoteModesForPath(deletedPath)
    const idx = workspaceTabs.findIndex((t) => t.kind === 'note' && t.path === deletedPath)
    const nextTabs = workspaceTabs.filter((t) => !(t.kind === 'note' && t.path === deletedPath))
    workspaceTabs = nextTabs
    const wasActive = activeMainPane === 'note' && activeNotePath === deletedPath
    if (activeNotePath === deletedPath) {
      const nextNote = nextTabs.find((t) => t.kind === 'note')
      activeNotePath = nextNote ? nextNote.path : null
    }
    if (wasActive) {
      activateFallbackTabAfterClose(idx, nextTabs)
    }
    if (workspaceData) {
      syncWorkspaceDataSnapshot(workspaceData)
    }
    onNotify('Catatan dihapus', 'File catatan telah dihapus dari workspace.')
  }

  function openTreeContextMenu(e, item = null) {
    e.preventDefault()
    e.stopPropagation()
    const menuW = 228
    const menuH = item?.type === 'directory' ? 244 : item ? 276 : 136
    const x = Math.min(Math.max(8, e.clientX), Math.max(8, window.innerWidth - menuW - 8))
    const y = Math.min(Math.max(8, e.clientY), Math.max(8, window.innerHeight - menuH - 8))
    if (item) {
      selectedTreePath = item.relativePath || null
    }
    treeContextMenu = {
      visible: true,
      x,
      y,
      item
    }
  }

  function closeTreeContextMenu() {
    if (treeContextMenu.visible) {
      treeContextMenu = { visible: false, x: 0, y: 0, item: null }
    }
  }

  function handleStartTreeRename(item) {
    if (!item) return
    closeTreeContextMenu()
    selectedTreePath = item.relativePath || null
    renamingTreePath = item.relativePath || null
  }

  function handleCancelTreeRename() {
    renamingTreePath = null
  }

  async function handleCommitTreeRename(item, nextName) {
    renamingTreePath = null
    if (!item || !workspace?.path) return
    const clean = String(nextName || '').trim()
    if (!clean || clean === item.name) return

    try {
      if (activeNotePath === item.path) {
        await noteEditorRef?.flushSave?.()
      }
      const res = await window.api?.workspace?.renameEntry({
        workspacePath: workspace.path,
        targetPath: item.path,
        newName: clean
      })
      if (res?.renamed) {
        invalidateEmbedAssetCache(workspace.path)
        syncMovedOrRenamedPaths({
          oldPath: res.oldPath,
          newPath: res.newPath,
          oldRelativePath: res.oldRelativePath,
          newRelativePath: res.newRelativePath,
          newFileName: res.fileName,
          isDirectory: res.isDirectory
        })
        syncWorkspaceDataSnapshot(res)
        onNotify('Nama diubah', `${item.name} diubah menjadi ${res.fileName}`)
      }
    } catch (err) {
      onNotify('Gagal mengubah nama', err?.message || 'Nama file atau folder tidak valid.')
    }
  }

  async function handleDuplicateTreeFile(item) {
    closeTreeContextMenu()
    if (!item || item.type !== 'file' || !workspace?.path) return
    try {
      const res = await window.api?.workspace?.duplicateFile({
        workspacePath: workspace.path,
        filePath: item.path
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.relativePath) {
          selectedTreePath = res.relativePath
        }
        onNotify('File diduplikasi', res.relativePath || res.fileName)
      }
    } catch (err) {
      onNotify('Gagal menduplikasi file', err?.message || 'Tidak dapat menyalin file.')
    }
  }

  async function handleCopyTreeRelativePath(item) {
    closeTreeContextMenu()
    if (!item?.relativePath) return
    try {
      await navigator.clipboard?.writeText(item.relativePath)
      onNotify('Path disalin', item.relativePath)
    } catch {
      onNotify('Gagal menyalin path', 'Papan klip tidak dapat diakses.')
    }
  }

  async function handleRevealTreeEntryInExplorer(item) {
    closeTreeContextMenu()
    if (!workspace?.path) return
    try {
      await window.api?.workspace?.revealInExplorer({
        workspacePath: workspace.path,
        targetPath: item?.path || workspace.path
      })
    } catch (err) {
      onNotify('Gagal membuka Explorer', err?.message || 'Lokasi tidak ditemukan.')
    }
  }

  function requestDeleteTreeEntry(item) {
    closeTreeContextMenu()
    if (!item) return
    pendingDeleteTreeItem = item
  }

  async function confirmDeleteTreeEntry() {
    const item = pendingDeleteTreeItem
    if (!item || !workspace?.path || isDeletingTreeItem) return
    isDeletingTreeItem = true
    try {
      const res = await window.api?.workspace?.deleteEntry({
        workspacePath: workspace.path,
        targetPath: item.path
      })
      if (res) {
        const delNorm = normalizeSlashes(res.deletedPath || item.path)
        const delRelNorm = normalizeSlashes(res.deletedRelativePath || item.relativePath)
        const isDir = Boolean(res.isDirectory)

        const remainingTabs = workspaceTabs.filter((t) => {
          if (t.kind !== 'note' && t.kind !== 'practice-item') return true
          const tNorm = normalizeSlashes(t.path)
          return isDir ? tNorm !== delNorm && !tNorm.startsWith(`${delNorm}/`) : tNorm !== delNorm
        })
        if (remainingTabs.length !== workspaceTabs.length) {
          const activeNoteWasRemoved =
            activeNotePath &&
            !remainingTabs.some((t) => t.kind === 'note' && t.path === activeNotePath)
          const activePracticeWasRemoved =
            activePracticePath &&
            !remainingTabs.some((t) => t.kind === 'practice-item' && t.path === activePracticePath)
          if (activePracticeWasRemoved) {
            delete codingWorkspaceRefs[activePracticePath]
          }
          workspaceTabs = remainingTabs
          if (activeNoteWasRemoved) {
            if (activeMainPane === 'note') {
              activateFallbackTabAfterClose(0, remainingTabs)
            } else {
              const nextNote = remainingTabs.find((t) => t.kind === 'note')
              activeNotePath = nextNote ? nextNote.path : null
            }
          }
          if (activePracticeWasRemoved) {
            if (activeMainPane === 'practice-item') {
              activateFallbackTabAfterClose(0, remainingTabs)
            } else {
              const nextPractice = remainingTabs.find((t) => t.kind === 'practice-item')
              activePracticePath = nextPractice ? nextPractice.path : null
            }
          }
        }

        if (
          selectedTreePath &&
          (normalizeSlashes(selectedTreePath) === delRelNorm ||
            (isDir && normalizeSlashes(selectedTreePath).startsWith(`${delRelNorm}/`)))
        ) {
          selectedTreePath = null
        }
        if (isDir && delRelNorm) {
          expandedTreeFolders = expandedTreeFolders.filter(
            (dir) => dir !== delRelNorm && !dir.startsWith(`${delRelNorm}/`)
          )
        }
        removeRememberedNoteModesForPath(delNorm, { isDirectory: isDir })
        invalidateEmbedAssetCache(workspace.path)

        syncWorkspaceDataSnapshot(res)
        pendingDeleteTreeItem = null
        onNotify(
          isDir ? 'Folder dihapus' : 'File dihapus',
          `"${item.name}" telah dihapus dari workspace.`
        )
      }
    } catch (err) {
      onNotify('Gagal menghapus', err?.message || 'Tidak dapat menghapus item.')
    } finally {
      isDeletingTreeItem = false
    }
  }

  async function openNewFolderModal(parentDirItem = null) {
    closeTreeContextMenu()
    newFolderModal = {
      open: true,
      parentDirPath: parentDirItem?.path || workspace?.path || '',
      parentLabel: parentDirItem?.relativePath || '/',
      name: '',
      error: '',
      isSubmitting: false
    }
    await tick()
    newFolderInputEl?.focus()
  }

  async function submitNewFolderModal(e) {
    e?.preventDefault()
    if (!workspace?.path || newFolderModal.isSubmitting) return
    const cleanName = newFolderModal.name.trim()
    if (!cleanName) {
      newFolderModal = { ...newFolderModal, error: 'Nama folder wajib diisi.' }
      newFolderInputEl?.focus()
      return
    }
    newFolderModal = { ...newFolderModal, isSubmitting: true, error: '' }
    try {
      const res = await window.api?.workspace?.createFolder({
        workspacePath: workspace.path,
        parentDirPath: newFolderModal.parentDirPath || workspace.path,
        folderName: cleanName
      })
      if (res) {
        syncWorkspaceDataSnapshot(res)
        if (res.relativePath) {
          selectedTreePath = res.relativePath
          const parentFolder = normalizeTreeFolderKey(res.relativePath.split('/').slice(0, -1).join('/'))
          if (parentFolder) toggleTreeFolder(parentFolder, true)
        }
        newFolderModal = {
          open: false,
          parentDirPath: '',
          parentLabel: '',
          name: '',
          error: '',
          isSubmitting: false
        }
        onNotify('Folder dibuat', res.relativePath || cleanName)
      }
    } catch (err) {
      newFolderModal = {
        ...newFolderModal,
        isSubmitting: false,
        error: err?.message || 'Gagal membuat folder baru.'
      }
    }
  }

  function handleWorkspaceKeydown(e) {
    if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
      if (pendingNewNote && !isCreatingNote) {
        e.preventDefault()
        cancelInlineCreateNote()
        return
      }
    }
    if (e.key === 'Escape') {
      if (threadMenuOpenId) {
        threadMenuOpenId = null
        return
      }
      if (renamingThreadId) {
        cancelRenameThread()
        return
      }
      if (activeGraphPopover) {
        activeGraphPopover = null
        return
      }
      if (treeContextMenu.visible) {
        closeTreeContextMenu()
        return
      }
      if (pendingDeleteTreeItem && !isDeletingTreeItem) {
        pendingDeleteTreeItem = null
        return
      }
      if (newFolderModal.open && !newFolderModal.isSubmitting) {
        newFolderModal = { ...newFolderModal, open: false }
        return
      }
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-note'])) {
      e.preventDefault()
      startInlineCreateNote()
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-folder'])) {
      e.preventDefault()
      openNewFolderModal(null)
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-file-tree'])) {
      e.preventDefault()
      handleToggleFileTree()
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-graph-view'])) {
      e.preventDefault()
      handleActivityRailClick('graph-view')
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-library'])) {
      e.preventDefault()
      handleActivityRailClick('topic-menu')
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-practice'])) {
      e.preventDefault()
      handleActivityRailClick('practice')
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-ai-chat'])) {
      e.preventDefault()
      handleAiChatRailClick()
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['toggle-threads'])) {
      e.preventDefault()
      handleThreadsRailClick()
      return
    }
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['new-ai-thread'])) {
      e.preventDefault()
      startFreshThreadFromSidebar()
      return
    }
    if (activeMainPane === 'graph') {
      if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-zoom-in'])) {
        e.preventDefault()
        scale = Math.min(2.4, scale * 1.15)
        return
      }
      if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-zoom-out'])) {
        e.preventDefault()
        scale = Math.max(0.35, scale * 0.85)
        return
      }
      if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['graph-reset-view'])) {
        e.preventDefault()
        resetCameraView()
        return
      }
    }
  }

  async function handleActivityRailClick(actionId) {
    if (actionId === 'graph-view') {
      await noteEditorRef?.flushSave?.()
      fieldRoadmapRef?.flushPendingPersist?.()
      await flushActiveCodingPracticeSave()
      isAiChatExpanded = false
      activeMainPane = 'graph'
    } else if (actionId === 'file-tree') {
      handleToggleFileTree()
    } else if (actionId === 'topic-menu') {
      await noteEditorRef?.flushSave?.()
      fieldRoadmapRef?.flushPendingPersist?.()
      await flushActiveCodingPracticeSave()
      isAiChatExpanded = false
      if (activeMainPane === 'field-menu') {
        activeMainPane = 'graph'
      } else {
        activeMainPane = 'field-menu'
        refreshWorkspaceRoadmapsAndTree()
      }
    } else if (actionId === 'practice') {
      isAiChatExpanded = false
      await openPracticeTab()
    }
  }

  let loadThreadsSeq = 0

  async function loadWorkspaceThreads() {
    const targetWs = workspace?.path
    const reqSeq = ++loadThreadsSeq
    if (!targetWs) {
      workspaceThreads = []
      isLoadingThreads = false
      return
    }
    isLoadingThreads = true
    try {
      const list = await window.api?.ai?.listThreads?.(targetWs)
      if (reqSeq !== loadThreadsSeq || workspace?.path !== targetWs) return
      workspaceThreads = Array.isArray(list) ? list : []
    } catch {
      if (reqSeq !== loadThreadsSeq || workspace?.path !== targetWs) return
      workspaceThreads = []
    } finally {
      if (reqSeq === loadThreadsSeq && workspace?.path === targetWs) {
        isLoadingThreads = false
      }
    }
  }

  async function persistWorkspaceAiDefaults(
    nextModel = selectedModel,
    nextThinking = selectedThinking
  ) {
    if (!workspace?.path) return
    try {
      await window.api?.workspace?.saveAiDefaults?.({
        workspacePath: workspace.path,
        model: nextModel,
        thinkingLevel: nextThinking
      })
    } catch {
      // Abaikan kegagalan penyimpanan diam-diam di luar Electron
    }
  }

  function closeAiChatPanel() {
    isChatPanelOpen = false
    isAiChatExpanded = false
    if (isDraftingNewThread && !aiChatRef?.getActiveThreadId?.()) {
      isDraftingNewThread = false
      aiChatRef?.cancelDraftThread?.()
    }
  }

  function closeConflictingPanelsOnSide(side, keepPanel) {
    if (side === 'left') {
      if (keepPanel !== 'file-tree') isFileTreeOpen = false
      if (keepPanel !== 'chat' && chatButtonPosition === 'left') closeAiChatPanel()
      if (keepPanel !== 'threads' && threadButtonPosition === 'left') isThreadsPanelOpen = false
    } else if (side === 'right') {
      if (keepPanel !== 'chat' && chatButtonPosition === 'right') closeAiChatPanel()
      if (keepPanel !== 'threads' && threadButtonPosition === 'right') isThreadsPanelOpen = false
    }
  }

  function handleToggleFileTree() {
    if (isFileTreeOpen) {
      isFileTreeOpen = false
      return
    }
    if (isLeftExpandedChat) isAiChatExpanded = false
    closeConflictingPanelsOnSide('left', 'file-tree')
    isFileTreeOpen = true
  }

  async function ensureLastOpenedChatThreadLoaded() {
    if (workspaceThreads.length === 0 && workspace?.path) {
      await loadWorkspaceThreads()
    }
    const targetThreadId =
      activeAiThreadId && workspaceThreads.some((t) => t.id === activeAiThreadId)
        ? activeAiThreadId
        : workspaceThreads[0]?.id || null
    if (targetThreadId) {
      activeAiThreadId = targetThreadId
      await tick()
      if (aiChatRef?.getActiveThreadId?.() !== targetThreadId) {
        await aiChatRef?.openThreadById?.(targetThreadId)
      }
    }
    return targetThreadId
  }

  // Menekan tombol "Chat AI" membuka/menutup panel Chat AI pada chat terakhir yang dibuka
  async function handleAiChatRailClick() {
    if (isChatPanelOpen) {
      closeAiChatPanel()
      return
    }
    isDraftingNewThread = false
    isAiChatExpanded = false
    closeConflictingPanelsOnSide(chatButtonPosition, 'chat')
    isChatPanelOpen = true
    await tick()
    if (!isDraftingNewThread) {
      await ensureLastOpenedChatThreadLoaded()
    }
  }

  // Menekan tombol "Semua Thread" membuka/menutup panel daftar thread pada sisi sesuai setelan
  function handleThreadsRailClick() {
    if (isThreadsPanelOpen && !isAiChatExpanded) {
      isThreadsPanelOpen = false
      return
    }
    confirmDeleteThreadId = null
    threadMenuOpenId = null
    renamingThreadId = null
    renamingThreadTitle = ''
    isAiChatExpanded = false
    closeConflictingPanelsOnSide(threadButtonPosition, 'threads')
    isThreadsPanelOpen = true
    loadWorkspaceThreads()
  }

  async function openThreadFromSidebar(threadId) {
    if (!threadId) return
    confirmDeleteThreadId = null
    threadMenuOpenId = null
    renamingThreadId = null
    renamingThreadTitle = ''
    isDraftingNewThread = false
    isAiChatExpanded = false
    closeConflictingPanelsOnSide(chatButtonPosition, 'chat')
    isChatPanelOpen = true
    await tick()
    await aiChatRef?.openThreadById?.(threadId)
  }

  async function startFreshThreadFromSidebar() {
    confirmDeleteThreadId = null
    threadMenuOpenId = null
    renamingThreadId = null
    renamingThreadTitle = ''
    isDraftingNewThread = true
    isAiChatExpanded = false
    closeConflictingPanelsOnSide(chatButtonPosition, 'chat')
    isChatPanelOpen = true
    await tick()
    await aiChatRef?.startFreshIdleThread?.()
  }

  async function startRenameThread(thread) {
    if (!thread?.id) return
    threadMenuOpenId = null
    confirmDeleteThreadId = null
    renamingThreadId = thread.id
    renamingThreadTitle = thread.title || ''
    await tick()
    threadRenameInputEl?.focus?.()
    threadRenameInputEl?.select?.()
  }

  function cancelRenameThread() {
    renamingThreadId = null
    renamingThreadTitle = ''
  }

  async function commitRenameThread(threadId) {
    if (!workspace?.path || !threadId) {
      cancelRenameThread()
      return
    }
    const cleanTitle = renamingThreadTitle.replace(/\s+/g, ' ').trim()
    if (!cleanTitle) {
      cancelRenameThread()
      return
    }
    try {
      const res = await window.api?.ai?.renameThread?.({
        workspacePath: workspace.path,
        threadId,
        title: cleanTitle
      })
      if (res?.ok) {
        const finalTitle = res.title || cleanTitle
        workspaceThreads = workspaceThreads.map((t) =>
          t.id === threadId ? { ...t, title: finalTitle } : t
        )
        aiChatRef?.syncThreadTitle?.(threadId, finalTitle)
      }
    } catch {
      // Abaikan kegagalan ganti nama
    } finally {
      cancelRenameThread()
    }
  }

  async function handleDeleteThreadFromSidebar(threadId) {
    if (!workspace?.path || !threadId) return
    try {
      await window.api?.ai?.deleteThread?.({ workspacePath: workspace.path, threadId })
      workspaceThreads = workspaceThreads.filter((t) => t.id !== threadId)
      if (renamingThreadId === threadId) {
        cancelRenameThread()
      }
      if (activeAiThreadId === threadId) {
        const nextThreadId = workspaceThreads[0]?.id || null
        activeAiThreadId = nextThreadId
        if (nextThreadId) {
          await aiChatRef?.openThreadById?.(nextThreadId)
        } else {
          aiChatRef?.clearActiveThread?.()
        }
      }
    } catch {
      // Abaikan kegagalan penghapusan
    } finally {
      confirmDeleteThreadId = null
      threadMenuOpenId = null
    }
  }

  function formatThreadRelativeTime(isoStr) {
    const ts = Date.parse(isoStr || '')
    if (!Number.isFinite(ts)) return ''
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
    if (diffSec < 60) return 'Baru saja'
    const diffMin = Math.floor(diffSec / 60)
    if (diffMin < 60) return `${diffMin} mnt`
    const diffHr = Math.floor(diffMin / 60)
    if (diffHr < 24) return `${diffHr} jam`
    const diffDay = Math.floor(diffHr / 24)
    if (diffDay < 7) return `${diffDay} hr`
    return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
  }

  // Canvas Mouse Interactions (Pan, Zoom, Node Drag)
  function handleCanvasWheel(e) {
    if (e.target instanceof Element && e.target.closest('[data-graph-overlay]')) {
      return
    }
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
    if (e.target instanceof Element && e.target.closest('[data-graph-overlay]')) {
      return
    }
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

  function handleGlobalMouseMove(e) {
    if (activeResizer === 'filetree') {
      const rightReserved = hasRightDockedPanel ? sidebarBudgetInfo.right : 0
      const maxWidth = Math.min(
        FILE_TREE_MAX_WIDTH,
        Math.max(FILE_TREE_MIN_WIDTH, sidebarBudgetInfo.totalBudget - rightReserved)
      )
      fileTreeWidth = Math.min(maxWidth, Math.max(FILE_TREE_MIN_WIDTH, e.clientX - RAIL_WIDTH))
      return
    }
    if (activeResizer === 'leftai') {
      const rightReserved = hasRightDockedPanel ? sidebarBudgetInfo.right : 0
      const maxWidth = Math.min(
        AI_SIDEBAR_MAX_WIDTH,
        Math.max(AI_SIDEBAR_MIN_WIDTH, sidebarBudgetInfo.totalBudget - rightReserved)
      )
      leftAiSidebarWidth = Math.min(maxWidth, Math.max(AI_SIDEBAR_MIN_WIDTH, e.clientX - RAIL_WIDTH))
      return
    }
    if (activeResizer === 'rightai') {
      const rightRailOffset = hasRightRailButtons ? RAIL_WIDTH : 0
      const leftReserved = hasLeftDockedPanel ? sidebarBudgetInfo.left : 0
      const maxWidth = Math.min(
        AI_SIDEBAR_MAX_WIDTH,
        Math.max(AI_SIDEBAR_MIN_WIDTH, sidebarBudgetInfo.totalBudget - leftReserved)
      )
      rightAiSidebarWidth = Math.min(
        maxWidth,
        Math.max(AI_SIDEBAR_MIN_WIDTH, viewportWidth - e.clientX - rightRailOffset)
      )
      return
    }

    if (draggedNodeId && canvasContainer) {
      if (
        !nodeDragOrigin.moved &&
        Math.hypot(e.clientX - nodeDragOrigin.x, e.clientY - nodeDragOrigin.y) > 4
      ) {
        nodeDragOrigin.moved = true
        if (simulation) {
          simulation.alphaTarget(0.25).restart()
        }
      }
      if (nodeDragOrigin.moved) {
        const node = simNodes.find((n) => n.id === draggedNodeId)
        if (node) {
          const rect = canvasContainer.getBoundingClientRect()
          const mouseX = e.clientX - rect.left
          const mouseY = e.clientY - rect.top
          const worldX = (mouseX - panX) / scale
          const worldY = (mouseY - panY) / scale
          node.fx = worldX
          node.fy = worldY
          node.x = worldX
          node.y = worldY
          scheduleGraphFrameSync()
        }
      }
      return
    }

    if (isPanning) {
      panX = e.clientX - panStart.x
      panY = e.clientY - panStart.y
    }
  }

  function handleGlobalMouseUp(options = {}) {
    const cancelled = Boolean(options?.cancelled)
    if (activeResizer) {
      activeResizer = null
    }
    if (draggedNodeId) {
      const node = simNodes.find((n) => n.id === draggedNodeId)
      const wasClick = !cancelled && !nodeDragOrigin.moved
      if (node) {
        node.fx = null
        node.fy = null
      }
      if (simulation && nodeDragOrigin.moved) {
        simulation.alphaTarget(0)
      }
      draggedNodeId = null
      if (wasClick && node?.field) {
        openFieldRoadmapPage(node.field, { focusNodeId: node.roadmapNodeId })
      }
    }
    isPanning = false
  }

  // Membuka sidebar Chat AI saat user mengirim prompt dari Floating Bar Graf Pemahaman
  async function handleCreateFieldSubmit({ text = '', mentions = [] } = {}) {
    const clean = String(text || '').trim()
    if (!clean) return

    isAiChatExpanded = false
    closeConflictingPanelsOnSide(chatButtonPosition, 'chat')
    isChatPanelOpen = true
    await tick()
    await ensureLastOpenedChatThreadLoaded()

    const hasInlineSkill = /(?:^|\s)\/[a-z0-9][a-z0-9_-]*/i.test(clean)
    const promptToSend = hasInlineSkill ? clean : `/create-field ${clean}`
    await aiChatRef?.dispatchPrompt?.(promptToSend, mentions)
  }

  // Membuat bidang kosong secara manual tanpa AI dari halaman Menu Bidang
  async function handleCreateEmptyFieldFromRoadmapMenu({ fieldName, description = '' } = {}) {
    const clean = String(fieldName || '').trim()
    if (!workspace?.path || !clean) {
      throw new Error('Nama bidang wajib diisi.')
    }
    const res = await window.api?.workspace?.createField({
      workspacePath: workspace.path,
      fieldName: clean,
      isEmpty: true,
      description: String(description || '').trim()
    })
    if (res) {
      syncWorkspaceDataSnapshot(res)
      onNotify(
        `Bidang "${res.createdField || clean}" dibuat`,
        'Bidang kosong siap disusun di Editor Roadmap.'
      )
      return res.createdField || clean
    }
    return clean
  }

  // Sinkronisasi Graf Pemahaman, File Tree, & Roadmaps ketika AI membuat bidang/catatan
  function handleAiWorkspaceDataUpdated({ workspaceData, linkedTopic, notifyTitle, notifySubtitle } = {}) {
    if (workspaceData) {
      fileTree = workspaceData.fileTree || fileTree
      fields = workspaceData.fields || fields
      rawNodes = workspaceData.nodes || rawNodes
      if (workspaceData.roadmaps) {
        roadmaps = workspaceData.roadmaps
      }
      applyFieldFilterToSimulation()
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
        field: payload.field || activeRoadmapField || (singleSelectedField || null),
        summary: payload.summary || ''
      })
      if (res) {
        fileTree = res.fileTree || fileTree
        fields = res.fields || fields
        rawNodes = res.nodes || rawNodes
        if (res.roadmaps) {
          roadmaps = res.roadmaps
        }
        applyFieldFilterToSimulation()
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
    applyFieldFilterToSimulation()
  }

  function sanitizeFolderName(rawName) {
    return String(rawName || '')
      .replace(/[<>:"/\\|?*]/g, '-')
      .trim()
  }

  async function handleDeleteField(fieldName) {
    const cleanField = String(fieldName || '').trim()
    if (!workspace?.path || !cleanField) return

    const res = await window.api?.workspace?.deleteField({
      workspacePath: workspace.path,
      fieldName: cleanField
    })

    const lowerField = cleanField.toLowerCase()

    const shouldCloseTab = (tab) => {
      if (tab.kind === 'roadmap') {
        return String(tab.fieldName || '').trim().toLowerCase() === lowerField
      }
      return false
    }

    const remainingTabs = workspaceTabs.filter((tab) => !shouldCloseTab(tab))
    if (remainingTabs.length !== workspaceTabs.length) {
      const activeNoteWasRemoved =
        activeNotePath && !remainingTabs.some((t) => t.kind === 'note' && t.path === activeNotePath)
      workspaceTabs = remainingTabs
      if (activeNoteWasRemoved) {
        if (activeMainPane === 'note') {
          activateFallbackTabAfterClose(0, remainingTabs)
        } else {
          const nextNote = remainingTabs.find((t) => t.kind === 'note')
          activeNotePath = nextNote ? nextNote.path : null
        }
      }
    }

    if (singleSelectedField && singleSelectedField.trim().toLowerCase() === lowerField) {
      graphFilter = createDefaultGraphFilter()
    }
    if (activeRoadmapField && activeRoadmapField.trim().toLowerCase() === lowerField) {
      const nextRoadmap = remainingTabs.find((t) => t.kind === 'roadmap')
      activeRoadmapField = nextRoadmap ? nextRoadmap.fieldName : null
      if (activeMainPane === 'roadmap') {
        activeMainPane = 'field-menu'
      }
    }

    if (res) {
      syncWorkspaceDataSnapshot(res)
    }

    aiChatRef?.handleFieldDeleted?.(cleanField)

    onNotify(
      `Bidang "${cleanField}" dihapus`,
      'Bidang dan data roadmap telah dihapus. Catatan serta berkas di workspace tetap dipertahankan.'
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
            if (pendingCameraRestore) {
              const cam = pendingCameraRestore
              pendingCameraRestore = null
              canvasWidth = w
              canvasHeight = h
              scale = cam.scale
              if (Number.isFinite(cam.offsetX) && Number.isFinite(cam.offsetY)) {
                panX = w / 2 + cam.offsetX
                panY = h / 2 + cam.offsetY
              } else {
                panX = cam.panX
                panY = cam.panY
              }
            } else {
              const dx = (w - canvasWidth) / 2
              const dy = (h - canvasHeight) / 2
              canvasWidth = w
              canvasHeight = h
              panX += dx
              panY += dy
            }
          }
        }
      })
      resizeObserver.observe(canvasContainer)
    }

    refreshAvailableModels()
    unsubAcpAgents = window.api?.acp?.onAgentsUpdated?.(() => {
      refreshAvailableModels()
    })
  })

  onDestroy(() => {
    flushSessionState({ sync: true })
    cancelPendingGraphTick()
    if (simulation) {
      simulation.stop()
    }
    if (resizeObserver) {
      resizeObserver.disconnect()
    }
    unsubAcpAgents?.()
  })

  let lastLoadedWorkspacePath = null
  let appliedDefaultsForWorkspace = null

  function applyWorkspaceDefaultPanels(wsPath) {
    if (!wsPath || appliedDefaultsForWorkspace === wsPath) return
    appliedDefaultsForWorkspace = wsPath

    isAiChatExpanded = false
    isDraftingNewThread = false
    isFileTreeOpen = false
    isChatPanelOpen = false
    isThreadsPanelOpen = false

    const wantTree = appSettings?.general?.defaultWorkspaceView === 'graph-with-tree'
    const wantChat = appSettings?.ai?.openChatByDefault === true
    const wantThreads = appSettings?.ai?.openThreadByDefault !== false

    if (wantThreads) {
      isThreadsPanelOpen = true
    }
    if (wantChat) {
      if (chatButtonPosition === threadButtonPosition) {
        isThreadsPanelOpen = false
      }
      isChatPanelOpen = true
    }
    if (wantTree) {
      const leftOccupied =
        (isChatPanelOpen && chatButtonPosition === 'left') ||
        (isThreadsPanelOpen && threadButtonPosition === 'left')
      if (!leftOccupied) {
        isFileTreeOpen = true
      }
    }
  }

  $effect(() => {
    const wsPath = workspace?.path || null
    if (wsPath && wsPath !== lastLoadedWorkspacePath) {
      lastLoadedWorkspacePath = wsPath
      appliedDefaultsForWorkspace = null
      hydratedWorkspacePath = null
      pendingPracticeSessionState = null
      lastPracticeSessionState = null
      pendingCameraRestore = null
      lastSavedSessionJson = ''
      invalidateEmbedAssetCache()
      expandedTreeFolders = []
      noteViewModes = {}
      lastNoteViewMode = null
      activeAiThreadId = null
      isDraftingNewThread = false
      graphFilter = createDefaultGraphFilter()
      graphGroupBy = { ...DEFAULT_GRAPH_GROUP_BY }
      graphSettings = { ...DEFAULT_GRAPH_SETTINGS }
      activeGraphPopover = null
      hoveredNodeId = null
      pendingRoadmapFocusNode = null
      workspaceTabs = []
      codingWorkspaceRefs = {}
      activeNotePath = null
      activePracticePath = null
      activeRoadmapField = null
      activeSkillId = null
      activeMainPane = 'graph'
      threadSearchQuery = ''
      confirmDeleteThreadId = null
      threadMenuOpenId = null
      renamingThreadId = null
      renamingThreadTitle = ''
      inFlightNoteReads.clear()
      pendingNoteOpenPreview.clear()
      latestRequestedNotePath = null
      loadWorkspaceGraph()
      loadWorkspaceThreads()
    }
  })

  $effect(() => {
    const wsPath = workspace?.path || null
    if (wsPath && hydratedWorkspacePath === wsPath && appSettings && appliedDefaultsForWorkspace !== wsPath) {
      applyWorkspaceDefaultPanels(wsPath)
    }
  })

  $effect(() => {
    const wsPath = workspace?.path || null
    if (!wsPath || hydratedWorkspacePath !== wsPath) return
    // Amati seluruh properti sesi workspace untuk auto-save
    void activeMainPane
    void activeNotePath
    void activePracticePath
    void activeRoadmapField
    void activeSkillId
    void workspaceTabs
    void isFileTreeOpen
    void fileTreeWidth
    void selectedTreePath
    void expandedTreeFolders
    void noteViewModes
    void lastNoteViewMode
    void isChatPanelOpen
    void isThreadsPanelOpen
    void isAiChatExpanded
    void leftAiSidebarWidth
    void rightAiSidebarWidth
    void activeAiThreadId
    void graphFilter
    void graphGroupBy
    void graphSettings
    void scale
    void panX
    void panY
    untrack(() => {
      scheduleSessionSave()
    })
  })

  // Selesaikan konflik panel pada sisi yang sama bila posisi tombol diubah langsung dari Setelan
  $effect(() => {
    const cPos = chatButtonPosition
    const tPos = threadButtonPosition
    if (isChatPanelOpen && isThreadsPanelOpen && cPos === tPos) {
      isThreadsPanelOpen = false
    }
    if (
      isFileTreeOpen &&
      ((isChatPanelOpen && cPos === 'left') || (isThreadsPanelOpen && tPos === 'left'))
    ) {
      isFileTreeOpen = false
    }
  })

  $effect(() => {
    if (appSettings?.ai) {
      selectedExternalAgentId = appSettings.ai.acp?.activeAgentId || null
      refreshAvailableModels()
    }
  })
</script>

<svelte:window
  bind:innerWidth={viewportWidth}
  onbeforeunload={() => flushSessionState({ sync: true })}
  onmousemove={handleGlobalMouseMove}
  onmouseup={() => handleGlobalMouseUp({ cancelled: false })}
  onblur={() => handleGlobalMouseUp({ cancelled: true })}
  onkeydown={handleWorkspaceKeydown}
  onclick={(e) => {
    if (
      activeGraphPopover &&
      e.target &&
      !e.target.closest?.('[data-graph-popover-root]')
    ) {
      activeGraphPopover = null
    }
    if (
      threadMenuOpenId &&
      e.target &&
      !e.target.closest?.('[data-thread-action-menu]')
    ) {
      threadMenuOpenId = null
    }
  }}
/>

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
          (item.id === 'graph-view' && activeMainPane === 'graph' && !(isChatPanelOpen && isAiChatExpanded)) ||
          (item.id === 'file-tree' && isFileTreeOpen) ||
          (item.id === 'topic-menu' && activeMainPane === 'field-menu' && !(isChatPanelOpen && isAiChatExpanded)) ||
          (item.id === 'practice' && activeMainPane === 'practice' && !(isChatPanelOpen && isAiChatExpanded))}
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

      {#if chatButtonPosition === 'left' || threadButtonPosition === 'left'}
        <div class="w-5 h-[1px] bg-[var(--border-color)]/70 my-0.5" aria-hidden="true"></div>
      {/if}

      {#if chatButtonPosition === 'left'}
        {@const isLeftChatBtnActive = isChatPanelOpen}
        <div class="relative w-full flex justify-center">
          {#if isLeftChatBtnActive}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}
          <button
            type="button"
            onclick={handleAiChatRailClick}
            onmouseenter={() => (hoveredRailId = 'ai-assistant')}
            onmouseleave={() => {
              if (hoveredRailId === 'ai-assistant') hoveredRailId = null
            }}
            aria-label="Chat AI"
            class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isLeftChatBtnActive
              ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <Sparkles class="w-4 h-4 stroke-[1.85]" />
          </button>

          {#if hoveredRailId === 'ai-assistant'}
            <div
              role="tooltip"
              class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Chat AI
            </div>
          {/if}
        </div>
      {/if}

      {#if threadButtonPosition === 'left'}
        {@const isLeftThreadsBtnActive = isThreadsPanelOpen && !isAiChatExpanded}
        <div class="relative w-full flex justify-center">
          {#if isLeftThreadsBtnActive}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}
          <button
            type="button"
            onclick={handleThreadsRailClick}
            onmouseenter={() => (hoveredRailId = 'ai-threads')}
            onmouseleave={() => {
              if (hoveredRailId === 'ai-threads') hoveredRailId = null
            }}
            aria-label="Semua Thread"
            class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isLeftThreadsBtnActive
              ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <MessagesSquare class="w-4 h-4 stroke-[1.85]" />
          </button>

          {#if hoveredRailId === 'ai-threads'}
            <div
              role="tooltip"
              class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Semua Thread
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <div class="flex flex-col items-center gap-1.5 w-full">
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
            {resolvedHotkeys['open-settings']
              ? `Setelan (${formatHotkeyCompact(resolvedHotkeys['open-settings'])})`
              : 'Setelan'}
          </div>
        {/if}
      </div>
    </div>
  </aside>

  <!-- 2. Collapsible & Resizable Left Docked Sidebar (Pohon Folder / Chat AI / Semua Thread) -->
  {#if (leftActivePanel !== null || shouldMountLeftChat) && !isRightExpandedChat}
    <section
      aria-label={leftActivePanel === 'chat' || isLeftExpandedChat
        ? 'Sidebar Chat AI'
        : leftActivePanel === 'threads'
          ? 'Sidebar Semua Thread'
          : 'Pohon File Workspace'}
      style={isLeftExpandedChat
        ? ''
        : `width: ${sidebarBudgetInfo.left}px`}
      class="{isLeftExpandedChat
        ? 'flex-1 min-w-0'
        : leftActivePanel === null
          ? 'hidden'
          : 'shrink-0 border-r border-[var(--border-color)]'} h-full min-w-0 overflow-hidden {leftActivePanel === 'file-tree'
        ? 'bg-[var(--bg-secondary)] select-none'
        : 'bg-[var(--bg-primary)]'} flex flex-col z-20"
    >
      {#if leftActivePanel === 'file-tree' && !isLeftExpandedChat}
      <div class="h-9 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
        <span class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
          Pohon Folder
        </span>
        <div class="flex items-center gap-1">
          <button
            type="button"
            onclick={() => startInlineCreateNote()}
            title={resolvedHotkeys['new-note']
              ? `Tambah Catatan Baru (${formatHotkeyCompact(resolvedHotkeys['new-note'])})`
              : 'Tambah Catatan Baru'}
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Plus class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onclick={() => openNewFolderModal(null)}
            title="Folder Baru"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FolderPlus class="w-3.5 h-3.5" />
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

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        role="tree"
        tabindex="-1"
        aria-label="Daftar File Workspace"
        onscroll={closeTreeContextMenu}
        oncontextmenu={(e) => openTreeContextMenu(e, null)}
        ondragover={handleTreeRootDragOver}
        ondragleave={handleTreeRootDragLeave}
        ondrop={handleTreeRootDrop}
        class="flex-1 overflow-y-auto py-2 px-1.5 space-y-0.5 transition-colors {dropTargetDirPath &&
        dropTargetDirPath === workspace?.path
          ? 'bg-[var(--accent-blue)]/8 ring-1 ring-inset ring-[var(--accent-blue)]/50'
          : ''}"
      >
        {#if isLoading}
          <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Memuat struktur folder...
          </div>
        {:else if fileTree.length === 0 && !isCreatingNoteAtRoot}
          <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
            Workspace masih kosong.
          </div>
        {:else}
          {#each fileTree as item, idx (item.relativePath)}
            {#if isCreatingNoteAtRoot && idx === rootFirstFileIdx}
              <FileTreeNewNoteRow
                depth={0}
                siblingItems={fileTree}
                isSubmitting={isCreatingNote}
                onConfirm={handleConfirmInlineCreateNote}
                onCancel={cancelInlineCreateNote}
              />
            {/if}
            <FileTreeItem
              {item}
              siblingItems={fileTree}
              expandedFolders={expandedTreeFolders}
              activeOpenPath={activeMainPane === 'note'
                ? activeNoteTab?.relativePath || null
                : activeMainPane === 'practice-item'
                  ? openPracticeItemTabs.find((t) => t.path === activePracticePath)?.relativePath || null
                  : null}
              selectedPath={selectedTreePath}
              renamingPath={renamingTreePath}
              {pendingNewNote}
              isCreatingNewNote={isCreatingNote}
              draggedItem={draggedTreeItem}
              {dropTargetDirPath}
              onToggleFolder={toggleTreeFolder}
              onSelectItem={handleFileTreeSelect}
              onOpenFile={handleFileTreeOpen}
              onContextMenu={openTreeContextMenu}
              onStartRename={handleStartTreeRename}
              onCommitRename={handleCommitTreeRename}
              onCancelRename={handleCancelTreeRename}
              onConfirmNewNote={handleConfirmInlineCreateNote}
              onCancelNewNote={cancelInlineCreateNote}
              onDragStartItem={handleTreeDragStart}
              onDragEndItem={handleTreeDragEnd}
              onDragOverTarget={handleTreeDragOver}
              onDragLeaveTarget={handleTreeDragLeave}
              onDropOnTarget={handleTreeDrop}
            />
          {/each}
          {#if isCreatingNoteAtRoot && rootFirstFileIdx === -1}
            <FileTreeNewNoteRow
              depth={0}
              siblingItems={fileTree}
              isSubmitting={isCreatingNote}
              onConfirm={handleConfirmInlineCreateNote}
              onCancel={cancelInlineCreateNote}
            />
          {/if}
        {/if}
      </div>
      {/if}

      {#if shouldMountLeftChat}
        <div class={leftActivePanel === 'chat' || isLeftExpandedChat ? 'flex-1 min-w-0 min-h-0 flex flex-col' : 'hidden'}>
          {@render aiChatSidebarContent()}
        </div>
      {/if}

      {#if leftActivePanel === 'threads' && !isLeftExpandedChat}
        {@render threadsSidebarContent()}
      {/if}
    </section>

    {#if leftActivePanel !== null && !isLeftExpandedChat}
      <!-- Resize Sash Left Sidebar -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        role="separator"
        aria-orientation="vertical"
        onmousedown={() => (activeResizer = leftActivePanel === 'file-tree' ? 'filetree' : 'leftai')}
        class="w-1 h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20"
      ></div>
    {/if}
  {/if}

  <!-- 3. Area Utama Tengah: Workspace Tab Bar + Editor Catatan / Menu Bidang / Graf Pemahaman -->
  <div
    class="flex-1 h-full flex flex-col min-w-0 min-h-0 overflow-hidden bg-[var(--bg-primary)] {isAiChatExpanded &&
    isChatPanelOpen
      ? 'hidden'
      : ''}"
  >
    {#if workspaceTabs.length > 0}
      <div
        role="tablist"
        aria-label="Tab Workspace"
        onwheel={handleTabBarWheel}
        class="h-9 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] flex items-stretch overflow-x-auto no-scrollbar shrink-0 select-none"
      >
        {#each workspaceTabs as tab (tab.id)}
          {#if tab.kind === 'note'}
            {@const isTabActive = activeMainPane === 'note' && activeNotePath === tab.path}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isTabActive}
              onclick={() => activateWorkspaceTab(tab)}
              ondblclick={() => pinNoteTab(tab.path)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closeNoteTab(tab.path, e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[220px] {isTabActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              <FileText
                class="w-3.5 h-3.5 shrink-0 {isTabActive
                  ? 'text-[var(--accent-blue)]'
                  : 'text-[var(--text-muted)]'}"
              />
              <span
                class="truncate {tab.isPreview ? 'italic' : ''}"
                title={tab.isPreview
                  ? `${tab.relativePath || tab.fileName} (Tab pratinjau — klik 2x untuk sematkan)`
                  : tab.relativePath || tab.fileName}
              >
                {tab.fileName}
              </span>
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
          {:else if tab.kind === 'roadmap'}
            {@const isRoadmapActive = activeMainPane === 'roadmap' && activeRoadmapField === tab.fieldName}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isRoadmapActive}
              onclick={() => activateWorkspaceTab(tab)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closeRoadmapTab(tab.fieldName, e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isRoadmapActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              <MapIcon
                class="w-3.5 h-3.5 shrink-0 {isRoadmapActive
                  ? 'text-[var(--accent-blue)]'
                  : 'text-[var(--text-muted)]'}"
              />
              <span class="truncate" title="Roadmap {tab.fieldName}">Roadmap {tab.fieldName}</span>
              <button
                type="button"
                onclick={(e) => closeRoadmapTab(tab.fieldName, e)}
                title="Tutup tab Roadmap"
                aria-label="Tutup tab Roadmap {tab.fieldName}"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {:else if tab.kind === 'skill'}
            {@const isSkillActive = activeMainPane === 'skill' && activeSkillId === tab.skillId}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isSkillActive}
              onclick={() => activateWorkspaceTab(tab)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closeSkillTab(tab.skillId, e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[240px] {isSkillActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              <Layers
                class="w-3.5 h-3.5 shrink-0 {isSkillActive
                  ? 'text-[var(--accent-blue)]'
                  : 'text-[var(--text-muted)]'}"
              />
              <span class="truncate" title="Skill AI: {tab.title || tab.skillId}">/{tab.skillId}</span>
              {#if tab.isDirty}
                <span
                  class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"
                  title="Perubahan belum tersimpan"
                ></span>
              {/if}
              <button
                type="button"
                onclick={(e) => closeSkillTab(tab.skillId, e)}
                title="Tutup tab skill"
                aria-label="Tutup tab skill {tab.skillId}"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {:else if tab.kind === 'practice'}
            {@const isPracticeActive = activeMainPane === 'practice'}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isPracticeActive}
              onclick={() => activateWorkspaceTab(tab)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closePracticeTab(e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isPracticeActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              <ListChecks
                class="w-3.5 h-3.5 shrink-0 {isPracticeActive
                  ? 'text-[var(--accent-blue)]'
                  : 'text-[var(--text-muted)]'}"
              />
              <span class="truncate" title={tab.title || 'Latihan'}>{tab.title || 'Latihan'}</span>
              <button
                type="button"
                onclick={(e) => closePracticeTab(e)}
                title="Tutup tab Latihan"
                aria-label="Tutup tab Latihan"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {:else if tab.kind === 'practice-item'}
            {@const isPracticeItemActive =
              activeMainPane === 'practice-item' && activePracticePath === tab.path}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isPracticeItemActive}
              onclick={() => activateWorkspaceTab(tab)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closePracticeItemTab(tab.path, e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isPracticeItemActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              {#if tab.category === 'coding'}
                <Code2
                  class="w-3.5 h-3.5 shrink-0 {isPracticeItemActive
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-muted)]'}"
                />
              {:else}
                <ClipboardCheck
                  class="w-3.5 h-3.5 shrink-0 {isPracticeItemActive
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-muted)]'}"
                />
              {/if}
              <span class="truncate" title={tab.title || 'Latihan'}>{tab.title || 'Latihan'}</span>
              <button
                type="button"
                onclick={(e) => closePracticeItemTab(tab.path, e)}
                title="Tutup tab latihan"
                aria-label="Tutup tab {tab.title || 'Latihan'}"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {:else if tab.kind === 'acp-registry'}
            {@const isRegistryActive = activeMainPane === 'acp-registry'}
            <div
              role="tab"
              tabindex="0"
              aria-selected={isRegistryActive}
              onclick={() => activateWorkspaceTab(tab)}
              onkeydown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  activateWorkspaceTab(tab)
                }
              }}
              onauxclick={(e) => {
                if (e.button === 1) closeAcpRegistryTab(e)
              }}
              class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[200px] {isRegistryActive
                ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
            >
              <Plug
                class="w-3.5 h-3.5 shrink-0 {isRegistryActive
                  ? 'text-[var(--accent-blue)]'
                  : 'text-[var(--text-muted)]'}"
              />
              <span class="truncate">ACP Registry</span>
              <button
                type="button"
                onclick={(e) => closeAcpRegistryTab(e)}
                title="Tutup tab ACP Registry"
                aria-label="Tutup tab ACP Registry"
                class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
              >
                <X class="w-3 h-3" />
              </button>
            </div>
          {/if}
        {/each}

      </div>
    {/if}

    <div class="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
      {#if activeMainPane === 'note' && activeNoteTab}
        {#if lazyViews.noteEditor}
          {@const LazyNoteWysiwygEditor = lazyViews.noteEditor}
          <LazyNoteWysiwygEditor
            bind:this={noteEditorRef}
            note={activeNoteTab}
            workspacePath={workspace?.path || ''}
            {fields}
            allNotes={rawNodes}
            fileSaveMode={appSettings?.general?.fileSaveMode || 'onChange'}
            saveNoteHotkey={resolvedHotkeys['save-note']}
            onSaved={handleNoteSaved}
            initialMode={getRememberedNoteMode(activeNoteTab.path)}
            onModeChange={handleNoteModeChange}
            onDirtyChange={handleNoteDirtyChange}
            onDraftChange={handleNoteDraftChange}
            onOpenNoteFile={(targetPath, fragment = '') => openNoteByFilePath(targetPath, { fragment })}
            onOpenWikilink={(targetTitle, fieldHint, currentFilePath = null) =>
              openOrCreateNoteByTitle({ title: targetTitle, field: fieldHint, currentFilePath })}
            fragmentRequest={pendingNoteScroll}
            onFragmentConsumed={(seq) => {
              if (pendingNoteScroll.seq === seq) {
                pendingNoteScroll = { path: '', fragment: '', seq }
              }
            }}
            onDeleted={handleNoteDeleted}
            {onNotify}
          />
        {:else}
          <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
            <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat editor catatan...</span>
          </div>
        {/if}
      {:else if activeMainPane === 'skill' && activeSkillTab}
        {#if lazyViews.noteEditor}
          {@const LazyNoteWysiwygEditor = lazyViews.noteEditor}
          <LazyNoteWysiwygEditor
            bind:this={noteEditorRef}
            docType="skill"
            note={activeSkillTab}
            workspacePath={workspace?.path || ''}
            {fields}
            allNotes={rawNodes}
            fileSaveMode={appSettings?.general?.fileSaveMode || 'onChange'}
            saveNoteHotkey={resolvedHotkeys['save-note']}
            initialMode={getRememberedNoteMode(activeSkillTab.path, { fallbackToLast: false })}
            onModeChange={handleSkillModeChange}
            onSaved={handleSkillSaved}
            onDirtyChange={handleSkillDirtyChange}
            onDraftChange={handleSkillDraftChange}
            onDeleted={handleSkillDeleted}
            {onNotify}
          />
        {:else}
          <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
            <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat editor skill...</span>
          </div>
        {/if}
      {:else if activeMainPane === 'field-menu' || activeMainPane === 'roadmap'}
        {#if lazyViews.roadmap}
          {@const LazyFieldRoadmapView = lazyViews.roadmap}
          <LazyFieldRoadmapView
            bind:this={fieldRoadmapRef}
            workspacePath={workspace?.path || ''}
            {fields}
            {roadmaps}
            allNotes={rawNodes}
            roadmapHoverEdgeMode={appSettings?.appearance?.roadmapHoverEdgeMode || 'both'}
            activeField={activeMainPane === 'roadmap' ? activeRoadmapField : null}
            focusNodeRequest={pendingRoadmapFocusNode}
            hideTabBar={true}
            onFocusNodeHandled={(token) => {
              if (pendingRoadmapFocusNode?.token === token) {
                pendingRoadmapFocusNode = null
              }
            }}
            onSelectField={(fieldName) => {
              if (fieldName) {
                openFieldRoadmapPage(fieldName)
              } else {
                activeMainPane = 'field-menu'
              }
            }}
            onCreateEmptyField={handleCreateEmptyFieldFromRoadmapMenu}
            onDeleteField={handleDeleteField}
            onCreateNoteInWorkspace={handleCreateTopicNote}
            onOpenNoteInEditor={openOrCreateNoteByTitle}
            onOpenNoteFile={(targetPath) => openNoteByFilePath(targetPath)}
            onRoadmapUpdated={handleRoadmapUpdated}
            onFileTreeUpdated={(nextTree) => {
              fileTree = nextTree
            }}
            onOpenPractice={openPracticeFromRoadmap}
            {onNotify}
          />
        {:else}
          <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
            <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat peta pembelajaran...</span>
          </div>
        {/if}
      {:else if activeMainPane === 'acp-registry'}
        {#if lazyViews.acpRegistry}
          {@const LazyAcpRegistryView = lazyViews.acpRegistry}
          <LazyAcpRegistryView
            registryUrl={appSettings?.ai?.acp?.registryUrl || 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'}
            {onOpenSettings}
            {onNotify}
          />
        {:else}
          <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
            <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat direktori agen eksternal...</span>
          </div>
        {/if}
      {/if}

      {#if hasPracticeTab}
        <div
          class="flex-1 h-full min-h-0 min-w-0 {activeMainPane === 'practice'
            ? 'flex'
            : 'hidden'}"
        >
          {#if lazyViews.practiceHub}
            {@const LazyPracticeHubView = lazyViews.practiceHub}
            <LazyPracticeHubView
              bind:this={practiceHubRef}
              workspacePath={workspace?.path || ''}
              {fields}
              {roadmaps}
              allNotes={rawNodes}
              {selectedModel}
              {selectedThinking}
              {selectedExternalAgentId}
              {practiceNavigatorPosition}
              editorSettings={appSettings?.editor || null}
              initialSessionState={pendingPracticeSessionState}
              onStateChange={(st) => {
                lastPracticeSessionState = st
                scheduleSessionSave()
              }}
              onOpenPracticeItem={(filePathOrItem) => openPracticeItemTab(filePathOrItem)}
              onPracticeDeleted={(deletedPath) => handlePracticeItemDeleted(deletedPath)}
              onFileTreeUpdated={(nextTree) => {
                fileTree = nextTree
              }}
              onPracticeUpdated={refreshWorkspaceRoadmapsAndTree}
              {onOpenSettings}
              onNotify={handlePracticeNotify}
            />
          {:else}
            <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
              <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
              <span>Memuat pusat latihan...</span>
            </div>
          {/if}
        </div>
      {/if}

      {#each openPracticeItemTabs as pTab (pTab.path)}
        <div
          class="flex-1 h-full min-h-0 min-w-0 {activeMainPane === 'practice-item' &&
          activePracticePath === pTab.path
            ? 'flex'
            : 'hidden'}"
        >
          {#if pTab.category === 'coding'}
            {#if lazyViews.codingPractice}
              {@const LazyCodingPracticeWorkspace = lazyViews.codingPractice}
              <LazyCodingPracticeWorkspace
                bind:this={codingWorkspaceRefs[pTab.path]}
                item={pTab.item}
                workspacePath={workspace?.path || ''}
                {fields}
                {roadmaps}
                {selectedModel}
                {selectedThinking}
                {selectedExternalAgentId}
                editorSettings={appSettings?.editor || null}
                onBack={() => openPracticeTab()}
                onItemUpdated={handlePracticeItemUpdated}
                onOpenNoteFile={(targetPath) => openNoteByFilePath(targetPath)}
                {onOpenSettings}
                onNotify={handlePracticeNotify}
              />
            {:else}
              <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
                <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
                <span>Memuat ruang latihan coding...</span>
              </div>
            {/if}
          {:else}
            {#if lazyViews.questionPractice}
              {@const LazyQuestionPracticeSolver = lazyViews.questionPractice}
              <LazyQuestionPracticeSolver
                item={pTab.item}
                workspacePath={workspace?.path || ''}
                {fields}
                {roadmaps}
                {selectedModel}
                {selectedThinking}
                {selectedExternalAgentId}
                navigatorPosition={practiceNavigatorPosition}
                onBack={() => openPracticeTab()}
                onItemUpdated={handlePracticeItemUpdated}
                onOpenNoteFile={(targetPath) => openNoteByFilePath(targetPath)}
                {onOpenSettings}
                onNotify={handlePracticeNotify}
              />
            {:else}
              <div class="flex-1 flex items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
                <Loader2 class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
                <span>Memuat latihan soal...</span>
              </div>
            {/if}
          {/if}
        </div>
      {/each}

      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        bind:this={canvasContainer}
        onwheel={handleCanvasWheel}
        onmousedown={handleCanvasMouseDown}
        role="application"
        aria-label="Graf Pemahaman Workspace"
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

        <!-- Radial Gradient halus multi-stop untuk Aura Kelompok Node (bebas overhead feGaussianBlur 60fps) -->
        {#each nodeGroups as cluster, idx (cluster.key)}
          <radialGradient id="aura-grad-{idx}-{cluster.name.replace(/[^a-zA-Z0-9]/g, '-')}">
            <stop offset="0%" stop-color={cluster.color.hex} stop-opacity="0.28" />
            <stop offset="45%" stop-color={cluster.color.hex} stop-opacity="0.14" />
            <stop offset="78%" stop-color={cluster.color.hex} stop-opacity="0.04" />
            <stop offset="100%" stop-color={cluster.color.hex} stop-opacity="0" />
          </radialGradient>
        {/each}

        <!-- Marker panah arah tautan -->
        <marker
          id="graph-arrow-default"
          viewBox="0 0 8 8"
          markerWidth="6.5"
          markerHeight="6.5"
          refX="7"
          refY="4"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--text-secondary)" opacity="0.8" />
        </marker>
        <marker
          id="graph-arrow-incoming"
          viewBox="0 0 8 8"
          markerWidth="6.5"
          markerHeight="6.5"
          refX="7"
          refY="4"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--accent-blue)" opacity="0.95" />
        </marker>
        <marker
          id="graph-arrow-outgoing"
          viewBox="0 0 8 8"
          markerWidth="6.5"
          markerHeight="6.5"
          refX="7"
          refY="4"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--accent-cyan)" opacity="0.95" />
        </marker>
      </defs>

      <!-- Latar belakang dot grid -->
      <rect width="100%" height="100%" fill="url(#workspace-dot-grid)" />

      <!-- Transform Group untuk Zoom & Pan -->
      <g transform="translate({panX}, {panY}) scale({scale})">
        <!-- Layer 1: Klaster Aura Kelompok Node -->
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

        <!-- Layer 2: Jalur Prasyarat Antar-Node Roadmap (Edges) -->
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

        <!-- Layer 3: Node Topik Roadmap (Ukuran tumbuh mengikuti progres pemahaman) -->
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
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g
            transform="translate({getNodeCoord(node, 'x', simTickVersion)}, {getNodeCoord(node, 'y', simTickVersion)})"
            onmousedown={(e) => handleNodeMouseDown(e, node)}
            onmouseenter={() => {
              if (!draggedNodeId) hoveredNodeId = node.id
            }}
            onmouseleave={() => {
              if (!draggedNodeId && hoveredNodeId === node.id) hoveredNodeId = null
            }}
            class="cursor-pointer transition-opacity duration-150"
            style="opacity: {isDimmed ? 0.22 : 1}"
          >
            {#if isHovered}
              <circle
                r={baseR + 6.5}
                fill={visual.fill}
                fill-opacity="0.22"
              />
            {/if}

            {#if hasRing}
              <circle
                r={ringR}
                fill="none"
                stroke="var(--border-color)"
                stroke-opacity="0.45"
                stroke-width="2"
              />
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

            <circle
              r={baseR}
              fill={visual.fill}
              fill-opacity={visual.fillOpacity}
              class="transition-[fill] duration-150"
            />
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

        <!-- Layer 4: Label Nama Kelompok di Depan Node -->
        {#if graphSettings.showClusterAura !== false}
          {#each nodeGroups as cluster (cluster.key)}
            {#if cluster.isFieldGroup}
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
          Mulai dengan membuat Bidang yang ingin dipelajari di bawah.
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

    <!-- 6. Top-Right Canvas Controls -->
    <div
      data-graph-overlay
      onmousedown={(e) => e.stopPropagation()}
      onwheel={(e) => e.stopPropagation()}
      role="toolbar"
      tabindex="-1"
      aria-label="Kontrol Kanvas Graf Pemahaman"
      class="absolute top-3.5 right-4 z-30 flex items-center gap-2 cursor-default"
    >
      <!-- Filter, Group By, & Setelan Graf -->
      <div class="relative flex items-center gap-1.5" data-graph-popover-root>
        <!-- Tombol Filter Custom -->
        <button
          type="button"
          aria-expanded={activeGraphPopover === 'filter'}
          aria-label="Filter Topik pada Graf Pemahaman"
          onclick={() => toggleGraphPopover('filter')}
          class="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-sans shadow-md backdrop-blur transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {activeFilterCount > 0 || activeGraphPopover === 'filter'
            ? 'border-[var(--accent-blue)]/55 bg-[var(--bg-secondary)]/95 text-[var(--accent-blue)] font-medium'
            : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          {#if singleSelectedField}
            <span
              class="w-2 h-2 rounded-full shrink-0"
              style="background-color: {getFieldColor(singleSelectedField).hex};"
            ></span>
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

        <!-- Tombol Kelompokkan (Group By) -->
        <button
          type="button"
          aria-expanded={activeGraphPopover === 'group'}
          aria-label="Kelompokkan Node Graf Pemahaman"
          onclick={() => toggleGraphPopover('group')}
          class="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-sans shadow-md backdrop-blur transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {activeGraphPopover === 'group'
            ? 'border-[var(--accent-blue)]/55 bg-[var(--bg-secondary)]/95 text-[var(--accent-blue)] font-medium'
            : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          <Layers class="w-3.5 h-3.5 shrink-0 opacity-85" />
          <span class="max-w-[130px] truncate">
            {graphGroupBy.property ? `Grup: ${activeGroupLabel}` : 'Grup'}
          </span>
        </button>

        <!-- Tombol Setelan Graf -->
        <button
          type="button"
          aria-expanded={activeGraphPopover === 'settings'}
          aria-label="Setelan Graf Pemahaman"
          title="Setelan Graf Pemahaman"
          onclick={() => toggleGraphPopover('settings')}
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
            onchange={handleGraphFilterChange}
            onclose={() => (activeGraphPopover = null)}
          />
        {:else if activeGraphPopover === 'group'}
          <GraphGroupPopover
            groupBy={graphGroupBy}
            propertyOptions={groupableProperties}
            activeGroups={nodeGroups}
            onchange={handleGraphGroupByChange}
            onclose={() => (activeGraphPopover = null)}
          />
        {:else if activeGraphPopover === 'settings'}
          <GraphSettingsPanel
            settings={graphSettings}
            onchange={handleGraphSettingsChange}
            onanimate={restartGraphAnimation}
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
          onclick={resetCameraView}
          title="Reset Posisi Kanvas"
          aria-label="Reset Posisi Kanvas"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Maximize2 class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- 7. Floating AI Prompt Bar (Seragam dengan Chat AI, default skill /create-field) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      data-graph-overlay
      onmousedown={(e) => e.stopPropagation()}
      onwheel={(e) => e.stopPropagation()}
      class="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 w-full max-w-[650px] px-4 cursor-default"
    >
      <AiChatComposer
        bind:this={graphComposerRef}
        workspacePath={workspace?.path || ''}
        {fields}
        allNotes={rawNodes}
        {roadmaps}
        {fileTree}
        isSidebarMode={false}
        placeholder="Buat bidang (/create-field), ketik / untuk skill, atau @ untuk referensi..."
        bind:selectedModel
        bind:selectedThinking
        bind:selectedExternalAgentId
        aiModels={availableModels}
        {acpAgents}
        thinkingLevels={THINKING_LEVELS}
        externalAgentModelsState={activeExternalModelState}
        selectedExternalModel={activeExternalModelValue}
        selectedExternalThinking={activeExternalThinkingValue}
        onSubmit={handleCreateFieldSubmit}
        onRefreshModels={refreshAvailableModels}
        onFetchExternalAgentModels={(agentId, force = false) =>
          fetchExternalAgentModels(agentId, { forceRefresh: force })}
        onSelectExternalModel={(agentId, modelId) => selectExternalAgentModel(agentId, modelId)}
        onSelectExternalThinking={(agentId, lvl) => selectExternalAgentThinking(agentId, lvl)}
        onSelectExternalAgent={(agentId) => selectExternalAgent(agentId)}
        onAiDefaultsChanged={(nextModel, nextThinking) =>
          persistWorkspaceAiDefaults(nextModel, nextThinking)}
        onOpenAiSettings={(tab = 'ai') => onOpenSettings(tab)}
        onOpenAcpRegistry={() => openAcpRegistryTab()}
      />
    </div>
  </div>

    </div>
  </div>

{#snippet aiChatSidebarContent()}
  <AiFieldCreationChat
    bind:this={aiChatRef}
    workspacePath={workspace?.path || ''}
    initialThreadId={isDraftingNewThread ? null : activeAiThreadId}
    {fields}
    allNotes={rawNodes}
    {roadmaps}
    {fileTree}
    isSidebarMode={!isAiChatExpanded}
    isExpanded={isAiChatExpanded}
    bind:selectedModel
    bind:selectedThinking
    bind:selectedExternalAgentId
    aiModels={availableModels}
    {acpAgents}
    thinkingLevels={THINKING_LEVELS}
    externalAgentModelsState={activeExternalModelState}
    selectedExternalModel={activeExternalModelValue}
    selectedExternalThinking={activeExternalThinkingValue}
    onAiDefaultsChanged={(nextModel, nextThinking) =>
      persistWorkspaceAiDefaults(nextModel, nextThinking)}
    onFetchExternalAgentModels={(agentId, force = false) =>
      fetchExternalAgentModels(agentId, { forceRefresh: force })}
    onSelectExternalModel={(agentId, modelId) => selectExternalAgentModel(agentId, modelId)}
    onSelectExternalThinking={(agentId, lvl) => selectExternalAgentThinking(agentId, lvl)}
    onRefreshModels={refreshAvailableModels}
    onToggleExpand={() => (isAiChatExpanded = !isAiChatExpanded)}
    onClose={closeAiChatPanel}
    onOpenAiSettings={(tab = 'ai') => onOpenSettings(tab)}
    onOpenAcpRegistry={() => openAcpRegistryTab()}
    onWorkspaceDataUpdated={handleAiWorkspaceDataUpdated}
    onOpenRoadmap={(topicName) => openFieldRoadmapPage(topicName)}
    onOpenNoteFile={(targetPath) => openNoteByFilePath(targetPath)}
    onOpenPracticeFile={(filePath) => openPracticeFileFromTree(filePath)}
    {onNotify}
    onPracticeCreated={() => {
      refreshWorkspaceRoadmapsAndTree()
      practiceHubRef?.refreshList?.()
    }}
    onThreadsUpdated={loadWorkspaceThreads}
    onDraftThreadStarted={() => (isDraftingNewThread = true)}
    onThreadCleared={() => {
      isDraftingNewThread = false
      activeAiThreadId = null
    }}
    onActiveThreadChanged={(id) => {
      if (id) {
        isDraftingNewThread = false
        activeAiThreadId = id
      }
    }}
  />
{/snippet}

{#snippet threadsSidebarContent()}
  <div class="flex-1 min-h-0 flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] select-none">
    <!-- Header Sidebar Daftar Thread -->
    <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0">
      <div class="flex items-center gap-2 min-w-0">
        <MessagesSquare class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
        <span class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
          Semua Thread
        </span>
        {#if workspaceThreads.length > 0}
          <span class="text-[10px] font-sans px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]/70">
            {workspaceThreads.length}
          </span>
        {/if}
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onclick={startFreshThreadFromSidebar}
          title="Thread Baru"
          aria-label="Thread Baru"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Plus class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onclick={loadWorkspaceThreads}
          title="Muat ulang daftar thread"
          aria-label="Muat ulang daftar thread"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <RefreshCw class="w-3 h-3 {isLoadingThreads ? 'animate-spin' : ''}" />
        </button>
        <button
          type="button"
          onclick={() => {
            isThreadsPanelOpen = false
          }}
          title="Tutup Daftar Thread"
          aria-label="Tutup Daftar Thread"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <X class="w-3 h-3" />
        </button>
      </div>
    </div>

    <!-- Search Bar Thread -->
    <div class="p-2.5 border-b border-[var(--border-color)]/70 bg-[var(--bg-secondary)]/40 shrink-0">
      <div class="h-8 flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] focus-within:border-[var(--accent-blue)] transition-colors">
        <Search class="w-3.5 h-3.5 text-[var(--text-muted)] ml-2.5 shrink-0 pointer-events-none" />
        <input
          type="text"
          bind:value={threadSearchQuery}
          placeholder="Cari thread atau topik..."
          class="flex-1 min-w-0 h-full bg-transparent px-2 text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />
        {#if threadSearchQuery}
          <button
            type="button"
            onclick={() => (threadSearchQuery = '')}
            aria-label="Bersihkan pencarian"
            class="p-1 mr-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X class="w-3 h-3" />
          </button>
        {/if}
      </div>
    </div>

    <!-- Daftar Thread -->
    <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
      {#if isLoadingThreads && workspaceThreads.length === 0}
        <div class="py-12 flex flex-col items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
          <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
          <span>Memuat daftar thread...</span>
        </div>
      {:else if filteredThreads.length === 0}
        <div class="py-12 px-4 flex flex-col items-center justify-center text-center gap-2.5">
          <div class="text-xs font-sans font-medium text-[var(--text-primary)]">
            {threadSearchQuery ? 'Thread tidak ditemukan' : 'Belum ada thread percakapan'}
          </div>
          <p class="text-[11px] font-sans text-[var(--text-secondary)] leading-relaxed max-w-[230px]">
            {threadSearchQuery
              ? 'Coba kata kunci lain atau bersihkan kolom pencarian.'
              : 'Mulai percakapan baru untuk berdiskusi materi dengan AI atau membuat bidang belajar.'}
          </p>
          {#if !threadSearchQuery}
            <button
              type="button"
              onclick={startFreshThreadFromSidebar}
              class="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>Buat Thread Baru</span>
            </button>
          {/if}
        </div>
      {:else}
        {#each filteredThreads as thread (thread.id)}
          {@const isCurrent = !isDraftingNewThread && thread.id === activeAiThreadId}
          <div
            class="group relative rounded-xl transition-colors {isCurrent
              ? 'bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent-blue)_22%,transparent)]'
              : 'bg-transparent hover:bg-[var(--bg-hover)]'}"
          >
            {#if renamingThreadId === thread.id}
              <div class="px-3 py-2.5 flex items-center gap-1.5" data-thread-action-menu>
                <input
                  bind:this={threadRenameInputEl}
                  type="text"
                  bind:value={renamingThreadTitle}
                  placeholder="Nama thread..."
                  aria-label="Ganti nama thread"
                  onkeydown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      commitRenameThread(thread.id)
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      cancelRenameThread()
                    }
                  }}
                  class="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--accent-blue)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onclick={() => commitRenameThread(thread.id)}
                  title="Simpan nama"
                  aria-label="Simpan nama thread"
                  class="p-1 rounded text-[var(--accent-green)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
                >
                  <Check class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onclick={cancelRenameThread}
                  title="Batal"
                  aria-label="Batal ganti nama"
                  class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </div>
            {:else}
              <div class="relative flex items-start">
                <button
                  type="button"
                  onclick={() => openThreadFromSidebar(thread.id)}
                  class="flex-1 min-w-0 text-left px-3 py-2.5 pr-8 flex flex-col gap-1.5 focus:outline-none rounded-xl"
                >
                  <div class="flex items-center justify-between gap-2 min-w-0">
                    <div class="flex items-center gap-1.5 min-w-0">
                      {#if thread.acpAgentId}
                        <AcpAgentIcon
                          agent={acpAgents.find((a) => a.id === thread.acpAgentId) || null}
                          agentId={thread.acpAgentId}
                          sizeClass="w-3.5 h-3.5"
                          fallbackClass="text-[var(--text-primary)]"
                        />
                      {:else}
                        <Sparkles class="w-3.5 h-3.5 shrink-0 {isCurrent ? 'text-[var(--accent-blue)]' : 'text-[var(--text-secondary)]'}" />
                      {/if}
                      <span
                        class="text-xs font-sans font-medium truncate {isCurrent
                          ? 'text-[var(--accent-blue)]'
                          : 'text-[var(--text-primary)]'}"
                        title={thread.title}
                      >
                        {thread.title}
                      </span>
                    </div>
                    <span class="text-[10px] font-sans text-[var(--text-muted)] shrink-0">
                      {formatThreadRelativeTime(thread.updatedAt)}
                    </span>
                  </div>

                  {#if thread.lastMessagePreview}
                    <p class="text-[11px] font-sans text-[var(--text-secondary)] line-clamp-2 leading-snug break-words">
                      {thread.lastMessagePreview}
                    </p>
                  {/if}
                </button>

                <!-- Dropdown Opsi Thread (Ganti Nama & Hapus) -->
                <div class="absolute top-2 right-2" data-thread-action-menu>
                  <button
                    type="button"
                    onclick={(e) => {
                      e.stopPropagation()
                      confirmDeleteThreadId = null
                      threadMenuOpenId = threadMenuOpenId === thread.id ? null : thread.id
                    }}
                    title="Opsi thread"
                    aria-label="Opsi thread {thread.title}"
                    aria-expanded={threadMenuOpenId === thread.id}
                    aria-haspopup="menu"
                    class="p-1 rounded transition-colors {threadMenuOpenId === thread.id
                      ? 'opacity-100 text-[var(--text-primary)] bg-[var(--bg-surface)]'
                      : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'}"
                  >
                    <MoreHorizontal class="w-3.5 h-3.5" />
                  </button>

                  {#if threadMenuOpenId === thread.id}
                    <div
                      role="menu"
                      class="absolute right-0 top-full mt-1 w-36 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl py-1 z-40"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onclick={(e) => {
                          e.stopPropagation()
                          startRenameThread(thread)
                        }}
                        class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2 transition-colors"
                      >
                        <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                        <span>Ganti Nama</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onclick={(e) => {
                          e.stopPropagation()
                          threadMenuOpenId = null
                          confirmDeleteThreadId = thread.id
                        }}
                        class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--accent-red)] hover:bg-[var(--bg-hover)] flex items-center gap-2 transition-colors"
                      >
                        <Trash2 class="w-3.5 h-3.5 shrink-0" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  {/if}
                </div>
              </div>
            {/if}

            {#if confirmDeleteThreadId === thread.id}
              <div class="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
                <span class="text-[10px] font-sans text-[var(--accent-red)]">Hapus thread ini?</span>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    onclick={() => (confirmDeleteThreadId = null)}
                    class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onclick={() => handleDeleteThreadFromSidebar(thread.id)}
                    class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-red)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  </div>
{/snippet}

  <!-- 8. Docked / Expandable Right AI Sidebar (Chat AI / Semua Thread) -->
  {#if (rightActivePanel !== null || shouldMountRightChat) && !isLeftExpandedChat}
    {#if rightActivePanel !== null && !isRightExpandedChat}
      <!-- Resize Sash Right Sidebar -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        role="separator"
        aria-orientation="vertical"
        onmousedown={() => (activeResizer = 'rightai')}
        class="w-1 h-full cursor-col-resize bg-transparent hover:bg-[var(--accent-blue)]/60 active:bg-[var(--accent-blue)] transition-colors shrink-0 z-20"
      ></div>
    {/if}

    <section
      aria-label={rightActivePanel === 'threads' && !isRightExpandedChat ? 'Sidebar Semua Thread' : 'Sidebar Chat AI'}
      style={isRightExpandedChat ? '' : `width: ${sidebarBudgetInfo.right}px`}
      class="{isRightExpandedChat
        ? 'flex-1 min-w-0'
        : rightActivePanel === null
          ? 'hidden'
          : 'shrink-0 border-l border-[var(--border-color)]'} h-full min-w-0 overflow-hidden flex flex-col z-20 bg-[var(--bg-primary)]"
    >
      {#if shouldMountRightChat}
        <div class={rightActivePanel === 'chat' || isRightExpandedChat ? 'flex-1 min-w-0 min-h-0 flex flex-col' : 'hidden'}>
          {@render aiChatSidebarContent()}
        </div>
      {/if}

      {#if rightActivePanel === 'threads' && !isRightExpandedChat}
        {@render threadsSidebarContent()}
      {/if}
    </section>
  {/if}

  <!-- 9. Right Activity Rail (Ditampilkan bila ada tombol Chat AI / Thread di kanan) -->
  {#if hasRightRailButtons}
    <aside
      aria-label="Panel Asisten AI"
      class="w-11 shrink-0 h-full bg-[var(--bg-secondary)] border-l border-[var(--border-color)] flex flex-col items-center justify-between py-2.5 z-30 select-none"
    >
      <div class="flex flex-col items-center gap-1.5 w-full">
        {#if chatButtonPosition === 'right'}
          {@const isRightChatBtnActive = isChatPanelOpen}
          <div class="relative w-full flex justify-center">
            {#if isRightChatBtnActive}
              <span
                class="absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-l bg-[var(--accent-blue)]"
                aria-hidden="true"
              ></span>
            {/if}
            <button
              type="button"
              onclick={handleAiChatRailClick}
              onmouseenter={() => (hoveredRailId = 'ai-assistant')}
              onmouseleave={() => {
                if (hoveredRailId === 'ai-assistant') hoveredRailId = null
              }}
              aria-label="Chat AI"
              class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isRightChatBtnActive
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
        {/if}

        {#if threadButtonPosition === 'right'}
          {@const isRightThreadsBtnActive = isThreadsPanelOpen && !isAiChatExpanded}
          <div class="relative w-full flex justify-center">
            {#if isRightThreadsBtnActive}
              <span
                class="absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-l bg-[var(--accent-blue)]"
                aria-hidden="true"
              ></span>
            {/if}
            <button
              type="button"
              onclick={handleThreadsRailClick}
              onmouseenter={() => (hoveredRailId = 'ai-threads')}
              onmouseleave={() => {
                if (hoveredRailId === 'ai-threads') hoveredRailId = null
              }}
              aria-label="Semua Thread"
              class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isRightThreadsBtnActive
                ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
            >
              <MessagesSquare class="w-4 h-4 stroke-[1.85]" />
            </button>

            {#if hoveredRailId === 'ai-threads'}
              <div
                role="tooltip"
                class="pointer-events-none absolute right-full mr-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
              >
                Semua Thread
              </div>
            {/if}
          </div>
        {/if}
      </div>
    </aside>
  {/if}

  <!-- Context Menu Pohon File (Klik Kanan) -->
  {#if treeContextMenu.visible}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={closeTreeContextMenu}
      oncontextmenu={(e) => {
        e.preventDefault()
        closeTreeContextMenu()
      }}
      class="fixed inset-0 z-50"
    >
      <div
        role="menu"
        tabindex="-1"
        aria-label="Menu Aksi File"
        onclick={(e) => e.stopPropagation()}
        style="left: {treeContextMenu.x}px; top: {treeContextMenu.y}px"
        class="fixed w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 select-none"
      >
        {#if treeContextMenu.item?.type === 'file'}
          {@const ctxItem = treeContextMenu.item}
          {@const isMd = ctxItem.extension === '.md' || ctxItem.name?.toLowerCase().endsWith('.md')}
          <button
            type="button"
            role="menuitem"
            onclick={() => {
              closeTreeContextMenu()
              handleFileTreeOpen(ctxItem)
            }}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            {#if isMd}
              <FileText class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              <span>Buka File</span>
            {:else}
              <ExternalLink class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              <span>Buka dengan Aplikasi Default</span>
            {/if}
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleStartTreeRename(ctxItem)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span class="flex items-center gap-2">
              <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <span>Ubah Nama</span>
            </span>
            <span class="text-[10px] font-sans text-[var(--text-muted)]">F2</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleDuplicateTreeFile(ctxItem)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Duplikat</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleCopyTreeRelativePath(ctxItem)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <ClipboardCopy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Salin Path Relatif</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleRevealTreeEntryInExplorer(ctxItem)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FolderOpen class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Tampilkan di Explorer</span>
          </button>

          <div class="my-1 border-t border-[var(--border-color)]/70"></div>

          <button
            type="button"
            role="menuitem"
            onclick={() => requestDeleteTreeEntry(ctxItem)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-colors"
          >
            <Trash2 class="w-3.5 h-3.5 shrink-0" />
            <span>Hapus File</span>
          </button>
        {:else if treeContextMenu.item?.type === 'directory'}
          {@const ctxDir = treeContextMenu.item}
          {@const ctxField = extractFieldFromFolderItem(ctxDir)}
          <button
            type="button"
            role="menuitem"
            onclick={() => {
              closeTreeContextMenu()
              startInlineCreateNote(ctxField, ctxDir)
            }}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FilePlus2 class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
            <span>Catatan Baru</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => openNewFolderModal(ctxDir)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FolderPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Folder Baru di Sini</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleStartTreeRename(ctxDir)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span class="flex items-center gap-2">
              <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <span>Ubah Nama</span>
            </span>
            <span class="text-[10px] font-sans text-[var(--text-muted)]">F2</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleCopyTreeRelativePath(ctxDir)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <ClipboardCopy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Salin Path Relatif</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => handleRevealTreeEntryInExplorer(ctxDir)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FolderOpen class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Tampilkan di Explorer</span>
          </button>

          <div class="my-1 border-t border-[var(--border-color)]/70"></div>

          <button
            type="button"
            role="menuitem"
            onclick={() => requestDeleteTreeEntry(ctxDir)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-colors"
          >
            <Trash2 class="w-3.5 h-3.5 shrink-0" />
            <span>Hapus Folder</span>
          </button>
        {:else}
          <button
            type="button"
            role="menuitem"
            onclick={() => {
              closeTreeContextMenu()
              startInlineCreateNote()
            }}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FilePlus2 class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
            <span>Catatan Baru</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => openNewFolderModal(null)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <FolderPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Folder Baru</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onclick={() => {
              closeTreeContextMenu()
              loadWorkspaceGraph()
            }}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <RefreshCw class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Muat Ulang Pohon Folder</span>
          </button>
        {/if}
      </div>
    </div>
  {/if}
  <!-- Modal Konfirmasi Hapus File/Folder -->
  {#if pendingDeleteTreeItem}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => !isDeletingTreeItem && (pendingDeleteTreeItem = null)}
      class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
    >
      <div
        onclick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        class="w-full max-w-[400px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        <div class="p-5 flex items-start gap-3">
          <div class="w-9 h-9 rounded-lg bg-[var(--accent-red)]/15 border border-[var(--accent-red)]/30 flex items-center justify-center text-[var(--accent-red)] shrink-0">
            <Trash2 class="w-4 h-4" />
          </div>
          <div class="min-w-0 flex-1">
            <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
              Hapus {pendingDeleteTreeItem.type === 'directory' ? 'Folder' : 'File'}?
            </h3>
            <p class="mt-1 text-xs font-sans text-[var(--text-secondary)] leading-relaxed break-words">
              {pendingDeleteTreeItem.type === 'directory'
                ? `Folder "${pendingDeleteTreeItem.name}" beserta seluruh isinya akan dihapus secara permanen dari workspace.`
                : `File "${pendingDeleteTreeItem.name}" akan dihapus secara permanen dari workspace.`}
            </p>
            <p class="mt-2 px-2.5 py-1.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)] truncate">
              {pendingDeleteTreeItem.relativePath}
            </p>
          </div>
        </div>
        <div class="px-5 py-3 bg-[var(--bg-secondary)]/70 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isDeletingTreeItem}
            onclick={() => (pendingDeleteTreeItem = null)}
            class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isDeletingTreeItem}
            onclick={confirmDeleteTreeEntry}
            class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-red)] text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {isDeletingTreeItem ? 'Menghapus...' : 'Hapus'}
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- Modal Buat Folder Baru -->
  {#if newFolderModal.open}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => !newFolderModal.isSubmitting && (newFolderModal = { ...newFolderModal, open: false })}
      class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
    >
      <div
        onclick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        class="w-full max-w-[400px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
      >
        <div class="px-5 py-3.5 border-b border-[var(--border-color)]/80 bg-[var(--bg-secondary)]/70 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <FolderPlus class="w-4 h-4 text-[var(--accent-blue)]" />
            <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">Folder Baru</h3>
          </div>
          <button
            type="button"
            disabled={newFolderModal.isSubmitting}
            onclick={() => (newFolderModal = { ...newFolderModal, open: false })}
            class="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            aria-label="Tutup dialog"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <form onsubmit={submitNewFolderModal} class="p-5 space-y-3">
          <div>
            <label for="new-folder-name-input" class="block text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
              Nama Folder
            </label>
            <input
              id="new-folder-name-input"
              bind:this={newFolderInputEl}
              bind:value={newFolderModal.name}
              type="text"
              disabled={newFolderModal.isSubmitting}
              placeholder="Contoh: Referensi, Ringkasan, Modul 1..."
              class="w-full h-9 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
            />
            {#if newFolderModal.error}
              <p class="mt-1.5 text-xs font-sans text-[var(--accent-red)]">{newFolderModal.error}</p>
            {/if}
          </div>
          <div class="px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)]/70 border border-[var(--border-color)]/60 flex items-center justify-between gap-2 text-[11px]">
            <span class="font-sans text-[var(--text-muted)] shrink-0">Lokasi induk</span>
            <span class="font-sans text-[var(--text-secondary)] truncate">{newFolderModal.parentLabel}</span>
          </div>
          <div class="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={newFolderModal.isSubmitting}
              onclick={() => (newFolderModal = { ...newFolderModal, open: false })}
              class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!newFolderModal.name.trim() || newFolderModal.isSubmitting}
              class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-45 transition-opacity"
            >
              {newFolderModal.isSubmitting ? 'Membuat...' : 'Buat Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}
</div>

<script>
  import { untrack, tick, onDestroy } from 'svelte'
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
    Sparkles,
    Pencil,
    Box,
    Layers,
    Magnet
  } from 'lucide-svelte'
  import MarkdownIt from 'markdown-it'
  import { renderEnhancedKatexHtml } from '../markdown/mathUtils.js'
  import { mathHoverPreview } from '../markdown/mathHover.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import FileTreeItem from './FileTreeItem.svelte'
  import RoadmapFlowNode from './RoadmapFlowNode.svelte'
  import RoadmapGroupNode from './RoadmapGroupNode.svelte'
  import RoadmapEditorInspector from './RoadmapEditorInspector.svelte'
  import {
    isReferenceCountedForProgress,
    normalizeReferenceItem,
    resolveNodeDescriptionAndReferences
  } from '../roadmapReferences.js'

  const descMd = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true
  })

  const defaultDescLinkOpen =
    descMd.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  descMd.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const targetIdx = tokens[idx].attrIndex('target')
    if (targetIdx < 0) tokens[idx].attrPush(['target', '_blank'])
    else tokens[idx].attrs[targetIdx][1] = '_blank'

    const relIdx = tokens[idx].attrIndex('rel')
    if (relIdx < 0) tokens[idx].attrPush(['rel', 'noopener noreferrer'])
    else tokens[idx].attrs[relIdx][1] = 'noopener noreferrer'

    return defaultDescLinkOpen(tokens, idx, options, env, self)
  }

  function escapeDescAttr(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  function renderDescMathSafe(latex, displayMode = false) {
    const clean = String(latex || '').trim()
    if (!clean) return null
    const compact = !displayMode && getCompactInlineMathHover()
    const res = renderEnhancedKatexHtml(clean, {
      displayMode,
      compactInlineFractions: compact
    })
    return res.html ? res : null
  }

  function buildDescMathTag(res, asBlock = false) {
    if (!res) return ''
    const escaped = escapeDescAttr(res.originalLatex)
    if (asBlock) {
      return `<div class="ai-math-block" data-math-latex="${escaped}">${res.html}</div>`
    }
    const compactCls = res.wasCompacted ? ' is-compacted-math' : ''
    return `<span class="ai-math-inline${compactCls}" data-math-latex="${escaped}">${res.html}</span>`
  }

  function renderNodeDescriptionMarkdown(rawText) {
    if (!rawText) return ''
    let text = String(rawText).replace(/\r\n/g, '\n')
    const placeholders = []
    const makeToken = (html, isBlock = false) => {
      const idx = placeholders.length
      placeholders.push(html)
      return isBlock ? `\n\n@@DESC_MATH_BLK_${idx}@@\n\n` : `@@DESC_MATH_INL_${idx}@@`
    }

    const codeSegments = []
    text = text.replace(/(^|\n)(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n\2(?=\n|$)/g, (match) => {
      const idx = codeSegments.length
      codeSegments.push(match)
      return `\n@@DESC_CODE_FENCE_${idx}@@\n`
    })

    text = text.replace(/\$\$\s*\n([\s\S]*?)\n\s*\$\$/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, true)
      return rendered ? makeToken(buildDescMathTag(rendered, true), true) : _m
    })
    text = text.replace(/\\\[\s*\n([\s\S]*?)\n\s*\\\]/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, true)
      return rendered ? makeToken(buildDescMathTag(rendered, true), true) : _m
    })

    const inlineCodeSegments = []
    text = text.replace(/`([^`\n]+)`/g, (match) => {
      const idx = inlineCodeSegments.length
      inlineCodeSegments.push(match)
      return `@@DESC_INLINE_CODE_${idx}@@`
    })

    text = text.replace(/(?<!\\)\$\$([^\n]+?)(?<!\\)\$\$/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, true)
      return rendered ? makeToken(buildDescMathTag(rendered, true), true) : _m
    })
    text = text.replace(/\\\[([^\n]+?)\\\]/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, true)
      return rendered ? makeToken(buildDescMathTag(rendered, true), true) : _m
    })
    text = text.replace(/\\\(([^\n]+?)\\\)/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, false)
      return rendered ? makeToken(buildDescMathTag(rendered, false), false) : _m
    })
    text = text.replace(/(?<!\\)\$(?!\s|\$)([^\n$]+?)(?<!\s|\\)\$/g, (_m, latex) => {
      const rendered = renderDescMathSafe(latex, false)
      return rendered ? makeToken(buildDescMathTag(rendered, false), false) : _m
    })

    text = text.replace(/@@DESC_INLINE_CODE_(\d+)@@/g, (_m, i) => inlineCodeSegments[Number(i)])
    text = text.replace(/\n@@DESC_CODE_FENCE_(\d+)@@\n/g, (_m, i) => codeSegments[Number(i)])

    let rendered = descMd.render(text)
    rendered = rendered.replace(/<p>@@DESC_MATH_BLK_(\d+)@@<\/p>/g, (_m, i) => placeholders[Number(i)])
    rendered = rendered.replace(/@@DESC_MATH_BLK_(\d+)@@/g, (_m, i) => placeholders[Number(i)])
    rendered = rendered.replace(/@@DESC_MATH_INL_(\d+)@@/g, (_m, i) => placeholders[Number(i)])
    return rendered
  }

  const nodeTypes = {
    roadmapTopic: RoadmapFlowNode,
    roadmapGroup: RoadmapGroupNode
  }

  let {
    workspacePath = '',
    fields = [],
    roadmaps = {},
    allNotes = [],
    activeField = $bindable(null),
    onSelectField = () => {},
    onCreateNewFieldPrompt = () => {},
    onCreateEmptyField = async () => {},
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

  const GROUP_MIN_CHILD_X = 12
  const GROUP_MIN_CHILD_Y = 50
  const GROUP_PAD_RIGHT = 12
  const GROUP_PAD_BOTTOM = 12

  // State Mode Editor Roadmap
  let isEditorMode = $state(false)
  let selectedGroupId = $state(null)
  let selectedEdgeId = $state(null)
  let liveDragPos = $state(null)
  let isSnapToGrid = $state(true)
  let editorInspectorRef = $state(null)
  let workspacePracticeItems = $state([])
  let pendingPersistTimer = null
  let pendingPersistPayload = null
  let saveRequestSeq = 0

  // State accordion pada drawer kanan subtopik
  let isRelationsSectionOpen = $state(true)
  let isReferencesSectionOpen = $state(true)
  let isNotesSectionOpen = $state(true)
  let isQuestionsSectionOpen = $state(true)
  let isCodingSectionOpen = $state(true)

  // Form inline di drawer kanan subtopik
  let isAddingNote = $state(false)
  let newNoteTitle = $state('')
  let isSavingNote = $state(false)

  let isAddingReference = $state(false)
  let newRefTitle = $state('')
  let newRefUrl = $state('')
  let newRefType = $state('Article')
  let newRefOptional = $state(false)
  let newRefPaid = $state(false)

  // Latihan soal & coding terhubung langsung ke halaman Latihan

  // Form inline untuk menambah Sumber Web di sidebar kiri Roadmap
  let isAddingWebSource = $state(false)
  let newWebTitle = $state('')
  let newWebUrl = $state('')

  // Modal buat bidang dengan AI
  let isNewFieldModalOpen = $state(false)
  let newFieldInput = $state('')

  // Modal buat bidang kosong manual
  let isEmptyFieldModalOpen = $state(false)
  let emptyFieldNameInput = $state('')
  let emptyFieldDescInput = $state('')
  let emptyFieldError = $state('')
  let isCreatingEmptyField = $state(false)
  let emptyFieldNameInputEl = $state(null)

  // Modal konfirmasi hapus bidang
  let fieldPendingDelete = $state(null)
  let isDeletingField = $state(false)

  // State Svelte Flow (wajib $state.raw untuk @xyflow/svelte v2)
  let flowNodes = $state.raw([])
  let flowEdges = $state.raw([])
  let lastSyncedField = null

  async function refreshWorkspacePracticeItems() {
    if (!workspacePath) {
      workspacePracticeItems = []
      return
    }
    try {
      const items = await window.api?.practice?.list?.(workspacePath)
      if (Array.isArray(items)) {
        workspacePracticeItems = items
      }
    } catch {
      // Abaikan jika gagal memuat daftar latihan
    }
  }

  $effect(() => {
    if (workspacePath && activeField) {
      refreshWorkspacePracticeItems()
    }
  })

  let currentRoadmap = $derived(activeField && roadmaps?.[activeField] ? roadmaps[activeField] : null)

  let selectedNode = $derived.by(() => {
    if (!currentRoadmap || !selectedNodeId) return null
    return (currentRoadmap.nodes || []).find((n) => n.id === selectedNodeId) || null
  })

  let selectedGroup = $derived.by(() => {
    if (!currentRoadmap || !selectedGroupId) return null
    return (currentRoadmap.groups || []).find((g) => g.id === selectedGroupId) || null
  })

  let selectedEdge = $derived.by(() => {
    if (!currentRoadmap || !selectedEdgeId) return null
    return (currentRoadmap.edges || []).find((e) => e.id === selectedEdgeId) || null
  })

  function computeNodeProgress(node) {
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

  function computeLocalRoadmapProgress(rm) {
    const nodes = Array.isArray(rm?.nodes) ? rm.nodes : []
    if (nodes.length === 0) return { completed: 0, total: 0 }
    let completed = 0
    let total = 0
    for (const node of nodes) {
      const p = computeNodeProgress(node)
      completed += p.completed
      total += p.total
    }
    return { completed, total: Math.max(total, 1) }
  }

  let selectedNodeResolved = $derived(
    selectedNode
      ? resolveNodeDescriptionAndReferences(selectedNode, activeField, {
          allowEmptyDescription: Boolean(currentRoadmap?.isManual)
        })
      : { cleanDescription: '', references: [] }
  )
  let selectedNodeDescription = $derived(selectedNodeResolved.cleanDescription)
  let selectedNodeReferences = $derived(selectedNodeResolved.references)
  let selectedNodeProgress = $derived(
    selectedNode ? computeNodeProgress({ ...selectedNode, references: selectedNodeReferences }) : null
  )

  let renderedNodeDescription = $derived(renderNodeDescriptionMarkdown(selectedNodeDescription))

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
          onResizeEnd: handleResizeGroupEnd
        }
      }
    })

    const groupById = new Map(rawGroups.map((g) => [g.id, g]))
    const topicFlowNodes = rawNodes.map((n) => {
      const prog = computeNodeProgress(n)
      const preservedMeasured = prevMeasuredById.get(n.id)
      const parentGroup = n.groupId && validGroupIds.has(n.groupId) ? groupById.get(n.groupId) : null
      const hasValidParent = Boolean(parentGroup)
      const rawX = Number.isFinite(n.position?.x) ? n.position.x : 0
      const rawY = Number.isFinite(n.position?.y) ? n.position.y : 0
      const childPos = hasValidParent
        ? {
            x: Math.max(GROUP_MIN_CHILD_X, rawX),
            y: Math.max(GROUP_MIN_CHILD_Y, rawY)
          }
        : { x: rawX, y: rawY }
      const groupW = Number.isFinite(parentGroup?.width) ? parentGroup.width : 320
      const groupH = Number.isFinite(parentGroup?.height) ? parentGroup.height : 220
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
          progressPct: prog.pct,
          isCompleted: prog.pct >= 100 || Boolean(n.completed),
          completedCount: prog.completed,
          totalCount: prog.total,
          isEditorMode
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
    const editorMode = isEditorMode
    const activeSelectedEdgeId = selectedEdgeId
    const editorFocusNodeId = hoveredNodeId || selectedNodeId

    flowEdges = rawEdges.map((e) => {
      if (editorMode) {
        const isSelected = Boolean(activeSelectedEdgeId && e.id === activeSelectedEdgeId)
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

  function getDifficultyBadgeClass(difficulty) {
    const d = String(difficulty || 'Sedang').toLowerCase()
    if (d === 'mudah') return 'roadmap-badge-mudah'
    if (d === 'sulit') return 'roadmap-badge-sulit'
    return 'roadmap-badge-sedang'
  }

  function getReferenceTagClass(type) {
    const t = String(type || 'Article').trim().toLowerCase()
    if (t === 'video') return 'roadmap-ref-tag-video'
    if (t === 'course') return 'roadmap-ref-tag-course'
    if (t === 'docs') return 'roadmap-ref-tag-docs'
    if (t === 'book') return 'roadmap-ref-tag-book'
    if (t === 'paper') return 'roadmap-ref-tag-paper'
    if (t === 'blog') return 'roadmap-ref-tag-blog'
    return 'roadmap-ref-tag-article'
  }

  function flushPendingPersist() {
    if (pendingPersistTimer) {
      clearTimeout(pendingPersistTimer)
      pendingPersistTimer = null
    }
    if (pendingPersistPayload) {
      const payload = pendingPersistPayload
      pendingPersistPayload = null
      persistCurrentRoadmap(payload.roadmap, {
        fieldNameOverride: payload.fieldName
      })
    }
  }

  onDestroy(() => {
    flushPendingPersist()
  })

  function openFieldRoadmap(fieldName, { editorMode = false } = {}) {
    flushPendingPersist()
    activeField = fieldName
    isEditorMode = Boolean(editorMode)
    selectedNodeId = null
    selectedGroupId = null
    selectedEdgeId = null
    hoveredNodeId = null
    liveDragPos = null
    isAddingNote = false
    isAddingReference = false
    onSelectField(fieldName)
  }

  function closeFieldRoadmap() {
    flushPendingPersist()
    activeField = null
    isEditorMode = false
    selectedNodeId = null
    selectedGroupId = null
    selectedEdgeId = null
    hoveredNodeId = null
    liveDragPos = null
    isAddingNote = false
    isAddingReference = false
    onSelectField(null)
  }

  function toggleEditorMode(nextMode = !isEditorMode) {
    const targetMode = Boolean(nextMode)
    if (targetMode === isEditorMode) return
    if (!targetMode) {
      flushPendingPersist()
      selectedGroupId = null
      selectedEdgeId = null
      liveDragPos = null
    } else {
      refreshWorkspacePracticeItems()
    }
    isEditorMode = targetMode
  }

  function selectRoadmapNode(nodeId) {
    if (!nodeId) return
    selectedNodeId = nodeId
    selectedGroupId = null
    selectedEdgeId = null
    isAddingNote = false
    isAddingReference = false
  }

  function selectRoadmapGroup(groupId) {
    if (!groupId) return
    selectedGroupId = groupId
    selectedNodeId = null
    selectedEdgeId = null
  }

  function selectRoadmapEdge(edgeId) {
    if (!edgeId) return
    selectedEdgeId = edgeId
    selectedNodeId = null
    selectedGroupId = null
  }

  async function persistCurrentRoadmap(mutatedRoadmap, { autoLayout = false, fieldNameOverride = null } = {}) {
    const targetField = fieldNameOverride || activeField
    if (!workspacePath || !targetField || !mutatedRoadmap) return
    const reqId = ++saveRequestSeq
    try {
      const payload = {
        ...mutatedRoadmap,
        preserveManualDescriptions: true,
        ...(autoLayout ? { autoLayout: true } : {})
      }
      const saved = await window.api?.workspace?.saveRoadmap({
        workspacePath,
        fieldName: targetField,
        roadmap: payload
      })
      if (saved && reqId === saveRequestSeq) {
        onRoadmapUpdated(targetField, saved)
      }
    } catch (err) {
      onNotify('Gagal menyimpan perubahan roadmap', err?.message || 'Terjadi kesalahan.')
    } finally {
      // Selesai menyimpan perubahan roadmap
    }
  }

  function commitRoadmapMutation(mutatedRoadmap, { immediate = false, autoLayout = false } = {}) {
    if (!activeField || !mutatedRoadmap) return
    const targetField = activeField
    mutatedRoadmap.progress = computeLocalRoadmapProgress(mutatedRoadmap)
    onRoadmapUpdated(targetField, mutatedRoadmap)

    if (pendingPersistTimer) {
      clearTimeout(pendingPersistTimer)
      pendingPersistTimer = null
    }

    if (immediate || autoLayout) {
      pendingPersistPayload = null
      persistCurrentRoadmap(mutatedRoadmap, { autoLayout, fieldNameOverride: targetField })
      return
    }

    pendingPersistPayload = { fieldName: targetField, roadmap: mutatedRoadmap }
    pendingPersistTimer = setTimeout(() => {
      const payload = pendingPersistPayload
      pendingPersistTimer = null
      pendingPersistPayload = null
      if (payload) {
        persistCurrentRoadmap(payload.roadmap, { fieldNameOverride: payload.fieldName })
      }
    }, 340)
  }

  function ensureGroupFitsNode(group, pos) {
    if (!group || !pos) return
    const minW = Math.max(288, Math.round((pos.x ?? GROUP_MIN_CHILD_X) + 252))
    const minH = Math.max(152, Math.round((pos.y ?? GROUP_MIN_CHILD_Y) + 86))
    if (!Number.isFinite(group.width) || group.width < minW) {
      group.width = minW
    }
    if (!Number.isFinite(group.height) || group.height < minH) {
      group.height = minH
    }
  }

  function handleUpdateFieldDescription(nextDescription) {
    if (!currentRoadmap) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    next.description = String(nextDescription ?? '')
    commitRoadmapMutation(next, { immediate: false })
  }

  function computeNewFreeNodePosition(roadmapObj) {
    const rawNodes = Array.isArray(roadmapObj?.nodes) ? roadmapObj.nodes : []
    const rawGroups = Array.isArray(roadmapObj?.groups) ? roadmapObj.groups : []
    const freeNodes = rawNodes.filter((n) => !n.groupId)
    if (freeNodes.length > 0) {
      const last = freeNodes[freeNodes.length - 1]
      const lx = Math.round(last.position?.x ?? 100)
      const ly = Math.round(last.position?.y ?? 100)
      const col = freeNodes.length % 3
      return col === 0 ? { x: 100, y: ly + 96 } : { x: lx + 256, y: ly }
    }
    if (rawGroups.length > 0) {
      const maxBottom = rawGroups.reduce(
        (acc, g) => Math.max(acc, (g.position?.y ?? 0) + (g.height ?? 200)),
        80
      )
      return { x: 100, y: Math.round(maxBottom + 64) }
    }
    return { x: 120, y: 120 }
  }

  async function handleAddNode({ groupId = null, position = null, title = '' } = {}) {
    if (!currentRoadmap) return null
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.nodes)) next.nodes = []
    if (!Array.isArray(next.groups)) next.groups = []

    const targetGroup = groupId ? next.groups.find((g) => g.id === groupId) || null : null
    const newId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const cleanTitle = String(title || '').trim() || `Topik ${next.nodes.length + 1}`

    let pos
    if (targetGroup) {
      const members = next.nodes.filter((n) => n.groupId === targetGroup.id)
      pos = position
        ? {
            x: Math.max(GROUP_MIN_CHILD_X, Math.round(position.x)),
            y: Math.max(GROUP_MIN_CHILD_Y, Math.round(position.y))
          }
        : { x: 18, y: GROUP_MIN_CHILD_Y + members.length * 68 }
      ensureGroupFitsNode(targetGroup, pos)
    } else if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
      pos = { x: Math.round(position.x), y: Math.round(position.y) }
    } else {
      pos = computeNewFreeNodePosition(next)
    }

    const createdNode = {
      id: newId,
      title: cleanTitle,
      group: targetGroup ? targetGroup.title || '' : '',
      ...(targetGroup ? { groupId: targetGroup.id } : {}),
      description: '',
      completed: false,
      position: pos,
      references: [],
      notes: [],
      questions: [],
      coding: []
    }
    next.nodes.push(createdNode)

    commitRoadmapMutation(next, { immediate: true })
    selectRoadmapNode(newId)
    await tick()
    editorInspectorRef?.focusNodeTitle?.()
    return newId
  }

  async function handleAddChildNode(parentNodeId) {
    if (!currentRoadmap || !parentNodeId) return null
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.nodes)) next.nodes = []
    if (!Array.isArray(next.edges)) next.edges = []
    if (!Array.isArray(next.groups)) next.groups = []

    const parent = next.nodes.find((n) => n.id === parentNodeId)
    if (!parent) return null

    const targetGroup = parent.groupId ? next.groups.find((g) => g.id === parent.groupId) || null : null
    const outgoingCount = next.edges.filter((e) => e.source === parentNodeId).length
    const baseX = Math.round(parent.position?.x ?? 120)
    const baseY = Math.round(parent.position?.y ?? 120)

    let pos
    if (targetGroup) {
      pos = {
        x: Math.max(GROUP_MIN_CHILD_X, baseX + (outgoingCount > 0 ? outgoingCount * 28 : 0)),
        y: Math.max(GROUP_MIN_CHILD_Y, baseY + 86)
      }
      ensureGroupFitsNode(targetGroup, pos)
    } else {
      pos = {
        x: baseX + outgoingCount * 240,
        y: baseY + 116
      }
    }

    const newId = `node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    next.nodes.push({
      id: newId,
      title: `Topik ${next.nodes.length + 1}`,
      group: targetGroup ? targetGroup.title || '' : '',
      ...(targetGroup ? { groupId: targetGroup.id } : {}),
      description: '',
      completed: false,
      position: pos,
      references: [],
      notes: [],
      questions: [],
      coding: []
    })

    next.edges.push({
      id: `edge_${parentNodeId}__${newId}_${Date.now().toString(36)}`,
      source: parentNodeId,
      target: newId
    })

    commitRoadmapMutation(next, { immediate: true })
    selectRoadmapNode(newId)
    await tick()
    editorInspectorRef?.focusNodeTitle?.()
    return newId
  }

  function handleUpdateNode(nodeId, patch, { immediate = false } = {}) {
    if (!currentRoadmap || !nodeId || !patch) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    if ('title' in patch) {
      target.title = String(patch.title ?? '')
    }
    if ('description' in patch) {
      target.description = String(patch.description ?? '')
    }
    if ('completed' in patch) {
      target.completed = Boolean(patch.completed)
    }
    if (patch.position && typeof patch.position === 'object') {
      const parentGroup = target.groupId
        ? (next.groups || []).find((g) => g.id === target.groupId) || null
        : null
      const rawX = Number.isFinite(patch.position.x) ? Math.round(patch.position.x) : Math.round(target.position?.x ?? 0)
      const rawY = Number.isFinite(patch.position.y) ? Math.round(patch.position.y) : Math.round(target.position?.y ?? 0)
      target.position = parentGroup
        ? { x: Math.max(GROUP_MIN_CHILD_X, rawX), y: Math.max(GROUP_MIN_CHILD_Y, rawY) }
        : { x: rawX, y: rawY }
      if (parentGroup) {
        ensureGroupFitsNode(parentGroup, target.position)
      }
    }

    commitRoadmapMutation(next, { immediate })
  }

  function handleChangeNodeGroup(nodeId, targetGroupId) {
    if (!currentRoadmap || !nodeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const oldGroup = target.groupId
      ? (next.groups || []).find((g) => g.id === target.groupId) || null
      : null
    const newGroup = targetGroupId
      ? (next.groups || []).find((g) => g.id === targetGroupId) || null
      : null

    if ((oldGroup?.id || null) === (newGroup?.id || null)) return

    const absX = Math.round((oldGroup?.position?.x ?? 0) + (target.position?.x ?? 0))
    const absY = Math.round((oldGroup?.position?.y ?? 0) + (target.position?.y ?? 0))

    if (newGroup) {
      const members = (next.nodes || []).filter((n) => n.groupId === newGroup.id && n.id !== nodeId)
      const relPos = {
        x: 18,
        y: GROUP_MIN_CHILD_Y + members.length * 68
      }
      target.groupId = newGroup.id
      target.group = newGroup.title || ''
      target.position = relPos
      ensureGroupFitsNode(newGroup, relPos)
    } else {
      delete target.groupId
      target.group = ''
      target.position = { x: absX, y: absY }
    }

    commitRoadmapMutation(next, { immediate: true })
  }

  function handleDeleteNode(nodeId) {
    if (!currentRoadmap || !nodeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    next.nodes = (next.nodes || []).filter((n) => n.id !== nodeId)
    const removedEdgeIds = new Set(
      (next.edges || [])
        .filter((e) => e.source === nodeId || e.target === nodeId)
        .map((e) => e.id)
    )
    next.edges = (next.edges || []).filter((e) => !removedEdgeIds.has(e.id))

    if (selectedNodeId === nodeId) selectedNodeId = null
    if (hoveredNodeId === nodeId) hoveredNodeId = null
    if (selectedEdgeId && removedEdgeIds.has(selectedEdgeId)) selectedEdgeId = null

    commitRoadmapMutation(next, { immediate: true })
  }

  async function handleAddGroup() {
    if (!currentRoadmap) return null
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.groups)) next.groups = []

    const newId = `group_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    let pos = { x: 80, y: 80 }
    if (next.groups.length > 0) {
      const last = next.groups[next.groups.length - 1]
      const col = next.groups.length % 3
      pos =
        col === 0
          ? {
              x: 80,
              y: Math.round((last.position?.y ?? 80) + (last.height ?? 220) + 56)
            }
          : {
              x: Math.round((last.position?.x ?? 80) + (last.width ?? 320) + 48),
              y: Math.round(last.position?.y ?? 80)
            }
    }

    next.groups.push({
      id: newId,
      title: `Kelompok ${next.groups.length + 1}`,
      level: '',
      position: pos,
      width: 320,
      height: 220
    })

    commitRoadmapMutation(next, { immediate: true })
    selectRoadmapGroup(newId)
    await tick()
    editorInspectorRef?.focusGroupTitle?.()
    return newId
  }

  function handleUpdateGroup(groupId, patch, { immediate = false } = {}) {
    if (!currentRoadmap || !groupId || !patch) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.groups || []).find((g) => g.id === groupId)
    if (!target) return

    if ('title' in patch) {
      const nextTitle = String(patch.title ?? '')
      target.title = nextTitle
      for (const node of next.nodes || []) {
        if (node.groupId === groupId) {
          node.group = nextTitle
        }
      }
    }
    if ('level' in patch) {
      target.level = String(patch.level ?? '')
    }
    if (patch.position && typeof patch.position === 'object') {
      target.position = {
        x: Number.isFinite(patch.position.x) ? Math.round(patch.position.x) : Math.round(target.position?.x ?? 0),
        y: Number.isFinite(patch.position.y) ? Math.round(patch.position.y) : Math.round(target.position?.y ?? 0)
      }
    }
    if ('width' in patch && Number.isFinite(patch.width)) {
      target.width = Math.max(288, Math.round(patch.width))
    }
    if ('height' in patch && Number.isFinite(patch.height)) {
      target.height = Math.max(152, Math.round(patch.height))
    }

    commitRoadmapMutation(next, { immediate })
  }

  function handleResizeGroupEnd(groupId, params) {
    if (!isEditorMode || !groupId || !params) return
    handleUpdateGroup(
      groupId,
      {
        position: {
          x: Math.round(params.x),
          y: Math.round(params.y)
        },
        width: Math.max(288, Math.round(params.width)),
        height: Math.max(152, Math.round(params.height))
      },
      { immediate: true }
    )
  }

  function handleDeleteGroup(groupId) {
    if (!currentRoadmap || !groupId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const targetGroup = (next.groups || []).find((g) => g.id === groupId)
    if (!targetGroup) return

    const gx = Math.round(targetGroup.position?.x ?? 0)
    const gy = Math.round(targetGroup.position?.y ?? 0)

    for (const node of next.nodes || []) {
      if (node.groupId === groupId) {
        node.position = {
          x: gx + Math.round(node.position?.x ?? 0),
          y: gy + Math.round(node.position?.y ?? 0)
        }
        delete node.groupId
        node.group = ''
      }
    }

    next.groups = (next.groups || []).filter((g) => g.id !== groupId)
    if (selectedGroupId === groupId) selectedGroupId = null

    commitRoadmapMutation(next, { immediate: true })
  }

  function validateEdgeConnection(connection) {
    if (!currentRoadmap || !connection?.source || !connection?.target) return false
    if (connection.source === connection.target) return false
    const rawNodes = Array.isArray(currentRoadmap.nodes) ? currentRoadmap.nodes : []
    const nodeIds = new Set(rawNodes.map((n) => n.id))
    if (!nodeIds.has(connection.source) || !nodeIds.has(connection.target)) return false
    const rawEdges = Array.isArray(currentRoadmap.edges) ? currentRoadmap.edges : []
    const duplicate = rawEdges.some(
      (e) => e.source === connection.source && e.target === connection.target
    )
    return !duplicate
  }

  function handleAddEdge(sourceId, targetId) {
    if (!currentRoadmap || !validateEdgeConnection({ source: sourceId, target: targetId })) {
      return false
    }
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.edges)) next.edges = []
    next.edges.push({
      id: `edge_${sourceId}__${targetId}_${Date.now().toString(36)}`,
      source: sourceId,
      target: targetId
    })
    commitRoadmapMutation(next, { immediate: true })
    return true
  }

  function handleConnectNodes(connection) {
    if (!isEditorMode) return
    handleAddEdge(connection?.source, connection?.target)
  }

  function handleDeleteEdge(edgeId) {
    if (!currentRoadmap || !edgeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    next.edges = (next.edges || []).filter((e) => e.id !== edgeId)
    if (selectedEdgeId === edgeId) selectedEdgeId = null
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleReverseEdge(edgeId) {
    if (!currentRoadmap || !edgeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const edge = (next.edges || []).find((e) => e.id === edgeId)
    if (!edge) return
    const alreadyExists = (next.edges || []).some(
      (e) => e.id !== edgeId && e.source === edge.target && e.target === edge.source
    )
    if (alreadyExists) {
      onNotify('Relasi sudah ada', 'Relasi dengan arah sebaliknya sudah tersedia pada roadmap ini.')
      return
    }
    const prevSource = edge.source
    edge.source = edge.target
    edge.target = prevSource
    commitRoadmapMutation(next, { immediate: true })
  }

  function updateNodeCompletionFlag(targetNode) {
    if (!targetNode) return
    const qs = Array.isArray(targetNode.questions) ? targetNode.questions : []
    const cs = Array.isArray(targetNode.coding) ? targetNode.coding : []
    const refs = Array.isArray(targetNode.references) ? targetNode.references : []
    const countableRefs = refs.filter((r) => isReferenceCountedForProgress(r))
    const hasTrackable = qs.length + cs.length + countableRefs.length > 0
    if (hasTrackable) {
      targetNode.completed = computeNodeProgress(targetNode).pct >= 100
    }
  }

  function handleAddNodeReferenceLink(nodeId, refInput) {
    if (!currentRoadmap || !nodeId || !refInput) return
    const cleanTitle = String(refInput.title || '').trim()
    let cleanUrl = String(refInput.url || '').trim()
    if (!cleanTitle && !cleanUrl) return

    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`
    }
    if (!cleanUrl) {
      cleanUrl =
        refInput.type === 'Video'
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanTitle)}`
          : `https://duckduckgo.com/?q=${encodeURIComponent(cleanTitle)}`
    }

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
      allowEmptyDescription: Boolean(next?.isManual)
    })
    target.description = resolved.cleanDescription
    target.references = [...resolved.references]
    target.manualReferences = true

    const created = normalizeReferenceItem(
      {
        id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle || cleanUrl,
        url: cleanUrl,
        type: refInput.type || 'Article',
        optional: Boolean(refInput.optional),
        paid: Boolean(refInput.paid),
        completed: false
      },
      target.references.length
    )
    if (created) {
      const exists = target.references.some(
        (r) =>
          (created.url && r.url && r.url.toLowerCase() === created.url.toLowerCase()) ||
          r.title.toLowerCase() === created.title.toLowerCase()
      )
      if (!exists) {
        target.references.push(created)
      }
    }

    updateNodeCompletionFlag(target)
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodeReferenceLink(nodeId, targetRef) {
    if (!currentRoadmap || !nodeId || !targetRef) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
      allowEmptyDescription: Boolean(next?.isManual)
    })
    target.description = resolved.cleanDescription
    target.manualReferences = true
    target.references = resolved.references.filter((r) => {
      if (targetRef.id && r.id === targetRef.id) return false
      if (targetRef.url && r.url && r.url.toLowerCase() === targetRef.url.toLowerCase()) return false
      if (targetRef.title && r.title.toLowerCase() === String(targetRef.title).toLowerCase()) return false
      return true
    })

    updateNodeCompletionFlag(target)
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleAddNodeNoteLink(nodeId, noteInput) {
    if (!currentRoadmap || !nodeId || !noteInput) return
    const cleanTitle = String(noteInput.title || '').trim()
    const relPath = String(noteInput.relativePath || '').trim() || null
    if (!cleanTitle && !relPath) return

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return
    if (!Array.isArray(target.notes)) target.notes = []

    const relLower = relPath ? relPath.replace(/\\/g, '/').toLowerCase() : ''
    const titleLower = cleanTitle.toLowerCase()
    const duplicate = target.notes.some(
      (n) =>
        (relLower && String(n.relativePath || '').replace(/\\/g, '/').toLowerCase() === relLower) ||
        (titleLower && String(n.title || '').trim().toLowerCase() === titleLower)
    )
    if (!duplicate) {
      target.notes.push({
        id: noteInput.id || `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle || relPath,
        ...(relPath ? { relativePath: relPath } : {})
      })
    }

    if (Array.isArray(next.unlinkedNoteKeys) && next.unlinkedNoteKeys.length > 0) {
      next.unlinkedNoteKeys = next.unlinkedNoteKeys.filter((k) => {
        const keyLower = String(k || '').replace(/\\/g, '/').trim().toLowerCase()
        return keyLower !== relLower && keyLower !== titleLower
      })
    }

    commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodeNoteLink(nodeId, targetNote) {
    if (!currentRoadmap || !nodeId || !targetNote) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const relLower = String(targetNote.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
    const titleLower = String(targetNote.title || '').trim().toLowerCase()

    target.notes = (Array.isArray(target.notes) ? target.notes : []).filter((n) => {
      if (targetNote.id && n.id === targetNote.id) return false
      const nRel = String(n.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
      if (relLower && nRel === relLower) return false
      if (titleLower && String(n.title || '').trim().toLowerCase() === titleLower) return false
      return true
    })

    const stillLinkedSomewhere = (next.nodes || []).some((node) =>
      (Array.isArray(node.notes) ? node.notes : []).some((n) => {
        const nRel = String(n.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
        const nTitle = String(n.title || '').trim().toLowerCase()
        return (relLower && nRel === relLower) || (titleLower && nTitle === titleLower)
      })
    )
    if (!stillLinkedSomewhere) {
      if (!Array.isArray(next.unlinkedNoteKeys)) next.unlinkedNoteKeys = []
      const keyToStore = relLower || titleLower
      if (keyToStore && !next.unlinkedNoteKeys.includes(keyToStore)) {
        next.unlinkedNoteKeys.push(keyToStore)
      }
    }

    commitRoadmapMutation(next, { immediate: true })
  }

  function handleAddNodePracticeLink(nodeId, kind, practiceItem) {
    if (!currentRoadmap || !nodeId || !practiceItem) return
    const itemKey = String(practiceItem.relativePath || practiceItem.id || '')
      .replace(/\\/g, '/')
      .trim()
      .toLowerCase()
    if (!itemKey) return

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    if (!Array.isArray(target.linkedPracticeKeys)) target.linkedPracticeKeys = []
    if (!target.linkedPracticeKeys.some((k) => String(k || '').toLowerCase() === itemKey)) {
      target.linkedPracticeKeys.push(itemKey)
    }
    if (Array.isArray(target.unlinkedPracticeKeys)) {
      target.unlinkedPracticeKeys = target.unlinkedPracticeKeys.filter(
        (k) => String(k || '').toLowerCase() !== itemKey
      )
    }

    const listKey = kind === 'coding' ? 'coding' : 'questions'
    if (!Array.isArray(target[listKey])) target[listKey] = []
    const diffNum = Number(practiceItem.difficulty) || 2
    const diffLabel = diffNum <= 3 ? 'Mudah' : diffNum <= 6 ? 'Sedang' : 'Sulit'
    const exists = target[listKey].some(
      (entry) =>
        String(entry.relativePath || entry.id || '')
          .replace(/\\/g, '/')
          .trim()
          .toLowerCase() === itemKey
    )
    if (!exists) {
      target[listKey].push({
        id: practiceItem.relativePath || practiceItem.id,
        title: practiceItem.title || 'Latihan',
        category: practiceItem.category || listKey,
        difficulty: diffLabel,
        difficultyLevel: diffNum,
        completed: practiceItem.status === 'solved',
        status: practiceItem.status || 'unanswered',
        score: practiceItem.score ?? null,
        filePath: practiceItem.path || '',
        relativePath: practiceItem.relativePath || '',
        language: practiceItem.language || '',
        subtopic: practiceItem.subtopic || ''
      })
    }

    updateNodeCompletionFlag(target)
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleRemoveNodePracticeLink(nodeId, kind, targetEntry) {
    if (!currentRoadmap || !nodeId || !targetEntry) return
    const itemKey = String(targetEntry.relativePath || targetEntry.id || '')
      .replace(/\\/g, '/')
      .trim()
      .toLowerCase()

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const listKey = kind === 'coding' ? 'coding' : 'questions'
    target[listKey] = (Array.isArray(target[listKey]) ? target[listKey] : []).filter((entry) => {
      if (targetEntry.id && entry.id === targetEntry.id) return false
      const eKey = String(entry.relativePath || entry.id || '')
        .replace(/\\/g, '/')
        .trim()
        .toLowerCase()
      return !itemKey || eKey !== itemKey
    })

    if (itemKey) {
      if (Array.isArray(target.linkedPracticeKeys)) {
        target.linkedPracticeKeys = target.linkedPracticeKeys.filter(
          (k) => String(k || '').toLowerCase() !== itemKey
        )
      }
      if (!Array.isArray(target.unlinkedPracticeKeys)) target.unlinkedPracticeKeys = []
      if (!target.unlinkedPracticeKeys.some((k) => String(k || '').toLowerCase() === itemKey)) {
        target.unlinkedPracticeKeys.push(itemKey)
      }
    }

    updateNodeCompletionFlag(target)
    commitRoadmapMutation(next, { immediate: true })
  }

  function handleAutoLayoutRoadmap() {
    if (!currentRoadmap) return
    flushPendingPersist()
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    commitRoadmapMutation(next, { immediate: true, autoLayout: true })
  }

  function handleNodeDrag({ targetNode, nodes }) {
    if (!isEditorMode) return
    const list = Array.isArray(nodes) && nodes.length > 0 ? nodes : targetNode ? [targetNode] : []
    const activeId = selectedNodeId || selectedGroupId || targetNode?.id
    const tracked = list.find((n) => n.id === activeId) || targetNode || list[0]
    if (tracked?.id && tracked.position) {
      liveDragPos = {
        id: tracked.id,
        x: Math.round(tracked.position.x),
        y: Math.round(tracked.position.y)
      }
    }
  }

  async function handleNodeDragStop({ targetNode, nodes }) {
    liveDragPos = null
    if (!isEditorMode || !currentRoadmap) return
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
      if (Math.abs(nx - ox) > 1 || Math.abs(ny - oy) > 1) {
        rGroup.position = { x: nx, y: ny }
        changed = true
      }
    }

    for (const rNode of next.nodes || []) {
      const newPos = posMap.get(rNode.id)
      if (!newPos) continue
      let nx = Math.round(newPos.x)
      let ny = Math.round(newPos.y)
      if (rNode.groupId) {
        nx = Math.max(GROUP_MIN_CHILD_X, nx)
        ny = Math.max(GROUP_MIN_CHILD_Y, ny)
      }
      const ox = Math.round(rNode.position?.x ?? 0)
      const oy = Math.round(rNode.position?.y ?? 0)
      if (Math.abs(nx - ox) > 1 || Math.abs(ny - oy) > 1) {
        rNode.position = { x: nx, y: ny }
        if (rNode.groupId) {
          const parentGroup = (next.groups || []).find((g) => g.id === rNode.groupId)
          if (parentGroup) ensureGroupFitsNode(parentGroup, rNode.position)
        }
        changed = true
      }
    }

    if (changed) {
      commitRoadmapMutation(next, { immediate: true })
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

  async function toggleNodeReferenceCompleted(nodeId, targetRef) {
    if (!currentRoadmap || !nodeId || !targetRef) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
      allowEmptyDescription: Boolean(currentRoadmap?.isManual)
    })
    target.description = resolved.cleanDescription
    target.references = resolved.references.map((r) => {
      const sameId = targetRef.id && r.id === targetRef.id
      const sameUrl = targetRef.url && r.url && r.url.toLowerCase() === targetRef.url.toLowerCase()
      const sameTitle = r.title.toLowerCase() === String(targetRef.title || '').toLowerCase()
      if (sameId || sameUrl || sameTitle) {
        return { ...r, completed: !r.completed }
      }
      return r
    })

    const countableCount = target.references.filter((r) => isReferenceCountedForProgress(r)).length
    const hasTrackable =
      (Array.isArray(target.questions) ? target.questions.length : 0) +
        (Array.isArray(target.coding) ? target.coding.length : 0) +
        countableCount >
      0
    if (hasTrackable) {
      target.completed = computeNodeProgress(target).pct >= 100
    }

    next.progress = computeLocalRoadmapProgress(next)
    onRoadmapUpdated(activeField, next)
    await persistCurrentRoadmap(next)
  }

  async function handleAddNodeReference(e) {
    e?.preventDefault()
    const cleanTitle = newRefTitle.trim()
    let cleanUrl = newRefUrl.trim()
    if (!cleanTitle || !currentRoadmap || !selectedNodeId) return
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`
    }
    if (!cleanUrl) {
      cleanUrl =
        newRefType === 'Video'
          ? `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanTitle)}`
          : `https://duckduckgo.com/?q=${encodeURIComponent(cleanTitle)}`
    }

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
    if (!target) return

    const resolved = resolveNodeDescriptionAndReferences(target, activeField, {
      allowEmptyDescription: Boolean(currentRoadmap?.isManual)
    })
    target.description = resolved.cleanDescription
    target.references = [...resolved.references]

    const created = normalizeReferenceItem(
      {
        id: `ref_${Date.now()}`,
        title: cleanTitle,
        url: cleanUrl,
        type: newRefType,
        optional: newRefOptional,
        paid: newRefPaid,
        completed: false
      },
      target.references.length
    )
    if (created) {
      target.references.push(created)
    }

    const countableCount = target.references.filter((r) => isReferenceCountedForProgress(r)).length
    const hasTrackable =
      (Array.isArray(target.questions) ? target.questions.length : 0) +
        (Array.isArray(target.coding) ? target.coding.length : 0) +
        countableCount >
      0
    if (hasTrackable) {
      target.completed = computeNodeProgress(target).pct >= 100
    }

    next.progress = computeLocalRoadmapProgress(next)
    onRoadmapUpdated(activeField, next)
    await persistCurrentRoadmap(next)

    newRefTitle = ''
    newRefUrl = ''
    newRefType = 'Article'
    newRefOptional = false
    newRefPaid = false
    isAddingReference = false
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

  async function openEmptyFieldModal() {
    emptyFieldNameInput = ''
    emptyFieldDescInput = ''
    emptyFieldError = ''
    isEmptyFieldModalOpen = true
    await tick()
    emptyFieldNameInputEl?.focus()
  }

  async function handleEmptyFieldSubmit(e) {
    e?.preventDefault()
    if (isCreatingEmptyField) return
    const cleanName = emptyFieldNameInput.trim()
    if (!cleanName) {
      emptyFieldError = 'Nama bidang wajib diisi.'
      return
    }
    const alreadyExists = fields.some(
      (f) => String(f?.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (alreadyExists) {
      emptyFieldError = `Bidang "${cleanName}" sudah ada di workspace ini.`
      return
    }

    emptyFieldError = ''
    isCreatingEmptyField = true
    try {
      const createdName = await onCreateEmptyField({
        fieldName: cleanName,
        description: emptyFieldDescInput.trim()
      })
      if (createdName) {
        isEmptyFieldModalOpen = false
        emptyFieldNameInput = ''
        emptyFieldDescInput = ''
        openFieldRoadmap(createdName, { editorMode: true })
      }
    } catch (err) {
      emptyFieldError = err?.message || 'Gagal membuat bidang kosong.'
    } finally {
      isCreatingEmptyField = false
    }
  }

  async function confirmDeleteField() {
    const targetField = fieldPendingDelete
    if (!targetField || isDeletingField) return
    isDeletingField = true
    try {
      await onDeleteField(targetField)
      if (activeField && activeField.trim().toLowerCase() === targetField.trim().toLowerCase()) {
        activeField = null
        isEditorMode = false
        selectedNodeId = null
        selectedGroupId = null
        selectedEdgeId = null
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

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      if (isEmptyFieldModalOpen && !isCreatingEmptyField) {
        isEmptyFieldModalOpen = false
        return
      }
      if (isNewFieldModalOpen) {
        isNewFieldModalOpen = false
        return
      }
      if (!fieldPendingDelete && (selectedNodeId || selectedGroupId || selectedEdgeId)) {
        selectedNodeId = null
        selectedGroupId = null
        selectedEdgeId = null
      }
      return
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && isEditorMode && selectedEdgeId) {
      const tag = String(document.activeElement?.tagName || '').toUpperCase()
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        document.activeElement?.isContentEditable
      if (!isTyping) {
        e.preventDefault()
        handleDeleteEdge(selectedEdgeId)
      }
    }
  }}
/>

<div class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden select-none min-w-0">
  {#if !activeField}
    <!-- ===================================================================== -->
    <!-- STATE 1: HALAMAN MENU BIDANG / PILIHAN BIDANG                         -->
    <!-- ===================================================================== -->
    <div class="h-12 px-8 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-4 shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <h1 class="text-sm font-mono font-semibold text-[var(--text-primary)] tracking-tight truncate">
          Materi Belajar
        </h1>
        <span class="px-2 py-0.5 rounded-full text-[10px] font-mono border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] shrink-0">
          {fields.length} bidang
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onclick={() => (isNewFieldModalOpen = true)}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Sparkles class="w-3.5 h-3.5" />
          <span>Buat dengan AI</span>
        </button>

        <button
          type="button"
          onclick={openEmptyFieldModal}
          class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-mono font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Buat Kosong</span>
        </button>
      </div>
    </div>

    <div class="flex-1 overflow-y-auto px-8 py-8">
      <div class="max-w-[1140px] mx-auto">
        {#if fields.length > 0}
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
                    <div class="flex items-center gap-2 min-w-0 flex-wrap">
                      <h2 class="text-base font-mono font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug break-words">
                        {field.name}
                      </h2>
                      {#if meta.isManual}
                        <span class="px-1.5 py-0.5 rounded text-[10px] font-mono border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)] shrink-0">
                          Manual
                        </span>
                      {/if}
                    </div>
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
                  <p
                    class="mt-2.5 text-xs font-mono leading-relaxed line-clamp-2 {meta.isDescriptionEmpty
                      ? 'italic text-[var(--text-muted)]'
                      : 'text-[var(--text-secondary)]'}"
                  >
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
          </div>
        {:else}
          <div class="max-w-lg mx-auto mt-12 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/55 px-8 py-12 text-center">
            <div class="w-11 h-11 mx-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--accent-blue)] mb-4">
              <Layers class="w-5 h-5" />
            </div>
            <h2 class="text-sm font-mono font-semibold text-[var(--text-primary)]">
              Belum ada bidang pembelajaran
            </h2>
            <p class="mt-2 text-xs font-sans text-[var(--text-secondary)] leading-relaxed">
              Mulai dengan menyusun kurikulum dan roadmap otomatis bersama AI, atau buat bidang kosong untuk merancang peta topik sendiri secara manual.
            </p>
            <div class="mt-6 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onclick={() => (isNewFieldModalOpen = true)}
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-mono font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Sparkles class="w-3.5 h-3.5" />
                <span>Buat dengan AI</span>
              </button>
              <button
                type="button"
                onclick={openEmptyFieldModal}
                class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-mono font-medium text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5" />
                <span>Buat Kosong</span>
              </button>
            </div>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <!-- ===================================================================== -->
    <!-- STATE 2 & 3: HALAMAN ROADMAP (SVELTE FLOW) & SIDEBAR KANAN SUBTOPIK   -->
    <!-- ===================================================================== -->
    {@const progress = currentRoadmap?.progress || { completed: 0, total: 0 }}
    {@const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0}

    <!-- Top Tab Bar: Roadmap [Nama_Topik] x -->
    <div class="h-9 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-stretch justify-between pr-3 shrink-0">
      <div class="flex items-stretch">
        <div class="inline-flex items-center gap-2.5 px-3.5 bg-[var(--bg-surface)] border-r border-[var(--border-color)] text-xs font-mono font-medium text-[var(--text-primary)]">
          <span class="truncate max-w-[320px]">Roadmap {activeField}</span>
          {#if isEditorMode}
            <span class="roadmap-editor-tab-badge px-1.5 py-0.5 rounded text-[10px] font-mono">
              Editor
            </span>
          {/if}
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

    <!-- Main Body: [Panel Kiri: Progress & Sumber] | [Tengah: Svelte Flow DAG] + [Overlay Drawer Kanan: Detail Subtopik] -->
    <div class="relative flex-1 flex overflow-hidden min-h-0">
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
              onclick={() => toggleEditorMode()}
              aria-pressed={isEditorMode}
              title={isEditorMode
                ? 'Keluar dari Mode Editor Roadmap'
                : 'Aktifkan Mode Editor untuk menambah, menggeser, dan menghubungkan node'}
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition-colors cursor-pointer {isEditorMode
                ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-[#21252B] font-medium'
                : 'roadmap-hover-blue-border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:text-[var(--accent-blue)]'}"
            >
              {#if isEditorMode}
                <Check class="w-3.5 h-3.5" />
                <span>Selesai Edit</span>
              {:else}
                <Pencil class="w-3.5 h-3.5" />
                <span>Mode Editor</span>
              {/if}
            </button>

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
              <marker
                id="roadmap-arrow-neutral"
                viewBox="-10 -10 20 20"
                refX="0"
                refY="0"
                markerWidth="13"
                markerHeight="13"
                markerUnits="strokeWidth"
                orient="auto-start-reverse"
              >
                <polyline
                  points="-5,-4 0,0 -5,4 -5,-4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="1"
                  style="stroke: var(--roadmap-edge-color); fill: var(--roadmap-edge-color);"
                />
              </marker>
              <marker
                id="roadmap-arrow-selected"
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
                  style="stroke: var(--accent-yellow); fill: var(--accent-yellow);"
                />
              </marker>
            </defs>
          </svg>

          {#if isEditorMode}
            <!-- Toolbar Mengambang Mode Editor -->
            <div class="roadmap-editor-toolbar absolute top-3 left-3 z-20 flex items-center gap-1 p-1 rounded-xl border border-[var(--border-color)] backdrop-blur-sm shadow-lg">
              <button
                type="button"
                onclick={() => handleAddNode()}
                title="Tambah node topik baru"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <Plus class="w-3.5 h-3.5" />
                <span>Tambah Node</span>
              </button>

              <button
                type="button"
                onclick={handleAddGroup}
                title="Tambah kelompok / wadah topik baru"
                class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <Box class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                <span>Kelompok</span>
              </button>

              <div class="w-px h-4 bg-[var(--border-color)] mx-0.5"></div>

              <button
                type="button"
                onclick={() => (isSnapToGrid = !isSnapToGrid)}
                aria-pressed={isSnapToGrid}
                title={isSnapToGrid ? 'Nonaktifkan snap ke grid (16px)' : 'Aktifkan snap ke grid (16px)'}
                class="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-mono transition-colors cursor-pointer {isSnapToGrid
                  ? 'roadmap-toolbar-toggle-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
              >
                <Magnet class="w-3.5 h-3.5" />
                <span>Snap</span>
              </button>

              <button
                type="button"
                onclick={handleAutoLayoutRoadmap}
                disabled={(currentRoadmap?.nodes?.length || 0) === 0}
                title="Susun ulang posisi node secara otomatis"
                class="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <Layers class="w-3.5 h-3.5" />
                <span>Rapikan</span>
              </button>
            </div>
          {/if}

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
              nodesDraggable={isEditorMode}
              nodesConnectable={isEditorMode}
              elementsSelectable={isEditorMode}
              edgesFocusable={isEditorMode}
              snapGrid={isEditorMode && isSnapToGrid ? [16, 16] : undefined}
              isValidConnection={validateEdgeConnection}
              onconnect={handleConnectNodes}
              deleteKey={null}
              proOptions={{ hideAttribution: true }}
              onnodeclick={({ node }) => {
                if (node?.type === 'roadmapTopic') {
                  selectRoadmapNode(node.id)
                } else if (isEditorMode && node?.type === 'roadmapGroup') {
                  selectRoadmapGroup(node.id)
                }
              }}
              onedgeclick={({ edge }) => {
                if (isEditorMode && edge?.id) {
                  selectRoadmapEdge(edge.id)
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
              onnodedrag={handleNodeDrag}
              onnodedragstop={handleNodeDragStop}
              onpaneclick={() => {
                selectedNodeId = null
                selectedGroupId = null
                selectedEdgeId = null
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

          {#if (currentRoadmap?.nodes?.length || 0) === 0 && (currentRoadmap?.groups?.length || 0) === 0}
            <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
              <div class="pointer-events-auto max-w-sm rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-sm p-6 text-center shadow-xl">
                <div class="w-10 h-10 mx-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-blue)] mb-3">
                  <Layers class="w-5 h-5" />
                </div>
                <h3 class="text-sm font-mono font-semibold text-[var(--text-primary)]">
                  Kanvas roadmap masih kosong
                </h3>
                <p class="mt-1.5 text-xs font-sans text-[var(--text-secondary)] leading-relaxed">
                  {#if isEditorMode}
                    Tambahkan node topik atau kelompok pertama Anda, lalu hubungkan relasi prasyarat langsung di kanvas.
                  {:else}
                    Aktifkan Mode Editor untuk mulai menyusun node materi, kelompok, deskripsi, dan relasi topik.
                  {/if}
                </p>
                <div class="mt-4 flex items-center justify-center gap-2 flex-wrap">
                  {#if isEditorMode}
                    <button
                      type="button"
                      onclick={() => handleAddNode()}
                      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Plus class="w-3.5 h-3.5" />
                      <span>Tambah Node Pertama</span>
                    </button>
                    <button
                      type="button"
                      onclick={handleAddGroup}
                      class="roadmap-hover-blue-border inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-xs font-mono text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Box class="w-3.5 h-3.5" />
                      <span>Tambah Kelompok</span>
                    </button>
                  {:else}
                    <button
                      type="button"
                      onclick={() => toggleEditorMode(true)}
                      class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-mono font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Pencil class="w-3.5 h-3.5" />
                      <span>Aktifkan Mode Editor</span>
                    </button>
                  {/if}
                </div>
              </div>
            </div>
          {/if}

          {#if hoveredNodeId}
            <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-mono text-[var(--text-secondary)] shadow-sm flex items-center gap-3">
              {#if isEditorMode || roadmapHoverEdgeMode !== 'terminal'}
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full bg-[var(--accent-blue)]"></span>
                  <span>Initial Node (Prasyarat)</span>
                </span>
              {/if}
              {#if isEditorMode || roadmapHoverEdgeMode !== 'initial'}
                <span class="inline-flex items-center gap-1.5">
                  <span class="w-2 h-2 rounded-full bg-[var(--accent-cyan)]"></span>
                  <span>Terminal Node (Lanjutan)</span>
                </span>
              {/if}
            </div>
          {:else if isEditorMode}
            <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
              Seret node untuk memindahkan · Tarik titik sambung untuk relasi · Klik garis untuk edit
            </div>
          {:else if !selectedNode && (currentRoadmap?.nodes?.length || 0) > 0}
            <div class="roadmap-floating-pill pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
              Arahkan kursor ke topik untuk melihat relasi · Klik untuk detail
            </div>
          {/if}
        </div>
      </div>

      <!-- 3. Inspektor Mode Editor (Docked) atau Drawer Kanan Detail Subtopik -->
      {#if isEditorMode}
        <RoadmapEditorInspector
          bind:this={editorInspectorRef}
          {activeField}
          roadmap={currentRoadmap}
          {allNotes}
          practiceItems={workspacePracticeItems}
          {selectedNode}
          {selectedNodeReferences}
          {selectedGroup}
          {selectedEdge}
          {selectedNodeRelations}
          {selectedNodeProgress}
          {liveDragPos}
          onUpdateFieldDescription={handleUpdateFieldDescription}
          onAddNode={handleAddNode}
          onAddChildNode={handleAddChildNode}
          onUpdateNode={handleUpdateNode}
          onChangeNodeGroup={handleChangeNodeGroup}
          onDeleteNode={handleDeleteNode}
          onSelectNode={selectRoadmapNode}
          onAddGroup={handleAddGroup}
          onUpdateGroup={handleUpdateGroup}
          onDeleteGroup={handleDeleteGroup}
          onSelectGroup={selectRoadmapGroup}
          onAddEdge={handleAddEdge}
          onDeleteEdge={handleDeleteEdge}
          onReverseEdge={handleReverseEdge}
          onAutoLayout={handleAutoLayoutRoadmap}
          onAddReference={handleAddNodeReferenceLink}
          onRemoveReference={handleRemoveNodeReferenceLink}
          onAddNoteLink={handleAddNodeNoteLink}
          onRemoveNoteLink={handleRemoveNodeNoteLink}
          onAddPracticeLink={handleAddNodePracticeLink}
          onRemovePracticeLink={handleRemoveNodePracticeLink}
          onOpenWebSource={handleOpenWebSource}
          onOpenPractice={onOpenPractice}
        />
      {:else if selectedNode}
        <!-- Backdrop gelap tanpa blur agar kanvas roadmap tetap tajam namun redup -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          aria-label="Tutup drawer detail subtopik"
          onclick={() => (selectedNodeId = null)}
          class="roadmap-drawer-backdrop absolute inset-0 z-30"
        ></div>

        <aside
          aria-label="Detail Subtopik Roadmap"
          class="roadmap-drawer-panel absolute top-0 right-0 bottom-0 z-40 w-[460px] max-w-[90vw] border-l border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-2xl flex flex-col overflow-y-auto"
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
              {#if renderedNodeDescription}
                <div
                  use:mathHoverPreview
                  class="roadmap-node-desc mt-2 text-xs font-sans text-[var(--text-secondary)] leading-relaxed break-words"
                >
                  {@html renderedNodeDescription}
                </div>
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

            <!-- SEKSI 1: Rujukan (Jenis Tag, Sumber Hyperlink, Checklist Progres) -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isReferencesSectionOpen = !isReferencesSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isReferencesSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Rujukan</span>
                </button>

                <button
                  type="button"
                  onclick={() => {
                    isReferencesSectionOpen = true
                    isAddingReference = !isAddingReference
                  }}
                  title="Tambah rujukan sumber belajar"
                  aria-label="Tambah rujukan sumber belajar"
                  class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                </button>
              </div>

              {#if isReferencesSectionOpen}
                {#if isAddingReference}
                  <form onsubmit={handleAddNodeReference} class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                    <input
                      type="text"
                      bind:value={newRefTitle}
                      placeholder="Judul sumber (mis. MIT 18.01, Artikel, Video)..."
                      class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <div class="flex items-center gap-2">
                      <select
                        bind:value={newRefType}
                        aria-label="Jenis rujukan"
                        class="px-2 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        <option value="Article">Article</option>
                        <option value="Video">Video</option>
                        <option value="Docs">Docs</option>
                        <option value="Book">Book</option>
                        <option value="Course">Course</option>
                        <option value="Blog">Blog</option>
                        <option value="Paper">Paper</option>
                      </select>
                      <input
                        type="text"
                        bind:value={newRefUrl}
                        placeholder="https://... (opsional)"
                        class="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                      />
                    </div>
                    <div class="flex items-center justify-between gap-2 pt-0.5">
                      <div class="flex items-center gap-3 text-[11px] font-mono text-[var(--text-secondary)]">
                        <label class="inline-flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" bind:checked={newRefOptional} class="rounded border-[var(--border-color)]" />
                          <span>Opsional</span>
                        </label>
                        <label class="inline-flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" bind:checked={newRefPaid} class="rounded border-[var(--border-color)]" />
                          <span>Berbayar</span>
                        </label>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <button
                          type="button"
                          onclick={() => (isAddingReference = false)}
                          class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={!newRefTitle.trim()}
                          class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] disabled:opacity-50"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </form>
                {/if}

                <div class="mt-2.5">
                  {#if selectedNodeReferences.length > 0}
                    <div class="grid grid-cols-[74px_1fr_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                      <span>Jenis</span>
                      <span>Sumber</span>
                      <span class="text-right">Selesai</span>
                    </div>

                    <div class="roadmap-divide-y">
                      {#each selectedNodeReferences as ref (ref.id)}
                        {@const countsForProgress = isReferenceCountedForProgress(ref)}
                        <div class="grid grid-cols-[74px_1fr_52px] items-center gap-2 py-2 text-xs font-mono">
                          <div class="flex items-center">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono border truncate max-w-full {getReferenceTagClass(ref.type)}">
                              {ref.type}
                            </span>
                          </div>

                          <div class="min-w-0">
                            <button
                              type="button"
                              onclick={() => handleOpenWebSource(ref.url)}
                              title={ref.url}
                              class="inline-flex items-baseline gap-1 text-left max-w-full text-xs font-mono text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors group"
                            >
                              <span class="underline decoration-[var(--text-muted)] group-hover:decoration-[var(--accent-blue)] underline-offset-2 break-words">
                                {ref.title}
                              </span>
                            </button>
                            {#if !countsForProgress}
                              <div class="mt-0.5 text-[10px] font-mono text-[var(--text-muted)]">
                                {ref.paid && ref.optional
                                  ? 'Opsional & Berbayar · tidak dihitung progres'
                                  : ref.paid
                                    ? 'Berbayar · tidak dihitung progres'
                                    : 'Opsional · tidak dihitung progres'}
                              </div>
                            {/if}
                          </div>

                          <div class="flex justify-end pr-1">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={Boolean(ref.completed)}
                              aria-label="Tandai rujukan {ref.title} sebagai selesai"
                              onclick={() => toggleNodeReferenceCompleted(selectedNode.id, ref)}
                              title={ref.completed
                                ? countsForProgress
                                  ? 'Selesai (dihitung progres)'
                                  : 'Sudah dibaca (tidak dihitung progres)'
                                : countsForProgress
                                  ? 'Tandai selesai'
                                  : 'Tandai dibaca (opsional/berbayar, tidak memengaruhi progres)'}
                              class="w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer {ref.completed
                                ? 'bg-[var(--accent-green)] border-[var(--accent-green)] text-[var(--bg-primary)]'
                                : 'roadmap-check-idle hover:border-[var(--accent-blue)]'}"
                            >
                              {#if ref.completed}
                                <Check class="w-3 h-3 stroke-[2.5]" />
                              {/if}
                            </button>
                          </div>
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="px-2 py-2 text-[11px] font-sans text-[var(--text-muted)]">
                      Belum ada rujukan.
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <!-- SEKSI 2: Catatan -->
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
                    <div class="px-2 py-2 text-[11px] font-sans text-[var(--text-muted)]">
                      Belum ada catatan.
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
                  {#if Array.isArray(selectedNode.questions) && selectedNode.questions.length > 0}
                    <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                      <span>Judul</span>
                      <span class="text-center">Kesulitan</span>
                      <span class="text-right">Selesai</span>
                    </div>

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
                    <div class="px-2 py-2 flex items-center justify-between gap-2 text-[11px] font-sans text-[var(--text-muted)]">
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
                  {#if Array.isArray(selectedNode.coding) && selectedNode.coding.length > 0}
                    <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                      <span>Judul</span>
                      <span class="text-center">Kesulitan</span>
                      <span class="text-right">Selesai</span>
                    </div>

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
                    <div class="px-2 py-2 flex items-center justify-between gap-2 text-[11px] font-sans text-[var(--text-muted)]">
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

  <!-- Modal Buat Bidang Kosong (Manual) -->
  {#if isEmptyFieldModalOpen}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => {
        if (!isCreatingEmptyField) isEmptyFieldModalOpen = false
      }}
      class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-labelledby="empty-field-modal-title"
        onclick={(e) => e.stopPropagation()}
        class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div class="flex items-center justify-between mb-3">
          <h3 id="empty-field-modal-title" class="text-sm font-mono font-semibold text-[var(--text-primary)]">
            Buat Bidang Kosong
          </h3>
          <button
            type="button"
            disabled={isCreatingEmptyField}
            onclick={() => (isEmptyFieldModalOpen = false)}
            aria-label="Tutup dialog buat bidang kosong"
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <p class="text-xs font-sans text-[var(--text-secondary)] mb-4 leading-relaxed">
          Buat bidang pembelajaran baru tanpa AI. Bidang akan langsung dibuka dalam Mode Editor agar Anda dapat menyusun node, kelompok, dan relasi secara manual.
        </p>

        <form onsubmit={handleEmptyFieldSubmit} class="space-y-3.5">
          <div>
            <label
              for="empty-field-name-input"
              class="block text-[11px] font-mono text-[var(--text-secondary)] mb-1.5"
            >
              Nama Bidang
            </label>
            <input
              id="empty-field-name-input"
              bind:this={emptyFieldNameInputEl}
              type="text"
              bind:value={emptyFieldNameInput}
              oninput={() => {
                if (emptyFieldError) emptyFieldError = ''
              }}
              placeholder="Contoh: Arsitektur Komputer, Jaringan Komputer..."
              class="w-full h-10 px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
            />
          </div>

          <div>
            <label
              for="empty-field-desc-input"
              class="block text-[11px] font-mono text-[var(--text-secondary)] mb-1.5"
            >
              Deskripsi Singkat <span class="text-[var(--text-muted)]">(opsional)</span>
            </label>
            <textarea
              id="empty-field-desc-input"
              rows="3"
              bind:value={emptyFieldDescInput}
              placeholder="Cakupan topik atau tujuan belajar bidang ini..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-y leading-relaxed select-text"
            ></textarea>
          </div>

          {#if emptyFieldError}
            <div class="px-3 py-2 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 text-[11px] font-mono text-[var(--accent-red)]">
              {emptyFieldError}
            </div>
          {/if}

          <div class="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isCreatingEmptyField}
              onclick={() => (isEmptyFieldModalOpen = false)}
              class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!emptyFieldNameInput.trim() || isCreatingEmptyField}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Plus class="w-3.5 h-3.5" />
              <span>{isCreatingEmptyField ? 'Membuat...' : 'Buat & Buka Editor'}</span>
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

  .roadmap-editor-toolbar {
    background-color: color-mix(in srgb, var(--bg-secondary) 94%, transparent);
  }

  .roadmap-toolbar-toggle-active {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
  }

  .roadmap-editor-tab-badge {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
    border: 1px solid color-mix(in srgb, var(--accent-blue) 35%, transparent);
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

  .roadmap-ref-tag-article {
    background-color: color-mix(in srgb, var(--accent-green) 15%, transparent);
    color: var(--accent-green);
    border-color: color-mix(in srgb, var(--accent-green) 35%, transparent);
  }

  .roadmap-ref-tag-video {
    background-color: color-mix(in srgb, var(--accent-purple) 16%, transparent);
    color: var(--accent-purple);
    border-color: color-mix(in srgb, var(--accent-purple) 36%, transparent);
  }

  .roadmap-ref-tag-course {
    background-color: color-mix(in srgb, var(--accent-yellow) 16%, transparent);
    color: var(--accent-yellow);
    border-color: color-mix(in srgb, var(--accent-yellow) 36%, transparent);
  }

  .roadmap-ref-tag-docs {
    background-color: color-mix(in srgb, var(--accent-blue) 16%, transparent);
    color: var(--accent-blue);
    border-color: color-mix(in srgb, var(--accent-blue) 36%, transparent);
  }

  .roadmap-ref-tag-book {
    background-color: color-mix(in srgb, var(--accent-cyan) 16%, transparent);
    color: var(--accent-cyan);
    border-color: color-mix(in srgb, var(--accent-cyan) 36%, transparent);
  }

  .roadmap-ref-tag-paper {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    color: var(--accent-red);
    border-color: color-mix(in srgb, var(--accent-red) 35%, transparent);
  }

  .roadmap-ref-tag-blog {
    background-color: color-mix(in srgb, var(--text-secondary) 14%, transparent);
    color: var(--text-secondary);
    border-color: color-mix(in srgb, var(--text-secondary) 32%, transparent);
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

  .roadmap-drawer-backdrop {
    background-color: rgba(0, 0, 0, 0.45);
    backdrop-filter: none;
    animation: roadmapBackdropFade 150ms ease-out;
  }

  .roadmap-drawer-panel {
    animation: roadmapDrawerSlideIn 160ms cubic-bezier(0.16, 1, 0.3, 1);
  }

  .roadmap-node-desc {
    user-select: text;
    -webkit-user-select: text;
  }

  .roadmap-node-desc :global(p) {
    margin: 0 0 0.4rem 0;
  }

  .roadmap-node-desc :global(p:last-child) {
    margin-bottom: 0;
  }

  .roadmap-node-desc :global(strong) {
    font-weight: 600;
    color: var(--text-primary);
  }

  .roadmap-node-desc :global(em) {
    font-style: italic;
  }

  .roadmap-node-desc :global(ul),
  .roadmap-node-desc :global(ol) {
    margin: 0.3rem 0;
    padding-left: 1.15rem;
  }

  .roadmap-node-desc :global(ul) {
    list-style: disc;
  }

  .roadmap-node-desc :global(ol) {
    list-style: decimal;
  }

  .roadmap-node-desc :global(code) {
    font-family: var(--font-mono);
    font-size: 0.9em;
    padding: 0.05rem 0.28rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    color: var(--accent-blue);
  }

  .roadmap-node-desc :global(pre) {
    margin: 0.4rem 0;
    padding: 0.5rem 0.65rem;
    border-radius: 0.45rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    overflow-x: auto;
  }

  .roadmap-node-desc :global(pre code) {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
  }

  .roadmap-node-desc :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .roadmap-node-desc :global(.katex) {
    font-size: 1.03em;
    line-height: 1.2;
  }

  @keyframes roadmapBackdropFade {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes roadmapDrawerSlideIn {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
</style>

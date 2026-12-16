<script>
  import { onMount, tick } from 'svelte'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { renderMarkdownWithMath } from '$lib/markdown/markdownRenderer.js'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'
  import {
    Sparkles,
    Brain,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    Check,
    ArrowUpRight,
    Loader2,
    CheckCircle2,
    XCircle,
    HelpCircle,
    AlertCircle,
    Layers,
    CornerDownLeft,
    Settings,
    RotateCcw,
    FolderOpen,
    X,
    ShieldAlert,
    LogIn,
    ExternalLink,
    Plus,
    Maximize2,
    Minimize2,
    ClipboardCheck,
    FileText,
    Folder,
    MapPin,
    ScrollText
  } from 'lucide-svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'
  import AiChatComposer from './AiChatComposer.svelte'
  import {
    CORE_FALLBACK_SKILLS,
    parseClientSlashCommand,
    buildMentionCandidates,
    tokenizeMessageWithMentions
  } from '$lib/chat/chatComposerUtils.js'

  const FRIENDLY_TOOL_LABELS = {
    ask_user_question: 'Pertanyaan',
    web_search: 'Pencarian Web',
    read_workspace_files: 'Baca Workspace',
    propose_topic_plan: 'Rencana Bidang',
    create_topic_field: 'Buat Bidang',
    write_topic_note: 'Tulis Catatan',
    create_practice_soal: 'Buat Latihan',
    create_coding_practice: 'Latihan Coding',
    create_practice_coding: 'Latihan Coding',
    read_text_file: 'Baca Berkas',
    write_text_file: 'Tulis Berkas',
    read_file: 'Baca Berkas',
    write_file: 'Tulis Berkas',
    search_web: 'Pencarian Web',
    run_terminal: 'Terminal'
  }

  function formatFriendlyToolName(rawName) {
    const cleaned = String(rawName || '')
      .trim()
      .replace(/^mcp__[^_]+__/i, '')
      .replace(/^[a-z0-9_-]+[:/]/i, '')
      .toLowerCase()
    if (!cleaned) return 'Alat AI'
    if (FRIENDLY_TOOL_LABELS[cleaned]) return FRIENDLY_TOOL_LABELS[cleaned]
    const words = cleaned
      .replace(/[_./:-]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (words.length === 0) return 'Alat AI'
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  }

  function renderMarkdown(text) {
    return renderMarkdownWithMath(text, {
      inline: false,
      wrapTables: true,
      compactInlineFractions: getCompactInlineMathHover()
    })
  }

  function renderInlineMarkdown(text) {
    return renderMarkdownWithMath(text, {
      inline: true,
      wrapTables: true,
      compactInlineFractions: getCompactInlineMathHover()
    })
  }

  let {
    workspacePath = '',
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
    isSidebarMode = false,
    isExpanded = false,
    isTabMode = false,
    selectedModel = $bindable('gemini-4-hydrogen'),
    selectedThinking = $bindable('Medium'),
    selectedExternalAgentId = $bindable(null),
    aiModels = [],
    acpAgents = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onRefreshModels = () => {},
    onToggleExpand = () => {},
    onClose = () => {},
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {},
    onWorkspaceDataUpdated = () => {},
    onOpenRoadmap = () => {},
    onOpenNoteFile = null,
    onOpenPracticeFile = () => {},
    onNotify = () => {},
    onPracticeCreated = () => {},
    initialThreadId = null,
    onAiDefaultsChanged = () => {},
    onThreadsUpdated = () => {},
    onActiveThreadChanged = () => {},
    onDraftThreadStarted = () => {},
    onThreadCleared = () => {}
  } = $props()

  let chatScrollContainer = $state(null)
  let composerRef = $state(null)
  let customAnswerInput = $state('')
  let probingWorkingProcessInput = $state('')
  let bottomDockHeight = $state(0)
  let maxBottomSpacerHeight = $state(0)
  let lastSpacerThreadKey = ''
  let selectedAgentMode = $state('default')
  let composerSkills = $state([])

  let allMentionCandidates = $derived.by(() =>
    buildMentionCandidates({ fields, allNotes, roadmaps, fileTree })
  )

  // State thread persisten yang tersinkronisasi dengan proses utama Electron
  let activeThread = $state(null)
  let isLoadingThread = $state(false)
  let isThinking = $state(false)
  let isConfirmingPlan = $state(false)
  let inFlightSteps = $state([])
  let streamingThinking = $state('')
  let streamingText = $state('')
  let expandedThinkingMap = $state({})

  function toggleThinkingMessage(msgId) {
    if (!msgId) return
    expandedThinkingMap = {
      ...expandedThinkingMap,
      [msgId]: !expandedThinkingMap[msgId]
    }
  }

  function getVisibleThoughtSteps(rawSteps, { includeStatus = false } = {}) {
    if (!Array.isArray(rawSteps)) return []
    return rawSteps.filter((step) => {
      if (!step) return false
      if (!includeStatus) {
        if ((step.type === 'status' || step.type === 'thinking-status') && step.status !== 'error') {
          return false
        }
        if (step.status !== 'error' && /^Terhubung ke agen eksternal\b/i.test(String(step.label || ''))) {
          return false
        }
      }
      return true
    })
  }

  function getToolStepCount(steps) {
    return getVisibleThoughtSteps(steps, { includeStatus: false }).filter(
      (s) => s.type !== 'status' && s.type !== 'thinking-status'
    ).length
  }
  let pendingPermission = $state(null)
  let isRespondingPermission = $state(false)
  let isCancelingTurn = $state(false)
  let isAuthenticatingAcp = $state(false)
  let acpAuthProgress = $state(null)

  function canUseOAuthPersonal(err) {
    if (!err || err.code !== 'ACP_AUTH_REQUIRED') return false
    const agentId = err.agentId || activeAcpAgentId
    if (!agentId) return false
    if (agentId === 'antigravity-acp' || agentId === 'gemini') return true
    return Array.isArray(err.authMethods) && err.authMethods.some((m) => m?.id === 'oauth-personal')
  }
  let optimisticUserMsg = $state(null)
  let optimisticProbingResult = $state(null)
  let optimisticPermissionResults = $state([])
  let activeError = $state(null)

  function buildOptimisticQuestionResult(q, answerText, answerKey, workingProcess = '') {
    if (!q) return null
    const isProbing = q.kind === 'probing'
    const options = Array.isArray(q.options) ? q.options : []
    const correctKey = isProbing && q.correctKey ? String(q.correctKey).trim().toUpperCase() : null
    const rawKey = String(answerKey || 'custom').trim()
    const isIDontKnow = rawKey.toLowerCase() === 'idontknow'
    let selectedKey = isIDontKnow
      ? 'idontknow'
      : rawKey.toLowerCase() === 'custom'
        ? 'custom'
        : rawKey.toUpperCase()
    if (selectedKey !== 'custom' && selectedKey !== 'idontknow' && !options.some((o) => o.key === selectedKey)) {
      selectedKey = 'custom'
    }
    let outcome = 'answered'

    if (isIDontKnow) {
      outcome = 'idontknow'
    } else if (isProbing && selectedKey !== 'custom' && options.some((o) => o.key === selectedKey)) {
      outcome = correctKey ? (selectedKey === correctKey ? 'correct' : 'incorrect') : 'answered'
    } else if (isProbing && correctKey) {
      const cleanUpper = String(answerText || '').trim().toUpperCase()
      const correctOpt = options.find((o) => o.key === correctKey)
      const matches =
        cleanUpper === correctKey ||
        cleanUpper.startsWith(`${correctKey}.`) ||
        cleanUpper.startsWith(`${correctKey})`) ||
        (correctOpt && cleanUpper === correctOpt.title.trim().toUpperCase())
      outcome = matches ? 'correct' : 'incorrect'
    }

    return {
      kind: q.kind || 'preference',
      badge:
        q.badge ||
        (isProbing
          ? 'Pertanyaan Probing'
          : q.kind === 'clarification'
            ? 'Spesifikasi Latihan'
            : 'Klarifikasi Preferensi'),
      prompt: q.prompt || '',
      options,
      allowCustom: Boolean(q.allowCustom),
      showIDontKnow: Boolean(q.showIDontKnow),
      selectedKey,
      selectedText: answerText,
      ...(String(workingProcess || '').trim() ? { workingProcess: String(workingProcess).trim() } : {}),
      correctKey,
      outcome,
      explanation: isProbing ? q.explanation || '' : ''
    }
  }
  let isLinkedFromCreation = $state(false)

  let activeExternalAgent = $derived(
    acpAgents.find((a) => a.id === selectedExternalAgentId) || null
  )

  let activeAcpAgentId = $derived(selectedExternalAgentId || null)

  let externalModelList = $derived(
    Array.isArray(externalAgentModelsState?.models) ? externalAgentModelsState.models : []
  )
  let effectiveExternalModelValue = $derived(
    selectedExternalModel ||
      activeExternalAgent?.preferredModel ||
      externalAgentModelsState?.currentModelId ||
      externalModelList[0]?.id ||
      ''
  )
  let effectiveExternalModelObj = $derived.by(() => {
    if (!effectiveExternalModelValue || externalModelList.length === 0) return null
    const lower = effectiveExternalModelValue.toLowerCase()
    return (
      externalModelList.find(
        (m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower
      ) || null
    )
  })
  let effectiveExternalModelLabel = $derived.by(() => {
    if (!activeExternalAgent) return ''
    if (effectiveExternalModelObj?.name) return effectiveExternalModelObj.name
    if (effectiveExternalModelValue) return effectiveExternalModelValue
    if (externalAgentModelsState?.loading) return 'Memuat model...'
    if (externalAgentModelsState?.requiresAuth) return 'Perlu Login'
    if (externalAgentModelsState?.supportsModelSelection === false) return 'Model default agen'
    return 'Pilih Model'
  })
  let effectiveThinkingOptions = $derived.by(() => {
    if (!activeExternalAgent) return thinkingLevels
    if (effectiveExternalModelObj?.thinkingLevels?.length > 0) {
      return effectiveExternalModelObj.thinkingLevels
    }
    if (externalAgentModelsState?.thinkingLevels?.length > 0) {
      return externalAgentModelsState.thinkingLevels
    }
    if (externalAgentModelsState && externalAgentModelsState.supportsThinkingSelection === false) {
      return []
    }
    return thinkingLevels
  })
  let effectiveExternalThinkingValue = $derived.by(() => {
    if (!activeExternalAgent) return selectedThinking
    const opts = effectiveThinkingOptions
    const saved =
      selectedExternalThinking ||
      activeExternalAgent?.preferredThinkingLevel ||
      externalAgentModelsState?.currentThinkingLevel ||
      selectedThinking
    if (opts.length > 0 && !opts.some((o) => o.toLowerCase() === String(saved).toLowerCase())) {
      return opts.includes('Medium') ? 'Medium' : opts[0]
    }
    return saved
  })
  let effectiveModelForRequest = $derived(
    activeExternalAgent ? effectiveExternalModelValue || selectedModel : selectedModel
  )
  let effectiveThinkingForRequest = $derived(
    activeExternalAgent ? effectiveExternalThinkingValue || selectedThinking : selectedThinking
  )


  function resolveClientModelContextLimit(modelName = '') {
    const lower = String(modelName || '').trim().toLowerCase()
    if (!lower) return 128000
    if (lower.includes('gemini')) return 1000000
    if (lower.includes('claude')) return 200000
    if (lower.includes('gpt-4.1')) return 1000000
    if (/(?:^|[-_\s])(?:o1|o3|o4|gpt-5)(?:$|[-_\s])/i.test(lower)) return 200000
    if (
      lower.includes('gpt-4o') ||
      lower.includes('gpt-4') ||
      lower.includes('deepseek') ||
      lower.includes('qwen')
    ) {
      return 128000
    }
    if (
      lower.includes('llama') ||
      lower.includes('mistral') ||
      lower.includes('gemma') ||
      lower.includes('ollama') ||
      lower.includes('phi')
    ) {
      return 32768
    }
    return 128000
  }

  function formatTokenCompact(tokens = 0) {
    const n = Math.max(0, Math.round(Number(tokens) || 0))
    if (n === 0) return '0K'
    if (n >= 1000000) {
      const m = n / 1000000
      return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1).replace(/\.0$/, '')}M`
    }
    if (n >= 1000) {
      return `${Math.round(n / 1000)}K`
    }
    return `${n}`
  }

  let contextWindowInfo = $derived.by(() => {
    const activeModelName = String(effectiveModelForRequest || selectedModel || '').trim()
    const fallbackMax = resolveClientModelContextLimit(activeModelName)
    const saved = activeThread?.contextUsage
    const maxTokens =
      Number(saved?.maxTokens) > 0 && (!saved?.model || saved.model === activeModelName)
        ? Number(saved.maxTokens)
        : fallbackMax

    let usedTokens = Number(saved?.usedTokens) || 0
    if (usedTokens === 0 && Array.isArray(activeThread?.uiMessages) && activeThread.uiMessages.length > 0) {
      let chars = 0
      for (const m of activeThread.uiMessages) {
        if (m?.text) chars += String(m.text).length
        if (m?.thinking) chars += String(m.thinking).length
        if (m?.probingResult?.prompt) chars += String(m.probingResult.prompt).length
        if (m?.questionResult?.prompt) chars += String(m.questionResult.prompt).length
      }
      if (chars > 0) usedTokens = Math.ceil(chars / 3.6)
    }

    const pctRaw = maxTokens > 0 ? Math.min(100, (usedTokens / maxTokens) * 100) : 0
    const pctText = pctRaw > 0 && pctRaw < 1 ? pctRaw.toFixed(1) : String(Math.round(pctRaw))
    return {
      usedTokens,
      maxTokens,
      pctRaw,
      pctText,
      summary: `${pctText}% • ${formatTokenCompact(usedTokens)} / ${formatTokenCompact(maxTokens)}`
    }
  })

  async function selectExternalAgent(agentId) {
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Abaikan bila di luar Electron
    }
    if (activeThread?.id && workspacePath && !isBusy) {
      try {
        const updated = await window.api?.ai?.setThreadAgent?.({
          workspacePath,
          threadId: activeThread.id,
          externalAgentId: nextId
        })
        if (updated?.id) {
          activeThread = updated
          onThreadsUpdated()
        }
      } catch {
        // Abaikan bila di luar Electron
      }
    }
    if (nextId) {
      onFetchExternalAgentModels(nextId, false)
    }
  }

  let messages = $derived(Array.isArray(activeThread?.uiMessages) ? activeThread.uiMessages : [])
  let pendingQuestion = $derived(!isThinking ? activeThread?.pendingQuestion || null : null)
  let linkedTopicName = $derived(activeThread?.topicName || null)
  let defaultThreadTitle = $derived(
    activeExternalAgent ? `Thread ${activeExternalAgent.name} Baru` : 'Thread Baru'
  )
  let displayTitle = $derived(
    activeThread?.customTitle || linkedTopicName || activeThread?.proposedPlan?.fieldName || activeThread?.title || ''
  )
  let headerTitle = $derived(displayTitle || defaultThreadTitle)
  let isBusy = $derived(isLoadingThread || isThinking || isConfirmingPlan || isAuthenticatingAcp)
  let isEmptyChat = $derived(
    !isLoadingThread &&
      messages.length === 0 &&
      !optimisticUserMsg &&
      !optimisticProbingResult &&
      optimisticPermissionResults.length === 0 &&
      !isThinking &&
      !streamingThinking &&
      !streamingText &&
      inFlightSteps.length === 0 &&
      !pendingPermission &&
      !pendingQuestion &&
      !activeError &&
      !acpAuthProgress
  )
  let isPendingQuestionMinimized = $state(false)
  let pendingQuestionManualState = null // null | 'expanded' | 'minimized'
  let lastFeedScrollTop = 0
  let isProgrammaticScroll = false
  let threadOpSeq = 0

  $effect(() => {
    const key = isEmptyChat ? '__empty__' : String(activeThread?.id || '__active__')
    if (key !== lastSpacerThreadKey) {
      lastSpacerThreadKey = key
      maxBottomSpacerHeight = 0
    }
    if (!isEmptyChat && bottomDockHeight > maxBottomSpacerHeight) {
      maxBottomSpacerHeight = bottomDockHeight
    }
  })

  $effect(() => {
    const qKey = pendingQuestion
      ? `${activeThread?.id || ''}:${pendingQuestion.id || ''}:${pendingQuestion.badge || ''}:${pendingQuestion.prompt || ''}`
      : ''
    void qKey
    isPendingQuestionMinimized = false
    pendingQuestionManualState = null
    probingWorkingProcessInput = ''
    if (pendingQuestion) {
      requestAnimationFrame(() => {
        if (bottomDockHeight > maxBottomSpacerHeight) {
          maxBottomSpacerHeight = bottomDockHeight
        }
        scrollToBottom(false)
      })
    }
  })

  function handleChatFeedScroll() {
    if (!chatScrollContainer) return
    const { scrollTop, scrollHeight, clientHeight } = chatScrollContainer
    const distanceFromBottom = scrollHeight - clientHeight - scrollTop
    const scrolledUp = scrollTop < lastFeedScrollTop - 2
    lastFeedScrollTop = scrollTop
    if (isProgrammaticScroll || !pendingQuestion) return
    if (scrolledUp && distanceFromBottom > 120) {
      if (pendingQuestionManualState !== 'expanded') {
        isPendingQuestionMinimized = true
      }
    } else if (distanceFromBottom <= 24) {
      if (pendingQuestionManualState !== 'minimized') {
        isPendingQuestionMinimized = false
      }
      if (pendingQuestionManualState === 'expanded') {
        pendingQuestionManualState = null
      }
    }
  }

  function minimizePendingQuestion() {
    isPendingQuestionMinimized = true
    pendingQuestionManualState = 'minimized'
  }

  function expandPendingQuestion() {
    isPendingQuestionMinimized = false
    pendingQuestionManualState = 'expanded'
  }

  function getMasteryBadgeClass(mastery) {
    const m = String(mastery || '').toUpperCase()
    if (m === 'MAHIR') return 'text-[var(--accent-green)] bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)]'
    if (m === 'MENENGAH') return 'text-[var(--accent-yellow)] bg-[color-mix(in_srgb,var(--accent-yellow)_12%,transparent)]'
    if (m === 'PEMULA') return 'text-[var(--accent-blue)] bg-[color-mix(in_srgb,var(--accent-blue)_12%,transparent)]'
    return 'text-[var(--text-secondary)] bg-[var(--bg-surface)]'
  }

  async function scrollToBottom(smooth = true) {
    await tick()
    if (chatScrollContainer) {
      isProgrammaticScroll = true
      chatScrollContainer.scrollTo({
        top: chatScrollContainer.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      })
      requestAnimationFrame(() => {
        if (chatScrollContainer) {
          lastFeedScrollTop = chatScrollContainer.scrollTop
        }
        isProgrammaticScroll = false
      })
    }
  }

  function applyAiResponse(res, fallbackErrorText) {
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false

    if (res?.thread) {
      activeThread = res.thread
      onActiveThreadChanged(res.thread.id)
      onThreadsUpdated()
    }

    if (res?.ok === false) {
      activeError = res.error || {
        code: 'AI_ERROR',
        provider: selectedModel,
        message: fallbackErrorText || 'Gagal memproses permintaan AI.',
        needsSettings: false
      }
    } else {
      activeError = null
    }

    const createdPracticesList =
      Array.isArray(res?.createdPractices) && res.createdPractices.length > 0
        ? res.createdPractices
        : res?.createdPractice
          ? [res.createdPractice]
          : []
    const createdTopicsList =
      Array.isArray(res?.createdTopics) && res.createdTopics.length > 0
        ? res.createdTopics
        : []

    if (res?.practiceUpdated && createdPracticesList.length > 0) {
      for (const item of createdPracticesList) {
        onPracticeCreated(item)
      }
    }

    if (res?.workspaceUpdated && res?.workspaceData) {
      const hasFields = createdTopicsList.length > 0
      const hasPractices = createdPracticesList.length > 0
      let notifyTitle = 'Workspace diperbarui oleh AI'
      let notifySubtitle = 'Perubahan catatan telah disimpan ke workspace.'
      if (hasFields && hasPractices) {
        notifyTitle = `Bidang "${createdTopicsList[0]}" & ${createdPracticesList.length} latihan dibuat`
        notifySubtitle = 'Roadmap pembelajaran dan paket latihan siap dibuka.'
      } else if (hasPractices) {
        notifyTitle =
          createdPracticesList.length > 1
            ? `${createdPracticesList.length} latihan baru dibuat`
            : `Latihan "${createdPracticesList[0]?.title || 'Baru'}" dibuat`
        notifySubtitle = 'Paket latihan siap dikerjakan di halaman Latihan.'
      } else if (hasFields || res.linkedTopic) {
        notifyTitle = `Bidang "${createdTopicsList[0] || res.linkedTopic}" diperbarui`
        notifySubtitle = 'Graf pengetahuan dan roadmap telah disinkronkan.'
      }
      onWorkspaceDataUpdated({
        workspaceData: res.workspaceData,
        linkedTopic: res.linkedTopic || res.thread?.topicName || null,
        notifyTitle,
        notifySubtitle
      })
    }

    scrollToBottom()
  }

  export function getActiveThreadId() {
    return activeThread?.id || null
  }

  export function syncThreadTitle(threadId, nextTitle) {
    if (!threadId || !activeThread || activeThread.id !== threadId) return
    const clean = String(nextTitle || '').trim()
    if (!clean) return
    activeThread = {
      ...activeThread,
      customTitle: clean,
      title: clean
    }
  }

  export function clearActiveThread() {
    if (isBusy) return
    ++threadOpSeq
    isLoadingThread = false
    activeThread = null
    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
    onThreadCleared()
  }

  export function cancelDraftThread() {
    if (activeThread || isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    ++threadOpSeq
    isLoadingThread = false
    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
  }

  export async function startFreshIdleThread() {
    if (isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    ++threadOpSeq
    isLoadingThread = false
    activeThread = null
    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
    onDraftThreadStarted()
    await tick()
    composerRef?.focusInput?.()
  }

  export function handleFieldDeleted(fieldName) {
    const clean = String(fieldName || '').trim().toLowerCase()
    if (!clean || !activeThread?.topicName) return
    if (activeThread.topicName.trim().toLowerCase() === clean) {
      if (!isBusy) {
        clearActiveThread()
      } else {
        activeThread = { ...activeThread, topicName: null }
      }
    }
  }

  export function handleFieldRenamed(oldFieldName, newFieldName) {
    const oldKey = String(oldFieldName || '').trim().toLowerCase()
    const cleanNew = String(newFieldName || '').trim()
    if (!oldKey || !cleanNew || !activeThread) return
    let changed = false
    let nextTopicName = activeThread.topicName
    if (activeThread.topicName && activeThread.topicName.trim().toLowerCase() === oldKey) {
      nextTopicName = cleanNew
      changed = true
    }
    let nextCreatedTopics = activeThread.createdTopics
    if (Array.isArray(activeThread.createdTopics)) {
      const mapped = activeThread.createdTopics.map((t) =>
        String(t || '').trim().toLowerCase() === oldKey ? cleanNew : t
      )
      if (mapped.some((t, i) => t !== activeThread.createdTopics[i])) {
        nextCreatedTopics = mapped
        changed = true
      }
    }
    if (changed) {
      activeThread = {
        ...activeThread,
        topicName: nextTopicName,
        createdTopics: nextCreatedTopics
      }
    }
  }

  function getMsgSyllabuses(msg) {
    if (Array.isArray(msg?.syllabuses) && msg.syllabuses.length > 0) return msg.syllabuses
    return msg?.syllabus ? [msg.syllabus] : []
  }

  function getMsgCreatedTopics(msg) {
    if (Array.isArray(msg?.createdTopicNames) && msg.createdTopicNames.length > 0) return msg.createdTopicNames
    return msg?.createdTopicName ? [msg.createdTopicName] : []
  }

  function getMsgCreatedPractices(msg) {
    if (Array.isArray(msg?.createdPractices) && msg.createdPractices.length > 0) return msg.createdPractices
    return msg?.createdPractice ? [msg.createdPractice] : []
  }

  function isSyllabusFieldAlreadyCreated(fieldName) {
    const key = String(fieldName || '').trim().toLowerCase()
    if (!key) return false
    if (Array.isArray(fields) && fields.some((f) => String(f?.name || '').trim().toLowerCase() === key)) {
      return true
    }
    if (
      Array.isArray(activeThread?.createdTopics) &&
      activeThread.createdTopics.some((t) => String(t || '').trim().toLowerCase() === key)
    ) {
      return true
    }
    return false
  }

  async function createAndDispatchThread(promptText, _mode = 'general', mentions = []) {
    const cleanPrompt = String(promptText || '').trim()
    if (!cleanPrompt || !workspacePath) return

    const parsedSlash = parseClientSlashCommand(cleanPrompt)
    const activeSkillsPool = composerSkills.length > 0 ? composerSkills : CORE_FALLBACK_SKILLS
    const matchedSkill = parsedSlash.command
      ? activeSkillsPool.find((sk) => sk.id === parsedSlash.command) || null
      : null

    const strippedPrompt = cleanPrompt
      .replace(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const hasFieldSkill = /(?:^|\s)\/(?:learn|create-field)\b/i.test(cleanPrompt)
    const hasSoalSkill = /(?:^|\s)\/create-soal\b/i.test(cleanPrompt)

    let initialTitle = ''
    if (hasFieldSkill && hasSoalSkill) {
      initialTitle = strippedPrompt ? strippedPrompt.slice(0, 56) : 'Belajar & Latihan Baru'
    } else if (hasSoalSkill) {
      initialTitle = strippedPrompt ? `Latihan: ${strippedPrompt.slice(0, 52)}` : 'Buat Latihan Soal'
    } else if (matchedSkill && matchedSkill.id !== 'learn' && matchedSkill.id !== 'create-field') {
      initialTitle = strippedPrompt
        ? `${matchedSkill.name}: ${strippedPrompt.slice(0, 48)}`
        : matchedSkill.name
    } else {
      initialTitle = (strippedPrompt || cleanPrompt).slice(0, 64)
    }

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
    isLoadingThread = true

    try {
      const created = await window.api?.ai?.createThread({
        workspacePath,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        agentMode: selectedAgentMode,
        externalAgentId: selectedExternalAgentId || null,
        initialTitle,
        mode: 'general'
      })
      activeThread = created
      if (created?.id) {
        onActiveThreadChanged(created.id)
      }
      onThreadsUpdated()
    } catch (err) {
      activeError = {
        code: 'THREAD_CREATE_ERROR',
        provider: '',
        message: err?.message || 'Gagal menginisialisasi sesi percakapan baru.',
        needsSettings: false
      }
      isLoadingThread = false
      return
    } finally {
      isLoadingThread = false
    }

    await dispatchUserMessage(cleanPrompt, mentions)
  }

  export async function dispatchPrompt(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean || !workspacePath || isBusy) return
    if (activeThread?.id) {
      await dispatchUserMessage(clean, mentions)
      return
    }
    await createAndDispatchThread(clean, 'general', mentions)
  }

  export async function startNewChatThread(promptText, mentions = []) {
    await dispatchPrompt(promptText, mentions)
  }

  export async function startNewFieldThread(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    const formatted = clean.startsWith('/') ? clean : `/learn ${clean}`
    await dispatchPrompt(formatted, mentions)
  }

  export async function startNewPracticeThread(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    const formatted = clean.startsWith('/') ? clean : `/create-soal ${clean}`
    await dispatchPrompt(formatted, mentions)
  }

  export async function openLinkedTopicThread(topicName, fieldNodes = []) {
    const cleanName = String(topicName || '').trim()
    const targetWs = workspacePath
    if (!cleanName || !targetWs || isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    const opSeq = ++threadOpSeq

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLoadingThread = true

    try {
      const res = await window.api?.ai?.getTopicThread({
        workspacePath: targetWs,
        topicName: cleanName,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        agentMode: selectedAgentMode,
        externalAgentId: selectedExternalAgentId || null,
        fieldNodes
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      if (res?.thread) {
        activeThread = res.thread
        isLinkedFromCreation = Boolean(res.isLinkedFromCreation)
        onActiveThreadChanged(res.thread.id)
        onThreadsUpdated()
      }
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      activeError = {
        code: 'THREAD_LOAD_ERROR',
        provider: '',
        message: err?.message || `Gagal memuat riwayat percakapan untuk bidang "${cleanName}".`,
        needsSettings: false
      }
    } finally {
      if (opSeq === threadOpSeq && workspacePath === targetWs) {
        isLoadingThread = false
        await scrollToBottom(false)
      }
    }
  }

  export async function openThreadById(threadId) {
    const cleanId = String(threadId || '').trim()
    const targetWs = workspacePath
    if (!cleanId || !targetWs || isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    const opSeq = ++threadOpSeq

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    composerRef?.resetDraft?.()
    isLoadingThread = true

    try {
      const loaded = await window.api?.ai?.getThread({
        workspacePath: targetWs,
        threadId: cleanId
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      if (loaded?.id) {
        activeThread = loaded
        isLinkedFromCreation = Boolean(loaded.topicName)
        onActiveThreadChanged(loaded.id)
      }
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      activeError = {
        code: 'THREAD_LOAD_ERROR',
        provider: '',
        message: err?.message || 'Gagal memuat riwayat percakapan thread.',
        needsSettings: false
      }
    } finally {
      if (opSeq === threadOpSeq && workspacePath === targetWs) {
        isLoadingThread = false
        await scrollToBottom(false)
      }
    }
  }

  async function dispatchUserMessage(cleanText, mentions = []) {
    const targetWs = workspacePath
    if (!cleanText || !targetWs || isBusy) return
    const targetThreadId = activeThread?.id || null
    const opSeq = ++threadOpSeq
    const cleanMentions = Array.isArray(mentions)
      ? mentions.map((m) => ({
          type: m.type,
          label: m.label,
          ...(m.path ? { path: m.path } : {}),
          ...(m.fieldName ? { fieldName: m.fieldName } : {}),
          ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {})
        }))
      : []

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticPermissionResults = []
    isThinking = true

    const lastExisting = messages[messages.length - 1]
    const alreadyDisplayed = lastExisting && lastExisting.role === 'user' && lastExisting.text === cleanText
    if (!alreadyDisplayed) {
      optimisticUserMsg = {
        id: `optimistic-${Date.now()}`,
        role: 'user',
        text: cleanText,
        ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
      }
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.sendMessage({
        workspacePath: targetWs,
        threadId: targetThreadId,
        topicName: activeThread?.topicName || null,
        messageText: cleanText,
        mentions: cleanMentions,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        agentMode: selectedAgentMode,
        externalAgentId: selectedExternalAgentId || null
      })
      if (
        opSeq !== threadOpSeq ||
        workspacePath !== targetWs ||
        (targetThreadId && activeThread?.id && activeThread.id !== targetThreadId)
      ) {
        return
      }
      applyAiResponse(res, 'Tidak dapat memproses pesan ke layanan AI.')
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      optimisticUserMsg = null
      optimisticPermissionResults = []
      inFlightSteps = []
      streamingThinking = ''
      streamingText = ''
      pendingPermission = null
      isCancelingTurn = false
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat menghubungi layanan AI.',
        needsSettings: true,
        retryPayload: { type: 'message', text: cleanText, mentions: cleanMentions }
      }
    } finally {
      if (opSeq === threadOpSeq && workspacePath === targetWs) {
        isThinking = false
        await scrollToBottom()
      }
    }
  }

  async function submitQuestionResponse(answerText, answerKey, toolCallIdOverride = null, workingProcessOverride = null) {
    const currentQ = activeThread?.pendingQuestion
    const targetToolCallId = toolCallIdOverride || currentQ?.toolCallId
    const targetWs = workspacePath
    const targetThreadId = activeThread?.id || null
    if (!targetThreadId || !targetWs || !answerText || isBusy) return
    const workingProcess =
      workingProcessOverride !== null
        ? String(workingProcessOverride || '').trim()
        : currentQ?.kind === 'probing'
          ? probingWorkingProcessInput.trim()
          : ''
    probingWorkingProcessInput = ''
    const opSeq = ++threadOpSeq

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticPermissionResults = []
    isThinking = true
    if (currentQ) {
      optimisticUserMsg = null
      optimisticProbingResult = buildOptimisticQuestionResult(currentQ, answerText, answerKey, workingProcess)
    } else {
      optimisticProbingResult = null
      optimisticUserMsg = {
        id: `optimistic-ans-${Date.now()}`,
        role: 'user',
        badge: 'Jawaban',
        text: answerText
      }
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.answerQuestion({
        workspacePath: targetWs,
        threadId: targetThreadId,
        toolCallId: targetToolCallId,
        answerText,
        answerKey,
        ...(workingProcess ? { workingProcess } : {}),
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        agentMode: selectedAgentMode,
        externalAgentId: selectedExternalAgentId || null
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs || activeThread?.id !== targetThreadId) {
        return
      }
      applyAiResponse(res, 'Tidak dapat memproses jawaban ke layanan AI.')
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      optimisticUserMsg = null
      optimisticProbingResult = null
      optimisticPermissionResults = []
      inFlightSteps = []
      streamingThinking = ''
      streamingText = ''
      pendingPermission = null
      isCancelingTurn = false
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat mengirim jawaban ke layanan AI.',
        needsSettings: true,
        retryPayload: {
          type: 'answer',
          toolCallId: targetToolCallId,
          answerText,
          answerKey
        }
      }
    } finally {
      if (opSeq === threadOpSeq && workspacePath === targetWs) {
        isThinking = false
        await scrollToBottom()
      }
    }
  }

  function handleSelectOption(option) {
    if (!pendingQuestion || isBusy) return
    const label = pendingQuestion.kind === 'probing' ? `${option.key}. ${option.title}` : option.title
    submitQuestionResponse(label, option.key)
  }

  function handleSelectIDontKnow() {
    if (!pendingQuestion || isBusy) return
    submitQuestionResponse('Saya belum tahu bagian ini', 'idontknow')
  }

  function handleCustomAnswerSubmit(e) {
    e?.preventDefault()
    const clean = customAnswerInput.trim()
    if (!clean || !pendingQuestion || isBusy) return
    customAnswerInput = ''
    submitQuestionResponse(clean, 'custom')
  }

  async function handleComposerSubmit({ text = '', mentions = [] } = {}) {
    const clean = String(text || '').trim()
    if (!clean || isBusy) return

    if (!activeThread) {
      await createAndDispatchThread(clean, 'general', mentions)
      return
    }

    await dispatchUserMessage(clean, mentions)
  }

  async function handleConfirmTopicPlan(fieldNameOverride = '') {
    if (!activeThread?.id || !workspacePath || isBusy) return

    activeError = null
    isConfirmingPlan = true
    try {
      const res = await window.api?.ai?.confirmTopicPlan({
        workspacePath,
        threadId: activeThread.id,
        fieldNameOverride,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest
      })
      if (res?.thread) {
        activeThread = res.thread
        onThreadsUpdated()
      }
      if (res?.workspaceData) {
        onWorkspaceDataUpdated({
          workspaceData: res.workspaceData,
          linkedTopic: res.createdField,
          notifyTitle: `Bidang "${res.createdField}" dibuat`,
          notifySubtitle: 'Bidang ditambahkan ke Graf Pemahaman dan Roadmap.'
        })
      }
      await scrollToBottom()
    } catch (err) {
      activeError = {
        code: 'CONFIRM_ERROR',
        provider: '',
        message: err?.message || 'Gagal membuat bidang dari rencana pembelajaran.',
        needsSettings: false
      }
    } finally {
      isConfirmingPlan = false
    }
  }

  async function handleRespondPermission(outcome, optionId = null) {
    if (!pendingPermission?.requestId || isRespondingPermission) return
    isRespondingPermission = true
    const snapshot = pendingPermission
    const reqId = snapshot.requestId
    const chosenOpt = (snapshot.options || []).find((o) => o.optionId === optionId)
    const selectedLabel =
      outcome === 'cancelled'
        ? 'Dibatalkan'
        : chosenOpt?.name || optionId || 'Dipilih'

    optimisticPermissionResults = [
      ...optimisticPermissionResults,
      {
        id: `perm-${Date.now()}`,
        badge: 'Konfirmasi Izin',
        title: snapshot.title || 'Konfirmasi Izin Agen',
        options: Array.isArray(snapshot.options) ? snapshot.options : [],
        selectedOptionId: optionId || '',
        selectedLabel,
        outcome: outcome === 'cancelled' ? 'cancelled' : 'selected'
      }
    ]

    try {
      await window.api?.acp?.respondPermission({
        requestId: reqId,
        outcome,
        optionId,
        workspacePath,
        threadId: activeThread?.id || null,
        permissionTitle: snapshot.title || 'Konfirmasi Izin Agen',
        permissionOptions: Array.isArray(snapshot.options) ? snapshot.options : [],
        selectedLabel
      })
    } finally {
      if (pendingPermission?.requestId === reqId) {
        pendingPermission = null
      }
      isRespondingPermission = false
    }
  }

  async function handleCancelTurn() {
    if (!isThinking || isCancelingTurn) return
    const threadId = activeThread?.id || null
    if (!threadId) return
    isCancelingTurn = true
    try {
      if (window.api?.ai?.cancelTurn) {
        await window.api.ai.cancelTurn({
          workspacePath,
          threadId,
          agentId: activeAcpAgentId || null
        })
      } else if (activeAcpAgentId) {
        await window.api?.acp?.cancelTurn({
          agentId: activeAcpAgentId,
          workspacePath,
          threadId
        })
      }
    } catch {
      isCancelingTurn = false
    }
  }

  async function handleAuthenticateAcpFromChat(agentId, methodId = 'oauth-personal') {
    const targetAgentId = agentId || activeAcpAgentId
    if (!targetAgentId || isAuthenticatingAcp) return
    const savedRetryPayload = activeError?.retryPayload || null
    isAuthenticatingAcp = true
    acpAuthProgress = {
      agentId: targetAgentId,
      methodId,
      status: 'starting',
      authUrl: null,
      message: 'Memulai proses autentikasi agen...'
    }
    try {
      const res = await window.api?.acp?.authenticate({
        agentId: targetAgentId,
        methodId,
        workspacePath
      })
      if (res?.ok) {
        acpAuthProgress = null
        isAuthenticatingAcp = false
        onRefreshModels()
        onFetchExternalAgentModels(targetAgentId, true)
        if (savedRetryPayload) {
          activeError = null
          if (savedRetryPayload.type === 'answer') {
            await submitQuestionResponse(
              savedRetryPayload.answerText,
              savedRetryPayload.answerKey,
              savedRetryPayload.toolCallId
            )
          } else if (savedRetryPayload.type === 'message' && savedRetryPayload.text) {
            await dispatchUserMessage(savedRetryPayload.text, savedRetryPayload.mentions || [])
          }
        } else {
          activeError = null
        }
        return
      }
      if (!res?.cancelled) {
        activeError = {
          ...(activeError || {}),
          code: res?.code || 'ACP_AUTH_REQUIRED',
          agentId: targetAgentId,
          message: res?.message || 'Gagal melakukan autentikasi agen.',
          needsSettings: true,
          retryPayload: savedRetryPayload
        }
      }
    } catch (err) {
      activeError = {
        ...(activeError || {}),
        code: 'ACP_AUTH_REQUIRED',
        agentId: targetAgentId,
        message: err?.message || 'Gagal melakukan autentikasi agen.',
        needsSettings: true,
        retryPayload: savedRetryPayload
      }
    } finally {
      isAuthenticatingAcp = false
      acpAuthProgress = null
    }
  }

  async function handleCancelAcpAuth(agentId) {
    const targetAgentId = agentId || acpAuthProgress?.agentId || activeError?.agentId || activeAcpAgentId
    if (!targetAgentId) return
    try {
      await window.api?.acp?.cancelAuth(targetAgentId)
    } catch {
      // Abaikan jika proses sudah berakhir
    }
  }

  async function handleRetry() {
    const payload = activeError?.retryPayload
    if (!payload || isBusy) return
    activeError = null
    if (payload.type === 'answer') {
      await submitQuestionResponse(payload.answerText, payload.answerKey, payload.toolCallId)
    } else if (payload.type === 'message' && payload.text) {
      await dispatchUserMessage(payload.text, payload.mentions || [])
    }
  }

  let lastAppliedInitialThreadId = null
  $effect(() => {
    const tid = initialThreadId
    if (tid && tid !== lastAppliedInitialThreadId && workspacePath && !isBusy) {
      lastAppliedInitialThreadId = tid
      if (activeThread?.id !== tid) {
        openThreadById(tid)
      }
    } else if (!tid) {
      lastAppliedInitialThreadId = null
    }
  })

  onMount(() => {

    const unsubProgress = window.api?.ai?.onProgress?.((payload) => {
      if (!payload) return
      if (activeThread?.id && payload.threadId === activeThread.id) {
        inFlightSteps = Array.isArray(payload.steps) ? payload.steps : []
        if (typeof payload.streamingThinking === 'string') {
          streamingThinking = payload.streamingThinking
        }
        if (typeof payload.streamingText === 'string') {
          streamingText = payload.streamingText
        }
      }
    })

    const unsubPermission = window.api?.acp?.onPermissionRequest?.((payload) => {
      if (!payload) return
      if (!activeThread?.id || !payload.threadId || payload.threadId === activeThread.id) {
        pendingPermission = payload
      }
    })

    const unsubAuthProgress = window.api?.acp?.onAuthProgress?.((payload) => {
      if (!payload) return
      const expectedAgentId = acpAuthProgress?.agentId || activeError?.agentId || activeAcpAgentId
      if (payload.agentId && expectedAgentId && payload.agentId !== expectedAgentId) return
      if (payload.status === 'authenticated' || payload.status === 'cancelled' || payload.status === 'error') {
        acpAuthProgress = null
      } else {
        acpAuthProgress = payload
        scrollToBottom()
      }
    })

    return () => {
      unsubProgress?.()
      unsubPermission?.()
      unsubAuthProgress?.()
    }
  })
</script>

<div
  class="w-full h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden relative select-text min-w-0"
>
  <!-- Top Header Bar (h-9 konsisten dengan Pohon Folder & Tab Roadmap) -->
  <div
    class="h-9 px-3 bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0 select-none"
  >
    <div class="flex items-center gap-2 min-w-0">
      {#if activeExternalAgent}
        <AcpAgentIcon agent={activeExternalAgent} sizeClass="w-3.5 h-3.5" fallbackClass="text-[var(--text-primary)]" />
      {:else}
        <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
      {/if}
      <span
        class="text-[13px] font-sans font-medium text-[var(--text-primary)] truncate"
        title={headerTitle}
      >
        {headerTitle}
      </span>
    </div>

    <div class="flex items-center gap-1 shrink-0">
      {#if activeThread?.proposedPlan?.fieldName && !linkedTopicName}
        <button
          type="button"
          onclick={() => handleConfirmTopicPlan(activeThread.proposedPlan.fieldName)}
          disabled={isBusy}
          class="inline-flex items-center gap-1 px-2 py-0.5 mr-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <span>{isConfirmingPlan ? 'Membuat...' : 'Buat Bidang'}</span>
          <ArrowUpRight class="w-3 h-3" />
        </button>
      {/if}

      <button
        type="button"
        onclick={startFreshIdleThread}
        disabled={isBusy}
        title="Thread Baru"
        aria-label="Thread Baru"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors"
      >
        <Plus class="w-3.5 h-3.5" />
      </button>

      {#if !isTabMode}
        <button
          type="button"
          onclick={onToggleExpand}
          title={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
          aria-label={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
          class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          {#if isExpanded}
            <Minimize2 class="w-3.5 h-3.5" />
          {:else}
            <Maximize2 class="w-3.5 h-3.5" />
          {/if}
        </button>

        <button
          type="button"
          onclick={onClose}
          title="Tutup Chat AI"
          aria-label="Tutup Chat AI"
          class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      {/if}
    </div>
  </div>

  <!-- Area Percakapan & Overlay Dock Bawah -->
  <div class="relative flex-1 min-h-0 flex flex-col overflow-hidden">
  <!-- Main Scrollable Conversation Feed (scrollbar penuh setinggi halaman chat) -->
  <div
    bind:this={chatScrollContainer}
    onscroll={handleChatFeedScroll}
    class="{isEmptyChat ? 'hidden' : 'flex-1 min-h-0 overflow-y-auto'} {isSidebarMode ? 'px-4 pt-4' : 'px-8 pt-6'}"
  >
    <div
      class="{isSidebarMode ? 'w-full gap-4' : 'w-full max-w-[1040px] mx-auto gap-5'} min-h-full flex flex-col"
      style={!isEmptyChat ? `padding-bottom: ${Math.max(24, maxBottomSpacerHeight + 24)}px;` : ''}
    >
      {#if isLoadingThread}
        <div class="py-12 flex items-center justify-center gap-2.5 text-sm font-sans text-[var(--text-secondary)]">
          <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
          <span>Memuat riwayat percakapan...</span>
        </div>
      {:else}
        {#snippet probingResultCard(res)}
          {@const outcome = res.outcome || 'answered'}
          <div class="w-full rounded-xl bg-[var(--bg-surface)] p-4 shadow-sm flex flex-col gap-3">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="text-[11px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
                {res.badge || 'Pertanyaan Probing'}
              </span>
              {#if outcome === 'correct'}
                <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--accent-green)]">
                  <CheckCircle2 class="w-3 h-3" />
                  <span>Benar</span>
                </span>
              {:else if outcome === 'incorrect'}
                <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--accent-red)]">
                  <XCircle class="w-3 h-3" />
                  <span>Kurang Tepat</span>
                </span>
              {:else if outcome === 'idontknow'}
                <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-yellow)_10%,transparent)] text-[var(--accent-yellow)]">
                  <HelpCircle class="w-3 h-3" />
                  <span>Belum Tahu</span>
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)]">
                  <Check class="w-3 h-3" />
                  <span>Terjawab</span>
                </span>
              {/if}
            </div>

            <div class="ai-markdown ai-markdown-compact text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
              {@html renderMarkdown(res.prompt)}
            </div>

            {#if Array.isArray(res.options) && res.options.length > 0}
              <div class="flex flex-col gap-1.5">
                {#each res.options as opt (opt.key)}
                  {@const isCorrectOpt = Boolean(res.correctKey && opt.key === res.correctKey)}
                  {@const isSelectedOpt = opt.key === res.selectedKey}
                  {@const isWrongSelected = isSelectedOpt && !isCorrectOpt && Boolean(res.correctKey)}
                  {@const isNeutralSelected = isSelectedOpt && !res.correctKey}
                  <div
                    class="w-full rounded-lg px-3 py-2 flex items-center justify-between gap-2.5 transition-colors {isCorrectOpt
                      ? ' bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)]'
                      : isWrongSelected
                        ? ' bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)]'
                        : isNeutralSelected
                          ? ' bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)]'
                          : ' bg-[var(--bg-secondary)] opacity-75'}"
                  >
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                      {#if res.kind === 'probing'}
                        <span
                          class="w-6 h-6 rounded text-xs font-sans font-semibold flex items-center justify-center shrink-0 {isCorrectOpt
                            ? 'bg-[var(--accent-green)] text-[var(--on-accent)]'
                            : isWrongSelected
                              ? 'bg-[var(--accent-red)] text-[var(--on-accent)]'
                              : isNeutralSelected
                                ? 'bg-[var(--accent-blue)] text-[var(--on-accent)]'
                                : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                        >
                          {opt.key}
                        </span>
                      {/if}
                      <div class="min-w-0 flex-1">
                        <div
                          class="ai-markdown-inline text-sm font-sans leading-snug break-words {isCorrectOpt || isWrongSelected || isNeutralSelected
                            ? 'text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-secondary)]'}"
                        >
                          {@html renderInlineMarkdown(opt.title)}
                        </div>
                        {#if res.kind !== 'probing' && opt.description}
                          <div class="ai-markdown-inline text-xs font-sans text-[var(--text-muted)] mt-0.5 leading-snug break-words">
                            {@html renderInlineMarkdown(opt.description)}
                          </div>
                        {/if}
                      </div>
                    </div>

                    {#if isCorrectOpt}
                      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-green)] shrink-0">
                        <CheckCircle2 class="w-3.5 h-3.5" />
                        <span>{isSelectedOpt ? 'Benar' : 'Jawaban Benar'}</span>
                      </span>
                    {:else if isWrongSelected}
                      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-red)] shrink-0">
                        <XCircle class="w-3.5 h-3.5" />
                        <span>Pilihan Anda</span>
                      </span>
                    {:else if isNeutralSelected}
                      <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-blue)] shrink-0">
                        <CheckCircle2 class="w-3.5 h-3.5" />
                        <span>Dipilih</span>
                      </span>
                    {/if}
                  </div>
                {/each}

                {#if res.showIDontKnow || res.selectedKey === 'idontknow'}
                  {@const isIdkSelected = res.selectedKey === 'idontknow'}
                  <div
                    class="w-full rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {isIdkSelected
                      ? ' bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs'
                      : ' bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-75'}"
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <HelpCircle class="w-3.5 h-3.5 shrink-0 {isIdkSelected ? 'text-[var(--accent-yellow)]' : 'text-[var(--text-muted)]'}" />
                      <span class="truncate">Saya belum tahu bagian ini</span>
                    </div>
                    {#if isIdkSelected}
                      <span class="text-[10px] font-sans font-medium text-[var(--accent-yellow)] shrink-0">
                        Dipilih
                      </span>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}

            {#if res.selectedKey === 'custom' && res.selectedText}
              <div
                class="w-full rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {outcome === 'correct'
                  ? ' bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--text-primary)]'
                  : outcome === 'incorrect'
                    ? ' bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--text-primary)]'
                    : ' bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--text-primary)]'}"
              >
                <span class="ai-markdown-inline min-w-0 break-words">Jawaban Anda: {@html renderInlineMarkdown(res.selectedText)}</span>
                {#if outcome === 'correct'}
                  <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                {:else if outcome === 'incorrect'}
                  <XCircle class="w-3.5 h-3.5 text-[var(--accent-red)] shrink-0" />
                {:else}
                  <span class="inline-flex items-center gap-1 text-[10px] font-sans font-medium text-[var(--accent-blue)] shrink-0">
                    <CheckCircle2 class="w-3.5 h-3.5" />
                    <span>Dijawab</span>
                  </span>
                {/if}
              </div>
            {/if}

            {#if res.workingProcess}
              <div class="rounded-lg bg-[var(--bg-primary)]/75 border border-[var(--border-color)]/60 px-3 py-2 space-y-1">
                <div class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
                  Proses Berpikir Pelajar
                </div>
                <div class="text-xs font-sans text-[var(--text-secondary)] whitespace-pre-wrap break-words leading-relaxed">
                  {res.workingProcess}
                </div>
              </div>
            {/if}

            {#if res.explanation}
              <div class="ai-markdown ai-markdown-compact pt-2.5 text-[13px] font-sans text-[var(--text-secondary)] leading-relaxed break-words">
                {@html renderMarkdown(res.explanation)}
              </div>
            {/if}
          </div>
        {/snippet}

        {#snippet permissionResultCard(perm)}
          {@const isCancelled = perm.outcome === 'cancelled'}
          <div class="w-full rounded-xl bg-[var(--bg-surface)] p-3.5 shadow-sm flex flex-col gap-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="inline-flex items-center gap-1.5 text-[11px] font-sans uppercase tracking-wider text-[var(--text-muted)]">
                <ShieldAlert class="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
                <span>{perm.badge || 'Konfirmasi Izin'}</span>
              </span>
              <span
                class="inline-flex items-center gap-1 text-[10px] font-sans font-medium px-2 py-0.5 rounded {isCancelled
                  ? ' bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] text-[var(--accent-red)]'
                  : ' bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)]'}"
              >
                {#if isCancelled}
                  <XCircle class="w-3 h-3" />
                {:else}
                  <CheckCircle2 class="w-3 h-3" />
                {/if}
                <span>{perm.selectedLabel || (isCancelled ? 'Dibatalkan' : 'Dipilih')}</span>
              </span>
            </div>
            <p class="text-sm font-sans font-medium text-[var(--text-primary)] leading-snug break-words">
              {perm.title}
            </p>
            {#if Array.isArray(perm.options) && perm.options.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each perm.options as opt (opt.optionId)}
                  {@const isChosen = !isCancelled && opt.optionId === perm.selectedOptionId}
                  <span
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-sans {isChosen
                      ? ' bg-[color-mix(in_srgb,var(--accent-blue)_12%,transparent)] text-[var(--accent-blue)] font-medium'
                      : ' bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-70'}"
                  >
                    {#if isChosen}
                      <Check class="w-3 h-3" />
                    {/if}
                    <span>{opt.name}</span>
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        {/snippet}

        {#snippet inlineUserText(rawText, rawMentions)}
          {@const segments = tokenizeMessageWithMentions(rawText, rawMentions, { allMentionCandidates, availableSkills: composerSkills })}
          {#each segments as seg, segIdx (segIdx)}{#if seg.kind === 'mention'}<span
                class="inline-chat-token inline-chat-token-mention text-[12px] font-sans"
                title={seg.mention.path || seg.mention.fieldName || seg.mention.label}
              >{#if seg.mention.type === 'field'}<Layers class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'folder'}<Folder class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'roadmap-node'}<MapPin class="w-3 h-3 shrink-0" />{:else}<FileText class="w-3 h-3 shrink-0" />{/if}<span>{seg.value}</span></span>{:else if seg.kind === 'skill'}<span
                class="inline-chat-token inline-chat-token-skill text-[12px]"
                title={seg.skill?.description || seg.skill?.name || seg.value}
              ><ScrollText class="w-3 h-3 shrink-0" /><span>{seg.value}</span></span>{:else}{seg.value}{/if}{/each}
        {/snippet}

        {#each messages as msg (msg.id)}
          {#if msg.role === 'probing_result' && msg.probingResult}
            {@render probingResultCard(msg.probingResult)}
          {:else if msg.role === 'question_result' && msg.questionResult}
            {@render probingResultCard(msg.questionResult)}
          {:else if msg.role === 'permission_result' && msg.permissionResult}
            {@render permissionResultCard(msg.permissionResult)}
          {:else if msg.role === 'user'}
            <!-- User Prompt Bubble dengan referensi @ inline -->
            <div class="flex flex-col items-end">
              {#if msg.badge}
                <span class="text-[10px] font-sans text-[var(--text-muted)] mb-1 px-1">
                  {msg.badge}
                </span>
              {/if}
              <div
                class="w-fit {isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%]'} rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-sans text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap break-words"
              >{@render inlineUserText(msg.text, msg.mentions)}</div>
            </div>
          {:else}
            <!-- AI Assistant Response & Unified Proses Berpikir (Alat + Penalaran) -->
            {@const visibleSteps = getVisibleThoughtSteps(msg.steps)}
            {@const hasThoughtProcess = Boolean(msg.thinking) || visibleSteps.length > 0}
            <div class="flex flex-col items-start gap-2.5">
              {#if hasThoughtProcess}
                {@const isThoughtOpen = Boolean(expandedThinkingMap[msg.id])}
                <div class="w-full rounded-lg bg-[var(--bg-secondary)] overflow-hidden">
                  <button
                    type="button"
                    onclick={() => toggleThinkingMessage(msg.id)}
                    class="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <span class="inline-flex items-center gap-1.5 min-w-0">
                      <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
                      <span>Proses Berpikir</span>
                      {#if visibleSteps.length > 0}
                        <span class="text-[11px] text-[var(--text-muted)] truncate">
                          · {visibleSteps.length} alat
                        </span>
                      {/if}
                    </span>
                    <ChevronRight
                      class="w-3.5 h-3.5 shrink-0 transition-transform duration-150 {isThoughtOpen ? 'rotate-90' : ''}"
                    />
                  </button>
                  {#if isThoughtOpen}
                    <div class="px-3.5 py-2.5 flex flex-col gap-2.5 max-h-72 overflow-y-auto">
                      {#if visibleSteps.length > 0}
                        <div class="flex flex-col gap-1.5">
                          {#each visibleSteps as step, sIdx (step.id || sIdx)}
                            <div class="rounded-md bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                              <div class="flex items-start justify-between gap-2 text-xs font-sans">
                                <div class="flex items-start gap-2 min-w-0">
                                  {#if step.status === 'loading'}
                                    <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                                  {:else if step.status === 'error'}
                                    <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                                  {:else}
                                    <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                                  {/if}
                                  <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                                </div>
                                {#if step.toolName}
                                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--accent-cyan)] shrink-0">
                                    {formatFriendlyToolName(step.toolName)}
                                  </span>
                                {/if}
                              </div>
                              {#if step.inputSummary}
                                <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                                  <span>Input:</span> {step.inputSummary}
                                </div>
                              {/if}
                              {#if step.outputSummary || step.detail}
                                <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                                  <span>Output:</span> {step.outputSummary || step.detail}
                                </div>
                              {/if}
                            </div>
                          {/each}
                        </div>
                      {/if}
                      {#if msg.thinking}
                        <div
                          class="{visibleSteps.length > 0 ? 'pt-2 ' : ''}text-xs font-sans text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
                        >
                          {msg.thinking}
                        </div>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}

              {#if msg.text}
                <div
                  use:mermaidAction
                  use:embedAction={{ workspacePath, onOpenNoteFile }}
                  use:footnoteAction
                  use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
                  class="ai-markdown w-full bg-transparent px-0.5 py-1 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
                >
                  {@html renderMarkdown(msg.text)}
                </div>
              {/if}

              <!-- Rencana Pembelajaran / Silabus Card (mendukung 1 atau beberapa bidang dalam 1 giliran) -->
              {#each getMsgSyllabuses(msg) as syllabus, sylIdx (`${syllabus.fieldName || 'syl'}-${sylIdx}`)}
                {@const isCreatedField = isSyllabusFieldAlreadyCreated(syllabus.fieldName)}
                <div
                  class="w-full rounded-xl bg-[var(--bg-surface)] p-3.5 shadow-lg flex flex-col gap-3"
                >
                  <div class="flex items-start justify-between gap-2.5 pb-2.5">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <Layers class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                        <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)] break-words">
                          Rencana Bidang: {syllabus.fieldName}
                        </h3>
                      </div>
                      {#if syllabus.seConnection}
                        <p class="text-[13px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                          {syllabus.seConnection}
                        </p>
                      {/if}
                    </div>
                    {#if isCreatedField}
                      <span
                        class="text-[10px] font-sans px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-green)_14%,transparent)] text-[var(--accent-green)] shrink-0"
                      >
                        Sudah Dibuat
                      </span>
                    {:else}
                      <span
                        class="text-[10px] font-sans px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] text-[var(--accent-blue)] shrink-0"
                      >
                        Siap Dikonfirmasi
                      </span>
                    {/if}
                  </div>

                  <div class="grid grid-cols-1 {isSidebarMode ? '' : 'sm:grid-cols-2'} gap-2 text-xs">
                    <div class="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
                      <span class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)] block">
                        Fokus &amp; Preferensi
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {syllabus.focusSummary || 'Keseimbangan Teori & Implementasi SE'}
                      </span>
                    </div>
                    <div class="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
                      <span class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)] block">
                        Pemetaan Pemahaman Awal
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {syllabus.baselineSummary || 'Pemetaan bertahap dari fondasi hingga lanjutan'}
                      </span>
                    </div>
                  </div>

                  {#if Array.isArray(syllabus.modules) && syllabus.modules.length > 0}
                    <div class="space-y-2">
                      <div class="text-[11px] font-sans text-[var(--text-secondary)]">
                        Node Materi Roadmap ({syllabus.modules.length} materi spesifik):
                      </div>
                      <div class="grid grid-cols-1 gap-1.5 max-h-[320px] overflow-y-auto pr-1">
                        {#each syllabus.modules as mod, mIdx (mIdx)}
                          <div
                            class="rounded-lg bg-[var(--bg-primary)] px-3 py-2 flex items-start justify-between gap-2.5"
                          >
                            <div class="min-w-0">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="text-[11px] font-sans text-[var(--accent-blue)]">
                                  {String(mIdx + 1).padStart(2, '0')}
                                </span>
                                <span class="text-sm font-sans font-medium text-[var(--text-primary)]">
                                  {mod.title}
                                </span>
                                {#if mod.group}
                                  <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                                    {mod.group}
                                  </span>
                                {/if}
                              </div>
                              {#if mod.description}
                                <p class="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                                  {mod.description}
                                </p>
                              {/if}
                            </div>
                            <div class="flex flex-col items-end gap-1 shrink-0">
                              {#if mod.level}
                                <span
                                  class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                                >
                                  {mod.level}
                                </span>
                              {/if}
                              {#if mod.mastery}
                                <span
                                  class="text-[9px] font-sans px-1.5 py-0.5 rounded {getMasteryBadgeClass(mod.mastery)}"
                                >
                                  {mod.mastery}
                                </span>
                              {/if}
                            </div>
                          </div>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="pt-1 flex items-center justify-end gap-2">
                    {#if isCreatedField}
                      <button
                        type="button"
                        onclick={() => onOpenRoadmap(syllabus.fieldName)}
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)] hover:bg-[color-mix(in_srgb,var(--accent-blue)_20%,transparent)] transition-colors"
                      >
                        <FolderOpen class="w-3.5 h-3.5" />
                        <span>Buka Roadmap</span>
                      </button>
                    {:else}
                      <button
                        type="button"
                        onclick={() => handleConfirmTopicPlan(syllabus.fieldName)}
                        disabled={isBusy}
                        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent,#21252B)] hover:opacity-90 disabled:opacity-50 transition-opacity shadow-sm"
                      >
                        <span>{isConfirmingPlan ? 'Membuat Bidang...' : 'Konfirmasi & Buat Bidang'}</span>
                        <ArrowUpRight class="w-3.5 h-3.5" />
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}

              <!-- Banner Konfirmasi saat Bidang Berhasil Dibuat (mendukung banyak bidang) -->
              {#each getMsgCreatedTopics(msg) as topicLabel, tIdx (`${topicLabel}-${tIdx}`)}
                <div
                  class="w-full rounded-xl bg-[color-mix(in_srgb,var(--accent-green)_10%,transparent)] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-primary)] min-w-0">
                    <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)] shrink-0" />
                    <span class="truncate">
                      Bidang <strong class="font-semibold">{topicLabel}</strong> siap dipelajari.
                    </span>
                  </div>
                  <button
                    type="button"
                    onclick={() => onOpenRoadmap(topicLabel)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-green)] text-[var(--on-accent,#21252B)] hover:opacity-90 transition-opacity shrink-0"
                  >
                    <span>Buka Roadmap</span>
                    <ArrowUpRight class="w-3 h-3" />
                  </button>
                </div>
              {/each}

              <!-- Banner Konfirmasi saat Latihan Soal/Coding Berhasil Dibuat (mendukung banyak latihan) -->
              {#each getMsgCreatedPractices(msg) as practiceItem, pIdx (`${practiceItem.path || practiceItem.title || 'prac'}-${pIdx}`)}
                <div
                  class="w-full rounded-xl bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div class="w-8 h-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-blue)] shrink-0">
                      <ClipboardCheck class="w-4 h-4" />
                    </div>
                    <div class="min-w-0">
                      <div class="text-xs font-sans font-semibold text-[var(--text-primary)] truncate">
                        {practiceItem.title}
                      </div>
                      <div class="mt-0.5 flex items-center gap-1.5 flex-wrap text-[10px] font-sans text-[var(--text-secondary)]">
                        <span>{practiceItem.category === 'coding'
                          ? `Coding · ${practiceItem.codingMode === 'debugging' ? 'Debugging' : 'Implementasi'} · ${practiceItem.languageMode === 'free' ? 'Bahasa Bebas' : (practiceItem.language || 'Python')}`
                          : practiceItem.subQuestionCount > 0
                            ? `Teks Panjang · ${practiceItem.totalParts || practiceItem.subQuestionCount} Bagian`
                            : practiceItem.style === 'long_form'
                              ? 'Soal Teks Panjang'
                              : 'Soal Langsung'}</span>
                        <span>·</span>
                        <span>Level {Math.min(5, Math.max(1, Number(practiceItem.difficulty) || 3))}/5</span>
                        {#if practiceItem.field}
                          <span>·</span>
                          <span class="truncate max-w-[140px]">{practiceItem.field}</span>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onclick={() => onOpenPracticeFile(practiceItem.path)}
                    class="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent,#21252B)] hover:opacity-90 transition-opacity shrink-0"
                  >
                    <span>Buka Latihan</span>
                    <ArrowUpRight class="w-3 h-3" />
                  </button>
                </div>
              {/each}
            </div>
          {/if}
        {/each}

        <!-- Optimistic Question / Probing Result Card -->
        {#if optimisticProbingResult}
          {@render probingResultCard(optimisticProbingResult)}
        {/if}

        <!-- Optimistic User Message dengan referensi @ inline -->
        {#if optimisticUserMsg}
          <div class="flex flex-col items-end">
            {#if optimisticUserMsg.badge}
              <span class="text-[10px] font-sans text-[var(--text-muted)] mb-1 px-1">
                {optimisticUserMsg.badge}
              </span>
            {/if}
            <div
              class="w-fit {isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%]'} rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-sans text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap break-words"
            >{@render inlineUserText(optimisticUserMsg.text, optimisticUserMsg.mentions)}</div>
          </div>
        {/if}

        <!-- Optimistic Permission Decision Cards (selalu tampil di bawah pesan user) -->
        {#each optimisticPermissionResults as perm (perm.id)}
          {@render permissionResultCard(perm)}
        {/each}

        <!-- Live Proses Berpikir (Alat + Penalaran) & Streaming Indicator -->
        {#if isThinking}
          {@const hasLoadingStep = inFlightSteps.some((s) => s.status === 'loading')}
          {@const liveToolCount = getToolStepCount(inFlightSteps)}
          <div class="flex flex-col items-start gap-2.5 w-full">
            <div class="w-full rounded-lg bg-[var(--bg-secondary)] overflow-hidden">
              <div class="px-3.5 py-2 flex items-center justify-between gap-2">
                <div class="inline-flex items-center gap-1.5 text-xs font-sans text-[var(--text-primary)] min-w-0">
                  <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-pulse shrink-0" />
                  <span>Proses Berpikir</span>
                  {#if liveToolCount > 0}
                    <span class="text-[11px] text-[var(--text-muted)] truncate">
                      · {liveToolCount} alat
                    </span>
                  {/if}
                </div>


              </div>

              <div class="px-3.5 py-2.5 flex flex-col gap-2 max-h-72 overflow-y-auto">
                {#if inFlightSteps.length > 0}
                  <div class="flex flex-col gap-1.5">
                    {#each inFlightSteps as step (step.id)}
                      {#if step.type === 'status' || step.type === 'thinking-status'}
                        <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)] py-0.5">
                          {#if step.status === 'loading'}
                            <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                          {:else if step.status === 'error'}
                            <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
                          {:else}
                            <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                          {/if}
                          <span class="break-words">{step.label}</span>
                        </div>
                      {:else}
                        <div class="rounded-md bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                          <div class="flex items-start justify-between gap-2 text-xs font-sans">
                            <div class="flex items-start gap-2 min-w-0">
                              {#if step.status === 'loading'}
                                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                              {:else if step.status === 'error'}
                                <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                              {:else}
                                <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                              {/if}
                              <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                            </div>
                            {#if step.toolName}
                              <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--accent-cyan)] shrink-0">
                                {formatFriendlyToolName(step.toolName)}
                              </span>
                            {/if}
                          </div>
                          {#if step.inputSummary}
                            <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                              <span>Input:</span> {step.inputSummary}
                            </div>
                          {/if}
                          {#if step.outputSummary || step.detail}
                            <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                              <span>Output:</span> {step.outputSummary || step.detail}
                            </div>
                          {/if}
                        </div>
                      {/if}
                    {/each}
                  </div>
                  {#if !hasLoadingStep && !streamingText}
                    <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)] pt-0.5">
                      <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                      <span class="break-words">Menyusun respons...</span>
                    </div>
                  {/if}
                {:else}
                  <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
                    <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                    <span class="break-words">Sedang berpikir &amp; memproses...</span>
                  </div>
                {/if}

                {#if streamingThinking}
                  <div
                    class="{inFlightSteps.length > 0 ? 'pt-2 ' : ''}text-xs font-sans text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
                  >
                    {streamingThinking}
                  </div>
                {/if}
              </div>
            </div>

            {#if acpAuthProgress?.authUrl}
              <div class="pl-1">
                <button
                  type="button"
                  onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                >
                  <ExternalLink class="w-3.5 h-3.5" />
                  <span>Buka Tautan Login Google di Browser</span>
                </button>
              </div>
            {/if}

            {#if streamingText}
              <div
                use:mermaidAction={{ streaming: true }}
                use:embedAction={{ workspacePath, onOpenNoteFile }}
                use:footnoteAction
                use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
                class="ai-markdown w-full bg-transparent px-0.5 py-1 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
              >
                {@html renderMarkdown(streamingText)}
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  </div>

  <!-- Bottom / Centered Interactive Area (Overlay dengan gradasi transparan linear ala Gemini, tanpa menutupi scrollbar kanan) -->
  <div
    class="{isEmptyChat
      ? 'flex-1 w-full flex flex-col justify-center'
      : 'pointer-events-none absolute left-0 right-2 bottom-0 z-20 pt-8'}"
    style={!isEmptyChat
      ? 'background: linear-gradient(to top, var(--bg-primary) 0%, color-mix(in srgb, var(--bg-primary) 92%, transparent) 48%, color-mix(in srgb, var(--bg-primary) 55%, transparent) 78%, transparent 100%);'
      : ''}
  >
  <div
    bind:clientHeight={bottomDockHeight}
    class="{isEmptyChat
      ? isSidebarMode
        ? 'w-full px-4 pb-8 flex flex-col gap-2.5'
        : 'w-full max-w-[760px] mx-auto px-8 pb-10 flex flex-col gap-2.5'
      : isSidebarMode
        ? 'pointer-events-auto w-full px-4 pb-4 pt-2 flex flex-col gap-2.5'
        : 'pointer-events-auto w-full max-w-[1040px] mx-auto px-8 pb-6 pt-2 flex flex-col gap-2.5'} select-none"
  >
    <!-- Transparent Error Banner (Zero-Fallback Policy) -->
    {#if activeError}
      <div
        role="alert"
        class="rounded-xl bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] px-3.5 py-3 flex flex-col gap-2.5 shadow-lg select-text"
      >
        <div class="flex items-start justify-between gap-2.5">
          <div class="flex items-start gap-2 min-w-0">
            <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                  {activeError.isRateLimit
                    ? 'Batas Penggunaan AI Tercapai'
                    : activeError.needsSettings
                      ? 'Konfigurasi Layanan AI Diperlukan'
                      : 'Layanan AI Tidak Dapat Merespons'}
                </span>
                {#if activeError.provider}
                  <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    {activeError.provider}
                  </span>
                {/if}
              </div>
              <p class="text-xs font-sans text-[var(--text-secondary)] mt-1 leading-relaxed break-words">
                {activeError.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (activeError = null)}
            class="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors shrink-0"
            aria-label="Tutup pesan galat"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        {#if isAuthenticatingAcp && acpAuthProgress}
          <div class="rounded-lg bg-[var(--bg-surface)] px-3 py-2 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
              <div class="flex items-center gap-2 min-w-0">
                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                <span class="leading-snug">{acpAuthProgress.message}</span>
              </div>
              <button
                type="button"
                onclick={() => handleCancelAcpAuth(activeError.agentId)}
                class="px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-primary)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] shrink-0"
              >
                Batalkan
              </button>
            </div>
            {#if acpAuthProgress.authUrl}
              <div>
                <button
                  type="button"
                  onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                >
                  <ExternalLink class="w-3 h-3" />
                  <span>Buka Tautan Login di Browser</span>
                </button>
              </div>
            {/if}
          </div>
        {/if}

        <div class="flex items-center flex-wrap gap-2">
          {#if canUseOAuthPersonal(activeError)}
            <button
              type="button"
              disabled={isAuthenticatingAcp}
              onclick={() => handleAuthenticateAcpFromChat(activeError.agentId, 'oauth-personal')}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {#if isAuthenticatingAcp}
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                <span>Menunggu Login...</span>
              {:else}
                <LogIn class="w-3.5 h-3.5" />
                <span>Login Google</span>
              {/if}
            </button>
          {/if}
          {#if activeError.needsSettings}
            <button
              type="button"
              disabled={isAuthenticatingAcp}
              onclick={() => onOpenAiSettings('external-agents')}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium {canUseOAuthPersonal(activeError)
                ? ' bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                : 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90'} disabled:opacity-50 transition-colors"
            >
              <Settings class="w-3.5 h-3.5" />
              <span>Setelan AI</span>
            </button>
          {/if}
          {#if activeError.retryPayload}
            <button
              type="button"
              onclick={handleRetry}
              disabled={isBusy}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Interactive ACP Permission Request Card -->
    {#if pendingPermission}
      <div
        role="alertdialog"
        aria-label="Permintaan Izin Agen Eksternal"
        class="rounded-xl bg-[var(--bg-secondary)] backdrop-blur-md p-3.5 shadow-2xl flex flex-col gap-2.5 select-text"
      >
        <div class="flex items-start gap-2.5 min-w-0">
          <ShieldAlert class="w-4 h-4 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                Permintaan Izin Agen Eksternal
              </span>
              {#if pendingPermission.agentName}
                <span
                  class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-purple)_14%,transparent)] text-[var(--accent-purple)]"
                >
                  {pendingPermission.agentName}
                </span>
              {/if}
            </div>
            <p class="text-xs font-sans text-[var(--text-primary)] mt-1 leading-snug">
              {pendingPermission.title}
            </p>
            {#if pendingPermission.description}
              <p class="text-[11px] font-sans text-[var(--text-secondary)] mt-1 break-all">
                {pendingPermission.description}
              </p>
            {/if}
          </div>
        </div>

        <div class="flex items-center flex-wrap gap-2">
          {#each pendingPermission.options || [] as opt (opt.optionId)}
            {@const isAllow = String(opt.kind || '').startsWith('allow')}
            <button
              type="button"
              disabled={isRespondingPermission}
              onclick={() => handleRespondPermission('selected', opt.optionId)}
              class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium transition-colors disabled:opacity-50 {isAllow
                ? 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90'
                : ' bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
            >
              {opt.name}
            </button>
          {/each}
          <button
            type="button"
            disabled={isRespondingPermission}
            onclick={() => handleRespondPermission('cancelled', null)}
            class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_20%,transparent)] disabled:opacity-50 transition-colors"
          >
            Batalkan
          </button>
        </div>
      </div>
    {/if}

    {#if pendingQuestion}
      <!-- Interactive Question / Probing Card -->
      {#if isPendingQuestionMinimized}
        <button
          type="button"
          onclick={expandPendingQuestion}
          aria-label="Tampilkan permintaan jawaban pilihan ganda"
          class="w-full rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)]/70 px-3.5 py-2.5 shadow-lg transition-colors flex items-center justify-between gap-3 text-left"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <span
              class="inline-flex items-center text-[11px] font-sans uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-blue)] shrink-0"
            >
              {pendingQuestion.badge || 'Pertanyaan'}
            </span>
            <span class="text-xs font-sans text-[var(--text-secondary)] truncate">
              {String(pendingQuestion.prompt || '').replace(/\s+/g, ' ').trim()}
            </span>
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-sans font-medium text-[var(--accent-blue)] shrink-0">
            <span>Tampilkan</span>
            <ChevronUp class="w-3.5 h-3.5" />
          </span>
        </button>
      {:else}
        <div
          class="rounded-xl bg-[var(--bg-secondary)] p-4 shadow-2xl flex flex-col gap-3 max-h-[70vh] overflow-hidden"
        >
          <div class="flex items-center justify-between gap-2 shrink-0">
            {#if pendingQuestion.badge}
              <span
                class="inline-flex items-center text-[11px] font-sans uppercase tracking-wider px-2.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-blue)]"
              >
                {pendingQuestion.badge}
              </span>
            {:else}
              <span></span>
            {/if}
            <button
              type="button"
              onclick={minimizePendingQuestion}
              title="Perkecil kartu pertanyaan"
              aria-label="Perkecil kartu pertanyaan"
              class="inline-flex items-center justify-center p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <ChevronDown class="w-4 h-4" />
            </button>
          </div>

          <div class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pr-0.5">
            <div class="ai-markdown ai-markdown-compact w-full min-w-0 text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
              {@html renderMarkdown(pendingQuestion.prompt)}
            </div>

          {#if Array.isArray(pendingQuestion.options) && pendingQuestion.options.length > 0}
            <div class="flex flex-col gap-1.5">
              {#each pendingQuestion.options as opt (opt.key)}
                <button
                  type="button"
                  onclick={() => handleSelectOption(opt)}
                  disabled={isBusy}
                  class="group w-full text-left rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] px-3.5 py-2.5 transition-all flex items-center gap-3 focus:outline-none disabled:opacity-50"
                >
                  {#if pendingQuestion.kind === 'probing'}
                    <span
                      class="w-6 h-6 rounded text-xs font-sans font-semibold flex items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)] group-hover:bg-[var(--accent-blue)] group-hover:text-[var(--on-accent)] transition-colors shrink-0"
                    >
                      {opt.key}
                    </span>
                  {/if}
                  <div class="min-w-0 flex-1">
                    <div class="ai-markdown-inline text-sm font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug break-words">
                      {@html renderInlineMarkdown(opt.title)}
                    </div>
                    {#if pendingQuestion.kind !== 'probing' && opt.description}
                      <div class="ai-markdown-inline text-xs font-sans text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                        {@html renderInlineMarkdown(opt.description)}
                      </div>
                    {/if}
                  </div>
                </button>
              {/each}

              {#if pendingQuestion.showIDontKnow}
                <button
                  type="button"
                  onclick={handleSelectIDontKnow}
                  disabled={isBusy}
                  class="w-full text-left rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-hover)] px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 text-sm font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <span>Saya belum tahu bagian ini</span>
                  {#if !isSidebarMode}
                    <span class="text-xs font-sans text-[var(--text-muted)]">Identifikasi sebagai fokus dasar</span>
                  {/if}
                </button>
              {/if}
            </div>
          {/if}

          {#if pendingQuestion.kind === 'probing'}
            <div class="space-y-1">
              <label
                for="probing-working-process"
                class="block text-[11px] font-sans text-[var(--text-secondary)]"
              >
                Proses Berpikir (Opsional)
              </label>
              <textarea
                id="probing-working-process"
                rows="2"
                bind:value={probingWorkingProcessInput}
                disabled={isBusy}
                placeholder="Tuliskan diketahui, ditanya, dan langkah penyelesaianmu sebelum memilih jawaban (opsional)..."
                class="w-full min-h-[56px] max-h-[160px] resize-none border-0 rounded-lg bg-[var(--bg-primary)] px-3 py-2 text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors disabled:opacity-50"
              ></textarea>
            </div>
          {/if}

          {#if pendingQuestion.allowCustom}
            <form onsubmit={handleCustomAnswerSubmit} class="mt-0.5">
              <div
                class="h-11 flex items-center rounded-lg bg-[var(--bg-primary)] transition-colors {customAnswerInput.trim() ? 'pr-2' : ''}"
              >
                <input
                  type="text"
                  bind:value={customAnswerInput}
                  disabled={isBusy}
                  placeholder={pendingQuestion.customPlaceholder || 'Tulis pilihan custom..'}
                  class="flex-1 min-w-0 h-full bg-transparent pl-3.5 {customAnswerInput.trim() ? 'pr-2' : 'pr-3.5'} text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
                />
                {#if customAnswerInput.trim()}
                  <button
                    type="submit"
                    disabled={isBusy}
                    class="inline-flex items-center gap-1 px-2.5 h-6 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                  >
                    <span>Kirim</span>
                    <CornerDownLeft class="w-3 h-3" />
                  </button>
                {/if}
              </div>
            </form>
          {/if}
          </div>
        </div>
      {/if}
    {/if}

    <AiChatComposer
      bind:this={composerRef}
      {workspacePath}
      {fields}
      {allNotes}
      {roadmaps}
      {fileTree}
      {isSidebarMode}
      isEmptyState={isEmptyChat}
      showInputBox={!pendingQuestion}
      {isBusy}
      {isThinking}
      {isCancelingTurn}
      showContextWindow={true}
      {contextWindowInfo}
      bind:selectedModel
      bind:selectedThinking
      bind:selectedExternalAgentId
      bind:selectedAgentMode
      {aiModels}
      {acpAgents}
      {thinkingLevels}
      {externalAgentModelsState}
      {selectedExternalModel}
      {selectedExternalThinking}
      placeholder={linkedTopicName
        ? `Tanya tentang ${linkedTopicName}, ketik / untuk skill, atau @ untuk referensi...`
        : activeThread?.proposedPlan
          ? 'Tulis revisi rencana belajar atau konfirmasi...'
          : 'Tanya AI, ketik / untuk skill, atau @ untuk referensi...'}
      onSubmit={handleComposerSubmit}
      onCancelTurn={handleCancelTurn}
      {onRefreshModels}
      {onFetchExternalAgentModels}
      {onSelectExternalModel}
      {onSelectExternalThinking}
      onSelectExternalAgent={(agentId) => selectExternalAgent(agentId)}
      {onAiDefaultsChanged}
      onAuthenticateAcp={(agentId, methodId) => handleAuthenticateAcpFromChat(agentId, methodId)}
      {onOpenAiSettings}
      {onOpenAcpRegistry}
      onSkillsChanged={(skills) => (composerSkills = skills)}
    />
  </div>
  </div>
  </div>
</div>

<style>
  .ai-markdown :global(p) {
    margin: 0 0 0.5rem 0;
  }
  .ai-markdown :global(p:last-child) {
    margin-bottom: 0;
  }
  .ai-markdown :global(h1),
  .ai-markdown :global(h2),
  .ai-markdown :global(h3) {
    font-weight: 600;
    color: var(--text-primary);
    margin: 0.75rem 0 0.35rem 0;
    line-height: 1.35;
  }
  .ai-markdown :global(h1:first-child),
  .ai-markdown :global(h2:first-child),
  .ai-markdown :global(h3:first-child) {
    margin-top: 0;
  }
  .ai-markdown :global(ul),
  .ai-markdown :global(ol) {
    margin: 0.35rem 0 0.5rem 1.25rem;
    padding: 0;
  }
  .ai-markdown :global(ul) {
    list-style-type: disc;
  }
  .ai-markdown :global(ol) {
    list-style-type: decimal;
  }
  .ai-markdown :global(li) {
    margin-bottom: 0.25rem;
  }
  .ai-markdown :global(strong) {
    font-weight: 600;
    color: var(--text-primary);
  }
  .ai-markdown :global(em) {
    font-style: italic;
    color: var(--accent-blue);
  }
  .ai-markdown :global(code:not(pre code)) {
    font-family: var(--font-mono);
    font-size: 0.92em;
    padding: 0.1rem 0.35rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: none;
    color: var(--accent-blue);
  }
  .ai-markdown :global(pre:not(.wysiwyg-code-block pre)) {
    margin: 0.55rem 0;
    padding: 0.75rem;
    border-radius: 0.5rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    overflow-x: auto;
  }
  .ai-markdown :global(pre:not(.wysiwyg-code-block pre) code) {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
  }
  .ai-markdown :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .ai-markdown :global(a:hover),
  .ai-markdown-inline :global(a:hover) {
    opacity: 0.85;
  }
  .ai-markdown-compact :global(p) {
    margin: 0 0 0.35rem 0;
  }
  .ai-markdown-compact :global(p:last-child) {
    margin-bottom: 0;
  }
  .ai-markdown-inline :global(strong) {
    font-weight: 600;
  }
  .ai-markdown-inline :global(em) {
    font-style: italic;
  }
  .ai-markdown-inline :global(code) {
    font-family: var(--font-mono);
    font-size: 0.92em;
    padding: 0.05rem 0.3rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: none;
    color: var(--accent-blue);
  }
  .ai-markdown-inline :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .ai-markdown :global(.wysiwyg-code-block) {
    margin: 0.55rem 0;
    border: 1px solid var(--border-color);
  }
  .ai-markdown :global(.wysiwyg-code-header) {
    border-bottom: 1px solid var(--border-color);
  }
  .ai-markdown :global(.ai-table-wrap) {
    margin: 0.55rem 0;
    overflow-x: auto;
    border: 1px solid var(--border-color);
    border-radius: 0.5rem;
    background: var(--bg-primary);
  }
  .ai-markdown :global(.ai-table-wrap > table) {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    line-height: 1.45;
    margin: 0;
  }
  .ai-markdown :global(table:not(.ai-table-wrap > table)) {
    width: 100%;
    border-collapse: collapse;
    margin: 0.55rem 0;
    font-size: 12px;
    line-height: 1.45;
    border: 1px solid var(--border-color);
    background: var(--bg-primary);
  }
  .ai-markdown :global(th),
  .ai-markdown :global(td) {
    padding: 0.4rem 0.65rem;
    border: 1px solid var(--border-color);
    text-align: left;
    vertical-align: top;
  }
  .ai-markdown :global(.ai-table-wrap > table tr:first-child th),
  .ai-markdown :global(.ai-table-wrap > table tr:first-child td) {
    border-top: none;
  }
  .ai-markdown :global(.ai-table-wrap > table tr:last-child td),
  .ai-markdown :global(.ai-table-wrap > table tr:last-child th) {
    border-bottom: none;
  }
  .ai-markdown :global(.ai-table-wrap > table th:first-child),
  .ai-markdown :global(.ai-table-wrap > table td:first-child) {
    border-left: none;
  }
  .ai-markdown :global(.ai-table-wrap > table th:last-child),
  .ai-markdown :global(.ai-table-wrap > table td:last-child) {
    border-right: none;
  }
  .ai-markdown :global(thead th) {
    background: var(--bg-secondary);
    color: var(--text-primary);
    font-weight: 600;
  }
  .ai-markdown :global(.ai-math-block) {
    margin: 0.5rem 0;
    overflow-x: auto;
    text-align: center;
  }
  .ai-markdown :global(.katex),
  .ai-markdown-inline :global(.katex) {
    font-size: 1.03em;
    line-height: 1.2;
  }
</style>

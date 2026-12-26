<script>
  import { onMount, tick } from 'svelte'
  import AiChatComposer from './AiChatComposer.svelte'
  import ChatHeaderBar from './chat/ChatHeaderBar.svelte'
  import ChatMessageFeed from './chat/ChatMessageFeed.svelte'
  import ChatStatusBanners from './chat/ChatStatusBanners.svelte'
  import ChatPendingQuestionCard from './chat/ChatPendingQuestionCard.svelte'
  import { buildMentionCandidates } from '$lib/chat/chatComposerUtils.js'
  import {
    buildOptimisticQuestionResult,
    resolveExternalRequestConfig,
    computeContextWindowInfo,
    deriveInitialThreadTitle,
    buildWorkspaceUpdateNotification,
    sanitizeMentionsPayload,
    canUseOAuthPersonalForError,
    applyFieldRenameToThread
  } from './chat/chatHelpers.js'
  import {
    subscribeChatIpcEvents,
    requestCancelTurn,
    runAcpAuthentication,
    runSelectExternalAgent,
    runConfirmTopicPlan
  } from './chat/chatAcpActions.js'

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
    selectedAgentMode = $bindable('default'),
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
    onThreadCleared = () => {},
    codingContext = null
  } = $props()

  let chatScrollContainer = $state(null)
  let composerRef = $state(null)
  let customAnswerInput = $state('')
  let probingWorkingProcessInput = $state('')
  let bottomDockHeight = $state(0)
  let maxBottomSpacerHeight = $state(0)
  let lastSpacerThreadKey = ''
  let composerSkills = $state([])
  let workspacePracticeItems = $state([])
  let practiceLoadSeq = 0

  async function refreshWorkspacePracticeItems(targetWs = workspacePath) {
    const reqSeq = ++practiceLoadSeq
    if (!targetWs || !window.api?.practice?.list) {
      workspacePracticeItems = []
      return
    }
    try {
      const items = await window.api.practice.list(targetWs)
      if (reqSeq !== practiceLoadSeq || workspacePath !== targetWs) return
      workspacePracticeItems = Array.isArray(items) ? items : []
    } catch {
      if (reqSeq === practiceLoadSeq && workspacePath === targetWs) {
        workspacePracticeItems = []
      }
    }
  }

  $effect(() => {
    refreshWorkspacePracticeItems(workspacePath)
  })

  let allMentionCandidates = $derived.by(() =>
    buildMentionCandidates({
      fields,
      allNotes,
      roadmaps,
      fileTree,
      practiceItems: workspacePracticeItems
    })
  )

  let activeThread = $state(null)
  let isLoadingThread = $state(false)
  let isThinking = $state(false)
  let isConfirmingPlan = $state(false)
  let inFlightSteps = $state([])
  let streamingThinking = $state('')
  let streamingText = $state('')
  let streamingUsage = $state(null)
  let expandedThinkingMap = $state({})
  let pendingPermission = $state(null)
  let isRespondingPermission = $state(false)
  let isCancelingTurn = $state(false)
  let isAuthenticatingAcp = $state(false)
  let acpAuthProgress = $state(null)
  let optimisticUserMsg = $state(null)
  let optimisticProbingResult = $state(null)
  let activeError = $state(null)
  let isLinkedFromCreation = $state(false)

  let isPendingQuestionMinimized = $state(false)
  let pendingQuestionManualState = null
  let lastFeedScrollTop = 0
  let isProgrammaticScroll = false
  let threadOpSeq = 0

  let activeExternalAgent = $derived(
    acpAgents.find((a) => a.id === selectedExternalAgentId) || null
  )
  let activeAcpAgentId = $derived(selectedExternalAgentId || null)

  let effectiveRequestConfig = $derived.by(() =>
    resolveExternalRequestConfig({
      activeExternalAgent,
      externalAgentModelsState,
      selectedExternalModel,
      selectedExternalThinking,
      selectedModel,
      selectedThinking,
      thinkingLevels
    })
  )
  let effectiveModelForRequest = $derived(effectiveRequestConfig.model)
  let effectiveThinkingForRequest = $derived(effectiveRequestConfig.thinking)

  let contextWindowInfo = $derived.by(() =>
    computeContextWindowInfo({
      activeModelName: effectiveModelForRequest || selectedModel,
      activeThread,
      streamingUsage,
      streamingText,
      streamingThinking,
      optimisticUserText: optimisticUserMsg?.text || ''
    })
  )

  let messages = $derived(
    Array.isArray(activeThread?.uiMessages)
      ? activeThread.uiMessages.filter((m) => m?.role !== 'permission_result')
      : []
  )
  let pendingQuestion = $derived(!isThinking ? activeThread?.pendingQuestion || null : null)
  let linkedTopicName = $derived(activeThread?.topicName || null)
  let headerTitle = $derived(
    activeThread?.customTitle ||
      linkedTopicName ||
      activeThread?.proposedPlan?.fieldName ||
      activeThread?.title ||
      (activeExternalAgent ? `Thread ${activeExternalAgent.name} Baru` : 'Thread Baru')
  )
  let isBusy = $derived(isLoadingThread || isThinking || isConfirmingPlan || isAuthenticatingAcp)
  let isEmptyChat = $derived(
    !isLoadingThread &&
      messages.length === 0 &&
      !optimisticUserMsg &&
      !optimisticProbingResult &&
      !isThinking &&
      !streamingThinking &&
      !streamingText &&
      inFlightSteps.length === 0 &&
      !pendingPermission &&
      !pendingQuestion &&
      !activeError &&
      !acpAuthProgress
  )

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

  function toggleThinkingMessage(msgId) {
    if (!msgId) return
    expandedThinkingMap = { ...expandedThinkingMap, [msgId]: !expandedThinkingMap[msgId] }
  }

  function handleChatFeedScroll() {
    if (!chatScrollContainer) return
    const { scrollTop, scrollHeight, clientHeight } = chatScrollContainer
    const distanceFromBottom = scrollHeight - clientHeight - scrollTop
    const scrolledUp = scrollTop < lastFeedScrollTop - 2
    lastFeedScrollTop = scrollTop
    if (isProgrammaticScroll || !pendingQuestion) return
    if (scrolledUp && distanceFromBottom > 120) {
      if (pendingQuestionManualState !== 'expanded') isPendingQuestionMinimized = true
    } else if (distanceFromBottom <= 24) {
      if (pendingQuestionManualState !== 'minimized') isPendingQuestionMinimized = false
      if (pendingQuestionManualState === 'expanded') pendingQuestionManualState = null
    }
  }

  async function scrollToBottom(smooth = true) {
    await tick()
    if (!chatScrollContainer) return
    isProgrammaticScroll = true
    chatScrollContainer.scrollTo({
      top: chatScrollContainer.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto'
    })
    requestAnimationFrame(() => {
      if (chatScrollContainer) lastFeedScrollTop = chatScrollContainer.scrollTop
      isProgrammaticScroll = false
    })
  }

  function clearStreamingState() {
    optimisticUserMsg = null
    optimisticProbingResult = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    streamingUsage = null
    pendingPermission = null
    isCancelingTurn = false
  }

  function resolveCodingContextPayload() {
    if (!codingContext) return null
    const raw = typeof codingContext === 'function' ? codingContext() : codingContext
    if (!raw || typeof raw !== 'object') return null
    // Strip Svelte 5 reactive proxies before crossing Electron IPC structured clone.
    return JSON.parse(JSON.stringify(raw))
  }

  export function applyExternalThread(nextThread) {
    if (!nextThread?.id) return
    clearStreamingState()
    activeError = null
    activeThread = nextThread
    lastAppliedInitialThreadId = nextThread.id
    onActiveThreadChanged(nextThread.id)
    scrollToBottom(false)
  }

  function resetTransientTurnState() {
    activeError = null
    customAnswerInput = ''
    clearStreamingState()
  }

  function applyAiResponse(res, fallbackErrorText) {
    clearStreamingState()

    if (res?.thread) {
      activeThread = res.thread
      onActiveThreadChanged(res.thread.id)
      onThreadsUpdated()
    }

    activeError =
      res?.ok === false
        ? res.error || {
            code: 'AI_ERROR',
            provider: selectedModel,
            message: fallbackErrorText || 'Gagal memproses permintaan AI.',
            needsSettings: false
          }
        : null

    const createdPracticesList =
      Array.isArray(res?.createdPractices) && res.createdPractices.length > 0
        ? res.createdPractices
        : res?.createdPractice
          ? [res.createdPractice]
          : []
    const createdTopicsList = Array.isArray(res?.createdTopics) ? res.createdTopics : []

    if (res?.rolledBack) {
      if (res?.practiceUpdated) onPracticeCreated(null)
      if (res?.workspaceUpdated && res?.workspaceData) {
        onWorkspaceDataUpdated({
          workspaceData: res.workspaceData,
          linkedTopic: res.thread?.topicName || null,
          notifyTitle: res?.ok ? 'Perubahan dibatalkan' : 'Perubahan dikembalikan ke kondisi semula',
          notifySubtitle: 'Seluruh perubahan berkas, bidang, dan latihan pada giliran ini telah dikembalikan.'
        })
      }
      scrollToBottom()
      return
    }

    if (res?.practiceUpdated && createdPracticesList.length > 0) {
      for (const item of createdPracticesList) onPracticeCreated(item)
      refreshWorkspacePracticeItems(workspacePath)
    }

    if (res?.workspaceUpdated && res?.workspaceData) {
      const { notifyTitle, notifySubtitle } = buildWorkspaceUpdateNotification(
        res,
        createdTopicsList,
        createdPracticesList
      )
      onWorkspaceDataUpdated({
        workspaceData: res.workspaceData,
        linkedTopic: res.linkedTopic || res.thread?.topicName || null,
        notifyTitle,
        notifySubtitle
      })
    }

    scrollToBottom()
  }

  async function selectExternalAgent(agentId) {
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    await runSelectExternalAgent({
      nextId,
      targetWs: workspacePath,
      targetThreadId: activeThread?.id || null,
      opSeq: threadOpSeq,
      getThreadOpSeq: () => threadOpSeq,
      getWorkspacePath: () => workspacePath,
      getActiveThreadId: () => activeThread?.id || null,
      getSelectedExternalAgentId: () => selectedExternalAgentId,
      isBusy: () => isBusy,
      setActiveThread: (t) => (activeThread = t),
      onThreadsUpdated,
      onFetchExternalAgentModels
    })
  }

  export function getActiveThreadId() {
    return activeThread?.id || null
  }

  export function syncThreadTitle(threadId, nextTitle) {
    if (!threadId || !activeThread || activeThread.id !== threadId) return
    const clean = String(nextTitle || '').trim()
    if (!clean) return
    activeThread = { ...activeThread, customTitle: clean, title: clean }
  }

  export function clearActiveThread() {
    if (isBusy) return
    ++threadOpSeq
    isLoadingThread = false
    activeThread = null
    resetTransientTurnState()
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
    onThreadCleared()
  }

  export function cancelDraftThread() {
    if (activeThread || isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    ++threadOpSeq
    isLoadingThread = false
    resetTransientTurnState()
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
  }

  export async function startFreshIdleThread() {
    if (isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    ++threadOpSeq
    isLoadingThread = false
    activeThread = null
    resetTransientTurnState()
    composerRef?.resetDraft?.()
    isLinkedFromCreation = false
    onDraftThreadStarted()
    await tick()
    composerRef?.focusInput?.()
  }

  async function handleClearSession() {
    if (isBusy) return
    const targetWs = workspacePath
    const targetThreadId = activeThread?.id || null
    if (!targetThreadId) {
      clearActiveThread()
      return
    }
    const opSeq = ++threadOpSeq
    isLoadingThread = true
    try {
      const res = await window.api?.ai?.deleteThread({
        workspacePath: targetWs,
        threadId: targetThreadId
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      if (res?.ok === false) {
        activeError = {
          code: 'THREAD_CLEAR_ERROR',
          provider: '',
          message: 'Gagal membersihkan sesi percakapan.',
          needsSettings: false
        }
        return
      }
      activeThread = null
      resetTransientTurnState()
      composerRef?.resetDraft?.()
      isLinkedFromCreation = false
      onThreadCleared()
      onThreadsUpdated()
      onNotify({ type: 'info', message: 'Sesi chat latihan coding dibersihkan.' })
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      activeError = {
        code: 'THREAD_CLEAR_ERROR',
        provider: '',
        message: err?.message || 'Gagal membersihkan sesi percakapan.',
        needsSettings: false
      }
    } finally {
      if (opSeq === threadOpSeq && workspacePath === targetWs) {
        isLoadingThread = false
      }
    }
  }

  export function handleFieldDeleted(fieldName) {
    const clean = String(fieldName || '').trim().toLowerCase()
    if (!clean || !activeThread?.topicName) return
    if (activeThread.topicName.trim().toLowerCase() === clean) {
      if (!isBusy) clearActiveThread()
      else activeThread = { ...activeThread, topicName: null }
    }
  }

  export function handleFieldRenamed(oldFieldName, newFieldName) {
    const next = applyFieldRenameToThread(activeThread, oldFieldName, newFieldName)
    if (next) activeThread = next
  }

  function isSyllabusFieldAlreadyCreated(fieldName) {
    const key = String(fieldName || '').trim().toLowerCase()
    if (!key) return false
    if (Array.isArray(fields) && fields.some((f) => String(f?.name || '').trim().toLowerCase() === key)) {
      return true
    }
    return Boolean(
      Array.isArray(activeThread?.createdTopics) &&
        activeThread.createdTopics.some((t) => String(t || '').trim().toLowerCase() === key)
    )
  }

  async function createAndDispatchThread(promptText, _mode = 'general', mentions = []) {
    const cleanPrompt = String(promptText || '').trim()
    if (!cleanPrompt || !workspacePath) return

    const initialTitle = deriveInitialThreadTitle(cleanPrompt, composerSkills)
    resetTransientTurnState()
    isLinkedFromCreation = false
    const targetWs = workspacePath
    const opSeq = ++threadOpSeq
    isLoadingThread = true

    try {
      const created = await window.api?.ai?.createThread({
        workspacePath: targetWs,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        agentMode: selectedAgentMode,
        externalAgentId: selectedExternalAgentId || null,
        initialTitle,
        mode: 'general',
        codingContext: resolveCodingContextPayload()
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return false
      activeThread = created
      if (created?.id) onActiveThreadChanged(created.id)
      onThreadsUpdated()
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return false
      activeError = {
        code: 'THREAD_CREATE_ERROR',
        provider: '',
        message: err?.message || 'Gagal menginisialisasi sesi percakapan baru.',
        needsSettings: false
      }
      return false
    } finally {
      if (opSeq === threadOpSeq) isLoadingThread = false
    }

    if (opSeq !== threadOpSeq || workspacePath !== targetWs) return false
    composerRef?.resetDraft?.()
    await dispatchUserMessage(cleanPrompt, mentions)
    return true
  }

  export async function dispatchPrompt(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean || !workspacePath || isBusy) return
    if (activeThread?.id) await dispatchUserMessage(clean, mentions)
    else await createAndDispatchThread(clean, 'general', mentions)
  }

  export async function startNewChatThread(promptText, mentions = []) {
    await dispatchPrompt(promptText, mentions)
  }

  export async function startNewFieldThread(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    await dispatchPrompt(clean.startsWith('/') ? clean : `/learn ${clean}`, mentions)
  }

  export async function startNewPracticeThread(promptText, mentions = []) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    await dispatchPrompt(clean.startsWith('/') ? clean : `/create-soal ${clean}`, mentions)
  }

  export async function openLinkedTopicThread(topicName, fieldNodes = []) {
    const cleanName = String(topicName || '').trim()
    const targetWs = workspacePath
    if (!cleanName || !targetWs || isThinking || isConfirmingPlan || isAuthenticatingAcp) return
    const opSeq = ++threadOpSeq
    resetTransientTurnState()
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
    resetTransientTurnState()
    composerRef?.resetDraft?.()
    isLoadingThread = true
    try {
      const loaded = await window.api?.ai?.getThread({ workspacePath: targetWs, threadId: cleanId })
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
    const cleanMentions = sanitizeMentionsPayload(mentions)

    activeError = null
    clearStreamingState()
    isThinking = true

    const lastExisting = messages[messages.length - 1]
    if (!(lastExisting && lastExisting.role === 'user' && lastExisting.text === cleanText)) {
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
        externalAgentId: selectedExternalAgentId || null,
        codingContext: resolveCodingContextPayload()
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
      clearStreamingState()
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
    clearStreamingState()
    isThinking = true
    if (currentQ) {
      optimisticProbingResult = buildOptimisticQuestionResult(currentQ, answerText, answerKey, workingProcess)
    } else {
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
        externalAgentId: selectedExternalAgentId || null,
        codingContext: resolveCodingContextPayload()
      })
      if (opSeq !== threadOpSeq || workspacePath !== targetWs || activeThread?.id !== targetThreadId) {
        return
      }
      applyAiResponse(res, 'Tidak dapat memproses jawaban ke layanan AI.')
    } catch (err) {
      if (opSeq !== threadOpSeq || workspacePath !== targetWs) return
      clearStreamingState()
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat mengirim jawaban ke layanan AI.',
        needsSettings: true,
        retryPayload: { type: 'answer', toolCallId: targetToolCallId, answerText, answerKey }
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
    if (!activeThread) await createAndDispatchThread(clean, 'general', mentions)
    else await dispatchUserMessage(clean, mentions)
  }

  async function handleConfirmTopicPlan(fieldNameOverride = '') {
    if (!activeThread?.id || !workspacePath || isBusy) return
    await runConfirmTopicPlan({
      targetWs: workspacePath,
      targetThreadId: activeThread.id,
      fieldNameOverride,
      model: effectiveModelForRequest,
      thinkingLevel: effectiveThinkingForRequest,
      agentMode: selectedAgentMode,
      opSeq: threadOpSeq,
      getThreadOpSeq: () => threadOpSeq,
      getWorkspacePath: () => workspacePath,
      getActiveThreadId: () => activeThread?.id || null,
      setActiveError: (v) => (activeError = v),
      setIsConfirmingPlan: (v) => (isConfirmingPlan = v),
      setActiveThread: (t) => (activeThread = t),
      onThreadsUpdated,
      onWorkspaceDataUpdated,
      scrollToBottom
    })
  }

  async function handleRespondPermission(outcome, optionId = null) {
    if (!pendingPermission?.requestId || isRespondingPermission) return
    isRespondingPermission = true
    const reqId = pendingPermission.requestId
    pendingPermission = null
    try {
      await window.api?.acp?.respondPermission({ requestId: reqId, outcome, optionId })
    } finally {
      if (pendingPermission?.requestId === reqId) pendingPermission = null
      isRespondingPermission = false
    }
  }

  async function handleCancelTurn() {
    if (!isThinking || isCancelingTurn) return
    const threadId = activeThread?.id || null
    if (!threadId) return
    isCancelingTurn = true
    try {
      const cancelRes = await requestCancelTurn({ workspacePath, threadId, activeAcpAgentId })
      if (!cancelRes || cancelRes.ok === false) isCancelingTurn = false
    } catch {
      isCancelingTurn = false
    }
  }

  async function executeRetryPayload(payload) {
    if (payload.type === 'answer') {
      await submitQuestionResponse(payload.answerText, payload.answerKey, payload.toolCallId)
    } else if (payload.type === 'message' && payload.text) {
      await dispatchUserMessage(payload.text, payload.mentions || [])
    }
  }

  async function handleAuthenticateAcpFromChat(agentId, methodId = 'oauth-personal') {
    const targetAgentId = agentId || activeAcpAgentId
    if (!targetAgentId || isAuthenticatingAcp) return
    await runAcpAuthentication({
      targetAgentId,
      methodId,
      workspacePath,
      savedRetryPayload: activeError?.retryPayload || null,
      getActiveError: () => activeError,
      setActiveError: (v) => (activeError = v),
      setIsAuthenticating: (v) => (isAuthenticatingAcp = v),
      setAuthProgress: (v) => (acpAuthProgress = v),
      onRefreshModels,
      onFetchExternalAgentModels,
      onRetryPayload: executeRetryPayload
    })
  }

  async function handleCancelAcpAuth(agentId) {
    const targetAgentId = agentId || acpAuthProgress?.agentId || activeError?.agentId || activeAcpAgentId
    if (!targetAgentId) return
    try {
      await window.api?.acp?.cancelAuth(targetAgentId)
    } catch {
      // Ignore if auth flow has already ended.
    }
  }

  async function handleRetry() {
    const payload = activeError?.retryPayload
    if (!payload || isBusy) return
    activeError = null
    await executeRetryPayload(payload)
  }

  let lastAppliedInitialThreadId = null
  $effect(() => {
    const tid = initialThreadId
    if (tid && tid !== lastAppliedInitialThreadId && workspacePath && !isBusy) {
      lastAppliedInitialThreadId = tid
      if (activeThread?.id !== tid) openThreadById(tid)
    } else if (!tid) {
      lastAppliedInitialThreadId = null
    }
  })

  onMount(() =>
    subscribeChatIpcEvents({
      getActiveThreadId: () => activeThread?.id || null,
      getScrollContainer: () => chatScrollContainer,
      getExpectedAuthAgentId: () => acpAuthProgress?.agentId || activeError?.agentId || activeAcpAgentId,
      onStreamFlush: (payload) => {
        inFlightSteps = Array.isArray(payload.steps) ? payload.steps : []
        if (typeof payload.streamingThinking === 'string') streamingThinking = payload.streamingThinking
        if (typeof payload.streamingText === 'string') streamingText = payload.streamingText
        if (payload.usage && typeof payload.usage === 'object') streamingUsage = payload.usage
      },
      onPermissionRequest: (payload) => {
        pendingPermission = payload
      },
      onAuthProgress: (payload) => {
        acpAuthProgress = payload
      },
      scrollToBottom
    })
  )
</script>

<div
  class="w-full h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden relative select-text min-w-0"
>
  <ChatHeaderBar
    {activeExternalAgent}
    {headerTitle}
    proposedFieldName={activeThread?.proposedPlan?.fieldName || ''}
    {linkedTopicName}
    {isBusy}
    {isConfirmingPlan}
    {isTabMode}
    {isExpanded}
    showClearSession={Boolean(codingContext)}
    canClearSession={Boolean(activeThread?.id) || !isEmptyChat}
    onConfirmPlan={handleConfirmTopicPlan}
    onNewThread={startFreshIdleThread}
    onClearSession={handleClearSession}
    {onToggleExpand}
    {onClose}
  />

  <div class="relative flex-1 min-h-0 flex flex-col overflow-hidden">
    <div
      bind:this={chatScrollContainer}
      onscroll={handleChatFeedScroll}
      class="{isEmptyChat ? 'hidden' : 'flex-1 min-h-0 overflow-y-auto'} {isSidebarMode ? 'px-4 pt-4' : 'px-8 pt-6'}"
    >
      <div
        class="{isSidebarMode ? 'w-full gap-4' : 'w-full max-w-[1040px] mx-auto gap-5'} min-h-full flex flex-col"
        style={!isEmptyChat ? `padding-bottom: ${Math.max(24, maxBottomSpacerHeight + 24)}px;` : ''}
      >
        <ChatMessageFeed
          {workspacePath}
          {isSidebarMode}
          {isLoadingThread}
          {messages}
          {optimisticProbingResult}
          {optimisticUserMsg}
          {isThinking}
          {isBusy}
          {isConfirmingPlan}
          {inFlightSteps}
          {streamingThinking}
          {streamingText}
          {acpAuthProgress}
          {expandedThinkingMap}
          {allMentionCandidates}
          {composerSkills}
          isSyllabusFieldCreated={isSyllabusFieldAlreadyCreated}
          onToggleThinking={toggleThinkingMessage}
          {onOpenRoadmap}
          onConfirmTopicPlan={handleConfirmTopicPlan}
          {onOpenPracticeFile}
          {onOpenNoteFile}
          {onNotify}
        />
      </div>
    </div>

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
        <ChatStatusBanners
          {activeError}
          canOAuth={canUseOAuthPersonalForError(activeError, activeAcpAgentId)}
          {isAuthenticatingAcp}
          {acpAuthProgress}
          {isBusy}
          {pendingPermission}
          {isRespondingPermission}
          onDismissError={() => (activeError = null)}
          onCancelAuth={handleCancelAcpAuth}
          onAuthenticate={handleAuthenticateAcpFromChat}
          {onOpenAiSettings}
          onRetry={handleRetry}
          onRespondPermission={handleRespondPermission}
        />

        {#if pendingQuestion}
          <ChatPendingQuestionCard
            {pendingQuestion}
            isMinimized={isPendingQuestionMinimized}
            {isSidebarMode}
            {isBusy}
            bind:customAnswerInput
            bind:probingWorkingProcessInput
            onExpand={() => {
              isPendingQuestionMinimized = false
              pendingQuestionManualState = 'expanded'
            }}
            onMinimize={() => {
              isPendingQuestionMinimized = true
              pendingQuestionManualState = 'minimized'
            }}
            onSelectOption={handleSelectOption}
            onSelectIDontKnow={handleSelectIDontKnow}
            onSubmitCustomAnswer={handleCustomAnswerSubmit}
          />
        {/if}

        <AiChatComposer
          bind:this={composerRef}
          {workspacePath}
          {fields}
          {allNotes}
          {roadmaps}
          {fileTree}
          practiceItems={workspacePracticeItems}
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
          placeholder={codingContext
            ? 'Tanya pengajar tentang maksud soal, petunjuk algoritma, atau diskusi kode...'
            : linkedTopicName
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

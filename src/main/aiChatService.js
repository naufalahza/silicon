import { listWorkspaceSkills } from './settingsService.js'
import { runAcpPromptTurn, cancelActiveAcpTurn, AcpError } from './acpService.js'
import { createTurnRollbackJournal } from './utils/turnRollbackJournal.js'
import { getFieldDraftKey } from './ai/roadmapPlanUtils.js'
import { AI_TOOLS } from './ai/toolCatalog.js'
import {
  generateId,
  readThread,
  writeThread,
  isDefaultEmptyThreadTitle,
  listWorkspaceThreads,
  deleteWorkspaceThread,
  renameWorkspaceThread,
  linkThreadToTopic,
  findThreadIdForTopic,
  snapshotThreadMutableState
} from './ai/threadStorage.js'
import {
  simplifySearchQuery,
  parseBingHtmlResults,
  parseDuckDuckGoHtmlResults,
  executeWebSearch
} from './ai/webSearchTool.js'
import {
  normalizeQuestionPayload,
  evaluateProbingAnswer,
  executeInteractiveToolCall
} from './ai/toolExecutor.js'
import {
  sanitizeCodingContext,
  formatCodingReviewMarkdown,
  getNextCodingSubmissionNumber,
  buildCodingSubmissionMention
} from './ai/codingTutorHelpers.js'
import {
  resolveModelContextLimit,
  estimateHistoryTokens,
  updateThreadContextUsage,
  resolveChatMentionsContext
} from './ai/mentionContext.js'
import {
  buildProbingRandomizationDirective,
  resolveEffectiveTemperature,
  parseSlashCommand,
  extractInlineSkillsFromText,
  detectFieldCreationTrigger,
  optimizeLlmHistoryForRequest
} from './ai/chatHistoryUtils.js'
import {
  AiServiceError,
  registerChatTurnToken,
  releaseChatTurnToken,
  cancelActiveChatTurn,
  resolveActiveSkillsList,
  buildSystemPrompt,
  buildAcpSystemPrompt,
  resolveActiveAcpAgent,
  detectAvailableModels,
  rollbackCancelledTurn,
  rollbackFailedTurn,
  runStructuredAiCompletion
} from './ai/aiTurnRunner.js'
import {
  createTopicCreationThread,
  setThreadAgent,
  getOrCreateTopicThread,
  buildAutoTitleForPrompt,
  appendPendingQuestionAnswerToThread,
  buildAcpAnswerPrompt
} from './ai/threadLifecycle.js'

export {
  AiServiceError,
  cancelActiveChatTurn,
  buildSystemPrompt,
  detectAvailableModels,
  runStructuredAiCompletion,
  createTopicCreationThread,
  setThreadAgent,
  getOrCreateTopicThread,
  readThread,
  writeThread,
  listWorkspaceThreads,
  deleteWorkspaceThread,
  renameWorkspaceThread,
  linkThreadToTopic,
  findThreadIdForTopic,
  simplifySearchQuery,
  parseBingHtmlResults,
  parseDuckDuckGoHtmlResults,
  executeWebSearch,
  normalizeQuestionPayload,
  evaluateProbingAnswer,
  resolveModelContextLimit,
  estimateHistoryTokens,
  updateThreadContextUsage,
  resolveChatMentionsContext,
  buildProbingRandomizationDirective,
  resolveEffectiveTemperature,
  parseSlashCommand,
  extractInlineSkillsFromText,
  detectFieldCreationTrigger,
  optimizeLlmHistoryForRequest
}

export function getActiveToolsForThread(thread = null, activeSkillMetaOrList = null) {
  const skillList = Array.isArray(activeSkillMetaOrList)
    ? activeSkillMetaOrList
    : activeSkillMetaOrList
      ? [activeSkillMetaOrList]
      : []
  const skillIds = new Set([
    ...skillList.map((s) => String(s?.id || s || '').trim().toLowerCase()),
    ...(Array.isArray(thread?.activeSkills)
      ? thread.activeSkills.map((id) => String(id || '').trim().toLowerCase())
      : []),
    ...(thread?.activeSkill ? [String(thread.activeSkill).trim().toLowerCase()] : [])
  ])
  const hasLearn = skillIds.has('learn') || skillIds.has('create-field')
  const hasCreateSoal = skillIds.has('create-soal')
  const hasDraft =
    Boolean(thread?.proposedPlan) ||
    (thread?.roadmapDrafts && Object.keys(thread.roadmapDrafts).length > 0)

  if ((hasLearn || hasDraft) && !hasCreateSoal) {
    return AI_TOOLS.filter((t) => t.name !== 'create_practice_soal')
  }
  if (hasCreateSoal && !hasLearn && !hasDraft) {
    return AI_TOOLS.filter((t) => t.name !== 'propose_topic_plan' && t.name !== 'create_topic_field')
  }
  return [...AI_TOOLS]
}

function createNoAcpAgentError() {
  return new AiServiceError(
    'Belum ada agen AI ACP yang terpasang atau aktif. Pasang dan aktifkan agen ACP di Setelan AI terlebih dahulu.',
    {
      code: 'ACP_AGENT_REQUIRED',
      provider: '',
      needsSettings: true
    }
  )
}

async function executeExternalAcpTurn({
  acpAgent,
  workspacePath,
  thread,
  promptText,
  model,
  thinkingLevel,
  workspaceCallbacks,
  abortSignal = null,
  turnJournal = null,
  threadSnapshot = null,
  keepUiCountOnCancel = null,
  pushCancelMessage = true,
  onProgress = () => {},
  onPermissionRequest = () => {},
  onAuthProgress = () => {}
}) {
  if (model && !String(model).toLowerCase().startsWith('acp:')) {
    thread.model = String(model).trim()
  }
  thread.model =
    String(thread.model || '').trim() ||
    acpAgent?.preferredModel ||
    acpAgent?.modelsCatalog?.currentModelId ||
    ''
  thread.thinkingLevel =
    thinkingLevel || thread.thinkingLevel || acpAgent?.preferredThinkingLevel || 'Medium'

  const beforeSnapshot = workspaceCallbacks?.reloadWorkspaceData
    ? await workspaceCallbacks.reloadWorkspaceData(workspacePath)
    : null
  const beforeFieldNames = new Set((beforeSnapshot?.fields || []).map((f) => f.name))

  const activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
  const acpSystemPrompt = await buildAcpSystemPrompt(workspacePath, thread)
  const promptPrefixes = []
  if (thread.pendingAcpPlanConfirmed) {
    promptPrefixes.push(
      `[Catatan Sistem: Pelajar telah mengonfirmasi dan membuat bidang "${thread.pendingAcpPlanConfirmed}" di workspace.]`
    )
  }
  if (thread.acpAgentId === acpAgent.id && thread.acpSessionId && activeSkillsList.length > 0) {
    promptPrefixes.push(
      `[Skill Aktif di Giliran Ini: ${activeSkillsList.map((s) => `/${s.id}`).join(', ')} — Semua alat (propose_topic_plan dengan append=true, create_topic_field, create_practice_soal, ask_user_question, dll.) tersedia bersamaan di sesi ini.]`
    )
  }
  const effectivePrompt =
    promptPrefixes.length > 0 ? `${promptPrefixes.join('\n')}\n\n${promptText}` : promptText

  const turnState = {
    isExternalAcp: true,
    abortSignal: abortSignal || null,
    turnJournal: turnJournal || null,
    refreshSystemPrompt: false,
    workspaceUpdated: false,
    latestWorkspaceData: null,
    createdTopicName: null,
    createdTopicNames: [],
    createdPractice: null,
    createdPractices: [],
    turnSyllabus: null,
    turnSyllabuses: [],
    pendingQuestion: null,
    questionStepId: null,
    askCount: 0,
    planNudgeCount: 0,
    dagNudgeCount: 0,
    groupNudgeCount: 0
  }

  const acpRes = await runAcpPromptTurn({
    agentEntry: acpAgent,
    workspacePath,
    threadId: thread.id,
    existingSessionId: thread.acpAgentId === acpAgent.id ? thread.acpSessionId || null : null,
    promptText: effectivePrompt,
    systemPreamble: acpSystemPrompt,
    model: thread.model,
    thinkingLevel: thread.thinkingLevel,
    agentMode: thread.agentMode || 'default',
    mcpTools: [...AI_TOOLS],
    allowNoteCreation: (thread.agentMode || 'default') !== 'plan',
    abortSignal,
    onBeforeWorkspaceWrite: turnJournal ? (absPath) => turnJournal.recordBeforeWrite(absPath) : null,
    trackWorkspaceWrite: turnJournal ? (task) => turnJournal.trackWrite(task) : null,
    onMcpToolCall: async (toolName, toolArgs, { pushStep, updateStep }) => {
      return await executeInteractiveToolCall({
        toolName,
        toolCallId: generateId('call'),
        args: toolArgs || {},
        workspacePath,
        thread,
        workspaceCallbacks,
        turnState,
        pushStep,
        updateStep
      })
    },
    onProgress,
    onPermissionRequest,
    onAuthProgress
  })

  thread.acpAgentId = acpAgent.id
  thread.acpSessionId = acpRes.sessionId || thread.acpSessionId || null
  thread.pendingAcpPlanConfirmed = null

  if (abortSignal?.aborted || acpRes?.stopReason === 'cancelled') {
    return await rollbackCancelledTurn({
      workspacePath,
      thread,
      threadSnapshot,
      turnJournal,
      workspaceCallbacks,
      keepUiCount: keepUiCountOnCancel,
      pushCancelMessage
    })
  }

  if (acpRes?.stopReason === 'error') {
    throw new AcpError(`Agen "${acpAgent.name}" gagal menyelesaikan giliran.`, {
      code: 'ACP_TURN_ERROR',
      agentId: acpAgent.id,
      agentName: acpAgent.name,
      needsSettings: false
    })
  }

  if (acpRes.workspaceModified && workspaceCallbacks?.reloadWorkspaceData) {
    const afterSnapshot = await workspaceCallbacks.reloadWorkspaceData(workspacePath)
    const afterFieldNames = (afterSnapshot?.fields || []).map((f) => f.name)
    const addedFields = afterFieldNames.filter((name) => !beforeFieldNames.has(name))
    const nodeCountChanged =
      (afterSnapshot?.nodes?.length || 0) !== (beforeSnapshot?.nodes?.length || 0)

    if (addedFields.length > 0 || nodeCountChanged || !turnState.latestWorkspaceData) {
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = afterSnapshot
    }
    if (addedFields.length > 0) {
      for (const addedField of addedFields) {
        if (!turnState.createdTopicNames.includes(addedField)) {
          turnState.createdTopicNames.push(addedField)
        }
      }
      thread.createdTopics = Array.from(
        new Set([...(Array.isArray(thread.createdTopics) ? thread.createdTopics : []), ...addedFields])
      )
      if (!turnState.createdTopicName) turnState.createdTopicName = addedFields[0]
      if (!thread.topicName) {
        thread.topicName = addedFields[0]
        if (!thread.customTitle) thread.title = addedFields[0]
      }
      thread.mode = 'general'
    }
  }

  const assistantText =
    acpRes.text ||
    (turnState.turnSyllabus
      ? 'Berikut rancangan rencana pembelajaran yang telah disusun:'
      : turnState.pendingQuestion
        ? ''
        : acpRes.stopReason === 'cancelled'
          ? 'Respons AI dihentikan oleh pengguna.'
          : acpRes.stopReason
            ? 'Sesi selesai.'
            : '')

  const uiSteps = (acpRes.steps || []).filter(
    (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
  )

  if (
    assistantText ||
    uiSteps.length > 0 ||
    acpRes.thinking ||
    turnState.turnSyllabus ||
    turnState.createdTopicName ||
    turnState.createdPractice
  ) {
    thread.llmHistory.push({ role: 'assistant', content: assistantText })
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'assistant',
      steps: uiSteps,
      text: assistantText,
      ...(acpRes.thinking ? { thinking: acpRes.thinking } : {}),
      ...(turnState.turnSyllabus ? { syllabus: turnState.turnSyllabus } : {}),
      ...(turnState.turnSyllabuses.length > 0 ? { syllabuses: turnState.turnSyllabuses } : {}),
      ...(turnState.createdTopicName ? { createdTopicName: turnState.createdTopicName } : {}),
      ...(turnState.createdTopicNames.length > 0 ? { createdTopicNames: turnState.createdTopicNames } : {}),
      ...(turnState.createdPractice ? { createdPractice: turnState.createdPractice } : {}),
      ...(turnState.createdPractices.length > 0 ? { createdPractices: turnState.createdPractices } : {})
    })
  }

  updateThreadContextUsage(thread, {
    systemPrompt: acpSystemPrompt,
    lastUsage: acpRes?.usage || null,
    maxTokensOverride: acpRes?.usage?.maxTokens || null
  })
  await writeThread(workspacePath, thread)
  return {
    ok: true,
    thread,
    workspaceUpdated: turnState.workspaceUpdated,
    workspaceData: turnState.latestWorkspaceData,
    linkedTopic: turnState.createdTopicName || thread.topicName || null,
    createdTopics: turnState.createdTopicNames,
    practiceUpdated: turnState.createdPractices.length > 0,
    createdPractice: turnState.createdPractice || null,
    createdPractices: turnState.createdPractices
  }
}

export async function sendChatMessage({
  workspacePath,
  threadId = null,
  topicName = null,
  messageText,
  mentions = [],
  model,
  thinkingLevel,
  agentMode = 'default',
  externalAgentId,
  codingContext = null,
  workspaceCallbacks,
  onProgress,
  onPermissionRequest,
  onAuthProgress
}) {
  const cleanText = String(messageText || '').trim()
  if (!workspacePath || !cleanText) {
    throw new Error('Workspace dan pesan wajib diisi.')
  }

  let enabledWorkspaceSkills = []
  try {
    const workspaceSkills = await listWorkspaceSkills(workspacePath)
    enabledWorkspaceSkills = (Array.isArray(workspaceSkills) ? workspaceSkills : []).filter(
      (s) => s && s.enabled !== false
    )
  } catch {
    enabledWorkspaceSkills = []
  }

  const slashCmd = parseSlashCommand(cleanText)
  const inlineMatchedSkills = extractInlineSkillsFromText(cleanText, enabledWorkspaceSkills)
  const inlineSkillIds = inlineMatchedSkills.map((s) => s.id)
  const matchedPrimarySkill =
    (slashCmd.command ? enabledWorkspaceSkills.find((s) => s.id === slashCmd.command) : null) ||
    inlineMatchedSkills[0] ||
    null

  const cleanTextWithoutSkills = cleanText
    .replace(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const fieldTrigger = detectFieldCreationTrigger(cleanText, enabledWorkspaceSkills)
  const combinedSkillIds = Array.from(
    new Set([
      ...inlineSkillIds.map((id) => (id === 'create-field' ? 'learn' : id)),
      ...(fieldTrigger.triggered ? ['learn'] : [])
    ])
  )

  const getAutoTitle = () =>
    buildAutoTitleForPrompt({
      combinedSkillIds,
      cleanText,
      cleanTextWithoutSkills,
      fieldTrigger,
      matchedPrimarySkill
    })

  let thread = threadId ? await readThread(workspacePath, threadId) : null
  if (!thread) {
    if (topicName) {
      const loaded = await getOrCreateTopicThread(workspacePath, topicName, {
        model,
        thinkingLevel,
        externalAgentId: externalAgentId || null
      })
      thread = loaded.thread
    } else {
      thread = await createTopicCreationThread(workspacePath, {
        model,
        thinkingLevel,
        initialTitle: getAutoTitle(),
        externalAgentId: externalAgentId || null,
        activeSkill: combinedSkillIds[0] || null,
        activeSkills: combinedSkillIds,
        codingContext
      })
    }
  }

  if (codingContext) {
    thread.codingContext = sanitizeCodingContext(codingContext)
  }

  const normalizedAgentMode = ['default', 'accept-edit', 'auto', 'plan'].includes(
    String(agentMode || '').toLowerCase()
  )
    ? String(agentMode).toLowerCase()
    : 'default'
  thread.agentMode = normalizedAgentMode

  if (!thread.pendingQuestion) {
    const hasNoMessagesYet = !Array.isArray(thread.uiMessages) || thread.uiMessages.length === 0
    const canAutoRename =
      !thread.customTitle &&
      !thread.topicName &&
      (hasNoMessagesYet || isDefaultEmptyThreadTitle(thread.title))

    thread.mode = 'general'
    const hasActiveRoadmapDraft =
      Boolean(thread.proposedPlan) ||
      (thread.roadmapDrafts && Object.keys(thread.roadmapDrafts).length > 0)

    if (combinedSkillIds.length > 0) {
      const nextSkills = [...combinedSkillIds]
      if (hasActiveRoadmapDraft && !nextSkills.includes('learn')) nextSkills.push('learn')
      thread.activeSkills = nextSkills
      thread.activeSkill = nextSkills[0] || null
    } else {
      thread.activeSkills = hasActiveRoadmapDraft ? ['learn'] : []
      thread.activeSkill = thread.activeSkills[0] || null
    }

    if (canAutoRename) {
      const nextAutoTitle = getAutoTitle()
      if (nextAutoTitle) thread.title = nextAutoTitle
    }
  }

  if (thread.pendingQuestion) {
    return await answerPendingQuestion({
      workspacePath,
      threadId: thread.id,
      toolCallId: thread.pendingQuestion.toolCallId,
      answerText: cleanText,
      answerKey: 'custom',
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks,
      onProgress,
      onPermissionRequest,
      onAuthProgress
    })
  }

  const { cleanMentions, contextBlock, hasPracticeMention, practiceCategories } =
    await resolveChatMentionsContext(workspacePath, mentions, {
      existingHistory: thread.llmHistory
    })
  if (hasPracticeMention) {
    thread.hasPracticeReference = true
    const mergedCategories = new Set([
      ...(Array.isArray(thread.practiceReferenceCategories) ? thread.practiceReferenceCategories : []),
      ...(Array.isArray(practiceCategories) ? practiceCategories : [])
    ])
    thread.practiceReferenceCategories = [...mergedCategories]
  }
  const llmUserContent = contextBlock ? `${cleanText}${contextBlock}` : cleanText

  const prevUiLen = thread.uiMessages.length
  const prevLlmLen = thread.llmHistory.length
  const threadSnapshot = snapshotThreadMutableState(thread)

  const lastUi = thread.uiMessages[thread.uiMessages.length - 1]
  const lastLlm = thread.llmHistory[thread.llmHistory.length - 1]
  const isRetrySameUserMsg =
    lastUi &&
    lastUi.role === 'user' &&
    lastUi.text === cleanText &&
    !(lastLlm && lastLlm.role === 'user' && (lastLlm.content === cleanText || lastLlm.content === llmUserContent))
  const targetUiLen = isRetrySameUserMsg ? prevUiLen : prevUiLen + 1

  if (!isRetrySameUserMsg) {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'user',
      text: cleanText,
      ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
    })
  }
  thread.llmHistory.push({ role: 'user', content: llmUserContent })
  await writeThread(workspacePath, thread)

  const acpAgent = await resolveActiveAcpAgent({ externalAgentId, model, thread })
  if (!acpAgent) {
    const noAgentErr = createNoAcpAgentError()
    thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
    if (thread.uiMessages.length > targetUiLen) {
      thread.uiMessages = thread.uiMessages.slice(0, targetUiLen)
    }
    await writeThread(workspacePath, thread)
    return {
      ok: false,
      thread,
      error: {
        code: noAgentErr.code,
        provider: '',
        message: noAgentErr.message,
        isRateLimit: false,
        needsSettings: true,
        retryPayload: {
          type: 'message',
          text: cleanText,
          ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
        }
      }
    }
  }

  const turnToken = registerChatTurnToken(thread.id)
  const turnJournal = createTurnRollbackJournal(workspacePath)
  const onAbortAcp = () => {
    cancelActiveAcpTurn(acpAgent.id, workspacePath, thread.id).catch(() => {})
  }
  turnToken.controller.signal.addEventListener('abort', onAbortAcp, { once: true })
  try {
    return await executeExternalAcpTurn({
      acpAgent,
      workspacePath,
      thread,
      promptText: llmUserContent,
      model,
      thinkingLevel,
      workspaceCallbacks,
      abortSignal: turnToken.controller.signal,
      turnJournal,
      threadSnapshot,
      keepUiCountOnCancel: targetUiLen,
      pushCancelMessage: true,
      onProgress,
      onPermissionRequest,
      onAuthProgress
    })
  } catch (err) {
    const isAcpErr = err instanceof AcpError
    if (turnToken.controller.signal.aborted) {
      return await rollbackCancelledTurn({
        workspacePath,
        thread,
        threadSnapshot,
        turnJournal,
        workspaceCallbacks,
        keepUiCount: targetUiLen,
        pushCancelMessage: true
      })
    }
    const rb = await rollbackFailedTurn({
      workspacePath,
      thread,
      threadSnapshot,
      turnJournal,
      workspaceCallbacks,
      keepUiCount: targetUiLen
    })

    return {
      ok: false,
      thread,
      rolledBack: rb.didRollbackFiles,
      ...(rb.didRollbackFiles
        ? {
            workspaceUpdated: Boolean(rb.reloadedWorkspaceData),
            workspaceData: rb.reloadedWorkspaceData,
            practiceUpdated: true,
            createdTopics: [],
            createdPractices: []
          }
        : {}),
      error: {
        code: isAcpErr ? err.code : 'ACP_ERROR',
        agentId: isAcpErr ? err.agentId || acpAgent.id : acpAgent.id,
        provider: isAcpErr ? err.agentName || acpAgent.name : acpAgent.name,
        authMethods: isAcpErr && Array.isArray(err.authMethods) ? err.authMethods : [],
        message: err?.message || `Gagal menjalankan agen eksternal ${acpAgent.name}.`,
        isRateLimit: false,
        needsSettings: isAcpErr ? err.needsSettings : true,
        retryPayload: {
          type: 'message',
          text: cleanText,
          ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
        }
      }
    }
  } finally {
    turnToken.controller.signal.removeEventListener('abort', onAbortAcp)
    releaseChatTurnToken(turnToken)
  }
}

export async function answerPendingQuestion({
  workspacePath,
  threadId,
  toolCallId,
  answerText,
  answerKey = 'custom',
  workingProcess = '',
  agentMode = 'default',
  model,
  thinkingLevel,
  externalAgentId,
  workspaceCallbacks,
  onProgress,
  onPermissionRequest,
  onAuthProgress
}) {
  const cleanAnswer = String(answerText || '').trim()
  const cleanWorkingProcess = String(workingProcess || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, 2000)
  if (!workspacePath || !threadId || !cleanAnswer) {
    throw new Error('Jawaban pertanyaan tidak valid.')
  }

  const thread = await readThread(workspacePath, threadId)
  if (!thread) {
    throw new Error('Thread percakapan tidak ditemukan.')
  }
  const normalizedAgentMode = ['default', 'accept-edit', 'auto', 'plan'].includes(
    String(agentMode || '').toLowerCase()
  )
    ? String(agentMode).toLowerCase()
    : thread.agentMode || 'default'
  thread.agentMode = normalizedAgentMode

  const pendingQ = thread.pendingQuestion
  const resolvedToolCallId = toolCallId || pendingQ?.toolCallId
  const prevUiLen = thread.uiMessages.length
  const prevLlmLen = thread.llmHistory.length
  const threadSnapshot = snapshotThreadMutableState(thread)

  const probingEval =
    pendingQ?.kind === 'probing' ? evaluateProbingAnswer(pendingQ, answerKey, cleanAnswer) : null

  appendPendingQuestionAnswerToThread({
    thread,
    pendingQ,
    resolvedToolCallId,
    probingEval,
    answerKey,
    cleanAnswer,
    cleanWorkingProcess
  })
  thread.pendingQuestion = null
  await writeThread(workspacePath, thread)

  const acpAgent = await resolveActiveAcpAgent({ externalAgentId, model, thread })
  if (!acpAgent) {
    const noAgentErr = createNoAcpAgentError()
    thread.pendingQuestion = pendingQ || null
    thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
    thread.uiMessages = thread.uiMessages.slice(0, prevUiLen)
    await writeThread(workspacePath, thread)
    return {
      ok: false,
      thread,
      error: {
        code: noAgentErr.code,
        provider: '',
        message: noAgentErr.message,
        isRateLimit: false,
        needsSettings: true,
        retryPayload: {
          type: 'answer',
          toolCallId: resolvedToolCallId,
          answerText: cleanAnswer,
          answerKey
        }
      }
    }
  }

  const turnToken = registerChatTurnToken(thread.id)
  const turnJournal = createTurnRollbackJournal(workspacePath)
  const acpAnswerPrompt = buildAcpAnswerPrompt({
    pendingQ,
    probingEval,
    cleanAnswer,
    cleanWorkingProcess
  })

  const onAbortAcp = () => {
    cancelActiveAcpTurn(acpAgent.id, workspacePath, thread.id).catch(() => {})
  }
  turnToken.controller.signal.addEventListener('abort', onAbortAcp, { once: true })
  try {
    return await executeExternalAcpTurn({
      acpAgent,
      workspacePath,
      thread,
      promptText: acpAnswerPrompt,
      model,
      thinkingLevel,
      workspaceCallbacks,
      abortSignal: turnToken.controller.signal,
      turnJournal,
      threadSnapshot,
      keepUiCountOnCancel: prevUiLen,
      pushCancelMessage: false,
      onProgress,
      onPermissionRequest,
      onAuthProgress
    })
  } catch (err) {
    const isAcpErr = err instanceof AcpError
    if (turnToken.controller.signal.aborted) {
      return await rollbackCancelledTurn({
        workspacePath,
        thread,
        threadSnapshot,
        turnJournal,
        workspaceCallbacks,
        keepUiCount: prevUiLen,
        pushCancelMessage: false
      })
    }
    const rb = await rollbackFailedTurn({
      workspacePath,
      thread,
      threadSnapshot,
      turnJournal,
      workspaceCallbacks,
      keepUiCount: prevUiLen
    })

    return {
      ok: false,
      thread,
      rolledBack: rb.didRollbackFiles,
      ...(rb.didRollbackFiles
        ? {
            workspaceUpdated: Boolean(rb.reloadedWorkspaceData),
            workspaceData: rb.reloadedWorkspaceData,
            practiceUpdated: true,
            createdTopics: [],
            createdPractices: []
          }
        : {}),
      error: {
        code: isAcpErr ? err.code : 'ACP_ERROR',
        agentId: isAcpErr ? err.agentId || acpAgent.id : acpAgent.id,
        provider: isAcpErr ? err.agentName || acpAgent.name : acpAgent.name,
        authMethods: isAcpErr && Array.isArray(err.authMethods) ? err.authMethods : [],
        message: err?.message || `Gagal memproses jawaban melalui ${acpAgent.name}.`,
        isRateLimit: false,
        needsSettings: isAcpErr ? err.needsSettings : true,
        retryPayload: {
          type: 'answer',
          toolCallId: resolvedToolCallId,
          answerText: cleanAnswer,
          answerKey
        }
      }
    }
  } finally {
    turnToken.controller.signal.removeEventListener('abort', onAbortAcp)
    releaseChatTurnToken(turnToken)
  }
}

export async function confirmAndLinkTopicFromThread({
  workspacePath,
  threadId,
  fieldNameOverride = '',
  model,
  thinkingLevel,
  agentMode,
  workspaceCallbacks
}) {
  if (!workspacePath || !threadId) {
    throw new Error('Parameter konfirmasi topik tidak valid.')
  }

  const thread = await readThread(workspacePath, threadId)
  if (!thread) {
    throw new Error('Thread percakapan tidak ditemukan.')
  }
  const normalizedAgentMode = ['default', 'accept-edit', 'auto', 'plan'].includes(
    String(agentMode || '').toLowerCase()
  )
    ? String(agentMode).toLowerCase()
    : thread.agentMode || 'default'
  thread.agentMode = normalizedAgentMode

  const overrideKey = fieldNameOverride ? getFieldDraftKey(fieldNameOverride) : ''
  const plan =
    (overrideKey && thread.proposedPlans?.[overrideKey]) ||
    (overrideKey && thread.roadmapDrafts?.[overrideKey]) ||
    thread.proposedPlan ||
    null
  const targetName = String(fieldNameOverride || plan?.fieldName || thread.title || '').trim()
  if (!targetName) {
    throw new Error('Nama bidang belum ditentukan.')
  }

  const createdRes = await workspaceCallbacks.createFieldWithNotes({
    workspacePath,
    fieldName: targetName,
    model:
      (typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()) ||
      thread.model ||
      '',
    thinkingLevel: thinkingLevel || thread.thinkingLevel || 'Medium',
    notes: [],
    roadmapPlan: plan || null,
    requireMinimumNodes: 0,
    mergeExisting: true
  })

  const targetKey = getFieldDraftKey(createdRes.createdField)
  thread.topicName = createdRes.createdField
  if (!thread.customTitle && isDefaultEmptyThreadTitle(thread.title)) {
    thread.title = createdRes.createdField
  }
  thread.mode = 'general'
  thread.createdTopics = Array.from(
    new Set([
      ...(Array.isArray(thread.createdTopics) ? thread.createdTopics : []),
      createdRes.createdField
    ])
  )
  if (thread.proposedPlans && targetKey) delete thread.proposedPlans[targetKey]
  if (thread.roadmapDrafts && targetKey) delete thread.roadmapDrafts[targetKey]
  if (overrideKey && thread.proposedPlans) delete thread.proposedPlans[overrideKey]
  if (overrideKey && thread.roadmapDrafts) delete thread.roadmapDrafts[overrideKey]
  if (thread.proposedPlan && getFieldDraftKey(thread.proposedPlan.fieldName) === targetKey) {
    thread.proposedPlan = null
  }
  const pendingToolCallId = thread.pendingQuestion?.toolCallId || null
  thread.pendingQuestion = null
  if (thread.acpAgentId) {
    thread.pendingAcpPlanConfirmed = createdRes.createdField
  }

  thread.uiMessages.push({
    id: generateId('msg'),
    role: 'assistant',
    steps: [
      {
        label: `Bidang "${createdRes.createdField}" dan roadmap pembelajaran dibuat`,
        status: 'done'
      }
    ],
    text: `Bidang **${createdRes.createdField}** beserta roadmap pembelajarannya telah dibuat (tanpa membuat folder maupun file catatan otomatis agar kamu dapat merangkum pemahamanmu sendiri). Kamu dapat membuka Roadmap untuk melihat subtopik dan mulai membuat catatan, atau melanjutkan diskusi di sini.`,
    createdTopicName: createdRes.createdField,
    createdTopicNames: [createdRes.createdField]
  })

  const lastHistoryMsg = thread.llmHistory[thread.llmHistory.length - 1]
  if (
    pendingToolCallId &&
    lastHistoryMsg?.role === 'assistant' &&
    Array.isArray(lastHistoryMsg.toolCalls) &&
    lastHistoryMsg.toolCalls.some((tc) => tc?.id === pendingToolCallId)
  ) {
    thread.llmHistory.push({
      role: 'tool',
      toolCallId: pendingToolCallId,
      name: 'ask_user_question',
      result: {
        status: 'confirmed',
        confirmed_field: createdRes.createdField,
        note: 'Pelajar langsung mengonfirmasi pembuatan bidang dan roadmap.'
      }
    })
  }
  thread.llmHistory.push({
    role: 'user',
    content: `[Sistem] Pelajar telah mengonfirmasi dan membuat bidang "${createdRes.createdField}" beserta roadmap pembelajarannya di workspace (tanpa catatan otomatis). Thread ini kini terhubung langsung dengan halaman topik "${createdRes.createdField}".`
  })
  thread.llmHistory.push({
    role: 'assistant',
    content: `Bidang ${createdRes.createdField} sudah berhasil dibuat dan ditautkan dengan percakapan ini. Silakan tanyakan materi atau bantuan belajar kapan saja.`
  })

  await writeThread(workspacePath, thread)

  return {
    ok: true,
    thread,
    createdField: createdRes.createdField,
    workspaceData: createdRes
  }
}

export async function appendCodingReviewToThread({
  workspacePath,
  threadId = null,
  codingContext = null,
  runResult = null,
  review = null,
  aiError = null,
  model = '',
  thinkingLevel = 'Medium',
  externalAgentId = null,
  usage = null
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const sanitizedContext = sanitizeCodingContext(codingContext)
  let thread = threadId ? await readThread(workspacePath, threadId) : null
  if (!thread) {
    const initialTitle = sanitizedContext?.title
      ? `Review: ${sanitizedContext.title}`
      : 'Review Latihan Coding'
    thread = await createTopicCreationThread(workspacePath, {
      model,
      thinkingLevel,
      initialTitle,
      externalAgentId: externalAgentId || null,
      codingContext: sanitizedContext
    })
  } else if (sanitizedContext) {
    thread.codingContext = sanitizedContext
  }

  const assistantText = formatCodingReviewMarkdown({ review, runResult, aiError })
  if (!Array.isArray(thread.uiMessages)) thread.uiMessages = []
  if (!Array.isArray(thread.llmHistory)) thread.llmHistory = []

  const submissionNumber = getNextCodingSubmissionNumber(thread)
  const submissionLabel = `Pengajuan #${submissionNumber}`
  const submissionMention = buildCodingSubmissionMention(workspacePath, sanitizedContext || thread.codingContext)
  const submissionText = submissionMention
    ? `${submissionLabel} @${submissionMention.label}`
    : submissionLabel
  thread.codingSubmissionCount = submissionNumber

  thread.uiMessages.push({
    id: generateId('msg'),
    role: 'user',
    text: submissionText,
    ...(submissionMention ? { mentions: [submissionMention] } : {}),
    meta: { kind: 'coding_submission', submissionNumber }
  })
  thread.llmHistory.push({
    role: 'user',
    content: submissionText
  })

  thread.uiMessages.push({
    id: generateId('msg'),
    role: 'assistant',
    steps: [],
    text: assistantText
  })
  thread.llmHistory.push({
    role: 'assistant',
    content: assistantText
  })

  if (usage) {
    updateThreadContextUsage(thread, {
      lastUsage: usage,
      maxTokensOverride: usage?.maxTokens || null
    })
  }

  await writeThread(workspacePath, thread)
  return { ok: true, thread }
}

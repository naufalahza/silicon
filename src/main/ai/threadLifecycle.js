import { getInstalledAcpAgentById } from '../acpService.js'
import { withFileLock } from '../utils/atomicFile.js'
import {
  generateId,
  getThreadFilePath,
  readThread,
  writeThread,
  getDefaultThreadTitle,
  isDefaultEmptyThreadTitle,
  findThreadIdForTopic
} from './threadStorage.js'
import { resolveActiveAcpAgent } from './aiTurnRunner.js'
import { cleanExtractedFieldHint } from './chatHistoryUtils.js'
import { sanitizeCodingContext } from './codingTutorHelpers.js'
import { buildCodingThreadId } from './codingSessionStorage.js'

export async function createTopicCreationThread(
  workspacePath,
  {
    model,
    thinkingLevel,
    initialTitle = '',
    externalAgentId = null,
    activeSkill = null,
    activeSkills = null,
    codingContext = null
  } = {}
) {
  const now = new Date().toISOString()
  const cleanModel =
    typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()
      ? model.trim()
      : ''
  const resolvedAgent =
    (externalAgentId
      ? await getInstalledAcpAgentById(externalAgentId).catch(() => null)
      : null) ||
    (await resolveActiveAcpAgent({ externalAgentId, model }).catch(() => null))
  const resolvedAgentId = resolvedAgent?.id || externalAgentId || null
  const defaultTitle = getDefaultThreadTitle(resolvedAgent?.name || null)
  const resolvedActiveSkills = Array.isArray(activeSkills)
    ? Array.from(new Set(activeSkills.filter(Boolean)))
    : activeSkill
      ? [activeSkill]
      : []

  const sanitizedCodingContext = codingContext ? sanitizeCodingContext(codingContext) : null
  const codingThreadId = sanitizedCodingContext?.filePath
    ? buildCodingThreadId(workspacePath, sanitizedCodingContext.filePath)
    : ''

  if (codingThreadId) {
    const existing = await readThread(workspacePath, codingThreadId)
    if (existing) {
      existing.codingContext = sanitizedCodingContext
      if (cleanModel) existing.model = cleanModel
      if (thinkingLevel) existing.thinkingLevel = thinkingLevel
      if (resolvedAgentId && existing.acpAgentId !== resolvedAgentId) {
        existing.acpAgentId = resolvedAgentId
        existing.acpSessionId = null
      }
      return await writeThread(workspacePath, existing)
    }
  }

  const thread = {
    id: codingThreadId || generateId('thread'),
    topicName: null,
    title: String(initialTitle || '').trim() || defaultTitle,
    mode: 'general',
    activeSkill: resolvedActiveSkills[0] || null,
    activeSkills: resolvedActiveSkills,
    model:
      cleanModel ||
      resolvedAgent?.preferredModel ||
      resolvedAgent?.modelsCatalog?.currentModelId ||
      '',
    thinkingLevel: thinkingLevel || resolvedAgent?.preferredThinkingLevel || 'Medium',
    acpAgentId: resolvedAgentId,
    acpSessionId: null,
    createdAt: now,
    updatedAt: now,
    proposedPlan: null,
    proposedPlans: {},
    roadmapDrafts: {},
    createdTopics: [],
    pendingQuestion: null,
    ...(sanitizedCodingContext ? { codingContext: sanitizedCodingContext } : {}),
    uiMessages: [],
    llmHistory: []
  }
  return await writeThread(workspacePath, thread)
}

export async function setThreadAgent({ workspacePath, threadId, externalAgentId = null } = {}) {
  if (!workspacePath || !threadId) return null
  const filePath = getThreadFilePath(workspacePath, threadId)
  return await withFileLock(filePath, async () => {
    const thread = await readThread(workspacePath, threadId)
    if (!thread) return null
    const nextAgentId = externalAgentId || null
    if (thread.acpAgentId !== nextAgentId) {
      thread.acpSessionId = null
    }
    thread.acpAgentId = nextAgentId
    if (!thread.topicName && isDefaultEmptyThreadTitle(thread.title)) {
      const agentEntry = nextAgentId
        ? await getInstalledAcpAgentById(nextAgentId).catch(() => null)
        : null
      thread.title = getDefaultThreadTitle(agentEntry?.name || null)
    }
    return await writeThread(workspacePath, thread)
  })
}

export async function getOrCreateTopicThread(
  workspacePath,
  topicName,
  { model, thinkingLevel, fieldNodes = [], externalAgentId = null } = {}
) {
  if (!workspacePath || !topicName) {
    throw new Error('Workspace dan nama topik wajib disertakan.')
  }

  const existingId = await findThreadIdForTopic(workspacePath, topicName)
  if (existingId) {
    const existing = await readThread(workspacePath, existingId)
    if (existing) {
      return { thread: existing, isLinkedFromCreation: true }
    }
  }

  const now = new Date().toISOString()
  const noteCount = Array.isArray(fieldNodes) ? fieldNodes.length : 0
  const cleanModel =
    typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()
      ? model.trim()
      : ''
  const resolvedAgent =
    (externalAgentId
      ? await getInstalledAcpAgentById(externalAgentId).catch(() => null)
      : null) ||
    (await resolveActiveAcpAgent({ externalAgentId, model }).catch(() => null))
  const thread = {
    id: generateId('thread'),
    topicName,
    title: topicName,
    mode: 'general',
    activeSkill: null,
    activeSkills: [],
    model:
      cleanModel ||
      resolvedAgent?.preferredModel ||
      resolvedAgent?.modelsCatalog?.currentModelId ||
      '',
    thinkingLevel: thinkingLevel || resolvedAgent?.preferredThinkingLevel || 'Medium',
    acpAgentId: resolvedAgent?.id || externalAgentId || null,
    acpSessionId: null,
    createdAt: now,
    updatedAt: now,
    proposedPlan: null,
    proposedPlans: {},
    roadmapDrafts: {},
    createdTopics: [topicName],
    pendingQuestion: null,
    uiMessages: [
      {
        id: generateId('msg'),
        role: 'assistant',
        isWelcome: true,
        steps:
          noteCount > 0
            ? [{ label: `Terhubung dengan ${noteCount} catatan pada topik ${topicName}`, status: 'done' }]
            : [],
        text: `Ruang diskusi AI untuk topik **${topicName}** siap digunakan. Tanyakan konsep yang ingin diperdalam, minta rekomendasi referensi belajar, atau minta bantuan menyusun kerangka node catatan baru.`
      }
    ],
    llmHistory: []
  }

  await writeThread(workspacePath, thread)
  return { thread, isLinkedFromCreation: false }
}

export function buildAutoTitleForPrompt({
  combinedSkillIds,
  cleanText,
  cleanTextWithoutSkills,
  fieldTrigger,
  matchedPrimarySkill
}) {
  if (combinedSkillIds.includes('learn') && combinedSkillIds.includes('create-soal')) {
    return cleanTextWithoutSkills ? cleanTextWithoutSkills.slice(0, 56) : 'Belajar & Latihan Baru'
  }
  if (combinedSkillIds.includes('create-soal')) {
    return cleanTextWithoutSkills
      ? `Latihan: ${cleanTextWithoutSkills.slice(0, 52)}`
      : 'Buat Latihan Soal'
  }
  if (combinedSkillIds.includes('learn')) {
    return (
      fieldTrigger.fieldHint ||
      cleanExtractedFieldHint(cleanTextWithoutSkills) ||
      'Thread Baru'
    )
  }
  if (matchedPrimarySkill) {
    return cleanTextWithoutSkills
      ? `${matchedPrimarySkill.name}: ${cleanTextWithoutSkills.slice(0, 48)}`
      : matchedPrimarySkill.name
  }
  return cleanText.slice(0, 64)
}

export function appendPendingQuestionAnswerToThread({
  thread,
  pendingQ,
  resolvedToolCallId,
  probingEval,
  answerKey,
  cleanAnswer,
  cleanWorkingProcess
}) {
  if (probingEval) {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'probing_result',
      probingResult: {
        toolCallId: resolvedToolCallId || '',
        kind: 'probing',
        badge: pendingQ.badge || 'Pertanyaan Probing',
        prompt: pendingQ.prompt || '',
        options: Array.isArray(pendingQ.options) ? pendingQ.options : [],
        allowCustom: Boolean(pendingQ.allowCustom),
        showIDontKnow: Boolean(pendingQ.showIDontKnow),
        selectedKey: probingEval.selectedKey,
        selectedText: cleanAnswer,
        ...(cleanWorkingProcess ? { workingProcess: cleanWorkingProcess } : {}),
        correctKey: probingEval.correctKey,
        outcome: probingEval.outcome,
        explanation: pendingQ.explanation || ''
      }
    })
  } else if (pendingQ) {
    const rawKey = String(answerKey || 'custom').trim()
    const isIdk = rawKey.toLowerCase() === 'idontknow'
    const normalizedKey = isIdk
      ? 'idontknow'
      : rawKey.toLowerCase() === 'custom'
        ? 'custom'
        : rawKey.toUpperCase()
    const matchedOpt = (Array.isArray(pendingQ.options) ? pendingQ.options : []).find(
      (o) => String(o.key || '').toUpperCase() === normalizedKey
    )
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'question_result',
      questionResult: {
        toolCallId: resolvedToolCallId || '',
        kind: pendingQ.kind || 'preference',
        badge:
          pendingQ.badge ||
          (pendingQ.kind === 'clarification' ? 'Spesifikasi Latihan' : 'Klarifikasi Preferensi'),
        prompt: pendingQ.prompt || '',
        options: Array.isArray(pendingQ.options) ? pendingQ.options : [],
        allowCustom: Boolean(pendingQ.allowCustom),
        showIDontKnow: Boolean(pendingQ.showIDontKnow),
        selectedKey: matchedOpt ? matchedOpt.key : isIdk ? 'idontknow' : 'custom',
        selectedText: cleanAnswer,
        correctKey: null,
        outcome: isIdk ? 'idontknow' : 'answered',
        explanation: ''
      }
    })
  } else {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'user',
      badge: 'Jawaban',
      text: cleanAnswer
    })
  }

  const lastLlmMsg = thread.llmHistory[thread.llmHistory.length - 1]
  const hasMatchingPendingToolCall =
    Boolean(resolvedToolCallId) &&
    lastLlmMsg?.role === 'assistant' &&
    Array.isArray(lastLlmMsg.toolCalls) &&
    lastLlmMsg.toolCalls.some((tc) => tc?.id === resolvedToolCallId)

  if (hasMatchingPendingToolCall) {
    thread.llmHistory.push({
      role: 'tool',
      toolCallId: resolvedToolCallId,
      name: 'ask_user_question',
      result: {
        question: pendingQ?.prompt || '',
        kind: pendingQ?.kind || 'preference',
        selected_key: probingEval ? probingEval.selectedKey : answerKey,
        answer: cleanAnswer,
        ...(cleanWorkingProcess ? { working_process: cleanWorkingProcess.slice(0, 1200) } : {}),
        is_idontknow: answerKey === 'idontknow',
        ...(probingEval
          ? {
              correct_key: probingEval.correctKey,
              evaluation_outcome: probingEval.outcome,
              is_correct: probingEval.outcome === 'correct'
            }
          : {})
      }
    })
  } else {
    thread.llmHistory.push({
      role: 'user',
      content: cleanWorkingProcess
        ? `${cleanAnswer}\n\n[Proses Berpikir Pelajar]\n${cleanWorkingProcess.slice(0, 1200)}`
        : cleanAnswer
    })
  }
}

export function buildAcpAnswerPrompt({ pendingQ, probingEval, cleanAnswer, cleanWorkingProcess }) {
  const acpEvalNote =
    probingEval?.outcome === 'correct'
      ? ' (Evaluasi sistem: BENAR — sudah ditampilkan di kartu hasil UI)'
      : probingEval?.outcome === 'incorrect'
        ? ` (Evaluasi sistem: KURANG TEPAT, kunci benar: ${probingEval.correctKey} — sudah ditampilkan di kartu hasil UI)`
        : probingEval?.outcome === 'idontknow'
          ? probingEval.correctKey
            ? ` (Pelajar memilih "Saya belum tahu bagian ini", kunci benar: ${probingEval.correctKey} — sudah ditampilkan di kartu hasil UI)`
            : ' (Pelajar memilih "Saya belum tahu bagian ini")'
          : ''
  const workingProcessSuffix = cleanWorkingProcess
    ? `\n\n[Proses Berpikir Pelajar]\n${cleanWorkingProcess.slice(0, 1200)}`
    : ''
  return pendingQ?.prompt
    ? `Jawaban pelajar atas pertanyaan "${pendingQ.prompt}":\n${cleanAnswer}${acpEvalNote}${workingProcessSuffix}`
    : `Jawaban pelajar: ${cleanAnswer}${acpEvalNote}${workingProcessSuffix}`
}

import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
import { renderMarkdownWithMath } from '$lib/markdown/markdownRenderer.js'
import {
  CORE_FALLBACK_SKILLS,
  parseClientSlashCommand,
  resolveClientModelContextLimit,
  formatTokenCompact,
  computeContextWindowInfo
} from '$lib/chat/chatComposerUtils.js'

export { resolveClientModelContextLimit, formatTokenCompact, computeContextWindowInfo }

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

export function formatFriendlyToolName(rawName) {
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

export function renderChatMarkdown(text) {
  return renderMarkdownWithMath(text, {
    inline: false,
    wrapTables: true,
    compactInlineFractions: getCompactInlineMathHover()
  })
}

export function renderChatInlineMarkdown(text) {
  return renderMarkdownWithMath(text, {
    inline: true,
    wrapTables: true,
    compactInlineFractions: getCompactInlineMathHover()
  })
}

export function getVisibleThoughtSteps(rawSteps, { includeStatus = false } = {}) {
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

export function getToolStepCount(steps) {
  return getVisibleThoughtSteps(steps, { includeStatus: false }).filter(
    (s) => s.type !== 'status' && s.type !== 'thinking-status'
  ).length
}

export function buildOptimisticQuestionResult(q, answerText, answerKey, workingProcess = '') {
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

export function resolveExternalRequestConfig({
  activeExternalAgent,
  externalAgentModelsState,
  selectedExternalModel,
  selectedExternalThinking,
  selectedModel,
  selectedThinking,
  thinkingLevels
}) {
  if (!activeExternalAgent) {
    return { model: selectedModel, thinking: selectedThinking }
  }
  const externalModelList = Array.isArray(externalAgentModelsState?.models)
    ? externalAgentModelsState.models
    : []
  const effectiveModelValue =
    selectedExternalModel ||
    activeExternalAgent?.preferredModel ||
    externalAgentModelsState?.currentModelId ||
    externalModelList[0]?.id ||
    ''
  const lower = effectiveModelValue.toLowerCase()
  const modelObj =
    effectiveModelValue && externalModelList.length > 0
      ? externalModelList.find(
          (m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower
        ) || null
      : null

  let opts = thinkingLevels
  if (modelObj?.thinkingLevels?.length > 0) {
    opts = modelObj.thinkingLevels
  } else if (externalAgentModelsState?.thinkingLevels?.length > 0) {
    opts = externalAgentModelsState.thinkingLevels
  } else if (externalAgentModelsState && externalAgentModelsState.supportsThinkingSelection === false) {
    opts = []
  }

  let effectiveThinking =
    selectedExternalThinking ||
    activeExternalAgent?.preferredThinkingLevel ||
    externalAgentModelsState?.currentThinkingLevel ||
    selectedThinking
  if (opts.length > 0 && !opts.some((o) => o.toLowerCase() === String(effectiveThinking).toLowerCase())) {
    effectiveThinking = opts.includes('Medium') ? 'Medium' : opts[0]
  }

  return {
    model: effectiveModelValue || selectedModel,
    thinking: effectiveThinking || selectedThinking
  }
}

export function deriveInitialThreadTitle(cleanPrompt, composerSkills = []) {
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

  if (hasFieldSkill && hasSoalSkill) {
    return strippedPrompt ? strippedPrompt.slice(0, 56) : 'Belajar & Latihan Baru'
  }
  if (hasSoalSkill) {
    return strippedPrompt ? `Latihan: ${strippedPrompt.slice(0, 52)}` : 'Buat Latihan Soal'
  }
  if (matchedSkill && matchedSkill.id !== 'learn' && matchedSkill.id !== 'create-field') {
    return strippedPrompt ? `${matchedSkill.name}: ${strippedPrompt.slice(0, 48)}` : matchedSkill.name
  }
  return (strippedPrompt || cleanPrompt).slice(0, 64)
}

export function buildWorkspaceUpdateNotification(res, createdTopicsList, createdPracticesList) {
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
  return { notifyTitle, notifySubtitle }
}

export function sanitizeMentionsPayload(mentions) {
  if (!Array.isArray(mentions)) return []
  return mentions.map((m) => ({
    type: m.type,
    label: m.label,
    ...(m.path ? { path: m.path } : {}),
    ...(m.fieldName ? { fieldName: m.fieldName } : {}),
    ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {}),
    ...(m.category ? { category: m.category } : {})
  }))
}

export function canUseOAuthPersonalForError(err, activeAcpAgentId) {
  if (!err || err.code !== 'ACP_AUTH_REQUIRED') return false
  const agentId = err.agentId || activeAcpAgentId
  if (!agentId) return false
  if (agentId === 'antigravity-acp' || agentId === 'gemini') return true
  return Array.isArray(err.authMethods) && err.authMethods.some((m) => m?.id === 'oauth-personal')
}

export function applyFieldRenameToThread(thread, oldFieldName, newFieldName) {
  const oldKey = String(oldFieldName || '').trim().toLowerCase()
  const cleanNew = String(newFieldName || '').trim()
  if (!oldKey || !cleanNew || !thread) return null
  let changed = false
  let nextTopicName = thread.topicName
  if (thread.topicName && thread.topicName.trim().toLowerCase() === oldKey) {
    nextTopicName = cleanNew
    changed = true
  }
  let nextCreatedTopics = thread.createdTopics
  if (Array.isArray(thread.createdTopics)) {
    const mapped = thread.createdTopics.map((t) =>
      String(t || '').trim().toLowerCase() === oldKey ? cleanNew : t
    )
    if (mapped.some((t, i) => t !== thread.createdTopics[i])) {
      nextCreatedTopics = mapped
      changed = true
    }
  }
  if (!changed) return null
  return { ...thread, topicName: nextTopicName, createdTopics: nextCreatedTopics }
}

export function getMasteryBadgeClass(mastery) {
  const m = String(mastery || '').toUpperCase()
  if (m === 'MAHIR') return 'text-[var(--accent-green)] bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)]'
  if (m === 'MENENGAH') return 'text-[var(--accent-yellow)] bg-[color-mix(in_srgb,var(--accent-yellow)_12%,transparent)]'
  if (m === 'PEMULA') return 'text-[var(--accent-blue)] bg-[color-mix(in_srgb,var(--accent-blue)_12%,transparent)]'
  return 'text-[var(--text-secondary)] bg-[var(--bg-surface)]'
}

export function getMsgSyllabuses(msg) {
  if (Array.isArray(msg?.syllabuses) && msg.syllabuses.length > 0) return msg.syllabuses
  return msg?.syllabus ? [msg.syllabus] : []
}

export function getMsgCreatedTopics(msg) {
  if (Array.isArray(msg?.createdTopicNames) && msg.createdTopicNames.length > 0) return msg.createdTopicNames
  return msg?.createdTopicName ? [msg.createdTopicName] : []
}

export function getMsgCreatedPractices(msg) {
  if (Array.isArray(msg?.createdPractices) && msg.createdPractices.length > 0) return msg.createdPractices
  return msg?.createdPractice ? [msg.createdPractice] : []
}

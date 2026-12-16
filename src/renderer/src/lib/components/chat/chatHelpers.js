import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
import { renderMarkdownWithMath } from '$lib/markdown/markdownRenderer.js'
import { CORE_FALLBACK_SKILLS, parseClientSlashCommand } from '$lib/chat/chatComposerUtils.js'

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

export function resolveClientModelContextLimit(modelName = '') {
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

export function formatTokenCompact(tokens = 0) {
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

export function computeContextWindowInfo({ activeModelName, activeThread }) {
  const cleanModel = String(activeModelName || '').trim()
  const fallbackMax = resolveClientModelContextLimit(cleanModel)
  const saved = activeThread?.contextUsage
  const maxTokens =
    Number(saved?.maxTokens) > 0 && (!saved?.model || saved.model === cleanModel)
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
    ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {})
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

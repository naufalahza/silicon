import {
  readAppSettings,
  readWorkspaceSettingsCached,
  invalidateWorkspaceSettingsCache,
  listWorkspaceSkills
} from '../settingsService.js'
import { invalidatePracticeSummaryCache } from '../practiceService.js'
import {
  listEnabledAcpAgents,
  getInstalledAcpAgentById,
  getInstalledAcpAgentBySelection,
  runAcpPromptTurn,
  AcpError
} from '../acpService.js'
import { buildUnifiedSystemPrompt, buildUnifiedAcpAppendix } from './systemPromptBuilder.js'
import { AI_TOOLS } from './toolCatalog.js'
import { generateId, writeThread, restoreThreadMutableState } from './threadStorage.js'
import { buildProbingRandomizationDirective } from './chatHistoryUtils.js'

export class AiServiceError extends Error {
  constructor(
    message,
    { code = 'AI_ERROR', provider = '', isRateLimit = false, needsSettings = false } = {}
  ) {
    super(message)
    this.name = 'AiServiceError'
    this.code = code
    this.provider = provider
    this.isRateLimit = isRateLimit
    this.needsSettings = needsSettings
  }
}

const ACTIVE_CHAT_TURNS = new Map()

export function registerChatTurnToken(threadId) {
  const cleanThreadId = String(threadId || '').trim()
  if (!cleanThreadId) {
    return { threadId: '', controller: new AbortController() }
  }
  const prevActiveTurn = ACTIVE_CHAT_TURNS.get(cleanThreadId)
  if (prevActiveTurn) {
    try {
      prevActiveTurn.controller.abort()
    } catch {
      // Ignore abort error
    }
  }
  const token = { threadId: cleanThreadId, controller: new AbortController() }
  ACTIVE_CHAT_TURNS.set(cleanThreadId, token)
  return token
}

export function releaseChatTurnToken(token) {
  if (!token?.threadId) return
  if (ACTIVE_CHAT_TURNS.get(token.threadId) === token) {
    ACTIVE_CHAT_TURNS.delete(token.threadId)
  }
}

export function cancelActiveChatTurn(workspacePath, threadId) {
  const cleanThreadId = String(threadId || (!threadId && workspacePath ? workspacePath : '')).trim()
  if (!cleanThreadId) {
    return { ok: false, cancelled: false }
  }
  const entry = ACTIVE_CHAT_TURNS.get(cleanThreadId)
  if (!entry) {
    return { ok: false, cancelled: false, threadId: cleanThreadId }
  }
  try {
    entry.controller.abort()
  } catch {
    // Ignore abort error
  }
  return { ok: true, cancelled: true, threadId: cleanThreadId }
}

export async function resolveActiveSkillsList(workspacePath, thread) {
  if (!workspacePath) return []
  const ids = []
  const addId = (raw) => {
    const clean = String(raw || '').trim().toLowerCase()
    if (clean && !ids.includes(clean)) ids.push(clean)
  }
  if (Array.isArray(thread?.activeSkills)) {
    for (const s of thread.activeSkills) addId(s)
  }
  if (thread?.activeSkill) addId(thread.activeSkill)
  if (ids.length === 0) return []
  try {
    const skills = await listWorkspaceSkills(workspacePath)
    return ids
      .map((id) => skills.find((s) => s.id === id && s.enabled !== false))
      .filter(Boolean)
  } catch {
    return []
  }
}

export async function buildSystemPrompt(workspacePath, thread) {
  const activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
  return await buildUnifiedSystemPrompt({
    workspacePath,
    thread,
    activeSkillsList,
    listWorkspaceSkills,
    buildProbingRandomizationDirective
  })
}

export async function buildAcpSystemPrompt(workspacePath, thread) {
  const basePrompt = await buildSystemPrompt(workspacePath, thread)
  // ACP agents cache MCP tools during session/new; expose the full catalog so
  // roadmap and practice tools remain available across turns in the same session.
  const activeToolNames = AI_TOOLS.map((t) => t.name)
  return `${basePrompt}${buildUnifiedAcpAppendix(activeToolNames)}`
}

export async function resolveActiveAcpAgent({ externalAgentId, model, thread } = {}) {
  if (externalAgentId) {
    const byId = await getInstalledAcpAgentById(externalAgentId)
    if (byId && byId.enabled !== false) return byId
  }
  if (typeof model === 'string' && model.toLowerCase().startsWith('acp:')) {
    const bySel = await getInstalledAcpAgentBySelection(model)
    if (bySel && bySel.enabled !== false) return bySel
  }
  if (thread?.acpAgentId) {
    const byThread = await getInstalledAcpAgentById(thread.acpAgentId)
    if (byThread && byThread.enabled !== false) return byThread
  }
  const appSettings = await readAppSettings()
  const settingAgentId = appSettings?.ai?.acp?.activeAgentId
  if (settingAgentId) {
    const bySetting = await getInstalledAcpAgentById(settingAgentId)
    if (bySetting && bySetting.enabled !== false) return bySetting
  }
  const enabledAgents = await listEnabledAcpAgents()
  return enabledAgents[0] || null
}

export async function detectAvailableModels() {
  const appSettings = await readAppSettings()
  const acpAgents = (await listEnabledAcpAgents()).map((a) => ({
    id: a.id,
    name: a.name,
    version: a.version,
    icon:
      a.icon ||
      `https://cdn.agentclientprotocol.com/registry/v1/latest/${encodeURIComponent(a.id)}.svg`,
    distributionType: a.distributionType,
    authenticated: Boolean(a.auth?.authenticated),
    preferredModel: a.preferredModel || '',
    preferredThinkingLevel: a.preferredThinkingLevel || '',
    modelsCatalog: a.modelsCatalog || null,
    selectionValue: `acp:${a.id}`,
    displayName: a.name
  }))

  const savedAgentId = appSettings?.ai?.acp?.activeAgentId || null
  const activeExternalAgentId =
    savedAgentId && acpAgents.some((a) => a.id === savedAgentId)
      ? savedAgentId
      : acpAgents[0]?.id || null

  return { acpAgents, activeExternalAgentId }
}

async function executeTurnRollback({
  workspacePath,
  thread,
  threadSnapshot,
  turnJournal,
  workspaceCallbacks,
  keepUiCount = null,
  afterRestore = null
}) {
  let didRollbackFiles = false
  if (turnJournal?.hasWrites()) {
    const rb = await turnJournal.rollback()
    didRollbackFiles = Boolean(rb?.rolledBack)
    invalidateWorkspaceSettingsCache(workspacePath)
    invalidatePracticeSummaryCache()
  }

  restoreThreadMutableState(thread, threadSnapshot, { keepUiCount })
  if (typeof afterRestore === 'function') {
    afterRestore({ didRollbackFiles })
  }

  await writeThread(workspacePath, thread)

  let reloadedWorkspaceData = null
  if (didRollbackFiles && workspaceCallbacks?.reloadWorkspaceData) {
    try {
      reloadedWorkspaceData = await workspaceCallbacks.reloadWorkspaceData(workspacePath)
    } catch {
      reloadedWorkspaceData = null
    }
  }

  return { didRollbackFiles, reloadedWorkspaceData }
}

export async function rollbackCancelledTurn({
  workspacePath,
  thread,
  threadSnapshot,
  turnJournal,
  workspaceCallbacks,
  keepUiCount = null,
  pushCancelMessage = true
}) {
  const { didRollbackFiles, reloadedWorkspaceData } = await executeTurnRollback({
    workspacePath,
    thread,
    threadSnapshot,
    turnJournal,
    workspaceCallbacks,
    keepUiCount,
    afterRestore: ({ didRollbackFiles: rolledBack }) => {
      if (!pushCancelMessage) return
      thread.uiMessages.push({
        id: generateId('msg'),
        role: 'assistant',
        steps: [],
        text: rolledBack
          ? 'Respons AI dihentikan oleh pengguna. Seluruh perubahan berkas, bidang, dan latihan pada giliran ini telah dikembalikan ke kondisi semula.'
          : 'Respons AI dihentikan oleh pengguna.'
      })
    }
  })

  return {
    ok: true,
    cancelled: true,
    rolledBack: didRollbackFiles,
    thread,
    ...(didRollbackFiles
      ? {
          workspaceUpdated: Boolean(reloadedWorkspaceData),
          workspaceData: reloadedWorkspaceData,
          practiceUpdated: true,
          createdTopics: [],
          createdPractices: []
        }
      : {})
  }
}

export async function rollbackFailedTurn({
  workspacePath,
  thread,
  threadSnapshot,
  turnJournal,
  workspaceCallbacks,
  keepUiCount = null
}) {
  return await executeTurnRollback({
    workspacePath,
    thread,
    threadSnapshot,
    turnJournal,
    workspaceCallbacks,
    keepUiCount
  })
}

export async function runStructuredAiCompletion({
  workspacePath = null,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined,
  systemPrompt = '',
  userPrompt = ''
} = {}) {
  const cleanUserPrompt = String(userPrompt || '').trim()
  if (!cleanUserPrompt) {
    throw new AiServiceError('Prompt untuk AI tidak boleh kosong.', { code: 'EMPTY_PROMPT' })
  }
  if (!workspacePath) {
    throw new AiServiceError('Workspace aktif diperlukan untuk menjalankan agen ACP.', {
      code: 'WORKSPACE_REQUIRED'
    })
  }

  const wsSettings = await readWorkspaceSettingsCached(workspacePath)
  const wsDefaults = wsSettings?.aiDefaults || {}
  const resolvedThinking = thinkingLevel || wsDefaults.thinkingLevel || 'Medium'

  const acpAgent = await resolveActiveAcpAgent({ externalAgentId, model, thread: null })
  if (!acpAgent) {
    throw new AiServiceError(
      'Belum ada agen AI ACP yang terpasang atau aktif. Pasang dan aktifkan agen ACP di Setelan AI terlebih dahulu.',
      { code: 'ACP_AGENT_REQUIRED', provider: '', needsSettings: true }
    )
  }

  const acpEffectiveModel =
    acpAgent?.preferredModel ||
    (typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()) ||
    acpAgent?.modelsCatalog?.currentModelId ||
    wsDefaults.model ||
    ''
  const acpEffectiveThinking = acpAgent?.preferredThinkingLevel || resolvedThinking

  try {
    const acpRes = await runAcpPromptTurn({
      agentEntry: acpAgent,
      workspacePath,
      threadId: generateId('practice_acp'),
      existingSessionId: null,
      promptText: cleanUserPrompt,
      systemPreamble:
        String(systemPrompt || '') +
        '\n\nINSTRUKSI LINGKUNGAN: Jawab langsung sesuai format yang diminta dalam respons teks tanpa menjalankan perintah shell atau memodifikasi file workspace.',
      model: acpEffectiveModel,
      thinkingLevel: acpEffectiveThinking,
      mcpTools: [],
      allowNoteCreation: false,
      ephemeralSession: true
    })
    const text = String(acpRes?.text || '').trim()
    if (!text) {
      throw new AiServiceError(
        `Agen eksternal ${acpAgent.name} tidak mengembalikan respons yang dapat diproses.`,
        { code: 'EMPTY_RESPONSE', provider: acpAgent.name }
      )
    }
    return {
      text,
      provider: acpAgent.name,
      model: acpEffectiveModel,
      usedExternalAgent: true,
      usage: acpRes?.usage || null
    }
  } catch (err) {
    if (err instanceof AiServiceError) throw err
    const isAcpErr = err instanceof AcpError || err?.name === 'AcpError'
    throw new AiServiceError(
      err?.message || `Gagal berkomunikasi dengan agen eksternal ${acpAgent.name}.`,
      {
        code: isAcpErr ? err.code || 'ACP_ERROR' : 'ACP_ERROR',
        provider: acpAgent.name,
        needsSettings: Boolean(err?.needsSettings)
      }
    )
  }
}

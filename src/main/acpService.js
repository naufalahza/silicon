import { app } from 'electron'
import { resolve } from 'path'
import { existsSync } from 'fs'
import {
  ensureAcpMcpServer,
  registerMcpTurnHandler,
  unregisterMcpTurnHandler,
  clearMcpThreadCatalog,
  disposeAcpMcpServer
} from './acpMcpBridge.js'
import {
  DEFAULT_ACP_REGISTRY_URL,
  AcpError,
  generateId,
  getCurrentPlatformTargets,
  readInstalledStore,
  toPublicInstalledAgent,
  listInstalledAcpAgents,
  listEnabledAcpAgents,
  getInstalledAcpAgentById,
  getInstalledAcpAgentBySelection,
  updateInstalledAgentAuthMetadata,
  persistAgentModelsCatalog,
  clearAgentModelsCatalog,
  setAcpAgentPreferredModel
} from './acp/acpAgentStore.js'
import {
  fetchAcpRegistry,
  cancelAcpInstall,
  abortAllActiveInstalls,
  installAcpAgent,
  uninstallAcpAgent,
  setAcpAgentEnabled,
  saveAcpAgentEnv
} from './acp/acpInstaller.js'
import {
  ACTIVE_CLIENTS,
  AcpClientProcess,
  getOrCreateClientProcess,
  terminateClientsForAgent,
  resolveAcpPermission,
  cancelActiveAcpTurn,
  disposeAllClientsAndPermissions
} from './acp/acpClientProcess.js'
import {
  extractTextFromUpdateChunk,
  formatAcpToolDetail,
  summarizeAcpToolInput,
  summarizeAcpToolOutput,
  mergeUsageMetrics
} from './acp/acpTurnFormatter.js'

export {
  DEFAULT_ACP_REGISTRY_URL,
  AcpError,
  getCurrentPlatformTargets,
  listInstalledAcpAgents,
  listEnabledAcpAgents,
  getInstalledAcpAgentById,
  getInstalledAcpAgentBySelection,
  setAcpAgentPreferredModel,
  fetchAcpRegistry,
  cancelAcpInstall,
  installAcpAgent,
  uninstallAcpAgent,
  setAcpAgentEnabled,
  saveAcpAgentEnv,
  terminateClientsForAgent,
  resolveAcpPermission,
  cancelActiveAcpTurn
}

const ACTIVE_AUTH_SESSIONS = new Map()
const INFLIGHT_MODEL_FETCHES = new Map()

export function disposeAllAcpClients() {
  abortAllActiveInstalls()
  for (const [, authSession] of ACTIVE_AUTH_SESSIONS.entries()) {
    authSession.cancel?.()
  }
  ACTIVE_AUTH_SESSIONS.clear()
  disposeAllClientsAndPermissions()
  disposeAcpMcpServer()
}

export async function testAcpAgentConnection(agentId, workspacePath = null) {
  const store = await readInstalledStore()
  const agentEntry = store[agentId]
  if (!agentEntry) {
    return { ok: false, message: 'Agen belum terpasang.' }
  }

  const probeClient = new AcpClientProcess(agentEntry, workspacePath || app.getPath('home'))
  try {
    const initRes = await probeClient.ensureInitialized()
    const agentInfo = initRes?.agentInfo || {}
    const authMethods = probeClient.getAuthMethods()
    const supportsLogout = probeClient.supportsLogout()
    const updatedMeta = await updateInstalledAgentAuthMetadata(agentId, {
      authMethods,
      supportsLogout
    })
    const versionStr = agentInfo.version ? ` v${agentInfo.version}` : ''
    const displayName = agentInfo.title || agentInfo.name || agentEntry.name
    return {
      ok: true,
      protocolVersion: initRes?.protocolVersion ?? 1,
      agentInfo,
      authMethods,
      supportsLogout,
      installed: updatedMeta?.installed || null,
      message: `Terhubung ke ${displayName}${versionStr} (ACP v${initRes?.protocolVersion ?? 1}).${
        authMethods.length > 0
          ? ` Metode autentikasi: ${authMethods.map((m) => m.id).join(', ')}.`
          : ''
      }`
    }
  } catch (err) {
    return {
      ok: false,
      message: err?.message || `Gagal melakukan handshake ACP dengan ${agentEntry.name}.`
    }
  } finally {
    probeClient.kill()
  }
}

export async function fetchAcpAgentModels({
  agentId,
  workspacePath = null,
  forceRefresh = false
} = {}) {
  if (!agentId) {
    return {
      ok: false,
      code: 'INVALID_AGENT_ID',
      models: [],
      thinkingLevels: [],
      message: 'ID agen eksternal tidak valid.'
    }
  }

  if (!forceRefresh && INFLIGHT_MODEL_FETCHES.has(agentId)) {
    return await INFLIGHT_MODEL_FETCHES.get(agentId)
  }

  const runFetch = async () => {
    const store = await readInstalledStore()
    const agentEntry = store[agentId]
    if (!agentEntry) {
      return {
        ok: false,
        code: 'AGENT_NOT_INSTALLED',
        agentId,
        models: [],
        thinkingLevels: [],
        message: 'Agen eksternal belum terpasang.'
      }
    }

    const hasValidWorkspace = Boolean(workspacePath && existsSync(workspacePath))
    const targetCwd = hasValidWorkspace ? resolve(workspacePath) : app.getPath('home')

    let liveClient = null
    for (const [key, c] of ACTIVE_CLIENTS.entries()) {
      if (key.startsWith(`${agentId}::`) && c?.isAlive?.()) {
        liveClient = c
        break
      }
    }

    if (!forceRefresh && liveClient?.lastSessionCatalog) {
      const persisted = await persistAgentModelsCatalog(agentId, liveClient.lastSessionCatalog)
      const catalog = liveClient.lastSessionCatalog
      return {
        ok: true,
        fromCache: true,
        agentId,
        agentName: agentEntry.name,
        ...catalog,
        preferredModel: persisted?.agent?.preferredModel || catalog.currentModelId || '',
        preferredThinkingLevel:
          persisted?.agent?.preferredThinkingLevel || catalog.currentThinkingLevel || '',
        installed: persisted?.installed || (await listInstalledAcpAgents())
      }
    }

    if (
      !forceRefresh &&
      agentEntry.modelsCatalog &&
      Array.isArray(agentEntry.modelsCatalog.models) &&
      agentEntry.auth?.authenticated !== false
    ) {
      const catalog = agentEntry.modelsCatalog
      return {
        ok: true,
        fromCache: true,
        agentId,
        agentName: agentEntry.name,
        ...catalog,
        preferredModel: agentEntry.preferredModel || catalog.currentModelId || '',
        preferredThinkingLevel: agentEntry.preferredThinkingLevel || catalog.currentThinkingLevel || '',
        installed: await listInstalledAcpAgents()
      }
    }

    let client = liveClient
    let shouldKillOnExit = false

    try {
      if (!client) {
        if (hasValidWorkspace) {
          client = await getOrCreateClientProcess(agentEntry, targetCwd)
        } else {
          client = new AcpClientProcess(agentEntry, targetCwd)
          shouldKillOnExit = true
        }
      }
      await client.ensureInitialized()
      const discoveredMethods = client.getAuthMethods()
      const supportsLogout = client.supportsLogout()
      if (discoveredMethods.length > 0) {
        await updateInstalledAgentAuthMetadata(agentId, {
          authMethods: discoveredMethods,
          supportsLogout
        }).catch(() => {})
      }

      const probeThreadId = `__model_probe_${Date.now()}__`
      let probeSession = null
      try {
        probeSession = await client.ensureSession(probeThreadId, null, { mcpUrl: null })
      } finally {
        client.disposeSession(probeThreadId)
      }
      const catalog = probeSession?.catalog || client.lastSessionCatalog

      if (!catalog) {
        return {
          ok: true,
          fromCache: false,
          agentId,
          agentName: agentEntry.name,
          models: [],
          thinkingLevels: [],
          supportsModelSelection: false,
          supportsThinkingSelection: false,
          tier: null,
          fetchedAt: new Date().toISOString(),
          installed: await listInstalledAcpAgents()
        }
      }

      const persisted = await persistAgentModelsCatalog(agentId, catalog, {
        markAuthenticated: true
      })

      return {
        ok: true,
        fromCache: false,
        agentId,
        agentName: agentEntry.name,
        ...catalog,
        preferredModel: persisted?.agent?.preferredModel || catalog.currentModelId || '',
        preferredThinkingLevel:
          persisted?.agent?.preferredThinkingLevel || catalog.currentThinkingLevel || '',
        installed: persisted?.installed || (await listInstalledAcpAgents())
      }
    } catch (err) {
      const isAuthRequired = err instanceof AcpError && err.code === 'ACP_AUTH_REQUIRED'
      if (isAuthRequired) {
        const cleared = await clearAgentModelsCatalog(agentId).catch(() => null)
        if (hasValidWorkspace) {
          await terminateClientsForAgent(agentId)
        }
        const updated = await updateInstalledAgentAuthMetadata(agentId, {
          authenticated: false,
          ...(err.authMethods?.length ? { authMethods: err.authMethods } : {})
        }).catch(() => null)
        return {
          ok: false,
          requiresAuth: true,
          code: 'ACP_AUTH_REQUIRED',
          agentId,
          agentName: agentEntry.name,
          authMethods:
            err.authMethods?.length > 0 ? err.authMethods : agentEntry.auth?.authMethods || [],
          models: [],
          thinkingLevels: [],
          message: err.message,
          installed: updated?.installed || cleared?.installed || (await listInstalledAcpAgents())
        }
      }
      return {
        ok: false,
        requiresAuth: false,
        code: err?.code || 'ACP_MODEL_FETCH_ERROR',
        agentId,
        agentName: agentEntry.name,
        models: [],
        thinkingLevels: [],
        message: err?.message || `Gagal mengambil daftar model dari agen "${agentEntry.name}".`,
        installed: await listInstalledAcpAgents()
      }
    } finally {
      if (shouldKillOnExit && client) {
        client.kill()
      }
    }
  }

  const promise = runFetch().finally(() => {
    if (INFLIGHT_MODEL_FETCHES.get(agentId) === promise) {
      INFLIGHT_MODEL_FETCHES.delete(agentId)
    }
  })
  INFLIGHT_MODEL_FETCHES.set(agentId, promise)
  return await promise
}

export async function authenticateAcpAgent({
  agentId,
  methodId = 'oauth-personal',
  workspacePath = null,
  forceRelogin = false,
  onAuthProgress = () => {}
} = {}) {
  const store = await readInstalledStore()
  const agentEntry = store[agentId]
  if (!agentEntry) {
    throw new AcpError('Agen ACP belum terpasang.', {
      code: 'AGENT_NOT_INSTALLED',
      agentId,
      needsSettings: true
    })
  }

  const existingAuth = ACTIVE_AUTH_SESSIONS.get(agentId)
  if (existingAuth) {
    existingAuth.cancel?.()
    ACTIVE_AUTH_SESSIONS.delete(agentId)
  }

  const targetCwd =
    workspacePath && existsSync(workspacePath) ? resolve(workspacePath) : app.getPath('home')
  const shouldKeepWarm = Boolean(workspacePath && existsSync(workspacePath))
  const clientKey = `${agentEntry.id}::${targetCwd}`

  let client = shouldKeepWarm ? ACTIVE_CLIENTS.get(clientKey) : null
  if (!client || !client.isAlive()) {
    client = new AcpClientProcess(agentEntry, targetCwd)
    if (shouldKeepWarm) {
      ACTIVE_CLIENTS.set(clientKey, client)
    }
  }

  let cancelled = false
  const authSessionEntry = {
    methodId,
    cancel: () => {
      cancelled = true
      client._rejectAllPending(
        new AcpError('Proses autentikasi dibatalkan oleh pengguna.', {
          code: 'AUTH_CANCELLED',
          agentId: agentEntry.id,
          agentName: agentEntry.name
        })
      )
      client.kill()
      if (shouldKeepWarm && ACTIVE_CLIENTS.get(clientKey) === client) {
        ACTIVE_CLIENTS.delete(clientKey)
      }
    }
  }
  ACTIVE_AUTH_SESSIONS.set(agentId, authSessionEntry)

  try {
    const authRes = await client.authenticate(methodId, {
      forceRelogin,
      onAuthProgress
    })
    await clearAgentModelsCatalog(agentId).catch(() => {})
    let updatedMeta = await updateInstalledAgentAuthMetadata(agentId, {
      authenticated: true,
      methodId,
      authenticatedAt: new Date().toISOString(),
      authMethods: authRes.authMethods,
      supportsLogout: authRes.supportsLogout
    })

    const authProbeThreadId = `__auth_models_${Date.now()}__`
    try {
      const probeSession = await client.ensureSession(authProbeThreadId, null, { mcpUrl: null })
      const catalog = probeSession?.catalog || client.lastSessionCatalog
      if (catalog) {
        const persisted = await persistAgentModelsCatalog(agentId, catalog, {
          markAuthenticated: true
        })
        if (persisted) updatedMeta = persisted
      }
    } catch {
      // Keep auth success even if initial catalog probe fails; UI can refresh models later
    } finally {
      client.disposeSession(authProbeThreadId)
    }
    return {
      ok: true,
      methodId,
      authMethods: authRes.authMethods,
      supportsLogout: authRes.supportsLogout,
      agent: updatedMeta?.agent || toPublicInstalledAgent(agentEntry),
      installed: updatedMeta?.installed || (await listInstalledAcpAgents()),
      message: `Autentikasi untuk ${agentEntry.name} berhasil.`
    }
  } catch (err) {
    if (cancelled || err?.code === 'AUTH_CANCELLED') {
      return {
        ok: false,
        cancelled: true,
        message: 'Proses autentikasi dibatalkan.'
      }
    }
    return {
      ok: false,
      cancelled: false,
      code: err?.code || 'ACP_AUTH_FAILED',
      message: err?.message || `Gagal melakukan autentikasi "${methodId}" untuk ${agentEntry.name}.`
    }
  } finally {
    if (ACTIVE_AUTH_SESSIONS.get(agentId) === authSessionEntry) {
      ACTIVE_AUTH_SESSIONS.delete(agentId)
    }
    if (!shouldKeepWarm) {
      client.kill()
    }
  }
}

export function cancelAcpAuthentication(agentId) {
  const session = ACTIVE_AUTH_SESSIONS.get(agentId)
  if (!session) return { ok: false }
  ACTIVE_AUTH_SESSIONS.delete(agentId)
  session.cancel?.()
  return { ok: true }
}

export async function logoutAcpAgent({ agentId, workspacePath = null } = {}) {
  const store = await readInstalledStore()
  const agentEntry = store[agentId]
  if (!agentEntry) {
    throw new Error('Agen ACP belum terpasang.')
  }

  const targetCwd =
    workspacePath && existsSync(workspacePath) ? resolve(workspacePath) : app.getPath('home')
  const probeClient = new AcpClientProcess(agentEntry, targetCwd)
  try {
    await probeClient.logout()
  } catch {
    // Proceed with local auth cleanup even if agent does not support logout RPC
  } finally {
    probeClient.kill()
  }

  await terminateClientsForAgent(agentId)
  await clearAgentModelsCatalog(agentId).catch(() => {})
  const updatedMeta = await updateInstalledAgentAuthMetadata(agentId, {
    authenticated: false,
    methodId: null,
    authenticatedAt: null
  })

  return {
    ok: true,
    agent: updatedMeta?.agent || toPublicInstalledAgent(agentEntry),
    installed: updatedMeta?.installed || (await listInstalledAcpAgents()),
    message: `Sesi autentikasi ${agentEntry.name} telah dikeluarkan.`
  }
}

export async function runAcpPromptTurn({
  agentEntry,
  workspacePath,
  threadId,
  existingSessionId = null,
  promptText,
  systemPreamble = '',
  model = '',
  thinkingLevel = '',
  agentMode = 'default',
  mcpTools = [],
  allowNoteCreation = true,
  ephemeralSession = false,
  abortSignal = null,
  onBeforeWorkspaceWrite = null,
  trackWorkspaceWrite = null,
  onMcpToolCall = null,
  onProgress = () => {},
  onPermissionRequest = () => {},
  onAuthProgress = () => {}
}) {
  const turnSteps = []
  const toolStepById = new Map()
  const ignoredMcpToolCallIds = new Set()
  let thinkingStep = null
  let thinkingChunks = []
  let textChunks = []
  let workspaceModified = false
  let latestUsage = null

  const emitProgress = () => {
    onProgress({
      threadId,
      steps: [...turnSteps],
      streamingText: textChunks.join(''),
      streamingThinking: thinkingChunks.join(''),
      ...(latestUsage ? { usage: { ...latestUsage } } : {})
    })
  }

  const finishThinkingStep = () => {
    if (thinkingStep) {
      const idx = turnSteps.indexOf(thinkingStep)
      if (idx !== -1) turnSteps.splice(idx, 1)
      thinkingStep = null
    }
  }

  const pushStep = (label, status = 'loading', detail = '', meta = {}) => {
    const step = {
      id: generateId('step'),
      label,
      status,
      detail,
      ...(meta && typeof meta === 'object' ? meta : {})
    }
    turnSteps.push(step)
    emitProgress()
    return step
  }

  const updateStep = (step, status, detail = '', meta = {}) => {
    if (!step) return
    step.status = status
    if (detail !== undefined && detail !== '') step.detail = detail
    if (meta && typeof meta === 'object') {
      if (meta.label) step.label = meta.label
      if (meta.type) step.type = meta.type
      if (meta.toolName) step.toolName = meta.toolName
      if (meta.inputSummary) step.inputSummary = meta.inputSummary
      if (meta.outputSummary) step.outputSummary = meta.outputSummary
    }
    emitProgress()
  }

  const removeStep = (step) => {
    if (!step) return
    const idx = turnSteps.indexOf(step)
    if (idx !== -1) {
      turnSteps.splice(idx, 1)
      emitProgress()
    }
  }

  const connectStep = pushStep('Menghubungkan sesi...', 'loading', '', { type: 'status' })

  const mcpServer = await ensureAcpMcpServer()
  const mcpUrl = mcpServer.getEndpointUrl(threadId)
  const mcpHeaders = mcpServer.getAuthHeaders()

  const client = await getOrCreateClientProcess(agentEntry, workspacePath)
  const discoveredMethods = client.getAuthMethods()
  const supportsLogout = client.supportsLogout()
  if (discoveredMethods.length > 0) {
    await updateInstalledAgentAuthMetadata(agentEntry.id, {
      authMethods: discoveredMethods,
      supportsLogout
    }).catch(() => {})
  }

  updateStep(connectStep, 'done', '', { label: 'Menyiapkan sesi...' })

  // Register MCP handler before session/new or session/load because ACP agents
  // immediately invoke initialize + tools/list during session setup.
  const mcpHandler =
    typeof onMcpToolCall === 'function'
      ? registerMcpTurnHandler(threadId, {
          tools: Array.isArray(mcpTools) ? mcpTools : [],
          onToolCall: async (toolName, toolArgs) => {
            finishThinkingStep()
            return await onMcpToolCall(toolName, toolArgs, { pushStep, updateStep })
          }
        })
      : null

  let sessionId = null
  let turnContext = null
  try {
    let sessionResult
    try {
      sessionResult = await client.ensureSession(threadId, existingSessionId, {
        mcpUrl,
        mcpHeaders,
        systemPromptAppend: systemPreamble
      })
    } catch (err) {
      const isAuthRequired = err instanceof AcpError && err.code === 'ACP_AUTH_REQUIRED'
      const savedMethodId = agentEntry?.auth?.authenticated ? agentEntry.auth.methodId : null

      if (isAuthRequired && savedMethodId && !client.authenticatedMethodId) {
        const authStep = pushStep(`Mengautentikasi sesi (${savedMethodId})...`, 'loading', '', {
          type: 'status'
        })
        try {
          await client.authenticate(savedMethodId, { onAuthProgress })
          await updateInstalledAgentAuthMetadata(agentEntry.id, {
            authenticated: true,
            methodId: savedMethodId,
            authenticatedAt: new Date().toISOString(),
            authMethods: discoveredMethods,
            supportsLogout
          }).catch(() => {})
          removeStep(authStep)
          sessionResult = await client.ensureSession(threadId, existingSessionId, {
            mcpUrl,
            mcpHeaders,
            systemPromptAppend: systemPreamble
          })
        } catch (authErr) {
          updateStep(authStep, 'error')
          await updateInstalledAgentAuthMetadata(agentEntry.id, { authenticated: false }).catch(() => {})
          throw authErr
        }
      } else {
        if (isAuthRequired) {
          await updateInstalledAgentAuthMetadata(agentEntry.id, {
            authenticated: false,
            authMethods: discoveredMethods,
            supportsLogout
          }).catch(() => {})
        }
        throw err
      }
    }

    removeStep(connectStep)
    const {
      sessionId: resolvedSessionId,
      isNew,
      supportsSystemPromptAppend,
      catalog
    } = sessionResult
    sessionId = resolvedSessionId
    if (catalog) {
      persistAgentModelsCatalog(agentEntry.id, catalog, { markAuthenticated: true }).catch(() => {})
    }
    await client.applySessionConfig(sessionId, { model, thinkingLevel })

    turnContext = {
      threadId,
      sessionId,
      agentMode: String(agentMode || 'default').toLowerCase(),
      allowNoteCreation: Boolean(allowNoteCreation),
      abortSignal: abortSignal || null,
      onBeforeWorkspaceWrite:
        typeof onBeforeWorkspaceWrite === 'function' ? onBeforeWorkspaceWrite : null,
      trackWorkspaceWrite: typeof trackWorkspaceWrite === 'function' ? trackWorkspaceWrite : null,
      onWorkspaceWrite: () => {
        workspaceModified = true
      },
      onPermissionRequest,
      onUpdate: (params) => {
        const update = params?.update || params
        if (!update || typeof update !== 'object') return

        const kind = update.sessionUpdate || update.type || ''

        if (kind === 'usage_update' || kind === 'usage' || kind === 'token_usage' || update.usage) {
          latestUsage = mergeUsageMetrics(latestUsage, update.usage || update)
          if (kind === 'usage_update' || kind === 'usage' || kind === 'token_usage') {
            emitProgress()
            return
          }
        }

        if (kind === 'agent_message_chunk' || kind === 'agent_message') {
          const piece = extractTextFromUpdateChunk(update)
          if (piece) {
            finishThinkingStep()
            textChunks.push(piece)
            emitProgress()
          }
          return
        }

        if (kind === 'agent_thought_chunk' || kind === 'agent_thought') {
          const thoughtPiece = extractTextFromUpdateChunk(update)
          if (thoughtPiece) {
            thinkingChunks.push(thoughtPiece)
          }
          const lastStep = turnSteps[turnSteps.length - 1]
          if (!thinkingStep || thinkingStep.status !== 'loading') {
            if (
              thinkingChunks.length > 0 &&
              thinkingChunks[thinkingChunks.length - 1] !== '\n\n' &&
              turnSteps.length > 0 &&
              thinkingStep
            ) {
              thinkingChunks.push('\n\n')
            }
            if (!(lastStep && lastStep === thinkingStep && lastStep.status === 'loading')) {
              const label = turnSteps.some(
                (s) => s.type === 'tool' || (s.id && String(s.id).startsWith('acp_tool_'))
              )
                ? 'Melanjutkan penalaran...'
                : 'Sedang berpikir & menganalisis...'
              thinkingStep = pushStep(label, 'loading', '', { type: 'thinking-status' })
              return
            }
          }
          if (thoughtPiece) emitProgress()
          return
        }

        if (kind === 'tool_call' || kind === 'tool_call_update') {
          finishThinkingStep()
          const callId = update.toolCallId || update.id || generateId('tool')
          const mcpMeta = update._meta?.mcp
          const rawTitle = String(update.title || update.name || update.kind || '').trim()
          const rawToolName = String(update.name || update.kind || rawTitle || 'tool').trim()
          const isSiliconMcp =
            mcpMeta?.server === 'silicon_app' ||
            (update._meta?.is_mcp_tool_call && rawTitle.startsWith('silicon_app_')) ||
            ignoredMcpToolCallIds.has(callId)

          if (isSiliconMcp) {
            ignoredMcpToolCallIds.add(callId)
            return
          }
          if (kind === 'tool_call_update' && !toolStepById.has(callId) && !rawTitle) {
            return
          }
          const rawStatus = String(update.status || 'in_progress').toLowerCase()
          const mappedStatus =
            rawStatus === 'completed' || rawStatus === 'done' || rawStatus === 'success'
              ? 'done'
              : rawStatus === 'failed' ||
                  rawStatus === 'error' ||
                  rawStatus === 'cancelled' ||
                  rawStatus === 'canceled'
                ? 'error'
                : 'loading'
          const detail = formatAcpToolDetail(update)
          const inputSummary = summarizeAcpToolInput(update)
          const outputSummary = summarizeAcpToolOutput(update)

          let step = toolStepById.get(callId)
          if (!step) {
            step = {
              id: `acp_tool_${callId}`,
              type: 'tool',
              toolName: rawToolName,
              label: rawTitle || 'Menjalankan alat',
              status: mappedStatus,
              detail,
              ...(inputSummary ? { inputSummary } : {}),
              ...(outputSummary ? { outputSummary } : {})
            }
            toolStepById.set(callId, step)
            turnSteps.push(step)
          } else {
            if (update.title || update.name) step.label = String(update.title || update.name)
            if (update.name || update.kind) step.toolName = String(update.name || update.kind)
            if (detail) step.detail = detail
            if (inputSummary) step.inputSummary = inputSummary
            if (outputSummary) step.outputSummary = outputSummary
            step.status = mappedStatus
          }
          emitProgress()
          return
        }

        if (kind === 'plan' && Array.isArray(update.entries) && update.entries.length > 0) {
          const activeEntry =
            update.entries.find((e) => e.status === 'in_progress') || update.entries[0]
          const hasPending = update.entries.some(
            (e) => e.status === 'in_progress' || e.status === 'pending'
          )
          const doneCount = update.entries.filter(
            (e) => e.status === 'completed' || e.status === 'done'
          ).length
          const planStepId = 'acp_plan_step'
          let planStep = toolStepById.get(planStepId)
          const label = activeEntry?.content
            ? `Rencana: ${String(activeEntry.content).slice(0, 90)}`
            : `Menyusun rencana (${update.entries.length} langkah)`
          const detail = `${doneCount}/${update.entries.length} langkah`
          const planStatus = hasPending ? 'loading' : 'done'
          if (!planStep) {
            planStep = {
              id: planStepId,
              type: 'plan',
              toolName: 'plan',
              label,
              status: planStatus,
              detail
            }
            toolStepById.set(planStepId, planStep)
            turnSteps.push(planStep)
          } else {
            planStep.label = label
            planStep.status = planStatus
            planStep.detail = detail
          }
          emitProgress()
        }
      }
    }
    client.activeTurns.set(sessionId, turnContext)

    const composedText =
      isNew && !supportsSystemPromptAppend && systemPreamble
        ? `${systemPreamble}\n\n---\nPermintaan pelajar:\n${promptText}`
        : promptText

    let promptRes
    try {
      promptRes = await client.sendRequest(
        'session/prompt',
        {
          sessionId,
          prompt: [{ type: 'text', text: composedText }]
        },
        240000
      )
    } catch (promptErr) {
      if (promptErr?.code === 'ACP_SESSION_WAITING_PERMISSION') {
        await cancelActiveAcpTurn(agentEntry.id, workspacePath, threadId).catch(() => {})
      }
      throw promptErr
    }

    finishThinkingStep()
    removeStep(connectStep)
    for (const s of turnSteps) {
      if (s.status === 'loading') s.status = 'done'
    }

    const finalSteps = turnSteps.filter(
      (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
    )
    if (promptRes?.usage) {
      latestUsage = mergeUsageMetrics(latestUsage, promptRes.usage)
    }
    const finalText = textChunks.join('').trim()
    const finalThinking = thinkingChunks.join('').trim()
    return {
      sessionId,
      text: finalText,
      thinking: finalThinking,
      steps: finalSteps,
      stopReason: promptRes?.stopReason || 'end_turn',
      workspaceModified,
      ...(latestUsage ? { usage: latestUsage } : {})
    }
  } finally {
    if (mcpHandler) {
      unregisterMcpTurnHandler(threadId, mcpHandler)
    }
    if (sessionId && turnContext && client.activeTurns.get(sessionId) === turnContext) {
      client.activeTurns.delete(sessionId)
    }
    if (ephemeralSession) {
      client.disposeSession(threadId)
      clearMcpThreadCatalog(threadId)
    }
  }
}

import { shell } from 'electron'
import { readAppSettings, setActiveAcpAgentId } from '../settingsService.js'
import {
  createTopicCreationThread,
  setThreadAgent,
  getOrCreateTopicThread,
  readThread,
  listWorkspaceThreads,
  deleteWorkspaceThread,
  renameWorkspaceThread,
  sendChatMessage,
  cancelActiveChatTurn,
  answerPendingQuestion,
  confirmAndLinkTopicFromThread,
  detectAvailableModels,
  appendCodingReviewToThread
} from '../aiChatService.js'
import {
  fetchAcpRegistry,
  listInstalledAcpAgents,
  installAcpAgent,
  cancelAcpInstall,
  uninstallAcpAgent,
  setAcpAgentEnabled,
  saveAcpAgentEnv,
  testAcpAgentConnection,
  fetchAcpAgentModels,
  setAcpAgentPreferredModel,
  authenticateAcpAgent,
  cancelAcpAuthentication,
  logoutAcpAgent,
  resolveAcpPermission,
  cancelActiveAcpTurn
} from '../acpService.js'
import { parseSafeExternalUrl } from './windowManager.js'
import { assertAuthorizedWorkspacePath } from './workspaceState.js'

export function registerAiAndAcpIpc({ ipcMain, windowManager, aiWorkspaceCallbacks }) {
  const broadcastAcpAgentsUpdated = (installed) => {
    if (!Array.isArray(installed)) return
    windowManager.broadcastToWindows('acp:agents-updated', installed)
  }

  const broadcastAcpInstallProgress = (progressPayload) => {
    windowManager.broadcastToWindows('acp:install-progress', progressPayload)
  }

  const broadcastActiveSettings = (appSettings) => {
    windowManager.broadcastToWindows('settings:applied', { appSettings })
  }

  const broadcastAcpAuthProgress = (authPayload) => {
    windowManager.broadcastToWindows('acp:auth-progress', authPayload)
  }

  ipcMain.handle('ai:list-models', async () => {
    return await detectAvailableModels()
  })

  ipcMain.handle('ai:create-thread', async (_event, payload) => {
    const {
      workspacePath,
      model,
      thinkingLevel,
      initialTitle,
      externalAgentId,
      mode,
      codingContext
    } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await createTopicCreationThread(wsPath, {
      model,
      thinkingLevel,
      initialTitle,
      externalAgentId,
      mode,
      codingContext
    })
  })

  ipcMain.handle('ai:set-thread-agent', async (_event, payload) => {
    const { workspacePath, threadId, externalAgentId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await setThreadAgent({ workspacePath: wsPath, threadId, externalAgentId })
  })

  ipcMain.handle('ai:get-topic-thread', async (_event, payload) => {
    const { workspacePath, topicName, model, thinkingLevel, fieldNodes, externalAgentId } =
      payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await getOrCreateTopicThread(wsPath, topicName, {
      model,
      thinkingLevel,
      fieldNodes,
      externalAgentId
    })
  })

  ipcMain.handle('ai:get-thread', async (_event, payload) => {
    const { workspacePath, threadId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await readThread(wsPath, threadId)
  })

  ipcMain.handle('ai:list-threads', async (_event, payload) => {
    const rawWs = typeof payload === 'string' ? payload : payload?.workspacePath
    const wsPath = assertAuthorizedWorkspacePath(rawWs)
    return await listWorkspaceThreads(wsPath)
  })

  ipcMain.handle('ai:delete-thread', async (_event, payload) => {
    const { workspacePath, threadId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await deleteWorkspaceThread(wsPath, threadId)
  })

  ipcMain.handle('ai:rename-thread', async (_event, payload) => {
    const { workspacePath, threadId, title } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await renameWorkspaceThread(wsPath, threadId, title)
  })

  ipcMain.handle('ai:send-message', async (event, payload) => {
    const {
      workspacePath: rawWs,
      threadId,
      topicName,
      messageText,
      mentions,
      model,
      thinkingLevel,
      agentMode,
      externalAgentId,
      codingContext
    } = payload || {}
    const workspacePath = assertAuthorizedWorkspacePath(rawWs)
    return await sendChatMessage({
      workspacePath,
      threadId,
      topicName,
      messageText,
      mentions,
      model,
      thinkingLevel,
      agentMode,
      externalAgentId,
      codingContext,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: broadcastAcpAuthProgress
    })
  })

  ipcMain.handle('ai:answer-question', async (event, payload) => {
    const {
      workspacePath: rawWs,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      workingProcess,
      agentMode,
      model,
      thinkingLevel,
      externalAgentId
    } = payload || {}
    const workspacePath = assertAuthorizedWorkspacePath(rawWs)
    return await answerPendingQuestion({
      workspacePath,
      threadId,
      toolCallId,
      answerText,
      answerKey,
      workingProcess,
      agentMode,
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks: aiWorkspaceCallbacks,
      onProgress: (progressPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:chat-progress', progressPayload)
        }
      },
      onPermissionRequest: (permPayload) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:acp-permission-request', permPayload)
        }
      },
      onAuthProgress: broadcastAcpAuthProgress
    })
  })

  ipcMain.handle('ai:cancel-turn', async (_event, payload) => {
    const { workspacePath: rawWs, threadId, agentId } = payload || {}
    const workspacePath = assertAuthorizedWorkspacePath(rawWs, { allowNull: true })
    const results = []
    if (threadId) {
      results.push(cancelActiveChatTurn(workspacePath, threadId))
    }
    if (agentId && workspacePath) {
      try {
        results.push(await cancelActiveAcpTurn(agentId, workspacePath, threadId))
      } catch {
        // Ignore ACP cancellation errors
      }
    }
    return { ok: results.some((r) => r?.ok || r?.cancelled), results }
  })

  ipcMain.handle('ai:confirm-topic-plan', async (_event, payload) => {
    const { workspacePath: rawWs, threadId, fieldNameOverride, model, thinkingLevel, agentMode } =
      payload || {}
    const workspacePath = assertAuthorizedWorkspacePath(rawWs)
    return await confirmAndLinkTopicFromThread({
      workspacePath,
      threadId,
      fieldNameOverride,
      model,
      thinkingLevel,
      agentMode,
      workspaceCallbacks: aiWorkspaceCallbacks
    })
  })

  ipcMain.handle('ai:append-coding-review', async (_event, payload) => {
    const {
      workspacePath: rawWs,
      threadId,
      codingContext,
      runResult,
      review,
      aiError,
      model,
      thinkingLevel,
      externalAgentId,
      usage
    } = payload || {}
    const workspacePath = assertAuthorizedWorkspacePath(rawWs)
    return await appendCodingReviewToThread({
      workspacePath,
      threadId,
      codingContext,
      runResult,
      review,
      aiError,
      model,
      thinkingLevel,
      externalAgentId,
      usage
    })
  })

  ipcMain.handle('acp:open-registry-tab', () => {
    if (windowManager.focusMainWindowForTab()) {
      windowManager.getMainWindow().webContents.send('acp:open-registry-tab')
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('acp:fetch-registry', async (_event, payload) => {
    const { registryUrlOverride = '', forceRefresh = false } = payload || {}
    return await fetchAcpRegistry({ registryUrlOverride, forceRefresh })
  })

  ipcMain.handle('acp:list-installed', async () => {
    return await listInstalledAcpAgents()
  })

  ipcMain.handle('acp:install', async (_event, agentManifest) => {
    const res = await installAcpAgent(agentManifest, {
      onProgress: broadcastAcpInstallProgress
    })
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:cancel-install', (_event, agentId) => {
    return cancelAcpInstall(agentId)
  })

  ipcMain.handle('acp:set-active-agent', async (_event, agentId = null) => {
    const appSettings = await setActiveAcpAgentId(agentId || null)
    broadcastActiveSettings(appSettings)
    return {
      ok: true,
      activeAgentId: appSettings?.ai?.acp?.activeAgentId || null,
      appSettings
    }
  })

  ipcMain.handle('acp:uninstall', async (_event, agentId) => {
    const res = await uninstallAcpAgent(agentId)
    const currentSettings = await readAppSettings()
    if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
      const nextSettings = await setActiveAcpAgentId(null)
      broadcastActiveSettings(nextSettings)
    }
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:set-enabled', async (_event, payload) => {
    const { agentId, enabled } = payload || {}
    const res = await setAcpAgentEnabled(agentId, enabled)
    if (!enabled) {
      const currentSettings = await readAppSettings()
      if (currentSettings?.ai?.acp?.activeAgentId === agentId) {
        const nextSettings = await setActiveAcpAgentId(null)
        broadcastActiveSettings(nextSettings)
      }
    }
    broadcastAcpAgentsUpdated(res.installed)
    return res
  })

  ipcMain.handle('acp:save-env', async (_event, payload) => {
    const { agentId, customEnv } = payload || {}
    const res = await saveAcpAgentEnv(agentId, customEnv)
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:test-agent', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
    const res = await testAcpAgentConnection(agentId, wsPath)
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:list-models', async (_event, payload) => {
    const { agentId, workspacePath = null, forceRefresh = false } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
    const res = await fetchAcpAgentModels({
      agentId,
      workspacePath: wsPath,
      forceRefresh: Boolean(forceRefresh)
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:set-preferred-model', async (_event, payload) => {
    const { agentId, model, thinkingLevel } = payload || {}
    const res = await setAcpAgentPreferredModel(agentId, { model, thinkingLevel })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:authenticate', async (_event, payload) => {
    const {
      agentId,
      methodId = 'oauth-personal',
      workspacePath = null,
      forceRelogin = false
    } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
    const res = await authenticateAcpAgent({
      agentId,
      methodId,
      workspacePath: wsPath,
      forceRelogin,
      onAuthProgress: broadcastAcpAuthProgress
    })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:cancel-auth', (_event, agentId) => {
    return cancelAcpAuthentication(agentId)
  })

  ipcMain.handle('acp:logout', async (_event, payload) => {
    const { agentId, workspacePath = null } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
    const res = await logoutAcpAgent({ agentId, workspacePath: wsPath })
    if (res?.installed) {
      broadcastAcpAgentsUpdated(res.installed)
    }
    return res
  })

  ipcMain.handle('acp:open-auth-url', async (_event, rawUrl) => {
    const safeUrl = parseSafeExternalUrl(rawUrl)
    if (!safeUrl) {
      return { ok: false, message: 'URL autentikasi tidak valid.' }
    }
    await shell.openExternal(safeUrl)
    return { ok: true }
  })

  ipcMain.handle('acp:respond-permission', async (_event, payload) => {
    const { requestId, outcome, optionId } = payload || {}
    return resolveAcpPermission(requestId, { outcome, optionId })
  })

  ipcMain.handle('acp:cancel-turn', async (_event, payload) => {
    const { agentId, workspacePath, threadId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await cancelActiveAcpTurn(agentId, wsPath, threadId)
  })
}

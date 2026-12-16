export function subscribeChatIpcEvents({
  getActiveThreadId,
  getScrollContainer,
  getExpectedAuthAgentId,
  onStreamFlush,
  onPermissionRequest,
  onAuthProgress,
  scrollToBottom
}) {
  let pendingStreamPayload = null
  let streamRafId = null

  const flushStreamPayload = () => {
    streamRafId = null
    const payload = pendingStreamPayload
    pendingStreamPayload = null
    const threadId = getActiveThreadId()
    if (!payload || !threadId || payload.threadId !== threadId) return

    const container = getScrollContainer()
    const wasNearBottom = container
      ? container.scrollHeight - container.scrollTop - container.clientHeight <= 80
      : false

    onStreamFlush(payload)
    if (wasNearBottom) scrollToBottom(false)
  }

  const unsubProgress = window.api?.ai?.onProgress?.((payload) => {
    if (!payload) return
    const threadId = getActiveThreadId()
    if (threadId && payload.threadId === threadId) {
      pendingStreamPayload = payload
      if (streamRafId === null) streamRafId = requestAnimationFrame(flushStreamPayload)
    }
  })

  const unsubPermission = window.api?.acp?.onPermissionRequest?.((payload) => {
    if (!payload) return
    const threadId = getActiveThreadId()
    if (!threadId || !payload.threadId || payload.threadId === threadId) {
      onPermissionRequest(payload)
    }
  })

  const unsubAuthProgress = window.api?.acp?.onAuthProgress?.((payload) => {
    if (!payload) return
    const expectedAgentId = getExpectedAuthAgentId()
    if (payload.agentId && expectedAgentId && payload.agentId !== expectedAgentId) return
    if (
      payload.status === 'authenticated' ||
      payload.status === 'cancelled' ||
      payload.status === 'error'
    ) {
      onAuthProgress(null)
    } else {
      onAuthProgress(payload)
      scrollToBottom()
    }
  })

  return () => {
    if (streamRafId !== null) {
      cancelAnimationFrame(streamRafId)
      streamRafId = null
    }
    pendingStreamPayload = null
    unsubProgress?.()
    unsubPermission?.()
    unsubAuthProgress?.()
  }
}

export async function requestCancelTurn({ workspacePath, threadId, activeAcpAgentId }) {
  if (window.api?.ai?.cancelTurn) {
    return await window.api.ai.cancelTurn({
      workspacePath,
      threadId,
      agentId: activeAcpAgentId || null
    })
  }
  if (activeAcpAgentId && window.api?.acp?.cancelTurn) {
    return await window.api.acp.cancelTurn({
      agentId: activeAcpAgentId,
      workspacePath,
      threadId
    })
  }
  return null
}

export async function runAcpAuthentication({
  targetAgentId,
  methodId,
  workspacePath,
  savedRetryPayload,
  getActiveError,
  setActiveError,
  setIsAuthenticating,
  setAuthProgress,
  onRefreshModels,
  onFetchExternalAgentModels,
  onRetryPayload
}) {
  setIsAuthenticating(true)
  setAuthProgress({
    agentId: targetAgentId,
    methodId,
    status: 'starting',
    authUrl: null,
    message: 'Memulai proses autentikasi agen...'
  })
  try {
    const res = await window.api?.acp?.authenticate({
      agentId: targetAgentId,
      methodId,
      workspacePath
    })
    if (res?.ok) {
      setAuthProgress(null)
      setIsAuthenticating(false)
      onRefreshModels()
      onFetchExternalAgentModels(targetAgentId, true)
      setActiveError(null)
      if (savedRetryPayload) {
        await onRetryPayload(savedRetryPayload)
      }
      return
    }
    if (!res?.cancelled) {
      setActiveError({
        ...(getActiveError() || {}),
        code: res?.code || 'ACP_AUTH_REQUIRED',
        agentId: targetAgentId,
        message: res?.message || 'Gagal melakukan autentikasi agen.',
        needsSettings: true,
        retryPayload: savedRetryPayload
      })
    }
  } catch (err) {
    setActiveError({
      ...(getActiveError() || {}),
      code: 'ACP_AUTH_REQUIRED',
      agentId: targetAgentId,
      message: err?.message || 'Gagal melakukan autentikasi agen.',
      needsSettings: true,
      retryPayload: savedRetryPayload
    })
  } finally {
    setIsAuthenticating(false)
    setAuthProgress(null)
  }
}

export async function runSelectExternalAgent({
  nextId,
  targetWs,
  targetThreadId,
  opSeq,
  getThreadOpSeq,
  getWorkspacePath,
  getActiveThreadId,
  getSelectedExternalAgentId,
  isBusy,
  setActiveThread,
  onThreadsUpdated,
  onFetchExternalAgentModels
}) {
  try {
    await window.api?.acp?.setActiveAgent?.(nextId)
  } catch {
    // Ignore outside Electron runtime.
  }
  if (
    targetThreadId &&
    targetWs &&
    !isBusy() &&
    opSeq === getThreadOpSeq() &&
    getWorkspacePath() === targetWs &&
    getActiveThreadId() === targetThreadId
  ) {
    try {
      const updated = await window.api?.ai?.setThreadAgent?.({
        workspacePath: targetWs,
        threadId: targetThreadId,
        externalAgentId: nextId
      })
      if (
        updated?.id &&
        opSeq === getThreadOpSeq() &&
        getWorkspacePath() === targetWs &&
        getActiveThreadId() === targetThreadId
      ) {
        setActiveThread(updated)
        onThreadsUpdated()
      }
    } catch {
      // Ignore outside Electron runtime.
    }
  }
  if (nextId && getSelectedExternalAgentId() === nextId) {
    onFetchExternalAgentModels(nextId, false)
  }
}

export async function runConfirmTopicPlan({
  targetWs,
  targetThreadId,
  fieldNameOverride,
  model,
  thinkingLevel,
  agentMode,
  opSeq,
  getThreadOpSeq,
  getWorkspacePath,
  getActiveThreadId,
  setActiveError,
  setIsConfirmingPlan,
  setActiveThread,
  onThreadsUpdated,
  onWorkspaceDataUpdated,
  scrollToBottom
}) {
  setActiveError(null)
  setIsConfirmingPlan(true)
  try {
    const res = await window.api?.ai?.confirmTopicPlan({
      workspacePath: targetWs,
      threadId: targetThreadId,
      fieldNameOverride,
      model,
      thinkingLevel,
      agentMode
    })
    if (
      opSeq !== getThreadOpSeq() ||
      getWorkspacePath() !== targetWs ||
      getActiveThreadId() !== targetThreadId
    ) {
      return
    }
    if (res?.thread) {
      setActiveThread(res.thread)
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
    if (opSeq !== getThreadOpSeq() || getWorkspacePath() !== targetWs) return
    setActiveError({
      code: 'CONFIRM_ERROR',
      provider: '',
      message: err?.message || 'Gagal membuat bidang dari rencana pembelajaran.',
      needsSettings: false
    })
  } finally {
    if (opSeq === getThreadOpSeq()) setIsConfirmingPlan(false)
  }
}

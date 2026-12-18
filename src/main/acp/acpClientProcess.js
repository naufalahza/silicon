import { resolve } from 'path'
import {
  canonicalizeAcpThinkingKey,
  extractAcpSessionCatalog,
  findAcpConfigOptionMatch
} from '../utils/acpCatalog.js'
import { AcpError, normalizeAuthMethodsList } from './acpAgentStore.js'
import {
  extractAuthUrlFromText,
  spawnAcpSubprocess,
  handleAgentReadTextFile,
  handleAgentWriteTextFile,
  handleAgentPermissionRequest
} from './acpClientHandlers.js'

export const ACTIVE_CLIENTS = new Map()
export const PENDING_PERMISSIONS = new Map()

export class AcpClientProcess {
  constructor(agentEntry, workspacePath) {
    this.agent = agentEntry
    this.workspacePath = workspacePath
    this.clientKey = `${agentEntry.id}::${resolve(workspacePath)}`
    this.proc = null
    this.nextRpcId = 1
    this.pendingRpc = new Map()
    this.stdoutBuffer = ''
    this.stderrLines = []
    this.initialized = false
    this.initPromise = null
    this.initializeResult = null
    this.authenticatedMethodId = null
    this.sessions = new Map()
    this.sessionConfigs = new Map()
    this.sessionModels = new Map()
    this.sessionMeta = new Map()
    this.lastSessionCatalog = null
    this.activeTurns = new Map()
    this.activeAuthContext = null
  }

  _resolveTurnContext(sessionId) {
    if (sessionId && this.activeTurns.has(sessionId)) {
      return this.activeTurns.get(sessionId)
    }
    if (this.activeTurns.size === 1) {
      return this.activeTurns.values().next().value
    }
    return null
  }

  disposeSession(threadId) {
    const sessionId = this.sessions.get(threadId)
    this.sessions.delete(threadId)
    if (sessionId) {
      this.sessionConfigs.delete(sessionId)
      this.sessionModels.delete(sessionId)
      this.sessionMeta.delete(sessionId)
      this.activeTurns.delete(sessionId)
    }
  }

  getAuthMethods() {
    return normalizeAuthMethodsList(this.initializeResult?.authMethods)
  }

  supportsLogout() {
    const authCap = this.initializeResult?.agentCapabilities?.auth
    return Boolean(authCap && typeof authCap === 'object' && 'logout' in authCap)
  }

  _inspectLogForAuthUrl(text) {
    if (!this.activeAuthContext) return
    const url = extractAuthUrlFromText(text)
    if (url && url !== this.activeAuthContext.authUrl) {
      this.activeAuthContext.authUrl = url
      this.activeAuthContext.onAuthProgress?.({
        agentId: this.agent.id,
        agentName: this.agent.name,
        methodId: this.activeAuthContext.methodId,
        status: 'waiting_browser',
        authUrl: url,
        message: 'Tautan login Google tersedia. Jika browser tidak terbuka otomatis, klik tombol buka di bawah.'
      })
    }
  }

  isAlive() {
    return Boolean(this.proc && !this.proc.killed && this.proc.exitCode === null)
  }

  async ensureInitialized() {
    if (this.initialized && this.isAlive()) {
      return this.initializeResult
    }
    if (this.initPromise) {
      return await this.initPromise
    }

    const initTask = (async () => {
      this.kill()
      this.proc = spawnAcpSubprocess(this.agent, this.workspacePath)
      this.stdoutBuffer = ''
      this.stderrLines = []

      this.proc.stdout.setEncoding('utf-8')
      this.proc.stdout.on('data', (chunk) => this._handleStdoutChunk(chunk))

      this.proc.stderr.setEncoding('utf-8')
      this.proc.stderr.on('data', (chunk) => {
        const lines = String(chunk)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
        for (const l of lines) {
          this.stderrLines.push(l)
          if (this.stderrLines.length > 25) this.stderrLines.shift()
          this._inspectLogForAuthUrl(l)
        }
      })

      this.proc.on('error', (err) => {
        this._rejectAllPending(
          new AcpError(
            `Gagal menjalankan proses agen "${this.agent.name}": ${err?.message || 'error tidak diketahui'}.`,
            { code: 'SPAWN_ERROR', agentName: this.agent.name, needsSettings: true }
          )
        )
      })

      this.proc.on('exit', (code, signal) => {
        this.initialized = false
        const stderrSummary = this.stderrLines.slice(-4).join(' | ')
        this._rejectAllPending(
          new AcpError(
            `Proses agen "${this.agent.name}" berhenti tak terduga (kode: ${code ?? signal ?? 'unknown'}).${stderrSummary ? ` Detail: ${stderrSummary}` : ''}`,
            { code: 'PROCESS_EXITED', agentName: this.agent.name, needsSettings: true }
          )
        )
      })

      const initRes = await this.sendRequest(
        'initialize',
        {
          protocolVersion: 1,
          clientCapabilities: {
            fs: {
              readTextFile: true,
              writeTextFile: true
            }
          },
          clientInfo: {
            name: 'silicon',
            title: 'Silicon',
            version: '0.1.0'
          }
        },
        90000
      )

      this.initialized = true
      this.initializeResult = initRes || {}
      return this.initializeResult
    })()

    this.initPromise = initTask
    try {
      return await initTask
    } finally {
      if (this.initPromise === initTask) {
        this.initPromise = null
      }
    }
  }

  _rejectAllPending(error) {
    for (const [, entry] of this.pendingRpc.entries()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this.pendingRpc.clear()

    const activeThreadIds = new Set()
    for (const ctx of this.activeTurns.values()) {
      if (ctx?.threadId) activeThreadIds.add(ctx.threadId)
    }
    for (const [reqId, perm] of PENDING_PERMISSIONS.entries()) {
      if (perm.clientKey === this.clientKey || activeThreadIds.has(perm.threadId)) {
        PENDING_PERMISSIONS.delete(reqId)
        perm.resolve({ outcome: 'cancelled' })
      }
    }
  }

  _writeJsonRpc(payload) {
    if (!this.isAlive() || !this.proc.stdin.writable) {
      throw new AcpError(`Koneksi ke agen "${this.agent.name}" sudah terputus.`, {
        code: 'PIPE_CLOSED',
        agentName: this.agent.name
      })
    }
    this.proc.stdin.write(`${JSON.stringify(payload)}\n`, 'utf-8')
  }

  sendRequest(method, params = {}, timeoutMs = 180000) {
    return new Promise((resolvePromise, rejectPromise) => {
      const id = this.nextRpcId++
      const timer = setTimeout(() => {
        this.pendingRpc.delete(id)
        rejectPromise(
          new AcpError(
            `Permintaan "${method}" ke agen "${this.agent.name}" melebihi batas waktu (${Math.round(timeoutMs / 1000)} detik).`,
            { code: 'RPC_TIMEOUT', agentName: this.agent.name }
          )
        )
      }, timeoutMs)

      this.pendingRpc.set(id, { resolve: resolvePromise, reject: rejectPromise, timer })
      try {
        this._writeJsonRpc({ jsonrpc: '2.0', id, method, params })
      } catch (err) {
        clearTimeout(timer)
        this.pendingRpc.delete(id)
        rejectPromise(err)
      }
    })
  }

  sendNotification(method, params = {}) {
    try {
      this._writeJsonRpc({ jsonrpc: '2.0', method, params })
    } catch {
      // Pipe already closed
    }
  }

  _handleStdoutChunk(chunk) {
    this.stdoutBuffer += chunk
    let nlIdx
    while ((nlIdx = this.stdoutBuffer.indexOf('\n')) !== -1) {
      const rawLine = this.stdoutBuffer.slice(0, nlIdx).trim()
      this.stdoutBuffer = this.stdoutBuffer.slice(nlIdx + 1)
      if (!rawLine) continue

      let msg
      try {
        msg = JSON.parse(rawLine)
      } catch {
        // Some CLIs print brief non-JSON logs before ready; retain for diagnostics
        this.stderrLines.push(rawLine.slice(0, 200))
        if (this.stderrLines.length > 25) this.stderrLines.shift()
        this._inspectLogForAuthUrl(rawLine)
        continue
      }

      this._dispatchMessage(msg)
    }
  }

  async _dispatchMessage(msg) {
    if (!msg || typeof msg !== 'object') return

    if (msg.id !== undefined && msg.method === undefined) {
      const pending = this.pendingRpc.get(msg.id)
      if (!pending) return
      this.pendingRpc.delete(msg.id)
      clearTimeout(pending.timer)

      if (msg.error) {
        const errCode = msg.error.code
        const errMsg = msg.error.message || 'Agen mengembalikan galat JSON-RPC.'
        const isWaitingPermission =
          /waiting for a permission or question answer|running prompt is waiting/i.test(errMsg)
        const isAuth =
          !isWaitingPermission &&
          (errCode === -32000 ||
            /auth|login|api.?key|credential|unauthorized|token/i.test(errMsg))
        const authMethods = Array.isArray(this.initializeResult?.authMethods)
          ? this.initializeResult.authMethods
          : []
        const friendlyMessage = isWaitingPermission
          ? `Sesi agen "${this.agent.name}" masih tertahan menunggu respons izin atau jawaban pertanyaan dari permintaan sebelumnya, meskipun dialog permintaan tool atau izin tidak muncul di layar. Klik "Coba Lagi" untuk membatalkan proses yang tertahan dan mengirim ulang pesanmu.`
          : isAuth
            ? `Agen "${this.agent.name}" memerlukan autentikasi: ${errMsg}${authMethods.length > 0 ? ` (Metode: ${authMethods.map((m) => m.name || m.id).join(', ')})` : ''}`
            : `Galat dari agen "${this.agent.name}": ${errMsg}`
        pending.reject(
          new AcpError(friendlyMessage, {
            code: isWaitingPermission
              ? 'ACP_SESSION_WAITING_PERMISSION'
              : isAuth
                ? 'ACP_AUTH_REQUIRED'
                : 'ACP_RPC_ERROR',
            agentId: this.agent.id,
            agentName: this.agent.name,
            needsSettings: isAuth,
            authMethods: normalizeAuthMethodsList(authMethods)
          })
        )
      } else {
        pending.resolve(msg.result)
      }
      return
    }

    if (msg.method && msg.id === undefined) {
      if (msg.method === 'session/update') {
        const turnCtx = this._resolveTurnContext(msg.params?.sessionId)
        if (turnCtx?.onUpdate) {
          turnCtx.onUpdate(msg.params || {})
        }
      }
      return
    }

    if (msg.method && msg.id !== undefined) {
      try {
        const result = await this._handleAgentRequest(msg.method, msg.params || {})
        this._writeJsonRpc({ jsonrpc: '2.0', id: msg.id, result })
      } catch (err) {
        this._writeJsonRpc({
          jsonrpc: '2.0',
          id: msg.id,
          error: {
            code: err?.rpcCode || -32603,
            message: err?.message || 'Gagal menangani permintaan klien ACP.'
          }
        })
      }
    }
  }

  async _handleAgentRequest(method, params) {
    if (method === 'fs/read_text_file') {
      return await handleAgentReadTextFile(this.workspacePath, params)
    }

    if (method === 'fs/write_text_file') {
      const turnCtx = this._resolveTurnContext(params.sessionId)
      return await handleAgentWriteTextFile(this.workspacePath, turnCtx, params)
    }

    if (method === 'session/request_permission') {
      const turnCtx = this._resolveTurnContext(params.sessionId)
      return await handleAgentPermissionRequest({
        agent: this.agent,
        clientKey: this.clientKey,
        turnCtx,
        params,
        pendingPermissions: PENDING_PERMISSIONS
      })
    }

    const unsupportedErr = new Error(`Metode klien "${method}" belum didukung.`)
    unsupportedErr.rpcCode = -32601
    throw unsupportedErr
  }

  async ensureSession(
    threadId,
    existingSessionId = null,
    { mcpUrl = null, mcpHeaders = [], systemPromptAppend = '' } = {}
  ) {
    await this.ensureInitialized()
    const supportsSystemPromptAppend = Boolean(
      this.initializeResult?.agentCapabilities?._meta?.antigravity?.systemPrompt?.append
    )
    const mcpServers = mcpUrl
      ? [
          {
            name: 'silicon_app',
            type: 'http',
            url: mcpUrl,
            headers: Array.isArray(mcpHeaders) ? mcpHeaders : []
          }
        ]
      : []

    const cached = this.sessions.get(threadId)
    if (cached) {
      return { sessionId: cached, isNew: false, supportsSystemPromptAppend }
    }

    if (existingSessionId && this.initializeResult?.agentCapabilities?.loadSession) {
      try {
        const loadRes = await this.sendRequest(
          'session/load',
          { sessionId: existingSessionId, cwd: this.workspacePath, mcpServers },
          20000
        )
        if (Array.isArray(loadRes?.configOptions)) {
          this.sessionConfigs.set(existingSessionId, loadRes.configOptions)
        }
        if (loadRes?.models && typeof loadRes.models === 'object') {
          this.sessionModels.set(existingSessionId, loadRes.models)
        }
        if (loadRes?._meta && typeof loadRes._meta === 'object') {
          this.sessionMeta.set(existingSessionId, loadRes._meta)
        }
        const catalog = extractAcpSessionCatalog(loadRes)
        if (catalog) this.lastSessionCatalog = catalog
        this.sessions.set(threadId, existingSessionId)
        return { sessionId: existingSessionId, isNew: false, supportsSystemPromptAppend, catalog }
      } catch {
        // Fall through to session/new when persisted session no longer exists on agent
      }
    }

    const sessionParams = { cwd: this.workspacePath, mcpServers }
    if (supportsSystemPromptAppend && systemPromptAppend) {
      sessionParams._meta = {
        antigravity: {
          systemPrompt: {
            append: systemPromptAppend
          }
        }
      }
    }

    const res = await this.sendRequest('session/new', sessionParams, 30000)
    const sessionId = res?.sessionId || res?.session_id
    if (!sessionId) {
      throw new AcpError(`Agen "${this.agent.name}" tidak mengembalikan sessionId saat session/new.`, {
        code: 'NO_SESSION_ID',
        agentName: this.agent.name
      })
    }

    if (Array.isArray(res?.configOptions)) {
      this.sessionConfigs.set(sessionId, res.configOptions)
    }
    if (res?.models && typeof res.models === 'object') {
      this.sessionModels.set(sessionId, res.models)
    }
    if (res?._meta && typeof res._meta === 'object') {
      this.sessionMeta.set(sessionId, res._meta)
    }
    const catalog = extractAcpSessionCatalog(res)
    if (catalog) this.lastSessionCatalog = catalog
    this.sessions.set(threadId, sessionId)
    return { sessionId, isNew: true, supportsSystemPromptAppend, catalog }
  }

  async applySessionConfig(sessionId, { model = '', thinkingLevel = '' } = {}) {
    const configOptions = this.sessionConfigs.get(sessionId) || []
    const sessionModels = this.sessionModels.get(sessionId) || null
    const catalog = this.lastSessionCatalog

    const modelCfg =
      configOptions.find((c) => String(c?.category || '').toLowerCase() === 'model') ||
      configOptions.find((c) => ['model', 'model_id'].includes(String(c?.id || '').toLowerCase())) ||
      null

    const thinkingCfg =
      configOptions.find((c) => String(c?.category || '').toLowerCase() === 'thought_level') ||
      configOptions.find((c) =>
        ['thinking_level', 'thinkinglevel', 'thinking', 'reasoning_effort'].includes(
          String(c?.id || '').toLowerCase()
        )
      ) ||
      null

    const desiredModelStr = String(model || '').trim()
    const desiredThinkingStr = String(thinkingLevel || '').trim()
    const thinkingKey = canonicalizeAcpThinkingKey(desiredThinkingStr)
    const thinkingMissingInConfig =
      Boolean(thinkingKey) &&
      (!thinkingCfg || !findAcpConfigOptionMatch(thinkingCfg, desiredThinkingStr, { isThinking: true }))

    let handledViaSetModel = false
    const availableModelsList = Array.isArray(sessionModels?.availableModels)
      ? sessionModels.availableModels
      : []

    if (availableModelsList.length > 0 && desiredModelStr) {
      const catalogEntry = catalog?.models?.find(
        (m) =>
          m.id.toLowerCase() === desiredModelStr.toLowerCase() ||
          m.name.toLowerCase() === desiredModelStr.toLowerCase()
      )
      const variantCandidateId =
        thinkingKey && catalogEntry?.variantIds?.[thinkingKey]
          ? catalogEntry.variantIds[thinkingKey]
          : ''

      const exactModelMatch = availableModelsList.find((m) => {
        const mid = String(m?.modelId || m?.id || '').toLowerCase()
        const mname = String(m?.name || '').toLowerCase()
        return mid === desiredModelStr.toLowerCase() || mname === desiredModelStr.toLowerCase()
      })

      const targetModelId =
        (thinkingMissingInConfig && variantCandidateId) ||
        (!modelCfg && (variantCandidateId || exactModelMatch?.modelId || exactModelMatch?.id)) ||
        (exactModelMatch && !modelCfg ? exactModelMatch.modelId || exactModelMatch.id : '')

      if (targetModelId && targetModelId !== sessionModels?.currentModelId) {
        try {
          await this.sendRequest('session/set_model', { sessionId, modelId: targetModelId }, 10000)
          if (sessionModels) sessionModels.currentModelId = targetModelId
          handledViaSetModel = true
        } catch {
          // Fall back to standard configOptions if set_model is unsupported
        }
      }
    }

    if (handledViaSetModel || !Array.isArray(configOptions) || configOptions.length === 0) {
      return
    }

    const applyConfig = async (cfg, desiredValue, isThinking = false) => {
      if (!cfg || !desiredValue) return
      const matched = findAcpConfigOptionMatch(cfg, desiredValue, { isThinking })
      if (!matched || matched.value === cfg.currentValue) return
      try {
        const updated = await this.sendRequest(
          'session/set_config_option',
          { sessionId, configId: cfg.id, value: matched.value },
          10000
        )
        if (Array.isArray(updated?.configOptions)) {
          this.sessionConfigs.set(sessionId, updated.configOptions)
        } else {
          cfg.currentValue = matched.value
        }
      } catch {
        // Ignore unsupported config options on this session
      }
    }

    await applyConfig(modelCfg, desiredModelStr, false)
    await applyConfig(thinkingCfg, desiredThinkingStr, true)
  }

  async authenticate(
    methodId = 'oauth-personal',
    { forceRelogin = false, onAuthProgress = () => {}, timeoutMs = 300000 } = {}
  ) {
    onAuthProgress({
      agentId: this.agent.id,
      agentName: this.agent.name,
      methodId,
      status: 'starting',
      authUrl: null,
      message: `Memulai server ACP ${this.agent.name}...`
    })

    await this.ensureInitialized()
    const authMethods = this.getAuthMethods()
    const supportsLogout = this.supportsLogout()

    if (authMethods.length > 0 && !authMethods.some((m) => m.id === methodId)) {
      throw new AcpError(
        `Agen "${this.agent.name}" tidak mendukung metode autentikasi "${methodId}". Metode tersedia: ${authMethods.map((m) => m.id).join(', ')}.`,
        {
          code: 'AUTH_METHOD_UNSUPPORTED',
          agentId: this.agent.id,
          agentName: this.agent.name,
          needsSettings: true,
          authMethods
        }
      )
    }

    if (forceRelogin && supportsLogout) {
      onAuthProgress({
        agentId: this.agent.id,
        agentName: this.agent.name,
        methodId,
        status: 'starting',
        authUrl: null,
        message: 'Menghapus sesi login sebelumnya...'
      })
      try {
        await this.sendRequest('logout', {}, 25000)
      } catch {
        // No previous login session to clear
      }
      this.authenticatedMethodId = null
      this.sessions.clear()
    }

    this.activeAuthContext = { methodId, authUrl: null, onAuthProgress }

    onAuthProgress({
      agentId: this.agent.id,
      agentName: this.agent.name,
      methodId,
      status: 'waiting_browser',
      authUrl: null,
      message:
        methodId === 'oauth-personal'
          ? 'Membuka login akun Google di browser... Selesaikan proses masuk di browser Anda.'
          : `Menjalankan autentikasi pada ${this.agent.name}...`
    })

    try {
      await this.sendRequest('authenticate', { methodId }, timeoutMs)
      this.authenticatedMethodId = methodId
      onAuthProgress({
        agentId: this.agent.id,
        agentName: this.agent.name,
        methodId,
        status: 'authenticated',
        authUrl: null,
        message: `Berhasil masuk ke ${this.agent.name}.`
      })
      return {
        ok: true,
        methodId,
        authMethods,
        supportsLogout,
        agentInfo: this.initializeResult?.agentInfo || {}
      }
    } catch (err) {
      onAuthProgress({
        agentId: this.agent.id,
        agentName: this.agent.name,
        methodId,
        status: err?.code === 'AUTH_CANCELLED' ? 'cancelled' : 'error',
        authUrl: null,
        message: err?.message || `Autentikasi ${methodId} gagal.`
      })
      throw err
    } finally {
      this.activeAuthContext = null
    }
  }

  async logout() {
    await this.ensureInitialized()
    if (this.supportsLogout()) {
      await this.sendRequest('logout', {}, 25000)
    }
    this.authenticatedMethodId = null
    this.sessions.clear()
  }

  kill() {
    this._rejectAllPending(
      new AcpError(`Koneksi ke agen "${this.agent.name}" dihentikan.`, {
        code: 'CLIENT_KILLED',
        agentId: this.agent.id,
        agentName: this.agent.name
      })
    )
    if (this.proc) {
      try {
        this.proc.kill()
      } catch {
        // Process already exited
      }
      this.proc = null
    }
    this.initialized = false
    this.initPromise = null
    this.authenticatedMethodId = null
    this.activeAuthContext = null
    this.activeTurns.clear()
    this.sessions.clear()
    this.sessionConfigs.clear()
    this.sessionModels.clear()
    this.sessionMeta.clear()
    this.lastSessionCatalog = null
  }
}

export async function getOrCreateClientProcess(agentEntry, workspacePath) {
  const key = `${agentEntry.id}::${resolve(workspacePath)}`
  let client = ACTIVE_CLIENTS.get(key)
  if (!client || !client.isAlive()) {
    client = new AcpClientProcess(agentEntry, workspacePath)
    ACTIVE_CLIENTS.set(key, client)
  }
  await client.ensureInitialized()
  return client
}

export async function terminateClientsForAgent(agentId) {
  for (const [key, client] of ACTIVE_CLIENTS.entries()) {
    if (key.startsWith(`${agentId}::`)) {
      client.kill()
      ACTIVE_CLIENTS.delete(key)
    }
  }
}

export function resolveAcpPermission(requestId, { outcome = 'cancelled', optionId = null } = {}) {
  const entry = PENDING_PERMISSIONS.get(requestId)
  if (!entry) return { ok: false, message: 'Permintaan izin sudah tidak aktif.' }
  PENDING_PERMISSIONS.delete(requestId)
  entry.resolve({ outcome, optionId })
  return { ok: true }
}

export async function cancelActiveAcpTurn(agentId, workspacePath, threadId) {
  const key = `${agentId}::${resolve(workspacePath)}`
  const client = ACTIVE_CLIENTS.get(key)
  if (!client || !client.isAlive()) return { ok: false }

  const sessionId = client.sessions.get(threadId)
  if (sessionId) {
    client.sendNotification('session/cancel', { sessionId })
  }
  for (const [reqId, perm] of PENDING_PERMISSIONS.entries()) {
    if (perm.threadId === threadId) {
      PENDING_PERMISSIONS.delete(reqId)
      perm.resolve({ outcome: 'cancelled' })
    }
  }
  return { ok: true }
}

export function disposeAllClientsAndPermissions() {
  for (const [, client] of ACTIVE_CLIENTS.entries()) {
    client.kill()
  }
  ACTIVE_CLIENTS.clear()
  for (const [, perm] of PENDING_PERMISSIONS.entries()) {
    perm.resolve({ outcome: 'cancelled' })
  }
  PENDING_PERMISSIONS.clear()
}

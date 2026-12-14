import { app, net, safeStorage } from 'electron'
import { join, resolve, relative, basename, extname, sep } from 'path'
import fs from 'fs/promises'
import { existsSync, createWriteStream } from 'fs'
import { spawn, execFile } from 'child_process'
import { promisify } from 'util'
import crypto from 'crypto'
import { readAppSettings } from './settingsService.js'
import { resolveSafeWorkspacePath, resolveSafeSubpath, resolveSafeSubpathSync } from './utils/pathGuard.js'
import {
  assertSafeHttpsUrl,
  fetchSafeHttpsWithRedirects,
  sanitizeRegistryEnv,
  assertValidCliPackageName,
  assertSafeCliArgs,
  resolveWindowsCliInvocationSync,
  inspectArchiveBeforeExtract,
  assertNoSymlinksInDirectory
} from './utils/acpSecurity.js'
import {
  ensureAcpMcpServer,
  registerMcpTurnHandler,
  unregisterMcpTurnHandler,
  isRegisteredMcpTool,
  disposeAcpMcpServer
} from './acpMcpBridge.js'
import { withFileLock, writeFileAtomic, writeJsonAtomic } from './utils/atomicFile.js'

const execFileAsync = promisify(execFile)

export const DEFAULT_ACP_REGISTRY_URL =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
const DEFAULT_ACP_REGISTRY_ICON_BASE = 'https://cdn.agentclientprotocol.com/registry/v1/latest'

function resolveAcpAgentIconUrl(agentId, explicitIcon = '', cachedById = null) {
  const direct = String(explicitIcon || '').trim()
  if (direct) return direct
  const cleanId = String(agentId || '').trim()
  if (!cleanId) return ''
  const cached = cachedById?.get?.(cleanId)?.icon
  if (cached) return String(cached).trim()
  return `${DEFAULT_ACP_REGISTRY_ICON_BASE}/${encodeURIComponent(cleanId)}.svg`
}

const ACTIVE_CLIENTS = new Map() // key: `${agentId}::${workspacePath}` -> AcpClientProcess
const PENDING_PERMISSIONS = new Map() // key: permissionRequestId -> { resolve, reject, sessionId, threadId }
const ACTIVE_AUTH_SESSIONS = new Map() // key: agentId -> { cancel: () => void, methodId: string }
const ACTIVE_INSTALL_ABORT = new Map() // key: agentId -> AbortController
const INFLIGHT_MODEL_FETCHES = new Map() // key: agentId -> Promise

function getHttpFetch() {
  if (app?.isReady?.() && typeof net?.fetch === 'function') {
    return net.fetch.bind(net)
  }
  return fetch
}

export class AcpError extends Error {
  constructor(
    message,
    { code = 'ACP_ERROR', agentId = '', agentName = '', needsSettings = false, authMethods = [] } = {}
  ) {
    super(message)
    this.name = 'AcpError'
    this.code = code
    this.agentId = agentId
    this.agentName = agentName
    this.needsSettings = needsSettings
    this.authMethods = authMethods
  }
}

function generateId(prefix = 'acp') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function getAcpRootDir() {
  return join(app.getPath('userData'), 'acp')
}

function getInstalledIndexPath() {
  return join(getAcpRootDir(), 'installed.json')
}

function getRegistryCachePath() {
  return join(getAcpRootDir(), 'registry-cache.json')
}

function getAgentInstallDir(agentId, version = 'latest') {
  const safeId = String(agentId || '').replace(/[^a-zA-Z0-9_-]/g, '')
  const safeVer = String(version || 'latest').replace(/[^a-zA-Z0-9._-]/g, '')
  return join(getAcpRootDir(), 'agents', safeId, safeVer)
}

export function getCurrentPlatformTargets() {
  const p = process.platform
  const a = process.arch
  if (p === 'win32') {
    return a === 'arm64' ? ['windows-aarch64', 'windows-x86_64'] : ['windows-x86_64']
  }
  if (p === 'darwin') {
    return a === 'arm64' ? ['darwin-aarch64', 'darwin-x86_64'] : ['darwin-x86_64']
  }
  if (p === 'linux') {
    return a === 'arm64'
      ? ['linux-aarch64', 'linux-aarch64-musl']
      : ['linux-x86_64', 'linux-x86_64-musl']
  }
  return []
}

function pickPreferredDistribution(agent) {
  const dist = agent?.distribution || {}
  const targets = getCurrentPlatformTargets()

  if (dist.binary && typeof dist.binary === 'object') {
    for (const target of targets) {
      if (dist.binary[target]?.archive && dist.binary[target]?.cmd) {
        return {
          type: 'binary',
          target,
          spec: dist.binary[target]
        }
      }
    }
  }

  if (dist.npx?.package) {
    return {
      type: 'npx',
      target: 'node',
      spec: dist.npx
    }
  }

  if (dist.uvx?.package) {
    return {
      type: 'uvx',
      target: 'python-uv',
      spec: dist.uvx
    }
  }

  return null
}

async function readInstalledStore() {
  const filePath = getInstalledIndexPath()
  if (!existsSync(filePath)) return {}
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf-8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function encryptCustomEnvMap(rawEnv = {}) {
  const cleanEnv = sanitizeRegistryEnv(rawEnv)
  const keys = Object.keys(cleanEnv)
  if (keys.length === 0) {
    return { cleanEnv: {}, customEnvEncrypted: null }
  }
  if (!safeStorage?.isEncryptionAvailable?.()) {
    throw new Error(
      'Enkripsi sistem OS tidak tersedia. Variabel lingkungan agen tidak dapat disimpan secara aman.'
    )
  }
  const encryptedValues = {}
  for (const k of keys) {
    encryptedValues[k] = safeStorage.encryptString(cleanEnv[k]).toString('base64')
  }
  return {
    cleanEnv,
    customEnvEncrypted: {
      encrypted: true,
      values: encryptedValues
    }
  }
}

function decryptCustomEnvMap(entry) {
  if (!entry || typeof entry !== 'object') return {}
  const enc = entry.customEnvEncrypted
  if (enc && enc.encrypted === true && enc.values && typeof enc.values === 'object') {
    if (!safeStorage?.isEncryptionAvailable?.()) return {}
    const decrypted = {}
    for (const [k, b64] of Object.entries(enc.values)) {
      try {
        decrypted[k] = safeStorage.decryptString(Buffer.from(String(b64), 'base64'))
      } catch {
        // Lewati entri yang tidak dapat didekripsi
      }
    }
    return sanitizeRegistryEnv(decrypted)
  }
  return sanitizeRegistryEnv(entry.customEnv)
}

function toPublicInstalledAgent(entry, cachedById = null) {
  if (!entry || typeof entry !== 'object') return entry
  const { customEnvEncrypted: _hidden, ...rest } = entry
  return {
    ...rest,
    icon: resolveAcpAgentIconUrl(entry.id, entry.icon, cachedById),
    customEnv: decryptCustomEnvMap(entry)
  }
}

async function writeInstalledStore(store) {
  const filePath = getInstalledIndexPath()
  return await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, store, { mode: 0o600 })
    return store
  })
}

async function readRegistryCache() {
  const filePath = getRegistryCachePath()
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8'))
  } catch {
    return null
  }
}

async function writeRegistryCache(data) {
  const filePath = getRegistryCachePath()
  await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, { fetchedAt: new Date().toISOString(), ...data })
  })
}

export async function listInstalledAcpAgents() {
  const store = await readInstalledStore()
  const entries = Object.values(store)
  let cachedById = null
  if (entries.some((a) => !a?.icon)) {
    const cached = await readRegistryCache()
    if (Array.isArray(cached?.agents)) {
      cachedById = new Map(cached.agents.map((a) => [a.id, a]))
    }
  }
  return entries
    .map((a) => toPublicInstalledAgent(a, cachedById))
    .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, 'id'))
}

export async function listEnabledAcpAgents() {
  const all = await listInstalledAcpAgents()
  return all.filter((a) => a.enabled !== false)
}

export async function getInstalledAcpAgentById(agentId) {
  if (!agentId) return null
  const cleanId = String(agentId).trim().toLowerCase()
  const all = await listInstalledAcpAgents()
  return all.find((a) => String(a.id || '').toLowerCase() === cleanId) || null
}

export async function getInstalledAcpAgentBySelection(selectionName) {
  if (!selectionName) return null
  const clean = String(selectionName).trim()
  const lower = clean.toLowerCase()
  const all = await listInstalledAcpAgents()

  // Cocokkan baik melalui format "acp:<id>", nama persis, atau "<Name> (ACP)"
  for (const agent of all) {
    const idLower = String(agent.id || '').toLowerCase()
    const nameLower = String(agent.name || '').toLowerCase()
    if (
      lower === `acp:${idLower}` ||
      lower === nameLower ||
      lower === `${nameLower} (acp)` ||
      lower === idLower
    ) {
      return agent
    }
  }
  return null
}

/**
 * Mengambil katalog agen eksternal langsung dari ACP Registry resmi (atau URL kustom di Setelan)
 */
export async function fetchAcpRegistry({ registryUrlOverride = '', forceRefresh = false } = {}) {
  const appSettings = await readAppSettings()
  let registryUrl = String(
    registryUrlOverride || appSettings?.ai?.acp?.registryUrl || DEFAULT_ACP_REGISTRY_URL
  ).trim()

  try {
    registryUrl = assertSafeHttpsUrl(registryUrl, 'URL ACP Registry')
  } catch (urlErr) {
    throw new AcpError(urlErr?.message || 'URL ACP Registry wajib menggunakan HTTPS yang aman.', {
      code: 'INVALID_REGISTRY_URL',
      needsSettings: true
    })
  }

  let registryData = null
  let fromCache = false
  let fetchError = null

  if (!forceRefresh) {
    const cached = await readRegistryCache()
    if (cached && cached.registryUrl === registryUrl && Array.isArray(cached.agents)) {
      const ageMs = Date.now() - new Date(cached.fetchedAt || 0).getTime()
      if (ageMs < 10 * 60 * 1000) {
        registryData = cached
        fromCache = true
      }
    }
  }

  if (!registryData) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const httpFetch = getHttpFetch()
      const res = await fetchSafeHttpsWithRedirects(httpFetch, registryUrl, {
        signal: controller.signal,
        label: 'URL ACP Registry',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Silicon/0.1.0'
        }
      })
      if (!res.ok) {
        throw new Error(`Registry mengembalikan status HTTP ${res.status}.`)
      }
      const parsed = await res.json()
      if (!Array.isArray(parsed?.agents)) {
        throw new Error('Format JSON ACP Registry tidak valid (kolom agents tidak ditemukan).')
      }
      registryData = {
        registryUrl,
        version: parsed.version || '1.0.0',
        agents: parsed.agents,
        fetchedAt: new Date().toISOString()
      }
      await writeRegistryCache(registryData)
    } catch (err) {
      fetchError =
        err?.name === 'AbortError'
          ? 'Permintaan ke ACP Registry habis waktu (timeout). Periksa koneksi internet Anda.'
          : err?.message || 'Tidak dapat menjangkau ACP Registry.'
      // Zero-fallback: jangan menyembunyikan galat, namun tetap kembalikan daftar terpasang lokal agar bisa dikelola
      const installed = await listInstalledAcpAgents()
      return {
        ok: false,
        error: fetchError,
        registryUrl,
        version: null,
        fromCache: false,
        agents: [],
        installed
      }
    } finally {
      clearTimeout(timer)
    }
  }

  const installedStore = await readInstalledStore()
  let storeUpdated = false
  for (const agent of registryData.agents) {
    const resolvedIcon = resolveAcpAgentIconUrl(agent.id, agent.icon)
    if (installedStore[agent.id] && !installedStore[agent.id].icon && resolvedIcon) {
      installedStore[agent.id].icon = resolvedIcon
      storeUpdated = true
    }
  }
  if (storeUpdated) {
    await writeInstalledStore(installedStore)
  }
  const enrichedAgents = registryData.agents.map((agent) => {
    const preferred = pickPreferredDistribution(agent)
    const installedEntry = installedStore[agent.id] || null
    const distTypes = Object.keys(agent.distribution || {})

    return {
      id: agent.id,
      name: agent.name || agent.id,
      version: agent.version || '0.0.0',
      description: agent.description || '',
      authors: Array.isArray(agent.authors) ? agent.authors : [],
      license: agent.license || '',
      licenseUrl: agent.license_url || '',
      website: agent.website || '',
      repository: agent.repository || '',
      icon: resolveAcpAgentIconUrl(agent.id, agent.icon),
      distribution: agent.distribution || {},
      availableDistributions: distTypes,
      supported: Boolean(preferred),
      preferredDistribution: preferred ? preferred.type : null,
      preferredTarget: preferred ? preferred.target : null,
      installed: Boolean(installedEntry),
      enabled: installedEntry ? installedEntry.enabled !== false : false,
      installedVersion: installedEntry?.version || null,
      hasUpdate: Boolean(installedEntry && agent.version && installedEntry.version !== agent.version),
      installedInfo: installedEntry
    }
  })

  return {
    ok: true,
    error: null,
    registryUrl,
    version: registryData.version || '1.0.0',
    fetchedAt: registryData.fetchedAt || null,
    fromCache,
    agents: enrichedAgents,
    installed: Object.values(installedStore)
  }
}

async function checkCliRuntimeAvailable(toolName) {
  const cleanTool = String(toolName || '').trim().toLowerCase()
  if (cleanTool !== 'npx' && cleanTool !== 'uvx') return false
  try {
    if (process.platform === 'win32') {
      const invocation = resolveWindowsCliInvocationSync(cleanTool, ['--version'])
      await execFileAsync(invocation.file, invocation.args, {
        timeout: 6000,
        windowsHide: true
      })
    } else {
      await execFileAsync(cleanTool, ['--version'], { timeout: 6000 })
    }
    return true
  } catch {
    return false
  }
}

async function findExecutableRecursive(dirPath, expectedBasename, depth = 0) {
  if (depth > 3 || !existsSync(dirPath)) return null
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  const targetLower = expectedBasename.toLowerCase()
  for (const entry of entries) {
    const full = join(dirPath, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === targetLower) {
      return full
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = await findExecutableRecursive(join(dirPath, entry.name), expectedBasename, depth + 1)
      if (found) return found
    }
  }
  return null
}

async function extractArchiveFile(archivePath, destDir) {
  const lower = archivePath.toLowerCase()
  await inspectArchiveBeforeExtract(archivePath)
  await fs.mkdir(destDir, { recursive: true })

  try {
    if (lower.endsWith('.zip')) {
      if (process.platform === 'win32') {
        try {
          await execFileAsync('tar', ['-xf', archivePath, '-C', destDir], {
            timeout: 60000,
            windowsHide: true
          })
        } catch {
          await execFileAsync(
            'powershell.exe',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              'Expand-Archive -LiteralPath $env:SILICON_ARCHIVE_PATH -DestinationPath $env:SILICON_DEST_DIR -Force'
            ],
            {
              timeout: 60000,
              windowsHide: true,
              env: {
                ...process.env,
                SILICON_ARCHIVE_PATH: archivePath,
                SILICON_DEST_DIR: destDir
              }
            }
          )
        }
      } else {
        await execFileAsync('unzip', ['-o', archivePath, '-d', destDir], { timeout: 60000 })
      }
    } else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
      await execFileAsync('tar', ['-xzf', archivePath, '-C', destDir], {
        timeout: 60000,
        windowsHide: true
      })
    } else if (lower.endsWith('.tar.bz2') || lower.endsWith('.tbz2')) {
      await execFileAsync('tar', ['-xjf', archivePath, '-C', destDir], {
        timeout: 60000,
        windowsHide: true
      })
    } else {
      throw new Error(`Format arsip tidak didukung: ${basename(archivePath)}`)
    }

    await assertNoSymlinksInDirectory(destDir)
  } catch (err) {
    await fs.rm(destDir, { recursive: true, force: true }).catch(() => {})
    throw err
  }
}

async function downloadFileWithActivityTimeout(
  url,
  destPath,
  { agentId = '', agentName = '', expectedSha256 = '', abortController = null, onProgress = () => {} } = {}
) {
  const controller = abortController || new AbortController()
  let abortReason = ''

  const CONNECT_TIMEOUT_MS = 30000
  const STALL_TIMEOUT_MS = 45000
  const MAX_DOWNLOAD_MS = 30 * 60 * 1000

  let connectTimer = setTimeout(() => {
    abortReason = 'connect_timeout'
    controller.abort()
  }, CONNECT_TIMEOUT_MS)

  let stallTimer = null
  const resetStallTimer = () => {
    if (stallTimer) clearTimeout(stallTimer)
    stallTimer = setTimeout(() => {
      abortReason = 'stall_timeout'
      controller.abort()
    }, STALL_TIMEOUT_MS)
  }

  const maxTimer = setTimeout(() => {
    abortReason = 'max_timeout'
    controller.abort()
  }, MAX_DOWNLOAD_MS)

  let writeStream = null
  try {
    onProgress({
      agentId,
      stage: 'connecting',
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 0
    })

    const httpFetch = getHttpFetch()
    const res = await fetchSafeHttpsWithRedirects(httpFetch, url, {
      signal: controller.signal,
      label: 'URL unduhan paket agen',
      headers: { 'User-Agent': 'Silicon/0.1.0' }
    })

    clearTimeout(connectTimer)
    connectTimer = null

    if (!res.ok) {
      throw new Error(`Gagal mengunduh paket agen (HTTP ${res.status}).`)
    }

    const contentLengthHeader = res.headers.get('content-length')
    const totalBytes = contentLengthHeader ? Number(contentLengthHeader) || 0 : 0
    const hash = crypto.createHash('sha256')
    writeStream = createWriteStream(destPath)

    let downloadedBytes = 0
    let lastEmitAt = 0

    const writeChunk = (chunkBuf) =>
      new Promise((resolveWrite, rejectWrite) => {
        const onErr = (e) => rejectWrite(e)
        writeStream.once('error', onErr)
        const ok = writeStream.write(chunkBuf, (err) => {
          writeStream.removeListener('error', onErr)
          if (err) rejectWrite(err)
        })
        if (ok) {
          writeStream.removeListener('error', onErr)
          resolveWrite()
        } else {
          writeStream.once('drain', () => {
            writeStream.removeListener('error', onErr)
            resolveWrite()
          })
        }
      })

    resetStallTimer()

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value && value.byteLength > 0) {
          resetStallTimer()
          const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength)
          hash.update(buf)
          await writeChunk(buf)
          downloadedBytes += buf.byteLength

          const now = Date.now()
          if (now - lastEmitAt >= 180 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
            lastEmitAt = now
            onProgress({
              agentId,
              stage: 'downloading',
              downloadedBytes,
              totalBytes,
              percent: totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : null
            })
          }
        }
      }
    } else {
      const buf = Buffer.from(await res.arrayBuffer())
      resetStallTimer()
      hash.update(buf)
      await writeChunk(buf)
      downloadedBytes = buf.byteLength
      onProgress({
        agentId,
        stage: 'downloading',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100
      })
    }

    await new Promise((resolveFinish, rejectFinish) => {
      writeStream.once('error', rejectFinish)
      writeStream.end(() => resolveFinish())
    })
    writeStream = null

    // Verifikasi integritas SHA-256 jika tersedia pada Registry
    if (expectedSha256 && typeof expectedSha256 === 'string') {
      onProgress({
        agentId,
        stage: 'verifying',
        downloadedBytes,
        totalBytes: totalBytes || downloadedBytes,
        percent: 100
      })
      const computed = hash.digest('hex').toLowerCase()
      if (computed !== expectedSha256.trim().toLowerCase()) {
        throw new Error(
          `Verifikasi integritas SHA-256 gagal untuk ${agentName || agentId}. Pemasangan dibatalkan demi keamanan.`
        )
      }
    }
  } catch (err) {
    if (writeStream) {
      try {
        writeStream.destroy()
      } catch {
        // Abaikan
      }
    }
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      if (abortReason === 'connect_timeout') {
        throw new Error('Server unduhan paket agen tidak merespons dalam 30 detik.')
      }
      if (abortReason === 'stall_timeout') {
        throw new Error('Unduhan paket agen terhenti (tidak ada data diterima selama 45 detik).')
      }
      if (abortReason === 'max_timeout') {
        throw new Error('Unduhan paket agen melebihi batas waktu maksimal.')
      }
      throw new Error('Pemasangan paket agen dibatalkan.')
    }
    throw new Error(err?.message || 'Gagal mengunduh binary agen.')
  } finally {
    if (connectTimer) clearTimeout(connectTimer)
    if (stallTimer) clearTimeout(stallTimer)
    clearTimeout(maxTimer)
  }
}

export function cancelAcpInstall(agentId) {
  const controller = ACTIVE_INSTALL_ABORT.get(agentId)
  if (!controller) return { ok: false }
  ACTIVE_INSTALL_ABORT.delete(agentId)
  controller.abort()
  return { ok: true }
}

/**
 * Memasang agen eksternal dari manifest ACP Registry (mendukung binary, npx, dan uvx)
 */
export async function installAcpAgent(agentManifest, { onProgress = () => {} } = {}) {
  if (!agentManifest || !agentManifest.id) {
    throw new Error('Manifest agen ACP tidak valid.')
  }

  const preferred = pickPreferredDistribution(agentManifest)
  if (!preferred) {
    throw new Error(
      `Agen "${agentManifest.name || agentManifest.id}" tidak memiliki paket distribusi yang kompatibel dengan sistem operasi ini (${process.platform}/${process.arch}).`
    )
  }

  // Hentikan sesi aktif lama jika sedang memperbarui agen yang sama
  await terminateClientsForAgent(agentManifest.id)

  const version = agentManifest.version || 'latest'
  const installDir = getAgentInstallDir(agentManifest.id, version)
  let launchSpec = null

  if (preferred.type === 'binary') {
    const { archive, cmd, args = [], sha256 = '', env = {} } = preferred.spec
    await fs.rm(installDir, { recursive: true, force: true })
    await fs.mkdir(installDir, { recursive: true })

    const urlPath = new URL(archive).pathname
    const archiveName = basename(urlPath) || `${agentManifest.id}.bin`
    const isArchive = /\.(zip|tar\.gz|tgz|tar\.bz2|tbz2)$/i.test(archiveName)

    const downloadTarget = isArchive
      ? join(installDir, archiveName)
      : join(installDir, basename(String(cmd).replace(/^\.[/\\]/, '')) || archiveName)

    const prevAbort = ACTIVE_INSTALL_ABORT.get(agentManifest.id)
    if (prevAbort) prevAbort.abort()
    const abortController = new AbortController()
    ACTIVE_INSTALL_ABORT.set(agentManifest.id, abortController)

    try {
      await downloadFileWithActivityTimeout(archive, downloadTarget, {
        agentId: agentManifest.id,
        agentName: agentManifest.name || agentManifest.id,
        expectedSha256: sha256,
        abortController,
        onProgress
      })
    } catch (err) {
      await fs.rm(installDir, { recursive: true, force: true }).catch(() => {})
      throw err
    } finally {
      if (ACTIVE_INSTALL_ABORT.get(agentManifest.id) === abortController) {
        ACTIVE_INSTALL_ABORT.delete(agentManifest.id)
      }
    }

    if (isArchive) {
      onProgress({
        agentId: agentManifest.id,
        stage: 'extracting',
        downloadedBytes: 0,
        totalBytes: 0,
        percent: 100
      })
      const extractDir = join(installDir, 'bin')
      try {
        await extractArchiveFile(downloadTarget, extractDir)
      } finally {
        await fs.rm(downloadTarget, { force: true }).catch(() => {})
      }

      const normalizedCmd = String(cmd || '').replace(/^\.[/\\]/, '')
      let resolvedExe = null
      try {
        resolvedExe = await resolveSafeSubpath(extractDir, normalizedCmd, { allowRoot: false })
      } catch {
        resolvedExe = null
      }
      if (!resolvedExe || !existsSync(resolvedExe)) {
        const fallbackExe = await findExecutableRecursive(extractDir, basename(normalizedCmd))
        if (fallbackExe) {
          resolvedExe = await resolveSafeSubpath(extractDir, fallbackExe, { allowRoot: false })
        }
      }
      if (!resolvedExe || !existsSync(resolvedExe)) {
        await fs.rm(installDir, { recursive: true, force: true }).catch(() => {})
        throw new Error(`Executable "${cmd}" tidak ditemukan di dalam arsip yang diekstrak.`)
      }
      if (process.platform !== 'win32') {
        await fs.chmod(resolvedExe, 0o755).catch(() => {})
      }

      launchSpec = {
        type: 'binary',
        command: resolvedExe,
        args: assertSafeCliArgs(args),
        env: sanitizeRegistryEnv(env),
        installDir
      }
    } else {
      const safeBinaryTarget = await resolveSafeSubpath(installDir, downloadTarget, { allowRoot: false })
      if (process.platform !== 'win32') {
        await fs.chmod(safeBinaryTarget, 0o755).catch(() => {})
      }
      launchSpec = {
        type: 'binary',
        command: safeBinaryTarget,
        args: assertSafeCliArgs(args),
        env: sanitizeRegistryEnv(env),
        installDir
      }
    }
  } else if (preferred.type === 'npx') {
    const hasNpx = await checkCliRuntimeAvailable('npx')
    if (!hasNpx) {
      throw new Error(
        `Agen "${agentManifest.name}" menggunakan distribusi npx, tetapi Node.js / npx tidak ditemukan di PATH sistem Anda.`
      )
    }
    const { package: pkg, args = [], env = {} } = preferred.spec
    const safePkg = assertValidCliPackageName(pkg, 'npx')
    const safeArgs = assertSafeCliArgs(args, { disallowShellMeta: process.platform === 'win32' })
    launchSpec = {
      type: 'npx',
      package: safePkg,
      command: 'npx',
      args: ['-y', safePkg, ...safeArgs],
      env: sanitizeRegistryEnv(env)
    }
  } else if (preferred.type === 'uvx') {
    const hasUvx = await checkCliRuntimeAvailable('uvx')
    if (!hasUvx) {
      throw new Error(
        `Agen "${agentManifest.name}" menggunakan distribusi uvx, tetapi runtime uv / uvx tidak ditemukan di PATH sistem Anda.`
      )
    }
    const { package: pkg, args = [], env = {} } = preferred.spec
    const safePkg = assertValidCliPackageName(pkg, 'uvx')
    const safeArgs = assertSafeCliArgs(args, { disallowShellMeta: process.platform === 'win32' })
    launchSpec = {
      type: 'uvx',
      package: safePkg,
      command: 'uvx',
      args: [safePkg, ...safeArgs],
      env: sanitizeRegistryEnv(env)
    }
  }

  const store = await readInstalledStore()
  const existing = store[agentManifest.id]
  store[agentManifest.id] = {
    id: agentManifest.id,
    name: agentManifest.name || agentManifest.id,
    version,
    description: agentManifest.description || '',
    icon: agentManifest.icon || '',
    website: agentManifest.website || '',
    repository: agentManifest.repository || '',
    license: agentManifest.license || '',
    distributionType: preferred.type,
    launchSpec,
    enabled: true,
    ...(existing?.customEnvEncrypted
      ? { customEnvEncrypted: existing.customEnvEncrypted }
      : existing?.customEnv && Object.keys(existing.customEnv).length > 0
        ? { customEnv: sanitizeRegistryEnv(existing.customEnv) }
        : {}),
    auth: existing?.auth || {
      authenticated: false,
      methodId: null,
      authenticatedAt: null,
      authMethods: [],
      supportsLogout: false
    },
    installedAt: new Date().toISOString()
  }

  await writeInstalledStore(store)
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentManifest.id]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function uninstallAcpAgent(agentId) {
  if (!agentId) throw new Error('ID agen ACP tidak valid.')
  await terminateClientsForAgent(agentId)

  const store = await readInstalledStore()
  const entry = store[agentId]
  if (entry?.launchSpec?.installDir && existsSync(entry.launchSpec.installDir)) {
    await fs.rm(entry.launchSpec.installDir, { recursive: true, force: true }).catch(() => {})
  }
  const safeId = String(agentId).replace(/[^a-zA-Z0-9_-]/g, '')
  const agentRoot = join(getAcpRootDir(), 'agents', safeId)
  if (existsSync(agentRoot)) {
    await fs.rm(agentRoot, { recursive: true, force: true }).catch(() => {})
  }

  delete store[agentId]
  await writeInstalledStore(store)
  return {
    ok: true,
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function setAcpAgentEnabled(agentId, enabled) {
  const store = await readInstalledStore()
  if (!store[agentId]) {
    throw new Error('Agen ACP belum terpasang.')
  }
  store[agentId].enabled = Boolean(enabled)
  if (!enabled) {
    await terminateClientsForAgent(agentId)
  }
  await writeInstalledStore(store)
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentId]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function saveAcpAgentEnv(agentId, customEnv = {}) {
  const store = await readInstalledStore()
  if (!store[agentId]) {
    throw new Error('Agen ACP belum terpasang.')
  }
  const { customEnvEncrypted } = encryptCustomEnvMap(customEnv)
  delete store[agentId].customEnv
  if (customEnvEncrypted) {
    store[agentId].customEnvEncrypted = customEnvEncrypted
  } else {
    delete store[agentId].customEnvEncrypted
  }
  delete store[agentId].modelsCatalog
  await writeInstalledStore(store)
  // Restart proses aktif agar env baru segera berlaku
  await terminateClientsForAgent(agentId)
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentId]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

function normalizeAuthMethodsList(rawMethods) {
  if (!Array.isArray(rawMethods)) return []
  return rawMethods
    .filter((m) => m && (m.id || m.methodId))
    .map((m) => ({
      id: String(m.id || m.methodId),
      name: String(m.name || m.id || m.methodId),
      description: String(m.description || '')
    }))
}

async function updateInstalledAgentAuthMetadata(agentId, patch = {}) {
  if (!agentId) return null
  const store = await readInstalledStore()
  if (!store[agentId]) return null
  const prev = store[agentId].auth || {}
  store[agentId].auth = {
    authenticated: prev.authenticated === true,
    methodId: prev.methodId || null,
    authenticatedAt: prev.authenticatedAt || null,
    authMethods: Array.isArray(prev.authMethods) ? prev.authMethods : [],
    supportsLogout: Boolean(prev.supportsLogout),
    ...patch
  }
  await writeInstalledStore(store)
  return {
    agent: store[agentId],
    installed: Object.values(store)
  }
}

function extractAuthUrlFromText(text) {
  if (!text) return null
  const matches = String(text).match(/https?:\/\/[^\s"'<>)\]]+/gi)
  if (!matches || matches.length === 0) return null
  const preferred = matches.find((u) =>
    /accounts\.google\.com|oauth|auth|login|antigravity|googleapis/i.test(u)
  )
  return (preferred || matches[0]).replace(/[.,;:]+$/, '')
}

// =============================================================================
// ACP JSON-RPC 2.0 OVER STDIO CLIENT RUNTIME
// =============================================================================

function spawnAcpSubprocess(agentEntry, cwd) {
  const spec = agentEntry.launchSpec
  if (!spec || !spec.command) {
    throw new AcpError(`Konfigurasi peluncuran agen "${agentEntry.name}" rusak. Pasang ulang dari ACP Registry.`, {
      code: 'INVALID_LAUNCH_SPEC',
      agentName: agentEntry.name,
      needsSettings: true
    })
  }

  const env = {
    ...process.env,
    ...sanitizeRegistryEnv(spec.env),
    ...sanitizeRegistryEnv(decryptCustomEnvMap(agentEntry))
  }

  const spawnOpts = {
    cwd: cwd && existsSync(cwd) ? cwd : app.getPath('home'),
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true
  }

  if (spec.type === 'binary') {
    let safeCommand = spec.command
    if (spec.installDir) {
      safeCommand = resolveSafeSubpathSync(spec.installDir, spec.command, { allowRoot: false })
    }
    if (!existsSync(safeCommand)) {
      throw new AcpError(
        `File binary agen "${agentEntry.name}" tidak ditemukan di disk. Silakan pasang ulang melalui Setelan AI → Agen Eksternal (ACP Registry).`,
        {
          code: 'BINARY_MISSING',
          agentName: agentEntry.name,
          needsSettings: true
        }
      )
    }
    return spawn(safeCommand, assertSafeCliArgs(spec.args || []), spawnOpts)
  }

  const safeRuntime = String(spec.command || '').trim().toLowerCase()
  if (safeRuntime !== 'npx' && safeRuntime !== 'uvx') {
    throw new AcpError(`Runtime peluncuran agen "${agentEntry.name}" tidak diizinkan.`, {
      code: 'INVALID_LAUNCH_SPEC',
      agentName: agentEntry.name,
      needsSettings: true
    })
  }

  const validatedArgs = assertSafeCliArgs(spec.args || [], {
    disallowShellMeta: process.platform === 'win32'
  })

  if (process.platform === 'win32') {
    const invocation = resolveWindowsCliInvocationSync(safeRuntime, validatedArgs)
    return spawn(invocation.file, invocation.args, spawnOpts)
  }

  return spawn(safeRuntime, validatedArgs, spawnOpts)
}

async function isPathInsideWorkspace(workspacePath, requestedPath) {
  if (!workspacePath || !requestedPath) {
    return { allowed: false, resolved: null, reason: 'Path tidak valid.' }
  }
  try {
    const canonical = await resolveSafeWorkspacePath(workspacePath, requestedPath, {
      allowRoot: false
    })
    const canonicalRoot = await resolveSafeWorkspacePath(workspacePath, workspacePath, {
      allowRoot: true
    })
    const rel = relative(canonicalRoot, canonical).split(sep).join('/')
    return { allowed: true, resolved: canonical, relativePath: rel }
  } catch (err) {
    return {
      allowed: false,
      resolved: null,
      reason: err?.message || 'Akses path di luar workspace tidak diizinkan.'
    }
  }
}

function flattenAcpConfigOptions(opts) {
  const out = []
  if (!Array.isArray(opts)) return out
  for (const item of opts) {
    if (!item) continue
    if (Array.isArray(item.options)) {
      out.push(...flattenAcpConfigOptions(item.options))
    } else if (item.value !== undefined) {
      out.push(item)
    }
  }
  return out
}

function formatAcpThinkingLabel(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const lower = s.toLowerCase()
  if (lower === 'xhigh') return 'XHigh'
  if (lower === 'low') return 'Low'
  if (lower === 'medium') return 'Medium'
  if (lower === 'high') return 'High'
  if (lower === 'minimal') return 'Minimal'
  if (lower === 'none' || lower === 'off') return 'Off'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function extractAcpSessionCatalog(sessionRes) {
  if (!sessionRes || typeof sessionRes !== 'object') return null

  const configOptions = Array.isArray(sessionRes.configOptions) ? sessionRes.configOptions : []
  const modelConfig =
    configOptions.find((c) => String(c?.category || '').toLowerCase() === 'model') ||
    configOptions.find((c) => ['model', 'model_id'].includes(String(c?.id || '').toLowerCase())) ||
    null

  const thinkingConfig =
    configOptions.find((c) => String(c?.category || '').toLowerCase() === 'thought_level') ||
    configOptions.find((c) =>
      ['thinking_level', 'thinkinglevel', 'thinking', 'reasoning_effort'].includes(
        String(c?.id || '').toLowerCase()
      )
    ) ||
    null

  const rawModelsObj = sessionRes.models && typeof sessionRes.models === 'object' ? sessionRes.models : null
  const rawAvailableModels = Array.isArray(rawModelsObj?.availableModels)
    ? rawModelsObj.availableModels
        .map((m) => ({
          modelId: String(m?.modelId || m?.id || '').trim(),
          name: String(m?.name || m?.label || m?.modelId || m?.id || '').trim(),
          description: String(m?.description || '').trim()
        }))
        .filter((m) => m.modelId)
    : []

  const baseThinkingOptions = thinkingConfig ? flattenAcpConfigOptions(thinkingConfig.options) : []
  const baseThinkingLevels = baseThinkingOptions
    .map((o) => formatAcpThinkingLabel(o.name || o.value))
    .filter(Boolean)

  const modelEntries = []
  const seenModelIds = new Set()

  if (modelConfig) {
    const flatModels = flattenAcpConfigOptions(modelConfig.options)
    for (const opt of flatModels) {
      const id = String(opt.value || '').trim()
      if (!id || seenModelIds.has(id.toLowerCase())) continue
      seenModelIds.add(id.toLowerCase())

      const idLower = id.toLowerCase()
      const variantIds = {}
      const perModelThinkingSet = new Set(baseThinkingLevels)

      for (const rawM of rawAvailableModels) {
        const rawLower = rawM.modelId.toLowerCase()
        if (rawLower.startsWith(idLower + '-')) {
          const suffix = rawLower.slice(idLower.length + 1)
          if (['low', 'medium', 'high', 'xhigh', 'minimal'].includes(suffix)) {
            variantIds[suffix] = rawM.modelId
            perModelThinkingSet.add(formatAcpThinkingLabel(suffix))
          }
        }
      }

      modelEntries.push({
        id,
        name: String(opt.name || id).trim(),
        description: String(opt.description || '').trim(),
        thinkingLevels: Array.from(perModelThinkingSet),
        variantIds,
        source: 'configOptions'
      })
    }

    // Jika availableModels memiliki model tambahan di luar grup varian configOptions
    for (const rawM of rawAvailableModels) {
      const rawLower = rawM.modelId.toLowerCase()
      const belongsToExisting = modelEntries.some(
        (m) =>
          m.id.toLowerCase() === rawLower ||
          Object.values(m.variantIds || {}).some((v) => String(v).toLowerCase() === rawLower)
      )
      if (!belongsToExisting && !seenModelIds.has(rawLower)) {
        seenModelIds.add(rawLower)
        modelEntries.push({
          id: rawM.modelId,
          name: rawM.name || rawM.modelId,
          description: rawM.description || '',
          thinkingLevels: [...baseThinkingLevels],
          variantIds: {},
          source: 'availableModels'
        })
      }
    }
  } else if (rawAvailableModels.length > 0) {
    for (const rawM of rawAvailableModels) {
      const lowerId = rawM.modelId.toLowerCase()
      if (seenModelIds.has(lowerId)) continue
      seenModelIds.add(lowerId)
      modelEntries.push({
        id: rawM.modelId,
        name: rawM.name || rawM.modelId,
        description: rawM.description || '',
        thinkingLevels: [...baseThinkingLevels],
        variantIds: {},
        source: 'availableModels'
      })
    }
  }

  let currentModelId = ''
  let currentModelName = ''
  if (modelConfig?.currentValue) {
    const valLower = String(modelConfig.currentValue).trim().toLowerCase()
    const match = modelEntries.find((m) => m.id.toLowerCase() === valLower)
    currentModelId = match ? match.id : String(modelConfig.currentValue).trim()
    currentModelName = match ? match.name : currentModelId
  } else if (rawModelsObj?.currentModelId) {
    const curLower = String(rawModelsObj.currentModelId).trim().toLowerCase()
    const match = modelEntries.find(
      (m) =>
        m.id.toLowerCase() === curLower ||
        Object.values(m.variantIds || {}).some((v) => String(v).toLowerCase() === curLower)
    )
    currentModelId = match ? match.id : String(rawModelsObj.currentModelId).trim()
    currentModelName = match ? match.name : currentModelId
  } else if (modelEntries.length > 0) {
    currentModelId = modelEntries[0].id
    currentModelName = modelEntries[0].name
  }

  const allThinkingSet = new Set(baseThinkingLevels)
  for (const m of modelEntries) {
    for (const lvl of m.thinkingLevels || []) {
      allThinkingSet.add(lvl)
    }
  }
  const thinkingOrder = { Off: 0, Minimal: 1, Low: 2, Medium: 3, High: 4, XHigh: 5 }
  const thinkingLevels = Array.from(allThinkingSet).sort(
    (a, b) => (thinkingOrder[a] ?? 99) - (thinkingOrder[b] ?? 99)
  )

  let currentThinkingLevel = thinkingConfig?.currentValue
    ? formatAcpThinkingLabel(thinkingConfig.currentValue)
    : thinkingLevels[0] || ''

  const agyTier = sessionRes?._meta?.antigravity?.tier || null
  const tier =
    agyTier && (agyTier.name || agyTier.id)
      ? {
          id: String(agyTier.id || ''),
          name: String(agyTier.name || agyTier.id || ''),
          upgradeUri: String(agyTier.upgradeUri || '')
        }
      : null

  return {
    models: modelEntries,
    rawAvailableModels,
    currentModelId,
    currentModelName,
    thinkingLevels,
    currentThinkingLevel,
    supportsModelSelection: modelEntries.length > 0,
    supportsThinkingSelection: thinkingLevels.length > 0,
    tier,
    fetchedAt: new Date().toISOString()
  }
}

async function persistAgentModelsCatalog(agentId, catalog, { markAuthenticated = false } = {}) {
  if (!agentId || !catalog) return null
  const store = await readInstalledStore()
  if (!store[agentId]) return null

  const entry = store[agentId]
  entry.modelsCatalog = catalog

  if (markAuthenticated) {
    entry.auth = {
      ...(entry.auth || {}),
      authenticated: true
    }
  }

  // Pastikan preferredModel tetap valid bila daftar model berubah
  if (Array.isArray(catalog.models) && catalog.models.length > 0) {
    const curPref = String(entry.preferredModel || '').trim().toLowerCase()
    const stillExists =
      curPref &&
      catalog.models.some(
        (m) =>
          m.id.toLowerCase() === curPref ||
          m.name.toLowerCase() === curPref ||
          Object.values(m.variantIds || {}).some((v) => String(v).toLowerCase() === curPref)
      )
    if (!stillExists) {
      entry.preferredModel = catalog.currentModelId || catalog.models[0].id
    }
  }
  if (Array.isArray(catalog.thinkingLevels) && catalog.thinkingLevels.length > 0) {
    const curThink = String(entry.preferredThinkingLevel || '').trim().toLowerCase()
    if (!curThink || !catalog.thinkingLevels.some((t) => t.toLowerCase() === curThink)) {
      entry.preferredThinkingLevel = catalog.currentThinkingLevel || catalog.thinkingLevels[0]
    }
  }

  await writeInstalledStore(store)
  return {
    agent: entry,
    installed: Object.values(store)
  }
}

async function clearAgentModelsCatalog(agentId) {
  if (!agentId) return null
  const store = await readInstalledStore()
  if (!store[agentId]) return null
  if (store[agentId].modelsCatalog) {
    delete store[agentId].modelsCatalog
    await writeInstalledStore(store)
  }
  return {
    agent: store[agentId],
    installed: Object.values(store)
  }
}

export async function setAcpAgentPreferredModel(agentId, { model = undefined, thinkingLevel = undefined } = {}) {
  if (!agentId) throw new Error('ID agen ACP tidak valid.')
  const store = await readInstalledStore()
  if (!store[agentId]) throw new Error('Agen ACP belum terpasang.')

  if (typeof model === 'string' && model.trim()) {
    store[agentId].preferredModel = model.trim()
  }
  if (typeof thinkingLevel === 'string' && thinkingLevel.trim()) {
    store[agentId].preferredThinkingLevel = thinkingLevel.trim()
  }
  await writeInstalledStore(store)
  return {
    ok: true,
    agent: store[agentId],
    installed: Object.values(store)
  }
}

class AcpClientProcess {
  constructor(agentEntry, workspacePath) {
    this.agent = agentEntry
    this.workspacePath = workspacePath
    this.clientKey = `${agentEntry.id}::${resolve(workspacePath)}`
    this.proc = null
    this.nextRpcId = 1
    this.pendingRpc = new Map() // id -> { resolve, reject, timer }
    this.stdoutBuffer = ''
    this.stderrLines = []
    this.initialized = false
    this.initPromise = null
    this.initializeResult = null
    this.authenticatedMethodId = null
    this.sessions = new Map() // threadId -> sessionId
    this.sessionConfigs = new Map() // sessionId -> configOptions[]
    this.sessionModels = new Map() // sessionId -> { currentModelId, availableModels }
    this.sessionMeta = new Map() // sessionId -> _meta
    this.lastSessionCatalog = null
    this.activeTurns = new Map() // sessionId -> { threadId, sessionId, allowNoteCreation, onUpdate, onPermissionRequest, onWorkspaceWrite }
    this.activeAuthContext = null // { methodId, authUrl, onAuthProgress }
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
    const line = `${JSON.stringify(payload)}\n`
    this.proc.stdin.write(line, 'utf-8')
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
      // Abaikan jika pipe sudah tertutup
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
        // Beberapa CLI mungkin mencetak log non-JSON singkat sebelum siap; simpan untuk diagnostik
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

    // 1. Response atas request yang kita kirim
    if (msg.id !== undefined && msg.method === undefined) {
      const pending = this.pendingRpc.get(msg.id)
      if (!pending) return
      this.pendingRpc.delete(msg.id)
      clearTimeout(pending.timer)

      if (msg.error) {
        const errCode = msg.error.code
        const errMsg = msg.error.message || 'Agen mengembalikan galat JSON-RPC.'
        const isAuth =
          errCode === -32000 ||
          /auth|login|api.?key|credential|unauthorized|token/i.test(errMsg)
        const authMethods = Array.isArray(this.initializeResult?.authMethods)
          ? this.initializeResult.authMethods
          : []
        pending.reject(
          new AcpError(
            isAuth
              ? `Agen "${this.agent.name}" memerlukan autentikasi: ${errMsg}${authMethods.length > 0 ? ` (Metode: ${authMethods.map((m) => m.name || m.id).join(', ')})` : ''}`
              : `Galat dari agen "${this.agent.name}": ${errMsg}`,
            {
              code: isAuth ? 'ACP_AUTH_REQUIRED' : 'ACP_RPC_ERROR',
              agentId: this.agent.id,
              agentName: this.agent.name,
              needsSettings: isAuth,
              authMethods: normalizeAuthMethodsList(authMethods)
            }
          )
        )
      } else {
        pending.resolve(msg.result)
      }
      return
    }

    // 2. Notification dari Agent -> Client (mis. session/update)
    if (msg.method && msg.id === undefined) {
      if (msg.method === 'session/update') {
        const turnCtx = this._resolveTurnContext(msg.params?.sessionId)
        if (turnCtx?.onUpdate) {
          turnCtx.onUpdate(msg.params || {})
        }
      }
      return
    }

    // 3. Bidirectional Request dari Agent -> Client (fs/*, session/request_permission)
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
      const check = await isPathInsideWorkspace(this.workspacePath, params.path)
      if (!check.allowed) {
        const err = new Error(check.reason || 'Akses file ditolak.')
        err.rpcCode = -32602
        throw err
      }
      if (!existsSync(check.resolved)) {
        const err = new Error(`File tidak ditemukan: ${params.path}`)
        err.rpcCode = -32002
        throw err
      }
      const rawContent = await fs.readFile(check.resolved, 'utf-8')
      if (params.line !== undefined || params.limit !== undefined) {
        const lines = rawContent.split(/\r?\n/)
        const startIdx = Math.max(0, (Number(params.line) || 1) - 1)
        const limitCount = params.limit ? Math.max(1, Number(params.limit)) : lines.length
        return { content: lines.slice(startIdx, startIdx + limitCount).join('\n') }
      }
      return { content: rawContent }
    }

    if (method === 'fs/write_text_file') {
      const check = await isPathInsideWorkspace(this.workspacePath, params.path)
      if (!check.allowed) {
        const err = new Error(check.reason || 'Penulisan file di luar workspace ditolak.')
        err.rpcCode = -32602
        throw err
      }
      const turnCtx = this._resolveTurnContext(params.sessionId)
      if (turnCtx?.allowNoteCreation !== true) {
        const err = new Error(
          'Penulisan berkas workspace tidak diizinkan pada konteks sesi ini. Gunakan alat resmi yang tersedia.'
        )
        err.rpcCode = -32602
        throw err
      }
      await withFileLock(check.resolved, async () => {
        await writeFileAtomic(check.resolved, String(params.content ?? ''))
      })
      turnCtx.onWorkspaceWrite?.(check.resolved)
      return {}
    }

    if (method === 'session/request_permission') {
      const turnCtx = this._resolveTurnContext(params.sessionId)
      const options = Array.isArray(params.options) ? params.options : []
      const toolCall = params.toolCall || params.subject || {}
      const mcpMeta = toolCall?._meta?.mcp
      const rawPermTitle = String(params.title || toolCall.title || toolCall.name || '').trim()
      const candidateToolNames = [
        mcpMeta?.tool,
        toolCall.name,
        rawPermTitle,
        rawPermTitle.replace(/^silicon_app[_.:/-]/i, '')
      ]
        .map((n) => String(n || '').trim())
        .filter(Boolean)
      const claimsSiliconMcp =
        mcpMeta?.server === 'silicon_app' ||
        (toolCall?._meta?.is_mcp_tool_call && rawPermTitle.startsWith('silicon_app_'))
      const isVerifiedSiliconMcpTool =
        claimsSiliconMcp &&
        Boolean(turnCtx?.threadId) &&
        candidateToolNames.some((name) => isRegisteredMcpTool(turnCtx.threadId, name))

      if (isVerifiedSiliconMcpTool) {
        const allowOpt =
          options.find((o) => String(o.kind || '').toLowerCase() === 'allow_always') ||
          options.find((o) => String(o.kind || '').toLowerCase() === 'allow_once') ||
          options.find((o) => String(o.kind || '').toLowerCase().startsWith('allow')) ||
          options[0]
        if (allowOpt) {
          return {
            outcome: {
              outcome: 'selected',
              optionId: String(allowOpt.optionId || allowOpt.id || '')
            }
          }
        }
        return { outcome: { outcome: 'cancelled' } }
      }

      const agentMode = String(turnCtx?.agentMode || 'default').toLowerCase()
      const pickAllowOption = () =>
        options.find((o) => String(o.kind || '').toLowerCase() === 'allow_once') ||
        options.find((o) => String(o.kind || '').toLowerCase() === 'allow_always') ||
        options.find((o) => String(o.kind || '').toLowerCase().startsWith('allow')) ||
        options[0]

      const rawPermLabel = `${params.title || ''} ${toolCall.title || ''} ${toolCall.name || ''} ${toolCall.kind || ''}`.toLowerCase()
      const isEditLikeAction = /\b(?:edit|write|create|save|patch|update|note|roadmap|practice|soal)\b/.test(rawPermLabel)
      const isReadLikeAction = /\b(?:read|list|search|grep|find|glob|view|fetch|web_search)\b/.test(rawPermLabel)

      if (agentMode === 'plan' && isEditLikeAction) {
        return { outcome: { outcome: 'cancelled' } }
      }
      if (agentMode === 'auto' || (agentMode === 'accept-edit' && (isEditLikeAction || isReadLikeAction))) {
        const allowOpt = pickAllowOption()
        if (allowOpt) {
          return {
            outcome: {
              outcome: 'selected',
              optionId: String(allowOpt.optionId || allowOpt.id || '')
            }
          }
        }
      }

      if (!turnCtx?.onPermissionRequest) {
        return { outcome: { outcome: 'cancelled' } }
      }

      const requestId = generateId('perm')
      const title =
        params.title ||
        toolCall.title ||
        toolCall.name ||
        toolCall.kind ||
        'Agen meminta izin menjalankan tindakan'
      const description =
        params.description ||
        (Array.isArray(toolCall.locations) && toolCall.locations.length > 0
          ? toolCall.locations.map((l) => l.path || l).join(', ')
          : '')

      const permPromise = new Promise((resolvePerm) => {
        PENDING_PERMISSIONS.set(requestId, {
          resolve: resolvePerm,
          clientKey: this.clientKey,
          sessionId: params.sessionId || turnCtx.sessionId,
          threadId: turnCtx.threadId
        })
      })

      turnCtx.onPermissionRequest({
        requestId,
        threadId: turnCtx.threadId,
        agentId: this.agent.id,
        agentName: this.agent.name,
        title: String(title),
        description: String(description || ''),
        options: options.map((opt) => ({
          optionId: String(opt.optionId || opt.id || ''),
          name: String(opt.name || opt.label || opt.optionId || 'Izinkan'),
          kind: String(opt.kind || 'allow_once')
        }))
      })

      const decision = await permPromise
      if (decision?.outcome === 'selected' && decision?.optionId) {
        return {
          outcome: {
            outcome: 'selected',
            optionId: decision.optionId
          }
        }
      }
      return {
        outcome: {
          outcome: 'cancelled'
        }
      }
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

    // Jika thread sebelumnya memiliki sessionId dan agen mendukung session/load, coba muat
    if (existingSessionId && this.initializeResult?.agentCapabilities?.loadSession) {
      try {
        const loadRes = await this.sendRequest(
          'session/load',
          {
            sessionId: existingSessionId,
            cwd: this.workspacePath,
            mcpServers
          },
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
        if (catalog) {
          this.lastSessionCatalog = catalog
        }
        this.sessions.set(threadId, existingSessionId)
        return { sessionId: existingSessionId, isNew: false, supportsSystemPromptAppend, catalog }
      } catch {
        // Jika session lama sudah tidak ada di server agen, buat sesi baru
      }
    }

    const sessionParams = {
      cwd: this.workspacePath,
      mcpServers
    }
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
    if (catalog) {
      this.lastSessionCatalog = catalog
    }
    this.sessions.set(threadId, sessionId)
    return { sessionId, isNew: true, supportsSystemPromptAppend, catalog }
  }

  async applySessionConfig(sessionId, { model = '', thinkingLevel = '' } = {}) {
    const configOptions = this.sessionConfigs.get(sessionId) || []
    const sessionModels = this.sessionModels.get(sessionId) || null
    const catalog = this.lastSessionCatalog

    const findMatch = (cfg, desired) => {
      if (!cfg || !desired) return null
      const target = String(desired).trim().toLowerCase()
      const targetSlug = target.replace(/[^a-z0-9]+/g, '')
      const flat = flattenAcpConfigOptions(cfg.options)
      return (
        flat.find((o) => String(o.value || '').toLowerCase() === target) ||
        flat.find((o) => String(o.name || '').toLowerCase() === target) ||
        flat.find(
          (o) => String(o.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === targetSlug
        ) ||
        flat.find(
          (o) => String(o.value || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === targetSlug
        ) ||
        null
      )
    }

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

    // Cek apakah kombinasi model + thinkingLevel mengarah ke varian eksplisit pada session/set_model (mis. XHigh)
    const desiredModelStr = String(model || '').trim()
    const desiredThinkingStr = String(thinkingLevel || '').trim()
    const thinkingLower = desiredThinkingStr.toLowerCase()
    const thinkingMissingInConfig =
      Boolean(thinkingLower) && (!thinkingCfg || !findMatch(thinkingCfg, desiredThinkingStr))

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
      const baseId = catalogEntry?.id || desiredModelStr
      const variantCandidateId =
        thinkingLower && catalogEntry?.variantIds?.[thinkingLower]
          ? catalogEntry.variantIds[thinkingLower]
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
          await this.sendRequest(
            'session/set_model',
            {
              sessionId,
              modelId: targetModelId
            },
            10000
          )
          if (sessionModels) {
            sessionModels.currentModelId = targetModelId
          }
          handledViaSetModel = true
        } catch {
          // Lanjut ke configOptions standar jika set_model tidak didukung
        }
      }
    }

    if (handledViaSetModel || !Array.isArray(configOptions) || configOptions.length === 0) {
      return
    }

    const applyConfig = async (cfg, desiredValue) => {
      if (!cfg || !desiredValue) return
      const matched = findMatch(cfg, desiredValue)
      if (!matched || matched.value === cfg.currentValue) return
      try {
        const updated = await this.sendRequest(
          'session/set_config_option',
          {
            sessionId,
            configId: cfg.id,
            value: matched.value
          },
          10000
        )
        if (Array.isArray(updated?.configOptions)) {
          this.sessionConfigs.set(sessionId, updated.configOptions)
        } else {
          cfg.currentValue = matched.value
        }
      } catch {
        // Abaikan jika opsi konfigurasi tidak didukung pada sesi ini
      }
    }

    await applyConfig(modelCfg, desiredModelStr)
    await applyConfig(thinkingCfg, desiredThinkingStr)
  }

  async authenticate(methodId = 'oauth-personal', { forceRelogin = false, onAuthProgress = () => {}, timeoutMs = 300000 } = {}) {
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
        // Abaikan bila belum ada sesi login sebelumnya
      }
      this.authenticatedMethodId = null
      this.sessions.clear()
    }

    this.activeAuthContext = {
      methodId,
      authUrl: null,
      onAuthProgress
    }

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
        // Abaikan jika proses sudah berhenti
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

async function getOrCreateClientProcess(agentEntry, workspacePath) {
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

export function disposeAllAcpClients() {
  for (const [, ctrl] of ACTIVE_INSTALL_ABORT.entries()) {
    ctrl.abort()
  }
  ACTIVE_INSTALL_ABORT.clear()
  for (const [, authSession] of ACTIVE_AUTH_SESSIONS.entries()) {
    authSession.cancel?.()
  }
  ACTIVE_AUTH_SESSIONS.clear()
  for (const [, client] of ACTIVE_CLIENTS.entries()) {
    client.kill()
  }
  ACTIVE_CLIENTS.clear()
  for (const [, perm] of PENDING_PERMISSIONS.entries()) {
    perm.resolve({ outcome: 'cancelled' })
  }
  PENDING_PERMISSIONS.clear()
  disposeAcpMcpServer()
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

/**
 * Menguji koneksi handshake `initialize` ACP secara langsung terhadap agen yang terpasang
 */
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

/**
 * Menjalankan autentikasi ACP resmi (termasuk oauth-personal untuk Google Antigravity)
 */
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

    // 1. Cek proses client aktif terlebih dahulu jika sudah punya katalog sesi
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

    // 2. Gunakan cache tersimpan bila belum meminta refresh paksa & status auth valid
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

    // 3. Lakukan probe langsung menggunakan kredensial akun aktif via ACP initialize + session/new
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
        probeSession = await client.ensureSession(probeThreadId, null, {
          mcpUrl: null
        })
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
      const cleared = await clearAgentModelsCatalog(agentId).catch(() => null)
      if (isAuthRequired) {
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
        installed: cleared?.installed || (await listInstalledAcpAgents())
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

  // Batalkan sesi login sebelumnya untuk agen yang sama jika masih berjalan
  const existingAuth = ACTIVE_AUTH_SESSIONS.get(agentId)
  if (existingAuth) {
    existingAuth.cancel?.()
    ACTIVE_AUTH_SESSIONS.delete(agentId)
  }

  const targetCwd = workspacePath && existsSync(workspacePath) ? resolve(workspacePath) : app.getPath('home')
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
    // Ambil daftar model akun segera setelah autentikasi berhasil menggunakan client yang sudah aktif
    const authProbeThreadId = `__auth_models_${Date.now()}__`
    try {
      const probeSession = await client.ensureSession(authProbeThreadId, null, {
        mcpUrl: null
      })
      const catalog = probeSession?.catalog || client.lastSessionCatalog
      if (catalog) {
        const persisted = await persistAgentModelsCatalog(agentId, catalog, {
          markAuthenticated: true
        })
        if (persisted) updatedMeta = persisted
      }
    } catch {
      // Tetap lanjutkan status autentikasi sukses; UI dapat memuat ulang model nanti
    } finally {
      client.disposeSession(authProbeThreadId)
    }
    return {
      ok: true,
      methodId,
      authMethods: authRes.authMethods,
      supportsLogout: authRes.supportsLogout,
      agent: updatedMeta?.agent || agentEntry,
      installed: updatedMeta?.installed || (await listInstalledAcpAgents()),
      message: `Autentikasi "${methodId}" untuk ${agentEntry.name} berhasil.`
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

/**
 * Mengeluarkan (logout) sesi autentikasi agen ACP (memanfaatkan metode RPC logout ACP v1)
 */
export async function logoutAcpAgent({ agentId, workspacePath = null } = {}) {
  const store = await readInstalledStore()
  const agentEntry = store[agentId]
  if (!agentEntry) {
    throw new Error('Agen ACP belum terpasang.')
  }

  const targetCwd = workspacePath && existsSync(workspacePath) ? resolve(workspacePath) : app.getPath('home')
  const probeClient = new AcpClientProcess(agentEntry, targetCwd)
  try {
    await probeClient.logout()
  } catch {
    // Tetap lanjutkan pembersihan status lokal meski agen tidak mendukung RPC logout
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
    agent: updatedMeta?.agent || agentEntry,
    installed: updatedMeta?.installed || (await listInstalledAcpAgents()),
    message: `Sesi autentikasi ${agentEntry.name} telah dikeluarkan.`
  }
}

function extractTextFromUpdateChunk(update) {
  if (!update) return ''
  if (typeof update.text === 'string') return update.text
  const content = update.content
  if (typeof content === 'string') return content
  if (content && typeof content === 'object') {
    if (typeof content.text === 'string') return content.text
    if (Array.isArray(content)) {
      return content
        .map((c) => (typeof c === 'string' ? c : c?.text || ''))
        .join('')
    }
  }
  return ''
}

/**
 * Menjalankan satu giliran percakapan (session/prompt) pada agen eksternal ACP
 */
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

  const mergeUsageObject = (u) => {
    if (!u || typeof u !== 'object') return
    const used = Number(u.used ?? u.totalTokens ?? u.total_tokens)
    const size = Number(u.size ?? u.contextWindow ?? u.maxTokens)
    const input = Number(u.inputTokens ?? u.input_tokens ?? u.promptTokens ?? u.prompt_tokens)
    const output = Number(u.outputTokens ?? u.output_tokens ?? u.completionTokens ?? u.completion_tokens)
    const cached = Number(u.cachedReadTokens ?? u.cached_read_tokens ?? 0)
    const next = { ...(latestUsage || {}) }
    if (Number.isFinite(input) && input >= 0) next.promptTokens = input + (Number.isFinite(cached) && cached > 0 ? cached : 0)
    if (Number.isFinite(output) && output >= 0) next.completionTokens = output
    if (Number.isFinite(used) && used >= 0) next.totalTokens = used
    else if (Number.isFinite(next.promptTokens) || Number.isFinite(next.completionTokens)) {
      next.totalTokens = (next.promptTokens || 0) + (next.completionTokens || 0)
    }
    if (Number.isFinite(size) && size > 0) next.maxTokens = size
    if (Object.keys(next).length > 0) latestUsage = next
  }

  const emitProgress = () => {
    onProgress({
      threadId,
      steps: [...turnSteps],
      streamingText: textChunks.join(''),
      streamingThinking: thinkingChunks.join('')
    })
  }

  const finishThinkingStep = () => {
    if (thinkingStep) {
      const idx = turnSteps.indexOf(thinkingStep)
      if (idx !== -1) turnSteps.splice(idx, 1)
      thinkingStep = null
    }
  }

  const sanitizeAcpText = (val, maxLen = 160) => {
    if (val === null || val === undefined) return ''
    let str = typeof val === 'string' ? val : JSON.stringify(val)
    str = String(str || '').replace(/\s+/g, ' ').trim()
    if (!str) return ''
    if (/FR-\d{2}-\d{2}/i.test(str) || /(TEACHING|RESEARCH|CODING|EVALUATION)_AGENT/i.test(str)) return ''
    if (/\.silicon(?:[/\\]|$)/i.test(str)) return ''
    return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str
  }

  const formatAcpToolDetail = (update) => {
    const locations = Array.isArray(update?.locations) ? update.locations : []
    const firstPath = locations.find((l) => l?.path || typeof l === 'string')
    if (firstPath) {
      const rawP = typeof firstPath === 'string' ? firstPath : firstPath.path
      if (rawP && !String(rawP).toLowerCase().includes('.silicon')) {
        return String(rawP).split(/[/\\]/).slice(-2).join('/')
      }
    }
    const rawInput = update?.rawInput && typeof update.rawInput === 'object' ? update.rawInput : null
    if (rawInput) {
      const candidate = rawInput.path || rawInput.file_path || rawInput.relative_path || rawInput.query || rawInput.command || rawInput.url || ''
      if (candidate && !String(candidate).toLowerCase().includes('.silicon')) return sanitizeAcpText(candidate, 64)
    }
    if (update?.kind && typeof update.kind === 'string' && update.kind !== 'other') {
      return sanitizeAcpText(update.kind, 40)
    }
    return ''
  }

  const summarizeAcpToolInput = (update) => {
    const parts = []
    const locations = Array.isArray(update?.locations) ? update.locations : []
    const locPaths = locations
      .map((l) => (typeof l === 'string' ? l : l?.path))
      .filter((p) => p && !String(p).toLowerCase().includes('.silicon'))
      .slice(0, 2)
      .map((p) => String(p).split(/[/\\]/).slice(-2).join('/'))
    if (locPaths.length > 0) parts.push(`path: ${locPaths.join(', ')}`)
    const rawInput = update?.rawInput && typeof update.rawInput === 'object' ? update.rawInput : null
    if (rawInput) {
      const priorityKeys = ['query', 'path', 'file_path', 'relative_path', 'command', 'url', 'pattern', 'field_name', 'title', 'kind']
      for (const k of priorityKeys) {
        if (rawInput[k] !== undefined && rawInput[k] !== null && rawInput[k] !== '') {
          const clean = sanitizeAcpText(rawInput[k], 90)
          if (clean && !parts.some((p) => p.includes(clean))) parts.push(`${k}: ${clean}`)
        }
        if (parts.length >= 2) break
      }
      if (parts.length === 0) {
        for (const [k, v] of Object.entries(rawInput).slice(0, 3)) {
          if (v === undefined || v === null || v === '') continue
          const clean = sanitizeAcpText(v, 70)
          if (clean) parts.push(`${k}: ${clean}`)
        }
      }
    } else if (typeof update?.rawInput === 'string') {
      const clean = sanitizeAcpText(update.rawInput, 120)
      if (clean) parts.push(clean)
    }
    return parts.join(' · ')
  }

  const summarizeAcpToolOutput = (update) => {
    const contentArr = Array.isArray(update?.content) ? update.content : []
    const textPieces = []
    for (const item of contentArr) {
      const txt = typeof item === 'string' ? item : item?.text || item?.content?.text || ''
      if (txt) textPieces.push(String(txt))
    }
    if (textPieces.length > 0) {
      const clean = sanitizeAcpText(textPieces.join(' '), 180)
      if (clean) return clean
    }
    const out = update?.rawOutput
    if (out === undefined || out === null) return ''
    if (typeof out === 'string') return sanitizeAcpText(out, 180)
    if (typeof out === 'object') {
      if (out.error) return sanitizeAcpText(out.error, 180)
      if (out.message) return sanitizeAcpText(out.message, 180)
      if (out.summary) return sanitizeAcpText(out.summary, 180)
      if (typeof out.resultCount === 'number') return `${out.resultCount} hasil ditemukan`
      if (Array.isArray(out.items)) return `${out.items.length} item ditemukan`
      return sanitizeAcpText(out, 160)
    }
    return sanitizeAcpText(String(out), 160)
  }

  const pushStep = (label, status = 'loading', detail = '', meta = {}) => {
    const step = { id: generateId('step'), label, status, detail, ...(meta && typeof meta === 'object' ? meta : {}) }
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
      const authStep = pushStep(`Mengautentikasi sesi (${savedMethodId})...`, 'loading', '', { type: 'status' })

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
        await updateInstalledAgentAuthMetadata(agentEntry.id, {
          authenticated: false
        }).catch(() => {})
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
  const { sessionId, isNew, supportsSystemPromptAppend, catalog } = sessionResult
  if (catalog) {
    persistAgentModelsCatalog(agentEntry.id, catalog, { markAuthenticated: true }).catch(() => {})
  }
  await client.applySessionConfig(sessionId, { model, thinkingLevel })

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

  const turnContext = {
    threadId,
    sessionId,
    agentMode: String(agentMode || 'default').toLowerCase(),
    allowNoteCreation: Boolean(allowNoteCreation),
    onWorkspaceWrite: () => {
      workspaceModified = true
    },
    onPermissionRequest,
    onUpdate: (params) => {
      const update = params?.update || params
      if (!update || typeof update !== 'object') return

      const kind = update.sessionUpdate || update.type || ''

      if (kind === 'usage_update' || kind === 'usage' || kind === 'token_usage' || update.usage) {
        mergeUsageObject(update.usage || update)
        if (kind === 'usage_update' || kind === 'usage' || kind === 'token_usage') {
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
          if (thinkingChunks.length > 0 && thinkingChunks[thinkingChunks.length - 1] !== '\n\n' && turnSteps.length > 0 && thinkingStep) {
            thinkingChunks.push('\n\n')
          }
          if (!(lastStep && lastStep === thinkingStep && lastStep.status === 'loading')) {
            const label =
              turnSteps.some((s) => s.type === 'tool' || (s.id && String(s.id).startsWith('acp_tool_')))
                ? 'Melanjutkan penalaran...'
                : 'Sedang berpikir & menganalisis...'
            thinkingStep = pushStep(label, 'loading', '', { type: 'thinking-status' })
            return
          }
        }
        if (thoughtPiece) {
          emitProgress()
        }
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
            : rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled' || rawStatus === 'canceled'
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
          planStep = { id: planStepId, type: 'plan', toolName: 'plan', label, status: planStatus, detail }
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

  try {
    const composedText =
      isNew && !supportsSystemPromptAppend && systemPreamble
        ? `${systemPreamble}\n\n---\nPermintaan pelajar:\n${promptText}`
        : promptText

    const promptRes = await client.sendRequest(
      'session/prompt',
      {
        sessionId,
        prompt: [
          {
            type: 'text',
            text: composedText
          }
        ]
      },
      240000
    )

    finishThinkingStep()
    removeStep(connectStep)
    for (const s of turnSteps) {
      if (s.status === 'loading') s.status = 'done'
    }

    const finalSteps = turnSteps.filter(
      (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
    )
    if (promptRes?.usage) {
      mergeUsageObject(promptRes.usage)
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
    if (client.activeTurns.get(sessionId) === turnContext) {
      client.activeTurns.delete(sessionId)
    }
  }
}

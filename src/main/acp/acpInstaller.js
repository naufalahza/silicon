import { app, net } from 'electron'
import { join, basename } from 'path'
import fs from 'fs/promises'
import { existsSync, createWriteStream } from 'fs'
import { execFile } from 'child_process'
import { promisify } from 'util'
import crypto from 'crypto'
import { readAppSettings } from '../settingsService.js'
import { resolveSafeSubpath } from '../utils/pathGuard.js'
import {
  assertSafeHttpsUrl,
  fetchSafeHttpsWithRedirects,
  sanitizeRegistryEnv,
  assertValidCliPackageName,
  assertSafeCliArgs,
  resolveWindowsCliInvocationSync,
  inspectArchiveBeforeExtract,
  assertNoSymlinksInDirectory
} from '../utils/acpSecurity.js'
import {
  DEFAULT_ACP_REGISTRY_URL,
  AcpError,
  resolveAcpAgentIconUrl,
  getAcpRootDir,
  getAgentInstallDir,
  pickPreferredDistribution,
  readInstalledStore,
  updateInstalledStore,
  encryptCustomEnvMap,
  toPublicInstalledAgent,
  readRegistryCache,
  writeRegistryCache,
  listInstalledAcpAgents
} from './acpAgentStore.js'
import { terminateClientsForAgent } from './acpClientProcess.js'

const execFileAsync = promisify(execFile)
const ACTIVE_INSTALL_ABORT = new Map()

function getHttpFetch() {
  if (app?.isReady?.() && typeof net?.fetch === 'function') {
    return net.fetch.bind(net)
  }
  return fetch
}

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
      const fetchError =
        err?.name === 'AbortError'
          ? 'Permintaan ke ACP Registry habis waktu (timeout). Periksa koneksi internet Anda.'
          : err?.message || 'Tidak dapat menjangkau ACP Registry.'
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
  const registryIconById = new Map(
    registryData.agents.map((a) => [a.id, { icon: resolveAcpAgentIconUrl(a.id, a.icon) }])
  )
  const enrichedAgents = registryData.agents.map((agent) => {
    const preferred = pickPreferredDistribution(agent)
    const rawInstalledEntry = installedStore[agent.id] || null
    const installedEntry = rawInstalledEntry
      ? toPublicInstalledAgent(rawInstalledEntry, registryIconById)
      : null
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
    installed: Object.values(installedStore).map((a) => toPublicInstalledAgent(a, registryIconById))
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
              percent:
                totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : null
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
        // Ignore stream destroy errors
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

export function abortAllActiveInstalls() {
  for (const [, ctrl] of ACTIVE_INSTALL_ABORT.entries()) {
    ctrl.abort()
  }
  ACTIVE_INSTALL_ABORT.clear()
}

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

  await terminateClientsForAgent(agentManifest.id)

  const version = agentManifest.version || 'latest'
  const installDir = getAgentInstallDir(agentManifest.id, version)
  let launchSpec = null

  if (preferred.type === 'binary') {
    const { archive, cmd, args = [], sha256 = '', env = {} } = preferred.spec
    assertSafeHttpsUrl(archive, 'URL arsip agen ACP')

    const urlPath = new URL(archive).pathname
    const archiveName = basename(urlPath) || `${agentManifest.id}.bin`
    const isArchive = /\.(zip|tar\.gz|tgz|tar\.bz2|tbz2)$/i.test(archiveName)

    const downloadTarget = isArchive
      ? join(installDir, archiveName)
      : join(installDir, basename(String(cmd).replace(/^\.[/\\]/, '')) || archiveName)
    await resolveSafeSubpath(installDir, downloadTarget, {
      allowRoot: false,
      blockHiddenApp: false
    })

    await fs.rm(installDir, { recursive: true, force: true })
    await fs.mkdir(installDir, { recursive: true })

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

  const store = await updateInstalledStore((draft) => {
    const existing = draft[agentManifest.id]
    draft[agentManifest.id] = {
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
  })
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentManifest.id]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function uninstallAcpAgent(agentId) {
  if (!agentId) throw new Error('ID agen ACP tidak valid.')
  const safeId = String(agentId).replace(/[^a-zA-Z0-9_-]/g, '')
  if (!safeId) throw new Error('ID agen ACP tidak valid.')
  await terminateClientsForAgent(agentId)

  let removedInstallDir = null
  const store = await updateInstalledStore((draft) => {
    const entry = draft[agentId]
    removedInstallDir = entry?.launchSpec?.installDir || null
    delete draft[agentId]
  })

  const agentsBaseDir = join(getAcpRootDir(), 'agents')
  if (removedInstallDir && existsSync(removedInstallDir)) {
    const safeInstallDir = await resolveSafeSubpath(agentsBaseDir, removedInstallDir, {
      allowRoot: false,
      blockHiddenApp: false
    }).catch(() => null)
    if (safeInstallDir) {
      await fs.rm(safeInstallDir, { recursive: true, force: true }).catch(() => {})
    }
  }
  const agentRoot = await resolveSafeSubpath(agentsBaseDir, join(agentsBaseDir, safeId), {
    allowRoot: false,
    blockHiddenApp: false
  })
  if (existsSync(agentRoot)) {
    await fs.rm(agentRoot, { recursive: true, force: true }).catch(() => {})
  }

  return {
    ok: true,
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function setAcpAgentEnabled(agentId, enabled) {
  const store = await updateInstalledStore((draft) => {
    if (!draft[agentId]) {
      throw new Error('Agen ACP belum terpasang.')
    }
    draft[agentId].enabled = Boolean(enabled)
  })
  if (!enabled) {
    await terminateClientsForAgent(agentId)
  }
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentId]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function saveAcpAgentEnv(agentId, customEnv = {}) {
  const { customEnvEncrypted } = encryptCustomEnvMap(customEnv)
  const store = await updateInstalledStore((draft) => {
    if (!draft[agentId]) {
      throw new Error('Agen ACP belum terpasang.')
    }
    delete draft[agentId].customEnv
    if (customEnvEncrypted) {
      draft[agentId].customEnvEncrypted = customEnvEncrypted
    } else {
      delete draft[agentId].customEnvEncrypted
    }
    delete draft[agentId].modelsCatalog
  })
  await terminateClientsForAgent(agentId)
  return {
    ok: true,
    agent: toPublicInstalledAgent(store[agentId]),
    installed: Object.values(store).map((a) => toPublicInstalledAgent(a))
  }
}

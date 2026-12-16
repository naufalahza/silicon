import { app, safeStorage } from 'electron'
import { join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { sanitizeRegistryEnv } from '../utils/acpSecurity.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'

export const DEFAULT_ACP_REGISTRY_URL =
  'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
const DEFAULT_ACP_REGISTRY_ICON_BASE = 'https://cdn.agentclientprotocol.com/registry/v1/latest'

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

export function generateId(prefix = 'acp') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function resolveAcpAgentIconUrl(agentId, explicitIcon = '', cachedById = null) {
  const direct = String(explicitIcon || '').trim()
  if (direct) return direct
  const cleanId = String(agentId || '').trim()
  if (!cleanId) return ''
  const cached = cachedById?.get?.(cleanId)?.icon
  if (cached) return String(cached).trim()
  return `${DEFAULT_ACP_REGISTRY_ICON_BASE}/${encodeURIComponent(cleanId)}.svg`
}

export function getAcpRootDir() {
  return join(app.getPath('userData'), 'acp')
}

export function getInstalledIndexPath() {
  return join(getAcpRootDir(), 'installed.json')
}

export function getRegistryCachePath() {
  return join(getAcpRootDir(), 'registry-cache.json')
}

export function getAgentInstallDir(agentId, version = 'latest') {
  const safeId = String(agentId || '').replace(/[^a-zA-Z0-9_-]/g, '')
  if (!safeId) {
    throw new Error('ID agen ACP tidak valid.')
  }
  const safeVer = String(version || 'latest').replace(/[^a-zA-Z0-9._-]/g, '') || 'latest'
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

export function pickPreferredDistribution(agent) {
  const dist = agent?.distribution || {}
  const targets = getCurrentPlatformTargets()

  if (dist.binary && typeof dist.binary === 'object') {
    for (const target of targets) {
      if (dist.binary[target]?.archive && dist.binary[target]?.cmd) {
        return { type: 'binary', target, spec: dist.binary[target] }
      }
    }
  }

  if (dist.npx?.package) {
    return { type: 'npx', target: 'node', spec: dist.npx }
  }

  if (dist.uvx?.package) {
    return { type: 'uvx', target: 'python-uv', spec: dist.uvx }
  }

  return null
}

export async function readInstalledStore() {
  const filePath = getInstalledIndexPath()
  if (!existsSync(filePath)) return {}
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf-8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function encryptCustomEnvMap(rawEnv = {}) {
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

export function decryptCustomEnvMap(entry) {
  if (!entry || typeof entry !== 'object') return {}
  const enc = entry.customEnvEncrypted
  if (enc && enc.encrypted === true && enc.values && typeof enc.values === 'object') {
    if (!safeStorage?.isEncryptionAvailable?.()) return {}
    const decrypted = {}
    for (const [k, b64] of Object.entries(enc.values)) {
      try {
        decrypted[k] = safeStorage.decryptString(Buffer.from(String(b64), 'base64'))
      } catch {
        // Skip entries that cannot be decrypted with current OS keychain
      }
    }
    return sanitizeRegistryEnv(decrypted)
  }
  return sanitizeRegistryEnv(entry.customEnv)
}

export function toPublicInstalledAgent(entry, cachedById = null) {
  if (!entry || typeof entry !== 'object') return entry
  const { customEnvEncrypted: _hidden, ...rest } = entry
  return {
    ...rest,
    icon: resolveAcpAgentIconUrl(entry.id, entry.icon, cachedById),
    customEnv: decryptCustomEnvMap(entry)
  }
}

export async function writeInstalledStore(store) {
  const filePath = getInstalledIndexPath()
  return await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, store, { mode: 0o600 })
    return store
  })
}

export async function updateInstalledStore(mutator) {
  const filePath = getInstalledIndexPath()
  return await withFileLock(filePath, async () => {
    const store = await readInstalledStore()
    const result = await mutator(store)
    if (result?.dirty !== false) {
      await writeJsonAtomic(filePath, store, { mode: 0o600 })
    }
    return { store, ...(result || {}) }
  })
}

export async function readRegistryCache() {
  const filePath = getRegistryCachePath()
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8'))
  } catch {
    return null
  }
}

export async function writeRegistryCache(data) {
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
  const lower = String(selectionName).trim().toLowerCase()
  const all = await listInstalledAcpAgents()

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

export function normalizeAuthMethodsList(rawMethods) {
  if (!Array.isArray(rawMethods)) return []
  return rawMethods
    .filter((m) => m && (m.id || m.methodId))
    .map((m) => ({
      id: String(m.id || m.methodId),
      name: String(m.name || m.id || m.methodId),
      description: String(m.description || '')
    }))
}

export async function updateInstalledAgentAuthMetadata(agentId, patch = {}) {
  if (!agentId) return null
  const updated = await updateInstalledStore((store) => {
    if (!store[agentId]) return { dirty: false, found: false }
    const prev = store[agentId].auth || {}
    store[agentId].auth = {
      authenticated: prev.authenticated === true,
      methodId: prev.methodId || null,
      authenticatedAt: prev.authenticatedAt || null,
      authMethods: Array.isArray(prev.authMethods) ? prev.authMethods : [],
      supportsLogout: Boolean(prev.supportsLogout),
      ...patch
    }
    return { dirty: true, found: true }
  })
  if (!updated.found) return null
  return {
    agent: toPublicInstalledAgent(updated.store[agentId]),
    installed: Object.values(updated.store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function persistAgentModelsCatalog(agentId, catalog, { markAuthenticated = false } = {}) {
  if (!agentId || !catalog) return null
  const updated = await updateInstalledStore((store) => {
    if (!store[agentId]) return { dirty: false, found: false }

    const entry = store[agentId]
    entry.modelsCatalog = catalog

    if (markAuthenticated) {
      entry.auth = { ...(entry.auth || {}), authenticated: true }
    }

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

    return { dirty: true, found: true }
  })
  if (!updated.found) return null
  return {
    agent: toPublicInstalledAgent(updated.store[agentId]),
    installed: Object.values(updated.store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function clearAgentModelsCatalog(agentId) {
  if (!agentId) return null
  const updated = await updateInstalledStore((store) => {
    if (!store[agentId]) return { dirty: false, found: false }
    if (store[agentId].modelsCatalog) {
      delete store[agentId].modelsCatalog
      return { dirty: true, found: true }
    }
    return { dirty: false, found: true }
  })
  if (!updated.found) return null
  return {
    agent: toPublicInstalledAgent(updated.store[agentId]),
    installed: Object.values(updated.store).map((a) => toPublicInstalledAgent(a))
  }
}

export async function setAcpAgentPreferredModel(agentId, { model = undefined, thinkingLevel = undefined } = {}) {
  if (!agentId) throw new Error('ID agen ACP tidak valid.')
  const updated = await updateInstalledStore((store) => {
    if (!store[agentId]) throw new Error('Agen ACP belum terpasang.')

    if (typeof model === 'string' && model.trim()) {
      store[agentId].preferredModel = model.trim()
    }
    if (typeof thinkingLevel === 'string' && thinkingLevel.trim()) {
      store[agentId].preferredThinkingLevel = thinkingLevel.trim()
    }
    return { dirty: true }
  })
  return {
    ok: true,
    agent: toPublicInstalledAgent(updated.store[agentId]),
    installed: Object.values(updated.store).map((a) => toPublicInstalledAgent(a))
  }
}

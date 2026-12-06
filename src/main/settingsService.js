import { app, safeStorage } from 'electron'
import { DEFAULT_CLOUD_MODEL, normalizeCloudModelName } from './ai/modelCatalog.js'
import { join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import fontList from 'font-list'
import { withFileLock, writeFileAtomic, writeJsonAtomic } from './utils/atomicFile.js'
import { resolveSafeSubpath } from './utils/pathGuard.js'

const VALID_ROADMAP_HOVER_EDGE_MODES = new Set(['both', 'initial', 'terminal'])
const BUILT_IN_SKILL_IDS = new Set(['pseudocode', 'interactive-design', 'create-field', 'create-soal'])

function sanitizeRoadmapHoverEdgeMode(mode) {
  const clean = String(mode || '').trim().toLowerCase()
  return VALID_ROADMAP_HOVER_EDGE_MODES.has(clean) ? clean : 'both'
}

function sanitizeFontSize(value) {
  const parsed = Math.round(Number(value))
  if (!Number.isFinite(parsed)) return 14
  return Math.min(24, Math.max(10, parsed))
}

function sanitizeEditorFontSize(value) {
  const parsed = Math.round(Number(value))
  if (!Number.isFinite(parsed)) return 14
  return Math.min(24, Math.max(11, parsed))
}

function sanitizeEditorTabSize(value) {
  return Number(value) === 2 ? 2 : 4
}

function sanitizeEditorLineNumbers(value) {
  const clean = String(value || '').trim()
  return ['on', 'off', 'relative'].includes(clean) ? clean : 'on'
}

function sanitizeEditorAutoClosingBrackets(value) {
  const clean = String(value || '').trim()
  return ['always', 'languageDefined', 'never'].includes(clean) ? clean : 'always'
}

function sanitizeEditorRenderWhitespace(value) {
  const clean = String(value || '').trim()
  return ['none', 'selection', 'all'].includes(clean) ? clean : 'selection'
}

function sanitizeFileSaveMode(value, legacyAutoSave) {
  const clean = String(value || '').trim()
  if (['manual', 'onBlur', 'onChange'].includes(clean)) return clean
  if (legacyAutoSave === false) return 'manual'
  return 'onChange'
}

function sanitizeDockPosition(pos, fallback = 'right') {
  const clean = String(pos || '').trim().toLowerCase()
  if (clean === 'left' || clean === 'right') return clean
  return fallback
}

function sanitizeOptionalHexColor(value) {
  const clean = String(value || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : ''
}

export const DEFAULT_HOTKEYS = {
  'open-settings': 'Ctrl + ,',
  'new-note': 'Ctrl + N',
  'save-note': 'Ctrl + S',
  'new-folder': '',
  'toggle-file-tree': '',
  'open-graph-view': '',
  'open-library': '',
  'open-practice': '',
  'toggle-ai-chat': '',
  'toggle-threads': '',
  'new-ai-thread': '',
  'graph-zoom-in': '',
  'graph-zoom-out': '',
  'graph-reset-view': ''
}

function sanitizeHotkeyValue(raw = '') {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  let parts
  if (trimmed.endsWith('++') || trimmed.endsWith(' + +')) {
    const prefix = trimmed.replace(/\s*\+\s*\+$/, '')
    parts = [...prefix.split('+'), '+']
  } else {
    parts = trimmed.split('+')
  }
  const mods = new Set()
  let key = ''
  for (const part of parts) {
    const token = part.trim()
    if (!token) continue
    const lower = token.toLowerCase()
    if (lower === 'ctrl' || lower === 'control') mods.add('Ctrl')
    else if (lower === 'alt' || lower === 'option') mods.add('Alt')
    else if (lower === 'shift') mods.add('Shift')
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'win' || lower === 'super') mods.add('Meta')
    else if (lower === ' ' || lower === 'space' || lower === 'spacebar') key = 'Space'
    else if (lower === 'esc' || lower === 'escape') key = 'Escape'
    else if (/^f([1-9]|1[0-2])$/i.test(lower)) key = lower.toUpperCase()
    else if (token.length === 1) key = /^[a-z]$/i.test(token) ? token.toUpperCase() : token
    else key = token[0].toUpperCase() + token.slice(1)
  }
  if (!key) return ''
  const order = ['Ctrl', 'Alt', 'Shift', 'Meta'].filter((m) => mods.has(m))
  return [...order, key].join(' + ')
}

function sanitizeHotkeys(rawHotkeys = {}) {
  const input = rawHotkeys && typeof rawHotkeys === 'object' ? rawHotkeys : {}
  const result = {}
  for (const [actionId, defaultCombo] of Object.entries(DEFAULT_HOTKEYS)) {
    if (Object.prototype.hasOwnProperty.call(input, actionId)) {
      result[actionId] = sanitizeHotkeyValue(input[actionId])
    } else {
      result[actionId] = defaultCombo
    }
  }
  return result
}

export const DEFAULT_APP_SETTINGS = {
  general: {
    autoSaveNotes: true,
    fileSaveMode: 'onChange',
    confirmBeforeDelete: true,
    defaultWorkspaceView: 'graph',
    language: 'id'
  },
  appearance: {
    theme: 'atom-one-dark',
    fontSans: 'Segoe UI',
    fontMono: 'Consolas',
    fontSize: 14,
    compactInlineMathHover: true,
    roadmapHoverEdgeMode: 'both',
    practiceNavigatorPosition: 'left',
    mentionColor: '',
    skillColor: ''
  },
  editor: {
    fontSize: 14,
    tabSize: 4,
    wordWrap: 'off',
    minimap: false,
    lineNumbers: 'on',
    bracketPairColorization: true,
    autoClosingBrackets: 'always',
    renderWhitespace: 'selection',
    smoothScrolling: true,
    fontLigatures: true,
    cursorSmoothCaretAnimation: false
  },
  ai: {
    chatButtonPosition: 'right',
    threadButtonPosition: 'right',
    openChatByDefault: false,
    openThreadByDefault: true,
    providers: {
      google: { enabled: true, defaultModel: 'gemini-4-hydrogen' },
      anthropic: { enabled: false, defaultModel: 'claude-sonnet-5-5' },
      openai: { enabled: false, defaultModel: 'gpt-6.2-sol' },
      ollama: { enabled: false, baseUrl: 'http://localhost:11434', defaultModel: 'llama3.3' },
      llamaCpp: { enabled: false, baseUrl: 'http://localhost:8080', defaultModel: 'local-model' }
    },
    acp: {
      registryUrl: 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json',
      activeAgentId: null
    }
  },
  hotkeys: { ...DEFAULT_HOTKEYS }
}

function getAppSettingsPath() {
  return join(app.getPath('userData'), 'app-settings.json')
}

function getCredentialsPath() {
  return join(app.getPath('userData'), 'ai-credentials.json')
}

export function migrateLegacyModelName(modelName, fallback = DEFAULT_CLOUD_MODEL) {
  return normalizeCloudModelName(modelName, fallback)
}

function mergeAppSettings(raw = {}) {
  const rawGeneral = raw.general || {}
  const rawAppearance = raw.appearance || {}
  const rawEditor = raw.editor || {}
  const rawAi = raw.ai || {}
  const rawProviders = rawAi.providers || {}
  const rawAcp = rawAi.acp || {}

  // Migrasi bersih jika setelan lama menyimpan 'acp:<id>' di dalam defaultModel
  let migratedActiveAgentId =
    rawAcp.activeAgentId !== undefined ? rawAcp.activeAgentId || null : null
  if (
    rawAcp.activeAgentId === undefined &&
    typeof rawAi.defaultModel === 'string' &&
    rawAi.defaultModel.toLowerCase().startsWith('acp:')
  ) {
    migratedActiveAgentId = rawAi.defaultModel.slice(4).trim() || null
  }

  const resolvedFileSaveMode = sanitizeFileSaveMode(rawGeneral.fileSaveMode, rawGeneral.autoSaveNotes)

  return {
    general: {
      ...DEFAULT_APP_SETTINGS.general,
      ...rawGeneral,
      fileSaveMode: resolvedFileSaveMode,
      autoSaveNotes: resolvedFileSaveMode !== 'manual'
    },
    appearance: {
      ...DEFAULT_APP_SETTINGS.appearance,
      ...rawAppearance,
      fontSize: sanitizeFontSize(rawAppearance.fontSize),
      roadmapHoverEdgeMode: sanitizeRoadmapHoverEdgeMode(rawAppearance.roadmapHoverEdgeMode),
      practiceNavigatorPosition: sanitizeDockPosition(
        rawAppearance.practiceNavigatorPosition,
        DEFAULT_APP_SETTINGS.appearance.practiceNavigatorPosition
      ),
      mentionColor: sanitizeOptionalHexColor(rawAppearance.mentionColor),
      skillColor: sanitizeOptionalHexColor(rawAppearance.skillColor)
    },
    editor: {
      fontSize: sanitizeEditorFontSize(rawEditor.fontSize),
      tabSize: sanitizeEditorTabSize(rawEditor.tabSize),
      wordWrap: rawEditor.wordWrap === 'on' ? 'on' : 'off',
      minimap:
        typeof rawEditor.minimap === 'boolean'
          ? rawEditor.minimap
          : DEFAULT_APP_SETTINGS.editor.minimap,
      lineNumbers: sanitizeEditorLineNumbers(rawEditor.lineNumbers),
      bracketPairColorization:
        typeof rawEditor.bracketPairColorization === 'boolean'
          ? rawEditor.bracketPairColorization
          : DEFAULT_APP_SETTINGS.editor.bracketPairColorization,
      autoClosingBrackets: sanitizeEditorAutoClosingBrackets(rawEditor.autoClosingBrackets),
      renderWhitespace: sanitizeEditorRenderWhitespace(rawEditor.renderWhitespace),
      smoothScrolling:
        typeof rawEditor.smoothScrolling === 'boolean'
          ? rawEditor.smoothScrolling
          : DEFAULT_APP_SETTINGS.editor.smoothScrolling,
      fontLigatures:
        typeof rawEditor.fontLigatures === 'boolean'
          ? rawEditor.fontLigatures
          : DEFAULT_APP_SETTINGS.editor.fontLigatures,
      cursorSmoothCaretAnimation:
        typeof rawEditor.cursorSmoothCaretAnimation === 'boolean'
          ? rawEditor.cursorSmoothCaretAnimation
          : DEFAULT_APP_SETTINGS.editor.cursorSmoothCaretAnimation
    },
    ai: {
      chatButtonPosition: sanitizeDockPosition(
        rawAi.chatButtonPosition,
        DEFAULT_APP_SETTINGS.ai.chatButtonPosition
      ),
      threadButtonPosition: sanitizeDockPosition(
        rawAi.threadButtonPosition,
        DEFAULT_APP_SETTINGS.ai.threadButtonPosition
      ),
      openChatByDefault:
        typeof rawAi.openChatByDefault === 'boolean'
          ? rawAi.openChatByDefault
          : DEFAULT_APP_SETTINGS.ai.openChatByDefault,
      openThreadByDefault:
        typeof rawAi.openThreadByDefault === 'boolean'
          ? rawAi.openThreadByDefault
          : DEFAULT_APP_SETTINGS.ai.openThreadByDefault,
      providers: {
        google: {
          ...DEFAULT_APP_SETTINGS.ai.providers.google,
          ...(rawProviders.google || {}),
          defaultModel: migrateLegacyModelName(
            rawProviders.google?.defaultModel,
            DEFAULT_APP_SETTINGS.ai.providers.google.defaultModel
          )
        },
        anthropic: {
          ...DEFAULT_APP_SETTINGS.ai.providers.anthropic,
          ...(rawProviders.anthropic || {}),
          defaultModel: migrateLegacyModelName(
            rawProviders.anthropic?.defaultModel,
            DEFAULT_APP_SETTINGS.ai.providers.anthropic.defaultModel
          )
        },
        openai: {
          ...DEFAULT_APP_SETTINGS.ai.providers.openai,
          ...(rawProviders.openai || {}),
          defaultModel: migrateLegacyModelName(
            rawProviders.openai?.defaultModel,
            DEFAULT_APP_SETTINGS.ai.providers.openai.defaultModel
          )
        },
        ollama: {
          ...DEFAULT_APP_SETTINGS.ai.providers.ollama,
          ...(rawProviders.ollama || {})
        },
        llamaCpp: {
          ...DEFAULT_APP_SETTINGS.ai.providers.llamaCpp,
          ...(rawProviders.llamaCpp || {})
        }
      },
      acp: {
        ...DEFAULT_APP_SETTINGS.ai.acp,
        ...rawAcp,
        activeAgentId: migratedActiveAgentId
      }
    },
    hotkeys: sanitizeHotkeys(raw.hotkeys)
  }
}

let cachedAppSettings = null
let cachedCredentialStatuses = null
let cachedDecryptedApiKeys = new Map()
const cachedWorkspaceSettingsMap = new Map()
const cachedWorkspaceSkillsMap = new Map()

export async function readAppSettings(forceRefresh = false) {
  if (!forceRefresh && cachedAppSettings) {
    return cachedAppSettings
  }
  const filePath = getAppSettingsPath()
  try {
    if (!existsSync(filePath)) {
      cachedAppSettings = mergeAppSettings({})
      return cachedAppSettings
    }
    const raw = JSON.parse(await fs.readFile(filePath, 'utf-8'))
    cachedAppSettings = mergeAppSettings(raw)
    return cachedAppSettings
  } catch {
    cachedAppSettings = mergeAppSettings({})
    return cachedAppSettings
  }
}

export async function writeAppSettings(nextSettings) {
  const merged = mergeAppSettings(nextSettings)
  const filePath = getAppSettingsPath()
  await writeJsonAtomic(filePath, merged)
  cachedAppSettings = merged
  return merged
}

export async function setActiveAcpAgentId(agentId = null) {
  const current = await readAppSettings()
  const cleanId = agentId ? String(agentId).trim() : null
  return await writeAppSettings({
    ...current,
    ai: {
      ...current.ai,
      acp: {
        ...(current.ai?.acp || {}),
        activeAgentId: cleanId
      }
    }
  })
}

function maskSecret(secret) {
  if (!secret || typeof secret !== 'string') return ''
  const trimmed = secret.trim()
  if (trimmed.length <= 8) {
    return '•'.repeat(Math.max(4, trimmed.length))
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`
}

async function readRawCredentialsStore() {
  const filePath = getCredentialsPath()
  if (!existsSync(filePath)) return {}
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf-8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function decryptStoredEntry(entry) {
  if (!entry || !entry.value) return ''
  try {
    if (entry.encrypted && safeStorage.isEncryptionAvailable()) {
      const buf = Buffer.from(entry.value, 'base64')
      return safeStorage.decryptString(buf)
    }
    if (!entry.encrypted) {
      return Buffer.from(entry.value, 'base64').toString('utf-8')
    }
    return ''
  } catch {
    return ''
  }
}

export async function getProviderApiKey(providerId) {
  const allowed = ['google', 'anthropic', 'openai']
  if (!allowed.includes(providerId)) return ''
  if (cachedDecryptedApiKeys.has(providerId)) {
    return cachedDecryptedApiKeys.get(providerId)
  }
  const store = await readRawCredentialsStore()
  const plain = decryptStoredEntry(store[providerId]).trim()
  cachedDecryptedApiKeys.set(providerId, plain)
  return plain
}

export async function getProviderCredentialStatuses(forceRefresh = false) {
  if (!forceRefresh && cachedCredentialStatuses) {
    return cachedCredentialStatuses
  }
  const store = await readRawCredentialsStore()
  const providers = ['google', 'anthropic', 'openai']
  const result = {}
  for (const id of providers) {
    const plain = decryptStoredEntry(store[id]).trim()
    result[id] = {
      configured: Boolean(plain.length > 0),
      masked: plain ? maskSecret(plain) : ''
    }
  }
  cachedCredentialStatuses = result
  return result
}

export async function saveProviderCredential(providerId, apiKey) {
  const allowed = ['google', 'anthropic', 'openai']
  if (!allowed.includes(providerId)) {
    throw new Error('Provider tidak dikenali.')
  }

  const credPath = getCredentialsPath()
  const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : ''

  await withFileLock(credPath, async () => {
    const store = await readRawCredentialsStore()

    if (!cleanKey) {
      delete store[providerId]
    } else if (safeStorage.isEncryptionAvailable()) {
      const encryptedBuf = safeStorage.encryptString(cleanKey)
      store[providerId] = {
        encrypted: true,
        value: encryptedBuf.toString('base64'),
        updatedAt: new Date().toISOString()
      }
    } else {
      throw new Error(
        'Enkripsi kredensial sistem operasi tidak tersedia. API key tidak disimpan dalam teks biasa demi keamanan.'
      )
    }

    await writeJsonAtomic(credPath, store, { mode: 0o600, lock: false })
    cachedCredentialStatuses = null
    cachedDecryptedApiKeys.delete(providerId)
  })

  return await getProviderCredentialStatuses(true)
}

let cachedSystemFontsResult = null
let pendingSystemFontsPromise = null
let systemFontsGen = 0

export async function getSystemFontList(forceRefresh = false) {
  if (!forceRefresh && cachedSystemFontsResult) {
    return cachedSystemFontsResult
  }
  if (!forceRefresh && pendingSystemFontsPromise) {
    return await pendingSystemFontsPromise
  }

  const reqGen = ++systemFontsGen
  const fetchTask = (async () => {
    try {
      const rawFonts = await fontList.getFonts({ disableQuoting: true })
      const unique = new Set(['Segoe UI', 'Consolas', 'Roboto', 'Roboto Mono'])
      if (Array.isArray(rawFonts)) {
        for (const f of rawFonts) {
          if (typeof f === 'string' && f.trim()) {
            unique.add(f.trim())
          }
        }
      }
      const sorted = Array.from(unique).sort((a, b) => a.localeCompare(b, 'en'))
      const result = {
        fonts: sorted,
        defaults: {
          sans: 'Segoe UI',
          mono: 'Consolas'
        }
      }
      if (reqGen === systemFontsGen) {
        cachedSystemFontsResult = result
      }
      return result
    } catch {
      return {
        fonts: ['Segoe UI', 'Consolas', 'Roboto', 'Roboto Mono', 'Cascadia Code', 'Inter'],
        defaults: {
          sans: 'Segoe UI',
          mono: 'Consolas'
        }
      }
    } finally {
      if (pendingSystemFontsPromise === fetchTask) {
        pendingSystemFontsPromise = null
      }
    }
  })()

  pendingSystemFontsPromise = fetchTask
  return await fetchTask
}

function sanitizeSkillSlug(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function unquoteSkillScalar(val) {
  const s = String(val ?? '').trim()
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/\\([\\nrt"])/g, (_m, ch) => {
      if (ch === 'n') return '\n'
      if (ch === 'r') return '\r'
      if (ch === 't') return '\t'
      return ch
    })
  }
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'")
  }
  return s
}

function escapeSkillScalar(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim()
  if (!str) return ''
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return str
}

export function parseSkillMarkdown(skillId, rawContent) {
  let name = skillId
  let description = ''
  let enabled = true
  let agents = ['TEACHING_AGENT']
  let tools = ['read_file']
  let body = rawContent || ''

  const fmMatch = (rawContent || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = rawContent.slice(fmMatch[0].length).trim()

    const nameMatch = fmBlock.match(/^name:[ \t]*(.*?)[ \t]*$/m)
    if (nameMatch?.[1]) name = unquoteSkillScalar(nameMatch[1]) || skillId

    const descMatch = fmBlock.match(/^description:[ \t]*(.*?)[ \t]*$/m)
    if (descMatch && descMatch[1] !== undefined) description = unquoteSkillScalar(descMatch[1])

    const enabledMatch = fmBlock.match(/^enabled:[ \t]*(true|false)[ \t]*$/im)
    if (enabledMatch?.[1]) {
      enabled = enabledMatch[1].toLowerCase() === 'true'
    }

    const parsedAgents = []
    const parsedTools = []
    let activeListKey = null
    for (const line of fmBlock.split(/\r?\n/)) {
      const inlineArrayMatch = line.match(/^([a-zA-Z0-9_-]+):[ \t]*\[(.*)\][ \t]*$/)
      if (inlineArrayMatch) {
        const k = inlineArrayMatch[1].toLowerCase()
        const rawItems = inlineArrayMatch[2].trim()
        const items = rawItems
          ? rawItems.split(',').map((s) => unquoteSkillScalar(s)).filter(Boolean)
          : []
        if (k === 'agents') parsedAgents.push(...items)
        if (k === 'tools') parsedTools.push(...items)
        activeListKey = null
        continue
      }
      const keyMatch = line.match(/^([a-zA-Z0-9_-]+):[ \t]*$/)
      if (keyMatch) {
        const k = keyMatch[1].toLowerCase()
        activeListKey = k === 'agents' || k === 'tools' ? k : null
        continue
      }
      const itemMatch = line.match(/^[ \t]*-[ \t]*(.+?)[ \t]*$/)
      if (itemMatch && activeListKey) {
        const val = unquoteSkillScalar(itemMatch[1])
        if (val) {
          if (activeListKey === 'agents') parsedAgents.push(val)
          if (activeListKey === 'tools') parsedTools.push(val)
        }
      } else if (!/^[ \t]/.test(line)) {
        activeListKey = null
      }
    }
    if (parsedAgents.length > 0) agents = parsedAgents
    if (parsedTools.length > 0) tools = parsedTools
  }

  return {
    id: skillId,
    name,
    description,
    enabled,
    agents,
    tools,
    instructions: body,
    isBuiltIn: BUILT_IN_SKILL_IDS.has(skillId)
  }
}

export function serializeSkillMarkdown(skill) {
  const agentsList =
    Array.isArray(skill.agents) && skill.agents.length > 0 ? skill.agents : ['TEACHING_AGENT']
  const toolsList =
    Array.isArray(skill.tools) && skill.tools.length > 0 ? skill.tools : ['read_file']

  const agentsYaml = agentsList.map((a) => `  - ${a}`).join('\n')
  const toolsYaml = toolsList.map((t) => `  - ${t}`).join('\n')
  const cleanName = escapeSkillScalar(skill.name || skill.id)
  const cleanDesc = escapeSkillScalar(skill.description || '')

  const descLine = cleanDesc ? `description: ${cleanDesc}` : 'description:'
  return `---
name: ${cleanName}
${descLine}
enabled: ${skill.enabled !== false}
agents:
${agentsYaml}
tools:
${toolsYaml}
---

${(skill.instructions || '').trim()}
`
}

function normalizeWorkspaceKey(workspacePath) {
  return String(workspacePath || '').trim().toLowerCase()
}

function setBoundedCache(map, key, value, maxSize = 16) {
  if (map.has(key)) map.delete(key)
  map.set(key, value)
  if (map.size > maxSize) {
    const oldestKey = map.keys().next().value
    map.delete(oldestKey)
  }
}

async function resolveSafeSkillDir(workspacePath, slug) {
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  await fs.mkdir(skillsRoot, { recursive: true })
  return await resolveSafeSubpath(skillsRoot, slug, { allowRoot: false, blockHiddenApp: true })
}

export function invalidateWorkspaceSettingsCache(workspacePath = null) {
  if (!workspacePath) {
    cachedWorkspaceSettingsMap.clear()
    cachedWorkspaceSkillsMap.clear()
    return
  }
  const key = normalizeWorkspaceKey(workspacePath)
  cachedWorkspaceSettingsMap.delete(key)
  cachedWorkspaceSkillsMap.delete(key)
}

export async function readWorkspaceSettingsCached(workspacePath, forceRefresh = false) {
  if (!workspacePath) return null
  const key = normalizeWorkspaceKey(workspacePath)
  if (!forceRefresh && cachedWorkspaceSettingsMap.has(key)) {
    return cachedWorkspaceSettingsMap.get(key)
  }
  const wsSettingsPath = join(workspacePath, '.silicon', 'settings.json')
  if (!existsSync(wsSettingsPath)) {
    cachedWorkspaceSettingsMap.set(key, null)
    return null
  }
  try {
    const parsed = JSON.parse(await fs.readFile(wsSettingsPath, 'utf-8'))
    if (parsed?.aiDefaults?.model && !String(parsed.aiDefaults.model).toLowerCase().startsWith('acp:')) {
      parsed.aiDefaults.model = migrateLegacyModelName(parsed.aiDefaults.model, DEFAULT_CLOUD_MODEL)
    }
    cachedWorkspaceSettingsMap.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

export async function listWorkspaceSkills(workspacePath, forceRefresh = false) {
  if (!workspacePath) return []
  const key = normalizeWorkspaceKey(workspacePath)
  if (!forceRefresh && cachedWorkspaceSkillsMap.has(key)) {
    return cachedWorkspaceSkillsMap.get(key)
  }
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  if (!existsSync(skillsRoot)) {
    cachedWorkspaceSkillsMap.set(key, [])
    return []
  }

  const entries = await fs.readdir(skillsRoot, { withFileTypes: true })
  const skills = []

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const skillFile = join(skillsRoot, entry.name, 'SKILL.md')
    if (!existsSync(skillFile)) continue
    try {
      const raw = await fs.readFile(skillFile, 'utf-8')
      skills.push(parseSkillMarkdown(entry.name, raw))
    } catch {
      // Abaikan file skill yang rusak
    }
  }

  const sorted = skills.sort((a, b) => a.name.localeCompare(b.name, 'id'))
  cachedWorkspaceSkillsMap.set(key, sorted)
  return sorted
}

export async function readWorkspaceSkillFile(workspacePath, skillId) {
  if (!workspacePath || !skillId) {
    throw new Error('Parameter skill tidak valid.')
  }
  const slug = sanitizeSkillSlug(skillId)
  if (!slug) {
    throw new Error('Identitas skill tidak valid.')
  }
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  const skillFile = await resolveSafeSubpath(skillsRoot, join(slug, 'SKILL.md'), {
    allowRoot: false,
    blockHiddenApp: true
  })
  if (!existsSync(skillFile)) {
    throw new Error('Skill tidak ditemukan di workspace ini.')
  }
  const content = await fs.readFile(skillFile, 'utf-8')
  const skill = parseSkillMarkdown(slug, content)
  return { skill, content }
}

export async function createWorkspaceSkillFile(workspacePath) {
  if (!workspacePath) {
    throw new Error('Buka workspace terlebih dahulu untuk membuat skill baru.')
  }
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  await fs.mkdir(skillsRoot, { recursive: true })

  let slug = 'skill-baru'
  let counter = 2
  while (existsSync(join(skillsRoot, slug)) && counter < 1000) {
    slug = `skill-baru-${counter}`
    counter += 1
  }

  const skillDir = join(skillsRoot, slug)
  await fs.mkdir(skillDir, { recursive: true })

  const starterSkill = {
    id: slug,
    name: slug,
    description: '',
    enabled: true,
    agents: ['TEACHING_AGENT'],
    tools: ['read_file', 'write_file'],
    instructions:
      '# Pedoman Skill\n\nJelaskan tujuan, gaya penjelasan, atau langkah kerja asisten AI saat skill ini diaktifkan.'
  }

  const safeSkillDir = await resolveSafeSkillDir(workspacePath, slug)
  const content = serializeSkillMarkdown(starterSkill)
  await writeFileAtomic(join(safeSkillDir, 'SKILL.md'), content, { encoding: 'utf-8' })
  const skills = await listWorkspaceSkills(workspacePath, true)
  const createdSkill = skills.find((s) => s.id === slug) || parseSkillMarkdown(slug, content)

  return {
    skill: createdSkill,
    content,
    skills
  }
}

export async function saveWorkspaceSkillMarkdown(
  workspacePath,
  {
    skillId,
    name,
    description = '',
    enabled = true,
    agents = ['TEACHING_AGENT'],
    tools = ['read_file'],
    instructions = '',
    renameSlug = false
  } = {}
) {
  if (!workspacePath) {
    throw new Error('Buka workspace terlebih dahulu untuk menyimpan skill.')
  }
  const currentSlug = sanitizeSkillSlug(skillId || name)
  if (!currentSlug) {
    throw new Error('Identitas skill tidak valid.')
  }

  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  await fs.mkdir(skillsRoot, { recursive: true })

  const isBuiltIn = BUILT_IN_SKILL_IDS.has(currentSlug)
  const cleanName = String(name || '').trim() || currentSlug
  let finalSlug = currentSlug

  if (!isBuiltIn && renameSlug) {
    const desiredSlug = sanitizeSkillSlug(cleanName)
    if (desiredSlug && desiredSlug !== currentSlug) {
      const oldDir = join(skillsRoot, currentSlug)
      const newDir = join(skillsRoot, desiredSlug)
      if (!existsSync(newDir)) {
        if (existsSync(oldDir)) {
          await fs.rename(oldDir, newDir)
        }
        finalSlug = desiredSlug
      }
    }
  }

  const targetDir = await resolveSafeSkillDir(workspacePath, finalSlug)
  await fs.mkdir(targetDir, { recursive: true })

  const content = serializeSkillMarkdown({
    id: finalSlug,
    name: isBuiltIn ? finalSlug : cleanName,
    description,
    enabled: enabled !== false,
    agents: Array.isArray(agents) && agents.length > 0 ? agents : ['TEACHING_AGENT'],
    tools: Array.isArray(tools) && tools.length > 0 ? tools : ['read_file'],
    instructions
  })

  await writeFileAtomic(join(targetDir, 'SKILL.md'), content, { encoding: 'utf-8' })
  const skills = await listWorkspaceSkills(workspacePath, true)
  const savedSkill = skills.find((s) => s.id === finalSlug) || parseSkillMarkdown(finalSlug, content)

  return {
    previousSkillId: currentSlug,
    skill: savedSkill,
    content,
    skills
  }
}

export async function saveWorkspaceSkill(workspacePath, skillInput) {
  if (!workspacePath) {
    throw new Error('Buka workspace terlebih dahulu untuk menyimpan skill.')
  }
  const slug = sanitizeSkillSlug(skillInput?.id || skillInput?.name)
  if (!slug) {
    throw new Error('Nama skill wajib diisi menggunakan huruf, angka, atau tanda hubung.')
  }

  const skillDir = await resolveSafeSkillDir(workspacePath, slug)
  await fs.mkdir(skillDir, { recursive: true })

  const content = serializeSkillMarkdown({
    id: slug,
    name: skillInput?.name ? String(skillInput.name).trim() || slug : slug,
    description: skillInput?.description || '',
    enabled: skillInput?.enabled !== false,
    agents: Array.isArray(skillInput?.agents) ? skillInput.agents : ['TEACHING_AGENT'],
    tools: Array.isArray(skillInput?.tools) ? skillInput.tools : ['read_file'],
    instructions:
      skillInput?.instructions ||
      `# ${slug}\n\n## Tujuan & Pedoman Eksekusi\nIkuti standar pedagogis pembelajaran Software Engineering.`
  })

  await writeFileAtomic(join(skillDir, 'SKILL.md'), content, { encoding: 'utf-8' })
  return await listWorkspaceSkills(workspacePath, true)
}

export async function toggleWorkspaceSkill(workspacePath, skillId, enabled) {
  if (!workspacePath || !skillId) {
    throw new Error('Parameter skill tidak valid.')
  }
  const slug = sanitizeSkillSlug(skillId)
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  const skillFile = await resolveSafeSubpath(skillsRoot, join(slug, 'SKILL.md'), {
    allowRoot: false,
    blockHiddenApp: true
  })
  if (!existsSync(skillFile)) {
    throw new Error('Skill tidak ditemukan di workspace ini.')
  }
  await withFileLock(skillFile, async () => {
    const raw = await fs.readFile(skillFile, 'utf-8')
    const parsed = parseSkillMarkdown(slug, raw)
    parsed.enabled = Boolean(enabled)
    await writeFileAtomic(skillFile, serializeSkillMarkdown(parsed), { encoding: 'utf-8' })
  })
  return await listWorkspaceSkills(workspacePath, true)
}

export async function deleteWorkspaceSkill(workspacePath, skillId) {
  if (!workspacePath || !skillId) {
    throw new Error('Parameter skill tidak valid.')
  }
  const slug = sanitizeSkillSlug(skillId)
  if (BUILT_IN_SKILL_IDS.has(slug)) {
    throw new Error('Skill bawaan tidak dapat dihapus.')
  }
  const skillsRoot = join(workspacePath, '.silicon', 'ai', 'skills')
  const skillDir = await resolveSafeSubpath(skillsRoot, slug, {
    allowRoot: false,
    blockHiddenApp: true
  })
  if (existsSync(skillDir)) {
    await fs.rm(skillDir, { recursive: true, force: true })
  }
  return await listWorkspaceSkills(workspacePath, true)
}

export async function loadSettingsAiDetails(workspacePath = null) {
  const [credentials, skills] = await Promise.all([
    getProviderCredentialStatuses(),
    workspacePath ? listWorkspaceSkills(workspacePath) : Promise.resolve([])
  ])
  return {
    credentials,
    skills
  }
}

export async function loadAllSettings(workspacePath = null, options = {}) {
  const { includeAiDetails = true } = options || {}
  const [appSettings, workspaceSettings, aiDetails] = await Promise.all([
    readAppSettings(),
    workspacePath ? readWorkspaceSettingsCached(workspacePath) : Promise.resolve(null),
    includeAiDetails ? loadSettingsAiDetails(workspacePath) : Promise.resolve(null)
  ])

  return {
    appSettings,
    workspaceSettings,
    ...(aiDetails
      ? {
          credentials: aiDetails.credentials,
          skills: aiDetails.skills
        }
      : {})
  }
}

export async function saveWorkspaceAiDefaults(workspacePath, { model, thinkingLevel } = {}) {
  if (!workspacePath) {
    throw new Error('Path workspace wajib disertakan.')
  }
  const wsDir = join(workspacePath, '.silicon')
  const wsSettingsPath = join(wsDir, 'settings.json')

  return await withFileLock(wsSettingsPath, async () => {
    await fs.mkdir(wsDir, { recursive: true })
    let existing = (await readWorkspaceSettingsCached(workspacePath, true)) || {}
    if (!existing || typeof existing !== 'object') {
      existing = {}
    }

    const prevDefaults = existing.aiDefaults || {}
    const cleanModel = String(model || '').trim()
    const nextModel = migrateLegacyModelName(
      cleanModel && !cleanModel.toLowerCase().startsWith('acp:')
        ? cleanModel
        : prevDefaults.model || DEFAULT_CLOUD_MODEL,
      DEFAULT_CLOUD_MODEL
    )
    const cleanThinking = String(thinkingLevel || '').trim()
    const nextThinking = cleanThinking || prevDefaults.thinkingLevel || 'Medium'

    const updated = {
      ...existing,
      aiDefaults: {
        model: nextModel,
        thinkingLevel: nextThinking
      }
    }

    await writeJsonAtomic(wsSettingsPath, updated, { lock: false })
    setBoundedCache(cachedWorkspaceSettingsMap, normalizeWorkspaceKey(workspacePath), updated)
    return updated.aiDefaults
  })
}

export async function saveAllSettings({ workspacePath = null, appSettings, workspaceMeta = null }) {
  const savedApp = await writeAppSettings(appSettings)
  let savedWorkspace = null

  if (workspacePath) {
    const wsDir = join(workspacePath, '.silicon')
    const wsSettingsPath = join(wsDir, 'settings.json')
    savedWorkspace = await withFileLock(wsSettingsPath, async () => {
      await fs.mkdir(wsDir, { recursive: true })
      let existing = (await readWorkspaceSettingsCached(workspacePath, true)) || {}
      if (!existing || typeof existing !== 'object') {
        existing = {}
      }

      const nextWs = {
        ...existing,
        ...(workspaceMeta?.workspaceName !== undefined
          ? { workspaceName: workspaceMeta.workspaceName.trim() || existing.workspaceName }
          : {}),
        ...(workspaceMeta?.description !== undefined
          ? { description: workspaceMeta.description }
          : {}),
        appearance: {
          theme: savedApp.appearance.theme,
          fontSans: savedApp.appearance.fontSans,
          fontMono: savedApp.appearance.fontMono,
          fontSize: savedApp.appearance.fontSize,
          compactInlineMathHover: savedApp.appearance.compactInlineMathHover !== false,
          roadmapHoverEdgeMode: sanitizeRoadmapHoverEdgeMode(savedApp.appearance.roadmapHoverEdgeMode),
          mentionColor: sanitizeOptionalHexColor(savedApp.appearance.mentionColor),
          skillColor: sanitizeOptionalHexColor(savedApp.appearance.skillColor)
        }
      }

      await writeJsonAtomic(wsSettingsPath, nextWs, { lock: false })
      setBoundedCache(cachedWorkspaceSettingsMap, normalizeWorkspaceKey(workspacePath), nextWs)
      return nextWs
    })
  }

  return {
    appSettings: savedApp,
    workspaceSettings: savedWorkspace
  }
}

export async function testLocalProviderConnection(providerId, baseUrl) {
  const cleanUrl = String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '')

  if (!cleanUrl || (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://'))) {
    return {
      ok: false,
      models: [],
      message: 'Alamat URL harus diawali http:// atau https://'
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3500)

  try {
    if (providerId === 'ollama') {
      const res = await fetch(`${cleanUrl}/api/tags`, { signal: controller.signal })
      if (!res.ok) {
        return {
          ok: false,
          models: [],
          message: `Server merespons dengan status ${res.status}. Pastikan layanan Ollama aktif.`
        }
      }
      const data = await res.json()
      const models = Array.isArray(data?.models)
        ? data.models.map((m) => m.name).filter(Boolean)
        : []
      return {
        ok: true,
        models,
        message:
          models.length > 0
            ? `Terhubung ke Ollama (${models.length} model tersedia).`
            : 'Terhubung ke Ollama, tetapi belum ada model yang terpasang.'
      }
    }

    // llama.cpp / llama.app OpenAI-compatible endpoint
    const res = await fetch(`${cleanUrl}/v1/models`, { signal: controller.signal })
    if (res.ok) {
      const data = await res.json()
      const models = Array.isArray(data?.data)
        ? data.data.map((m) => m.id).filter(Boolean)
        : []
      return {
        ok: true,
        models,
        message:
          models.length > 0
            ? `Terhubung ke server lokal (${models.length} model aktif).`
            : 'Terhubung ke server lokal llama.cpp.'
      }
    }

    const healthRes = await fetch(`${cleanUrl}/health`, { signal: controller.signal })
    if (healthRes.ok) {
      return {
        ok: true,
        models: [],
        message: 'Server lokal aktif dan siap menerima permintaan.'
      }
    }

    return {
      ok: false,
      models: [],
      message: `Server merespons dengan status ${res.status}. Periksa endpoint atau port server.`
    }
  } catch (err) {
    const isTimeout = err?.name === 'AbortError'
    return {
      ok: false,
      models: [],
      message: isTimeout
        ? 'Koneksi habis waktu (timeout). Pastikan server AI lokal sedang berjalan.'
        : 'Tidak dapat menjangkau server AI lokal pada alamat tersebut.'
    }
  } finally {
    clearTimeout(timer)
  }
}

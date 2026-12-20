import { app } from 'electron'
import { join, basename, relative, extname, resolve } from 'path'
import fs from 'fs/promises'
import { existsSync, realpathSync } from 'fs'
import { isHiddenAppEntryName } from '../utils/pathGuard.js'
import { sanitizeWorkspaceSession } from '../utils/sessionSanitizer.js'
import { parseSimpleYaml, isForbiddenYamlKey } from '../utils/yamlLite.js'
import {
  parseFrontmatterAliases,
  parseMarkdownLinkTargetsFromBody,
  buildNoteLinkLookup,
  resolveNoteTarget
} from '../utils/noteLinkResolver.js'
import { invalidateWorkspaceSettingsCache } from '../settingsService.js'
import {
  loadAllWorkspaceRoadmaps,
  createEmptyFieldRoadmap,
  saveFieldRoadmapFromPlan
} from '../roadmapService.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'
import { syncWorkspaceBuiltInSkills } from '../ai/builtInSkills.js'
import { createNoteFile } from '../noteService.js'
import {
  migrateLegacyPracticeDirectory,
  createPracticeFromStructuredData
} from '../practiceService.js'

let workspaceContextEpoch = 0
let activeWorkspaceContext = { path: null, name: null }

const authorizedWorkspacePaths = new Set()
const authorizedParentDirs = new Set()

export function getActiveWorkspaceContext() {
  return activeWorkspaceContext
}

export function setActiveWorkspaceContext(nextContext) {
  activeWorkspaceContext = nextContext
  return activeWorkspaceContext
}

export function getWorkspaceContextEpoch() {
  return workspaceContextEpoch
}

export function bumpWorkspaceContextEpoch() {
  workspaceContextEpoch += 1
  return workspaceContextEpoch
}

export function normalizeFsKey(p) {
  if (!p || typeof p !== 'string') return ''
  return resolve(p).toLowerCase()
}

export function authorizeWorkspacePath(wsPath) {
  const key = normalizeFsKey(wsPath)
  if (key) authorizedWorkspacePaths.add(key)
}

export function unauthorizeWorkspacePath(wsPath) {
  const key = normalizeFsKey(wsPath)
  if (key && key !== normalizeFsKey(activeWorkspaceContext.path)) {
    authorizedWorkspacePaths.delete(key)
  }
}

export function authorizeParentDir(dirPath) {
  const key = normalizeFsKey(dirPath)
  if (key) authorizedParentDirs.add(key)
  try {
    const realKey = normalizeFsKey(realpathSync(dirPath))
    if (realKey) authorizedParentDirs.add(realKey)
  } catch {
    // Directory may not exist yet
  }
}

export function isAuthorizedWorkspacePath(wsPath) {
  const key = normalizeFsKey(wsPath)
  if (!key) return false
  if (authorizedWorkspacePaths.has(key)) return true
  if (activeWorkspaceContext.path && normalizeFsKey(activeWorkspaceContext.path) === key) {
    return true
  }
  return false
}

export function assertAuthorizedWorkspacePath(rawPath, { allowNull = false } = {}) {
  const candidate = rawPath || activeWorkspaceContext.path || null
  if (!candidate) {
    if (allowNull) return null
    throw new Error('Workspace aktif belum dipilih.')
  }
  const abs = resolve(String(candidate))
  if (!isAuthorizedWorkspacePath(abs)) {
    throw new Error('Akses ke direktori workspace tidak diotorisasi.')
  }
  return abs
}

export async function isAuthorizedParentDir(dirPath) {
  const key = normalizeFsKey(dirPath)
  if (!key) return false
  let canonicalKey = key
  try {
    canonicalKey = normalizeFsKey(await fs.realpath(resolve(dirPath)))
  } catch {
    canonicalKey = key
  }
  if (authorizedParentDirs.has(canonicalKey) || authorizedParentDirs.has(key)) return true

  const defaultDir = app.getPath('documents') || app.getPath('home') || ''
  if (!defaultDir) return false
  let defaultCanonical = normalizeFsKey(defaultDir)
  try {
    defaultCanonical = normalizeFsKey(await fs.realpath(resolve(defaultDir)))
  } catch {
    // Fallback to resolved path
  }
  return canonicalKey === defaultCanonical
}

export function getWorkspaceSessionFilePath(workspacePath) {
  return join(workspacePath, '.silicon', 'session.json')
}

export async function readWorkspaceSession(workspacePath) {
  if (!workspacePath) return null
  try {
    const filePath = getWorkspaceSessionFilePath(workspacePath)
    if (!existsSync(filePath)) return null
    const raw = await fs.readFile(filePath, 'utf-8')
    return sanitizeWorkspaceSession(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function writeWorkspaceSession(workspacePath, session) {
  if (!workspacePath) return { ok: false }
  const clean = sanitizeWorkspaceSession(session)
  if (!clean) return { ok: false }
  const filePath = getWorkspaceSessionFilePath(workspacePath)
  await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, clean)
  })
  return { ok: true, session: clean }
}

export function getRecentWorkspacesFilePath() {
  return join(app.getPath('userData'), 'recent-workspaces.json')
}

export async function readRecentWorkspaces() {
  const filePath = getRecentWorkspacesFilePath()
  try {
    if (!existsSync(filePath)) return []
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(
        (item) =>
          !item.isSample &&
          item.path &&
          !item.path.toLowerCase().includes('path\\to\\workspace')
      )
      for (const item of valid) {
        authorizeWorkspacePath(item.path)
      }
      return valid
    }
    return []
  } catch {
    return []
  }
}

export async function saveRecentWorkspace(workspaceEntry) {
  const filePath = getRecentWorkspacesFilePath()
  return await withFileLock(filePath, async () => {
    const list = await readRecentWorkspaces()
    const filtered = list.filter(
      (item) => item.path.toLowerCase() !== workspaceEntry.path.toLowerCase()
    )
    const updated = [
      { ...workspaceEntry, lastOpened: new Date().toISOString() },
      ...filtered
    ]
    await writeJsonAtomic(filePath, updated)
    authorizeWorkspacePath(workspaceEntry.path)
    return updated
  })
}

export function sanitizeFileName(rawName) {
  return rawName.replace(/[<>:"/\\|?*]/g, '-').trim()
}

export async function scaffoldWorkspaceStructure(workspacePath, options = {}) {
  const { name = basename(workspacePath), description = '' } = options

  const directories = [
    join(workspacePath, '.silicon'),
    join(workspacePath, '.silicon', 'practice', 'questions'),
    join(workspacePath, '.silicon', 'practice', 'coding'),
    join(workspacePath, '.silicon', 'ai', 'skills')
  ]

  for (const dir of directories) {
    await fs.mkdir(dir, { recursive: true })
  }

  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  let settings = null
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
    } catch {
      settings = null
    }
  }

  if (!settings) {
    settings = {
      workspaceName: name,
      description: description || '',
      createdAt: new Date().toISOString(),
      appearance: {
        theme: 'atom-one-dark',
        fontSans: 'Segoe UI',
        fontMono: 'Consolas'
      },
      aiDefaults: {
        model: '',
        thinkingLevel: 'Medium'
      },
      fields: []
    }
    await withFileLock(settingsPath, async () => {
      await writeJsonAtomic(settingsPath, settings)
    })
  }

  await syncWorkspaceBuiltInSkills(workspacePath)
  await migrateLegacyPracticeDirectory(workspacePath)
  invalidateWorkspaceSettingsCache(workspacePath)

  return {
    name: settings.workspaceName || name,
    path: workspacePath,
    description: settings.description || description || ''
  }
}

export async function prepareOpenedWorkspace(folderPath, options = {}) {
  const initialized = await scaffoldWorkspaceStructure(folderPath, options)
  authorizeWorkspacePath(initialized.path)
  activeWorkspaceContext = {
    path: initialized.path,
    name: initialized.name
  }
  return initialized
}

export async function readWorkspaceFileTree(workspacePath, currentDir = workspacePath) {
  if (!existsSync(currentDir)) return []
  const entries = await fs.readdir(currentDir, { withFileTypes: true })

  const visibleEntries = entries.filter(
    (entry) =>
      !entry.isSymbolicLink() &&
      !isHiddenAppEntryName(entry.name) &&
      !entry.name.startsWith('.DS_Store')
  )

  visibleEntries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1
    if (!a.isDirectory() && b.isDirectory()) return 1
    return a.name.localeCompare(b.name, 'id')
  })

  const nodes = []
  for (const entry of visibleEntries) {
    const fullPath = join(currentDir, entry.name)
    const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
    if (entry.isDirectory()) {
      const children = await readWorkspaceFileTree(workspacePath, fullPath)
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        type: 'directory',
        children
      })
    } else {
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        extension: extname(entry.name).toLowerCase(),
        type: 'file'
      })
    }
  }
  return nodes
}

function toCleanStringArray(val) {
  if (Array.isArray(val)) {
    return [...new Set(val.map((v) => String(v ?? '').trim()).filter(Boolean))]
  }
  if (typeof val === 'string' && val.trim()) {
    return [val.trim()]
  }
  return []
}

function parseMarkdownNoteMetadata(rawContent, fallbackTitle, fallbackField) {
  let title = fallbackTitle
  const tags = []
  const links = []
  let aliases = []
  const properties = {}
  let body = rawContent

  const fmMatch = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = rawContent.slice(fmMatch[0].length).trim()
    aliases = parseFrontmatterAliases(fmBlock)

    const parsedYaml = parseSimpleYaml(fmBlock)
    for (const [rawKey, rawVal] of Object.entries(parsedYaml)) {
      if (!rawKey || isForbiddenYamlKey(rawKey)) continue
      const lowerKey = rawKey.toLowerCase()

      if (lowerKey === 'title') {
        if (rawVal !== null && rawVal !== undefined && String(rawVal).trim()) {
          title = String(rawVal).trim()
        }
        continue
      }
      if (lowerKey === 'mastery' || lowerKey === 'penguasaan') continue
      if (lowerKey === 'tags') {
        for (const item of toCleanStringArray(rawVal)) {
          if (!tags.includes(item)) tags.push(item)
        }
        continue
      }
      if (lowerKey === 'links' || lowerKey === 'connections') {
        for (const item of toCleanStringArray(rawVal)) {
          if (!links.includes(item)) links.push(item)
        }
        continue
      }

      const propKey = lowerKey === 'alias' ? 'aliases' : rawKey
      if (propKey === 'aliases') {
        properties.aliases = aliases.length > 0 ? aliases : toCleanStringArray(rawVal)
      } else if (Array.isArray(rawVal)) {
        properties[propKey] = rawVal
          .filter((item) => !item || typeof item !== 'object')
          .map((item) => String(item ?? '').trim())
          .filter(Boolean)
      } else if (!rawVal || typeof rawVal !== 'object') {
        properties[propKey] = rawVal
      }
    }
  }

  for (const targetRef of parseMarkdownLinkTargetsFromBody(body)) {
    if (targetRef && !links.includes(targetRef)) {
      links.push(targetRef)
    }
  }

  const bidangCandidates = toCleanStringArray(properties.bidang)
  const resolvedField =
    fallbackField ||
    (tags.length > 0 && tags[0] !== 'Umum' ? tags[0] : null) ||
    (bidangCandidates.length > 0 ? bidangCandidates[0] : null)

  return {
    title,
    tags: tags.length > 0 ? tags : resolvedField ? [resolvedField] : [],
    field: resolvedField,
    links,
    aliases,
    properties,
    excerpt: body
      .replace(/^#+\s+.*$/gm, '')
      .replace(/\*\*Koneksi Konsep:\*\*.*$/gm, '')
      .trim()
      .slice(0, 220)
  }
}

export async function buildWorkspaceGraphData(workspacePath) {
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  let settings = {}
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
    } catch {
      settings = {}
    }
  }

  const registeredFields = Array.isArray(settings.fields)
    ? settings.fields.map((f) => String(f || '').trim()).filter(Boolean)
    : []
  const fieldSet = new Set(registeredFields)
  const registeredFieldMap = new Map()
  for (const fieldName of registeredFields) {
    registeredFieldMap.set(fieldName.toLowerCase(), fieldName)
    const sanitizedKey = sanitizeFileName(fieldName).toLowerCase()
    if (sanitizedKey && !registeredFieldMap.has(sanitizedKey)) {
      registeredFieldMap.set(sanitizedKey, fieldName)
    }
  }

  const nodes = []

  function resolveRegisteredFieldForNote(parsedTags, parsedProps, relPath) {
    for (const tag of Array.isArray(parsedTags) ? parsedTags : []) {
      const matched = registeredFieldMap.get(String(tag || '').trim().toLowerCase())
      if (matched) return matched
    }
    for (const b of toCleanStringArray(parsedProps?.bidang)) {
      const matched = registeredFieldMap.get(String(b || '').trim().toLowerCase())
      if (matched) return matched
    }
    const dirSegments = String(relPath || '').split('/').slice(0, -1)
    for (const seg of dirSegments) {
      const matched = registeredFieldMap.get(String(seg || '').trim().toLowerCase())
      if (matched) return matched
    }
    return null
  }

  async function scanWorkspaceMarkdownFiles(currentDir) {
    if (!existsSync(currentDir)) return
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      if (
        entry.isSymbolicLink() ||
        isHiddenAppEntryName(entry.name) ||
        entry.name.startsWith('.DS_Store')
      ) {
        continue
      }
      const fullPath = join(currentDir, entry.name)
      if (entry.isDirectory()) {
        await scanWorkspaceMarkdownFiles(fullPath)
      } else if (entry.isFile() && /\.(?:md|markdown)$/i.test(entry.name)) {
        const raw = await fs.readFile(fullPath, 'utf-8')
        const fallbackTitle = entry.name.replace(/\.(?:md|markdown)$/i, '')
        const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
        const parsed = parseMarkdownNoteMetadata(raw, fallbackTitle, null)
        const resolvedField = resolveRegisteredFieldForNote(parsed.tags, parsed.properties, relPath)
        const slashIdx = relPath.lastIndexOf('/')
        const folder = slashIdx !== -1 ? relPath.slice(0, slashIdx) : ''
        nodes.push({
          id: relPath,
          title: parsed.title,
          fileName: entry.name,
          path: fullPath,
          relativePath: relPath,
          folder,
          field: resolvedField,
          tags: parsed.tags,
          aliases: parsed.aliases,
          properties: parsed.properties,
          rawLinks: parsed.links,
          excerpt: parsed.excerpt
        })
      }
    }
  }

  await scanWorkspaceMarkdownFiles(workspacePath)

  const nodeBelongsToField = (node, fieldName) => {
    const targetLower = String(fieldName || '').trim().toLowerCase()
    if (!targetLower) return false
    if (String(node?.field || '').trim().toLowerCase() === targetLower) return true
    if (
      Array.isArray(node?.tags) &&
      node.tags.some((t) => String(t || '').trim().toLowerCase() === targetLower)
    ) {
      return true
    }
    return toCleanStringArray(node?.properties?.bidang).some(
      (b) => String(b || '').trim().toLowerCase() === targetLower
    )
  }

  const fields = Array.from(fieldSet).map((fieldName) => {
    const fieldNodes = nodes.filter((n) => nodeBelongsToField(n, fieldName))
    return {
      id: fieldName,
      name: fieldName,
      nodeCount: fieldNodes.length
    }
  })

  const linkLookup = buildNoteLinkLookup(nodes)
  const edgeMap = new Map()
  const links = []

  function addLink(sourceId, targetId, field = null, isImplicitClusterLink = false) {
    if (!sourceId || !targetId || sourceId === targetId) return
    const key = [sourceId, targetId].sort().join('::')
    const existing = edgeMap.get(key)
    if (existing) {
      if (!isImplicitClusterLink && existing.isImplicitClusterLink) {
        existing.source = sourceId
        existing.target = targetId
        existing.isImplicitClusterLink = false
      } else if (!isImplicitClusterLink && existing.source === targetId && existing.target === sourceId) {
        existing.bidirectional = true
      }
      return
    }
    const edgeObj = {
      id: key,
      source: sourceId,
      target: targetId,
      field,
      bidirectional: false,
      isImplicitClusterLink: Boolean(isImplicitClusterLink)
    }
    edgeMap.set(key, edgeObj)
    links.push(edgeObj)
  }

  for (const node of nodes) {
    for (const rawTarget of node.rawLinks || []) {
      const targetNode = resolveNoteTarget(node, rawTarget, linkLookup)
      if (targetNode) {
        addLink(
          node.id,
          targetNode.id,
          node.field && node.field === targetNode.field ? node.field : null,
          false
        )
      }
    }
  }

  for (const field of fields) {
    const memberNodes = nodes.filter((n) => nodeBelongsToField(n, field.name))
    if (memberNodes.length > 1) {
      const hubNode = memberNodes[0]
      for (let i = 1; i < memberNodes.length; i++) {
        const candidate = memberNodes[i]
        const hasAnyEdgeInField = links.some(
          (l) =>
            (l.source === candidate.id && memberNodes.some((m) => m.id === l.target)) ||
            (l.target === candidate.id && memberNodes.some((m) => m.id === l.source))
        )
        if (!hasAnyEdgeInField) {
          addLink(hubNode.id, candidate.id, field.name, true)
        }
      }
    }
  }

  const roadmaps = await loadAllWorkspaceRoadmaps(workspacePath, fields, nodes)

  return { settings, fields, nodes, links, roadmaps }
}

export async function createFieldWithNotesInWorkspace({
  workspacePath,
  fieldName,
  model = '',
  thinkingLevel = 'Medium',
  roadmapPlan = null,
  requireMinimumNodes = 0,
  mergeExisting = true,
  isEmpty = false,
  description = ''
}) {
  if (!workspacePath || !fieldName || !fieldName.trim()) {
    throw new Error('Nama bidang yang ingin dipelajari wajib diisi.')
  }
  const cleanField = sanitizeFileName(fieldName.trim())
  if (!cleanField || isForbiddenYamlKey(cleanField)) {
    throw new Error('Nama bidang tidak valid.')
  }
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  let settings = {}
  if (existsSync(settingsPath)) {
    try {
      settings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
    } catch {
      settings = {}
    }
  }
  const existingFields = Array.isArray(settings.fields) ? settings.fields : []
  const alreadyExists = existingFields.some(
    (f) => String(f || '').trim().toLowerCase() === cleanField.toLowerCase()
  )
  if (isEmpty && alreadyExists) {
    throw new Error(`Bidang "${cleanField}" sudah ada di workspace ini.`)
  }

  // Validate and persist roadmap before registering the field in settings.json
  if (isEmpty) {
    await createEmptyFieldRoadmap(workspacePath, cleanField, description)
  } else {
    await saveFieldRoadmapFromPlan(workspacePath, cleanField, roadmapPlan, {
      requireMinimumNodes,
      mergeExisting
    })
  }

  await withFileLock(settingsPath, async () => {
    let latestSettings = {}
    if (existsSync(settingsPath)) {
      try {
        latestSettings = JSON.parse(await fs.readFile(settingsPath, 'utf-8'))
      } catch {
        latestSettings = {}
      }
    }
    const latestFields = Array.isArray(latestSettings.fields) ? latestSettings.fields : []
    if (
      !latestFields.some((f) => String(f || '').trim().toLowerCase() === cleanField.toLowerCase())
    ) {
      latestFields.push(cleanField)
    }
    latestSettings.fields = latestFields
    if (!isEmpty) {
      latestSettings.aiDefaults = { model, thinkingLevel }
    }
    await writeJsonAtomic(settingsPath, latestSettings)
  })
  invalidateWorkspaceSettingsCache(workspacePath)

  const [fileTree, graphData] = await Promise.all([
    readWorkspaceFileTree(workspacePath),
    buildWorkspaceGraphData(workspacePath)
  ])
  return {
    createdField: cleanField,
    createdNotesCount: 0,
    fileTree,
    ...graphData
  }
}

export async function createNoteInWorkspace({
  workspacePath,
  title,
  field = null,
  targetDirPath = null,
  parentDirPath = null,
  tags = [],
  links = [],
  summary = '',
  body = null,
  openIfExists = false,
  syncTitleToFileName = false
}) {
  const created = await createNoteFile({
    workspacePath,
    title,
    field,
    targetDirPath,
    parentDirPath,
    tags,
    links,
    summary,
    body,
    openIfExists,
    syncTitleToFileName
  })

  const [fileTree, graphData] = await Promise.all([
    readWorkspaceFileTree(workspacePath),
    buildWorkspaceGraphData(workspacePath)
  ])
  return {
    createdNotePath: created.path,
    note: {
      path: created.path,
      relativePath: created.relativePath,
      fileName: created.fileName,
      title: created.title,
      content: created.content,
      existed: created.existed
    },
    fileTree,
    ...graphData
  }
}

export function createAiWorkspaceCallbacks() {
  return {
    createFieldWithNotes: createFieldWithNotesInWorkspace,
    createNote: createNoteInWorkspace,
    createPracticeFromAi: async (payload = {}) => {
      const wsPath = payload.workspacePath || activeWorkspaceContext.path
      const res = await createPracticeFromStructuredData({
        ...payload,
        workspacePath: wsPath
      })
      const [fileTree, graphData] = await Promise.all([
        readWorkspaceFileTree(wsPath),
        buildWorkspaceGraphData(wsPath)
      ])
      return { ...res, fileTree, ...graphData }
    },
    reloadWorkspaceData: async (workspacePath) => {
      const [fileTree, graphData] = await Promise.all([
        readWorkspaceFileTree(workspacePath),
        buildWorkspaceGraphData(workspacePath)
      ])
      return { fileTree, ...graphData }
    }
  }
}

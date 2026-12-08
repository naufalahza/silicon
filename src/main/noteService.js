import { join, basename, dirname, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import {
  resolveSafeWorkspacePath,
  resolveSafeSubpathSync,
  sanitizeSafeFolderName,
  isHiddenAppEntryName
} from './utils/pathGuard.js'
import { writeFileAtomic, withFileLock } from './utils/atomicFile.js'
import {
  normalizeInternalLinkTarget,
  parseFrontmatterAliases,
  buildNoteLinkLookup,
  resolveNoteTarget
} from './utils/noteLinkResolver.js'

const ALLOWED_NOTE_EXTENSIONS = new Set(['.md', '.markdown'])

function assertMarkdownNotePath(filePath) {
  const ext = extname(String(filePath || '')).toLowerCase()
  if (!ALLOWED_NOTE_EXTENSIONS.has(ext)) {
    throw new Error('Operasi catatan hanya diizinkan pada berkas Markdown (.md).')
  }
}

export function sanitizeNoteFileName(rawName) {
  return sanitizeSafeFolderName(rawName, 'Catatan Baru')
}

export function assertPathInsideWorkspace(workspacePath, targetPath) {
  if (!workspacePath || !targetPath) {
    throw new Error('Lokasi file catatan tidak valid.')
  }
  return resolveSafeSubpathSync(workspacePath, targetPath, {
    allowRoot: false,
    blockHiddenApp: true
  })
}

function escapeYamlScalar(value) {
  const str = String(value ?? '').trim()
  if (!str) return '""'
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return str
}

function unquoteYamlScalarSinglePass(raw) {
  const trimmed = String(raw || '').trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\([\\nrt"])/g, (_m, ch) => {
      if (ch === 'n') return '\n'
      if (ch === 'r') return '\r'
      if (ch === 't') return '\t'
      return ch
    })
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  return trimmed
}

export function serializeInitialNoteMarkdown({
  title,
  field = null,
  tags = [],
  links = [],
  summary = '',
  body = null
}) {
  const cleanTitle = String(title || 'Catatan Baru').trim()
  const mergedTags = []
  const seenTags = new Set()

  const addTag = (t) => {
    const clean = String(t || '').trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (!seenTags.has(key)) {
      seenTags.add(key)
      mergedTags.push(clean)
    }
  }

  if (field) addTag(field)
  if (Array.isArray(tags)) {
    for (const t of tags) addTag(t)
  }

  const tagsYaml =
    mergedTags.length > 0
      ? `tags:\n${mergedTags.map((t) => `  - ${escapeYamlScalar(t)}`).join('\n')}\n`
      : `tags: []\n`

  const linksYaml =
    Array.isArray(links) && links.length > 0
      ? `links:\n${links.map((l) => `  - ${escapeYamlScalar(l)}`).join('\n')}\n`
      : ''

  const frontmatter = `---\ntitle: ${escapeYamlScalar(cleanTitle)}\n${tagsYaml}${linksYaml}---`

  if (body !== null && body !== undefined) {
    const trimmedBody = String(body).replace(/^\n+/, '')
    return trimmedBody ? `${frontmatter}\n\n${trimmedBody}\n` : `${frontmatter}\n\n`
  }

  const wikilinksLine =
    Array.isArray(links) && links.length > 0
      ? `\n**Koneksi Konsep:** ${links.map((l) => `[[${l}]]`).join(' · ')}\n`
      : ''

  const summaryText =
    summary ||
    `Catatan pembelajaran untuk topik **${cleanTitle}**${field ? ` pada bidang *${field}*` : ''}.`

  return `${frontmatter}\n\n${summaryText}\n${wikilinksLine}`
}

async function resolveUniqueNotePath(targetDir, baseTitle) {
  const cleanBase = sanitizeNoteFileName(baseTitle)
  let candidate = join(targetDir, `${cleanBase}.md`)
  if (!existsSync(candidate)) {
    return candidate
  }
  let counter = 2
  while (counter < 1000) {
    candidate = join(targetDir, `${cleanBase} ${counter}.md`)
    if (!existsSync(candidate)) {
      return candidate
    }
    counter += 1
  }
  return join(targetDir, `${cleanBase}-${Date.now()}.md`)
}

async function collectMarkdownFiles(dirPath, results = []) {
  if (!existsSync(dirPath)) return results
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    if (
      entry.isSymbolicLink() ||
      isHiddenAppEntryName(entry.name) ||
      entry.name.startsWith('.DS_Store')
    ) {
      continue
    }
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectMarkdownFiles(full, results)
    } else if (entry.isFile() && /\.(?:md|markdown)$/i.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

function extractFrontmatterTitle(rawContent) {
  const fmMatch = String(rawContent || '').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!fmMatch) return null
  const titleMatch = fmMatch[1].match(/^title:[ \t]*([^\r\n]+?)[ \t]*$/m)
  return titleMatch ? unquoteYamlScalarSinglePass(titleMatch[1]) : null
}

function extractFrontmatterMeta(rawContent, fallbackTitle) {
  const fmMatch = String(rawContent || '').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!fmMatch) {
    return { title: fallbackTitle, aliases: [] }
  }
  const titleMatch = fmMatch[1].match(/^title:[ \t]*([^\r\n]+?)[ \t]*$/m)
  const title = titleMatch ? unquoteYamlScalarSinglePass(titleMatch[1]) || fallbackTitle : fallbackTitle
  const aliases = parseFrontmatterAliases(fmMatch[1])
  return { title, aliases }
}

export async function findExistingNoteByTitle(
  workspacePath,
  title,
  preferredField = null,
  currentFilePath = null
) {
  if (!workspacePath || !title) return null
  const norm = normalizeInternalLinkTarget(title)
  if (!norm.cleanPath || norm.isExternal || norm.isSameNoteOnly) return null

  const cleanTarget = norm.cleanPath.replace(/\.(?:md|markdown)$/i, '').trim()
  if (!cleanTarget) return null

  const sanitizedTitle = sanitizeNoteFileName(cleanTarget)
  const sanitizedTarget = sanitizedTitle.toLowerCase()

  const directCandidates = [join(workspacePath, `${sanitizedTitle}.md`)]
  if (preferredField) {
    const cleanFieldFolder = sanitizeNoteFileName(preferredField)
    directCandidates.push(join(workspacePath, cleanFieldFolder, `${sanitizedTitle}.md`))
  }

  for (const directPath of directCandidates) {
    try {
      const safeDirect = await resolveSafeWorkspacePath(workspacePath, directPath, {
        allowRoot: false
      })
      if (existsSync(safeDirect)) {
        return safeDirect
      }
    } catch {
      // Abaikan path tidak aman
    }
  }

  const allFiles = await collectMarkdownFiles(workspacePath, [])
  const nodes = []
  for (const filePath of allFiles) {
    const fileName = basename(filePath)
    const fallbackTitle = fileName.replace(/\.(?:md|markdown)$/i, '')
    let meta = { title: fallbackTitle, aliases: [] }
    try {
      const raw = await fs.readFile(filePath, 'utf-8')
      meta = extractFrontmatterMeta(raw, fallbackTitle)
    } catch {
      // Abaikan jika gagal membaca frontmatter
    }
    nodes.push({
      path: filePath,
      relativePath: relative(workspacePath, filePath).replace(/\\/g, '/'),
      fileName,
      title: meta.title,
      aliases: meta.aliases,
      field: preferredField || null
    })
  }

  const lookup = buildNoteLinkLookup(nodes)
  const sourceRel = currentFilePath
    ? relative(workspacePath, currentFilePath).replace(/\\/g, '/')
    : ''
  const matched = resolveNoteTarget(sourceRel, norm.cleanPath, lookup)
  if (matched?.path) {
    return matched.path
  }

  for (const node of nodes) {
    const baseName = basename(node.path, extname(node.path)).toLowerCase()
    if (baseName === sanitizedTarget) {
      return node.path
    }
  }

  return null
}

export async function createNoteFile({
  workspacePath,
  title,
  field = null,
  targetDirPath = null,
  parentDirPath = null,
  currentFilePath = null,
  tags = [],
  links = [],
  summary = '',
  body = null,
  openIfExists = false,
  syncTitleToFileName = false
}) {
  if (!workspacePath || !title || !String(title).trim()) {
    throw new Error('Judul catatan wajib diisi.')
  }

  const rawTitleInput = String(title).trim()
  const norm = normalizeInternalLinkTarget(rawTitleInput)
  const cleanField = field && String(field).trim() ? String(field).trim() : null

  if (openIfExists) {
    const existing = await findExistingNoteByTitle(
      workspacePath,
      rawTitleInput,
      cleanField,
      currentFilePath
    )
    if (existing) {
      const safeExisting = await resolveSafeWorkspacePath(workspacePath, existing, {
        allowRoot: false
      })
      assertMarkdownNotePath(safeExisting)
      const content = await fs.readFile(safeExisting, 'utf-8')
      const resolvedTitle =
        extractFrontmatterTitle(content) || basename(safeExisting, extname(safeExisting))
      return {
        path: safeExisting,
        relativePath: relative(workspacePath, safeExisting).replace(/\\/g, '/'),
        fileName: basename(safeExisting),
        title: resolvedTitle,
        content,
        existed: true,
        fragment: norm.fragment || ''
      }
    }
  }

  const cleanTitle =
    (norm.cleanPath || rawTitleInput).replace(/\.(?:md|markdown)$/i, '').trim() || rawTitleInput
  const requestedDir = targetDirPath || parentDirPath || workspacePath
  const targetDir = await resolveSafeWorkspacePath(workspacePath, requestedDir, {
    allowRoot: true
  })

  await fs.mkdir(targetDir, { recursive: true })
  const rawTargetFilePath = await resolveUniqueNotePath(targetDir, cleanTitle)
  const targetFilePath = await resolveSafeWorkspacePath(workspacePath, rawTargetFilePath, {
    allowRoot: false
  })
  const resolvedBaseTitle = basename(targetFilePath, extname(targetFilePath))
  const effectiveTitle =
    syncTitleToFileName || cleanTitle.toLowerCase() === 'catatan baru'
      ? resolvedBaseTitle
      : cleanTitle

  const content = serializeInitialNoteMarkdown({
    title: effectiveTitle,
    field: cleanField,
    tags,
    links,
    summary,
    body
  })

  await writeFileAtomic(targetFilePath, content, { encoding: 'utf-8' })

  return {
    path: targetFilePath,
    relativePath: relative(workspacePath, targetFilePath).replace(/\\/g, '/'),
    fileName: basename(targetFilePath),
    title: effectiveTitle,
    content,
    existed: false,
    fragment: norm.fragment || ''
  }
}

export async function readNoteFile({ workspacePath = null, filePath }) {
  if (!workspacePath || typeof workspacePath !== 'string' || !workspacePath.trim()) {
    throw new Error('Workspace aktif wajib tersedia untuk membaca file catatan.')
  }
  const safePath = await resolveSafeWorkspacePath(workspacePath, filePath, { allowRoot: false })
  assertMarkdownNotePath(safePath)
  if (!existsSync(safePath)) {
    throw new Error('File catatan tidak ditemukan.')
  }
  const stat = await fs.lstat(safePath)
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new Error('Target yang dipilih bukan berupa file catatan.')
  }
  const content = await fs.readFile(safePath, 'utf-8')
  return {
    path: safePath,
    relativePath: relative(workspacePath, safePath).replace(/\\/g, '/'),
    fileName: basename(safePath),
    content
  }
}

export async function saveNoteFile({
  workspacePath,
  filePath,
  content,
  newTitle = null,
  renameFile = false
}) {
  const safePath = await resolveSafeWorkspacePath(workspacePath, filePath, { allowRoot: false })
  assertMarkdownNotePath(safePath)

  try {
    const existingStat = await fs.lstat(safePath)
    if (existingStat.isSymbolicLink() || existingStat.isDirectory()) {
      throw new Error('Target bukan file catatan yang valid untuk disimpan.')
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err
  }

  return await withFileLock(safePath, async () => {
    await writeFileAtomic(safePath, String(content ?? ''), { encoding: 'utf-8' })

    let finalPath = safePath
    if (renameFile && newTitle && String(newTitle).trim()) {
      const desiredName = `${sanitizeNoteFileName(String(newTitle).trim())}.md`
      const currentName = basename(safePath)
      if (desiredName.toLowerCase() !== currentName.toLowerCase()) {
        const candidatePath = await resolveSafeWorkspacePath(
          workspacePath,
          join(dirname(safePath), desiredName),
          { allowRoot: false }
        )
        if (!existsSync(candidatePath)) {
          await fs.rename(safePath, candidatePath)
          finalPath = candidatePath
        }
      }
    }

    return {
      path: finalPath,
      relativePath: relative(workspacePath, finalPath).replace(/\\/g, '/'),
      fileName: basename(finalPath),
      content: String(content ?? '')
    }
  })
}

export async function deleteNoteFile({ workspacePath, filePath }) {
  const safePath = await resolveSafeWorkspacePath(workspacePath, filePath, { allowRoot: false })
  assertMarkdownNotePath(safePath)
  if (!existsSync(safePath)) {
    throw new Error('File catatan tidak ditemukan.')
  }
  const stat = await fs.lstat(safePath)
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    throw new Error('Target yang dipilih adalah folder, bukan file catatan.')
  }
  await fs.unlink(safePath)
  return {
    deletedPath: safePath
  }
}

import { join, basename, dirname, relative, resolve, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'

export function sanitizeNoteFileName(rawName) {
  const cleaned = String(rawName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || 'Catatan Baru'
}

export function assertPathInsideWorkspace(workspacePath, targetPath) {
  if (!workspacePath || !targetPath) {
    throw new Error('Lokasi file catatan tidak valid.')
  }
  const resolvedWs = resolve(workspacePath)
  const resolvedTarget = resolve(targetPath)
  const rel = relative(resolvedWs, resolvedTarget)
  if (!rel || rel.startsWith('..') || rel.includes(`..${process.platform === 'win32' ? '\\' : '/'}`)) {
    throw new Error('Akses file di luar direktori workspace tidak diizinkan.')
  }
  return resolvedTarget
}

function escapeYamlScalar(value) {
  const str = String(value ?? '').trim()
  if (!str) return '""'
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return str
}

export function serializeInitialNoteMarkdown({
  title,
  field = null,
  tags = [],
  mastery = 'PEMULA',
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

  const masteryYaml = mastery ? `mastery: ${String(mastery).toUpperCase()}\n` : ''
  const frontmatter = `---\ntitle: ${escapeYamlScalar(cleanTitle)}\n${tagsYaml}${masteryYaml}${linksYaml}---`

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
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectMarkdownFiles(full, results)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      results.push(full)
    }
  }
  return results
}

function extractFrontmatterTitle(rawContent) {
  const fmMatch = String(rawContent || '').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!fmMatch) return null
  const titleMatch = fmMatch[1].match(/^title:\s*["']?(.+?)["']?\s*$/m)
  return titleMatch ? titleMatch[1].trim() : null
}

export async function findExistingNoteByTitle(workspacePath, title, preferredField = null) {
  const cleanTarget = String(title || '').trim().toLowerCase()
  if (!workspacePath || !cleanTarget) return null

  const sanitizedTarget = sanitizeNoteFileName(title).toLowerCase()
  const notesDir = join(workspacePath, 'notes')

  // Prioritaskan folder field yang dimaksud jika tersedia
  if (preferredField) {
    const directPath = join(notesDir, sanitizeNoteFileName(preferredField), `${sanitizeNoteFileName(title)}.md`)
    if (existsSync(directPath)) {
      return directPath
    }
  }

  const allFiles = await collectMarkdownFiles(notesDir, [])
  for (const filePath of allFiles) {
    const baseName = basename(filePath, extname(filePath)).toLowerCase()
    if (baseName === cleanTarget || baseName === sanitizedTarget) {
      return filePath
    }
  }

  // Periksa frontmatter title sebagai fallback
  for (const filePath of allFiles) {
    try {
      const raw = await fs.readFile(filePath, 'utf-8')
      const fmTitle = extractFrontmatterTitle(raw)
      if (fmTitle && fmTitle.toLowerCase() === cleanTarget) {
        return filePath
      }
    } catch {
      // Abaikan file yang tidak bisa dibaca
    }
  }

  return null
}

export async function createNoteFile({
  workspacePath,
  title,
  field = null,
  tags = [],
  mastery = 'PEMULA',
  links = [],
  summary = '',
  body = null,
  openIfExists = false,
  syncTitleToFileName = false
}) {
  if (!workspacePath || !title || !String(title).trim()) {
    throw new Error('Judul catatan wajib diisi.')
  }

  const cleanTitle = String(title).trim()
  const cleanField = field && String(field).trim() ? sanitizeNoteFileName(String(field).trim()) : null

  if (openIfExists) {
    const existing = await findExistingNoteByTitle(workspacePath, cleanTitle, cleanField)
    if (existing) {
      const content = await fs.readFile(existing, 'utf-8')
      return {
        path: existing,
        relativePath: relative(workspacePath, existing).replace(/\\/g, '/'),
        fileName: basename(existing),
        content,
        existed: true
      }
    }
  }

  const targetDir = cleanField
    ? join(workspacePath, 'notes', cleanField)
    : join(workspacePath, 'notes')

  await fs.mkdir(targetDir, { recursive: true })
  const targetFilePath = await resolveUniqueNotePath(targetDir, cleanTitle)
  const resolvedBaseTitle = basename(targetFilePath, extname(targetFilePath))
  const effectiveTitle =
    syncTitleToFileName || cleanTitle.toLowerCase() === 'catatan baru'
      ? resolvedBaseTitle
      : cleanTitle

  const content = serializeInitialNoteMarkdown({
    title: effectiveTitle,
    field: cleanField,
    tags,
    mastery,
    links,
    summary,
    body
  })

  await fs.writeFile(targetFilePath, content, 'utf-8')

  return {
    path: targetFilePath,
    relativePath: relative(workspacePath, targetFilePath).replace(/\\/g, '/'),
    fileName: basename(targetFilePath),
    title: effectiveTitle,
    content,
    existed: false
  }
}

export async function readNoteFile({ workspacePath = null, filePath }) {
  if (!filePath || !existsSync(filePath)) {
    throw new Error('File catatan tidak ditemukan.')
  }
  const safePath = workspacePath ? assertPathInsideWorkspace(workspacePath, filePath) : resolve(filePath)
  const content = await fs.readFile(safePath, 'utf-8')
  return {
    path: safePath,
    relativePath: workspacePath ? relative(workspacePath, safePath).replace(/\\/g, '/') : basename(safePath),
    fileName: basename(safePath),
    content
  }
}

export async function saveNoteFile({ workspacePath, filePath, content, newTitle = null, renameFile = false }) {
  const safePath = assertPathInsideWorkspace(workspacePath, filePath)
  await fs.mkdir(dirname(safePath), { recursive: true })
  await fs.writeFile(safePath, String(content ?? ''), 'utf-8')

  let finalPath = safePath
  if (renameFile && newTitle && String(newTitle).trim()) {
    const desiredName = `${sanitizeNoteFileName(String(newTitle).trim())}.md`
    const currentName = basename(safePath)
    if (desiredName.toLowerCase() !== currentName.toLowerCase()) {
      const candidatePath = join(dirname(safePath), desiredName)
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
}

export async function deleteNoteFile({ workspacePath, filePath }) {
  const safePath = assertPathInsideWorkspace(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File catatan tidak ditemukan.')
  }
  await fs.unlink(safePath)
  return {
    deletedPath: safePath
  }
}

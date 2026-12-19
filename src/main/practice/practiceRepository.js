import { join, resolve, relative, basename, extname, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { resolveSafeWorkspacePath, resolveSafeSubpath } from '../utils/pathGuard.js'
import {
  getPracticeQuestionsDir,
  getPracticeCodingDir,
  getPracticeCodingSolutionsDir,
  assertInsidePracticeDir,
  collectPracticeQuestionFiles,
  collectPracticeCodingFiles,
  derivePracticeFallbackTitle,
  sanitizeCodingFolderSlug,
  migrateLegacyPracticeDirectory as migrateLegacyPracticeDirectoryRaw
} from '../utils/practiceStorage.js'
import {
  parseQuestionPracticeAuto,
  parseQuestionPracticeSummaryAuto,
  parseCodingPracticeAuto,
  isJsonPracticeContent
} from '../utils/practiceJson.js'
import { listWorkspaceSkills } from '../settingsService.js'
import { parsePracticeFrontmatter } from '../practiceParser.js'
import {
  FILE_NAME_TO_LANGUAGE,
  normalizeQuestionLanguageLabel,
  buildDefaultStarterTemplate
} from './codingTemplates.js'
import {
  buildCodingThreadId,
  getCodingSessionPathForProblem
} from '../ai/codingSessionStorage.js'

const PRACTICE_SUMMARY_CACHE_MAX = 2000
const PRACTICE_STAT_CONCURRENCY = 16
const practiceSummaryCache = new Map()

export const MAX_AI_PRACTICE_DIFFICULTY = 5

function setPracticeSummaryCache(filePath, entry) {
  if (practiceSummaryCache.has(filePath)) {
    practiceSummaryCache.delete(filePath)
  } else if (practiceSummaryCache.size >= PRACTICE_SUMMARY_CACHE_MAX) {
    const oldest = practiceSummaryCache.keys().next().value
    if (oldest !== undefined) practiceSummaryCache.delete(oldest)
  }
  practiceSummaryCache.set(filePath, entry)
}

export function invalidatePracticeSummaryCache(filePaths = null) {
  if (!filePaths) {
    practiceSummaryCache.clear()
    return
  }
  const list = Array.isArray(filePaths) ? filePaths : [filePaths]
  for (const p of list) {
    if (p) practiceSummaryCache.delete(p)
  }
}

export function clampAiPracticeDifficulty(difficulty, fallback = 3) {
  const parsed = Number(difficulty)
  if (!Number.isFinite(parsed)) return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, fallback))
  return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, Math.round(parsed)))
}

export function getDifficultyDescription(difficulty) {
  const d = clampAiPracticeDifficulty(difficulty, 2)
  const map = {
    1: 'Level 1/5 (Pengenalan Dasar): Definisi fundamental, konsep inti, dan identifikasi atau hitungan elementer langsung.',
    2: 'Level 2/5 (Pemahaman Konsep): Penerapan dasar, perbandingan konsep, dan penalaran langsung.',
    3: 'Level 3/5 (Aplikasi Standar): Studi skenario teknik standar, penurunan/perhitungan menengah, dan analisis algoritma/desain.',
    4: 'Level 4/5 (Analisis Mendalam): Trade-off arsitektur, pembuktian/analisis formal, edge case, dan penalaran multi-tahap.',
    5: 'Level 5/5 (Persiapan Ujian Sarjana): Kompleksitas sedikit di atas ujian perguruan tinggi sarjana, kombinasi beberapa konsep, analisis kritis, dan perhitungan presisi.'
  }
  return map[d] || map[2]
}

export function extractJsonFromAiText(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return null

  try {
    return JSON.parse(text)
  } catch {
    // Fall through to fenced block / brace extraction
  }

  const fenceRegex = /(?:```|~~~)(?:json)?\s*\n([\s\S]*?)\n(?:```|~~~)/gi
  let match
  while ((match = fenceRegex.exec(text)) !== null) {
    try {
      return JSON.parse(match[1].trim())
    } catch {
      // Try next fenced block
    }
  }

  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1))
    } catch {
      return null
    }
  }

  return null
}

async function assertInsideWorkspace(workspacePath, targetPath) {
  return await resolveSafeWorkspacePath(workspacePath, targetPath, { allowRoot: false })
}

export async function loadSelectedNotesContext(workspacePath, selectedNotePaths = []) {
  const contexts = []
  const resolvedNames = []

  for (const rawPath of Array.isArray(selectedNotePaths) ? selectedNotePaths : []) {
    if (!rawPath) continue
    try {
      const candidate = resolve(workspacePath, rawPath)
      const safePath = await assertInsideWorkspace(workspacePath, candidate)
      if (!existsSync(safePath)) continue
      const content = await fs.readFile(safePath, 'utf-8')
      const rel = relative(workspacePath, safePath).replace(/\\/g, '/')
      const title = basename(safePath, extname(safePath))
      resolvedNames.push(rel)
      contexts.push(`### Catatan: ${title} (${rel})\n${content.slice(0, 4500)}`)
    } catch {
      // Skip inaccessible note paths
    }
  }

  return {
    resolvedPaths: resolvedNames,
    contextText: contexts.join('\n\n---\n\n')
  }
}

export async function loadActiveSkillsText(workspacePath) {
  try {
    const skills = await listWorkspaceSkills(workspacePath)
    const active = skills.filter((s) => s.enabled !== false)
    if (active.length === 0) return ''
    return `\n\nPedoman Kapabilitas Aktif:\n${active
      .map((s) => `- ${s.name}: ${s.description}`)
      .join('\n')}`
  } catch {
    return ''
  }
}

async function listSavedCodingLanguages(solutionDir) {
  if (!solutionDir || !existsSync(solutionDir)) return []
  try {
    const entries = await fs.readdir(solutionDir, { withFileTypes: true })
    const langs = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const mapped = FILE_NAME_TO_LANGUAGE[entry.name]
      if (mapped && !langs.includes(mapped)) langs.push(mapped)
    }
    return langs
  } catch {
    return []
  }
}

export async function migrateLegacyPracticeDirectory(workspacePath) {
  return await migrateLegacyPracticeDirectoryRaw(workspacePath, {
    onMigratedFile: (srcFile, destFile) => {
      practiceSummaryCache.delete(srcFile)
      if (destFile) practiceSummaryCache.delete(destFile)
    }
  })
}

export async function listPracticeItems(workspacePath) {
  if (!workspacePath) return []

  const categories = [
    { dir: getPracticeQuestionsDir(workspacePath), category: 'questions' },
    { dir: getPracticeCodingDir(workspacePath), category: 'coding' }
  ]

  const items = []
  const entries = []

  for (const { dir, category } of categories) {
    const files =
      category === 'coding'
        ? await collectPracticeCodingFiles(dir, [])
        : await collectPracticeQuestionFiles(dir, [])
    for (const filePath of files) {
      entries.push({ filePath, category })
    }
  }

  for (let i = 0; i < entries.length; i += PRACTICE_STAT_CONCURRENCY) {
    const batch = entries.slice(i, i + PRACTICE_STAT_CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async ({ filePath, category }) => {
        try {
          const stat = await fs.stat(filePath)
          const cached = practiceSummaryCache.get(filePath)
          if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
            return cached.item
          }

          const raw = await fs.readFile(filePath, 'utf-8')
          const fallbackTitle = derivePracticeFallbackTitle(filePath)
          const relPath = relative(workspacePath, filePath).replace(/\\/g, '/')

          let item
          if (category === 'coding') {
            const parsed = parseCodingPracticeAuto(raw, fallbackTitle, filePath)
            const testCases = parsed.spec?.testCases || []
            const lastRun = parsed.spec?.lastRun || null
            const bugId = parsed.spec?.bugIdentification || null
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category: 'coding',
              codingMode: parsed.spec?.codingMode || 'implementation',
              languageMode: parsed.spec?.languageMode || 'restricted',
              allowedLanguages: parsed.spec?.allowedLanguages || [],
              bugIdentified: Boolean(!bugId?.enabled || bugId?.unlocked),
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: parsed.meta.language || parsed.spec?.language || 'Python',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: 1,
              solvedParts: lastRun?.passedCount || 0,
              totalParts: testCases.length,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          } else {
            const parsed = parseQuestionPracticeSummaryAuto(raw, fallbackTitle, filePath)
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category,
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: normalizeQuestionLanguageLabel(parsed.meta.language),
              style: parsed.style || 'to_the_point',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: 1,
              subQuestionCount: parsed.stats.subQuestionCount || 0,
              maxDepth: parsed.stats.maxDepth || 0,
              answerTypes: parsed.stats.answerTypes || [],
              solvedParts: parsed.stats.correctParts,
              answeredParts: parsed.stats.answeredParts,
              totalParts: parsed.stats.totalParts,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          }

          setPracticeSummaryCache(filePath, {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            item
          })
          return item
        } catch {
          practiceSummaryCache.delete(filePath)
          return null
        }
      })
    )
    for (const item of batchResults) {
      if (item) items.push(item)
    }
  }

  items.sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime()
    const tb = new Date(b.createdAt || 0).getTime()
    return tb - ta
  })

  return items
}

function sanitizeCodingSpecForClient(spec) {
  if (!spec || typeof spec !== 'object' || !Array.isArray(spec.testCases)) {
    return spec
  }
  return {
    ...spec,
    testCases: spec.testCases.map((tc) => {
      if (!tc?.isHidden) return tc
      return {
        ...tc,
        description: 'Kasus Uji Tersembunyi',
        input: null,
        expectedOutput: null,
        isHidden: true
      }
    })
  }
}

export function sanitizePracticeItemForClient(item) {
  if (!item || item.category !== 'coding' || !item.spec) {
    return item
  }
  return {
    ...item,
    spec: sanitizeCodingSpecForClient(item.spec)
  }
}

export async function readPracticeItemInternal(workspacePath, filePath) {
  const safePath = await assertInsidePracticeDir(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  const raw = await fs.readFile(safePath, 'utf-8')
  const relPath = relative(workspacePath, safePath).replace(/\\/g, '/')
  const fallbackTitle = derivePracticeFallbackTitle(safePath)
  let isCodingPath = relPath.toLowerCase().startsWith('.silicon/practice/coding/')
  if (!isCodingPath) {
    if (isJsonPracticeContent(raw, safePath)) {
      try {
        const parsedKind = JSON.parse(raw.replace(/^\uFEFF/, ''))
        isCodingPath = parsedKind?.kind === 'coding' || parsedKind?.meta?.type === 'coding'
      } catch {
        isCodingPath = false
      }
    } else {
      isCodingPath = parsePracticeFrontmatter(raw, fallbackTitle).meta.type === 'coding'
    }
  }

  if (isCodingPath) {
    const parsed = parseCodingPracticeAuto(raw, fallbackTitle, safePath)
    const activeLang = parsed.meta.language || parsed.spec?.language || 'Python'
    let studentCode =
      parsed.spec?.starterCodeByLanguage?.[activeLang] ||
      parsed.spec?.starterCode ||
      buildDefaultStarterTemplate(activeLang, parsed.meta.title || fallbackTitle)
    let solutionAbsPath = null
    let solutionDirPath = null

    if (parsed.meta.solution_file) {
      try {
        const candidate = await assertInsidePracticeDir(
          workspacePath,
          join(workspacePath, parsed.meta.solution_file)
        )
        solutionAbsPath = candidate
        solutionDirPath = dirname(candidate)
        if (existsSync(candidate)) {
          studentCode = await fs.readFile(candidate, 'utf-8')
        }
      } catch {
        solutionAbsPath = null
      }
    }

    if (!solutionDirPath) {
      const codingDir = resolve(getPracticeCodingDir(workspacePath))
      const parentDir = resolve(dirname(safePath))
      if (basename(safePath).toLowerCase() === 'problem.json' && parentDir !== codingDir) {
        solutionDirPath = join(parentDir, 'solutions')
      } else {
        const slug = sanitizeCodingFolderSlug(fallbackTitle)
        solutionDirPath = join(getPracticeCodingSolutionsDir(workspacePath), slug)
      }
    }

    const codingFiles = []
    if (Array.isArray(parsed.spec?.files) && parsed.spec.files.length > 0) {
      for (const fileSpec of parsed.spec.files) {
        try {
          const fileAbs = await resolveSafeSubpath(solutionDirPath, fileSpec.name, {
            allowRoot: false,
            blockHiddenApp: true
          })
          let content = String(fileSpec.content ?? '')
          if (!fileSpec.readOnly && existsSync(fileAbs)) {
            content = await fs.readFile(fileAbs, 'utf-8')
          }
          codingFiles.push({
            name: fileSpec.name,
            path: relative(workspacePath, fileAbs).replace(/\\/g, '/'),
            content,
            starterContent: String(fileSpec.content ?? ''),
            readOnly: Boolean(fileSpec.readOnly),
            isEntry: Boolean(fileSpec.isEntry)
          })
        } catch {
          // Skip invalid or out-of-bounds file entries
        }
      }
      if (codingFiles.length > 0) {
        const entryFile = codingFiles.find((f) => f.isEntry) || codingFiles[0]
        studentCode = entryFile.content
      }
    }

    const savedLanguages = await listSavedCodingLanguages(solutionDirPath)
    const aiSessionPath = getCodingSessionPathForProblem(safePath)
    const aiSessionThreadId =
      aiSessionPath && existsSync(aiSessionPath)
        ? buildCodingThreadId(workspacePath, safePath)
        : null

    return {
      id: relPath,
      path: safePath,
      relativePath: relPath,
      fileName: basename(safePath),
      category: 'coding',
      meta: parsed.meta,
      descriptionMarkdown: parsed.descriptionMarkdown,
      spec: parsed.spec,
      studentCode,
      codingFiles,
      solutionPath: solutionAbsPath,
      savedLanguages,
      aiSessionThreadId
    }
  }

  const parsed = parseQuestionPracticeAuto(raw, fallbackTitle, safePath)

  return {
    id: relPath,
    path: safePath,
    relativePath: relPath,
    fileName: basename(safePath),
    category: 'questions',
    meta: parsed.meta,
    question: parsed.question,
    stats: parsed.stats
  }
}

export async function readPracticeItem(workspacePath, filePath) {
  const item = await readPracticeItemInternal(workspacePath, filePath)
  return sanitizePracticeItemForClient(item)
}

export async function deletePracticeItem(workspacePath, filePath) {
  const safePath = await assertInsidePracticeDir(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  const codingDir = resolve(getPracticeCodingDir(workspacePath))
  const problemDir = resolve(dirname(safePath))
  let removedProblemDir = false

  try {
    const raw = await fs.readFile(safePath, 'utf-8')
    const fallbackTitle = derivePracticeFallbackTitle(safePath)
    let solutionFile = ''
    if (isJsonPracticeContent(raw, safePath)) {
      const parsed = JSON.parse(raw.replace(/^\uFEFF/, ''))
      solutionFile = String(parsed?.meta?.solution_file || '')
    } else {
      solutionFile = String(parsePracticeFrontmatter(raw, fallbackTitle).meta?.solution_file || '')
    }

    if (solutionFile) {
      try {
        const solAbs = await assertInsidePracticeDir(workspacePath, join(workspacePath, solutionFile))
        const solDir = dirname(solAbs)
        const solutionsRoot = resolve(getPracticeCodingSolutionsDir(workspacePath))
        const safeSolDir = await resolveSafeSubpath(solutionsRoot, solDir, {
          allowRoot: false,
          blockHiddenApp: true
        })
        if (existsSync(safeSolDir)) {
          const solStat = await fs.lstat(safeSolDir)
          if (!solStat.isSymbolicLink()) {
            await fs.rm(safeSolDir, { recursive: true, force: true })
          }
        }
      } catch {
        // Legacy solution directory absent or already cleaned
      }
    }
  } catch {
    // Proceed with primary practice file deletion
  }

  if (basename(safePath).toLowerCase() === 'problem.json' && problemDir !== codingDir) {
    try {
      const safeProblemDir = await resolveSafeSubpath(codingDir, problemDir, {
        allowRoot: false,
        blockHiddenApp: true
      })
      if (dirname(safeProblemDir) === codingDir && existsSync(safeProblemDir)) {
        const dirStat = await fs.lstat(safeProblemDir)
        if (!dirStat.isSymbolicLink() && dirStat.isDirectory()) {
          await fs.rm(safeProblemDir, { recursive: true, force: true })
          removedProblemDir = true
        }
      }
    } catch {
      removedProblemDir = false
    }
  }

  if (!removedProblemDir && existsSync(safePath)) {
    await fs.unlink(safePath)
  }
  practiceSummaryCache.delete(safePath)
  return { deletedPath: safePath }
}

import { join, dirname, relative, basename, extname, resolve } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { getPracticeRootDir, resolveSafePracticePath, resolveSafeSubpath } from './pathGuard.js'
import {
  parsePracticeFrontmatter,
  parseQuestionPracticeDocument,
  parseCodingPracticeDocument
} from '../practiceParser.js'
import { serializeQuestionPracticeJson, serializeCodingPracticeJson } from './practiceJson.js'
import { withFileLock, writeFileAtomic } from './atomicFile.js'

const WINDOWS_RESERVED_DEVICE_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const MIGRATION_IN_FLIGHT = new Map()

export function getPracticeQuestionsDir(workspacePath) {
  return join(getPracticeRootDir(workspacePath), 'questions')
}

export function getPracticeCodingDir(workspacePath) {
  return join(getPracticeRootDir(workspacePath), 'coding')
}

export function getPracticeCodingSolutionsDir(workspacePath) {
  return join(getPracticeCodingDir(workspacePath), '_solutions')
}

export async function assertInsidePracticeDir(workspacePath, targetPath) {
  return await resolveSafePracticePath(workspacePath, targetPath, { allowRoot: false })
}

export function derivePracticeFallbackTitle(filePath = '') {
  const cleanName = basename(String(filePath || '')).toLowerCase()
  if (cleanName === 'problem.json') {
    return basename(dirname(String(filePath || ''))) || 'Latihan Coding'
  }
  return basename(String(filePath || ''), extname(String(filePath || ''))) || 'Latihan'
}

export function withPracticeFileLock(filePath, fn) {
  return withFileLock(filePath, fn)
}

export async function writeTextAtomicUnlocked(filePath, content) {
  await writeFileAtomic(filePath, String(content ?? ''))
}

export async function writeJsonAtomicUnlocked(filePath, dataOrString) {
  const content =
    typeof dataOrString === 'string'
      ? dataOrString
      : `${JSON.stringify(dataOrString, null, 2)}\n`
  await writeTextAtomicUnlocked(filePath, content)
}

export async function writeTextAtomic(filePath, content) {
  return await withPracticeFileLock(filePath, async () => {
    await writeTextAtomicUnlocked(filePath, content)
  })
}

export async function writeJsonAtomic(filePath, dataOrString) {
  const content =
    typeof dataOrString === 'string'
      ? dataOrString
      : `${JSON.stringify(dataOrString, null, 2)}\n`
  await writeTextAtomic(filePath, content)
}

export function sanitizeQuestionFileSlug(raw = 'latihan') {
  let clean = String(raw || 'latihan')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
  if (!clean || clean === '.' || clean === '..') {
    return `Latihan-${Date.now()}`
  }
  if (WINDOWS_RESERVED_DEVICE_RE.test(clean)) {
    clean = `${clean}-soal`
  }
  return clean
}

export function sanitizeCodingFolderSlug(raw = 'coding') {
  let clean = String(raw || 'coding')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '')
  if (!clean || clean === 'solutions' || clean === '_solutions' || WINDOWS_RESERVED_DEVICE_RE.test(clean)) {
    clean = clean ? `${clean}-item` : `coding-${Date.now()}`
  }
  return clean
}

export async function resolveUniqueQuestionJsonPath(questionsDir, baseTitle) {
  await fs.mkdir(questionsDir, { recursive: true })
  const base = sanitizeQuestionFileSlug(baseTitle)
  let candidate = join(questionsDir, `${base}.json`)
  if (!existsSync(candidate)) return candidate
  let idx = 2
  while (idx < 1000) {
    candidate = join(questionsDir, `${base} ${idx}.json`)
    if (!existsSync(candidate)) return candidate
    idx += 1
  }
  return join(questionsDir, `${base}-${Date.now()}.json`)
}

export async function resolveUniqueCodingDir(codingDir, baseTitle) {
  await fs.mkdir(codingDir, { recursive: true })
  const baseSlug = sanitizeCodingFolderSlug(baseTitle)
  let slug = baseSlug
  let problemDir = join(codingDir, slug)
  let idx = 2
  while (existsSync(problemDir) && idx < 1000) {
    slug = `${baseSlug}-${idx}`
    problemDir = join(codingDir, slug)
    idx += 1
  }
  if (existsSync(problemDir)) {
    slug = `${baseSlug}-${Date.now()}`
    problemDir = join(codingDir, slug)
  }
  return {
    slug,
    problemDir,
    problemJsonPath: join(problemDir, 'problem.json'),
    solutionsDir: join(problemDir, 'solutions')
  }
}

export async function collectPracticeMdFiles(dirPath, results = []) {
  if (!existsSync(dirPath)) return results
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    if (
      entry.isSymbolicLink() ||
      entry.name.startsWith('.') ||
      entry.name === '_solutions' ||
      entry.name === 'solutions'
    ) {
      continue
    }
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectPracticeMdFiles(full, results)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      results.push(full)
    }
  }
  return results
}

export async function collectPracticeQuestionFiles(dirPath, results = []) {
  if (!existsSync(dirPath)) return results
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const lower = entry.name.toLowerCase()
    if (
      entry.isSymbolicLink() ||
      entry.name.startsWith('.') ||
      entry.name === '_solutions' ||
      entry.name === 'solutions' ||
      lower === 'index.json' ||
      lower.endsWith('.tmp')
    ) {
      continue
    }
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectPracticeQuestionFiles(full, results)
    } else if (entry.isFile() && lower.endsWith('.json')) {
      results.push(full)
    }
  }
  return results
}

export async function collectPracticeCodingFiles(codingDir, results = []) {
  if (!existsSync(codingDir)) return results
  const entries = await fs.readdir(codingDir, { withFileTypes: true })
  for (const entry of entries) {
    const lower = entry.name.toLowerCase()
    if (
      entry.isSymbolicLink() ||
      entry.name.startsWith('.') ||
      entry.name === '_solutions' ||
      entry.name === 'solutions' ||
      lower === 'index.json' ||
      lower.endsWith('.tmp')
    ) {
      continue
    }
    const full = join(codingDir, entry.name)
    if (entry.isDirectory()) {
      const problemJson = join(full, 'problem.json')
      if (existsSync(problemJson)) {
        try {
          const st = await fs.lstat(problemJson)
          if (!st.isSymbolicLink() && st.isFile()) {
            results.push(problemJson)
          }
        } catch {
          // Abaikan file tidak valid
        }
      }
    } else if (entry.isFile() && lower.endsWith('.json')) {
      results.push(full)
    }
  }
  return results
}

function isSiliconPracticeMarkdown(rawContent, expectedCategory) {
  const text = String(rawContent || '')
  if (expectedCategory === 'coding') {
    return (
      /(?:^|\n)type:[ \t]*['"]?coding['"]?[ \t]*(?:\r?\n|$)/i.test(text) ||
      /(?:^|\n)(?:~{3,}|`{3,})coding-spec\b/i.test(text)
    )
  }
  return (
    /(?:^|\n)type:[ \t]*['"]?questions?['"]?[ \t]*(?:\r?\n|$)/i.test(text) ||
    /(?:^|\n)(?:~{3,}|`{3,})question\b/i.test(text)
  )
}

async function removeDirIfEmpty(dirPath) {
  if (!existsSync(dirPath)) return
  try {
    const entries = await fs.readdir(dirPath)
    if (entries.length === 0) {
      await fs.rmdir(dirPath)
    }
  } catch {
    // Abaikan jika direktori tidak kosong atau tidak dapat dihapus
  }
}

async function resolveSafeSolutionSourceDir(workspacePath, allowedCodingRoots, solutionRel, fallbackSlugDirs) {
  const candidates = []
  const cleanRel = String(solutionRel || '').replace(/\\/g, '/').trim()
  if (cleanRel) {
    candidates.push(dirname(resolve(workspacePath, cleanRel)))
  }
  for (const dirCandidate of fallbackSlugDirs) {
    if (dirCandidate) candidates.push(dirCandidate)
  }

  for (const cand of candidates) {
    if (!existsSync(cand)) continue
    for (const root of allowedCodingRoots) {
      try {
        const safeDir = await resolveSafeSubpath(root, cand, {
          allowRoot: false,
          blockHiddenApp: true
        })
        const st = await fs.lstat(safeDir)
        if (!st.isSymbolicLink() && st.isDirectory()) {
          return { dir: safeDir, root }
        }
      } catch {
        // Coba root berikutnya
      }
    }
  }
  return null
}

async function copyDirectoryFilesSafely(srcDir, destDir) {
  await fs.mkdir(destDir, { recursive: true })
  const entries = await fs.readdir(srcDir, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.isSymbolicLink() || !entry.isFile()) continue
    const srcFile = join(srcDir, entry.name)
    const destFile = join(destDir, entry.name)
    if (!existsSync(destFile)) {
      await fs.copyFile(srcFile, destFile)
    }
  }
}

function normalizePathLookupKey(p) {
  return String(p || '').replace(/\\/g, '/').trim().toLowerCase()
}

async function remapMigratedPracticeReferences(workspacePath, pathMap = []) {
  if (!workspacePath || pathMap.length === 0) return

  const byKey = new Map()
  for (const entry of pathMap) {
    byKey.set(normalizePathLookupKey(entry.oldAbs), entry)
    byKey.set(normalizePathLookupKey(entry.oldRel), entry)
  }

  const findMapped = (rawKey) => byKey.get(normalizePathLookupKey(rawKey)) || null

  // 1. Perbarui .silicon/session.json bila ada tab/item latihan yang termigrasi
  const sessionPath = join(workspacePath, '.silicon', 'session.json')
  if (existsSync(sessionPath)) {
    try {
      const rawSession = await fs.readFile(sessionPath, 'utf-8')
      const session = JSON.parse(rawSession)
      let changed = false

      if (session && typeof session === 'object') {
        if (Array.isArray(session.tabs)) {
          session.tabs = session.tabs.map((tab) => {
            if (!tab || tab.kind !== 'practice-item' || !tab.path) return tab
            const mapped = findMapped(tab.path)
            if (!mapped) return tab
            changed = true
            return {
              ...tab,
              id: `practice-item:${mapped.newAbs}`,
              path: mapped.newAbs,
              fileName: basename(mapped.newAbs)
            }
          })
        }

        if (session.practice && typeof session.practice === 'object' && session.practice.activeFilePath) {
          const mappedActive = findMapped(session.practice.activeFilePath)
          if (mappedActive) {
            session.practice.activeFilePath = mappedActive.newAbs
            changed = true
          }
        }

        if (changed) {
          await writeJsonAtomic(sessionPath, session)
        }
      }
    } catch {
      // Abaikan jika session.json tidak valid
    }
  }

  // 2. Perbarui .silicon/roadmaps.json (linkedPracticeKeys / unlinkedPracticeKeys / entry paths)
  const roadmapsPath = join(workspacePath, '.silicon', 'roadmaps.json')
  if (existsSync(roadmapsPath)) {
    try {
      const rawRoadmaps = await fs.readFile(roadmapsPath, 'utf-8')
      const savedMap = JSON.parse(rawRoadmaps)
      let changed = false

      if (savedMap && typeof savedMap === 'object' && !Array.isArray(savedMap)) {
        for (const roadmap of Object.values(savedMap)) {
          if (!roadmap || !Array.isArray(roadmap.nodes)) continue
          for (const node of roadmap.nodes) {
            if (!node || typeof node !== 'object') continue

            for (const keyField of ['linkedPracticeKeys', 'unlinkedPracticeKeys']) {
              if (Array.isArray(node[keyField])) {
                node[keyField] = node[keyField].map((k) => {
                  const mapped = findMapped(k)
                  if (!mapped) return k
                  changed = true
                  return mapped.newRel
                })
              }
            }

            for (const listField of ['questions', 'coding']) {
              if (Array.isArray(node[listField])) {
                node[listField] = node[listField].map((pItem) => {
                  if (!pItem || typeof pItem !== 'object') return pItem
                  const mapped =
                    findMapped(pItem.filePath) ||
                    findMapped(pItem.relativePath) ||
                    findMapped(pItem.id)
                  if (!mapped) return pItem
                  changed = true
                  return {
                    ...pItem,
                    id: mapped.newRel,
                    filePath: mapped.newAbs,
                    relativePath: mapped.newRel
                  }
                })
              }
            }
          }
        }

        if (changed) {
          await writeJsonAtomic(roadmapsPath, savedMap)
        }
      }
    } catch {
      // Abaikan jika roadmaps.json tidak valid
    }
  }
}

/**
 * Memigrasikan berkas latihan Markdown lama:
 * 1) `<workspace>/practice/{questions,coding}/*.md`
 * 2) `<workspace>/.silicon/practice/{questions,coding}/*.md`
 * ke format JSON terstruktur di:
 * - `.silicon/practice/questions/<slug>.json`
 * - `.silicon/practice/coding/<slug>/problem.json` + `.silicon/practice/coding/<slug>/solutions/<file>`
 * Serta memperbarui referensi di `session.json` & `roadmaps.json` tanpa menyentuh file bebas user.
 */
export async function migrateLegacyPracticeDirectory(workspacePath, { onMigratedFile = null } = {}) {
  if (!workspacePath) return { migratedCount: 0, pathMap: [] }
  const wsKey = resolve(String(workspacePath)).toLowerCase()
  if (MIGRATION_IN_FLIGHT.has(wsKey)) {
    return await MIGRATION_IN_FLIGHT.get(wsKey)
  }
  const task = runMigrateLegacyPracticeDirectory(workspacePath, { onMigratedFile }).finally(() => {
    if (MIGRATION_IN_FLIGHT.get(wsKey) === task) {
      MIGRATION_IN_FLIGHT.delete(wsKey)
    }
  })
  MIGRATION_IN_FLIGHT.set(wsKey, task)
  return await task
}

async function runMigrateLegacyPracticeDirectory(workspacePath, { onMigratedFile = null } = {}) {
  const targetQDir = getPracticeQuestionsDir(workspacePath)
  const targetCDir = getPracticeCodingDir(workspacePath)
  const legacyRoot = join(workspacePath, 'practice')
  const legacyQDir = join(legacyRoot, 'questions')
  const legacyCDir = join(legacyRoot, 'coding')

  const allowedCodingRoots = [targetCDir]
  if (existsSync(legacyCDir)) {
    allowedCodingRoots.push(legacyCDir)
  }

  let migratedCount = 0
  const pathMap = []

  const questionSources = [
    { dir: legacyQDir, requireSiliconHeader: true },
    { dir: targetQDir, requireSiliconHeader: false }
  ]

  for (const { dir: sourceDir, requireSiliconHeader } of questionSources) {
    if (!existsSync(sourceDir)) continue
    let dirStat
    try {
      dirStat = await fs.lstat(sourceDir)
    } catch {
      continue
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) continue

    const mdFiles = await collectPracticeMdFiles(sourceDir, [])
    for (const srcFile of mdFiles) {
      try {
        const raw = await fs.readFile(srcFile, 'utf-8')
        if (requireSiliconHeader && !isSiliconPracticeMarkdown(raw, 'questions')) continue

        const relFromSource = relative(sourceDir, srcFile)
        const relDir = dirname(relFromSource)
        const stem = basename(srcFile, extname(srcFile))
        const parsed = parseQuestionPracticeDocument(raw, stem)

        const destSubDirRaw = relDir && relDir !== '.' ? join(targetQDir, relDir) : targetQDir
        const safeDestSubDir = await resolveSafePracticePath(workspacePath, destSubDirRaw, {
          allowRoot: false
        })

        const slug = sanitizeQuestionFileSlug(stem)
        let destJsonPath = join(safeDestSubDir, `${slug}.json`)
        if (existsSync(destJsonPath)) {
          destJsonPath = await resolveUniqueQuestionJsonPath(safeDestSubDir, stem)
        }
        destJsonPath = await resolveSafePracticePath(workspacePath, destJsonPath, {
          allowRoot: false
        })

        const jsonContent = serializeQuestionPracticeJson({
          meta: parsed.meta,
          question: parsed.question
        })
        await writeJsonAtomic(destJsonPath, jsonContent)
        await fs.unlink(srcFile)

        const oldRel = relative(workspacePath, srcFile).replace(/\\/g, '/')
        const newRel = relative(workspacePath, destJsonPath).replace(/\\/g, '/')
        pathMap.push({ oldAbs: srcFile, oldRel, newAbs: destJsonPath, newRel })
        onMigratedFile?.(srcFile, destJsonPath)
        migratedCount += 1
      } catch {
        // Jangan gagalkan pembukaan workspace jika satu file gagal dimigrasikan
      }
    }
  }

  const codingSources = [
    { dir: legacyCDir, requireSiliconHeader: true },
    { dir: targetCDir, requireSiliconHeader: false }
  ]

  for (const { dir: sourceDir, requireSiliconHeader } of codingSources) {
    if (!existsSync(sourceDir)) continue
    let dirStat
    try {
      dirStat = await fs.lstat(sourceDir)
    } catch {
      continue
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) continue

    const mdFiles = await collectPracticeMdFiles(sourceDir, [])
    for (const srcFile of mdFiles) {
      try {
        const raw = await fs.readFile(srcFile, 'utf-8')
        if (requireSiliconHeader && !isSiliconPracticeMarkdown(raw, 'coding')) continue

        const stem = basename(srcFile, extname(srcFile))
        const parsed = parseCodingPracticeDocument(raw, stem)
        const oldSolRel = String(parsed.meta?.solution_file || '').replace(/\\/g, '/').trim()

        let slugHint = stem
        const solSlugMatch = oldSolRel.match(/(?:^|\/)(?:_solutions|solutions)\/([^/]+)\/[^/]+$/i)
        if (solSlugMatch && solSlugMatch[1]) {
          slugHint = solSlugMatch[1]
        }

        const { problemJsonPath, solutionsDir } = await resolveUniqueCodingDir(targetCDir, slugHint)
        const safeProblemJsonPath = await resolveSafePracticePath(workspacePath, problemJsonPath, {
          allowRoot: false
        })
        const safeSolutionsDir = await resolveSafePracticePath(workspacePath, solutionsDir, {
          allowRoot: false
        })

        const stemSlug = sanitizeCodingFolderSlug(stem)
        const solDirInfo = await resolveSafeSolutionSourceDir(
          workspacePath,
          allowedCodingRoots,
          oldSolRel,
          [join(sourceDir, '_solutions', stemSlug), join(targetCDir, '_solutions', stemSlug)]
        )

        let newSolutionRel = ''
        if (solDirInfo) {
          await copyDirectoryFilesSafely(solDirInfo.dir, safeSolutionsDir)
          const oldFileName = oldSolRel ? basename(oldSolRel) : ''
          if (oldFileName && existsSync(join(safeSolutionsDir, oldFileName))) {
            newSolutionRel = relative(workspacePath, join(safeSolutionsDir, oldFileName)).replace(
              /\\/g,
              '/'
            )
          }
          // Hapus folder lama di _solutions/<slug> hanya jika benar-benar di dalam _solutions
          if (basename(dirname(solDirInfo.dir)) === '_solutions') {
            try {
              await fs.rm(solDirInfo.dir, { recursive: true, force: true })
            } catch {
              // Abaikan jika gagal menghapus folder solusi lama
            }
          }
        } else {
          await fs.mkdir(safeSolutionsDir, { recursive: true })
        }

        const jsonContent = serializeCodingPracticeJson({
          meta: {
            ...parsed.meta,
            solution_file: newSolutionRel
          },
          descriptionMarkdown: parsed.descriptionMarkdown,
          spec: parsed.spec
        })

        await writeJsonAtomic(safeProblemJsonPath, jsonContent)
        await fs.unlink(srcFile)

        const oldRel = relative(workspacePath, srcFile).replace(/\\/g, '/')
        const newRel = relative(workspacePath, safeProblemJsonPath).replace(/\\/g, '/')
        pathMap.push({ oldAbs: srcFile, oldRel, newAbs: safeProblemJsonPath, newRel })
        onMigratedFile?.(srcFile, safeProblemJsonPath)
        migratedCount += 1
      } catch {
        // Jangan gagalkan pembukaan workspace jika satu file gagal dimigrasikan
      }
    }
  }

  // Bersihkan direktori lama yang sudah kosong tanpa menghapus folder/file non-Silicon
  await removeDirIfEmpty(join(targetCDir, '_solutions'))
  await removeDirIfEmpty(join(legacyCDir, '_solutions'))
  await removeDirIfEmpty(legacyQDir)
  await removeDirIfEmpty(legacyCDir)
  await removeDirIfEmpty(legacyRoot)

  if (pathMap.length > 0) {
    await remapMigratedPracticeReferences(workspacePath, pathMap)
  }

  return { migratedCount, pathMap }
}

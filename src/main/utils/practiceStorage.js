import { join, dirname, relative } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { getPracticeRootDir, resolveSafePracticePath } from './pathGuard.js'
import { parsePracticeFrontmatter } from '../practiceParser.js'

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

export async function collectPracticeMdFiles(dirPath, results = []) {
  if (!existsSync(dirPath)) return results
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name === '_solutions') continue
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectPracticeMdFiles(full, results)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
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

/**
 * Memigrasikan berkas latihan Silicon lama dari `<workspace>/practice/{questions,coding}/`
 * ke lokasi internal baru `<workspace>/.silicon/practice/{questions,coding}/`.
 * Hanya memindahkan berkas yang teridentifikasi milik Silicon dan tidak pernah menghapus
 * berkas bebas milik pengguna.
 */
export async function migrateLegacyPracticeDirectory(workspacePath, { onMigratedFile = null } = {}) {
  if (!workspacePath) return { migratedCount: 0 }
  const legacyRoot = join(workspacePath, 'practice')
  if (!existsSync(legacyRoot)) return { migratedCount: 0 }

  try {
    const rootStat = await fs.lstat(legacyRoot)
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      return { migratedCount: 0 }
    }
  } catch {
    return { migratedCount: 0 }
  }

  let migratedCount = 0
  const pairs = [
    {
      category: 'questions',
      legacyDir: join(legacyRoot, 'questions'),
      targetDir: getPracticeQuestionsDir(workspacePath)
    },
    {
      category: 'coding',
      legacyDir: join(legacyRoot, 'coding'),
      targetDir: getPracticeCodingDir(workspacePath)
    }
  ]

  for (const { category, legacyDir, targetDir } of pairs) {
    if (!existsSync(legacyDir)) continue
    let dirStat
    try {
      dirStat = await fs.lstat(legacyDir)
    } catch {
      continue
    }
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) continue

    const legacyFiles = await collectPracticeMdFiles(legacyDir, [])
    for (const srcFile of legacyFiles) {
      try {
        const raw = await fs.readFile(srcFile, 'utf-8')
        if (!isSiliconPracticeMarkdown(raw, category)) continue

        const relFromLegacy = relative(legacyDir, srcFile)
        const destFile = await resolveSafePracticePath(
          workspacePath,
          join(targetDir, relFromLegacy),
          { allowRoot: false }
        )
        if (existsSync(destFile)) continue

        await fs.mkdir(dirname(destFile), { recursive: true })
        let contentToWrite = raw

        if (category === 'coding') {
          const { meta } = parsePracticeFrontmatter(raw)
          const oldSolRel = String(meta?.solution_file || '').replace(/\\/g, '/')
          if (/^practice\/coding\/_solutions\//i.test(oldSolRel)) {
            const newSolRel = `.silicon/${oldSolRel}`
            const oldSolDir = dirname(join(workspacePath, oldSolRel))
            const newSolDir = dirname(join(workspacePath, newSolRel))
            if (existsSync(oldSolDir)) {
              try {
                const solStat = await fs.lstat(oldSolDir)
                if (!solStat.isSymbolicLink() && solStat.isDirectory() && !existsSync(newSolDir)) {
                  await fs.mkdir(dirname(newSolDir), { recursive: true })
                  await fs.cp(oldSolDir, newSolDir, { recursive: true })
                  await fs.rm(oldSolDir, { recursive: true, force: true })
                }
              } catch {
                // Abaikan jika folder solusi gagal dipindah
              }
            }
            contentToWrite = raw.replace(
              /(solution_file:[ \t]*['"]?)practice\/coding\/_solutions\//i,
              '$1.silicon/practice/coding/_solutions/'
            )
          }
        }

        await fs.writeFile(destFile, contentToWrite, 'utf-8')
        await fs.unlink(srcFile)
        onMigratedFile?.(srcFile, destFile)
        migratedCount += 1
      } catch {
        // Jangan gagalkan pembukaan workspace jika satu file gagal dimigrasikan
      }
    }

    if (category === 'coding') {
      await removeDirIfEmpty(join(legacyDir, '_solutions'))
    }
    await removeDirIfEmpty(legacyDir)
  }

  await removeDirIfEmpty(legacyRoot)
  return { migratedCount }
}

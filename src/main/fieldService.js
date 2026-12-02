import { join, resolve } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { resolveSafeSubpath, sanitizeSafeFolderName } from './utils/pathGuard.js'
import { invalidateWorkspaceSettingsCache } from './settingsService.js'

async function removeDirectoryIfSafe(parentRoot, folderNames = []) {
  if (!existsSync(parentRoot)) return []
  const removedPaths = []
  const seen = new Set()

  for (const rawName of folderNames) {
    const clean = String(rawName || '').trim()
    if (!clean || clean === '.' || clean === '..') continue

    let safeTarget = null
    try {
      safeTarget = await resolveSafeSubpath(parentRoot, join(parentRoot, clean), {
        allowRoot: false,
        blockHiddenApp: true
      })
    } catch {
      continue
    }

    const key = resolve(safeTarget).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    if (existsSync(safeTarget)) {
      const stat = await fs.lstat(safeTarget)
      if (stat.isSymbolicLink()) {
        await fs.unlink(safeTarget)
      } else {
        await fs.rm(safeTarget, { recursive: true, force: true })
      }
      removedPaths.push(safeTarget)
    }
  }

  return removedPaths
}

/**
 * Menghapus sebuah Bidang (Field) beserta roadmap, catatan, sumber, dan tautan thread AI-nya.
 */
export async function deleteFieldResources(workspacePath, fieldName) {
  const cleanField = String(fieldName || '').trim()
  if (!workspacePath || !cleanField) {
    throw new Error('Workspace dan nama bidang yang akan dihapus wajib diisi.')
  }

  const lowerTarget = cleanField.toLowerCase()
  const sanitizedField = sanitizeSafeFolderName(cleanField, '')
  const folderCandidates = [cleanField]
  if (sanitizedField && sanitizedField.toLowerCase() !== lowerTarget) {
    folderCandidates.push(sanitizedField)
  }

  // 1. Hapus dari .silicon/settings.json (settings.fields)
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  if (existsSync(settingsPath)) {
    try {
      const raw = await fs.readFile(settingsPath, 'utf-8')
      const settings = JSON.parse(raw)
      if (settings && Array.isArray(settings.fields)) {
        const filtered = settings.fields.filter(
          (f) => String(f || '').trim().toLowerCase() !== lowerTarget
        )
        if (filtered.length !== settings.fields.length) {
          settings.fields = filtered
          await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8')
          invalidateWorkspaceSettingsCache(workspacePath)
        }
      }
    } catch {
      // Abaikan jika settings.json korup
    }
  }

  // 2. Hapus dari .silicon/roadmaps.json
  const roadmapsPath = join(workspacePath, '.silicon', 'roadmaps.json')
  if (existsSync(roadmapsPath)) {
    try {
      const raw = await fs.readFile(roadmapsPath, 'utf-8')
      const roadmapsMap = JSON.parse(raw)
      if (roadmapsMap && typeof roadmapsMap === 'object') {
        let modified = false
        for (const key of Object.keys(roadmapsMap)) {
          if (key.trim().toLowerCase() === lowerTarget) {
            delete roadmapsMap[key]
            modified = true
          }
        }
        if (modified) {
          await fs.writeFile(roadmapsPath, JSON.stringify(roadmapsMap, null, 2), 'utf-8')
        }
      }
    } catch {
      // Abaikan jika roadmaps.json korup
    }
  }

  // 3. Putuskan tautan topik dari .silicon/ai/threads/index.json & thread terkait
  const threadsDir = join(workspacePath, '.silicon', 'ai', 'threads')
  const threadsIndexPath = join(threadsDir, 'index.json')
  if (existsSync(threadsIndexPath)) {
    try {
      const raw = await fs.readFile(threadsIndexPath, 'utf-8')
      const indexData = JSON.parse(raw)
      if (indexData && typeof indexData === 'object') {
        let indexModified = false
        const unlinkedThreadIds = new Set()

        if (indexData.topicToThread && typeof indexData.topicToThread === 'object') {
          for (const [k, threadId] of Object.entries(indexData.topicToThread)) {
            if (k.trim().toLowerCase() === lowerTarget) {
              if (threadId) unlinkedThreadIds.add(threadId)
              delete indexData.topicToThread[k]
              indexModified = true
            }
          }
        }

        if (Array.isArray(indexData.threads)) {
          for (const t of indexData.threads) {
            if (t?.topicName && String(t.topicName).trim().toLowerCase() === lowerTarget) {
              if (t.id) unlinkedThreadIds.add(t.id)
              t.topicName = null
              t.mode = 'general'
              indexModified = true
            }
          }
        }

        if (indexModified) {
          await fs.writeFile(threadsIndexPath, JSON.stringify(indexData, null, 2), 'utf-8')
        }

        for (const threadId of unlinkedThreadIds) {
          const safeId = String(threadId || '').replace(/[^a-zA-Z0-9_-]/g, '')
          const threadFile = join(threadsDir, `${safeId}.json`)
          if (existsSync(threadFile)) {
            try {
              const threadObj = JSON.parse(await fs.readFile(threadFile, 'utf-8'))
              if (threadObj && typeof threadObj === 'object') {
                threadObj.topicName = null
                threadObj.mode = 'general'
                await fs.writeFile(threadFile, JSON.stringify(threadObj, null, 2), 'utf-8')
              }
            } catch {
              // Abaikan jika file thread rusak
            }
          }
        }
      }
    } catch {
      // Abaikan jika threads index korup
    }
  }

  // 4. Hapus folder notes/<Field>/ dan sources/<Field>/
  const removedNoteDirs = await removeDirectoryIfSafe(join(workspacePath, 'notes'), folderCandidates)
  const removedSourceDirs = await removeDirectoryIfSafe(
    join(workspacePath, 'sources'),
    folderCandidates
  )

  return {
    deletedField: cleanField,
    removedNoteDirs,
    removedSourceDirs
  }
}

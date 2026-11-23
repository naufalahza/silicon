import { join, resolve, relative, sep } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'

function sanitizeFolder(rawName) {
  return String(rawName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()
}

function isStrictSubpath(parentDir, candidatePath) {
  const resolvedParent = resolve(parentDir)
  const resolvedCandidate = resolve(candidatePath)
  const rel = relative(resolvedParent, resolvedCandidate)
  return Boolean(
    rel &&
      rel !== '.' &&
      !rel.startsWith('..') &&
      !rel.includes(`..${sep}`)
  )
}

async function removeDirectoryIfSafe(parentRoot, folderNames = []) {
  if (!existsSync(parentRoot)) return []
  const removedPaths = []
  const seen = new Set()

  for (const rawName of folderNames) {
    const clean = String(rawName || '').trim()
    if (!clean || clean === '.' || clean === '..') continue
    const targetPath = join(parentRoot, clean)
    const resolvedTarget = resolve(targetPath)
    if (seen.has(resolvedTarget.toLowerCase())) continue
    seen.add(resolvedTarget.toLowerCase())

    if (!isStrictSubpath(parentRoot, targetPath)) continue
    if (existsSync(targetPath)) {
      await fs.rm(targetPath, { recursive: true, force: true })
      removedPaths.push(targetPath)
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
  const sanitizedField = sanitizeFolder(cleanField)
  const folderCandidates = [cleanField]
  if (sanitizedField && sanitizedField.toLowerCase() !== lowerTarget) {
    folderCandidates.push(sanitizedField)
  }

  // 1. Hapus dari .app/settings.json (settings.fields)
  const settingsPath = join(workspacePath, '.app', 'settings.json')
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
        }
      }
    } catch {
      // Abaikan jika settings.json korup
    }
  }

  // 2. Hapus dari .app/roadmaps.json
  const roadmapsPath = join(workspacePath, '.app', 'roadmaps.json')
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

  // 3. Putuskan tautan topik dari .app/ai/threads/index.json & thread terkait
  const threadsDir = join(workspacePath, '.app', 'ai', 'threads')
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
              t.mode = 'create-field'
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
                threadObj.mode = 'create-field'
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

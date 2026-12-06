import { join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { invalidateWorkspaceSettingsCache } from './settingsService.js'
import { withFileLock, writeJsonAtomic } from './utils/atomicFile.js'

/**
 * Menghapus sebuah Bidang (Field) beserta data roadmap dan tautan thread AI-nya.
 * Catatan dan berkas bebas milik pengguna di dalam workspace tetap dipertahankan.
 */
export async function deleteFieldResources(workspacePath, fieldName) {
  const cleanField = String(fieldName || '').trim()
  if (!workspacePath || !cleanField) {
    throw new Error('Workspace dan nama bidang yang akan dihapus wajib diisi.')
  }

  const lowerTarget = cleanField.toLowerCase()

  // 1. Hapus dari .silicon/settings.json (settings.fields) secara atomik
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  if (existsSync(settingsPath)) {
    try {
      await withFileLock(settingsPath, async () => {
        if (!existsSync(settingsPath)) return
        const raw = await fs.readFile(settingsPath, 'utf-8')
        const settings = JSON.parse(raw)
        if (settings && Array.isArray(settings.fields)) {
          const filtered = settings.fields.filter(
            (f) => String(f || '').trim().toLowerCase() !== lowerTarget
          )
          if (filtered.length !== settings.fields.length) {
            settings.fields = filtered
            await writeJsonAtomic(settingsPath, settings, { lock: false })
            invalidateWorkspaceSettingsCache(workspacePath)
          }
        }
      })
    } catch {
      // Abaikan jika settings.json korup
    }
  }

  // 2. Hapus dari .silicon/roadmaps.json secara atomik
  const roadmapsPath = join(workspacePath, '.silicon', 'roadmaps.json')
  if (existsSync(roadmapsPath)) {
    try {
      await withFileLock(roadmapsPath, async () => {
        if (!existsSync(roadmapsPath)) return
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
            await writeJsonAtomic(roadmapsPath, roadmapsMap, { lock: false })
          }
        }
      })
    } catch {
      // Abaikan jika roadmaps.json korup
    }
  }

  // 3. Putuskan tautan topik dari .silicon/ai/threads/index.json & thread terkait
  const threadsDir = join(workspacePath, '.silicon', 'ai', 'threads')
  const threadsIndexPath = join(threadsDir, 'index.json')
  if (existsSync(threadsIndexPath)) {
    try {
      const unlinkedThreadIds = new Set()
      await withFileLock(threadsIndexPath, async () => {
        if (!existsSync(threadsIndexPath)) return
        const raw = await fs.readFile(threadsIndexPath, 'utf-8')
        const indexData = JSON.parse(raw)
        if (!indexData || typeof indexData !== 'object') return

        let indexModified = false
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
          await writeJsonAtomic(threadsIndexPath, indexData, { lock: false })
        }
      })

      for (const threadId of unlinkedThreadIds) {
        const safeId = String(threadId || '').replace(/[^a-zA-Z0-9_-]/g, '')
        const threadFile = join(threadsDir, `${safeId}.json`)
        if (existsSync(threadFile)) {
          try {
            await withFileLock(threadFile, async () => {
              if (!existsSync(threadFile)) return
              const threadObj = JSON.parse(await fs.readFile(threadFile, 'utf-8'))
              if (threadObj && typeof threadObj === 'object') {
                threadObj.topicName = null
                threadObj.mode = 'general'
                await writeJsonAtomic(threadFile, threadObj, { lock: false })
              }
            })
          } catch {
            // Abaikan jika file thread rusak
          }
        }
      }
    } catch {
      // Abaikan jika threads index korup
    }
  }

  return {
    deletedField: cleanField,
    removedNoteDirs: [],
    removedSourceDirs: []
  }
}

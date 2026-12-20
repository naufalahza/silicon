import { join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { withFileLock, writeJsonAtomic } from './utils/atomicFile.js'
import { isForbiddenYamlKey } from './utils/yamlLite.js'

/**
 * Menghapus sebuah Bidang (Field) beserta data roadmap dan tautan thread AI-nya.
 * Catatan dan berkas bebas milik pengguna di dalam workspace tetap dipertahankan.
 */
export async function deleteFieldResources(workspacePath, fieldName, options = {}) {
  const onSettingsChanged =
    typeof options?.onSettingsChanged === 'function' ? options.onSettingsChanged : null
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
            onSettingsChanged?.(workspacePath)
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

/**
 * Mengganti nama sebuah Bidang (Field) secara atomik pada settings, roadmap,
 * tautan thread AI, serta metadata latihan soal/coding terkait.
 */
export async function renameFieldResources(
  workspacePath,
  oldFieldName,
  newFieldName,
  options = {}
) {
  const onSettingsChanged =
    typeof options?.onSettingsChanged === 'function' ? options.onSettingsChanged : null
  const cleanOld = String(oldFieldName || '').trim()
  const cleanNew = String(newFieldName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()

  if (!workspacePath || !cleanOld) {
    throw new Error('Workspace dan nama bidang asal wajib diisi.')
  }
  if (!cleanNew || isForbiddenYamlKey(cleanNew)) {
    throw new Error('Nama bidang baru tidak valid atau tidak boleh kosong.')
  }
  if (cleanOld === cleanNew) {
    return {
      oldFieldName: cleanOld,
      newFieldName: cleanNew,
      unchanged: true
    }
  }

  const lowerOld = cleanOld.toLowerCase()
  const lowerNew = cleanNew.toLowerCase()

  // 1. Validasi duplikat & perbarui .silicon/settings.json secara atomik
  const settingsPath = join(workspacePath, '.silicon', 'settings.json')
  if (existsSync(settingsPath)) {
    await withFileLock(settingsPath, async () => {
      if (!existsSync(settingsPath)) return
      const raw = await fs.readFile(settingsPath, 'utf-8')
      const settings = JSON.parse(raw)
      if (!settings || !Array.isArray(settings.fields)) return

      const hasCollision = settings.fields.some((f) => {
        const key = String(f || '').trim().toLowerCase()
        return key === lowerNew && key !== lowerOld
      })
      if (hasCollision) {
        throw new Error(`Bidang "${cleanNew}" sudah ada di workspace ini.`)
      }

      let modified = false
      const nextFields = []
      let replaced = false
      for (const entry of settings.fields) {
        const entryClean = String(entry || '').trim()
        if (entryClean.toLowerCase() === lowerOld) {
          if (!replaced) {
            nextFields.push(cleanNew)
            replaced = true
          }
          if (entryClean !== cleanNew) modified = true
        } else {
          nextFields.push(entry)
        }
      }

      if (modified) {
        settings.fields = nextFields
        await writeJsonAtomic(settingsPath, settings, { lock: false })
        onSettingsChanged?.(workspacePath)
      }
    })
  }

  // 2. Perbarui kunci dan fieldName pada .silicon/roadmaps.json secara atomik
  const roadmapsPath = join(workspacePath, '.silicon', 'roadmaps.json')
  if (existsSync(roadmapsPath)) {
    await withFileLock(roadmapsPath, async () => {
      if (!existsSync(roadmapsPath)) return
      const raw = await fs.readFile(roadmapsPath, 'utf-8')
      const roadmapsMap = JSON.parse(raw)
      if (!roadmapsMap || typeof roadmapsMap !== 'object') return

      const keys = Object.keys(roadmapsMap)
      const collidingKey = keys.find((k) => {
        const lower = k.trim().toLowerCase()
        return lower === lowerNew && lower !== lowerOld
      })
      if (collidingKey) {
        throw new Error(`Bidang "${cleanNew}" sudah ada di workspace ini.`)
      }

      const matchingKeys = keys.filter((k) => k.trim().toLowerCase() === lowerOld)
      if (matchingKeys.length > 0) {
        const primaryKey = matchingKeys[0]
        const targetRoadmap = roadmapsMap[primaryKey]
        for (const k of matchingKeys) {
          delete roadmapsMap[k]
        }
        if (targetRoadmap && typeof targetRoadmap === 'object') {
          roadmapsMap[cleanNew] = {
            ...targetRoadmap,
            fieldName: cleanNew
          }
        }
        await writeJsonAtomic(roadmapsPath, roadmapsMap, { lock: false })
      }
    })
  }

  // 3. Perbarui tautan topik pada .silicon/ai/threads/index.json & file thread terkait
  const threadsDir = join(workspacePath, '.silicon', 'ai', 'threads')
  const threadsIndexPath = join(threadsDir, 'index.json')
  if (existsSync(threadsIndexPath)) {
    try {
      const updatedThreadIds = new Set()
      await withFileLock(threadsIndexPath, async () => {
        if (!existsSync(threadsIndexPath)) return
        const raw = await fs.readFile(threadsIndexPath, 'utf-8')
        const indexData = JSON.parse(raw)
        if (!indexData || typeof indexData !== 'object') return

        let indexModified = false
        if (indexData.topicToThread && typeof indexData.topicToThread === 'object') {
          let movedThreadId = null
          for (const [k, threadId] of Object.entries(indexData.topicToThread)) {
            if (k.trim().toLowerCase() === lowerOld) {
              if (threadId) {
                movedThreadId = movedThreadId || threadId
                updatedThreadIds.add(threadId)
              }
              delete indexData.topicToThread[k]
              indexModified = true
            }
          }
          if (movedThreadId) {
            indexData.topicToThread[cleanNew] = movedThreadId
            indexModified = true
          }
        }

        if (Array.isArray(indexData.threads)) {
          for (const t of indexData.threads) {
            if (t?.topicName && String(t.topicName).trim().toLowerCase() === lowerOld) {
              if (t.id) updatedThreadIds.add(t.id)
              t.topicName = cleanNew
              indexModified = true
            }
          }
        }

        if (indexModified) {
          await writeJsonAtomic(threadsIndexPath, indexData, { lock: false })
        }
      })

      for (const threadId of updatedThreadIds) {
        const safeId = String(threadId || '').replace(/[^a-zA-Z0-9_-]/g, '')
        const threadFile = join(threadsDir, `${safeId}.json`)
        if (existsSync(threadFile)) {
          try {
            await withFileLock(threadFile, async () => {
              if (!existsSync(threadFile)) return
              const threadObj = JSON.parse(await fs.readFile(threadFile, 'utf-8'))
              if (threadObj && typeof threadObj === 'object') {
                threadObj.topicName = cleanNew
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

  // 4. Perbarui metadata field pada latihan soal & coding di .silicon/practice/
  const questionsDir = join(workspacePath, '.silicon', 'practice', 'questions')
  if (existsSync(questionsDir)) {
    try {
      const entries = await fs.readdir(questionsDir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue
        const filePath = join(questionsDir, entry.name)
        try {
          await withFileLock(filePath, async () => {
            if (!existsSync(filePath)) return
            const doc = JSON.parse(await fs.readFile(filePath, 'utf-8'))
            if (!doc || typeof doc !== 'object') return
            let modified = false
            if (typeof doc.field === 'string' && doc.field.trim().toLowerCase() === lowerOld) {
              doc.field = cleanNew
              modified = true
            }
            if (
              doc.question &&
              typeof doc.question === 'object' &&
              typeof doc.question.field === 'string' &&
              doc.question.field.trim().toLowerCase() === lowerOld
            ) {
              doc.question.field = cleanNew
              modified = true
            }
            if (modified) {
              await writeJsonAtomic(filePath, doc, { lock: false })
            }
          })
        } catch {
          // Abaikan jika berkas soal rusak
        }
      }
    } catch {
      // Abaikan jika direktori soal tidak dapat dibaca
    }
  }

  const codingDir = join(workspacePath, '.silicon', 'practice', 'coding')
  if (existsSync(codingDir)) {
    try {
      const entries = await fs.readdir(codingDir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const problemPath = join(codingDir, entry.name, 'problem.json')
        if (!existsSync(problemPath)) continue
        try {
          await withFileLock(problemPath, async () => {
            if (!existsSync(problemPath)) return
            const doc = JSON.parse(await fs.readFile(problemPath, 'utf-8'))
            if (!doc || typeof doc !== 'object') return
            if (typeof doc.field === 'string' && doc.field.trim().toLowerCase() === lowerOld) {
              doc.field = cleanNew
              await writeJsonAtomic(problemPath, doc, { lock: false })
            }
          })
        } catch {
          // Abaikan jika berkas coding rusak
        }
      }
    } catch {
      // Abaikan jika direktori coding tidak dapat dibaca
    }
  }

  return {
    oldFieldName: cleanOld,
    newFieldName: cleanNew,
    unchanged: false
  }
}

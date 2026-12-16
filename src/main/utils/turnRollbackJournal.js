import fs from 'fs/promises'
import { existsSync } from 'fs'
import { dirname, resolve, relative, isAbsolute } from 'path'
import { withFileLock, writeFileAtomic } from './atomicFile.js'

function normalizePathKey(targetPath) {
  const abs = resolve(String(targetPath || ''))
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

function isStrictlyInsideDir(rootDir, candidatePath) {
  const absRoot = resolve(String(rootDir || ''))
  const absCandidate = resolve(String(candidatePath || ''))
  const rel = relative(absRoot, absCandidate)
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
}

/**
 * Jurnal transaksional per-giliran AI untuk mencatat snapshot sebelum penulisan berkas
 * (semua jenis berkas, bidang/roadmap, catatan, dan latihan soal/coding) agar dapat
 * di-rollback sepenuhnya ke kondisi semula saat pengguna menekan tombol "Berhenti".
 *
 * @param {string} workspacePath
 */
export function createTurnRollbackJournal(workspacePath) {
  const absWorkspace = workspacePath ? resolve(String(workspacePath)) : ''
  /** @type {Map<string, { absPath: string, existed: boolean, buffer: Buffer | null }>} */
  const fileSnapshots = new Map()
  /** @type {Map<string, string>} key -> absDirPath (direktori baru yang boleh dihapus bila kosong) */
  const createdDirs = new Map()
  /** @type {Map<string, string>} key -> absDirPath (direktori terisolasi baru, mis. folder soal coding) */
  const createdIsolatedDirs = new Map()
  /** @type {Set<Promise<unknown>>} */
  const pendingWrites = new Set()

  let writeDetected = false
  let rolledBack = false

  function recordMissingAncestors(filePath) {
    if (!absWorkspace) return
    let cursor = dirname(resolve(filePath))
    while (isStrictlyInsideDir(absWorkspace, cursor)) {
      if (existsSync(cursor)) break
      const key = normalizePathKey(cursor)
      if (!createdDirs.has(key)) {
        createdDirs.set(key, cursor)
      }
      const parent = dirname(cursor)
      if (parent === cursor) break
      cursor = parent
    }
  }

  /**
   * Mencatat kondisi awal berkas SEBELUM ditulis.
   * Hanya snapshot pertama dalam satu giliran yang disimpan agar rollback
   * mengembalikan kondisi sebelum penulisan pertama.
   *
   * @param {string} targetPath
   */
  async function recordBeforeWrite(targetPath) {
    if (!targetPath || !absWorkspace) return false
    const absPath = resolve(String(targetPath))
    if (!isStrictlyInsideDir(absWorkspace, absPath)) return false

    writeDetected = true
    const key = normalizePathKey(absPath)
    if (fileSnapshots.has(key)) return true

    try {
      const stat = await fs.lstat(absPath)
      if (stat.isFile()) {
        const buffer = await fs.readFile(absPath)
        fileSnapshots.set(key, { absPath, existed: true, buffer })
        return true
      }
      return false
    } catch (err) {
      if (err?.code === 'ENOENT') {
        recordMissingAncestors(absPath)
        fileSnapshots.set(key, { absPath, existed: false, buffer: null })
        return true
      }
      throw err
    }
  }

  /**
   * Mencatat berkas baru yang dibuat oleh tool dengan path unik dinamis
   * (mis. catatan baru atau file latihan soal JSON).
   *
   * @param {string} targetPath
   */
  function recordNewFile(targetPath) {
    if (!targetPath || !absWorkspace) return false
    const absPath = resolve(String(targetPath))
    if (!isStrictlyInsideDir(absWorkspace, absPath)) return false

    writeDetected = true
    const key = normalizePathKey(absPath)
    if (!fileSnapshots.has(key)) {
      fileSnapshots.set(key, { absPath, existed: false, buffer: null })
    }
    return true
  }

  /**
   * Mencatat direktori baru yang dibuat penuh oleh tool pada giliran ini
   * (mis. direktori `.silicon/practice/coding/<slug>` beserta subfoldernya).
   *
   * @param {string} dirPath
   */
  function recordNewIsolatedDirectory(dirPath) {
    if (!dirPath || !absWorkspace) return false
    const absDir = resolve(String(dirPath))
    if (!isStrictlyInsideDir(absWorkspace, absDir)) return false

    writeDetected = true
    const key = normalizePathKey(absDir)
    if (!createdIsolatedDirs.has(key)) {
      createdIsolatedDirs.set(key, absDir)
    }
    return true
  }

  /**
   * Melacak promise operasi penulisan yang sedang berjalan agar rollback
   * menunggu seluruh penulisan in-flight selesai sebelum memulihkan disk.
   *
   * @template T
   * @param {Promise<T> | (() => Promise<T>)} taskOrPromise
   * @returns {Promise<T>}
   */
  function trackWrite(taskOrPromise) {
    writeDetected = true
    const p = typeof taskOrPromise === 'function' ? Promise.resolve().then(taskOrPromise) : Promise.resolve(taskOrPromise)
    pendingWrites.add(p)
    const cleanup = () => {
      pendingWrites.delete(p)
    }
    p.then(cleanup, cleanup)
    return p
  }

  function hasWrites() {
    return (
      writeDetected ||
      fileSnapshots.size > 0 ||
      createdDirs.size > 0 ||
      createdIsolatedDirs.size > 0
    )
  }

  function getAffectedPaths() {
    const paths = new Set()
    for (const entry of fileSnapshots.values()) {
      paths.add(entry.absPath)
    }
    for (const dir of createdIsolatedDirs.values()) {
      paths.add(dir)
    }
    return Array.from(paths)
  }

  /**
   * Mengembalikan seluruh berkas & direktori yang tersentuh pada giliran ini
   * ke kondisi sebelum giliran dimulai. Idempoten.
   */
  async function rollback() {
    if (rolledBack) {
      return {
        rolledBack: false,
        restoredCount: 0,
        deletedCount: 0,
        affectedPaths: [],
        errors: []
      }
    }
    rolledBack = true

    if (pendingWrites.size > 0) {
      await Promise.allSettled(Array.from(pendingWrites))
    }

    const errors = []
    let restoredCount = 0
    let deletedCount = 0
    const affectedPaths = getAffectedPaths()

    // 1. Hapus berkas baru terlebih dahulu & pulihkan berkas lama
    for (const entry of fileSnapshots.values()) {
      try {
        if (entry.existed) {
          await withFileLock(entry.absPath, async () => {
            await writeFileAtomic(entry.absPath, entry.buffer ?? Buffer.alloc(0))
          })
          restoredCount += 1
        } else {
          await withFileLock(entry.absPath, async () => {
            await fs.rm(entry.absPath, { force: true })
          })
          deletedCount += 1
        }
      } catch (err) {
        errors.push({ path: entry.absPath, error: err?.message || String(err) })
      }
    }

    // 2. Hapus direktori terisolasi baru (mis. direktori soal coding)
    const isolatedList = Array.from(createdIsolatedDirs.values()).sort((a, b) => b.length - a.length)
    for (const absDir of isolatedList) {
      try {
        if (existsSync(absDir)) {
          await fs.rm(absDir, { recursive: true, force: true })
          deletedCount += 1
        }
      } catch (err) {
        errors.push({ path: absDir, error: err?.message || String(err) })
      }
    }

    // 3. Hapus direktori induk baru yang kosong (terdalam ke terluar agar aman)
    const dirList = Array.from(createdDirs.values()).sort((a, b) => b.length - a.length)
    for (const absDir of dirList) {
      try {
        if (existsSync(absDir)) {
          await fs.rmdir(absDir)
        }
      } catch {
        // Abaikan jika direktori tidak kosong (berisi berkas pra-eksisting milik user)
      }
    }

    return {
      rolledBack: restoredCount > 0 || deletedCount > 0 || affectedPaths.length > 0,
      restoredCount,
      deletedCount,
      affectedPaths,
      errors
    }
  }

  return {
    recordBeforeWrite,
    recordNewFile,
    recordNewIsolatedDirectory,
    trackWrite,
    hasWrites,
    getAffectedPaths,
    rollback
  }
}

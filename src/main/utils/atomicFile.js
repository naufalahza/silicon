import fs from 'fs/promises'
import { dirname, join, resolve } from 'path'
import crypto from 'crypto'
import { AsyncLocalStorage } from 'async_hooks'

const FILE_LOCKS = new Map()
const LOCK_CONTEXT = new AsyncLocalStorage()

function normalizeLockKey(filePath) {
  const abs = resolve(String(filePath || ''))
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

/**
 * Menjalankan operasi baca-ubah-tulis secara serial per berkas
 * guna mencegah lost-update maupun race condition antar IPC.
 * Re-entrant untuk rantai pemanggilan asinkron yang sama (via AsyncLocalStorage)
 * agar helper bersarang pada berkas yang sama tidak pernah deadlock.
 *
 * @template T
 * @param {string} filePath
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
export async function withFileLock(filePath, task) {
  const key = normalizeLockKey(filePath)
  const heldLocks = LOCK_CONTEXT.getStore()
  if (heldLocks && heldLocks.has(key)) {
    return await task()
  }

  const prev = FILE_LOCKS.get(key) || Promise.resolve()
  let releaseNext
  const current = new Promise((r) => {
    releaseNext = r
  })
  const tail = prev.catch(() => {}).then(() => current)
  FILE_LOCKS.set(key, tail)

  await prev.catch(() => {})
  const nextHeld = new Set(heldLocks || [])
  nextHeld.add(key)
  try {
    return await LOCK_CONTEXT.run(nextHeld, task)
  } finally {
    releaseNext()
    if (FILE_LOCKS.get(key) === tail) {
      FILE_LOCKS.delete(key)
    }
  }
}

async function renameWithWindowsRetry(tempPath, targetPath, maxAttempts = 5) {
  let lastErr = null
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await fs.rename(tempPath, targetPath)
      return
    } catch (err) {
      lastErr = err
      const retryable = err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES')
      if (!retryable || attempt === maxAttempts - 1) {
        throw err
      }
      await new Promise((r) => setTimeout(r, 20 * (attempt + 1)))
    }
  }
  throw lastErr
}

/**
 * Menulis berkas secara atomik menggunakan temp file di direktori yang sama lalu `rename`.
 * Aman terhadap crash di tengah penulisan dan retry EPERM/EBUSY di Windows.
 *
 * @param {string} filePath
 * @param {string | Buffer} content
 * @param {{ encoding?: BufferEncoding, mode?: number }} [options]
 */
export async function writeFileAtomic(filePath, content, options = {}) {
  const dir = dirname(filePath)
  await fs.mkdir(dir, { recursive: true })
  const nonce = crypto.randomBytes(6).toString('hex')
  const tempPath = join(dir, `.tmp.${process.pid}.${Date.now()}.${nonce}`)
  const writeOpts =
    typeof content === 'string'
      ? { encoding: options.encoding || 'utf-8', ...(options.mode ? { mode: options.mode } : {}) }
      : options.mode
        ? { mode: options.mode }
        : undefined

  try {
    await fs.writeFile(tempPath, content, writeOpts)
    await renameWithWindowsRetry(tempPath, filePath)
  } catch (err) {
    await fs.unlink(tempPath).catch(() => {})
    throw err
  }
}

/**
 * Menulis JSON secara atomik dengan serialisasi per-file mutex opsional.
 *
 * @param {string} filePath
 * @param {unknown} data
 * @param {{ mode?: number, lock?: boolean }} [options]
 */
export async function writeJsonAtomic(filePath, data, options = {}) {
  const json = JSON.stringify(data, null, 2)
  const doWrite = () => writeFileAtomic(filePath, json, { encoding: 'utf-8', mode: options.mode })
  if (options.lock === false) {
    return await doWrite()
  }
  return await withFileLock(filePath, doWrite)
}

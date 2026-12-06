import { resolve, relative, sep, dirname, basename, isAbsolute, join } from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'

const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
export const WORKSPACE_META_DIR = '.silicon'
export const WORKSPACE_PRACTICE_SUBDIR = 'practice'

/**
 * Mengembalikan path direktori akar penyimpanan latihan internal (`.silicon/practice`).
 */
export function getPracticeRootDir(workspacePath) {
  if (!workspacePath || typeof workspacePath !== 'string' || !workspacePath.trim()) {
    throw new Error('Workspace aktif tidak valid atau belum terbuka.')
  }
  return join(workspacePath, WORKSPACE_META_DIR, WORKSPACE_PRACTICE_SUBDIR)
}

/**
 * Memeriksa apakah path relatif mengandung segmen folder internal `.silicon`
 * (case-insensitive serta tahan terhadap bypass trailing dot/spasi di NTFS Windows seperti `.silicon.`).
 */
export function isHiddenAppPath(relPath) {
  if (!relPath) return false
  const segments = String(relPath).split(/[/\\]+/).filter(Boolean)
  for (const seg of segments) {
    const normalized = seg.replace(/[. ]+$/, '').toLowerCase()
    if (normalized === WORKSPACE_META_DIR) {
      return true
    }
  }
  return false
}

/**
 * Memeriksa apakah satu nama segmen entry direktori merupakan folder internal `.silicon`.
 */
export function isHiddenAppEntryName(entryName) {
  const normalized = String(entryName || '')
    .trim()
    .replace(/[. ]+$/, '')
    .toLowerCase()
  return normalized === WORKSPACE_META_DIR
}

/**
 * Menyelesaikan realpath kanonik untuk path yang mungkin belum ada pada segmen akhirnya,
 * dengan menelusuri direktori induk terdekat yang sudah ada di disk.
 * Menolak dangling symlink saat `realpath` melempar ENOENT agar operasi tulis tidak kabur keluar workspace.
 */
async function resolveExistingRealpath(targetPath) {
  const resolved = resolve(targetPath)
  const missingSegments = []
  let current = resolved

  while (true) {
    try {
      const realCurrent = await fs.realpath(current)
      return missingSegments.length > 0 ? resolve(realCurrent, ...missingSegments.reverse()) : realCurrent
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        // Cek apakah `current` adalah dangling symlink agar write tidak mengikuti symlink ke luar root
        try {
          const lstat = await fs.lstat(current)
          if (lstat.isSymbolicLink()) {
            throw new Error('Akses path ditolak: tautan simbolik tidak valid atau menunjuk ke luar direktori.')
          }
        } catch (lstatErr) {
          if (lstatErr && lstatErr.code !== 'ENOENT' && lstatErr.code !== 'ENOTDIR') {
            throw lstatErr
          }
        }
        const parent = dirname(current)
        if (parent === current) {
          return resolved
        }
        missingSegments.push(basename(current))
        current = parent
        continue
      }
      throw err
    }
  }
}

function resolveExistingRealpathSync(targetPath) {
  const resolved = resolve(targetPath)
  const missingSegments = []
  let current = resolved

  while (true) {
    try {
      const realCurrent = fsSync.realpathSync(current)
      return missingSegments.length > 0 ? resolve(realCurrent, ...missingSegments.reverse()) : realCurrent
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        try {
          const lstat = fsSync.lstatSync(current)
          if (lstat.isSymbolicLink()) {
            throw new Error('Akses path ditolak: tautan simbolik tidak valid atau menunjuk ke luar direktori.')
          }
        } catch (lstatErr) {
          if (lstatErr && lstatErr.code !== 'ENOENT' && lstatErr.code !== 'ENOTDIR') {
            throw lstatErr
          }
        }
        const parent = dirname(current)
        if (parent === current) {
          return resolved
        }
        missingSegments.push(basename(current))
        current = parent
        continue
      }
      throw err
    }
  }
}

/**
 * Memeriksa apakah `rel` menunjukkan path yang aman di dalam root:
 * - Menolak cross-drive di Windows (`path.isAbsolute(rel)` atau prefix drive `C:`)
 * - Menolak NTFS Alternate Data Streams (`:`) di segmen mana pun
 * - Menolak traversal keluar (`..`, `..\`, `../`)
 * - Menolak root itu sendiri bila `allowRoot` false
 */
function assertRelativeWithinRoot(rel, { allowRoot = false, blockHiddenApp = false } = {}) {
  if (rel === '') {
    if (!allowRoot) {
      throw new Error('Akses path ditolak: target tidak boleh berupa direktori root.')
    }
    return
  }

  // Pada Windows, path.relative('D:\\ws', 'C:\\Windows') mengembalikan 'C:\\Windows' (absolut!).
  if (isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) {
    throw new Error('Akses path ditolak: lokasi berada di luar direktori yang diizinkan.')
  }

  // Tolak NTFS Alternate Data Streams (mis. `file.md:stream` atau `.silicon:ads`)
  if (rel.includes(':')) {
    throw new Error('Akses path ditolak: karakter titik dua tidak diizinkan pada path relatif.')
  }

  if (rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith('../') || rel.startsWith('..\\')) {
    throw new Error('Akses path ditolak: lokasi berada di luar direktori yang diizinkan.')
  }

  if (blockHiddenApp && isHiddenAppPath(rel)) {
    throw new Error('Akses ke direktori internal aplikasi tidak diizinkan.')
  }
}

function assertValidPathInputs(rootDir, targetPath) {
  if (!rootDir || typeof rootDir !== 'string' || !rootDir.trim()) {
    throw new Error('Direktori dasar tidak valid.')
  }
  if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error('Path target tidak valid.')
  }
  if (rootDir.includes('\0') || targetPath.includes('\0')) {
    throw new Error('Path mengandung karakter tidak valid.')
  }
  // Tolak path drive-relative Windows (mis. `C:foo.md` tanpa slash setelah `:`)
  if (!isAbsolute(targetPath) && /^[a-zA-Z]:/.test(targetPath)) {
    throw new Error('Akses path ditolak: format path relatif drive tidak diizinkan.')
  }
}

/**
 * Memastikan `targetPath` berada di dalam `rootDir` (mendukung pengecekan symlink/junction,
 * dangling symlink, cross-drive Windows, NTFS ADS, sibling prefix, dan pemblokiran folder internal).
 *
 * @param {string} rootDir
 * @param {string} targetPath
 * @param {{ allowRoot?: boolean, blockHiddenApp?: boolean }} [options]
 * @returns {Promise<string>} Path kanonik yang aman
 */
export async function resolveSafeSubpath(
  rootDir,
  targetPath,
  { allowRoot = false, blockHiddenApp = false } = {}
) {
  assertValidPathInputs(rootDir, targetPath)

  const rawRoot = resolve(rootDir)
  const rawCandidate = isAbsolute(targetPath) ? resolve(targetPath) : resolve(rawRoot, targetPath)

  // Cek awal terhadap path mentah (mencegah akses ke symlink yang berada di dalam `.silicon/` atau ADS)
  const rawRel = relative(rawRoot, rawCandidate)
  assertRelativeWithinRoot(rawRel, { allowRoot, blockHiddenApp })

  // Cek kanonik melalui realpath untuk mencegah pelarian via symlink / NTFS junction / dangling symlink
  const canonicalRoot = await resolveExistingRealpath(rawRoot)
  const canonicalTarget = await resolveExistingRealpath(rawCandidate)
  const canonicalRel = relative(canonicalRoot, canonicalTarget)
  assertRelativeWithinRoot(canonicalRel, { allowRoot, blockHiddenApp })

  return canonicalTarget
}

/**
 * Versi sinkron dari `resolveSafeSubpath` untuk fungsi yang tidak async.
 */
export function resolveSafeSubpathSync(
  rootDir,
  targetPath,
  { allowRoot = false, blockHiddenApp = false } = {}
) {
  assertValidPathInputs(rootDir, targetPath)

  const rawRoot = resolve(rootDir)
  const rawCandidate = isAbsolute(targetPath) ? resolve(targetPath) : resolve(rawRoot, targetPath)

  const rawRel = relative(rawRoot, rawCandidate)
  assertRelativeWithinRoot(rawRel, { allowRoot, blockHiddenApp })

  const canonicalRoot = resolveExistingRealpathSync(rawRoot)
  const canonicalTarget = resolveExistingRealpathSync(rawCandidate)
  const canonicalRel = relative(canonicalRoot, canonicalTarget)
  assertRelativeWithinRoot(canonicalRel, { allowRoot, blockHiddenApp })

  return canonicalTarget
}

/**
 * Guard tunggal untuk seluruh operasi file di dalam Workspace.
 * - Wajib memiliki `workspacePath` yang valid (menolak null/kosong).
 * - Secara default memblokir seluruh akses ke direktori internal `.silicon` (kecuali `allowAppDir: true`).
 *
 * @param {string} workspacePath
 * @param {string} targetPath
 * @param {{ allowRoot?: boolean, allowAppDir?: boolean }} [options]
 * @returns {Promise<string>} Path kanonik yang terverifikasi aman
 */
export async function resolveSafeWorkspacePath(
  workspacePath,
  targetPath,
  { allowRoot = false, allowAppDir = false } = {}
) {
  if (!workspacePath || typeof workspacePath !== 'string' || !workspacePath.trim()) {
    throw new Error('Workspace aktif tidak valid atau belum terbuka.')
  }
  return await resolveSafeSubpath(workspacePath, targetPath, {
    allowRoot,
    blockHiddenApp: !allowAppDir
  })
}

/**
 * Guard ketat khusus untuk berkas latihan di dalam `<workspace>/.silicon/practice/`.
 * Mencegah pelarian ke `.silicon/settings.json`, `.silicon/roadmaps.json`, `.silicon/ai/`,
 * maupun keluar dari direktori latihan internal.
 *
 * @param {string} workspacePath
 * @param {string} targetPath
 * @param {{ allowRoot?: boolean }} [options]
 * @returns {Promise<string>} Path kanonik yang aman di dalam `.silicon/practice/`
 */
export async function resolveSafePracticePath(
  workspacePath,
  targetPath,
  { allowRoot = false } = {}
) {
  const practiceRoot = getPracticeRootDir(workspacePath)
  if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim()) {
    throw new Error('Path berkas latihan tidak valid.')
  }
  if (targetPath.includes('\0')) {
    throw new Error('Path mengandung karakter tidak valid.')
  }

  let candidate = targetPath
  if (!isAbsolute(targetPath)) {
    const normalizedRel = targetPath.replace(/\\/g, '/').replace(/^\.\//, '')
    if (/^\.silicon\/practice(?:\/|$)/i.test(normalizedRel)) {
      candidate = resolve(workspacePath, normalizedRel)
    } else {
      candidate = resolve(practiceRoot, targetPath)
    }
  }

  return await resolveSafeSubpath(practiceRoot, candidate, {
    allowRoot,
    blockHiddenApp: true
  })
}

/**
 * Memvalidasi nama file/folder tunggal dari input pengguna (untuk create/rename/move).
 * Menolak path separator, `.` / `..`, nama reserved Windows, trailing dot/space, dan `.silicon`.
 */
export function assertSafeEntryName(rawName, { allowHiddenApp = false } = {}) {
  const name = String(rawName ?? '').trim()
  if (!name) {
    throw new Error('Nama file atau folder tidak boleh kosong.')
  }
  if (name.includes('\0') || /[\x00-\x1f]/.test(name)) {
    throw new Error('Nama file atau folder mengandung karakter kontrol tidak valid.')
  }
  if (name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new Error('Nama file atau folder tidak boleh mengandung pemisah direktori atau segmen relatif.')
  }
  if (/[<>:"|?*]/.test(name)) {
    throw new Error('Nama file atau folder mengandung karakter yang tidak diizinkan sistem file.')
  }
  if (/[. ]$/.test(name)) {
    throw new Error('Nama file atau folder tidak boleh diakhiri dengan titik atau spasi.')
  }
  if (WINDOWS_RESERVED_NAMES.test(name)) {
    throw new Error('Nama file atau folder tersebut dicadangkan oleh sistem operasi.')
  }
  if (!allowHiddenApp && isHiddenAppEntryName(name)) {
    throw new Error('Nama folder tersebut dicadangkan untuk kebutuhan internal aplikasi.')
  }
  return name
}

/**
 * Menormalkan nama folder (seperti nama Field atau Workspace) menjadi segmen direktori yang aman.
 */
export function sanitizeSafeFolderName(rawName, fallback = 'Umum') {
  let clean = String(rawName || '')
    .replace(/[\x00-\x1f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')

  if (!clean || clean === '.' || clean === '..' || isHiddenAppEntryName(clean)) {
    return fallback
  }
  if (WINDOWS_RESERVED_NAMES.test(clean)) {
    clean = `${clean}_dir`
  }
  return clean
}

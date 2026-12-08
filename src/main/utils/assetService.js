import { resolve, dirname, basename, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { resolveSafeWorkspacePath, isHiddenAppPath } from './pathGuard.js'

const MAX_INLINE_MEDIA_BYTES = 25 * 1024 * 1024 // 25 MB
const MAX_MARKDOWN_EMBED_BYTES = 512 * 1024 // 512 KB

const IMAGE_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif'
}

const AUDIO_MIME_TYPES = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac'
}

const VIDEO_MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg'
}

function cleanAndDecodeEmbedTarget(rawTarget = '') {
  const { cleanTarget } = parseEmbedTargetParts(rawTarget)
  return cleanTarget
}

function parseEmbedTargetParts(rawTarget = '') {
  let raw = String(rawTarget || '').trim()
  if (!raw) {
    throw new Error('Path konten tidak boleh kosong.')
  }
  if (raw.startsWith('<') && raw.endsWith('>') && raw.length > 2) {
    raw = raw.slice(1, -1).trim()
  }
  const qIdx = raw.indexOf('?')
  const hIdx = raw.indexOf('#')
  const fragment = hIdx !== -1 ? raw.slice(hIdx + 1) : ''
  let cutIdx = raw.length
  if (qIdx !== -1) cutIdx = Math.min(cutIdx, qIdx)
  if (hIdx !== -1) cutIdx = Math.min(cutIdx, hIdx)
  raw = raw.slice(0, cutIdx).trim()

  if (!raw) {
    throw new Error('Path konten tidak valid.')
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    throw new Error('Skema tautan eksternal tidak dapat dibaca sebagai file lokal.')
  }

  const cleanTarget = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => {
      try {
        return decodeURIComponent(seg)
      } catch {
        return seg
      }
    })
    .join('/')
  return { cleanTarget, fragment }
}

async function resolveBaseDir(workspacePath, currentFilePath) {
  let baseDir = workspacePath
  if (currentFilePath && typeof currentFilePath === 'string' && currentFilePath.trim()) {
    try {
      const safeCurrent = await resolveSafeWorkspacePath(workspacePath, currentFilePath, {
        allowRoot: true
      })
      if (existsSync(safeCurrent)) {
        const curStat = await fs.lstat(safeCurrent)
        baseDir = curStat.isDirectory() ? safeCurrent : dirname(safeCurrent)
      }
    } catch {
      baseDir = workspacePath
    }
  }
  return baseDir
}

export async function resolveWorkspaceLink({ workspacePath, currentFilePath = null, targetPath }) {
  try {
    const { cleanTarget, fragment } = parseEmbedTargetParts(targetPath)
    const baseDir = await resolveBaseDir(workspacePath, currentFilePath)
    const rawCandidate = cleanTarget.startsWith('/')
      ? resolve(workspacePath, cleanTarget.slice(1))
      : resolve(baseDir, cleanTarget)

    let safeTargetPath = await resolveSafeWorkspacePath(workspacePath, rawCandidate, {
      allowRoot: false
    })

    if (!existsSync(safeTargetPath) && !/\.(?:md|markdown)$/i.test(cleanTarget)) {
      const mdCandidate = `${rawCandidate}.md`
      const safeMd = await resolveSafeWorkspacePath(workspacePath, mdCandidate, { allowRoot: false })
      if (existsSync(safeMd)) {
        safeTargetPath = safeMd
      }
    }

    if (!existsSync(safeTargetPath)) {
      return { ok: false, reason: 'not_found', message: 'File tujuan tidak ditemukan di workspace.' }
    }

    const st = await fs.lstat(safeTargetPath)
    if (st.isSymbolicLink()) {
      return { ok: false, reason: 'forbidden', message: 'Akses tautan simbolik tidak diizinkan.' }
    }
    if (!st.isFile()) {
      return { ok: false, reason: 'not_file', message: 'Target tautan berupa folder, bukan berkas.' }
    }

    const canonicalPath = await fs.realpath(safeTargetPath)
    const relCanonical = relative(workspacePath, canonicalPath).replace(/\\/g, '/')
    if (!relCanonical || relCanonical.startsWith('..') || isHiddenAppPath(relCanonical)) {
      return { ok: false, reason: 'forbidden', message: 'Target tautan berada di luar area yang diizinkan.' }
    }

    const ext = extname(canonicalPath).toLowerCase()
    return {
      ok: true,
      path: canonicalPath,
      relativePath: relCanonical,
      fileName: basename(canonicalPath),
      extension: ext,
      isMarkdown: ext === '.md' || ext === '.markdown',
      fragment
    }
  } catch (err) {
    return { ok: false, reason: 'invalid', message: err?.message || 'Target tautan tidak valid.' }
  }
}

/**
 * Membaca konten embed lokal (`![alt](../../assets/Figures/Figure%203.1.png)`)
 * relatif terhadap catatan yang sedang terbuka di dalam batas aman workspace.
 */
export async function readWorkspaceAsset({ workspacePath, currentFilePath = null, targetPath }) {
  try {
    const cleanTarget = cleanAndDecodeEmbedTarget(targetPath)
    let baseDir = workspacePath

    if (currentFilePath && typeof currentFilePath === 'string' && currentFilePath.trim()) {
      try {
        const safeCurrent = await resolveSafeWorkspacePath(workspacePath, currentFilePath, {
          allowRoot: true
        })
        if (existsSync(safeCurrent)) {
          const curStat = await fs.lstat(safeCurrent)
          baseDir = curStat.isDirectory() ? safeCurrent : dirname(safeCurrent)
        }
      } catch {
        baseDir = workspacePath
      }
    }

    const candidate = cleanTarget.startsWith('/')
      ? resolve(workspacePath, cleanTarget.slice(1))
      : resolve(baseDir, cleanTarget)

    const safeAssetPath = await resolveSafeWorkspacePath(workspacePath, candidate, {
      allowRoot: false
    })

    if (!existsSync(safeAssetPath)) {
      return {
        ok: false,
        reason: 'not_found',
        message: 'File konten tidak ditemukan di workspace.'
      }
    }

    const st = await fs.lstat(safeAssetPath)
    if (st.isSymbolicLink()) {
      return {
        ok: false,
        reason: 'forbidden',
        message: 'Akses tautan simbolik tidak diizinkan.'
      }
    }
    if (!st.isFile()) {
      return {
        ok: false,
        reason: 'not_file',
        message: 'Target bukan berupa berkas.'
      }
    }

    const ext = extname(safeAssetPath).toLowerCase()
    const fileName = basename(safeAssetPath)
    const relativePath = relative(workspacePath, safeAssetPath).replace(/\\/g, '/')
    const sizeBytes = st.size

    const imgMime = IMAGE_MIME_TYPES[ext]
    const audioMime = AUDIO_MIME_TYPES[ext]
    const videoMime = VIDEO_MIME_TYPES[ext]
    const mediaMime = imgMime || audioMime || videoMime
    const mediaKind = imgMime ? 'image' : audioMime ? 'audio' : videoMime ? 'video' : null

    if (mediaKind && mediaMime) {
      if (sizeBytes > MAX_INLINE_MEDIA_BYTES) {
        return {
          ok: true,
          kind: 'file',
          extension: ext,
          fileName,
          relativePath,
          path: safeAssetPath,
          sizeBytes,
          tooLarge: true
        }
      }
      const buf = await fs.readFile(safeAssetPath)
      return {
        ok: true,
        kind: mediaKind,
        mimeType: mediaMime,
        dataUrl: `data:${mediaMime};base64,${buf.toString('base64')}`,
        extension: ext,
        fileName,
        relativePath,
        path: safeAssetPath,
        sizeBytes
      }
    }

    if (ext === '.pdf') {
      return {
        ok: true,
        kind: 'pdf',
        mimeType: 'application/pdf',
        extension: ext,
        fileName,
        relativePath,
        path: safeAssetPath,
        sizeBytes
      }
    }

    if (ext === '.md' || ext === '.markdown') {
      const textContent =
        sizeBytes <= MAX_MARKDOWN_EMBED_BYTES ? await fs.readFile(safeAssetPath, 'utf-8') : ''
      return {
        ok: true,
        kind: 'markdown',
        extension: ext,
        textContent,
        fileName,
        relativePath,
        path: safeAssetPath,
        sizeBytes
      }
    }

    return {
      ok: true,
      kind: 'file',
      extension: ext,
      fileName,
      relativePath,
      path: safeAssetPath,
      sizeBytes
    }
  } catch (err) {
    return {
      ok: false,
      reason: 'invalid',
      message: err?.message || 'Gagal membaca konten workspace.'
    }
  }
}

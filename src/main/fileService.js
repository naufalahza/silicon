import { join, basename, dirname, relative, resolve, extname, sep, isAbsolute } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import {
  resolveSafeWorkspacePath,
  resolveSafeSubpathSync,
  assertSafeEntryName,
  sanitizeSafeFolderName
} from './utils/pathGuard.js'

function normalizeRel(workspacePath, targetPath) {
  return relative(resolve(workspacePath), resolve(targetPath)).replace(/\\/g, '/')
}

/**
 * Memastikan entri sumber (sebelum dereference symlink) bukan symlink
 * dan direktori induknya berada aman di dalam workspace.
 */
async function resolveNonSymlinkEntry(workspacePath, targetPath, { allowSymlink = false } = {}) {
  const rawRoot = resolve(workspacePath)
  const rawCandidate = isAbsolute(targetPath) ? resolve(targetPath) : resolve(rawRoot, targetPath)
  const parentDir = dirname(rawCandidate)
  const safeParent = await resolveSafeWorkspacePath(workspacePath, parentDir, { allowRoot: true })
  const entryName = assertSafeEntryName(basename(rawCandidate))
  const directPath = join(safeParent, entryName)

  let directStat = null
  try {
    directStat = await fs.lstat(directPath)
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new Error('File atau folder tidak ditemukan.')
    }
    throw err
  }

  if (directStat.isSymbolicLink()) {
    if (!allowSymlink) {
      throw new Error('Operasi ini tidak didukung pada tautan simbolik.')
    }
    return { path: directPath, stat: directStat }
  }

  const safePath = await resolveSafeWorkspacePath(workspacePath, directPath, { allowRoot: false })
  return { path: safePath, stat: directStat }
}

export function assertWorkspaceEntry(workspacePath, targetPath, { allowRoot = false } = {}) {
  if (!workspacePath || !targetPath) {
    throw new Error('Lokasi file atau folder tidak valid.')
  }
  return resolveSafeSubpathSync(workspacePath, targetPath, {
    allowRoot,
    blockHiddenApp: true
  })
}

export function sanitizeEntryName(rawName) {
  return sanitizeSafeFolderName(rawName, '') || (() => {
    throw new Error('Nama file atau folder tidak valid.')
  })()
}

export async function moveWorkspaceEntry({ workspacePath, sourcePath, targetDirPath }) {
  const { path: safeSource, stat: sourceStat } = await resolveNonSymlinkEntry(
    workspacePath,
    sourcePath,
    { allowSymlink: false }
  )
  const safeTargetDir = await resolveSafeWorkspacePath(workspacePath, targetDirPath, { allowRoot: true })

  if (!existsSync(safeTargetDir)) {
    throw new Error('Folder tujuan tidak ditemukan.')
  }

  const targetStat = await fs.lstat(safeTargetDir)
  if (targetStat.isSymbolicLink() || !targetStat.isDirectory()) {
    throw new Error('Tujuan pemindahan harus berupa folder.')
  }

  if (sourceStat.isDirectory()) {
    const relToSource = relative(safeSource, safeTargetDir)
    if (
      relToSource === '' ||
      (!isAbsolute(relToSource) && !relToSource.startsWith('..') && !relToSource.includes(`..${sep}`))
    ) {
      throw new Error('Tidak dapat memindahkan folder ke dalam dirinya sendiri.')
    }
  }

  const entryName = assertSafeEntryName(basename(safeSource))
  const destPath = await resolveSafeWorkspacePath(workspacePath, join(safeTargetDir, entryName), {
    allowRoot: false
  })

  if (resolve(safeSource).toLowerCase() === resolve(destPath).toLowerCase()) {
    return {
      moved: false,
      reason: 'same-directory',
      oldPath: safeSource,
      newPath: safeSource,
      oldRelativePath: normalizeRel(workspacePath, safeSource),
      newRelativePath: normalizeRel(workspacePath, safeSource),
      fileName: entryName,
      isDirectory: sourceStat.isDirectory()
    }
  }

  if (existsSync(destPath)) {
    throw new Error(`Sudah ada "${entryName}" di folder tujuan.`)
  }

  await fs.rename(safeSource, destPath)

  return {
    moved: true,
    oldPath: safeSource,
    newPath: destPath,
    oldRelativePath: normalizeRel(workspacePath, safeSource),
    newRelativePath: normalizeRel(workspacePath, destPath),
    fileName: entryName,
    isDirectory: sourceStat.isDirectory()
  }
}

export async function renameWorkspaceEntry({ workspacePath, targetPath, newName }) {
  const { path: safeTarget, stat } = await resolveNonSymlinkEntry(workspacePath, targetPath, {
    allowSymlink: false
  })

  const cleanName = assertSafeEntryName(newName)
  const parentDir = dirname(safeTarget)
  const destPath = await resolveSafeWorkspacePath(workspacePath, join(parentDir, cleanName), {
    allowRoot: false
  })

  if (safeTarget === destPath) {
    return {
      renamed: false,
      oldPath: safeTarget,
      newPath: destPath,
      oldRelativePath: normalizeRel(workspacePath, safeTarget),
      newRelativePath: normalizeRel(workspacePath, destPath),
      fileName: basename(destPath),
      isDirectory: stat.isDirectory()
    }
  }

  const isSameCaseInsensitive = safeTarget.toLowerCase() === destPath.toLowerCase()
  if (!isSameCaseInsensitive && existsSync(destPath)) {
    throw new Error(`"${cleanName}" sudah ada di folder ini.`)
  }

  await fs.rename(safeTarget, destPath)

  return {
    renamed: true,
    oldPath: safeTarget,
    newPath: destPath,
    oldRelativePath: normalizeRel(workspacePath, safeTarget),
    newRelativePath: normalizeRel(workspacePath, destPath),
    fileName: basename(destPath),
    isDirectory: stat.isDirectory()
  }
}

export async function deleteWorkspaceEntry({ workspacePath, targetPath }) {
  // allowSymlink: true agar bila entri berupa symlink, hanya symlink-nya yang di-unlink (bukan targetnya)
  const { path: safeTarget, stat } = await resolveNonSymlinkEntry(workspacePath, targetPath, {
    allowSymlink: true
  })

  const isDirectory = stat.isDirectory() && !stat.isSymbolicLink()
  const deletedRelativePath = normalizeRel(workspacePath, safeTarget)

  if (isDirectory) {
    await fs.rm(safeTarget, { recursive: true, force: true })
  } else {
    await fs.unlink(safeTarget)
  }

  return {
    deletedPath: safeTarget,
    deletedRelativePath,
    isDirectory
  }
}

export async function duplicateWorkspaceFile({ workspacePath, filePath }) {
  const { path: safeSource, stat } = await resolveNonSymlinkEntry(workspacePath, filePath, {
    allowSymlink: false
  })
  if (stat.isSymbolicLink() || stat.isDirectory()) {
    throw new Error('Duplikasi hanya didukung untuk file.')
  }

  const parentDir = dirname(safeSource)
  const ext = extname(safeSource)
  const baseName = basename(safeSource, ext)

  let candidate = join(parentDir, `${baseName} (salinan)${ext}`)
  let counter = 2
  while (existsSync(candidate) && counter < 1000) {
    candidate = join(parentDir, `${baseName} (salinan ${counter})${ext}`)
    counter += 1
  }

  const safeDest = await resolveSafeWorkspacePath(workspacePath, candidate, { allowRoot: false })
  await fs.copyFile(safeSource, safeDest)

  return {
    path: safeDest,
    relativePath: normalizeRel(workspacePath, safeDest),
    fileName: basename(safeDest)
  }
}

export async function createWorkspaceFolder({ workspacePath, parentDirPath, folderName }) {
  const targetParent = parentDirPath || workspacePath
  const safeParent = await resolveSafeWorkspacePath(workspacePath, targetParent, { allowRoot: true })
  if (!existsSync(safeParent)) {
    throw new Error('Folder induk tidak ditemukan.')
  }

  const cleanName = assertSafeEntryName(folderName)
  const destPath = await resolveSafeWorkspacePath(workspacePath, join(safeParent, cleanName), {
    allowRoot: false
  })
  if (existsSync(destPath)) {
    throw new Error(`Folder "${cleanName}" sudah ada.`)
  }

  await fs.mkdir(destPath, { recursive: true })

  return {
    path: destPath,
    relativePath: normalizeRel(workspacePath, destPath),
    name: cleanName
  }
}

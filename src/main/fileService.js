import { join, basename, dirname, relative, resolve, extname, sep } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'

function normalizeRel(workspacePath, targetPath) {
  return relative(resolve(workspacePath), resolve(targetPath)).replace(/\\/g, '/')
}

function isInsideHiddenAppDir(relPath) {
  if (!relPath) return false
  const normalized = relPath.replace(/\\/g, '/').toLowerCase()
  return normalized === '.app' || normalized.startsWith('.app/')
}

export function assertWorkspaceEntry(workspacePath, targetPath, { allowRoot = false } = {}) {
  if (!workspacePath || !targetPath) {
    throw new Error('Lokasi file atau folder tidak valid.')
  }
  const resolvedWs = resolve(workspacePath)
  const resolvedTarget = resolve(targetPath)
  const rel = relative(resolvedWs, resolvedTarget)

  if (rel === '') {
    if (allowRoot) return resolvedTarget
    throw new Error('Operasi ini tidak dapat dilakukan pada direktori utama workspace.')
  }

  if (rel.startsWith('..') || rel.includes(`..${sep}`)) {
    throw new Error('Akses file di luar direktori workspace tidak diizinkan.')
  }

  if (isInsideHiddenAppDir(rel)) {
    throw new Error('Akses ke direktori sistem internal tidak diizinkan.')
  }

  return resolvedTarget
}

export function sanitizeEntryName(rawName) {
  const clean = String(rawName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()
  if (!clean || clean === '.' || clean === '..') {
    throw new Error('Nama file atau folder tidak valid.')
  }
  if (clean.toLowerCase() === '.app') {
    throw new Error('Nama tersebut dicadangkan oleh sistem.')
  }
  return clean
}

export async function moveWorkspaceEntry({ workspacePath, sourcePath, targetDirPath }) {
  const safeSource = assertWorkspaceEntry(workspacePath, sourcePath, { allowRoot: false })
  const safeTargetDir = assertWorkspaceEntry(workspacePath, targetDirPath, { allowRoot: true })

  if (!existsSync(safeSource)) {
    throw new Error('File atau folder sumber tidak ditemukan.')
  }
  if (!existsSync(safeTargetDir)) {
    throw new Error('Folder tujuan tidak ditemukan.')
  }

  const targetStat = await fs.stat(safeTargetDir)
  if (!targetStat.isDirectory()) {
    throw new Error('Tujuan pemindahan harus berupa folder.')
  }

  const sourceStat = await fs.stat(safeSource)
  if (sourceStat.isDirectory()) {
    const relToSource = relative(safeSource, safeTargetDir)
    if (relToSource === '' || (!relToSource.startsWith('..') && !relToSource.includes(`..${sep}`))) {
      throw new Error('Tidak dapat memindahkan folder ke dalam dirinya sendiri.')
    }
  }

  const entryName = basename(safeSource)
  const destPath = join(safeTargetDir, entryName)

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
  const safeTarget = assertWorkspaceEntry(workspacePath, targetPath, { allowRoot: false })
  if (!existsSync(safeTarget)) {
    throw new Error('File atau folder tidak ditemukan.')
  }

  const rawTrimmed = String(newName || '').trim()
  if (!rawTrimmed || /[<>:"/\\|?*]/.test(rawTrimmed) || rawTrimmed === '.' || rawTrimmed === '..') {
    throw new Error('Nama tidak boleh kosong atau mengandung karakter yang dilarang (< > : " / \\ | ? *).')
  }
  if (rawTrimmed.toLowerCase() === '.app') {
    throw new Error('Nama tersebut dicadangkan oleh sistem.')
  }

  const stat = await fs.stat(safeTarget)
  const parentDir = dirname(safeTarget)
  const destPath = join(parentDir, rawTrimmed)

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
    throw new Error(`"${rawTrimmed}" sudah ada di folder ini.`)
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
  const safeTarget = assertWorkspaceEntry(workspacePath, targetPath, { allowRoot: false })
  if (!existsSync(safeTarget)) {
    throw new Error('File atau folder tidak ditemukan.')
  }

  const stat = await fs.stat(safeTarget)
  const isDirectory = stat.isDirectory()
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
  const safeSource = assertWorkspaceEntry(workspacePath, filePath, { allowRoot: false })
  if (!existsSync(safeSource)) {
    throw new Error('File sumber tidak ditemukan.')
  }
  const stat = await fs.stat(safeSource)
  if (stat.isDirectory()) {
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

  await fs.copyFile(safeSource, candidate)

  return {
    path: candidate,
    relativePath: normalizeRel(workspacePath, candidate),
    fileName: basename(candidate)
  }
}

export async function createWorkspaceFolder({ workspacePath, parentDirPath, folderName }) {
  const targetParent = parentDirPath || workspacePath
  const safeParent = assertWorkspaceEntry(workspacePath, targetParent, { allowRoot: true })
  if (!existsSync(safeParent)) {
    throw new Error('Folder induk tidak ditemukan.')
  }

  const cleanName = sanitizeEntryName(folderName)
  const destPath = join(safeParent, cleanName)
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

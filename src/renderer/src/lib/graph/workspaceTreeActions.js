import { invalidateEmbedAssetCache } from '../markdown/embedRenderer.js'
import {
  normalizeSlashes,
  normalizeTreeFolderKey,
  resolveDropTargetDirectory,
  isValidFileDrop
} from './workspaceLayoutHelpers.js'
import { filterTabsAfterTreeDelete } from './workspaceFieldActions.js'

export async function performTreeDrop({
  source,
  targetItem,
  workspacePath,
  activeNotePath,
  flushActiveNote,
  syncMovedOrRenamedPaths,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  const targetDir = resolveDropTargetDirectory(targetItem, workspacePath)
  if (!source || !workspacePath || !isValidFileDrop(source, targetDir)) return
  try {
    if (activeNotePath === source.path) await flushActiveNote()
    const res = await window.api?.workspace?.moveEntry({
      workspacePath,
      sourcePath: source.path,
      targetDirPath: targetDir
    })
    if (res?.moved) {
      invalidateEmbedAssetCache(workspacePath)
      syncMovedOrRenamedPaths({
        oldPath: res.oldPath,
        newPath: res.newPath,
        oldRelativePath: res.oldRelativePath,
        newRelativePath: res.newRelativePath,
        newFileName: res.fileName,
        isDirectory: res.isDirectory
      })
      syncWorkspaceDataSnapshot(res)
      onNotify('File dipindahkan', `${res.fileName} dipindahkan ke ${res.newRelativePath}`)
    }
  } catch (err) {
    onNotify('Gagal memindahkan file', err?.message || 'Tidak dapat memindahkan file.')
  }
}

export async function performTreeRename({
  item,
  nextName,
  workspacePath,
  activeNotePath,
  flushActiveNote,
  syncMovedOrRenamedPaths,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  const clean = String(nextName || '').trim()
  if (!item || !workspacePath || !clean || clean === item.name) return
  try {
    if (activeNotePath === item.path) await flushActiveNote()
    const res = await window.api?.workspace?.renameEntry({
      workspacePath,
      targetPath: item.path,
      newName: clean
    })
    if (res?.renamed) {
      invalidateEmbedAssetCache(workspacePath)
      syncMovedOrRenamedPaths({
        oldPath: res.oldPath,
        newPath: res.newPath,
        oldRelativePath: res.oldRelativePath,
        newRelativePath: res.newRelativePath,
        newFileName: res.fileName,
        isDirectory: res.isDirectory
      })
      syncWorkspaceDataSnapshot(res)
      onNotify('Nama diubah', `${item.name} diubah menjadi ${res.fileName}`)
    }
  } catch (err) {
    onNotify('Gagal mengubah nama', err?.message || 'Nama file atau folder tidak valid.')
  }
}

export async function performTreeDuplicate({
  item,
  workspacePath,
  syncWorkspaceDataSnapshot,
  onSelectRelativePath,
  onNotify
}) {
  if (!item || item.type !== 'file' || !workspacePath) return
  try {
    const res = await window.api?.workspace?.duplicateFile({ workspacePath, filePath: item.path })
    if (res) {
      syncWorkspaceDataSnapshot(res)
      if (res.relativePath) onSelectRelativePath(res.relativePath)
      onNotify('File diduplikasi', res.relativePath || res.fileName)
    }
  } catch (err) {
    onNotify('Gagal menduplikasi file', err?.message || 'Tidak dapat menyalin file.')
  }
}

export async function performTreeDelete({
  item,
  workspacePath,
  tabs,
  selectedTreePath,
  expandedTreeFolders,
  codingWorkspaceRefs,
  onUpdateAfterDelete,
  syncWorkspaceDataSnapshot,
  onNotify
}) {
  const res = await window.api?.workspace?.deleteEntry({ workspacePath, targetPath: item.path })
  if (!res) return false
  const delNorm = normalizeSlashes(res.deletedPath || item.path)
  const delRelNorm = normalizeSlashes(res.deletedRelativePath || item.relativePath)
  const isDir = Boolean(res.isDirectory)

  const tabDelta = filterTabsAfterTreeDelete({
    workspaceTabs: tabs.workspaceTabs,
    activeNotePath: tabs.activeNotePath,
    activePracticePath: tabs.activePracticePath,
    delNorm,
    isDir
  })
  if (tabDelta.activePracticeWasRemoved) delete codingWorkspaceRefs[tabs.activePracticePath]

  let nextSelectedTreePath = selectedTreePath
  if (
    selectedTreePath &&
    (normalizeSlashes(selectedTreePath) === delRelNorm ||
      (isDir && normalizeSlashes(selectedTreePath).startsWith(`${delRelNorm}/`)))
  ) {
    nextSelectedTreePath = null
  }
  const nextExpandedFolders =
    isDir && delRelNorm
      ? expandedTreeFolders.filter((d) => d !== delRelNorm && !d.startsWith(`${delRelNorm}/`))
      : expandedTreeFolders

  invalidateEmbedAssetCache(workspacePath)
  onUpdateAfterDelete({
    tabDelta,
    nextSelectedTreePath,
    nextExpandedFolders,
    delNorm,
    isDir
  })
  syncWorkspaceDataSnapshot(res)
  onNotify(isDir ? 'Folder dihapus' : 'File dihapus', `"${item.name}" telah dihapus dari workspace.`)
  return true
}

export async function performCreateNewFolder({
  workspacePath,
  parentDirPath,
  cleanName,
  syncWorkspaceDataSnapshot,
  onFolderCreated,
  onNotify
}) {
  const res = await window.api?.workspace?.createFolder({
    workspacePath,
    parentDirPath: parentDirPath || workspacePath,
    folderName: cleanName
  })
  if (res) {
    syncWorkspaceDataSnapshot(res)
    const parentFolder = res.relativePath
      ? normalizeTreeFolderKey(res.relativePath.split('/').slice(0, -1).join('/'))
      : ''
    onFolderCreated({ relativePath: res.relativePath || null, parentFolder })
    onNotify('Folder dibuat', res.relativePath || cleanName)
    return true
  }
  return false
}

export async function performInlineCreateNote({
  workspacePath,
  pendingNewNote,
  title,
  flushActiveNote,
  syncWorkspaceDataSnapshot,
  onCreatedNote,
  onNotify
}) {
  const cleanTitle = String(title || '').trim()
  if (!workspacePath || !pendingNewNote || !cleanTitle) return false
  const { targetDirPath, defaultField } = pendingNewNote
  try {
    await flushActiveNote()
    const res = await window.api?.workspace?.createNote({
      workspacePath: String(workspacePath),
      targetDirPath: targetDirPath || null,
      title: cleanTitle,
      field: defaultField ? String(defaultField) : null,
      tags: defaultField ? [String(defaultField)] : [],
      body: ''
    })
    if (res) {
      onCreatedNote(res, cleanTitle)
      syncWorkspaceDataSnapshot(res)
      onNotify(
        `Catatan "${res.note?.title || cleanTitle}" dibuat`,
        res.note?.relativePath || 'Disimpan di workspace'
      )
      return true
    }
    return false
  } catch (err) {
    onNotify('Gagal membuat catatan', err?.message || 'Tidak dapat membuat catatan baru.')
    return false
  }
}

export async function performCreateTopicNote({
  workspacePath,
  payload,
  fallbackField,
  syncWorkspaceDataSnapshot,
  openNoteTabFromPayload,
  onNotify
}) {
  try {
    const res = await window.api?.workspace?.createNote({
      workspacePath,
      title: payload.title,
      field: payload.field || fallbackField || null,
      summary: payload.summary || ''
    })
    if (res) {
      syncWorkspaceDataSnapshot(res)
      if (payload.openAfterCreate && res.note) {
        openNoteTabFromPayload({ ...res.note, title: payload.title })
      }
      onNotify(`Catatan "${payload.title}" ditambahkan`, `Disimpan di bidang ${payload.field}`)
    }
  } catch (err) {
    onNotify('Gagal membuat catatan', err?.message || 'Terjadi kesalahan saat menyimpan catatan.')
  }
}

export async function performOpenFileTreeItem({
  item,
  preview = false,
  workspacePath,
  onSelectRelativePath,
  openNoteByFilePath,
  onNotify
}) {
  if (!item || item.type !== 'file') return
  onSelectRelativePath(item.relativePath || null)
  if (item.extension === '.md' || item.name?.toLowerCase().endsWith('.md')) {
    openNoteByFilePath(item.path, { preview })
  } else if (!preview) {
    try {
      await window.api?.workspace?.openInDefaultApp?.({ workspacePath, filePath: item.path })
    } catch (err) {
      onNotify('Gagal membuka file', err?.message || 'Tidak dapat membuka file dengan aplikasi default.')
    }
  }
}

export function computeTreeContextMenuState(e, item = null) {
  const menuH = item?.type === 'directory' ? 244 : item ? 276 : 136
  const x = Math.min(Math.max(8, e.clientX), Math.max(8, window.innerWidth - 236))
  const y = Math.min(Math.max(8, e.clientY), Math.max(8, window.innerHeight - menuH - 8))
  return { visible: true, x, y, item }
}

export async function performCopyTreeRelativePath(item, onNotify) {
  if (!item?.relativePath) return
  try {
    await navigator.clipboard?.writeText(item.relativePath)
    onNotify('Path disalin', item.relativePath)
  } catch {
    onNotify('Gagal menyalin path', 'Papan klip tidak dapat diakses.')
  }
}

export async function performRevealTreeInExplorer(item, workspacePath, onNotify) {
  if (!workspacePath) return
  try {
    await window.api?.workspace?.revealInExplorer({
      workspacePath,
      targetPath: item?.path || workspacePath
    })
  } catch (err) {
    onNotify('Gagal membuka Explorer', err?.message || 'Lokasi tidak ditemukan.')
  }
}

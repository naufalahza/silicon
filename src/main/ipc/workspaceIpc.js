import { app, shell, dialog } from 'electron'
import { join, basename, extname } from 'path'
import fs from 'fs/promises'
import { existsSync, writeFileSync, statSync, mkdirSync } from 'fs'
import {
  resolveSafeWorkspacePath,
  resolveSafeSubpath,
  assertSafeEntryName
} from '../utils/pathGuard.js'
import { sanitizeWorkspaceSession } from '../utils/sessionSanitizer.js'
import { readWorkspaceAsset, resolveWorkspaceLink } from '../utils/assetService.js'
import { invalidateWorkspaceSettingsCache, saveWorkspaceAiDefaults } from '../settingsService.js'
import { saveWorkspaceFieldRoadmap, importFilesToFieldSources } from '../roadmapService.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'
import { readNoteFile, saveNoteFile, deleteNoteFile } from '../noteService.js'
import { deleteFieldResources, renameFieldResources } from '../fieldService.js'
import {
  moveWorkspaceEntry,
  renameWorkspaceEntry,
  deleteWorkspaceEntry,
  duplicateWorkspaceFile,
  createWorkspaceFolder
} from '../fileService.js'
import { parseSafeExternalUrl } from './windowManager.js'
import {
  getActiveWorkspaceContext,
  authorizeParentDir,
  unauthorizeWorkspacePath,
  assertAuthorizedWorkspacePath,
  isAuthorizedParentDir,
  getWorkspaceSessionFilePath,
  readWorkspaceSession,
  writeWorkspaceSession,
  getRecentWorkspacesFilePath,
  readRecentWorkspaces,
  saveRecentWorkspace,
  prepareOpenedWorkspace,
  readWorkspaceFileTree,
  buildWorkspaceGraphData,
  createFieldWithNotesInWorkspace,
  createNoteInWorkspace
} from './workspaceState.js'

const BLOCKED_DEFAULT_APP_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.ps1', '.psm1', '.vbs', '.vbe',
  '.js', '.jse', '.mjs', '.cjs', '.wsf', '.wsh', '.hta',
  '.lnk', '.msi', '.msp', '.scr', '.com', '.pif', '.reg',
  '.inf', '.sh', '.bash', '.zsh', '.app', '.command', '.cpl', '.dll',
  '.jar', '.msc', '.chm', '.url', '.py', '.pyw', '.gadget', '.jnlp',
  '.wsc', '.sct', '.vxd', '.appref-ms', '.settingcontent-ms', '.library-ms',
  '.docm', '.xlsm', '.pptm'
])

export function registerWorkspaceIpc({ ipcMain, windowManager }) {
  ipcMain.handle('workspace:list-recent', async () => {
    return await readRecentWorkspaces()
  })

  ipcMain.handle('workspace:get-default-dir', () => {
    const dir = app.getPath('documents') || app.getPath('home') || ''
    if (dir) authorizeParentDir(dir)
    return dir
  })

  ipcMain.handle('workspace:pick-directory', async (_event, title = 'Pilih Lokasi Folder Workspace') => {
    const mainWin = windowManager.getMainWindow()
    if (!mainWin) return null
    const result = await dialog.showOpenDialog(mainWin, {
      title,
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) return null
    authorizeParentDir(result.filePaths[0])
    return result.filePaths[0]
  })

  ipcMain.handle('workspace:create', async (_event, payload) => {
    const { parentDir, name, description = '' } = payload || {}
    if (!parentDir || !name || !name.trim()) {
      throw new Error('Nama workspace dan lokasi direktori wajib diisi.')
    }
    if (!(await isAuthorizedParentDir(parentDir))) {
      throw new Error('Direktori induk workspace belum dipilih melalui dialog yang sah.')
    }
    const cleanName = assertSafeEntryName(name)
    const targetPath = await resolveSafeSubpath(parentDir, join(parentDir, cleanName), {
      allowRoot: false,
      blockHiddenApp: true
    })
    const created = await prepareOpenedWorkspace(targetPath, {
      name: cleanName,
      description: description.trim()
    })
    const recent = await saveRecentWorkspace(created)
    return { workspace: created, recent }
  })

  ipcMain.handle('workspace:open-dialog', async () => {
    const mainWin = windowManager.getMainWindow()
    if (!mainWin) return null
    const result = await dialog.showOpenDialog(mainWin, {
      title: 'Buka Folder Workspace',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths.length) return null
    const folderPath = result.filePaths[0]
    const initialized = await prepareOpenedWorkspace(folderPath, { name: basename(folderPath) })
    const recent = await saveRecentWorkspace(initialized)
    return { workspace: initialized, recent }
  })

  ipcMain.handle('workspace:open-path', async (_event, folderPath) => {
    if (!folderPath) {
      throw new Error('Path workspace tidak valid.')
    }
    await readRecentWorkspaces()
    const authorizedPath = assertAuthorizedWorkspacePath(folderPath)
    let dirStat
    try {
      dirStat = await fs.stat(authorizedPath)
    } catch {
      throw new Error('Folder workspace tidak ditemukan. Mungkin folder sudah dipindahkan atau dihapus.')
    }
    if (!dirStat.isDirectory()) {
      throw new Error('Target workspace bukan direktori yang valid.')
    }
    const initialized = await prepareOpenedWorkspace(authorizedPath, {
      name: basename(authorizedPath)
    })
    const recent = await saveRecentWorkspace(initialized)
    return { workspace: initialized, recent }
  })

  ipcMain.handle('workspace:open-last', async () => {
    const list = await readRecentWorkspaces()
    for (const item of list) {
      const wsPath = item?.path
      if (!wsPath || !existsSync(wsPath)) continue
      try {
        if (!statSync(wsPath).isDirectory()) continue
      } catch {
        continue
      }
      const initialized = await prepareOpenedWorkspace(wsPath, { name: basename(wsPath) })
      const recent = await saveRecentWorkspace(initialized)
      return { workspace: initialized, recent }
    }
    return null
  })

  ipcMain.handle('workspace:save-session', async (_event, payload) => {
    const { workspacePath, session } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await writeWorkspaceSession(wsPath, session)
  })

  ipcMain.on('workspace:save-session-sync', (event, payload) => {
    try {
      const { workspacePath, session } = payload || {}
      const wsPath = assertAuthorizedWorkspacePath(workspacePath)
      const clean = wsPath ? sanitizeWorkspaceSession(session) : null
      if (clean) {
        mkdirSync(join(wsPath, '.silicon'), { recursive: true })
        writeFileSync(getWorkspaceSessionFilePath(wsPath), JSON.stringify(clean, null, 2), 'utf8')
        event.returnValue = { ok: true }
        return
      }
      event.returnValue = { ok: false }
    } catch {
      event.returnValue = { ok: false }
    }
  })

  ipcMain.handle('workspace:remove-recent', async (_event, targetPath) => {
    const filePath = getRecentWorkspacesFilePath()
    return await withFileLock(filePath, async () => {
      const list = await readRecentWorkspaces()
      const updated = list.filter(
        (item) => item.path.toLowerCase() !== String(targetPath || '').toLowerCase()
      )
      await writeJsonAtomic(filePath, updated)
      unauthorizeWorkspacePath(targetPath)
      return updated
    })
  })

  ipcMain.handle('workspace:load-data', async (_event, workspacePath) => {
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const [fileTree, graphData, session] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath),
      readWorkspaceSession(wsPath)
    ])
    return { fileTree, ...graphData, session }
  })

  ipcMain.handle('workspace:create-field', async (_event, payload) => {
    const clean = { ...(payload || {}) }
    clean.workspacePath = assertAuthorizedWorkspacePath(clean.workspacePath)
    return await createFieldWithNotesInWorkspace(clean)
  })

  ipcMain.handle('workspace:delete-field', async (_event, payload) => {
    const { workspacePath, fieldName } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const deleted = await deleteFieldResources(wsPath, fieldName, {
      onSettingsChanged: invalidateWorkspaceSettingsCache
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...deleted, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:rename-field', async (_event, payload) => {
    const { workspacePath, oldFieldName, newFieldName } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const renamed = await renameFieldResources(wsPath, oldFieldName, newFieldName, {
      onSettingsChanged: invalidateWorkspaceSettingsCache
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...renamed, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:create-note', async (_event, payload) => {
    const clean = { ...(payload || {}) }
    clean.workspacePath = assertAuthorizedWorkspacePath(clean.workspacePath)
    return await createNoteInWorkspace(clean)
  })

  ipcMain.handle('workspace:save-roadmap', async (_event, payload) => {
    const { workspacePath, fieldName, roadmap } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await saveWorkspaceFieldRoadmap(wsPath, fieldName, roadmap)
  })

  ipcMain.handle('workspace:import-source-files', async (_event, payload) => {
    const { workspacePath: rawWs, fieldName, targetDirPath = null } = payload || {}
    const workspacePath = rawWs ? assertAuthorizedWorkspacePath(rawWs) : null
    const mainWin = windowManager.getMainWindow()
    if (!mainWin || !workspacePath || !fieldName) return null
    const picked = await dialog.showOpenDialog(mainWin, {
      title: `Impor File untuk ${fieldName}`,
      properties: ['openFile', 'multiSelections']
    })
    if (picked.canceled || !picked.filePaths.length) return null
    const importRes = await importFilesToFieldSources(
      workspacePath,
      fieldName,
      picked.filePaths,
      targetDirPath
    )
    const fileTree = await readWorkspaceFileTree(workspacePath)
    return { ...importRes, fileTree }
  })

  ipcMain.handle('workspace:save-ai-defaults', async (_event, payload) => {
    const { workspacePath, model, thinkingLevel, agentMode } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await saveWorkspaceAiDefaults(wsPath, { model, thinkingLevel, agentMode })
  })

  ipcMain.handle('workspace:open-external-url', async (_event, rawUrl) => {
    const safeUrl = parseSafeExternalUrl(rawUrl)
    if (!safeUrl) return { ok: false }
    await shell.openExternal(safeUrl)
    return { ok: true }
  })

  ipcMain.handle('workspace:open-or-create-note', async (_event, payload) => {
    const clean = { ...(payload || {}) }
    clean.workspacePath = assertAuthorizedWorkspacePath(clean.workspacePath)
    return await createNoteInWorkspace({ ...clean, openIfExists: true })
  })

  ipcMain.handle('workspace:read-note', async (_event, filePathOrPayload) => {
    const payload =
      typeof filePathOrPayload === 'string'
        ? { filePath: filePathOrPayload, workspacePath: getActiveWorkspaceContext().path }
        : filePathOrPayload || {}
    const wsPath = assertAuthorizedWorkspacePath(payload.workspacePath)
    return await readNoteFile({ workspacePath: wsPath, filePath: payload.filePath })
  })

  ipcMain.handle('workspace:read-asset', async (_event, payload) => {
    const { workspacePath, currentFilePath = null, targetPath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await readWorkspaceAsset({ workspacePath: wsPath, currentFilePath, targetPath })
  })

  ipcMain.handle('workspace:resolve-link', async (_event, payload) => {
    const { workspacePath, currentFilePath = null, targetPath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await resolveWorkspaceLink({ workspacePath: wsPath, currentFilePath, targetPath })
  })

  ipcMain.handle('workspace:save-note', async (_event, payload) => {
    const { workspacePath, filePath, content, newTitle = null, renameFile = false } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const saved = await saveNoteFile({
      workspacePath: wsPath,
      filePath,
      content,
      newTitle,
      renameFile
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { note: saved, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:delete-note', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const deleted = await deleteNoteFile({ workspacePath: wsPath, filePath })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...deleted, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:move-entry', async (_event, payload) => {
    const { workspacePath, sourcePath, targetDirPath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const moved = await moveWorkspaceEntry({ workspacePath: wsPath, sourcePath, targetDirPath })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...moved, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:rename-entry', async (_event, payload) => {
    const { workspacePath, targetPath, newName } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const renamed = await renameWorkspaceEntry({ workspacePath: wsPath, targetPath, newName })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...renamed, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:delete-entry', async (_event, payload) => {
    const { workspacePath, targetPath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const deleted = await deleteWorkspaceEntry({ workspacePath: wsPath, targetPath })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...deleted, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:duplicate-file', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const duplicated = await duplicateWorkspaceFile({ workspacePath: wsPath, filePath })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...duplicated, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:create-folder', async (_event, payload) => {
    const { workspacePath, parentDirPath, folderName } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const created = await createWorkspaceFolder({
      workspacePath: wsPath,
      parentDirPath,
      folderName
    })
    const [fileTree, graphData] = await Promise.all([
      readWorkspaceFileTree(wsPath),
      buildWorkspaceGraphData(wsPath)
    ])
    return { ...created, fileTree, ...graphData }
  })

  ipcMain.handle('workspace:reveal-in-explorer', async (_event, payload) => {
    const { workspacePath, targetPath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const safePath = await resolveSafeWorkspacePath(wsPath, targetPath, { allowRoot: true })
    if (!existsSync(safePath)) {
      throw new Error('File atau folder tidak ditemukan.')
    }
    shell.showItemInFolder(safePath)
    return { ok: true }
  })

  ipcMain.handle('workspace:open-in-default-app', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const safePath = await resolveSafeWorkspacePath(wsPath, filePath, { allowRoot: false })
    if (!existsSync(safePath)) {
      throw new Error('File tidak ditemukan.')
    }
    const fileStat = await fs.stat(safePath)
    if (!fileStat.isFile()) {
      throw new Error('Hanya berkas biasa yang dapat dibuka dengan aplikasi sistem.')
    }
    const ext = extname(safePath).toLowerCase()
    if (BLOCKED_DEFAULT_APP_EXTENSIONS.has(ext)) {
      throw new Error(`Berkas bertipe "${ext}" tidak dapat dijalankan langsung demi keamanan sistem.`)
    }
    const errMsg = await shell.openPath(safePath)
    if (errMsg) {
      throw new Error(errMsg)
    }
    return { ok: true }
  })
}

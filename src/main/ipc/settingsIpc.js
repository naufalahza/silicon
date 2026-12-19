import { BrowserWindow, dialog } from 'electron'
import { basename } from 'path'
import {
  getSystemFontList,
  readAppSettings,
  loadAllSettings,
  loadSettingsAiDetails,
  saveAllSettings,
  saveWorkspaceSkill,
  toggleWorkspaceSkill,
  deleteWorkspaceSkill,
  resetWorkspaceSkill,
  readWorkspaceSkillFile,
  createWorkspaceSkillFile,
  saveWorkspaceSkillMarkdown
} from '../settingsService.js'
import {
  detectAllCliTools,
  probeCliCommand,
  invalidateCliToolCache
} from '../cliToolService.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'
import {
  assertAuthorizedWorkspacePath,
  setActiveWorkspaceContext,
  bumpWorkspaceContextEpoch,
  getWorkspaceContextEpoch,
  getRecentWorkspacesFilePath,
  readRecentWorkspaces
} from './workspaceState.js'

export function registerSettingsAndSystemIpc({ ipcMain, windowManager }) {
  ipcMain.handle('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || windowManager.getMainWindow()
    win?.minimize()
  })

  ipcMain.handle('window:maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || windowManager.getMainWindow()
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  ipcMain.handle('window:is-maximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || windowManager.getMainWindow()
    return win ? win.isMaximized() : false
  })

  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || windowManager.getMainWindow()
    win?.close()
  })

  ipcMain.handle('system:get-fonts', async (_event, forceRefresh = false) => {
    return await getSystemFontList(Boolean(forceRefresh))
  })

  ipcMain.handle('system:detect-cli-tools', async (_event, options = {}) => {
    const appSettings = await readAppSettings()
    const cliToolsSettings =
      options && typeof options === 'object' && options.cliToolsSettings
        ? options.cliToolsSettings
        : appSettings.cliTools
    return await detectAllCliTools({
      forceRefresh: Boolean(options?.forceRefresh),
      cliToolsSettings
    })
  })

  ipcMain.handle('system:probe-cli-command', async (_event, payload = {}) => {
    return await probeCliCommand({
      command: payload?.command || '',
      probeArgs: payload?.probeArgs || null,
      toolId: payload?.toolId || ''
    })
  })

  ipcMain.handle('system:pick-cli-executable', async (event) => {
    const ownerWindow =
      BrowserWindow.fromWebContents(event.sender) ||
      windowManager.getSettingsWindow() ||
      windowManager.getMainWindow()
    const filters =
      process.platform === 'win32'
        ? [
            { name: 'Executable Files', extensions: ['exe', 'cmd', 'bat'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        : [{ name: 'All Files', extensions: ['*'] }]
    const dialogResult = await dialog.showOpenDialog(ownerWindow || undefined, {
      title: 'Pilih Executable Bahasa / Tool CLI',
      properties: ['openFile'],
      filters
    })
    if (dialogResult.canceled || !dialogResult.filePaths?.length) {
      return null
    }
    return dialogResult.filePaths[0]
  })

  ipcMain.handle('settings:open-window', async (_event, options = {}) => {
    return await windowManager.openSettingsWindow(options)
  })

  ipcMain.handle('app:set-active-workspace', async (_event, payload = null) => {
    const nextPath = payload?.path ? assertAuthorizedWorkspacePath(payload.path) : null
    const epoch = bumpWorkspaceContextEpoch()
    const nextCtx = setActiveWorkspaceContext({
      path: nextPath,
      name: nextPath ? payload?.name || basename(nextPath) : null
    })
    const settingsWin = windowManager.getSettingsWindow()
    if (settingsWin && !settingsWin.isDestroyed()) {
      const initialData = await loadAllSettings(nextCtx.path, { includeAiDetails: false })
      if (epoch !== getWorkspaceContextEpoch()) {
        return nextCtx
      }
      const currentSettingsWin = windowManager.getSettingsWindow()
      if (currentSettingsWin && !currentSettingsWin.isDestroyed()) {
        windowManager.sendOrQueueSettingsContext({
          workspacePath: nextCtx.path,
          workspaceName: nextCtx.name,
          initialData
        })
      }
    }
    return nextCtx
  })

  ipcMain.handle('settings:load', async (_event, workspacePath = null, options = {}) => {
    const wsPath = workspacePath
      ? assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
      : null
    return await loadAllSettings(wsPath, options || {})
  })

  ipcMain.handle('settings:load-ai-details', async (_event, workspacePath = null) => {
    const wsPath = workspacePath
      ? assertAuthorizedWorkspacePath(workspacePath, { allowNull: true })
      : null
    return await loadSettingsAiDetails(wsPath)
  })

  ipcMain.handle('settings:save', async (_event, payload) => {
    const cleanPayload = { ...(payload || {}) }
    if (cleanPayload.workspacePath) {
      cleanPayload.workspacePath = assertAuthorizedWorkspacePath(cleanPayload.workspacePath)
    }
    const result = await saveAllSettings(cleanPayload)
    if (cleanPayload.appSettings?.cliTools !== undefined) {
      invalidateCliToolCache()
    }
    if (cleanPayload.workspacePath && result.workspaceSettings?.workspaceName) {
      setActiveWorkspaceContext({
        path: cleanPayload.workspacePath,
        name: result.workspaceSettings.workspaceName
      })
      const recentFilePath = getRecentWorkspacesFilePath()
      const updatedRecent = await withFileLock(recentFilePath, async () => {
        const recent = await readRecentWorkspaces()
        const targetIdx = recent.findIndex(
          (item) => item.path.toLowerCase() === cleanPayload.workspacePath.toLowerCase()
        )
        if (targetIdx === -1) return null
        recent[targetIdx] = {
          ...recent[targetIdx],
          name: result.workspaceSettings.workspaceName,
          description: result.workspaceSettings.description ?? recent[targetIdx].description
        }
        await writeJsonAtomic(recentFilePath, recent)
        return recent
      })
      if (updatedRecent) {
        result.recent = updatedRecent
      }
    }
    const themeBg =
      result.appSettings?.appearance?.theme === 'atom-one-light' ? '#FAFAFA' : '#282C34'
    const mainWin = windowManager.getMainWindow()
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.setBackgroundColor(themeBg)
      mainWin.webContents.send('settings:applied', result)
    }
    const settingsWin = windowManager.getSettingsWindow()
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.setBackgroundColor(themeBg)
    }
    return result
  })

  const broadcastSkillsUpdated = (workspacePath, skills) => {
    if (!workspacePath || !Array.isArray(skills)) return
    windowManager.broadcastToWindows('settings:skills-updated', { workspacePath, skills })
  }

  ipcMain.handle('settings:save-skill', async (_event, payload) => {
    const { workspacePath, skill } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const skills = await saveWorkspaceSkill(wsPath, skill)
    broadcastSkillsUpdated(wsPath, skills)
    return skills
  })

  ipcMain.handle('settings:toggle-skill', async (_event, payload) => {
    const { workspacePath, skillId, enabled } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const skills = await toggleWorkspaceSkill(wsPath, skillId, enabled)
    broadcastSkillsUpdated(wsPath, skills)
    return skills
  })

  ipcMain.handle('settings:delete-skill', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const skills = await deleteWorkspaceSkill(wsPath, skillId)
    broadcastSkillsUpdated(wsPath, skills)
    return skills
  })

  ipcMain.handle('settings:reset-skill', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const skills = await resetWorkspaceSkill(wsPath, skillId)
    broadcastSkillsUpdated(wsPath, skills)
    return skills
  })

  ipcMain.handle('settings:read-skill-file', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await readWorkspaceSkillFile(wsPath, skillId)
  })

  ipcMain.handle('settings:save-skill-file', async (_event, payload) => {
    const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
    const res = await saveWorkspaceSkillMarkdown(wsPath, payload || {})
    if (Array.isArray(res?.skills)) {
      broadcastSkillsUpdated(wsPath, res.skills)
    }
    return res
  })

  ipcMain.handle('settings:open-skill-tab', async (_event, payload) => {
    const { workspacePath, skillId } = payload || {}
    if (!workspacePath || !skillId) return { ok: false }
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    if (windowManager.focusMainWindowForTab()) {
      windowManager.getMainWindow().webContents.send('settings:open-skill-tab', {
        workspacePath: wsPath,
        skillId,
        isNew: false
      })
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('settings:create-skill-tab', async (_event, payload) => {
    const { workspacePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const created = await createWorkspaceSkillFile(wsPath)
    broadcastSkillsUpdated(wsPath, created.skills)
    if (windowManager.focusMainWindowForTab()) {
      windowManager.getMainWindow().webContents.send('settings:open-skill-tab', {
        workspacePath: wsPath,
        skillId: created.skill.id,
        isNew: true
      })
      return { ok: true, skill: created.skill, skills: created.skills }
    }
    return { ok: false, skill: created.skill, skills: created.skills }
  })
}

import { app, BrowserWindow, ipcMain, Menu } from 'electron'
import { handleSquirrelStartupEvent } from './utils/squirrelStartup.js'
import { disposeAllAcpClients } from './acpService.js'
import {
  APP_DISPLAY_NAME,
  APP_USER_MODEL_ID,
  migrateLegacyUserDataSync,
  createWindowManager
} from './ipc/windowManager.js'
import {
  assertAuthorizedWorkspacePath,
  getActiveWorkspaceContext,
  getWorkspaceContextEpoch,
  readRecentWorkspaces,
  createAiWorkspaceCallbacks
} from './ipc/workspaceState.js'
import { registerSettingsAndSystemIpc } from './ipc/settingsIpc.js'
import { registerWorkspaceIpc } from './ipc/workspaceIpc.js'
import { registerAiAndAcpIpc } from './ipc/aiAcpIpc.js'
import { registerPracticeIpc } from './ipc/practiceIpc.js'

app.setName(APP_DISPLAY_NAME)
if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}

const isSquirrelStartupEvent = handleSquirrelStartupEvent()
if (!isSquirrelStartupEvent) {
  migrateLegacyUserDataSync()
}

const windowManager = createWindowManager({
  mainDir: __dirname,
  assertAuthorizedWorkspacePath,
  getActiveWorkspaceContext,
  getWorkspaceContextEpoch
})

const aiWorkspaceCallbacks = createAiWorkspaceCallbacks()

app.whenReady().then(() => {
  if (isSquirrelStartupEvent) return

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]))
  } else {
    Menu.setApplicationMenu(null)
  }

  registerSettingsAndSystemIpc({ ipcMain, windowManager })
  registerWorkspaceIpc({ ipcMain, windowManager })
  registerAiAndAcpIpc({ ipcMain, windowManager, aiWorkspaceCallbacks })
  registerPracticeIpc({ ipcMain })

  readRecentWorkspaces().catch(() => {})
  windowManager.createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) windowManager.createWindow()
  })
})

app.on('before-quit', () => {
  disposeAllAcpClients()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

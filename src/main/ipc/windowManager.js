import { app, shell, BrowserWindow, screen } from 'electron'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { existsSync, readFileSync, writeFileSync, mkdirSync, cpSync } from 'fs'
import { readAppSettings, loadAllSettings } from '../settingsService.js'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'

export const APP_DISPLAY_NAME = 'Silicon'
export const APP_USER_MODEL_ID = 'com.silicon.app'
const LEGACY_USER_DATA_DIR_NAME = 'notebook-se-learning-app'

export function migrateLegacyUserDataSync() {
  try {
    const currentDir = app.getPath('userData')
    const legacyDir = join(app.getPath('appData'), LEGACY_USER_DATA_DIR_NAME)
    if (
      !currentDir ||
      !legacyDir ||
      resolve(currentDir).toLowerCase() === resolve(legacyDir).toLowerCase()
    ) {
      return
    }
    if (!existsSync(legacyDir) || existsSync(join(currentDir, 'app-settings.json'))) {
      return
    }
    mkdirSync(currentDir, { recursive: true })
    const itemsToMigrate = [
      'app-settings.json',
      'ai-credentials.json',
      'recent-workspaces.json',
      'window-state.json',
      'acp'
    ]
    for (const item of itemsToMigrate) {
      const src = join(legacyDir, item)
      const dst = join(currentDir, item)
      if (existsSync(src) && !existsSync(dst)) {
        cpSync(src, dst, { recursive: true, force: false })
      }
    }
  } catch {
    // Non-critical migration; keep startup resilient
  }
}

export function parseSafeExternalUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function openSafeExternalUrl(rawUrl) {
  const safeUrl = parseSafeExternalUrl(rawUrl)
  if (!safeUrl) return false
  shell.openExternal(safeUrl).catch(() => {})
  return true
}

function getWindowStateFilePath() {
  return join(app.getPath('userData'), 'window-state.json')
}

function isWindowBoundsVisibleOnDisplays(bounds) {
  try {
    const displays = screen.getAllDisplays()
    if (!Array.isArray(displays) || displays.length === 0) return true
    const bx1 = bounds.x
    const by1 = bounds.y
    const bx2 = bounds.x + bounds.width
    const by2 = bounds.y + bounds.height
    return displays.some((disp) => {
      const wa = disp?.workArea || disp?.bounds
      if (!wa) return false
      const overlapX = Math.max(0, Math.min(bx2, wa.x + wa.width) - Math.max(bx1, wa.x))
      const overlapY = Math.max(0, Math.min(by2, wa.y + wa.height) - Math.max(by1, wa.y))
      return overlapX >= 120 && overlapY >= 80
    })
  } catch {
    return true
  }
}

function readSavedWindowStateSync() {
  const defaults = { width: 1200, height: 780, isMaximized: false }
  try {
    const filePath = getWindowStateFilePath()
    if (!existsSync(filePath)) return defaults
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return defaults
    const width = Number.isFinite(Number(parsed.width))
      ? Math.max(920, Math.round(Number(parsed.width)))
      : defaults.width
    const height = Number.isFinite(Number(parsed.height))
      ? Math.max(620, Math.round(Number(parsed.height)))
      : defaults.height
    const isMaximized = Boolean(parsed.isMaximized)
    const hasPos = Number.isFinite(Number(parsed.x)) && Number.isFinite(Number(parsed.y))
    if (hasPos) {
      const candidate = {
        x: Math.round(Number(parsed.x)),
        y: Math.round(Number(parsed.y)),
        width,
        height
      }
      if (isWindowBoundsVisibleOnDisplays(candidate)) {
        return { ...candidate, isMaximized }
      }
    }
    return { width, height, isMaximized }
  } catch {
    return defaults
  }
}

export function createWindowManager({
  mainDir,
  assertAuthorizedWorkspacePath,
  getActiveWorkspaceContext,
  getWorkspaceContextEpoch
}) {
  let mainWindow = null
  let settingsWindow = null
  const settingsWinState = {
    status: 'closed',
    showWhenReady: false,
    createPromise: null,
    pendingContextPayload: null
  }

  function getAppIconPath() {
    const preferredFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
    const candidates = [
      ...(process.resourcesPath
        ? [
            join(process.resourcesPath, preferredFile),
            join(process.resourcesPath, 'icon.png')
          ]
        : []),
      join(app.getAppPath(), 'resources', preferredFile),
      join(app.getAppPath(), 'resources', 'icon.png'),
      join(mainDir, '../../resources', preferredFile),
      join(mainDir, '../../resources', 'icon.png')
    ]
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate
    }
    return undefined
  }

  function isAllowedAppNavigationUrl(targetUrl) {
    const raw = String(targetUrl || '').trim()
    if (!raw) return false
    try {
      const parsed = new URL(raw)
      if (process.env['ELECTRON_RENDERER_URL']) {
        const devOrigin = new URL(process.env['ELECTRON_RENDERER_URL']).origin
        return parsed.origin === devOrigin
      }
      if (parsed.protocol !== 'file:') return false
      const targetFile = resolve(fileURLToPath(parsed))
      const allowedHtml = resolve(join(mainDir, '../renderer/index.html'))
      return targetFile.toLowerCase() === allowedHtml.toLowerCase()
    } catch {
      return false
    }
  }

  function attachNavigationGuards(win) {
    if (!win || win.isDestroyed()) return
    win.webContents.setWindowOpenHandler((details) => {
      openSafeExternalUrl(details?.url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event, navUrl) => {
      if (!isAllowedAppNavigationUrl(navUrl)) {
        event.preventDefault()
        openSafeExternalUrl(navUrl)
      }
    })
    win.webContents.on('will-redirect', (event, navUrl) => {
      if (!isAllowedAppNavigationUrl(navUrl)) {
        event.preventDefault()
        openSafeExternalUrl(navUrl)
      }
    })
  }

  function createWindow() {
    const savedWinState = readSavedWindowStateSync()
    const hasSavedPos = Number.isFinite(savedWinState.x) && Number.isFinite(savedWinState.y)
    let lastNormalBounds = {
      width: savedWinState.width,
      height: savedWinState.height,
      ...(hasSavedPos ? { x: savedWinState.x, y: savedWinState.y } : {})
    }
    let winStateSaveTimer = null

    const captureWindowStatePayload = () => {
      if (!mainWindow || mainWindow.isDestroyed()) return null
      const isMax = mainWindow.isMaximized()
      if (!mainWindow.isMinimized()) {
        lastNormalBounds =
          typeof mainWindow.getNormalBounds === 'function'
            ? mainWindow.getNormalBounds()
            : !isMax
              ? mainWindow.getBounds()
              : lastNormalBounds
      }
      return { ...lastNormalBounds, isMaximized: isMax }
    }

    const saveWindowStateAsync = () => {
      const payload = captureWindowStatePayload()
      if (!payload) return
      const filePath = getWindowStateFilePath()
      withFileLock(filePath, () => writeJsonAtomic(filePath, payload)).catch(() => {})
    }

    const saveWindowStateSync = () => {
      const payload = captureWindowStatePayload()
      if (!payload) return
      try {
        writeFileSync(getWindowStateFilePath(), JSON.stringify(payload, null, 2), 'utf8')
      } catch {
        // Ignore non-critical window state write error on close
      }
    }

    const scheduleWindowStateSave = () => {
      if (winStateSaveTimer) clearTimeout(winStateSaveTimer)
      winStateSaveTimer = setTimeout(() => {
        winStateSaveTimer = null
        saveWindowStateAsync()
      }, 250)
    }

    mainWindow = new BrowserWindow({
      width: savedWinState.width,
      height: savedWinState.height,
      ...(hasSavedPos ? { x: savedWinState.x, y: savedWinState.y } : {}),
      minWidth: 920,
      minHeight: 620,
      title: APP_DISPLAY_NAME,
      icon: getAppIconPath(),
      frame: false,
      show: false,
      backgroundColor: '#282C34',
      webPreferences: {
        preload: join(mainDir, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })

    mainWindow.on('ready-to-show', () => {
      if (savedWinState.isMaximized && !mainWindow.isMaximized()) {
        mainWindow.maximize()
      }
      mainWindow.show()
    })

    mainWindow.on('resize', () => scheduleWindowStateSave())
    mainWindow.on('move', () => scheduleWindowStateSave())

    mainWindow.on('maximize', () => {
      mainWindow?.webContents.send('window:maximized-changed', true)
      scheduleWindowStateSave()
    })

    mainWindow.on('unmaximize', () => {
      mainWindow?.webContents.send('window:maximized-changed', false)
      scheduleWindowStateSave()
    })

    mainWindow.on('close', () => {
      if (winStateSaveTimer) {
        clearTimeout(winStateSaveTimer)
        winStateSaveTimer = null
      }
      saveWindowStateSync()
    })

    mainWindow.on('closed', () => {
      mainWindow = null
      if (settingsWindow && !settingsWindow.isDestroyed()) {
        settingsWindow.destroy()
        settingsWindow = null
        settingsWinState.status = 'closed'
        settingsWinState.showWhenReady = false
        settingsWinState.createPromise = null
        settingsWinState.pendingContextPayload = null
      }
    })

    attachNavigationGuards(mainWindow)

    if (process.env['ELECTRON_RENDERER_URL']) {
      mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      mainWindow.loadFile(join(mainDir, '../renderer/index.html'))
    }
  }

  function sendOrQueueSettingsContext(payload) {
    if (!settingsWindow || settingsWindow.isDestroyed()) return
    if (settingsWinState.status === 'ready') {
      settingsWindow.webContents.send('settings:context-changed', payload)
    } else {
      settingsWinState.pendingContextPayload = payload
    }
  }

  async function ensureSettingsWindow(options = {}) {
    const activeCtx = getActiveWorkspaceContext()
    const rawWsPath = options.workspacePath !== undefined ? options.workspacePath : activeCtx.path
    const workspacePath = rawWsPath
      ? assertAuthorizedWorkspacePath(rawWsPath, { allowNull: true })
      : null
    const workspaceName =
      options.workspaceName !== undefined ? options.workspaceName : activeCtx.name
    const tab = options.tab || 'general'
    const showImmediately = options.showImmediately !== false

    if (settingsWinState.createPromise) {
      await settingsWinState.createPromise
    }

    if (settingsWindow && !settingsWindow.isDestroyed()) {
      if (showImmediately) settingsWinState.showWhenReady = true
      const epoch = getWorkspaceContextEpoch()
      const initialData = await loadAllSettings(workspacePath || null, { includeAiDetails: false })
      if (!settingsWindow || settingsWindow.isDestroyed()) {
        return { opened: false, reused: false }
      }
      if (epoch !== getWorkspaceContextEpoch()) {
        if (showImmediately && settingsWinState.status === 'ready') {
          if (settingsWindow.isMinimized()) settingsWindow.restore()
          if (!settingsWindow.isVisible()) settingsWindow.show()
          settingsWindow.focus()
        }
        return { opened: showImmediately, reused: true }
      }
      const isLight = initialData?.appSettings?.appearance?.theme === 'atom-one-light'
      settingsWindow.setBackgroundColor(isLight ? '#FAFAFA' : '#282C34')
      sendOrQueueSettingsContext({
        workspacePath: workspacePath || null,
        workspaceName: workspaceName || null,
        tab,
        initialData
      })
      if (showImmediately && settingsWinState.status === 'ready') {
        if (settingsWindow.isMinimized()) settingsWindow.restore()
        if (!settingsWindow.isVisible()) settingsWindow.show()
        settingsWindow.focus()
      }
      return { opened: showImmediately, reused: true }
    }

    const createTask = (async () => {
      settingsWinState.status = 'creating'
      settingsWinState.showWhenReady = showImmediately
      settingsWinState.pendingContextPayload = null

      let isLight = false
      try {
        const currentAppSettings = await readAppSettings()
        isLight = currentAppSettings?.appearance?.theme === 'atom-one-light'
      } catch {
        isLight = false
      }

      settingsWindow = new BrowserWindow({
        width: 920,
        height: 650,
        minWidth: 760,
        minHeight: 520,
        icon: getAppIconPath(),
        frame: false,
        show: false,
        title: 'Setelan — Silicon',
        backgroundColor: isLight ? '#FAFAFA' : '#282C34',
        webPreferences: {
          preload: join(mainDir, '../preload/index.js'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false
        }
      })
      settingsWinState.status = 'loading'

      const flushReadySettings = () => {
        if (!settingsWindow || settingsWindow.isDestroyed()) return
        settingsWinState.status = 'ready'
        if (settingsWinState.pendingContextPayload) {
          const queued = settingsWinState.pendingContextPayload
          settingsWinState.pendingContextPayload = null
          settingsWindow.webContents.send('settings:context-changed', queued)
        }
        if (settingsWinState.showWhenReady) {
          if (settingsWindow.isMinimized()) settingsWindow.restore()
          settingsWindow.show()
          settingsWindow.focus()
        }
      }

      settingsWindow.on('ready-to-show', flushReadySettings)
      settingsWindow.webContents.on('did-finish-load', () => {
        if (settingsWinState.pendingContextPayload && settingsWindow && !settingsWindow.isDestroyed()) {
          const queued = settingsWinState.pendingContextPayload
          settingsWinState.pendingContextPayload = null
          settingsWindow.webContents.send('settings:context-changed', queued)
        }
      })

      settingsWindow.on('close', () => {
        settingsWinState.showWhenReady = false
      })

      settingsWindow.on('maximize', () => {
        settingsWindow?.webContents.send('window:maximized-changed', true)
      })

      settingsWindow.on('unmaximize', () => {
        settingsWindow?.webContents.send('window:maximized-changed', false)
      })

      settingsWindow.on('closed', () => {
        settingsWindow = null
        settingsWinState.status = 'closed'
        settingsWinState.showWhenReady = false
        settingsWinState.createPromise = null
        settingsWinState.pendingContextPayload = null
      })

      attachNavigationGuards(settingsWindow)

      const queryParams = {
        window: 'settings',
        tab,
        workspace: workspacePath || '',
        workspaceName: workspaceName || ''
      }

      if (process.env['ELECTRON_RENDERER_URL']) {
        const url = new URL(process.env['ELECTRON_RENDERER_URL'])
        for (const [k, v] of Object.entries(queryParams)) {
          url.searchParams.set(k, v)
        }
        settingsWindow.loadURL(url.toString())
      } else {
        settingsWindow.loadFile(join(mainDir, '../renderer/index.html'), { query: queryParams })
      }
    })()

    settingsWinState.createPromise = createTask
    try {
      await createTask
    } catch (err) {
      if (!settingsWindow || settingsWindow.isDestroyed()) {
        settingsWinState.status = 'closed'
      }
      throw err
    } finally {
      if (settingsWinState.createPromise === createTask) {
        settingsWinState.createPromise = null
      }
    }

    return { opened: showImmediately, reused: false }
  }

  async function openSettingsWindow(options = {}) {
    return await ensureSettingsWindow({ ...options, showImmediately: true })
  }

  function focusMainWindowForTab() {
    settingsWinState.showWhenReady = false
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.hide()
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      if (!mainWindow.isVisible()) mainWindow.show()
      mainWindow.focus()
      return true
    }
    return false
  }

  function broadcastToWindows(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, payload)
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send(channel, payload)
    }
  }

  return {
    createWindow,
    getMainWindow: () => mainWindow,
    getSettingsWindow: () => settingsWindow,
    ensureSettingsWindow,
    openSettingsWindow,
    sendOrQueueSettingsContext,
    focusMainWindowForTab,
    broadcastToWindows
  }
}

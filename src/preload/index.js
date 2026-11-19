import { contextBridge, ipcRenderer } from 'electron'

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    close: () => ipcRenderer.invoke('window:close'),
    onMaximizedChanged: (callback) => {
      const listener = (_event, isMaximized) => callback(isMaximized)
      ipcRenderer.on('window:maximized-changed', listener)
      return () => ipcRenderer.removeListener('window:maximized-changed', listener)
    }
  },
  system: {
    getFonts: () => ipcRenderer.invoke('system:get-fonts')
  },
  workspace: {
    listRecent: () => ipcRenderer.invoke('workspace:list-recent'),
    getDefaultDir: () => ipcRenderer.invoke('workspace:get-default-dir'),
    pickDirectory: (title) => ipcRenderer.invoke('workspace:pick-directory', title),
    create: (payload) => ipcRenderer.invoke('workspace:create', payload),
    openDialog: () => ipcRenderer.invoke('workspace:open-dialog'),
    openPath: (folderPath) => ipcRenderer.invoke('workspace:open-path', folderPath),
    removeRecent: (targetPath) => ipcRenderer.invoke('workspace:remove-recent', targetPath),
    loadData: (workspacePath) => ipcRenderer.invoke('workspace:load-data', workspacePath),
    createField: (payload) => ipcRenderer.invoke('workspace:create-field', payload),
    createNote: (payload) => ipcRenderer.invoke('workspace:create-note', payload),
    readNote: (filePath) => ipcRenderer.invoke('workspace:read-note', filePath)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Failed to expose preload API:', error)
  }
} else {
  window.api = api
}

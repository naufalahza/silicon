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
    getFonts: (forceRefresh = false) => ipcRenderer.invoke('system:get-fonts', forceRefresh),
    detectCliTools: (options = {}) => ipcRenderer.invoke('system:detect-cli-tools', options),
    probeCliCommand: (payload = {}) => ipcRenderer.invoke('system:probe-cli-command', payload),
    pickCliExecutable: () => ipcRenderer.invoke('system:pick-cli-executable')
  },
  settings: {
    openWindow: (options = {}) => ipcRenderer.invoke('settings:open-window', options),
    load: (workspacePath = null, options = {}) =>
      ipcRenderer.invoke('settings:load', workspacePath, options),
    loadAiDetails: (workspacePath = null) =>
      ipcRenderer.invoke('settings:load-ai-details', workspacePath),
    save: (payload) => ipcRenderer.invoke('settings:save', payload),
    saveSkill: (payload) => ipcRenderer.invoke('settings:save-skill', payload),
    toggleSkill: (payload) => ipcRenderer.invoke('settings:toggle-skill', payload),
    deleteSkill: (payload) => ipcRenderer.invoke('settings:delete-skill', payload),
    resetSkill: (payload) => ipcRenderer.invoke('settings:reset-skill', payload),
    readSkillFile: (payload) => ipcRenderer.invoke('settings:read-skill-file', payload),
    saveSkillFile: (payload) => ipcRenderer.invoke('settings:save-skill-file', payload),
    openSkillTab: (payload) => ipcRenderer.invoke('settings:open-skill-tab', payload),
    createSkillTab: (payload) => ipcRenderer.invoke('settings:create-skill-tab', payload),
    onOpenSkillTab: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('settings:open-skill-tab', listener)
      return () => ipcRenderer.removeListener('settings:open-skill-tab', listener)
    },
    onSkillsUpdated: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('settings:skills-updated', listener)
      return () => ipcRenderer.removeListener('settings:skills-updated', listener)
    },
    onApplied: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('settings:applied', listener)
      return () => ipcRenderer.removeListener('settings:applied', listener)
    },
    onContextChanged: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('settings:context-changed', listener)
      return () => ipcRenderer.removeListener('settings:context-changed', listener)
    }
  },
  workspace: {
    setActive: (payload) => ipcRenderer.invoke('app:set-active-workspace', payload),
    listRecent: () => ipcRenderer.invoke('workspace:list-recent'),
    getDefaultDir: () => ipcRenderer.invoke('workspace:get-default-dir'),
    pickDirectory: (title) => ipcRenderer.invoke('workspace:pick-directory', title),
    create: (payload) => ipcRenderer.invoke('workspace:create', payload),
    openDialog: () => ipcRenderer.invoke('workspace:open-dialog'),
    openPath: (folderPath) => ipcRenderer.invoke('workspace:open-path', folderPath),
    openLast: () => ipcRenderer.invoke('workspace:open-last'),
    saveSession: (workspacePath, session) =>
      ipcRenderer.invoke('workspace:save-session', { workspacePath, session }),
    saveSessionSync: (workspacePath, session) =>
      ipcRenderer.sendSync('workspace:save-session-sync', { workspacePath, session }),
    removeRecent: (targetPath) => ipcRenderer.invoke('workspace:remove-recent', targetPath),
    loadData: (workspacePath) => ipcRenderer.invoke('workspace:load-data', workspacePath),
    createField: (payload) => ipcRenderer.invoke('workspace:create-field', payload),
    renameField: (payload) => ipcRenderer.invoke('workspace:rename-field', payload),
    deleteField: (payload) => ipcRenderer.invoke('workspace:delete-field', payload),
    createNote: (payload) => ipcRenderer.invoke('workspace:create-note', payload),
    openOrCreateNote: (payload) => ipcRenderer.invoke('workspace:open-or-create-note', payload),
    readNote: (filePathOrPayload) => ipcRenderer.invoke('workspace:read-note', filePathOrPayload),
    readAsset: (payload) => ipcRenderer.invoke('workspace:read-asset', payload),
    resolveLink: (payload) => ipcRenderer.invoke('workspace:resolve-link', payload),
    saveNote: (payload) => ipcRenderer.invoke('workspace:save-note', payload),
    deleteNote: (payload) => ipcRenderer.invoke('workspace:delete-note', payload),
    moveEntry: (payload) => ipcRenderer.invoke('workspace:move-entry', payload),
    renameEntry: (payload) => ipcRenderer.invoke('workspace:rename-entry', payload),
    deleteEntry: (payload) => ipcRenderer.invoke('workspace:delete-entry', payload),
    duplicateFile: (payload) => ipcRenderer.invoke('workspace:duplicate-file', payload),
    createFolder: (payload) => ipcRenderer.invoke('workspace:create-folder', payload),
    revealInExplorer: (payload) => ipcRenderer.invoke('workspace:reveal-in-explorer', payload),
    openInDefaultApp: (payload) => ipcRenderer.invoke('workspace:open-in-default-app', payload),
    saveRoadmap: (payload) => ipcRenderer.invoke('workspace:save-roadmap', payload),
    saveAiDefaults: (payload) => ipcRenderer.invoke('workspace:save-ai-defaults', payload),
    importSourceFiles: (payload) => ipcRenderer.invoke('workspace:import-source-files', payload),
    openExternalUrl: (url) => ipcRenderer.invoke('workspace:open-external-url', url)
  },
  practice: {
    list: (workspacePath = null) => ipcRenderer.invoke('practice:list', workspacePath),
    read: (payload) => ipcRenderer.invoke('practice:read', payload),
    delete: (payload) => ipcRenderer.invoke('practice:delete', payload),
    generateQuestions: (payload) => ipcRenderer.invoke('practice:generate-questions', payload),
    generateCoding: (payload) => ipcRenderer.invoke('practice:generate-coding', payload),
    evaluateQuestion: (payload) => ipcRenderer.invoke('practice:evaluate-question', payload),
    resetQuestion: (payload) => ipcRenderer.invoke('practice:reset-question', payload),
    saveCodingDraft: (payload) => ipcRenderer.invoke('practice:save-coding-draft', payload),
    switchCodingLanguage: (payload) => ipcRenderer.invoke('practice:switch-coding-language', payload),
    evaluateBugIdentification: (payload) => ipcRenderer.invoke('practice:evaluate-bug-identification', payload),
    runCodingTests: (payload) => ipcRenderer.invoke('practice:run-coding-tests', payload),
    submitCoding: (payload) => ipcRenderer.invoke('practice:submit-coding', payload)
  },
  ai: {
    listModels: () => ipcRenderer.invoke('ai:list-models'),
    createThread: (payload) => ipcRenderer.invoke('ai:create-thread', payload),
    setThreadAgent: (payload) => ipcRenderer.invoke('ai:set-thread-agent', payload),
    getTopicThread: (payload) => ipcRenderer.invoke('ai:get-topic-thread', payload),
    listThreads: (workspacePath) => ipcRenderer.invoke('ai:list-threads', { workspacePath }),
    getThread: (payload) => ipcRenderer.invoke('ai:get-thread', payload),
    deleteThread: (payload) => ipcRenderer.invoke('ai:delete-thread', payload),
    renameThread: (payload) => ipcRenderer.invoke('ai:rename-thread', payload),
    sendMessage: (payload) => ipcRenderer.invoke('ai:send-message', payload),
    cancelTurn: (payload) => ipcRenderer.invoke('ai:cancel-turn', payload),
    answerQuestion: (payload) => ipcRenderer.invoke('ai:answer-question', payload),
    confirmTopicPlan: (payload) => ipcRenderer.invoke('ai:confirm-topic-plan', payload),
    appendCodingReview: (payload) => ipcRenderer.invoke('ai:append-coding-review', payload),
    onProgress: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('ai:chat-progress', listener)
      return () => ipcRenderer.removeListener('ai:chat-progress', listener)
    }
  },
  acp: {
    openRegistryTab: () => ipcRenderer.invoke('acp:open-registry-tab'),
    onOpenRegistryTab: (callback) => {
      const listener = () => callback()
      ipcRenderer.on('acp:open-registry-tab', listener)
      return () => ipcRenderer.removeListener('acp:open-registry-tab', listener)
    },
    fetchRegistry: (payload = {}) => ipcRenderer.invoke('acp:fetch-registry', payload),
    listInstalled: () => ipcRenderer.invoke('acp:list-installed'),
    install: (agentManifest) => ipcRenderer.invoke('acp:install', agentManifest),
    cancelInstall: (agentId) => ipcRenderer.invoke('acp:cancel-install', agentId),
    uninstall: (agentId) => ipcRenderer.invoke('acp:uninstall', agentId),
    onInstallProgress: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('acp:install-progress', listener)
      return () => ipcRenderer.removeListener('acp:install-progress', listener)
    },
    setEnabled: (payload) => ipcRenderer.invoke('acp:set-enabled', payload),
    setActiveAgent: (agentId = null) => ipcRenderer.invoke('acp:set-active-agent', agentId),
    saveEnv: (payload) => ipcRenderer.invoke('acp:save-env', payload),
    testAgent: (payload) => ipcRenderer.invoke('acp:test-agent', payload),
    listModels: (payload) => ipcRenderer.invoke('acp:list-models', payload),
    setPreferredModel: (payload) => ipcRenderer.invoke('acp:set-preferred-model', payload),
    authenticate: (payload) => ipcRenderer.invoke('acp:authenticate', payload),
    cancelAuth: (agentId) => ipcRenderer.invoke('acp:cancel-auth', agentId),
    logout: (payload) => ipcRenderer.invoke('acp:logout', payload),
    openAuthUrl: (url) => ipcRenderer.invoke('acp:open-auth-url', url),
    respondPermission: (payload) => ipcRenderer.invoke('acp:respond-permission', payload),
    cancelTurn: (payload) => ipcRenderer.invoke('acp:cancel-turn', payload),
    onAuthProgress: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('acp:auth-progress', listener)
      return () => ipcRenderer.removeListener('acp:auth-progress', listener)
    },
    onPermissionRequest: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('ai:acp-permission-request', listener)
      return () => ipcRenderer.removeListener('ai:acp-permission-request', listener)
    },
    onAgentsUpdated: (callback) => {
      const listener = (_event, payload) => callback(payload)
      ipcRenderer.on('acp:agents-updated', listener)
      return () => ipcRenderer.removeListener('acp:agents-updated', listener)
    }
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Failed to expose preload API:', error)
  }
} else {
  throw new Error('Silicon preload requires contextIsolation: true.')
}

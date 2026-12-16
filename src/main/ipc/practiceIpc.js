import {
  listPracticeItems,
  readPracticeItem,
  deletePracticeItem,
  generateQuestionPractice,
  generateCodingPractice,
  evaluateQuestionAnswer,
  resetQuestionAnswer,
  saveCodingDraft,
  switchCodingLanguage,
  evaluateDebuggingIdentification,
  runCodingTests,
  submitCodingSolution
} from '../practiceService.js'
import { assertAuthorizedWorkspacePath, readWorkspaceFileTree } from './workspaceState.js'

function serializePracticeError(err) {
  return {
    message: err?.message || 'Terjadi kesalahan saat memproses latihan.',
    code: err?.code || 'PRACTICE_ERROR',
    needsSettings: Boolean(err?.needsSettings),
    isRateLimit: Boolean(err?.isRateLimit)
  }
}

export function registerPracticeIpc({ ipcMain }) {
  ipcMain.handle('practice:list', async (_event, workspacePath) => {
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await listPracticeItems(wsPath)
  })

  ipcMain.handle('practice:read', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    return await readPracticeItem(wsPath, filePath)
  })

  ipcMain.handle('practice:delete', async (_event, payload) => {
    const { workspacePath, filePath } = payload || {}
    const wsPath = assertAuthorizedWorkspacePath(workspacePath)
    const deleted = await deletePracticeItem(wsPath, filePath)
    const [list, fileTree] = await Promise.all([
      listPracticeItems(wsPath),
      readWorkspaceFileTree(wsPath)
    ])
    return { ok: true, ...deleted, list, fileTree }
  })

  ipcMain.handle('practice:generate-questions', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await generateQuestionPractice({ ...(payload || {}), workspacePath: wsPath })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:generate-coding', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await generateCodingPractice({ ...(payload || {}), workspacePath: wsPath })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:evaluate-question', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await evaluateQuestionAnswer({ ...(payload || {}), workspacePath: wsPath })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:reset-question', async (_event, payload) => {
    const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
    const res = await resetQuestionAnswer({ ...(payload || {}), workspacePath: wsPath })
    return { ok: true, ...res }
  })

  ipcMain.handle('practice:save-coding-draft', async (_event, payload) => {
    const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
    return await saveCodingDraft({ ...(payload || {}), workspacePath: wsPath })
  })

  ipcMain.handle('practice:switch-coding-language', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await switchCodingLanguage({ ...(payload || {}), workspacePath: wsPath })
      const fileTree = await readWorkspaceFileTree(wsPath)
      return { ok: true, ...res, fileTree }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:evaluate-bug-identification', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await evaluateDebuggingIdentification({
        ...(payload || {}),
        workspacePath: wsPath
      })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })

  ipcMain.handle('practice:run-coding-tests', async (_event, payload) => {
    const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
    return await runCodingTests({ ...(payload || {}), workspacePath: wsPath })
  })

  ipcMain.handle('practice:submit-coding', async (_event, payload) => {
    try {
      const wsPath = assertAuthorizedWorkspacePath(payload?.workspacePath)
      const res = await submitCodingSolution({ ...(payload || {}), workspacePath: wsPath })
      return { ok: true, ...res }
    } catch (err) {
      return { ok: false, error: serializePracticeError(err) }
    }
  })
}

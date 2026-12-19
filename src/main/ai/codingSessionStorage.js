import { basename, dirname, join, relative, resolve } from 'path'
import { assertInsidePracticeDir } from '../utils/practiceStorage.js'

export const CODING_THREAD_ID_PREFIX = 'coding__'

export function isCodingThreadId(threadId) {
  return typeof threadId === 'string' && threadId.startsWith(CODING_THREAD_ID_PREFIX)
}

export function isCodingThread(thread) {
  if (!thread || typeof thread !== 'object') return false
  return isCodingThreadId(thread.id) || Boolean(thread.codingContext?.filePath || thread.codingContext)
}

export function buildCodingThreadId(workspacePath, problemFilePath) {
  if (!workspacePath || !problemFilePath) return ''
  const relPath = relative(resolve(workspacePath), resolve(problemFilePath)).replace(/\\/g, '/')
  if (!relPath || relPath.startsWith('..')) return ''
  return `${CODING_THREAD_ID_PREFIX}${Buffer.from(relPath, 'utf-8').toString('base64url')}`
}

export function getCodingSessionPathForProblem(problemAbsPath) {
  if (!problemAbsPath) return ''
  if (basename(problemAbsPath).toLowerCase() === 'problem.json') {
    return join(dirname(problemAbsPath), 'ai_session.json')
  }
  return problemAbsPath.toLowerCase().endsWith('.json')
    ? problemAbsPath.replace(/\.json$/i, '.ai_session.json')
    : `${problemAbsPath}.ai_session.json`
}

export async function resolveCodingSessionFilePath(workspacePath, threadId) {
  if (!workspacePath || !isCodingThreadId(threadId)) return null
  const encoded = threadId.slice(CODING_THREAD_ID_PREFIX.length)
  if (!encoded) return null

  let relPath = ''
  try {
    relPath = Buffer.from(encoded, 'base64url').toString('utf-8')
  } catch {
    return null
  }
  if (!relPath || relPath.includes('\0')) return null

  try {
    const safeProblemPath = await assertInsidePracticeDir(workspacePath, join(workspacePath, relPath))
    return getCodingSessionPathForProblem(safeProblemPath)
  } catch {
    return null
  }
}

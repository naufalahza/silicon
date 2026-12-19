import { join } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { withFileLock, writeJsonAtomic } from '../utils/atomicFile.js'
import {
  isCodingThreadId,
  isCodingThread,
  buildCodingThreadId,
  resolveCodingSessionFilePath
} from './codingSessionStorage.js'

export function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function getThreadsDir(workspacePath) {
  return join(workspacePath, '.silicon', 'ai', 'threads')
}

export function getThreadsIndexPath(workspacePath) {
  return join(getThreadsDir(workspacePath), 'index.json')
}

export function getThreadFilePath(workspacePath, threadId) {
  const safeId = String(threadId || '').replace(/[^a-zA-Z0-9_-]/g, '')
  return join(getThreadsDir(workspacePath), `${safeId}.json`)
}

export async function readThreadsIndex(workspacePath) {
  const indexPath = getThreadsIndexPath(workspacePath)
  if (!existsSync(indexPath)) {
    return { topicToThread: {}, threads: [] }
  }
  try {
    const parsed = JSON.parse(await fs.readFile(indexPath, 'utf-8'))
    return {
      topicToThread:
        parsed?.topicToThread && typeof parsed.topicToThread === 'object'
          ? parsed.topicToThread
          : {},
      threads: Array.isArray(parsed?.threads) ? parsed.threads : []
    }
  } catch {
    return { topicToThread: {}, threads: [] }
  }
}

async function writeThreadsIndexUnlocked(workspacePath, indexData) {
  await writeJsonAtomic(getThreadsIndexPath(workspacePath), indexData)
}

export async function readThread(workspacePath, threadId) {
  if (!workspacePath || !threadId) return null
  if (isCodingThreadId(threadId)) {
    const sessionPath = await resolveCodingSessionFilePath(workspacePath, threadId)
    if (!sessionPath || !existsSync(sessionPath)) return null
    try {
      return JSON.parse(await fs.readFile(sessionPath, 'utf-8'))
    } catch {
      return null
    }
  }
  const filePath = getThreadFilePath(workspacePath, threadId)
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8'))
  } catch {
    return null
  }
}

export function getDefaultThreadTitle(acpAgentName = null) {
  const cleanName = String(acpAgentName || '').trim()
  return cleanName ? `Thread ${cleanName} Baru` : 'Thread Baru'
}

export function isDefaultEmptyThreadTitle(title = '') {
  const clean = String(title || '').trim()
  if (!clean) return true
  if (
    clean === 'Thread Baru' ||
    clean === 'Obrolan Baru' ||
    clean === 'Obrolan AI' ||
    clean === 'Pembuatan Bidang Baru' ||
    clean === 'Sesi Pembuatan Bidang' ||
    clean === 'Buat Latihan Soal'
  ) {
    return true
  }
  return /^Thread\s+.+\s+Baru$/i.test(clean)
}

export async function writeThread(workspacePath, thread) {
  if (!workspacePath || !thread?.id) return null
  if (isCodingThread(thread)) {
    const codingId = thread.codingContext?.filePath
      ? buildCodingThreadId(workspacePath, thread.codingContext.filePath) || thread.id
      : thread.id
    const sessionPath = await resolveCodingSessionFilePath(workspacePath, codingId)
    if (!sessionPath) return null
    thread.id = codingId
    thread.mode = 'general'
    thread.updatedAt = new Date().toISOString()

    await withFileLock(sessionPath, async () => {
      await writeJsonAtomic(sessionPath, thread)
    })
    return thread
  }

  const threadFilePath = getThreadFilePath(workspacePath, thread.id)
  const indexPath = getThreadsIndexPath(workspacePath)
  thread.mode = 'general'
  thread.updatedAt = new Date().toISOString()

  await withFileLock(threadFilePath, async () => {
    await writeJsonAtomic(threadFilePath, thread)
  })

  await withFileLock(indexPath, async () => {
    const index = await readThreadsIndex(workspacePath)
    const existingIdx = index.threads.findIndex((t) => t.id === thread.id)
    const summary = {
      id: thread.id,
      topicName: thread.topicName || null,
      title: thread.customTitle || thread.topicName || thread.title || 'Thread Baru',
      mode: 'general',
      createdAt: thread.createdAt,
      updatedAt: thread.updatedAt
    }
    if (existingIdx !== -1) {
      index.threads[existingIdx] = summary
    } else {
      index.threads.unshift(summary)
    }
    if (thread.topicName) {
      index.topicToThread[thread.topicName] = thread.id
    }
    await writeThreadsIndexUnlocked(workspacePath, index)
  })
  return thread
}

function extractThreadPreview(thread) {
  const messages = Array.isArray(thread?.uiMessages) ? thread.uiMessages : []
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]
    if (!m) continue
    if (m.role === 'probing_result' && m.probingResult?.prompt) {
      const raw = String(m.probingResult.prompt).replace(/\s+/g, ' ').trim()
      return raw.length > 90 ? `${raw.slice(0, 87)}...` : raw
    }
    if (m.role === 'question_result' && m.questionResult?.prompt) {
      const raw = String(m.questionResult.selectedText || m.questionResult.prompt)
        .replace(/\s+/g, ' ')
        .trim()
      return raw.length > 90 ? `${raw.slice(0, 87)}...` : raw
    }
    if (m.role === 'permission_result') continue
    if (m.createdPractice?.title) {
      return `Latihan dibuat: ${m.createdPractice.title}`
    }
    if (m.text && String(m.text).trim()) {
      const raw = String(m.text).replace(/\s+/g, ' ').trim()
      return raw.length > 90 ? `${raw.slice(0, 87)}...` : raw
    }
    if (m.syllabus?.fieldName) {
      return `Rencana bidang: ${m.syllabus.fieldName}`
    }
  }
  return ''
}

export async function listWorkspaceThreads(workspacePath) {
  if (!workspacePath) return []
  const dir = getThreadsDir(workspacePath)
  const index = await readThreadsIndex(workspacePath)
  const idSet = new Set()

  for (const item of index.threads || []) {
    if (item?.id) idSet.add(item.id)
  }

  if (existsSync(dir)) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'index.json') {
          idSet.add(entry.name.slice(0, -5))
        }
      }
    } catch {
      // Ignore readdir failure
    }
  }

  let acpAgentsList = []
  let getInstalledAcpAgentByIdFn = null
  try {
    const acpMod = await import('../acpService.js')
    acpAgentsList = await acpMod.listEnabledAcpAgents().catch(() => [])
    getInstalledAcpAgentByIdFn = acpMod.getInstalledAcpAgentById
  } catch {
    acpAgentsList = []
  }
  const acpNameMap = new Map(
    (Array.isArray(acpAgentsList) ? acpAgentsList : []).map((a) => [a.id, a.name || a.id])
  )

  const loaded = await Promise.all(
    Array.from(idSet).map(async (id) => {
      const thread = await readThread(workspacePath, id)
      if (!thread?.id || isCodingThread(thread)) return null
      let acpName = thread.acpAgentId ? acpNameMap.get(thread.acpAgentId) || '' : ''
      if (thread.acpAgentId && !acpName && getInstalledAcpAgentByIdFn) {
        const agentEntry = await getInstalledAcpAgentByIdFn(thread.acpAgentId).catch(() => null)
        acpName = agentEntry?.name || ''
        if (acpName) acpNameMap.set(thread.acpAgentId, acpName)
      }
      const fallbackDefaultTitle = getDefaultThreadTitle(acpName || null)
      const candidateTitle =
        thread.customTitle || thread.topicName || thread.proposedPlan?.fieldName || thread.title || ''
      const resolvedTitle =
        candidateTitle && !isDefaultEmptyThreadTitle(candidateTitle)
          ? candidateTitle
          : fallbackDefaultTitle
      return {
        id: thread.id,
        title: resolvedTitle,
        topicName: thread.topicName || null,
        mode: 'general',
        model: thread.model || null,
        acpAgentId: thread.acpAgentId || null,
        messageCount: Array.isArray(thread.uiMessages) ? thread.uiMessages.length : 0,
        lastMessagePreview: extractThreadPreview(thread),
        hasPendingQuestion: Boolean(thread.pendingQuestion),
        hasProposedPlan: Boolean(thread.proposedPlan),
        createdAt: thread.createdAt || null,
        updatedAt: thread.updatedAt || thread.createdAt || null
      }
    })
  )

  return loaded
    .filter(Boolean)
    .sort((a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0))
}

export async function deleteWorkspaceThread(workspacePath, threadId) {
  if (!workspacePath || !threadId) return { ok: false }
  if (isCodingThreadId(threadId)) {
    const sessionPath = await resolveCodingSessionFilePath(workspacePath, threadId)
    if (!sessionPath) return { ok: false }
    await withFileLock(sessionPath, async () => {
      if (existsSync(sessionPath)) {
        await fs.unlink(sessionPath)
      }
    })
    return { ok: true, threadId }
  }
  const filePath = getThreadFilePath(workspacePath, threadId)
  await withFileLock(filePath, async () => {
    if (existsSync(filePath)) {
      await fs.unlink(filePath)
    }
  })
  const indexPath = getThreadsIndexPath(workspacePath)
  await withFileLock(indexPath, async () => {
    const index = await readThreadsIndex(workspacePath)
    index.threads = (index.threads || []).filter((t) => t.id !== threadId)
    if (index.topicToThread && typeof index.topicToThread === 'object') {
      for (const [topic, mappedId] of Object.entries(index.topicToThread)) {
        if (mappedId === threadId) {
          delete index.topicToThread[topic]
        }
      }
    }
    await writeThreadsIndexUnlocked(workspacePath, index)
  })
  return { ok: true, threadId }
}

export async function renameWorkspaceThread(workspacePath, threadId, nextTitle) {
  if (!workspacePath || !threadId) {
    return { ok: false, error: 'Workspace dan thread ID wajib diisi.' }
  }
  const cleanTitle = String(nextTitle || '').replace(/\s+/g, ' ').trim()
  if (!cleanTitle) {
    return { ok: false, error: 'Nama thread tidak boleh kosong.' }
  }
  const filePath = isCodingThreadId(threadId)
    ? await resolveCodingSessionFilePath(workspacePath, threadId)
    : getThreadFilePath(workspacePath, threadId)
  if (!filePath) {
    return { ok: false, error: 'Thread tidak ditemukan.' }
  }
  return await withFileLock(filePath, async () => {
    const thread = await readThread(workspacePath, threadId)
    if (!thread) {
      return { ok: false, error: 'Thread tidak ditemukan.' }
    }
    thread.customTitle = cleanTitle
    thread.title = cleanTitle
    const saved = await writeThread(workspacePath, thread)
    return {
      ok: true,
      threadId: saved.id,
      title: saved.customTitle || saved.title || cleanTitle
    }
  })
}

export async function linkThreadToTopic(workspacePath, threadId, topicName) {
  if (!workspacePath || !threadId || !topicName) return null
  const filePath = getThreadFilePath(workspacePath, threadId)
  return await withFileLock(filePath, async () => {
    const thread = await readThread(workspacePath, threadId)
    if (!thread) return null
    thread.topicName = topicName
    if (!thread.customTitle) {
      thread.title = topicName
    }
    thread.mode = 'general'
    return await writeThread(workspacePath, thread)
  })
}

export async function findThreadIdForTopic(workspacePath, topicName) {
  if (!workspacePath || !topicName) return null
  const index = await readThreadsIndex(workspacePath)
  if (index.topicToThread[topicName]) {
    return index.topicToThread[topicName]
  }
  const lower = topicName.trim().toLowerCase()
  for (const [k, v] of Object.entries(index.topicToThread)) {
    if (k.trim().toLowerCase() === lower) {
      return v
    }
  }
  return null
}

export function snapshotThreadMutableState(thread) {
  return structuredClone({
    title: thread.title,
    topicName: thread.topicName ?? null,
    createdTopics: Array.isArray(thread.createdTopics) ? thread.createdTopics : [],
    mode: thread.mode || 'general',
    roadmapDrafts: thread.roadmapDrafts && typeof thread.roadmapDrafts === 'object' ? thread.roadmapDrafts : {},
    proposedPlans: thread.proposedPlans && typeof thread.proposedPlans === 'object' ? thread.proposedPlans : {},
    proposedPlan: thread.proposedPlan ?? null,
    activeSkills: Array.isArray(thread.activeSkills) ? thread.activeSkills : [],
    activeSkill: thread.activeSkill ?? null,
    pendingQuestion: thread.pendingQuestion ?? null,
    pendingAcpPlanConfirmed: thread.pendingAcpPlanConfirmed ?? null,
    llmHistory: Array.isArray(thread.llmHistory) ? thread.llmHistory : [],
    uiMessages: Array.isArray(thread.uiMessages) ? thread.uiMessages : []
  })
}

export function restoreThreadMutableState(thread, snapshot, { keepUiCount = null } = {}) {
  if (!snapshot) return
  const cloned = structuredClone(snapshot)
  thread.title = cloned.title
  thread.topicName = cloned.topicName
  thread.createdTopics = cloned.createdTopics
  thread.mode = cloned.mode
  thread.roadmapDrafts = cloned.roadmapDrafts
  thread.proposedPlans = cloned.proposedPlans
  thread.proposedPlan = cloned.proposedPlan
  thread.activeSkills = cloned.activeSkills
  thread.activeSkill = cloned.activeSkill
  thread.pendingQuestion = cloned.pendingQuestion
  thread.pendingAcpPlanConfirmed = cloned.pendingAcpPlanConfirmed
  thread.llmHistory = cloned.llmHistory
  if (Number.isInteger(keepUiCount) && keepUiCount >= 0) {
    thread.uiMessages = Array.isArray(thread.uiMessages)
      ? thread.uiMessages.slice(0, keepUiCount)
      : cloned.uiMessages
  } else {
    thread.uiMessages = cloned.uiMessages
  }
}

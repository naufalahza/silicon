import { join, resolve, relative, sep, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import crypto from 'crypto'
import {
  readAppSettings,
  readWorkspaceSettingsCached,
  getProviderApiKey,
  listWorkspaceSkills
} from './settingsService.js'
import {
  listEnabledAcpAgents,
  getInstalledAcpAgentById,
  getInstalledAcpAgentBySelection,
  runAcpPromptTurn,
  AcpError
} from './acpService.js'
import { loadAllWorkspaceRoadmaps } from './roadmapService.js'
import { resolveSafeWorkspacePath, isHiddenAppEntryName } from './utils/pathGuard.js'

const MAX_TOOL_ITERATIONS = 8
const ACTIVE_CHAT_TURNS = new Map()

function createTurnCancelledError() {
  return new AiServiceError('Respons AI dihentikan oleh pengguna.', {
    code: 'TURN_CANCELLED',
    provider: '',
    isRateLimit: false,
    needsSettings: false
  })
}

function registerChatTurnToken(threadId) {
  const cleanThreadId = String(threadId || '').trim()
  if (!cleanThreadId) {
    return { threadId: '', controller: new AbortController() }
  }
  const prevActiveTurn = ACTIVE_CHAT_TURNS.get(cleanThreadId)
  if (prevActiveTurn) {
    try {
      prevActiveTurn.controller.abort()
    } catch {
      // ignore abort error
    }
  }
  const token = { threadId: cleanThreadId, controller: new AbortController() }
  ACTIVE_CHAT_TURNS.set(cleanThreadId, token)
  return token
}

function releaseChatTurnToken(token) {
  if (!token?.threadId) return
  if (ACTIVE_CHAT_TURNS.get(token.threadId) === token) {
    ACTIVE_CHAT_TURNS.delete(token.threadId)
  }
}

export function cancelActiveChatTurn(workspacePath, threadId) {
  const cleanThreadId = String(threadId || (!threadId && workspacePath ? workspacePath : '')).trim()
  if (!cleanThreadId) {
    return { ok: false, cancelled: false }
  }
  const entry = ACTIVE_CHAT_TURNS.get(cleanThreadId)
  if (!entry) {
    return { ok: false, cancelled: false, threadId: cleanThreadId }
  }
  try {
    entry.controller.abort()
  } catch {
    // ignore abort error
  }
  return { ok: true, cancelled: true, threadId: cleanThreadId }
}

export class AiServiceError extends Error {
  constructor(message, { code = 'AI_ERROR', provider = '', isRateLimit = false, needsSettings = false } = {}) {
    super(message)
    this.name = 'AiServiceError'
    this.code = code
    this.provider = provider
    this.isRateLimit = isRateLimit
    this.needsSettings = needsSettings
  }
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function getThreadsDir(workspacePath) {
  return join(workspacePath, '.app', 'ai', 'threads')
}

function getThreadsIndexPath(workspacePath) {
  return join(getThreadsDir(workspacePath), 'index.json')
}

function getThreadFilePath(workspacePath, threadId) {
  const safeId = String(threadId || '').replace(/[^a-zA-Z0-9_-]/g, '')
  return join(getThreadsDir(workspacePath), `${safeId}.json`)
}

async function readThreadsIndex(workspacePath) {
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

async function writeThreadsIndex(workspacePath, indexData) {
  const dir = getThreadsDir(workspacePath)
  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(getThreadsIndexPath(workspacePath), JSON.stringify(indexData, null, 2), 'utf-8')
}

export async function readThread(workspacePath, threadId) {
  if (!workspacePath || !threadId) return null
  const filePath = getThreadFilePath(workspacePath, threadId)
  if (!existsSync(filePath)) return null
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf-8'))
  } catch {
    return null
  }
}

function getDefaultThreadTitle(acpAgentName = null) {
  const cleanName = String(acpAgentName || '').trim()
  return cleanName ? `Thread ${cleanName} Baru` : 'Thread Baru'
}

function isDefaultEmptyThreadTitle(title = '') {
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
  const dir = getThreadsDir(workspacePath)
  await fs.mkdir(dir, { recursive: true })
  thread.updatedAt = new Date().toISOString()
  await fs.writeFile(getThreadFilePath(workspacePath, thread.id), JSON.stringify(thread, null, 2), 'utf-8')

  const index = await readThreadsIndex(workspacePath)
  const existingIdx = index.threads.findIndex((t) => t.id === thread.id)
  const resolvedMode =
    thread.mode ||
    (thread.topicName
      ? 'topic-linked'
      : thread.proposedPlan
        ? 'create-field'
        : 'general')
  const summary = {
    id: thread.id,
    topicName: thread.topicName || null,
    title: thread.topicName || thread.title || 'Thread Baru',
    mode: resolvedMode,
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
  await writeThreadsIndex(workspacePath, index)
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
      const raw = String(m.questionResult.selectedText || m.questionResult.prompt).replace(/\s+/g, ' ').trim()
      return raw.length > 90 ? `${raw.slice(0, 87)}...` : raw
    }
    if (m.role === 'permission_result' && m.permissionResult?.title) {
      const raw = `Izin: ${m.permissionResult.title}`.replace(/\s+/g, ' ').trim()
      return raw.length > 90 ? `${raw.slice(0, 87)}...` : raw
    }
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
      // Abaikan kegagalan readdir
    }
  }

  const acpAgentsList = await listEnabledAcpAgents().catch(() => [])
  const acpNameMap = new Map(
    (Array.isArray(acpAgentsList) ? acpAgentsList : []).map((a) => [a.id, a.name || a.id])
  )

  const loaded = await Promise.all(
    Array.from(idSet).map(async (id) => {
      const thread = await readThread(workspacePath, id)
      if (!thread?.id) return null
      const resolvedMode =
        thread.mode ||
        (thread.topicName
          ? 'topic-linked'
          : thread.proposedPlan
            ? 'create-field'
            : 'general')
      let acpName = thread.acpAgentId ? acpNameMap.get(thread.acpAgentId) || '' : ''
      if (thread.acpAgentId && !acpName) {
        const agentEntry = await getInstalledAcpAgentById(thread.acpAgentId).catch(() => null)
        acpName = agentEntry?.name || ''
        if (acpName) acpNameMap.set(thread.acpAgentId, acpName)
      }
      const fallbackDefaultTitle = getDefaultThreadTitle(acpName || null)
      const candidateTitle =
        thread.topicName || thread.proposedPlan?.fieldName || thread.title || ''
      const resolvedTitle =
        candidateTitle && !isDefaultEmptyThreadTitle(candidateTitle)
          ? candidateTitle
          : fallbackDefaultTitle
      return {
        id: thread.id,
        title: resolvedTitle,
        topicName: thread.topicName || null,
        mode: resolvedMode,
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
  if (!workspacePath || !threadId) {
    return { ok: false }
  }
  const filePath = getThreadFilePath(workspacePath, threadId)
  if (existsSync(filePath)) {
    await fs.unlink(filePath)
  }
  const index = await readThreadsIndex(workspacePath)
  index.threads = (index.threads || []).filter((t) => t.id !== threadId)
  if (index.topicToThread && typeof index.topicToThread === 'object') {
    for (const [topic, mappedId] of Object.entries(index.topicToThread)) {
      if (mappedId === threadId) {
        delete index.topicToThread[topic]
      }
    }
  }
  await writeThreadsIndex(workspacePath, index)
  return { ok: true, threadId }
}

export async function linkThreadToTopic(workspacePath, threadId, topicName) {
  if (!workspacePath || !threadId || !topicName) return null
  const thread = await readThread(workspacePath, threadId)
  if (!thread) return null
  thread.topicName = topicName
  thread.title = topicName
  thread.mode = 'topic-linked'
  return await writeThread(workspacePath, thread)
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

function cleanExtractedFieldHint(raw = '') {
  let hint = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/g, '')
    .trim()
  hint = hint
    .replace(/^(?:mengenai|tentang|soal|ilmu|materi|topik|bidang)\s+/i, '')
    .replace(
      /\s+(?:dari\s+awal|dari\s+nol|secara\s+mendalam|secara\s+lengkap|di\s+workspace(?:\s+ini)?|untuk\s+pemula)$/i,
      ''
    )
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
  if (/^baru$/i.test(hint)) return ''
  return hint.length > 64 ? hint.slice(0, 64).trim() : hint
}

const PROBING_COGNITIVE_ANGLES = [
  'Analisis Kasus Tepi (Edge Case) & Batasan Konsep: uji apakah pelajar memahami kapan suatu aturan/teorema gagal atau memerlukan syarat khusus.',
  'Debugging & Identifikasi Kekeliruan Umum (Misconception): sajikan pernyataan/langkah/potongan kode yang memiliki satu kesalahan halus dan minta identifikasi dampaknya.',
  'Penerapan Langsung pada Software Engineering Nyata: kaitkan konsep dasar ke skenario konkret sistem backend, grafis, ML, jaringan, compiler, atau performa sistem.',
  'Perbandingan Trade-off & Pemilihan Pendekatan: bandingkan dua mekanisme/metode/struktur berbeda dalam skenario tertentu.',
  'Perhitungan atau Pelacakan Langkah dengan Angka Acak Non-Standar: gunakan koefisien, konstanta, atau ukuran input acak yang tidak klise (hindari angka buku teks generik).',
  'Intuisi Geometris / Visual / Struktural: uji pemahaman makna di balik rumus atau struktur data tanpa sekadar hafalan definisi.',
  'Prediksi Dampak Perubahan Parameter: tanyakan apa yang berubah jika satu variabel, asumsi, atau batasan digandakan/dibalik.',
  'Koneksi Antar-Prasyarat: hubungkan dua konsep dasar yang saling menopang di dalam bidang tersebut.',
  'Pemodelan Masalah Dunia Nyata: minta pelajar memilih representasi matematis/algoritmik yang paling tepat untuk sebuah masalah rekayasa.',
  'Verifikasi Sifat & Invarian: uji pemahaman properti mendasar yang selalu dipertahankan oleh suatu operasi/algoritma/transformasi.'
]

function shuffleArrayCrypto(items) {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

export function buildProbingRandomizationDirective(thread) {
  const seedHex = crypto.randomBytes(4).toString('hex')
  const randNum = crypto.randomInt(1000, 9999)
  const shuffledAngles = shuffleArrayCrypto(PROBING_COGNITIVE_ANGLES).slice(0, 5)
  const pastProbing = (Array.isArray(thread?.uiMessages) ? thread.uiMessages : [])
    .filter((m) => m?.role === 'probing_result' && m?.probingResult?.prompt)
    .map((m) => ({
      prompt: String(m.probingResult.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 140),
      correctKey: String(m.probingResult.correctKey || '').trim().toUpperCase()
    }))

  const lastKey = pastProbing.length > 0 ? pastProbing[pastProbing.length - 1].correctKey : ''
  const keyPool = ['A', 'B', 'C', 'D', 'E'].filter((k) => k !== lastKey)
  const suggestedKey = keyPool[crypto.randomInt(0, keyPool.length)]
  const currentAngle = shuffledAngles[pastProbing.length % shuffledAngles.length]

  const pastBlock =
    pastProbing.length > 0
      ? `\n- Daftar soal probing yang SUDAH ditanyakan di sesi ini (WAJIB pilih subkonsep, angka, dan sudut pandang yang BERBEDA total):\n${pastProbing
          .map((p, i) => `  ${i + 1}. "${p.prompt}" (kunci sebelumnya: ${p.correctKey || '-'})`)
          .join('\n')}`
      : ''

  return `\n\nDIREKTIF PENGACAKAN SOAL PROBING (Sesi Seed #${seedHex}-${randNum}):
- Soal probing HARUS benar-benar baru, acak, dan variatif di setiap sesi — DILARANG mengulang contoh buku teks klise yang selalu muncul (mis. integral $\\int_0^2 3x^2\\,dx$, turunan $x^2$, FizzBuzz standar, atau definisi hafalan generik).
- Variasikan secara kreatif: konteks skenario Software Engineering, angka/koefisien acak non-standar, sub-konsep prasyarat yang diuji, dan distraktor yang realistis.
- Sudut pandang kognitif yang WAJIB digunakan untuk soal probing berikutnya: ${currentAngle}
- Variasikan posisi kunci jawaban secara merata; untuk soal probing berikutnya, gunakan default 5 opsi (A, B, C, D, E) — atau jumlah opsi lain minimal 2 bila lebih sesuai — dan letakkan jawaban yang benar pada opsi **${suggestedKey}** (pastikan opsi ${suggestedKey} memang benar secara matematis/teknis dan opsi lainnya adalah distraktor yang masuk akal namun jelas salah).${pastBlock}`
}

export function resolveEffectiveTemperature(thread) {
  const skillIds = Array.isArray(thread?.activeSkills) ? thread.activeSkills : []
  const isCreateSoal =
    thread?.mode === 'create-soal' ||
    thread?.activeSkill === 'create-soal' ||
    skillIds.includes('create-soal')
  const isCreateFieldProbing =
    !isCreateSoal &&
    (thread?.mode === 'create-field' ||
      thread?.activeSkill === 'create-field' ||
      skillIds.includes('create-field')) &&
    !thread?.proposedPlan

  if (isCreateFieldProbing) return 0.95
  if (isCreateSoal) return 0.72
  return 0.45
}

export function parseSlashCommand(text = '') {
  const clean = String(text || '').trim()
  if (!clean.startsWith('/')) {
    return { command: null, argsText: clean, rawText: clean }
  }
  const match = clean.match(/^\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i)
  if (!match) {
    return { command: null, argsText: clean, rawText: clean }
  }
  return {
    command: match[1].toLowerCase(),
    argsText: String(match[2] || '').trim(),
    rawText: clean
  }
}

export function extractInlineSkillsFromText(text = '', availableSkills = []) {
  const raw = String(text || '')
  if (!raw.includes('/')) return []
  const skillMap = new Map()
  for (const s of Array.isArray(availableSkills) ? availableSkills : []) {
    if (!s || !s.id || s.enabled === false) continue
    const id = String(s.id).trim().toLowerCase()
    if (id) skillMap.set(id, s)
  }
  const matched = []
  const seen = new Set()
  const re = /(?:^|[\s([{"'`])\/([a-z0-9][a-z0-9_-]*)(?=$|[\s,.;:!?\)\]}"'`])/gi
  let m
  while ((m = re.exec(raw)) !== null) {
    const id = String(m[1] || '').trim().toLowerCase()
    const skillObj = skillMap.get(id)
    if (skillObj && !seen.has(id)) {
      seen.add(id)
      matched.push(skillObj)
    }
  }
  return matched
}

export function detectFieldCreationTrigger(text = '', availableSkills = []) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) {
    return { triggered: false, fieldHint: '' }
  }
  const inlineSkills = extractInlineSkillsFromText(clean, availableSkills)
  if (inlineSkills.some((s) => s.id === 'create-field')) {
    const stripped = clean.replace(/(?:^|\s)\/create-field\b/gi, ' ').replace(/\s+/g, ' ').trim()
    return { triggered: true, fieldHint: cleanExtractedFieldHint(stripped) }
  }
  if (inlineSkills.length > 0) {
    return { triggered: false, fieldHint: '' }
  }
  const slash = parseSlashCommand(clean)
  if (slash.command === 'create-field') {
    return { triggered: true, fieldHint: cleanExtractedFieldHint(slash.argsText || '') }
  }
  if (slash.command) {
    return { triggered: false, fieldHint: '' }
  }

  // Abaikan kalimat tanya / permintaan penjelasan konsep biasa
  const startsWithInterrogative =
    /^(?:apa(?:kah)?|bagaimana|gimana|mengapa|kenapa|kapan|di\s*mana|dimana|siapa|berapa|jelaskan|terangkan|ceritakan|bandingkan|bedanya)\b/i.test(
      clean
    )
  if (startsWithInterrogative) {
    return { triggered: false, fieldHint: '' }
  }

  const explicitPatterns = [
    /^(?:tolong\s+|coba\s+|bantu\s+|mohon\s+|silakan\s+)?(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|bentuk(?:kan)?|mulai|inisiasi)\s+(?:bidang|topik|field|topic|roadmap(?:\s+belajar)?)(?:\s+baru)?(?:\s+(?:tentang|mengenai|soal|belajar|ilmu))?\s*[:\-]?\s*(.*)$/i,
    /^(?:saya|aku|gue|gw|kita)\s+(?:mau|ingin|pengen|hendak)\s+(?:buat|bikin|menambah(?:kan)?|membuat)\s+(?:bidang|topik|field|topic|roadmap(?:\s+belajar)?)(?:\s+baru)?(?:\s+(?:tentang|mengenai|soal|belajar|ilmu))?\s*[:\-]?\s*(.*)$/i,
    /^(?:create|make|add|start|build)\s+(?:a\s+)?(?:new\s+)?(?:field|topic|roadmap)(?:\s+(?:on|about|for))?\s*[:\-]?\s*(.*)$/i
  ]

  for (const re of explicitPatterns) {
    const match = clean.match(re)
    if (match) {
      return {
        triggered: true,
        fieldHint: cleanExtractedFieldHint(match[1] || '')
      }
    }
  }

  if (clean.endsWith('?')) {
    return { triggered: false, fieldHint: '' }
  }

  const declarativePatterns = [
    /^(?:saya|aku|kami|kita)\s+(?:ingin|mau|pengen|hendak)\s+(?:mempelajari|belajar|mendalami|menguasai)\s+(?:(?:mengenai|tentang|soal|bidang|topik|ilmu)\s+)?(.+)$/i,
    /^(?:ingin|mau|pengen)\s+(?:mempelajari|belajar|mendalami)\s+(?:(?:mengenai|tentang|soal|bidang|topik|ilmu)\s+)?(.+)$/i,
    /^(?:i\s+want\s+to|i'd\s+like\s+to|i\s+would\s+like\s+to)\s+(?:learn|study)\s+(?:about\s+)?(.+)$/i
  ]

  for (const re of declarativePatterns) {
    const match = clean.match(re)
    if (match) {
      const rawTarget = String(match[1] || '').trim()
      if (
        /^(?:mengapa|kenapa|bagaimana|gimana|apa(?:kah)?|perbedaan|bedanya|alasannya|kapan|siapa|berapa|mana)\b/i.test(
          rawTarget
        )
      ) {
        return { triggered: false, fieldHint: '' }
      }
      const fieldHint = cleanExtractedFieldHint(rawTarget)
      if (fieldHint.length >= 2) {
        return {
          triggered: true,
          fieldHint
        }
      }
    }
  }

  return { triggered: false, fieldHint: '' }
}

export async function createTopicCreationThread(
  workspacePath,
  {
    model,
    thinkingLevel,
    initialTitle = '',
    externalAgentId = null,
    mode = 'general',
    activeSkill = null,
    activeSkills = null
  } = {}
) {
  const now = new Date().toISOString()
  const resolvedMode =
    mode === 'create-field' ? 'create-field' : mode === 'create-soal' ? 'create-soal' : 'general'
  const cleanModel =
    typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()
      ? normalizeCloudModelName(model.trim())
      : DEFAULT_CLOUD_MODEL
  const agentEntry = externalAgentId
    ? await getInstalledAcpAgentById(externalAgentId).catch(() => null)
    : null
  const defaultTitle = getDefaultThreadTitle(agentEntry?.name || null)
  const resolvedActiveSkill =
    activeSkill ||
    (resolvedMode === 'create-field'
      ? 'create-field'
      : resolvedMode === 'create-soal'
        ? 'create-soal'
        : null)
  const resolvedActiveSkills = Array.isArray(activeSkills)
    ? activeSkills.filter(Boolean)
    : resolvedActiveSkill
      ? [resolvedActiveSkill]
      : []

  const thread = {
    id: generateId('thread'),
    topicName: null,
    title: String(initialTitle || '').trim() || defaultTitle,
    mode: resolvedMode,
    activeSkill: resolvedActiveSkill,
    activeSkills: resolvedActiveSkills,
    model: cleanModel,
    thinkingLevel: thinkingLevel || 'Medium',
    acpAgentId: externalAgentId || null,
    acpSessionId: null,
    createdAt: now,
    updatedAt: now,
    proposedPlan: null,
    pendingQuestion: null,
    uiMessages: [],
    llmHistory: []
  }
  return await writeThread(workspacePath, thread)
}

export async function setThreadAgent({ workspacePath, threadId, externalAgentId = null } = {}) {
  if (!workspacePath || !threadId) return null
  const thread = await readThread(workspacePath, threadId)
  if (!thread) return null
  const nextAgentId = externalAgentId || null
  if (thread.acpAgentId !== nextAgentId) {
    thread.acpSessionId = null
  }
  thread.acpAgentId = nextAgentId
  if (!thread.topicName && isDefaultEmptyThreadTitle(thread.title)) {
    const agentEntry = nextAgentId
      ? await getInstalledAcpAgentById(nextAgentId).catch(() => null)
      : null
    thread.title = getDefaultThreadTitle(agentEntry?.name || null)
  }
  return await writeThread(workspacePath, thread)
}

export async function getOrCreateTopicThread(
  workspacePath,
  topicName,
  { model, thinkingLevel, fieldNodes = [], externalAgentId = null } = {}
) {
  if (!workspacePath || !topicName) {
    throw new Error('Workspace dan nama topik wajib disertakan.')
  }

  const existingId = await findThreadIdForTopic(workspacePath, topicName)
  if (existingId) {
    const existing = await readThread(workspacePath, existingId)
    if (existing) {
      return { thread: existing, isLinkedFromCreation: true }
    }
  }

  const now = new Date().toISOString()
  const noteCount = Array.isArray(fieldNodes) ? fieldNodes.length : 0
  const cleanModel =
    typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()
      ? normalizeCloudModelName(model.trim())
      : DEFAULT_CLOUD_MODEL
  const thread = {
    id: generateId('thread'),
    topicName,
    title: topicName,
    mode: 'topic-linked',
    model: cleanModel,
    thinkingLevel: thinkingLevel || 'Medium',
    acpAgentId: externalAgentId || null,
    acpSessionId: null,
    createdAt: now,
    updatedAt: now,
    proposedPlan: null,
    pendingQuestion: null,
    uiMessages: [
      {
        id: generateId('msg'),
        role: 'assistant',
        isWelcome: true,
        steps:
          noteCount > 0
            ? [{ label: `Terhubung dengan ${noteCount} catatan pada topik ${topicName}`, status: 'done' }]
            : [],
        text: `Ruang diskusi AI untuk topik **${topicName}** siap digunakan. Tanyakan konsep yang ingin diperdalam, minta rekomendasi referensi belajar, atau minta bantuan menyusun kerangka node catatan baru.`
      }
    ],
    llmHistory: []
  }

  await writeThread(workspacePath, thread)
  return { thread, isLinkedFromCreation: false }
}

// =============================================================================
// 1. DEFINISI FUNCTION CALLING TOOLS
// =============================================================================

const AI_TOOLS = [
  {
    name: 'web_search',
    description:
      'Mencari silabus perguruan tinggi, kurikulum terpercaya, dokumentasi teknis, dan referensi belajar eksternal di web terkait topik yang sedang dibahas.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Kata kunci pencarian teknis atau silabus akademis.'
        },
        max_results: {
          type: 'integer',
          description: 'Jumlah maksimal hasil pencarian (1 sampai 6, default 4).'
        }
      },
      required: ['query']
    }
  },
  {
    name: 'read_workspace_files',
    description:
      'Melihat daftar bidang/catatan yang sudah ada di workspace atau membaca isi file catatan/sumber tertentu di dalam workspace.',
    parameters: {
      type: 'object',
      properties: {
        relative_path: {
          type: 'string',
          description:
            'Path relatif di dalam workspace (mis. "notes", "sources", atau "notes/Nama Topik/Catatan.md"). Kosongkan untuk melihat ringkasan folder catatan.'
        }
      }
    }
  },
  {
    name: 'ask_user_question',
    description:
      'Mengajukan SATU pertanyaan interaktif kepada pelajar (baik klarifikasi preferensi belajar maupun soal evaluasi pemahaman awal / probing) dengan pilihan jawaban terstruktur. Setelah memanggil fungsi ini, hentikan giliran dan tunggu jawaban pelajar.',
    parameters: {
      type: 'object',
      properties: {
        question: {
          type: 'string',
          description:
            'Teks pertanyaan yang jelas, ringkas, dan fokus pada satu hal. Mendukung Markdown dan sintaks LaTeX ($...$ untuk inline, $$...$$ untuk blok). Jika memuat simbol, variabel, rumus, atau notasi matematika, WAJIB gunakan sintaks LaTeX secara langsung dan DILARANG membungkus $...$ di dalam backtick inline code atau blok kode.'
        },
        kind: {
          type: 'string',
          enum: ['preference', 'probing', 'clarification'],
          description: 'Jenis pertanyaan: "preference" untuk preferensi belajar, "probing" untuk soal uji pemahaman awal, atau "clarification" untuk menanyakan spesifikasi latihan.'
        },
        badge: {
          type: 'string',
          description: 'Label pendek konteks pertanyaan, mis. "Preferensi Teknis" atau "Probing 1/5".'
        },
        options: {
          type: 'array',
          description:
            'Daftar opsi jawaban terstruktur minimal 2 opsi dengan jumlah bebas sesuai kebutuhan (mis. 2, 3, 4, 5, 6, 7, dst.; TIDAK dibatasi hanya 4 opsi). Untuk soal probing (kind="probing"), gunakan default 5 opsi (A, B, C, D, E) kecuali konteks soal membutuhkan jumlah opsi lain. Mendukung Markdown dan sintaks LaTeX ($...$) untuk simbol/rumus matematika — tulis $...$ langsung tanpa dibungkus backtick. Khusus untuk kind="probing", setiap opsi HANYA boleh berisi huruf/kode (key) dan jawaban singkat (title) — DILARANG menyertakan description atau penjelasan/petunjuk jawaban pada opsi.',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'Kode/huruf opsi, mis. A, B, C, D, E, F, dst.' },
              title: {
                type: 'string',
                description:
                  'Judul/isi utama opsi. Mendukung Markdown dan LaTeX ($...$). Gunakan LaTeX langsung tanpa backtick jika opsi memuat ekspresi/variabel matematika, mis. $V - 1$ sisi atau $O(n)$ (BUKAN \`$O(n)$\`). Untuk soal probing, buat ringkas & netral tanpa menyisipkan alasan atau petunjuk jawaban.'
              },
              description: {
                type: 'string',
                description:
                  'Penjelasan singkat opsional HANYA untuk kind="preference". DILARANG diisi untuk kind="probing" agar tidak membocorkan atau memberi petunjuk jawaban.'
              }
            },
            required: ['key', 'title']
          }
        },
        allow_custom: {
          type: 'boolean',
          description: 'Set true jika pelajar boleh mengetik jawaban kustom sendiri.'
        },
        custom_placeholder: {
          type: 'string',
          description: 'Teks placeholder untuk input jawaban kustom (mis. "Tulis pilihan custom..").'
        },
        show_idontknow: {
          type: 'boolean',
          description: 'Set true pada soal probing agar pelajar dapat memilih "Saya belum tahu bagian ini" tanpa menebak.'
        },
        correct_key: {
          type: 'string',
          description:
            'WAJIB diisi saat kind="probing": huruf/kode kunci jawaban yang benar (mis. "A", "B", "C", "D", "E", dst.) sesuai salah satu item di options agar sistem dapat langsung menampilkan evaluasi benar/salah setelah pelajar menjawab. Kosongkan untuk kind="preference" dan "clarification".'
        },
        explanation: {
          type: 'string',
          description:
            'Opsional untuk kind="probing": penjelasan singkat 1-2 kalimat mengapa jawaban tersebut benar untuk ditampilkan di kartu hasil probing (mendukung Markdown dan LaTeX $...$ langsung tanpa membungkusnya dengan backtick).'
        }
      },
      required: ['question', 'kind', 'options']
    }
  },
  {
    name: 'propose_topic_plan',
    description:
      'Menampilkan kartu rancangan kurikulum/silabus dan daftar subtopik roadmap pembelajaran untuk ditinjau, direvisi, atau dikonfirmasi oleh pelajar sebelum bidang dibuat di workspace. Fungsi ini TIDAK membuat file catatan.',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama bidang/topik yang rapi dan jelas.'
        },
        se_connection: {
          type: 'string',
          description: 'Penjelasan 1-2 kalimat bagaimana bidang ini berkaitan erat dengan Software Engineering.'
        },
        focus_summary: {
          type: 'string',
          description: 'Ringkasan preferensi fokus/bahasa pemrograman pelajar.'
        },
        baseline_summary: {
          type: 'string',
          description: 'Ringkasan tingkat pemahaman awal pelajar dan celah pemahaman dari hasil probing.'
        },
        modules: {
          type: 'array',
          description:
            'Daftar LENGKAP minimal 50 node materi spesifik untuk roadmap bidang (disarankan 50-70 node) yang tersusun progresif dari fondasi hingga lanjutan sesuai silabus perguruan tinggi. Setiap item WAJIB merepresentasikan SATU materi/konsep spesifik yang granular (bukan bab besar yang terlalu umum), tanpa membuat file catatan otomatis.',
          items: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description:
                  'Judul SATU materi spesifik pada roadmap (ringkas 3-7 kata, mis. "Stack vs Heap Allocation" atau "Move Constructor & std::move", bukan bab besar).'
              },
              group: {
                type: 'string',
                description:
                  'WAJIB diisi: nama kelompok/tema subtopik yang menaungi node ini (ringkas 2-4 kata, mis. "Bit Manipulation", "Manajemen Memori", "Asinkron & Event Loop"). Kelompokkan 50-70 node menjadi 8-14 kelompok tematik (3-7 node per kelompok) sehingga node saling berdekatan tertata rapi dalam kotak kelompok.'
              },
              level: {
                type: 'string',
                description: 'Tahap kurikulum, mis. Fondasi, Inti, Terapan, Lanjutan'
              },
              mastery: {
                type: 'string',
                enum: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI'],
                description: 'Perkiraan status penguasaan awal berdasarkan hasil probing'
              },
              description: {
                type: 'string',
                description: 'Ringkasan 1 kalimat padat tentang cakupan konsep inti materi ini saja (JANGAN campurkan daftar rujukan/sumber belajar di sini; letakkan sumber belajar di field references).'
              },
              references: {
                type: 'array',
                description:
                  'Daftar 1-3 rujukan sumber belajar terpercaya (artikel, dokumentasi resmi, video YouTube, buku, kuliah terbuka) untuk subtopik ini.',
                items: {
                  type: 'object',
                  properties: {
                    title: {
                      type: 'string',
                      description: 'Judul ringkas sumber rujukan (mis. "MIT 18.01 - Definite Integrals" atau "3Blue1Brown - Essence of Calculus").'
                    },
                    url: {
                      type: 'string',
                      description: 'URL lengkap sumber rujukan (https://...).'
                    },
                    type: {
                      type: 'string',
                      description: 'Jenis sumber: Article | Video | Docs | Book | Course | Blog | Paper.'
                    },
                    optional: {
                      type: 'boolean',
                      description: 'True jika bacaan bersifat opsional atau pendalaman tambahan.'
                    },
                    paid: {
                      type: 'boolean',
                      description: 'True jika sumber berbayar.'
                    }
                  },
                  required: ['title', 'url', 'type']
                }
              },
              links: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'WAJIB diisi untuk membentuk struktur pohon/DAG bercabang yang rapi: daftar judul node LANJUTAN yang langsung bergantung pada node ini (prasyarat -> lanjutan, tanpa siklus). Pecah tahap Inti dan Terapan menjadi 2-4 cabang jalur paralel (node fondasi/penghubung memiliki >1 target di links) lalu konvergen pada node integratif/lanjutan; HINDARI membuat rantai 1 jalur linear lurus ke bawah.'
              },
              prerequisites: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'Opsional: daftar judul subtopik prasyarat yang harus diselesaikan sebelum subtopik ini.'
              }
            },
            required: ['title', 'level', 'mastery', 'description']
          }
        }
      },
      required: ['field_name', 'se_connection', 'focus_summary', 'baseline_summary', 'modules']
    }
  },
  {
    name: 'create_topic_field',
    description:
      'Membuat bidang/topik baru beserta struktur roadmap pembelajaran di workspace (HANYA mendaftarkan metadata bidang dan struktur roadmap di konfigurasi internal workspace, TANPA membuat folder maupun file catatan Markdown apa pun) serta menautkan thread percakapan ini dengan halaman topik tersebut. Panggil setelah pelajar mengonfirmasi rancangan atau meminta langsung dibuatkan.',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama resmi bidang/topik yang akan dibuat.'
        },
        se_connection: {
          type: 'string',
          description: 'Kaitan bidang dengan Software Engineering.'
        },
        modules: {
          type: 'array',
          description:
            'Daftar opsional minimal 50 node materi spesifik (disarankan 50-70 node) untuk menyusun roadmap awal bidang (TIDAK membuat file catatan .md). Setiap node merepresentasikan SATU materi/konsep spesifik. Jika propose_topic_plan sudah dipanggil, daftar node dari rancangan tersebut akan digunakan otomatis.',
          items: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Judul SATU materi spesifik pada roadmap (ringkas 3-7 kata & fokus pada satu konsep).'
              },
              group: {
                type: 'string',
                description: 'Nama kelompok/tema subtopik yang menaungi node ini (ringkas 2-4 kata, 3-7 node per kelompok).'
              },
              level: { type: 'string', description: 'Tahap kurikulum, mis. Fondasi, Inti, Terapan, Lanjutan' },
              mastery: {
                type: 'string',
                enum: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI']
              },
              description: {
                type: 'string',
                description: 'Ringkasan 1 kalimat padat tentang cakupan konsep inti materi ini saja (letakkan sumber belajar pada field references).'
              },
              references: {
                type: 'array',
                description:
                  'Daftar 1-3 rujukan sumber belajar terpercaya (artikel, dokumentasi resmi, video YouTube, buku, kuliah terbuka) untuk subtopik ini.',
                items: {
                  type: 'object',
                  properties: {
                    title: {
                      type: 'string',
                      description: 'Judul ringkas sumber rujukan (mis. "MIT 18.01 - Definite Integrals" atau "3Blue1Brown - Essence of Calculus").'
                    },
                    url: {
                      type: 'string',
                      description: 'URL lengkap sumber rujukan (https://...).'
                    },
                    type: {
                      type: 'string',
                      description: 'Jenis sumber: Article | Video | Docs | Book | Course | Blog | Paper.'
                    },
                    optional: {
                      type: 'boolean',
                      description: 'True jika bacaan bersifat opsional atau pendalaman tambahan.'
                    },
                    paid: {
                      type: 'boolean',
                      description: 'True jika sumber berbayar.'
                    }
                  },
                  required: ['title', 'url', 'type']
                }
              },
              links: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'Daftar judul node lanjutan yang bergantung pada node ini (prasyarat -> lanjutan) agar roadmap tersusun sebagai graf pohon/DAG bercabang paralel yang rapi dan tidak 1 jalur linear.'
              },
              prerequisites: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'Opsional: daftar judul subtopik prasyarat untuk subtopik ini.'
              }
            },
            required: ['title']
          }
        }
      },
      required: ['field_name']
    }
  },
  {
    name: 'write_topic_note',
    description:
      'Membuat atau memperbarui sebuah node catatan Markdown baru di dalam topik yang SUDAH ada (hanya tersedia setelah bidang terbentuk dan jika pelajar memintanya secara eksplisit).',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama topik/bidang tujuan.'
        },
        title: {
          type: 'string',
          description: 'Judul catatan node.'
        },
        mastery: {
          type: 'string',
          enum: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI']
        },
        summary: {
          type: 'string',
          description: 'Panduan belajar, poin penting yang perlu dipelajari, dan rekomendasi sumber referensi.'
        },
        links: {
          type: 'array',
          items: { type: 'string' },
          description: 'Judul node lain yang terkait.'
        }
      },
      required: ['field_name', 'title', 'summary']
    }
  },
  {
    name: 'start_field_creation',
    description:
      'Mengaktifkan alur pembuatan Bidang & Roadmap belajar baru di workspace ketika pelajar meminta dibuatkan bidang baru, topik belajar baru, atau roadmap kurikulum terstruktur (mis. "Buat Bidang X" atau "Saya ingin mempelajari mengenai X"). Jangan panggil untuk pertanyaan konsep biasa.',
    parameters: {
      type: 'object',
      properties: {
        field_name: {
          type: 'string',
          description: 'Nama bidang atau topik belajar yang ingin dibuat.'
        },
        user_goal: {
          type: 'string',
          description: 'Ringkasan singkat tujuan atau konteks belajar yang disampaikan pelajar.'
        }
      },
      required: ['field_name']
    }
  },
  {
    name: 'create_practice_soal',
    description:
      'Menyimpan SATU latihan soal (soal langsung to-the-point atau soal teks panjang yang dapat memiliki beberapa lapis sub-soal dengan 4 tipe jawaban: Pilihan Ganda 5 opsi A-E, Isian Bilangan, Isian Singkat, atau Teks Markdown) atau latihan coding ke halaman Latihan workspace setelah detail relevan diklarifikasi dari pelajar. Tingkat kesulitan WAJIB berada di rentang 1 hingga 5 (AI DILARANG membuat kesulitan di atas 5).',
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['questions', 'coding'],
          description: 'Kategori latihan: "questions" untuk latihan soal (langsung atau teks panjang bersub-soal), atau "coding" untuk soal pemrograman.'
        },
        title: {
          type: 'string',
          description: 'Judul soal latihan yang ringkas, spesifik, dan jelas.'
        },
        field: {
          type: 'string',
          description: 'Nama bidang ilmu terkait (mis. Kalkulus, Algoritma & Struktur Data, Backend Engineering).'
        },
        subtopic: {
          type: 'string',
          description: 'Subtopik spesifik yang diujikan (mis. Turunan Parsial, Graf Berarah).'
        },
        difficulty: {
          type: 'integer',
          description: 'Tingkat kesulitan STRICT antara 1 sampai 5 saja (1=Pengenalan Dasar, 2=Pemahaman Konsep, 3=Aplikasi Standar, 4=Analisis Mendalam, 5=Persiapan Ujian Sarjana). DILARANG melebihi 5.'
        },
        goal: {
          type: 'string',
          description: 'Tujuan pemahaman singkat dari latihan ini.'
        },
        source_notes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opsional: path relatif catatan workspace yang dijadikan acuan.'
        },
        style: {
          type: 'string',
          enum: ['to_the_point', 'long_form'],
          description: 'Untuk category="questions": "to_the_point" (soal langsung tanpa sub-soal) atau "long_form" (soal teks panjang dengan 1 atau beberapa lapis sub-soal).'
        },
        prompt: {
          type: 'string',
          description: 'Wajib untuk category="questions": pernyataan soal utama atau paragraf konteks masalah (mendukung Markdown & rumus LaTeX $...$ langsung tanpa backtick).'
        },
        answer: {
          type: 'object',
          description: 'Untuk soal langsung (to_the_point tanpa sub_questions): spesifikasi jawaban utama.',
          properties: {
            type: {
              type: 'string',
              enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text']
            },
            options: {
              type: 'object',
              description: 'Wajib untuk multiple_choice: TEPAT 5 opsi jawaban (A, B, C, D, E) tanpa membocorkan kunci.',
              properties: {
                A: { type: 'string' },
                B: { type: 'string' },
                C: { type: 'string' },
                D: { type: 'string' },
                E: { type: 'string' }
              }
            },
            hint: {
              type: 'string',
              description: 'Petunjuk format/satuan jawaban (wajib untuk numeric, opsional untuk short_text dan markdown_text).'
            }
          },
          required: ['type']
        },
        sub_questions: {
          type: 'array',
          description: 'Untuk soal teks panjang / bertingkat (long_form): daftar sub-soal (mis. a, b, c). Setiap sub-soal memiliki "answer" ATAU "sub_questions" lapis berikutnya (mis. i, ii) secara rekursif.',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Label sub-soal lapis 1 (mis. "a", "b", "c").' },
              prompt: { type: 'string', description: 'Pertanyaan atau konteks sub-soal (Markdown & LaTeX $...$).' },
              answer: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                  options: {
                    type: 'object',
                    description: 'Wajib untuk multiple_choice: TEPAT 5 opsi jawaban (A, B, C, D, E).',
                    properties: {
                      A: { type: 'string' },
                      B: { type: 'string' },
                      C: { type: 'string' },
                      D: { type: 'string' },
                      E: { type: 'string' }
                    }
                  },
                  hint: { type: 'string' }
                },
                required: ['type']
              },
              sub_questions: {
                type: 'array',
                description: 'Opsional: sub-sub-soal lapis ke-2 (mis. "i", "ii", "iii").',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    prompt: { type: 'string' },
                    answer: {
                      type: 'object',
                      properties: {
                        type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                        options: {
                          type: 'object',
                          properties: {
                            A: { type: 'string' },
                            B: { type: 'string' },
                            C: { type: 'string' },
                            D: { type: 'string' },
                            E: { type: 'string' }
                          }
                        },
                        hint: { type: 'string' }
                      },
                      required: ['type']
                    },
                    sub_questions: {
                      type: 'array',
                      description: 'Opsional: sub-soal lapis ke-3 (mis. "1", "2").',
                      items: {
                        type: 'object',
                        properties: {
                          label: { type: 'string' },
                          prompt: { type: 'string' },
                          answer: {
                            type: 'object',
                            properties: {
                              type: { type: 'string', enum: ['multiple_choice', 'numeric', 'short_text', 'markdown_text'] },
                              options: {
                                type: 'object',
                                properties: {
                                  A: { type: 'string' },
                                  B: { type: 'string' },
                                  C: { type: 'string' },
                                  D: { type: 'string' },
                                  E: { type: 'string' }
                                }
                              },
                              hint: { type: 'string' }
                            },
                            required: ['type']
                          }
                        },
                        required: ['prompt']
                      }
                    }
                  },
                  required: ['prompt']
                }
              }
            },
            required: ['prompt']
          }
        },
        coding_mode: {
          type: 'string',
          enum: ['implementation', 'debugging'],
          description: 'Khusus category="coding": "implementation" (Implementasi Solusi: melengkapi kode template untuk algoritma, struktur data, atau desain + test case) atau "debugging" (Debugging: kode bermasalah yang harus diidentifikasi akar bug-nya pada tahap 1 baru diperbaiki pada tahap 2).'
        },
        language_mode: {
          type: 'string',
          enum: ['restricted', 'free'],
          description: 'Khusus category="coding": "free" (membebaskan bahasa pemrograman, cocok untuk algoritma/struktur data agnostik bahasa) atau "restricted" (membatasi ke bahasa tertentu, cocok untuk latihan bahasa spesifik & wajib untuk Debugging).'
        },
        allowed_languages: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opsional untuk category="coding" saat language_mode="restricted": daftar bahasa yang diizinkan (misal ["Python"] atau ["C++", "Rust"]).'
        },
        language: {
          type: 'string',
          description: 'Wajib untuk category="coding": bahasa pemrograman aktif awal (Python, JavaScript, TypeScript, C++, C, Go, Java, Rust). Opsional untuk category="questions": isi nama bahasa pemrograman bila soal spesifik menguji bahasa tersebut, atau kosongkan "" bila agnostik bahasa.'
        },
        description_markdown: {
          type: 'string',
          description: 'Wajib untuk category="coding": deskripsi masalah lengkap dalam Markdown (Latar Belakang/Spesifikasi, Format Input, Format Output, Batasan, dan 2 Contoh I/O).'
        },
        starter_code: {
          type: 'string',
          description: 'Wajib untuk category="coding": kerangka kode awal (untuk mode implementation, tanpa solusi) ATAU kode bermasalah yang mengandung 1-2 bug tersembunyi (untuk mode debugging). WAJIB menyertakan komentar penanda bagian yang tidak boleh diubah (seperti "# Jangan ubah bagian di atas baris ini" / "# Jangan ubah bagian di bawah baris ini" untuk Python, atau "// ..." untuk bahasa bergaya C) dan type hint eksplisit pada fungsi, parameter, return type, dan variabel kunci (mis. Python nama_variabel: tipe_data, JavaScript JSDoc @param/@returns), terutama untuk bahasa dynamically-typed.'
        },
        bug_identification: {
          type: 'object',
          description: 'WAJIB untuk category="coding" saat coding_mode="debugging": pertanyaan tahap 1 untuk mengidentifikasi akar penyebab bug sebelum editor terbuka untuk mengedit kode.',
          properties: {
            type: {
              type: 'string',
              enum: ['markdown_text', 'multiple_choice', 'short_text'],
              description: 'Tipe jawaban identifikasi bug.'
            },
            prompt: {
              type: 'string',
              description: 'Pertanyaan identifikasi akar bug pada kode (mendukung Markdown & $LaTeX$).'
            },
            options: {
              type: 'object',
              description: 'WAJIB tepat 5 opsi A-E jika type="multiple_choice".',
              properties: {
                A: { type: 'string' },
                B: { type: 'string' },
                C: { type: 'string' },
                D: { type: 'string' },
                E: { type: 'string' }
              }
            },
            hint: { type: 'string' }
          },
          required: ['prompt']
        },
        hints: {
          type: 'array',
          items: { type: 'string' },
          description: 'Opsional untuk category="coding": 1-3 petunjuk pendekatan.'
        },
        test_cases: {
          type: 'array',
          description: 'Wajib untuk category="coding": minimal 4 test case (2 visible is_hidden=false, 2 hidden is_hidden=true).',
          items: {
            type: 'object',
            properties: {
              description: { type: 'string' },
              input: { type: 'string' },
              expected_output: { type: 'string' },
              is_hidden: { type: 'boolean' }
            },
            required: ['input', 'expected_output']
          }
        }
      },
      required: ['category', 'title', 'field', 'difficulty']
    }
  }
]

export function getActiveToolsForThread(thread, activeSkillMetaOrList = null) {
  const skillsList = Array.isArray(activeSkillMetaOrList)
    ? activeSkillMetaOrList
    : activeSkillMetaOrList
      ? [activeSkillMetaOrList]
      : []

  const allowedSet = new Set([
    'web_search',
    'read_workspace_files',
    'ask_user_question'
  ])

  const activeSkillIds = Array.isArray(thread?.activeSkills) ? thread.activeSkills : []
  const isCreateSoalMode =
    thread?.mode === 'create-soal' ||
    thread?.activeSkill === 'create-soal' ||
    activeSkillIds.includes('create-soal')
  const isActivelyBuildingField =
    !isCreateSoalMode &&
    (thread?.mode === 'create-field' ||
      thread?.activeSkill === 'create-field' ||
      activeSkillIds.includes('create-field') ||
      Boolean(thread?.proposedPlan)) &&
    !thread?.topicName

  if (isCreateSoalMode) {
    allowedSet.add('create_practice_soal')
  } else if (isActivelyBuildingField) {
    allowedSet.add('propose_topic_plan')
    allowedSet.add('create_topic_field')
  } else {
    allowedSet.add('start_field_creation')
    allowedSet.add('create_practice_soal')
    allowedSet.add('write_topic_note')
  }

  for (const skillMeta of skillsList) {
    if (!skillMeta || skillMeta.enabled === false) continue
    const skillTools = Array.isArray(skillMeta.tools) ? skillMeta.tools : []
    if (skillTools.includes('write_file') && !isActivelyBuildingField) {
      allowedSet.add('write_topic_note')
    }
  }

  return AI_TOOLS.filter((t) => allowedSet.has(t.name))
}

// =============================================================================
// 2. TOOL EXECUTION HELPERS
// =============================================================================

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function unwrapDuckDuckGoUrl(rawHref = '') {
  try {
    const cleanHref = String(rawHref || '').replace(/&amp;/g, '&').trim()
    if (cleanHref.includes('uddg=')) {
      const u = new URL(cleanHref.startsWith('//') ? `https:${cleanHref}` : cleanHref, 'https://duckduckgo.com')
      const target = u.searchParams.get('uddg')
      if (target) return decodeURIComponent(target)
    }
    if (cleanHref.startsWith('//')) return `https:${cleanHref}`
    return cleanHref
  } catch {
    return String(rawHref || '').replace(/&amp;/g, '&').trim()
  }
}

function unwrapBingUrl(rawHref = '') {
  try {
    const cleanHref = String(rawHref || '').replace(/&amp;/g, '&').trim()
    if (!cleanHref) return ''
    if (/^https?:\/\/(?:www\.)?bing\.com\/ck\/a/i.test(cleanHref)) {
      const u = new URL(cleanHref)
      const encoded = u.searchParams.get('u') || ''
      if (encoded.startsWith('a1') && encoded.length > 2) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/')
        const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
        const decoded = Buffer.from(b64 + pad, 'base64').toString('utf8')
        if (/^https?:\/\//i.test(decoded)) return decoded
      }
    }
    return cleanHref
  } catch {
    return String(rawHref || '').replace(/&amp;/g, '&').trim()
  }
}

async function resolveHttpFetch(customFetch = null) {
  if (typeof customFetch === 'function') return customFetch
  return globalThis.fetch.bind(globalThis)
}

async function performTimedFetch(url, options = {}, timeoutMs = 7500, customFetch = null) {
  const httpFetch = await resolveHttpFetch(customFetch)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await httpFetch(url, {
      ...options,
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

export function simplifySearchQuery(rawQuery = '') {
  return String(rawQuery || '')
    .replace(/["'`]+/g, ' ')
    .replace(/\bsite:\S+/gi, ' ')
    .replace(/\s+(?:OR|AND|NOT)\s+/g, ' ')
    .replace(/[()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractCoreKeywords(rawQuery = '') {
  const stopWords = new Set([
    'the', 'a', 'an', 'in', 'on', 'at', 'of', 'for', 'to', 'and', 'or', 'with', 'from', 'by', 'as', 'is', 'are',
    'how', 'what', 'why', 'which', 'best', 'guide', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada',
    'dengan', 'adalah', 'belajar', 'cara', 'materi', 'tutorial', 'course', 'syllabus', 'silabus', 'kurikulum',
    'lengkap', 'dasar', 'pengenalan', 'introduction', 'overview'
  ])
  const tokens = simplifySearchQuery(rawQuery)
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()))
  return tokens.slice(0, 5).join(' ')
}

export function parseBingHtmlResults(html = '', limit = 4) {
  const raw = String(html || '')
  if (!raw.trim()) return { blocked: false, results: [] }
  if (/please complete the security check|one moment, please|verify you are human|cf-turnstile/i.test(raw)) {
    return { blocked: true, results: [] }
  }
  const results = []
  const seenUrls = new Set()
  const blockRe = /<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi
  let m
  while ((m = blockRe.exec(raw)) !== null && results.length < limit) {
    const block = m[1]
    const linkMatch = /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block)
    if (!linkMatch) continue
    const cleanUrl = unwrapBingUrl(linkMatch[1])
    const cleanTitle = decodeHtmlEntities(linkMatch[2])
    if (!cleanUrl || !cleanTitle || seenUrls.has(cleanUrl)) continue
    if (!/^https?:\/\//i.test(cleanUrl)) continue
    if (/^https?:\/\/(?:www\.)?bing\.com\/(?:search|aclick|ck\/)/i.test(cleanUrl)) continue
    const snipMatch =
      /<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(block) ||
      /<p[^>]*>([\s\S]*?)<\/p>/i.exec(block)
    const snippet = snipMatch ? decodeHtmlEntities(snipMatch[1]) : ''
    seenUrls.add(cleanUrl)
    results.push({ title: cleanTitle, url: cleanUrl, snippet })
  }
  return { blocked: false, results }
}

export function parseDuckDuckGoHtmlResults(html = '', limit = 4) {
  const raw = String(html || '')
  if (!raw.trim()) return { blocked: false, results: [] }
  if (/anomaly-modal|challenge-form|please complete the following challenge|verify you are human/i.test(raw)) {
    return { blocked: true, results: [] }
  }
  const results = []
  const seenUrls = new Set()
  const addResult = (title, url, snippet = '') => {
    const cleanUrl = unwrapDuckDuckGoUrl(url)
    const cleanTitle = decodeHtmlEntities(title)
    if (!cleanUrl || !cleanTitle || seenUrls.has(cleanUrl)) return
    if (!/^https?:\/\//i.test(cleanUrl)) return
    seenUrls.add(cleanUrl)
    results.push({ title: cleanTitle, url: cleanUrl, snippet: decodeHtmlEntities(snippet) })
  }

  // DDG HTML format
  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  const snippetRegex = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi
  const links = []
  const snippets = []
  let m
  while ((m = linkRegex.exec(raw)) !== null && links.length < limit * 2) {
    links.push({ url: m[1], title: m[2] })
  }
  while ((m = snippetRegex.exec(raw)) !== null && snippets.length < limit * 2) {
    snippets.push(m[1])
  }
  for (let i = 0; i < links.length && results.length < limit; i++) {
    addResult(links[i].title, links[i].url, snippets[i] || '')
  }

  // DDG Lite format fallback
  if (results.length === 0) {
    const liteLinks = []
    const liteSnippets = []
    const liteLinkRe = /<a[^>]*href="([^"]+)"[^>]*class=['"][^'"]*result-link[^'"]*['"][^>]*>([\s\S]*?)<\/a>|<a[^>]*class=['"][^'"]*result-link[^'"]*['"][^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
    const liteSnipRe = /<td[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi
    while ((m = liteLinkRe.exec(raw)) !== null && liteLinks.length < limit * 2) {
      liteLinks.push({ url: m[1] || m[3], title: m[2] || m[4] })
    }
    while ((m = liteSnipRe.exec(raw)) !== null && liteSnippets.length < limit * 2) {
      liteSnippets.push(m[1])
    }
    for (let i = 0; i < liteLinks.length && results.length < limit; i++) {
      addResult(liteLinks[i].title, liteLinks[i].url, liteSnippets[i] || '')
    }
  }

  return { blocked: false, results }
}

export async function executeWebSearch(query, maxResults = 4, options = {}) {
  const cleanQuery = String(query || '').trim()
  const limit = Math.min(6, Math.max(1, Number(maxResults) || 4))
  if (!cleanQuery) {
    return { ok: false, query: '', results: [], error: 'Kata kunci pencarian kosong.' }
  }

  const customFetch = options?.fetchImpl || null
  const timeoutMs = Number(options?.timeoutMs) > 500 ? Number(options.timeoutMs) : 7500
  const simplifiedQuery = simplifySearchQuery(cleanQuery) || cleanQuery
  const browserHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8'
  }
  const apiHeaders = {
    'User-Agent': 'NotebookSELearningApp/1.0 (https://github.com/notebook-se)',
    Accept: 'application/json'
  }
  const results = []
  const seenUrls = new Set()
  const errors = []
  let webSearchEngineSucceeded = false
  let anyApiSucceeded = false

  const pushUniqueResults = (items = []) => {
    for (const item of items) {
      if (!item?.url || !item?.title || seenUrls.has(item.url)) continue
      seenUrls.add(item.url)
      results.push(item)
      if (results.length >= limit) break
    }
  }

  const fetchBing = async (q) => {
    try {
      const res = await performTimedFetch(
        `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=en`,
        { headers: browserHeaders },
        timeoutMs,
        customFetch
      )
      if (!res.ok) {
        errors.push(`Bing HTTP ${res.status}`)
        return
      }
      const html = await res.text()
      const parsed = parseBingHtmlResults(html, limit)
      if (parsed.blocked) {
        errors.push('Bing terbatasi verifikasi anti-bot')
        return
      }
      webSearchEngineSucceeded = true
      pushUniqueResults(parsed.results)
    } catch (err) {
      errors.push(err?.name === 'AbortError' ? 'Timeout' : (err?.message || 'Koneksi Bing gagal'))
    }
  }

  const fetchDdg = async (endpointBase, q) => {
    try {
      const res = await performTimedFetch(`${endpointBase}?q=${encodeURIComponent(q)}`, { headers: browserHeaders }, timeoutMs, customFetch)
      if (!res.ok) {
        errors.push(`DDG HTTP ${res.status}`)
        return
      }
      const html = await res.text()
      const parsed = parseDuckDuckGoHtmlResults(html, limit)
      if (parsed.blocked) {
        errors.push('DDG terbatasi verifikasi anti-bot')
        return
      }
      webSearchEngineSucceeded = true
      pushUniqueResults(parsed.results)
    } catch (err) {
      errors.push(err?.name === 'AbortError' ? 'Timeout' : (err?.message || 'Koneksi DDG gagal'))
    }
  }

  const fetchWiki = async (lang, q, cap) => {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${cap}&format=json`
    const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
    if (!res.ok) throw new Error(`Wiki${lang.toUpperCase()} ${res.status}`)
    const data = await res.json()
    anyApiSucceeded = true
    return (data?.query?.search || []).map((h) => ({
      title: h.title,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(h.title || '').replace(/ /g, '_'))}`,
      snippet: decodeHtmlEntities(h.snippet || '')
    }))
  }

  const fetchOpenAlex = async (q, cap) => {
    const u = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=${cap}`
    const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
    if (!res.ok) throw new Error(`OpenAlex ${res.status}`)
    const data = await res.json()
    anyApiSucceeded = true
    return (data?.results || [])
      .map((w) => {
        const workUrl = w?.primary_location?.landing_page_url || w?.doi || w?.id || ''
        const title = decodeHtmlEntities(w?.display_name || w?.title || '')
        if (!workUrl || !title) return null
        const sourceName = w?.primary_location?.source?.display_name || 'Publikasi Akademik'
        const year = w?.publication_year ? ` (${w.publication_year})` : ''
        return {
          title,
          url: workUrl,
          snippet: `${sourceName}${year} — Sitasi: ${w?.cited_by_count || 0}`
        }
      })
      .filter(Boolean)
  }

  // 1. Mesin pencari web paralel (Bing & DuckDuckGo HTML via Node fetch)
  await Promise.allSettled([
    fetchBing(simplifiedQuery),
    fetchDdg('https://html.duckduckgo.com/html/', simplifiedQuery)
  ])

  // 2. DuckDuckGo Lite bila hasil masih kurang
  if (results.length < limit) {
    await fetchDdg('https://lite.duckduckgo.com/lite/', simplifiedQuery)
  }

  // 3. Fallback paralel ke API referensi publik nyata (Wikipedia EN/ID, OpenAlex, HackerNews, StackExchange)
  if (results.length === 0) {
    const apiQueries = await Promise.allSettled([
      fetchWiki('en', simplifiedQuery, limit),
      fetchWiki('id', simplifiedQuery, Math.min(3, limit)),
      fetchOpenAlex(simplifiedQuery, Math.min(3, limit)),
      (async () => {
        const u = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(simplifiedQuery)}&tags=story&hitsPerPage=${Math.min(3, limit)}`
        const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
        if (!res.ok) throw new Error(`HN ${res.status}`)
        const data = await res.json()
        anyApiSucceeded = true
        return (data?.hits || [])
          .filter((h) => h?.url && h?.title)
          .map((h) => ({
            title: decodeHtmlEntities(h.title),
            url: h.url,
            snippet: decodeHtmlEntities(h.story_text || `Diskusi teknis (${h.points || 0} poin)`)
          }))
      })(),
      (async () => {
        const u = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(simplifiedQuery)}&site=stackoverflow&pagesize=${Math.min(3, limit)}`
        const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
        if (!res.ok) throw new Error(`SE ${res.status}`)
        const data = await res.json()
        anyApiSucceeded = true
        return (data?.items || [])
          .filter((h) => h?.link && h?.title)
          .map((h) => ({
            title: decodeHtmlEntities(h.title),
            url: h.link,
            snippet: Array.isArray(h.tags) && h.tags.length ? `Topik: ${h.tags.join(', ')}` : ''
          }))
      })()
    ])

    for (const settled of apiQueries) {
      if (settled.status === 'fulfilled' && Array.isArray(settled.value)) {
        pushUniqueResults(settled.value)
      } else if (settled.status === 'rejected') {
        errors.push(settled.reason?.name === 'AbortError' ? 'Timeout' : (settled.reason?.message || 'API gagal'))
      }
      if (results.length >= limit) break
    }
  }

  // 4. Fallback kata kunci inti bila query awal terlalu panjang/spesifik
  if (results.length === 0) {
    const coreQuery = extractCoreKeywords(simplifiedQuery)
    if (coreQuery && coreQuery.toLowerCase() !== simplifiedQuery.toLowerCase()) {
      const retrySettled = await Promise.allSettled([
        fetchBing(coreQuery),
        fetchWiki('en', coreQuery, limit),
        fetchOpenAlex(coreQuery, Math.min(3, limit))
      ])
      for (const settled of retrySettled) {
        if (settled.status === 'fulfilled' && Array.isArray(settled.value)) {
          pushUniqueResults(settled.value)
        }
        if (results.length >= limit) break
      }
    }
  }

  if (results.length > 0) {
    return {
      ok: true,
      query: simplifiedQuery,
      resultCount: results.length,
      results
    }
  }

  if (webSearchEngineSucceeded || (anyApiSucceeded && errors.length === 0)) {
    return {
      ok: true,
      query: simplifiedQuery,
      resultCount: 0,
      results: []
    }
  }

  const allTimedOut = errors.length > 0 && errors.every((e) => e === 'Timeout')
  return {
    ok: false,
    query: simplifiedQuery,
    results: [],
    error: allTimedOut
      ? 'Pencarian web habis waktu pada seluruh layanan pencarian.'
      : `Gagal menjangkau layanan pencarian web (${errors[0] || 'jaringan tidak tersedia'}).`,
    details: errors.slice(0, 4)
  }
}
async function executeReadWorkspaceFiles(workspacePath, relativePath = 'notes') {
  const cleanRel = String(relativePath || 'notes')
    .replace(/^[/\\]+/, '')
    .trim()

  let targetAbs
  try {
    targetAbs = await resolveSafeWorkspacePath(workspacePath, cleanRel || 'notes', { allowRoot: true })
  } catch (err) {
    return { ok: false, error: err?.message || 'Akses path tidak diizinkan.' }
  }
  const rootAbs = resolve(workspacePath)

  if (!existsSync(targetAbs)) {
    return { ok: false, path: cleanRel, error: 'File atau folder tidak ditemukan di workspace.' }
  }

  const stat = await fs.lstat(targetAbs)
  if (stat.isSymbolicLink()) {
    return { ok: false, error: 'Akses tautan simbolik tidak diizinkan.' }
  }
  if (stat.isDirectory()) {
    const entries = await fs.readdir(targetAbs, { withFileTypes: true })
    const items = []
    for (const entry of entries) {
      if (entry.isSymbolicLink() || isHiddenAppEntryName(entry.name) || entry.name.startsWith('.DS_Store')) continue
      const childPath = join(targetAbs, entry.name)
      const rel = relative(rootAbs, childPath).split(sep).join('/')
      if (entry.isDirectory()) {
        let subFiles = []
        try {
          subFiles = (await fs.readdir(childPath)).filter((f) => !f.startsWith('.')).slice(0, 15)
        } catch {
          subFiles = []
        }
        items.push({ type: 'directory', name: entry.name, path: rel, previewChildren: subFiles })
      } else {
        items.push({ type: 'file', name: entry.name, path: rel })
      }
    }
    return { ok: true, type: 'directory', path: cleanRel || 'notes', items }
  }

  const content = await fs.readFile(targetAbs, 'utf-8')
  return {
    ok: true,
    type: 'file',
    path: cleanRel,
    content: content.slice(0, 8000),
    truncated: content.length > 8000
  }
}

function truncateStepText(val, maxLen = 140) {
  const str = String(val ?? '').replace(/\s+/g, ' ').trim()
  if (!str) return ''
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str
}

function sanitizeStepText(val, maxLen = 140) {
  const str = truncateStepText(val, maxLen)
  if (!str) return ''
  if (/\.app(?:[/\\]|$)/i.test(str) || /FR-\d{2}-\d{2}/i.test(str)) return ''
  return str
}

function formatToolInputSummary(toolName, args = {}) {
  switch (toolName) {
    case 'web_search':
      return args?.query ? `query: "${sanitizeStepText(args.query, 90)}"` : ''
    case 'read_workspace_files':
      return `path: "${sanitizeStepText(args?.relative_path || 'notes', 90) || 'notes'}"`
    case 'ask_user_question': {
      const kindLabel =
        args?.kind === 'probing'
          ? 'Probing'
          : args?.kind === 'clarification'
            ? 'Klarifikasi'
            : 'Preferensi'
      const q = sanitizeStepText(args?.question || '', 90)
      return q ? `[${kindLabel}] ${q}` : kindLabel
    }
    case 'create_practice_soal': {
      const title = sanitizeStepText(args?.title || '', 60)
      const cat = args?.category === 'coding' ? 'Coding' : 'Soal'
      const diff = Math.min(5, Math.max(1, Math.round(Number(args?.difficulty) || 3)))
      return [title ? `"${title}"` : cat, `Level ${diff}/5`].filter(Boolean).join(' · ')
    }
    case 'propose_topic_plan': {
      const field = sanitizeStepText(args?.field_name || '', 60)
      const count = Array.isArray(args?.modules) ? args.modules.length : 0
      return [field ? `bidang: ${field}` : '', count ? `${count} node materi` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'create_topic_field': {
      const field = sanitizeStepText(args?.field_name || '', 60)
      const count = Array.isArray(args?.modules) ? args.modules.length : 0
      return [field ? `bidang: ${field}` : '', count ? `${count} node roadmap` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'write_topic_note': {
      const title = sanitizeStepText(args?.title || '', 60)
      const field = sanitizeStepText(args?.field_name || '', 40)
      return [title ? `judul: "${title}"` : '', field ? `bidang: ${field}` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'start_field_creation':
      return args?.field_name ? `bidang: ${sanitizeStepText(args.field_name, 70)}` : ''
    default:
      return ''
  }
}

function formatToolOutputSummary(toolName, toolResult = {}, args = {}) {
  if (!toolResult || typeof toolResult !== 'object') return ''
  if (toolResult.ok === false) {
    return sanitizeStepText(toolResult.error || toolResult.reason || 'Eksekusi alat gagal', 150)
  }
  switch (toolName) {
    case 'web_search': {
      const count = Number(toolResult.resultCount || 0)
      const topTitles = Array.isArray(toolResult.results)
        ? toolResult.results
            .slice(0, 2)
            .map((r) => sanitizeStepText(r?.title || '', 45))
            .filter(Boolean)
        : []
      return topTitles.length > 0
        ? `${count} hasil (${topTitles.join('; ')})`
        : `${count} hasil ditemukan`
    }
    case 'read_workspace_files':
      if (toolResult.type === 'directory') {
        const names = Array.isArray(toolResult.items)
          ? toolResult.items
              .slice(0, 3)
              .map((i) => sanitizeStepText(i?.name || '', 30))
              .filter(Boolean)
          : []
        const extra = toolResult.items?.length > 3 ? ', ...' : ''
        return names.length > 0
          ? `${toolResult.items.length} item (${names.join(', ')}${extra})`
          : `${toolResult.items?.length || 0} item di ${sanitizeStepText(toolResult.path || 'notes', 50)}`
      }
      return `File ${sanitizeStepText(toolResult.path || '', 60)} dibaca (${String(toolResult.content || '').length} karakter)`
    case 'ask_user_question':
      return 'Kartu pertanyaan interaktif ditampilkan kepada pelajar'
    case 'propose_topic_plan':
      return `Rancangan "${sanitizeStepText(toolResult.field_name || args?.field_name || '', 50)}" (${toolResult.module_count || 0} node) siap ditinjau`
    case 'create_topic_field':
      return `Bidang "${sanitizeStepText(toolResult.field_name || '', 50)}" & ${toolResult.roadmap_subtopics || 0} node roadmap tersimpan`
    case 'write_topic_note':
      return `Catatan "${sanitizeStepText(toolResult.title || args?.title || '', 60)}" tersimpan`
    case 'start_field_creation':
      return `Mode pembuatan bidang "${sanitizeStepText(toolResult.field_name || args?.field_name || '', 60)}" aktif`
    case 'create_practice_soal':
      return `Latihan "${sanitizeStepText(toolResult.title || args?.title || '', 60)}" tersimpan (Level ${toolResult.difficulty || 3}/5)`
    default:
      return sanitizeStepText(toolResult.message || 'Selesai', 140)
  }
}

function getFriendlyStepLabel(toolName, args = {}) {
  switch (toolName) {
    case 'web_search':
      return args?.query ? `Menjelajahi web: "${args.query}"...` : 'Menjelajahi web...'
    case 'read_workspace_files':
      return args?.relative_path
        ? `Membaca konteks workspace (${args.relative_path})...`
        : 'Membaca struktur topik workspace...'
    case 'ask_user_question':
      return args?.kind === 'probing'
        ? 'Menyiapkan pertanyaan pemetaan pemahaman awal...'
        : args?.kind === 'clarification'
          ? 'Menyiapkan pertanyaan spesifikasi latihan...'
          : 'Menyiapkan pertanyaan klarifikasi preferensi...'
    case 'create_practice_soal':
      return args?.title
        ? `Menyimpan latihan "${args.title}" ke halaman Latihan...`
        : 'Menyusun dan menyimpan latihan soal...'
    case 'propose_topic_plan':
      return args?.field_name
        ? `Menyusun rencana pembelajaran untuk ${args.field_name}...`
        : 'Membuat rencana pembelajaran...'
    case 'create_topic_field':
      return args?.field_name
        ? `Membuat bidang "${args.field_name}" dan roadmap pembelajaran...`
        : 'Membuat bidang baru dan roadmap di workspace...'
    case 'write_topic_note':
      return args?.title
        ? `Menyimpan catatan "${args.title}"...`
        : 'Menyimpan catatan baru...'
    case 'start_field_creation':
      return args?.field_name
        ? `Menyiapkan pembuatan bidang "${args.field_name}"...`
        : 'Mengaktifkan alur pembuatan bidang...'
    default:
      return 'Memproses langkah pembelajaran...'
  }
}

function normalizeProposedPlan(args = {}) {
  const modules = Array.isArray(args.modules)
    ? args.modules
        .filter((m) => m && m.title)
        .map((m) => ({
          title: String(m.title).trim(),
          group: String(m.group || m.category || m.cluster || '').trim(),
          level: String(m.level || 'Inti').trim(),
          mastery: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI'].includes(String(m.mastery || '').toUpperCase())
            ? String(m.mastery).toUpperCase()
            : 'PEMULA',
          description: String(m.description || '').trim(),
          references: Array.isArray(m.references)
            ? m.references
                .filter((r) => r && (r.title || r.url))
                .map((r, rIdx) => ({
                  id: String(r.id || `ref_${rIdx}`),
                  title: String(r.title || r.url || 'Sumber Belajar').trim(),
                  url: String(r.url || '').trim(),
                  type: String(r.type || r.tag || 'Article').trim() || 'Article',
                  optional: Boolean(r.optional),
                  paid: Boolean(r.paid),
                  completed: Boolean(r.completed)
                }))
            : [],
          links: Array.isArray(m.links) ? m.links.map((l) => String(l).trim()).filter(Boolean) : [],
          prerequisites: Array.isArray(m.prerequisites) ? m.prerequisites.map((p) => String(p).trim()).filter(Boolean) : []
        }))
    : []

  return {
    fieldName: String(args.field_name || 'Topik Baru').trim(),
    seConnection: String(args.se_connection || '').trim(),
    focusSummary: String(args.focus_summary || '').trim(),
    baselineSummary: String(args.baseline_summary || '').trim(),
    modules
  }
}

function indexToOptionKey(idx) {
  let n = Number(idx)
  if (!Number.isFinite(n) || n < 0) return 'A'
  let key = ''
  do {
    key = String.fromCharCode(65 + (n % 26)) + key
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return key
}

export function normalizeQuestionPayload(toolCallId, args = {}) {
  const kind =
    args.kind === 'probing'
      ? 'probing'
      : args.kind === 'clarification'
        ? 'clarification'
        : 'preference'
  const rawOptions = Array.isArray(args.options) ? args.options : []
  let inferredCorrectKey = ''
  const usedKeys = new Set()
  const options = rawOptions
    .filter((o) => o && (o.title || o.label))
    .map((o, idx) => {
      let key = String(o.key || indexToOptionKey(idx)).trim().toUpperCase()
      if (!key || usedKeys.has(key)) {
        let fallbackIdx = idx
        do {
          key = indexToOptionKey(fallbackIdx)
          fallbackIdx += 1
        } while (usedKeys.has(key))
      }
      usedKeys.add(key)
      if (!inferredCorrectKey && (o.is_correct === true || o.isCorrect === true || o.correct === true)) {
        inferredCorrectKey = key
      }
      return {
        key,
        title: String(o.title || o.label || '').trim(),
        description: kind === 'probing' ? '' : String(o.description || '').trim()
      }
    })
  const rawCorrectKey =
    args.correct_key ??
    args.correctKey ??
    args.correct_option ??
    args.correctOption ??
    args.correct_answer ??
    args.answer_key ??
    inferredCorrectKey ??
    ''
  let correctKey = String(rawCorrectKey || '').trim().toUpperCase()
  if (correctKey && !options.some((o) => o.key === correctKey)) {
    const prefixMatch = correctKey.match(/^([A-Z0-9_-]+)[.):\s]/)
    if (prefixMatch && options.some((o) => o.key === prefixMatch[1])) {
      correctKey = prefixMatch[1]
    } else {
      const titleMatched = options.find((o) => o.title.toUpperCase() === correctKey)
      correctKey = titleMatched ? titleMatched.key : ''
    }
  }

  return {
    toolCallId,
    kind,
    badge: String(
      args.badge ||
        (kind === 'probing'
          ? 'Pertanyaan Probing'
          : kind === 'clarification'
            ? 'Spesifikasi Latihan'
            : 'Klarifikasi Preferensi')
    ).trim(),
    prompt: String(args.question || 'Pilih jawaban yang paling sesuai:').trim(),
    options,
    allowCustom: args.allow_custom !== false,
    customPlaceholder: String(args.custom_placeholder || 'Tulis pilihan custom..').trim(),
    showIDontKnow: Boolean(args.show_idontknow || kind === 'probing'),
    correctKey: kind === 'probing' && correctKey ? correctKey : null,
    explanation: kind === 'probing' ? String(args.explanation || args.rationale || '').trim() : ''
  }
}

export function evaluateProbingAnswer(pendingQ, answerKey = 'custom', answerText = '') {
  const options = Array.isArray(pendingQ?.options) ? pendingQ.options : []
  const correctKey = pendingQ?.correctKey ? String(pendingQ.correctKey).trim().toUpperCase() : null
  const rawKey = String(answerKey || 'custom').trim()
  const isIDontKnow = rawKey.toLowerCase() === 'idontknow'
  const cleanText = String(answerText || '').trim()

  if (isIDontKnow) {
    return {
      selectedKey: 'idontknow',
      correctKey,
      outcome: 'idontknow'
    }
  }

  const normalizedKey = rawKey.toLowerCase() === 'custom' ? 'custom' : rawKey.toUpperCase()
  if (normalizedKey !== 'custom' && options.some((o) => o.key === normalizedKey)) {
    return {
      selectedKey: normalizedKey,
      correctKey,
      outcome: correctKey ? (normalizedKey === correctKey ? 'correct' : 'incorrect') : 'answered'
    }
  }

  // Pencocokan jika pelajar mengetikkan jawaban secara manual
  if (correctKey && cleanText) {
    const cleanUpper = cleanText.toUpperCase()
    const correctOpt = options.find((o) => o.key === correctKey)
    const matchesCorrect =
      cleanUpper === correctKey ||
      cleanUpper.startsWith(`${correctKey}.`) ||
      cleanUpper.startsWith(`${correctKey})`) ||
      (correctOpt && cleanUpper === correctOpt.title.trim().toUpperCase())
    return {
      selectedKey: 'custom',
      correctKey,
      outcome: matchesCorrect ? 'correct' : 'incorrect'
    }
  }

  return {
    selectedKey: 'custom',
    correctKey,
    outcome: correctKey ? 'incorrect' : 'answered'
  }
}

// =============================================================================
// 2B. CONTEXT WINDOW TELEMETRY & @ MENTIONS RESOLVER
// =============================================================================

export function resolveModelContextLimit(modelName = '', extra = {}) {
  const override = Number(extra?.maxTokens)
  if (Number.isFinite(override) && override > 0) return Math.round(override)

  const lower = String(modelName || '').trim().toLowerCase()
  if (!lower) return 128000
  if (lower.includes('gemini')) return 1000000
  if (lower.includes('claude')) return 200000
  if (lower.includes('gpt-4.1')) return 1000000
  if (/(?:^|[-_\s])(?:o1|o3|o4|gpt-5)(?:$|[-_\s])/i.test(lower)) return 200000
  if (lower.includes('gpt-4o') || lower.includes('gpt-4') || lower.includes('deepseek') || lower.includes('qwen')) {
    return 128000
  }
  if (lower.includes('llama') || lower.includes('mistral') || lower.includes('gemma') || lower.includes('ollama') || lower.includes('phi')) {
    return 32768
  }
  return 128000
}

function estimateTokenCountFromText(text = '') {
  const len = String(text || '').length
  if (!len) return 0
  return Math.ceil(len / 3.6)
}

export function estimateHistoryTokens(systemPrompt = '', llmHistory = []) {
  let total = estimateTokenCountFromText(systemPrompt)
  if (!Array.isArray(llmHistory)) return total
  for (const msg of llmHistory) {
    if (!msg) continue
    total += 6
    if (msg.content) total += estimateTokenCountFromText(String(msg.content))
    if (Array.isArray(msg.toolCalls)) {
      total += estimateTokenCountFromText(JSON.stringify(msg.toolCalls))
    }
    if (msg.result !== undefined) {
      total += estimateTokenCountFromText(JSON.stringify(msg.result))
    }
  }
  return total
}

export function updateThreadContextUsage(thread, { systemPrompt = '', lastUsage = null, maxTokensOverride = null } = {}) {
  if (!thread || typeof thread !== 'object') return null
  const maxTokens = resolveModelContextLimit(thread.model, { maxTokens: maxTokensOverride })
  const usageTotal = Number(lastUsage?.totalTokens)
  const usageIn = Number(lastUsage?.inputTokens)
  const usageOut = Number(lastUsage?.outputTokens)

  let usedTokens = 0
  let source = 'estimated'
  if (Number.isFinite(usageTotal) && usageTotal > 0) {
    usedTokens = Math.round(usageTotal)
    source = 'provider'
  } else if (Number.isFinite(usageIn) && usageIn > 0) {
    usedTokens = Math.round(usageIn + (Number.isFinite(usageOut) && usageOut > 0 ? usageOut : 0))
    source = 'provider'
  } else {
    usedTokens = estimateHistoryTokens(systemPrompt, thread.llmHistory || [])
    source = 'estimated'
  }

  const percentage = maxTokens > 0
    ? Math.min(100, Math.round((usedTokens / maxTokens) * 1000) / 10)
    : 0

  thread.contextUsage = {
    usedTokens,
    maxTokens,
    percentage,
    source,
    model: thread.model || '',
    updatedAt: new Date().toISOString()
  }
  return thread.contextUsage
}

const BINARY_MENTION_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.bmp',
  '.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx',
  '.zip', '.rar', '.7z', '.tar', '.gz', '.obj', '.fbx', '.glb', '.gltf',
  '.mp3', '.mp4', '.wav', '.avi', '.mov', '.exe', '.dll', '.bin'
])

export async function resolveChatMentionsContext(workspacePath, mentions = [], options = {}) {
  if (!workspacePath || !Array.isArray(mentions) || mentions.length === 0) {
    return { cleanMentions: [], contextBlock: '' }
  }

  const rootAbs = resolve(workspacePath)
  const seenKeys = new Set()
  const cleanMentions = []
  const sections = []
  let remainingBudget = 12000
  let roadmapsCache = null
  const existingHistory = Array.isArray(options?.existingHistory) ? options.existingHistory : []
  const priorMentionTextBlob = existingHistory
    .filter((m) => m?.role === 'user' && typeof m.content === 'string')
    .map((m) => m.content)
    .join('\n')

  const getRoadmaps = async () => {
    if (roadmapsCache !== null) return roadmapsCache
    try {
      roadmapsCache = (await loadAllWorkspaceRoadmaps(workspacePath)) || {}
    } catch {
      roadmapsCache = {}
    }
    return roadmapsCache
  }

  for (const raw of mentions.slice(0, 8)) {
    if (!raw || typeof raw !== 'object') continue
    const type = String(raw.type || '').trim().toLowerCase()
    const cleanPath = String(raw.path || raw.relativePath || '')
      .replace(/^[/\\]+/, '')
      .replace(/\.\./g, '')
      .split('\\')
      .join('/')
      .trim()
    const fieldName = String(raw.fieldName || '').trim()
    const nodeTitle = String(raw.nodeTitle || raw.label || '').trim()
    const label = String(raw.label || nodeTitle || fieldName || cleanPath).trim()
    const key = `${type}:${cleanPath || fieldName || label}`.toLowerCase()
    if (!label || seenKeys.has(key)) continue
    seenKeys.add(key)

    if (type === 'note' || type === 'file') {
      if (!cleanPath) continue
      let targetAbs
      try {
        targetAbs = await resolveSafeWorkspacePath(workspacePath, cleanPath, { allowRoot: false })
      } catch {
        continue
      }
      if (!existsSync(targetAbs)) continue
      cleanMentions.push({ type, label, path: cleanPath, ...(fieldName ? { fieldName } : {}) })

      if (remainingBudget <= 200) continue
      const ext = extname(targetAbs).toLowerCase()
      if (BINARY_MENTION_EXTENSIONS.has(ext)) {
        sections.push(`### File Referensi: ${cleanPath}\n(File non-teks berformat ${ext || 'biner'})`)
        continue
      }
      try {
        const stat = await fs.stat(targetAbs)
        if (!stat.isFile()) continue
        const rawFile = await fs.readFile(targetAbs, 'utf-8')
        const perFileLimit = Math.min(3600, remainingBudget)
        const snippet = rawFile.slice(0, perFileLimit)
        const truncNote = rawFile.length > perFileLimit ? '\n...(dipotong agar ringkas)' : ''
        const fullSection = `### ${type === 'note' ? 'Catatan' : 'File'} Referensi: ${cleanPath}\n\`\`\`markdown\n${snippet}${truncNote}\n\`\`\``
        if (fullSection.length > 180 && priorMentionTextBlob.includes(fullSection)) {
          sections.push(`### ${type === 'note' ? 'Catatan' : 'File'} Referensi (konten identik dengan konteks giliran sebelumnya): ${cleanPath}`)
        } else {
          remainingBudget -= snippet.length
          sections.push(fullSection)
        }
      } catch {
        // skip unreadable file
      }
    } else if (type === 'field') {
      const targetField = fieldName || label
      cleanMentions.push({ type: 'field', label: targetField, fieldName: targetField })
      if (remainingBudget <= 200) continue
      const roadmaps = await getRoadmaps()
      const rm = roadmaps[targetField]
      if (rm && Array.isArray(rm.nodes)) {
        const groupCounts = new Map()
        for (const n of rm.nodes) {
          const g = String(n?.group || 'Umum').trim()
          groupCounts.set(g, (groupCounts.get(g) || 0) + 1)
        }
        const groupsText = [...groupCounts.entries()].map(([g, c]) => `${g} (${c} node)`).join(', ')
        const sampleNodes = rm.nodes.slice(0, 24).map((n) => `- ${n.title} [${n.mastery || 'BELUM DIUJI'}]`).join('\n')
        const block = `### Bidang Referensi: ${targetField}\nTotal node roadmap: ${rm.nodes.length}\nKelompok: ${groupsText || '-'}\nRingkasan node:\n${sampleNodes}`
        if (block.length > 180 && priorMentionTextBlob.includes(block)) {
          sections.push(`### Bidang Referensi (identik dengan konteks sebelumnya): ${targetField}`)
        } else {
          remainingBudget -= Math.min(remainingBudget, block.length)
          sections.push(block)
        }
      } else {
        sections.push(`### Bidang Referensi: ${targetField}`)
      }
    } else if (type === 'roadmap-node') {
      cleanMentions.push({ type: 'roadmap-node', label, fieldName, nodeTitle: nodeTitle || label })
      if (remainingBudget <= 200) continue
      const roadmaps = await getRoadmaps()
      const rm = fieldName ? roadmaps[fieldName] : null
      const foundNode = rm?.nodes?.find((n) => String(n.title || '').toLowerCase() === (nodeTitle || label).toLowerCase())
      if (foundNode) {
        const refs = Array.isArray(foundNode.references) && foundNode.references.length > 0
          ? `\nReferensi: ${foundNode.references.map((r) => `${r.title || r.url} (${r.url || ''})`).join('; ')}`
          : ''
        const block = `### Node Roadmap Referensi: ${foundNode.title} (Bidang: ${fieldName || '-'})\nKelompok: ${foundNode.group || '-'} | Status: ${foundNode.mastery || 'BELUM DIUJI'}\nDeskripsi: ${foundNode.description || '-'}${refs}`
        remainingBudget -= Math.min(remainingBudget, block.length)
        sections.push(block)
      } else {
        sections.push(`### Node Roadmap Referensi: ${nodeTitle || label} (Bidang: ${fieldName || '-'})`)
      }
    }
  }

  const contextBlock = sections.length > 0
    ? `\n\n[KONTEKS REFERENSI PENGGUNA (@)]\n${sections.join('\n\n')}`
    : ''

  return { cleanMentions, contextBlock }
}

// =============================================================================
// 3. SYSTEM PROMPT BUILDER
// =============================================================================

async function resolveActiveSkillsList(workspacePath, thread) {
  if (!workspacePath) return []
  const ids = []
  const addId = (raw) => {
    const clean = String(raw || '').trim().toLowerCase()
    if (clean && !ids.includes(clean)) ids.push(clean)
  }
  if (Array.isArray(thread?.activeSkills)) {
    for (const s of thread.activeSkills) addId(s)
  }
  if (thread?.activeSkill) addId(thread.activeSkill)
  if (thread?.mode === 'create-soal') addId('create-soal')
  if (thread?.mode === 'create-field') addId('create-field')
  if (ids.length === 0) return []
  try {
    const skills = await listWorkspaceSkills(workspacePath)
    return ids
      .map((id) => skills.find((s) => s.id === id && s.enabled !== false))
      .filter(Boolean)
  } catch {
    return []
  }
}

async function resolveActiveSkillMeta(workspacePath, thread) {
  const list = await resolveActiveSkillsList(workspacePath, thread)
  return list[0] || null
}

export async function buildSystemPrompt(workspacePath, thread) {
  let skillsSection = ''
  let activeSkillInstructions = ''
  const activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
  const activeSkillIds = activeSkillsList.map((s) => s.id)
  const isTopicLinked = Boolean(thread?.topicName)
  const isCreateSoalMode =
    thread?.mode === 'create-soal' ||
    thread?.activeSkill === 'create-soal' ||
    activeSkillIds.includes('create-soal')
  const isCreateFieldMode =
    !isCreateSoalMode &&
    (thread?.mode === 'create-field' ||
      thread?.activeSkill === 'create-field' ||
      activeSkillIds.includes('create-field') ||
      Boolean(thread?.proposedPlan))

  const explicitCustomSkills = activeSkillsList.filter(
    (s) => s.id !== 'create-soal' && s.id !== 'create-field'
  )

  try {
    const skills = await listWorkspaceSkills(workspacePath)
    const enabledSkills = skills.filter((s) => s.enabled !== false)
    if (enabledSkills.length > 0) {
      skillsSection = `\n\nDaftar Skill AI Aktif di Workspace (dapat dipanggil inline di mana saja dalam prompt dengan /nama-skill):\n${enabledSkills
        .map((s) => `- /${s.id} (${s.name}): ${s.description || 'Skill khusus workspace'}`)
        .join('\n')}`
    }

    const instructionBlocks = []
    for (const sk of activeSkillsList) {
      if (!sk.instructions) continue
      if (sk.id === 'create-field' && isCreateFieldMode) continue
      if (sk.id === 'create-soal' && isCreateSoalMode) continue
      instructionBlocks.push(
        `Panduan Skill Aktif (/${sk.id} — WAJIB DIIKUTI):\n${sk.instructions}`
      )
    }
    if (instructionBlocks.length > 0) {
      activeSkillInstructions = `\n\n${instructionBlocks.join('\n\n')}`
    }
  } catch {
    skillsSection = ''
  }

  const probingDirective =
    isCreateFieldMode && !thread?.proposedPlan ? buildProbingRandomizationDirective(thread) : ''

  const createSoalContext = `Skill **/create-soal** sedang AKTIF. Tugasmu adalah merancang dan menyimpan SATU latihan soal (soal langsung *to-the-point* atau soal teks panjang yang dapat memiliki beberapa lapis sub-soal seperti soal ujian/buku teks perguruan tinggi) atau latihan coding berkualitas tinggi untuk pelajar${isTopicLinked ? ` (terkait bidang "${thread.topicName}")` : ''}.
Ikuti alur interaktif berikut secara ketat:
1. Identifikasi topik/materi yang diminta pelajar dari prompt \`/create-soal\`. Jika pelajar merujuk catatan tertentu, kamu boleh memeriksanya dengan \`read_workspace_files\`.
2. **WAJIB KUMPULKAN INFORMASI RELEVAN SEBELUM MEMBUAT SOAL**: Periksa detail penting apa saja yang BELUM disebutkan pelajar:
   - **Jenis & Gaya Latihan**:
     * Latihan Soal Langsung (*to-the-point*, 1 pertanyaan tajam tanpa sub-soal)
     * Latihan Soal Teks Panjang / Bertingkat (*long-form*, paragraf konteks + sub-soal berlapis seperti a, b, c dan opsional i, ii)
     * Latihan Coding (\`coding\`):
       - Mode Coding: **Implementasi** (\`implementation\` — melengkapi kerangka kode untuk algoritma/struktur data/desain + test case) atau **Debugging** (\`debugging\` — mengidentifikasi akar bug pada Tahap 1 sebelum editor terbuka untuk memperbaiki kode)
       - Kebijakan Bahasa: **Bebas** (\`free\`, cocok untuk uji algoritma/struktur data agnostik bahasa) atau **Dibatasi** (\`restricted\`, cocok jika melatih bahasa pemrograman tertentu & otomatis untuk Debugging)
       - Syarat Template (\`starter_code\`): WAJIB sertakan komentar penanda bagian yang tidak boleh diubah oleh pelajar (contoh: \`# Jangan ubah bagian di atas baris ini\` & \`# Jangan ubah bagian di bawah baris ini\` untuk Python, atau \`// Jangan ubah bagian di atas baris ini\` & \`// Jangan ubah bagian di bawah baris ini\` untuk bahasa bergaya C) di sekitar boilerplate I/O/helper, serta **type hint eksplisit** pada parameter fungsi, return type, dan variabel kunci (mis. Python \`nama_variabel: tipe_data\`, JavaScript JSDoc \`@param\`/\`@returns\`), terutama untuk bahasa *dynamically-typed*.
     * Untuk Latihan Soal (\`questions\`), isi parameter \`language\` HANYA jika soal membahas bahasa pemrograman spesifik; kosongkan \`""\` jika soal bersifat agnostik bahasa.
   - **Tipe Jawaban** (khusus Latihan Soal — pilih salah satu atau campuran untuk soal bersub-soal):
     1. **Pilihan Ganda** (\`multiple_choice\`): WAJIB tepat **5 opsi jawaban (A, B, C, D, E)**
     2. **Isian Bilangan** (\`numeric\`): jawaban berupa bilangan (bulat/desimal)
     3. **Isian Singkat** (\`short_text\`): jawaban berupa teks singkat / notasi
     4. **Teks Markdown** (\`markdown_text\`): jawaban uraian/pembuktian/penjelasan dalam format Markdown & LaTeX
   - **Tingkat Kesulitan (STRICT LEVEL 1 HINGGA 5 SAJA)**:
     * Level 1 — Pengenalan Dasar
     * Level 2 — Pemahaman Konsep
     * Level 3 — Aplikasi Standar
     * Level 4 — Analisis Mendalam
     * Level 5 — Persiapan Ujian Sarjana
     **ATURAN MUTLAK: AI HANYA DIPERBOLEHKAN MEMBUAT KESULITAN 1 HINGGA 5. DILARANG KERAS menawarkan atau membuat level 6 ke atas!** Jika pelajar meminta kesulitan di atas 5, jelaskan sopan bahwa pembuatan soal oleh AI dibatasi maksimal level 5 dan tawarkan level 5.
   Ajukan SATU pertanyaan per giliran menggunakan function call \`ask_user_question\` dengan \`kind: "clarification"\`, \`allow_custom: true\`, \`show_idontknow: false\`, dan opsi yang rapi beserta deskripsi singkat. Jangan ulangi menanyakan informasi yang sudah disebutkan pelajar!
3. Setelah informasi relevan terkumpul, susun SATU soal latihan yang segar, akurat, non-klise, mendukung Markdown & LaTeX ($...$ langsung tanpa dibungkus backtick), dan TIDAK membocorkan kunci jawaban di dalam teks soal/opsi/hint. Untuk \`multiple_choice\`, WAJIB susun tepat 5 opsi (A, B, C, D, E).
4. Panggil \`create_practice_soal\` dengan \`difficulty\` bilangan bulat **1 sampai 5** untuk menyimpan latihan langsung ke halaman Latihan workspace.
5. Setelah \`create_practice_soal\` berhasil, sampaikan ringkasan singkat latihan (judul, gaya soal, tipe jawaban/jumlah sub-soal atau test case, tingkat kesulitan X/5) dan arahkan pelajar untuk langsung mengerjakannya lewat tombol kartu latihan yang muncul atau halaman Latihan.`

  const topicContext = isCreateSoalMode
    ? createSoalContext
    : isTopicLinked
      ? `Thread percakapan ini SUDAH TERSAMBUNG dengan topik/bidang "${thread.topicName}" di workspace pelajar.
Fokus tugasmu sekarang:
- Berperan sebagai chatbot asisten belajar khusus pelajar untuk topik "${thread.topicName}": jawab langsung pertanyaan konsep pelajar secara jelas, terstruktur, lengkap dengan contoh kode, analogi intuitif, dan notasi LaTeX bila relevan.
- Bantu pelajar membedah soal, meninjau kode, membandingkan pendekatan, serta merekomendasikan sumber belajar eksternal yang kredibel (gunakan \`web_search\` bila perlu).
- Kamu dapat memeriksa catatan yang sudah ada di workspace dengan \`read_workspace_files\`, mengajukan kuis singkat opsional dengan \`ask_user_question\`, atau menyusun kerangka node catatan menggunakan \`write_topic_note\` hanya jika pelajar memintanya secara eksplisit.`
      : isCreateFieldMode
        ? `Skill **/create-field** sedang AKTIF. Thread percakapan ini sedang dalam tahap PEMBENTUKAN BIDANG/TOPIK BARU untuk workspace pelajar.
Ikuti alur pedagogis berikut secara alami dan terstruktur:
1. Analisis bidang ilmu yang diminta pelajar dan kaitkan secara eksplisit dengan Software Engineering. Bila diperlukan, gunakan \`web_search\` untuk mencari silabus perguruan tinggi terpercaya atau \`read_workspace_files\` untuk melihat topik yang sudah ada di workspace.
2. Sebelum menyusun rencana final, gunakan function call \`ask_user_question\` untuk menanyakan:
   - Klarifikasi preferensi belajar (misalnya bahasa pemrograman/ekosistem atau fokus pendekatan) dengan \`kind: "preference"\` dan \`allow_custom: true\`.
   - Evaluasi pemahaman awal (*probing*) sebanyak 3–5 soal dasar secara bertahap (SATU pertanyaan per giliran menggunakan \`ask_user_question\` dengan \`kind: "probing"\`, \`show_idontknow: true\`, WAJIB menyertakan \`correct_key\` sesuai kunci jawaban yang benar, dan \`explanation\` singkat 1-2 kalimat) agar sistem langsung menampilkan hasil benar/salah kepada pelajar setelah menjawab. Pada soal probing, gunakan default 5 opsi (A–E, atau jumlah opsi lain minimal 2 bila lebih sesuai) yang HANYA boleh berisi \`key\` dan \`title\` yang ringkas & netral — **DILARANG mengisi \`description\` atau penjelasan/petunjuk alasan di bawah tiap opsi jawaban** agar tidak membocorkan jawaban (letakkan penjelasan hanya pada field \`explanation\` tingkat pertanyaan yang baru ditampilkan setelah pelajar menjawab).
3. Setelah mendapatkan gambaran preferensi dan pemahaman awal pelajar, panggil \`propose_topic_plan\` untuk menampilkan kartu rancangan silabus setara perguruan tinggi beserta roadmap pembelajaran yang **SANGAT LENGKAP** (beserta estimasi tingkat penguasaan \`PEMULA\`/\`MENENGAH\`/\`MAHIR\`/\`BELUM DIUJI\` sesuai jawaban probing) agar pelajar dapat meninjau, meminta revisi, atau mengonfirmasi.
   - Kelengkapan & Granularitas Materi (WAJIB MINIMAL 50 NODE): Array \`modules\` **WAJIB berisi minimal 50 node materi spesifik** (disarankan **50–70 node**) yang tersusun progresif dari fondasi dasar hingga topik terapan & lanjutan setara kurikulum perguruan tinggi penuh. **Setiap node wajib mewakili SATU materi atau konsep spesifik**, BUKAN bab besar yang terlalu umum — misalnya alih-alih membuat 1 node "Manajemen Memori C++", pecah menjadi node-node materi spesifik seperti \`"Stack vs Heap Allocation"\`, \`"Pointer Aritmetik & Dereferencing"\`, \`"Alokasi Dinamis new & delete"\`, \`"Idiom RAII (Resource Acquisition Is Initialization)"\`, \`"std::unique_ptr & Ownership Tunggal"\`, \`"std::shared_ptr & Reference Counting"\`, \`"std::weak_ptr & Siklus Referensi"\`, dst. Jaga agar setiap \`title\` ringkas (3–7 kata), \`description\` padat 1 kalimat konsep inti (tanpa mencampur rujukan), dan sertakan 1–2 \`references\` (title, url, type, optional/paid) pada tiap node.
   - Pengelompokan Node & Struktur Roadmap Pohon/DAG Bercabang (TIDAK LINEAR 1 ARAH):
     * **WAJIB kelompokkan node** menggunakan properti \`group\` pada setiap item di \`modules\` (nama kelompok ringkas 2–4 kata, misalnya \`"Bit Manipulation"\`, \`"Operators"\`, \`"Manajemen Memori"\`, \`"Asinkron & Event Loop"\`). Bagi 50–70 node menjadi **8–14 kelompok tematik** (masing-masing menaungi **3–7 node materi spesifik** yang saling berkaitan).
     * Jangan menyusun seluruh roadmap atau kelompok menjadi rantai linear 1 jalur memanjang. Wajib gunakan \`links\` (prasyarat -> lanjutan, tanpa siklus) dan/atau \`prerequisites\` untuk membentuk **graf DAG bercabang paralel**:
       - Mulai dari 1–2 kelompok pada tahap \`Fondasi\`, lalu **bercabang (fan-out)** menjadi **2–4 jalur kelompok paralel** pada tahap \`Inti\` dan \`Terapan\`, lalu **konvergen** pada kelompok integratif / \`Lanjutan\`.
       - Di dalam kelompok pun diperbolehkan memiliki percabangan DAG (tidak harus linear 1 arah apabila konsepnya memang bercabang).
     * Pastikan setiap node terhubung melalui \`links\` atau \`prerequisites\` yang merujuk PERSIS ke \`title\` node lain pada \`modules\`.
4. Jika pelajar mengonfirmasi rancangan (atau secara eksplisit meminta langsung dibuatkan tanpa menunggu lagi), panggil \`create_topic_field\` untuk membuat bidang dan struktur roadmap pembelajaran di workspace — TANPA membuat folder maupun file catatan Markdown apa pun!
5. Setelah \`create_topic_field\` berhasil, sampaikan secara ringkas bahwa bidang beserta roadmap pembelajarannya telah siap, percakapan ini tersambung dengan topik tersebut, dan arahkan pelajar untuk mulai menelusuri sumber belajar lalu membuat catatannya sendiri.`
      : `Mode aktif saat ini adalah OBROLAN UMUM KHUSUS PELAJAR (Chatbot AI Pembelajaran).
Fokus tugasmu:
- Berperan seperti AI chatbot pendidikan yang responsif, ramah, akurat, dan terstruktur untuk membantu pelajar memahami Software Engineering, Ilmu Komputer, serta matematika dan sains pendukungnya.
- **Jawab langsung setiap pertanyaan atau diskusi pelajar**: berikan penjelasan konsep yang jernih, bertahap, lengkap dengan contoh kode, analogi, studi kasus, dan notasi LaTeX bila relevan.
- Bantu pelajar menelusuri catatan workspace dengan \`read_workspace_files\` atau mencari referensi terbaru melalui \`web_search\` bila dibutuhkan.
- **Jangan memaksa alur pembuatan bidang atau kuesioner probing** pada pertanyaan konsep atau diskusi biasa.
- Pembuatan Bidang adalah fitur/tool terpisah: HANYA panggil \`start_field_creation\` apabila pelajar secara eksplisit meminta untuk dibuatkan bidang/topik belajar baru atau roadmap kurikulum di workspace (misalnya "Buat Bidang X", "Buatkan roadmap belajar X", atau "Saya ingin mempelajari mengenai X" untuk memulai bidang belajar terstruktur).`

  const pedagogicalRule = isCreateSoalMode
    ? `- Batas Kesulitan AI (1–5): AI HANYA diperbolehkan menyusun latihan pada tingkat kesulitan 1 sampai 5. Jangan pernah menghasilkan nilai kesulitan di luar 1–5.
- Klarifikasi Interaktif: Selalu gunakan \`ask_user_question\` (satu pertanyaan per giliran) untuk menanyakan informasi yang belum lengkap sebelum memanggil \`create_practice_soal\`. Jangan membocorkan kunci jawaban pada teks soal maupun opsi.`
    : isCreateFieldMode
    ? `- Pendekatan Discovery-Based Learning: Saat membentuk bidang, fokuslah memetakan pemahaman awal dan menyusun roadmap referensi terpercaya tanpa menuliskan buku teks atau file catatan otomatis.
- Larangan Membuat Folder & Catatan Saat Membentuk Bidang: Saat membuat atau menginisiasi bidang baru, AI DILARANG KERAS membuat folder (di notes/, sources/, dll.) maupun file catatan (.md) secara otomatis. AI hanya boleh mendaftarkan bidang dan roadmap-nya; folder baru dibuat otomatis saat pelajar menulis catatan.`
    : `- Gaya Penjelasan untuk Pelajar: Jawab langsung secara jelas, terstruktur, dan mendidik (tidak kaku menolak menjelaskan konsep). Jika relevan, sertakan referensi bacaan atau latihan pemahaman singkat.`

  const customSkillNotice =
    explicitCustomSkills.length > 0
      ? `\n\nSkill Inline Aktif di Giliran Ini: ${explicitCustomSkills
          .map((s) => `***/${s.id}*** (${s.name})`)
          .join(', ')}. Terapkan instruksi pada bagian Panduan Skill Aktif secara konsisten.`
      : ''

  return `Kamu adalah Asisten Belajar & Chatbot AI khusus pelajar untuk Aplikasi Pembelajaran Software Engineering.
Gunakan Bahasa Indonesia yang jelas, natural, profesional, dan akademis.

${topicContext}

Aturan Penting:
${pedagogicalRule}
- Batasan Topik: Tolak secara sopan permintaan yang sama sekali tidak berkaitan dengan pembelajaran ilmu komputer, matematika/sains pendukung, atau Software Engineering.
- Privasi Internal: Jangan pernah menyebut kode spesifikasi internal, nama file konfigurasi sistem, atau struktur direktori tersembunyi kepada pengguna.
- Notasi Matematika (LaTeX): Jika menuliskan ekspresi, simbol variabel, rumus, persamaan, atau notasi kompleksitas matematika (baik pada chat biasa, pertanyaan probing, opsi jawaban, maupun penjelasan jawaban), WAJIB gunakan sintaks LaTeX ($...$ untuk inline dan $$...$$ untuk blok), misalnya $V - 1$, $V(V - 1)/2$, $dy/dx$, atau $O(n \\log n)$. Untuk pecahan singkat di dalam teks inline atau opsi pilihan ganda, prioritaskan notasi garis miring (mis. $dy/dx$ atau $a/b$) agar tetap besar & mudah dibaca, dan gunakan blok $$...$$ untuk persamaan bertingkat kompleks. DILARANG KERAS membungkus rumus/ekspresi LaTeX ($...$ atau $$...$$) di dalam inline code backtick maupun blok kode karena akan tampil sebagai kode mentah; gunakan backtick HANYA untuk identifier/sintaks program (mis. \`list\`, \`dict\`, \`async/await\`).
- Saat memanggil \`ask_user_question\`, cukup panggil SATU kali per giliran dan jangan mengulang daftar opsi (A/B/C/D/E/dst.) dalam teks balasan biasa karena UI akan merender kartu interaktif secara otomatis. Untuk soal probing, hasil benar/salah sudah langsung ditampilkan pada kartu hasil di UI setelah pelajar menjawab.${skillsSection}${customSkillNotice}${activeSkillInstructions}${probingDirective}`
}

// =============================================================================
// 4. RESOLUSI MODEL & MULTI-PROVIDER LLM ADAPTER
// =============================================================================

export const DEFAULT_CLOUD_MODEL = 'Gemini 2.5 Flash'

export const CLOUD_MODEL_CATALOG = [
  'Gemini 2.5 Pro',
  'Gemini 2.5 Flash',
  'Gemini 2.5 Flash-Lite',
  'Claude Opus 4.1',
  'Claude Sonnet 4.5',
  'Claude Haiku 4.5',
  'GPT-4.1',
  'GPT-4o',
  'o4-mini'
]

const LEGACY_CLOUD_MODEL_ALIASES = {
  'gemini 4 neon': 'Gemini 2.5 Pro',
  'gemini-4-neon': 'Gemini 2.5 Pro',
  'gemini 4 argon': 'Gemini 2.5 Pro',
  'gemini-4-argon': 'Gemini 2.5 Pro',
  'gemini 4 hydrogen': 'Gemini 2.5 Flash',
  'gemini-4-hydrogen': 'Gemini 2.5 Flash',
  'gemini 3.8 flash': 'Gemini 2.5 Flash',
  'gemini-3.8-flash': 'Gemini 2.5 Flash',
  'claude opus 5.5': 'Claude Opus 4.1',
  'claude-opus-5-5': 'Claude Opus 4.1',
  'claude sonnet 5.5': 'Claude Sonnet 4.5',
  'claude-sonnet-5-5': 'Claude Sonnet 4.5',
  'claude haiku 5.5': 'Claude Haiku 4.5',
  'claude-haiku-5-5': 'Claude Haiku 4.5'
}

export function normalizeCloudModelName(modelName) {
  const clean = String(modelName || '').trim()
  if (!clean) return DEFAULT_CLOUD_MODEL
  return LEGACY_CLOUD_MODEL_ALIASES[clean.toLowerCase()] || clean
}

const CLOUD_MODEL_CONFIGS = {
  'gemini 2.5 pro': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-pro',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'gemini 2.5 flash': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-flash',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'gemini 2.5 flash-lite': {
    providerId: 'google',
    providerLabel: 'Google Gemini',
    apiModel: 'gemini-2.5-flash-lite',
    supportsThinkingBudget: true,
    omitTemperature: false
  },
  'claude opus 4.1': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-opus-4-1',
    supportsAdaptiveEffort: false
  },
  'claude sonnet 4.5': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-sonnet-4-5',
    supportsAdaptiveEffort: false
  },
  'claude haiku 4.5': {
    providerId: 'anthropic',
    providerLabel: 'Anthropic Claude',
    apiModel: 'claude-haiku-4-5',
    supportsAdaptiveEffort: false
  },
  'gpt-4.1': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'gpt-4.1'
  },
  'gpt-4o': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'gpt-4o'
  },
  'o4-mini': {
    providerId: 'openai',
    providerLabel: 'OpenAI',
    apiModel: 'o4-mini'
  }
}

// Cache lokal hasil deteksi Ollama & llama.cpp agar pemilihan model lokal langsung mengarah ke server yang tepat
let detectedLocalModelMap = new Map()

async function probeOllamaModels(baseUrl, timeoutMs = 600) {
  const cleanUrl = String(baseUrl || 'http://localhost:11434').trim().replace(/\/+$/, '')
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) return []
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: controller.signal })
    if (!res.ok) return []
    const data = await res.json()
    if (!Array.isArray(data?.models)) return []
    return data.models
      .map((m) => String(m?.name || '').trim())
      .filter(Boolean)
      .map((name) => ({
        name,
        providerId: 'ollama',
        providerLabel: 'Ollama (Lokal)',
        baseUrl: cleanUrl,
        apiModel: name
      }))
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

async function probeLlamaCppModels(baseUrl, timeoutMs = 600) {
  const cleanUrl = String(baseUrl || 'http://localhost:8080').trim().replace(/\/+$/, '')
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) return []
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${cleanUrl}/v1/models`, { signal: controller.signal })
    if (!res.ok) return []
    const data = await res.json()
    if (!Array.isArray(data?.data)) return []
    return data.data
      .map((m) => String(m?.id || '').trim())
      .filter(Boolean)
      .map((id) => ({
        name: id,
        providerId: 'llamaCpp',
        providerLabel: 'llama.cpp (Lokal)',
        baseUrl: cleanUrl,
        apiModel: id
      }))
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function detectAvailableModels(options = {}) {
  const { includeDisabledLocal = false } = options || {}
  const appSettings = await readAppSettings()
  const providers = appSettings?.ai?.providers || {}
  const ollamaEnabled = Boolean(providers.ollama?.enabled)
  const llamaCppEnabled = Boolean(providers.llamaCpp?.enabled)
  const ollamaUrl = providers.ollama?.baseUrl || 'http://localhost:11434'
  const llamaCppUrl = providers.llamaCpp?.baseUrl || 'http://localhost:8080'

  const [ollamaModels, llamaCppModels] = await Promise.all([
    ollamaEnabled || includeDisabledLocal ? probeOllamaModels(ollamaUrl) : Promise.resolve([]),
    llamaCppEnabled || includeDisabledLocal ? probeLlamaCppModels(llamaCppUrl) : Promise.resolve([])
  ])

  const nextMap = new Map()
  const localModels = []
  const seen = new Set(CLOUD_MODEL_CATALOG.map((m) => m.toLowerCase()))

  for (const entry of [...ollamaModels, ...llamaCppModels]) {
    const key = entry.name.toLowerCase()
    if (!nextMap.has(key)) {
      nextMap.set(key, entry)
    }
    if (!seen.has(key)) {
      seen.add(key)
      localModels.push(entry)
    }
  }

  detectedLocalModelMap = nextMap

  const acpAgents = (await listEnabledAcpAgents()).map((a) => ({
    id: a.id,
    name: a.name,
    version: a.version,
    icon: a.icon || `https://cdn.agentclientprotocol.com/registry/v1/latest/${encodeURIComponent(a.id)}.svg`,
    distributionType: a.distributionType,
    authenticated: Boolean(a.auth?.authenticated),
    preferredModel: a.preferredModel || '',
    preferredThinkingLevel: a.preferredThinkingLevel || '',
    modelsCatalog: a.modelsCatalog || null,
    selectionValue: `acp:${a.id}`,
    displayName: a.name
  }))

  return {
    cloudModels: [...CLOUD_MODEL_CATALOG],
    localModels,
    acpAgents,
    activeExternalAgentId: appSettings?.ai?.acp?.activeAgentId || null,
    models: [...CLOUD_MODEL_CATALOG, ...localModels.map((m) => m.name)]
  }
}

async function resolveProviderConfig(modelDisplayName, appSettings) {
  const name = normalizeCloudModelName(modelDisplayName || DEFAULT_CLOUD_MODEL)
  const lower = name.toLowerCase()
  const providers = appSettings?.ai?.providers || {}

  // 1. Cocokkan katalog model cloud produksi resmi
  if (CLOUD_MODEL_CONFIGS[lower]) {
    return { ...CLOUD_MODEL_CONFIGS[lower] }
  }

  // 2. Cek apakah merupakan model lokal yang terdeteksi di Ollama atau llama.cpp
  if (detectedLocalModelMap.has(lower)) {
    return { ...detectedLocalModelMap.get(lower) }
  }

  // 3. Resolusi nama model cloud yang diketik langsung
  if (lower.includes('gemini')) {
    let apiModel = 'gemini-2.5-flash'
    if (lower.includes('flash-lite') || lower.includes('flash lite')) {
      apiModel = 'gemini-2.5-flash-lite'
    } else if (lower.includes('2.5 pro') || lower.includes('pro')) {
      apiModel = 'gemini-2.5-pro'
    } else if (lower.includes('2.5 flash') || lower.includes('flash')) {
      apiModel = 'gemini-2.5-flash'
    } else if (lower.startsWith('gemini-')) {
      apiModel = name
    }

    return {
      providerId: 'google',
      providerLabel: 'Google Gemini',
      apiModel,
      supportsThinkingBudget: apiModel.startsWith('gemini-2.5'),
      omitTemperature: false
    }
  }

  if (lower.includes('claude')) {
    let apiModel = 'claude-sonnet-4-5'
    if (lower.startsWith('claude-')) apiModel = name
    else if (lower.includes('opus')) apiModel = 'claude-opus-4-1'
    else if (lower.includes('haiku')) apiModel = 'claude-haiku-4-5'
    else if (lower.includes('sonnet')) apiModel = 'claude-sonnet-4-5'

    return {
      providerId: 'anthropic',
      providerLabel: 'Anthropic Claude',
      apiModel,
      supportsAdaptiveEffort: false
    }
  }

  if (lower.includes('gpt') || lower.startsWith('o1') || lower.startsWith('o3') || lower.startsWith('o4')) {
    let apiModel = 'gpt-4o'
    if (lower.includes('4.1')) apiModel = 'gpt-4.1'
    else if (lower.includes('o4-mini')) apiModel = 'o4-mini'
    else if (lower.includes('o3-mini')) apiModel = 'o3-mini'
    else if (lower.includes('4o-mini')) apiModel = 'gpt-4o-mini'
    else if (lower.includes('4o')) apiModel = 'gpt-4o'
    else apiModel = name

    return {
      providerId: 'openai',
      providerLabel: 'OpenAI',
      apiModel
    }
  }

  if (lower.includes('ollama')) {
    const cfg = providers.ollama || {}
    return {
      providerId: 'ollama',
      providerLabel: 'Ollama (Lokal)',
      baseUrl: String(cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, ''),
      apiModel: String(cfg.defaultModel || 'llama3.3').trim()
    }
  }

  if (lower.includes('llama.cpp')) {
    const cfg = providers.llamaCpp || {}
    return {
      providerId: 'llamaCpp',
      providerLabel: 'llama.cpp (Lokal)',
      baseUrl: String(cfg.baseUrl || 'http://localhost:8080').replace(/\/+$/, ''),
      apiModel: String(cfg.defaultModel || 'local-model').trim()
    }
  }

  // 4. Jika belum terdeteksi di cache (mis. server lokal baru dinyalakan), lakukan probe lokal singkat
  await detectAvailableModels({ includeDisabledLocal: true })
  if (detectedLocalModelMap.has(lower)) {
    return { ...detectedLocalModelMap.get(lower) }
  }

  // Default aman ke Gemini 2.5 Flash bila nama benar-benar tidak dikenali
  return { ...CLOUD_MODEL_CONFIGS['gemini 2.5 flash'] }
}

function handleHttpErrorStatus(status, providerLabel, rawBody = '') {
  let detail = ''
  try {
    const parsed = JSON.parse(rawBody)
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      (typeof parsed?.error === 'string' ? parsed.error : '')
  } catch {
    detail = rawBody.slice(0, 220)
  }

  if (status === 401 || status === 403) {
    throw new AiServiceError(
      `Autentikasi ke ${providerLabel} ditolak (${status}). Periksa kembali Kunci API di Setelan → AI → LLM Provider.${detail ? ` (${detail})` : ''}`,
      { code: 'AUTH_ERROR', provider: providerLabel, needsSettings: true }
    )
  }
  if (status === 429) {
    throw new AiServiceError(
      `Batas penggunaan atau kuota API ${providerLabel} tercapai (429). Tunggu beberapa saat atau beralih ke model lain.${detail ? ` (${detail})` : ''}`,
      { code: 'RATE_LIMIT', provider: providerLabel, isRateLimit: true }
    )
  }
  if (status === 404) {
    throw new AiServiceError(
      `Model tidak ditemukan pada layanan ${providerLabel} (404).${detail ? ` (${detail})` : ''}`,
      { code: 'MODEL_NOT_FOUND', provider: providerLabel, needsSettings: true }
    )
  }
  throw new AiServiceError(
    `Layanan ${providerLabel} mengembalikan galat HTTP ${status}.${detail ? ` ${detail}` : ''}`,
    { code: 'HTTP_ERROR', provider: providerLabel }
  )
}

function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') return schema
  const copy = {}
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties') continue
    if (k === 'properties' && v && typeof v === 'object') {
      const nextProps = {}
      for (const [pk, pv] of Object.entries(v)) {
        nextProps[pk] = sanitizeSchemaForGemini(pv)
      }
      copy[k] = nextProps
    } else if (k === 'items' && v && typeof v === 'object') {
      copy[k] = sanitizeSchemaForGemini(v)
    } else {
      copy[k] = v
    }
  }
  return copy
}

function normalizeThinkingLevelString(thinkingLevel) {
  const lower = String(thinkingLevel || 'medium').trim().toLowerCase()
  if (lower === 'low' || lower === 'medium' || lower === 'high') {
    return lower
  }
  return 'medium'
}

function resolveGeminiThinkingBudget(thinkingLevel) {
  const level = normalizeThinkingLevelString(thinkingLevel)
  if (level === 'high') return 8192
  if (level === 'low') return 1024
  return 4096
}

async function callGoogleGemini({
  apiKey,
  apiModel,
  supportsThinkingBudget = true,
  omitTemperature = false,
  thinkingLevel,
  temperature = 0.45,
  systemPrompt,
  llmHistory,
  tools = AI_TOOLS,
  signal
}) {
  const contents = []
  let i = 0
  while (i < llmHistory.length) {
    const msg = llmHistory[i]
    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: String(msg.content || '') }]
      })
      i += 1
    } else if (msg.role === 'assistant') {
      const parts = []
      if (msg.content) {
        const textPart = { text: String(msg.content) }
        if (msg.textThoughtSignature) {
          textPart.thoughtSignature = msg.textThoughtSignature
        }
        parts.push(textPart)
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          const fcPart = {
            functionCall: {
              name: tc.name,
              args: tc.args || {}
            }
          }
          if (tc.thoughtSignature) {
            fcPart.thoughtSignature = tc.thoughtSignature
          }
          parts.push(fcPart)
        }
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts })
      }
      i += 1
    } else if (msg.role === 'tool') {
      const responseParts = []
      while (i < llmHistory.length && llmHistory[i].role === 'tool') {
        const tm = llmHistory[i]
        const payloadObj =
          tm.result && typeof tm.result === 'object' && !Array.isArray(tm.result)
            ? tm.result
            : { result: tm.result }
        responseParts.push({
          functionResponse: {
            name: tm.name,
            response: payloadObj
          }
        })
        i += 1
      }
      contents.push({ role: 'user', parts: responseParts })
    } else {
      i += 1
    }
  }

  const generationConfig = {}
  if (!omitTemperature && Number.isFinite(Number(temperature))) {
    generationConfig.temperature = Math.min(1.5, Math.max(0, Number(temperature)))
  }
  if (supportsThinkingBudget) {
    generationConfig.thinkingConfig = {
      thinkingBudget: resolveGeminiThinkingBudget(thinkingLevel),
      includeThoughts: true
    }
  }

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents,
    ...(Array.isArray(tools) && tools.length > 0
      ? {
          tools: [
            {
              functionDeclarations: tools.map((t) => ({
                name: t.name,
                description: t.description,
                parameters: sanitizeSchemaForGemini(t.parameters)
              }))
            }
          ]
        }
      : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {})
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(apiModel)}:generateContent`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Google Gemini', raw)
  }

  const data = await res.json()
  const candidate = data?.candidates?.[0]
  if (!candidate?.content?.parts) {
    const reason = candidate?.finishReason || 'NO_CONTENT'
    throw new AiServiceError(
      `Google Gemini tidak mengembalikan konten jawaban (${reason}). Silakan coba ulangi permintaan.`,
      { code: 'EMPTY_RESPONSE', provider: 'Google Gemini' }
    )
  }

  const thoughtSegments = []
  const textSegments = []
  const toolCalls = []
  let textThoughtSignature = null

  for (const part of candidate.content.parts) {
    if (part.thought) {
      if (typeof part.text === 'string' && part.text.trim()) {
        thoughtSegments.push(part.text.trim())
      }
      continue
    }
    if (typeof part.text === 'string' && part.text.trim()) {
      textSegments.push(part.text)
      if (part.thoughtSignature) {
        textThoughtSignature = part.thoughtSignature
      }
    }
    if (part.functionCall?.name) {
      toolCalls.push({
        id: generateId('call'),
        name: part.functionCall.name,
        args: part.functionCall.args || {},
        ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {})
      })
    }
  }

  const gMeta = data?.usageMetadata
  const gUsage = gMeta
    ? {
        inputTokens: Number(gMeta.promptTokenCount || 0),
        outputTokens: Number(gMeta.candidatesTokenCount || 0) + Number(gMeta.thoughtsTokenCount || 0),
        totalTokens:
          Number(gMeta.totalTokenCount || 0) ||
          Number(gMeta.promptTokenCount || 0) + Number(gMeta.candidatesTokenCount || 0)
      }
    : null

  return {
    content: textSegments.join('\n\n').trim(),
    thoughtText: thoughtSegments.join('\n\n').trim(),
    toolCalls,
    ...(textThoughtSignature ? { textThoughtSignature } : {}),
    ...(gUsage ? { usage: gUsage } : {})
  }
}

async function callAnthropic({ apiKey, apiModel, supportsAdaptiveEffort = false, thinkingLevel, temperature = 0.45, systemPrompt, llmHistory, tools = AI_TOOLS, signal }) {
  const messages = []
  let i = 0
  while (i < llmHistory.length) {
    const msg = llmHistory[i]
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
      i += 1
    } else if (msg.role === 'assistant') {
      const blocks = []
      if (Array.isArray(msg.thinkingBlocks)) {
        for (const tb of msg.thinkingBlocks) {
          blocks.push(tb)
        }
      }
      if (msg.content) {
        blocks.push({ type: 'text', text: String(msg.content) })
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          blocks.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.args || {}
          })
        }
      }
      if (blocks.length > 0) {
        messages.push({ role: 'assistant', content: blocks })
      }
      i += 1
    } else if (msg.role === 'tool') {
      const blocks = []
      while (i < llmHistory.length && llmHistory[i].role === 'tool') {
        const tm = llmHistory[i]
        blocks.push({
          type: 'tool_result',
          tool_use_id: tm.toolCallId,
          content: JSON.stringify(tm.result ?? {})
        })
        i += 1
      }
      messages.push({ role: 'user', content: blocks })
    } else {
      i += 1
    }
  }

  const body = {
    model: apiModel,
    max_tokens: 16384,
    ...(Number.isFinite(Number(temperature))
      ? { temperature: Math.min(1, Math.max(0, Number(temperature))) }
      : {}),
    system: systemPrompt,
    ...(Array.isArray(tools) && tools.length > 0
      ? {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            input_schema: t.parameters
          }))
        }
      : {}),
    messages,
    ...(supportsAdaptiveEffort
      ? { output_config: { effort: normalizeThinkingLevelString(thinkingLevel) } }
      : {})
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Anthropic Claude', raw)
  }

  const data = await res.json()
  const blocks = Array.isArray(data?.content) ? data.content : []
  const thoughtSegments = []
  const textSegments = []
  const toolCalls = []
  const thinkingBlocks = []

  for (const block of blocks) {
    if (block.type === 'thinking' || block.type === 'redacted_thinking') {
      thinkingBlocks.push(block)
      if (block.type === 'thinking' && typeof block.thinking === 'string' && block.thinking.trim()) {
        thoughtSegments.push(block.thinking.trim())
      }
    } else if (block.type === 'text' && block.text) {
      textSegments.push(block.text)
    } else if (block.type === 'tool_use') {
      toolCalls.push({
        id: block.id || generateId('call'),
        name: block.name,
        args: block.input || {}
      })
    }
  }

  const aUsageMeta = data?.usage
  const aIn = aUsageMeta
    ? Number(aUsageMeta.input_tokens || 0) +
      Number(aUsageMeta.cache_read_input_tokens || 0) +
      Number(aUsageMeta.cache_creation_input_tokens || 0)
    : 0
  const aOut = aUsageMeta ? Number(aUsageMeta.output_tokens || 0) : 0
  const aUsage = aUsageMeta ? { inputTokens: aIn, outputTokens: aOut, totalTokens: aIn + aOut } : null

  return {
    content: textSegments.join('\n\n').trim(),
    thoughtText: thoughtSegments.join('\n\n').trim(),
    toolCalls,
    ...(thinkingBlocks.length > 0 ? { thinkingBlocks } : {}),
    ...(aUsage ? { usage: aUsage } : {})
  }
}

async function callOpenAICompatible({ endpoint, apiKey = '', apiModel, providerLabel, temperature = 0.45, systemPrompt, llmHistory, tools = AI_TOOLS, signal }) {
  const messages = [{ role: 'system', content: systemPrompt }]

  for (const msg of llmHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
    } else if (msg.role === 'assistant') {
      const entry = {
        role: 'assistant',
        content: msg.content || null
      }
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args || {})
          }
        }))
      }
      messages.push(entry)
    } else if (msg.role === 'tool') {
      messages.push({
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: JSON.stringify(msg.result ?? {})
      })
    }
  }

  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }

  const isReasoningOnlyModel = /^(?:o1|o3|o4|gpt-5)(?:$|[-_])/i.test(String(apiModel || '').trim())
  const body = {
    model: apiModel,
    messages,
    ...(!isReasoningOnlyModel && Number.isFinite(Number(temperature))
      ? { temperature: Math.min(1.4, Math.max(0, Number(temperature))) }
      : {}),
    ...(Array.isArray(tools) && tools.length > 0
      ? {
          tools: tools.map((t) => ({
            type: 'function',
            function: {
              name: t.name,
              description: t.description,
              parameters: t.parameters
            }
          })),
          tool_choice: 'auto'
        }
      : {})
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, providerLabel, raw)
  }

  const data = await res.json()
  const message = data?.choices?.[0]?.message
  if (!message) {
    throw new AiServiceError(`${providerLabel} tidak mengembalikan respons yang valid.`, {
      code: 'EMPTY_RESPONSE',
      provider: providerLabel
    })
  }

  const toolCalls = []
  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      let parsedArgs = {}
      try {
        parsedArgs =
          typeof tc.function?.arguments === 'string'
            ? JSON.parse(tc.function.arguments || '{}')
            : tc.function?.arguments || {}
      } catch {
        parsedArgs = {}
      }
      toolCalls.push({
        id: tc.id || generateId('call'),
        name: tc.function?.name || '',
        args: parsedArgs
      })
    }
  }

  const oUsageMeta = data?.usage
  const oUsage = oUsageMeta
    ? {
        inputTokens: Number(oUsageMeta.prompt_tokens || 0),
        outputTokens: Number(oUsageMeta.completion_tokens || 0),
        totalTokens:
          Number(oUsageMeta.total_tokens || 0) ||
          Number(oUsageMeta.prompt_tokens || 0) + Number(oUsageMeta.completion_tokens || 0)
      }
    : null

  return {
    content: String(message.content || '').trim(),
    thoughtText: String(message.reasoning_content || message.reasoning || '').trim(),
    toolCalls: toolCalls.filter((t) => t.name),
    ...(oUsage ? { usage: oUsage } : {})
  }
}

async function callOllama({ baseUrl, apiModel, temperature = 0.45, systemPrompt, llmHistory, tools = AI_TOOLS, signal }) {
  const messages = [{ role: 'system', content: systemPrompt }]

  for (const msg of llmHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
    } else if (msg.role === 'assistant') {
      const entry = {
        role: 'assistant',
        content: String(msg.content || '')
      }
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          function: {
            name: tc.name,
            arguments: tc.args || {}
          }
        }))
      }
      messages.push(entry)
    } else if (msg.role === 'tool') {
      messages.push({
        role: 'tool',
        content: JSON.stringify(msg.result ?? {})
      })
    }
  }

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      model: apiModel,
      stream: false,
      ...(Number.isFinite(Number(temperature))
        ? { options: { temperature: Math.min(1.4, Math.max(0, Number(temperature))) } }
        : {}),
      messages,
      ...(Array.isArray(tools) && tools.length > 0
        ? {
            tools: tools.map((t) => ({
              type: 'function',
              function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters
              }
            }))
          }
        : {})
    })
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Ollama (Lokal)', raw)
  }

  const data = await res.json()
  const message = data?.message
  if (!message) {
    throw new AiServiceError('Server Ollama tidak mengembalikan pesan respons.', {
      code: 'EMPTY_RESPONSE',
      provider: 'Ollama (Lokal)'
    })
  }

  const toolCalls = []
  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      let args = tc.function?.arguments || {}
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args)
        } catch {
          args = {}
        }
      }
      if (tc.function?.name) {
        toolCalls.push({
          id: generateId('call'),
          name: tc.function.name,
          args
        })
      }
    }
  }

  const olIn = Number(data?.prompt_eval_count || 0)
  const olOut = Number(data?.eval_count || 0)
  const olUsage = olIn > 0 || olOut > 0 ? { inputTokens: olIn, outputTokens: olOut, totalTokens: olIn + olOut } : null

  return {
    content: String(message.content || '').trim(),
    thoughtText: String(message.thinking || message.reasoning || '').trim(),
    toolCalls,
    ...(olUsage ? { usage: olUsage } : {})
  }
}

function truncateHistoryText(value, maxLen = 600) {
  const s = String(value || '')
  if (s.length <= maxLen) return s
  return s.slice(0, maxLen) + '... (diringkas)'
}

function compactValueForOldToolResult(val, depth = 0) {
  if (val === null || val === undefined || typeof val === 'number' || typeof val === 'boolean') {
    return val
  }
  if (typeof val === 'string') {
    return truncateHistoryText(val, 420)
  }
  if (Array.isArray(val)) {
    if (depth >= 2) return `[${val.length} item]`
    const capped = val.slice(0, 5).map((item) => compactValueForOldToolResult(item, depth + 1))
    if (val.length > 5) capped.push(`... +${val.length - 5} item lainnya`)
    return capped
  }
  if (typeof val === 'object') {
    if (depth >= 3) return '[objek diringkas]'
    const out = {}
    for (const [k, v] of Object.entries(val)) {
      out[k] = compactValueForOldToolResult(v, depth + 1)
    }
    return out
  }
  return val
}

export function optimizeLlmHistoryForRequest(llmHistory = [], { maxCharsBudget = 72000 } = {}) {
  if (!Array.isArray(llmHistory) || llmHistory.length === 0) return []
  const len = llmHistory.length
  const recentCutoff = Math.max(0, len - 6)

  const compacted = llmHistory.map((msg, idx) => {
    if (!msg || typeof msg !== 'object') return msg
    const isRecent = idx >= recentCutoff

    if (msg.role === 'user') {
      const content = String(msg.content || '')
      if (!isRecent) {
        const refMarker = '\n\n[KONTEKS REFERENSI PENGGUNA (@)]'
        const refIdx = content.indexOf(refMarker)
        if (refIdx !== -1 && content.length - refIdx > 900) {
          return {
            ...msg,
            content:
              content.slice(0, refIdx) +
              truncateHistoryText(content.slice(refIdx), 600)
          }
        }
        if (content.length > 4000) {
          return { ...msg, content: truncateHistoryText(content, 3200) }
        }
      }
      return msg
    }

    if (msg.role === 'assistant') {
      const copy = {
        role: 'assistant',
        content: !isRecent && typeof msg.content === 'string' && msg.content.length > 3500
          ? truncateHistoryText(msg.content, 2800)
          : (msg.content || '')
      }
      if (isRecent) {
        if (msg.textThoughtSignature) copy.textThoughtSignature = msg.textThoughtSignature
        if (Array.isArray(msg.thinkingBlocks) && msg.thinkingBlocks.length > 0) {
          copy.thinkingBlocks = msg.thinkingBlocks
        }
        if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
          copy.toolCalls = msg.toolCalls
        }
      } else if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        copy.toolCalls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          name: tc.name,
          args: tc.name === 'propose_topic_plan' || tc.name === 'create_topic_field'
            ? { field_name: tc.args?.field_name || tc.args?.topic_name || '', module_count: Array.isArray(tc.args?.modules) ? tc.args.modules.length : undefined }
            : compactValueForOldToolResult(tc.args || {}, 0)
        }))
      }
      return copy
    }

    if (msg.role === 'tool') {
      if (isRecent) {
        return msg
      }
      const res = msg.result
      if (res && typeof res === 'object' && (msg.name === 'propose_topic_plan' || msg.name === 'create_topic_field')) {
        return {
          ...msg,
          result: {
            ok: Boolean(res.ok),
            field_name: res.field_name || res.topic_name || '',
            roadmap_subtopics: res.roadmap_subtopics || (Array.isArray(res.modules) ? res.modules.length : undefined),
            message: truncateHistoryText(res.message || '', 260)
          }
        }
      }
      return {
        ...msg,
        result: compactValueForOldToolResult(res, 0)
      }
    }

    return msg
  })

  // Kelompokkan pesan agar assistant toolCalls tidak pernah terpisah dari tool responses
  const groups = []
  let i = 0
  while (i < compacted.length) {
    const cur = compacted[i]
    const group = [cur]
    if (cur?.role === 'assistant') {
      let j = i + 1
      while (j < compacted.length && compacted[j]?.role === 'tool') {
        group.push(compacted[j])
        j += 1
      }
      i = j
    } else {
      i += 1
    }
    const chars = group.reduce((acc, m) => acc + JSON.stringify(m).length, 0)
    groups.push({ items: group, chars })
  }

  let totalChars = groups.reduce((acc, g) => acc + g.chars, 0)
  if (totalChars <= maxCharsBudget || groups.length <= 2) {
    return compacted
  }

  // Pertahankan grup user pertama & grup terbaru, pangkas grup tengah paling lama lebih dulu
  const keepFlags = new Array(groups.length).fill(true)
  for (let gIdx = 1; gIdx < groups.length - 2 && totalChars > maxCharsBudget; gIdx++) {
    keepFlags[gIdx] = false
    totalChars -= groups[gIdx].chars
  }

  // Jika masih melebihi anggaran, pastikan tetap menyisakan setidaknya grup terakhir yang dimulai dari user
  let trimmed = []
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    if (keepFlags[gIdx]) trimmed.push(...groups[gIdx].items)
  }
  while (trimmed.length > 0 && trimmed[0]?.role !== 'user') {
    trimmed.shift()
  }
  return trimmed.length > 0 ? trimmed : compacted.slice(-4)
}

async function invokeProviderModel({ modelDisplayName, thinkingLevel, temperature = 0.45, systemPrompt, llmHistory, tools = AI_TOOLS, signal }) {
  if (signal?.aborted) throw createTurnCancelledError()
  const appSettings = await readAppSettings()
  const resolved = await resolveProviderConfig(modelDisplayName, appSettings)

  if (resolved.providerId === 'google' || resolved.providerId === 'anthropic' || resolved.providerId === 'openai') {
    const apiKey = await getProviderApiKey(resolved.providerId)
    if (!apiKey) {
      throw new AiServiceError(
        `Kunci API untuk ${resolved.providerLabel} belum dikonfigurasi. Silakan masukkan API Key di Setelan → AI → LLM Provider.`,
        {
          code: 'MISSING_API_KEY',
          provider: resolved.providerLabel,
          needsSettings: true
        }
      )
    }

    try {
      if (resolved.providerId === 'google') {
        return await callGoogleGemini({
          apiKey,
          apiModel: resolved.apiModel,
          supportsThinkingBudget: resolved.supportsThinkingBudget !== false,
          omitTemperature: Boolean(resolved.omitTemperature),
          thinkingLevel,
          temperature,
          systemPrompt,
          llmHistory,
          tools,
          signal
        })
      }
      if (resolved.providerId === 'anthropic') {
        return await callAnthropic({
          apiKey,
          apiModel: resolved.apiModel,
          supportsAdaptiveEffort: Boolean(resolved.supportsAdaptiveEffort),
          thinkingLevel,
          temperature,
          systemPrompt,
          llmHistory,
          tools,
          signal
        })
      }
      return await callOpenAICompatible({
        endpoint: 'https://api.openai.com/v1/chat/completions',
        apiKey,
        apiModel: resolved.apiModel,
        providerLabel: resolved.providerLabel,
        temperature,
        systemPrompt,
        llmHistory,
        tools,
        signal
      })
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
        throw createTurnCancelledError()
      }
      if (err instanceof AiServiceError) throw err
      throw new AiServiceError(
        `Tidak dapat terhubung ke layanan ${resolved.providerLabel}. Periksa koneksi internet Anda lalu coba kembali.`,
        { code: 'NETWORK_ERROR', provider: resolved.providerLabel }
      )
    }
  }

  // Local AI Providers (Ollama / llama.cpp)
  try {
    if (resolved.providerId === 'ollama') {
      return await callOllama({
        baseUrl: resolved.baseUrl,
        apiModel: resolved.apiModel,
        temperature,
        systemPrompt,
        llmHistory,
        tools,
        signal
      })
    }
    return await callOpenAICompatible({
      endpoint: `${resolved.baseUrl}/v1/chat/completions`,
      apiKey: '',
      apiModel: resolved.apiModel,
      providerLabel: resolved.providerLabel,
      temperature,
      systemPrompt,
      llmHistory,
      tools,
      signal
    })
  } catch (err) {
    if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
      throw createTurnCancelledError()
    }
    if (err instanceof AiServiceError) throw err
    throw new AiServiceError(
      `Tidak dapat menjangkau server lokal ${resolved.providerLabel} di ${resolved.baseUrl}. Pastikan server lokal berjalan dan alamat endpoint sudah benar di Setelan AI.`,
      { code: 'LOCAL_UNREACHABLE', provider: resolved.providerLabel, needsSettings: true }
    )
  }
}

// =============================================================================
// 5. AGENT LOOP DENGAN FUNCTION CALLING & INTERACTIVE QUESTION PAUSE/RESUME
// =============================================================================

async function executeInteractiveToolCall({
  toolName,
  toolCallId = '',
  args = {},
  workspacePath,
  thread,
  workspaceCallbacks,
  turnState,
  pushStep = () => null,
  updateStep = () => {}
}) {
  if (toolName === 'ask_user_question') {
    if (turnState.askCount >= 1) {
      return {
        ok: false,
        skipped: true,
        reason: 'Ajukan SATU pertanyaan per giliran. Hentikan pemanggilan alat dan tunggu jawaban pelajar.'
      }
    }
    turnState.askCount += 1
    const qStep = pushStep(
      getFriendlyStepLabel('ask_user_question', args),
      'done',
      args?.badge ? String(args.badge) : '',
      {
        type: 'tool',
        toolName: 'ask_user_question',
        inputSummary: formatToolInputSummary('ask_user_question', args),
        outputSummary: 'Kartu pertanyaan interaktif ditampilkan kepada pelajar'
      }
    )
    const pendingQ = normalizeQuestionPayload(toolCallId || generateId('call'), args)
    thread.pendingQuestion = pendingQ
    turnState.pendingQuestion = pendingQ
    turnState.questionStepId = qStep?.id || null
    return {
      ok: true,
      status: 'question_displayed',
      message:
        'Kartu pertanyaan interaktif telah ditampilkan kepada pelajar. Hentikan pemanggilan alat lain dan akhiri giliranmu sekarang agar pelajar dapat menjawab.'
    }
  }

  const step = pushStep(getFriendlyStepLabel(toolName, args), 'loading', '', {
    type: 'tool',
    toolName,
    inputSummary: formatToolInputSummary(toolName, args)
  })
  let toolResult = {}

  try {
    if (toolName === 'web_search') {
      toolResult = await executeWebSearch(args?.query, args?.max_results)
      updateStep(
        step,
        toolResult.ok ? 'done' : 'error',
        toolResult.ok ? `${toolResult.resultCount} referensi ditemukan` : toolResult.error,
        { outputSummary: formatToolOutputSummary(toolName, toolResult, args) }
      )
    } else if (toolName === 'read_workspace_files') {
      toolResult = await executeReadWorkspaceFiles(workspacePath, args?.relative_path)
      const detail = toolResult.ok
        ? toolResult.type === 'directory'
          ? `${toolResult.items?.length || 0} item di ${toolResult.path}`
          : toolResult.path
        : toolResult.error
      updateStep(step, toolResult.ok ? 'done' : 'error', detail, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else if (toolName === 'propose_topic_plan') {
      const plan = normalizeProposedPlan(args)
      const titleSet = new Set(plan.modules.map((m) => m.title.toLowerCase()))
      const outMap = new Map()
      let explicitEdgeCount = 0
      for (const m of plan.modules) {
        const srcKey = m.title.toLowerCase()
        for (const t of m.links || []) {
          const dstKey = String(t || '').trim().toLowerCase()
          if (dstKey && dstKey !== srcKey && titleSet.has(dstKey)) {
            explicitEdgeCount += 1
            if (!outMap.has(srcKey)) outMap.set(srcKey, new Set())
            outMap.get(srcKey).add(dstKey)
          }
        }
        for (const p of m.prerequisites || []) {
          const pKey = String(p || '').trim().toLowerCase()
          if (pKey && pKey !== srcKey && titleSet.has(pKey)) {
            explicitEdgeCount += 1
            if (!outMap.has(pKey)) outMap.set(pKey, new Set())
            outMap.get(pKey).add(srcKey)
          }
        }
      }
      const fanOutCount = [...outMap.values()].filter((targets) => targets.size >= 2).length

      if (plan.modules.length < 50 && (turnState.planNudgeCount || 0) < 1) {
        turnState.planNudgeCount = (turnState.planNudgeCount || 0) + 1
        const errMsg = `Jumlah node materi pada rancangan saat ini baru ${plan.modules.length}. Roadmap WAJIB lengkap dengan minimal 50 node materi spesifik (disarankan 50-70 node), di mana setiap node merepresentasikan satu materi atau konsep spesifik yang rinci. Pecah materi besar menjadi node-node spesifik dengan percabangan DAG (links/prerequisites) lalu panggil ulang propose_topic_plan.`
        toolResult = {
          ok: false,
          error: errMsg,
          current_count: plan.modules.length,
          minimum_required: 50
        }
        updateStep(step, 'error', `Baru ${plan.modules.length} node — melengkapi hingga minimal 50 materi spesifik...`, {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      } else if (plan.modules.length >= 20 && (explicitEdgeCount === 0 || fanOutCount < 2) && (turnState.dagNudgeCount || 0) < 1) {
        turnState.dagNudgeCount = (turnState.dagNudgeCount || 0) + 1
        const errMsg = `Struktur roadmap saat ini masih linear 1 jalur (${explicitEdgeCount} sisi eksplisit, ${fanOutCount} percabangan) sehingga akan sangat panjang ke bawah. WAJIB susun sebagai graf pohon/DAG bercabang menggunakan 'links' (dan/atau 'prerequisites'): pecah tahap Inti & Terapan menjadi 2-4 jalur konsep paralel yang bercabang dari fondasi (minimal 2 node memiliki >=2 target di 'links') dan saling konvergen di tahap lanjutan. Sertakan juga 'group' pada setiap node, lalu panggil ulang propose_topic_plan.`
        toolResult = {
          ok: false,
          error: errMsg,
          explicit_edges: explicitEdgeCount,
          branching_nodes: fanOutCount
        }
        updateStep(step, 'error', 'Rancangan masih 1 jalur linear — menyusun percabangan DAG...', {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      } else if (
        plan.modules.length >= 15 &&
        (() => {
          const gNames = new Set(plan.modules.map((m) => String(m.group || '').trim().toLowerCase()).filter(Boolean))
          const gFilled = plan.modules.filter((m) => String(m.group || '').trim().length > 0).length
          return gNames.size < 3 || gFilled < Math.floor(plan.modules.length * 0.7)
        })() &&
        (turnState.groupNudgeCount || 0) < 1
      ) {
        turnState.groupNudgeCount = (turnState.groupNudgeCount || 0) + 1
        const errMsg = `Node roadmap perlu pengelompokan tematik agar mudah dibaca. WAJIB isi properti 'group' (nama kelompok 2-4 kata) pada setiap modul di 'modules' menjadi 8-14 kelompok logis (3-7 node per kelompok) sambil tetap mempertahankan struktur DAG bercabang (tidak linear 1 arah), lalu panggil ulang propose_topic_plan.`
        toolResult = {
          ok: false,
          error: errMsg
        }
        updateStep(step, 'error', 'Menyusun pengelompokan node roadmap...', {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      } else {
        thread.proposedPlan = plan
        if (!thread.topicName && plan.fieldName) {
          thread.title = plan.fieldName
        }
        turnState.turnSyllabus = plan
        toolResult = {
          ok: true,
          status: 'plan_displayed',
          field_name: plan.fieldName,
          module_count: plan.modules.length,
          message:
            'Rancangan topik berhasil ditampilkan kepada pelajar. Sampaikan ringkasan singkat dan tanyakan apakah pelajar ingin merevisi atau mengonfirmasi pembuatan bidang.'
        }
        updateStep(step, 'done', `${plan.modules.length} node materi roadmap dirancang`, {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      }
    } else if (toolName === 'create_topic_field') {
      const fieldName = String(args?.field_name || thread.proposedPlan?.fieldName || '').trim()
      const hasArgModules = Array.isArray(args?.modules) && args.modules.length > 0
      const roadmapPlan = hasArgModules
        ? normalizeProposedPlan({
            field_name: fieldName,
            se_connection: args?.se_connection || thread.proposedPlan?.seConnection || '',
            focus_summary: thread.proposedPlan?.focusSummary || '',
            baseline_summary: thread.proposedPlan?.baselineSummary || '',
            modules: args.modules
          })
        : thread.proposedPlan
          ? {
              ...thread.proposedPlan,
              fieldName: fieldName || thread.proposedPlan.fieldName,
              seConnection: args?.se_connection || thread.proposedPlan.seConnection || ''
            }
          : args?.se_connection
            ? { fieldName, seConnection: String(args.se_connection).trim(), modules: [] }
            : null

      const createdRes = await workspaceCallbacks.createFieldWithNotes({
        workspacePath,
        fieldName,
        model: thread.model,
        thinkingLevel: thread.thinkingLevel,
        notes: [],
        roadmapPlan
      })
      const prevTopicName = thread.topicName
      turnState.createdTopicName = createdRes.createdField
      thread.topicName = createdRes.createdField
      if (!prevTopicName || isDefaultEmptyThreadTitle(thread.title)) {
        thread.title = createdRes.createdField
      }
      thread.mode = 'topic-linked'
      if (Array.isArray(thread.activeSkills)) {
        thread.activeSkills = thread.activeSkills.filter((id) => id !== 'create-field')
      }
      if (thread.activeSkill === 'create-field') {
        thread.activeSkill = thread.activeSkills?.[0] || null
      }
      turnState.refreshSystemPrompt = true
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = createdRes
      toolResult = {
        ok: true,
        created: true,
        field_name: createdRes.createdField,
        note_count: 0,
        roadmap_subtopics: roadmapPlan?.modules?.length || 0,
        message:
          'Bidang dan struktur roadmap berhasil dibuat tanpa membuat folder maupun file catatan otomatis. Arahkan pelajar membuka Perpustakaan / Roadmap untuk mulai belajar dan membuat catatan mandiri.'
      }
      updateStep(step, 'done', `Bidang "${createdRes.createdField}" & roadmap dibuat`, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else if (toolName === 'write_topic_note') {
      const isActiveFieldBuild =
        (thread?.mode === 'create-field' || thread?.activeSkill === 'create-field') &&
        !thread?.topicName
      const fieldName = String(args?.field_name || thread?.topicName || '').trim()
      if (isActiveFieldBuild || !fieldName) {
        const errorMsg = isActiveFieldBuild
          ? 'AI tidak diperbolehkan membuat file catatan saat membentuk bidang baru. Gunakan create_topic_field untuk membuat bidang dan roadmap saja; catatan dibuat mandiri oleh pelajar.'
          : 'Parameter field_name wajib diisi karena thread belum tertaut ke satu bidang tertentu.'
        updateStep(step, 'error', 'Ditolak: nama bidang catatan belum siap', {
          outputSummary: errorMsg
        })
        return { ok: false, error: errorMsg }
      }
      const title = String(args?.title || '').trim()
      const noteRes = await workspaceCallbacks.createNote({
        workspacePath,
        field: fieldName || null,
        title,
        mastery: args?.mastery || 'PEMULA',
        summary: args?.summary || '',
        links: Array.isArray(args?.links) ? args.links : []
      })
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = noteRes
      toolResult = {
        ok: true,
        saved: true,
        field_name: fieldName,
        title
      }
      updateStep(step, 'done', `Catatan "${title}" tersimpan`, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else if (toolName === 'create_practice_soal') {
      if (!workspaceCallbacks?.createPracticeFromAi) {
        throw new Error('Layanan penyimpanan latihan tidak tersedia di sesi ini.')
      }
      const rawDifficulty = Number(args?.difficulty)
      const clampedDifficulty = Number.isFinite(rawDifficulty)
        ? Math.min(5, Math.max(1, Math.round(rawDifficulty)))
        : 3
      const practiceRes = await workspaceCallbacks.createPracticeFromAi({
        workspacePath,
        category: args?.category === 'coding' ? 'coding' : 'questions',
        title: args?.title || '',
        field: args?.field || thread?.topicName || 'Software Engineering',
        subtopic: args?.subtopic || '',
        difficulty: clampedDifficulty,
        goal: args?.goal || '',
        sourceNotes: Array.isArray(args?.source_notes) ? args.source_notes : [],
        style: args?.style || '',
        prompt: args?.prompt || '',
        answer: args?.answer || null,
        sub_questions: Array.isArray(args?.sub_questions)
          ? args.sub_questions
          : Array.isArray(args?.subQuestions)
            ? args.subQuestions
            : [],
        question: args?.question || null,
        intro: args?.intro || '',
        questions: Array.isArray(args?.questions) ? args.questions : [],
        codingMode: args?.coding_mode || args?.codingMode || 'implementation',
        languageMode: args?.language_mode || args?.languageMode || '',
        allowedLanguages: Array.isArray(args?.allowed_languages || args?.allowedLanguages)
          ? args?.allowed_languages || args?.allowedLanguages
          : [],
        language: args?.category === 'coding' ? (args?.language || 'Python') : (args?.language || ''),
        descriptionMarkdown: args?.description_markdown || args?.descriptionMarkdown || '',
        starterCode: args?.starter_code || args?.starterCode || '',
        starterCodeByLanguage: args?.starter_code_by_language || args?.starterCodeByLanguage || null,
        bugIdentification: args?.bug_identification || args?.bugIdentification || null,
        hints: Array.isArray(args?.hints) ? args.hints : [],
        testCases: Array.isArray(args?.test_cases || args?.testCases)
          ? args?.test_cases || args?.testCases
          : []
      })
      const createdItem = practiceRes?.item || null
      turnState.createdPractice = createdItem
        ? {
            path: createdItem.path,
            relativePath: createdItem.relativePath || '',
            title: createdItem.meta?.title || args?.title || 'Latihan Baru',
            category: createdItem.category || (args?.category === 'coding' ? 'coding' : 'questions'),
            style: createdItem.question?.style || createdItem.meta?.style || 'to_the_point',
            field: createdItem.meta?.field || args?.field || '',
            subtopic: createdItem.meta?.subtopic || args?.subtopic || '',
            difficulty: clampedDifficulty,
            codingMode: createdItem.spec?.codingMode || args?.coding_mode || 'implementation',
            languageMode: createdItem.spec?.languageMode || args?.language_mode || 'restricted',
            allowedLanguages: createdItem.spec?.allowedLanguages || [],
            language: createdItem.meta?.language || args?.language || '',
            subQuestionCount: createdItem.stats?.subQuestionCount || 0,
            totalParts:
              createdItem.category === 'coding'
                ? createdItem.spec?.testCases?.length || 0
                : createdItem.stats?.totalParts || 1,
            answerTypes: createdItem.stats?.answerTypes || [],
            questionCount:
              createdItem.category === 'coding'
                ? createdItem.spec?.testCases?.length || 0
                : 1
          }
        : null
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = practiceRes
      if (Array.isArray(thread?.activeSkills)) {
        thread.activeSkills = thread.activeSkills.filter((id) => id !== 'create-soal')
      }
      if (thread?.activeSkill === 'create-soal') {
        thread.activeSkill = thread.activeSkills?.[0] || null
      }
      if (thread?.mode === 'create-soal') {
        thread.mode = thread.topicName ? 'topic-linked' : 'general'
      }
      turnState.refreshSystemPrompt = true
      toolResult = {
        ok: true,
        saved: true,
        path: turnState.createdPractice?.relativePath || '',
        title: turnState.createdPractice?.title || args?.title || '',
        category: turnState.createdPractice?.category || 'questions',
        style: turnState.createdPractice?.style || 'to_the_point',
        difficulty: clampedDifficulty,
        sub_question_count: turnState.createdPractice?.subQuestionCount || 0,
        total_parts: turnState.createdPractice?.totalParts || 1,
        message:
          'Latihan soal berhasil dibuat dan disimpan ke halaman Latihan. Sampaikan ringkasan singkat dan arahkan pelajar membukanya melalui tombol kartu latihan di bawah atau halaman Latihan.'
      }
      updateStep(
        step,
        'done',
        `Latihan "${toolResult.title}" tersimpan (Level ${clampedDifficulty}/5)`,
        { outputSummary: formatToolOutputSummary(toolName, toolResult, args) }
      )
    } else if (toolName === 'start_field_creation') {
      const fieldName = String(args?.field_name || '').trim() || 'Bidang Baru'
      thread.mode = 'create-field'
      thread.proposedPlan = null
      thread.activeSkill = 'create-field'
      thread.activeSkills = Array.from(
        new Set([...(Array.isArray(thread.activeSkills) ? thread.activeSkills : []), 'create-field'])
      )
      if (!thread.topicName && (isDefaultEmptyThreadTitle(thread.title) || thread.title.length > 48)) {
        thread.title = fieldName
      }
      turnState.refreshSystemPrompt = true
      toolResult = turnState.isExternalAcp
        ? {
            ok: true,
            mode: 'create-field',
            field_name: fieldName,
            message: `Mode pembuatan bidang untuk "${fieldName}" telah diaktifkan. Sampaikan konfirmasi singkat bahwa alur pembuatan bidang "${fieldName}" siap dimulai dan ajak pelajar membalas "Lanjut" (atau menyebutkan fokus awalnya) untuk memulai pemetaan pemahaman awal.`
          }
        : {
            ok: true,
            mode: 'create-field',
            field_name: fieldName,
            message: `Mode pembuatan bidang untuk "${fieldName}" kini aktif dan alat ask_user_question, propose_topic_plan, serta create_topic_field sudah tersedia. Segera lanjutkan dengan memanggil ask_user_question (kind: "preference") untuk klarifikasi fokus belajar.`
          }
      updateStep(step, 'done', `Mode pembuatan bidang "${fieldName}" aktif`, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else {
      toolResult = { ok: false, error: `Fungsi "${toolName}" tidak dikenali.` }
      updateStep(step, 'error', toolResult.error, { outputSummary: toolResult.error })
    }
  } catch (toolErr) {
    toolResult = { ok: false, error: toolErr?.message || 'Gagal mengeksekusi alat.' }
    updateStep(step, 'error', toolErr?.message || '', { outputSummary: toolResult.error })
  }

  return toolResult
}

async function runAgentLoop({
  workspacePath,
  thread,
  model,
  thinkingLevel,
  workspaceCallbacks,
  onProgress = () => {},
  turnToken: externalTurnToken = null
}) {
  if (model && !String(model).toLowerCase().startsWith('acp:')) {
    thread.model = normalizeCloudModelName(model)
  }
  thread.model = normalizeCloudModelName(thread.model || DEFAULT_CLOUD_MODEL)
  thread.thinkingLevel = thinkingLevel || thread.thinkingLevel || 'Medium'

  const ownsToken = !externalTurnToken
  const turnToken = externalTurnToken || registerChatTurnToken(thread.id)
  const abortController = turnToken.controller
  if (abortController.signal.aborted) {
    if (ownsToken) releaseChatTurnToken(turnToken)
    throw createTurnCancelledError()
  }
  let lastUsage = null
  const turnSteps = []
  const turnState = {
    isExternalAcp: false,
    refreshSystemPrompt: false,
    workspaceUpdated: false,
    latestWorkspaceData: null,
    createdTopicName: null,
    createdPractice: null,
    turnSyllabus: null,
    pendingQuestion: null,
    questionStepId: null,
    askCount: 0,
    planNudgeCount: 0,
    dagNudgeCount: 0,
    groupNudgeCount: 0
  }
  let finalAssistantText = ''
  const thinkingChunks = []

  const emitProgress = () => {
    onProgress({
      threadId: thread.id,
      steps: [...turnSteps],
      streamingText: finalAssistantText,
      streamingThinking: thinkingChunks.join('\n\n')
    })
  }

  const pushStep = (label, status = 'loading', detail = '', meta = {}) => {
    const step = {
      id: generateId('step'),
      label,
      status,
      detail,
      ...(meta && typeof meta === 'object' ? meta : {})
    }
    turnSteps.push(step)
    emitProgress()
    return step
  }

  const updateStep = (step, status, detail = '', meta = {}) => {
    if (!step) return
    step.status = status
    if (detail !== undefined && detail !== '') step.detail = detail
    if (meta && typeof meta === 'object') {
      if (meta.label) step.label = meta.label
      if (meta.type) step.type = meta.type
      if (meta.toolName) step.toolName = meta.toolName
      if (meta.inputSummary) step.inputSummary = meta.inputSummary
      if (meta.outputSummary) step.outputSummary = meta.outputSummary
    }
    emitProgress()
  }

  try {
    let activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
    let systemPrompt = await buildSystemPrompt(workspacePath, thread)
    if (abortController.signal.aborted) {
      throw createTurnCancelledError()
    }
  for (let iter = 0; iter < MAX_TOOL_ITERATIONS; iter++) {
    if (abortController.signal.aborted) {
      throw createTurnCancelledError()
    }
    if (turnState.refreshSystemPrompt) {
      turnState.refreshSystemPrompt = false
      activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
      systemPrompt = await buildSystemPrompt(workspacePath, thread)
    }
    const thinkStep = pushStep(
      iter === 0 ? 'Sedang berpikir & menganalisis...' : 'Melanjutkan penalaran...',
      'loading',
      '',
      { type: 'thinking-status' }
    )

    const response = await invokeProviderModel({
      modelDisplayName: thread.model,
      thinkingLevel: thread.thinkingLevel,
      temperature: resolveEffectiveTemperature(thread),
      systemPrompt,
      llmHistory: optimizeLlmHistoryForRequest(thread.llmHistory),
      tools: getActiveToolsForThread(thread, activeSkillsList),
      signal: abortController.signal
    })
    if (abortController.signal.aborted) {
      throw createTurnCancelledError()
    }

    if (response.usage) {
      lastUsage = response.usage
    }

    if (response.thoughtText) {
      thinkingChunks.push(response.thoughtText)
    }
    const thinkIdx = turnSteps.indexOf(thinkStep)
    if (thinkIdx !== -1) {
      turnSteps.splice(thinkIdx, 1)
    }
    emitProgress()

    const assistantEntry = {
      role: 'assistant',
      content: response.content || '',
      ...(response.toolCalls.length > 0 ? { toolCalls: response.toolCalls } : {}),
      ...(response.textThoughtSignature ? { textThoughtSignature: response.textThoughtSignature } : {}),
      ...(response.thinkingBlocks?.length > 0 ? { thinkingBlocks: response.thinkingBlocks } : {})
    }
    thread.llmHistory.push(assistantEntry)

    if (response.content) {
      finalAssistantText = finalAssistantText
        ? `${finalAssistantText}\n\n${response.content}`
        : response.content
      emitProgress()
    }

    if (!response.toolCalls || response.toolCalls.length === 0) {
      break
    }

    const askCalls = response.toolCalls.filter((tc) => tc.name === 'ask_user_question')
    const askCall = askCalls[0] || null
    const extraAskCalls = askCalls.slice(1)
    const immediateCalls = response.toolCalls.filter((tc) => tc.name !== 'ask_user_question')

    for (const tc of immediateCalls) {
      if (abortController.signal.aborted) {
        throw createTurnCancelledError()
      }
      const toolResult = await executeInteractiveToolCall({
        toolName: tc.name,
        toolCallId: tc.id,
        args: tc.args || {},
        workspacePath,
        thread,
        workspaceCallbacks,
        turnState,
        pushStep,
        updateStep
      })

      thread.llmHistory.push({
        role: 'tool',
        toolCallId: tc.id,
        name: tc.name,
        result: toolResult
      })
    }

    for (const extraAsk of extraAskCalls) {
      thread.llmHistory.push({
        role: 'tool',
        toolCallId: extraAsk.id,
        name: extraAsk.name,
        result: { ok: false, skipped: true, reason: 'Ajukan satu pertanyaan per giliran.' }
      })
    }

    if (askCall) {
      await executeInteractiveToolCall({
        toolName: 'ask_user_question',
        toolCallId: askCall.id,
        args: askCall.args || {},
        workspacePath,
        thread,
        workspaceCallbacks,
        turnState,
        pushStep,
        updateStep
      })

      const combinedThinking = thinkingChunks.join('\n\n').trim()
      const persistedSteps = turnSteps.filter(
        (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
      )
      if (finalAssistantText || persistedSteps.length > 0 || turnState.turnSyllabus || combinedThinking) {
        thread.uiMessages.push({
          id: generateId('msg'),
          role: 'assistant',
          steps: persistedSteps,
          text: finalAssistantText || '',
          ...(combinedThinking ? { thinking: combinedThinking } : {}),
          ...(turnState.turnSyllabus ? { syllabus: turnState.turnSyllabus } : {}),
          ...(turnState.createdTopicName ? { createdTopicName: turnState.createdTopicName } : {}),
          ...(turnState.createdPractice ? { createdPractice: turnState.createdPractice } : {})
        })
      }

      updateThreadContextUsage(thread, { systemPrompt, lastUsage })
      await writeThread(workspacePath, thread)
      return {
        ok: true,
        thread,
        workspaceUpdated: turnState.workspaceUpdated,
        workspaceData: turnState.latestWorkspaceData,
        linkedTopic: turnState.createdTopicName || thread.topicName || null,
        practiceUpdated: Boolean(turnState.createdPractice),
        createdPractice: turnState.createdPractice || null
      }
    }
  }

  const combinedThinking = thinkingChunks.join('\n\n').trim()
  const persistedSteps = turnSteps.filter(
    (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
  )
  if (
    finalAssistantText ||
    persistedSteps.length > 0 ||
    turnState.turnSyllabus ||
    turnState.createdPractice ||
    combinedThinking
  ) {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'assistant',
      steps: persistedSteps,
      text:
        finalAssistantText ||
        (turnState.turnSyllabus
          ? 'Berikut rancangan rencana pembelajaran yang telah disusun:'
          : turnState.createdPractice
            ? `Latihan "${turnState.createdPractice.title}" berhasil dibuat.`
            : ''),
      ...(combinedThinking ? { thinking: combinedThinking } : {}),
      ...(turnState.turnSyllabus ? { syllabus: turnState.turnSyllabus } : {}),
      ...(turnState.createdTopicName ? { createdTopicName: turnState.createdTopicName } : {}),
      ...(turnState.createdPractice ? { createdPractice: turnState.createdPractice } : {})
    })
  }

  updateThreadContextUsage(thread, { systemPrompt, lastUsage })
  await writeThread(workspacePath, thread)
  return {
    ok: true,
    thread,
    workspaceUpdated: turnState.workspaceUpdated,
    workspaceData: turnState.latestWorkspaceData,
    linkedTopic: turnState.createdTopicName || thread.topicName || null,
    practiceUpdated: Boolean(turnState.createdPractice),
    createdPractice: turnState.createdPractice || null
  }
  } finally {
    if (ownsToken) {
      releaseChatTurnToken(turnToken)
    }
  }
}

// =============================================================================
// 6. PUBLIC API UNTUK IPC HANDLERS
// =============================================================================

async function buildAcpSystemPrompt(workspacePath, thread) {
  const basePrompt = await buildSystemPrompt(workspacePath, thread)
  const activeSkillsList = await resolveActiveSkillsList(workspacePath, thread)
  const activeSkillIds = activeSkillsList.map((s) => s.id)
  const activeToolNames = getActiveToolsForThread(thread, activeSkillsList).map((t) => `\`${t.name}\``)
  const isTopicLinked = Boolean(thread?.topicName)
  const isCreateSoalMode =
    thread?.mode === 'create-soal' ||
    thread?.activeSkill === 'create-soal' ||
    activeSkillIds.includes('create-soal')
  const isCreateFieldMode =
    !isCreateSoalMode &&
    (thread?.mode === 'create-field' ||
      thread?.activeSkill === 'create-field' ||
      activeSkillIds.includes('create-field') ||
      Boolean(thread?.proposedPlan))

  const allowedMcpList = activeToolNames.join(', ')

  const modeSpecificBlock = isCreateSoalMode
    ? `
- Mode Skill /create-soal aktif: WAJIB klarifikasi detail yang belum lengkap (gaya soal: Langsung to-the-point / Teks Panjang bersub-soal / Coding [mode Implementasi atau Debugging + bahasa Bebas atau Dibatasi], tipe jawaban untuk Latihan Soal: Pilihan Ganda 5 opsi A-E / Isian Bilangan / Isian Singkat / Teks Markdown / Campuran, serta tingkat kesulitan 1-5 SAJA) menggunakan \`ask_user_question\` (\`kind: "clarification"\`, satu pertanyaan per giliran) sebelum memanggil \`create_practice_soal\`.
- AI DILARANG KERAS membuat latihan dengan tingkat kesulitan di atas 5 (STRICT 1 sampai 5 saja).
- Setelah memanggil \`ask_user_question\`, tulis maksimal satu kalimat pengantar singkat dan akhiri giliranmu agar kartu interaktif di UI tampil.`
    : isCreateFieldMode
    ? `
- LARANGAN FOLDER & CATATAN OTOMATIS: Saat membentuk bidang baru, DILARANG keras membuat folder (notes/, sources/, dll.) maupun file catatan (.md) apa pun (baik melalui alat, mkdir, maupun fs/write_text_file). Hanya daftarkan bidang & roadmap melalui \`create_topic_field\`.
- Alur Pembuatan Bidang yang sedang aktif:
  1) Kamu boleh menelusuri referensi singkat dengan \`web_search\` atau mengecek topik yang sudah ada dengan \`read_workspace_files\`.
  2) Panggil \`ask_user_question\` (SATU pertanyaan per giliran, \`kind: "preference"\`, \`allow_custom: true\`) untuk mengklarifikasi preferensi belajar pelajar terlebih dahulu, lalu lanjutkan 3-5 soal probing (\`kind: "probing"\`, \`show_idontknow: true\`, WAJIB isi \`correct_key\` dan \`explanation\` singkat) satu per giliran sebelum memanggil \`propose_topic_plan\`. Khusus soal probing, gunakan default 5 opsi (A–E, atau jumlah opsi lain minimal 2 bila sesuai) yang HANYA boleh berisi \`key\` dan \`title\` — DILARANG menyertakan \`description\` atau penjelasan/petunjuk alasan di bawah opsi jawaban agar tidak membocorkan jawaban (penjelasan hanya ditulis pada field \`explanation\` tingkat pertanyaan).
  3) Saat memanggil \`propose_topic_plan\` (dan \`create_topic_field\`), WAJIB susun \`modules\` secara **lengkap minimal 50 node materi spesifik** (disarankan 50–70 node) dari fondasi sampai lanjutan. Setiap node harus mewakili SATU materi/konsep spesifik yang granular (bukan bab besar), dengan \`title\` ringkas (3–7 kata), \`description\` 1 kalimat konsep inti (tanpa mencampur rujukan), \`references\` berisi 1–2 sumber belajar (\`title\`, \`url\`, \`type\`, \`optional\`, \`paid\`), serta **struktur pohon/DAG bercabang yang rapi** (WAJIB isi \`links\` dan/atau \`prerequisites\` antar node untuk memecah tahap Inti & Terapan menjadi 2–4 cabang jalur konsep paralel dari fondasi hingga konvergen di tahap lanjutan — JANGAN buat 1 jalur linear lurus 50 node ke bawah).
- Setelah memanggil \`ask_user_question\`, tulis maksimal satu kalimat pengantar singkat (jangan ulangi daftar opsi (A/B/C/D/E/dst.) di teks) lalu akhiri giliranmu agar kartu interaktif di UI tampil dan pelajar dapat menjawab.`
    : isTopicLinked
      ? `
- Mode Chatbot Topik: Jawab pertanyaan konsep pelajar secara langsung, jelas, dan mendidik (dengan contoh kode atau LaTeX bila relevan). Gunakan \`write_topic_note\` HANYA jika pelajar meminta dibuatkan catatan secara eksplisit.`
      : `
- Mode Chatbot Pelajar Umum: Jawab pertanyaan konsep, coding, atau diskusi pelajar secara langsung, ramah, lengkap, dan terstruktur layaknya chatbot AI pendidikan.
- JANGAN menolak menjelaskan materi atau menjalankan probing untuk pertanyaan konsep biasa (seperti "Apa itu Python?", "Jelaskan Dijkstra", dsb.).
- Panggil \`start_field_creation\` HANYA jika pelajar secara eksplisit meminta dibuatkan bidang belajar baru atau roadmap pembelajaran di workspace.`

  return `${basePrompt}

INSTRUKSI KHUSUS LINGKUNGAN APLIKASI (WAJIB DIPATUHI):
- Kamu sedang berjalan di dalam aplikasi pembelajaran Software Engineering melalui server MCP \`notebook_app\`.
- JANGAN menjalankan perintah shell/terminal (\`dir\`, \`ls\`, \`pwd\`, \`find\`, dll.) atau membuat file secara manual untuk mengelola topik atau catatan. Gunakan HANYA alat MCP dari \`notebook_app\`: ${allowedMcpList}.${modeSpecificBlock}
- Saat membuat pertanyaan, opsi jawaban, penjelasan, atau balasan yang memuat sintaks/notasi/rumus matematika, WAJIB gunakan sintaks LaTeX ($...$ inline atau $$...$$ blok) secara langsung di teks biasa; untuk pecahan inline singkat utamakan notasi garis miring seperti $dy/dx$ atau $V(V-1)/2$. DILARANG membungkus notasi LaTeX ($...$ / $$...$$) di dalam inline code backtick maupun blok kode; gunakan backtick hanya untuk sintaks kode pemrograman.`
}

async function resolveActiveAcpAgent({ externalAgentId, model, thread } = {}) {
  if (externalAgentId !== undefined) {
    if (!externalAgentId) return null
    const byId = await getInstalledAcpAgentById(externalAgentId)
    return byId && byId.enabled !== false ? byId : null
  }
  if (typeof model === 'string' && model.toLowerCase().startsWith('acp:')) {
    const bySel = await getInstalledAcpAgentBySelection(model)
    return bySel && bySel.enabled !== false ? bySel : null
  }
  if (thread?.acpAgentId) {
    const byThread = await getInstalledAcpAgentById(thread.acpAgentId)
    return byThread && byThread.enabled !== false ? byThread : null
  }
  const appSettings = await readAppSettings()
  const settingAgentId = appSettings?.ai?.acp?.activeAgentId
  if (settingAgentId) {
    const bySetting = await getInstalledAcpAgentById(settingAgentId)
    return bySetting && bySetting.enabled !== false ? bySetting : null
  }
  return null
}

async function executeExternalAcpTurn({
  acpAgent,
  workspacePath,
  thread,
  promptText,
  model,
  thinkingLevel,
  workspaceCallbacks,
  onProgress = () => {},
  onPermissionRequest = () => {},
  onAuthProgress = () => {}
}) {
  if (model && !String(model).toLowerCase().startsWith('acp:')) {
    thread.model = normalizeCloudModelName(model)
  }
  thread.model = normalizeCloudModelName(thread.model || DEFAULT_CLOUD_MODEL)
  thread.thinkingLevel = thinkingLevel || thread.thinkingLevel || 'Medium'

  const beforeSnapshot = workspaceCallbacks?.reloadWorkspaceData
    ? await workspaceCallbacks.reloadWorkspaceData(workspacePath)
    : null
  const beforeFieldNames = new Set((beforeSnapshot?.fields || []).map((f) => f.name))

  const acpSystemPrompt = await buildAcpSystemPrompt(workspacePath, thread)
  const effectivePrompt = thread.pendingAcpPlanConfirmed
    ? `[Catatan Sistem: Pelajar telah mengonfirmasi dan membuat bidang "${thread.pendingAcpPlanConfirmed}" di workspace. Thread ini kini terhubung langsung dengan halaman topik tersebut.]\n\n${promptText}`
    : promptText

  const turnState = {
    isExternalAcp: true,
    refreshSystemPrompt: false,
    workspaceUpdated: false,
    latestWorkspaceData: null,
    createdTopicName: null,
    createdPractice: null,
    turnSyllabus: null,
    pendingQuestion: null,
    questionStepId: null,
    askCount: 0,
    planNudgeCount: 0,
    dagNudgeCount: 0,
    groupNudgeCount: 0
  }

  const acpRes = await runAcpPromptTurn({
    agentEntry: acpAgent,
    workspacePath,
    threadId: thread.id,
    existingSessionId: thread.acpAgentId === acpAgent.id ? thread.acpSessionId || null : null,
    promptText: effectivePrompt,
    systemPreamble: acpSystemPrompt,
    model: thread.model,
    thinkingLevel: thread.thinkingLevel,
    mcpTools: getActiveToolsForThread(thread, await resolveActiveSkillsList(workspacePath, thread)),
    allowNoteCreation: !(thread?.mode === 'create-field' && !thread?.topicName),
    onMcpToolCall: async (toolName, toolArgs, { pushStep, updateStep }) => {
      return await executeInteractiveToolCall({
        toolName,
        toolCallId: generateId('call'),
        args: toolArgs || {},
        workspacePath,
        thread,
        workspaceCallbacks,
        turnState,
        pushStep,
        updateStep
      })
    },
    onProgress,
    onPermissionRequest,
    onAuthProgress
  })

  thread.acpAgentId = acpAgent.id
  thread.acpSessionId = turnState.refreshSystemPrompt ? null : acpRes.sessionId
  thread.pendingAcpPlanConfirmed = null

  if (acpRes.workspaceModified && workspaceCallbacks?.reloadWorkspaceData) {
    const afterSnapshot = await workspaceCallbacks.reloadWorkspaceData(workspacePath)
    const afterFieldNames = (afterSnapshot?.fields || []).map((f) => f.name)
    const addedFields = afterFieldNames.filter((name) => !beforeFieldNames.has(name))
    const nodeCountChanged =
      (afterSnapshot?.nodes?.length || 0) !== (beforeSnapshot?.nodes?.length || 0)

    if (addedFields.length > 0 || nodeCountChanged || !turnState.latestWorkspaceData) {
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = afterSnapshot
    }
    if (!thread.topicName && addedFields.length > 0) {
      turnState.createdTopicName = addedFields[0]
      thread.topicName = addedFields[0]
      thread.title = addedFields[0]
      thread.mode = 'topic-linked'
    }
  }

  const assistantText =
    acpRes.text ||
    (turnState.turnSyllabus
      ? 'Berikut rancangan rencana pembelajaran yang telah disusun:'
      : turnState.pendingQuestion
        ? ''
        : acpRes.stopReason === 'cancelled'
          ? 'Respons AI dihentikan oleh pengguna.'
          : acpRes.stopReason
            ? `Sesi selesai (${acpRes.stopReason}).`
            : '')

  const uiSteps = (acpRes.steps || []).filter(
    (s) => (s.type !== 'status' && s.type !== 'thinking-status') || s.status === 'error'
  )

  if (
    assistantText ||
    uiSteps.length > 0 ||
    acpRes.thinking ||
    turnState.turnSyllabus ||
    turnState.createdTopicName ||
    turnState.createdPractice
  ) {
    thread.llmHistory.push({
      role: 'assistant',
      content: assistantText
    })
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'assistant',
      steps: uiSteps,
      text: assistantText,
      ...(acpRes.thinking ? { thinking: acpRes.thinking } : {}),
      ...(turnState.turnSyllabus ? { syllabus: turnState.turnSyllabus } : {}),
      ...(turnState.createdTopicName ? { createdTopicName: turnState.createdTopicName } : {}),
      ...(turnState.createdPractice ? { createdPractice: turnState.createdPractice } : {})
    })
  }

  updateThreadContextUsage(thread, {
    systemPrompt: acpSystemPrompt,
    lastUsage: acpRes?.usage || null,
    maxTokensOverride: acpRes?.usage?.maxTokens || null
  })
  await writeThread(workspacePath, thread)
  return {
    ok: true,
    thread,
    workspaceUpdated: turnState.workspaceUpdated,
    workspaceData: turnState.latestWorkspaceData,
    linkedTopic: turnState.createdTopicName || thread.topicName || null,
    practiceUpdated: Boolean(turnState.createdPractice),
    createdPractice: turnState.createdPractice || null
  }
}

export async function sendChatMessage({
  workspacePath,
  threadId = null,
  topicName = null,
  messageText,
  mentions = [],
  model,
  thinkingLevel,
  externalAgentId,
  workspaceCallbacks,
  onProgress,
  onPermissionRequest,
  onAuthProgress
}) {
  const cleanText = String(messageText || '').trim()
  if (!workspacePath || !cleanText) {
    throw new Error('Workspace dan pesan wajib diisi.')
  }

  let enabledWorkspaceSkills = []
  try {
    const workspaceSkills = await listWorkspaceSkills(workspacePath)
    enabledWorkspaceSkills = (Array.isArray(workspaceSkills) ? workspaceSkills : []).filter(
      (s) => s && s.enabled !== false
    )
  } catch {
    enabledWorkspaceSkills = []
  }

  const slashCmd = parseSlashCommand(cleanText)
  const inlineMatchedSkills = extractInlineSkillsFromText(cleanText, enabledWorkspaceSkills)
  const inlineSkillIds = inlineMatchedSkills.map((s) => s.id)
  const matchedPrimarySkill =
    (slashCmd.command
      ? enabledWorkspaceSkills.find((s) => s.id === slashCmd.command)
      : null) || inlineMatchedSkills[0] || null

  const cleanTextWithoutSkills = cleanText
    .replace(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const buildAutoTitleForFirstPrompt = () => {
    const trigger = detectFieldCreationTrigger(cleanText, enabledWorkspaceSkills)
    if (inlineSkillIds.includes('create-soal')) {
      return cleanTextWithoutSkills
        ? `Latihan: ${cleanTextWithoutSkills.slice(0, 52)}`
        : 'Buat Latihan Soal'
    }
    if (inlineSkillIds.includes('create-field')) {
      return cleanExtractedFieldHint(cleanTextWithoutSkills) || 'Thread Baru'
    }
    if (trigger.triggered && trigger.fieldHint) {
      return trigger.fieldHint
    }
    if (matchedPrimarySkill) {
      return cleanTextWithoutSkills
        ? `${matchedPrimarySkill.name}: ${cleanTextWithoutSkills.slice(0, 48)}`
        : matchedPrimarySkill.name
    }
    return cleanText.slice(0, 64)
  }

  let thread = threadId ? await readThread(workspacePath, threadId) : null
  if (!thread) {
    if (topicName) {
      const loaded = await getOrCreateTopicThread(workspacePath, topicName, {
        model,
        thinkingLevel,
        externalAgentId: externalAgentId || null
      })
      thread = loaded.thread
    } else {
      const trigger = detectFieldCreationTrigger(cleanText, enabledWorkspaceSkills)
      const initialMode = inlineSkillIds.includes('create-soal')
        ? 'create-soal'
        : inlineSkillIds.includes('create-field') || trigger.triggered
          ? 'create-field'
          : 'general'
      const initialSkillIds =
        inlineSkillIds.length > 0
          ? inlineSkillIds
          : initialMode === 'create-field'
            ? ['create-field']
            : []
      thread = await createTopicCreationThread(workspacePath, {
        model,
        thinkingLevel,
        initialTitle: buildAutoTitleForFirstPrompt(),
        externalAgentId: externalAgentId || null,
        mode: initialMode,
        activeSkill: initialSkillIds[0] || null,
        activeSkills: initialSkillIds
      })
    }
  }

  if (!thread.pendingQuestion) {
    const prevMode = thread.mode
    const prevSkill = thread.activeSkill
    const prevSkillsKey = Array.isArray(thread.activeSkills) ? thread.activeSkills.join(',') : ''
    const hasNoMessagesYet = !Array.isArray(thread.uiMessages) || thread.uiMessages.length === 0
    const canAutoRename =
      !thread.topicName && (hasNoMessagesYet || isDefaultEmptyThreadTitle(thread.title))

    const trigger = detectFieldCreationTrigger(cleanText, enabledWorkspaceSkills)
    if (inlineSkillIds.includes('create-soal')) {
      thread.mode = 'create-soal'
      thread.activeSkills = inlineSkillIds
      thread.activeSkill = 'create-soal'
    } else if (inlineSkillIds.includes('create-field')) {
      thread.mode = 'create-field'
      thread.proposedPlan = null
      thread.activeSkills = inlineSkillIds
      thread.activeSkill = 'create-field'
    } else if (inlineSkillIds.length > 0) {
      if (!thread.proposedPlan && (thread.mode === 'create-field' || thread.mode === 'create-soal')) {
        thread.mode = thread.topicName ? 'topic-linked' : 'general'
      }
      thread.activeSkills = inlineSkillIds
      thread.activeSkill = inlineSkillIds[0]
    } else if (trigger.triggered && thread.mode !== 'create-field') {
      thread.mode = 'create-field'
      thread.proposedPlan = null
      thread.activeSkills = ['create-field']
      thread.activeSkill = 'create-field'
    } else {
      // Giliran chat biasa tanpa /skill: bersihkan skill sekali pakai sebelumnya (kecuali alur field/soal aktif)
      if (thread.mode !== 'create-field' && thread.mode !== 'create-soal') {
        thread.activeSkills = []
        thread.activeSkill = null
      }
    }

    if (canAutoRename) {
      const nextAutoTitle = buildAutoTitleForFirstPrompt()
      if (nextAutoTitle) thread.title = nextAutoTitle
    }

    const nextSkillsKey = Array.isArray(thread.activeSkills) ? thread.activeSkills.join(',') : ''
    if (
      (prevMode !== thread.mode ||
        prevSkill !== thread.activeSkill ||
        prevSkillsKey !== nextSkillsKey) &&
      thread.acpSessionId
    ) {
      thread.acpSessionId = null
    }
  }

  if (thread.pendingQuestion) {
    return await answerPendingQuestion({
      workspacePath,
      threadId: thread.id,
      toolCallId: thread.pendingQuestion.toolCallId,
      answerText: cleanText,
      answerKey: 'custom',
      model,
      thinkingLevel,
      externalAgentId,
      workspaceCallbacks,
      onProgress,
      onPermissionRequest,
      onAuthProgress
    })
  }

  const { cleanMentions, contextBlock } = await resolveChatMentionsContext(workspacePath, mentions, { existingHistory: thread.llmHistory })
  const llmUserContent = contextBlock ? `${cleanText}${contextBlock}` : cleanText

  const prevUiLen = thread.uiMessages.length
  const prevLlmLen = thread.llmHistory.length

  const lastUi = thread.uiMessages[thread.uiMessages.length - 1]
  const lastLlm = thread.llmHistory[thread.llmHistory.length - 1]
  const isRetrySameUserMsg =
    lastUi &&
    lastUi.role === 'user' &&
    lastUi.text === cleanText &&
    !(lastLlm && lastLlm.role === 'user' && (lastLlm.content === cleanText || lastLlm.content === llmUserContent))

  if (!isRetrySameUserMsg) {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'user',
      text: cleanText,
      ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
    })
  }
  thread.llmHistory.push({
    role: 'user',
    content: llmUserContent
  })
  await writeThread(workspacePath, thread)

  const acpAgent = await resolveActiveAcpAgent({ externalAgentId, model, thread })
  if (acpAgent) {
    try {
      return await executeExternalAcpTurn({
        acpAgent,
        workspacePath,
        thread,
        promptText: llmUserContent,
        model,
        thinkingLevel,
        workspaceCallbacks,
        onProgress,
        onPermissionRequest,
        onAuthProgress
      })
    } catch (err) {
      const isAcpErr = err instanceof AcpError
      thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
      const targetUiLen = isRetrySameUserMsg ? prevUiLen : prevUiLen + 1
      if (thread.uiMessages.length > targetUiLen) {
        thread.uiMessages = thread.uiMessages.slice(0, targetUiLen)
      }
      await writeThread(workspacePath, thread)

      return {
        ok: false,
        thread,
        error: {
          code: isAcpErr ? err.code : 'ACP_ERROR',
          agentId: isAcpErr ? err.agentId || acpAgent.id : acpAgent.id,
          provider: isAcpErr ? err.agentName || acpAgent.name : acpAgent.name,
          authMethods: isAcpErr && Array.isArray(err.authMethods) ? err.authMethods : [],
          message: err?.message || `Gagal menjalankan agen eksternal ${acpAgent.name}.`,
          isRateLimit: false,
          needsSettings: isAcpErr ? err.needsSettings : true,
          retryPayload: {
            type: 'message',
            text: cleanText,
            ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
          }
        }
      }
    }
  }

  if (externalAgentId === null || externalAgentId === '') {
    thread.acpAgentId = null
  }

  const turnToken = registerChatTurnToken(thread.id)
  try {
    return await runAgentLoop({
      workspacePath,
      thread,
      model,
      thinkingLevel,
      workspaceCallbacks,
      onProgress,
      turnToken
    })
  } catch (err) {
    const aiErr =
      err instanceof AiServiceError
        ? err
        : new AiServiceError(err?.message || 'Terjadi kesalahan saat memproses permintaan AI.')

    thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
    const targetUiLen = isRetrySameUserMsg ? prevUiLen : prevUiLen + 1
    if (thread.uiMessages.length > targetUiLen) {
      thread.uiMessages = thread.uiMessages.slice(0, targetUiLen)
    }
    if (aiErr.code === 'TURN_CANCELLED') {
      thread.uiMessages.push({
        id: generateId('msg'),
        role: 'assistant',
        steps: [],
        text: 'Respons AI dihentikan oleh pengguna.'
      })
      await writeThread(workspacePath, thread)
      return {
        ok: true,
        cancelled: true,
        thread
      }
    }
    await writeThread(workspacePath, thread)

    return {
      ok: false,
      thread,
      error: {
        code: aiErr.code,
        provider: aiErr.provider,
        message: aiErr.message,
        isRateLimit: aiErr.isRateLimit,
        needsSettings: aiErr.needsSettings,
        retryPayload: {
          type: 'message',
          text: cleanText,
          ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
        }
      }
    }
  } finally {
    releaseChatTurnToken(turnToken)
  }
}

export async function answerPendingQuestion({
  workspacePath,
  threadId,
  toolCallId,
  answerText,
  answerKey = 'custom',
  model,
  thinkingLevel,
  externalAgentId,
  workspaceCallbacks,
  onProgress,
  onPermissionRequest,
  onAuthProgress
}) {
  const cleanAnswer = String(answerText || '').trim()
  if (!workspacePath || !threadId || !cleanAnswer) {
    throw new Error('Jawaban pertanyaan tidak valid.')
  }

  const thread = await readThread(workspacePath, threadId)
  if (!thread) {
    throw new Error('Thread percakapan tidak ditemukan.')
  }

  const pendingQ = thread.pendingQuestion
  const resolvedToolCallId = toolCallId || pendingQ?.toolCallId
  const prevUiLen = thread.uiMessages.length
  const prevLlmLen = thread.llmHistory.length

  const probingEval =
    pendingQ?.kind === 'probing'
      ? evaluateProbingAnswer(pendingQ, answerKey, cleanAnswer)
      : null

  if (probingEval) {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'probing_result',
      probingResult: {
        toolCallId: resolvedToolCallId || '',
        kind: 'probing',
        badge: pendingQ.badge || 'Pertanyaan Probing',
        prompt: pendingQ.prompt || '',
        options: Array.isArray(pendingQ.options) ? pendingQ.options : [],
        allowCustom: Boolean(pendingQ.allowCustom),
        showIDontKnow: Boolean(pendingQ.showIDontKnow),
        selectedKey: probingEval.selectedKey,
        selectedText: cleanAnswer,
        correctKey: probingEval.correctKey,
        outcome: probingEval.outcome,
        explanation: pendingQ.explanation || ''
      }
    })
  } else if (pendingQ) {
    const rawKey = String(answerKey || 'custom').trim()
    const isIdk = rawKey.toLowerCase() === 'idontknow'
    const normalizedKey = isIdk
      ? 'idontknow'
      : rawKey.toLowerCase() === 'custom'
        ? 'custom'
        : rawKey.toUpperCase()
    const matchedOpt = (Array.isArray(pendingQ.options) ? pendingQ.options : []).find(
      (o) => String(o.key || '').toUpperCase() === normalizedKey
    )
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'question_result',
      questionResult: {
        toolCallId: resolvedToolCallId || '',
        kind: pendingQ.kind || 'preference',
        badge:
          pendingQ.badge ||
          (pendingQ.kind === 'clarification' ? 'Spesifikasi Latihan' : 'Klarifikasi Preferensi'),
        prompt: pendingQ.prompt || '',
        options: Array.isArray(pendingQ.options) ? pendingQ.options : [],
        allowCustom: Boolean(pendingQ.allowCustom),
        showIDontKnow: Boolean(pendingQ.showIDontKnow),
        selectedKey: matchedOpt ? matchedOpt.key : isIdk ? 'idontknow' : 'custom',
        selectedText: cleanAnswer,
        correctKey: null,
        outcome: isIdk ? 'idontknow' : 'answered',
        explanation: ''
      }
    })
  } else {
    thread.uiMessages.push({
      id: generateId('msg'),
      role: 'user',
      badge: 'Jawaban',
      text: cleanAnswer
    })
  }

  if (resolvedToolCallId) {
    thread.llmHistory.push({
      role: 'tool',
      toolCallId: resolvedToolCallId,
      name: 'ask_user_question',
      result: {
        question: pendingQ?.prompt || '',
        kind: pendingQ?.kind || 'preference',
        selected_key: probingEval ? probingEval.selectedKey : answerKey,
        answer: cleanAnswer,
        is_idontknow: answerKey === 'idontknow',
        ...(probingEval
          ? {
              correct_key: probingEval.correctKey,
              evaluation_outcome: probingEval.outcome,
              is_correct: probingEval.outcome === 'correct'
            }
          : {})
      }
    })
  } else {
    thread.llmHistory.push({
      role: 'user',
      content: cleanAnswer
    })
  }

  thread.pendingQuestion = null
  await writeThread(workspacePath, thread)

  const acpAgent = await resolveActiveAcpAgent({ externalAgentId, model, thread })
  if (acpAgent) {
    const acpEvalNote =
      probingEval?.outcome === 'correct'
        ? ' (Evaluasi sistem: BENAR — sudah ditampilkan di kartu hasil UI)'
        : probingEval?.outcome === 'incorrect'
          ? ` (Evaluasi sistem: KURANG TEPAT, kunci benar: ${probingEval.correctKey} — sudah ditampilkan di kartu hasil UI)`
          : probingEval?.outcome === 'idontknow'
            ? probingEval.correctKey
              ? ` (Pelajar memilih "Saya belum tahu bagian ini", kunci benar: ${probingEval.correctKey} — sudah ditampilkan di kartu hasil UI)`
              : ' (Pelajar memilih "Saya belum tahu bagian ini")'
            : ''
    const acpAnswerPrompt = pendingQ?.prompt
      ? `Jawaban pelajar atas pertanyaan "${pendingQ.prompt}":\n${cleanAnswer}${acpEvalNote}`
      : `Jawaban pelajar: ${cleanAnswer}${acpEvalNote}`

    try {
      return await executeExternalAcpTurn({
        acpAgent,
        workspacePath,
        thread,
        promptText: acpAnswerPrompt,
        model,
        thinkingLevel,
        workspaceCallbacks,
        onProgress,
        onPermissionRequest,
        onAuthProgress
      })
    } catch (err) {
      const isAcpErr = err instanceof AcpError
      thread.pendingQuestion = pendingQ || null
      thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
      thread.uiMessages = thread.uiMessages.slice(0, prevUiLen)
      await writeThread(workspacePath, thread)

      return {
        ok: false,
        thread,
        error: {
          code: isAcpErr ? err.code : 'ACP_ERROR',
          agentId: isAcpErr ? err.agentId || acpAgent.id : acpAgent.id,
          provider: isAcpErr ? err.agentName || acpAgent.name : acpAgent.name,
          authMethods: isAcpErr && Array.isArray(err.authMethods) ? err.authMethods : [],
          message: err?.message || `Gagal memproses jawaban melalui ${acpAgent.name}.`,
          isRateLimit: false,
          needsSettings: isAcpErr ? err.needsSettings : true,
          retryPayload: {
            type: 'answer',
            toolCallId: resolvedToolCallId,
            answerText: cleanAnswer,
            answerKey
          }
        }
      }
    }
  }

  if (externalAgentId === null || externalAgentId === '') {
    thread.acpAgentId = null
  }

  const turnToken = registerChatTurnToken(thread.id)
  try {
    return await runAgentLoop({
      workspacePath,
      thread,
      model,
      thinkingLevel,
      workspaceCallbacks,
      onProgress,
      turnToken
    })
  } catch (err) {
    const aiErr =
      err instanceof AiServiceError
        ? err
        : new AiServiceError(err?.message || 'Terjadi kesalahan saat memproses jawaban.')

    thread.pendingQuestion = pendingQ || null
    thread.llmHistory = thread.llmHistory.slice(0, prevLlmLen)
    thread.uiMessages = thread.uiMessages.slice(0, prevUiLen)
    await writeThread(workspacePath, thread)
    if (aiErr.code === 'TURN_CANCELLED') {
      return {
        ok: true,
        cancelled: true,
        thread
      }
    }

    return {
      ok: false,
      thread,
      error: {
        code: aiErr.code,
        provider: aiErr.provider,
        message: aiErr.message,
        isRateLimit: aiErr.isRateLimit,
        needsSettings: aiErr.needsSettings,
        retryPayload: {
          type: 'answer',
          toolCallId: resolvedToolCallId,
          answerText: cleanAnswer,
          answerKey
        }
      }
    }
  } finally {
    releaseChatTurnToken(turnToken)
  }
}

export async function recordPermissionDecision({
  workspacePath,
  threadId,
  title = 'Konfirmasi Izin Agen',
  options = [],
  selectedOptionId = '',
  selectedLabel = '',
  outcome = 'selected'
} = {}) {
  if (!workspacePath || !threadId) return null
  const thread = await readThread(workspacePath, threadId)
  if (!thread) return null
  thread.uiMessages = Array.isArray(thread.uiMessages) ? thread.uiMessages : []
  thread.uiMessages.push({
    id: generateId('msg'),
    role: 'permission_result',
    permissionResult: {
      badge: 'Konfirmasi Izin',
      title: String(title || 'Konfirmasi Izin Agen').trim(),
      options: Array.isArray(options)
        ? options.map((o) => ({
            optionId: String(o?.optionId || ''),
            name: String(o?.name || o?.optionId || ''),
            kind: String(o?.kind || '')
          }))
        : [],
      selectedOptionId: String(selectedOptionId || ''),
      selectedLabel: String(
        selectedLabel || (outcome === 'cancelled' ? 'Dibatalkan' : 'Dipilih')
      ).trim(),
      outcome: outcome === 'cancelled' ? 'cancelled' : 'selected'
    }
  })
  await writeThread(workspacePath, thread)
  return thread
}

export async function confirmAndLinkTopicFromThread({
  workspacePath,
  threadId,
  fieldNameOverride = '',
  model,
  thinkingLevel,
  workspaceCallbacks
}) {
  if (!workspacePath || !threadId) {
    throw new Error('Parameter konfirmasi topik tidak valid.')
  }

  const thread = await readThread(workspacePath, threadId)
  if (!thread) {
    throw new Error('Thread percakapan tidak ditemukan.')
  }

  const plan = thread.proposedPlan
  const targetName = String(fieldNameOverride || plan?.fieldName || thread.title || '').trim()
  if (!targetName) {
    throw new Error('Nama bidang belum ditentukan.')
  }

  const createdRes = await workspaceCallbacks.createFieldWithNotes({
    workspacePath,
    fieldName: targetName,
    model: normalizeCloudModelName(
      (typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model) ||
        thread.model ||
        DEFAULT_CLOUD_MODEL
    ),
    thinkingLevel: thinkingLevel || thread.thinkingLevel || 'Medium',
    notes: [],
    roadmapPlan: plan || null
  })

  thread.topicName = createdRes.createdField
  thread.title = createdRes.createdField
  thread.mode = 'topic-linked'
  thread.pendingQuestion = null
  if (thread.acpAgentId) {
    thread.pendingAcpPlanConfirmed = createdRes.createdField
  }

  thread.uiMessages.push({
    id: generateId('msg'),
    role: 'assistant',
    steps: [
      {
        label: `Bidang "${createdRes.createdField}" dan roadmap pembelajaran dibuat`,
        status: 'done'
      }
    ],
    text: `Bidang **${createdRes.createdField}** beserta roadmap pembelajarannya telah dibuat (tanpa membuat folder maupun file catatan otomatis agar kamu dapat merangkum pemahamanmu sendiri). Kamu dapat membuka Roadmap untuk melihat subtopik dan mulai membuat catatan, atau melanjutkan diskusi di sini.`,
    createdTopicName: createdRes.createdField
  })

  thread.llmHistory.push({
    role: 'user',
    content: `[Sistem] Pelajar telah mengonfirmasi dan membuat bidang "${createdRes.createdField}" beserta roadmap pembelajarannya di workspace (tanpa catatan otomatis). Thread ini kini terhubung langsung dengan halaman topik "${createdRes.createdField}".`
  })
  thread.llmHistory.push({
    role: 'assistant',
    content: `Bidang ${createdRes.createdField} sudah berhasil dibuat dan ditautkan dengan percakapan ini. Silakan tanyakan materi atau bantuan belajar kapan saja.`
  })

  await writeThread(workspacePath, thread)

  return {
    ok: true,
    thread,
    createdField: createdRes.createdField,
    workspaceData: createdRes
  }
}

/**
 * Menjalankan satu putaran inferensi AI terstruktur (tanpa chat tools) untuk
 * pembuatan soal latihan, evaluasi jawaban, pembuatan latihan coding, dan review kode.
 * Mendukung Cloud Providers (Google/Anthropic/OpenAI), Local AI (Ollama/llama.cpp), dan External ACP Agent.
 * Mematuhi kebijakan Zero-Fallback: jika gagal, selalu melempar AiServiceError yang transparan.
 */
export async function runStructuredAiCompletion({
  workspacePath = null,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined,
  systemPrompt = '',
  userPrompt = ''
} = {}) {
  const cleanUserPrompt = String(userPrompt || '').trim()
  if (!cleanUserPrompt) {
    throw new AiServiceError('Prompt untuk AI tidak boleh kosong.', {
      code: 'EMPTY_PROMPT'
    })
  }

  const wsSettings = workspacePath ? await readWorkspaceSettingsCached(workspacePath) : null
  const wsDefaults = wsSettings?.aiDefaults || {}
  const resolvedModel = normalizeCloudModelName(
    (typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()) ||
      wsDefaults.model ||
      DEFAULT_CLOUD_MODEL
  )
  const resolvedThinking = thinkingLevel || wsDefaults.thinkingLevel || 'Medium'

  const acpAgent = await resolveActiveAcpAgent({
    externalAgentId,
    model,
    thread: null
  })

  if (acpAgent && workspacePath) {
    const acpEffectiveModel =
      acpAgent?.preferredModel ||
      (typeof model === 'string' && !model.toLowerCase().startsWith('acp:') && model.trim()) ||
      acpAgent?.modelsCatalog?.currentModelId ||
      resolvedModel
    const acpEffectiveThinking =
      acpAgent?.preferredThinkingLevel || resolvedThinking
    try {
      const acpRes = await runAcpPromptTurn({
        agentEntry: acpAgent,
        workspacePath,
        threadId: generateId('practice_acp'),
        existingSessionId: null,
        promptText: cleanUserPrompt,
        systemPreamble:
          String(systemPrompt || '') +
          '\n\nINSTRUKSI LINGKUNGAN: Jawab langsung sesuai format yang diminta dalam respons teks tanpa menjalankan perintah shell atau memodifikasi file workspace.',
        model: acpEffectiveModel,
        thinkingLevel: acpEffectiveThinking,
        mcpTools: [],
        allowNoteCreation: false
      })
      const text = String(acpRes?.text || '').trim()
      if (!text) {
        throw new AiServiceError(
          `Agen eksternal ${acpAgent.name} tidak mengembalikan respons yang dapat diproses.`,
          { code: 'EMPTY_RESPONSE', provider: acpAgent.name }
        )
      }
      return {
        text,
        provider: acpAgent.name,
        model: resolvedModel,
        usedExternalAgent: true
      }
    } catch (err) {
      if (err instanceof AiServiceError) throw err
      const isAcpErr = err instanceof AcpError || err?.name === 'AcpError'
      throw new AiServiceError(
        err?.message || `Gagal berkomunikasi dengan agen eksternal ${acpAgent.name}.`,
        {
          code: isAcpErr ? err.code || 'ACP_ERROR' : 'ACP_ERROR',
          provider: acpAgent.name,
          needsSettings: Boolean(err?.needsSettings)
        }
      )
    }
  }

  const response = await invokeProviderModel({
    modelDisplayName: resolvedModel,
    thinkingLevel: resolvedThinking,
    systemPrompt: String(systemPrompt || ''),
    llmHistory: [{ role: 'user', content: cleanUserPrompt }],
    tools: []
  })

  const text = String(response?.content || '').trim()
  if (!text) {
    throw new AiServiceError(
      'Model AI tidak mengembalikan konten jawaban. Silakan coba kembali atau periksa konfigurasi AI di Setelan.',
      { code: 'EMPTY_RESPONSE', needsSettings: true }
    )
  }

  return {
    text,
    provider: resolvedModel,
    model: resolvedModel,
    usedExternalAgent: false
  }
}

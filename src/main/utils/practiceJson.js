import { extname } from 'path'
import {
  normalizeQuestionTree,
  computeQuestionStats,
  normalizeCodingLanguageLabel,
  normalizeCodingMode,
  normalizeCodingLanguageMode,
  normalizeAllowedLanguages,
  normalizeBugIdentification,
  parseQuestionPracticeDocument,
  parseQuestionPracticeSummary,
  parseCodingPracticeDocument
} from '../practiceParser.js'

export const PRACTICE_JSON_SCHEMA_VERSION = 1
const MAX_CODING_FILES = 20

export function sanitizeCodingRelativeFileName(rawName = '') {
  const normalized = String(rawName || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+/g, '/')
  if (!normalized || normalized.length > 120) return ''
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.includes(':')) {
    return ''
  }
  const segments = normalized.split('/')
  if (
    segments.some(
      (seg) =>
        !seg ||
        seg === '.' ||
        seg === '..' ||
        seg.toLowerCase() === '.silicon' ||
        /[\x00-\x1f<>|"?*]/.test(seg)
    )
  ) {
    return ''
  }
  return segments.join('/')
}

export function normalizeCodingFiles(rawFiles = []) {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) return []
  const seen = new Set()
  const files = []

  for (const rawFile of rawFiles) {
    if (!rawFile || typeof rawFile !== 'object') continue
    const name = sanitizeCodingRelativeFileName(rawFile.name || rawFile.fileName || rawFile.path)
    if (!name) continue
    const dedupeKey = name.toLowerCase()
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    files.push({
      name,
      content: String(rawFile.content ?? rawFile.starterCode ?? '').replace(/\r\n/g, '\n'),
      readOnly: Boolean(rawFile.readOnly ?? rawFile.read_only ?? rawFile.locked),
      isEntry: Boolean(rawFile.isEntry ?? rawFile.is_entry ?? rawFile.entry)
    })

    if (files.length >= MAX_CODING_FILES) break
  }

  if (files.length > 0 && !files.some((file) => file.isEntry)) {
    const firstEditableIdx = files.findIndex((file) => !file.readOnly)
    files[firstEditableIdx !== -1 ? firstEditableIdx : 0].isEntry = true
  }

  return files
}

function stripBom(text) {
  return String(text || '').replace(/^\uFEFF/, '')
}

function parseJsonObjectStrict(rawJsonOrObj, errorMessage) {
  if (rawJsonOrObj && typeof rawJsonOrObj === 'object' && !Array.isArray(rawJsonOrObj)) {
    return rawJsonOrObj
  }
  const clean = stripBom(rawJsonOrObj).trim()
  if (!clean) {
    throw new Error(errorMessage)
  }
  const parsed = JSON.parse(clean)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(errorMessage)
  }
  return parsed
}

export function normalizePracticeMeta(rawMeta = {}, fallbackTitle = 'Latihan', defaultType = 'questions') {
  const src = rawMeta && typeof rawMeta === 'object' ? rawMeta : {}
  const cleanType =
    String(src.type || defaultType || 'questions').trim().toLowerCase() === 'coding'
      ? 'coding'
      : 'questions'

  const rawDiff = Number(src.difficulty)
  const difficulty = Number.isFinite(rawDiff) ? Math.min(10, Math.max(1, Math.round(rawDiff))) : 2

  const rawStatus = String(src.status || 'unanswered').trim().toLowerCase()
  const status = ['unanswered', 'attempted', 'solved'].includes(rawStatus) ? rawStatus : 'unanswered'

  const rawScore = src.score
  const score =
    rawScore !== null && rawScore !== undefined && rawScore !== '' && Number.isFinite(Number(rawScore))
      ? Number(rawScore)
      : null

  const rawAllowed = Array.isArray(src.allowed_languages)
    ? src.allowed_languages
    : Array.isArray(src.allowedLanguages)
      ? src.allowedLanguages
      : []

  const rawSourceNotes = Array.isArray(src.source_notes)
    ? src.source_notes
    : Array.isArray(src.sourceNotes)
      ? src.sourceNotes
      : []

  return {
    title: String(src.title || fallbackTitle || 'Latihan').trim() || fallbackTitle,
    type: cleanType,
    style: String(src.style || src.question_style || '').trim(),
    coding_mode: String(src.coding_mode || src.codingMode || '').trim(),
    language_mode: String(src.language_mode || src.languageMode || '').trim(),
    allowed_languages: [...new Set(rawAllowed.map((item) => String(item || '').trim()).filter(Boolean))],
    field: String(src.field || src.bidang || src.topic || '').trim(),
    subtopic: String(src.subtopic || '').trim(),
    language: String(src.language || '').trim(),
    difficulty,
    status,
    score,
    goal: String(src.goal || '').trim(),
    solution_file: String(src.solution_file || src.solutionFile || '').replace(/\\/g, '/').trim(),
    source_notes: [...new Set(rawSourceNotes.map((n) => String(n || '').trim()).filter(Boolean))],
    created_at: String(src.created_at || src.createdAt || '').trim(),
    last_submitted_at: String(src.last_submitted_at || src.lastSubmittedAt || '').trim()
  }
}

function normalizeStarterCodeByLanguage(rawMap, activeLang, fallbackStarterCode = '') {
  const map = {}
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const [k, v] of Object.entries(rawMap)) {
      const label = normalizeCodingLanguageLabel(k, '')
      if (label && typeof v === 'string') {
        map[label] = v
      }
    }
  }
  const cleanActive = normalizeCodingLanguageLabel(activeLang, 'Python')
  if (fallbackStarterCode && !map[cleanActive]) {
    map[cleanActive] = String(fallbackStarterCode)
  }
  return map
}

function normalizeCodingTestCases(rawCases) {
  if (!Array.isArray(rawCases)) return []
  return rawCases.map((tc, idx) => ({
    id: String(tc?.id || `tc_${idx + 1}`),
    description: String(tc?.description || tc?.name || `Kasus Uji ${idx + 1}`),
    input: String(tc?.input ?? ''),
    expectedOutput: String(tc?.expectedOutput ?? tc?.expected_output ?? ''),
    isHidden: Boolean(tc?.isHidden ?? tc?.is_hidden)
  }))
}

export function serializeQuestionPracticeData({ meta = {}, question = {} }) {
  const cleanMeta = normalizePracticeMeta(meta, meta?.title || 'Latihan Soal', 'questions')
  const normQ = normalizeQuestionTree(question, cleanMeta.field, cleanMeta.difficulty)
  const stats = computeQuestionStats(normQ)

  const computedStatus =
    stats.totalParts > 0 && stats.correctParts === stats.totalParts
      ? 'solved'
      : stats.answeredParts > 0
        ? 'attempted'
        : 'unanswered'

  const score =
    stats.totalParts > 0 && stats.answeredParts > 0
      ? Math.round((stats.correctParts / stats.totalParts) * 100)
      : null

  return {
    schemaVersion: PRACTICE_JSON_SCHEMA_VERSION,
    kind: 'questions',
    meta: {
      title: cleanMeta.title,
      type: 'questions',
      style: normQ.style,
      field: cleanMeta.field,
      subtopic: cleanMeta.subtopic,
      language: cleanMeta.language,
      difficulty: normQ.difficulty || cleanMeta.difficulty,
      status: computedStatus,
      score,
      goal: cleanMeta.goal,
      source_notes: cleanMeta.source_notes,
      created_at: cleanMeta.created_at,
      last_submitted_at: cleanMeta.last_submitted_at
    },
    question: normQ
  }
}

export function serializeQuestionPracticeJson(doc = {}) {
  return `${JSON.stringify(serializeQuestionPracticeData(doc), null, 2)}\n`
}

export function parseQuestionPracticeJson(rawJsonOrObj, fallbackTitle = 'Latihan Soal') {
  const parsed = parseJsonObjectStrict(rawJsonOrObj, 'Format JSON latihan soal tidak valid.')
  const meta = normalizePracticeMeta(parsed.meta || parsed, fallbackTitle, 'questions')
  const rawQuestion =
    parsed.question && typeof parsed.question === 'object' && !Array.isArray(parsed.question)
      ? { ...parsed.question }
      : { ...parsed }

  if (!rawQuestion.style && meta.style) {
    rawQuestion.style = meta.style
  }

  const question = normalizeQuestionTree(rawQuestion, meta.field, meta.difficulty)
  const stats = computeQuestionStats(question)

  const computedStatus =
    stats.totalParts > 0 && stats.correctParts === stats.totalParts
      ? 'solved'
      : stats.answeredParts > 0
        ? 'attempted'
        : meta.status || 'unanswered'

  const computedScore =
    stats.totalParts > 0 && stats.answeredParts > 0
      ? Math.round((stats.correctParts / stats.totalParts) * 100)
      : meta.score

  return {
    meta: {
      ...meta,
      type: 'questions',
      style: question.style,
      status: computedStatus,
      score: computedScore
    },
    question,
    stats
  }
}

export function parseQuestionPracticeSummaryJson(rawJsonOrObj, fallbackTitle = 'Latihan Soal') {
  const parsed = parseQuestionPracticeJson(rawJsonOrObj, fallbackTitle)
  return {
    meta: parsed.meta,
    style: parsed.question.style,
    stats: parsed.stats
  }
}

export function serializeCodingPracticeData({ meta = {}, descriptionMarkdown = '', spec = {} }) {
  const cleanMeta = normalizePracticeMeta(meta, meta?.title || 'Latihan Coding', 'coding')
  const rawSpec = spec && typeof spec === 'object' ? spec : {}

  const codingMode = normalizeCodingMode(
    rawSpec.codingMode || rawSpec.coding_mode || cleanMeta.coding_mode || 'implementation'
  )
  const rawAllowed = Array.isArray(rawSpec.allowedLanguages)
    ? rawSpec.allowedLanguages
    : Array.isArray(rawSpec.allowed_languages)
      ? rawSpec.allowed_languages
      : cleanMeta.allowed_languages
  const languageMode = normalizeCodingLanguageMode(
    rawSpec.languageMode || rawSpec.language_mode || cleanMeta.language_mode,
    codingMode,
    rawAllowed
  )
  const activeLanguage = normalizeCodingLanguageLabel(
    rawSpec.language || cleanMeta.language || 'Python',
    'Python'
  )
  const allowedLanguages =
    languageMode === 'free' ? [] : normalizeAllowedLanguages(rawAllowed, activeLanguage)
  const resolvedLanguage =
    languageMode === 'restricted' && allowedLanguages.length > 0 && !allowedLanguages.includes(activeLanguage)
      ? allowedLanguages[0]
      : activeLanguage

  const starterCode = String(rawSpec.starterCode || '')
  const starterCodeByLanguage = normalizeStarterCodeByLanguage(
    rawSpec.starterCodeByLanguage || rawSpec.starter_code_by_language,
    resolvedLanguage,
    starterCode
  )
  const bugIdentification = normalizeBugIdentification(
    rawSpec.bugIdentification || rawSpec.bug_identification,
    codingMode
  )

  const files = normalizeCodingFiles(rawSpec.files)

  const cleanSpec = {
    codingMode,
    languageMode,
    allowedLanguages,
    language: resolvedLanguage,
    starterCode: starterCode || starterCodeByLanguage[resolvedLanguage] || '',
    starterCodeByLanguage,
    ...(files.length > 0 ? { files } : {}),
    bugIdentification,
    testCases: normalizeCodingTestCases(rawSpec.testCases),
    hints: Array.isArray(rawSpec.hints)
      ? rawSpec.hints.map((h) => String(h || '').trim()).filter(Boolean)
      : [],
    lastRun: rawSpec.lastRun || null,
    lastReview: rawSpec.lastReview || null
  }

  return {
    schemaVersion: PRACTICE_JSON_SCHEMA_VERSION,
    kind: 'coding',
    meta: {
      title: cleanMeta.title,
      type: 'coding',
      coding_mode: codingMode,
      language_mode: languageMode,
      allowed_languages: allowedLanguages,
      field: cleanMeta.field,
      subtopic: cleanMeta.subtopic,
      language: resolvedLanguage,
      difficulty: cleanMeta.difficulty,
      status: cleanMeta.status,
      score: cleanMeta.score,
      goal: cleanMeta.goal,
      solution_file: cleanMeta.solution_file,
      source_notes: cleanMeta.source_notes,
      created_at: cleanMeta.created_at,
      last_submitted_at: cleanMeta.last_submitted_at
    },
    descriptionMarkdown: String(descriptionMarkdown || '').replace(/\r\n/g, '\n').trim(),
    spec: cleanSpec
  }
}

export function serializeCodingPracticeJson(doc = {}) {
  return `${JSON.stringify(serializeCodingPracticeData(doc), null, 2)}\n`
}

export function parseCodingPracticeJson(rawJsonOrObj, fallbackTitle = 'Latihan Coding') {
  const parsed = parseJsonObjectStrict(rawJsonOrObj, 'Format JSON latihan coding tidak valid.')
  const normalized = serializeCodingPracticeData({
    meta: normalizePracticeMeta(parsed.meta || parsed, fallbackTitle, 'coding'),
    descriptionMarkdown: parsed.descriptionMarkdown ?? parsed.description_markdown ?? '',
    spec: parsed.spec && typeof parsed.spec === 'object' ? parsed.spec : parsed
  })

  return {
    meta: normalized.meta,
    descriptionMarkdown: normalized.descriptionMarkdown,
    spec: normalized.spec
  }
}

export function isJsonPracticeContent(rawContent = '', filePath = '') {
  if (filePath && extname(String(filePath)).toLowerCase() === '.json') {
    return true
  }
  const clean = stripBom(rawContent).trim()
  return clean.startsWith('{')
}

export function parseQuestionPracticeAuto(rawContent = '', fallbackTitle = 'Latihan Soal', filePath = '') {
  if (isJsonPracticeContent(rawContent, filePath)) {
    return parseQuestionPracticeJson(rawContent, fallbackTitle)
  }
  return parseQuestionPracticeDocument(rawContent, fallbackTitle)
}

export function parseQuestionPracticeSummaryAuto(rawContent = '', fallbackTitle = 'Latihan Soal', filePath = '') {
  if (isJsonPracticeContent(rawContent, filePath)) {
    return parseQuestionPracticeSummaryJson(rawContent, fallbackTitle)
  }
  return parseQuestionPracticeSummary(rawContent, fallbackTitle)
}

export function parseCodingPracticeAuto(rawContent = '', fallbackTitle = 'Latihan Coding', filePath = '') {
  if (isJsonPracticeContent(rawContent, filePath)) {
    return parseCodingPracticeJson(rawContent, fallbackTitle)
  }
  return parseCodingPracticeDocument(rawContent, fallbackTitle)
}

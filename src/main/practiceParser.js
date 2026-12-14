/**
 * Normalizer domain & parser kompatibilitas legacy Markdown untuk Latihan Soal dan Latihan Coding.
 * Penyimpanan aktif menggunakan JSON terstruktur (`src/main/utils/practiceJson.js`).
 *
 * Latihan Soal (1 berkas = 1 soal tunggal):
 * - Gaya soal `to_the_point` maupun `long_form` dengan `sub_questions` rekursif (a -> i -> 1 -> ...)
 * - 4 tipe jawaban: `multiple_choice` (5 opsi A-E), `numeric`, `short_text`, `markdown_text`
 *
 * Latihan Coding:
 * - Mode `implementation` & `debugging` (dengan gerbang `bugIdentification`)
 * - Mode bahasa `restricted` maupun `free`
 */

import { unquoteYaml, parseSimpleYaml } from './utils/yamlLite.js'

export { parseSimpleYaml }

// =============================================================================
// LABEL & NORMALISASI POHON SOAL REKURSIF + 4 TIPE JAWABAN
// =============================================================================

const ROMAN_LOWER = [
  'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
  'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'
]

function indexToLowerAlpha(index) {
  let n = Math.max(0, Number(index) || 0)
  let out = ''
  do {
    out = String.fromCharCode(97 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

function indexToUpperAlpha(index) {
  let n = Math.max(0, Number(index) || 0)
  let out = ''
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

/**
 * Menghasilkan label bawaan per lapis sub-soal:
 * - Lapis 1: a, b, c, ...
 * - Lapis 2: i, ii, iii, iv, ...
 * - Lapis 3: 1, 2, 3, ...
 * - Lapis 4+: (a), (b), (c), ...
 */
export function getSubQuestionLabel(depth = 1, index = 0) {
  const idx = Math.max(0, Math.floor(Number(index) || 0))
  if (depth <= 1) return indexToLowerAlpha(idx)
  if (depth === 2) return ROMAN_LOWER[idx] || String(idx + 1)
  if (depth === 3) return String(idx + 1)
  return `(${indexToLowerAlpha(idx)})`
}

export function normalizeAnswerType(rawType) {
  const t = String(rawType || '').trim().toLowerCase()
  if (['multiple_choice', 'mc', 'mcq', 'pilihan_ganda', 'pilihan ganda'].includes(t)) {
    return 'multiple_choice'
  }
  if (['numeric', 'number', 'bilangan', 'isian_bilangan', 'angka'].includes(t)) {
    return 'numeric'
  }
  if (['short_text', 'short', 'short_answer', 'isian_singkat', 'singkat'].includes(t)) {
    return 'short_text'
  }
  if (['markdown_text', 'markdown', 'text', 'teks', 'essay', 'long_text', 'uraian'].includes(t)) {
    return 'markdown_text'
  }
  return 'short_text'
}

function normalizeAnswerStatus(rawStatus) {
  const s = String(rawStatus || 'unanswered').trim().toLowerCase()
  if (s === 'correct' || s === 'incorrect') return s
  // Status lama `idontknow` tidak lagi didukung -> reset ke `unanswered` agar pelajar bisa menjawab
  return 'unanswered'
}

export function normalizeMultipleChoiceOptionsMap(rawOpts) {
  const options = {}
  const assignOpt = (rawKey, rawVal, fallbackIdx) => {
    const text = String(rawVal ?? '').trim()
    if (!text) return
    let key = String(rawKey || indexToUpperAlpha(fallbackIdx)).trim()
    if (/^[a-z]+$/.test(key)) key = key.toUpperCase()
    if (!key) key = indexToUpperAlpha(fallbackIdx)
    let nextIdx = fallbackIdx
    while (options[key] !== undefined) {
      nextIdx += 1
      key = indexToUpperAlpha(nextIdx)
    }
    options[key] = text
  }

  if (Array.isArray(rawOpts)) {
    rawOpts.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        assignOpt(
          item.key || item.code || item.id,
          item.title ?? item.label ?? item.text ?? item.value,
          idx
        )
      } else if (typeof item === 'string') {
        assignOpt(indexToUpperAlpha(idx), item, idx)
      }
    })
  } else if (rawOpts && typeof rawOpts === 'object') {
    let idx = 0
    for (const [k, v] of Object.entries(rawOpts)) {
      if (v && typeof v === 'object') {
        assignOpt(v.key || k, v.title ?? v.label ?? v.text ?? v.value, idx)
      } else {
        assignOpt(k, v, idx)
      }
      idx += 1
    }
  }
  return options
}

export function normalizeAnswer(rawAns) {
  if (!rawAns || typeof rawAns !== 'object') return null

  const type = normalizeAnswerType(rawAns.type)
  const status = normalizeAnswerStatus(rawAns.status)
  const explanation = String(rawAns.explanation ?? '').trim()
  const workingProcess = String(rawAns.working_process ?? rawAns.workingProcess ?? '')
    .replace(/\r\n/g, '\n')
    .trim()

  if (type === 'multiple_choice') {
    const options = normalizeMultipleChoiceOptionsMap(rawAns.options)
    const rawSelected = rawAns.selected === null || rawAns.selected === undefined ? null : String(rawAns.selected).trim()
    const cleanSelected =
      rawSelected && rawSelected.toLowerCase() !== 'idontknow'
        ? rawSelected.toUpperCase()
        : null
    return {
      type: 'multiple_choice',
      status: cleanSelected ? status : 'unanswered',
      selected: cleanSelected,
      options,
      ...(cleanSelected && workingProcess ? { working_process: workingProcess } : {}),
      explanation: cleanSelected ? explanation : ''
    }
  }

  if (type === 'numeric') {
    const rawVal = rawAns.value
    let cleanVal = null
    if (rawVal !== null && rawVal !== undefined && String(rawVal).trim() !== '' && String(rawVal).trim().toLowerCase() !== 'idontknow') {
      const strVal = String(rawVal).trim()
      const num = Number(strVal)
      cleanVal = Number.isFinite(num) && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(strVal) ? num : strVal
    }
    return {
      type: 'numeric',
      status: cleanVal !== null ? status : 'unanswered',
      hint: String(rawAns.hint ?? '').trim(),
      value: cleanVal,
      ...(cleanVal !== null && workingProcess ? { working_process: workingProcess } : {}),
      explanation: cleanVal !== null ? explanation : ''
    }
  }

  if (type === 'short_text') {
    const cleanVal = String(rawAns.value ?? '').trim()
    return {
      type: 'short_text',
      status: cleanVal ? status : 'unanswered',
      hint: String(rawAns.hint ?? '').trim(),
      value: cleanVal,
      ...(cleanVal && workingProcess ? { working_process: workingProcess } : {}),
      explanation: cleanVal ? explanation : ''
    }
  }

  // markdown_text
  const cleanVal = String(rawAns.value ?? '').replace(/\r\n/g, '\n').trimEnd()
  return {
    type: 'markdown_text',
    status: cleanVal.trim() ? status : 'unanswered',
    hint: String(rawAns.hint ?? '').trim(),
    value: cleanVal,
    explanation: cleanVal.trim() ? explanation : ''
  }
}

function normalizeSubQuestionsList(rawList, depth = 1, parentId = '') {
  if (!Array.isArray(rawList) || rawList.length === 0) return []
  const usedIds = new Set()
  const out = []

  rawList.forEach((rawNode, idx) => {
    if (!rawNode || typeof rawNode !== 'object') return

    const fallbackLabel = getSubQuestionLabel(depth, out.length)
    const rawLabel = String(rawNode.label ?? '').trim()
    const label = rawLabel || fallbackLabel

    const safeSegment = label.replace(/[^a-zA-Z0-9_-]/g, '') || String(out.length + 1)
    let id = parentId ? `${parentId}.${safeSegment}` : safeSegment
    while (usedIds.has(id)) {
      id = `${id}_${idx + 1}`
    }
    usedIds.add(id)

    const prompt = String(rawNode.prompt ?? rawNode.question ?? '').replace(/\r\n/g, '\n').trim()

    // Dukungan legacy: jika sub-node punya `answers: [...]`
    let directAnswer = rawNode.answer ? normalizeAnswer(rawNode.answer) : null
    let nestedRaw = Array.isArray(rawNode.sub_questions)
      ? rawNode.sub_questions
      : Array.isArray(rawNode.subQuestions)
        ? rawNode.subQuestions
        : []

    if (!directAnswer && Array.isArray(rawNode.answers) && rawNode.answers.length > 0) {
      if (rawNode.answers.length === 1 && nestedRaw.length === 0) {
        directAnswer = normalizeAnswer(rawNode.answers[0])
      } else {
        nestedRaw = [
          ...nestedRaw,
          ...rawNode.answers.map((ans) => ({
            prompt: '',
            answer: ans
          }))
        ]
      }
    }

    const subQuestions = normalizeSubQuestionsList(nestedRaw, depth + 1, id)

    if (!prompt && !directAnswer && subQuestions.length === 0) return

    out.push({
      id,
      label,
      prompt,
      answer: directAnswer,
      sub_questions: subQuestions
    })
  })

  return out
}

/**
 * Menormalisasi satu objek soal menjadi struktur pohon soal tunggal yang konsisten
 */
export function normalizeQuestionTree(rawQuestion = {}, fallbackField = '', fallbackDifficulty = 2) {
  const diffNum = Number(rawQuestion?.difficulty)
  const difficulty = Number.isFinite(diffNum)
    ? Math.min(10, Math.max(1, Math.round(diffNum)))
    : Math.min(10, Math.max(1, Math.round(Number(fallbackDifficulty) || 2)))

  const field = String(rawQuestion?.field || rawQuestion?.topic || rawQuestion?.bidang || fallbackField || '').trim()
  const prompt = String(rawQuestion?.prompt ?? rawQuestion?.question ?? '').replace(/\r\n/g, '\n').trim()

  let directAnswer = rawQuestion?.answer ? normalizeAnswer(rawQuestion.answer) : null
  let rawSubs = Array.isArray(rawQuestion?.sub_questions)
    ? rawQuestion.sub_questions
    : Array.isArray(rawQuestion?.subQuestions)
      ? rawQuestion.subQuestions
      : []

  // Kompatibilitas dengan format lama `answers: [...]`
  if (!directAnswer && Array.isArray(rawQuestion?.answers) && rawQuestion.answers.length > 0) {
    if (rawQuestion.answers.length === 1 && rawSubs.length === 0) {
      directAnswer = normalizeAnswer(rawQuestion.answers[0])
    } else {
      rawSubs = [
        ...rawSubs,
        ...rawQuestion.answers.map((ans) => ({
          prompt: '',
          answer: ans
        }))
      ]
    }
  }

  const subQuestions = normalizeSubQuestionsList(rawSubs, 1, '')

  const rawStyle = String(rawQuestion?.style || '').trim().toLowerCase()
  let style = 'to_the_point'
  if (rawStyle === 'long_form' || rawStyle === 'long' || rawStyle === 'teks_panjang') {
    style = 'long_form'
  } else if (rawStyle === 'to_the_point' || rawStyle === 'direct' || rawStyle === 'langsung') {
    style = subQuestions.length > 0 ? 'long_form' : 'to_the_point'
  } else {
    style = subQuestions.length > 0 || prompt.length > 320 || prompt.includes('\n\n')
      ? 'long_form'
      : 'to_the_point'
  }

  return {
    id: 'root',
    difficulty,
    field,
    style,
    prompt,
    answer: directAnswer,
    sub_questions: subQuestions
  }
}

/**
 * Mengembalikan daftar flat seluruh node yang memiliki komponen `answer` (urutan depth-first pre-order)
 */
export function flattenAnswerTargets(question = {}) {
  const targets = []
  const rootPrompt = String(question?.prompt || '').trim()

  if (question?.answer) {
    targets.push({
      targetId: 'root',
      label: '',
      fullLabel: '',
      pathLabels: [],
      depth: 0,
      prompt: rootPrompt,
      contextChain: [],
      answer: question.answer
    })
  }

  function walk(nodes, depth, pathLabels, ancestors) {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const nextLabels = [...pathLabels, node.label || '']
      const fullLabel = nextLabels.filter(Boolean).join('.')
      const nodePrompt = String(node.prompt || '').trim()

      if (node.answer) {
        targets.push({
          targetId: node.id,
          label: node.label || '',
          fullLabel,
          pathLabels: nextLabels,
          depth,
          prompt: nodePrompt,
          contextChain: ancestors,
          answer: node.answer
        })
      }

      if (Array.isArray(node.sub_questions) && node.sub_questions.length > 0) {
        const nextAncestors = nodePrompt
          ? [...ancestors, { label: fullLabel, prompt: nodePrompt }]
          : ancestors
        walk(node.sub_questions, depth + 1, nextLabels, nextAncestors)
      }
    }
  }

  const rootAncestors = rootPrompt ? [{ label: 'Soal Utama', prompt: rootPrompt }] : []
  walk(question?.sub_questions || [], 1, [], rootAncestors)
  return targets
}

/**
 * Menghitung statistik ringkas pohon soal tunggal
 */
export function computeQuestionStats(question = {}) {
  let totalParts = 0
  let answeredParts = 0
  let correctParts = 0
  let incorrectParts = 0
  let subQuestionCount = 0
  let maxDepth = 0
  const answerTypeSet = new Set()

  const recordAnswer = (ans) => {
    if (!ans) return
    totalParts += 1
    if (ans.type) answerTypeSet.add(ans.type)
    if (ans.status && ans.status !== 'unanswered') {
      answeredParts += 1
      if (ans.status === 'correct') correctParts += 1
      else if (ans.status === 'incorrect') incorrectParts += 1
    }
  }

  if (question?.answer) {
    recordAnswer(question.answer)
  }

  function walk(nodes, depth) {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      subQuestionCount += 1
      if (depth > maxDepth) maxDepth = depth
      if (node.answer) recordAnswer(node.answer)
      if (Array.isArray(node.sub_questions) && node.sub_questions.length > 0) {
        walk(node.sub_questions, depth + 1)
      }
    }
  }

  walk(question?.sub_questions || [], 1)

  return {
    totalParts,
    answeredParts,
    correctParts,
    incorrectParts,
    subQuestionCount,
    maxDepth,
    answerTypes: [...answerTypeSet]
  }
}

/**
 * Memperbarui `answer` pada node-node tertentu secara immutable berdasarkan targetId
 */
export function updateQuestionTreeAnswers(question, updater) {
  if (!question || typeof question !== 'object') return question

  function walkSubs(nodes) {
    return (Array.isArray(nodes) ? nodes : []).map((node) => ({
      ...node,
      answer: node.answer ? updater(node.id, node.answer, node) : null,
      sub_questions: walkSubs(node.sub_questions)
    }))
  }

  return {
    ...question,
    answer: question.answer ? updater('root', question.answer, question) : null,
    sub_questions: walkSubs(question.sub_questions)
  }
}

// =============================================================================
// NORMALISASI LATIHAN CODING (MODE, RESTRIKSI BAHASA, & IDENTIFIKASI BUG)
// =============================================================================

const CANONICAL_CODING_LANGUAGES = {
  python: 'Python',
  py: 'Python',
  python3: 'Python',
  javascript: 'JavaScript',
  js: 'JavaScript',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  'c++': 'C++',
  cpp: 'C++',
  c: 'C',
  go: 'Go',
  golang: 'Go',
  java: 'Java',
  rust: 'Rust',
  rs: 'Rust'
}

export function normalizeCodingLanguageLabel(rawLang, fallback = 'Python') {
  const key = String(rawLang || '').trim().toLowerCase()
  return CANONICAL_CODING_LANGUAGES[key] || fallback
}

export function normalizeCodingMode(rawMode) {
  const key = String(rawMode || '').trim().toLowerCase()
  if (['debugging', 'debug', 'bugfix', 'bug_fix', 'bug-fix', 'perbaikan_bug'].includes(key)) {
    return 'debugging'
  }
  return 'implementation'
}

export function normalizeCodingLanguageMode(rawMode, codingMode = 'implementation', allowedLanguages = []) {
  const key = String(rawMode || '').trim().toLowerCase()
  if (['free', 'bebas', 'any', 'unrestricted', 'flexible'].includes(key)) {
    // Debugging membawa kode bermasalah pada bahasa tertentu kecuali secara eksplisit diberi template multi-bahasa
    return codingMode === 'debugging' ? 'restricted' : 'free'
  }
  if (['restricted', 'terbatas', 'dibatasi', 'locked', 'fixed', 'specific'].includes(key)) {
    return 'restricted'
  }
  if (codingMode === 'debugging') return 'restricted'
  if (Array.isArray(allowedLanguages) && allowedLanguages.length > 0) return 'restricted'
  return 'restricted'
}

export function normalizeAllowedLanguages(rawList, fallbackLang = 'Python') {
  const arr = Array.isArray(rawList) ? rawList : []
  const out = []
  const seen = new Set()
  for (const item of arr) {
    const label = normalizeCodingLanguageLabel(item, '')
    if (label && !seen.has(label)) {
      seen.add(label)
      out.push(label)
    }
  }
  if (out.length === 0 && fallbackLang) {
    out.push(normalizeCodingLanguageLabel(fallbackLang, 'Python'))
  }
  return out
}

export function normalizeBugIdentification(rawBugId, codingMode = 'implementation') {
  if (codingMode !== 'debugging') return null
  if (!rawBugId || typeof rawBugId !== 'object') {
    return {
      enabled: true,
      type: 'markdown_text',
      prompt: 'Identifikasi akar penyebab bug pada kode di sebelah kanan dan jelaskan mengapa kode tersebut gagal memenuhi spesifikasi.',
      options: {},
      hint: 'Amati alur logika, kondisi batas, dan hasil eksekusi test case sebelum mulai mengedit kode.',
      status: 'unanswered',
      selected: null,
      studentAnswer: '',
      explanation: '',
      unlocked: false,
      evaluatedAt: ''
    }
  }

  const enabled = rawBugId.enabled !== false
  const rawType = String(rawBugId.type || 'markdown_text').trim().toLowerCase()
  const type = rawType === 'multiple_choice' || rawType === 'mc' || rawType === 'mcq'
    ? 'multiple_choice'
    : rawType === 'short_text' || rawType === 'short'
      ? 'short_text'
      : 'markdown_text'

  const options = type === 'multiple_choice'
    ? normalizeMultipleChoiceOptionsMap(rawBugId.options)
    : {}
  const effectiveType = type === 'multiple_choice' && Object.keys(options).length >= 2
    ? 'multiple_choice'
    : type === 'multiple_choice'
      ? 'markdown_text'
      : type

  const status = normalizeAnswerStatus(rawBugId.status)
  const rawSelected = rawBugId.selected === null || rawBugId.selected === undefined
    ? null
    : String(rawBugId.selected).trim().toUpperCase()
  const selected = effectiveType === 'multiple_choice' && rawSelected && rawSelected !== 'IDONTKNOW'
    ? rawSelected
    : null
  const studentAnswer = String(rawBugId.studentAnswer ?? rawBugId.student_answer ?? rawBugId.value ?? '').replace(/\r\n/g, '\n')
  const unlocked = !enabled || Boolean(rawBugId.unlocked) || status === 'correct'

  return {
    enabled,
    type: effectiveType,
    prompt:
      String(rawBugId.prompt || '').replace(/\r\n/g, '\n').trim() ||
      'Identifikasi akar penyebab bug pada kode di sebelah kanan dan jelaskan mengapa kode tersebut gagal memenuhi spesifikasi.',
    options: effectiveType === 'multiple_choice' ? options : {},
    hint: String(rawBugId.hint || '').trim(),
    status,
    selected,
    studentAnswer,
    explanation: String(rawBugId.explanation || '').trim(),
    unlocked,
    evaluatedAt: String(rawBugId.evaluatedAt || rawBugId.evaluated_at || '').trim()
  }
}

// =============================================================================
// FRONTMATTER PARSER (KOMPATIBILITAS LEGACY MARKDOWN)
// =============================================================================

export function parsePracticeFrontmatter(rawMarkdown = '', fallbackTitle = 'Latihan') {
  const normalized = String(rawMarkdown || '').replace(/\r\n/g, '\n')
  const meta = {
    title: fallbackTitle,
    type: 'questions', // 'questions' | 'coding'
    style: '', // 'to_the_point' | 'long_form'
    coding_mode: '', // 'implementation' | 'debugging'
    language_mode: '', // 'restricted' | 'free'
    allowed_languages: [],
    field: '',
    subtopic: '',
    language: '',
    difficulty: 2,
    status: 'unanswered', // 'unanswered' | 'attempted' | 'solved'
    score: null,
    goal: '',
    solution_file: '',
    source_notes: [],
    created_at: '',
    last_submitted_at: ''
  }

  let body = normalized
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)

  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = normalized.slice(fmMatch[0].length).replace(/^\n+/, '')

    const lines = fmBlock.split('\n')
    let activeListKey = null

    for (const line of lines) {
      if (!line.trim()) continue

      const listItemMatch = line.match(/^\s+-\s*(.+?)\s*$/)
      if (listItemMatch && activeListKey) {
        const val = unquoteYaml(listItemMatch[1])
        if (val !== null && activeListKey === 'source_notes') {
          meta.source_notes.push(String(val))
        } else if (val !== null && activeListKey === 'allowed_languages') {
          meta.allowed_languages.push(String(val))
        }
        continue
      }

      const inlineArrayMatch = line.match(/^([a-zA-Z0-9_-]+):\s*\[(.*)\]\s*$/)
      if (inlineArrayMatch) {
        const key = inlineArrayMatch[1].toLowerCase()
        const rawItems = inlineArrayMatch[2].trim()
        if (key === 'source_notes' && rawItems) {
          meta.source_notes = rawItems
            .split(',')
            .map((s) => unquoteYaml(s))
            .filter((v) => v !== null && String(v).trim() !== '')
            .map(String)
        } else if (key === 'allowed_languages' && rawItems) {
          meta.allowed_languages = rawItems
            .split(',')
            .map((s) => unquoteYaml(s))
            .filter((v) => v !== null && String(v).trim() !== '')
            .map(String)
        }
        activeListKey = null
        continue
      }

      const keyOnlyMatch = line.match(/^([a-zA-Z0-9_-]+):\s*$/)
      if (keyOnlyMatch) {
        activeListKey = keyOnlyMatch[1].toLowerCase()
        continue
      }

      const kvMatch = line.match(/^([a-zA-Z0-9_-]+):\s*(.+?)\s*$/)
      if (kvMatch) {
        activeListKey = null
        const key = kvMatch[1].toLowerCase()
        const rawVal = kvMatch[2]
        const val = unquoteYaml(rawVal)

        if (key === 'title' && val) meta.title = String(val)
        else if (key === 'type' && val) meta.type = String(val)
        else if (key === 'style' && val) meta.style = String(val)
        else if ((key === 'coding_mode' || key === 'codingmode') && val) meta.coding_mode = String(val)
        else if ((key === 'language_mode' || key === 'languagemode') && val) meta.language_mode = String(val)
        else if ((key === 'field' || key === 'bidang' || key === 'topic') && val !== null) {
          meta.field = String(val)
        } else if (key === 'subtopic' && val !== null) meta.subtopic = String(val)
        else if (key === 'language' && val !== null) meta.language = String(val)
        else if (key === 'difficulty' && val !== null) {
          const n = Number(val)
          if (Number.isFinite(n)) meta.difficulty = Math.min(10, Math.max(1, Math.round(n)))
        } else if (key === 'status' && val) {
          const s = String(val).toLowerCase()
          if (['unanswered', 'attempted', 'solved'].includes(s)) meta.status = s
        } else if (key === 'score' && val !== null) {
          const n = Number(val)
          if (Number.isFinite(n)) meta.score = n
        } else if (key === 'goal' && val !== null) meta.goal = String(val)
        else if (key === 'solution_file' && val !== null) meta.solution_file = String(val)
        else if (key === 'created_at' && val !== null) meta.created_at = String(val)
        else if (key === 'last_submitted_at' && val !== null) meta.last_submitted_at = String(val)
      }
    }
  }

  return { meta, body }
}

// =============================================================================
// LEGACY MARKDOWN QUESTION PARSER (UNTUK MIGRASI BERKAS LAMA)
// =============================================================================

/**
 * Mem-parsing dokumen Latihan Soal format Markdown lama untuk migrasi ke JSON.
 */
export function parseQuestionPracticeDocument(rawMarkdown = '', fallbackTitle = 'Latihan Soal') {
  const { meta, body } = parsePracticeFrontmatter(rawMarkdown, fallbackTitle)
  const normalizedBody = String(body || '').replace(/\r\n/g, '\n')
  const blockRegex = /(?:^|\n)(~{3,}|`{3,})question[ \t]*\n([\s\S]*?)\n\1(?=\n|$)/g

  const blocks = []
  const introSegments = []
  let lastIdx = 0
  let match
  while ((match = blockRegex.exec(normalizedBody)) !== null) {
    const before = normalizedBody.slice(lastIdx, match.index).trim()
    if (before) introSegments.push(before)
    blocks.push(parseSimpleYaml(match[2]))
    lastIdx = match.index + match[0].length
  }

  const tail = normalizedBody.slice(lastIdx).trim()
  if (tail && blocks.length === 0) {
    introSegments.push(tail)
  }

  const introMarkdown = introSegments.join('\n\n').trim()
  let question = null

  if (blocks.length === 1) {
    const rawSingle = { ...blocks[0] }
    // Jika ada introMarkdown terpisah di atas blok dan prompt utama kosong, gabungkan
    if (introMarkdown && !String(rawSingle.prompt || '').trim()) {
      rawSingle.prompt = introMarkdown
    } else if (introMarkdown && String(rawSingle.prompt || '').trim()) {
      rawSingle.prompt = `${introMarkdown}\n\n${String(rawSingle.prompt).trim()}`
    }
    if (!rawSingle.style && meta.style) {
      rawSingle.style = meta.style
    }
    question = normalizeQuestionTree(rawSingle, meta.field, meta.difficulty)
  } else if (blocks.length > 1) {
    // Kompatibilitas berkas paket soal lama: gabungkan menjadi 1 soal bertingkat
    const subQuestions = blocks.map((blk, idx) => {
      const normalizedBlk = normalizeQuestionTree(blk, meta.field, meta.difficulty)
      return {
        id: getSubQuestionLabel(1, idx),
        label: getSubQuestionLabel(1, idx),
        prompt: normalizedBlk.prompt,
        answer: normalizedBlk.answer,
        sub_questions: normalizedBlk.sub_questions
      }
    })
    question = normalizeQuestionTree(
      {
        difficulty: meta.difficulty,
        field: meta.field,
        style: 'long_form',
        prompt: introMarkdown || meta.title || fallbackTitle,
        answer: null,
        sub_questions: subQuestions
      },
      meta.field,
      meta.difficulty
    )
  } else {
    // Dokumen Markdown lama tanpa blok soal terstruktur
    question = normalizeQuestionTree(
      {
        difficulty: meta.difficulty,
        field: meta.field,
        style: meta.style || 'to_the_point',
        prompt: introMarkdown,
        answer: null,
        sub_questions: []
      },
      meta.field,
      meta.difficulty
    )
  }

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
      style: question.style,
      status: computedStatus,
      score: computedScore
    },
    question,
    stats
  }
}

/**
 * Parser ringkas untuk katalog latihan soal
 */
export function parseQuestionPracticeSummary(rawMarkdown = '', fallbackTitle = 'Latihan Soal') {
  const parsed = parseQuestionPracticeDocument(rawMarkdown, fallbackTitle)
  return {
    meta: parsed.meta,
    style: parsed.question.style,
    stats: parsed.stats
  }
}

// =============================================================================
// LEGACY MARKDOWN CODING PARSER (UNTUK MIGRASI BERKAS LAMA)
// =============================================================================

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

/**
 * Mem-parsing dokumen Latihan Coding (`practice/coding/*.md`) dengan blok `~~~coding-spec`
 */
export function parseCodingPracticeDocument(rawMarkdown = '', fallbackTitle = 'Latihan Coding') {
  const { meta, body } = parsePracticeFrontmatter(rawMarkdown, fallbackTitle)
  const normalizedBody = String(body || '').replace(/\r\n/g, '\n')

  const specRegex = /(?:^|\n)(~{3,}|`{3,})coding-spec[ \t]*\n([\s\S]*?)\n\1(?=\n|$)/
  const specMatch = normalizedBody.match(specRegex)

  let parsedSpec = null
  let descriptionMarkdown = normalizedBody.trim()

  if (specMatch) {
    descriptionMarkdown = (
      normalizedBody.slice(0, specMatch.index) +
      normalizedBody.slice(specMatch.index + specMatch[0].length)
    ).trim()

    try {
      const parsed = JSON.parse(specMatch[2].trim())
      if (parsed && typeof parsed === 'object') {
        parsedSpec = parsed
      }
    } catch {
      parsedSpec = null
    }
  }

  const activeLanguage = normalizeCodingLanguageLabel(
    parsedSpec?.language || meta.language || 'Python',
    'Python'
  )
  const codingMode = normalizeCodingMode(
    parsedSpec?.codingMode || parsedSpec?.coding_mode || meta.coding_mode || 'implementation'
  )
  const rawAllowed = Array.isArray(parsedSpec?.allowedLanguages)
    ? parsedSpec.allowedLanguages
    : Array.isArray(parsedSpec?.allowed_languages)
      ? parsedSpec.allowed_languages
      : meta.allowed_languages
  const languageMode = normalizeCodingLanguageMode(
    parsedSpec?.languageMode || parsedSpec?.language_mode || meta.language_mode,
    codingMode,
    rawAllowed
  )
  const allowedLanguages =
    languageMode === 'free' ? [] : normalizeAllowedLanguages(rawAllowed, activeLanguage)
  const resolvedActiveLanguage =
    languageMode === 'restricted' && allowedLanguages.length > 0 && !allowedLanguages.includes(activeLanguage)
      ? allowedLanguages[0]
      : activeLanguage

  const starterCode = String(parsedSpec?.starterCode || '')
  const starterCodeByLanguage = normalizeStarterCodeByLanguage(
    parsedSpec?.starterCodeByLanguage || parsedSpec?.starter_code_by_language,
    resolvedActiveLanguage,
    starterCode
  )

  const bugIdentification = normalizeBugIdentification(
    parsedSpec?.bugIdentification || parsedSpec?.bug_identification,
    codingMode
  )

  const spec = {
    codingMode,
    languageMode,
    allowedLanguages,
    language: resolvedActiveLanguage,
    starterCode: starterCode || starterCodeByLanguage[resolvedActiveLanguage] || '',
    starterCodeByLanguage,
    bugIdentification,
    testCases: Array.isArray(parsedSpec?.testCases)
      ? parsedSpec.testCases.map((tc, idx) => ({
          id: String(tc.id || `tc_${idx + 1}`),
          description: String(tc.description || `Kasus Uji ${idx + 1}`),
          input: String(tc.input ?? ''),
          expectedOutput: String(tc.expectedOutput ?? ''),
          isHidden: Boolean(tc.isHidden)
        }))
      : [],
    hints: Array.isArray(parsedSpec?.hints)
      ? parsedSpec.hints.map((h) => String(h || '')).filter(Boolean)
      : [],
    lastRun: parsedSpec?.lastRun || null,
    lastReview: parsedSpec?.lastReview || null
  }

  return {
    meta: {
      ...meta,
      type: 'coding',
      coding_mode: codingMode,
      language_mode: languageMode,
      allowed_languages: allowedLanguages,
      language: resolvedActiveLanguage
    },
    descriptionMarkdown,
    spec
  }
}

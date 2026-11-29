/**
 * Parser & Serializer untuk file Latihan (Latihan Soal dan Latihan Coding)
 * Mendukung YAML frontmatter, blok soal `~~~question` / ```` ```question ````, serta blok spesifikasi coding `~~~coding-spec`.
 */

function unquoteYaml(val) {
  const s = String(val ?? '').trim()
  if (!s || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/\\\\/g, '\\')
  }
  return s
}

function escapeYamlScalar(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  const str = String(value).trim()
  if (!str) return '""'
  if (
    /[:#[\]{}&*!|>'"%@`,?]/.test(str) ||
    /^\s|\s$/.test(str) ||
    /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(str)
  ) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
  }
  return str
}

function indentBlock(text, spaces = 2) {
  const prefix = ' '.repeat(spaces)
  const normalized = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\n+$/, '')
  if (!normalized) return `${prefix}`
  return normalized
    .split('\n')
    .map((line) => (line.length > 0 ? `${prefix}${line}` : ''))
    .join('\n')
}

/**
 * Mem-parsing frontmatter YAML dari file latihan `.md`
 */
export function parsePracticeFrontmatter(rawMarkdown = '', fallbackTitle = 'Latihan') {
  const normalized = String(rawMarkdown || '').replace(/\r\n/g, '\n')
  const meta = {
    title: fallbackTitle,
    type: 'questions', // 'questions' | 'coding'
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

/**
 * Menserialisasi frontmatter YAML file latihan `.md`
 */
export function serializePracticeFrontmatter(meta = {}) {
  const lines = ['---']
  lines.push(`title: ${escapeYamlScalar(meta.title || 'Latihan')}`)
  lines.push(`type: ${escapeYamlScalar(meta.type || 'questions')}`)
  if (meta.field) lines.push(`field: ${escapeYamlScalar(meta.field)}`)
  if (meta.subtopic) lines.push(`subtopic: ${escapeYamlScalar(meta.subtopic)}`)
  if (meta.language) lines.push(`language: ${escapeYamlScalar(meta.language)}`)
  const diff = Number(meta.difficulty)
  lines.push(`difficulty: ${Number.isFinite(diff) ? Math.min(10, Math.max(1, Math.round(diff))) : 2}`)
  lines.push(`status: ${escapeYamlScalar(meta.status || 'unanswered')}`)
  if (meta.score !== null && meta.score !== undefined && Number.isFinite(Number(meta.score))) {
    lines.push(`score: ${Number(meta.score)}`)
  }
  if (meta.goal) lines.push(`goal: ${escapeYamlScalar(meta.goal)}`)
  if (meta.solution_file) lines.push(`solution_file: ${escapeYamlScalar(meta.solution_file)}`)

  const notes = Array.isArray(meta.source_notes)
    ? [...new Set(meta.source_notes.map((n) => String(n || '').trim()).filter(Boolean))]
    : []
  if (notes.length > 0) {
    lines.push('source_notes:')
    for (const note of notes) {
      lines.push(`  - ${escapeYamlScalar(note)}`)
    }
  } else {
    lines.push('source_notes: []')
  }

  if (meta.created_at) lines.push(`created_at: ${escapeYamlScalar(meta.created_at)}`)
  if (meta.last_submitted_at) {
    lines.push(`last_submitted_at: ${escapeYamlScalar(meta.last_submitted_at)}`)
  }
  lines.push('---')
  return lines.join('\n')
}

/**
 * Strip komentar YAML (# ...) di luar tanda kutip
 */
function stripInlineYamlComment(valStr) {
  const s = String(valStr || '')
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && inDouble) {
      i += 1
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(s[i - 1]))) {
      return s.slice(0, i).trim()
    }
  }
  return s.trim()
}

/**
 * Membaca blok multiline YAML `|` dimulai dari baris `startIdx` dengan indentasi minimal > parentIndent
 */
function readYamlBlockScalar(lines, startIdx, parentIndent) {
  const collected = []
  let blockIndent = null
  let idx = startIdx

  while (idx < lines.length) {
    const line = lines[idx]
    if (!line.trim()) {
      collected.push('')
      idx += 1
      continue
    }
    const leadingSpaces = line.match(/^(\s*)/)[1].length
    if (leadingSpaces <= parentIndent) {
      break
    }
    if (blockIndent === null) {
      blockIndent = leadingSpaces
    }
    collected.push(line.slice(Math.min(blockIndent, leadingSpaces)))
    idx += 1
  }

  while (collected.length > 0 && collected[collected.length - 1] === '') {
    collected.pop()
  }

  return {
    text: collected.join('\n'),
    nextIndex: idx
  }
}

function skipYamlBlockScalar(lines, startIdx, parentIndent) {
  let idx = startIdx
  while (idx < lines.length) {
    const line = lines[idx]
    if (!line.trim()) {
      idx += 1
      continue
    }
    const leadingSpaces = line.match(/^(\s*)/)[1].length
    if (leadingSpaces <= parentIndent) {
      break
    }
    idx += 1
  }
  return idx
}

/**
 * Mem-parsing isi YAML di dalam satu blok `~~~question` / ```` ```question ````
 */
export function parseQuestionYamlBlock(yamlContent = '', fallbackField = '', fallbackDifficulty = 2) {
  const lines = String(yamlContent || '').replace(/\r\n/g, '\n').split('\n')
  const question = {
    difficulty: fallbackDifficulty || 2,
    field: fallbackField || '',
    prompt: '',
    answers: []
  }

  let i = 0
  let inAnswers = false
  let currentAnswer = null
  let inOptions = false
  let optionsIndent = 0

  while (i < lines.length) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      i += 1
      continue
    }

    const indent = rawLine.match(/^(\s*)/)[1].length

    // Top-level keys (indent === 0)
    if (indent === 0) {
      inAnswers = false
      inOptions = false
      currentAnswer = null

      const topMatch = rawLine.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/)
      if (!topMatch) {
        i += 1
        continue
      }

      const key = topMatch[1].toLowerCase()
      const rest = stripInlineYamlComment(topMatch[2])

      if (key === 'difficulty') {
        const n = Number(unquoteYaml(rest))
        if (Number.isFinite(n)) question.difficulty = Math.min(10, Math.max(1, Math.round(n)))
        i += 1
        continue
      }
      if (key === 'field' || key === 'topic' || key === 'bidang') {
        const val = unquoteYaml(rest)
        if (val !== null) question.field = String(val)
        i += 1
        continue
      }
      if (key === 'prompt') {
        if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
          const blk = readYamlBlockScalar(lines, i + 1, 0)
          question.prompt = blk.text
          i = blk.nextIndex
        } else {
          question.prompt = String(unquoteYaml(rest) ?? '')
          i += 1
        }
        continue
      }
      if (key === 'answers') {
        inAnswers = true
        i += 1
        continue
      }

      i += 1
      continue
    }

    // Inside answers: list
    if (inAnswers) {
      const newItemMatch = rawLine.match(/^(\s*)-\s+([a-zA-Z0-9_-]+):\s*(.*)$/)
      if (newItemMatch && (!inOptions || newItemMatch[1].length <= optionsIndent)) {
        inOptions = false
        const itemIndent = newItemMatch[1].length
        const key = newItemMatch[2].toLowerCase()
        const rest = stripInlineYamlComment(newItemMatch[3])

        currentAnswer = {
          type: 'multiple_choice',
          status: 'unanswered',
          selected: null,
          options: {},
          hint: '',
          value: null,
          explanation: '',
          _indent: itemIndent
        }
        question.answers.push(currentAnswer)

        if (key === 'type') {
          currentAnswer.type = String(unquoteYaml(rest) || 'multiple_choice').toLowerCase()
        } else if (key === 'status') {
          currentAnswer.status = String(unquoteYaml(rest) || 'unanswered').toLowerCase()
        } else if (key === 'selected') {
          const v = unquoteYaml(rest)
          currentAnswer.selected = v === null ? null : String(v)
        } else if (key === 'hint') {
          currentAnswer.hint = String(unquoteYaml(rest) ?? '')
        } else if (key === 'value') {
          const v = unquoteYaml(rest)
          if (v === null || v === '') currentAnswer.value = null
          else {
            const num = Number(v)
            currentAnswer.value = Number.isFinite(num) ? num : String(v)
          }
        }
        i += 1
        continue
      }

      if (currentAnswer) {
        if (inOptions && indent > optionsIndent) {
          const optMatch = rawLine.match(/^\s*([A-Za-z0-9_-]+):\s*(.*)$/)
          if (optMatch) {
            const optKey = optMatch[1].trim().toUpperCase()
            const optRest = stripInlineYamlComment(optMatch[2])
            if (optRest === '|' || optRest === '|-') {
              const blk = readYamlBlockScalar(lines, i + 1, indent)
              currentAnswer.options[optKey] = blk.text
              i = blk.nextIndex
            } else {
              currentAnswer.options[optKey] = String(unquoteYaml(optRest) ?? '')
              i += 1
            }
            continue
          }
        } else if (inOptions && indent <= optionsIndent) {
          inOptions = false
        }

        const propMatch = rawLine.match(/^(\s+)([a-zA-Z0-9_-]+):\s*(.*)$/)
        if (propMatch) {
          const propIndent = propMatch[1].length
          const key = propMatch[2].toLowerCase()
          const rest = stripInlineYamlComment(propMatch[3])

          if (key === 'type') {
            currentAnswer.type = String(unquoteYaml(rest) || 'multiple_choice').toLowerCase()
            i += 1
            continue
          }
          if (key === 'status') {
            const s = String(unquoteYaml(rest) || 'unanswered').toLowerCase()
            currentAnswer.status = ['unanswered', 'correct', 'incorrect', 'idontknow'].includes(s)
              ? s
              : 'unanswered'
            i += 1
            continue
          }
          if (key === 'selected') {
            const v = unquoteYaml(rest)
            currentAnswer.selected = v === null ? null : String(v)
            i += 1
            continue
          }
          if (key === 'hint') {
            currentAnswer.hint = String(unquoteYaml(rest) ?? '')
            i += 1
            continue
          }
          if (key === 'value') {
            const v = unquoteYaml(rest)
            if (v === null || v === '') currentAnswer.value = null
            else {
              const num = Number(v)
              currentAnswer.value = Number.isFinite(num) ? num : String(v)
            }
            i += 1
            continue
          }
          if (key === 'options') {
            inOptions = true
            optionsIndent = propIndent
            i += 1
            continue
          }
          if (key === 'explanation') {
            if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
              const blk = readYamlBlockScalar(lines, i + 1, propIndent)
              currentAnswer.explanation = blk.text
              i = blk.nextIndex
            } else {
              currentAnswer.explanation = String(unquoteYaml(rest) ?? '')
              i += 1
            }
            continue
          }
        }
      }
    }

    i += 1
  }

  // Bersihkan helper internal _indent & normalisasi bentuk tiap answer
  question.answers = question.answers.map((ans) => {
    if (ans.type === 'numeric') {
      return {
        type: 'numeric',
        status: ans.status || 'unanswered',
        hint: ans.hint || '',
        value: ans.value !== undefined ? ans.value : null,
        explanation: ans.explanation || ''
      }
    }
    return {
      type: 'multiple_choice',
      status: ans.status || 'unanswered',
      selected: ans.selected ?? null,
      options: ans.options && typeof ans.options === 'object' ? ans.options : {},
      explanation: ans.explanation || ''
    }
  })

  return question
}

function summarizeQuestionYamlBlock(yamlContent = '') {
  const lines = String(yamlContent || '').replace(/\r\n/g, '\n').split('\n')
  const answerStatuses = []
  let i = 0
  let inAnswers = false
  let hasCurrentAnswer = false
  let inOptions = false
  let optionsIndent = 0

  while (i < lines.length) {
    const rawLine = lines[i]
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      i += 1
      continue
    }

    const indent = rawLine.match(/^(\s*)/)[1].length
    if (indent === 0) {
      inAnswers = false
      inOptions = false
      hasCurrentAnswer = false

      const topMatch = rawLine.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/)
      if (!topMatch) {
        i += 1
        continue
      }
      const key = topMatch[1].toLowerCase()
      const rest = stripInlineYamlComment(topMatch[2])

      if (key === 'prompt' && (rest === '|' || rest === '|-' || rest === '>' || rest === '>-')) {
        i = skipYamlBlockScalar(lines, i + 1, 0)
        continue
      }
      if (key === 'answers') {
        inAnswers = true
      }
      i += 1
      continue
    }

    if (inAnswers) {
      const newItemMatch = rawLine.match(/^(\s*)-\s+([a-zA-Z0-9_-]+):\s*(.*)$/)
      if (newItemMatch && (!inOptions || newItemMatch[1].length <= optionsIndent)) {
        inOptions = false
        hasCurrentAnswer = true
        const key = newItemMatch[2].toLowerCase()
        const rest = stripInlineYamlComment(newItemMatch[3])
        let status = 'unanswered'
        if (key === 'status') {
          status = String(unquoteYaml(rest) || 'unanswered').toLowerCase()
        }
        answerStatuses.push(status)
        i += 1
        continue
      }

      if (hasCurrentAnswer) {
        if (inOptions && indent > optionsIndent) {
          const optMatch = rawLine.match(/^\s*([A-Za-z0-9_-]+):\s*(.*)$/)
          if (optMatch) {
            const optRest = stripInlineYamlComment(optMatch[2])
            if (optRest === '|' || optRest === '|-') {
              i = skipYamlBlockScalar(lines, i + 1, indent)
            } else {
              i += 1
            }
            continue
          }
        } else if (inOptions && indent <= optionsIndent) {
          inOptions = false
        }

        const propMatch = rawLine.match(/^(\s+)([a-zA-Z0-9_-]+):\s*(.*)$/)
        if (propMatch) {
          const propIndent = propMatch[1].length
          const key = propMatch[2].toLowerCase()
          const rest = stripInlineYamlComment(propMatch[3])

          if (key === 'status') {
            const s = String(unquoteYaml(rest) || 'unanswered').toLowerCase()
            answerStatuses[answerStatuses.length - 1] = [
              'unanswered',
              'correct',
              'incorrect',
              'idontknow'
            ].includes(s)
              ? s
              : 'unanswered'
            i += 1
            continue
          }
          if (key === 'options') {
            inOptions = true
            optionsIndent = propIndent
            i += 1
            continue
          }
          if (key === 'explanation') {
            if (rest === '|' || rest === '|-' || rest === '>' || rest === '>-') {
              i = skipYamlBlockScalar(lines, i + 1, propIndent)
            } else {
              i += 1
            }
            continue
          }
        }
      }
    }

    i += 1
  }

  let totalParts = 0
  let answeredParts = 0
  let correctParts = 0
  for (const status of answerStatuses) {
    totalParts += 1
    if (status && status !== 'unanswered') {
      answeredParts += 1
      if (status === 'correct') correctParts += 1
    }
  }
  return { totalParts, answeredParts, correctParts }
}

/**
 * Parser ringkas khusus katalog latihan soal (menghindari alokasi string prompt/explanation panjang)
 */
export function parseQuestionPracticeSummary(rawMarkdown = '', fallbackTitle = 'Latihan Soal') {
  const { meta, body } = parsePracticeFrontmatter(rawMarkdown, fallbackTitle)
  const normalizedBody = String(body || '').replace(/\r\n/g, '\n')
  const blockRegex = /(?:^|\n)(~{3,}|`{3,})question[ \t]*\n([\s\S]*?)\n\1(?=\n|$)/g

  let questionCount = 0
  let totalParts = 0
  let answeredParts = 0
  let correctParts = 0
  let match
  while ((match = blockRegex.exec(normalizedBody)) !== null) {
    questionCount += 1
    const partStats = summarizeQuestionYamlBlock(match[2])
    totalParts += partStats.totalParts
    answeredParts += partStats.answeredParts
    correctParts += partStats.correctParts
  }

  const computedStatus =
    totalParts > 0 && correctParts === totalParts
      ? 'solved'
      : answeredParts > 0
        ? 'attempted'
        : meta.status || 'unanswered'

  return {
    meta: {
      ...meta,
      status: computedStatus
    },
    stats: {
      questionCount,
      totalParts,
      answeredParts,
      correctParts
    }
  }
}

/**
 * Menserialisasi satu objek soal menjadi blok `~~~question` sesuai notebook-app/syntax.md
 */
export function serializeQuestionYamlBlock(question = {}) {
  const diff = Number(question.difficulty)
  const cleanDiff = Number.isFinite(diff) ? Math.min(10, Math.max(1, Math.round(diff))) : 2
  const lines = ['~~~question']
  lines.push(`difficulty: ${cleanDiff}`)
  if (question.field) {
    lines.push(`field: ${escapeYamlScalar(question.field)}`)
  }
  lines.push('prompt: |')
  lines.push(indentBlock(question.prompt || '', 2))
  lines.push('answers:')

  const answers = Array.isArray(question.answers) ? question.answers : []
  for (const ans of answers) {
    const type = ans?.type === 'numeric' ? 'numeric' : 'multiple_choice'
    const status = ['unanswered', 'correct', 'incorrect', 'idontknow'].includes(ans?.status)
      ? ans.status
      : 'unanswered'

    if (type === 'numeric') {
      lines.push('  - type: numeric')
      lines.push(`    status: ${status}`)
      if (ans.hint) {
        lines.push(`    hint: ${escapeYamlScalar(ans.hint)}`)
      }
      if (ans.value !== null && ans.value !== undefined && ans.value !== '') {
        const num = Number(ans.value)
        lines.push(`    value: ${Number.isFinite(num) ? num : escapeYamlScalar(ans.value)}`)
      } else {
        lines.push('    value: null')
      }
      if (ans.explanation) {
        lines.push('    explanation: |')
        lines.push(indentBlock(ans.explanation, 6))
      } else {
        lines.push('    explanation: ""')
      }
    } else {
      lines.push('  - type: multiple_choice')
      lines.push(`    status: ${status}`)
      lines.push(`    selected: ${ans.selected ? escapeYamlScalar(ans.selected) : 'null'}`)
      lines.push('    options:')
      const opts = ans.options && typeof ans.options === 'object' ? ans.options : {}
      for (const [optKey, optVal] of Object.entries(opts)) {
        const cleanVal = String(optVal ?? '')
        if (cleanVal.includes('\n')) {
          lines.push(`      ${optKey}: |`)
          lines.push(indentBlock(cleanVal, 8))
        } else {
          lines.push(`      ${optKey}: ${escapeYamlScalar(cleanVal)}`)
        }
      }
      if (ans.explanation) {
        lines.push('    explanation: |')
        lines.push(indentBlock(ans.explanation, 6))
      } else {
        lines.push('    explanation: ""')
      }
    }
  }

  lines.push('~~~')
  return lines.join('\n')
}

/**
 * Mengekstrak seluruh blok `~~~question` dan ```` ```question ```` dari dokumen Markdown latihan soal
 */
export function parseQuestionPracticeDocument(rawMarkdown = '', fallbackTitle = 'Latihan Soal') {
  const { meta, body } = parsePracticeFrontmatter(rawMarkdown, fallbackTitle)
  const questions = []
  const introSegments = []

  const normalizedBody = String(body || '').replace(/\r\n/g, '\n')
  // Dukung fence tilde (~~~question ... ~~~) maupun backtick (```question ... ```)
  const blockRegex = /(?:^|\n)(~{3,}|`{3,})question[ \t]*\n([\s\S]*?)\n\1(?=\n|$)/g

  let lastIdx = 0
  let match
  while ((match = blockRegex.exec(normalizedBody)) !== null) {
    const before = normalizedBody.slice(lastIdx, match.index).trim()
    if (before) introSegments.push(before)
    const parsedQ = parseQuestionYamlBlock(match[2], meta.field, meta.difficulty)
    questions.push({
      id: `q_${questions.length + 1}`,
      index: questions.length,
      ...parsedQ
    })
    lastIdx = match.index + match[0].length
  }

  const tail = normalizedBody.slice(lastIdx).trim()
  if (tail && questions.length === 0) {
    introSegments.push(tail)
  }

  // Hitung status ringkas dari seluruh soal & sub-jawaban
  let totalParts = 0
  let answeredParts = 0
  let correctParts = 0
  for (const q of questions) {
    for (const a of q.answers || []) {
      totalParts += 1
      if (a.status && a.status !== 'unanswered') {
        answeredParts += 1
        if (a.status === 'correct') correctParts += 1
      }
    }
  }

  const computedStatus =
    totalParts > 0 && correctParts === totalParts
      ? 'solved'
      : answeredParts > 0
        ? 'attempted'
        : meta.status || 'unanswered'

  return {
    meta: {
      ...meta,
      status: computedStatus
    },
    introMarkdown: introSegments.join('\n\n').trim(),
    questions,
    stats: {
      questionCount: questions.length,
      totalParts,
      answeredParts,
      correctParts
    }
  }
}

/**
 * Menserialisasi dokumen Latihan Soal lengkap (frontmatter + intro + blok ~~~question)
 */
export function serializeQuestionPracticeDocument({ meta = {}, introMarkdown = '', questions = [] }) {
  // Hitung ulang status & skor dari blok soal
  let totalParts = 0
  let answeredParts = 0
  let correctParts = 0
  for (const q of questions) {
    for (const a of q.answers || []) {
      totalParts += 1
      if (a.status && a.status !== 'unanswered') {
        answeredParts += 1
        if (a.status === 'correct') correctParts += 1
      }
    }
  }

  const computedStatus =
    totalParts > 0 && correctParts === totalParts
      ? 'solved'
      : answeredParts > 0
        ? 'attempted'
        : 'unanswered'

  const score = totalParts > 0 && answeredParts > 0 ? Math.round((correctParts / totalParts) * 100) : null

  const fm = serializePracticeFrontmatter({
    ...meta,
    status: computedStatus,
    score
  })

  const parts = [fm]
  if (introMarkdown && String(introMarkdown).trim()) {
    parts.push(String(introMarkdown).trim())
  }
  for (const q of questions) {
    parts.push(serializeQuestionYamlBlock(q))
  }

  return `${parts.join('\n\n')}\n`
}

/**
 * Mem-parsing dokumen Latihan Coding (`practice/coding/*.md`) dengan blok `~~~coding-spec`
 */
export function parseCodingPracticeDocument(rawMarkdown = '', fallbackTitle = 'Latihan Coding') {
  const { meta, body } = parsePracticeFrontmatter(rawMarkdown, fallbackTitle)
  const normalizedBody = String(body || '').replace(/\r\n/g, '\n')

  const specRegex = /(?:^|\n)(~{3,}|`{3,})coding-spec[ \t]*\n([\s\S]*?)\n\1(?=\n|$)/
  const specMatch = normalizedBody.match(specRegex)

  let spec = {
    language: meta.language || 'Python',
    starterCode: '',
    testCases: [],
    hints: [],
    lastRun: null,
    lastReview: null
  }

  let descriptionMarkdown = normalizedBody.trim()

  if (specMatch) {
    descriptionMarkdown = (
      normalizedBody.slice(0, specMatch.index) +
      normalizedBody.slice(specMatch.index + specMatch[0].length)
    ).trim()

    try {
      const parsed = JSON.parse(specMatch[2].trim())
      if (parsed && typeof parsed === 'object') {
        spec = {
          language: String(parsed.language || meta.language || 'Python'),
          starterCode: String(parsed.starterCode || ''),
          testCases: Array.isArray(parsed.testCases)
            ? parsed.testCases.map((tc, idx) => ({
                id: String(tc.id || `tc_${idx + 1}`),
                description: String(tc.description || `Kasus Uji ${idx + 1}`),
                input: String(tc.input ?? ''),
                expectedOutput: String(tc.expectedOutput ?? ''),
                isHidden: Boolean(tc.isHidden)
              }))
            : [],
          hints: Array.isArray(parsed.hints) ? parsed.hints.map((h) => String(h || '')).filter(Boolean) : [],
          lastRun: parsed.lastRun || null,
          lastReview: parsed.lastReview || null
        }
      }
    } catch {
      // Biarkan spec default jika blok JSON rusak
    }
  }

  return {
    meta: {
      ...meta,
      type: 'coding',
      language: meta.language || spec.language || 'Python'
    },
    descriptionMarkdown,
    spec
  }
}

/**
 * Menserialisasi dokumen Latihan Coding (`practice/coding/*.md`)
 */
export function serializeCodingPracticeDocument({ meta = {}, descriptionMarkdown = '', spec = {} }) {
  const fm = serializePracticeFrontmatter({
    ...meta,
    type: 'coding',
    language: meta.language || spec.language || 'Python'
  })

  const cleanSpec = {
    language: spec.language || meta.language || 'Python',
    starterCode: String(spec.starterCode || ''),
    testCases: Array.isArray(spec.testCases) ? spec.testCases : [],
    hints: Array.isArray(spec.hints) ? spec.hints : [],
    lastRun: spec.lastRun || null,
    lastReview: spec.lastReview || null
  }

  const parts = [fm]
  if (descriptionMarkdown && String(descriptionMarkdown).trim()) {
    parts.push(String(descriptionMarkdown).trim())
  }
  parts.push(`~~~coding-spec\n${JSON.stringify(cleanSpec, null, 2)}\n~~~`)

  return `${parts.join('\n\n')}\n`
}

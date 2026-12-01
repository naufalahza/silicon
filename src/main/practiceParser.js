/**
 * Parser & Serializer untuk file Latihan (Latihan Soal dan Latihan Coding)
 *
 * Latihan Soal (1 file = 1 soal tunggal):
 * - Mendukung gaya soal `to_the_point` (langsung) maupun `long_form` (teks panjang)
 * - Mendukung beberapa lapis `sub_questions` secara rekursif (a -> i -> 1 -> ...)
 * - Mendukung 4 tipe jawaban: `multiple_choice` (5 opsi A-E), `numeric`, `short_text`, `markdown_text`
 * - Tetap kompatibel membaca berkas latihan format lama (multi-blok / `answers: [...]`)
 *
 * Latihan Coding:
 * - Mendukung mode `implementation` (Implementasi Solusi) & `debugging` (Identifikasi & Perbaikan Bug)
 * - Mendukung restriksi bahasa (`restricted`) maupun bahasa bebas (`free`)
 * - Mendukung blok spesifikasi coding `~~~coding-spec` beserta gerbang identifikasi bug (`bugIdentification`)
 */

function unquoteYaml(val) {
  const s = String(val ?? '').trim()
  if (!s || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const inner = s.slice(1, -1)
    if (s.startsWith("'")) {
      return inner.replace(/''/g, "'")
    }
    return inner.replace(/\\(\\|"|n|r|t|b|f|\/|u[0-9a-fA-F]{4})/g, (match, esc) => {
      switch (esc) {
        case '\\':
          return '\\'
        case '"':
          return '"'
        case 'n':
          return '\n'
        case 'r':
          return '\r'
        case 't':
          return '\t'
        case 'b':
          return '\b'
        case 'f':
          return '\f'
        case '/':
          return '/'
        default:
          if (esc.startsWith('u')) {
            return String.fromCharCode(parseInt(esc.slice(1), 16))
          }
          return match
      }
    })
  }
  return s
}

function parseYamlScalar(rawVal) {
  const s = stripInlineYamlComment(rawVal)
  if (!s || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === '[]') return []
  if (s === '{}') return {}
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return unquoteYaml(s)
  }
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) {
    const n = Number(s)
    if (Number.isFinite(n)) return n
  }
  return s
}

function escapeYamlScalar(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  const str = String(value)
  if (!str) return '""'
  if (
    str.includes('\n') ||
    str.includes('\r') ||
    str.includes('\t') ||
    str.includes('\\') ||
    /[:#[\]{}&*!|>'"%@`,?]/.test(str) ||
    /^\s|\s$/.test(str) ||
    /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(str) ||
    str.startsWith('-')
  ) {
    return `"${str
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')}"`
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
 * Membaca blok multiline YAML `|` atau `>` dimulai dari baris `startIdx` dengan indentasi minimal > parentIndent
 */
function readYamlBlockScalar(lines, startIdx, parentIndent, style = '|') {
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

  let text = collected.join('\n')
  if (style.startsWith('>')) {
    text = collected
      .map((l) => (l === '' ? '\n\n' : l))
      .join(' ')
      .replace(/ *\n\n */g, '\n\n')
      .trim()
  }

  return {
    text,
    nextIndex: idx
  }
}

/**
 * Memisahkan `key: value` pada satu baris YAML dengan menghormati tanda kutip
 */
function splitYamlKeyValue(trimmedLine) {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < trimmedLine.length; i++) {
    const ch = trimmedLine[i]
    if (ch === '\\' && inDouble) {
      i += 1
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === ':' && !inSingle && !inDouble) {
      const next = trimmedLine[i + 1]
      if (next === undefined || /\s/.test(next)) {
        const rawKey = trimmedLine.slice(0, i).trim()
        if (!rawKey) return null
        const key = String(unquoteYaml(rawKey) ?? rawKey)
        const rest = trimmedLine.slice(i + 1).trim()
        return { key, rest }
      }
    }
  }
  return null
}

function nextSignificantLineIndex(lines, startIdx) {
  let idx = startIdx
  while (idx < lines.length) {
    const t = lines[idx].trim()
    if (t && !t.startsWith('#')) return idx
    idx += 1
  }
  return lines.length
}

/**
 * Parser YAML rekursif yang mendukung nested mappings, nested sequences, dan block scalars (`|`, `|-`, `>`, `>-`).
 */
export function parseSimpleYaml(yamlText = '') {
  const trimmedAll = String(yamlText || '').trim()
  if (!trimmedAll) return {}

  // Toleransi jika blok ditulis dalam format JSON
  if (trimmedAll.startsWith('{') || trimmedAll.startsWith('[')) {
    try {
      return JSON.parse(trimmedAll)
    } catch {
      // Lanjut parse sebagai YAML
    }
  }

  const lines = String(yamlText || '').replace(/\r\n/g, '\n').split('\n')

  function parseNode(startIdx, minIndent) {
    const firstIdx = nextSignificantLineIndex(lines, startIdx)
    if (firstIdx >= lines.length) return { value: null, nextIndex: firstIdx }

    const firstLine = lines[firstIdx]
    const firstIndent = firstLine.match(/^(\s*)/)[1].length
    if (firstIndent < minIndent) return { value: null, nextIndex: firstIdx }

    const trimmed = firstLine.trim()
    if (trimmed === '-' || trimmed.startsWith('- ')) {
      return parseSequence(firstIdx, firstIndent)
    }
    if (splitYamlKeyValue(trimmed)) {
      return parseMapping(firstIdx, firstIndent)
    }
    return { value: parseYamlScalar(trimmed), nextIndex: firstIdx + 1 }
  }

  function parseSequence(startIdx, seqIndent) {
    const arr = []
    let idx = startIdx

    while (idx < lines.length) {
      idx = nextSignificantLineIndex(lines, idx)
      if (idx >= lines.length) break

      const rawLine = lines[idx]
      const indent = rawLine.match(/^(\s*)/)[1].length
      if (indent < seqIndent) break
      if (indent > seqIndent) {
        idx += 1
        continue
      }

      const trimmed = rawLine.trim()
      if (trimmed !== '-' && !trimmed.startsWith('- ')) break

      const afterDash = trimmed === '-' ? '' : trimmed.slice(2)
      const afterDashTrimmed = afterDash.trim()

      if (!afterDashTrimmed) {
        const child = parseNode(idx + 1, seqIndent + 1)
        arr.push(child.value)
        idx = child.nextIndex
        continue
      }

      if (/^[|>][+-]?$/.test(afterDashTrimmed)) {
        const blk = readYamlBlockScalar(lines, idx + 1, seqIndent, afterDashTrimmed)
        arr.push(blk.text)
        idx = blk.nextIndex
        continue
      }

      const kv = splitYamlKeyValue(afterDashTrimmed)
      if (kv) {
        const itemIndent = seqIndent + 2
        const obj = {}
        const cleanRest = stripInlineYamlComment(kv.rest)

        if (/^[|>][+-]?$/.test(cleanRest)) {
          const blk = readYamlBlockScalar(lines, idx + 1, seqIndent, cleanRest)
          obj[kv.key] = blk.text
          idx = blk.nextIndex
        } else if (cleanRest === '') {
          const nextSig = nextSignificantLineIndex(lines, idx + 1)
          const nextIndent = nextSig < lines.length ? lines[nextSig].match(/^(\s*)/)[1].length : -1
          if (nextIndent > itemIndent) {
            const child = parseNode(nextSig, itemIndent + 1)
            obj[kv.key] = child.value
            idx = child.nextIndex
          } else {
            obj[kv.key] = null
            idx += 1
          }
        } else {
          obj[kv.key] = parseYamlScalar(cleanRest)
          idx += 1
        }

        // Baca properti lanjutan pada item objek yang sama (indent >= itemIndent)
        const nextSig = nextSignificantLineIndex(lines, idx)
        if (nextSig < lines.length) {
          const nextIndent = lines[nextSig].match(/^(\s*)/)[1].length
          const nextTrim = lines[nextSig].trim()
          if (nextIndent > seqIndent && !(nextTrim === '-' || nextTrim.startsWith('- '))) {
            const restMap = parseMapping(nextSig, nextIndent)
            if (restMap.value && typeof restMap.value === 'object' && !Array.isArray(restMap.value)) {
              Object.assign(obj, restMap.value)
            }
            idx = restMap.nextIndex
          }
        }

        arr.push(obj)
        continue
      }

      arr.push(parseYamlScalar(afterDashTrimmed))
      idx += 1
    }

    return { value: arr, nextIndex: idx }
  }

  function parseMapping(startIdx, mapIndent) {
    const obj = {}
    let idx = startIdx

    while (idx < lines.length) {
      idx = nextSignificantLineIndex(lines, idx)
      if (idx >= lines.length) break

      const rawLine = lines[idx]
      const indent = rawLine.match(/^(\s*)/)[1].length
      if (indent < mapIndent) break
      if (indent > mapIndent) {
        idx += 1
        continue
      }

      const trimmed = rawLine.trim()
      if (trimmed === '-' || trimmed.startsWith('- ')) break

      const kv = splitYamlKeyValue(trimmed)
      if (!kv) {
        idx += 1
        continue
      }

      const cleanRest = stripInlineYamlComment(kv.rest)

      if (/^[|>][+-]?$/.test(cleanRest)) {
        const blk = readYamlBlockScalar(lines, idx + 1, mapIndent, cleanRest)
        obj[kv.key] = blk.text
        idx = blk.nextIndex
        continue
      }

      if (cleanRest === '') {
        const nextSig = nextSignificantLineIndex(lines, idx + 1)
        if (nextSig < lines.length) {
          const nextIndent = lines[nextSig].match(/^(\s*)/)[1].length
          const nextTrim = lines[nextSig].trim()
          // YAML mengizinkan sequence berada pada indentasi yang sama dengan key-nya
          if (nextIndent > mapIndent || (nextIndent === mapIndent && (nextTrim === '-' || nextTrim.startsWith('- ')))) {
            const child = parseNode(nextSig, nextIndent)
            obj[kv.key] = child.value
            idx = child.nextIndex
            continue
          }
        }
        obj[kv.key] = null
        idx += 1
        continue
      }

      obj[kv.key] = parseYamlScalar(cleanRest)
      idx += 1
    }

    return { value: obj, nextIndex: idx }
  }

  const root = parseNode(0, 0)
  return root.value && typeof root.value === 'object' ? root.value : {}
}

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

  // Kompatibilitas dengan format lama `answers: [...]` di dalam satu blok ~~~question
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
// FRONTMATTER PARSER & SERIALIZER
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

export function serializePracticeFrontmatter(meta = {}) {
  const lines = ['---']
  lines.push(`title: ${escapeYamlScalar(meta.title || 'Latihan')}`)
  lines.push(`type: ${escapeYamlScalar(meta.type || 'questions')}`)
  if (meta.style && meta.type !== 'coding') {
    lines.push(`style: ${escapeYamlScalar(meta.style)}`)
  }
  if (meta.type === 'coding') {
    if (meta.coding_mode) lines.push(`coding_mode: ${escapeYamlScalar(meta.coding_mode)}`)
    if (meta.language_mode) lines.push(`language_mode: ${escapeYamlScalar(meta.language_mode)}`)
    if (Array.isArray(meta.allowed_languages) && meta.allowed_languages.length > 0) {
      lines.push('allowed_languages:')
      for (const lang of meta.allowed_languages) {
        lines.push(`  - ${escapeYamlScalar(lang)}`)
      }
    }
  }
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

// =============================================================================
// QUESTION YAML BLOCK PARSER & SERIALIZER (REKURSIF)
// =============================================================================

export function parseQuestionYamlBlock(yamlContent = '', fallbackField = '', fallbackDifficulty = 2) {
  const rawObj = parseSimpleYaml(yamlContent)
  return normalizeQuestionTree(rawObj, fallbackField, fallbackDifficulty)
}

function serializeAnswerYamlLines(ans, baseIndent = 2) {
  const pad = ' '.repeat(baseIndent)
  const norm = normalizeAnswer(ans)
  if (!norm) return []

  const lines = []
  lines.push(`${pad}type: ${norm.type}`)
  lines.push(`${pad}status: ${norm.status}`)

  if (norm.type === 'multiple_choice') {
    lines.push(`${pad}selected: ${norm.selected ? escapeYamlScalar(norm.selected) : 'null'}`)
    lines.push(`${pad}options:`)
    const opts = norm.options && typeof norm.options === 'object' ? norm.options : {}
    for (const [optKey, optVal] of Object.entries(opts)) {
      const cleanVal = String(optVal ?? '')
      if (cleanVal.includes('\n')) {
        lines.push(`${pad}  ${optKey}: |`)
        lines.push(indentBlock(cleanVal, baseIndent + 4))
      } else {
        lines.push(`${pad}  ${optKey}: ${escapeYamlScalar(cleanVal)}`)
      }
    }
  } else if (norm.type === 'numeric') {
    if (norm.hint) lines.push(`${pad}hint: ${escapeYamlScalar(norm.hint)}`)
    if (norm.value !== null && norm.value !== undefined && String(norm.value).trim() !== '') {
      const num = Number(norm.value)
      const isPlainNum =
        Number.isFinite(num) && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(String(norm.value).trim())
      lines.push(`${pad}value: ${isPlainNum ? num : escapeYamlScalar(String(norm.value).trim())}`)
    } else {
      lines.push(`${pad}value: null`)
    }
  } else if (norm.type === 'short_text') {
    if (norm.hint) lines.push(`${pad}hint: ${escapeYamlScalar(norm.hint)}`)
    lines.push(`${pad}value: ${norm.value ? escapeYamlScalar(norm.value) : '""'}`)
  } else {
    // markdown_text
    if (norm.hint) lines.push(`${pad}hint: ${escapeYamlScalar(norm.hint)}`)
    if (norm.value && norm.value.trim()) {
      lines.push(`${pad}value: |`)
      lines.push(indentBlock(norm.value, baseIndent + 2))
    } else {
      lines.push(`${pad}value: ""`)
    }
  }

  if (norm.explanation) {
    lines.push(`${pad}explanation: |`)
    lines.push(indentBlock(norm.explanation, baseIndent + 2))
  } else {
    lines.push(`${pad}explanation: ""`)
  }

  return lines
}

function serializeSubQuestionsYamlLines(subQuestions, baseIndent = 2) {
  const lines = []
  const pad = ' '.repeat(baseIndent)
  const propPad = ' '.repeat(baseIndent + 2)

  for (const sub of Array.isArray(subQuestions) ? subQuestions : []) {
    lines.push(`${pad}- id: ${escapeYamlScalar(sub.id || '')}`)
    lines.push(`${propPad}label: ${escapeYamlScalar(sub.label || '')}`)
    if (sub.prompt && String(sub.prompt).trim()) {
      lines.push(`${propPad}prompt: |`)
      lines.push(indentBlock(sub.prompt, baseIndent + 4))
    } else {
      lines.push(`${propPad}prompt: ""`)
    }

    if (sub.answer) {
      lines.push(`${propPad}answer:`)
      lines.push(...serializeAnswerYamlLines(sub.answer, baseIndent + 4))
    }

    if (Array.isArray(sub.sub_questions) && sub.sub_questions.length > 0) {
      lines.push(`${propPad}sub_questions:`)
      lines.push(...serializeSubQuestionsYamlLines(sub.sub_questions, baseIndent + 4))
    }
  }

  return lines
}

/**
 * Menserialisasi pohon soal tunggal menjadi satu blok `~~~question`
 */
export function serializeQuestionYamlBlock(question = {}) {
  const norm = normalizeQuestionTree(question, question.field, question.difficulty)
  const lines = ['~~~question']
  lines.push(`difficulty: ${norm.difficulty}`)
  if (norm.field) {
    lines.push(`field: ${escapeYamlScalar(norm.field)}`)
  }
  lines.push(`style: ${escapeYamlScalar(norm.style)}`)
  if (norm.prompt) {
    lines.push('prompt: |')
    lines.push(indentBlock(norm.prompt, 2))
  } else {
    lines.push('prompt: ""')
  }

  if (norm.answer) {
    lines.push('answer:')
    lines.push(...serializeAnswerYamlLines(norm.answer, 2))
  }

  if (Array.isArray(norm.sub_questions) && norm.sub_questions.length > 0) {
    lines.push('sub_questions:')
    lines.push(...serializeSubQuestionsYamlLines(norm.sub_questions, 2))
  }

  lines.push('~~~')
  return lines.join('\n')
}

/**
 * Mem-parsing dokumen Latihan Soal lengkap (`practice/questions/*.md`).
 * Mendukung 1 blok `~~~question` (format baru soal tunggal/bertingkat)
 * sekaligus kompatibel dengan file lama berformat multi-blok paket soal.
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
    // Dokumen kosong tanpa blok ~~~question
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

/**
 * Menserialisasi dokumen Latihan Soal lengkap (frontmatter + 1 blok ~~~question)
 */
export function serializeQuestionPracticeDocument({ meta = {}, question = {} }) {
  const normQ = normalizeQuestionTree(question, meta.field, meta.difficulty)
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

  const fm = serializePracticeFrontmatter({
    ...meta,
    type: 'questions',
    style: normQ.style,
    status: computedStatus,
    score
  })

  const block = serializeQuestionYamlBlock(normQ)
  return `${fm}\n\n${block}\n`
}

// =============================================================================
// CODING PRACTICE PARSER & SERIALIZER (REWORKED: IMPLEMENTATION & DEBUGGING)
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

/**
 * Menserialisasi dokumen Latihan Coding (`practice/coding/*.md`)
 */
export function serializeCodingPracticeDocument({ meta = {}, descriptionMarkdown = '', spec = {} }) {
  const codingMode = normalizeCodingMode(spec.codingMode || meta.coding_mode || 'implementation')
  const rawAllowed = Array.isArray(spec.allowedLanguages)
    ? spec.allowedLanguages
    : Array.isArray(meta.allowed_languages)
      ? meta.allowed_languages
      : []
  const languageMode = normalizeCodingLanguageMode(
    spec.languageMode || meta.language_mode,
    codingMode,
    rawAllowed
  )
  const activeLanguage = normalizeCodingLanguageLabel(
    spec.language || meta.language || 'Python',
    'Python'
  )
  const allowedLanguages =
    languageMode === 'free' ? [] : normalizeAllowedLanguages(rawAllowed, activeLanguage)
  const resolvedLanguage =
    languageMode === 'restricted' && allowedLanguages.length > 0 && !allowedLanguages.includes(activeLanguage)
      ? allowedLanguages[0]
      : activeLanguage

  const starterCode = String(spec.starterCode || '')
  const starterCodeByLanguage = normalizeStarterCodeByLanguage(
    spec.starterCodeByLanguage,
    resolvedLanguage,
    starterCode
  )
  const bugIdentification = normalizeBugIdentification(spec.bugIdentification, codingMode)

  const fm = serializePracticeFrontmatter({
    ...meta,
    type: 'coding',
    coding_mode: codingMode,
    language_mode: languageMode,
    allowed_languages: allowedLanguages,
    language: resolvedLanguage
  })

  const cleanSpec = {
    codingMode,
    languageMode,
    allowedLanguages,
    language: resolvedLanguage,
    starterCode: starterCode || starterCodeByLanguage[resolvedLanguage] || '',
    starterCodeByLanguage,
    bugIdentification,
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

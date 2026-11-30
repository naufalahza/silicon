import { join, resolve, relative, basename, extname, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { spawn } from 'child_process'
import { listWorkspaceSkills } from './settingsService.js'
import { runStructuredAiCompletion, AiServiceError } from './aiChatService.js'
import {
  parsePracticeFrontmatter,
  parseQuestionPracticeSummary,
  parseQuestionPracticeDocument,
  serializeQuestionPracticeDocument,
  parseCodingPracticeDocument,
  serializeCodingPracticeDocument
} from './practiceParser.js'

const MAX_OUTPUT_BYTES = 256 * 1024
const PRACTICE_SUMMARY_CACHE_MAX = 2000
const PRACTICE_STAT_CONCURRENCY = 16
const practiceSummaryCache = new Map()

function setPracticeSummaryCache(filePath, entry) {
  if (practiceSummaryCache.has(filePath)) {
    practiceSummaryCache.delete(filePath)
  } else if (practiceSummaryCache.size >= PRACTICE_SUMMARY_CACHE_MAX) {
    const oldest = practiceSummaryCache.keys().next().value
    if (oldest !== undefined) practiceSummaryCache.delete(oldest)
  }
  practiceSummaryCache.set(filePath, entry)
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

function normalizeMultipleChoiceOptions(rawOpts) {
  const options = {}
  const assignOpt = (rawKey, rawVal, fallbackIdx) => {
    const text = String(rawVal ?? '').trim()
    if (!text) return
    let key = String(rawKey || indexToOptionKey(fallbackIdx)).trim()
    if (/^[a-z]+$/.test(key)) key = key.toUpperCase()
    if (!key) key = indexToOptionKey(fallbackIdx)
    let nextIdx = fallbackIdx
    while (options[key] !== undefined) {
      nextIdx += 1
      key = indexToOptionKey(nextIdx)
    }
    options[key] = text
  }

  if (Array.isArray(rawOpts)) {
    rawOpts.forEach((item, idx) => {
      if (item && typeof item === 'object') {
        assignOpt(item.key || item.code || item.id, item.title ?? item.label ?? item.text ?? item.value, idx)
      } else if (typeof item === 'string') {
        assignOpt(indexToOptionKey(idx), item, idx)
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
const RUN_TIMEOUT_MS = 8000
const COMPILE_TIMEOUT_MS = 15000

const LANGUAGE_CONFIG = {
  python: {
    label: 'Python',
    ext: '.py',
    fileName: 'solution.py'
  },
  javascript: {
    label: 'JavaScript',
    ext: '.js',
    fileName: 'solution.js'
  },
  typescript: {
    label: 'TypeScript',
    ext: '.ts',
    fileName: 'solution.ts'
  },
  'c++': {
    label: 'C++',
    ext: '.cpp',
    fileName: 'solution.cpp'
  },
  cpp: {
    label: 'C++',
    ext: '.cpp',
    fileName: 'solution.cpp'
  },
  c: {
    label: 'C',
    ext: '.c',
    fileName: 'solution.c'
  },
  go: {
    label: 'Go',
    ext: '.go',
    fileName: 'main.go'
  },
  java: {
    label: 'Java',
    ext: '.java',
    fileName: 'Main.java'
  },
  rust: {
    label: 'Rust',
    ext: '.rs',
    fileName: 'main.rs'
  }
}

function getLangMeta(language = 'Python') {
  const key = String(language || 'Python').trim().toLowerCase()
  return LANGUAGE_CONFIG[key] || LANGUAGE_CONFIG.python
}

function sanitizeSlug(raw = 'latihan') {
  const clean = String(raw || 'latihan')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  return clean || `Latihan-${Date.now()}`
}

function sanitizeFolderSlug(raw = 'coding') {
  const clean = String(raw || 'coding')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return clean || `coding-${Date.now()}`
}

function assertInsideWorkspace(workspacePath, targetPath) {
  if (!workspacePath || !targetPath) {
    throw new Error('Lokasi file latihan tidak valid.')
  }
  const wsAbs = resolve(workspacePath)
  const targetAbs = resolve(targetPath)
  const rel = relative(wsAbs, targetAbs)
  if (!rel || rel.startsWith('..') || rel.includes(`..${process.platform === 'win32' ? '\\' : '/'}`)) {
    throw new Error('Akses file di luar direktori workspace tidak diizinkan.')
  }
  return targetAbs
}

async function resolveUniqueMdPath(dirPath, baseTitle) {
  await fs.mkdir(dirPath, { recursive: true })
  const base = sanitizeSlug(baseTitle)
  let candidate = join(dirPath, `${base}.md`)
  if (!existsSync(candidate)) return candidate
  let idx = 2
  while (idx < 1000) {
    candidate = join(dirPath, `${base} ${idx}.md`)
    if (!existsSync(candidate)) return candidate
    idx += 1
  }
  return join(dirPath, `${base}-${Date.now()}.md`)
}

/**
 * Mengekstrak objek JSON terstruktur dari keluaran teks AI secara toleran namun tervalidasi
 */
function extractJsonFromAiText(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return null

  // 1. Coba parse langsung
  try {
    return JSON.parse(text)
  } catch {
    // Lanjut ke ekstraksi fence / kurung kurawal
  }

  // 2. Coba ekstrak dari blok ```json ... ``` atau ~~~json ... ~~~
  const fenceRegex = /(?:```|~~~)(?:json)?\s*\n([\s\S]*?)\n(?:```|~~~)/gi
  let match
  while ((match = fenceRegex.exec(text)) !== null) {
    try {
      return JSON.parse(match[1].trim())
    } catch {
      // Coba fence berikutnya
    }
  }

  // 3. Coba cari objek JSON terluar { ... }
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1))
    } catch {
      // Gagal
    }
  }

  return null
}

async function loadSelectedNotesContext(workspacePath, selectedNotePaths = []) {
  const contexts = []
  const resolvedNames = []

  for (const rawPath of Array.isArray(selectedNotePaths) ? selectedNotePaths : []) {
    if (!rawPath) continue
    try {
      const candidate = resolve(workspacePath, rawPath)
      const safePath = assertInsideWorkspace(workspacePath, candidate)
      if (!existsSync(safePath)) continue
      const content = await fs.readFile(safePath, 'utf-8')
      const rel = relative(workspacePath, safePath).replace(/\\/g, '/')
      const title = basename(safePath, extname(safePath))
      resolvedNames.push(rel)
      contexts.push(`### Catatan: ${title} (${rel})\n${content.slice(0, 4500)}`)
    } catch {
      // Abaikan file catatan yang tidak dapat diakses
    }
  }

  return {
    resolvedPaths: resolvedNames,
    contextText: contexts.join('\n\n---\n\n')
  }
}

async function loadActiveSkillsText(workspacePath) {
  try {
    const skills = await listWorkspaceSkills(workspacePath)
    const active = skills.filter((s) => s.enabled !== false)
    if (active.length === 0) return ''
    return `\n\nPedoman Kapabilitas Aktif:\n${active
      .map((s) => `- ${s.name}: ${s.description}`)
      .join('\n')}`
  } catch {
    return ''
  }
}

export const MAX_AI_PRACTICE_DIFFICULTY = 5

export function clampAiPracticeDifficulty(difficulty, fallback = 3) {
  const parsed = Number(difficulty)
  if (!Number.isFinite(parsed)) return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, fallback))
  return Math.min(MAX_AI_PRACTICE_DIFFICULTY, Math.max(1, Math.round(parsed)))
}

function getDifficultyDescription(difficulty) {
  const d = clampAiPracticeDifficulty(difficulty, 2)
  const map = {
    1: 'Level 1/5 (Pengenalan Dasar): Definisi fundamental, konsep inti, dan identifikasi langsung.',
    2: 'Level 2/5 (Pemahaman Konsep): Penerapan dasar, perbandingan sederhana, dan penalaran langsung.',
    3: 'Level 3/5 (Aplikasi Standar): Studi skenario teknik standar, analisis algoritma/desain menengah.',
    4: 'Level 4/5 (Analisis Mendalam): Trade-off arsitektur, edge case, dan debugging non-trivial.',
    5: 'Level 5/5 (Kompleksitas Tinggi): Kombinasi beberapa konsep teknik, analisis kritis, dan perhitungan presisi.'
  }
  return map[d] || map[2]
}

// =============================================================================
// 1. LIST & READ PRACTICE ITEMS
// =============================================================================

async function collectPracticeMdFiles(dirPath, results = []) {
  if (!existsSync(dirPath)) return results
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === '_solutions') continue
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      await collectPracticeMdFiles(full, results)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      results.push(full)
    }
  }
  return results
}

export async function listPracticeItems(workspacePath) {
  if (!workspacePath) return []

  const categories = [
    { dir: join(workspacePath, 'practice', 'questions'), category: 'questions' },
    { dir: join(workspacePath, 'practice', 'coding'), category: 'coding' }
  ]

  const items = []
  const entries = []

  for (const { dir, category } of categories) {
    const files = await collectPracticeMdFiles(dir, [])
    for (const filePath of files) {
      entries.push({ filePath, category })
    }
  }

  for (let i = 0; i < entries.length; i += PRACTICE_STAT_CONCURRENCY) {
    const batch = entries.slice(i, i + PRACTICE_STAT_CONCURRENCY)
    const batchResults = await Promise.all(
      batch.map(async ({ filePath, category }) => {
        try {
          const stat = await fs.stat(filePath)
          const cached = practiceSummaryCache.get(filePath)
          if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
            return cached.item
          }

          const raw = await fs.readFile(filePath, 'utf-8')
          const fallbackTitle = basename(filePath, extname(filePath))
          const relPath = relative(workspacePath, filePath).replace(/\\/g, '/')

          let item
          if (category === 'coding') {
            const parsed = parseCodingPracticeDocument(raw, fallbackTitle)
            const testCases = parsed.spec?.testCases || []
            const lastRun = parsed.spec?.lastRun || null
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category: 'coding',
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: parsed.meta.language || parsed.spec?.language || 'Python',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: 1,
              solvedParts: lastRun?.passedCount || 0,
              totalParts: testCases.length,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          } else {
            const parsed = parseQuestionPracticeSummary(raw, fallbackTitle)
            item = {
              id: relPath,
              path: filePath,
              relativePath: relPath,
              fileName: basename(filePath),
              category,
              title: parsed.meta.title || fallbackTitle,
              field: parsed.meta.field || 'Umum',
              subtopic: parsed.meta.subtopic || '',
              language: parsed.meta.language || '',
              difficulty: parsed.meta.difficulty || 2,
              status: parsed.meta.status || 'unanswered',
              score: parsed.meta.score,
              questionCount: parsed.stats.questionCount,
              solvedParts: parsed.stats.correctParts,
              totalParts: parsed.stats.totalParts,
              sourceNotes: parsed.meta.source_notes || [],
              createdAt: parsed.meta.created_at || stat.birthtime.toISOString(),
              lastSubmittedAt: parsed.meta.last_submitted_at || ''
            }
          }

          setPracticeSummaryCache(filePath, {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            item
          })
          return item
        } catch {
          practiceSummaryCache.delete(filePath)
          return null
        }
      })
    )
    for (const item of batchResults) {
      if (item) items.push(item)
    }
  }

  // Urutkan terbaru di atas sebagai default
  items.sort((a, b) => {
    const ta = new Date(a.createdAt || 0).getTime()
    const tb = new Date(b.createdAt || 0).getTime()
    return tb - ta
  })

  return items
}

export async function readPracticeItem(workspacePath, filePath) {
  const safePath = assertInsideWorkspace(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  const raw = await fs.readFile(safePath, 'utf-8')
  const relPath = relative(workspacePath, safePath).replace(/\\/g, '/')
  const fallbackTitle = basename(safePath, extname(safePath))
  const isCodingPath =
    relPath.toLowerCase().startsWith('practice/coding/') ||
    parsePracticeFrontmatter(raw, fallbackTitle).meta.type === 'coding'

  if (isCodingPath) {
    const parsed = parseCodingPracticeDocument(raw, fallbackTitle)
    let studentCode = parsed.spec.starterCode || ''
    let solutionAbsPath = null

    if (parsed.meta.solution_file) {
      try {
        const candidate = assertInsideWorkspace(workspacePath, join(workspacePath, parsed.meta.solution_file))
        solutionAbsPath = candidate
        if (existsSync(candidate)) {
          studentCode = await fs.readFile(candidate, 'utf-8')
        }
      } catch {
        solutionAbsPath = null
      }
    }

    return {
      id: relPath,
      path: safePath,
      relativePath: relPath,
      fileName: basename(safePath),
      category: 'coding',
      meta: parsed.meta,
      descriptionMarkdown: parsed.descriptionMarkdown,
      spec: parsed.spec,
      studentCode,
      solutionPath: solutionAbsPath
    }
  }

  const parsed = parseQuestionPracticeDocument(raw, fallbackTitle)

  return {
    id: relPath,
    path: safePath,
    relativePath: relPath,
    fileName: basename(safePath),
    category: 'questions',
    meta: parsed.meta,
    introMarkdown: parsed.introMarkdown,
    questions: parsed.questions,
    stats: parsed.stats
  }
}

export async function deletePracticeItem(workspacePath, filePath) {
  const safePath = assertInsideWorkspace(workspacePath, filePath)
  if (!existsSync(safePath)) {
    throw new Error('File latihan tidak ditemukan.')
  }

  // Jika coding dan punya folder solusi di _solutions, bersihkan juga dengan aman
  try {
    const raw = await fs.readFile(safePath, 'utf-8')
    const { meta } = parsePracticeFrontmatter(raw)
    if (meta.solution_file) {
      const solAbs = assertInsideWorkspace(workspacePath, join(workspacePath, meta.solution_file))
      const solDir = dirname(solAbs)
      const solutionsRoot = resolve(workspacePath, 'practice', 'coding', '_solutions')
      if (solDir.startsWith(solutionsRoot) && solDir !== solutionsRoot && existsSync(solDir)) {
        await fs.rm(solDir, { recursive: true, force: true })
      }
    }
  } catch {
    // Abaikan jika gagal membersihkan solusi
  }

  await fs.unlink(safePath)
  return { deletedPath: safePath }
}

// =============================================================================
// 2. AI GENERATION: LATIHAN SOAL (EVALUATION AGENT)
// =============================================================================

export async function generateQuestionPractice({
  workspacePath,
  mode = 'questions',
  field = '',
  subtopic = '',
  selectedNotePaths = [],
  goal = '',
  extraInstructions = '',
  difficulty = 2,
  questionCount = 5,
  answerFormat = 'mixed', // 'mixed' | 'multiple_choice' | 'numeric'
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanMode = 'questions'
  const cleanDiff = clampAiPracticeDifficulty(difficulty, 2)
  const cleanCount = Math.min(10, Math.max(1, Number(questionCount) || 5))

  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const formatInstruction =
    answerFormat === 'multiple_choice'
      ? 'Semua jawaban bertipe "multiple_choice". Gunakan default 5 opsi (A, B, C, D, E), namun Anda boleh membuat jumlah opsi berapa saja (minimal 2 opsi, misalnya 3, 4, 5, 6, dst.) apabila lebih sesuai dengan pertanyaan atau diminta pelajar.'
      : answerFormat === 'numeric'
        ? 'Semua jawaban bertipe "numeric" yang menuntut perhitungan angka/matematika/kompleksitas teknik dengan petunjuk satuan/format yang jelas di field "hint".'
        : 'Kombinasikan tipe "multiple_choice" (default 5 opsi A, B, C, D, E, atau jumlah opsi berapa saja minimal 2 bila lebih sesuai) dan "numeric" (soal perhitungan teknik/matematika dengan "hint" satuan) secara proporsional sesuai materi.'

  const systemPrompt = `Kamu adalah Evaluator & Perancang Soal Ahli untuk Aplikasi Pembelajaran Software Engineering tingkat perguruan tinggi.
Gunakan Bahasa Indonesia yang jelas, presisi, dan akademis.
Aturan Mutlak:
1. Soal WAJIB relevan dengan bidang ilmu yang diminta dan penerapannya dalam Software Engineering. Tolak konten di luar konteks pembelajaran ilmu komputer / teknik / sains pendukung.
2. Jangan pernah menyebutkan kode spesifikasi internal atau nama file tersembunyi.
3. Mendukung penuh Markdown, rumus matematika LaTeX ($...$ inline dan $$...$$ blok), serta kode dengan backtick di dalam "prompt" dan "options". Untuk pecahan singkat di dalam teks/opsi inline, utamakan notasi garis miring ($dy/dx$, $a/b$) agar mudah dibaca, dan gunakan $$...$$ untuk persamaan bertingkat kompleks. DILARANG membungkus ekspresi/notasi LaTeX ($...$ atau $$...$$) di dalam inline code backtick (\`...\`) maupun blok kode (\`\`\`...\`\`\`) karena akan tampil mentah; tulis $...$ langsung di teks biasa dan gunakan backtick HANYA untuk kode program.
4. Keluarkan HANYA satu objek JSON valid tanpa teks pengantar atau penutup lain.${skillsText}`

  const userPrompt = `Buat paket Latihan Soal dengan spesifikasi berikut:
- Bidang/Topik: ${field || 'Software Engineering'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Jumlah Soal: ${cleanCount}
- Tujuan Pemahaman: ${goal || 'Menguji pemahaman konsep inti dan penerapannya.'}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}
- Format Jawaban: ${formatInstruction}

${
  contextText
    ? `Gunakan catatan pelajar berikut sebagai acuan utama penyusunan soal:\n\n${contextText}`
    : `Catatan acuan belum dipilih, susun soal berkualitas setara kurikulum perguruan tinggi untuk bidang "${field || 'Software Engineering'}"${subtopic ? ` khusus subtopik "${subtopic}"` : ''}.`
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:
{
  "title": "Judul paket latihan yang spesifik dan jelas",
  "field": "${field || 'Software Engineering'}",
  "intro": "Pengantar singkat konteks latihan (boleh kosong jika tidak diperlukan)",
  "questions": [
    {
      "difficulty": ${cleanDiff},
      "field": "${field || 'Software Engineering'}",
      "prompt": "Teks pertanyaan lengkap (mendukung **Markdown**, rumus $...$ langsung tanpa backtick, dan blok kode terpisah untuk kode program)",
      "answers": [
        {
          "type": "multiple_choice",
          "options": {
            "A": "Opsi A",
            "B": "Opsi B",
            "C": "Opsi C",
            "D": "Opsi D",
            "E": "Opsi E"
          }
        }
      ]
    }
  ]
}

Untuk jawaban bertipe "numeric", gunakan format item di dalam "answers":
{
  "type": "numeric",
  "hint": "Petunjuk format atau satuan jawaban, misal: Isi bilangan bulat dalam satuan byte (contoh: 64)"
}

Pastikan setiap soal memiliki minimal 1 item di "answers", tidak membocorkan kunci jawaban di dalam prompt/options, dan siap dikerjakan pelajar.`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new AiServiceError(
      'AI mengembalikan format soal yang tidak valid. Silakan coba buat ulang latihan atau ganti model AI.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const normalizedQuestions = parsed.questions
    .filter((q) => q && String(q.prompt || '').trim())
    .map((q) => {
      const qDiff = Number(q.difficulty)
      const rawAnswers = Array.isArray(q.answers) && q.answers.length > 0 ? q.answers : []
      const answers = rawAnswers
        .map((ans) => {
          if (ans?.type === 'numeric') {
            return {
              type: 'numeric',
              status: 'unanswered',
              hint: String(ans.hint || 'Masukkan jawaban angka'),
              value: null,
              explanation: ''
            }
          }
          const options = normalizeMultipleChoiceOptions(ans?.options)
          if (Object.keys(options).length < 2) return null
          return {
            type: 'multiple_choice',
            status: 'unanswered',
            selected: null,
            options,
            explanation: ''
          }
        })
        .filter(Boolean)

      if (answers.length === 0) return null
      return {
        difficulty: Number.isFinite(qDiff) ? clampAiPracticeDifficulty(qDiff, cleanDiff) : cleanDiff,
        field: String(q.field || parsed.field || field || 'Software Engineering').trim(),
        prompt: String(q.prompt).trim(),
        answers
      }
    })
    .filter(Boolean)

  if (normalizedQuestions.length === 0) {
    throw new AiServiceError(
      'Tidak ada butir soal valid yang berhasil disusun oleh AI. Silakan coba kembali.',
      { code: 'EMPTY_QUESTIONS', provider: aiRes.provider }
    )
  }

  const resolvedField = String(parsed.field || field || 'Software Engineering').trim()
  const title = String(parsed.title || `Latihan Soal ${subtopic || resolvedField}`).trim()

  const targetDir = join(workspacePath, 'practice', 'questions')
  const filePath = await resolveUniqueMdPath(targetDir, title)

  const markdown = serializeQuestionPracticeDocument({
    meta: {
      title,
      type: cleanMode,
      field: resolvedField,
      subtopic: subtopic || '',
      language: '',
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: goal || '',
      source_notes: resolvedPaths,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    introMarkdown: String(parsed.intro || '').trim(),
    questions: normalizedQuestions
  })

  await fs.writeFile(filePath, markdown, 'utf-8')
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

// =============================================================================
// 3. AI GENERATION: LATIHAN CODING (CODING AGENT)
// =============================================================================

export async function generateCodingPractice({
  workspacePath,
  field = '',
  subtopic = '',
  selectedNotePaths = [],
  language = 'Python',
  goal = '',
  extraInstructions = '',
  difficulty = 3,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const langMeta = getLangMeta(language)
  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const systemPrompt = `Kamu adalah Mentor & Perancang Soal Pemrograman (Coding) untuk Aplikasi Pembelajaran Software Engineering.
Gunakan Bahasa Indonesia yang jelas, presisi, dan profesional.
Aturan Penting:
1. Rancang tantangan pemrograman berbasis Standard Input (stdin) dan Standard Output (stdout) agar solusi dapat dieksekusi langsung dan diverifikasi secara otomatis dengan test case deterministik!
2. Starter code harus berupa kerangka bersih dalam bahasa ${langMeta.label} yang sudah membaca input atau menyiapkan fungsi utama tanpa membocorkan solusi akhir.
3. Pastikan seluruh test case memiliki "input" dan "expectedOutput" yang 100% akurat dan terverifikasi secara matematis/logis.
4. Keluarkan HANYA satu objek JSON valid tanpa teks tambahan di luar JSON.${skillsText}`

  const userPrompt = `Buat satu soal Latihan Coding dengan spesifikasi berikut:
- Bidang/Topik: ${field || 'Struktur Data dan Algoritma'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Bahasa Pemrograman: ${langMeta.label}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Tujuan Pemahaman: ${goal || 'Melatih implementasi algoritma dan rekayasa kode yang bersih.'}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}

${
  contextText
    ? `Catatan pelajar yang dijadikan acuan soal:\n\n${contextText}`
    : `Susun soal coding berkualitas setara kurikulum perguruan tinggi / wawancara teknis untuk bidang "${field || 'Struktur Data dan Algoritma'}".`
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:
{
  "title": "Judul tantangan coding yang ringkas dan jelas",
  "field": "${field || 'Struktur Data dan Algoritma'}",
  "descriptionMarkdown": "Deskripsi lengkap masalah dalam Markdown (meliputi Latar Belakang/Masalah, Format Input, Format Output, Batasan/Constraints, serta 2 Contoh Input/Output beserta penjelasannya). Boleh menggunakan rumus $...$ langsung tanpa membungkusnya dalam backtick atau blok kode.",
  "starterCode": "Kode kerangka awal siap jalan dalam bahasa ${langMeta.label} yang membaca stdin dan mencetak ke stdout (belum berisi solusi akhir)",
  "hints": [
    "Petunjuk 1 untuk membantu pendekatan awal tanpa membocorkan kode",
    "Petunjuk 2 terkait struktur data atau kompleksitas optimal"
  ],
  "testCases": [
    {
      "description": "Kasus dasar contoh 1",
      "input": "input stdin mentah",
      "expectedOutput": "output stdout persis yang diharapkan",
      "isHidden": false
    },
    {
      "description": "Kasus dasar contoh 2",
      "input": "input stdin mentah",
      "expectedOutput": "output stdout persis yang diharapkan",
      "isHidden": false
    },
    {
      "description": "Kasus tepi (edge case)",
      "input": "input edge case",
      "expectedOutput": "output edge case",
      "isHidden": true
    },
    {
      "description": "Kasus ukuran lebih besar / kompleks",
      "input": "input kompleks",
      "expectedOutput": "output kompleks",
      "isHidden": true
    }
  ]
}

Pastikan minimal ada 4 testCases (2 visible dengan isHidden: false, dan 2 hidden dengan isHidden: true).`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (
    !parsed ||
    !String(parsed.descriptionMarkdown || '').trim() ||
    !Array.isArray(parsed.testCases) ||
    parsed.testCases.length === 0
  ) {
    throw new AiServiceError(
      'AI mengembalikan format soal coding yang tidak lengkap. Silakan coba generate ulang.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const resolvedField = String(parsed.field || field || 'Struktur Data dan Algoritma').trim()
  const title = String(parsed.title || `Latihan Coding ${subtopic || resolvedField}`).trim()
  const codingDir = join(workspacePath, 'practice', 'coding')
  const filePath = await resolveUniqueMdPath(codingDir, title)
  const slug = sanitizeFolderSlug(basename(filePath, '.md'))

  // Buat file solusi sandbox di practice/coding/_solutions/<slug>/<fileName>
  const solutionDir = join(codingDir, '_solutions', slug)
  await fs.mkdir(solutionDir, { recursive: true })
  const solutionFilePath = join(solutionDir, langMeta.fileName)
  const starterCode = String(parsed.starterCode || '').trim()
  await fs.writeFile(solutionFilePath, starterCode ? `${starterCode}\n` : '', 'utf-8')
  const solutionRelPath = relative(workspacePath, solutionFilePath).replace(/\\/g, '/')

  const testCases = parsed.testCases.map((tc, idx) => ({
    id: `tc_${idx + 1}`,
    description: String(tc.description || `Kasus Uji ${idx + 1}`).trim(),
    input: String(tc.input ?? ''),
    expectedOutput: String(tc.expectedOutput ?? ''),
    isHidden: Boolean(tc.isHidden)
  }))

  const hints = Array.isArray(parsed.hints)
    ? parsed.hints.map((h) => String(h || '').trim()).filter(Boolean)
    : []

  const markdown = serializeCodingPracticeDocument({
    meta: {
      title,
      type: 'coding',
      field: resolvedField,
      subtopic: subtopic || '',
      language: langMeta.label,
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: goal || '',
      solution_file: solutionRelPath,
      source_notes: resolvedPaths,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    descriptionMarkdown: String(parsed.descriptionMarkdown).trim(),
    spec: {
      language: langMeta.label,
      starterCode,
      testCases,
      hints,
      lastRun: null,
      lastReview: null
    }
  })

  await fs.writeFile(filePath, markdown, 'utf-8')
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

// =============================================================================
// 3B. PENYIMPANAN LATIHAN LANGSUNG DARI SKILL CHAT AI (/create-soal)
// =============================================================================

export async function createPracticeFromStructuredData({
  workspacePath,
  category = 'questions',
  title = '',
  field = '',
  subtopic = '',
  difficulty = 3,
  goal = '',
  sourceNotes = [],
  intro = '',
  questions = [],
  language = 'Python',
  descriptionMarkdown = '',
  starterCode = '',
  hints = [],
  testCases = []
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanCat = String(category || 'questions').trim().toLowerCase() === 'coding' ? 'coding' : 'questions'
  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const resolvedField = String(field || 'Software Engineering').trim() || 'Software Engineering'
  const cleanSubtopic = String(subtopic || '').trim()
  const cleanGoal = String(goal || '').trim()
  const resolvedSourceNotes = Array.isArray(sourceNotes)
    ? sourceNotes.map((p) => String(p || '').trim()).filter(Boolean)
    : []

  if (cleanCat === 'coding') {
    const cleanDesc = String(descriptionMarkdown || '').trim()
    const rawTests = Array.isArray(testCases) ? testCases : []
    if (!cleanDesc || rawTests.length === 0) {
      throw new Error('Latihan coding wajib menyertakan deskripsi masalah dan minimal satu test case.')
    }
    const langMeta = getLangMeta(language)
    const resolvedTitle = String(title || `Latihan Coding ${cleanSubtopic || resolvedField}`).trim()
    const codingDir = join(workspacePath, 'practice', 'coding')
    const filePath = await resolveUniqueMdPath(codingDir, resolvedTitle)
    const slug = sanitizeFolderSlug(basename(filePath, '.md'))

    const solutionDir = join(codingDir, '_solutions', slug)
    await fs.mkdir(solutionDir, { recursive: true })
    const solutionFilePath = join(solutionDir, langMeta.fileName)
    const cleanStarter = String(starterCode || '').trim()
    await fs.writeFile(solutionFilePath, cleanStarter ? `${cleanStarter}\n` : '', 'utf-8')
    const solutionRelPath = relative(workspacePath, solutionFilePath).replace(/\\/g, '/')

    const normalizedTests = rawTests.map((tc, idx) => ({
      id: `tc_${idx + 1}`,
      description: String(tc?.description || `Kasus Uji ${idx + 1}`).trim(),
      input: String(tc?.input ?? ''),
      expectedOutput: String(tc?.expectedOutput ?? tc?.expected_output ?? ''),
      isHidden: Boolean(tc?.isHidden ?? tc?.is_hidden)
    }))
    const normalizedHints = Array.isArray(hints)
      ? hints.map((h) => String(h || '').trim()).filter(Boolean)
      : []

    const markdown = serializeCodingPracticeDocument({
      meta: {
        title: resolvedTitle,
        type: 'coding',
        field: resolvedField,
        subtopic: cleanSubtopic,
        language: langMeta.label,
        difficulty: cleanDiff,
        status: 'unanswered',
        goal: cleanGoal,
        solution_file: solutionRelPath,
        source_notes: resolvedSourceNotes,
        created_at: new Date().toISOString(),
        last_submitted_at: ''
      },
      descriptionMarkdown: cleanDesc,
      spec: {
        language: langMeta.label,
        starterCode: cleanStarter,
        testCases: normalizedTests,
        hints: normalizedHints,
        lastRun: null,
        lastReview: null
      }
    })

    await fs.writeFile(filePath, markdown, 'utf-8')
    const item = await readPracticeItem(workspacePath, filePath)
    const list = await listPracticeItems(workspacePath)
    return { item, list }
  }

  const rawQuestions = Array.isArray(questions) ? questions : []
  const normalizedQuestions = rawQuestions
    .filter((q) => q && String(q.prompt || '').trim())
    .map((q) => {
      const qDiff = clampAiPracticeDifficulty(q.difficulty, cleanDiff)
      const rawAnswers = Array.isArray(q.answers) && q.answers.length > 0 ? q.answers : []
      const answers = rawAnswers
        .map((ans) => {
          if (ans?.type === 'numeric') {
            return {
              type: 'numeric',
              status: 'unanswered',
              hint: String(ans.hint || 'Masukkan jawaban angka'),
              value: null,
              explanation: ''
            }
          }
          const options = normalizeMultipleChoiceOptions(ans?.options)
          if (Object.keys(options).length < 2) return null
          return {
            type: 'multiple_choice',
            status: 'unanswered',
            selected: null,
            options,
            explanation: ''
          }
        })
        .filter(Boolean)

      if (answers.length === 0) return null
      return {
        difficulty: qDiff,
        field: String(q.field || resolvedField).trim(),
        prompt: String(q.prompt).trim(),
        answers
      }
    })
    .filter(Boolean)

  if (normalizedQuestions.length === 0) {
    throw new Error('Minimal satu butir soal valid (pilihan ganda atau numerik) diperlukan untuk menyimpan latihan.')
  }

  const resolvedTitle = String(title || `Latihan Soal ${cleanSubtopic || resolvedField}`).trim()
  const targetDir = join(workspacePath, 'practice', 'questions')
  const filePath = await resolveUniqueMdPath(targetDir, resolvedTitle)

  const markdown = serializeQuestionPracticeDocument({
    meta: {
      title: resolvedTitle,
      type: 'questions',
      field: resolvedField,
      subtopic: cleanSubtopic,
      language: '',
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: cleanGoal,
      source_notes: resolvedSourceNotes,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    introMarkdown: String(intro || '').trim(),
    questions: normalizedQuestions
  })

  await fs.writeFile(filePath, markdown, 'utf-8')
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)
  return { item, list }
}

// =============================================================================
// 4. IMPOR SOAL DARI FILE EKSTERNAL
// =============================================================================

export async function importPracticeFromFiles({
  workspacePath,
  filePaths = [],
  targetCategory = 'questions', // 'questions' | 'coding'
  field = '',
  language = 'Python',
  difficulty = 3,
  extraContext = '',
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }
  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    throw new Error('Pilih minimal satu file untuk diimpor.')
  }

  const readParts = []
  let directQuestionMarkdown = null
  let firstFileTitle = 'Soal Impor'

  for (const fp of filePaths) {
    if (!fp || !existsSync(fp)) continue
    const ext = extname(fp).toLowerCase()
    const baseName = basename(fp, ext)
    if (readParts.length === 0) firstFileTitle = baseName

    // Baca file teks/markdown/kode/json
    const buf = await fs.readFile(fp)
    const rawText = buf.toString('utf-8')

    // Jika file tunggal berupa .md yang sudah berformat ~~~question dan tidak ada konteks konversi khusus
    if (
      filePaths.length === 1 &&
      targetCategory !== 'coding' &&
      ext === '.md' &&
      /(?:~{3,}|`{3,})question\b/.test(rawText) &&
      !String(extraContext || '').trim()
    ) {
      directQuestionMarkdown = rawText
      break
    }

    readParts.push(`### File: ${basename(fp)}\n${rawText.slice(0, 9000)}`)
  }

  // Jalur 1: Impor langsung file .md yang sudah mengandung blok ~~~question
  if (directQuestionMarkdown) {
    const parsed = parseQuestionPracticeDocument(directQuestionMarkdown, firstFileTitle)
    if (parsed.questions.length > 0) {
      const cleanCat = 'questions'
      const targetDir = join(workspacePath, 'practice', cleanCat)
      const destPath = await resolveUniqueMdPath(targetDir, parsed.meta.title || firstFileTitle)
      const serialized = serializeQuestionPracticeDocument({
        meta: {
          ...parsed.meta,
          title: parsed.meta.title || firstFileTitle,
          type: cleanCat,
          field: parsed.meta.field || field || 'Umum',
          difficulty: parsed.meta.difficulty || difficulty || 2,
          created_at: parsed.meta.created_at || new Date().toISOString()
        },
        introMarkdown: parsed.introMarkdown,
        questions: parsed.questions
      })
      await fs.writeFile(destPath, serialized, 'utf-8')
      const item = await readPracticeItem(workspacePath, destPath)
      const list = await listPracticeItems(workspacePath)
      return { item, list, importedDirectly: true }
    }
  }

  if (readParts.length === 0) {
    throw new Error('File yang dipilih tidak dapat dibaca.')
  }

  const combinedSource = readParts.join('\n\n---\n\n').slice(0, 14000)

  // Jalur 2: Konversi materi/file soal menggunakan AI sesuai kategori tujuan (kesulitan AI dibatasi 1-5)
  const safeAiDifficulty = clampAiPracticeDifficulty(difficulty, 3)
  if (targetCategory === 'coding') {
    return await generateCodingPractice({
      workspacePath,
      field: field || 'Software Engineering',
      language,
      difficulty: safeAiDifficulty,
      goal: `Konversi dan adaptasi soal latihan coding dari file impor "${firstFileTitle}".`,
      extraInstructions: `${extraContext ? `${extraContext}\n\n` : ''}Gunakan konten file impor berikut sebagai sumber utama soal:\n\n${combinedSource}`,
      model,
      thinkingLevel,
      externalAgentId
    })
  }

  return await generateQuestionPractice({
    workspacePath,
    mode: 'questions',
    field: field || 'Software Engineering',
    difficulty: safeAiDifficulty,
    questionCount: 5,
    answerFormat: 'mixed',
    goal: `Ekstrak, konversi, dan susun latihan soal akurat dari file impor "${firstFileTitle}".`,
    extraInstructions: `${extraContext ? `${extraContext}\n\n` : ''}Gunakan isi file berikut untuk membuat/mengimpor soal:\n\n${combinedSource}`,
    model,
    thinkingLevel,
    externalAgentId
  })
}

// =============================================================================
// 5. AI EVALUATION: CEK JAWABAN LATIHAN SOAL (EVALUATION AGENT)
// =============================================================================

export async function evaluateQuestionAnswer({
  workspacePath,
  filePath,
  questionIndex,
  submittedAnswers = [],
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category === 'coding') {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const qIdx = Number(questionIndex)
  if (!Number.isInteger(qIdx) || qIdx < 0 || qIdx >= doc.questions.length) {
    throw new Error('Nomor soal tidak valid.')
  }

  const targetQuestion = doc.questions[qIdx]
  const answersDef = Array.isArray(targetQuestion.answers) ? targetQuestion.answers : []
  if (answersDef.length === 0) {
    throw new Error('Soal tidak memiliki bagian jawaban.')
  }

  const { contextText } = await loadSelectedNotesContext(workspacePath, doc.meta.source_notes || [])

  // Susun payload evaluasi per bagian jawaban
  const partsSummary = answersDef.map((ans, idx) => {
    const sub = submittedAnswers[idx] || {}
    if (ans.type === 'numeric') {
      const isIdk = Boolean(sub.idontknow) || sub.value === 'idontknow'
      return {
        partIndex: idx,
        type: 'numeric',
        hint: ans.hint || '',
        studentAnswer: isIdk ? 'idontknow' : sub.value
      }
    }
    const sel = sub.selected ? String(sub.selected).trim() : 'idontknow'
    return {
      partIndex: idx,
      type: 'multiple_choice',
      options: ans.options || {},
      studentSelected: sel,
      studentSelectedText: sel !== 'idontknow' && ans.options?.[sel] ? ans.options[sel] : 'Saya tidak tau'
    }
  })

  const systemPrompt = `Kamu adalah Evaluator Akademik Software Engineering yang sangat teliti dan akurat.
Tugasmu:
1. Periksa kebenaran setiap bagian jawaban pelajar secara objektif dan mendalam (tanpa mengandalkan kunci jawaban statis).
2. Jika pelajar memilih "idontknow" ("Saya tidak tau"), tetapkan status "idontknow" dan berikan penjelasan pedagogis yang runtut mengenai konsep & jawaban yang tepat.
3. Untuk soal "numeric", periksa ketepatan nilai matematis/teknis (terima selisih pembulatan kecil wajar jika desimal, misal toleransi 0.01 kecuali diminta bilangan bulat persis).
4. Berikan "explanation" dalam Bahasa Indonesia yang jelas, mendukung Markdown dan rumus LaTeX ($...$ inline / $$...$$ blok; gunakan notasi garis miring seperti $dy/dx$ untuk pecahan singkat inline). JANGAN membungkus $...$ di dalam backtick atau blok kode; tulis rumus langsung di teks biasa.
5. Jangan pernah menyebut metadata internal aplikasi.
6. Kembalikan HANYA satu objek JSON valid.`

  const userPrompt = `Evaluasi jawaban pelajar untuk soal berikut:

Bidang: ${targetQuestion.field || doc.meta.field || 'Software Engineering'}
Tingkat Kesulitan: ${targetQuestion.difficulty || doc.meta.difficulty || 2}/5
${doc.introMarkdown ? `\nKonteks Utama:\n${doc.introMarkdown}\n` : ''}
Pertanyaan:
${targetQuestion.prompt}

Bagian Jawaban & Input Pelajar:
${JSON.stringify(partsSummary, null, 2)}

${contextText ? `\nCatatan Acuan Pelajar:\n${contextText.slice(0, 4500)}\n` : ''}

Kembalikan HANYA JSON valid dengan format berikut:
{
  "results": [
    {
      "partIndex": 0,
      "status": "correct | incorrect | idontknow",
      "explanation": "Penjelasan mendalam mengenai jawaban yang tepat dan analisis jawaban pelajar (mendukung Markdown & $...$ tanpa dibungkus backtick)"
    }
  ]
}`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  if (!parsed || !Array.isArray(parsed.results) || parsed.results.length === 0) {
    throw new AiServiceError(
      'AI mengembalikan hasil evaluasi yang tidak dapat dibaca. Silakan kirim ulang jawaban.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  // Perbarui state blok soal dengan hasil evaluasi AI
  const updatedQuestions = doc.questions.map((q, idx) => {
    if (idx !== qIdx) return q
    const nextAnswers = (q.answers || []).map((ans, aIdx) => {
      const sub = submittedAnswers[aIdx] || {}
      const evalRes = parsed.results.find((r) => Number(r.partIndex) === aIdx) || parsed.results[aIdx]
      const rawStatus = String(evalRes?.status || 'incorrect').toLowerCase()
      const validStatus = ['correct', 'incorrect', 'idontknow'].includes(rawStatus)
        ? rawStatus
        : 'incorrect'
      const explanation = String(evalRes?.explanation || '').trim()

      if (ans.type === 'numeric') {
        const isIdk = Boolean(sub.idontknow) || sub.value === 'idontknow'
        const numVal = !isIdk && sub.value !== '' && sub.value !== null && sub.value !== undefined
          ? Number(sub.value)
          : null
        return {
          ...ans,
          status: isIdk ? 'idontknow' : validStatus,
          value: isIdk ? null : Number.isFinite(numVal) ? numVal : sub.value ?? null,
          explanation
        }
      }

      const sel = sub.selected ? String(sub.selected).trim() : 'idontknow'
      return {
        ...ans,
        status: sel === 'idontknow' ? 'idontknow' : validStatus,
        selected: sel,
        explanation
      }
    })

    return {
      ...q,
      answers: nextAnswers
    }
  })

  const updatedMarkdown = serializeQuestionPracticeDocument({
    meta: {
      ...doc.meta,
      last_submitted_at: new Date().toISOString()
    },
    introMarkdown: doc.introMarkdown,
    questions: updatedQuestions
  })

  await fs.writeFile(doc.path, updatedMarkdown, 'utf-8')
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return { item: updatedItem, list }
}

export async function resetQuestionAnswer({ workspacePath, filePath, questionIndex }) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category === 'coding') {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const qIdx = Number(questionIndex)
  if (!Number.isInteger(qIdx) || qIdx < 0 || qIdx >= doc.questions.length) {
    throw new Error('Nomor soal tidak valid.')
  }

  const updatedQuestions = doc.questions.map((q, idx) => {
    if (idx !== qIdx) return q
    return {
      ...q,
      answers: (q.answers || []).map((ans) =>
        ans.type === 'numeric'
          ? { ...ans, status: 'unanswered', value: null, explanation: '' }
          : { ...ans, status: 'unanswered', selected: null, explanation: '' }
      )
    }
  })

  const updatedMarkdown = serializeQuestionPracticeDocument({
    meta: doc.meta,
    introMarkdown: doc.introMarkdown,
    questions: updatedQuestions
  })

  await fs.writeFile(doc.path, updatedMarkdown, 'utf-8')
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)
  return { item: updatedItem, list }
}

// =============================================================================
// 6. SANDBOXED TERMINAL RUNNER & CODING EVALUATION (CODING AGENT)
// =============================================================================

async function ensureSolutionFile(workspacePath, doc, codeOverride = null) {
  const langMeta = getLangMeta(doc.meta.language || doc.spec?.language || 'Python')
  const codingDir = join(workspacePath, 'practice', 'coding')
  const slug = sanitizeFolderSlug(basename(doc.path, '.md'))
  let solutionAbs

  if (doc.meta.solution_file) {
    solutionAbs = assertInsideWorkspace(workspacePath, join(workspacePath, doc.meta.solution_file))
  } else {
    solutionAbs = join(codingDir, '_solutions', slug, langMeta.fileName)
  }

  await fs.mkdir(dirname(solutionAbs), { recursive: true })
  if (codeOverride !== null && codeOverride !== undefined) {
    await fs.writeFile(solutionAbs, String(codeOverride), 'utf-8')
  } else if (!existsSync(solutionAbs)) {
    await fs.writeFile(solutionAbs, String(doc.spec?.starterCode || ''), 'utf-8')
  }

  return {
    solutionAbs,
    solutionDir: dirname(solutionAbs),
    solutionRel: relative(workspacePath, solutionAbs).replace(/\\/g, '/'),
    langMeta
  }
}

export async function saveCodingDraft({ workspacePath, filePath, code = '' }) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }
  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code)

  if (!doc.meta.solution_file) {
    const updatedMd = serializeCodingPracticeDocument({
      meta: { ...doc.meta, solution_file: solutionRel },
      descriptionMarkdown: doc.descriptionMarkdown,
      spec: doc.spec
    })
    await fs.writeFile(doc.path, updatedMd, 'utf-8')
  }

  return { ok: true, solutionFile: solutionRel }
}

function spawnSandboxedCommand(cmd, args, { cwd, stdinText = '', timeoutMs = RUN_TIMEOUT_MS }) {
  return new Promise((resolvePromise) => {
    const start = Date.now()
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    let child
    try {
      child = spawn(cmd, args, {
        cwd,
        windowsHide: true,
        shell: false
      })
    } catch (err) {
      resolvePromise({
        spawnError: err,
        exitCode: -1,
        stdout: '',
        stderr: err?.message || String(err),
        timedOut: false,
        durationMs: Date.now() - start
      })
      return
    }

    const timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill('SIGKILL')
      } catch {
        // Abaikan
      }
    }, timeoutMs)

    const finish = (payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({
        ...payload,
        durationMs: Date.now() - start
      })
    }

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stdout.length)
      }
    })

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stderr.length)
      }
    })

    child.on('error', (err) => {
      finish({
        spawnError: err,
        exitCode: -1,
        stdout,
        stderr: stderr || err?.message || String(err),
        timedOut
      })
    })

    child.on('close', (code) => {
      finish({
        spawnError: null,
        exitCode: code ?? 0,
        stdout,
        stderr,
        timedOut
      })
    })

    if (child.stdin) {
      child.stdin.on('error', () => {
        // Abaikan EPIPE bila proses keluar lebih cepat
      })
      if (stdinText !== undefined && stdinText !== null) {
        child.stdin.write(String(stdinText))
      }
      child.stdin.end()
    }
  })
}

async function findAvailableBinary(candidates, cwd) {
  for (const cand of candidates) {
    const res = await spawnSandboxedCommand(cand.cmd, cand.probeArgs || ['--version'], {
      cwd,
      timeoutMs: 3000
    })
    if (!res.spawnError && res.exitCode === 0) {
      return cand
    }
  }
  return null
}

async function prepareExecutionCommand(language, solutionAbs, solutionDir) {
  const key = String(language || 'Python').trim().toLowerCase()
  const isWin = process.platform === 'win32'
  const outBin = join(solutionDir, isWin ? 'solution_run.exe' : 'solution_run')

  if (key === 'python') {
    const py = await findAvailableBinary(
      isWin
        ? [
            { cmd: 'python', args: [] },
            { cmd: 'py', args: ['-3'] },
            { cmd: 'python3', args: [] }
          ]
        : [
            { cmd: 'python3', args: [] },
            { cmd: 'python', args: [] }
          ],
      solutionDir
    )
    if (!py) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Runtime Python tidak ditemukan di PATH sistem. Instal Python 3 untuk menjalankan uji lokal.'
      }
    }
    return { ok: true, runCmd: py.cmd, runArgs: [...py.args, solutionAbs] }
  }

  if (key === 'javascript') {
    const nodeBin = await findAvailableBinary([{ cmd: 'node', args: [] }], solutionDir)
    if (!nodeBin) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Runtime Node.js tidak ditemukan di PATH sistem.'
      }
    }
    return { ok: true, runCmd: nodeBin.cmd, runArgs: [solutionAbs] }
  }

  if (key === 'typescript') {
    // Node >= 22.6 mendukung --experimental-strip-types
    const nodeBin = await findAvailableBinary([{ cmd: 'node', args: [] }], solutionDir)
    if (nodeBin) {
      return { ok: true, runCmd: nodeBin.cmd, runArgs: ['--experimental-strip-types', solutionAbs] }
    }
    return {
      ok: false,
      runtimeMissing: true,
      error: 'Runtime Node.js untuk mengeksekusi TypeScript tidak ditemukan di PATH sistem.'
    }
  }

  if (key === 'go') {
    const goBin = await findAvailableBinary([{ cmd: 'go', probeArgs: ['version'] }], solutionDir)
    if (!goBin) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler Go tidak ditemukan di PATH sistem. Instal Go untuk menjalankan uji lokal.'
      }
    }
    const buildRes = await spawnSandboxedCommand('go', ['build', '-o', outBin, solutionAbs], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Go gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'c++' || key === 'cpp') {
    const cpp = await findAvailableBinary(
      [
        { cmd: 'g++', probeArgs: ['--version'] },
        { cmd: 'clang++', probeArgs: ['--version'] }
      ],
      solutionDir
    )
    if (!cpp) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler C++ (g++ / clang++) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand(
      cpp.cmd,
      ['-std=c++17', '-O2', solutionAbs, '-o', outBin],
      { cwd: solutionDir, timeoutMs: COMPILE_TIMEOUT_MS }
    )
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi C++ gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'c') {
    const cc = await findAvailableBinary(
      [
        { cmd: 'gcc', probeArgs: ['--version'] },
        { cmd: 'clang', probeArgs: ['--version'] }
      ],
      solutionDir
    )
    if (!cc) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler C (gcc / clang) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand(cc.cmd, ['-O2', solutionAbs, '-o', outBin], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi C gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  if (key === 'java') {
    const javac = await findAvailableBinary([{ cmd: 'javac', probeArgs: ['-version'] }], solutionDir)
    if (!javac) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'JDK (javac/java) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand('javac', [solutionAbs], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Java gagal.'
      }
    }
    return { ok: true, runCmd: 'java', runArgs: ['-cp', solutionDir, 'Main'] }
  }

  if (key === 'rust') {
    const rustc = await findAvailableBinary([{ cmd: 'rustc', probeArgs: ['--version'] }], solutionDir)
    if (!rustc) {
      return {
        ok: false,
        runtimeMissing: true,
        error: 'Compiler Rust (rustc) tidak ditemukan di PATH sistem.'
      }
    }
    const buildRes = await spawnSandboxedCommand('rustc', [solutionAbs, '-o', outBin], {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || 'Kompilasi Rust gagal.'
      }
    }
    return { ok: true, runCmd: outBin, runArgs: [] }
  }

  return {
    ok: false,
    runtimeMissing: true,
    error: `Eksekusi lokal untuk bahasa "${language}" belum didukung.`
  }
}

function normalizeOutputForCompare(str = '') {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()
}

export async function runCodingTests({
  workspacePath,
  filePath,
  code,
  includeHidden = false,
  customInput = null
}) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const language = doc.meta.language || doc.spec?.language || 'Python'
  const { solutionAbs, solutionDir } = await ensureSolutionFile(workspacePath, doc, code)
  const prepared = await prepareExecutionCommand(language, solutionAbs, solutionDir)

  if (!prepared.ok) {
    return {
      ok: false,
      runtimeMissing: Boolean(prepared.runtimeMissing),
      compileError: Boolean(prepared.compileError),
      error: prepared.error,
      ranAt: new Date().toISOString(),
      passedCount: 0,
      totalCount: (doc.spec?.testCases || []).length,
      results: []
    }
  }

  // Mode Custom Input (stdin bebas)
  if (customInput !== null && customInput !== undefined) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(customInput),
      timeoutMs: RUN_TIMEOUT_MS
    })
    return {
      ok: true,
      mode: 'custom',
      stdout: execRes.stdout,
      stderr: execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      ranAt: new Date().toISOString()
    }
  }

  const allCases = Array.isArray(doc.spec?.testCases) ? doc.spec.testCases : []
  const casesToRun = includeHidden ? allCases : allCases.filter((tc) => !tc.isHidden)
  const effectiveCases = casesToRun.length > 0 ? casesToRun : allCases

  const results = []
  let passedCount = 0

  for (const tc of effectiveCases) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(tc.input ?? ''),
      timeoutMs: RUN_TIMEOUT_MS
    })

    const actualNorm = normalizeOutputForCompare(execRes.stdout)
    const expectedNorm = normalizeOutputForCompare(tc.expectedOutput)
    const passed = !execRes.timedOut && execRes.exitCode === 0 && actualNorm === expectedNorm

    if (passed) passedCount += 1

    results.push({
      id: tc.id,
      description: tc.description,
      isHidden: Boolean(tc.isHidden),
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      actualOutput: execRes.stdout,
      stderr: execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      passed
    })
  }

  return {
    ok: true,
    mode: includeHidden ? 'all' : 'visible',
    ranAt: new Date().toISOString(),
    passedCount,
    totalCount: effectiveCases.length,
    allPassed: effectiveCases.length > 0 && passedCount === effectiveCases.length,
    results
  }
}

export async function submitCodingSolution({
  workspacePath,
  filePath,
  code,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code)
  const runResult = await runCodingTests({
    workspacePath,
    filePath,
    code,
    includeHidden: true
  })

  const systemPrompt = `Kamu adalah Mentor Coding & Reviewer Kode Software Engineering.
Tugasmu:
1. Tinjau solusi kode pelajar berdasarkan deskripsi masalah, hasil eksekusi test case (termasuk kasus tersembunyi), kompleksitas waktu & ruang, serta kualitas rekayasa kode.
2. Jika solusi belum lulus semua test case atau memiliki celah logika, JANGAN langsung menuliskan kode solusi lengkap — berikan analisis bug dan panduan perbaikan agar pelajar dapat menyelesaikannya sendiri.
3. Gunakan Bahasa Indonesia yang jelas dan konstruktif.
4. Kembalikan HANYA satu objek JSON valid.`

  const testSummaryText = runResult.ok
    ? `Lulus ${runResult.passedCount}/${runResult.totalCount} test case.\nDetail:\n${JSON.stringify(
        runResult.results.map((r) => ({
          description: r.description,
          passed: r.passed,
          exitCode: r.exitCode,
          timedOut: r.timedOut,
          expected: r.isHidden ? '(hidden)' : r.expectedOutput,
          actual: r.isHidden ? (r.passed ? '(sesuai)' : '(tidak sesuai)') : r.actualOutput,
          stderr: r.stderr ? r.stderr.slice(0, 400) : ''
        })),
        null,
        2
      )}`
    : `Eksekusi lokal tidak selesai (${runResult.compileError ? 'Galat Kompilasi' : 'Runtime tidak tersedia'}): ${runResult.error}`

  const userPrompt = `Tinjau solusi kode pelajar untuk latihan berikut:

Judul: ${doc.meta.title}
Bidang: ${doc.meta.field}
Bahasa: ${doc.meta.language}
Tingkat Kesulitan: ${doc.meta.difficulty}/10

Deskripsi Soal:
${doc.descriptionMarkdown}

Kode Pelajar:
\`\`\`${String(doc.meta.language || '').toLowerCase()}
${String(code || '')}
\`\`\`

Hasil Eksekusi Test Case:
${testSummaryText}

Kembalikan HANYA JSON valid dengan struktur berikut:
{
  "verdict": "accepted | needs_improvement",
  "summary": "Ringkasan evaluasi solusi dalam 2-3 kalimat",
  "timeComplexity": "Contoh: O(n log n)",
  "spaceComplexity": "Contoh: O(n)",
  "strengths": ["Kelebihan 1", "Kelebihan 2"],
  "improvements": ["Saran perbaikan atau edge case yang perlu ditangani"],
  "guidance": "Panduan teknis atau analisis mendalam (mendukung Markdown & $...$ langsung tanpa dibungkus backtick)"
}`

  let review = null
  let aiError = null

  try {
    const aiRes = await runStructuredAiCompletion({
      workspacePath,
      model,
      thinkingLevel,
      externalAgentId,
      systemPrompt,
      userPrompt
    })
    const parsed = extractJsonFromAiText(aiRes.text)
    if (!parsed || !parsed.summary) {
      throw new AiServiceError(
        'AI mengembalikan format review kode yang tidak valid.',
        { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
      )
    }
    review = {
      verdict: parsed.verdict === 'accepted' ? 'accepted' : 'needs_improvement',
      summary: String(parsed.summary || '').trim(),
      timeComplexity: String(parsed.timeComplexity || '-').trim(),
      spaceComplexity: String(parsed.spaceComplexity || '-').trim(),
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements.map(String) : [],
      guidance: String(parsed.guidance || '').trim(),
      reviewedAt: new Date().toISOString()
    }
  } catch (err) {
    // Transparansi penuh: simpan hasil run lokal, lalu kirim informasi error AI yang jujur ke UI
    aiError = {
      message: err?.message || 'Gagal memperoleh review kode dari AI.',
      code: err?.code || 'AI_ERROR',
      needsSettings: Boolean(err?.needsSettings),
      isRateLimit: Boolean(err?.isRateLimit)
    }
  }

  // Tentukan status latihan coding
  const isSolved = runResult.ok
    ? Boolean(runResult.allPassed)
    : Boolean(review && review.verdict === 'accepted')

  const score =
    runResult.ok && runResult.totalCount > 0
      ? Math.round((runResult.passedCount / runResult.totalCount) * 100)
      : isSolved
        ? 100
        : 0

  const nextStatus = isSolved ? 'solved' : 'attempted'
  const updatedSpec = {
    ...doc.spec,
    lastRun: runResult,
    lastReview: review || doc.spec?.lastReview || null
  }

  const updatedMd = serializeCodingPracticeDocument({
    meta: {
      ...doc.meta,
      solution_file: solutionRel,
      status: nextStatus,
      score,
      last_submitted_at: new Date().toISOString()
    },
    descriptionMarkdown: doc.descriptionMarkdown,
    spec: updatedSpec
  })

  await fs.writeFile(doc.path, updatedMd, 'utf-8')
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return {
    item: updatedItem,
    list,
    runResult,
    review,
    aiError
  }
}

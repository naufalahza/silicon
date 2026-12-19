import { join, relative, dirname } from 'path'
import fs from 'fs/promises'
import {
  getPracticeQuestionsDir,
  getPracticeCodingDir,
  writeTextAtomic,
  writeJsonAtomic,
  resolveUniqueQuestionJsonPath,
  resolveUniqueCodingDir,
  assertInsidePracticeDir
} from '../utils/practiceStorage.js'
import {
  serializeQuestionPracticeJson,
  serializeCodingPracticeJson,
  normalizeCodingFiles
} from '../utils/practiceJson.js'
import { runStructuredAiCompletion, AiServiceError } from '../aiChatService.js'
import {
  normalizeAnswer,
  normalizeQuestionTree,
  flattenAnswerTargets,
  normalizeCodingMode,
  normalizeCodingLanguageMode,
  normalizeAllowedLanguages,
  normalizeBugIdentification
} from '../practiceParser.js'
import {
  getLangMeta,
  getCommentPrefixForLanguage,
  normalizeQuestionLanguageLabel,
  ensureCodingSectionMarkers,
  buildDefaultStarterTemplate
} from './codingTemplates.js'
import {
  MULTIPLE_CHOICE_MARKDOWN_RULE,
  getMultipleChoiceDifficultyGuidance
} from './multipleChoiceGuidelines.js'
import {
  clampAiPracticeDifficulty,
  getDifficultyDescription,
  extractJsonFromAiText,
  loadSelectedNotesContext,
  loadActiveSkillsText,
  invalidatePracticeSummaryCache,
  readPracticeItem,
  listPracticeItems
} from './practiceRepository.js'

function sanitizeNewQuestionAnswers(questionTree) {
  const cleanAnswerForNew = (ans) => {
    if (!ans) return null
    const norm = normalizeAnswer(ans)
    if (!norm) return null
    if (norm.type === 'multiple_choice') {
      if (Object.keys(norm.options || {}).length < 2) return null
      return {
        type: 'multiple_choice',
        status: 'unanswered',
        selected: null,
        options: norm.options,
        explanation: ''
      }
    }
    if (norm.type === 'numeric') {
      return {
        type: 'numeric',
        status: 'unanswered',
        hint: norm.hint || 'Masukkan jawaban berupa bilangan',
        value: null,
        explanation: ''
      }
    }
    if (norm.type === 'short_text') {
      return {
        type: 'short_text',
        status: 'unanswered',
        hint: norm.hint || '',
        value: '',
        explanation: ''
      }
    }
    return {
      type: 'markdown_text',
      status: 'unanswered',
      hint: norm.hint || '',
      value: '',
      explanation: ''
    }
  }

  function cleanSubList(subs) {
    const out = []
    for (const node of Array.isArray(subs) ? subs : []) {
      const cleanedAns = cleanAnswerForNew(node.answer)
      const cleanedChildren = cleanSubList(node.sub_questions)
      if (!cleanedAns && cleanedChildren.length === 0) continue
      out.push({
        ...node,
        answer: cleanedAns,
        sub_questions: cleanedChildren
      })
    }
    return out
  }

  return {
    ...questionTree,
    answer: cleanAnswerForNew(questionTree.answer),
    sub_questions: cleanSubList(questionTree.sub_questions)
  }
}

function buildQuestionTreeFromAiPayload(rawPayload = {}, { fallbackField = '', fallbackDifficulty = 3 } = {}) {
  if (!rawPayload || typeof rawPayload !== 'object') return null

  let candidate = null

  if (rawPayload.question && typeof rawPayload.question === 'object' && !Array.isArray(rawPayload.question)) {
    candidate = {
      difficulty: clampAiPracticeDifficulty(rawPayload.question.difficulty ?? rawPayload.difficulty, fallbackDifficulty),
      field: String(rawPayload.question.field || rawPayload.field || fallbackField).trim(),
      style: rawPayload.question.style || rawPayload.style || '',
      prompt: rawPayload.question.prompt || rawPayload.prompt || '',
      answer: rawPayload.question.answer || null,
      sub_questions: rawPayload.question.sub_questions || rawPayload.question.subQuestions || []
    }
  } else if (
    rawPayload.prompt ||
    rawPayload.answer ||
    (Array.isArray(rawPayload.sub_questions) && rawPayload.sub_questions.length > 0) ||
    (Array.isArray(rawPayload.subQuestions) && rawPayload.subQuestions.length > 0)
  ) {
    candidate = {
      difficulty: clampAiPracticeDifficulty(rawPayload.difficulty, fallbackDifficulty),
      field: String(rawPayload.field || fallbackField).trim(),
      style: rawPayload.style || '',
      prompt: rawPayload.prompt || rawPayload.intro || '',
      answer: rawPayload.answer || null,
      sub_questions: rawPayload.sub_questions || rawPayload.subQuestions || []
    }
  } else if (Array.isArray(rawPayload.questions) && rawPayload.questions.length > 0) {
    if (rawPayload.questions.length === 1) {
      const only = rawPayload.questions[0]
      candidate = {
        difficulty: clampAiPracticeDifficulty(only.difficulty ?? rawPayload.difficulty, fallbackDifficulty),
        field: String(only.field || rawPayload.field || fallbackField).trim(),
        style: only.style || rawPayload.style || '',
        prompt: [rawPayload.intro, only.prompt].filter((s) => String(s || '').trim()).join('\n\n'),
        answer: only.answer || null,
        answers: only.answers,
        sub_questions: only.sub_questions || only.subQuestions || []
      }
    } else {
      candidate = {
        difficulty: clampAiPracticeDifficulty(rawPayload.difficulty, fallbackDifficulty),
        field: String(rawPayload.field || fallbackField).trim(),
        style: 'long_form',
        prompt: String(rawPayload.intro || rawPayload.title || '').trim(),
        answer: null,
        sub_questions: rawPayload.questions.map((q) => ({
          prompt: q.prompt || '',
          answer: q.answer || null,
          answers: q.answers,
          sub_questions: q.sub_questions || q.subQuestions || []
        }))
      }
    }
  }

  if (!candidate) return null

  const normalized = normalizeQuestionTree(candidate, fallbackField, fallbackDifficulty)
  const sanitized = sanitizeNewQuestionAnswers(normalized)
  const targets = flattenAnswerTargets(sanitized)
  if (targets.length === 0) return null

  return sanitized
}

export async function generateQuestionPractice({
  workspacePath,
  field = '',
  subtopic = '',
  language = '',
  selectedNotePaths = [],
  goal = '',
  extraInstructions = '',
  difficulty = 2,
  style = 'auto',
  answerFormat = 'mixed',
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanDiff = clampAiPracticeDifficulty(difficulty, 2)

  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const styleInstruction =
    style === 'to_the_point'
      ? 'Susun sebagai SATU soal langsung (to-the-point) yang ringkas, jelas, tajam, dan langsung memiliki 1 komponen jawaban (`answer`) tanpa `sub_questions`.'
      : style === 'long_form'
        ? 'Susun sebagai SATU soal teks panjang (long-form) bergaya ujian/buku teks perguruan tinggi (seperti soal CLRS/MIT) dengan paragraf konteks utama di `prompt` dan beberapa sub-soal terstruktur di `sub_questions` (dapat memiliki 1 atau 2 lapis sub-soal jika konsepnya bertingkat).'
        : 'Pilih secara cerdas antara SATU soal langsung (`style: "to_the_point"` tanpa `sub_questions`) ATAU SATU soal teks panjang bertingkat (`style: "long_form"` dengan 1 atau beberapa lapis `sub_questions`) sesuai karakter materi atau dokumen sumber.'

  const mcGuidance = getMultipleChoiceDifficultyGuidance(cleanDiff)
  const formatMap = {
    multiple_choice:
      `Gunakan tipe jawaban \`"multiple_choice"\` dengan TEPAT 5 opsi jawaban (\`A\`, \`B\`, \`C\`, \`D\`, \`E\`) dalam format Markdown yang konsisten, variansi panjang/struktur rendah, dan tidak membocorkan kunci jawaban. ${mcGuidance}`,
    numeric:
      'Gunakan tipe jawaban `"numeric"` berupa bilangan bulat/desimal dengan petunjuk satuan/format yang jelas di `"hint"`.',
    short_text:
      'Gunakan tipe jawaban `"short_text"` berupa teks singkat (istilah, notasi kompleksitas, ekspresi singkat) dengan petunjuk format singkat di `"hint"`.',
    markdown_text:
      'Gunakan tipe jawaban `"markdown_text"` berupa uraian/pembuktian/analisis dalam format Markdown (+ rumus LaTeX bila relevan) dengan panduan singkat di `"hint"`.',
    mixed:
      `Pilih tipe jawaban paling tepat di antara 4 tipe: \`"multiple_choice"\` (WAJIB tepat 5 opsi A, B, C, D, E dalam format Markdown dengan variansi rendah sesuai tingkat kesulitan), \`"numeric"\` (bilangan), \`"short_text"\` (teks singkat), atau \`"markdown_text"\` (uraian/pembuktian Markdown). Untuk soal bertingkat, kombinasikan tipe jawaban yang paling sesuai untuk tiap sub-soal. ${mcGuidance}`
  }
  const formatInstruction = formatMap[answerFormat] || formatMap.mixed

  const systemPrompt = `Kamu adalah Evaluator & Perancang Soal Ahli untuk Aplikasi Pembelajaran Software Engineering tingkat perguruan tinggi.
Gunakan Bahasa Indonesia yang jelas, presisi, dan akademis.
Aturan Mutlak:
1. Kamu merancang SATU Latihan Soal tunggal per permintaan (bukan paket banyak soal terpisah). Soal tersebut bisa langsung *to-the-point* atau teks panjang dengan 1 atau beberapa lapis sub-soal yang saling berkaitan secara mendalam.
2. Soal WAJIB relevan dengan bidang ilmu yang diminta dan penerapannya dalam Software Engineering / ilmu komputer / matematika pendukung.
3. Hanya gunakan 4 tipe jawaban resmi:
   - "multiple_choice": WAJIB memiliki TEPAT 5 opsi jawaban (A, B, C, D, E). ${MULTIPLE_CHOICE_MARKDOWN_RULE} ${mcGuidance}
   - "numeric": jawaban berupa bilangan (bulat atau desimal, jelas satuannya di "hint").
   - "short_text": jawaban berupa teks singkat.
   - "markdown_text": jawaban berupa teks panjang/pembuktian/penjelasan dalam format Markdown.
4. DILARANG membocorkan kunci jawaban di dalam teks prompt, opsi, maupun hint.
5. Mendukung penuh Markdown, rumus matematika LaTeX ($...$ inline dan $$...$$ blok), serta blok kode. DILARANG membungkus rumus LaTeX ($...$ atau $$...$$) di dalam inline code backtick (\`...\`) maupun blok kode (\`\`\`...\`\`\`); tulis $...$ langsung di teks biasa dan gunakan backtick HANYA untuk kode program.
6. Jangan pernah menyebut kode spesifikasi internal atau nama file tersembunyi.
7. Keluarkan HANYA satu objek JSON valid tanpa teks pengantar atau penutup lain.${skillsText}`

  const userPrompt = `Buat SATU Latihan Soal dengan spesifikasi berikut:
- Bidang/Topik: ${field || '(Opsional — kosongkan jika tidak terhubung ke bidang tertentu)'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Gaya Soal: ${styleInstruction}
- Tipe Jawaban: ${formatInstruction}
- Tujuan Pemahaman: ${goal || 'Menguji pemahaman konsep inti, analisis, dan penerapannya.'}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}

${
  contextText
    ? `Gunakan catatan pelajar berikut sebagai acuan utama penyusunan soal:\n\n${contextText}`
    : field
      ? `Catatan acuan belum dipilih, susun soal berkualitas setara kurikulum perguruan tinggi untuk bidang "${field}"${subtopic ? ` khusus subtopik "${subtopic}"` : ''}.`
      : `Catatan acuan belum dipilih, susun soal berkualitas setara kurikulum perguruan tinggi${subtopic ? ` khusus subtopik "${subtopic}"` : ''}.`
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:

Jika soal LANGSUNG (to_the_point, tanpa sub-soal):
{
  "title": "Judul soal yang ringkas, spesifik, dan jelas",
  "field": "${field || ''}",
  "language": "Kosongkan \"\" jika agnostik bahasa, atau isi nama bahasa pemrograman jika soal spesifik membahas bahasa tertentu (mis. \"Python\")",
  "style": "to_the_point",
  "difficulty": ${cleanDiff},
  "prompt": "Pernyataan soal langsung (mendukung Markdown & $...$ langsung tanpa backtick)",
  "answer": {
    "type": "numeric | multiple_choice | short_text | markdown_text",
    "hint": "Petunjuk singkat (untuk numeric / short_text / markdown_text)",
    "options": {
      "A": "Opsi A (hanya jika multiple_choice)",
      "B": "Opsi B",
      "C": "Opsi C",
      "D": "Opsi D",
      "E": "Opsi E"
    }
  }
}

Jika soal TEKS PANJANG / BERTINGKAT (long_form, dengan 1 atau beberapa lapis sub-soal):
{
  "title": "Judul soal yang ringkas, spesifik, dan jelas",
  "field": "${field || ''}",
  "language": "Kosongkan \"\" jika agnostik bahasa, atau isi nama bahasa pemrograman jika soal spesifik membahas bahasa tertentu (mis. \"Python\")",
  "style": "long_form",
  "difficulty": ${cleanDiff},
  "prompt": "Paragraf konteks/pernyataan masalah utama (mendukung Markdown & $...$)",
  "sub_questions": [
    {
      "label": "a",
      "prompt": "Pertanyaan sub-soal a",
      "answer": {
        "type": "markdown_text",
        "hint": "Petunjuk singkat"
      }
    },
    {
      "label": "b",
      "prompt": "Konteks sub-soal b (bisa memiliki sub_questions lapis kedua seperti i, ii jika relevan)",
      "sub_questions": [
        {
          "label": "i",
          "prompt": "Pertanyaan sub-sub-soal i",
          "answer": {
            "type": "numeric",
            "hint": "Masukkan bilangan bulat"
          }
        },
        {
          "label": "ii",
          "prompt": "Pertanyaan sub-sub-soal ii",
          "answer": {
            "type": "multiple_choice",
            "options": { "A": "...", "B": "...", "C": "...", "D": "...", "E": "..." }
          }
        }
      ]
    }
  ]
}

Pastikan setiap leaf sub-soal memiliki "answer" yang valid (dan jika "multiple_choice", wajib tepat 5 opsi A–E).`

  const aiRes = await runStructuredAiCompletion({
    workspacePath,
    model,
    thinkingLevel,
    externalAgentId,
    systemPrompt,
    userPrompt
  })

  const parsed = extractJsonFromAiText(aiRes.text)
  const resolvedField = String(parsed?.field || field || '').trim()
  const questionTree = buildQuestionTreeFromAiPayload(parsed, {
    fallbackField: resolvedField,
    fallbackDifficulty: cleanDiff
  })

  if (!questionTree) {
    throw new AiServiceError(
      'AI mengembalikan format soal yang tidak valid. Silakan coba buat ulang latihan atau ganti model AI.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const title = String(parsed?.title || (subtopic || resolvedField ? `Latihan Soal ${subtopic || resolvedField}` : 'Latihan Soal Baru')).trim()
  const targetDir = getPracticeQuestionsDir(workspacePath)
  const filePath = await resolveUniqueQuestionJsonPath(targetDir, title)

  const jsonContent = serializeQuestionPracticeJson({
    meta: {
      title,
      type: 'questions',
      style: questionTree.style,
      field: resolvedField,
      subtopic: subtopic || '',
      language: normalizeQuestionLanguageLabel(parsed?.language || language),
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: goal || '',
      source_notes: resolvedPaths,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    question: questionTree
  })

  await writeJsonAtomic(filePath, jsonContent)
  invalidatePracticeSummaryCache(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

async function materializeCodingFiles({
  workspacePath,
  solutionDir,
  langMeta,
  title,
  rawStarterCode,
  rawFiles
}) {
  await fs.mkdir(solutionDir, { recursive: true })
  const normalizedFiles = normalizeCodingFiles(rawFiles)
  if (normalizedFiles.length > 0) {
    let entryRelPath = ''
    let entryStarterCode = ''
    for (const fileSpec of normalizedFiles) {
      const targetAbs = await assertInsidePracticeDir(workspacePath, join(solutionDir, fileSpec.name))
      await fs.mkdir(dirname(targetAbs), { recursive: true })
      const content = String(fileSpec.content || '')
      await writeTextAtomic(targetAbs, content && !content.endsWith('\n') ? `${content}\n` : content)
      if (fileSpec.isEntry) {
        entryRelPath = relative(workspacePath, targetAbs).replace(/\\/g, '/')
        entryStarterCode = content
      }
    }
    if (!entryRelPath) {
      const firstAbs = await assertInsidePracticeDir(
        workspacePath,
        join(solutionDir, normalizedFiles[0].name)
      )
      entryRelPath = relative(workspacePath, firstAbs).replace(/\\/g, '/')
      entryStarterCode = String(normalizedFiles[0].content || '')
    }
    return {
      files: normalizedFiles,
      starterCode: entryStarterCode,
      solutionRelPath: entryRelPath
    }
  }

  const solutionFilePath = join(solutionDir, langMeta.fileName)
  const fallbackStarter =
    String(rawStarterCode || '').trim() ||
    buildDefaultStarterTemplate(langMeta.label, title).trim()
  const starterCode = ensureCodingSectionMarkers(fallbackStarter, langMeta.label)
  await writeTextAtomic(solutionFilePath, starterCode ? `${starterCode}\n` : '')
  return {
    files: [],
    starterCode,
    solutionRelPath: relative(workspacePath, solutionFilePath).replace(/\\/g, '/')
  }
}

export async function generateCodingPractice({
  workspacePath,
  field = '',
  subtopic = '',
  selectedNotePaths = [],
  codingMode = 'implementation',
  languageMode = '',
  allowedLanguages = [],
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

  const cleanCodingMode = normalizeCodingMode(codingMode)
  const cleanLangMode = normalizeCodingLanguageMode(
    languageMode || (cleanCodingMode === 'debugging' ? 'restricted' : 'free'),
    cleanCodingMode,
    allowedLanguages
  )
  const langMeta = getLangMeta(language)
  const cleanAllowed =
    cleanLangMode === 'free'
      ? []
      : normalizeAllowedLanguages(allowedLanguages, langMeta.label)
  const effectiveLangLabel =
    cleanLangMode === 'restricted' && cleanAllowed.length > 0 && !cleanAllowed.includes(langMeta.label)
      ? cleanAllowed[0]
      : langMeta.label
  const effectiveLangMeta = getLangMeta(effectiveLangLabel)

  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const { resolvedPaths, contextText } = await loadSelectedNotesContext(
    workspacePath,
    selectedNotePaths
  )
  const skillsText = await loadActiveSkillsText(workspacePath)

  const isDebugging = cleanCodingMode === 'debugging'
  const languageDirective = isDebugging
    ? `Mode Debugging menggunakan kode bermasalah pada bahasa ${effectiveLangMeta.label} (bahasa dibatasi).`
    : cleanLangMode === 'free'
      ? `Bahasa pemrograman BEBAS (language-agnostic). Deskripsi masalah HARUS fokus pada algoritma, struktur data, atau desain yang dapat dikerjakan dengan bahasa apa pun. Sediakan starterCode awal dalam bahasa ${effectiveLangMeta.label} sebagai default.`
      : `Bahasa pemrograman DIBATASI pada: ${cleanAllowed.join(', ')} (bahasa aktif awal: ${effectiveLangMeta.label}). Sesuaikan soal agar relevan menguji pemahaman pada bahasa tersebut.`

  const commentPrefix = getCommentPrefixForLanguage(effectiveLangMeta.label)
  const templateQualityRules = `- Penanda Bagian Terkunci: WAJIB pisahkan boilerplate/import/parsing I/O atau kerangka yang tidak boleh disentuh pelajar dengan komentar penanda eksplisit: "${commentPrefix} Jangan ubah bagian di atas baris ini" dan/atau "${commentPrefix} Jangan ubah bagian di bawah baris ini" (sesuai sintaks komentar bahasa ${effectiveLangMeta.label}).
- Type Hints Eksplisit: WAJIB sertakan type hint/anotasi tipe yang jelas pada parameter fungsi, return type, dan variabel kunci dalam starterCode — terutama untuk bahasa dynamically-typed seperti Python (gunakan anotasi tipe mis. \`def solve(nama_variabel: tipe_data) -> tipe_return:\`, variabel \`hasil: tipe_data = ...\`, serta \`from typing import ...\` bila perlu) dan JavaScript (gunakan JSDoc \`@param {tipe} nama_variabel\` & \`@returns {tipe}\`).`

  const systemPrompt = isDebugging
    ? `Kamu adalah Mentor & Perancang Tantangan Debugging Software Engineering.
Gunakan Bahasa Indonesia yang jelas, presisi, dan profesional.
Aturan Penting:
1. Rancang tantangan Debugging berbasis Standard Input (stdin) dan Standard Output (stdout) dalam bahasa ${effectiveLangMeta.label}.
2. starterCode WAJIB berupa implementasi yang hampir lengkap namun mengandung 1-2 bug realistis dan non-trivial sehingga minimal sebagian test case GAGAL sampai bug diperbaiki.
3. JANGAN membocorkan letak atau perbaikan bug pada descriptionMarkdown maupun komentar kode!
4. Sertakan penanda bagian yang tidak boleh diubah serta type hint eksplisit pada starterCode:
${templateQualityRules}
5. Sertakan objek bugIdentification untuk Tahap 1 agar pelajar HARUS mengidentifikasi akar penyebab bug sebelum editor terbuka untuk mengedit kode. Tipe bisa "markdown_text", "short_text", atau "multiple_choice" (WAJIB tepat 5 opsi A-E dalam format Markdown dengan variansi rendah bila pilihan ganda: ${MULTIPLE_CHOICE_MARKDOWN_RULE} ${getMultipleChoiceDifficultyGuidance(cleanDiff)}).
6. Pastikan seluruh test case memiliki input dan expectedOutput 100% akurat sesuai perilaku program yang BENAR setelah bug diperbaiki (jangan pernah mengosongkan expectedOutput bila program memang mencetak output).
7. Keluarkan HANYA satu objek JSON valid tanpa teks tambahan di luar JSON.${skillsText}`
    : `Kamu adalah Mentor & Perancang Tantangan Implementasi Kode (Algoritma, Struktur Data, & Rekayasa Perangkat Lunak).
Gunakan Bahasa Indonesia yang jelas, presisi, dan profesional.
Aturan Penting:
1. Rancang tantangan pemrograman berbasis Standard Input (stdin) dan Standard Output (stdout) agar solusi dapat dieksekusi langsung dan diverifikasi secara otomatis dengan test case deterministik!
2. ${languageDirective}
3. starterCode WAJIB berupa kerangka kode bersih dalam bahasa ${effectiveLangMeta.label} tanpa membocorkan solusi akhir, serta memenuhi syarat struktur berikut:
${templateQualityRules}
4. Pastikan seluruh test case memiliki "input" dan "expectedOutput" yang 100% akurat dan terverifikasi secara matematis/logis (jangan pernah mengosongkan expectedOutput bila program memang mencetak output).
5. Keluarkan HANYA satu objek JSON valid tanpa teks tambahan di luar JSON.${skillsText}`

  const bugIdSchemaSnippet = isDebugging
    ? `,
  "bugIdentification": {
    "type": "markdown_text | multiple_choice | short_text",
    "prompt": "Pertanyaan tahap 1 untuk mengidentifikasi akar penyebab bug pada kode sebelum mengedit (mendukung Markdown & $LaTeX$)",
    "options": {
      "A": "Opsional — wajib tepat 5 opsi A-E HANYA jika type = multiple_choice",
      "B": "...",
      "C": "...",
      "D": "...",
      "E": "..."
    },
    "hint": "Petunjuk singkat tanpa membocorkan bug secara langsung"
  }`
    : ''

  const userPrompt = `Buat satu soal Latihan Coding dengan spesifikasi berikut:
- Mode Latihan Coding: ${isDebugging ? 'Debugging (Identifikasi Masalah & Perbaikan Bug)' : 'Implementasi (Melengkapi Kerangka Kode untuk Algoritma / Struktur Data / Desain)'}
- Bidang/Topik: ${field || '(Opsional — kosongkan jika tidak terhubung ke bidang tertentu)'}
${subtopic ? `- Subtopik Fokus: ${subtopic}` : ''}
- Kebijakan Bahasa: ${cleanLangMode === 'free' ? `Bahasa Bebas (default awal: ${effectiveLangMeta.label})` : `Bahasa Dibatasi (${cleanAllowed.join(', ')})`}
- Tingkat Kesulitan: ${getDifficultyDescription(cleanDiff)}
- Tujuan Pemahaman: ${goal || (isDebugging ? 'Melatih diagnosis bug, membaca kode secara kritis, dan melakukan perbaikan bersih.' : 'Melatih implementasi algoritma, struktur data, dan rekayasa kode yang bersih.')}
${extraInstructions ? `- Instruksi Tambahan: ${extraInstructions}` : ''}

${
  contextText
    ? `Catatan pelajar yang dijadikan acuan soal:\n\n${contextText}`
    : field
      ? `Susun soal coding berkualitas setara kurikulum perguruan tinggi / wawancara teknis untuk bidang "${field}".`
      : 'Susun soal coding berkualitas setara kurikulum perguruan tinggi / wawancara teknis.'
}

Kembalikan HANYA JSON valid dengan struktur tepat berikut:
{
  "title": "Judul tantangan coding yang ringkas dan jelas",
  "field": "${field || ''}",
  "codingMode": "${cleanCodingMode}",
  "languageMode": "${cleanLangMode}",
  "descriptionMarkdown": "Deskripsi lengkap masalah dalam Markdown (Latar Belakang/Spesifikasi Perilaku yang Diharapkan, Format Input, Format Output, dan Batasan/Constraints). JANGAN menulis ulang contoh Input/Output (Contoh 1, Contoh 2, dst.) di dalam descriptionMarkdown karena contoh uji (testCases dengan isHidden: false) sudah ditampilkan terpisah oleh antarmuka. Boleh memakai $...$ langsung tanpa backtick.",
  "starterCode": "${isDebugging ? `Kode bermasalah (buggy code) dalam bahasa ${effectiveLangMeta.label} dengan penanda '${commentPrefix} Jangan ubah bagian di atas/bawah baris ini' pada bagian I/O/helper serta type hint eksplisit (mis. nama_variabel: tipe_data di Python)` : `Kode kerangka awal siap jalan dalam bahasa ${effectiveLangMeta.label} dengan penanda '${commentPrefix} Jangan ubah bagian di atas/bawah baris ini' untuk area boilerplate & signature, serta type hint eksplisit pada fungsi, parameter, return type, dan variabel (mis. nama_variabel: tipe_data di Python)`}",
  "files": "Opsional — sertakan array [{ \"name\": \"nama_file\", \"content\": \"...\", \"readOnly\": false, \"isEntry\": true }] HANYA jika tantangan memang melibatkan lebih dari satu file (misalnya modul/header terpisah atau file konfigurasi/pembantu readOnly: true)"${bugIdSchemaSnippet},
  "hints": [
    "Petunjuk 1 tanpa membocorkan solusi penuh",
    "Petunjuk 2 terkait edge case atau analisis logika"
  ],
  "testCases": [
    { "description": "Kasus dasar contoh 1", "input": "input stdin", "expectedOutput": "output persis", "isHidden": false },
    { "description": "Kasus dasar contoh 2", "input": "input stdin", "expectedOutput": "output persis", "isHidden": false },
    { "description": "Kasus tepi (edge case)", "input": "input edge case", "expectedOutput": "output edge case", "isHidden": true },
    { "description": "Kasus ukuran lebih besar / kompleks", "input": "input kompleks", "expectedOutput": "output kompleks", "isHidden": true }
  ]
}

Pastikan minimal ada 4 testCases (2 visible isHidden: false, dan 2 hidden isHidden: true).`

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

  const resolvedField = String(parsed.field || field || '').trim()
  const title = String(parsed.title || (subtopic || resolvedField ? `Latihan Coding ${subtopic || resolvedField}` : 'Latihan Coding Baru')).trim()
  const codingDir = getPracticeCodingDir(workspacePath)
  const { problemJsonPath: filePath, solutionsDir: solutionDir } = await resolveUniqueCodingDir(
    codingDir,
    title
  )

  const { files: normalizedFiles, starterCode, solutionRelPath } = await materializeCodingFiles({
    workspacePath,
    solutionDir,
    langMeta: effectiveLangMeta,
    title,
    rawStarterCode: parsed.starterCode,
    rawFiles: parsed.files
  })

  const testCases = parsed.testCases.map((tc, idx) => ({
    id: `tc_${idx + 1}`,
    description: String(tc.description || `Kasus Uji ${idx + 1}`).trim(),
    input: String(tc.input ?? ''),
    expectedOutput: String(tc.expectedOutput ?? tc.expected_output ?? tc.expected ?? tc.output ?? ''),
    isHidden: Boolean(tc.isHidden ?? tc.is_hidden)
  }))

  const hasAnyExpectedOutput = testCases.some((tc) => tc.expectedOutput.trim() !== '')
  if (!hasAnyExpectedOutput) {
    throw new AiServiceError(
      'AI menghasilkan kasus uji tanpa nilai output yang diharapkan. Silakan coba generate ulang.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const hints = Array.isArray(parsed.hints)
    ? parsed.hints.map((h) => String(h || '').trim()).filter(Boolean)
    : []

  const bugIdentification = isDebugging
    ? normalizeBugIdentification(
        {
          ...(parsed.bugIdentification || parsed.bug_identification || {}),
          status: 'unanswered',
          selected: null,
          studentAnswer: '',
          explanation: '',
          unlocked: false
        },
        'debugging'
      )
    : null

  const starterCodeByLanguage = {
    ...(parsed.starterCodeByLanguage && typeof parsed.starterCodeByLanguage === 'object'
      ? parsed.starterCodeByLanguage
      : {}),
    [effectiveLangMeta.label]: starterCode
  }

  const jsonContent = serializeCodingPracticeJson({
    meta: {
      title,
      type: 'coding',
      coding_mode: cleanCodingMode,
      language_mode: cleanLangMode,
      allowed_languages: cleanAllowed,
      field: resolvedField,
      subtopic: subtopic || '',
      language: effectiveLangMeta.label,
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
      codingMode: cleanCodingMode,
      languageMode: cleanLangMode,
      allowedLanguages: cleanAllowed,
      language: effectiveLangMeta.label,
      starterCode,
      starterCodeByLanguage,
      ...(normalizedFiles.length > 0 ? { files: normalizedFiles } : {}),
      bugIdentification,
      testCases,
      hints,
      lastRun: null,
      lastReview: null
    }
  })

  await writeJsonAtomic(filePath, jsonContent)
  invalidatePracticeSummaryCache(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)

  return { item, list }
}

export async function createPracticeFromStructuredData({
  workspacePath,
  category = 'questions',
  title = '',
  field = '',
  subtopic = '',
  difficulty = 3,
  goal = '',
  sourceNotes = [],
  style = '',
  prompt = '',
  answer = null,
  subQuestions = [],
  sub_questions = [],
  question = null,
  intro = '',
  questions = [],
  codingMode = 'implementation',
  languageMode = '',
  allowedLanguages = [],
  language = 'Python',
  descriptionMarkdown = '',
  starterCode = '',
  starterCodeByLanguage = null,
  files = null,
  bugIdentification = null,
  hints = [],
  testCases = []
}) {
  if (!workspacePath) {
    throw new Error('Workspace aktif belum dipilih.')
  }

  const cleanCat = String(category || 'questions').trim().toLowerCase() === 'coding' ? 'coding' : 'questions'
  const cleanDiff = clampAiPracticeDifficulty(difficulty, 3)
  const resolvedField = String(field || '').trim()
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
    const cleanCodingMode = normalizeCodingMode(codingMode)
    const cleanLangMode = normalizeCodingLanguageMode(
      languageMode || (cleanCodingMode === 'debugging' ? 'restricted' : 'restricted'),
      cleanCodingMode,
      allowedLanguages
    )
    const initialLangMeta = getLangMeta(language)
    const cleanAllowed =
      cleanLangMode === 'free'
        ? []
        : normalizeAllowedLanguages(allowedLanguages, initialLangMeta.label)
    const effectiveLang =
      cleanLangMode === 'restricted' && cleanAllowed.length > 0 && !cleanAllowed.includes(initialLangMeta.label)
        ? cleanAllowed[0]
        : initialLangMeta.label
    const langMeta = getLangMeta(effectiveLang)

    const resolvedTitle = String(title || (cleanSubtopic || resolvedField ? `Latihan Coding ${cleanSubtopic || resolvedField}` : 'Latihan Coding Baru')).trim()
    const codingDir = getPracticeCodingDir(workspacePath)
    const { problemJsonPath: filePath, solutionsDir: solutionDir } = await resolveUniqueCodingDir(
      codingDir,
      resolvedTitle
    )

    const {
      files: normalizedFiles,
      starterCode: cleanStarter,
      solutionRelPath
    } = await materializeCodingFiles({
      workspacePath,
      solutionDir,
      langMeta,
      title: resolvedTitle,
      rawStarterCode: starterCode,
      rawFiles: files
    })

    const normalizedTests = rawTests.map((tc, idx) => ({
      id: `tc_${idx + 1}`,
      description: String(tc?.description || `Kasus Uji ${idx + 1}`).trim(),
      input: String(tc?.input ?? ''),
      expectedOutput: String(tc?.expectedOutput ?? tc?.expected_output ?? tc?.expected ?? tc?.output ?? ''),
      isHidden: Boolean(tc?.isHidden ?? tc?.is_hidden)
    }))
    const normalizedHints = Array.isArray(hints)
      ? hints.map((h) => String(h || '').trim()).filter(Boolean)
      : []

    const normalizedBugId =
      cleanCodingMode === 'debugging'
        ? normalizeBugIdentification(
            {
              ...(bugIdentification || {}),
              status: 'unanswered',
              selected: null,
              studentAnswer: '',
              explanation: '',
              unlocked: bugIdentification?.enabled === false
            },
            'debugging'
          )
        : null

    const normalizedStarterMap = {
      ...(starterCodeByLanguage && typeof starterCodeByLanguage === 'object' ? starterCodeByLanguage : {}),
      [langMeta.label]: cleanStarter
    }

    const jsonContent = serializeCodingPracticeJson({
      meta: {
        title: resolvedTitle,
        type: 'coding',
        coding_mode: cleanCodingMode,
        language_mode: cleanLangMode,
        allowed_languages: cleanAllowed,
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
        codingMode: cleanCodingMode,
        languageMode: cleanLangMode,
        allowedLanguages: cleanAllowed,
        language: langMeta.label,
        starterCode: cleanStarter,
        starterCodeByLanguage: normalizedStarterMap,
        ...(normalizedFiles.length > 0 ? { files: normalizedFiles } : {}),
        bugIdentification: normalizedBugId,
        testCases: normalizedTests,
        hints: normalizedHints,
        lastRun: null,
        lastReview: null
      }
    })

    await writeJsonAtomic(filePath, jsonContent)
    invalidatePracticeSummaryCache(filePath)
    const item = await readPracticeItem(workspacePath, filePath)
    const list = await listPracticeItems(workspacePath)
    return { item, list }
  }

  const questionTree = buildQuestionTreeFromAiPayload(
    {
      title,
      field: resolvedField,
      difficulty: cleanDiff,
      style,
      prompt,
      answer,
      sub_questions: Array.isArray(sub_questions) && sub_questions.length > 0 ? sub_questions : subQuestions,
      question,
      intro,
      questions
    },
    {
      fallbackField: resolvedField,
      fallbackDifficulty: cleanDiff
    }
  )

  if (!questionTree) {
    throw new Error(
      'Struktur soal belum valid. Sertakan pertanyaan serta minimal satu komponen jawaban (Pilihan Ganda 5 opsi, Isian Bilangan, Isian Singkat, atau Teks Markdown) di tingkat utama maupun sub-soal.'
    )
  }

  const resolvedTitle = String(title || (cleanSubtopic || resolvedField ? `Latihan Soal ${cleanSubtopic || resolvedField}` : 'Latihan Soal Baru')).trim()
  const targetDir = getPracticeQuestionsDir(workspacePath)
  const filePath = await resolveUniqueQuestionJsonPath(targetDir, resolvedTitle)

  const jsonContent = serializeQuestionPracticeJson({
    meta: {
      title: resolvedTitle,
      type: 'questions',
      style: questionTree.style,
      field: resolvedField,
      subtopic: cleanSubtopic,
      language: normalizeQuestionLanguageLabel(language),
      difficulty: cleanDiff,
      status: 'unanswered',
      goal: cleanGoal,
      source_notes: resolvedSourceNotes,
      created_at: new Date().toISOString(),
      last_submitted_at: ''
    },
    question: questionTree
  })

  await writeJsonAtomic(filePath, jsonContent)
  invalidatePracticeSummaryCache(filePath)
  const item = await readPracticeItem(workspacePath, filePath)
  const list = await listPracticeItems(workspacePath)
  return { item, list }
}

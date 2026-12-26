import { relative, resolve } from 'path'

const MAX_DESC_CHARS = 4000
const MAX_CODE_CHARS = 8000
const REVIEW_HEADING_RE =
  /^### (Solusi Diterima|Perlu Perbaikan|Review AI Tidak Tersedia|Hasil Pengiriman Solusi)\b/

export function buildCodingSubmissionMention(workspacePath, codingContext) {
  const label = String(codingContext?.title || '').trim()
  const rawPath = String(codingContext?.filePath || '').trim()
  if (!label || !rawPath || !workspacePath) return null
  const relPath = relative(resolve(workspacePath), resolve(rawPath)).replace(/\\/g, '/')
  if (!relPath || relPath.startsWith('..')) return null
  return {
    type: 'practice',
    category: 'coding',
    label,
    path: relPath,
    ...(codingContext?.field ? { fieldName: String(codingContext.field).trim() } : {})
  }
}

export function buildPracticeReferenceTutorRules(categories = []) {
  const normalized = new Set(
    (Array.isArray(categories) ? categories : [])
      .map((c) => String(c || '').trim().toLowerCase())
      .filter((c) => c === 'coding' || c === 'question')
  )
  const hasCoding = normalized.has('coding')
  const hasQuestion = normalized.has('question')
  const scope =
    hasCoding && hasQuestion
      ? 'latihan soal & latihan coding'
      : hasCoding
        ? 'latihan coding'
        : 'latihan soal'

  return [
    `### Aturan Pengajar untuk Referensi ${scope} (WAJIB DIPATUHI)`,
    `Percakapan ini mereferensikan item **${scope}**. Seluruh aturan bimbingan belajar berikut berlaku ketat:`,
    '1. **DILARANG KERAS MEMBERIKAN JAWABAN LANGSUNG (ATURAN MUTLAK):**',
    '   - **JANGAN PERNAH** menyebutkan kunci jawaban, opsi benar, angka hasil akhir, atau menulis kode solusi/perbaikan lengkap siap salin-tempel.',
    '   - Tetap tolak dengan sopan apabila pengguna meminta jawaban langsung secara eksplisit, lalu arahkan dengan petunjuk konseptual atau pertanyaan pemantik.',
    '2. **Pandu Bertahap (Socratic Guidance):** Jelaskan maksud soal, konsep dasar terkait, cara memecah masalah, atau cara menelusuri kesalahan agar pelajar menemukan jawabannya sendiri.',
    '3. **Jangan Membocorkan Evaluasi Internal:** Jangan menebak atau membocorkan hidden test case, kunci jawaban, maupun rubrik penilaian internal.'
  ].join('\n')
}

function formatQuestionPromptSafe(q, depth = 0) {
  if (!q || typeof q !== 'object' || depth > 5) return []
  const indent = '  '.repeat(depth)
  const lines = []
  const prompt = String(q.prompt || q.question || q.title || '').trim()
  if (prompt) lines.push(`${indent}- ${prompt}`)
  const opts = q.options && typeof q.options === 'object' ? Object.entries(q.options) : []
  if (opts.length > 0) {
    lines.push(
      `${indent}  Opsi: ${opts
        .map(([k, v]) => `${k}. ${typeof v === 'object' ? v?.text || v?.label || '' : String(v ?? '')}`)
        .join(' | ')}`
    )
  }
  const subs = Array.isArray(q.subQuestions)
    ? q.subQuestions
    : Array.isArray(q.sub_questions)
      ? q.sub_questions
      : []
  for (const sub of subs) {
    lines.push(...formatQuestionPromptSafe(sub, depth + 1))
  }
  return lines
}

export function buildPracticeMentionSection(item) {
  if (!item || typeof item !== 'object') return ''
  const meta = item.meta || {}
  const spec = item.spec || {}
  const isCoding = item.category === 'coding'
  const title = String(meta.title || item.title || item.fileName || 'Latihan').trim()
  const field = String(meta.field || item.field || '').trim()
  const difficulty = meta.difficulty ?? item.difficulty ?? null
  const lines = [
    `### ${isCoding ? 'Latihan Coding' : 'Latihan Soal'} Referensi: ${title}`,
    [
      field ? `Bidang: ${field}` : '',
      difficulty ? `Kesulitan: ${difficulty}/10` : '',
      isCoding
        ? `Mode: ${spec.codingMode === 'debugging' ? 'Debugging' : 'Implementasi'} | Bahasa: ${meta.language || spec.language || 'Python'}`
        : `Gaya: ${spec.style === 'long_form' ? 'Teks Panjang' : 'Langsung'}`
    ]
      .filter(Boolean)
      .join(' | ')
  ]

  if (isCoding) {
    const desc = String(item.descriptionMarkdown || '').trim().slice(0, 2600)
    if (desc) lines.push('', desc)
    const bugPrompt = spec.bugIdentification?.enabled
      ? String(spec.bugIdentification.prompt || '').trim().slice(0, 600)
      : ''
    if (bugPrompt) lines.push('', `Identifikasi Bug (Tahap 1): ${bugPrompt}`)
    const visibleCases = (Array.isArray(spec.testCases) ? spec.testCases : []).filter(
      (tc) => tc && !tc.isHidden
    )
    if (visibleCases.length > 0) {
      lines.push('', 'Contoh Uji Terbuka:')
      for (const tc of visibleCases.slice(0, 4)) {
        lines.push(
          `- Input \`${String(tc.input ?? '').replace(/\n/g, '\\n').slice(0, 200)}\` -> Output \`${String(tc.expectedOutput ?? '').replace(/\n/g, '\\n').slice(0, 200)}\``
        )
      }
    }
    const studentCode = String(item.studentCode ?? '').trim().slice(0, 2400)
    if (studentCode) {
      lines.push('', 'Kode Pelajar Saat Ini:', '```', studentCode, '```')
    }
    return lines.join('\n')
  }

  const contextMd = String(spec.contextMarkdown || item.contextMarkdown || '').trim().slice(0, 1600)
  if (contextMd) lines.push('', contextMd)
  const promptLines = formatQuestionPromptSafe(spec.question || spec)
  if (promptLines.length > 0) {
    lines.push('', 'Pertanyaan:', ...promptLines)
  } else if (item.descriptionMarkdown) {
    lines.push('', String(item.descriptionMarkdown).trim().slice(0, 2600))
  }
  return lines.join('\n')
}

export function getNextCodingSubmissionNumber(thread) {
  const existingCount = Number(thread?.codingSubmissionCount)
  if (Number.isInteger(existingCount) && existingCount >= 0) {
    return existingCount + 1
  }
  const messages = Array.isArray(thread?.uiMessages) ? thread.uiMessages : []
  const taggedCount = messages.filter(
    (msg) => msg?.role === 'user' && msg?.meta?.kind === 'coding_submission'
  ).length
  if (taggedCount > 0) return taggedCount + 1
  const legacyReviewCount = messages.filter(
    (msg) => msg?.role === 'assistant' && REVIEW_HEADING_RE.test(String(msg?.text || '').trim())
  ).length
  return legacyReviewCount + 1
}

function truncateText(value, maxChars) {
  const text = String(value || '').trim()
  if (!text || text.length <= maxChars) return text
  return `${text.slice(0, maxChars)}\n... (dipotong karena panjang)`
}

export function sanitizeCodingContext(raw) {
  if (!raw || typeof raw !== 'object') return null
  const title = String(raw.title || '').trim()
  const field = String(raw.field || '').trim()
  const codingMode = String(raw.codingMode || 'implementation').trim()
  const language = String(raw.language || '').trim()
  const difficulty = Number.isFinite(Number(raw.difficulty)) ? Number(raw.difficulty) : null
  const descriptionMarkdown = truncateText(raw.descriptionMarkdown, MAX_DESC_CHARS)
  const currentCode = truncateText(raw.currentCode, MAX_CODE_CHARS)

  const visibleTestCases = Array.isArray(raw.visibleTestCases)
    ? raw.visibleTestCases.slice(0, 6).map((tc) => ({
        description: String(tc?.description || '').trim(),
        input: truncateText(tc?.input, 600),
        expectedOutput: truncateText(tc?.expectedOutput, 600)
      }))
    : []

  const bugPrompt = raw.bugIdentification?.enabled
    ? truncateText(raw.bugIdentification.prompt, 1000)
    : ''

  const lastRunSummary =
    raw.lastRun && Number.isFinite(Number(raw.lastRun.total))
      ? {
          passed: Number(raw.lastRun.passed) || 0,
          total: Number(raw.lastRun.total) || 0,
          allPassed: Boolean(raw.lastRun.allPassed)
        }
      : null

  const files = Array.isArray(raw.files)
    ? raw.files
        .slice(0, 10)
        .filter((f) => f && typeof f === 'object' && String(f.name || '').trim())
        .map((f) => ({
          name: String(f.name).trim(),
          content: truncateText(f.content, MAX_CODE_CHARS),
          readOnly: Boolean(f.readOnly),
          isEntry: Boolean(f.isEntry)
        }))
    : []

  return {
    filePath: String(raw.filePath || '').trim(),
    title,
    field,
    difficulty,
    codingMode,
    language,
    descriptionMarkdown,
    visibleTestCases,
    bugPrompt,
    currentCode,
    files,
    lastRunSummary
  }
}

export function buildCodingTutorPromptSection(rawContext) {
  const ctx = sanitizeCodingContext(rawContext)
  if (!ctx) return ''

  const metaParts = [
    ctx.field ? `Bidang: ${ctx.field}` : '',
    ctx.difficulty ? `Kesulitan: ${ctx.difficulty}/10` : '',
    ctx.codingMode ? `Mode: ${ctx.codingMode === 'debugging' ? 'Debugging' : 'Implementasi'}` : '',
    ctx.language ? `Bahasa: ${ctx.language}` : ''
  ].filter(Boolean)

  const lines = [
    '### Peran Khusus: Pengajar / Mentor Latihan Coding (WAJIB DIPATUHI)',
    `Kamu sedang mendampingi pelajar di ruang **Latihan Coding** untuk soal **"${ctx.title || 'Latihan Coding'}"**${metaParts.length > 0 ? ` (${metaParts.join(' • ')})` : ''}.`,
    '',
    '**Tugas Utamamu sebagai Pengajar:**',
    '1. **Perjelas Maksud Soal:** Bantu pelajar memahami tujuan soal, spesifikasi perilaku program, format input/output, batasan (constraints), dan alur contoh uji bila ada bagian soal yang membingungkan.',
    '2. **Pandu Bertahap (Socratic Guidance):** Berikan petunjuk konseptual, pertanyaan pemantik, cara memecah masalah, atau cara menelusuri bug pada kode pelajar agar pelajar berpikir dan menyelesaikannya sendiri.',
    '3. **DILARANG KERAS MEMBERIKAN JAWABAN LANGSUNG (ATURAN MUTLAK):**',
    '   - **JANGAN PERNAH** menuliskan kode solusi lengkap atau potongan kode implementasi/perbaikan siap salin-tempel untuk menyelesaikan soal ini.',
    '   - **JANGAN PERNAH** menulis ulang fungsi utama atau jawaban akhir secara langsung, meskipun pelajar memintanya secara eksplisit.',
    '   - Jika pelajar meminta kode jawaban langsung, tolak dengan sopan lalu arahkan dengan petunjuk konsep, sketsa alur logika non-kode, atau pertanyaan pemantik.'
  ]

  if (ctx.descriptionMarkdown) {
    lines.push('', '**Deskripsi Soal Saat Ini:**', ctx.descriptionMarkdown)
  }

  if (ctx.bugPrompt) {
    lines.push('', '**Pertanyaan Identifikasi Bug (Tahap 1):**', ctx.bugPrompt)
  }

  if (ctx.visibleTestCases.length > 0) {
    lines.push('', '**Contoh Uji Terbuka:**')
    ctx.visibleTestCases.forEach((tc, idx) => {
      lines.push(
        `- Contoh ${idx + 1}${tc.description ? ` (${tc.description})` : ''}: Input \`${tc.input.replace(/\n/g, '\\n')}\` -> Output \`${tc.expectedOutput.replace(/\n/g, '\\n')}\``
      )
    })
  }

  if (ctx.lastRunSummary) {
    lines.push(
      '',
      `**Hasil Eksekusi Terakhir:** ${ctx.lastRunSummary.passed}/${ctx.lastRunSummary.total} test case lulus.`
    )
  }

  if (ctx.files && ctx.files.length > 1) {
    lines.push('', `**File Kode Terlibat (${ctx.language || 'teks'}):**`)
    for (const file of ctx.files) {
      const roleLabel = file.readOnly ? ' [Terkunci / Read-Only]' : ''
      lines.push(`- **${file.name}**${roleLabel}:`, '```', file.content || '', '```')
    }
  } else if (ctx.currentCode) {
    lines.push(
      '',
      `**Kode Pelajar Saat Ini (${ctx.language || 'teks'}):**`,
      '```',
      ctx.currentCode,
      '```'
    )
  }

  return lines.join('\n')
}

export function formatCodingReviewMarkdown({ review = null, runResult = null, aiError = null } = {}) {
  if (aiError && !review) {
    const errMsg = String(aiError?.message || 'Gagal memperoleh review kode dari AI.').trim()
    return `### Review AI Tidak Tersedia\n\n${errMsg}`
  }

  if (!review || typeof review !== 'object') {
    return '### Hasil Pengiriman Solusi\n\nSolusi telah dikirim dan dievaluasi.'
  }

  const isAccepted = review.verdict === 'accepted'
  const lines = [
    `### ${isAccepted ? 'Solusi Diterima' : 'Perlu Perbaikan'}`
  ]

  if (runResult && Number.isFinite(Number(runResult.total))) {
    lines.push(`**Hasil Test Case:** ${Number(runResult.passed) || 0} / ${Number(runResult.total)} lulus`)
  }

  if (review.summary) {
    lines.push('', review.summary)
  }

  const complexities = []
  if (review.timeComplexity && review.timeComplexity !== '-') {
    complexities.push(`- **Kompleksitas Waktu:** ${review.timeComplexity}`)
  }
  if (review.spaceComplexity && review.spaceComplexity !== '-') {
    complexities.push(`- **Kompleksitas Ruang:** ${review.spaceComplexity}`)
  }
  if (complexities.length > 0) {
    lines.push('', ...complexities)
  }

  if (Array.isArray(review.strengths) && review.strengths.length > 0) {
    lines.push('', '**Kelebihan:**', ...review.strengths.map((s) => `- ${s}`))
  }

  if (Array.isArray(review.improvements) && review.improvements.length > 0) {
    lines.push('', '**Hal yang Perlu Diperbaiki:**', ...review.improvements.map((s) => `- ${s}`))
  }

  if (review.guidance) {
    lines.push('', '**Arahan Langkah Berikutnya:**', review.guidance)
  }

  return lines.join('\n')
}

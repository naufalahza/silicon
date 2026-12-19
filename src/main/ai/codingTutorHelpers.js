const MAX_DESC_CHARS = 4000
const MAX_CODE_CHARS = 8000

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

import { withPracticeFileLock, writeJsonAtomicUnlocked } from '../utils/practiceStorage.js'
import { serializeCodingPracticeJson } from '../utils/practiceJson.js'
import { runStructuredAiCompletion, AiServiceError } from '../aiChatService.js'
import { normalizeCodingLanguageLabel } from '../practiceParser.js'
import { buildDefaultStarterTemplate } from './codingTemplates.js'
import {
  extractJsonFromAiText,
  invalidatePracticeSummaryCache,
  readPracticeItemInternal,
  readPracticeItem,
  listPracticeItems
} from './practiceRepository.js'
import { ensureSolutionFile, runCodingTests } from './codingRunner.js'
import { resolveCodingSubmissionOutcome } from '../utils/codingEvaluation.js'

function isEmptyImprovementPlaceholder(text) {
  const norm = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[.;,!]+$/g, '')
  if (!norm || norm === '-' || norm === 'none' || norm === 'n/a') return true
  return (
    /^(tidak ada|belum ada|tanpa)\s+(perbaikan|saran|masalah|kekurangan|edge\s*case)/.test(norm) ||
    /tidak ada\s+(yang\s+perlu\s+)?diperbaiki/.test(norm) ||
    /no\s+(improvements?|changes?)\s+(needed|required)/.test(norm) ||
    /nothing\s+to\s+improve/.test(norm)
  )
}

export async function saveCodingDraft({
  workspacePath,
  filePath,
  code = '',
  language = null,
  files = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }
  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code, language, files)

  if (!doc.meta.solution_file || doc.meta.solution_file !== solutionRel) {
    await withPracticeFileLock(doc.path, async () => {
      const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
      if (!latestDoc.meta.solution_file || latestDoc.meta.solution_file !== solutionRel) {
        const updatedJson = serializeCodingPracticeJson({
          meta: { ...latestDoc.meta, solution_file: solutionRel },
          descriptionMarkdown: latestDoc.descriptionMarkdown,
          spec: latestDoc.spec
        })
        await writeJsonAtomicUnlocked(doc.path, updatedJson)
        invalidatePracticeSummaryCache(doc.path)
      }
    })
  }

  return { ok: true, solutionFile: solutionRel }
}

export async function switchCodingLanguage({
  workspacePath,
  filePath,
  targetLanguage,
  currentCode = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const nextLang = normalizeCodingLanguageLabel(targetLanguage, '')
  if (!nextLang) {
    throw new Error(`Bahasa pemrograman "${targetLanguage}" tidak dikenali.`)
  }

  const langMode = doc.spec?.languageMode || 'restricted'
  const allowed = Array.isArray(doc.spec?.allowedLanguages) ? doc.spec.allowedLanguages : []
  if (langMode === 'restricted' && !allowed.includes(nextLang)) {
    throw new Error(
      `Soal ini membatasi bahasa pemrograman hanya pada: ${allowed.join(', ') || doc.meta.language}.`
    )
  }

  const prevLang = doc.meta.language || doc.spec?.language || 'Python'
  if (currentCode !== null && currentCode !== undefined) {
    await ensureSolutionFile(workspacePath, doc, currentCode, prevLang)
  }

  const nextStarterMap = { ...(doc.spec?.starterCodeByLanguage || {}) }
  if (!nextStarterMap[nextLang]) {
    nextStarterMap[nextLang] = buildDefaultStarterTemplate(nextLang, doc.meta.title || 'Solusi')
  }

  const { solutionRel } = await ensureSolutionFile(
    workspacePath,
    {
      ...doc,
      spec: {
        ...doc.spec,
        starterCodeByLanguage: nextStarterMap
      }
    },
    null,
    nextLang
  )

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const mergedStarterMap = {
      ...(latestDoc.spec?.starterCodeByLanguage || {}),
      ...nextStarterMap
    }
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        language: nextLang,
        solution_file: solutionRel
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: {
        ...latestDoc.spec,
        language: nextLang,
        starterCode: mergedStarterMap[nextLang],
        starterCodeByLanguage: mergedStarterMap
      }
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    invalidatePracticeSummaryCache(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return { ok: true, item: updatedItem, list }
}

export async function evaluateDebuggingIdentification({
  workspacePath,
  filePath,
  selected = null,
  answer = '',
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }
  if (doc.spec?.codingMode !== 'debugging' || !doc.spec?.bugIdentification) {
    throw new Error('Latihan ini bukan mode Debugging dengan tahap identifikasi bug.')
  }

  const bugId = doc.spec.bugIdentification
  const isMc = bugId.type === 'multiple_choice'
  const cleanSelected = isMc ? String(selected || '').trim().toUpperCase() : null
  const cleanAnswer = String(answer ?? '').trim()

  if (isMc && !cleanSelected) {
    throw new Error('Pilih salah satu opsi identifikasi masalah terlebih dahulu.')
  }
  if (!isMc && !cleanAnswer) {
    throw new Error('Tuliskan hasil identifikasi masalah terlebih dahulu sebelum mengirim.')
  }

  const systemPrompt = `Kamu adalah Mentor Debugging Software Engineering yang teliti, adil, dan edukatif.
Tugasmu adalah mengevaluasi apakah pelajar telah berhasil mengidentifikasi akar penyebab bug (root cause) pada kode bermasalah pada Tahap 1 sebelum pelajar diizinkan mengedit kode.
Aturan Evaluasi:
1. Nilai apakah identifikasi pelajar secara substansial mengarah ke akar masalah/bug nyata pada kode bermasalah (terima variasi istilah yang setara selama pemahaman tepat).
2. Jika BENAR (isCorrect: true): berikan apresiasi singkat, jelaskan ringkas mengapa analisisnya tepat, dan persilakan pelajar memperbaiki kode di editor.
3. Jika BELUM TEPAT (isCorrect: false): jelaskan mengapa diagnosisnya kurang tepat dan berikan arahan terarah agar pelajar menelaah ulang kode — JANGAN membocorkan solusi kode lengkapnya.
4. Gunakan Bahasa Indonesia yang jelas. Boleh memakai Markdown dan $...$ langsung tanpa backtick.
5. Keluarkan HANYA satu objek JSON valid.`

  const optionsText = isMc
    ? `\nOpsi Pilihan Ganda:\n${Object.entries(bugId.options || {})
        .map(([k, v]) => `${k}. ${v}`)
        .join('\n')}`
    : ''

  const studentResponseText = isMc
    ? `Pilihan pelajar: ${cleanSelected} — "${bugId.options?.[cleanSelected] || ''}"`
    : `Jawaban pelajar:\n${cleanAnswer}`

  const visibleTestsText = (doc.spec?.testCases || [])
    .filter((tc) => !tc?.isHidden)
    .slice(0, 4)
    .map(
      (tc, idx) =>
        `Kasus ${idx + 1} (${tc.description || 'Uji'}): input=${JSON.stringify(tc.input)} -> expected=${JSON.stringify(tc.expectedOutput)}`
    )
    .join('\n')

  const specFiles = Array.isArray(doc.spec?.files) ? doc.spec.files : []
  const initialCodeSection =
    specFiles.length > 0
      ? specFiles
          .map((fileSpec) => {
            const roleLabel = fileSpec.readOnly ? ' [Terkunci / Read-Only]' : ''
            return `### File: ${fileSpec.name}${roleLabel}\n\`\`\`\n${String(fileSpec.content || '')}\n\`\`\``
          })
          .join('\n\n')
      : `\`\`\`${String(doc.meta.language || '').toLowerCase()}\n${String(doc.spec?.starterCode || '')}\n\`\`\``

  const userPrompt = `Evaluasi identifikasi bug tahap 1 untuk tantangan Debugging berikut:

Judul: ${doc.meta.title}
Bidang: ${doc.meta.field}
Bahasa: ${doc.meta.language}

Deskripsi Masalah:
${doc.descriptionMarkdown}

Kode Bermasalah Awal:
${initialCodeSection}

Test Case Acuan:
${visibleTestsText}

Pertanyaan Identifikasi Bug:
${bugId.prompt}${optionsText}

${studentResponseText}

Kembalikan HANYA JSON valid dengan struktur tepat:
{
  "isCorrect": true,
  "explanation": "Penjelasan umpan balik yang konstruktif (mendukung Markdown & $...$ langsung)"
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
  if (!parsed || typeof parsed.isCorrect !== 'boolean') {
    throw new AiServiceError(
      'AI mengembalikan format evaluasi identifikasi bug yang tidak valid. Silakan coba kirim ulang.',
      { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
    )
  }

  const isCorrect = Boolean(parsed.isCorrect)
  const explanation = String(parsed.explanation || '').trim()
  let nextUnlocked = Boolean(bugId.unlocked) || isCorrect

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const latestBugId = latestDoc.spec?.bugIdentification || bugId
    nextUnlocked = Boolean(latestBugId.unlocked) || isCorrect
    const updatedBugId = {
      ...latestBugId,
      status: isCorrect ? 'correct' : 'incorrect',
      selected: isMc ? cleanSelected : null,
      studentAnswer: isMc ? latestBugId.options?.[cleanSelected] || cleanSelected : cleanAnswer,
      explanation,
      unlocked: nextUnlocked,
      evaluatedAt: new Date().toISOString()
    }

    const nextStatus = latestDoc.meta.status === 'solved' ? 'solved' : 'attempted'
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        status: nextStatus
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: {
        ...latestDoc.spec,
        bugIdentification: updatedBugId
      }
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    invalidatePracticeSummaryCache(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return {
    ok: true,
    isCorrect,
    unlocked: nextUnlocked,
    explanation,
    item: updatedItem,
    list,
    usage: aiRes.usage || null
  }
}

export async function submitCodingSolution({
  workspacePath,
  filePath,
  code,
  files = null,
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const isDebugging = doc.spec?.codingMode === 'debugging'
  const bugId = doc.spec?.bugIdentification
  if (isDebugging && bugId?.enabled && !bugId?.unlocked) {
    throw new Error(
      'Selesaikan Tahap 1 (Identifikasi Masalah) terlebih dahulu sebelum mengirim perbaikan kode.'
    )
  }

  const { solutionRel } = await ensureSolutionFile(workspacePath, doc, code, null, files)
  const runResult = await runCodingTests({
    workspacePath,
    filePath,
    code,
    files,
    includeHidden: true
  })

  const systemPrompt = isDebugging
    ? `Kamu adalah Mentor Debugging & Reviewer Kode Software Engineering.
Tugasmu:
1. Tinjau kode perbaikan pelajar dibandingkan kode bermasalah awal, hasil eksekusi test case (termasuk kasus tersembunyi), kompleksitas waktu & ruang, serta kebersihan perbaikan bug.
2. Pastikan akar penyebab bug benar-benar diperbaiki dengan bersih (bukan hardcode atau tambal sulam rapuh).
3. PENTING — Deteksi False Negative (Lingkungan Eksekusi & Konfigurasi Kasus Uji):
   - Jika test case gagal karena error loader/lingkungan OS atau konfigurasi compiler/runtime (misalnya kode exit Windows 3221225785 / 0xC0000139 Entry Point Not Found DLL, 3221225781 / 0xC0000135 DLL Not Found, shared library missing, atau stdout kosong dengan exit code NTSTATUS) yang BUKAN disebabkan oleh kode pelajar, JANGAN salahkan kode pelajar.
   - Jika test case gagal karena konfigurasi kasus uji bermasalah (misalnya output yang diharapkan bernilai kosong "" padahal deskripsi soal jelas mengharapkan output tertentu, atau perbedaan format spasi/baris baru minor yang tetap memenuhi spesifikasi soal), JANGAN salahkan kode pelajar.
   - Dalam kedua situasi false negative di atas, evaluasi kebenaran logika & perbaikan kode pelajar secara langsung terhadap deskripsi soal: beri verdict "accepted" jika implementasi sudah benar, lalu jelaskan secara transparan penyebab false negative pada test runner.
4. Jika solusi memang belum benar secara logika atau masih ada celah, JANGAN langsung menuliskan kode solusi lengkap — berikan panduan terarah agar pelajar bisa memperbaikinya sendiri.
5. Gunakan Bahasa Indonesia yang jelas dan konstruktif.
6. Kembalikan HANYA satu objek JSON valid.`
    : `Kamu adalah Mentor Coding & Reviewer Kode Software Engineering.
Tugasmu:
1. Tinjau solusi kode pelajar berdasarkan deskripsi masalah, hasil eksekusi test case (termasuk kasus tersembunyi), kompleksitas waktu & ruang, serta kualitas rekayasa kode.
2. PENTING — Deteksi False Negative (Lingkungan Eksekusi & Konfigurasi Kasus Uji):
   - Jika test case gagal karena error loader/lingkungan OS atau konfigurasi compiler/runtime (misalnya kode exit Windows 3221225785 / 0xC0000139 Entry Point Not Found DLL, 3221225781 / 0xC0000135 DLL Not Found, shared library missing, atau stdout kosong dengan exit code NTSTATUS) yang BUKAN disebabkan oleh kode pelajar, JANGAN salahkan kode pelajar.
   - Jika test case gagal karena konfigurasi kasus uji bermasalah (misalnya output yang diharapkan bernilai kosong "" padahal deskripsi soal jelas mengharapkan output tertentu, atau perbedaan format spasi/baris baru minor yang tetap memenuhi spesifikasi soal), JANGAN salahkan kode pelajar.
   - Dalam kedua situasi false negative di atas, evaluasi kebenaran logika kode pelajar secara langsung terhadap deskripsi soal: beri verdict "accepted" jika implementasi sudah benar, lalu jelaskan secara transparan penyebab false negative pada test runner.
3. Jika solusi memang belum benar secara logika atau memiliki celah, JANGAN langsung menuliskan kode solusi lengkap — berikan analisis bug dan panduan perbaikan agar pelajar dapat menyelesaikannya sendiri.
4. Gunakan Bahasa Indonesia yang jelas dan konstruktif.
5. Kembalikan HANYA satu objek JSON valid.`

  const envNotice = runResult.hasEnvironmentError && runResult.environmentError
    ? `\nPERINGATAN FALSE NEGATIVE LINGKUNGAN EKSEKUSI: Sistem mendeteksi kegagalan loader/lingkungan OS (${runResult.environmentError.codeHex || runResult.environmentError.exitCode} — ${runResult.environmentError.title}). ${runResult.environmentError.message} Saran: ${runResult.environmentError.suggestion}\n`
    : ''
  const testConfigNotice = runResult.hasTestConfigIssue && runResult.testConfigIssue
    ? `\nPERINGATAN FALSE NEGATIVE KONFIGURASI KASUS UJI: ${runResult.testConfigIssue.message}\n`
    : ''

  const testSummaryText = runResult.ok
    ? `Lulus ${runResult.passedCount}/${runResult.totalCount} test case.${envNotice}${testConfigNotice}\nDetail:\n${JSON.stringify(
        runResult.results.map((r) => ({
          description: r.description,
          passed: r.passed,
          exitCode: r.exitCode,
          timedOut: r.timedOut,
          environmentError: r.environmentError
            ? `${r.environmentError.codeHex || r.environmentError.exitCode}: ${r.environmentError.title}`
            : null,
          expected: r.isHidden ? '(hidden)' : r.expectedOutput,
          actual: r.isHidden ? (r.passed ? '(sesuai)' : '(tidak sesuai)') : r.actualOutput,
          stderr: r.stderr ? r.stderr.slice(0, 400) : ''
        })),
        null,
        2
      )}`
    : `Eksekusi lokal tidak selesai (${runResult.compileError ? 'Galat Kompilasi' : 'Runtime tidak tersedia'}): ${runResult.error}`

  const debuggingDiffContext = isDebugging
    ? `\nKode Bermasalah Awal (Sebelum Diperbaiki):
\`\`\`${String(doc.meta.language || '').toLowerCase()}
${String(doc.spec?.starterCode || '')}
\`\`\`
Identifikasi Bug Pelajar (Tahap 1): ${bugId?.studentAnswer || '(sudah diverifikasi)'}\n`
    : ''

  const specFiles = Array.isArray(doc.spec?.files) ? doc.spec.files : []
  const submittedFilesText =
    specFiles.length > 0
      ? specFiles
          .map((fileSpec) => {
            const overrideContent =
              files && typeof files === 'object' && !Array.isArray(files)
                ? files[fileSpec.name]
                : null
            const fileContent =
              fileSpec.readOnly
                ? fileSpec.content
                : overrideContent !== null && overrideContent !== undefined
                  ? overrideContent
                  : fileSpec.isEntry && code !== undefined && code !== null
                    ? code
                    : fileSpec.content
            const roleLabel = fileSpec.readOnly ? ' [Terkunci / Read-Only]' : ''
            return `### File: ${fileSpec.name}${roleLabel}\n\`\`\`\n${String(fileContent || '')}\n\`\`\``
          })
          .join('\n\n')
      : `\`\`\`${String(doc.meta.language || '').toLowerCase()}\n${String(code || '')}\n\`\`\``

  const userPrompt = `Tinjau solusi kode pelajar untuk latihan berikut:

Judul: ${doc.meta.title}
Mode: ${isDebugging ? 'Debugging (Perbaikan Bug)' : 'Implementasi Solusi'}
Bidang: ${doc.meta.field}
Bahasa: ${doc.meta.language}
Tingkat Kesulitan: ${doc.meta.difficulty}/10

Deskripsi Soal:
${doc.descriptionMarkdown}${debuggingDiffContext}

Kode Pelajar:
${submittedFilesText}

Hasil Eksekusi Test Case:
${testSummaryText}

Kembalikan HANYA JSON valid dengan struktur berikut:
{
  "verdict": "accepted | needs_improvement",
  "summary": "Ringkasan evaluasi solusi dalam 2-3 kalimat",
  "timeComplexity": "Contoh: O(n log n)",
  "spaceComplexity": "Contoh: O(n)",
  "strengths": ["Kelebihan 1", "Kelebihan 2"],
  "improvements": ["Saran perbaikan atau edge case yang perlu ditangani (kosongkan [] jika tidak ada yang perlu diperbaiki)"],
  "guidance": "Panduan teknis atau analisis mendalam (mendukung Markdown & $...$ langsung tanpa dibungkus backtick)"
}`

  let review = null
  let aiError = null
  let aiUsage = null

  try {
    const aiRes = await runStructuredAiCompletion({
      workspacePath,
      model,
      thinkingLevel,
      externalAgentId,
      systemPrompt,
      userPrompt
    })
    aiUsage = aiRes.usage || null
    const parsed = extractJsonFromAiText(aiRes.text)
    if (!parsed || !parsed.summary) {
      throw new AiServiceError(
        'AI mengembalikan format review kode yang tidak valid.',
        { code: 'INVALID_AI_OUTPUT', provider: aiRes.provider }
      )
    }
    const rawImprovements = Array.isArray(parsed.improvements) ? parsed.improvements.map(String) : []
    const meaningfulImprovements = rawImprovements
      .map((s) => s.trim())
      .filter((s) => s && !isEmptyImprovementPlaceholder(s))

    review = {
      verdict: parsed.verdict === 'accepted' ? 'accepted' : 'needs_improvement',
      summary: String(parsed.summary || '').trim(),
      timeComplexity: String(parsed.timeComplexity || '-').trim(),
      spaceComplexity: String(parsed.spaceComplexity || '-').trim(),
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
      improvements: meaningfulImprovements,
      guidance: String(parsed.guidance || '').trim(),
      reviewedAt: new Date().toISOString()
    }
  } catch (err) {
    aiError = {
      message: err?.message || 'Gagal memperoleh review kode dari AI.',
      code: err?.code || 'AI_ERROR',
      needsSettings: Boolean(err?.needsSettings),
      isRateLimit: Boolean(err?.isRateLimit)
    }
  }

  const { isSolved, score, nextStatus } = resolveCodingSubmissionOutcome({
    runResult,
    review
  })
  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItemInternal(workspacePath, doc.path)) || doc
    const updatedSpec = {
      ...latestDoc.spec,
      lastRun: runResult,
      lastReview: review || latestDoc.spec?.lastReview || null
    }
    const updatedJson = serializeCodingPracticeJson({
      meta: {
        ...latestDoc.meta,
        solution_file: solutionRel,
        status: nextStatus,
        score,
        last_submitted_at: new Date().toISOString()
      },
      descriptionMarkdown: latestDoc.descriptionMarkdown,
      spec: updatedSpec
    })
    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    invalidatePracticeSummaryCache(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return {
    item: updatedItem,
    list,
    runResult,
    review,
    aiError,
    usage: aiUsage
  }
}

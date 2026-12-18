import { evaluateSafeMathScript } from '../utils/mathEvaluator.js'
import { withPracticeFileLock, writeJsonAtomicUnlocked } from '../utils/practiceStorage.js'
import { serializeQuestionPracticeJson } from '../utils/practiceJson.js'
import { runStructuredAiCompletion, AiServiceError } from '../aiChatService.js'
import { flattenAnswerTargets, updateQuestionTreeAnswers } from '../practiceParser.js'
import {
  extractJsonFromAiText,
  loadSelectedNotesContext,
  invalidatePracticeSummaryCache,
  readPracticeItem,
  listPracticeItems
} from './practiceRepository.js'

export function parseStudentNumericInput(rawVal) {
  if (rawVal === null || rawVal === undefined) {
    return { valid: false, numericValue: null, displayValue: '' }
  }
  const trimmed = String(rawVal).trim()
  if (!trimmed) {
    return { valid: false, numericValue: null, displayValue: '' }
  }

  const normalized = trimmed.includes(',') && !trimmed.includes('.')
    ? trimmed.replace(/,/g, '.')
    : trimmed.replace(/\s+/g, '')

  const fracMatch = normalized.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/)
  if (fracMatch) {
    const num = Number(fracMatch[1])
    const den = Number(fracMatch[2])
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return { valid: true, numericValue: num / den, displayValue: trimmed }
    }
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    const num = Number(normalized)
    if (Number.isFinite(num)) {
      return { valid: true, numericValue: num, displayValue: trimmed }
    }
  }

  return { valid: false, numericValue: null, displayValue: trimmed }
}

// Evaluates AI-supplied math scripts via pure AST evaluator (never node:vm, eval, or Function)
export function runNumericComputationScript(rawScript) {
  return evaluateSafeMathScript(rawScript)
}

export async function evaluateQuestionAnswer({
  workspacePath,
  filePath,
  submissions = [],
  model = null,
  thinkingLevel = 'Medium',
  externalAgentId = undefined
}) {
  const doc = await readPracticeItem(workspacePath, filePath)
  if (!doc || doc.category === 'coding' || !doc.question) {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const allTargets = flattenAnswerTargets(doc.question)
  if (allTargets.length === 0) {
    throw new Error('Soal ini belum memiliki bagian jawaban yang dapat dievaluasi.')
  }

  const submissionMap = new Map()
  if (Array.isArray(submissions)) {
    for (const sub of submissions) {
      if (sub && sub.targetId) {
        submissionMap.set(String(sub.targetId), sub)
      }
    }
  } else if (submissions && typeof submissions === 'object') {
    for (const [tid, sub] of Object.entries(submissions)) {
      if (tid && sub && typeof sub === 'object') {
        submissionMap.set(String(tid), { targetId: String(tid), ...sub })
      }
    }
  }

  const targetsToEvaluate = allTargets.filter((t) => submissionMap.has(t.targetId))
  if (targetsToEvaluate.length === 0) {
    throw new Error('Tidak ada jawaban yang dikirim untuk dievaluasi.')
  }

  const { contextText } = await loadSelectedNotesContext(workspacePath, doc.meta.source_notes || [])

  const evalPayloadItems = targetsToEvaluate.map((t) => {
    const sub = submissionMap.get(t.targetId) || {}
    const base = {
      targetId: t.targetId,
      label: t.fullLabel || 'Jawaban Utama',
      type: t.answer.type,
      subPrompt: t.targetId === 'root' ? '' : t.prompt,
      ancestorContexts: t.contextChain
        .filter((c) => c.label !== 'Soal Utama')
        .map((c) => ({ label: c.label, prompt: c.prompt }))
    }

    const cleanWorkingProcess = String(sub.working_process ?? sub.workingProcess ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, 1500)

    if (t.answer.type === 'multiple_choice') {
      const sel = String(sub.selected || '').trim().toUpperCase()
      return {
        ...base,
        options: t.answer.options || {},
        studentSelected: sel,
        studentSelectedText: sel && t.answer.options?.[sel] ? t.answer.options[sel] : '',
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    if (t.answer.type === 'numeric') {
      const parsedNum = parseStudentNumericInput(sub.value)
      return {
        ...base,
        hint: t.answer.hint || '',
        studentRawInput: parsedNum.displayValue,
        studentNumericValue: parsedNum.numericValue,
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    if (t.answer.type === 'short_text') {
      return {
        ...base,
        hint: t.answer.hint || '',
        studentText: String(sub.value ?? '').trim(),
        ...(cleanWorkingProcess ? { studentWorkingProcess: cleanWorkingProcess } : {})
      }
    }

    return {
      ...base,
      hint: t.answer.hint || '',
      studentMarkdown: String(sub.value ?? '').trim()
    }
  })

  const systemPrompt = `Kamu adalah Evaluator Akademik Software Engineering yang sangat teliti, adil, dan akurat.
Tugasmu:
1. Periksa kebenaran setiap target jawaban pelajar secara objektif dan mendalam (tanpa bergantung pada kunci jawaban statis).
2. Status evaluasi HANYA boleh "correct" atau "incorrect".
3. Aturan evaluasi per tipe jawaban:
   - "multiple_choice": periksa ketepatan opsi yang dipilih (A–E). Jelaskan mengapa opsi yang benar tepat serta evaluasi pilihan pelajar.
   - "numeric": periksa ketepatan nilai matematis/teknis. WAJIB sertakan field "computationJs" berisi ekspresi atau blok kode JavaScript murni yang singkat (hanya menggunakan operasi matematika/Math) yang menghitung nilai eksak yang diharapkan agar sistem dapat memverifikasi komputasi secara deterministik, serta "expectedValue" (angka) dan "tolerance" (misal 1e-6 untuk hasil eksak/bulat atau 0.01 jika ada pembulatan desimal wajar).
   - "short_text": evaluasi kesetaraan makna/notasi teknis secara semantik (toleransi perbedaan kapitalisasi, spasi, atau notasi setara seperti $\\Theta(\\lg n)$ / Theta(log n) bila secara matematis setara dan sesuai konteks soal).
   - "markdown_text": evaluasi ketepatan substansi, alur logika, pembuktian matematis, atau analisis desain pada jawaban Markdown pelajar. Tetapkan "correct" bila argumen/langkah utama benar dan memadai; tetapkan "incorrect" bila keliru secara konsep atau melewatkan inti pembuktian, lalu berikan umpan balik konstruktif dan solusi idealnya.
4. Berikan "explanation" dalam Bahasa Indonesia yang jelas, mendalam, mendukung Markdown dan rumus LaTeX ($...$ inline / $$...$$ blok). Jika pelajar menyertakan "studentWorkingProcess" (diketahui, ditanya, penyelesaian), evaluasi juga alur penalarannya di dalam "explanation" (koreksi miskonsepsi meski jawaban akhir benar, atau apresiasi langkah yang sudah tepat meski ada kesalahan hitung kecil). DILARANG membungkus $...$ di dalam inline code backtick maupun blok kode; tulis rumus langsung di teks biasa.
5. Jangan pernah menyebut metadata internal aplikasi.
6. Kembalikan HANYA satu objek JSON valid.`

  const userPrompt = `Evaluasi jawaban pelajar untuk latihan soal berikut:

Judul Soal: ${doc.meta.title}
Bidang: ${doc.question.field || doc.meta.field || 'Software Engineering'}
Tingkat Kesulitan: ${doc.question.difficulty || doc.meta.difficulty || 2}/10

Pernyataan Soal Utama:
${doc.question.prompt || '(Lihat pernyataan tiap sub-soal di bawah)'}

Daftar Target Jawaban yang Dikirim Pelajar:
${JSON.stringify(evalPayloadItems, null, 2)}

${contextText ? `\nCatatan Acuan Pelajar:\n${contextText.slice(0, 4500)}\n` : ''}

Kembalikan HANYA JSON valid dengan format berikut:
{
  "results": [
    {
      "targetId": "id target persis seperti pada input",
      "status": "correct | incorrect",
      "expectedValue": 6,
      "tolerance": 0.01,
      "computationJs": "opsional khusus numeric: ekspresi/script JS murni yang menghasilkan angka jawaban benar, mis. 'const x = 4; return 3 * Math.sqrt(x);'",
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

  const resultByTarget = new Map()
  for (const r of parsed.results) {
    if (r && r.targetId) {
      resultByTarget.set(String(r.targetId), r)
    }
  }
  if (resultByTarget.size === 0 && parsed.results.length === targetsToEvaluate.length) {
    targetsToEvaluate.forEach((t, idx) => {
      resultByTarget.set(t.targetId, parsed.results[idx])
    })
  }

  const applyEvaluationToQuestion = (baseQuestion) =>
    updateQuestionTreeAnswers(baseQuestion, (targetId, ans) => {
      if (!submissionMap.has(targetId)) return ans

      const sub = submissionMap.get(targetId) || {}
      const evalRes = resultByTarget.get(targetId)
      const rawStatus = String(evalRes?.status || 'incorrect').trim().toLowerCase()
      let finalStatus = rawStatus === 'correct' ? 'correct' : 'incorrect'
      const explanation = String(evalRes?.explanation || '').trim()

      const storedWorkingProcess = String(sub.working_process ?? sub.workingProcess ?? '')
        .replace(/\r\n/g, '\n')
        .trim()
        .slice(0, 2000)

      if (ans.type === 'multiple_choice') {
        const sel = String(sub.selected || '').trim().toUpperCase() || null
        return {
          ...ans,
          status: sel ? finalStatus : 'incorrect',
          selected: sel,
          ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
          explanation
        }
      }

      if (ans.type === 'numeric') {
        const parsedStudent = parseStudentNumericInput(sub.value)
        const computedExpected = runNumericComputationScript(evalRes?.computationJs)
        const fallbackExpected =
          evalRes?.expectedValue !== undefined && evalRes?.expectedValue !== null
            ? Number(evalRes.expectedValue)
            : NaN
        const referenceNum =
          computedExpected !== null
            ? computedExpected
            : Number.isFinite(fallbackExpected)
              ? fallbackExpected
              : null

        if (parsedStudent.valid && parsedStudent.numericValue !== null && referenceNum !== null) {
          const rawTol = Number(evalRes?.tolerance)
          const baseTol = Number.isFinite(rawTol) && rawTol >= 0 ? Math.min(rawTol, Math.max(0.05, Math.abs(referenceNum) * 0.01)) : null
          const effectiveTol =
            baseTol !== null
              ? baseTol
              : Number.isInteger(referenceNum)
                ? 1e-6
                : Math.max(0.01, Math.abs(referenceNum) * 1e-4)
          const diff = Math.abs(parsedStudent.numericValue - referenceNum)
          finalStatus = diff <= effectiveTol ? 'correct' : 'incorrect'
        } else if (!parsedStudent.valid) {
          finalStatus = 'incorrect'
        }

        const storedVal =
          parsedStudent.valid && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(parsedStudent.displayValue)
            ? parsedStudent.numericValue
            : parsedStudent.displayValue || null

        return {
          ...ans,
          status: finalStatus,
          value: storedVal,
          ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
          explanation
        }
      }

      if (ans.type === 'short_text') {
        return {
          ...ans,
          status: finalStatus,
          value: String(sub.value ?? '').trim(),
          ...(storedWorkingProcess ? { working_process: storedWorkingProcess } : {}),
          explanation
        }
      }

      return {
        ...ans,
        status: finalStatus,
        value: String(sub.value ?? '').replace(/\r\n/g, '\n').trimEnd(),
        explanation
      }
    })

  await withPracticeFileLock(doc.path, async () => {
    const latestDoc = (await readPracticeItem(workspacePath, doc.path)) || doc
    const updatedQuestion = applyEvaluationToQuestion(latestDoc.question || doc.question)
    const updatedJson = serializeQuestionPracticeJson({
      meta: {
        ...(latestDoc.meta || doc.meta),
        last_submitted_at: new Date().toISOString()
      },
      question: updatedQuestion
    })
    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    invalidatePracticeSummaryCache(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, doc.path)
  const list = await listPracticeItems(workspacePath)

  return { item: updatedItem, list, usage: aiRes.usage || null }
}

export async function resetQuestionAnswer({ workspacePath, filePath, targetId = null }) {
  const initialDoc = await readPracticeItem(workspacePath, filePath)
  if (!initialDoc || initialDoc.category === 'coding' || !initialDoc.question) {
    throw new Error('Dokumen latihan soal tidak ditemukan.')
  }

  const cleanTarget = targetId && targetId !== 'all' ? String(targetId).trim() : null

  await withPracticeFileLock(initialDoc.path, async () => {
    const doc = (await readPracticeItem(workspacePath, initialDoc.path)) || initialDoc
    const updatedQuestion = updateQuestionTreeAnswers(doc.question, (tid, ans) => {
      const shouldReset =
        !cleanTarget ||
        tid === cleanTarget ||
        tid.startsWith(`${cleanTarget}.`)
      if (!shouldReset) return ans

      if (ans.type === 'multiple_choice') {
        return { ...ans, status: 'unanswered', selected: null, working_process: '', explanation: '' }
      }
      if (ans.type === 'numeric') {
        return { ...ans, status: 'unanswered', value: null, working_process: '', explanation: '' }
      }
      return { ...ans, status: 'unanswered', value: '', working_process: '', explanation: '' }
    })

    const updatedJson = serializeQuestionPracticeJson({
      meta: doc.meta,
      question: updatedQuestion
    })

    await writeJsonAtomicUnlocked(doc.path, updatedJson)
    invalidatePracticeSummaryCache(doc.path)
  })
  const updatedItem = await readPracticeItem(workspacePath, initialDoc.path)
  const list = await listPracticeItems(workspacePath)
  return { item: updatedItem, list }
}

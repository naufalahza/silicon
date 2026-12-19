import { join, resolve, relative, sep, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { resolveSafeWorkspacePath, isHiddenAppEntryName } from '../utils/pathGuard.js'
import {
  MIN_ROADMAP_NODES,
  getFieldDraftKey,
  normalizeProposedPlan,
  mergeRoadmapPlans,
  validateRoadmapPlan
} from './roadmapPlanUtils.js'
import { generateId, isDefaultEmptyThreadTitle } from './threadStorage.js'
import { executeWebSearch } from './webSearchTool.js'

async function executeReadWorkspaceFiles(workspacePath, relativePath = '') {
  const cleanRel = String(relativePath || '')
    .replace(/^[/\\]+/, '')
    .trim()

  let targetAbs
  try {
    targetAbs = await resolveSafeWorkspacePath(workspacePath, cleanRel || '.', { allowRoot: true })
  } catch (err) {
    return { ok: false, error: err?.message || 'Akses path tidak diizinkan.' }
  }
  const rootAbs = resolve(workspacePath)

  if (!existsSync(targetAbs)) {
    return { ok: false, path: cleanRel, error: 'File atau folder tidak ditemukan di workspace.' }
  }

  const stat = await fs.lstat(targetAbs)
  if (stat.isSymbolicLink()) {
    return { ok: false, error: 'Akses tautan simbolik tidak diizinkan.' }
  }
  if (stat.isDirectory()) {
    const entries = await fs.readdir(targetAbs, { withFileTypes: true })
    const items = []
    for (const entry of entries) {
      if (
        entry.isSymbolicLink() ||
        isHiddenAppEntryName(entry.name) ||
        entry.name.startsWith('.DS_Store')
      ) {
        continue
      }
      const childPath = join(targetAbs, entry.name)
      const rel = relative(rootAbs, childPath).split(sep).join('/')
      if (entry.isDirectory()) {
        let subFiles = []
        try {
          subFiles = (await fs.readdir(childPath)).filter((f) => !f.startsWith('.')).slice(0, 15)
        } catch {
          subFiles = []
        }
        items.push({ type: 'directory', name: entry.name, path: rel, previewChildren: subFiles })
      } else {
        items.push({ type: 'file', name: entry.name, path: rel })
      }
    }
    return { ok: true, type: 'directory', path: cleanRel || '/', items }
  }

  const content = await fs.readFile(targetAbs, 'utf-8')
  return {
    ok: true,
    type: 'file',
    path: cleanRel,
    content: content.slice(0, 8000),
    truncated: content.length > 8000
  }
}

function truncateStepText(val, maxLen = 140) {
  const str = String(val ?? '').replace(/\s+/g, ' ').trim()
  if (!str) return ''
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str
}

function sanitizeStepText(val, maxLen = 140) {
  const str = truncateStepText(val, maxLen)
  if (!str) return ''
  if (/\.silicon(?:[/\\]|$)/i.test(str) || /FR-\d{2}-\d{2}/i.test(str)) return ''
  return str
}

function formatToolInputSummary(toolName, args = {}) {
  switch (toolName) {
    case 'web_search':
      return args?.query ? `query: "${sanitizeStepText(args.query, 90)}"` : ''
    case 'read_workspace_files':
      return `path: "${sanitizeStepText(args?.relative_path || '/', 90) || '/'}"`
    case 'ask_user_question': {
      const kindLabel =
        args?.kind === 'probing'
          ? 'Probing'
          : args?.kind === 'clarification'
            ? 'Klarifikasi'
            : 'Preferensi'
      const q = sanitizeStepText(args?.question || '', 90)
      return q ? `[${kindLabel}] ${q}` : kindLabel
    }
    case 'create_practice_soal': {
      const title = sanitizeStepText(args?.title || '', 60)
      const cat = args?.category === 'coding' ? 'Coding' : 'Soal'
      const diff = Math.min(5, Math.max(1, Math.round(Number(args?.difficulty) || 3)))
      return [title ? `"${title}"` : cat, `Level ${diff}/5`].filter(Boolean).join(' · ')
    }
    case 'propose_topic_plan': {
      const field = sanitizeStepText(args?.field_name || '', 60)
      const count = Array.isArray(args?.modules) ? args.modules.length : 0
      return [field ? `bidang: ${field}` : '', count ? `${count} node materi` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'create_topic_field': {
      const field = sanitizeStepText(args?.field_name || '', 60)
      const count = Array.isArray(args?.modules) ? args.modules.length : 0
      return [field ? `bidang: ${field}` : '', count ? `${count} node roadmap` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'write_topic_note': {
      const title = sanitizeStepText(args?.title || '', 60)
      const field = sanitizeStepText(args?.field_name || '', 40)
      return [title ? `judul: "${title}"` : '', field ? `bidang: ${field}` : '']
        .filter(Boolean)
        .join(' · ')
    }
    case 'start_field_creation':
      return args?.field_name ? `bidang: ${sanitizeStepText(args.field_name, 70)}` : ''
    default:
      return ''
  }
}

function formatToolOutputSummary(toolName, toolResult = {}, args = {}) {
  if (!toolResult || typeof toolResult !== 'object') return ''
  if (toolResult.ok === false) {
    return sanitizeStepText(toolResult.error || toolResult.reason || 'Eksekusi alat gagal', 150)
  }
  switch (toolName) {
    case 'web_search': {
      const count = Number(toolResult.resultCount || 0)
      const topTitles = Array.isArray(toolResult.results)
        ? toolResult.results
            .slice(0, 2)
            .map((r) => sanitizeStepText(r?.title || '', 45))
            .filter(Boolean)
        : []
      return topTitles.length > 0
        ? `${count} hasil (${topTitles.join('; ')})`
        : `${count} hasil ditemukan`
    }
    case 'read_workspace_files':
      if (toolResult.type === 'directory') {
        const names = Array.isArray(toolResult.items)
          ? toolResult.items
              .slice(0, 3)
              .map((i) => sanitizeStepText(i?.name || '', 30))
              .filter(Boolean)
          : []
        const extra = toolResult.items?.length > 3 ? ', ...' : ''
        return names.length > 0
          ? `${toolResult.items.length} item (${names.join(', ')}${extra})`
          : `${toolResult.items?.length || 0} item di ${sanitizeStepText(toolResult.path || '/', 50)}`
      }
      return `File ${sanitizeStepText(toolResult.path || '', 60)} dibaca (${String(toolResult.content || '').length} karakter)`
    case 'ask_user_question':
      return 'Kartu pertanyaan interaktif ditampilkan kepada pelajar'
    case 'propose_topic_plan':
      if (toolResult.status === 'draft_in_progress') {
        return `Draf "${sanitizeStepText(toolResult.field_name || args?.field_name || '', 50)}" (${toolResult.current_count || 0}/${toolResult.minimum_required || MIN_ROADMAP_NODES} node) disimpan`
      }
      return `Rancangan "${sanitizeStepText(toolResult.field_name || args?.field_name || '', 50)}" (${toolResult.module_count || 0} node) siap ditinjau`
    case 'create_topic_field':
      return `Bidang "${sanitizeStepText(toolResult.field_name || '', 50)}" & ${toolResult.roadmap_subtopics || 0} node roadmap tersimpan`
    case 'write_topic_note':
      return `Catatan "${sanitizeStepText(toolResult.title || args?.title || '', 60)}" tersimpan`
    case 'start_field_creation':
      return `Mode pembuatan bidang "${sanitizeStepText(toolResult.field_name || args?.field_name || '', 60)}" aktif`
    case 'create_practice_soal':
      return `Latihan "${sanitizeStepText(toolResult.title || args?.title || '', 60)}" tersimpan (Level ${toolResult.difficulty || 3}/5)`
    default:
      return sanitizeStepText(toolResult.message || 'Selesai', 140)
  }
}

function getFriendlyStepLabel(toolName, args = {}) {
  switch (toolName) {
    case 'web_search':
      return args?.query ? `Menjelajahi web: "${args.query}"...` : 'Menjelajahi web...'
    case 'read_workspace_files':
      return args?.relative_path
        ? `Membaca konteks workspace (${args.relative_path})...`
        : 'Membaca struktur topik workspace...'
    case 'ask_user_question':
      return args?.kind === 'probing'
        ? 'Menyiapkan pertanyaan pemetaan pemahaman awal...'
        : args?.kind === 'clarification'
          ? 'Menyiapkan pertanyaan spesifikasi latihan...'
          : 'Menyiapkan pertanyaan klarifikasi preferensi...'
    case 'create_practice_soal':
      return args?.title
        ? `Menyimpan latihan "${args.title}" ke halaman Latihan...`
        : 'Menyusun dan menyimpan latihan soal...'
    case 'propose_topic_plan':
      return args?.field_name
        ? `Menyusun rencana pembelajaran untuk ${args.field_name}...`
        : 'Membuat rencana pembelajaran...'
    case 'create_topic_field':
      return args?.field_name
        ? `Membuat bidang "${args.field_name}" dan roadmap pembelajaran...`
        : 'Membuat bidang baru dan roadmap di workspace...'
    case 'write_topic_note':
      return args?.title
        ? `Menyimpan catatan "${args.title}"...`
        : 'Menyimpan catatan baru...'
    case 'start_field_creation':
      return args?.field_name
        ? `Menyiapkan pembuatan bidang "${args.field_name}"...`
        : 'Mengaktifkan alur pembuatan bidang...'
    default:
      return 'Memproses langkah pembelajaran...'
  }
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

export function normalizeQuestionPayload(toolCallId, args = {}) {
  const kind =
    args.kind === 'probing'
      ? 'probing'
      : args.kind === 'clarification'
        ? 'clarification'
        : 'preference'
  const rawOptions = Array.isArray(args.options) ? args.options : []
  let inferredCorrectKey = ''
  const usedKeys = new Set()
  const options = rawOptions
    .filter((o) => o && (o.title || o.label))
    .map((o, idx) => {
      let key = String(o.key || indexToOptionKey(idx)).trim().toUpperCase()
      if (!key || usedKeys.has(key)) {
        let fallbackIdx = idx
        do {
          key = indexToOptionKey(fallbackIdx)
          fallbackIdx += 1
        } while (usedKeys.has(key))
      }
      usedKeys.add(key)
      if (!inferredCorrectKey && (o.is_correct === true || o.isCorrect === true || o.correct === true)) {
        inferredCorrectKey = key
      }
      return {
        key,
        title: String(o.title || o.label || '').trim(),
        description: kind === 'probing' ? '' : String(o.description || '').trim()
      }
    })
  const rawCorrectKey =
    args.correct_key ??
    args.correctKey ??
    args.correct_option ??
    args.correctOption ??
    args.correct_answer ??
    args.answer_key ??
    inferredCorrectKey ??
    ''
  let correctKey = String(rawCorrectKey || '').trim().toUpperCase()
  if (correctKey && !options.some((o) => o.key === correctKey)) {
    const prefixMatch = correctKey.match(/^([A-Z0-9_-]+)[.):\s]/)
    if (prefixMatch && options.some((o) => o.key === prefixMatch[1])) {
      correctKey = prefixMatch[1]
    } else {
      const titleMatched = options.find((o) => o.title.toUpperCase() === correctKey)
      correctKey = titleMatched ? titleMatched.key : ''
    }
  }

  return {
    toolCallId,
    kind,
    badge: String(
      args.badge ||
        (kind === 'probing'
          ? 'Pertanyaan Probing'
          : kind === 'clarification'
            ? 'Spesifikasi Latihan'
            : 'Klarifikasi Preferensi')
    ).trim(),
    prompt: String(args.question || 'Pilih jawaban yang paling sesuai:').trim(),
    options,
    allowCustom: args.allow_custom !== false,
    customPlaceholder: String(args.custom_placeholder || 'Tulis pilihan custom..').trim(),
    showIDontKnow: Boolean(args.show_idontknow || kind === 'probing'),
    correctKey: kind === 'probing' && correctKey ? correctKey : null,
    explanation: kind === 'probing' ? String(args.explanation || args.rationale || '').trim() : ''
  }
}

export function evaluateProbingAnswer(pendingQ, answerKey = 'custom', answerText = '') {
  const options = Array.isArray(pendingQ?.options) ? pendingQ.options : []
  const correctKey = pendingQ?.correctKey ? String(pendingQ.correctKey).trim().toUpperCase() : null
  const rawKey = String(answerKey || 'custom').trim()
  const isIDontKnow = rawKey.toLowerCase() === 'idontknow'
  const cleanText = String(answerText || '').trim()

  if (isIDontKnow) {
    return { selectedKey: 'idontknow', correctKey, outcome: 'idontknow' }
  }

  const normalizedKey = rawKey.toLowerCase() === 'custom' ? 'custom' : rawKey.toUpperCase()
  if (normalizedKey !== 'custom' && options.some((o) => o.key === normalizedKey)) {
    return {
      selectedKey: normalizedKey,
      correctKey,
      outcome: correctKey ? (normalizedKey === correctKey ? 'correct' : 'incorrect') : 'answered'
    }
  }

  if (correctKey && cleanText) {
    const cleanUpper = cleanText.toUpperCase()
    const correctOpt = options.find((o) => o.key === correctKey)
    const matchesCorrect =
      cleanUpper === correctKey ||
      cleanUpper.startsWith(`${correctKey}.`) ||
      cleanUpper.startsWith(`${correctKey})`) ||
      (correctOpt && cleanUpper === correctOpt.title.trim().toUpperCase())
    return {
      selectedKey: 'custom',
      correctKey,
      outcome: matchesCorrect ? 'correct' : 'incorrect'
    }
  }

  return {
    selectedKey: 'custom',
    correctKey,
    outcome: correctKey ? 'incorrect' : 'answered'
  }
}

export async function executeInteractiveToolCall({
  toolName,
  toolCallId = '',
  args = {},
  workspacePath,
  thread,
  workspaceCallbacks,
  turnState,
  pushStep = () => null,
  updateStep = () => {}
}) {
  if (args && args.__jsonParseError) {
    const errMsg = `Argumen JSON untuk alat "${toolName}" tidak valid atau terpotong (${args.__errorMessage || 'syntax error'}). Kirim ulang argumen dalam format JSON valid yang lebih ringkas.`
    pushStep(
      getFriendlyStepLabel(toolName, {}),
      'error',
      'Format JSON argumen terpotong — meminta ulang...',
      { type: 'tool', toolName, outputSummary: errMsg }
    )
    return { ok: false, json_parse_error: true, error: errMsg }
  }

  if (
    String(thread?.agentMode || 'default').toLowerCase() === 'plan' &&
    ['create_topic_field', 'write_topic_note', 'create_practice_soal'].includes(toolName)
  ) {
    const errMsg =
      'Mode Plan aktif (hanya baca/rencana): perubahan berkas, bidang, atau latihan tidak diizinkan hingga pengguna beralih ke mode aktif.'
    pushStep(getFriendlyStepLabel(toolName, args), 'error', 'Ditolak di mode Plan', {
      type: 'tool',
      toolName,
      outputSummary: errMsg
    })
    return { ok: false, blocked_by_plan_mode: true, error: errMsg }
  }

  if (toolName === 'ask_user_question') {
    if (turnState.askCount >= 1) {
      return {
        ok: false,
        skipped: true,
        reason: 'Ajukan SATU pertanyaan per giliran. Hentikan pemanggilan alat dan tunggu jawaban pelajar.'
      }
    }
    turnState.askCount += 1
    const qStep = pushStep(
      getFriendlyStepLabel('ask_user_question', args),
      'done',
      args?.badge ? String(args.badge) : '',
      {
        type: 'tool',
        toolName: 'ask_user_question',
        inputSummary: formatToolInputSummary('ask_user_question', args),
        outputSummary: 'Kartu pertanyaan interaktif ditampilkan kepada pelajar'
      }
    )
    const pendingQ = normalizeQuestionPayload(toolCallId || generateId('call'), args)
    thread.pendingQuestion = pendingQ
    turnState.pendingQuestion = pendingQ
    turnState.questionStepId = qStep?.id || null
    return {
      ok: true,
      status: 'question_displayed',
      message:
        'Kartu pertanyaan interaktif telah ditampilkan kepada pelajar. Hentikan pemanggilan alat lain dan akhiri giliranmu sekarang agar pelajar dapat menjawab.'
    }
  }

  const step = pushStep(getFriendlyStepLabel(toolName, args), 'loading', '', {
    type: 'tool',
    toolName,
    inputSummary: formatToolInputSummary(toolName, args)
  })
  let toolResult = {}

  try {
    if (toolName === 'web_search') {
      toolResult = await executeWebSearch(args?.query, args?.max_results)
      updateStep(
        step,
        toolResult.ok ? 'done' : 'error',
        toolResult.ok ? `${toolResult.resultCount} referensi ditemukan` : toolResult.error,
        { outputSummary: formatToolOutputSummary(toolName, toolResult, args) }
      )
    } else if (toolName === 'read_workspace_files') {
      toolResult = await executeReadWorkspaceFiles(workspacePath, args?.relative_path)
      const detail = toolResult.ok
        ? toolResult.type === 'directory'
          ? `${toolResult.items?.length || 0} item di ${toolResult.path}`
          : toolResult.path
        : toolResult.error
      updateStep(step, toolResult.ok ? 'done' : 'error', detail, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else if (toolName === 'propose_topic_plan') {
      const incomingPlan = normalizeProposedPlan(args)
      if (incomingPlan.modulesParseError) {
        const errMsg = `Parameter "modules" tidak dapat di-parse sebagai array JSON yang valid (${incomingPlan.modulesParseError}). Kirim array JSON objek modul yang valid secara bertahap 20-30 node per panggilan menggunakan append=true.`
        toolResult = { ok: false, json_parse_error: true, error: errMsg }
        updateStep(step, 'error', 'Format daftar modul tidak valid — meminta perbaikan...', {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      } else {
        if (!thread.roadmapDrafts || typeof thread.roadmapDrafts !== 'object') thread.roadmapDrafts = {}
        if (!thread.proposedPlans || typeof thread.proposedPlans !== 'object') thread.proposedPlans = {}
        const fieldName = incomingPlan.fieldName || thread.proposedPlan?.fieldName || 'Topik Baru'
        const fieldKey = getFieldDraftKey(fieldName)
        const existingDraft = thread.roadmapDrafts[fieldKey] || thread.proposedPlans[fieldKey] || null
        const plan =
          args?.append === true && existingDraft
            ? mergeRoadmapPlans(existingDraft, { ...incomingPlan, fieldName })
            : { ...incomingPlan, fieldName }

        thread.roadmapDrafts[fieldKey] = plan
        const validation = validateRoadmapPlan(plan, { minNodes: MIN_ROADMAP_NODES })

        if (validation.needsMoreNodes) {
          toolResult = {
            ok: false,
            error: `Daftar modul untuk "${plan.fieldName}" masih kosong. Kirim minimal 1 kelompok node materi spesifik (disarankan 5–12 node).`
          }
          updateStep(step, 'error', 'Daftar modul roadmap kosong', {
            outputSummary: formatToolOutputSummary(toolName, toolResult, args)
          })
        } else if (validation.needsGrouping && (turnState.groupNudgeCount || 0) < 1) {
          turnState.groupNudgeCount = (turnState.groupNudgeCount || 0) + 1
          const errMsg = `Node roadmap "${plan.fieldName}" perlu properti 'group' (nama kelompok topik) agar tersusun rapi.`
          toolResult = {
            ok: false,
            unique_groups: validation.stats.uniqueGroupCount,
            grouped_count: validation.stats.groupedCount,
            error: errMsg
          }
          updateStep(step, 'error', 'Melengkapi pengelompokan node roadmap...', {
            outputSummary: formatToolOutputSummary(toolName, toolResult, args)
          })
        } else {
          thread.proposedPlans[fieldKey] = plan
          thread.proposedPlan = plan
          if (!thread.customTitle && !thread.topicName && plan.fieldName) {
            thread.title = plan.fieldName
          }
          turnState.turnSyllabus = plan
          if (!Array.isArray(turnState.turnSyllabuses)) turnState.turnSyllabuses = []
          const existingIdx = turnState.turnSyllabuses.findIndex(
            (s) => getFieldDraftKey(s?.fieldName) === fieldKey
          )
          if (existingIdx >= 0) {
            turnState.turnSyllabuses[existingIdx] = plan
          } else {
            turnState.turnSyllabuses.push(plan)
          }
          toolResult = {
            ok: true,
            status: 'plan_displayed',
            field_name: plan.fieldName,
            module_count: plan.modules.length,
            message:
              'Rancangan roadmap inkremental berhasil disimpan dan ditampilkan. Kamu dapat meminta konfirmasi pelajar atau langsung memanggil create_topic_field bila pelajar sudah memintanya.'
          }
          updateStep(step, 'done', `${plan.modules.length} node materi roadmap dirancang`, {
            outputSummary: formatToolOutputSummary(toolName, toolResult, args)
          })
        }
      }
    } else if (toolName === 'create_topic_field') {
      if (!thread.roadmapDrafts || typeof thread.roadmapDrafts !== 'object') thread.roadmapDrafts = {}
      if (!thread.proposedPlans || typeof thread.proposedPlans !== 'object') thread.proposedPlans = {}
      const fieldName = String(args?.field_name || thread.proposedPlan?.fieldName || '').trim()
      const fieldKey = getFieldDraftKey(fieldName)
      const existingDraft =
        (fieldKey && (thread.proposedPlans[fieldKey] || thread.roadmapDrafts[fieldKey])) ||
        (thread.proposedPlan &&
        (!fieldKey || getFieldDraftKey(thread.proposedPlan.fieldName) === fieldKey)
          ? thread.proposedPlan
          : null)

      let roadmapPlan = null
      let parseErrMsg = ''
      if (args?.modules !== undefined && args?.modules !== null) {
        const incoming = normalizeProposedPlan({
          field_name: fieldName,
          se_connection: args?.se_connection || existingDraft?.seConnection || '',
          focus_summary: existingDraft?.focusSummary || '',
          baseline_summary: existingDraft?.baselineSummary || '',
          modules: args.modules
        })
        if (incoming.modulesParseError) {
          parseErrMsg = incoming.modulesParseError
        } else if (incoming.modules.length > 0) {
          if (
            existingDraft &&
            (args?.append === true ||
              (incoming.modules.length < MIN_ROADMAP_NODES && existingDraft.modules.length > 0))
          ) {
            roadmapPlan = mergeRoadmapPlans(existingDraft, incoming)
          } else {
            roadmapPlan = incoming
          }
        }
      }

      if (!parseErrMsg && !roadmapPlan && existingDraft) {
        roadmapPlan = {
          ...existingDraft,
          fieldName: fieldName || existingDraft.fieldName,
          seConnection: args?.se_connection || existingDraft.seConnection || ''
        }
      }

      if (parseErrMsg) {
        const errMsg = `Parameter "modules" pada create_topic_field tidak valid (${parseErrMsg}). Susun roadmap bertahap menggunakan propose_topic_plan (20-30 node per panggilan dengan append=true hingga >= ${MIN_ROADMAP_NODES} node), lalu panggil create_topic_field cukup dengan field_name saja.`
        toolResult = { ok: false, json_parse_error: true, error: errMsg }
        updateStep(step, 'error', 'Format modul roadmap tidak valid', {
          outputSummary: formatToolOutputSummary(toolName, toolResult, args)
        })
      } else {
        const nodeCount = Array.isArray(roadmapPlan?.modules) ? roadmapPlan.modules.length : 0
        if (!fieldName) {
          toolResult = { ok: false, error: 'Parameter field_name wajib diisi untuk membuat bidang baru.' }
          updateStep(step, 'error', 'Nama bidang kosong', {
            outputSummary: formatToolOutputSummary(toolName, toolResult, args)
          })
        } else if (nodeCount < MIN_ROADMAP_NODES) {
          const errMsg = `Bidang "${fieldName}" belum memiliki rancangan node. Panggil propose_topic_plan terlebih dahulu dengan 1 kelompok node (5–12 node), lalu panggil create_topic_field({ field_name: "${fieldName}" }).`
          toolResult = { ok: false, current_count: nodeCount, error: errMsg }
          updateStep(step, 'error', 'Belum ada draf roadmap', {
            outputSummary: formatToolOutputSummary(toolName, toolResult, args)
          })
        } else {
          if (turnState.abortSignal?.aborted) {
            updateStep(step, 'error', 'Dibatalkan oleh pengguna')
            return { ok: false, cancelled: true, error: 'Respons AI dihentikan oleh pengguna.' }
          }
          const runFieldWrite = async () => {
            await turnState.turnJournal?.recordBeforeWrite(join(workspacePath, '.silicon', 'roadmaps.json'))
            await turnState.turnJournal?.recordBeforeWrite(join(workspacePath, '.silicon', 'settings.json'))
            if (turnState.abortSignal?.aborted) {
              throw new Error('Respons AI dihentikan oleh pengguna.')
            }
            return await workspaceCallbacks.createFieldWithNotes({
              workspacePath,
              fieldName,
              model: thread.model,
              thinkingLevel: thread.thinkingLevel,
              notes: [],
              roadmapPlan,
              requireMinimumNodes: 0,
              mergeExisting: true
            })
          }
          const createdRes = turnState.turnJournal
            ? await turnState.turnJournal.trackWrite(runFieldWrite)
            : await runFieldWrite()
          const prevTopicName = thread.topicName
          turnState.createdTopicName = createdRes.createdField
          if (!Array.isArray(turnState.createdTopicNames)) turnState.createdTopicNames = []
          if (!turnState.createdTopicNames.includes(createdRes.createdField)) {
            turnState.createdTopicNames.push(createdRes.createdField)
          }
          thread.createdTopics = Array.from(
            new Set([
              ...(Array.isArray(thread.createdTopics) ? thread.createdTopics : []),
              createdRes.createdField
            ])
          )
          thread.topicName = createdRes.createdField
          if (!thread.customTitle && (!prevTopicName || isDefaultEmptyThreadTitle(thread.title))) {
            thread.title = createdRes.createdField
          }
          thread.mode = 'general'
          if (fieldKey) {
            delete thread.roadmapDrafts[fieldKey]
            delete thread.proposedPlans[fieldKey]
          }
          if (thread.proposedPlan && getFieldDraftKey(thread.proposedPlan.fieldName) === fieldKey) {
            thread.proposedPlan = null
          }
          if (Array.isArray(thread.activeSkills)) {
            thread.activeSkills = thread.activeSkills.filter(
              (id) => id !== 'learn' && id !== 'create-field'
            )
          }
          if (thread.activeSkill === 'learn' || thread.activeSkill === 'create-field') {
            thread.activeSkill = thread.activeSkills?.[0] || null
          }
          turnState.refreshSystemPrompt = true
          turnState.workspaceUpdated = true
          turnState.latestWorkspaceData = createdRes
          toolResult = {
            ok: true,
            created: true,
            field_name: createdRes.createdField,
            note_count: 0,
            roadmap_subtopics: roadmapPlan?.modules?.length || 0,
            message:
              'Bidang dan kelompok roadmap berhasil disimpan secara inkremental tanpa membuat file catatan otomatis. Kamu dapat mengarahkan pelajar membuka Roadmap atau melanjutkan tugas lain.'
          }
          updateStep(
            step,
            'done',
            `Bidang "${createdRes.createdField}" & ${roadmapPlan?.modules?.length || 0} node roadmap disimpan`,
            { outputSummary: formatToolOutputSummary(toolName, toolResult, args) }
          )
        }
      }
    } else if (toolName === 'write_topic_note') {
      const fieldName = String(
        args?.field_name || turnState.createdTopicName || thread?.topicName || ''
      ).trim()
      if (!fieldName) {
        const errorMsg =
          'Parameter field_name wajib diisi agar catatan tertaut ke bidang ilmu yang tepat.'
        updateStep(step, 'error', 'Ditolak: nama bidang catatan belum ditentukan', {
          outputSummary: errorMsg
        })
        return { ok: false, error: errorMsg }
      }
      const title = String(args?.title || '').trim()
      if (turnState.abortSignal?.aborted) {
        updateStep(step, 'error', 'Dibatalkan oleh pengguna')
        return { ok: false, cancelled: true, error: 'Respons AI dihentikan oleh pengguna.' }
      }
      const runNoteWrite = async () => {
        if (turnState.abortSignal?.aborted) {
          throw new Error('Respons AI dihentikan oleh pengguna.')
        }
        const res = await workspaceCallbacks.createNote({
          workspacePath,
          field: fieldName || null,
          title,
          mastery: args?.mastery || 'PEMULA',
          summary: args?.summary || '',
          links: Array.isArray(args?.links) ? args.links : []
        })
        if (res?.createdNotePath && !res?.note?.existed) {
          turnState.turnJournal?.recordNewFile(res.createdNotePath)
        }
        return res
      }
      const noteRes = turnState.turnJournal
        ? await turnState.turnJournal.trackWrite(runNoteWrite)
        : await runNoteWrite()
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = noteRes
      toolResult = { ok: true, saved: true, field_name: fieldName, title }
      updateStep(step, 'done', `Catatan "${title}" tersimpan`, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else if (toolName === 'create_practice_soal') {
      if (!workspaceCallbacks?.createPracticeFromAi) {
        throw new Error('Layanan penyimpanan latihan tidak tersedia di sesi ini.')
      }
      if (turnState.abortSignal?.aborted) {
        updateStep(step, 'error', 'Dibatalkan oleh pengguna')
        return { ok: false, cancelled: true, error: 'Respons AI dihentikan oleh pengguna.' }
      }
      const rawDifficulty = Number(args?.difficulty)
      const clampedDifficulty = Number.isFinite(rawDifficulty)
        ? Math.min(5, Math.max(1, Math.round(rawDifficulty)))
        : 3
      const runPracticeWrite = async () => {
        if (turnState.abortSignal?.aborted) {
          throw new Error('Respons AI dihentikan oleh pengguna.')
        }
        const res = await workspaceCallbacks.createPracticeFromAi({
          workspacePath,
          category: args?.category === 'coding' ? 'coding' : 'questions',
          title: args?.title || '',
          field:
            args?.field !== undefined
              ? String(args.field || '').trim()
              : turnState.createdTopicName || thread?.topicName || '',
          subtopic: args?.subtopic || '',
          difficulty: clampedDifficulty,
          goal: args?.goal || '',
          sourceNotes: Array.isArray(args?.source_notes) ? args.source_notes : [],
          style: args?.style || '',
          prompt: args?.prompt || '',
          answer: args?.answer || null,
          sub_questions: Array.isArray(args?.sub_questions)
            ? args.sub_questions
            : Array.isArray(args?.subQuestions)
              ? args.subQuestions
              : [],
          question: args?.question || null,
          intro: args?.intro || '',
          questions: Array.isArray(args?.questions) ? args.questions : [],
          codingMode: args?.coding_mode || args?.codingMode || 'implementation',
          languageMode: args?.language_mode || args?.languageMode || '',
          allowedLanguages: Array.isArray(args?.allowed_languages || args?.allowedLanguages)
            ? args?.allowed_languages || args?.allowedLanguages
            : [],
          language:
            args?.category === 'coding' ? args?.language || 'Python' : args?.language || '',
          descriptionMarkdown: args?.description_markdown || args?.descriptionMarkdown || '',
          starterCode: args?.starter_code || args?.starterCode || '',
          starterCodeByLanguage:
            args?.starter_code_by_language || args?.starterCodeByLanguage || null,
          files: Array.isArray(args?.files) ? args.files : null,
          bugIdentification: args?.bug_identification || args?.bugIdentification || null,
          hints: Array.isArray(args?.hints) ? args.hints : [],
          testCases: Array.isArray(args?.test_cases || args?.testCases)
            ? args?.test_cases || args?.testCases
            : []
        })
        const createdPath = res?.item?.path || ''
        if (createdPath) {
          if (res?.item?.category === 'coding') {
            turnState.turnJournal?.recordNewIsolatedDirectory(dirname(createdPath))
          }
          turnState.turnJournal?.recordNewFile(createdPath)
        }
        return res
      }
      const practiceRes = turnState.turnJournal
        ? await turnState.turnJournal.trackWrite(runPracticeWrite)
        : await runPracticeWrite()
      const createdItem = practiceRes?.item || null
      const practiceSummary = createdItem
        ? {
            path: createdItem.path,
            relativePath: createdItem.relativePath || '',
            title: createdItem.meta?.title || args?.title || 'Latihan Baru',
            category: createdItem.category || (args?.category === 'coding' ? 'coding' : 'questions'),
            style: createdItem.question?.style || createdItem.meta?.style || 'to_the_point',
            field: createdItem.meta?.field || args?.field || '',
            subtopic: createdItem.meta?.subtopic || args?.subtopic || '',
            difficulty: clampedDifficulty,
            codingMode: createdItem.spec?.codingMode || args?.coding_mode || 'implementation',
            languageMode: createdItem.spec?.languageMode || args?.language_mode || 'restricted',
            allowedLanguages: createdItem.spec?.allowedLanguages || [],
            language: createdItem.meta?.language || args?.language || '',
            subQuestionCount: createdItem.stats?.subQuestionCount || 0,
            totalParts:
              createdItem.category === 'coding'
                ? createdItem.spec?.testCases?.length || 0
                : createdItem.stats?.totalParts || 1,
            answerTypes: createdItem.stats?.answerTypes || [],
            questionCount:
              createdItem.category === 'coding'
                ? createdItem.spec?.testCases?.length || 0
                : 1
          }
        : null
      if (practiceSummary) {
        turnState.createdPractice = practiceSummary
        if (!Array.isArray(turnState.createdPractices)) turnState.createdPractices = []
        turnState.createdPractices.push(practiceSummary)
      }
      turnState.workspaceUpdated = true
      turnState.latestWorkspaceData = practiceRes
      thread.mode = 'general'
      toolResult = {
        ok: true,
        saved: true,
        path: practiceSummary?.relativePath || '',
        title: practiceSummary?.title || args?.title || '',
        category: practiceSummary?.category || 'questions',
        style: practiceSummary?.style || 'to_the_point',
        difficulty: clampedDifficulty,
        sub_question_count: practiceSummary?.subQuestionCount || 0,
        total_parts: practiceSummary?.totalParts || 1,
        message:
          'Latihan soal berhasil dibuat dan disimpan ke halaman Latihan. Kamu dapat membuat latihan tambahan, menyusun/menyimpan bidang baru di giliran yang sama, atau menyampaikan ringkasan hasil kepada pelajar.'
      }
      updateStep(
        step,
        'done',
        `Latihan "${toolResult.title}" tersimpan (Level ${clampedDifficulty}/5)`,
        { outputSummary: formatToolOutputSummary(toolName, toolResult, args) }
      )
    } else if (toolName === 'start_field_creation') {
      const fieldName = String(args?.field_name || '').trim() || 'Bidang Baru'
      thread.mode = 'general'
      thread.activeSkills = Array.from(
        new Set([...(Array.isArray(thread.activeSkills) ? thread.activeSkills : []), 'learn'])
      )
      if (!thread.activeSkill) thread.activeSkill = 'learn'
      if (!thread.topicName && (isDefaultEmptyThreadTitle(thread.title) || thread.title.length > 48)) {
        thread.title = fieldName
      }
      toolResult = {
        ok: true,
        field_name: fieldName,
        message: `Semua alat (ask_user_question, propose_topic_plan, create_topic_field, create_practice_soal) sudah tersedia langsung di thread ini tanpa perpindahan mode. Lanjutkan langsung untuk "${fieldName}".`
      }
      updateStep(step, 'done', `Siap menyusun bidang "${fieldName}"`, {
        outputSummary: formatToolOutputSummary(toolName, toolResult, args)
      })
    } else {
      toolResult = { ok: false, error: `Fungsi "${toolName}" tidak dikenali.` }
      updateStep(step, 'error', toolResult.error, { outputSummary: toolResult.error })
    }
  } catch (toolErr) {
    toolResult = { ok: false, error: toolErr?.message || 'Gagal mengeksekusi alat.' }
    updateStep(step, 'error', toolErr?.message || '', { outputSummary: toolResult.error })
  }

  return toolResult
}

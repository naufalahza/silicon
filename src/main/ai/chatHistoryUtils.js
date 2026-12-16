import crypto from 'crypto'

export function cleanExtractedFieldHint(raw = '') {
  let hint = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/g, '')
    .trim()
  hint = hint
    .replace(/^(?:mengenai|tentang|soal|ilmu|materi|topik|bidang)\s+/i, '')
    .replace(
      /\s+(?:dari\s+awal|dari\s+nol|secara\s+mendalam|secara\s+lengkap|di\s+workspace(?:\s+ini)?|untuk\s+pemula)$/i,
      ''
    )
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
  if (/^baru$/i.test(hint)) return ''
  return hint.length > 64 ? hint.slice(0, 64).trim() : hint
}

const PROBING_COGNITIVE_ANGLES = [
  'Analisis Kasus Tepi (Edge Case) & Batasan Konsep: uji apakah pelajar memahami kapan suatu aturan/teorema gagal atau memerlukan syarat khusus.',
  'Debugging & Identifikasi Kekeliruan Umum (Misconception): sajikan pernyataan/langkah/potongan kode yang memiliki satu kesalahan halus dan minta identifikasi dampaknya.',
  'Penerapan Langsung pada Software Engineering Nyata: kaitkan konsep dasar ke skenario konkret sistem backend, grafis, ML, jaringan, compiler, atau performa sistem.',
  'Perbandingan Trade-off & Pemilihan Pendekatan: bandingkan dua mekanisme/metode/struktur berbeda dalam skenario tertentu.',
  'Perhitungan atau Pelacakan Langkah dengan Angka Acak Non-Standar: gunakan koefisien, konstanta, atau ukuran input acak yang tidak klise (hindari angka buku teks generik).',
  'Intuisi Geometris / Visual / Struktural: uji pemahaman makna di balik rumus atau struktur data tanpa sekadar hafalan definisi.',
  'Prediksi Dampak Perubahan Parameter: tanyakan apa yang berubah jika satu variabel, asumsi, atau batasan digandakan/dibalik.',
  'Koneksi Antar-Prasyarat: hubungkan dua konsep dasar yang saling menopang di dalam bidang tersebut.',
  'Pemodelan Masalah Dunia Nyata: minta pelajar memilih representasi matematis/algoritmik yang paling tepat untuk sebuah masalah rekayasa.',
  'Verifikasi Sifat & Invarian: uji pemahaman properti mendasar yang selalu dipertahankan oleh suatu operasi/algoritma/transformasi.'
]

function shuffleArrayCrypto(items) {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

export function buildProbingRandomizationDirective(thread) {
  const seedHex = crypto.randomBytes(4).toString('hex')
  const randNum = crypto.randomInt(1000, 9999)
  const shuffledAngles = shuffleArrayCrypto(PROBING_COGNITIVE_ANGLES).slice(0, 5)
  const pastProbing = (Array.isArray(thread?.uiMessages) ? thread.uiMessages : [])
    .filter((m) => m?.role === 'probing_result' && m?.probingResult?.prompt)
    .map((m) => ({
      prompt: String(m.probingResult.prompt || '').replace(/\s+/g, ' ').trim().slice(0, 140),
      correctKey: String(m.probingResult.correctKey || '').trim().toUpperCase()
    }))

  const lastKey = pastProbing.length > 0 ? pastProbing[pastProbing.length - 1].correctKey : ''
  const keyPool = ['A', 'B', 'C', 'D', 'E'].filter((k) => k !== lastKey)
  const suggestedKey = keyPool[crypto.randomInt(0, keyPool.length)]
  const currentAngle = shuffledAngles[pastProbing.length % shuffledAngles.length]

  const pastBlock =
    pastProbing.length > 0
      ? `\n- Daftar soal probing yang SUDAH ditanyakan di sesi ini (WAJIB pilih subkonsep, angka, dan sudut pandang yang BERBEDA total):\n${pastProbing
          .map((p, i) => `  ${i + 1}. "${p.prompt}" (kunci sebelumnya: ${p.correctKey || '-'})`)
          .join('\n')}`
      : ''

  return `\n\nDIREKTIF PENGACAKAN SOAL PROBING (Sesi Seed #${seedHex}-${randNum}):
- Soal probing HARUS benar-benar baru, acak, dan variatif di setiap sesi — DILARANG mengulang contoh buku teks klise yang selalu muncul (mis. integral $\\int_0^2 3x^2\\,dx$, turunan $x^2$, FizzBuzz standar, atau definisi hafalan generik).
- Variasikan secara kreatif: konteks skenario Software Engineering, angka/koefisien acak non-standar, sub-konsep prasyarat yang diuji, dan distraktor yang realistis.
- Sudut pandang kognitif yang WAJIB digunakan untuk soal probing berikutnya: ${currentAngle}
- Variasikan posisi kunci jawaban secara merata; untuk soal probing berikutnya, gunakan default 5 opsi (A, B, C, D, E) — atau jumlah opsi lain minimal 2 bila lebih sesuai — dan letakkan jawaban yang benar pada opsi **${suggestedKey}** (pastikan opsi ${suggestedKey} memang benar secara matematis/teknis dan opsi lainnya adalah distraktor yang masuk akal namun jelas salah).${pastBlock}`
}

export function resolveEffectiveTemperature(thread) {
  const skillIds = Array.isArray(thread?.activeSkills) ? thread.activeSkills : []
  const hasCreateSoal = thread?.activeSkill === 'create-soal' || skillIds.includes('create-soal')
  const hasLearn =
    thread?.activeSkill === 'learn' ||
    thread?.activeSkill === 'create-field' ||
    skillIds.includes('learn') ||
    skillIds.includes('create-field')
  const hasDraftOrPlan =
    Boolean(thread?.proposedPlan) ||
    (thread?.roadmapDrafts && Object.keys(thread.roadmapDrafts).length > 0)

  if (hasLearn && hasCreateSoal) return 0.72
  if (hasLearn && !hasDraftOrPlan) return 0.85
  if (hasCreateSoal) return 0.72
  return 0.45
}

export function parseSlashCommand(text = '') {
  const clean = String(text || '').trim()
  if (!clean.startsWith('/')) {
    return { command: null, argsText: clean, rawText: clean }
  }
  const match = clean.match(/^\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i)
  if (!match) {
    return { command: null, argsText: clean, rawText: clean }
  }
  return {
    command: match[1].toLowerCase(),
    argsText: String(match[2] || '').trim(),
    rawText: clean
  }
}

export function extractInlineSkillsFromText(text = '', availableSkills = []) {
  const raw = String(text || '')
  if (!raw.includes('/')) return []
  const skillMap = new Map()
  for (const s of Array.isArray(availableSkills) ? availableSkills : []) {
    if (!s || !s.id || s.enabled === false) continue
    const id = String(s.id).trim().toLowerCase()
    if (id) skillMap.set(id, s)
  }
  const matched = []
  const seen = new Set()
  const re = /(?:^|[\s([{"'`])\/([a-z0-9][a-z0-9_-]*)(?=$|[\s,.;:!?\)\]}"'`])/gi
  let m
  while ((m = re.exec(raw)) !== null) {
    const id = String(m[1] || '').trim().toLowerCase()
    const skillObj = skillMap.get(id)
    if (skillObj && !seen.has(id)) {
      seen.add(id)
      matched.push(skillObj)
    }
  }
  return matched
}

export function detectFieldCreationTrigger(text = '', availableSkills = []) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) {
    return { triggered: false, fieldHint: '' }
  }
  const inlineSkills = extractInlineSkillsFromText(clean, availableSkills)
  if (inlineSkills.some((s) => s.id === 'learn' || s.id === 'create-field')) {
    const stripped = clean
      .replace(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return { triggered: true, fieldHint: cleanExtractedFieldHint(stripped) }
  }
  const slash = parseSlashCommand(clean)
  if (slash.command === 'learn' || slash.command === 'create-field') {
    return { triggered: true, fieldHint: cleanExtractedFieldHint(slash.argsText || '') }
  }
  if (slash.command && inlineSkills.length === 0) {
    return { triggered: false, fieldHint: '' }
  }
  const textForPattern =
    inlineSkills.length > 0
      ? clean.replace(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)\b/gi, ' ').replace(/\s+/g, ' ').trim()
      : clean
  if (!textForPattern) {
    return { triggered: false, fieldHint: '' }
  }

  const startsWithInterrogative =
    /^(?:apa(?:kah)?|bagaimana|gimana|mengapa|kenapa|kapan|di\s*mana|dimana|siapa|berapa|jelaskan|terangkan|ceritakan|bandingkan|bedanya)\b/i.test(
      textForPattern
    )
  if (startsWithInterrogative) {
    return { triggered: false, fieldHint: '' }
  }

  const explicitPatterns = [
    /(?:^|(?:dan|serta|sekaligus|,)\s+)(?:tolong\s+|coba\s+|bantu\s+|mohon\s+|silakan\s+)?(?:buat(?:kan)?|bikin(?:kan)?|tambah(?:kan)?|bentuk(?:kan)?|mulai|inisiasi)\s+(?:bidang|topik|field|topic|roadmap(?:\s+belajar)?)(?:\s+baru)?(?:\s+(?:tentang|mengenai|soal|belajar|ilmu))?\s*[:\-]?\s*([^,.\n]+)$/i,
    /^(?:saya|aku|gue|gw|kita)\s+(?:mau|ingin|pengen|hendak)\s+(?:buat|bikin|menambah(?:kan)?|membuat)\s+(?:bidang|topik|field|topic|roadmap(?:\s+belajar)?)(?:\s+baru)?(?:\s+(?:tentang|mengenai|soal|belajar|ilmu))?\s*[:\-]?\s*(.*)$/i,
    /^(?:(?:halo|hai|hi|tolong|bantu\s+(?:saya|aku))\s*,?\s*)?(?:saya|aku|gue|gw|kita)?\s*(?:mau|ingin|pengen|hendak|mulai)\s+(?:belajar|mempelajari|mendalami|menguasai)\s+(?:ilmu\s+|bidang\s+|topik\s+|materi\s+)?([^?!\n]+)$/i,
    /^(?:tolong\s+|bantu\s+)?(?:ajari|ajarkan|bimbing\s+(?:saya|aku))\s+(?:belajar\s+|mempelajari\s+)?(?:ilmu\s+|bidang\s+|topik\s+|materi\s+)?([^?!\n]+)$/i,
    /(?:^|(?:and|plus|,)\s+)(?:create|make|add|start|build)\s+(?:a\s+)?(?:new\s+)?(?:field|topic|roadmap)(?:\s+(?:on|about|for))?\s*[:\-]?\s*([^,.\n]+)$/i,
    /^(?:i\s+(?:want|would\s+like)\s+to\s+learn|help\s+me\s+learn|teach\s+me)\s+(?:about\s+)?([^?!\n]+)$/i
  ]

  for (const re of explicitPatterns) {
    const match = textForPattern.match(re)
    if (match) {
      return { triggered: true, fieldHint: cleanExtractedFieldHint(match[1] || '') }
    }
  }

  if (inlineSkills.length > 0 || textForPattern.endsWith('?')) {
    return { triggered: false, fieldHint: '' }
  }

  const declarativePatterns = [
    /^(?:saya|aku|kami|kita)\s+(?:ingin|mau|pengen|hendak)\s+(?:mempelajari|belajar|mendalami|menguasai)\s+(?:(?:mengenai|tentang|soal|bidang|topik|ilmu)\s+)?(.+)$/i,
    /^(?:ingin|mau|pengen)\s+(?:mempelajari|belajar|mendalami)\s+(?:(?:mengenai|tentang|soal|bidang|topik|ilmu)\s+)?(.+)$/i,
    /^(?:i\s+want\s+to|i'd\s+like\s+to|i\s+would\s+like\s+to)\s+(?:learn|study)\s+(?:about\s+)?(.+)$/i
  ]

  for (const re of declarativePatterns) {
    const match = clean.match(re)
    if (match) {
      const rawTarget = String(match[1] || '').trim()
      if (
        /^(?:mengapa|kenapa|bagaimana|gimana|apa(?:kah)?|perbedaan|bedanya|alasannya|kapan|siapa|berapa|mana)\b/i.test(
          rawTarget
        )
      ) {
        return { triggered: false, fieldHint: '' }
      }
      const fieldHint = cleanExtractedFieldHint(rawTarget)
      if (fieldHint.length >= 2) {
        return { triggered: true, fieldHint }
      }
    }
  }

  return { triggered: false, fieldHint: '' }
}

function truncateHistoryText(value, maxLen = 600) {
  const s = String(value || '')
  if (s.length <= maxLen) return s
  return s.slice(0, maxLen) + '... (diringkas)'
}

function compactValueForOldToolResult(val, depth = 0) {
  if (val === null || val === undefined || typeof val === 'number' || typeof val === 'boolean') {
    return val
  }
  if (typeof val === 'string') {
    return truncateHistoryText(val, 420)
  }
  if (Array.isArray(val)) {
    if (depth >= 2) return `[${val.length} item]`
    const capped = val.slice(0, 5).map((item) => compactValueForOldToolResult(item, depth + 1))
    if (val.length > 5) capped.push(`... +${val.length - 5} item lainnya`)
    return capped
  }
  if (typeof val === 'object') {
    if (depth >= 3) return '[objek diringkas]'
    const out = {}
    for (const [k, v] of Object.entries(val)) {
      out[k] = compactValueForOldToolResult(v, depth + 1)
    }
    return out
  }
  return val
}

export function optimizeLlmHistoryForRequest(llmHistory = [], { maxCharsBudget = 72000 } = {}) {
  if (!Array.isArray(llmHistory) || llmHistory.length === 0) return []
  const len = llmHistory.length
  const recentCutoff = Math.max(0, len - 6)

  const compacted = llmHistory.map((msg, idx) => {
    if (!msg || typeof msg !== 'object') return msg
    const isRecent = idx >= recentCutoff

    if (msg.role === 'user') {
      const content = String(msg.content || '')
      if (!isRecent) {
        const refMarker = '\n\n[KONTEKS REFERENSI PENGGUNA (@)]'
        const refIdx = content.indexOf(refMarker)
        if (refIdx !== -1 && content.length - refIdx > 900) {
          return {
            ...msg,
            content: content.slice(0, refIdx) + truncateHistoryText(content.slice(refIdx), 600)
          }
        }
        if (content.length > 4000) {
          return { ...msg, content: truncateHistoryText(content, 3200) }
        }
      }
      return msg
    }

    if (msg.role === 'assistant') {
      const copy = {
        role: 'assistant',
        content:
          !isRecent && typeof msg.content === 'string' && msg.content.length > 3500
            ? truncateHistoryText(msg.content, 2800)
            : msg.content || ''
      }
      if (isRecent) {
        if (msg.textThoughtSignature) copy.textThoughtSignature = msg.textThoughtSignature
        if (Array.isArray(msg.thinkingBlocks) && msg.thinkingBlocks.length > 0) {
          copy.thinkingBlocks = msg.thinkingBlocks
        }
        if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
          const isCompletedAssistantTurn = idx < len - 1
          copy.toolCalls = msg.toolCalls.map((tc) => {
            if (
              isCompletedAssistantTurn &&
              (tc.name === 'propose_topic_plan' || tc.name === 'create_topic_field')
            ) {
              const mods = Array.isArray(tc.args?.modules) ? tc.args.modules : []
              return {
                id: tc.id,
                name: tc.name,
                args: {
                  field_name: tc.args?.field_name || tc.args?.topic_name || '',
                  module_count: mods.length,
                  titles: mods.slice(0, 16).map((m) => m?.title).filter(Boolean)
                }
              }
            }
            return tc
          })
        }
      } else if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        copy.toolCalls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          name: tc.name,
          args:
            tc.name === 'propose_topic_plan' || tc.name === 'create_topic_field'
              ? {
                  field_name: tc.args?.field_name || tc.args?.topic_name || '',
                  module_count: Array.isArray(tc.args?.modules) ? tc.args.modules.length : undefined
                }
              : compactValueForOldToolResult(tc.args || {}, 0)
        }))
      }
      return copy
    }

    if (msg.role === 'tool') {
      const isVeryRecent = idx >= len - 2
      if (isVeryRecent) return msg
      const res = msg.result
      if (
        res &&
        typeof res === 'object' &&
        (msg.name === 'propose_topic_plan' || msg.name === 'create_topic_field')
      ) {
        return {
          ...msg,
          result: {
            ok: Boolean(res.ok),
            field_name: res.field_name || res.topic_name || '',
            roadmap_subtopics:
              res.roadmap_subtopics || (Array.isArray(res.modules) ? res.modules.length : undefined),
            message: truncateHistoryText(res.message || '', 260)
          }
        }
      }
      return {
        ...msg,
        result: compactValueForOldToolResult(res, 0)
      }
    }

    return msg
  })

  // Keep assistant(toolCalls) paired with its following role:'tool' responses when trimming
  const groups = []
  let i = 0
  while (i < compacted.length) {
    const cur = compacted[i]
    const group = [cur]
    if (cur?.role === 'assistant') {
      let j = i + 1
      while (j < compacted.length && compacted[j]?.role === 'tool') {
        group.push(compacted[j])
        j += 1
      }
      i = j
    } else {
      i += 1
    }
    const chars = group.reduce((acc, m) => acc + JSON.stringify(m).length, 0)
    groups.push({ items: group, chars })
  }

  let totalChars = groups.reduce((acc, g) => acc + g.chars, 0)
  if (totalChars <= maxCharsBudget || groups.length <= 2) {
    return compacted
  }

  const keepFlags = new Array(groups.length).fill(true)
  for (let gIdx = 1; gIdx < groups.length - 2 && totalChars > maxCharsBudget; gIdx++) {
    keepFlags[gIdx] = false
    totalChars -= groups[gIdx].chars
  }

  const trimmed = []
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    if (keepFlags[gIdx]) trimmed.push(...groups[gIdx].items)
  }
  while (trimmed.length > 0 && trimmed[0]?.role !== 'user') {
    trimmed.shift()
  }
  if (trimmed.length > 0) return trimmed
  for (let gIdx = groups.length - 1; gIdx >= 0; gIdx -= 1) {
    if (groups[gIdx].items[0]?.role === 'user') {
      const tail = []
      for (let k = gIdx; k < groups.length; k += 1) {
        tail.push(...groups[k].items)
      }
      return tail
    }
  }
  return groups.length > 0 ? groups[groups.length - 1].items : []
}

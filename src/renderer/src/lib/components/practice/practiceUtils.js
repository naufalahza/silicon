import { markdownToReadHtml } from '$lib/markdown/noteSerializer.js'
import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
import { resolveFieldColor } from '$lib/fieldColors.js'

const relativeDateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short'
})

export const CODING_LANGUAGES = [
  'Python',
  'JavaScript',
  'TypeScript',
  'C++',
  'C',
  'Go',
  'Java',
  'Rust'
]

export const DIFFICULTY_META = {
  1: {
    level: 1,
    mode: 'normal',
    label: 'Pengenalan Dasar',
    shortLabel: 'Dasar',
    colorHex: '#56B6C2',
    badgeStyle:
      'background-color: color-mix(in srgb, #56B6C2 14%, transparent); color: #56B6C2; border-color: color-mix(in srgb, #56B6C2 32%, transparent);'
  },
  2: {
    level: 2,
    mode: 'normal',
    label: 'Pemahaman Konsep',
    shortLabel: 'Mudah',
    colorHex: '#98C379',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-green) 14%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);'
  },
  3: {
    level: 3,
    mode: 'normal',
    label: 'Aplikasi Standar',
    shortLabel: 'Sedang',
    colorHex: '#E5C07B',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-yellow) 14%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 34%, transparent);'
  },
  4: {
    level: 4,
    mode: 'normal',
    label: 'Analisis Mendalam',
    shortLabel: 'Menantang',
    colorHex: '#D19A66',
    badgeStyle:
      'background-color: color-mix(in srgb, #D19A66 15%, transparent); color: #D19A66; border-color: color-mix(in srgb, #D19A66 36%, transparent);'
  },
  5: {
    level: 5,
    mode: 'normal',
    label: 'Persiapan Ujian Sarjana',
    shortLabel: 'Sulit',
    colorHex: '#E06C75',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-red) 14%, transparent); color: var(--accent-red); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);'
  },
  6: {
    level: 6,
    mode: 'masokis',
    label: 'Tantangan Lanjutan',
    shortLabel: 'Masokis I',
    colorHex: '#A855F7',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-purple) 16%, transparent); color: var(--accent-purple); border-color: color-mix(in srgb, var(--accent-purple) 36%, transparent);'
  },
  7: {
    level: 7,
    mode: 'masokis',
    label: 'Optimasi Ekstrem',
    shortLabel: 'Masokis II',
    colorHex: '#C678DD',
    badgeStyle:
      'background-color: color-mix(in srgb, #D946EF 15%, transparent); color: #D946EF; border-color: color-mix(in srgb, #D946EF 36%, transparent);'
  },
  8: {
    level: 8,
    mode: 'masokis',
    label: 'Arsitektur Kritis',
    shortLabel: 'Masokis III',
    colorHex: '#F43F5E',
    badgeStyle:
      'background-color: color-mix(in srgb, #F43F5E 15%, transparent); color: #F43F5E; border-color: color-mix(in srgb, #F43F5E 36%, transparent);'
  },
  9: {
    level: 9,
    mode: 'masokis',
    label: 'Tingkat Kompetitif',
    shortLabel: 'Masokis IV',
    colorHex: '#EF4444',
    badgeStyle:
      'background-color: color-mix(in srgb, #EF4444 16%, transparent); color: #EF4444; border-color: color-mix(in srgb, #EF4444 38%, transparent);'
  },
  10: {
    level: 10,
    mode: 'masokis',
    label: 'Olimpiade Internasional',
    shortLabel: 'Masokis V',
    colorHex: '#DC2626',
    badgeStyle:
      'background-color: color-mix(in srgb, #DC2626 18%, transparent); color: #EF4444; border-color: color-mix(in srgb, #DC2626 42%, transparent);'
  }
}

export function getDifficultyMeta(level) {
  const n = Math.min(10, Math.max(1, Math.round(Number(level) || 2)))
  return DIFFICULTY_META[n] || DIFFICULTY_META[2]
}

export function stripBorderCss(styleStr = '') {
  return `${String(styleStr || '').replace(/border-color:[^;]+;?/gi, '')}; border: none;`
}

export function getStatusMeta(status) {
  const s = String(status || 'unanswered').toLowerCase()
  if (s === 'solved') {
    return {
      key: 'solved',
      label: 'Selesai',
      textClass: 'text-[var(--accent-green)]',
      badgeClass: 'bg-[var(--accent-green)]/12 text-[var(--accent-green)]',
      borderClass: 'border-[var(--accent-green)]/30'
    }
  }
  if (s === 'attempted') {
    return {
      key: 'attempted',
      label: 'Dicoba',
      textClass: 'text-[var(--accent-yellow)]',
      badgeClass: 'bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)]',
      borderClass: 'border-[var(--accent-yellow)]/30'
    }
  }
  return {
    key: 'unanswered',
    label: 'Belum Dijawab',
    textClass: 'text-[var(--text-muted)]',
    badgeClass: 'bg-[var(--bg-surface)] text-[var(--text-secondary)]',
    borderClass: 'border-[var(--border-color)]'
  }
}

export function getCategoryMeta(category) {
  if (category === 'coding') {
    return { key: 'coding', label: 'Latihan Coding', shortLabel: 'Coding' }
  }
  return { key: 'questions', label: 'Latihan Soal', shortLabel: 'Soal' }
}

export function getAnswerTypeMeta(type) {
  const t = String(type || '').trim().toLowerCase()
  if (t === 'multiple_choice') {
    return {
      key: 'multiple_choice',
      label: 'Pilihan Ganda',
      shortLabel: 'Pilihan Ganda',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-blue) 12%, transparent); color: var(--accent-blue); border-color: color-mix(in srgb, var(--accent-blue) 28%, transparent);'
    }
  }
  if (t === 'numeric') {
    return {
      key: 'numeric',
      label: 'Isian Bilangan',
      shortLabel: 'Bilangan',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-cyan) 12%, transparent); color: var(--accent-cyan); border-color: color-mix(in srgb, var(--accent-cyan) 28%, transparent);'
    }
  }
  if (t === 'short_text') {
    return {
      key: 'short_text',
      label: 'Isian Singkat',
      shortLabel: 'Singkat',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-yellow) 12%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 28%, transparent);'
    }
  }
  return {
    key: 'markdown_text',
    label: 'Teks Markdown',
    shortLabel: 'Markdown',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-purple) 13%, transparent); color: var(--accent-purple); border-color: color-mix(in srgb, var(--accent-purple) 30%, transparent);'
  }
}

export function getQuestionStyleMeta(style) {
  if (style === 'long_form') {
    return {
      key: 'long_form',
      label: 'Teks Panjang',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-purple) 12%, transparent); color: var(--accent-purple); border-color: color-mix(in srgb, var(--accent-purple) 28%, transparent);'
    }
  }
  return {
    key: 'to_the_point',
    label: 'Langsung',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-cyan) 12%, transparent); color: var(--accent-cyan); border-color: color-mix(in srgb, var(--accent-cyan) 28%, transparent);'
  }
}

/**
 * Memformat deskripsi ringkas latihan soal pada tabel katalog / kartu chat
 */
export function getCodingModeMeta(codingMode = 'implementation') {
  const key = String(codingMode || 'implementation').trim().toLowerCase()
  if (key === 'debugging') {
    return {
      key: 'debugging',
      label: 'Debugging',
      fullLabel: 'Debugging · Identifikasi & Perbaikan',
      description: 'Identifikasi akar penyebab bug pada kode lalu perbaiki hingga semua test case lulus.',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-red) 13%, transparent); color: var(--accent-red); border-color: color-mix(in srgb, var(--accent-red) 32%, transparent);'
    }
  }
  return {
    key: 'implementation',
    label: 'Implementasi',
    fullLabel: 'Implementasi Solusi',
    description: 'Lengkapi kerangka kode untuk menyelesaikan permasalahan algoritma, struktur data, atau desain.',
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-blue) 13%, transparent); color: var(--accent-blue); border-color: color-mix(in srgb, var(--accent-blue) 30%, transparent);'
  }
}

export function getLanguageModeMeta(languageMode = 'restricted', allowedLanguages = [], activeLanguage = 'Python') {
  const isFree = String(languageMode || '').trim().toLowerCase() === 'free'
  if (isFree) {
    return {
      key: 'free',
      isFree: true,
      label: 'Bahasa Bebas',
      shortLabel: 'Bebas',
      description: 'Bebas memilih bahasa pemrograman apa pun yang didukung.',
      badgeStyle:
        'background-color: color-mix(in srgb, var(--accent-green) 12%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 30%, transparent);'
    }
  }
  const allowed = Array.isArray(allowedLanguages) && allowedLanguages.length > 0
    ? allowedLanguages
    : [activeLanguage || 'Python']
  return {
    key: 'restricted',
    isFree: false,
    label: allowed.length > 1 ? `Dibatasi (${allowed.length} bahasa)` : 'Bahasa Dibatasi',
    shortLabel: allowed.length > 1 ? allowed.join(' / ') : allowed[0],
    description:
      allowed.length > 1
        ? `Bahasa dibatasi pada: ${allowed.join(', ')}.`
        : `Bahasa pemrograman dikunci khusus untuk ${allowed[0]}.`,
    badgeStyle:
      'background-color: color-mix(in srgb, var(--accent-cyan) 12%, transparent); color: var(--accent-cyan); border-color: color-mix(in srgb, var(--accent-cyan) 30%, transparent);'
  }
}

export function formatPracticeSubtitle(item = {}) {
  if (item.category === 'coding') {
    const modeMeta = getCodingModeMeta(item.codingMode)
    const tcCount = Number(item.totalParts || 0)
    return tcCount > 0 ? `${modeMeta.label} · ${tcCount} test case` : modeMeta.label
  }
  const styleLabel = item.style === 'long_form' ? 'Teks Panjang' : 'Langsung'
  const totalParts = Number(item.totalParts || 0)
  const subCount = Number(item.subQuestionCount || 0)
  const maxDepth = Number(item.maxDepth || 0)
  const types = Array.isArray(item.answerTypes) ? item.answerTypes : []

  if (subCount > 0) {
    const depthSuffix = maxDepth > 1 ? ` · ${maxDepth} lapis` : ''
    const partsText = totalParts > 0 ? `${totalParts} bagian` : `${subCount} sub-soal`
    return `${styleLabel} · ${partsText}${depthSuffix}`
  }

  if (types.length === 1) {
    return `${styleLabel} · ${getAnswerTypeMeta(types[0]).label}`
  }
  return styleLabel
}

/**
 * Validasi input bilangan pelajar di frontend (angka bulat/desimal `.` atau `,`, negatif, notasi ilmiah, pecahan `a/b`)
 */
export function isValidNumericInput(rawVal) {
  const trimmed = String(rawVal ?? '').trim()
  if (!trimmed) return false
  const normalized = trimmed.includes(',') && !trimmed.includes('.')
    ? trimmed.replace(/,/g, '.')
    : trimmed.replace(/\s+/g, '')

  const fracMatch = normalized.match(/^([+-]?\d+(?:\.\d+)?)\/([+-]?\d+(?:\.\d+)?)$/)
  if (fracMatch) {
    const num = Number(fracMatch[1])
    const den = Number(fracMatch[2])
    return Number.isFinite(num) && Number.isFinite(den) && den !== 0
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return Number.isFinite(Number(normalized))
  }
  return false
}

/**
 * Meratakan seluruh target jawaban dari pohon soal tunggal (depth-first pre-order)
 */
export function flattenQuestionAnswerTargets(question = {}) {
  const targets = []
  if (!question || typeof question !== 'object') return targets

  if (question.answer) {
    targets.push({
      targetId: 'root',
      label: '',
      fullLabel: 'Utama',
      depth: 0,
      prompt: String(question.prompt || '').trim(),
      answer: question.answer
    })
  }

  function walk(nodes, depth, prefixLabels) {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const nextLabels = [...prefixLabels, node.label || '']
      const fullLabel = nextLabels.filter(Boolean).join('.')
      if (node.answer) {
        targets.push({
          targetId: node.id,
          label: node.label || '',
          fullLabel,
          depth,
          prompt: String(node.prompt || '').trim(),
          answer: node.answer
        })
      }
      if (Array.isArray(node.sub_questions) && node.sub_questions.length > 0) {
        walk(node.sub_questions, depth + 1, nextLabels)
      }
    }
  }

  walk(question.sub_questions || [], 1, [])
  return targets
}

/**
 * Meratakan semua node sub-soal (termasuk branch/induk & leaf) untuk panel struktur navigasi
 */
export function flattenSubQuestionOutline(question = {}) {
  const nodesOut = []
  if (!question || typeof question !== 'object') return nodesOut

  function computeNodeStatus(node) {
    const statuses = []
    const collect = (n) => {
      if (n.answer) statuses.push(n.answer.status || 'unanswered')
      for (const ch of Array.isArray(n.sub_questions) ? n.sub_questions : []) {
        collect(ch)
      }
    }
    collect(node)
    if (statuses.length === 0) return 'unanswered'
    if (statuses.every((s) => s === 'correct')) return 'correct'
    if (statuses.some((s) => s === 'incorrect')) return 'incorrect'
    if (statuses.some((s) => s === 'correct')) return 'partial'
    return 'unanswered'
  }

  function walk(nodes, depth, prefixLabels) {
    for (const node of Array.isArray(nodes) ? nodes : []) {
      const nextLabels = [...prefixLabels, node.label || '']
      const fullLabel = nextLabels.filter(Boolean).join('.')
      const plainPreview = String(node.prompt || '')
        .replace(/\$+/g, '')
        .replace(/[*_`#>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      nodesOut.push({
        id: node.id,
        label: node.label || '',
        fullLabel,
        depth,
        hasAnswer: Boolean(node.answer),
        answerType: node.answer?.type || null,
        hasChildren: Array.isArray(node.sub_questions) && node.sub_questions.length > 0,
        status: computeNodeStatus(node),
        preview: plainPreview.slice(0, 56)
      })
      if (Array.isArray(node.sub_questions) && node.sub_questions.length > 0) {
        walk(node.sub_questions, depth + 1, nextLabels)
      }
    }
  }

  walk(question.sub_questions || [], 1, [])
  return nodesOut
}

export function getFieldBadgeStyle(fieldName = '', fields = [], roadmaps = {}) {
  const cleanField = String(fieldName || '').trim()
  const lower = cleanField.toLowerCase()
  const hasExplicitField =
    Array.isArray(fields) &&
    fields.some((f) => String(f?.name || '').trim().toLowerCase() === lower)
  const hasRoadmap =
    roadmaps &&
    typeof roadmaps === 'object' &&
    Object.keys(roadmaps).some((k) => String(k).trim().toLowerCase() === lower)

  if (!cleanField || (lower === 'umum' && !hasExplicitField && !hasRoadmap)) {
    return 'background-color: color-mix(in srgb, var(--text-muted) 12%, transparent); color: var(--text-secondary); border-color: color-mix(in srgb, var(--text-muted) 26%, transparent);'
  }

  const resolved = resolveFieldColor(cleanField, fields, roadmaps)
  const color = resolved?.hex || '#61AFEF'
  return `background-color: color-mix(in srgb, ${color} 14%, transparent); color: ${color}; border-color: color-mix(in srgb, ${color} 32%, transparent);`
}

export function renderPracticeMarkdown(mdText = '') {
  return markdownToReadHtml(String(mdText || ''), {
    compactInlineFractions: getCompactInlineMathHover(),
    includeMathml: false
  })
}

export function renderInlineMarkdown(mdText = '') {
  const html = markdownToReadHtml(String(mdText || '').trim(), {
    compactInlineFractions: getCompactInlineMathHover(),
    includeMathml: false
  })
  // Jika hanya satu paragraf <p>...</p>, buka pembungkus p agar rapi di dalam tombol opsi
  const singleP = html.trim().match(/^<p>([\s\S]*)<\/p>$/)
  if (singleP && !singleP[1].includes('</p>')) {
    return singleP[1]
  }
  return html
}

export function formatRelativeTime(isoStr = '') {
  if (!isoStr) return '—'
  const ts = new Date(isoStr).getTime()
  if (!Number.isFinite(ts)) return '—'
  const diffSec = Math.floor((Date.now() - ts) / 1000)
  if (diffSec < 60) return 'Baru saja'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)} hari lalu`
  return relativeDateFormatter.format(ts)
}

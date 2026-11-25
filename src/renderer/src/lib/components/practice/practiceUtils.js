import { markdownToReadHtml } from '$lib/markdown/noteSerializer.js'
import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'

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
    label: 'Kompleksitas Tinggi',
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
    label: 'Ekstrem / Riset',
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

export function getStatusMeta(status) {
  const s = String(status || 'unanswered').toLowerCase()
  if (s === 'solved') {
    return {
      key: 'solved',
      label: 'Selesai',
      textClass: 'text-[var(--accent-green)]',
      badgeClass:
        'bg-[var(--accent-green)]/12 text-[var(--accent-green)] border-[var(--accent-green)]/30'
    }
  }
  if (s === 'attempted') {
    return {
      key: 'attempted',
      label: 'Dicoba',
      textClass: 'text-[var(--accent-yellow)]',
      badgeClass:
        'bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)] border-[var(--accent-yellow)]/30'
    }
  }
  return {
    key: 'unanswered',
    label: 'Belum Dijawab',
    textClass: 'text-[var(--text-muted)]',
    badgeClass: 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)]'
  }
}

export function getCategoryMeta(category) {
  if (category === 'coding') {
    return { key: 'coding', label: 'Latihan Coding', shortLabel: 'Coding' }
  }
  if (category === 'study_cases') {
    return { key: 'study_cases', label: 'Studi Kasus', shortLabel: 'Studi Kasus' }
  }
  return { key: 'questions', label: 'Latihan Soal', shortLabel: 'Soal' }
}

const FIELD_PALETTE = [
  'var(--accent-blue)',
  'var(--accent-cyan)',
  'var(--accent-purple)',
  'var(--accent-green)',
  'var(--accent-yellow)'
]

export function getFieldBadgeStyle(fieldName = '') {
  const str = String(fieldName || 'Umum')
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) % 997
  }
  const color = FIELD_PALETTE[Math.abs(hash) % FIELD_PALETTE.length]
  return `background-color: color-mix(in srgb, ${color} 13%, transparent); color: ${color}; border-color: color-mix(in srgb, ${color} 30%, transparent);`
}

export function renderPracticeMarkdown(mdText = '') {
  return markdownToReadHtml(String(mdText || ''), {
    compactInlineFractions: getCompactInlineMathHover()
  })
}

export function renderInlineMarkdown(mdText = '') {
  const html = markdownToReadHtml(String(mdText || '').trim(), {
    compactInlineFractions: getCompactInlineMathHover()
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
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

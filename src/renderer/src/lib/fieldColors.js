export const DEFAULT_FIELD_CLUSTER_COLORS = [
  { hex: '#61AFEF', rgb: '97, 175, 239' }, // Accent Blue
  { hex: '#56B6C2', rgb: '86, 182, 194' }, // Accent Cyan
  { hex: '#C678DD', rgb: '198, 120, 221' }, // Accent Purple
  { hex: '#98C379', rgb: '152, 195, 121' }, // Accent Green
  { hex: '#E5C07B', rgb: '229, 192, 123' } // Accent Yellow
]

export const FIELD_COLOR_PRESETS = [
  { hex: '#61AFEF', name: 'Biru' },
  { hex: '#56B6C2', name: 'Cyan' },
  { hex: '#C678DD', name: 'Ungu' },
  { hex: '#98C379', name: 'Hijau' },
  { hex: '#E5C07B', name: 'Kuning' },
  { hex: '#D19A66', name: 'Oranye' },
  { hex: '#E06C75', name: 'Merah' },
  { hex: '#F472B6', name: 'Magenta' }
]

export function normalizeHexColor(raw = '') {
  const clean = String(raw || '').trim()
  if (!clean) return ''
  const withHash = clean.startsWith('#') ? clean : `#${clean}`
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toUpperCase()
  }
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return ''
}

export function hexToRgbString(hex) {
  const norm = normalizeHexColor(hex)
  if (!norm) return '97, 175, 239'
  const r = parseInt(norm.slice(1, 3), 16)
  const g = parseInt(norm.slice(3, 5), 16)
  const b = parseInt(norm.slice(5, 7), 16)
  return `${r}, ${g}, ${b}`
}

function findRoadmapForField(roadmaps, fieldName) {
  if (!roadmaps || typeof roadmaps !== 'object' || !fieldName) return null
  if (roadmaps[fieldName]) return roadmaps[fieldName]
  const lower = String(fieldName).trim().toLowerCase()
  for (const [k, v] of Object.entries(roadmaps)) {
    if (String(k).trim().toLowerCase() === lower) return v
  }
  return null
}

export function resolveDefaultFieldColor(fieldName, fields = []) {
  if (!fieldName) return DEFAULT_FIELD_CLUSTER_COLORS[0]
  const clean = String(fieldName).trim().toLowerCase()
  const idx = Array.isArray(fields)
    ? fields.findIndex((f) => String(f?.name || '').trim().toLowerCase() === clean)
    : -1
  if (idx <= 0) return DEFAULT_FIELD_CLUSTER_COLORS[0]
  return DEFAULT_FIELD_CLUSTER_COLORS[idx % DEFAULT_FIELD_CLUSTER_COLORS.length]
}

export function resolveFieldColor(fieldName, fields = [], roadmaps = {}) {
  const roadmap = findRoadmapForField(roadmaps, fieldName)
  const customHex = normalizeHexColor(roadmap?.graphColor || '')
  if (customHex) {
    return {
      hex: customHex,
      rgb: hexToRgbString(customHex),
      isCustom: true
    }
  }
  const fallback = resolveDefaultFieldColor(fieldName, fields)
  return {
    ...fallback,
    isCustom: false
  }
}

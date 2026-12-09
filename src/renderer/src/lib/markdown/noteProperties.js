import {
  parseSimpleYaml,
  escapeYamlScalar,
  isForbiddenYamlKey,
  splitYamlKeyValue
} from '../../../../main/utils/yamlLite.js'

export const PROPERTY_TYPES = [
  { id: 'text', label: 'Teks' },
  { id: 'list', label: 'Daftar' },
  { id: 'number', label: 'Angka' },
  { id: 'checkbox', label: 'Kotak Centang' },
  { id: 'date', label: 'Tanggal' }
]

const LIST_PREFERRED_KEYS = new Set(['aliases', 'alias', 'cssclasses', 'bidang', 'tags'])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function isComplexPropertyValue(val) {
  if (isPlainObject(val)) return true
  if (Array.isArray(val)) {
    return val.some((item) => item && typeof item === 'object')
  }
  return false
}

function extractRawYamlBlocksForKeys(fmBlock = '', targetKeys = new Set()) {
  if (!targetKeys.size) return []
  const lines = String(fmBlock || '').replace(/\r\n/g, '\n').split('\n')
  const collected = []
  let capturing = false

  for (const line of lines) {
    const isTopLevel = line.length > 0 && !/^\s/.test(line) && !line.trimStart().startsWith('#')
    if (isTopLevel) {
      const kv = splitYamlKeyValue(line.trim())
      if (kv && targetKeys.has(kv.key)) {
        capturing = true
        collected.push(line)
        continue
      }
      capturing = false
    } else if (capturing) {
      collected.push(line)
    }
  }

  return collected
}

export function inferPropertyType(key = '', value = '') {
  const lowerKey = String(key || '').trim().toLowerCase()
  if (Array.isArray(value)) return 'list'
  if (typeof value === 'boolean') return 'checkbox'
  if (typeof value === 'number' && Number.isFinite(value)) return 'number'
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (DATE_RE.test(trimmed)) return 'date'
    if (LIST_PREFERRED_KEYS.has(lowerKey) && !trimmed) return 'list'
    return 'text'
  }
  if (LIST_PREFERRED_KEYS.has(lowerKey)) return 'list'
  return 'text'
}

export function normalizePropertyEntry(rawKey, rawValue, explicitType = null) {
  const key = String(rawKey || '').trim()
  const type = explicitType || inferPropertyType(key, rawValue)

  if (type === 'list') {
    const items = Array.isArray(rawValue)
      ? rawValue.map((v) => String(v ?? '').trim()).filter(Boolean)
      : typeof rawValue === 'string' && rawValue.trim()
        ? rawValue
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
        : []
    return { key, type: 'list', value: [...new Set(items)] }
  }

  if (type === 'checkbox') {
    let boolVal = false
    if (typeof rawValue === 'boolean') boolVal = rawValue
    else if (typeof rawValue === 'string') {
      boolVal = ['true', 'ya', 'yes', '1'].includes(rawValue.trim().toLowerCase())
    } else if (typeof rawValue === 'number') {
      boolVal = rawValue !== 0
    }
    return { key, type: 'checkbox', value: boolVal }
  }

  if (type === 'number') {
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return { key, type: 'number', value: '' }
    }
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      return { key, type: 'number', value: String(rawValue) }
    }
    const cleaned = String(Array.isArray(rawValue) ? rawValue[0] ?? '' : rawValue).trim()
    const num = Number(cleaned)
    return { key, type: 'number', value: cleaned && Number.isFinite(num) ? String(num) : '' }
  }

  if (type === 'date') {
    const rawStr = Array.isArray(rawValue) ? String(rawValue[0] ?? '') : String(rawValue ?? '')
    const trimmed = rawStr.trim()
    return { key, type: 'date', value: DATE_RE.test(trimmed) ? trimmed : '' }
  }

  if (Array.isArray(rawValue)) {
    return {
      key,
      type: 'text',
      value: rawValue.map((v) => String(v ?? '').trim()).filter(Boolean).join(', ')
    }
  }
  if (rawValue === null || rawValue === undefined) {
    return { key, type: 'text', value: '' }
  }
  return { key, type: 'text', value: String(rawValue) }
}

export function coercePropertyValue(entry, nextType) {
  return normalizePropertyEntry(entry?.key || '', entry?.value, nextType)
}

function toStringArray(val) {
  if (Array.isArray(val)) {
    return [...new Set(val.map((v) => String(v ?? '').trim()).filter(Boolean))]
  }
  if (typeof val === 'string' && val.trim()) {
    return [val.trim()]
  }
  return []
}

export function parseFrontmatterToNoteMeta(fmBlock = '', fallbackTitle = 'Tanpa Judul') {
  const frontmatter = {
    title: fallbackTitle,
    tags: [],
    links: [],
    properties: [],
    extraLines: []
  }

  const trimmed = String(fmBlock || '').trim()
  if (!trimmed) return frontmatter

  const parsedMap = parseSimpleYaml(fmBlock)
  const complexKeys = new Set()

  for (const [rawKey, rawVal] of Object.entries(parsedMap)) {
    if (!rawKey || isForbiddenYamlKey(rawKey)) continue
    const lowerKey = rawKey.toLowerCase()

    if (lowerKey === 'title') {
      if (rawVal !== null && rawVal !== undefined && String(rawVal).trim()) {
        frontmatter.title = String(rawVal).trim()
      }
      continue
    }

    if (lowerKey === 'mastery' || lowerKey === 'penguasaan') {
      continue
    }

    if (lowerKey === 'tags') {
      for (const item of toStringArray(rawVal)) {
        if (!frontmatter.tags.includes(item)) frontmatter.tags.push(item)
      }
      continue
    }

    if (lowerKey === 'links' || lowerKey === 'connections') {
      for (const item of toStringArray(rawVal)) {
        if (!frontmatter.links.includes(item)) frontmatter.links.push(item)
      }
      continue
    }

    if (isComplexPropertyValue(rawVal)) {
      complexKeys.add(rawKey)
      continue
    }

    const propKey = lowerKey === 'alias' ? 'aliases' : rawKey
    const existingIdx = frontmatter.properties.findIndex(
      (p) => p.key.toLowerCase() === propKey.toLowerCase()
    )
    const entry = normalizePropertyEntry(
      propKey,
      propKey === 'aliases' ? toStringArray(rawVal) : rawVal,
      propKey === 'aliases' ? 'list' : null
    )

    if (existingIdx !== -1 && entry.type === 'list' && frontmatter.properties[existingIdx].type === 'list') {
      const merged = [
        ...new Set([...frontmatter.properties[existingIdx].value, ...entry.value])
      ]
      frontmatter.properties[existingIdx] = { ...frontmatter.properties[existingIdx], value: merged }
    } else if (existingIdx === -1) {
      frontmatter.properties.push(entry)
    }
  }

  if (complexKeys.size > 0) {
    frontmatter.extraLines = extractRawYamlBlocksForKeys(fmBlock, complexKeys)
  }

  return frontmatter
}

export function propertiesArrayToRecord(properties = []) {
  const record = {}
  if (!Array.isArray(properties)) return record
  for (const prop of properties) {
    const key = String(prop?.key || '').trim()
    if (!key || isForbiddenYamlKey(key)) continue
    if (prop.type === 'list') {
      record[key] = Array.isArray(prop.value)
        ? prop.value.map((v) => String(v ?? '').trim()).filter(Boolean)
        : []
    } else if (prop.type === 'checkbox') {
      record[key] = Boolean(prop.value)
    } else if (prop.type === 'number') {
      const num = prop.value === '' || prop.value === null || prop.value === undefined ? null : Number(prop.value)
      record[key] = num !== null && Number.isFinite(num) ? num : null
    } else if (prop.type === 'date') {
      const s = String(prop.value ?? '').trim()
      record[key] = DATE_RE.test(s) ? s : null
    } else {
      record[key] = prop.value === null || prop.value === undefined ? '' : String(prop.value)
    }
  }
  return record
}

export function serializeNoteFrontmatter(frontmatter = {}) {
  const title = String(frontmatter?.title || 'Tanpa Judul').trim()
  const tags = Array.isArray(frontmatter?.tags)
    ? [...new Set(frontmatter.tags.map((t) => String(t || '').trim()).filter(Boolean))]
    : []
  const links = Array.isArray(frontmatter?.links)
    ? [...new Set(frontmatter.links.map((l) => String(l || '').trim()).filter(Boolean))]
    : []
  const properties = Array.isArray(frontmatter?.properties) ? frontmatter.properties : []
  const extraLines = Array.isArray(frontmatter?.extraLines)
    ? frontmatter.extraLines.filter((l) => String(l || '').trim())
    : []

  const fmParts = [`title: ${escapeYamlScalar(title)}`]

  if (tags.length > 0) {
    fmParts.push(`tags:\n${tags.map((t) => `  - ${escapeYamlScalar(t)}`).join('\n')}`)
  } else {
    fmParts.push('tags: []')
  }

  if (links.length > 0) {
    fmParts.push(`links:\n${links.map((l) => `  - ${escapeYamlScalar(l)}`).join('\n')}`)
  }

  const seenPropKeys = new Set(['title', 'tags', 'links', 'connections'])
  for (const prop of properties) {
    const key = String(prop?.key || '').trim()
    if (!key || isForbiddenYamlKey(key)) continue
    const lowerKey = key.toLowerCase()
    if (seenPropKeys.has(lowerKey)) continue
    seenPropKeys.add(lowerKey)

    const yamlKey = /^[a-zA-Z0-9_-]+$/.test(key) ? key : escapeYamlScalar(key)

    if (prop.type === 'list') {
      const items = Array.isArray(prop.value)
        ? [...new Set(prop.value.map((v) => String(v ?? '').trim()).filter(Boolean))]
        : []
      if (items.length > 0) {
        fmParts.push(`${yamlKey}:\n${items.map((item) => `  - ${escapeYamlScalar(item)}`).join('\n')}`)
      } else {
        fmParts.push(`${yamlKey}: []`)
      }
    } else if (prop.type === 'checkbox') {
      fmParts.push(`${yamlKey}: ${prop.value ? 'true' : 'false'}`)
    } else if (prop.type === 'number') {
      const rawNum = prop.value === '' || prop.value === null || prop.value === undefined ? null : Number(prop.value)
      if (rawNum !== null && Number.isFinite(rawNum)) {
        fmParts.push(`${yamlKey}: ${rawNum}`)
      } else {
        fmParts.push(`${yamlKey}: null`)
      }
    } else if (prop.type === 'date') {
      const d = String(prop.value ?? '').trim()
      fmParts.push(`${yamlKey}: ${d ? escapeYamlScalar(d) : 'null'}`)
    } else {
      const textVal = String(prop.value ?? '')
      fmParts.push(`${yamlKey}: ${textVal === '' ? '""' : escapeYamlScalar(textVal)}`)
    }
  }

  for (const extra of extraLines) {
    fmParts.push(extra)
  }

  return fmParts.join('\n')
}

const DEFAULT_PROPERTY_CATALOG_SEED = [
  { key: 'aliases', type: 'list' },
  { key: 'bidang', type: 'list' },
  { key: 'description', type: 'text' },
  { key: 'status', type: 'text' },
  { key: 'sumber', type: 'text' }
]

/**
 * Mengumpulkan daftar nama & tipe properti dari seluruh catatan di workspace untuk autocomplete.
 */
export function collectWorkspacePropertyCatalog(allNotes = []) {
  const map = new Map()

  for (const seed of DEFAULT_PROPERTY_CATALOG_SEED) {
    map.set(seed.key.toLowerCase(), {
      key: seed.key,
      type: seed.type,
      count: 0,
      values: new Set()
    })
  }

  for (const note of Array.isArray(allNotes) ? allNotes : []) {
    const props = note?.properties
    if (!props || typeof props !== 'object') continue
    for (const [rawKey, rawVal] of Object.entries(props)) {
      const key = String(rawKey || '').trim()
      if (!key || isForbiddenYamlKey(key)) continue
      const lower = key.toLowerCase()
      if (lower === 'title' || lower === 'tags' || lower === 'links' || lower === 'connections') {
        continue
      }
      const inferred = inferPropertyType(key, rawVal)
      let entry = map.get(lower)
      if (!entry) {
        entry = { key, type: inferred, count: 0, values: new Set() }
        map.set(lower, entry)
      } else {
        // Prefer more specific type over generic text when seen across notes
        if (entry.type === 'text' && inferred !== 'text') {
          entry.type = inferred
        }
      }
      entry.count += 1
      if (Array.isArray(rawVal)) {
        for (const v of rawVal) {
          const s = String(v ?? '').trim()
          if (s && entry.values.size < 40) entry.values.add(s)
        }
      } else if (rawVal !== null && rawVal !== undefined && typeof rawVal !== 'boolean') {
        const s = String(rawVal).trim()
        if (s && entry.values.size < 40) entry.values.add(s)
      }
    }
  }

  return Array.from(map.values())
    .map((entry) => ({
      key: entry.key,
      type: entry.type,
      count: entry.count,
      sampleValues: Array.from(entry.values).sort((a, b) => a.localeCompare(b, 'id'))
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count
      return a.key.localeCompare(b.key, 'id')
    })
}

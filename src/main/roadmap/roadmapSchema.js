import { sanitizeSafeFolderName } from '../utils/pathGuard.js'
import { KNOWN_REFERENCE_CATALOG, FIELD_ROADMAP_TEMPLATES } from './roadmapTemplates.js'

export function makeId(prefix = 'rm') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`
}

export function sanitizeFolder(rawName) {
  if (!String(rawName || '').trim()) return ''
  return sanitizeSafeFolderName(rawName, 'Umum')
}

export function normalizeHexColor(raw = '') {
  const clean = String(raw || '').trim()
  if (!clean) return ''
  const withHash = clean.startsWith('#') ? clean : `#${clean}`
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) return withHash.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return ''
}

export function normalizeNodeDescKey(raw = '') {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isReferenceCountedForProgress(ref) {
  if (!ref || typeof ref !== 'object') return false
  if (ref.optional === true || ref.paid === true) return false
  const tagLower = String(ref.type || ref.tag || '')
    .trim()
    .toLowerCase()
  if (tagLower === 'opsional' || tagLower === 'optional' || tagLower === 'berbayar' || tagLower === 'paid') {
    return false
  }
  return true
}

function normalizeReferenceType(rawType = '', title = '', url = '') {
  const t = String(rawType || '')
    .trim()
    .toLowerCase()
  if (t === 'article' || t === 'artikel') return 'Article'
  if (t === 'video' || t === 'youtube') return 'Video'
  if (t === 'docs' || t === 'doc' || t === 'dokumentasi' || t === 'documentation') return 'Docs'
  if (t === 'book' || t === 'buku' || t === 'textbook') return 'Book'
  if (t === 'course' || t === 'kursus' || t === 'ocw') return 'Course'
  if (t === 'blog') return 'Blog'
  if (t === 'paper' || t === 'jurnal' || t === 'journal') return 'Paper'
  if (t === 'slide' || t === 'slides' || t === 'ppt' || t === 'pptx') return 'Slide'
  if (t === 'file' || t === 'workspace' || t === 'pdf' || t === 'epub' || t === 'local') return 'File'
  if (t === 'note' || t === 'catatan') return 'Note'

  const combined = `${title} ${url}`.toLowerCase()
  if (/\.(?:pptx?|key)\b|\bslide\b/.test(combined)) return 'Slide'
  if (/\.(?:pdf|epub|docx?)\b/.test(combined)) return 'File'
  if (/\.md\b/.test(combined)) return 'Note'
  if (/youtube\.com|youtu\.be|\bvideo\b|essence of|lecture/.test(combined)) return 'Video'
  if (/ocw\.mit\.edu|khanacademy|coursera|\bcourse\b|cs61c/.test(combined)) return 'Course'
  if (/cppreference|docs\.python|developer\.mozilla|\bdocs\b|guidelines|postgresql\.org\/docs/.test(combined)) return 'Docs'
  if (/arxiv\.org|\bpaper\b|\bjournal\b/.test(combined)) return 'Paper'
  if (/stewart|patterson|hennessy|clrs|ostep|openlibrary|\bbook\b|\bbuku\b/.test(combined)) return 'Book'
  if (/devblogs|\bblog\b/.test(combined)) return 'Blog'
  return 'Article'
}

function normalizeWorkspaceReferencePath(rawPath = '') {
  return String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
}

export function normalizeReferenceItem(raw = {}, idx = 0) {
  if (!raw || typeof raw !== 'object') return null
  const workspacePath = normalizeWorkspaceReferencePath(
    raw.workspacePath || raw.workspace_path || raw.filePath || raw.file_path || ''
  )
  const rawKind = String(raw.sourceKind || raw.source_kind || '').trim().toLowerCase()
  const rawUrl = String(raw.url || raw.href || raw.link || '').trim()
  const isWorkspace =
    rawKind === 'workspace' ||
    rawKind === 'local' ||
    (Boolean(workspacePath) && !/^https?:\/\//i.test(rawUrl))
  const locator = String(raw.locator || raw.section || raw.chapter || '').trim()

  let title = String(raw.title || raw.label || raw.name || (isWorkspace ? workspacePath.split('/').pop() : rawUrl) || '').trim()
  let url = isWorkspace ? '' : rawUrl
  if (!title && !url && !workspacePath) return null

  if (!isWorkspace) {
    if (url && !/^https?:\/\//i.test(url)) {
      url = `https://${url}`
    }
    if (!title && url) {
      title = url.replace(/^https?:\/\//i, '').slice(0, 64)
    }
  } else if (!title) {
    title = workspacePath.split('/').pop() || 'Berkas Workspace'
  }

  const rawTagLower = String(raw.type || raw.tag || '')
    .trim()
    .toLowerCase()
  const optional = Boolean(raw.optional || rawTagLower === 'opsional' || rawTagLower === 'optional')
  const paid = Boolean(raw.paid || rawTagLower === 'berbayar' || rawTagLower === 'paid')
  const type = normalizeReferenceType(
    raw.type || raw.tag || (isWorkspace ? 'File' : ''),
    title,
    isWorkspace ? workspacePath : url
  )
  const id =
    String(raw.id || '').trim() ||
    `ref_${idx}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'item'}`

  return {
    id,
    title,
    url,
    sourceKind: isWorkspace ? 'workspace' : 'external',
    ...(isWorkspace ? { workspacePath } : {}),
    ...(locator ? { locator } : {}),
    type,
    optional,
    paid,
    completed: Boolean(raw.completed)
  }
}

function buildReferenceFromMention(mention = '', _nodeTitle = '', idx = 0) {
  let clean = String(mention || '')
    .replace(/^[\s:;,.–—-]+|[\s:;,.–—-]+$/g, '')
    .replace(/^(?:dari|pada|di|bab\s+pengantar|bagian|modul|video|artikel|buku)\s+/i, '')
    .trim()
  if (!clean || clean.length < 3) return null

  const mdMatch = clean.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)/i)
  if (mdMatch) {
    return normalizeReferenceItem(
      {
        title: mdMatch[1].trim(),
        url: mdMatch[2].trim(),
        completed: false
      },
      idx
    )
  }

  const isOptional = /\b(?:opsional|optional)\b/i.test(clean)
  const isPaid = /\b(?:berbayar|paid|premium)\b/i.test(clean)
  clean = clean
    .replace(/\((?:opsional|optional|berbayar|paid|gratis|free)\)/gi, '')
    .replace(/\s+(?:tentang|mengenai|untuk|soal)\s+.+$/i, '')
    .trim()

  if (!clean || clean.length < 3) return null

  const lower = clean.toLowerCase()
  for (const entry of KNOWN_REFERENCE_CATALOG) {
    if (entry.patterns.some((pat) => lower.includes(pat))) {
      return normalizeReferenceItem(
        {
          title: entry.title,
          url: entry.url,
          type: entry.type,
          optional: isOptional,
          paid: isPaid,
          completed: false
        },
        idx
      )
    }
  }

  return normalizeReferenceItem(
    {
      title: clean,
      url: '',
      type: normalizeReferenceType('', clean, ''),
      optional: isOptional,
      paid: isPaid,
      completed: false
    },
    idx
  )
}

function extractReferencesFromDescription(rawDescription = '', nodeTitle = '') {
  const text = String(rawDescription || '').trim()
  if (!text) return { cleanDescription: '', extractedRefs: [] }

  const clauseRegex =
    /(?:;\s*|\.\s+|\n+\s*)(?:rujuk(?:an)?|pelajari(?:\s+(?:dari|di|lebih\s+lanjut\s+pada))?|lihat(?:\s+(?:juga|di|pada))?|baca(?:\s+(?:dari|di|pada))?|referensi(?:\s+(?:utama|dari))?|sumber(?:\s+(?:belajar|rujukan))?)\s*:?\s+([^\n]+)$/i
  const match = text.match(clauseRegex)
  if (!match) {
    return { cleanDescription: text, extractedRefs: [] }
  }

  const prefixText = text.slice(0, match.index).replace(/[\s;]+$/g, '').trim()
  const cleanDescription = prefixText
    ? /[.!?]$/.test(prefixText)
      ? prefixText
      : `${prefixText}.`
    : ''
  const rawClause = String(match[1] || '').replace(/[.]+$/g, '').trim()
  if (!rawClause) {
    return { cleanDescription, extractedRefs: [] }
  }

  const parts = rawClause
    .split(/(?:\s*,\s*|\s+dan\s+|\s+atau\s+|\s*&\s*|\s*;\s*)/i)
    .map((p) => p.trim())
    .filter(Boolean)

  const extractedRefs = []
  const seen = new Set()
  parts.forEach((part, idx) => {
    const item = buildReferenceFromMention(part, nodeTitle, idx)
    if (!item) return
    const dedupKey = `${item.title.toLowerCase()}|${item.url.toLowerCase()}`
    if (!seen.has(dedupKey)) {
      seen.add(dedupKey)
      extractedRefs.push(item)
    }
  })

  return { cleanDescription, extractedRefs }
}

export function buildFallbackNodeDescription(node = {}, fieldName = '') {
  const title = String(node?.title || 'Subtopik').trim()
  const group = String(node?.group || '').trim()
  const field = String(fieldName || '').trim()
  const hasDistinctGroup = group && group.toLowerCase() !== title.toLowerCase()

  if (hasDistinctGroup && field) {
    return `Mempelajari konsep inti, mekanisme kerja, dan penerapan ${title} dalam lingkup ${group} pada bidang ${field}.`
  }
  if (field) {
    return `Mempelajari konsep dasar, prinsip kerja, dan penerapan praktis ${title} dalam bidang ${field}.`
  }
  if (hasDistinctGroup) {
    return `Mempelajari konsep inti dan penerapan ${title} dalam topik ${group}.`
  }
  return `Mempelajari konsep inti, prinsip dasar, dan penerapan praktis dari ${title}.`
}

export function ensureNodeDescriptionsAndReferences(roadmap, fieldName = '', options = {}) {
  const { preserveEmptyDescription = false } = options || {}
  if (!roadmap || !Array.isArray(roadmap.nodes)) return false
  const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
  const tplDescById = new Map()
  const tplDescByTitle = new Map()
  const tplRefsById = new Map()
  const tplRefsByTitle = new Map()

  if (Array.isArray(tpl?.nodes)) {
    for (const tn of tpl.nodes) {
      const d = String(tn?.description || '').trim()
      const titleKey = normalizeNodeDescKey(tn.title)
      if (d) {
        if (tn.id) tplDescById.set(tn.id, d)
        if (tn.title) tplDescByTitle.set(titleKey, d)
      }
      if (Array.isArray(tn?.references) && tn.references.length > 0) {
        if (tn.id) tplRefsById.set(tn.id, tn.references)
        if (tn.title) tplRefsByTitle.set(titleKey, tn.references)
      }
    }
  }

  let updated = false
  for (const node of roadmap.nodes) {
    if (!node || typeof node !== 'object') continue
    const rawExistingDesc = String(node.description ?? node.summary ?? '').trim()
    let extractedRefs = []

    if (preserveEmptyDescription) {
      if (node.description !== rawExistingDesc) {
        node.description = rawExistingDesc
        updated = true
      }
    } else {
      const extracted = extractReferencesFromDescription(rawExistingDesc, node.title)
      const cleanDescription = extracted.cleanDescription
      extractedRefs = extracted.extractedRefs

      if (cleanDescription) {
        if (node.description !== cleanDescription) {
          node.description = cleanDescription
          updated = true
        }
      } else {
        const fromTpl =
          tplDescById.get(node.id) ||
          tplDescByTitle.get(normalizeNodeDescKey(node.title)) ||
          ''
        const fallbackDesc = fromTpl || buildFallbackNodeDescription(node, fieldName)
        if (node.description !== fallbackDesc) {
          node.description = fallbackDesc
          updated = true
        }
      }
    }

    const existingRefsRaw = Array.isArray(node.references) ? node.references : []
    const normalizedRefs = []
    const seenRefKeys = new Set()

    const pushRef = (rObj, idxHint = 0) => {
      const norm = normalizeReferenceItem(rObj, idxHint)
      if (!norm) return
      const key = norm.url ? norm.url.toLowerCase() : norm.title.toLowerCase()
      if (seenRefKeys.has(key)) return
      seenRefKeys.add(key)
      normalizedRefs.push(norm)
    }

    existingRefsRaw.forEach((r, i) => pushRef(r, i))

    if (extractedRefs.length > 0) {
      extractedRefs.forEach((r, i) => pushRef(r, normalizedRefs.length + i))
      updated = true
    }

    if (normalizedRefs.length === 0 && !preserveEmptyDescription && node.manualReferences !== true) {
      const tplRefs =
        tplRefsById.get(node.id) ||
        tplRefsByTitle.get(normalizeNodeDescKey(node.title)) ||
        []
      if (tplRefs.length > 0) {
        tplRefs.forEach((r, i) =>
          pushRef(
            {
              ...r,
              completed: Boolean(node.completed) && isReferenceCountedForProgress(r)
            },
            i
          )
        )
        updated = true
      }
    }

    if (!Array.isArray(node.references) || node.references.length !== normalizedRefs.length) {
      node.references = normalizedRefs
      updated = true
    } else {
      node.references = normalizedRefs
    }
  }
  return updated
}

export function computeNodeProgress(node) {
  const qs = Array.isArray(node?.questions) ? node.questions : []
  const cs = Array.isArray(node?.coding) ? node.coding : []
  const refs = Array.isArray(node?.references) ? node.references : []
  const countableRefs = refs.filter((r) => isReferenceCountedForProgress(r))
  const totalItems = qs.length + cs.length + countableRefs.length

  if (totalItems === 0) {
    return {
      completed: node?.completed ? 1 : 0,
      total: 1,
      pct: node?.completed ? 100 : 0
    }
  }

  let done = 0
  for (const q of qs) {
    if (q.completed) done += 1
  }
  for (const c of cs) {
    if (c.completed) done += 1
  }
  for (const r of countableRefs) {
    if (r.completed) done += 1
  }

  const pct = Math.round((done / totalItems) * 100)
  return {
    completed: done,
    total: totalItems,
    pct
  }
}

export function computeRoadmapProgress(roadmap) {
  const nodes = Array.isArray(roadmap?.nodes) ? roadmap.nodes : []
  if (nodes.length === 0) {
    return { completed: 0, total: 0 }
  }

  let completed = 0
  let total = 0
  for (const node of nodes) {
    const p = computeNodeProgress(node)
    completed += p.completed
    total += p.total
  }

  return {
    completed,
    total: Math.max(total, 1)
  }
}

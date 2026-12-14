import { join, basename, relative, extname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { listPracticeItems } from './practiceService.js'
import {
  resolveSafeWorkspacePath,
  sanitizeSafeFolderName,
  isHiddenAppEntryName
} from './utils/pathGuard.js'
import { withFileLock, writeJsonAtomic } from './utils/atomicFile.js'

const ROADMAP_SCHEMA_VERSION = 4
const ROADMAP_NODE_W = 240
const ROADMAP_NODE_H_EST = 84
const ROADMAP_DUMMY_W = 48
const ROADMAP_H_GAP = 64
const ROADMAP_V_GAP = 148
const MICRO_H_GAP = 32
const MICRO_V_GAP = 124
const GROUP_PAD_X = 24
const GROUP_HEADER_H = 54
const GROUP_PAD_BOTTOM = 24
const GROUP_H_GAP = 72
const GROUP_V_GAP = 92
const ROADMAP_CENTER_X = 320
const ROADMAP_TOP_Y = 20

function makeId(prefix = 'rm') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`
}

function sanitizeFolder(rawName) {
  if (!String(rawName || '').trim()) return ''
  return sanitizeSafeFolderName(rawName, 'Umum')
}

function normalizeHexColor(raw = '') {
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

function normalizeNodeDescKey(raw = '') {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const KNOWN_REFERENCE_CATALOG = [
  {
    patterns: ['mit 18.01', '18.01'],
    title: 'MIT 18.01 Single Variable Calculus (OCW)',
    url: 'https://ocw.mit.edu/courses/18-01sc-single-variable-calculus-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 18.02', '18.02'],
    title: 'MIT 18.02 Multivariable Calculus (OCW)',
    url: 'https://ocw.mit.edu/courses/18-02sc-multivariable-calculus-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 18.06', '18.06'],
    title: 'MIT 18.06 Linear Algebra (Gilbert Strang)',
    url: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
    type: 'Course'
  },
  {
    patterns: ['mit 6.006', '6.006'],
    title: 'MIT 6.006 Introduction to Algorithms',
    url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
    type: 'Course'
  },
  {
    patterns: ['mit 6.042', '6.042'],
    title: 'MIT 6.042J Mathematics for Computer Science',
    url: 'https://ocw.mit.edu/courses/6-042j-mathematics-for-computer-science-fall-2010/',
    type: 'Course'
  },
  {
    patterns: ['essence of calculus', '3blue1brown calculus'],
    title: '3Blue1Brown: Essence of Calculus',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDMsr9K-rj53DwVRMYO3t5Yr',
    type: 'Video'
  },
  {
    patterns: ['essence of linear algebra', '3blue1brown linear algebra'],
    title: '3Blue1Brown: Essence of Linear Algebra',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDPD3MizzM2xVFitgF8hE_ab',
    type: 'Video'
  },
  {
    patterns: ['3blue1brown neural', 'neural networks 3blue1brown'],
    title: '3Blue1Brown: Neural Networks & Backpropagation',
    url: 'https://www.youtube.com/playlist?list=PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi',
    type: 'Video'
  },
  {
    patterns: ['stewart calculus', 'james stewart'],
    title: 'James Stewart — Calculus: Early Transcendentals',
    url: 'https://openlibrary.org/search?q=Stewart+Calculus',
    type: 'Book'
  },
  {
    patterns: ["paul's online math", 'pauls online math', 'lamar calculus'],
    title: "Paul's Online Math Notes",
    url: 'https://tutorial.math.lamar.edu/',
    type: 'Article'
  },
  {
    patterns: ['khan academy'],
    title: 'Khan Academy — Calculus & Mathematics',
    url: 'https://www.khanacademy.org/math',
    type: 'Course'
  },
  {
    patterns: ['cp-algorithms', 'cp algorithms'],
    title: 'CP-Algorithms — Algorithms & Data Structures',
    url: 'https://cp-algorithms.com/',
    type: 'Article'
  },
  {
    patterns: ['cppreference'],
    title: 'cppreference.com — C++ Standard Reference',
    url: 'https://en.cppreference.com/w/cpp',
    type: 'Docs'
  },
  {
    patterns: ['learncpp'],
    title: 'LearnCpp.com — Modern C++ Guide',
    url: 'https://www.learncpp.com/',
    type: 'Article'
  },
  {
    patterns: ['core guidelines', 'cppcoreguidelines'],
    title: 'C++ Core Guidelines (Stroustrup & Sutter)',
    url: 'https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines',
    type: 'Docs'
  },
  {
    patterns: ['python docs', 'docs.python.org'],
    title: 'Python 3 Official Documentation',
    url: 'https://docs.python.org/3/',
    type: 'Docs'
  },
  {
    patterns: ['real python'],
    title: 'Real Python — Tutorials & Deep Dives',
    url: 'https://realpython.com/',
    type: 'Article'
  },
  {
    patterns: ['cs61c', 'uc berkeley cs61c'],
    title: 'UC Berkeley CS61C — Computer Architecture',
    url: 'https://cs61c.org/',
    type: 'Course'
  },
  {
    patterns: ['patterson', 'hennessy'],
    title: 'Patterson & Hennessy — Computer Organization and Design',
    url: 'https://openlibrary.org/search?q=Computer+Organization+and+Design+Patterson+Hennessy',
    type: 'Book'
  },
  {
    patterns: ['clrs', 'introduction to algorithms'],
    title: 'CLRS — Introduction to Algorithms',
    url: 'https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/',
    type: 'Book'
  },
  {
    patterns: ['visualgo'],
    title: 'VisuAlgo — Visualisasi Struktur Data & Algoritma',
    url: 'https://visualgo.net/',
    type: 'Article'
  },
  {
    patterns: ['mdn web docs', 'developer.mozilla'],
    title: 'MDN Web Docs',
    url: 'https://developer.mozilla.org/',
    type: 'Docs'
  },
  {
    patterns: ['ostep', 'three easy pieces'],
    title: 'Operating Systems: Three Easy Pieces (OSTEP)',
    url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/',
    type: 'Book'
  },
  {
    patterns: ['postgresql docs', 'postgres docs'],
    title: 'PostgreSQL Official Documentation',
    url: 'https://www.postgresql.org/docs/current/',
    type: 'Docs'
  },
  {
    patterns: ['mit 6.824', '6.824'],
    title: 'MIT 6.824 Distributed Systems',
    url: 'https://pdos.csail.mit.edu/6.824/',
    type: 'Course'
  }
]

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

function normalizeReferenceItem(raw = {}, idx = 0) {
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
    if (!url) {
      const searchQuery = encodeURIComponent(title)
      const lowerTitle = title.toLowerCase()
      url = /youtube|video|essence of/.test(lowerTitle)
        ? `https://www.youtube.com/results?search_query=${searchQuery}`
        : `https://duckduckgo.com/?q=${searchQuery}`
    }
    if (!title) {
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

function buildReferenceFromMention(mention = '', nodeTitle = '', idx = 0) {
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

  const queryBase = nodeTitle && clean.split(/\s+/).length <= 2 ? `${clean} ${nodeTitle}` : clean
  const isVideo = /youtube|video|kuliah|lecture/i.test(clean)
  return normalizeReferenceItem(
    {
      title: clean,
      url: isVideo
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(queryBase)}`
        : `https://duckduckgo.com/?q=${encodeURIComponent(queryBase)}`,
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

function buildFallbackNodeDescription(node = {}, fieldName = '') {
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

function ensureNodeDescriptionsAndReferences(roadmap, fieldName = '', options = {}) {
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

/**
 * Katalog kurikulum roadmap berbasis DAG (nodes + edges) untuk Svelte Flow
 */
const FIELD_ROADMAP_TEMPLATES = {
  'Struktur Data dan Algoritma': {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    description:
      'Fondasi penyimpanan data efisien, analisis kompleksitas asimtotik, pohon pencarian seimbang, dan algoritma graf.',
    webSources: [
      {
        id: 'web_dsa_1',
        title: 'MIT 6.006 OpenCourseWare - Introduction to Algorithms',
        url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
        domain: 'ocw.mit.edu/courses/6-006'
      },
      {
        id: 'web_dsa_2',
        title: 'CP-Algorithms - Data Structures & Graph Algorithms',
        url: 'https://cp-algorithms.com/',
        domain: 'cp-algorithms.com'
      }
    ],
    nodes: [
      {
        id: 'dsa_arrays_hashing',
        title: 'Arrays & Hashing',
        group: 'Arrays & Sliding Window',
        description: 'Memahami penyimpanan elemen kontigu pada array dinamis, fungsi hash, dan resolusi kolisi untuk pencarian O(1).',
        position: { x: 250, y: 20 },
        completed: true,
        references: [{"id":"ref_dsa_ah_1","title":"CP-Algorithms: Hash Tables & Polynomial Hashing","url":"https://cp-algorithms.com/string/string-hashing.html","type":"Article","completed":true},{"id":"ref_dsa_ah_2","title":"MIT 6.006 Lecture 4: Hashing","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":true}],
        notes: [{ id: 'n_dsa_hash', title: 'Hash Table & Resolusi Kolisi' }],
        questions: [
          { id: 'q_dsa_ah1', title: 'Amortized Analysis Dynamic Array', difficulty: 'Mudah', completed: true },
          { id: 'q_dsa_ah2', title: 'Open Addressing vs Separate Chaining', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_dsa_ah1', title: 'Two Sum & Frequency Counter', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'dsa_two_pointers',
        title: 'Two Pointers',
        group: 'Arrays & Sliding Window',
        description: 'Teknik optimasi iterasi menggunakan dua indeks bergerak pada array atau string terurut untuk menekan kompleksitas waktu.',
        position: { x: 110, y: 155 },
        completed: true,
        references: [{"id":"ref_dsa_tp_1","title":"CP-Algorithms: Two Pointers Method","url":"https://cp-algorithms.com/","type":"Article","completed":true}],
        notes: [{ id: 'n_dsa_tp', title: 'Teknik Two Pointers & Invarian Array' }],
        questions: [
          { id: 'q_dsa_tp1', title: 'Kompleksitas Waktu O(n) pada Array Terurut', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_dsa_tp1', title: 'Valid Palindrome & 3Sum', difficulty: 'Sedang', completed: true }
        ]
      },
      {
        id: 'dsa_stack',
        title: 'Stack',
        group: 'Stack & Linked List',
        description: 'Struktur data LIFO untuk pelacakan state, evaluasi ekspresi aritmatika, serta pola monotonic stack pada masalah rentang.',
        position: { x: 375, y: 155 },
        completed: false,
        references: [{"id":"ref_dsa_st_1","title":"CP-Algorithms: Minimum Stack / Queue","url":"https://cp-algorithms.com/data_structures/stack_queue_modification.html","type":"Article","completed":false},{"id":"ref_dsa_st_2","title":"VisuAlgo: Linked List, Stack & Queue","url":"https://visualgo.net/en/list","type":"Article","optional":true,"completed":false}],
        notes: [{ id: 'n_dsa_stack', title: 'Monotonic Stack & Call Stack' }],
        questions: [
          { id: 'q_dsa_st1', title: 'Evaluasi Ekspresi Postfix (RPN)', difficulty: 'Mudah', completed: true },
          { id: 'q_dsa_st2', title: 'Pola Monotonic Stack untuk Next Greater Element', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_st1', title: 'Valid Parentheses', difficulty: 'Mudah', completed: true },
          { id: 'c_dsa_st2', title: 'Largest Rectangle in Histogram', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_binary_search',
        title: 'Binary Search',
        group: 'Arrays & Sliding Window',
        description: 'Algoritma pencarian logaritmik pada data terurut beserta teknik binary search pada ruang jawaban (answer space).',
        position: { x: -30, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_bs_1","title":"CP-Algorithms: Binary Search","url":"https://cp-algorithms.com/num_methods/binary_search.html","type":"Article","completed":false},{"id":"ref_dsa_bs_2","title":"MIT 6.006: Sorting & Binary Search","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false}],
        notes: [],
        questions: [
          { id: 'q_dsa_bs1', title: 'Invarian Loop & Pencegahan Integer Overflow Midpoint', difficulty: 'Sedang', completed: true },
          { id: 'q_dsa_bs2', title: 'Binary Search on Answer Space', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_bs1', title: 'Search in Rotated Sorted Array', difficulty: 'Sedang', completed: false },
          { id: 'c_dsa_bs2', title: 'Median of Two Sorted Arrays', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_sliding_window',
        title: 'Sliding Window',
        group: 'Arrays & Sliding Window',
        description: 'Pola pemrosesan subarray atau substring berkelanjutan ukuran tetap maupun dinamis dalam satu kali lintasan.',
        position: { x: 215, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_sw_1","title":"VisuAlgo: Array & Sliding Window Patterns","url":"https://visualgo.net/en","type":"Article","completed":false}],
        notes: [],
        questions: [
          { id: 'q_dsa_sw1', title: 'Fixed vs Variable Size Sliding Window', difficulty: 'Mudah', completed: false }
        ],
        coding: [
          { id: 'c_dsa_sw1', title: 'Longest Substring Without Repeating Characters', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'dsa_linked_list',
        title: 'Linked List',
        group: 'Stack & Linked List',
        description: 'Struktur data berbasis node dan pointer untuk manipulasi memori dinamis, deteksi siklus, dan implementasi LRU Cache.',
        position: { x: 460, y: 295 },
        completed: false,
        references: [{"id":"ref_dsa_ll_1","title":"Stanford CS106B: Linked Lists & Pointers","url":"https://web.stanford.edu/class/cs106b/","type":"Course","completed":false}],
        notes: [],
        questions: [
          { id: 'q_dsa_ll1', title: 'Floyd Tortoise & Hare Cycle Detection', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_ll1', title: 'Implementasi LRU Cache dengan Doubly Linked List', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'dsa_trees',
        title: 'Trees',
        group: 'Pohon & Graf',
        description: 'Representasi data hierarkis, traversal pohon biner (DFS/BFS), serta penyeimbangan tinggi pada AVL dan Red-Black Tree.',
        position: { x: 215, y: 435 },
        completed: false,
        references: [{"id":"ref_dsa_tr_1","title":"MIT 6.006: Binary Trees & AVL Trees","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false},{"id":"ref_dsa_tr_2","title":"VisuAlgo: Binary Search Tree & AVL","url":"https://visualgo.net/en/bst","type":"Article","optional":true,"completed":false}],
        notes: [{ id: 'n_dsa_tree', title: 'Pohon Seimbang (AVL & Red-Black)' }],
        questions: [
          { id: 'q_dsa_tr1', title: 'Invarian Rotasi AVL & Red-Black Tree', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_tr1', title: 'Binary Tree Level Order Traversal', difficulty: 'Mudah', completed: false }
        ]
      },
      {
        id: 'dsa_heap',
        title: 'Heap / Priority Queue',
        group: 'Pohon & Graf',
        description: 'Struktur priority queue berbasis binary heap untuk pengambilan elemen ekstrem dan penggabungan aliran data terurut.',
        position: { x: 80, y: 570 },
        completed: false,
        references: [{"id":"ref_dsa_hp_1","title":"VisuAlgo: Binary Heap & Priority Queue","url":"https://visualgo.net/en/heap","type":"Article","completed":false}],
        notes: [{ id: 'n_dsa_heap', title: 'Priority Queue & Binary Heap' }],
        questions: [
          { id: 'q_dsa_hp1', title: 'Kompleksitas Build-Heap O(n)', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_hp1', title: 'Merge K Sorted Streams dengan Min-Heap', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'dsa_graphs',
        title: 'Graphs',
        group: 'Pohon & Graf',
        description: 'Pemodelan relasi jaringan, penelusuran BFS/DFS, pengurutan topologis DAG, serta pencarian lintasan terpendek.',
        position: { x: 350, y: 570 },
        completed: false,
        references: [{"id":"ref_dsa_gr_1","title":"CP-Algorithms: BFS, DFS & Dijkstra","url":"https://cp-algorithms.com/graph/breadth-first-search.html","type":"Article","completed":false},{"id":"ref_dsa_gr_2","title":"MIT 6.006: Graph Traversal & Shortest Paths","url":"https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/","type":"Course","completed":false}],
        notes: [{ id: 'n_dsa_graph', title: 'Graf: BFS, DFS & Dijkstra' }],
        questions: [
          { id: 'q_dsa_gr1', title: 'Relaksasi Sisi & Bobot Non-Negatif pada Dijkstra', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_dsa_gr1', title: 'Topological Sort & Deteksi Siklus Berarah', difficulty: 'Sedang', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_ah_tp', source: 'dsa_arrays_hashing', target: 'dsa_two_pointers' },
      { id: 'e_ah_st', source: 'dsa_arrays_hashing', target: 'dsa_stack' },
      { id: 'e_tp_bs', source: 'dsa_two_pointers', target: 'dsa_binary_search' },
      { id: 'e_tp_sw', source: 'dsa_two_pointers', target: 'dsa_sliding_window' },
      { id: 'e_tp_ll', source: 'dsa_two_pointers', target: 'dsa_linked_list' },
      { id: 'e_bs_tr', source: 'dsa_binary_search', target: 'dsa_trees' },
      { id: 'e_ll_tr', source: 'dsa_linked_list', target: 'dsa_trees' },
      { id: 'e_tr_hp', source: 'dsa_trees', target: 'dsa_heap' },
      { id: 'e_tr_gr', source: 'dsa_trees', target: 'dsa_graphs' }
    ]
  },

  'Bahasa Pemrograman C++': {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    description:
      'Pemrograman sistem berkinerja tinggi, manajemen memori deterministik (RAII & Smart Pointers), serta metaprogramming modern.',
    webSources: [
      {
        id: 'web_cpp_1',
        title: 'Preprocessor - cppreference',
        url: 'https://en.cppreference.com/w/cpp/preprocessor',
        domain: 'cppreference.com/cpp/preprocessor'
      },
      {
        id: 'web_cpp_2',
        title: 'Smart Pointers (std::unique_ptr) - cppreference',
        url: 'https://en.cppreference.com/w/cpp/memory/unique_ptr',
        domain: 'cppreference.com/w/cpp/memory/unique_ptr'
      },
      {
        id: 'web_cpp_3',
        title: 'C++ Core Guidelines - Stroustrup & Sutter',
        url: 'https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines',
        domain: 'isocpp.github.io/CppCoreGuidelines'
      }
    ],
    nodes: [
      {
        id: 'cpp_intro',
        title: 'Introduction & Toolchain',
        group: 'Fondasi & Kontrol',
        description: 'Memahami tahapan preprocessing, kompilasi, linking, serta konfigurasi compiler GCC/Clang dan sistem build CMake.',
        position: { x: 250, y: 20 },
        completed: true,
        references: [{"id":"ref_cpp_in_1","title":"cppreference: Preprocessor Directives","url":"https://en.cppreference.com/w/cpp/preprocessor","type":"Docs","completed":true},{"id":"ref_cpp_in_2","title":"LearnCpp: Compiler, Linker & Build Basics","url":"https://www.learncpp.com/cpp-tutorial/introduction-to-the-compiler-linker-and-libraries/","type":"Article","completed":true}],
        notes: [{ id: 'n_cpp_intro', title: 'Konfigurasi GCC, Clang, dan CMake' }],
        questions: [
          { id: 'q_cpp_1', title: 'Tahapan Preprocessing, Kompilasi & Linking', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_cpp_1', title: 'Program Pertama & Compiler Flags (-Wall -O2)', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_types_ops',
        title: 'Types & Control Flow',
        group: 'Fondasi & Kontrol',
        description: 'Menguasai sistem tipe statis C++, aturan promosi tipe, integer overflow, kontrol alur, dan manipulasi bitwise.',
        position: { x: 110, y: 155 },
        completed: true,
        references: [{"id":"ref_cpp_to_1","title":"LearnCpp: Fundamental Data Types & Bit Manipulation","url":"https://www.learncpp.com/cpp-tutorial/bit-manipulation-with-bitwise-operators-and-bit-masks/","type":"Article","completed":true}],
        notes: [{ id: 'n_cpp_types', title: 'Static Typing, Operator & Bitwise' }],
        questions: [
          { id: 'q_cpp_to1', title: 'Integer Overflow & Promosi Tipe', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_cpp_to1', title: 'Bitmask Permission Flags', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_memory',
        title: 'Pointers & References',
        group: 'Memori & Kepemilikan',
        description: 'Memahami tata letak memori stack vs heap, penggunaan pointer dan reference, serta pencegahan dangling pointer.',
        position: { x: 375, y: 155 },
        completed: false,
        references: [{"id":"ref_cpp_mem_1","title":"LearnCpp: Pointers, References & Dynamic Memory","url":"https://www.learncpp.com/cpp-tutorial/introduction-to-pointers/","type":"Article","completed":false},{"id":"ref_cpp_mem_2","title":"C++ Core Guidelines: Resource Management","url":"https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines#S-resource","type":"Docs","completed":false}],
        notes: [{ id: 'n_cpp_ref', title: 'Stack vs Heap & Lvalue References' }],
        questions: [
          { id: 'q_cpp_m1', title: 'Pass-by-Reference vs Pointer', difficulty: 'Sedang', completed: true },
          { id: 'q_cpp_m2', title: 'Dangling Pointer & Memory Leak', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_m1', title: 'In-Place Swap dengan Reference', difficulty: 'Mudah', completed: true },
          { id: 'c_cpp_m2', title: 'Arena Allocator Sederhana', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'cpp_unique_ptr',
        title: 'std::unique_ptr',
        group: 'Memori & Kepemilikan',
        description: 'Menerapkan idiom RAII dan kepemilikan memori eksklusif otomatis dengan std::unique_ptr beserta custom deleter.',
        position: { x: -30, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_up_1","title":"cppreference: std::unique_ptr","url":"https://en.cppreference.com/w/cpp/memory/unique_ptr","type":"Docs","completed":false}],
        notes: [{ id: 'n_cpp_uptr', title: 'RAII & Smart Pointers' }],
        questions: [
          { id: 'q_cpp_u1', title: 'Kepemilikan Eksklusif pada std::unique_ptr', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_u1', title: 'Custom Deleter pada std::unique_ptr', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'cpp_move',
        title: 'Move Semantics',
        group: 'Memori & Kepemilikan',
        description: 'Mengoptimalkan transfer sumber daya tanpa penyalinan (zero-copy) melalui rvalue reference, std::move, dan Rule of Five.',
        position: { x: 215, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_mv_1","title":"cppreference: Move Constructors & std::move","url":"https://en.cppreference.com/w/cpp/utility/move","type":"Docs","completed":false},{"id":"ref_cpp_mv_2","title":"CppCon: Understanding Move Semantics","url":"https://www.youtube.com/results?search_query=CppCon+move+semantics+value+categories","type":"Video","optional":true,"completed":false}],
        notes: [{ id: 'n_cpp_move', title: 'Move Semantics & Rvalue Reference' }],
        questions: [
          { id: 'q_cpp_mv1', title: 'Rule of Five & std::move', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_cpp_mv1', title: 'Zero-Copy Dynamic Array', difficulty: 'Sulit', completed: false }
        ]
      },
      {
        id: 'cpp_stl',
        title: 'STL & Algorithms',
        group: 'STL & Metaprogramming',
        description: 'Memanfaatkan container standar (vector, deque, map), iterator, dan algoritma STL untuk pemrosesan data efisien.',
        position: { x: 460, y: 295 },
        completed: false,
        references: [{"id":"ref_cpp_stl_1","title":"Microsoft DevBlogs: Inside STL Vector","url":"https://devblogs.microsoft.com/oldnewthing/","type":"Blog","completed":false},{"id":"ref_cpp_stl_2","title":"cppreference: Containers & Algorithms Library","url":"https://en.cppreference.com/w/cpp/container","type":"Docs","completed":false}],
        notes: [],
        questions: [
          { id: 'q_cpp_stl1', title: 'Kompleksitas std::vector vs std::deque', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_cpp_stl1', title: 'Custom Iterator & Ranges Pipeline', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'cpp_templates',
        title: 'Templates & Constexpr',
        group: 'STL & Metaprogramming',
        description: 'Menulis kode generik type-safe dengan template, evaluasi waktu kompilasi (constexpr), dan constraint C++20 Concepts.',
        position: { x: 215, y: 435 },
        completed: false,
        references: [{"id":"ref_cpp_tp_1","title":"cppreference: Constraints & Concepts (C++20)","url":"https://en.cppreference.com/w/cpp/language/constraints","type":"Docs","completed":false}],
        notes: [{ id: 'n_cpp_tmp', title: 'Template Metaprogramming & Constexpr' }],
        questions: [
          { id: 'q_cpp_t1', title: 'Compile-Time Evaluation & Concepts C++20', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_cpp_t1', title: 'Generic Ring Buffer dengan Concepts', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_cpp_1', source: 'cpp_intro', target: 'cpp_types_ops' },
      { id: 'e_cpp_2', source: 'cpp_intro', target: 'cpp_memory' },
      { id: 'e_cpp_3', source: 'cpp_memory', target: 'cpp_unique_ptr' },
      { id: 'e_cpp_4', source: 'cpp_memory', target: 'cpp_move' },
      { id: 'e_cpp_5', source: 'cpp_types_ops', target: 'cpp_stl' },
      { id: 'e_cpp_6', source: 'cpp_unique_ptr', target: 'cpp_templates' },
      { id: 'e_cpp_7', source: 'cpp_move', target: 'cpp_templates' },
      { id: 'e_cpp_8', source: 'cpp_stl', target: 'cpp_templates' }
    ]
  },

  'Bahasa Pemrograman Python': {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    description:
      'Pengembangan perangkat lunak modern, model data objek Python, konkurensi asinkron (asyncio), serta optimasi runtime.',
    webSources: [
      {
        id: 'web_py_1',
        title: 'Data Model - Python 3 Documentation',
        url: 'https://docs.python.org/3/reference/datamodel.html',
        domain: 'docs.python.org/3/reference/datamodel'
      },
      {
        id: 'web_py_2',
        title: 'asyncio — Asynchronous I/O',
        url: 'https://docs.python.org/3/library/asyncio.html',
        domain: 'docs.python.org/3/library/asyncio'
      }
    ],
    nodes: [
      {
        id: 'py_core',
        title: 'Sintaks & Tipe Data',
        group: 'Inti & Model Data',
        description: 'Menguasai sintaks inti Python, perbedaan objek mutable vs immutable, serta manipulasi struktur data built-in.',
        position: { x: 230, y: 20 },
        completed: true,
        references: [{"id":"ref_py_co_1","title":"Python Docs: Built-in Types & Data Structures","url":"https://docs.python.org/3/library/stdtypes.html","type":"Docs","completed":true}],
        notes: [],
        questions: [
          { id: 'q_py_1', title: 'Mutability vs Immutability Objek Python', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_py_1', title: 'Transformasi Struktur Data List & Dict', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'py_datamodel',
        title: 'Object & Data Model',
        group: 'Inti & Model Data',
        description: 'Memahami protokol objek Python melalui dunder methods (__iter__, __enter__), descriptor, dan optimasi __slots__.',
        position: { x: 95, y: 155 },
        completed: false,
        references: [{"id":"ref_py_dm_1","title":"Python Docs: Data Model & Special Methods","url":"https://docs.python.org/3/reference/datamodel.html","type":"Docs","completed":false},{"id":"ref_py_dm_2","title":"Fluent Python (Luciano Ramalho)","url":"https://openlibrary.org/search?q=Fluent+Python+Luciano+Ramalho","type":"Book","optional":true,"paid":true,"completed":false}],
        notes: [{ id: 'n_py_dunder', title: 'Model Data Python & Dunder Methods' }],
        questions: [
          { id: 'q_py_dm1', title: 'Protokol __iter__, __getitem__, dan __enter__', difficulty: 'Sedang', completed: true },
          { id: 'q_py_dm2', title: 'Descriptor Protocol & __slots__', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_py_dm1', title: 'Custom Context Manager & Descriptor', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_decorators',
        title: 'Decorators & Closures',
        group: 'Inti & Model Data',
        description: 'Menerapkan higher-order functions, lexical closure, dan pola decorator untuk membungkus serta memodifikasi perilaku fungsi.',
        position: { x: 365, y: 155 },
        completed: false,
        references: [{"id":"ref_py_dc_1","title":"Real Python: Primer on Python Decorators","url":"https://realpython.com/primer-on-python-decorators/","type":"Article","completed":false}],
        notes: [],
        questions: [
          { id: 'q_py_dc1', title: 'Lexical Scoping & Higher-Order Functions', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_py_dc1', title: 'Decorator Retry & Rate Limiter', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_asyncio',
        title: 'Asyncio & Event Loop',
        group: 'Konkurensi & Runtime',
        description: 'Mengelola konkurensi I/O non-blocking berbasis event loop, coroutine async/await, dan penjadwalan task asinkron.',
        position: { x: 95, y: 295 },
        completed: false,
        references: [{"id":"ref_py_as_1","title":"Python Docs: asyncio — Asynchronous I/O","url":"https://docs.python.org/3/library/asyncio.html","type":"Docs","completed":false},{"id":"ref_py_as_2","title":"Real Python: Async IO in Python Walkthrough","url":"https://realpython.com/async-io-python/","type":"Article","completed":false}],
        notes: [{ id: 'n_py_async', title: 'Asyncio & Event Loop' }],
        questions: [
          { id: 'q_py_as1', title: 'Cooperative Multitasking vs Preemptive Threading', difficulty: 'Sedang', completed: false }
        ],
        coding: [
          { id: 'c_py_as1', title: 'Concurrent Task Queue dengan asyncio.gather', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'py_gil',
        title: 'CPython, Memory & GIL',
        group: 'Konkurensi & Runtime',
        description: 'Memahami manajemen memori CPython (reference counting & GC), dampak Global Interpreter Lock, dan multiprocessing.',
        position: { x: 365, y: 295 },
        completed: false,
        references: [{"id":"ref_py_gl_1","title":"Real Python: What is the Python GIL?","url":"https://realpython.com/python-gil/","type":"Article","completed":false}],
        notes: [{ id: 'n_py_gil', title: 'Manajemen Memori, GIL & C Extensions' }],
        questions: [
          { id: 'q_py_gil1', title: 'Reference Counting & Cyclic Garbage Collector', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_py_gil1', title: 'Optimasi CPU-Bound dengan Multiprocessing', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_py_1', source: 'py_core', target: 'py_datamodel' },
      { id: 'e_py_2', source: 'py_core', target: 'py_decorators' },
      { id: 'e_py_3', source: 'py_datamodel', target: 'py_asyncio' },
      { id: 'e_py_4', source: 'py_decorators', target: 'py_asyncio' },
      { id: 'e_py_5', source: 'py_datamodel', target: 'py_gil' }
    ]
  },

  'Organisasi dan Arsitektur Komputer': {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    description:
      'Perancangan prosesor dari tingkat gerbang logika, set instruksi (ISA), mikroarsitektur datapath, hingga pipelining dan hierarki memori.',
    webSources: [
      {
        id: 'web_oak_1',
        title: 'UC Berkeley CS61C - Great Ideas in Computer Architecture',
        url: 'https://cs61c.org/',
        domain: 'cs61c.org'
      },
      {
        id: 'web_oak_2',
        title: 'MIPS Green Sheet & Instruction Reference',
        url: 'https://inst.eecs.berkeley.edu/~cs61c/resources/MIPS_Green_Sheet.pdf',
        domain: 'inst.eecs.berkeley.edu/~cs61c'
      }
    ],
    nodes: [
      {
        id: 'oak_alu',
        title: 'ALU & Logika Digital',
        group: 'Logika & Set Instruksi',
        description: 'Memahami gerbang logika, rangkaian kombinasional dan sekuensial, serta perancangan Arithmetic Logic Unit (ALU).',
        position: { x: 230, y: 20 },
        completed: true,
        references: [{"id":"ref_oak_al_1","title":"UC Berkeley CS61C: Number Representation & Combinational Logic","url":"https://cs61c.org/","type":"Course","completed":true}],
        notes: [{ id: 'n_oak_alu', title: 'ALU & Logika Digital' }],
        questions: [
          { id: 'q_oak_1', title: 'Rangkaian Kombinasional vs Sekuensial', difficulty: 'Mudah', completed: true }
        ],
        coding: [
          { id: 'c_oak_1', title: 'Simulasi Ripple-Carry Adder 32-bit', difficulty: 'Mudah', completed: true }
        ]
      },
      {
        id: 'oak_isa',
        title: 'ISA & Assembly',
        group: 'Logika & Set Instruksi',
        description: 'Mempelajari antarmuka perangkat keras-perangkat lunak melalui Instruction Set Architecture, register, dan calling convention.',
        position: { x: 95, y: 155 },
        completed: true,
        references: [{"id":"ref_oak_is_1","title":"Patterson & Hennessy: Instructions — Language of the Computer","url":"https://openlibrary.org/search?q=Computer+Organization+and+Design+Patterson+Hennessy","type":"Book","completed":true}],
        notes: [{ id: 'n_oak_asm', title: 'ISA & Assembly' }],
        questions: [
          { id: 'q_oak_2', title: 'Calling Convention & Stack Frame', difficulty: 'Sedang', completed: true }
        ],
        coding: []
      },
      {
        id: 'oak_mips',
        title: 'MIPS Architecture',
        group: 'Logika & Set Instruksi',
        description: 'Menguasai format pengkodean instruksi biner R-Type, I-Type, dan J-Type serta mode pengalamatan arsitektur MIPS.',
        position: { x: 365, y: 155 },
        completed: false,
        references: [{"id":"ref_oak_mp_1","title":"UC Berkeley CS61C: MIPS Green Sheet Reference","url":"https://inst.eecs.berkeley.edu/~cs61c/resources/MIPS_Green_Sheet.pdf","type":"Docs","completed":false}],
        notes: [{ id: 'n_oak_mips', title: 'MIPS' }],
        questions: [
          { id: 'q_oak_3', title: 'Decoding Format Instruksi R/I/J-Type', difficulty: 'Sedang', completed: true }
        ],
        coding: [
          { id: 'c_oak_3', title: 'Disassembler Instruksi Biner MIPS', difficulty: 'Sedang', completed: false }
        ]
      },
      {
        id: 'oak_datapath',
        title: 'Mikroarsitektur & Datapath',
        group: 'Mikroarsitektur & Pipeline',
        description: 'Merancang jalur aliran data prosesor (datapath) beserta sinyal kontrol untuk eksekusi single-cycle dan multi-cycle.',
        position: { x: 95, y: 295 },
        completed: false,
        references: [{"id":"ref_oak_dp_1","title":"UC Berkeley CS61C: Single-Cycle CPU & Datapath","url":"https://cs61c.org/","type":"Course","completed":false}],
        notes: [{ id: 'n_oak_dp', title: 'Mikroarsitektur & Datapath' }],
        questions: [
          { id: 'q_oak_4', title: 'Sinyal Control Unit Single-Cycle vs Multi-Cycle', difficulty: 'Sedang', completed: false }
        ],
        coding: []
      },
      {
        id: 'oak_pipeline',
        title: 'Pipelining 5-Tahap',
        group: 'Mikroarsitektur & Pipeline',
        description: 'Meningkatkan throughput instruksi melalui pipelining 5-tahap, data forwarding, dan penanganan pipeline hazard.',
        position: { x: 365, y: 295 },
        completed: false,
        references: [{"id":"ref_oak_pp_1","title":"UC Berkeley CS61C: Pipelining & Hazard Detection","url":"https://cs61c.org/","type":"Course","completed":false}],
        notes: [{ id: 'n_oak_pipe', title: 'Pipelining 5-Tahap' }],
        questions: [
          { id: 'q_oak_5', title: 'Data Forwarding & Load-Use Hazard Stall', difficulty: 'Sulit', completed: false }
        ],
        coding: [
          { id: 'c_oak_5', title: 'Simulator Deteksi Hazard Pipeline 5-Tahap', difficulty: 'Sulit', completed: false }
        ]
      }
    ],
    edges: [
      { id: 'e_oak_1', source: 'oak_alu', target: 'oak_isa' },
      { id: 'e_oak_2', source: 'oak_alu', target: 'oak_mips' },
      { id: 'e_oak_3', source: 'oak_isa', target: 'oak_datapath' },
      { id: 'e_oak_4', source: 'oak_mips', target: 'oak_datapath' },
      { id: 'e_oak_5', source: 'oak_mips', target: 'oak_pipeline' }
    ]
  }
}

function getRoadmapsFilePath(workspacePath) {
  return join(workspacePath, '.silicon', 'roadmaps.json')
}

async function readSavedRoadmaps(workspacePath) {
  const filePath = getRoadmapsFilePath(workspacePath)
  if (!existsSync(filePath)) return {}
  try {
    const raw = await fs.readFile(filePath, 'utf-8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

async function writeSavedRoadmapsUnlocked(workspacePath, roadmapsMap) {
  await writeJsonAtomic(getRoadmapsFilePath(workspacePath), roadmapsMap)
}

async function writeSavedRoadmaps(workspacePath, roadmapsMap) {
  const filePath = getRoadmapsFilePath(workspacePath)
  await withFileLock(filePath, async () => {
    await writeJsonAtomic(filePath, roadmapsMap)
  })
}

/**
 * Membuat rantai sisi berarah linear berurutan (0 -> 1 -> 2 -> ...)
 */
function buildLinearEdges(nodes = []) {
  const edges = []
  for (let i = 0; i < nodes.length - 1; i++) {
    const src = nodes[i]?.id
    const dst = nodes[i + 1]?.id
    if (src && dst && src !== dst) {
      edges.push({
        id: `e_${src}_${dst}`,
        source: src,
        target: dst
      })
    }
  }
  return edges
}

/**
 * Mendeteksi apakah daftar edge lama persis merupakan pola grid sintetis [1, 2, 3, 2, 3]
 */
function isLegacySyntheticGridEdges(nodes = [], edges = []) {
  if (!Array.isArray(nodes) || nodes.length < 3 || !Array.isArray(edges) || edges.length === 0) {
    return false
  }
  const layerPattern = [1, 2, 3, 2, 3]
  const layers = []
  let idx = 0
  let pIdx = 0
  while (idx < nodes.length) {
    const cap = layerPattern[pIdx % layerPattern.length]
    layers.push(nodes.slice(idx, idx + cap))
    idx += cap
    pIdx += 1
  }

  const syntheticPairs = new Set()
  for (let r = 0; r < layers.length - 1; r++) {
    const parents = layers[r]
    const children = layers[r + 1]
    children.forEach((child, cIdx) => {
      const parentIdx = Math.min(
        parents.length - 1,
        Math.floor((cIdx / Math.max(children.length, 1)) * parents.length)
      )
      const parent = parents[parentIdx]
      if (parent && child) {
        syntheticPairs.add(`${parent.id}->${child.id}`)
      }
    })
  }

  if (edges.length !== syntheticPairs.size) return false
  return edges.every((e) => syntheticPairs.has(`${e.source}->${e.target}`))
}

/**
 * Membersihkan sisi graf menjadi DAG valid tanpa siklus dan tanpa sisi transitif berlebih
 */
function sanitizeAndReduceDagEdges(nodes = [], rawEdges = []) {
  const indexById = new Map(nodes.map((n, i) => [n.id, i]))
  const rawPairSet = new Set()
  const filtered = []

  for (const e of rawEdges || []) {
    if (!e?.source || !e?.target || e.source === e.target) continue
    if (!indexById.has(e.source) || !indexById.has(e.target)) continue
    const key = `${e.source}->${e.target}`
    if (rawPairSet.has(key)) continue
    rawPairSet.add(key)
    filtered.push({
      id: e.id || `e_${e.source}_${e.target}`,
      source: e.source,
      target: e.target
    })
  }

  // Jika ada pasangan dua arah (u->v dan v->u), pertahankan arah yang sesuai urutan kurikulum
  const directed = []
  for (const e of filtered) {
    const reverseKey = `${e.target}->${e.source}`
    if (rawPairSet.has(reverseKey)) {
      if ((indexById.get(e.source) ?? 0) < (indexById.get(e.target) ?? 0)) {
        directed.push(e)
      }
    } else {
      directed.push(e)
    }
  }

  // Putus siklus dengan DFS (pertahankan urutan indeks kurikulum sebagai prioritas)
  const adjRaw = new Map(nodes.map((n) => [n.id, []]))
  for (const e of directed) {
    adjRaw.get(e.source).push(e)
  }
  for (const list of adjRaw.values()) {
    list.sort((a, b) => (indexById.get(a.target) ?? 0) - (indexById.get(b.target) ?? 0))
  }

  const visitState = new Map() // 0/undefined = unvisited, 1 = visiting, 2 = done
  const acyclicEdges = []

  function dfs(u) {
    visitState.set(u, 1)
    for (const edge of adjRaw.get(u) || []) {
      const v = edge.target
      const st = visitState.get(v) || 0
      if (st === 1) {
        // Back-edge yang membentuk siklus -> buang
        continue
      }
      acyclicEdges.push(edge)
      if (st === 0) {
        dfs(v)
      }
    }
    visitState.set(u, 2)
  }

  for (const n of nodes) {
    if ((visitState.get(n.id) || 0) === 0) {
      dfs(n.id)
    }
  }

  // Reduksi transitif: hapus sisi langsung u->w jika sudah ada jalur u -> v ->* w
  const adj = new Map(nodes.map((n) => [n.id, []]))
  for (const e of acyclicEdges) {
    adj.get(e.source).push(e.target)
  }

  const reachableIndirect = new Map()
  for (const n of nodes) {
    const indirectSet = new Set()
    const directNeighbors = adj.get(n.id) || []
    const queue = []
    for (const v of directNeighbors) {
      for (const w of adj.get(v) || []) {
        if (!indirectSet.has(w)) {
          indirectSet.add(w)
          queue.push(w)
        }
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()
      for (const nxt of adj.get(cur) || []) {
        if (!indirectSet.has(nxt)) {
          indirectSet.add(nxt)
          queue.push(nxt)
        }
      }
    }
    reachableIndirect.set(n.id, indirectSet)
  }

  return acyclicEdges.filter((e) => !reachableIndirect.get(e.source)?.has(e.target))
}

/**
 * Menghitung lapisan topologis dan urutan Sugiyama Barycenter untuk graf DAG umum
 */
function computeSugiyamaLayersAndOrder(items = [], edges = [], indexById = new Map()) {
  if (items.length === 0) {
    return { layerMap: new Map(), maxLayer: 0, layerItems: [[]], posInLayer: new Map() }
  }

  const parentsMap = new Map(items.map((n) => [n.id, []]))
  const childrenMap = new Map(items.map((n) => [n.id, []]))
  const inDegree = new Map(items.map((n) => [n.id, 0]))

  for (const e of edges) {
    if (!parentsMap.has(e.target) || !childrenMap.has(e.source)) continue
    parentsMap.get(e.target).push(e.source)
    childrenMap.get(e.source).push(e.target)
    inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1)
  }

  const ready = items
    .filter((n) => (inDegree.get(n.id) || 0) === 0)
    .map((n) => n.id)
    .sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))

  const topoOrder = []
  const visited = new Set()
  while (ready.length > 0) {
    const u = ready.shift()
    if (visited.has(u)) continue
    visited.add(u)
    topoOrder.push(u)
    for (const v of childrenMap.get(u) || []) {
      const nextDeg = (inDegree.get(v) || 0) - 1
      inDegree.set(v, nextDeg)
      if (nextDeg === 0) {
        ready.push(v)
        ready.sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))
      }
    }
  }
  for (const n of items) {
    if (!visited.has(n.id)) topoOrder.push(n.id)
  }

  const layerMap = new Map()
  for (const id of topoOrder) {
    const ps = parentsMap.get(id) || []
    if (ps.length === 0) {
      layerMap.set(id, 0)
    } else {
      let maxParentLayer = 0
      for (const p of ps) {
        maxParentLayer = Math.max(maxParentLayer, layerMap.get(p) ?? 0)
      }
      layerMap.set(id, maxParentLayer + 1)
    }
  }

  for (const id of topoOrder) {
    const ps = parentsMap.get(id) || []
    const cs = childrenMap.get(id) || []
    if (ps.length === 0 && cs.length > 0) {
      let minChildLayer = Infinity
      for (const c of cs) {
        minChildLayer = Math.min(minChildLayer, layerMap.get(c) ?? 0)
      }
      if (Number.isFinite(minChildLayer) && minChildLayer > 1) {
        layerMap.set(id, minChildLayer - 1)
      }
    }
  }

  let minLayer = Infinity
  for (const l of layerMap.values()) {
    if (l < minLayer) minLayer = l
  }
  if (!Number.isFinite(minLayer)) minLayer = 0
  let maxLayer = 0
  for (const [id, l] of layerMap.entries()) {
    const shifted = l - minLayer
    layerMap.set(id, shifted)
    if (shifted > maxLayer) maxLayer = shifted
  }

  const layerItems = Array.from({ length: maxLayer + 1 }, () => [])
  const vParents = new Map()
  const vChildren = new Map()

  for (const n of items) {
    const l = layerMap.get(n.id) ?? 0
    layerItems[l].push({ id: n.id, isDummy: false, orderHint: indexById.get(n.id) ?? 0 })
    vParents.set(n.id, [])
    vChildren.set(n.id, [])
  }

  for (const e of edges) {
    const lSrc = layerMap.get(e.source)
    const lDst = layerMap.get(e.target)
    if (lSrc === undefined || lDst === undefined) continue
    if (lDst - lSrc <= 1) {
      vChildren.get(e.source).push(e.target)
      vParents.get(e.target).push(e.source)
    } else {
      let prevId = e.source
      const hint = ((indexById.get(e.source) ?? 0) + (indexById.get(e.target) ?? 0)) / 2
      for (let l = lSrc + 1; l < lDst; l++) {
        const dummyId = `__dummy_${e.source}_${e.target}_${l}`
        layerItems[l].push({ id: dummyId, isDummy: true, orderHint: hint })
        vParents.set(dummyId, [prevId])
        vChildren.set(dummyId, [])
        vChildren.get(prevId).push(dummyId)
        prevId = dummyId
      }
      vChildren.get(prevId).push(e.target)
      vParents.get(e.target).push(prevId)
    }
  }

  for (const list of layerItems) {
    list.sort((a, b) => a.orderHint - b.orderHint)
  }

  const posInLayer = new Map()
  const refreshLayerIndices = (l) => {
    layerItems[l].forEach((item, idx) => posInLayer.set(item.id, idx))
  }
  for (let l = 0; l <= maxLayer; l++) refreshLayerIndices(l)

  for (let pass = 0; pass < 4; pass++) {
    for (let l = 1; l <= maxLayer; l++) {
      const decorated = layerItems[l].map((item, curIdx) => {
        const ps = vParents.get(item.id) || []
        const score =
          ps.length > 0
            ? ps.reduce((acc, p) => acc + (posInLayer.get(p) ?? curIdx), 0) / ps.length
            : curIdx
        return { item, score, curIdx }
      })
      decorated.sort((a, b) => a.score - b.score || a.curIdx - b.curIdx)
      layerItems[l] = decorated.map((d) => d.item)
      refreshLayerIndices(l)
    }

    for (let l = maxLayer - 1; l >= 0; l--) {
      const decorated = layerItems[l].map((item, curIdx) => {
        const cs = vChildren.get(item.id) || []
        const hasChildren = cs.length > 0
        const score = hasChildren
          ? cs.reduce((acc, c) => acc + (posInLayer.get(c) ?? curIdx), 0) / cs.length
          : Number.POSITIVE_INFINITY
        return { item, score, hasChildren, curIdx }
      })
      decorated.sort((a, b) => {
        if (a.hasChildren !== b.hasChildren) return a.hasChildren ? -1 : 1
        return a.score - b.score || a.curIdx - b.curIdx
      })
      layerItems[l] = decorated.map((d) => d.item)
      refreshLayerIndices(l)
    }
  }

  return { layerMap, maxLayer, layerItems, posInLayer }
}

/**
 * Membersihkan judul subtopik agar dapat dijadikan label kelompok ringkas saat migrasi otomatis
 */
function buildCleanGroupTitleFromLead(rawTitle = '', fallback = 'Kelompok Materi') {
  const stripped = String(rawTitle || '')
    .trim()
    .replace(/^\d+[.)\s-]+/, '')
    .trim()
  if (!stripped) return fallback
  if (stripped.length <= 30) return stripped
  const words = stripped.split(/\s+/)
  let acc = ''
  for (const w of words) {
    const next = acc ? `${acc} ${w}` : w
    if (next.length > 28) break
    acc = next
  }
  return acc || stripped.slice(0, 28).trim()
}

/**
 * Mengelompokkan node secara cerdas berbasis struktur cabang DAG apabila belum memiliki label kelompok eksplisit
 */
function assignAutoGroups(nodes = [], edges = []) {
  if (nodes.length === 0) return new Map()
  if (nodes.length < 4) {
    const title = buildCleanGroupTitleFromLead(nodes[0]?.level || nodes[0]?.title, 'Fondasi Materi')
    return new Map(nodes.map((n) => [n.id, title]))
  }

  const indexById = new Map(nodes.map((n, i) => [n.id, i]))
  const { layerMap, posInLayer } = computeSugiyamaLayersAndOrder(nodes, edges, indexById)

  const childrenMap = new Map(nodes.map((n) => [n.id, []]))
  const parentsMap = new Map(nodes.map((n) => [n.id, []]))
  for (const e of edges) {
    if (childrenMap.has(e.source) && parentsMap.has(e.target)) {
      childrenMap.get(e.source).push(e.target)
      parentsMap.get(e.target).push(e.source)
    }
  }

  const distinctLevels = new Set(nodes.map((n) => String(n.level || '').trim()).filter(Boolean))
  const useLevelStages = distinctLevels.size >= 2

  const stageKeyOf = (node) => {
    if (useLevelStages) {
      return String(node.level || 'Inti').trim()
    }
    const layer = layerMap.get(node.id) ?? 0
    return `band_${Math.floor(layer / 4)}`
  }

  const sortedIds = [...nodes]
    .sort((a, b) => {
      const la = layerMap.get(a.id) ?? 0
      const lb = layerMap.get(b.id) ?? 0
      if (la !== lb) return la - lb
      const pa = posInLayer.get(a.id) ?? 0
      const pb = posInLayer.get(b.id) ?? 0
      if (pa !== pb) return pa - pb
      return (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0)
    })
    .map((n) => n.id)

  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const targetMaxSize = nodes.length >= 30 ? 5 : 4
  const clusters = []
  const nodeClusterIdx = new Map()

  for (const seedId of sortedIds) {
    if (nodeClusterIdx.has(seedId)) continue
    const seedStage = stageKeyOf(nodeById.get(seedId))
    const seedCol = posInLayer.get(seedId) ?? 0
    const cluster = [seedId]
    const clusterIdx = clusters.length
    nodeClusterIdx.set(seedId, clusterIdx)

    let cursor = seedId
    while (cluster.length < targetMaxSize) {
      const outSameStage = (childrenMap.get(cursor) || []).filter(
        (cid) => !nodeClusterIdx.has(cid) && stageKeyOf(nodeById.get(cid)) === seedStage
      )
      if (outSameStage.length === 0) break

      if (cluster.length === 1 && outSameStage.length >= 3 && (parentsMap.get(seedId) || []).length === 0) {
        break
      }

      outSameStage.sort((a, b) => {
        const da = Math.abs((posInLayer.get(a) ?? 0) - seedCol)
        const db = Math.abs((posInLayer.get(b) ?? 0) - seedCol)
        if (da !== db) return da - db
        return (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0)
      })

      const picked = outSameStage[0]
      cluster.push(picked)
      nodeClusterIdx.set(picked, clusterIdx)
      cursor = picked
    }

    clusters.push(cluster)
  }

  for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
    const cluster = clusters[cIdx]
    if (cluster.length !== 1) continue
    const lonelyId = cluster[0]
    const outDeg = (childrenMap.get(lonelyId) || []).length
    const inDeg = (parentsMap.get(lonelyId) || []).length
    if (outDeg >= 2 || inDeg >= 2) continue

    const lonelyStage = stageKeyOf(nodeById.get(lonelyId))
    const neighbors = [...(parentsMap.get(lonelyId) || []), ...(childrenMap.get(lonelyId) || [])]
    let bestTargetCluster = -1
    let bestScore = Infinity

    for (const nbId of neighbors) {
      const nbClusterIdx = nodeClusterIdx.get(nbId)
      if (nbClusterIdx === undefined || nbClusterIdx === cIdx) continue
      const nbCluster = clusters[nbClusterIdx]
      if (!nbCluster || nbCluster.length === 0 || nbCluster.length >= 6) continue
      if (stageKeyOf(nodeById.get(nbId)) !== lonelyStage) continue
      const score = nbCluster.length + Math.abs((posInLayer.get(nbId) ?? 0) - (posInLayer.get(lonelyId) ?? 0)) * 0.25
      if (score < bestScore) {
        bestScore = score
        bestTargetCluster = nbClusterIdx
      }
    }

    if (bestTargetCluster >= 0) {
      clusters[bestTargetCluster].push(lonelyId)
      nodeClusterIdx.set(lonelyId, bestTargetCluster)
      clusters[cIdx] = []
    }
  }

  const usedTitles = new Map()
  const groupTitleByNodeId = new Map()

  for (const cluster of clusters) {
    if (cluster.length === 0) continue
    cluster.sort((a, b) => (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0))
    const leadNode = nodeById.get(cluster[0])
    const baseTitle = buildCleanGroupTitleFromLead(leadNode?.title, leadNode?.level || 'Kelompok Materi')
    const count = (usedTitles.get(baseTitle.toLowerCase()) || 0) + 1
    usedTitles.set(baseTitle.toLowerCase(), count)
    const uniqueTitle = count === 1 ? baseTitle : `${baseTitle} (${count})`

    for (const id of cluster) {
      groupTitleByNodeId.set(id, uniqueTitle)
    }
  }

  return groupTitleByNodeId
}

/**
 * Menyusun tata letak internal node di dalam satu kotak kelompok (mendukung DAG bercabang maupun linier)
 */
function layoutSingleGroupContent(groupNodes = [], intraEdges = [], globalIndexById = new Map()) {
  if (groupNodes.length === 0) {
    return {
      width: ROADMAP_NODE_W + GROUP_PAD_X * 2,
      height: GROUP_HEADER_H + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM,
      relPositions: new Map()
    }
  }

  const sortedNodes = [...groupNodes].sort(
    (a, b) => (globalIndexById.get(a.id) ?? 0) - (globalIndexById.get(b.id) ?? 0)
  )

  if (sortedNodes.length === 1) {
    return {
      width: ROADMAP_NODE_W + GROUP_PAD_X * 2,
      height: GROUP_HEADER_H + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM,
      relPositions: new Map([[sortedNodes[0].id, { x: GROUP_PAD_X, y: GROUP_HEADER_H }]])
    }
  }

  if (intraEdges.length === 0) {
    const cols = sortedNodes.length > 5 ? 2 : 1
    const rowGap = ROADMAP_NODE_H_EST + 24
    const relPositions = new Map()
    let maxRow = 0
    sortedNodes.forEach((n, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      if (row > maxRow) maxRow = row
      relPositions.set(n.id, {
        x: Math.round(GROUP_PAD_X + col * (ROADMAP_NODE_W + MICRO_H_GAP)),
        y: Math.round(GROUP_HEADER_H + row * rowGap)
      })
    })
    return {
      width: Math.round(GROUP_PAD_X * 2 + cols * ROADMAP_NODE_W + (cols - 1) * MICRO_H_GAP),
      height: Math.round(GROUP_HEADER_H + maxRow * rowGap + ROADMAP_NODE_H_EST + GROUP_PAD_BOTTOM),
      relPositions
    }
  }

  const undirAdj = new Map(sortedNodes.map((n) => [n.id, []]))
  for (const e of intraEdges) {
    if (undirAdj.has(e.source) && undirAdj.has(e.target)) {
      undirAdj.get(e.source).push(e.target)
      undirAdj.get(e.target).push(e.source)
    }
  }

  const visited = new Set()
  const components = []

  for (const n of sortedNodes) {
    if (visited.has(n.id)) continue
    const compIds = []
    const queue = [n.id]
    visited.add(n.id)
    while (queue.length > 0) {
      const cur = queue.shift()
      compIds.push(cur)
      for (const nb of undirAdj.get(cur) || []) {
        if (!visited.has(nb)) {
          visited.add(nb)
          queue.push(nb)
        }
      }
    }
    const compSet = new Set(compIds)
    const compNodes = sortedNodes.filter((item) => compSet.has(item.id))
    const compEdges = intraEdges.filter((e) => compSet.has(e.source) && compSet.has(e.target))
    components.push({ compNodes, compEdges })
  }

  const laidOutComponents = components.map(({ compNodes, compEdges }) => {
    const localIdx = new Map(compNodes.map((n, i) => [n.id, globalIndexById.get(n.id) ?? i]))
    const { maxLayer, layerItems } = computeSugiyamaLayersAndOrder(compNodes, compEdges, localIdx)

    const rawPos = new Map()
    let minX = Infinity
    let maxX = -Infinity
    let maxY = 0

    for (let l = 0; l <= maxLayer; l++) {
      const items = layerItems[l] || []
      if (items.length === 0) continue
      const widths = items.map((it) => (it.isDummy ? ROADMAP_DUMMY_W : ROADMAP_NODE_W))
      const totalW =
        widths.reduce((acc, w) => acc + w, 0) + Math.max(0, items.length - 1) * MICRO_H_GAP
      let cx = -totalW / 2
      const cy = l * MICRO_V_GAP

      items.forEach((it, idx) => {
        if (!it.isDummy) {
          rawPos.set(it.id, { x: cx, y: cy })
          if (cx < minX) minX = cx
          if (cx + ROADMAP_NODE_W > maxX) maxX = cx + ROADMAP_NODE_W
          if (cy + ROADMAP_NODE_H_EST > maxY) maxY = cy + ROADMAP_NODE_H_EST
        }
        cx += widths[idx] + MICRO_H_GAP
      })
    }

    if (!Number.isFinite(minX)) minX = 0
    if (!Number.isFinite(maxX) || maxX <= minX) maxX = minX + ROADMAP_NODE_W
    if (maxY <= 0) maxY = ROADMAP_NODE_H_EST

    const normalized = new Map()
    for (const [id, p] of rawPos.entries()) {
      normalized.set(id, { x: Math.round(p.x - minX), y: Math.round(p.y) })
    }

    return {
      width: Math.round(maxX - minX),
      height: Math.round(maxY),
      positions: normalized
    }
  })

  const relPositions = new Map()
  const maxContentRowWidth = 600
  let cursorX = GROUP_PAD_X
  let cursorY = GROUP_HEADER_H
  let rowMaxH = 0
  let maxUsedRight = GROUP_PAD_X + ROADMAP_NODE_W
  let maxUsedBottom = GROUP_HEADER_H + ROADMAP_NODE_H_EST

  laidOutComponents.forEach((comp, idx) => {
    if (idx > 0 && cursorX + comp.width > GROUP_PAD_X + maxContentRowWidth) {
      cursorX = GROUP_PAD_X
      cursorY += rowMaxH + 36
      rowMaxH = 0
    }

    for (const [id, p] of comp.positions.entries()) {
      relPositions.set(id, { x: Math.round(cursorX + p.x), y: Math.round(cursorY + p.y) })
    }

    maxUsedRight = Math.max(maxUsedRight, cursorX + comp.width)
    maxUsedBottom = Math.max(maxUsedBottom, cursorY + comp.height)
    rowMaxH = Math.max(rowMaxH, comp.height)
    cursorX += comp.width + MICRO_H_GAP
  })

  return {
    width: Math.round(maxUsedRight + GROUP_PAD_X),
    height: Math.round(maxUsedBottom + GROUP_PAD_BOTTOM),
    relPositions
  }
}

/**
 * Menyusun tata letak roadmap berarah dengan pengelompokan antar node (DAG kelompok & DAG internal node)
 */
export function layoutRoadmapGraph(
  rawNodes = [],
  rawEdges = [],
  { fallbackToLinear = true, existingGroups = [] } = {}
) {
  const nodes = Array.isArray(rawNodes) ? rawNodes.map((n) => ({ ...n })) : []
  if (nodes.length === 0) return { groups: [], nodes: [], edges: [] }

  let edges = sanitizeAndReduceDagEdges(nodes, rawEdges)
  if (edges.length === 0 && nodes.length > 1 && fallbackToLinear) {
    edges = buildLinearEdges(nodes)
  }

  const globalIndexById = new Map(nodes.map((n, i) => [n.id, i]))
  const existingGroupTitleById = new Map(
    (Array.isArray(existingGroups) ? existingGroups : [])
      .filter((g) => g && g.id && g.title)
      .map((g) => [g.id, String(g.title).trim()])
  )

  const explicitGroupById = new Map()
  const distinctExplicitGroups = new Set()
  for (const n of nodes) {
    const rawGroup = String(n.group || existingGroupTitleById.get(n.groupId) || '').trim()
    if (rawGroup) {
      explicitGroupById.set(n.id, rawGroup)
      distinctExplicitGroups.add(rawGroup.toLowerCase())
    }
  }

  const shouldUseExplicit =
    (nodes.length < 4 && explicitGroupById.size === nodes.length) ||
    (distinctExplicitGroups.size >= 2 && explicitGroupById.size >= Math.ceil(nodes.length * 0.6))

  const resolvedGroupTitleByNodeId = new Map()
  if (shouldUseExplicit) {
    const parentsMap = new Map(nodes.map((n) => [n.id, []]))
    const childrenMap = new Map(nodes.map((n) => [n.id, []]))
    for (const e of edges) {
      parentsMap.get(e.target)?.push(e.source)
      childrenMap.get(e.source)?.push(e.target)
    }

    for (const n of nodes) {
      let gTitle = explicitGroupById.get(n.id) || ''
      if (!gTitle) {
        const neighbors = [...(parentsMap.get(n.id) || []), ...(childrenMap.get(n.id) || [])]
        for (const nbId of neighbors) {
          if (explicitGroupById.has(nbId)) {
            gTitle = explicitGroupById.get(nbId)
            break
          }
        }
      }
      resolvedGroupTitleByNodeId.set(n.id, gTitle || buildCleanGroupTitleFromLead(n.level || n.title, 'Materi Terkait'))
    }
  } else {
    const autoMap = assignAutoGroups(nodes, edges)
    for (const n of nodes) {
      resolvedGroupTitleByNodeId.set(n.id, autoMap.get(n.id) || 'Materi Utama')
    }
  }

  const bucketMap = new Map()
  const groupBuckets = []
  for (const n of nodes) {
    const title = resolvedGroupTitleByNodeId.get(n.id)
    const key = title.toLowerCase()
    if (!bucketMap.has(key)) {
      const slug =
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 24) || 'group'
      const bucket = {
        id: `grp_${groupBuckets.length}_${slug}`,
        key,
        title,
        level: String(n.level || '').trim(),
        nodes: [],
        orderIndex: globalIndexById.get(n.id) ?? groupBuckets.length
      }
      bucketMap.set(key, bucket)
      groupBuckets.push(bucket)
    }
    bucketMap.get(key).nodes.push(n)
  }

  const nodeToGroupId = new Map()
  for (const g of groupBuckets) {
    for (const n of g.nodes) {
      nodeToGroupId.set(n.id, g.id)
    }
  }

  const relPosByNodeId = new Map()
  for (const g of groupBuckets) {
    const memberSet = new Set(g.nodes.map((n) => n.id))
    const intraEdges = edges.filter((e) => memberSet.has(e.source) && memberSet.has(e.target))
    const micro = layoutSingleGroupContent(g.nodes, intraEdges, globalIndexById)
    g.width = micro.width
    g.height = micro.height
    for (const [id, relPos] of micro.relPositions.entries()) {
      relPosByNodeId.set(id, relPos)
    }
  }

  const macroPairSet = new Set()
  const rawMacroEdges = []
  for (const e of edges) {
    const gSrc = nodeToGroupId.get(e.source)
    const gDst = nodeToGroupId.get(e.target)
    if (!gSrc || !gDst || gSrc === gDst) continue
    const key = `${gSrc}->${gDst}`
    if (macroPairSet.has(key)) continue
    macroPairSet.add(key)
    rawMacroEdges.push({ id: `me_${gSrc}_${gDst}`, source: gSrc, target: gDst })
  }

  const macroEdges = sanitizeAndReduceDagEdges(groupBuckets, rawMacroEdges)
  const groupPosById = new Map()

  if (macroEdges.length === 0 && groupBuckets.length > 1) {
    const cols = Math.min(3, Math.max(2, Math.ceil(Math.sqrt(groupBuckets.length))))
    let curY = ROADMAP_TOP_Y
    for (let r = 0; r < groupBuckets.length; r += cols) {
      const rowGroups = groupBuckets.slice(r, r + cols)
      const totalW =
        rowGroups.reduce((acc, g) => acc + g.width, 0) + Math.max(0, rowGroups.length - 1) * GROUP_H_GAP
      let cx = ROADMAP_CENTER_X - totalW / 2
      let rowMaxH = 0
      for (const g of rowGroups) {
        groupPosById.set(g.id, { x: Math.round(cx), y: Math.round(curY) })
        cx += g.width + GROUP_H_GAP
        if (g.height > rowMaxH) rowMaxH = g.height
      }
      curY += rowMaxH + GROUP_V_GAP
    }
  } else {
    const groupIdxById = new Map(groupBuckets.map((g, i) => [g.id, i]))
    const groupById = new Map(groupBuckets.map((g) => [g.id, g]))
    const { maxLayer, layerItems } = computeSugiyamaLayersAndOrder(
      groupBuckets,
      macroEdges,
      groupIdxById
    )

    let curY = ROADMAP_TOP_Y
    for (let l = 0; l <= maxLayer; l++) {
      const items = layerItems[l] || []
      if (items.length === 0) continue

      const widths = items.map((it) => (it.isDummy ? ROADMAP_DUMMY_W : groupById.get(it.id)?.width || 288))
      const totalW =
        widths.reduce((acc, w) => acc + w, 0) + Math.max(0, items.length - 1) * GROUP_H_GAP
      let cx = ROADMAP_CENTER_X - totalW / 2
      let layerMaxH = 0

      items.forEach((it, idx) => {
        if (!it.isDummy) {
          const g = groupById.get(it.id)
          groupPosById.set(it.id, { x: Math.round(cx), y: Math.round(curY) })
          if (g && g.height > layerMaxH) layerMaxH = g.height
        }
        cx += widths[idx] + GROUP_H_GAP
      })

      if (layerMaxH > 0) {
        curY += layerMaxH + GROUP_V_GAP
      }
    }
  }

  const positionedGroups = groupBuckets.map((g) => ({
    id: g.id,
    title: g.title,
    level: g.level || '',
    position: groupPosById.get(g.id) || { x: ROADMAP_TOP_Y, y: ROADMAP_TOP_Y },
    width: g.width,
    height: g.height
  }))

  const positionedNodes = nodes.map((n) => ({
    ...n,
    groupId: nodeToGroupId.get(n.id),
    group: resolvedGroupTitleByNodeId.get(n.id) || '',
    position: relPosByNodeId.get(n.id) || { x: GROUP_PAD_X, y: GROUP_HEADER_H }
  }))

  return { groups: positionedGroups, nodes: positionedNodes, edges }
}
/**
 * Membangun roadmap linear dinamis untuk bidang yang belum ada di katalog statis
 */
function buildDynamicRoadmapForField(fieldName, fieldNodes = []) {
  const wsNodes = Array.isArray(fieldNodes) ? fieldNodes : []
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_')

  const rawItems =
    wsNodes.length > 0
      ? wsNodes.map((n, idx) => {
          const m = String(n.mastery || '').toUpperCase()
          const isMahir = m === 'MAHIR'
          const rawExcerpt = String(n.excerpt || '').replace(/\s+/g, ' ').trim()
          const desc =
            rawExcerpt && rawExcerpt.length >= 24
              ? rawExcerpt.slice(0, 180)
              : buildFallbackNodeDescription({ title: n.title }, fieldName)
          return {
            id: `${slug}_node_${idx}`,
            title: n.title,
            description: desc,
            completed: isMahir,
            references: [],
            notes: [
              {
                id: n.id || `note_${idx}`,
                title: n.title,
                relativePath: n.relativePath || null
              }
            ],
            questions: [],
            coding: []
          }
        })
      : [
          {
            id: `${slug}_node_0`,
            title: `Fondasi ${fieldName}`,
            description: `Memahami konsep dasar, terminologi inti, serta prinsip kerja utama dalam ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_1`,
            title: `Arsitektur & Pola`,
            description: `Mempelajari pola desain, struktur komponen, dan pendekatan arsitektural pada ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_2`,
            title: `Implementasi Produksi`,
            description: `Menerapkan konsep ${fieldName} untuk membangun solusi perangkat lunak yang andal dan terukur.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          },
          {
            id: `${slug}_node_3`,
            title: `Optimasi & Pengujian`,
            description: `Mengevaluasi performa, melakukan debugging, serta menulis pengujian menyeluruh pada ${fieldName}.`,
            completed: false,
            references: [],
            notes: [],
            questions: [],
            coding: []
          }
        ]

  const { groups, nodes, edges } = layoutRoadmapGraph(rawItems, buildLinearEdges(rawItems))

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    fieldName,
    description: `Peta pembelajaran terstruktur untuk menguasai ${fieldName} beserta penerapannya dalam rekayasa perangkat lunak.`,
    webSources: [
      {
        id: `web_${slug}_1`,
        title: `${fieldName} - Referensi Dokumentasi Teknis`,
        url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(fieldName)}`,
        domain: 'wikipedia.org/wiki/Special:Search'
      }
    ],
    groups,
    nodes,
    edges
  }
}

/**
 * Migrasi otomatis format roadmap lama ke format DAG berarah dengan pengelompokan node (schemaVersion 4)
 */
function stripUnlinkedPracticeEntries(roadmap) {
  if (!roadmap || !Array.isArray(roadmap.nodes)) return false
  let stripped = false
  for (const node of roadmap.nodes) {
    const prevQs = Array.isArray(node.questions) ? node.questions : []
    const nextQs = prevQs.filter((q) => Boolean(q?.filePath || q?.relativePath))
    if (nextQs.length !== prevQs.length) {
      node.questions = nextQs
      stripped = true
    }
    const prevCs = Array.isArray(node.coding) ? node.coding : []
    const nextCs = prevCs.filter((c) => Boolean(c?.filePath || c?.relativePath))
    if (nextCs.length !== prevCs.length) {
      node.coding = nextCs
      stripped = true
    }
  }
  return stripped
}

function migrateLegacyRoadmapIfNeeded(roadmap, fieldName, fieldNodes = []) {
  if (
    roadmap &&
    roadmap.schemaVersion >= ROADMAP_SCHEMA_VERSION &&
    Array.isArray(roadmap.groups) &&
    Array.isArray(roadmap.nodes)
  ) {
    if (roadmap.isManual === true) {
      const stripped = stripUnlinkedPracticeEntries(roadmap)
      const refsUpdated = ensureNodeDescriptionsAndReferences(roadmap, fieldName, {
        preserveEmptyDescription: true
      })
      return { roadmap, migrated: stripped || refsUpdated }
    }
    if (roadmap.nodes.length === 0) {
      return { roadmap, migrated: false }
    }
    const stripped = stripUnlinkedPracticeEntries(roadmap)
    const descUpdated = ensureNodeDescriptionsAndReferences(roadmap, fieldName)
    return { roadmap, migrated: stripped || descUpdated }
  }

  // Migrasi roadmap v2/v3: pertahankan progres/catatan/sumber pengguna sambil menyusun pengelompokan & tata letak
  if (roadmap && roadmap.schemaVersion >= 2 && Array.isArray(roadmap.nodes) && roadmap.nodes.length > 0) {
    const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
    const tplGroupByNodeId = new Map(
      Array.isArray(tpl?.nodes)
        ? tpl.nodes.filter((tn) => tn?.id && tn?.group).map((tn) => [tn.id, tn.group])
        : []
    )
    const enrichedNodes = roadmap.nodes.map((n) => ({
      ...n,
      group: n.group || tplGroupByNodeId.get(n.id) || '',
      questions: (Array.isArray(n.questions) ? n.questions : []).filter((q) => Boolean(q?.filePath || q?.relativePath)),
      coding: (Array.isArray(n.coding) ? n.coding : []).filter((c) => Boolean(c?.filePath || c?.relativePath))
    }))
    const useLinear = !tpl && isLegacySyntheticGridEdges(enrichedNodes, roadmap.edges)
    const candidateEdges = useLinear ? buildLinearEdges(enrichedNodes) : roadmap.edges || []
    const { groups, nodes, edges } = layoutRoadmapGraph(enrichedNodes, candidateEdges, {
      fallbackToLinear: true,
      existingGroups: roadmap.groups
    })
    const migratedRoadmap = {
      ...roadmap,
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      groups,
      nodes,
      edges
    }
    ensureNodeDescriptionsAndReferences(migratedRoadmap, fieldName)
    return {
      roadmap: migratedRoadmap,
      migrated: true
    }
  }

  // Jika bidang ada pada katalog template, gunakan template & rapikan tata letaknya (pertahankan webSources custom jika ada)
  const tpl = FIELD_ROADMAP_TEMPLATES[fieldName]
  if (tpl) {
    const fresh = JSON.parse(JSON.stringify({ fieldName, ...tpl }))
    fresh.nodes = (fresh.nodes || []).map((n) => ({
      ...n,
      completed: false,
      references: (Array.isArray(n.references) ? n.references : []).map((r) => ({
        ...r,
        completed: false
      })),
      notes: [],
      questions: [],
      coding: []
    }))
    const { groups, nodes, edges } = layoutRoadmapGraph(fresh.nodes, fresh.edges)
    fresh.schemaVersion = ROADMAP_SCHEMA_VERSION
    fresh.groups = groups
    fresh.nodes = nodes
    fresh.edges = edges
    if (Array.isArray(roadmap?.webSources) && roadmap.webSources.length > 0) {
      fresh.webSources = roadmap.webSources
    }
    const preservedColor = normalizeHexColor(roadmap?.graphColor || '')
    if (preservedColor) {
      fresh.graphColor = preservedColor
    }
    return { roadmap: fresh, migrated: true }
  }

  // Jika punya stages lama, konversi subtopik-subtopiknya menjadi roadmap berkelompok rapi
  if (roadmap && Array.isArray(roadmap.stages) && roadmap.stages.length > 0) {
    const flatSubs = []
    for (const st of roadmap.stages) {
      const stageGroup = String(st.title || st.name || '').trim()
      for (const sub of st.subtopics || []) {
        flatSubs.push({
          id: sub.id || makeId('node'),
          title: sub.title,
          group: stageGroup,
          description: String(sub.description || sub.summary || '').trim(),
          completed: Boolean(sub.completed),
          notes: Array.isArray(sub.notes) ? sub.notes : [],
          questions: (Array.isArray(sub.questions) ? sub.questions : []).filter((q) => Boolean(q?.filePath || q?.relativePath)),
          coding: (Array.isArray(sub.coding) ? sub.coding : []).filter((c) => Boolean(c?.filePath || c?.relativePath))
        })
      }
    }
    if (flatSubs.length > 0) {
      const { groups, nodes, edges } = layoutRoadmapGraph(flatSubs, buildLinearEdges(flatSubs))
      const preservedColor = normalizeHexColor(roadmap?.graphColor || '')
      const stageRoadmap = {
        schemaVersion: ROADMAP_SCHEMA_VERSION,
        fieldName,
        description: roadmap.description || '',
        ...(preservedColor ? { graphColor: preservedColor } : {}),
        webSources: Array.isArray(roadmap.webSources) ? roadmap.webSources : [],
        groups,
        nodes,
        edges
      }
      ensureNodeDescriptionsAndReferences(stageRoadmap, fieldName)
      return {
        roadmap: stageRoadmap,
        migrated: true
      }
    }
  }

  return {
    roadmap: buildDynamicRoadmapForField(fieldName, fieldNodes),
    migrated: true
  }
}

/**
 * Membaca pohon berkas bebas di dalam workspace (mengecualikan direktori internal .silicon/)
 * untuk daftar berkas referensi pada Roadmap.
 */
export async function readFieldSourcesTree(workspacePath, _fieldName = null) {
  if (!workspacePath || !existsSync(workspacePath)) {
    return []
  }

  async function scanDir(currentDir) {
    if (!existsSync(currentDir)) return []
    const entries = await fs.readdir(currentDir, { withFileTypes: true })
    const visible = entries.filter(
      (e) =>
        !e.isSymbolicLink() &&
        !isHiddenAppEntryName(e.name) &&
        !e.name.startsWith('.DS_Store')
    )
    visible.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1
      if (!a.isDirectory() && b.isDirectory()) return 1
      return a.name.localeCompare(b.name, 'id')
    })

    const list = []
    for (const entry of visible) {
      const fullPath = join(currentDir, entry.name)
      const relPath = relative(workspacePath, fullPath).replace(/\\/g, '/')
      if (entry.isDirectory()) {
        const children = await scanDir(fullPath)
        list.push({
          name: entry.name,
          path: fullPath,
          relativePath: relPath,
          type: 'directory',
          children
        })
      } else {
        list.push({
          name: entry.name,
          path: fullPath,
          relativePath: relPath,
          extension: extname(entry.name).toLowerCase(),
          type: 'file'
        })
      }
    }
    return list
  }

  return await scanDir(workspacePath)
}

/**
 * Menghitung progres penyelesaian sebuah node tunggal maupun keseluruhan roadmap
 */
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

/**
 * Menyinkronkan berkas catatan Markdown di workspace ke dalam node roadmap yang relevan
 */
function syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes = []) {
  if (!roadmap || !Array.isArray(roadmap.nodes) || roadmap.nodes.length === 0 || !Array.isArray(fieldNodes)) {
    return roadmap
  }

  const unlinkedNoteKeys = new Set(
    (Array.isArray(roadmap.unlinkedNoteKeys) ? roadmap.unlinkedNoteKeys : [])
      .map((k) => String(k || '').replace(/\\/g, '/').trim().toLowerCase())
      .filter(Boolean)
  )

  for (const wsNode of fieldNodes) {
    const cleanTitle = String(wsNode.title || '').trim()
    if (!cleanTitle) continue
    const wsRelKey = String(wsNode.relativePath || '').replace(/\\/g, '/').trim().toLowerCase()
    const wsTitleKey = cleanTitle.toLowerCase()
    if ((wsRelKey && unlinkedNoteKeys.has(wsRelKey)) || unlinkedNoteKeys.has(wsTitleKey)) {
      continue
    }

    let alreadyLinked = false
    for (const rNode of roadmap.nodes) {
      if (!Array.isArray(rNode.notes)) rNode.notes = []
      if (
        rNode.notes.some(
          (n) =>
            String(n.title || '').toLowerCase() === cleanTitle.toLowerCase() ||
            (n.relativePath && n.relativePath === wsNode.relativePath)
        )
      ) {
        alreadyLinked = true
        break
      }
    }

    if (!alreadyLinked) {
      const lowerTitle = cleanTitle.toLowerCase()
      const matched =
        roadmap.nodes.find(
          (r) =>
            lowerTitle.includes(String(r.title || '').toLowerCase()) ||
            String(r.title || '').toLowerCase().includes(lowerTitle)
        ) || roadmap.nodes[0]

      matched.notes.push({
        id: wsNode.id || makeId('note'),
        title: cleanTitle,
        relativePath: wsNode.relativePath || null
      })
    }
  }

  return roadmap
}

function mapPracticeDifficultyLabel(level = 2) {
  const n = Number(level) || 2
  if (n <= 3) return 'Mudah'
  if (n <= 6) return 'Sedang'
  return 'Sulit'
}

function normalizePracticeMatchText(val = '') {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Menyinkronkan berkas latihan nyata di workspace (practice/) ke dalam node roadmap yang sesuai
 */
export function syncWorkspacePracticeIntoRoadmap(roadmap, fieldName, practiceItems = []) {
  if (!roadmap || !Array.isArray(roadmap.nodes) || roadmap.nodes.length === 0) {
    return roadmap
  }

  const normPracticeKey = (val = '') =>
    String(val || '').replace(/\\/g, '/').trim().toLowerCase()

  const getItemKeys = (item) => {
    const keys = new Set()
    const rel = normPracticeKey(item?.relativePath || '')
    const id = normPracticeKey(item?.id || '')
    const abs = normPracticeKey(item?.path || '')
    if (rel) keys.add(rel)
    if (id) keys.add(id)
    if (abs) keys.add(abs)
    return keys
  }

  const toPracticeEntry = (item) => ({
    id: item.relativePath || item.id || makeId(item.category === 'coding' ? 'c' : 'q'),
    title: item.title || 'Latihan',
    category: item.category || 'questions',
    difficulty: mapPracticeDifficultyLabel(item.difficulty),
    difficultyLevel: Number(item.difficulty) || 2,
    completed: item.status === 'solved',
    status: item.status || 'unanswered',
    score: item.score ?? null,
    filePath: item.path || '',
    relativePath: item.relativePath || '',
    language: item.language || '',
    subtopic: item.subtopic || ''
  })

  const nodeLinkedSets = new Map()
  const nodeUnlinkedSets = new Map()

  for (const rNode of roadmap.nodes) {
    rNode.questions = []
    rNode.coding = []
    nodeLinkedSets.set(
      rNode.id,
      new Set(
        (Array.isArray(rNode.linkedPracticeKeys) ? rNode.linkedPracticeKeys : [])
          .map(normPracticeKey)
          .filter(Boolean)
      )
    )
    nodeUnlinkedSets.set(
      rNode.id,
      new Set(
        (Array.isArray(rNode.unlinkedPracticeKeys) ? rNode.unlinkedPracticeKeys : [])
          .map(normPracticeKey)
          .filter(Boolean)
      )
    )
  }

  const allItems = Array.isArray(practiceItems) ? practiceItems : []
  const explicitlyLinkedKeys = new Set()

  // 1. Prioritaskan kaitan manual yang ditambahkan pengguna pada masing-masing node
  for (const item of allItems) {
    const itemKeys = getItemKeys(item)
    if (itemKeys.size === 0) continue

    for (const rNode of roadmap.nodes) {
      const linkedSet = nodeLinkedSets.get(rNode.id)
      const unlinkedSet = nodeUnlinkedSets.get(rNode.id)
      const isExplicitlyLinked = [...itemKeys].some((k) => linkedSet.has(k))
      const isExplicitlyUnlinked = [...itemKeys].some((k) => unlinkedSet.has(k))
      if (isExplicitlyLinked && !isExplicitlyUnlinked) {
        const entry = toPracticeEntry(item)
        if (item.category === 'coding') {
          rNode.coding.push(entry)
        } else {
          rNode.questions.push(entry)
        }
        itemKeys.forEach((k) => explicitlyLinkedKeys.add(k))
      }
    }
  }

  // 2. Untuk latihan pada bidang yang sama yang belum dikaitkan secara eksplisit, gunakan pencocokan otomatis
  const targetFieldLower = String(fieldName || '').trim().toLowerCase()
  const fieldItems = allItems.filter(
    (item) => String(item?.field || '').trim().toLowerCase() === targetFieldLower
  )

  for (const item of fieldItems) {
    const itemKeys = getItemKeys(item)
    if ([...itemKeys].some((k) => explicitlyLinkedKeys.has(k))) continue

    const isUnlinkedForNode = (rNode) => {
      if (!rNode) return true
      const unlinkedSet = nodeUnlinkedSets.get(rNode.id)
      return [...itemKeys].some((k) => unlinkedSet.has(k))
    }

    const subNorm = normalizePracticeMatchText(item.subtopic || '')
    const titleNorm = normalizePracticeMatchText(item.title || '')
    const srcNotesNorm = (Array.isArray(item.sourceNotes) ? item.sourceNotes : []).map((s) =>
      String(s || '').replace(/\\/g, '/').toLowerCase()
    )

    let matchedNode = null

    // 1. Cocokkan persis subtopik dengan judul node
    if (subNorm) {
      matchedNode =
        roadmap.nodes.find((r) => !isUnlinkedForNode(r) && normalizePracticeMatchText(r.title) === subNorm) || null
      if (!matchedNode && subNorm.length >= 3) {
        matchedNode =
          roadmap.nodes.find((r) => {
            if (isUnlinkedForNode(r)) return false
            const rNorm = normalizePracticeMatchText(r.title)
            return rNorm && (subNorm.includes(rNorm) || rNorm.includes(subNorm))
          }) || null
      }
    }

    // 2. Cocokkan melalui catatan acuan (sourceNotes)
    if (!matchedNode && srcNotesNorm.length > 0) {
      matchedNode =
        roadmap.nodes.find((r) => {
          if (isUnlinkedForNode(r)) return false
          return (Array.isArray(r.notes) ? r.notes : []).some((n) => {
            const rel = String(n?.relativePath || '').replace(/\\/g, '/').toLowerCase()
            const nTitle = normalizePracticeMatchText(n?.title || '')
            return (
              (rel && srcNotesNorm.includes(rel)) ||
              (nTitle && srcNotesNorm.some((sn) => sn.includes(nTitle)))
            )
          })
        }) || null
    }

    // 3. Cocokkan kecocokan kata kunci subtopik/judul dengan judul node
    if (!matchedNode) {
      const searchText = subNorm || titleNorm
      if (searchText) {
        const words = searchText.split(' ').filter((w) => w.length >= 3)
        let bestScore = 0
        for (const r of roadmap.nodes) {
          if (isUnlinkedForNode(r)) continue
          const rNorm = normalizePracticeMatchText(r.title)
          if (!rNorm) continue
          if (searchText.includes(rNorm) || rNorm.includes(searchText)) {
            matchedNode = r
            break
          }
          if (words.length > 0) {
            const hits = words.filter((w) => rNorm.includes(w)).length
            if (hits > bestScore) {
              bestScore = hits
              matchedNode = r
            }
          }
        }
      }
    }

    // 4. Fallback ke node pertama bidang jika belum terpetakan ke subtopik spesifik & tidak di-unlink
    if (!matchedNode && !isUnlinkedForNode(roadmap.nodes[0])) {
      matchedNode = roadmap.nodes[0]
    }

    if (!matchedNode) continue

    const entry = toPracticeEntry(item)
    if (item.category === 'coding') {
      matchedNode.coding.push(entry)
    } else {
      matchedNode.questions.push(entry)
    }
  }

  for (const rNode of roadmap.nodes) {
    const countableRefs = (Array.isArray(rNode.references) ? rNode.references : []).filter((r) =>
      isReferenceCountedForProgress(r)
    )
    const hasTrackable = rNode.questions.length + rNode.coding.length + countableRefs.length > 0
    if (hasTrackable) {
      rNode.completed = computeNodeProgress(rNode).pct >= 100
    }
  }

  return roadmap
}

/**
 * Memuat seluruh data roadmap DAG untuk setiap Field di Workspace
 */
export async function migrateWorkspaceRoadmapsIfNeeded(workspacePath, fields = [], allNodes = []) {
  if (!workspacePath || !Array.isArray(fields) || fields.length === 0) return { migratedCount: 0 }
  const filePath = getRoadmapsFilePath(workspacePath)
  return await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
    let migratedCount = 0
    for (const f of fields) {
      const fieldName = typeof f === 'string' ? f : f?.name
      if (!fieldName) continue
      const lowerFieldName = String(fieldName).trim().toLowerCase()
      const fieldNodes = allNodes.filter(
        (n) =>
          String(n?.field || '').trim().toLowerCase() === lowerFieldName ||
          (Array.isArray(n?.tags) &&
            n.tags.some((t) => String(t || '').trim().toLowerCase() === lowerFieldName))
      )
      const { roadmap, migrated } = migrateLegacyRoadmapIfNeeded(savedMap[fieldName], fieldName, fieldNodes)
      if (migrated) {
        savedMap[fieldName] = roadmap
        migratedCount += 1
      }
    }
    if (migratedCount > 0) {
      await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    }
    return { migratedCount }
  })
}

export async function loadAllWorkspaceRoadmaps(
  workspacePath,
  fields = [],
  allNodes = [],
  practiceItemsOverride = null
) {
  const savedMap = await readSavedRoadmaps(workspacePath)
  const practiceItems = Array.isArray(practiceItemsOverride)
    ? practiceItemsOverride
    : await listPracticeItems(workspacePath)
  const fileSources = await readFieldSourcesTree(workspacePath)
  const result = {}

  for (const f of fields) {
    const fieldName = typeof f === 'string' ? f : f?.name
    if (!fieldName) continue

    const lowerFieldName = String(fieldName).trim().toLowerCase()
    const fieldNodes = allNodes.filter(
      (n) =>
        String(n?.field || '').trim().toLowerCase() === lowerFieldName ||
        (Array.isArray(n?.tags) &&
          n.tags.some((t) => String(t || '').trim().toLowerCase() === lowerFieldName))
    )
    const { roadmap: rawRoadmap } = migrateLegacyRoadmapIfNeeded(savedMap[fieldName], fieldName, fieldNodes)
    const roadmap = structuredClone(rawRoadmap)

    syncWorkspaceNotesIntoRoadmap(roadmap, fieldNodes)
    syncWorkspacePracticeIntoRoadmap(roadmap, fieldName, practiceItems)
    const progress = computeRoadmapProgress(roadmap)

    result[fieldName] = {
      ...roadmap,
      fieldName,
      fileSources,
      progress
    }
  }

  return result
}

/**
 * Menyimpan pembaruan roadmap DAG untuk satu Field
 */
export async function createEmptyFieldRoadmap(workspacePath, fieldName, description = '') {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }
  const filePath = getRoadmapsFilePath(workspacePath)
  return await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
    const emptyRoadmap = {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      isManual: true,
      description: String(description || '').trim(),
      webSources: [],
      groups: [],
      nodes: [],
      edges: []
    }
    savedMap[fieldName] = emptyRoadmap
    await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    return emptyRoadmap
  })
}

export async function saveWorkspaceFieldRoadmap(workspacePath, fieldName, updatedRoadmap) {
  if (!workspacePath || !fieldName || !updatedRoadmap) {
    throw new Error('Data roadmap bidang tidak lengkap.')
  }
  const practiceItems = await listPracticeItems(workspacePath)
  const filePath = getRoadmapsFilePath(workspacePath)
  const toSave = await withFileLock(filePath, async () => {
    const savedMap = await readSavedRoadmaps(workspacePath)
  const prevSaved = savedMap[fieldName] || null
  let nextGroups = Array.isArray(updatedRoadmap.groups) ? updatedRoadmap.groups : []
  let nextNodes = Array.isArray(updatedRoadmap.nodes) ? updatedRoadmap.nodes : []
  let nextEdges = Array.isArray(updatedRoadmap.edges) ? updatedRoadmap.edges : []

  if (updatedRoadmap.autoLayout === true && nextNodes.length > 0) {
    const layouted = layoutRoadmapGraph(nextNodes, nextEdges, {
      fallbackToLinear: false,
      existingGroups: nextGroups
    })
    nextGroups = layouted.groups
    nextNodes = layouted.nodes
    nextEdges = layouted.edges
  }

  const isManual =
    updatedRoadmap.isManual === true
      ? true
      : updatedRoadmap.isManual === false
        ? false
        : Boolean(prevSaved?.isManual)

  const preserveManualDescriptions =
    Boolean(updatedRoadmap.preserveManualDescriptions) || isManual

  const nextGraphColor =
    updatedRoadmap.graphColor !== undefined
      ? normalizeHexColor(updatedRoadmap.graphColor)
      : normalizeHexColor(prevSaved?.graphColor || '')

  const toSave = {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    fieldName,
    ...(isManual ? { isManual: true } : {}),
    description:
      updatedRoadmap.description !== undefined
        ? String(updatedRoadmap.description || '')
        : String(prevSaved?.description || ''),
    ...(nextGraphColor ? { graphColor: nextGraphColor } : {}),
    webSources: Array.isArray(updatedRoadmap.webSources) ? updatedRoadmap.webSources : [],
    ...(Array.isArray(updatedRoadmap.unlinkedNoteKeys) && updatedRoadmap.unlinkedNoteKeys.length > 0
      ? { unlinkedNoteKeys: updatedRoadmap.unlinkedNoteKeys }
      : {}),
    groups: nextGroups,
    nodes: nextNodes,
    edges: nextEdges
  }
  stripUnlinkedPracticeEntries(toSave)
  ensureNodeDescriptionsAndReferences(toSave, fieldName, {
    preserveEmptyDescription: preserveManualDescriptions
  })
    syncWorkspacePracticeIntoRoadmap(toSave, fieldName, practiceItems)
    savedMap[fieldName] = toSave
    await writeSavedRoadmapsUnlocked(workspacePath, savedMap)
    return toSave
  })

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  const progress = computeRoadmapProgress(toSave)

  return {
    ...toSave,
    fileSources,
    progress
  }
}

/**
 * Menyimpan struktur roadmap awal dari rencana pembelajaran AI (tanpa membuat file catatan otomatis)
 */
export async function saveFieldRoadmapFromPlan(workspacePath, fieldName, plan = null, options = {}) {
  if (!workspacePath || !fieldName) {
    throw new Error('Workspace dan nama bidang wajib diisi.')
  }

  const savedMap = await readSavedRoadmaps(workspacePath)
  const existing = savedMap[fieldName]
  const slug = sanitizeFolder(fieldName).toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'field'
  const modules = Array.isArray(plan?.modules)
    ? plan.modules.filter((m) => m && String(m.title || '').trim())
    : []
  const requireMinimumNodes = Math.max(0, Number(options?.requireMinimumNodes) || 0)
  if (requireMinimumNodes > 0 && modules.length < requireMinimumNodes) {
    throw new Error(
      `Rancangan roadmap untuk "${fieldName}" belum lengkap (${modules.length} dari minimal ${requireMinimumNodes} node materi spesifik). Lengkapi daftar modul hingga minimal ${requireMinimumNodes} node terlebih dahulu.`
    )
  }

  let roadmapObj = null

  if (modules.length > 0) {
    const shouldMergeExisting =
      options?.mergeExisting !== false &&
      existing &&
      Array.isArray(existing.nodes) &&
      existing.nodes.length > 0

    const existingNodes = shouldMergeExisting
      ? existing.nodes.map((n) => ({
          ...n,
          references: Array.isArray(n.references) ? n.references.map((r, rIdx) => normalizeReferenceItem(r, rIdx)).filter(Boolean) : [],
          notes: Array.isArray(n.notes) ? [...n.notes] : [],
          questions: Array.isArray(n.questions) ? [...n.questions] : [],
          coding: Array.isArray(n.coding) ? [...n.coding] : []
        }))
      : []
    const existingGroupTitleById = new Map(
      (Array.isArray(existing?.groups) ? existing.groups : []).map((g) => [g.id, String(g.title || '').trim()])
    )
    for (const n of existingNodes) {
      if (!n.group && n.groupId && existingGroupTitleById.has(n.groupId)) {
        n.group = existingGroupTitleById.get(n.groupId)
      }
    }

    const normalizeLookupKey = (val) =>
      String(val || '')
        .trim()
        .replace(/^\d+[.)\s-]+/, '')
        .toLowerCase()

    const nodeByTitle = new Map()
    const rawItems = []
    for (const n of existingNodes) {
      rawItems.push(n)
      const exactKey = String(n.title || '').trim().toLowerCase()
      const cleanKey = normalizeLookupKey(n.title)
      if (exactKey) nodeByTitle.set(exactKey, n)
      if (cleanKey && !nodeByTitle.has(cleanKey)) nodeByTitle.set(cleanKey, n)
    }

    let nextNodeSeq = existingNodes.length
    const incomingNodeRefs = []

    for (const m of modules) {
      const cleanTitle = String(m.title).trim()
      const exactKey = cleanTitle.toLowerCase()
      const cleanKey = normalizeLookupKey(cleanTitle)
      const rawRefs = Array.isArray(m.references) ? m.references : []
      const normalizedRefs = rawRefs
        .map((r, rIdx) => normalizeReferenceItem(r, rIdx))
        .filter(Boolean)

      const matchedExisting = nodeByTitle.get(exactKey) || nodeByTitle.get(cleanKey) || null
      if (matchedExisting) {
        if (!matchedExisting.group && (m.group || m.category || m.cluster)) {
          matchedExisting.group = String(m.group || m.category || m.cluster || '').trim()
        }
        if (!matchedExisting.description && m.description) {
          matchedExisting.description = String(m.description).trim()
        }
        if (normalizedRefs.length > 0) {
          const existingRefKeys = new Set(
            matchedExisting.references.map((r) =>
              String(r.sourceKind === 'workspace' ? r.workspacePath : r.url || r.title).toLowerCase()
            )
          )
          for (const ref of normalizedRefs) {
            const rk = String(ref.sourceKind === 'workspace' ? ref.workspacePath : ref.url || ref.title).toLowerCase()
            if (rk && !existingRefKeys.has(rk)) {
              matchedExisting.references.push(ref)
              existingRefKeys.add(rk)
            }
          }
        }
        incomingNodeRefs.push({ mod: m, node: matchedExisting })
      } else {
        const createdNode = {
          id: `${slug}_node_${nextNodeSeq++}_${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          group: String(m.group || m.category || m.cluster || '').trim(),
          level: String(m.level || 'Inti').trim(),
          description: String(m.description || '').trim(),
          completed: false,
          references: normalizedRefs,
          notes: [],
          questions: [],
          coding: []
        }
        rawItems.push(createdNode)
        if (exactKey) nodeByTitle.set(exactKey, createdNode)
        if (cleanKey && !nodeByTitle.has(cleanKey)) nodeByTitle.set(cleanKey, createdNode)
        incomingNodeRefs.push({ mod: m, node: createdNode })
      }
    }

    const resolveNodeRef = (refTitle) => {
      const exact = String(refTitle || '').trim().toLowerCase()
      if (!exact) return null
      return nodeByTitle.get(exact) || nodeByTitle.get(normalizeLookupKey(refTitle)) || null
    }
    const explicitEdges = shouldMergeExisting && Array.isArray(existing?.edges)
      ? existing.edges
          .filter((e) => e && e.source && e.target && e.source !== e.target)
          .map((e) => ({ id: e.id || `e_${e.source}_${e.target}`, source: e.source, target: e.target }))
      : []

    incomingNodeRefs.forEach(({ mod: m, node: currentNode }) => {
      if (!currentNode) return

      if (Array.isArray(m.links)) {
        for (const targetTitle of m.links) {
          const targetNode = resolveNodeRef(targetTitle)
          if (targetNode && targetNode.id !== currentNode.id) {
            explicitEdges.push({
              id: `e_${currentNode.id}_${targetNode.id}`,
              source: currentNode.id,
              target: targetNode.id
            })
          }
        }
      }

      if (Array.isArray(m.prerequisites)) {
        for (const prereqTitle of m.prerequisites) {
          const prereqNode = resolveNodeRef(prereqTitle)
          if (prereqNode && prereqNode.id !== currentNode.id) {
            explicitEdges.push({
              id: `e_${prereqNode.id}_${currentNode.id}`,
              source: prereqNode.id,
              target: currentNode.id
            })
          }
        }
      }
    })

    let candidateEdges = explicitEdges.length > 0 ? sanitizeAndReduceDagEdges(rawItems, explicitEdges) : buildLinearEdges(rawItems)

    // Pastikan tidak ada node terisolasi tanpa sisi sama sekali jika modul > 1
    if (rawItems.length > 1 && explicitEdges.length > 0) {
      const inDeg = new Map(rawItems.map((n) => [n.id, 0]))
      const outDeg = new Map(rawItems.map((n) => [n.id, 0]))
      for (const e of candidateEdges) {
        outDeg.set(e.source, (outDeg.get(e.source) || 0) + 1)
        inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1)
      }
      for (let i = 0; i < rawItems.length; i++) {
        const cur = rawItems[i]
        if ((inDeg.get(cur.id) || 0) === 0 && (outDeg.get(cur.id) || 0) === 0) {
          if (i > 0) {
            const prev = rawItems[i - 1]
            candidateEdges.push({ id: `e_${prev.id}_${cur.id}`, source: prev.id, target: cur.id })
            outDeg.set(prev.id, (outDeg.get(prev.id) || 0) + 1)
            inDeg.set(cur.id, (inDeg.get(cur.id) || 0) + 1)
          } else {
            const next = rawItems[1]
            candidateEdges.push({ id: `e_${cur.id}_${next.id}`, source: cur.id, target: next.id })
            outDeg.set(cur.id, (outDeg.get(cur.id) || 0) + 1)
            inDeg.set(next.id, (inDeg.get(next.id) || 0) + 1)
          }
        }
      }
    }

    const { groups, nodes, edges } = layoutRoadmapGraph(rawItems, candidateEdges, { fallbackToLinear: true })

    roadmapObj = {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      fieldName,
      description:
        String(plan?.seConnection || plan?.description || '').trim() ||
        `Peta pembelajaran terstruktur untuk menguasai ${fieldName} beserta penerapannya dalam rekayasa perangkat lunak.`,
      webSources:
        Array.isArray(existing?.webSources) && existing.webSources.length > 0
          ? existing.webSources
          : [
              {
                id: `web_${slug}_1`,
                title: `${fieldName} - Referensi Dokumentasi Teknis`,
                url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(fieldName)}`,
                domain: 'wikipedia.org/wiki/Special:Search'
              }
            ],
      groups,
      nodes,
      edges
    }
  } else if (existing && existing.schemaVersion >= 2 && Array.isArray(existing.nodes) && existing.nodes.length > 0) {
    const { roadmap } = migrateLegacyRoadmapIfNeeded(existing, fieldName, [])
    roadmapObj = roadmap
  } else if (FIELD_ROADMAP_TEMPLATES[fieldName]) {
    const fresh = JSON.parse(JSON.stringify({ fieldName, ...FIELD_ROADMAP_TEMPLATES[fieldName] }))
    fresh.nodes = (fresh.nodes || []).map((n) => ({
      ...n,
      completed: false,
      references: (Array.isArray(n.references) ? n.references : []).map((r) => ({
        ...r,
        completed: false
      })),
      notes: [],
      questions: [],
      coding: []
    }))
    const { groups, nodes, edges } = layoutRoadmapGraph(fresh.nodes, fresh.edges)
    fresh.schemaVersion = ROADMAP_SCHEMA_VERSION
    fresh.groups = groups
    fresh.nodes = nodes
    fresh.edges = edges
    if (plan?.seConnection) {
      fresh.description = String(plan.seConnection).trim()
    }
    roadmapObj = fresh
  } else {
    roadmapObj = buildDynamicRoadmapForField(fieldName, [])
    if (plan?.seConnection) {
      roadmapObj.description = String(plan.seConnection).trim()
    }
  }

  const existingGraphColor = normalizeHexColor(existing?.graphColor || '')
  if (existingGraphColor && !roadmapObj.graphColor) {
    roadmapObj.graphColor = existingGraphColor
  }
  ensureNodeDescriptionsAndReferences(roadmapObj, fieldName)
  const practiceItems = await listPracticeItems(workspacePath)
  syncWorkspacePracticeIntoRoadmap(roadmapObj, fieldName, practiceItems)
  const filePath = getRoadmapsFilePath(workspacePath)
  await withFileLock(filePath, async () => {
    const latestMap = await readSavedRoadmaps(workspacePath)
    latestMap[fieldName] = roadmapObj
    await writeSavedRoadmapsUnlocked(workspacePath, latestMap)
  })
  return roadmapObj
}

/**
 * Mengimpor file eksternal ke dalam direktori Workspace (bebas di root atau folder target yang dipilih)
 */
export async function importFilesToFieldSources(
  workspacePath,
  fieldName,
  sourceFilePaths = [],
  targetDirPath = null
) {
  if (!workspacePath) {
    throw new Error('Workspace wajib diisi.')
  }
  const targetDir = await resolveSafeWorkspacePath(
    workspacePath,
    targetDirPath || workspacePath,
    { allowRoot: true }
  )
  await fs.mkdir(targetDir, { recursive: true })

  const imported = []
  for (const srcPath of sourceFilePaths) {
    if (!srcPath || !existsSync(srcPath)) continue
    const fileName = basename(srcPath)
    const ext = extname(fileName)
    const base = basename(fileName, ext)
    let candidate = join(targetDir, fileName)
    let counter = 2
    while (existsSync(candidate) && counter < 1000) {
      candidate = join(targetDir, `${base} (${counter})${ext}`)
      counter += 1
    }
    const destPath = await resolveSafeWorkspacePath(workspacePath, candidate, {
      allowRoot: false
    })
    await fs.copyFile(srcPath, destPath)
    imported.push(destPath)
  }

  const fileSources = await readFieldSourcesTree(workspacePath, fieldName)
  return {
    importedCount: imported.length,
    fileSources
  }
}

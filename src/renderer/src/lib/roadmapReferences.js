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

export function inferReferenceType(rawType = '', title = '', url = '') {
  const t = String(rawType || '').trim().toLowerCase()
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

function normalizeWorkspaceRefPath(rawPath = '') {
  return String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
}

export function normalizeReferenceItem(raw = {}, idx = 0) {
  if (!raw || typeof raw !== 'object') return null
  const workspacePath = normalizeWorkspaceRefPath(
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
      const q = encodeURIComponent(title)
      url = /youtube|video|essence of/i.test(title)
        ? `https://www.youtube.com/results?search_query=${q}`
        : `https://duckduckgo.com/?q=${q}`
    }
    if (!title) {
      title = url.replace(/^https?:\/\//i, '').slice(0, 64)
    }
  } else if (!title) {
    title = workspacePath.split('/').pop() || 'Berkas Workspace'
  }

  const rawTagLower = String(raw.type || raw.tag || '').trim().toLowerCase()
  const optional = Boolean(raw.optional || rawTagLower === 'opsional' || rawTagLower === 'optional')
  const paid = Boolean(raw.paid || rawTagLower === 'berbayar' || rawTagLower === 'paid')
  const type = inferReferenceType(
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
    return normalizeReferenceItem({ title: mdMatch[1].trim(), url: mdMatch[2].trim(), completed: false }, idx)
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
      type: inferReferenceType('', clean, ''),
      optional: isOptional,
      paid: isPaid,
      completed: false
    },
    idx
  )
}

export function extractReferencesFromDescription(rawDescription = '', nodeTitle = '') {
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
    const key = `${item.title.toLowerCase()}|${item.url.toLowerCase()}`
    if (!seen.has(key)) {
      seen.add(key)
      extractedRefs.push(item)
    }
  })

  return { cleanDescription, extractedRefs }
}

export function resolveNodeDescriptionAndReferences(node, activeField = '', options = {}) {
  if (!node) return { cleanDescription: '', references: [] }
  const { allowEmptyDescription = false } = options || {}
  const rawDesc = String(node.description ?? node.summary ?? '').trim()
  const { cleanDescription, extractedRefs } = allowEmptyDescription
    ? { cleanDescription: rawDesc, extractedRefs: [] }
    : extractReferencesFromDescription(rawDesc, node.title)

  let finalDescription = cleanDescription
  if (!finalDescription && !allowEmptyDescription) {
    const groupPart =
      node.group && node.group.toLowerCase() !== String(node.title || '').toLowerCase()
        ? ` dalam lingkup ${node.group}`
        : ''
    const fieldPart = activeField ? ` pada bidang ${activeField}` : ''
    finalDescription = `Mempelajari konsep inti, mekanisme kerja, dan penerapan ${node.title}${groupPart}${fieldPart}.`
  }

  const merged = []
  const seen = new Set()
  const appendRef = (rawItem, idx) => {
    const norm = normalizeReferenceItem(rawItem, idx)
    if (!norm) return
    const key =
      norm.sourceKind === 'workspace' && norm.workspacePath
        ? `ws:${norm.workspacePath.toLowerCase()}`
        : norm.url
          ? norm.url.toLowerCase()
          : norm.title.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    merged.push(norm)
  }

  if (Array.isArray(node.references)) {
    node.references.forEach((r, i) => appendRef(r, i))
  }
  if (extractedRefs.length > 0) {
    extractedRefs.forEach((r, i) => appendRef(r, merged.length + i))
  }

  return { cleanDescription: finalDescription, references: merged }
}

export const CORE_FALLBACK_SKILLS = [
  {
    id: 'learn',
    name: 'learn',
    enabled: true,
    description: 'Pelajari topik/bidang secara inkremental dengan probing & roadmap per kelompok node'
  },
  {
    id: 'create-soal',
    name: 'create-soal',
    enabled: true,
    description: 'Buat latihan soal (kesulitan 1–5) atau coding dengan klarifikasi interaktif'
  }
]

export function parseClientSlashCommand(text = '') {
  const clean = String(text || '').trim()
  if (!clean.startsWith('/')) return { command: null, argsText: clean }
  const match = clean.match(/^\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i)
  if (!match) return { command: null, argsText: clean }
  return {
    command: match[1].toLowerCase(),
    argsText: String(match[2] || '').trim()
  }
}

export function findInlineSlashQuery(textBeforeCursor = '') {
  const before = String(textBeforeCursor || '')
  const match = before.match(/(?:^|\s)\/([a-z0-9_-]{0,48})$/i)
  if (!match) return null
  const slashIndex = before.lastIndexOf('/')
  if (slashIndex < 0) return null
  return {
    start: slashIndex,
    end: before.length,
    query: String(match[1] || '').trim().toLowerCase()
  }
}

export function findInlineSkillMatches(text = '', availableSkills = []) {
  const raw = String(text || '')
  if (!raw.includes('/')) return []
  const skillMap = new Map()
  const source =
    Array.isArray(availableSkills) && availableSkills.length > 0
      ? availableSkills
      : CORE_FALLBACK_SKILLS
  for (const s of source) {
    if (!s || s.enabled === false) continue
    const rawId = String(s.id || s.cmd || '')
      .replace(/^\//, '')
      .trim()
      .toLowerCase()
    if (!rawId) continue
    skillMap.set(rawId, {
      id: rawId,
      cmd: `/${rawId}`,
      name: String(s.name || rawId).trim(),
      description: String(s.description || '').trim()
    })
  }
  if (skillMap.size === 0) return []
  const matches = []
  const re = /(?:^|[\s([{"'`])(\/([a-z0-9][a-z0-9_-]*))(?=$|[\s,.;:!?)\]}"'`])/gi
  let m
  while ((m = re.exec(raw)) !== null) {
    const token = m[1]
    const skillId = String(m[2] || '').toLowerCase()
    const skill = skillMap.get(skillId)
    if (!skill) continue
    const slashStart = m.index + m[0].indexOf(token)
    matches.push({
      start: slashStart,
      end: slashStart + token.length,
      skill
    })
  }
  return matches
}

function getRelPathDepth(rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  if (!clean) return 999
  return clean.split('/').length
}

/**
 * Folder diurutkan dari kedalaman paling dangkal agar folder teratas muncul lebih dulu.
 * Bila nama folder bentrok dengan folder lain, label memakai path relatif agar unik.
 */
function collectFolderCandidates(fileTree) {
  const folders = []
  const walk = (nodes) => {
    if (!Array.isArray(nodes)) return
    for (const node of nodes) {
      if (!node || node.type !== 'directory') continue
      const rel = String(node.relativePath || node.name || '')
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '')
        .trim()
      const relLower = rel.toLowerCase()
      if (!rel || relLower === '.silicon' || relLower.startsWith('.silicon/')) continue
      folders.push({ node, rel })
      walk(node.children)
    }
  }
  walk(fileTree)

  const nameCounts = new Map()
  for (const { node, rel } of folders) {
    const nameKey = String(node.name || rel.split('/').pop() || '').trim().toLowerCase()
    nameCounts.set(nameKey, (nameCounts.get(nameKey) || 0) + 1)
  }

  const out = []
  for (const { node, rel } of folders) {
    const name = String(node.name || rel.split('/').pop() || '').trim()
    if (!name) continue
    const childCount = Array.isArray(node.children) ? node.children.length : 0
    out.push({
      key: `folder:${rel.toLowerCase()}`,
      type: 'folder',
      typeLabel: 'Folder',
      label: (nameCounts.get(name.toLowerCase()) || 0) > 1 ? rel : name,
      path: rel,
      depth: getRelPathDepth(rel),
      subtitle: `${rel} · ${childCount} item`,
      searchText: `${name} ${rel}`.toLowerCase()
    })
  }

  out.sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path, 'id'))
  return out
}

export function buildMentionCandidates({
  fields = [],
  allNotes = [],
  roadmaps = {},
  fileTree = [],
  practiceItems = []
} = {}) {
  const items = []
  const seenKeys = new Set()
  const seenFilePaths = new Set()

  const addItem = (entry) => {
    if (!entry?.key || seenKeys.has(entry.key)) return
    seenKeys.add(entry.key)
    items.push(entry)
  }

  for (const f of Array.isArray(fields) ? fields : []) {
    const name = String(f?.name || '').trim()
    if (!name) continue
    addItem({
      key: `field:${name.toLowerCase()}`,
      type: 'field',
      typeLabel: 'Bidang',
      label: name,
      fieldName: name,
      depth: 0,
      subtitle: `Bidang Belajar${f?.nodeCount ? ` · ${f.nodeCount} catatan` : ''}`,
      searchText: name.toLowerCase()
    })
  }

  for (const folder of collectFolderCandidates(fileTree)) addItem(folder)

  const noteEntries = []
  const noteTitleCounts = new Map()
  for (const n of Array.isArray(allNotes) ? allNotes : []) {
    const rel = String(n?.relativePath || '').replace(/\\/g, '/').trim()
    const relLower = rel.toLowerCase()
    const title = String(n?.title || n?.fileName || '').trim()
    if (!title || !rel || relLower === '.silicon' || relLower.startsWith('.silicon/')) continue
    if (seenFilePaths.has(relLower)) continue
    seenFilePaths.add(relLower)
    const titleKey = title.toLowerCase()
    noteTitleCounts.set(titleKey, (noteTitleCounts.get(titleKey) || 0) + 1)
    noteEntries.push({ n, rel, relLower, title })
  }

  for (const { n, rel, relLower, title } of noteEntries) {
    const label = (noteTitleCounts.get(title.toLowerCase()) || 0) > 1 ? rel : title
    addItem({
      key: `note:${relLower}`,
      type: 'note',
      typeLabel: 'Catatan',
      label,
      path: rel,
      fieldName: String(n?.field || '').trim(),
      depth: getRelPathDepth(rel),
      subtitle: rel,
      searchText: `${title} ${rel} ${n?.field || ''}`.toLowerCase()
    })
  }

  const rawFiles = []
  const fileNameCounts = new Map()
  const walkTree = (nodes) => {
    if (!Array.isArray(nodes)) return
    for (const node of nodes) {
      if (!node) continue
      const rel = String(node.relativePath || node.name || '').replace(/\\/g, '/').trim()
      const relLower = rel.toLowerCase()
      if (relLower === '.silicon' || relLower.startsWith('.silicon/')) continue
      if (node.type === 'file') {
        if (!seenFilePaths.has(relLower) && rel) {
          seenFilePaths.add(relLower)
          const name = String(node.name || rel.split('/').pop() || rel).trim()
          const nameKey = name.toLowerCase()
          fileNameCounts.set(nameKey, (fileNameCounts.get(nameKey) || 0) + 1)
          rawFiles.push({ name, rel, relLower })
        }
      } else if (Array.isArray(node.children)) {
        walkTree(node.children)
      }
    }
  }
  walkTree(fileTree)

  rawFiles.sort((a, b) => getRelPathDepth(a.rel) - getRelPathDepth(b.rel) || a.rel.localeCompare(b.rel, 'id'))
  for (const { name, rel, relLower } of rawFiles) {
    const label = (fileNameCounts.get(name.toLowerCase()) || 0) > 1 ? rel : name
    addItem({
      key: `file:${relLower}`,
      type: 'file',
      typeLabel: 'File',
      label,
      path: rel,
      depth: getRelPathDepth(rel),
      subtitle: rel,
      searchText: `${name} ${rel}`.toLowerCase()
    })
  }

  for (const [rmFieldName, rm] of Object.entries(roadmaps || {})) {
    const nodes = Array.isArray(rm?.nodes) ? rm.nodes : []
    for (const rNode of nodes) {
      const nodeTitle = String(rNode?.title || '').trim()
      if (!nodeTitle) continue
      addItem({
        key: `roadmap-node:${rmFieldName.toLowerCase()}:${nodeTitle.toLowerCase()}`,
        type: 'roadmap-node',
        typeLabel: 'Node',
        label: nodeTitle,
        fieldName: rmFieldName,
        nodeTitle,
        depth: 1,
        subtitle: `Roadmap · ${rmFieldName}${rNode?.group ? ` / ${rNode.group}` : ''}`,
        searchText: `${nodeTitle} ${rmFieldName} ${rNode?.group || ''}`.toLowerCase()
      })
    }
  }

  const practiceTitleCounts = new Map()
  const practiceEntries = []
  for (const p of Array.isArray(practiceItems) ? practiceItems : []) {
    const rel = String(p?.relativePath || p?.id || '').replace(/\\/g, '/').trim()
    const title = String(p?.title || '').trim()
    if (!rel || !title) continue
    const keyTitle = title.toLowerCase()
    practiceTitleCounts.set(keyTitle, (practiceTitleCounts.get(keyTitle) || 0) + 1)
    practiceEntries.push({ p, rel, title })
  }

  for (const { p, rel, title } of practiceEntries) {
    const isCoding = p?.category === 'coding'
    const category = isCoding ? 'coding' : 'question'
    const fieldName = String(p?.field || '').trim()
    const label =
      (practiceTitleCounts.get(title.toLowerCase()) || 0) > 1 && fieldName
        ? `${title} (${fieldName})`
        : title
    const metaParts = [
      isCoding ? 'Latihan Coding' : 'Latihan Soal',
      fieldName,
      isCoding ? String(p?.language || '').trim() : ''
    ].filter(Boolean)
    addItem({
      key: `practice:${rel.toLowerCase()}`,
      type: 'practice',
      category,
      typeLabel: isCoding ? 'Coding' : 'Soal',
      label,
      path: rel,
      fieldName,
      depth: 1,
      subtitle: metaParts.join(' · '),
      searchText: `${title} ${fieldName} ${isCoding ? 'coding' : 'soal'} ${p?.language || ''} ${rel}`.toLowerCase()
    })
  }

  return items
}

const MENTION_TYPE_PRIORITY = {
  field: 0,
  folder: 1,
  note: 2,
  file: 3,
  practice: 4,
  'roadmap-node': 5
}

export function rankAndFilterMentionSuggestions(
  allMentionCandidates = [],
  query = '',
  excludedKeys = new Set(),
  { emptyLimit = 18, searchLimit = 18 } = {}
) {
  const excluded = excludedKeys instanceof Set ? excludedKeys : new Set(excludedKeys || [])
  const pool = (Array.isArray(allMentionCandidates) ? allMentionCandidates : []).filter(
    (item) => item && !excluded.has(item.key)
  )
  const q = String(query || '').trim().toLowerCase()

  if (!q) {
    // Saat belum mengetik filter, tampilkan campuran seimbang antar kategori agar file/catatan/bidang tetap terlihat walau folder sangat banyak
    const groups = ['field', 'folder', 'note', 'file', 'practice', 'roadmap-node'].map((t) =>
      pool.filter((item) => item.type === t)
    )
    const picked = []
    const seen = new Set()
    const quotas = [3, 4, 4, 3, 4, 3]
    groups.forEach((list, idx) => {
      for (const item of list.slice(0, quotas[idx])) {
        if (picked.length >= emptyLimit || seen.has(item.key)) continue
        seen.add(item.key)
        picked.push(item)
      }
    })
    if (picked.length < emptyLimit) {
      for (const item of pool) {
        if (picked.length >= emptyLimit) break
        if (seen.has(item.key)) continue
        seen.add(item.key)
        picked.push(item)
      }
    }
    return picked
  }

  const scoreMatch = (item) => {
    const labelLower = String(item.label || '').toLowerCase()
    const pathLower = String(item.path || item.fieldName || '').toLowerCase()
    if (labelLower === q) return 0
    if (labelLower.startsWith(q)) return 1
    if (labelLower.includes(q)) return 2
    if (pathLower.startsWith(q)) return 3
    if (pathLower.includes(q)) return 4
    return 5
  }

  return pool
    .filter((item) => String(item.searchText || '').includes(q))
    .sort((a, b) => {
      const sa = scoreMatch(a)
      const sb = scoreMatch(b)
      if (sa !== sb) return sa - sb
      const ta = MENTION_TYPE_PRIORITY[a.type] ?? 9
      const tb = MENTION_TYPE_PRIORITY[b.type] ?? 9
      if (ta !== tb) return ta - tb
      const da = Number.isFinite(a.depth) ? a.depth : 99
      const db = Number.isFinite(b.depth) ? b.depth : 99
      if (da !== db) return da - db
      return String(a.label || '').localeCompare(String(b.label || ''), 'id')
    })
    .slice(0, searchLimit)
}

export function getMentionDedupeKey(cand) {
  const type = String(cand?.type || 'file').toLowerCase()
  if (type === 'roadmap-node') {
    const nodeRef =
      cand?.path ||
      cand?.nodeId ||
      `${cand?.fieldName || ''}:${cand?.nodeTitle || cand?.label || ''}`
    return `${type}:${String(nodeRef).toLowerCase()}`
  }
  return `${type}:${String(cand?.path || cand?.fieldName || cand?.label || '').toLowerCase()}`
}

export function buildMentionPool(allMentionCandidates = [], draftMentionPool = [], extraCandidates = []) {
  const pool = []
  const seenKeys = new Set()
  const seenLabels = new Set()
  for (const cand of [
    ...(Array.isArray(extraCandidates) ? extraCandidates : []),
    ...(Array.isArray(draftMentionPool) ? draftMentionPool : []),
    ...(Array.isArray(allMentionCandidates) ? allMentionCandidates : [])
  ]) {
    const label = String(cand?.label || '').trim()
    if (!label) continue
    const key = String(cand?.key || getMentionDedupeKey(cand)).toLowerCase()
    const labelLower = label.toLowerCase()
    if (!seenKeys.has(key) || !seenLabels.has(labelLower)) {
      seenKeys.add(key)
      seenLabels.add(labelLower)
      pool.push({ ...cand, label, key })
    }
  }
  pool.sort((a, b) => b.label.length - a.label.length)
  return pool
}

export function findInlineMentionMatches(
  text,
  { allMentionCandidates = [], draftMentionPool = [], extraCandidates = [] } = {}
) {
  const raw = String(text || '')
  if (!raw.includes('@')) return []
  const pool = buildMentionPool(allMentionCandidates, draftMentionPool, extraCandidates)
  const matches = []
  let i = 0
  while (i < raw.length) {
    if (raw[i] === '@' && (i === 0 || /\s|[([{'\"`]/.test(raw[i - 1]))) {
      const rest = raw.slice(i + 1)
      let matched = null
      for (const cand of pool) {
        if (rest.slice(0, cand.label.length).toLowerCase() === cand.label.toLowerCase()) {
          const nextCh = rest[cand.label.length]
          if (nextCh === undefined || /[\s,.;:!?()\]}"'`]/.test(nextCh)) {
            matched = cand
            break
          }
        }
      }
      if (matched) {
        matches.push({ start: i, end: i + 1 + matched.label.length, mention: matched })
        i += 1 + matched.label.length
        continue
      }
    }
    i += 1
  }
  return matches
}

export function extractInlineMentions(
  text,
  { allMentionCandidates = [], draftMentionPool = [] } = {}
) {
  const matches = findInlineMentionMatches(text, { allMentionCandidates, draftMentionPool })
  const seen = new Set()
  const out = []
  for (const m of matches) {
    const cand = m.mention
    const dedupeKey = getMentionDedupeKey(cand)
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    out.push(cand)
  }
  return out
}

export function tokenizeMessageWithMentions(
  text,
  explicitMentions = [],
  { allMentionCandidates = [], draftMentionPool = [], availableSkills = [] } = {}
) {
  const raw = String(text || '')
  const mentionMatches = findInlineMentionMatches(raw, {
    allMentionCandidates,
    draftMentionPool,
    extraCandidates: explicitMentions
  })
  const skillMatches = findInlineSkillMatches(raw, availableSkills)

  const combined = [
    ...mentionMatches.map((m) => ({
      kind: 'mention',
      start: m.start,
      end: m.end,
      mention: m.mention
    })),
    ...skillMatches.map((s) => ({
      kind: 'skill',
      start: s.start,
      end: s.end,
      skill: s.skill
    }))
  ].sort((a, b) => a.start - b.start || (a.kind === 'mention' ? -1 : 1))

  const matchedKeys = new Set(mentionMatches.map((m) => getMentionDedupeKey(m.mention)))
  const missingExplicit = (Array.isArray(explicitMentions) ? explicitMentions : []).filter((m) => {
    if (!m?.label) return false
    const k = getMentionDedupeKey(m)
    return !matchedKeys.has(k)
  })

  const segments = []
  for (let idx = 0; idx < missingExplicit.length; idx++) {
    segments.push({
      kind: 'mention',
      value: `@${missingExplicit[idx].label}`,
      mention: missingExplicit[idx]
    })
    segments.push({ kind: 'text', value: ' ' })
  }

  let cursor = 0
  for (const item of combined) {
    if (item.start < cursor) continue
    if (item.start > cursor) {
      segments.push({ kind: 'text', value: raw.slice(cursor, item.start) })
    }
    if (item.kind === 'mention') {
      segments.push({
        kind: 'mention',
        value: raw.slice(item.start, item.end),
        mention: item.mention
      })
    } else {
      segments.push({
        kind: 'skill',
        value: raw.slice(item.start, item.end),
        skill: item.skill
      })
    }
    cursor = item.end
  }
  if (cursor < raw.length) {
    segments.push({ kind: 'text', value: raw.slice(cursor) })
  }
  return segments
}

export function resolveClientModelContextLimit(modelName = '') {
  const lower = String(modelName || '').trim().toLowerCase()
  if (!lower) return 128000
  if (lower.includes('gemini')) return 1000000
  if (lower.includes('claude')) return 200000
  if (lower.includes('gpt-4.1')) return 1000000
  if (/(?:^|[-_\s])(?:o1|o3|o4|gpt-5)(?:$|[-_\s])/i.test(lower)) return 200000
  if (
    lower.includes('gpt-4o') ||
    lower.includes('gpt-4') ||
    lower.includes('deepseek') ||
    lower.includes('qwen')
  ) {
    return 128000
  }
  if (
    lower.includes('llama') ||
    lower.includes('mistral') ||
    lower.includes('gemma') ||
    lower.includes('ollama') ||
    lower.includes('phi')
  ) {
    return 32768
  }
  return 128000
}

export function formatTokenCompact(tokens = 0) {
  const n = Math.max(0, Math.round(Number(tokens) || 0))
  if (n === 0) return '0K'
  if (n >= 1000000) {
    const m = n / 1000000
    return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1).replace(/\.0$/, '')}M`
  }
  if (n >= 1000) {
    return `${Math.round(n / 1000)}K`
  }
  return `${n}`
}

export function computeContextWindowInfo({
  activeModelName,
  activeThread,
  streamingUsage = null,
  streamingText = '',
  streamingThinking = '',
  optimisticUserText = ''
}) {
  const cleanModel = String(activeModelName || '').trim()
  const fallbackMax = resolveClientModelContextLimit(cleanModel)
  const saved = activeThread?.contextUsage
  const streamMax = Number(streamingUsage?.maxTokens)
  const maxTokens =
    streamMax > 0
      ? streamMax
      : Number(saved?.maxTokens) > 0 && (!saved?.model || saved.model === cleanModel)
        ? Number(saved.maxTokens)
        : fallbackMax

  const streamTotal = Number(streamingUsage?.totalTokens)
  const streamPrompt = Number(streamingUsage?.promptTokens ?? streamingUsage?.inputTokens)
  const streamCompletion = Number(streamingUsage?.completionTokens ?? streamingUsage?.outputTokens)

  let usedTokens = 0
  if (Number.isFinite(streamTotal) && streamTotal > 0) {
    usedTokens = Math.round(streamTotal)
  } else if (
    (Number.isFinite(streamPrompt) && streamPrompt > 0) ||
    (Number.isFinite(streamCompletion) && streamCompletion > 0)
  ) {
    usedTokens = Math.round(
      (Number.isFinite(streamPrompt) && streamPrompt > 0 ? streamPrompt : 0) +
        (Number.isFinite(streamCompletion) && streamCompletion > 0 ? streamCompletion : 0)
    )
  } else {
    usedTokens = Number(saved?.usedTokens) || 0
    if (usedTokens === 0 && Array.isArray(activeThread?.uiMessages) && activeThread.uiMessages.length > 0) {
      let chars = 0
      for (const m of activeThread.uiMessages) {
        if (m?.text) chars += String(m.text).length
        if (m?.thinking) chars += String(m.thinking).length
        if (m?.probingResult?.prompt) chars += String(m.probingResult.prompt).length
        if (m?.questionResult?.prompt) chars += String(m.questionResult.prompt).length
      }
      if (chars > 0) usedTokens = Math.ceil(chars / 3.6)
    }

    const inFlightChars =
      String(optimisticUserText || '').length +
      String(streamingText || '').length +
      String(streamingThinking || '').length
    if (inFlightChars > 0) {
      usedTokens += Math.ceil(inFlightChars / 3.6)
    }
  }

  const pctRaw = maxTokens > 0 ? Math.min(100, (usedTokens / maxTokens) * 100) : 0
  const pctText = pctRaw > 0 && pctRaw < 1 ? pctRaw.toFixed(1) : String(Math.round(pctRaw))
  return {
    usedTokens,
    maxTokens,
    pctRaw,
    pctText,
    summary: `${pctText}% • ${formatTokenCompact(usedTokens)} / ${formatTokenCompact(maxTokens)}`
  }
}

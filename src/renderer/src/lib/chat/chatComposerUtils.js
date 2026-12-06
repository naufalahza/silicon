export const CORE_FALLBACK_SKILLS = [
  {
    id: 'create-field',
    name: 'create-field',
    enabled: true,
    description: 'Buat bidang belajar baru lengkap dengan probing acak & roadmap kurikulum'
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

export function buildMentionCandidates({
  fields = [],
  allNotes = [],
  roadmaps = {},
  fileTree = []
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
      subtitle: `Bidang Belajar${f?.nodeCount ? ` · ${f.nodeCount} catatan` : ''}`,
      searchText: name.toLowerCase()
    })
  }

  for (const n of Array.isArray(allNotes) ? allNotes : []) {
    const rel = String(n?.relativePath || '').replace(/\\/g, '/').trim()
    const relLower = rel.toLowerCase()
    const title = String(n?.title || n?.fileName || '').trim()
    if (!title || !rel || relLower === '.silicon' || relLower.startsWith('.silicon/')) continue
    seenFilePaths.add(relLower)
    addItem({
      key: `note:${relLower}`,
      type: 'note',
      typeLabel: 'Catatan',
      label: title,
      path: rel,
      fieldName: String(n?.field || '').trim(),
      subtitle: rel,
      searchText: `${title} ${rel} ${n?.field || ''}`.toLowerCase()
    })
  }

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
          addItem({
            key: `file:${relLower}`,
            type: 'file',
            typeLabel: 'File',
            label: String(node.name || rel).trim(),
            path: rel,
            subtitle: rel,
            searchText: `${node.name || ''} ${rel}`.toLowerCase()
          })
        }
      } else if (Array.isArray(node.children)) {
        walkTree(node.children)
      }
    }
  }
  walkTree(fileTree)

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
        subtitle: `Roadmap · ${rmFieldName}${rNode?.group ? ` / ${rNode.group}` : ''}`,
        searchText: `${nodeTitle} ${rmFieldName} ${rNode?.group || ''}`.toLowerCase()
      })
    }
  }

  return items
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

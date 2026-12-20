/**
 * Utilitas normalisasi, penggabungan bertahap, validasi struktur roadmap inkremental,
 * serta parsing argumen JSON tool-call yang tahan terhadap kesalahan minor / pemotongan output LLM.
 */

export const MIN_ROADMAP_NODES = 1
export const MIN_ROADMAP_GROUPS = 1
export const MIN_ROADMAP_GROUP_COVERAGE = 0.5

export function getFieldDraftKey(fieldName = '') {
  return String(fieldName || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Memperbaiki newline/tab/carriage-return mentah yang muncul di dalam string literal JSON
 * tanpa menyentuh karakter di luar tanda kutip.
 */
function escapeRawControlCharsInsideJsonStrings(raw = '') {
  let out = ''
  let inString = false
  let escaped = false

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (!inString) {
      if (ch === '"') inString = true
      out += ch
      continue
    }

    if (escaped) {
      out += ch
      escaped = false
      continue
    }

    if (ch === '\\') {
      out += ch
      escaped = true
      continue
    }

    if (ch === '"') {
      inString = false
      out += ch
      continue
    }

    if (ch === '\n') {
      out += '\\n'
    } else if (ch === '\r') {
      out += '\\r'
    } else if (ch === '\t') {
      out += '\\t'
    } else {
      out += ch
    }
  }

  return out
}

/**
 * Menghapus trailing comma sebelum `}` atau `]` di luar string literal JSON.
 */
function stripJsonTrailingCommas(raw = '') {
  let out = ''
  let inString = false
  let escaped = false

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
      out += ch
      continue
    }

    if (ch === ',') {
      let j = i + 1
      while (j < raw.length && /\s/.test(raw[j])) j += 1
      if (raw[j] === '}' || raw[j] === ']') {
        continue
      }
    }

    out += ch
  }

  return out
}

/**
 * Mencoba mem-parse argumen JSON tool call secara aman.
 * Tidak pernah menelan error menjadi `{}` secara diam-diam: jika tetap invalid/terpotong,
 * mengembalikan objek penanda `__jsonParseError: true` agar agent loop memberi umpan balik ke LLM.
 */
export function safeParseToolArguments(rawArgs) {
  if (rawArgs && typeof rawArgs === 'object') {
    return { ok: true, args: rawArgs, repaired: false }
  }

  const rawText = String(rawArgs ?? '').trim()
  if (!rawText) {
    return { ok: true, args: {}, repaired: false }
  }

  // 1. Coba parse standar
  try {
    const parsed = JSON.parse(rawText)
    if (parsed && typeof parsed === 'object') {
      return { ok: true, args: parsed, repaired: false }
    }
  } catch {
    // lanjut ke perbaikan deterministik ringan
  }

  // 2. Bersihkan markdown code fence jika LLM membungkus argumen dengan ```json ... ```
  let candidate = rawText
  const fenceMatch = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenceMatch) {
    candidate = fenceMatch[1].trim()
  }

  // 3. Perbaiki control character mentah di dalam string & trailing comma
  const sanitized = stripJsonTrailingCommas(escapeRawControlCharsInsideJsonStrings(candidate))
  try {
    const parsed = JSON.parse(sanitized)
    if (parsed && typeof parsed === 'object') {
      return { ok: true, args: parsed, repaired: true }
    }
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Format JSON tidak valid',
      args: {
        __jsonParseError: true,
        __errorMessage: err?.message || 'Format JSON tidak valid atau terpotong.',
        __rawLength: rawText.length,
        __rawPreview: rawText.slice(0, 200)
      }
    }
  }

  return {
    ok: false,
    error: 'Argumen tool harus berupa objek JSON.',
    args: {
      __jsonParseError: true,
      __errorMessage: 'Argumen tool harus berupa objek JSON.',
      __rawLength: rawText.length,
      __rawPreview: rawText.slice(0, 200)
    }
  }
}

function normalizeStringList(val) {
  if (Array.isArray(val)) {
    return val
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (item && typeof item === 'object') {
          return String(item.title || item.name || item.label || '').trim()
        }
        return ''
      })
      .filter(Boolean)
  }
  if (typeof val === 'string' && val.trim()) {
    const trimmed = val.trim()
    if (trimmed.startsWith('[')) {
      const parsed = safeParseToolArguments(trimmed)
      if (parsed.ok && Array.isArray(parsed.args)) {
        return normalizeStringList(parsed.args)
      }
    }
    return trimmed
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

function normalizeWorkspaceRefPath(rawPath = '') {
  return String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
}

function normalizeReferencesList(rawRefs) {
  let list = rawRefs
  if (typeof rawRefs === 'string' && rawRefs.trim().startsWith('[')) {
    const parsed = safeParseToolArguments(rawRefs)
    if (parsed.ok && Array.isArray(parsed.args)) {
      list = parsed.args
    }
  }
  if (!Array.isArray(list)) return []
  return list
    .filter((r) => r && (typeof r === 'string' || r.title || r.url || r.workspace_path || r.workspacePath))
    .map((r, rIdx) => {
      if (typeof r === 'string') {
        const clean = r.trim()
        const isExternal = /^https?:\/\//i.test(clean)
        return {
          id: `ref_${rIdx}`,
          title: clean,
          url: isExternal ? clean : '',
          sourceKind: isExternal ? 'external' : 'workspace',
          workspacePath: isExternal ? '' : normalizeWorkspaceRefPath(clean),
          locator: '',
          type: isExternal ? 'Article' : 'File',
          optional: false,
          paid: false,
          completed: false
        }
      }
      const rawWsPath = normalizeWorkspaceRefPath(r.workspace_path || r.workspacePath || r.file_path || r.filePath || '')
      const rawUrl = String(r.url || '').trim()
      const rawKind = String(r.source_kind || r.sourceKind || '').trim().toLowerCase()
      const isWorkspace =
        rawKind === 'workspace' ||
        rawKind === 'local' ||
        (Boolean(rawWsPath) && !/^https?:\/\//i.test(rawUrl))
      const locator = String(r.locator || r.section || r.chapter || '').trim()
      const fallbackTitle = isWorkspace
        ? (rawWsPath.split('/').pop() || 'Berkas Workspace')
        : (rawUrl || 'Sumber Belajar')
      return {
        id: String(r.id || `ref_${rIdx}`),
        title: String(r.title || fallbackTitle).trim(),
        url: isWorkspace ? '' : rawUrl,
        sourceKind: isWorkspace ? 'workspace' : 'external',
        workspacePath: isWorkspace ? rawWsPath : '',
        locator,
        type: String(r.type || r.tag || (isWorkspace ? 'File' : 'Article')).trim() || (isWorkspace ? 'File' : 'Article'),
        optional: Boolean(r.optional),
        paid: Boolean(r.paid),
        completed: Boolean(r.completed)
      }
    })
}

function normalizeModulesInput(rawModules) {
  let arr = rawModules
  if (typeof rawModules === 'string' && rawModules.trim()) {
    const parsed = safeParseToolArguments(rawModules)
    if (parsed.ok && Array.isArray(parsed.args)) {
      arr = parsed.args
    } else if (parsed.ok && Array.isArray(parsed.args?.modules)) {
      arr = parsed.args.modules
    } else {
      return { modules: [], modulesParseError: parsed.error || 'Format array modules tidak valid.' }
    }
  }
  if (!Array.isArray(arr)) {
    return { modules: [], modulesParseError: null }
  }

  const deduped = []
  const byTitleKey = new Map()

  for (const m of arr) {
    if (!m || typeof m !== 'object') continue
    const title = String(m.title || m.name || '').trim()
    if (!title) continue
    const key = title.toLowerCase()
    const normalized = {
      title,
      group: String(m.group || m.category || m.cluster || '').trim(),
      level: String(m.level || 'Inti').trim(),
      mastery: ['PEMULA', 'MENENGAH', 'MAHIR', 'BELUM DIUJI'].includes(
        String(m.mastery || '').toUpperCase()
      )
        ? String(m.mastery).toUpperCase()
        : 'PEMULA',
      description: String(m.description || '').trim(),
      references: normalizeReferencesList(m.references),
      links: normalizeStringList(m.links),
      prerequisites: normalizeStringList(m.prerequisites)
    }

    if (byTitleKey.has(key)) {
      const existing = byTitleKey.get(key)
      if (!existing.group && normalized.group) existing.group = normalized.group
      if (!existing.description && normalized.description) existing.description = normalized.description
      if (normalized.references.length > 0 && existing.references.length === 0) {
        existing.references = normalized.references
      }
      const linkSet = new Set(existing.links.map((l) => l.toLowerCase()))
      for (const l of normalized.links) {
        if (!linkSet.has(l.toLowerCase())) {
          existing.links.push(l)
          linkSet.add(l.toLowerCase())
        }
      }
      const prereqSet = new Set(existing.prerequisites.map((p) => p.toLowerCase()))
      for (const p of normalized.prerequisites) {
        if (!prereqSet.has(p.toLowerCase())) {
          existing.prerequisites.push(p)
          prereqSet.add(p.toLowerCase())
        }
      }
    } else {
      byTitleKey.set(key, normalized)
      deduped.push(normalized)
    }
  }

  return { modules: deduped, modulesParseError: null }
}

export function normalizeProposedPlan(args = {}) {
  const { modules, modulesParseError } = normalizeModulesInput(args.modules)
  return {
    fieldName: String(args.field_name || args.fieldName || args.topic_name || 'Topik Baru').trim(),
    seConnection: String(args.se_connection || args.seConnection || '').trim(),
    focusSummary: String(args.focus_summary || args.focusSummary || '').trim(),
    baselineSummary: String(args.baseline_summary || args.baselineSummary || '').trim(),
    modules,
    ...(modulesParseError ? { modulesParseError } : {})
  }
}

/**
 * Menggabungkan batch modul baru ke rancangan roadmap yang sedang disusun secara inkremental.
 */
export function mergeRoadmapPlans(existingPlan, incomingPlan) {
  if (!existingPlan || !Array.isArray(existingPlan.modules)) {
    return incomingPlan
  }
  const combinedRaw = [...existingPlan.modules, ...(Array.isArray(incomingPlan?.modules) ? incomingPlan.modules : [])]
  const { modules } = normalizeModulesInput(combinedRaw)
  return {
    fieldName:
      (incomingPlan?.fieldName && incomingPlan.fieldName !== 'Topik Baru'
        ? incomingPlan.fieldName
        : existingPlan.fieldName) || 'Topik Baru',
    seConnection: incomingPlan?.seConnection || existingPlan.seConnection || '',
    focusSummary: incomingPlan?.focusSummary || existingPlan.focusSummary || '',
    baselineSummary: incomingPlan?.baselineSummary || existingPlan.baselineSummary || '',
    modules
  }
}

/**
 * Memvalidasi kelengkapan node (sesuai batas minNodes) dan pengelompokan tematik rencana roadmap.
 */
export function validateRoadmapPlan(plan, { minNodes = MIN_ROADMAP_NODES } = {}) {
  const modules = Array.isArray(plan?.modules) ? plan.modules : []
  const moduleCount = modules.length

  const normalizeLookupKey = (val) =>
    String(val || '')
      .trim()
      .replace(/^\d+[.)\s-]+/, '')
      .toLowerCase()

  const titleKeySet = new Set()
  for (const m of modules) {
    const exact = String(m?.title || '').trim().toLowerCase()
    const clean = normalizeLookupKey(m?.title)
    if (exact) titleKeySet.add(exact)
    if (clean) titleKeySet.add(clean)
  }

  const resolveKey = (raw) => {
    const exact = String(raw || '').trim().toLowerCase()
    if (exact && titleKeySet.has(exact)) return exact
    const clean = normalizeLookupKey(raw)
    if (clean && titleKeySet.has(clean)) return clean
    return ''
  }

  const outMap = new Map()
  let explicitEdgeCount = 0

  for (const m of modules) {
    const srcKey = String(m?.title || '').trim().toLowerCase()
    if (!srcKey) continue
    for (const t of m.links || []) {
      const dstKey = resolveKey(t)
      if (dstKey && dstKey !== srcKey) {
        explicitEdgeCount += 1
        if (!outMap.has(srcKey)) outMap.set(srcKey, new Set())
        outMap.get(srcKey).add(dstKey)
      }
    }
    for (const p of m.prerequisites || []) {
      const pKey = resolveKey(p)
      if (pKey && pKey !== srcKey) {
        explicitEdgeCount += 1
        if (!outMap.has(pKey)) outMap.set(pKey, new Set())
        outMap.get(pKey).add(srcKey)
      }
    }
  }

  const fanOutCount = [...outMap.values()].filter((targets) => targets.size >= 2).length
  const groupNames = new Set(
    modules.map((m) => String(m?.group || '').trim().toLowerCase()).filter(Boolean)
  )
  const groupedCount = modules.filter((m) => String(m?.group || '').trim().length > 0).length

  const needsMoreNodes = moduleCount < Math.max(1, Number(minNodes) || MIN_ROADMAP_NODES)
  const needsBranchingDag = false
  const needsGrouping =
    moduleCount >= 3 &&
    groupedCount < Math.floor(moduleCount * MIN_ROADMAP_GROUP_COVERAGE)

  return {
    valid: !needsMoreNodes && !needsBranchingDag && !needsGrouping,
    needsMoreNodes,
    needsBranchingDag,
    needsGrouping,
    stats: {
      moduleCount,
      minNodes,
      remainingNodes: Math.max(0, minNodes - moduleCount),
      explicitEdgeCount,
      fanOutCount,
      uniqueGroupCount: groupNames.size,
      groupedCount
    }
  }
}

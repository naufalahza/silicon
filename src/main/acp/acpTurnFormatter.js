export function extractTextFromUpdateChunk(update) {
  if (!update) return ''
  if (typeof update.text === 'string') return update.text
  const content = update.content
  if (typeof content === 'string') return content
  if (content && typeof content === 'object') {
    if (typeof content.text === 'string') return content.text
    if (Array.isArray(content)) {
      return content.map((c) => (typeof c === 'string' ? c : c?.text || '')).join('')
    }
  }
  return ''
}

export function sanitizeAcpText(val, maxLen = 160) {
  if (val === null || val === undefined) return ''
  let str = typeof val === 'string' ? val : JSON.stringify(val)
  str = String(str || '').replace(/\s+/g, ' ').trim()
  if (!str) return ''
  if (/FR-\d{2}-\d{2}/i.test(str) || /(TEACHING|RESEARCH|CODING|EVALUATION)_AGENT/i.test(str)) return ''
  if (/\.silicon(?:[/\\]|$)/i.test(str)) return ''
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str
}

export function formatAcpToolDetail(update) {
  const locations = Array.isArray(update?.locations) ? update.locations : []
  const firstPath = locations.find((l) => l?.path || typeof l === 'string')
  if (firstPath) {
    const rawP = typeof firstPath === 'string' ? firstPath : firstPath.path
    if (rawP && !String(rawP).toLowerCase().includes('.silicon')) {
      return String(rawP).split(/[/\\]/).slice(-2).join('/')
    }
  }
  const rawInput = update?.rawInput && typeof update.rawInput === 'object' ? update.rawInput : null
  if (rawInput) {
    const candidate =
      rawInput.path ||
      rawInput.file_path ||
      rawInput.relative_path ||
      rawInput.query ||
      rawInput.command ||
      rawInput.url ||
      ''
    if (candidate && !String(candidate).toLowerCase().includes('.silicon')) {
      return sanitizeAcpText(candidate, 64)
    }
  }
  if (update?.kind && typeof update.kind === 'string' && update.kind !== 'other') {
    return sanitizeAcpText(update.kind, 40)
  }
  return ''
}

export function summarizeAcpToolInput(update) {
  const parts = []
  const locations = Array.isArray(update?.locations) ? update.locations : []
  const locPaths = locations
    .map((l) => (typeof l === 'string' ? l : l?.path))
    .filter((p) => p && !String(p).toLowerCase().includes('.silicon'))
    .slice(0, 2)
    .map((p) => String(p).split(/[/\\]/).slice(-2).join('/'))
  if (locPaths.length > 0) parts.push(`path: ${locPaths.join(', ')}`)

  const rawInput = update?.rawInput && typeof update.rawInput === 'object' ? update.rawInput : null
  if (rawInput) {
    const priorityKeys = [
      'query',
      'path',
      'file_path',
      'relative_path',
      'command',
      'url',
      'pattern',
      'field_name',
      'title',
      'kind'
    ]
    for (const k of priorityKeys) {
      if (rawInput[k] !== undefined && rawInput[k] !== null && rawInput[k] !== '') {
        const clean = sanitizeAcpText(rawInput[k], 90)
        if (clean && !parts.some((p) => p.includes(clean))) parts.push(`${k}: ${clean}`)
      }
      if (parts.length >= 2) break
    }
    if (parts.length === 0) {
      for (const [k, v] of Object.entries(rawInput).slice(0, 3)) {
        if (v === undefined || v === null || v === '') continue
        const clean = sanitizeAcpText(v, 70)
        if (clean) parts.push(`${k}: ${clean}`)
      }
    }
  } else if (typeof update?.rawInput === 'string') {
    const clean = sanitizeAcpText(update.rawInput, 120)
    if (clean) parts.push(clean)
  }
  return parts.join(' · ')
}

export function summarizeAcpToolOutput(update) {
  const contentArr = Array.isArray(update?.content) ? update.content : []
  const textPieces = []
  for (const item of contentArr) {
    const txt = typeof item === 'string' ? item : item?.text || item?.content?.text || ''
    if (txt) textPieces.push(String(txt))
  }
  if (textPieces.length > 0) {
    const clean = sanitizeAcpText(textPieces.join(' '), 180)
    if (clean) return clean
  }
  const out = update?.rawOutput
  if (out === undefined || out === null) return ''
  if (typeof out === 'string') return sanitizeAcpText(out, 180)
  if (typeof out === 'object') {
    if (out.error) return sanitizeAcpText(out.error, 180)
    if (out.message) return sanitizeAcpText(out.message, 180)
    if (out.summary) return sanitizeAcpText(out.summary, 180)
    if (typeof out.resultCount === 'number') return `${out.resultCount} hasil ditemukan`
    if (Array.isArray(out.items)) return `${out.items.length} item ditemukan`
    return sanitizeAcpText(out, 160)
  }
  return sanitizeAcpText(String(out), 160)
}

export function mergeUsageMetrics(currentUsage, rawUsage) {
  if (!rawUsage || typeof rawUsage !== 'object') return currentUsage
  const used = Number(rawUsage.used ?? rawUsage.totalTokens ?? rawUsage.total_tokens)
  const size = Number(rawUsage.size ?? rawUsage.contextWindow ?? rawUsage.maxTokens)
  const input = Number(
    rawUsage.inputTokens ?? rawUsage.input_tokens ?? rawUsage.promptTokens ?? rawUsage.prompt_tokens
  )
  const output = Number(
    rawUsage.outputTokens ??
      rawUsage.output_tokens ??
      rawUsage.completionTokens ??
      rawUsage.completion_tokens
  )
  const cached = Number(rawUsage.cachedReadTokens ?? rawUsage.cached_read_tokens ?? 0)
  const next = { ...(currentUsage || {}) }
  if (Number.isFinite(input) && input >= 0) {
    next.promptTokens = input + (Number.isFinite(cached) && cached > 0 ? cached : 0)
  }
  if (Number.isFinite(output) && output >= 0) next.completionTokens = output
  if (Number.isFinite(used) && used >= 0) {
    next.totalTokens = used
  } else if (Number.isFinite(next.promptTokens) || Number.isFinite(next.completionTokens)) {
    next.totalTokens = (next.promptTokens || 0) + (next.completionTokens || 0)
  }
  if (Number.isFinite(size) && size > 0) next.maxTokens = size
  return Object.keys(next).length > 0 ? next : currentUsage
}

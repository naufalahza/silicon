import { posix } from 'path'

const NON_NOTE_OR_EXPLICIT_EXT_RE = /\.(?:md|markdown)$/i

function unquoteYamlScalarSinglePass(raw) {
  const trimmed = String(raw || '').trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\([\\nrt"])/g, (_m, ch) => {
      if (ch === 'n') return '\n'
      if (ch === 'r') return '\r'
      if (ch === 't') return '\t'
      return ch
    })
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'")
  }
  return trimmed
}

function splitInlineYamlArray(rawInner = '') {
  const items = []
  let current = ''
  let quote = null
  for (let i = 0; i < rawInner.length; i += 1) {
    const ch = rawInner[i]
    if (quote) {
      if (quote === '"' && ch === '\\' && i + 1 < rawInner.length) {
        current += ch + rawInner[i + 1]
        i += 1
        continue
      }
      if (quote === "'" && ch === "'" && rawInner[i + 1] === "'") {
        current += "''"
        i += 1
        continue
      }
      if (ch === quote) {
        quote = null
      }
      current += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      current += ch
      continue
    }
    if (ch === ',') {
      const cleaned = unquoteYamlScalarSinglePass(current).trim()
      if (cleaned) items.push(cleaned)
      current = ''
      continue
    }
    current += ch
  }
  const tail = unquoteYamlScalarSinglePass(current).trim()
  if (tail) items.push(tail)
  return items
}

/**
 * Mengekstrak daftar `aliases` (termasuk `alias` tunggal) dari blok YAML frontmatter Obsidian.
 */
export function parseFrontmatterAliases(fmBlock = '') {
  const text = String(fmBlock || '')
  if (!text.trim()) return []

  const aliases = []
  const seen = new Set()
  const addAlias = (val) => {
    const clean = String(val || '').trim()
    if (!clean) return
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      aliases.push(clean)
    }
  }

  const lines = text.split(/\r?\n/)
  let inAliasesList = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const inlineArrayMatch = line.match(/^(?:aliases|alias):[ \t]*\[(.*)\][ \t]*$/i)
    if (inlineArrayMatch) {
      inAliasesList = false
      for (const item of splitInlineYamlArray(inlineArrayMatch[1])) {
        addAlias(item)
      }
      continue
    }

    const headerMatch = line.match(/^(aliases|alias):[ \t]*(.*)$/i)
    if (headerMatch) {
      const scalar = headerMatch[2].trim()
      if (!scalar) {
        inAliasesList = true
      } else {
        inAliasesList = false
        addAlias(unquoteYamlScalarSinglePass(scalar))
      }
      continue
    }

    if (inAliasesList) {
      const itemMatch = line.match(/^\s*-\s*(.+?)\s*$/)
      if (itemMatch) {
        addAlias(unquoteYamlScalarSinglePass(itemMatch[1]))
        continue
      }
      if (!/^\s/.test(line)) {
        inAliasesList = false
      }
    }
  }

  return aliases
}

function decodeUriSegmentSafe(segment = '') {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/**
 * Menormalkan target tautan internal gaya Obsidian:
 * memisahkan `#Heading` / `#^block-id`, mengabaikan URL eksternal, mendekode `%20`,
 * dan menormalkan pemisah direktori menjadi `/`.
 */
export function normalizeInternalLinkTarget(rawTarget = '') {
  let raw = String(rawTarget || '').trim()
  if (!raw) {
    return {
      raw: '',
      cleanPath: '',
      fragment: '',
      isExternal: false,
      isSameNoteOnly: false,
      isRootAnchored: false
    }
  }

  if (raw.startsWith('<') && raw.endsWith('>') && raw.length > 2) {
    raw = raw.slice(1, -1).trim()
  }

  if (/^\/\//.test(raw) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
    return {
      raw,
      cleanPath: '',
      fragment: '',
      isExternal: true,
      isSameNoteOnly: false,
      isRootAnchored: false
    }
  }

  const hashIdx = raw.indexOf('#')
  const rawBeforeHash = hashIdx !== -1 ? raw.slice(0, hashIdx) : raw
  const rawFragment = hashIdx !== -1 ? raw.slice(hashIdx + 1) : ''

  const queryIdx = rawBeforeHash.indexOf('?')
  const rawPathPart = (queryIdx !== -1 ? rawBeforeHash.slice(0, queryIdx) : rawBeforeHash).trim()
  const fragment = decodeUriSegmentSafe(rawFragment.trim())

  if (!rawPathPart && fragment) {
    return {
      raw,
      cleanPath: '',
      fragment,
      isExternal: false,
      isSameNoteOnly: true,
      isRootAnchored: false
    }
  }

  const normalizedSlashes = rawPathPart.replace(/\\/g, '/')
  const isRootAnchored = normalizedSlashes.startsWith('/')
  const cleanPath = normalizedSlashes
    .split('/')
    .map((seg) => decodeUriSegmentSafe(seg))
    .join('/')
    .replace(/\/{2,}/g, '/')
    .replace(/\/+$/, '')

  return {
    raw,
    cleanPath,
    fragment,
    isExternal: false,
    isSameNoteOnly: false,
    isRootAnchored
  }
}

/**
 * Menghapus blok kode (``` / ~~~), math block ($$...$$), dan inline code (`...`)
 * agar contoh sintaks tautan di dalam kode tidak menghasilkan edge palsu pada graf.
 */
export function stripCodeForLinkExtraction(markdownBody = '') {
  const src = String(markdownBody || '').replace(/\r\n/g, '\n')
  if (!src) return ''

  const lines = src.split('\n')
  const outLines = []
  let activeFenceChar = ''
  let activeFenceLen = 0

  for (const line of lines) {
    const trimmed = line.trimStart()
    if (!activeFenceChar) {
      const openMatch = trimmed.match(/^(`{3,}|~{3,})/)
      if (openMatch) {
        activeFenceChar = openMatch[1][0]
        activeFenceLen = openMatch[1].length
        outLines.push('')
        continue
      }
      outLines.push(line)
    } else {
      const closeRe = new RegExp(`^${activeFenceChar}{${activeFenceLen},}\\s*$`)
      if (closeRe.test(trimmed)) {
        activeFenceChar = ''
        activeFenceLen = 0
      }
      outLines.push('')
    }
  }

  let text = outLines.join('\n')

  // Hapus inline code spans dengan mempertahankan jumlah backtick pembuka-penutup
  let cleaned = ''
  let i = 0
  while (i < text.length) {
    if (text[i] === '`') {
      let ticks = 1
      while (i + ticks < text.length && text[i + ticks] === '`') ticks += 1
      const fence = '`'.repeat(ticks)
      const closeIdx = text.indexOf(fence, i + ticks)
      if (closeIdx !== -1 && !text.slice(i + ticks, closeIdx).includes('\n')) {
        cleaned += ' '
        i = closeIdx + ticks
        continue
      }
      cleaned += fence
      i += ticks
      continue
    }
    cleaned += text[i]
    i += 1
  }

  return cleaned
}

function normalizeRefKey(key = '') {
  return String(key || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

function parseMarkdownDestAt(src, startIdx) {
  const len = src.length
  let pos = startIdx
  while (pos < len && (src[pos] === ' ' || src[pos] === '\t')) pos += 1
  if (pos >= len) return null

  if (src[pos] === '<') {
    const endAngle = src.indexOf('>', pos + 1)
    if (endAngle === -1 || src.slice(pos + 1, endAngle).includes('\n')) return null
    let after = endAngle + 1
    while (after < len && (src[after] === ' ' || src[after] === '\t')) after += 1
    if (after < len && (src[after] === '"' || src[after] === "'")) {
      const q = src[after]
      const closeParen = src.indexOf(')', after + 1)
      if (closeParen === -1) return null
      // Pastikan title tertutup sebelum )
      const between = src.slice(after + 1, closeParen)
      if (!between.includes(q)) return null
      return { href: src.slice(pos + 1, endAngle).trim(), endPos: closeParen + 1 }
    }
    if (after < len && src[after] === ')') {
      return { href: src.slice(pos + 1, endAngle).trim(), endPos: after + 1 }
    }
    return null
  }

  // Tujuan tanpa `<...>`: dukung kurung seimbang dan spasi relatif satu baris sebelum `"title"` atau `)`
  let depth = 0
  let cur = pos
  while (cur < len) {
    const ch = src[cur]
    if (ch === '\n' || ch === '\r') return null
    if (ch === '\\' && cur + 1 < len) {
      cur += 2
      continue
    }
    if (depth === 0 && (ch === ' ' || ch === '\t')) {
      let next = cur
      while (next < len && (src[next] === ' ' || src[next] === '\t')) next += 1
      if (src[next] === '"' || src[next] === "'") {
        const q = src[next]
        let tCur = next + 1
        while (tCur < len && src[tCur] !== '\n') {
          if (src[tCur] === '\\' && tCur + 1 < len) {
            tCur += 2
            continue
          }
          if (src[tCur] === q) {
            let afterT = tCur + 1
            while (afterT < len && (src[afterT] === ' ' || src[afterT] === '\t')) afterT += 1
            if (src[afterT] === ')') {
              return { href: src.slice(pos, cur).trim(), endPos: afterT + 1 }
            }
            break
          }
          tCur += 1
        }
      }
    }
    if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      if (depth === 0) {
        const raw = src.slice(pos, cur).trim()
        if (!raw) return null
        return { href: raw, endPos: cur + 1 }
      }
      depth -= 1
    }
    cur += 1
  }
  return null
}

function findMatchingBracket(src, openIdx) {
  let depth = 0
  for (let i = openIdx; i < src.length; i += 1) {
    const ch = src[i]
    if (ch === '\\' && i + 1 < src.length) {
      i += 1
      continue
    }
    if (ch === '\n') {
      // Izinkan multi-baris singkat dalam satu paragraf, hentikan di baris kosong
      if (src[i + 1] === '\n') return -1
    }
    if (ch === '[') depth += 1
    else if (ch === ']') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function splitUnescapedPipe(inner = '') {
  const pipeIdx = inner.indexOf('|')
  if (pipeIdx !== -1) {
    return {
      target: inner.slice(0, pipeIdx).replace(/\\$/, '').trim(),
      alias: inner.slice(pipeIdx + 1).trim()
    }
  }
  return { target: inner.trim(), alias: '' }
}

function isLikelyNoteEmbedTarget(rawTarget = '') {
  const norm = normalizeInternalLinkTarget(rawTarget)
  if (!norm.cleanPath || norm.isExternal || norm.isSameNoteOnly) return false
  const base = posix.basename(norm.cleanPath)
  if (NON_NOTE_OR_EXPLICIT_EXT_RE.test(base)) return true
  // Ekstensi media/berkas eksplisit seperti .png, .pdf, .mp4 tidak dianggap link catatan
  return !/\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico|pdf|mp3|wav|ogg|m4a|flac|aac|mp4|webm|mov|ogv|zip|exe)$/i.test(
    base
  )
}

/**
 * Mengekstrak seluruh target tautan internal lintas-catatan dari body Markdown:
 * - Wikilinks (`[[Target]]`, `[[Target|Alias]]`, `[[Target#Heading]]`, `[[Target#^block]]`, `[[Target\|Alias]]`)
 * - Note embeds (`![[Note]]`, `![label](path/to/Note.md)`)
 * - Markdown inline links (`[label](path/to/Note.md)`, `[label](<path with spaces.md>)`, `[label](Note)`)
 * - Markdown reference links (`[label][ref]`, `[label][]`, `[ref]` dengan `[ref]: path/to/Note.md`)
 */
export function parseMarkdownLinkTargetsFromBody(markdownBody = '') {
  const cleaned = stripCodeForLinkExtraction(markdownBody)
  if (!cleaned) return []

  const results = []
  const seen = new Set()
  const addTarget = (rawTarget) => {
    const norm = normalizeInternalLinkTarget(rawTarget)
    if (!norm.cleanPath || norm.isExternal || norm.isSameNoteOnly) return
    const key = norm.raw
    if (!seen.has(key)) {
      seen.add(key)
      results.push(norm.raw)
    }
  }

  // 1. Kumpulkan definisi tautan referensi Markdown `[ref]: href` (bukan `[^footnote]:`)
  const refMap = Object.create(null)
  for (const line of cleaned.split('\n')) {
    const defMatch = line.match(/^\s{0,3}\[(?!\^)([^\]\n]+)\]:[ \t]+(.+?)\s*$/)
    if (!defMatch) continue
    const refKey = normalizeRefKey(defMatch[1])
    if (!refKey || Object.prototype.hasOwnProperty.call(refMap, refKey)) continue
    let rhs = defMatch[2].trim()
    let href = ''
    if (rhs.startsWith('<')) {
      const endA = rhs.indexOf('>')
      if (endA > 1) href = rhs.slice(1, endA).trim()
    } else {
      const spaceIdx = rhs.search(/[ \t]/)
      href = (spaceIdx !== -1 ? rhs.slice(0, spaceIdx) : rhs).trim()
    }
    if (href) {
      refMap[refKey] = href
    }
  }

  // 2. Scan wikilinks dan Markdown links secara berurutan
  let i = 0
  while (i < cleaned.length) {
    if (cleaned[i] === '\\' && i + 1 < cleaned.length) {
      i += 2
      continue
    }

    const isBang = cleaned[i] === '!' && cleaned[i + 1] === '['
    const bracketPos = isBang ? i + 1 : cleaned[i] === '[' ? i : -1
    if (bracketPos === -1) {
      i += 1
      continue
    }

    // Wikilink `[[...]]` atau embed catatan `![[...]]`
    if (cleaned[bracketPos + 1] === '[') {
      const closeWiki = cleaned.indexOf(']]', bracketPos + 2)
      if (closeWiki !== -1 && !cleaned.slice(bracketPos + 2, closeWiki).includes('\n')) {
        const inner = cleaned.slice(bracketPos + 2, closeWiki)
        const { target } = splitUnescapedPipe(inner)
        if (target && (!isBang || isLikelyNoteEmbedTarget(target))) {
          addTarget(target)
        }
        i = closeWiki + 2
        continue
      }
    }

    // Lewati footnote `[^...]`
    if (cleaned[bracketPos + 1] === '^') {
      i = bracketPos + 2
      continue
    }

    const labelEnd = findMatchingBracket(cleaned, bracketPos)
    if (labelEnd === -1) {
      i = bracketPos + 1
      continue
    }

    // Abaikan baris definisi `[ref]: ...`
    if (!isBang && cleaned[labelEnd + 1] === ':') {
      i = labelEnd + 2
      continue
    }

    const labelText = cleaned.slice(bracketPos + 1, labelEnd)

    // Inline link `[label](dest)` atau embed `![alt](note.md)`
    if (cleaned[labelEnd + 1] === '(') {
      const parsedDest = parseMarkdownDestAt(cleaned, labelEnd + 2)
      if (parsedDest) {
        if (!isBang || NON_NOTE_OR_EXPLICIT_EXT_RE.test(normalizeInternalLinkTarget(parsedDest.href).cleanPath)) {
          addTarget(parsedDest.href)
        }
        i = parsedDest.endPos
        continue
      }
    }

    // Full / collapsed reference link `[label][ref]` atau `[label][]`
    if (cleaned[labelEnd + 1] === '[') {
      const refEnd = findMatchingBracket(cleaned, labelEnd + 1)
      if (refEnd !== -1) {
        const refRaw = cleaned.slice(labelEnd + 2, refEnd).trim() || labelText
        const refObj = refMap[normalizeRefKey(refRaw)]
        if (refObj && (!isBang || NON_NOTE_OR_EXPLICIT_EXT_RE.test(normalizeInternalLinkTarget(refObj).cleanPath))) {
          addTarget(refObj)
        }
        i = refEnd + 1
        continue
      }
    }

    // Shortcut reference link `[ref]`
    if (!isBang) {
      const shortcutHref = refMap[normalizeRefKey(labelText)]
      if (shortcutHref) {
        addTarget(shortcutHref)
        i = labelEnd + 1
        continue
      }
    }

    i = bracketPos + 1
  }

  return results
}

function addCandidateToMap(map, key, node) {
  if (!key) return
  let list = map.get(key)
  if (!list) {
    list = []
    map.set(key, list)
  }
  if (!list.includes(node)) {
    list.push(node)
  }
}

function pickBestCandidate(candidates, sourceNode) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null
  if (candidates.length === 1) return candidates[0]

  const sourceRel = String(sourceNode?.relativePath || '').replace(/\\/g, '/').toLowerCase()
  const sourceDir = sourceRel.includes('/') ? posix.dirname(sourceRel) : ''
  const sourceField = String(sourceNode?.field || '').trim().toLowerCase()

  let best = candidates[0]
  let bestScore = -1

  for (const cand of candidates) {
    if (sourceNode && cand === sourceNode) continue
    const candRel = String(cand.relativePath || '').replace(/\\/g, '/').toLowerCase()
    const candDir = candRel.includes('/') ? posix.dirname(candRel) : ''
    let score = 0

    if (sourceDir && candDir === sourceDir) {
      score += 1000
    } else if (sourceDir && candDir) {
      const sParts = sourceDir.split('/')
      const cParts = candDir.split('/')
      let common = 0
      while (common < sParts.length && common < cParts.length && sParts[common] === cParts[common]) {
        common += 1
      }
      score += common * 50
    }

    if (sourceField && String(cand.field || '').trim().toLowerCase() === sourceField) {
      score += 100
    }

    // Lebih pendek relativePath mendapat skor lebih tinggi untuk tie-breaker
    score -= candRel.length * 0.01

    if (score > bestScore) {
      bestScore = score
      best = cand
    }
  }

  return best
}

/**
 * Membangun indeks pencarian cepat untuk resolusi tautan internal ala Obsidian.
 */
export function buildNoteLinkLookup(nodes = []) {
  const byRelPathLower = new Map()
  const byRelNoExtLower = new Map()
  const byBaseWithExtLower = new Map()
  const byBaseNoExtLower = new Map()
  const byTitleLower = new Map()
  const byAliasLower = new Map()
  const normalizedNodes = []

  for (const node of nodes) {
    if (!node) continue
    const rel = String(node.relativePath || node.fileName || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
    const relLower = rel.toLowerCase()
    const relNoExtLower = relLower.replace(/\.(?:md|markdown)$/i, '')
    const baseWithExt = posix.basename(relLower)
    const baseNoExt = baseWithExt.replace(/\.(?:md|markdown)$/i, '')
    const titleLower = String(node.title || '').trim().toLowerCase()

    if (relLower && !byRelPathLower.has(relLower)) {
      byRelPathLower.set(relLower, node)
    }
    if (relNoExtLower && !byRelNoExtLower.has(relNoExtLower)) {
      byRelNoExtLower.set(relNoExtLower, node)
    }
    addCandidateToMap(byBaseWithExtLower, baseWithExt, node)
    addCandidateToMap(byBaseNoExtLower, baseNoExt, node)
    if (titleLower) {
      addCandidateToMap(byTitleLower, titleLower, node)
    }
    for (const alias of Array.isArray(node.aliases) ? node.aliases : []) {
      const aliasLower = String(alias || '').trim().toLowerCase()
      if (aliasLower) {
        addCandidateToMap(byAliasLower, aliasLower, node)
      }
    }

    normalizedNodes.push({
      node,
      relLower,
      relNoExtLower
    })
  }

  return {
    byRelPathLower,
    byRelNoExtLower,
    byBaseWithExtLower,
    byBaseNoExtLower,
    byTitleLower,
    byAliasLower,
    normalizedNodes
  }
}

/**
 * Menyelesaikan target tautan dari `sourceNodeOrRelPath` mengikuti prioritas resolusi Obsidian:
 * 1. Relatif terhadap direktori file sumber (`./`, `../`, subfolder)
 * 2. Relatif terhadap akar vault/workspace (`Part-I-Foundations/.../4.1.md`, atau `/...`)
 * 3. Kecocokan akhiran path (`Chapter-04/4.1`)
 * 4. Kecocokan nama file (dengan/tanpa `.md`)
 * 5. Kecocokan `title` frontmatter
 * 6. Kecocokan `aliases` frontmatter
 */
export function resolveNoteTarget(sourceNodeOrRelPath, rawTarget, lookup) {
  if (!lookup || !rawTarget) return null
  const norm = normalizeInternalLinkTarget(rawTarget)
  if (!norm.cleanPath || norm.isExternal || norm.isSameNoteOnly) return null

  const sourceNode =
    typeof sourceNodeOrRelPath === 'string'
      ? { relativePath: sourceNodeOrRelPath }
      : sourceNodeOrRelPath || {}
  const sourceRel = String(sourceNode.relativePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
  const sourceDir = sourceRel.includes('/') ? posix.dirname(sourceRel) : ''

  const cleanNoLeadingSlash = norm.cleanPath.replace(/^\/+/, '')
  if (!cleanNoLeadingSlash) return null

  const lookupExactRel = (relCandidate) => {
    const key = String(relCandidate || '').toLowerCase()
    if (!key) return null
    return lookup.byRelPathLower.get(key) || lookup.byRelNoExtLower.get(key) || null
  }

  // 1. Relatif terhadap direktori file sumber (kecuali dimulai dengan `/`)
  if (!norm.isRootAnchored) {
    const joined = sourceDir ? `${sourceDir}/${cleanNoLeadingSlash}` : cleanNoLeadingSlash
    const normalizedRel = posix.normalize(joined).replace(/^\/+/, '')
    if (normalizedRel && normalizedRel !== '..' && !normalizedRel.startsWith('../')) {
      const hit = lookupExactRel(normalizedRel)
      if (hit) return hit
    }
  }

  // 2. Relatif terhadap akar workspace / vault
  const rootNormalized = posix.normalize(cleanNoLeadingSlash).replace(/^\/+/, '')
  if (rootNormalized && rootNormalized !== '..' && !rootNormalized.startsWith('../')) {
    const rootHit = lookupExactRel(rootNormalized)
    if (rootHit) return rootHit
  }

  // 3. Kecocokan akhiran path (mis. `Chapter-04/4.1` atau `../Chapter-04/4.1`)
  const strippedDotPrefix = rootNormalized.replace(/^(?:\.\.\/)+/, '')
  if (strippedDotPrefix.includes('/')) {
    const suffixLower = `/${strippedDotPrefix.toLowerCase()}`
    const suffixMatches = []
    for (const entry of lookup.normalizedNodes) {
      if (entry.relLower.endsWith(suffixLower) || entry.relNoExtLower.endsWith(suffixLower)) {
        suffixMatches.push(entry.node)
      }
    }
    const suffixHit = pickBestCandidate(suffixMatches, sourceNode)
    if (suffixHit) return suffixHit
  }

  const keyLower = strippedDotPrefix.toLowerCase()
  const keyNoExtLower = keyLower.replace(/\.(?:md|markdown)$/i, '')

  // 4. Kecocokan nama berkas (dengan atau tanpa ekstensi `.md`)
  if (!strippedDotPrefix.includes('/')) {
    const baseHit =
      pickBestCandidate(lookup.byBaseWithExtLower.get(keyLower), sourceNode) ||
      pickBestCandidate(lookup.byBaseNoExtLower.get(keyNoExtLower), sourceNode)
    if (baseHit) return baseHit
  }

  // 5. Kecocokan judul catatan (frontmatter `title`)
  const titleHit =
    pickBestCandidate(lookup.byTitleLower.get(keyLower), sourceNode) ||
    pickBestCandidate(lookup.byTitleLower.get(keyNoExtLower), sourceNode)
  if (titleHit) return titleHit

  // 6. Kecocokan `aliases` di frontmatter
  const aliasHit =
    pickBestCandidate(lookup.byAliasLower.get(keyLower), sourceNode) ||
    pickBestCandidate(lookup.byAliasLower.get(keyNoExtLower), sourceNode)
  if (aliasHit) return aliasHit

  return null
}

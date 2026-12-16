/**
 * Parser & helper YAML ringan (zero-dependency) dengan single-pass escape handling
 * yang aman terhadap perintah LaTeX (\theta, \nabla, \rho, \frac, \text, dll.).
 */

const FORBIDDEN_YAML_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function isForbiddenYamlKey(key) {
  return FORBIDDEN_YAML_KEYS.has(String(key ?? ''))
}

export function unquoteYaml(val) {
  const s = String(val ?? '').trim()
  if (!s || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const inner = s.slice(1, -1)
    if (s.startsWith("'")) {
      return inner.replace(/''/g, "'")
    }
    return inner.replace(/\\(\\|"|n|r|t|b|f|\/|u[0-9a-fA-F]{4})/g, (match, esc) => {
      switch (esc) {
        case '\\':
          return '\\'
        case '"':
          return '"'
        case 'n':
          return '\n'
        case 'r':
          return '\r'
        case 't':
          return '\t'
        case 'b':
          return '\b'
        case 'f':
          return '\f'
        case '/':
          return '/'
        default:
          if (esc.startsWith('u')) {
            return String.fromCharCode(parseInt(esc.slice(1), 16))
          }
          return match
      }
    })
  }
  return s
}

export function stripInlineYamlComment(valStr) {
  const s = String(valStr || '')
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\' && inDouble) {
      i += 1
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(s[i - 1]))) {
      return s.slice(0, i).trim()
    }
  }
  return s.trim()
}

export function splitInlineYamlArray(rawInner = '') {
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
      const cleaned = current.trim()
      if (cleaned) items.push(parseYamlScalar(cleaned))
      current = ''
      continue
    }
    current += ch
  }
  const tail = current.trim()
  if (tail) items.push(parseYamlScalar(tail))
  return items
}

export function parseYamlScalar(rawVal) {
  const s = stripInlineYamlComment(rawVal)
  if (!s || s === 'null' || s === '~') return null
  if (s === 'true') return true
  if (s === 'false') return false
  if (s === '[]') return []
  if (s === '{}') return {}
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return unquoteYaml(s)
  }
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim()
    return inner ? splitInlineYamlArray(inner) : []
  }
  if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) {
    const n = Number(s)
    if (Number.isFinite(n)) return n
  }
  return s
}

export function escapeYamlScalar(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  const str = String(value)
  if (!str) return '""'
  if (
    str.includes('\n') ||
    str.includes('\r') ||
    str.includes('\t') ||
    str.includes('\\') ||
    /[:#[\]{}&*!|>'"%@`,?]/.test(str) ||
    /^\s|\s$/.test(str) ||
    /^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(str) ||
    str.startsWith('-')
  ) {
    return `"${str
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n')
      .replace(/\t/g, '\\t')}"`
  }
  return str
}

export function indentBlock(text, spaces = 2) {
  const prefix = ' '.repeat(spaces)
  const normalized = String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\n+$/, '')
  if (!normalized) return `${prefix}`
  return normalized
    .split('\n')
    .map((line) => (line.length > 0 ? `${prefix}${line}` : ''))
    .join('\n')
}

export function readYamlBlockScalar(lines, startIdx, parentIndent, style = '|') {
  const collected = []
  let blockIndent = null
  let idx = startIdx

  while (idx < lines.length) {
    const line = lines[idx]
    if (!line.trim()) {
      collected.push('')
      idx += 1
      continue
    }
    const leadingSpaces = line.match(/^(\s*)/)[1].length
    if (leadingSpaces <= parentIndent) {
      break
    }
    if (blockIndent === null) {
      blockIndent = leadingSpaces
    }
    collected.push(line.slice(Math.min(blockIndent, leadingSpaces)))
    idx += 1
  }

  while (collected.length > 0 && collected[collected.length - 1] === '') {
    collected.pop()
  }

  let text = collected.join('\n')
  if (style.startsWith('>')) {
    text = collected
      .map((l) => (l === '' ? '\n\n' : l))
      .join(' ')
      .replace(/ *\n\n */g, '\n\n')
      .trim()
  }

  return {
    text,
    nextIndex: idx
  }
}

export function splitYamlKeyValue(trimmedLine) {
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < trimmedLine.length; i++) {
    const ch = trimmedLine[i]
    if (ch === '\\' && inDouble) {
      i += 1
      continue
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle
    else if (ch === '"' && !inSingle) inDouble = !inDouble
    else if (ch === ':' && !inSingle && !inDouble) {
      const next = trimmedLine[i + 1]
      if (next === undefined || /\s/.test(next)) {
        const rawKey = trimmedLine.slice(0, i).trim()
        if (!rawKey) return null
        const key = String(unquoteYaml(rawKey) ?? rawKey)
        const rest = trimmedLine.slice(i + 1).trim()
        return { key, rest }
      }
    }
  }
  return null
}

function nextSignificantLineIndex(lines, startIdx) {
  let idx = startIdx
  while (idx < lines.length) {
    const t = lines[idx].trim()
    if (t && !t.startsWith('#')) return idx
    idx += 1
  }
  return lines.length
}

function sanitizeJsonYamlValue(val) {
  if (Array.isArray(val)) return val.map(sanitizeJsonYamlValue)
  if (val && typeof val === 'object') {
    const clean = {}
    for (const [k, v] of Object.entries(val)) {
      if (isForbiddenYamlKey(k)) continue
      clean[k] = sanitizeJsonYamlValue(v)
    }
    return clean
  }
  return val
}

/**
 * Parser YAML rekursif yang mendukung nested mappings, nested sequences, dan block scalars (`|`, `|-`, `>`, `>-`).
 */
export function parseSimpleYaml(yamlText = '') {
  const trimmedAll = String(yamlText || '').trim()
  if (!trimmedAll) return {}

  // Toleransi jika blok ditulis dalam format JSON
  if (trimmedAll.startsWith('{') || trimmedAll.startsWith('[')) {
    try {
      return sanitizeJsonYamlValue(JSON.parse(trimmedAll))
    } catch {
      // Lanjut parse sebagai YAML
    }
  }

  const lines = String(yamlText || '').replace(/\r\n/g, '\n').split('\n')

  function parseNode(startIdx, minIndent) {
    const firstIdx = nextSignificantLineIndex(lines, startIdx)
    if (firstIdx >= lines.length) return { value: null, nextIndex: firstIdx }

    const firstLine = lines[firstIdx]
    const firstIndent = firstLine.match(/^(\s*)/)[1].length
    if (firstIndent < minIndent) return { value: null, nextIndex: firstIdx }

    const trimmed = firstLine.trim()
    if (trimmed === '-' || trimmed.startsWith('- ')) {
      return parseSequence(firstIdx, firstIndent)
    }
    if (splitYamlKeyValue(trimmed)) {
      return parseMapping(firstIdx, firstIndent)
    }
    return { value: parseYamlScalar(trimmed), nextIndex: firstIdx + 1 }
  }

  function parseSequence(startIdx, seqIndent) {
    const arr = []
    let idx = startIdx

    while (idx < lines.length) {
      idx = nextSignificantLineIndex(lines, idx)
      if (idx >= lines.length) break

      const rawLine = lines[idx]
      const indent = rawLine.match(/^(\s*)/)[1].length
      if (indent < seqIndent) break
      if (indent > seqIndent) {
        idx += 1
        continue
      }

      const trimmed = rawLine.trim()
      if (trimmed !== '-' && !trimmed.startsWith('- ')) break

      const afterDash = trimmed === '-' ? '' : trimmed.slice(2)
      const afterDashTrimmed = afterDash.trim()

      if (!afterDashTrimmed) {
        const child = parseNode(idx + 1, seqIndent + 1)
        arr.push(child.value)
        idx = child.nextIndex
        continue
      }

      if (/^[|>][+-]?$/.test(afterDashTrimmed)) {
        const blk = readYamlBlockScalar(lines, idx + 1, seqIndent, afterDashTrimmed)
        arr.push(blk.text)
        idx = blk.nextIndex
        continue
      }

      const kv = splitYamlKeyValue(afterDashTrimmed)
      if (kv) {
        const itemIndent = seqIndent + 2
        const obj = {}
        const cleanRest = stripInlineYamlComment(kv.rest)

        if (/^[|>][+-]?$/.test(cleanRest)) {
          const blk = readYamlBlockScalar(lines, idx + 1, seqIndent, cleanRest)
          if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = blk.text
          idx = blk.nextIndex
        } else if (cleanRest === '') {
          const nextSig = nextSignificantLineIndex(lines, idx + 1)
          const nextIndent = nextSig < lines.length ? lines[nextSig].match(/^(\s*)/)[1].length : -1
          if (nextIndent > itemIndent) {
            const child = parseNode(nextSig, itemIndent + 1)
            if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = child.value
            idx = child.nextIndex
          } else {
            if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = null
            idx += 1
          }
        } else {
          if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = parseYamlScalar(cleanRest)
          idx += 1
        }

        // Baca properti lanjutan pada item objek yang sama (indent >= itemIndent)
        const nextSig = nextSignificantLineIndex(lines, idx)
        if (nextSig < lines.length) {
          const nextIndent = lines[nextSig].match(/^(\s*)/)[1].length
          const nextTrim = lines[nextSig].trim()
          if (nextIndent > seqIndent && !(nextTrim === '-' || nextTrim.startsWith('- '))) {
            const restMap = parseMapping(nextSig, nextIndent)
            if (restMap.value && typeof restMap.value === 'object' && !Array.isArray(restMap.value)) {
              for (const [rk, rv] of Object.entries(restMap.value)) {
                if (!isForbiddenYamlKey(rk)) {
                  obj[rk] = rv
                }
              }
            }
            idx = restMap.nextIndex
          }
        }

        arr.push(obj)
        continue
      }

      arr.push(parseYamlScalar(afterDashTrimmed))
      idx += 1
    }

    return { value: arr, nextIndex: idx }
  }

  function parseMapping(startIdx, mapIndent) {
    const obj = {}
    let idx = startIdx

    while (idx < lines.length) {
      idx = nextSignificantLineIndex(lines, idx)
      if (idx >= lines.length) break

      const rawLine = lines[idx]
      const indent = rawLine.match(/^(\s*)/)[1].length
      if (indent < mapIndent) break
      if (indent > mapIndent) {
        idx += 1
        continue
      }

      const trimmed = rawLine.trim()
      if (trimmed === '-' || trimmed.startsWith('- ')) break

      const kv = splitYamlKeyValue(trimmed)
      if (!kv) {
        idx += 1
        continue
      }

      const cleanRest = stripInlineYamlComment(kv.rest)

      if (/^[|>][+-]?$/.test(cleanRest)) {
        const blk = readYamlBlockScalar(lines, idx + 1, mapIndent, cleanRest)
        if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = blk.text
        idx = blk.nextIndex
        continue
      }

      if (cleanRest === '') {
        const nextSig = nextSignificantLineIndex(lines, idx + 1)
        if (nextSig < lines.length) {
          const nextIndent = lines[nextSig].match(/^(\s*)/)[1].length
          const nextTrim = lines[nextSig].trim()
          // YAML mengizinkan sequence berada pada indentasi yang sama dengan key-nya
          if (nextIndent > mapIndent || (nextIndent === mapIndent && (nextTrim === '-' || nextTrim.startsWith('- ')))) {
            const child = parseNode(nextSig, nextIndent)
            if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = child.value
            idx = child.nextIndex
            continue
          }
        }
        if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = null
        idx += 1
        continue
      }

      if (!isForbiddenYamlKey(kv.key)) obj[kv.key] = parseYamlScalar(cleanRest)
      idx += 1
    }

    return { value: obj, nextIndex: idx }
  }

  const root = parseNode(0, 0)
  return root.value && typeof root.value === 'object' ? root.value : {}
}

export function unquoteYamlScalarSinglePass(raw) {
  const trimmed = String(raw ?? '').trim()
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

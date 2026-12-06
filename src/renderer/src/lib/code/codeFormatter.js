import { normalizeDisplayLanguage } from './codeHighlight.js'

let prettierStandalonePromise = null
let sqlFormatterPromise = null

async function getSqlFormatter() {
  if (!sqlFormatterPromise) {
    sqlFormatterPromise = import('sql-formatter').catch((err) => {
      sqlFormatterPromise = null
      throw err
    })
  }
  return sqlFormatterPromise
}
const pluginCache = new Map()

async function getPrettier() {
  if (!prettierStandalonePromise) {
    prettierStandalonePromise = import('prettier/standalone').catch((err) => {
      prettierStandalonePromise = null
      throw err
    })
  }
  return prettierStandalonePromise
}

async function getPlugin(name) {
  if (!pluginCache.has(name)) {
    let p
    switch (name) {
      case 'babel':
        p = import('prettier/plugins/babel')
        break
      case 'estree':
        p = import('prettier/plugins/estree')
        break
      case 'typescript':
        p = import('prettier/plugins/typescript')
        break
      case 'html':
        p = import('prettier/plugins/html')
        break
      case 'postcss':
        p = import('prettier/plugins/postcss')
        break
      case 'yaml':
        p = import('prettier/plugins/yaml')
        break
      case 'markdown':
        p = import('prettier/plugins/markdown')
        break
      default:
        throw new Error(`Plugin formatter tidak dikenal: ${name}`)
    }
    const tracked = p.catch((err) => {
      if (pluginCache.get(name) === tracked) {
        pluginCache.delete(name)
      }
      throw err
    })
    pluginCache.set(name, tracked)
  }
  return pluginCache.get(name)
}

function getPrettierSpec(lang) {
  switch (lang) {
    case 'javascript':
      return { parser: 'babel', plugins: ['babel', 'estree'] }
    case 'typescript':
      return { parser: 'typescript', plugins: ['typescript', 'estree'] }
    case 'json':
      return { parser: 'json', plugins: ['babel', 'estree'] }
    case 'html':
    case 'xml':
      return { parser: 'html', plugins: ['html'] }
    case 'css':
      return { parser: 'css', plugins: ['postcss'] }
    case 'scss':
      return { parser: 'scss', plugins: ['postcss'] }
    case 'less':
      return { parser: 'less', plugins: ['postcss'] }
    case 'yaml':
      return { parser: 'yaml', plugins: ['yaml'] }
    case 'markdown':
      return { parser: 'markdown', plugins: ['markdown'] }
    default:
      return null
  }
}

/**
 * Normalisasi indentasi & spasi Python secara aman tanpa mengubah makna struktur blok.
 */
function formatPythonCode(source) {
  const lines = String(source ?? '').replace(/\r\n/g, '\n').split('\n')

  // Lacak apakah baris berada di dalam string multi-baris (''' atau """)
  const outLines = []
  let inTripleQuote = null // "'''" | '"""'
  const indentStack = [0]

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx]

    if (inTripleQuote) {
      outLines.push(rawLine.replace(/[ \t]+$/, ''))
      // Scan apakah triple quote ditutup pada baris ini
      let i = 0
      while (i < rawLine.length) {
        if (rawLine[i] === '\\') {
          i += 2
          continue
        }
        if (rawLine.slice(i, i + 3) === inTripleQuote) {
          inTripleQuote = null
          i += 3
          // Lanjut cek jika dibuka lagi di baris yang sama
          while (i < rawLine.length) {
            if (rawLine[i] === '\\') {
              i += 2
              continue
            }
            const t = rawLine.slice(i, i + 3)
            if (t === '"""' || t === "'''") {
              inTripleQuote = t
              i += 3
              break
            }
            if (rawLine[i] === '#') break
            i++
          }
          break
        }
        i++
      }
      continue
    }

    const expanded = rawLine.replace(/\t/g, '    ')
    const trimmedRight = expanded.replace(/[ \t]+$/, '')
    if (!trimmedRight.trim()) {
      outLines.push('')
      continue
    }

    const leadingMatch = trimmedRight.match(/^ */)
    const rawIndent = leadingMatch ? leadingMatch[0].length : 0
    const content = trimmedRight.slice(rawIndent)

    // Petakan indentasi mentah ke kelipatan 4 spasi secara konsisten
    let level = 0
    if (rawIndent > indentStack[indentStack.length - 1]) {
      indentStack.push(rawIndent)
      level = indentStack.length - 1
    } else {
      while (indentStack.length > 1 && rawIndent < indentStack[indentStack.length - 1]) {
        indentStack.pop()
      }
      if (rawIndent > indentStack[indentStack.length - 1]) {
        indentStack.push(rawIndent)
      }
      level = indentStack.length - 1
    }

    // Format spasi di luar literal string & komentar
    let formattedContent = ''
    let i = 0
    let parenDepth = 0
    let bracketDepth = 0
    let braceDepth = 0

    while (i < content.length) {
      const ch = content[i]

      // Komentar #
      if (ch === '#') {
        if (formattedContent && !formattedContent.endsWith(' ')) {
          formattedContent += '  '
        } else if (formattedContent.endsWith(' ') && !formattedContent.endsWith('  ') && formattedContent.trim()) {
          formattedContent += ' '
        }
        formattedContent += content.slice(i)
        break
      }

      // Triple-quoted string (termasuk prefix f/r/b/u)
      const prefixTriple = content.slice(i).match(/^(?:[fFrRbBuU]{0,2})("""|''')/)
      if (prefixTriple) {
        const delim = prefixTriple[1]
        const start = i
        i += prefixTriple[0].length
        let closed = false
        while (i < content.length) {
          if (content[i] === '\\') {
            i += 2
            continue
          }
          if (content.slice(i, i + 3) === delim) {
            i += 3
            closed = true
            break
          }
          i++
        }
        if (!closed) inTripleQuote = delim
        formattedContent += content.slice(start, i)
        continue
      }

      // Single/double quoted string (termasuk prefix f/r/b/u)
      const prefixQuote = content.slice(i).match(/^(?:[fFrRbBuU]{0,2})(["'])/)
      if (prefixQuote) {
        const delim = prefixQuote[1]
        const start = i
        i += prefixQuote[0].length
        while (i < content.length) {
          if (content[i] === '\\') {
            i += 2
            continue
          }
          if (content[i] === delim) {
            i++
            break
          }
          i++
        }
        formattedContent += content.slice(start, i)
        continue
      }

      if (ch === '(') parenDepth++
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1)
      else if (ch === '[') bracketDepth++
      else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1)
      else if (ch === '{') braceDepth++
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)

      // Hilangkan spasi berlebih setelah (, [
      if ((ch === '(' || ch === '[') && content[i + 1] === ' ') {
        formattedContent += ch
        i++
        while (content[i] === ' ') i++
        continue
      }

      // Hilangkan spasi sebelum ), ], ,
      if (ch === ' ') {
        let j = i
        while (content[j] === ' ') j++
        const nextCh = content[j]
        if (nextCh === ')' || nextCh === ']' || nextCh === ',') {
          i = j
          continue
        }
        // Runtuhkan multi-spasi internal jadi 1 spasi
        if (!formattedContent.endsWith(' ')) {
          formattedContent += ' '
        }
        i = j
        continue
      }

      // Spasi setelah koma (bila masih ada karakter setelahnya)
      if (ch === ',') {
        formattedContent = formattedContent.replace(/ +$/, '') + ','
        let j = i + 1
        while (content[j] === ' ') j++
        if (j < content.length && content[j] !== ')' && content[j] !== ']' && content[j] !== '}') {
          formattedContent += ' '
        }
        i = j
        continue
      }

      formattedContent += ch
      i++
    }

    // Hilangkan spasi sebelum titik dua penutup blok di akhir baris (mis. `def foo() :` -> `def foo():`)
    if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
      formattedContent = formattedContent.replace(/\s+:\s*$/, ':')
    }

    outLines.push(`${'    '.repeat(level)}${formattedContent.trimEnd()}`)
  }

  // Runtuhkan baris kosong berlebih (> 2 baris kosong berturut-turut) & rapikan awal/akhir
  const collapsed = []
  let emptyRun = 0
  for (const line of outLines) {
    if (line === '') {
      emptyRun++
      if (emptyRun <= 2) collapsed.push(line)
    } else {
      emptyRun = 0
      collapsed.push(line)
    }
  }
  while (collapsed.length > 0 && collapsed[0] === '') collapsed.shift()
  while (collapsed.length > 0 && collapsed[collapsed.length - 1] === '') collapsed.pop()

  return collapsed.join('\n')
}

/**
 * Formatter ringan berbasis token untuk bahasa berstruktur kurung kurawal (C, C++, Java, Go, Rust)
 */
function formatBraceLanguageCode(source, lang) {
  const indentUnit = lang === 'go' ? '\t' : '    '
  const raw = String(source ?? '').replace(/\r\n/g, '\n')

  // Tokenisasi menjadi segmen berbaris dengan kesadaran string & komentar
  const tokens = []
  let i = 0
  let cur = ''
  const flushText = () => {
    if (cur) {
      tokens.push({ type: 'code', value: cur })
      cur = ''
    }
  }

  while (i < raw.length) {
    const ch = raw[i]

    // Line comment //
    if (ch === '/' && raw[i + 1] === '/') {
      flushText()
      const nl = raw.indexOf('\n', i)
      const end = nl === -1 ? raw.length : nl
      tokens.push({ type: 'line-comment', value: raw.slice(i, end) })
      i = end
      continue
    }

    // Block comment /* ... */
    if (ch === '/' && raw[i + 1] === '*') {
      flushText()
      const close = raw.indexOf('*/', i + 2)
      const end = close === -1 ? raw.length : close + 2
      tokens.push({ type: 'block-comment', value: raw.slice(i, end) })
      i = end
      continue
    }

    // Backtick raw string (Go)
    if (lang === 'go' && ch === '`') {
      flushText()
      const close = raw.indexOf('`', i + 1)
      const end = close === -1 ? raw.length : close + 1
      tokens.push({ type: 'string', value: raw.slice(i, end) })
      i = end
      continue
    }

    // String / char literal "..." atau '...'
    if (ch === '"' || ch === "'") {
      flushText()
      const delim = ch
      let j = i + 1
      while (j < raw.length) {
        if (raw[j] === '\\') {
          j += 2
          continue
        }
        if (raw[j] === delim) {
          j++
          break
        }
        j++
      }
      tokens.push({ type: 'string', value: raw.slice(i, j) })
      i = j
      continue
    }

    cur += ch
    i++
  }
  flushText()

  // Susun ulang per baris dengan menjaga struktur logis dan hanya merapikan indentasi brace, whitespace, dan baris kosong
  const rebuilt = []
  let lineBuf = ''
  let parenDepth = 0

  const pushRebuiltLine = (text) => {
    rebuilt.push(text)
  }

  for (const tok of tokens) {
    if (tok.type === 'string' || tok.type === 'block-comment') {
      const parts = tok.value.split('\n')
      lineBuf += parts[0]
      for (let p = 1; p < parts.length; p++) {
        pushRebuiltLine(lineBuf)
        lineBuf = parts[p]
      }
      continue
    }
    if (tok.type === 'line-comment') {
      lineBuf += tok.value
      continue
    }

    const str = tok.value
    for (let k = 0; k < str.length; k++) {
      const c = str[k]
      if (c === '\n') {
        pushRebuiltLine(lineBuf)
        lineBuf = ''
        continue
      }
      if (c === '(') parenDepth++
      else if (c === ')') parenDepth = Math.max(0, parenDepth - 1)

      if (c === '{') {
        const trimmedBuf = lineBuf.trim()
        if (trimmedBuf && !trimmedBuf.startsWith('#')) {
          lineBuf = `${trimmedBuf} {`
          // Jika masih ada pernyataan lain di baris yang sama setelah `{`, pecah ke baris baru
          const restLookahead = str.slice(k + 1)
          const nextNl = restLookahead.indexOf('\n')
          const sameLineRest = (nextNl === -1 ? restLookahead : restLookahead.slice(0, nextNl)).trim()
          if (sameLineRest && !sameLineRest.startsWith('}') && parenDepth === 0) {
            pushRebuiltLine(lineBuf)
            lineBuf = ''
          }
          continue
        }
      }

      if (c === '}' && lineBuf.trim() && parenDepth === 0 && !lineBuf.trim().startsWith('#')) {
        // Pecah `foo(); }` menjadi baris baru sebelum `}` bila bukan `{}` satu baris
        if (!lineBuf.includes('{')) {
          pushRebuiltLine(lineBuf)
          lineBuf = '}'
          continue
        }
      }

      lineBuf += c
    }
  }
  pushRebuiltLine(lineBuf)

  // Hitung level indentasi kurung kurawal per baris
  let braceLevel = 0
  const formattedLines = []
  let blankRun = 0

  for (const rawLine of rebuilt) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      blankRun++
      if (blankRun <= 1 && formattedLines.length > 0) {
        formattedLines.push('')
      }
      continue
    }
    blankRun = 0

    // Preprocessor C/C++ selalu di kolom 0
    if ((lang === 'c' || lang === 'cpp') && trimmed.startsWith('#')) {
      formattedLines.push(trimmed.replace(/[ \t]+/g, ' '))
      continue
    }

    // Hitung kurung kurawal di luar string & komentar pada baris ini
    let leadingClose = 0
    let idx = 0
    while (idx < trimmed.length && trimmed[idx] === '}') {
      leadingClose++
      idx++
    }
    const lineLevel = Math.max(0, braceLevel - leadingClose)

    let openCount = 0
    let closeCount = 0
    let inStr = null
    for (let j = 0; j < trimmed.length; j++) {
      const ch = trimmed[j]
      if (inStr) {
        if (ch === '\\') {
          j++
          continue
        }
        if (ch === inStr) inStr = null
        continue
      }
      if (ch === '/' && trimmed[j + 1] === '/') break
      if (ch === '"' || ch === "'" || (lang === 'go' && ch === '`')) {
        inStr = ch
        continue
      }
      if (ch === '{') openCount++
      else if (ch === '}') closeCount++
    }

    // Normalisasi spasi setelah koma & sebelum `{` di luar string/komentar
    let normalized = ''
    let sQuote = null
    for (let j = 0; j < trimmed.length; j++) {
      const ch = trimmed[j]
      if (sQuote) {
        normalized += ch
        if (ch === '\\' && j + 1 < trimmed.length) {
          normalized += trimmed[j + 1]
          j++
          continue
        }
        if (ch === sQuote) sQuote = null
        continue
      }
      if (ch === '/' && trimmed[j + 1] === '/') {
        if (normalized && !normalized.endsWith(' ')) normalized += ' '
        normalized += trimmed.slice(j)
        break
      }
      if (ch === '"' || ch === "'" || (lang === 'go' && ch === '`')) {
        sQuote = ch
        normalized += ch
        continue
      }
      if (ch === ',' && trimmed[j + 1] && trimmed[j + 1] !== ' ' && trimmed[j + 1] !== '\n') {
        normalized += ', '
        continue
      }
      if (ch === ' ' || ch === '\t') {
        if (!normalized.endsWith(' ')) normalized += ' '
        continue
      }
      normalized += ch
    }

    formattedLines.push(`${indentUnit.repeat(lineLevel)}${normalized.trimEnd()}`)
    braceLevel = Math.max(0, braceLevel + openCount - closeCount)
  }

  while (formattedLines.length > 0 && formattedLines[formattedLines.length - 1] === '') {
    formattedLines.pop()
  }

  return formattedLines.join('\n')
}

/**
 * Memformat kode sesuai bahasanya menggunakan library eksternal (Prettier, sql-formatter)
 * serta formatter struktural aman untuk Python dan keluarga C/C++/Java/Go/Rust.
 */
export async function formatCodeSnippet(code = '', language = 'plaintext') {
  const raw = String(code ?? '').replace(/\r\n/g, '\n')
  const lang = normalizeDisplayLanguage(language)

  if (!raw.trim()) {
    return { ok: true, formatted: '', changed: raw !== '', engine: 'none' }
  }

  // 1. Prettier (JS, TS, JSON, HTML, CSS, YAML, Markdown)
  const prettierSpec = getPrettierSpec(lang)
  if (prettierSpec) {
    try {
      const prettierMod = await getPrettier()
      const prettier = prettierMod.default || prettierMod
      const loadedPlugins = await Promise.all(
        prettierSpec.plugins.map(async (name) => {
          const m = await getPlugin(name)
          return m.default || m
        })
      )
      const res = await prettier.format(raw, {
        parser: prettierSpec.parser,
        plugins: loadedPlugins,
        tabWidth: 2,
        semi: true,
        singleQuote: lang === 'javascript' || lang === 'typescript',
        trailingComma: 'none',
        printWidth: 96
      })
      const formatted = res.replace(/\n$/, '')
      return {
        ok: true,
        formatted,
        changed: formatted !== raw.replace(/\n$/, ''),
        engine: 'prettier'
      }
    } catch (err) {
      return {
        ok: false,
        formatted: raw,
        changed: false,
        engine: 'prettier',
        error: err?.message || `Sintaks ${lang} belum valid untuk diformat.`
      }
    }
  }

  // 2. SQL Formatter
  if (lang === 'sql') {
    try {
      const sqlMod = await getSqlFormatter()
      const formatSql = sqlMod.format || sqlMod.default?.format
      const formatted = formatSql(raw, {
        language: 'sql',
        tabWidth: 2,
        keywordCase: 'upper',
        linesBetweenQueries: 1
      }).trimEnd()
      return {
        ok: true,
        formatted,
        changed: formatted !== raw.trimEnd(),
        engine: 'sql-formatter'
      }
    } catch (err) {
      return {
        ok: false,
        formatted: raw,
        changed: false,
        engine: 'sql-formatter',
        error: err?.message || 'Sintaks SQL tidak dapat diformat.'
      }
    }
  }

  // 3. Python Formatter
  if (lang === 'python') {
    const formatted = formatPythonCode(raw)
    return {
      ok: true,
      formatted,
      changed: formatted !== raw.replace(/\n+$/, ''),
      engine: 'python-formatter'
    }
  }

  // 4. Bahasa Berbasis Kurung Kurawal (C, C++, Java, Go, Rust)
  if (['c', 'cpp', 'java', 'go', 'rust'].includes(lang)) {
    const formatted = formatBraceLanguageCode(raw, lang)
    return {
      ok: true,
      formatted,
      changed: formatted !== raw.replace(/\n+$/, ''),
      engine: `${lang}-formatter`
    }
  }

  // 5. Bahasa umum / Bash / Pseudocode / Plaintext: rapikan spasi ujung & tab konsisten
  const cleaned = raw
    .split('\n')
    .map((line) => line.replace(/\t/g, '  ').replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '')

  return {
    ok: true,
    formatted: cleaned,
    changed: cleaned !== raw.replace(/\n+$/, ''),
    engine: 'whitespace'
  }
}

/**
 * Memformat semua fenced code block (```lang / ~~~lang) di dalam dokumen Markdown
 * sambil menjaga blok ~~~question dan konten catatan lainnya tetap utuh.
 */
export async function formatMarkdownCodeBlocks(markdown = '') {
  const src = String(markdown ?? '').replace(/\r\n/g, '\n')
  const fenceRegex = /(^|\n)(```|~~~)([^\n]*)\n([\s\S]*?)\n\2(?=\n|$)/g
  const matches = []
  let m
  while ((m = fenceRegex.exec(src)) !== null) {
    matches.push({
      start: m.index,
      end: fenceRegex.lastIndex,
      leading: m[1],
      fence: m[2],
      info: m[3],
      body: m[4]
    })
  }

  if (matches.length === 0) {
    return { ok: true, formatted: src, formattedBlockCount: 0, errors: [] }
  }

  let out = ''
  let cursor = 0
  let formattedBlockCount = 0
  const errors = []

  for (const item of matches) {
    out += src.slice(cursor, item.start)
    cursor = item.end

    const langToken = String(item.info || '').trim().split(/\s+/)[0] || 'plaintext'
    if (langToken.toLowerCase() === 'question') {
      out += src.slice(item.start, item.end)
      continue
    }

    const res = await formatCodeSnippet(item.body, langToken)
    if (res.ok) {
      if (res.changed) formattedBlockCount += 1
      out += `${item.leading}${item.fence}${item.info}\n${res.formatted}\n${item.fence}`
    } else {
      errors.push(`${langToken}: ${res.error}`)
      out += src.slice(item.start, item.end)
    }
  }
  out += src.slice(cursor)

  return {
    ok: errors.length === 0 || formattedBlockCount > 0,
    formatted: out,
    formattedBlockCount,
    errors
  }
}

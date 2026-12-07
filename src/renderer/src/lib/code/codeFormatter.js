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
 * Memeriksa apakah karakter kutip tunggal pada posisi `pos` merupakan char literal Rust
 * (mis. `'a'`, `'\n'`, `'\x7f'`, `'\u{1F600}'`) dan bukan lifetime (`'a`, `'static`, `'_`).
 * Mengembalikan indeks akhir setelah kutip penutup, atau -1 bila bukan char literal.
 */
function matchRustCharLiteralEnd(raw, pos) {
  if (raw[pos] !== "'") return -1
  let j = pos + 1
  if (j >= raw.length || raw[j] === '\n') return -1
  if (raw[j] === '\\') {
    j++
    if (j >= raw.length) return -1
    if (raw[j] === 'x') {
      j += 3
    } else if (raw[j] === 'u' && raw[j + 1] === '{') {
      const closeBrace = raw.indexOf('}', j + 2)
      if (closeBrace === -1 || closeBrace - j > 10) return -1
      j = closeBrace + 1
    } else {
      j++
    }
    return raw[j] === "'" ? j + 1 : -1
  }
  // Karakter tunggal (termasuk surrogate pair UTF-16) diikuti kutip penutup
  const cp = raw.codePointAt(j)
  const charLen = cp !== undefined && cp > 0xffff ? 2 : 1
  if (raw[j + charLen] === "'") {
    return j + charLen + 1
  }
  return -1
}

/**
 * Mencocokkan Rust raw string (`r"..."`, `r#"..."#`, `br#"..."#`, `cr#"..."#`) di posisi `pos`.
 * Mengembalikan indeks akhir setelah penutup, atau -1 bila tidak cocok.
 */
function matchRustRawStringEnd(raw, pos) {
  // Pastikan tidak berada di tengah identifier (mis. `str"..."` bukan raw string)
  if (pos > 0 && /[a-zA-Z0-9_]/.test(raw[pos - 1])) return -1
  const slice = raw.slice(pos)
  const m = slice.match(/^(?:[bc])?r(#*)"/)
  if (!m) return -1
  const hashes = m[1]
  const closeDelim = '"' + hashes
  const closeIdx = raw.indexOf(closeDelim, pos + m[0].length)
  return closeIdx === -1 ? raw.length : closeIdx + closeDelim.length
}

/**
 * Mencocokkan C++ raw string literal (`R"(...)"`, `R"delim(...)delim"`, `u8R"(...)"`) di posisi `pos`.
 */
function matchCppRawStringEnd(raw, pos) {
  if (pos > 0 && /[a-zA-Z0-9_]/.test(raw[pos - 1])) return -1
  const slice = raw.slice(pos)
  const m = slice.match(/^(?:u8|u|U|L)?R"([^()\\\s]{0,16})\(/)
  if (!m) return -1
  const closeDelim = `)${m[1]}"`
  const closeIdx = raw.indexOf(closeDelim, pos + m[0].length)
  return closeIdx === -1 ? raw.length : closeIdx + closeDelim.length
}

/**
 * Tokenisasi satu lintasan (single-pass) untuk bahasa berstruktur kurung kurawal
 * (C, C++, Java, Go, Rust) agar komentar blok, raw string, lifetime Rust, dan digit separator C++
 * tidak pernah terkorupsi saat normalisasi indentasi & spasi.
 */
function tokenizeBraceLanguage(raw, lang) {
  const tokens = []
  let i = 0
  let cur = ''
  const flushCode = () => {
    if (cur) {
      tokens.push({ type: 'code', value: cur })
      cur = ''
    }
  }

  while (i < raw.length) {
    const ch = raw[i]

    // Line comment //
    if (ch === '/' && raw[i + 1] === '/') {
      flushCode()
      const nl = raw.indexOf('\n', i)
      const end = nl === -1 ? raw.length : nl
      tokens.push({ type: 'line-comment', value: raw.slice(i, end) })
      i = end
      continue
    }

    // Block comment /* ... */ (mendukung nested block comment pada Rust)
    if (ch === '/' && raw[i + 1] === '*') {
      flushCode()
      const start = i
      if (lang === 'rust') {
        let depth = 1
        i += 2
        while (i < raw.length && depth > 0) {
          if (raw[i] === '/' && raw[i + 1] === '*') {
            depth++
            i += 2
          } else if (raw[i] === '*' && raw[i + 1] === '/') {
            depth--
            i += 2
          } else {
            i++
          }
        }
      } else {
        const close = raw.indexOf('*/', i + 2)
        i = close === -1 ? raw.length : close + 2
      }
      tokens.push({ type: 'block-comment', value: raw.slice(start, i) })
      continue
    }

    // Go raw string literal `...`
    if (lang === 'go' && ch === '`') {
      flushCode()
      const close = raw.indexOf('`', i + 1)
      const end = close === -1 ? raw.length : close + 1
      tokens.push({ type: 'string', value: raw.slice(i, end) })
      i = end
      continue
    }

    // Rust raw string literal r#"..."# / br#"..."#
    if (lang === 'rust' && (ch === 'r' || ch === 'b' || ch === 'c')) {
      const rawEnd = matchRustRawStringEnd(raw, i)
      if (rawEnd !== -1) {
        flushCode()
        tokens.push({ type: 'string', value: raw.slice(i, rawEnd) })
        i = rawEnd
        continue
      }
    }

    // C++ raw string literal R"delim(...)delim"
    if (lang === 'cpp' && (ch === 'R' || ch === 'u' || ch === 'U' || ch === 'L')) {
      const rawEnd = matchCppRawStringEnd(raw, i)
      if (rawEnd !== -1) {
        flushCode()
        tokens.push({ type: 'string', value: raw.slice(i, rawEnd) })
        i = rawEnd
        continue
      }
    }

    // Double-quoted string literal "..."
    if (ch === '"') {
      flushCode()
      let j = i + 1
      while (j < raw.length) {
        if (raw[j] === '\\') {
          j += 2
          continue
        }
        if (raw[j] === '"') {
          j++
          break
        }
        j++
      }
      tokens.push({ type: 'string', value: raw.slice(i, j) })
      i = j
      continue
    }

    // Single quote: bedakan lifetime Rust & C++14 digit separator dari char literal
    if (ch === "'") {
      if (lang === 'rust') {
        const charEnd = matchRustCharLiteralEnd(raw, i)
        if (charEnd !== -1) {
          flushCode()
          tokens.push({ type: 'string', value: raw.slice(i, charEnd) })
          i = charEnd
          continue
        }
        // Rust lifetime (mis. 'a, 'static, '_) -> tetap sebagai token kode
        cur += ch
        i++
        continue
      }

      if (
        (lang === 'cpp' || lang === 'c') &&
        i > 0 &&
        i + 1 < raw.length &&
        /[0-9a-fA-F]/.test(raw[i - 1]) &&
        /[0-9a-fA-F]/.test(raw[i + 1])
      ) {
        // C++14 digit separator (mis. 1'000'000 atau 0xFF'FF)
        cur += ch
        i++
        continue
      }

      flushCode()
      let j = i + 1
      while (j < raw.length) {
        if (raw[j] === '\\') {
          j += 2
          continue
        }
        if (raw[j] === "'" || raw[j] === '\n') {
          if (raw[j] === "'") j++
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
  flushCode()
  return tokens
}

/**
 * Formatter ringan berbasis token untuk bahasa berstruktur kurung kurawal (C, C++, Java, Go, Rust)
 */
function formatBraceLanguageCode(source, lang) {
  const indentUnit = lang === 'go' ? '\t' : '    '
  const raw = String(source ?? '').replace(/\r\n/g, '\n')
  const tokens = tokenizeBraceLanguage(raw, lang)

  // Pecah stream token menjadi baris-baris bertoken tanpa menghilangkan klasifikasi token
  const tokenLines = [[]]
  let parenDepth = 0

  const currentLine = () => tokenLines[tokenLines.length - 1]
  const pushTokenToLine = (type, value, extra = null) => {
    if (!value) return
    const line = currentLine()
    const prev = line[line.length - 1]
    if (prev && prev.type === type && type === 'code' && !extra && !prev.extra) {
      prev.value += value
    } else {
      line.push(extra ? { type, value, ...extra } : { type, value })
    }
  }
  const lineRawText = (line) => line.map((t) => t.value).join('')
  const startNewLine = () => {
    tokenLines.push([])
  }

  for (const tok of tokens) {
    if (tok.type === 'string' || tok.type === 'block-comment') {
      const parts = tok.value.split('\n')
      pushTokenToLine(tok.type, parts[0], { isContinuation: false })
      for (let p = 1; p < parts.length; p++) {
        startNewLine()
        pushTokenToLine(tok.type, parts[p], { isContinuation: true })
      }
      continue
    }

    if (tok.type === 'line-comment') {
      pushTokenToLine('line-comment', tok.value)
      continue
    }

    const str = tok.value
    for (let k = 0; k < str.length; k++) {
      const c = str[k]
      if (c === '\n') {
        startNewLine()
        continue
      }
      if (c === '(') parenDepth++
      else if (c === ')') parenDepth = Math.max(0, parenDepth - 1)

      if (c === '{') {
        const curText = lineRawText(currentLine()).trim()
        if (curText && !curText.startsWith('#')) {
          // Jangan memecah brace inline (mis. `use std::{A, B};`, `{1, 2, 3}`, `struct S { int x; };`)
          const restLookahead = str.slice(k + 1)
          const nextNl = restLookahead.indexOf('\n')
          const sameLineRest = (nextNl === -1 ? restLookahead : restLookahead.slice(0, nextNl)).trim()
          const closesOnSameLine = sameLineRest.includes('}')
          if (sameLineRest && !closesOnSameLine && parenDepth === 0) {
            pushTokenToLine('code', ' {')
            startNewLine()
            continue
          }
        }
      }

      if (c === '}' && parenDepth === 0) {
        const line = currentLine()
        const curText = lineRawText(line).trim()
        const hasOpenBraceInCode = line.some((t) => t.type === 'code' && t.value.includes('{'))
        if (curText && !curText.startsWith('#') && !hasOpenBraceInCode) {
          startNewLine()
          pushTokenToLine('code', '}')
          continue
        }
      }

      pushTokenToLine('code', c)
    }
  }

  // Normalisasi indentasi & spasi hanya pada token `code`, menjaga string & komentar tetap utuh
  let braceLevel = 0
  const formattedLines = []
  let blankRun = 0

  for (const line of tokenLines) {
    // Jika baris adalah lanjutan raw string multi-baris, pertahankan indentasi aslinya apa adanya
    if (line.length > 0 && line[0].type === 'string' && line[0].isContinuation) {
      blankRun = 0
      formattedLines.push(lineRawText(line).replace(/[ \t]+$/, ''))
      continue
    }

    const fullTrimmed = lineRawText(line).trim()
    if (!fullTrimmed) {
      blankRun++
      if (blankRun <= 1 && formattedLines.length > 0) {
        formattedLines.push('')
      }
      continue
    }
    blankRun = 0

    // Preprocessor C/C++ selalu di kolom 0 dengan konten string/komentar tetap utuh
    if ((lang === 'c' || lang === 'cpp') && line[0]?.type === 'code' && line[0].value.trimStart().startsWith('#')) {
      let preOut = ''
      for (const seg of line) {
        if (seg.type === 'code') {
          preOut += seg.value.replace(/[ \t]+/g, ' ')
        } else {
          preOut += seg.value
        }
      }
      formattedLines.push(preOut.trim())
      continue
    }

    // Lanjutan block comment (` * ...` atau ` */`) disejajarkan rapi di level indentasi saat ini
    if (line.length === 1 && line[0].type === 'block-comment' && line[0].isContinuation) {
      const commentTrimmed = line[0].value.trim()
      const starAlign = commentTrimmed.startsWith('*') ? ' ' : ''
      formattedLines.push(`${indentUnit.repeat(braceLevel)}${starAlign}${commentTrimmed}`)
      continue
    }

    // Hitung kurung kurawal HANYA pada token `code`
    let leadingClose = 0
    let seenNonCloseCode = false
    let openCount = 0
    let closeCount = 0
    for (const seg of line) {
      if (seg.type !== 'code') {
        if (seg.value.trim()) seenNonCloseCode = true
        continue
      }
      for (let j = 0; j < seg.value.length; j++) {
        const ch = seg.value[j]
        if (ch === '{') {
          openCount++
          seenNonCloseCode = true
        } else if (ch === '}') {
          closeCount++
          if (!seenNonCloseCode) leadingClose++
        } else if (ch !== ' ' && ch !== '\t') {
          seenNonCloseCode = true
        }
      }
    }

    const lineLevel = Math.max(0, braceLevel - leadingClose)

    // Normalisasi spasi pada segmen `code` saja; biarkan string & komentar persis apa adanya
    let normalized = ''
    for (let sIdx = 0; sIdx < line.length; sIdx++) {
      const seg = line[sIdx]
      if (seg.type === 'line-comment') {
        if (normalized && !normalized.endsWith(' ')) normalized += ' '
        normalized += seg.value.trimEnd()
        continue
      }
      if (seg.type === 'block-comment' || seg.type === 'string') {
        normalized += seg.value
        continue
      }

      const str = seg.value
      for (let j = 0; j < str.length; j++) {
        const ch = str[j]
        if (ch === ' ' || ch === '\t') {
          if (normalized && !normalized.endsWith(' ')) normalized += ' '
          continue
        }
        if (ch === ',') {
          normalized = normalized.replace(/ +$/, '') + ','
          const nextInSeg = str[j + 1]
          const hasNextToken = sIdx + 1 < line.length
          if (
            (nextInSeg && nextInSeg !== ' ' && nextInSeg !== '\t' && nextInSeg !== '\n') ||
            (!nextInSeg && hasNextToken)
          ) {
            normalized += ' '
          }
          continue
        }
        normalized += ch
      }
    }

    formattedLines.push(`${indentUnit.repeat(lineLevel)}${normalized.trim()}`)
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

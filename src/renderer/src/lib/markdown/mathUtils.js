import katex from 'katex'

function findMatchingBrace(str, openIdx) {
  let depth = 0
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i]
    if (ch === '\\') {
      i += 1
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function hasTopLevelOperator(expr = '') {
  const s = String(expr || '').trim()
  if (!s) return false
  let braceDepth = 0
  let parenDepth = 0

  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '\\') {
      const rest = s.slice(i)
      const cmdMatch = rest.match(/^\\(cdot|times|pm|mp|div|ast|oplus|otimes)(?![a-zA-Z])/)
      if (cmdMatch && braceDepth === 0 && parenDepth === 0) {
        return true
      }
      const alphaMatch = rest.match(/^\\[a-zA-Z]+/)
      if (alphaMatch) {
        i += alphaMatch[0].length - 1
      } else {
        i += 1
      }
      continue
    }

    if (ch === '{') braceDepth += 1
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1)
    else if (ch === '(' || ch === '[') parenDepth += 1
    else if (ch === ')' || ch === ']') parenDepth = Math.max(0, parenDepth - 1)
    else if (braceDepth === 0 && parenDepth === 0 && (ch === '+' || ch === '-')) {
      // Abaikan tanda minus/plus unari di awal ekspresi (mis. -x atau -1)
      if (i > 0) return true
    }
  }

  return false
}

function isSimpleFractionPart(part = '') {
  const clean = String(part || '').trim()
  if (!clean || clean.length > 26) return false
  if (/\\(?:frac|dfrac|tfrac|cfrac|sum|int|prod|lim|begin|left|right)(?![a-zA-Z])/.test(clean)) {
    return false
  }
  if (clean.includes('\\\\')) return false
  return true
}

function formatFractionPart(part = '', isDenominator = false) {
  const clean = String(part || '').trim()
  if (hasTopLevelOperator(clean)) {
    return `(${clean})`
  }
  // Jika penyebut memiliki spasi antar faktor non-perintah (mis. "2 n" atau "a b"), kurung agar tidak ambigu
  if (isDenominator && /\s/.test(clean) && !/^\\[a-zA-Z]+\s+[a-zA-Z0-9_]+$/.test(clean)) {
    return `(${clean})`
  }
  return clean
}

/**
 * Mengubah pecahan LaTeX singkat (\frac{a}{b}) menjadi notasi garis miring (a/b)
 * agar tetap terbaca jelas pada teks inline tanpa mengecilkan variabel.
 */
export function compactSimpleInlineFractions(latex = '') {
  const src = String(latex || '')
  if (!src || !/\\(?:d|t)?frac(?![a-zA-Z])/.test(src)) return src

  let out = ''
  let i = 0

  while (i < src.length) {
    const slice = src.slice(i)
    const fracMatch = slice.match(/^\\(?:d|t)?frac(?![a-zA-Z])/)
    if (!fracMatch) {
      out += src[i]
      i += 1
      continue
    }

    let cursor = i + fracMatch[0].length
    while (cursor < src.length && /\s/.test(src[cursor])) cursor += 1

    if (src[cursor] !== '{') {
      out += fracMatch[0]
      i += fracMatch[0].length
      continue
    }

    const numEnd = findMatchingBrace(src, cursor)
    if (numEnd === -1) {
      out += src.slice(i)
      break
    }
    const rawNum = src.slice(cursor + 1, numEnd)

    let denStart = numEnd + 1
    while (denStart < src.length && /\s/.test(src[denStart])) denStart += 1
    if (src[denStart] !== '{') {
      out += src.slice(i, numEnd + 1)
      i = numEnd + 1
      continue
    }

    const denEnd = findMatchingBrace(src, denStart)
    if (denEnd === -1) {
      out += src.slice(i)
      break
    }
    const rawDen = src.slice(denStart + 1, denEnd)

    if (isSimpleFractionPart(rawNum) && isSimpleFractionPart(rawDen)) {
      const formattedNum = formatFractionPart(rawNum, false)
      const formattedDen = formatFractionPart(rawDen, true)
      const replacement = `${formattedNum}/${formattedDen}`
      const needsLeadingSpace =
        /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(replacement)
      out += `${needsLeadingSpace ? ' ' : ''}${replacement}`
      i = denEnd + 1
      continue
    }

    out += src.slice(i, denEnd + 1)
    i = denEnd + 1
  }

  return out
}

/**
 * Mendeteksi ekspresi LaTeX utuh yang terlanjur dibungkus backtick inline code
 * (misalnya `$O(n)$`, `$n$`, `$$E = mc^2$$`, `\(x^2\)`) dan memvalidasinya dengan KaTeX.
 * Mengembalikan { displayMode, latex } atau null jika memang kode biasa.
 */
export function extractMathFromCodeSpan(rawInner = '') {
  const trimmed = String(rawInner || '').trim()
  if (!trimmed) return null

  let displayMode = false
  let latex = ''

  const blockDollar = trimmed.match(/^\$\$([\s\S]+?)\$\$$/)
  if (blockDollar) {
    displayMode = true
    latex = blockDollar[1].trim()
  } else {
    const blockBracket = trimmed.match(/^\\\[([\s\S]+?)\\\]$/)
    if (blockBracket) {
      displayMode = true
      latex = blockBracket[1].trim()
    } else {
      const inlineParen = trimmed.match(/^\\\(([\s\S]+?)\\\)$/)
      if (inlineParen) {
        displayMode = false
        latex = inlineParen[1].trim()
      } else {
        const inlineDollar = trimmed.match(/^\$(?!\s|\$)([^\n$]+?)(?<!\s|\\)\$$/)
        if (!inlineDollar) return null
        displayMode = false
        latex = inlineDollar[1].trim()
      }
    }
  }

  if (!latex) return null

  try {
    katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false
    })
    return { displayMode, latex }
  } catch {
    return null
  }
}

/**
 * Merender ekspresi KaTeX dengan opsi ringkas untuk pecahan inline
 * sembari mempertahankan sumber LaTeX asli.
 */
export function renderEnhancedKatexHtml(
  latex = '',
  { displayMode = false, compactInlineFractions = false } = {}
) {
  const originalLatex = String(latex || '').trim()
  if (!originalLatex) {
    return {
      html: '',
      originalLatex: '',
      renderLatex: '',
      wasCompacted: false
    }
  }

  const renderLatex =
    !displayMode && compactInlineFractions
      ? compactSimpleInlineFractions(originalLatex)
      : originalLatex

  try {
    const html = katex.renderToString(renderLatex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false
    })
    return {
      html,
      originalLatex,
      renderLatex,
      wasCompacted: renderLatex !== originalLatex
    }
  } catch {
    return {
      html: '',
      originalLatex,
      renderLatex,
      wasCompacted: false
    }
  }
}

/**
 * Mengekstrak sintaks LaTeX (block & inline) secara aman dari teks Markdown
 * sambil melindungi fenced code block dan inline code span.
 * Urutan ekstraksi: fenced code -> inline code -> single-line display -> multi-line display -> inline math.
 */
export function extractMarkdownMath(
  rawText = '',
  {
    inline = false,
    tokenPrefix = 'MATH_TOK',
    renderBlock = null,
    renderInline = null,
    onBeforeRestoreCode = null
  } = {}
) {
  let text = String(rawText || '').replace(/\r\n/g, '\n')
  const placeholders = []

  const makeToken = (html, isBlock = false) => {
    const idx = placeholders.length
    placeholders.push(html)
    return isBlock && !inline
      ? `\n\n@@${tokenPrefix}_BLK_${idx}@@\n\n`
      : `@@${tokenPrefix}_INL_${idx}@@`
  }

  // 1. Lindungi fenced code blocks agar $...$ di dalam blok kode tidak diproses
  const codeSegments = []
  if (!inline) {
    text = text.replace(
      /(^|\n)([ \t]*)(`{3,}|~{3,})([^\n]*)\n(?:([\s\S]*?)\n)?[ \t]*\3(?=[ \t]*(?:\n|$))/g,
      (match) => {
        const idx = codeSegments.length
        codeSegments.push(match)
        return `\n@@${tokenPrefix}_FENCE_${idx}@@\n`
      }
    )
  }

  // 2. Lindungi inline code `...` (kecuali jika seluruh isinya ekspresi LaTeX valid)
  const inlineCodeSegments = []
  text = text.replace(/`([^`\n]+)`/g, (match, inner) => {
    const extracted = extractMathFromCodeSpan(inner)
    if (extracted) {
      const asBlock = Boolean(extracted.displayMode) && !inline
      const html = asBlock
        ? renderBlock?.(extracted.latex)
        : renderInline?.(extracted.latex)
      if (html) {
        return makeToken(html, asBlock)
      }
    }
    const idx = inlineCodeSegments.length
    inlineCodeSegments.push(match)
    return `@@${tokenPrefix}_ICODE_${idx}@@`
  })

  // 3. Ekstrak single-line display math ($$...$$ dan \[...\]) LEBIH DAHULU sebelum multi-line
  //    agar $$ penutup pada satu persamaan tidak pernah dipasangkan dengan $$ pembuka persamaan berikutnya.
  if (!inline) {
    text = text.replace(
      /^[ \t]*(?<!\\)\$\$((?:(?!\$\$)[^\n])+?)(?<!\\)\$\$[ \t]*$/gm,
      (m, latex) => {
        const html = renderBlock?.(latex)
        return html ? makeToken(html, true) : m
      }
    )
    text = text.replace(
      /^[ \t]*\\\[([^\n]+?)\\\][ \t]*$/gm,
      (m, latex) => {
        const html = renderBlock?.(latex)
        return html ? makeToken(html, true) : m
      }
    )
  }

  text = text.replace(
    /(?<!\\)\$\$((?:(?!\$\$)[^\n])+?)(?<!\\)\$\$/g,
    (m, latex) => {
      const html = renderInline?.(latex)
      return html ? makeToken(html, false) : m
    }
  )
  text = text.replace(
    /\\\[([^\n]+?)\\\]/g,
    (m, latex) => {
      const html = renderInline?.(latex)
      return html ? makeToken(html, false) : m
    }
  )

  // 4. Ekstrak multi-line block math (opening & closing delimiter berdiri pada baris sendiri)
  if (!inline) {
    text = text.replace(
      /(^|\n)[ \t]*(?<!\\)\$\$[ \t]*\n([\s\S]*?)\n[ \t]*(?<!\\)\$\$[ \t]*(?=\n|$)/g,
      (m, lead, latex) => {
        const html = renderBlock?.(latex)
        return html ? `${lead}${makeToken(html, true)}` : m
      }
    )
    text = text.replace(
      /(^|\n)[ \t]*\\\[[ \t]*\n([\s\S]*?)\n[ \t]*\\\][ \t]*(?=\n|$)/g,
      (m, lead, latex) => {
        const html = renderBlock?.(latex)
        return html ? `${lead}${makeToken(html, true)}` : m
      }
    )
  }

  // 5. Ekstrak inline math \(...\) dan $...$
  text = text.replace(/\\\(([^\n]+?)\\\)/g, (m, latex) => {
    const html = renderInline?.(latex)
    return html ? makeToken(html, false) : m
  })
  text = text.replace(/(?<!\\)\$(?!\s|\$)((?:\\\$|[^\n$])+?)(?<!\s|\\)\$/g, (m, latex) => {
    const html = renderInline?.(latex)
    return html ? makeToken(html, false) : m
  })

  // 6. Hook opsional sebelum mengembalikan blok/inline kode (mis. ekstraksi [[Wikilink]])
  if (typeof onBeforeRestoreCode === 'function') {
    text = onBeforeRestoreCode(text, makeToken)
  }

  // 7. Kembalikan inline code & fenced code
  const icodeRe = new RegExp(`@@${tokenPrefix}_ICODE_(\\d+)@@`, 'g')
  const fenceRe = new RegExp(`\\n@@${tokenPrefix}_FENCE_(\\d+)@@\\n`, 'g')
  text = text.replace(icodeRe, (_m, i) => inlineCodeSegments[Number(i)])
  text = text.replace(fenceRe, (_m, i) => codeSegments[Number(i)])

  return { text, placeholders }
}

export function applyMathPlaceholders(renderedHtml = '', placeholders = [], tokenPrefix = 'MATH_TOK') {
  let out = String(renderedHtml || '')
  const blkInPRe = new RegExp(`<p>\\s*@@${tokenPrefix}_BLK_(\\d+)@@\\s*</p>`, 'g')
  const blkRe = new RegExp(`@@${tokenPrefix}_BLK_(\\d+)@@`, 'g')
  const inlRe = new RegExp(`@@${tokenPrefix}_INL_(\\d+)@@`, 'g')
  out = out.replace(blkInPRe, (_m, i) => placeholders[Number(i)] ?? '')
  out = out.replace(blkRe, (_m, i) => placeholders[Number(i)] ?? '')
  out = out.replace(inlRe, (_m, i) => placeholders[Number(i)] ?? '')
  return out
}

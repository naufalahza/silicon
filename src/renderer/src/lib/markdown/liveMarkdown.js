import { escapeHtml, highlightCodeHtml } from '../code/codeHighlight.js'
import { renderEnhancedKatexHtml } from './mathUtils.js'

const SENTINEL_BR = '<br data-trailing-sentinel="true">'

function renderKatexMarkup(tex, displayMode = false, fallbackRaw = '') {
  const res = renderEnhancedKatexHtml(tex, { displayMode })
  return res?.html || escapeHtml(fallbackRaw || tex)
}

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;')
    .replace(/\n/g, '&#10;')
}

function hiddenDelim(rawText) {
  return `<span class="md-live-delim" contenteditable="false" data-raw-text="${escapeAttr(rawText)}"></span>`
}

function isRangeActive(start, end, { selStart, selEnd, isFocused }) {
  if (!isFocused || selStart < 0) return false
  const a = Math.min(selStart, selEnd >= 0 ? selEnd : selStart)
  const b = Math.max(selStart, selEnd >= 0 ? selEnd : selStart)
  return a <= end && b >= start
}

function highlightMathTex(tex) {
  let out = ''
  let i = 0
  while (i < tex.length) {
    if (tex[i] === '\\') {
      const m = tex.slice(i).match(/^\\[a-zA-Z]+/)
      if (m) {
        out += `<span class="md-src-math-cmd">${escapeHtml(m[0])}</span>`
        i += m[0].length
        continue
      }
    }
    if ('{}[]()^_&'.includes(tex[i])) {
      out += `<span class="md-src-syntax">${escapeHtml(tex[i])}</span>`
      i += 1
      continue
    }
    out += `<span class="md-src-math">${escapeHtml(tex[i])}</span>`
    i += 1
  }
  return out
}

function renderInlineSegment(text, baseOffset, ctx) {
  if (!text) return ''
  let out = ''
  let i = 0
  const len = text.length

  while (i < len) {
    const absStart = baseOffset + i
    const rest = text.slice(i)

    // 1. Escaped character (\*, \`, \$, etc.)
    if (text[i] === '\\' && i + 1 < len && /[\\`*_{}[\]()#+\-.!~$|<>]/.test(text[i + 1])) {
      const absEnd = absStart + 2
      if (isRangeActive(absStart, absEnd, ctx)) {
        out += `<span class="md-src-syntax">\\</span>${escapeHtml(text[i + 1])}`
      } else {
        out += `${hiddenDelim('\\')}${escapeHtml(text[i + 1])}`
      }
      i += 2
      continue
    }

    // 2. Inline code (`...`)
    if (text[i] === '`') {
      let ticks = 1
      while (i + ticks < len && text[i + ticks] === '`') ticks += 1
      const fence = '`'.repeat(ticks)
      const closeIdx = text.indexOf(fence, i + ticks)
      if (closeIdx !== -1) {
        const inner = text.slice(i + ticks, closeIdx)
        const tokenLen = closeIdx + ticks - i
        const absEnd = absStart + tokenLen
        if (isRangeActive(absStart, absEnd, ctx)) {
          out += `<span class="md-src-code"><span class="md-src-syntax">${escapeHtml(fence)}</span>${escapeHtml(inner)}<span class="md-src-syntax">${escapeHtml(fence)}</span></span>`
        } else {
          out += `${hiddenDelim(fence)}<code class="md-live-code">${escapeHtml(inner)}</code>${hiddenDelim(fence)}`
        }
        i += tokenLen
        continue
      }
    }

    // 3. Inline LaTeX math ($...$) — bukan $$
    if (text[i] === '$' && text[i + 1] !== '$') {
      const m = rest.match(/^\$([^\n$]+?)\$/)
      if (m && m[1].trim()) {
        const tokenLen = m[0].length
        const absEnd = absStart + tokenLen
        if (isRangeActive(absStart, absEnd, ctx)) {
          out += `<span class="md-src-math-delim">$</span>${highlightMathTex(m[1])}<span class="md-src-math-delim">$</span>`
        } else {
          const katexHtml = renderKatexMarkup(m[1], false, m[0])
          out += `<span class="md-live-math" contenteditable="false" data-raw-text="${escapeAttr(m[0])}" data-token-start="${absStart}" data-token-end="${absEnd}">${katexHtml}</span>`
        }
        i += tokenLen
        continue
      }
    }

    // 4. Wikilink [[Target]] atau [[Target|Alias]]
    if (rest.startsWith('[[')) {
      const m = rest.match(/^\[\[([^\]\n]+?)\]\]/)
      if (m) {
        const tokenLen = m[0].length
        const absEnd = absStart + tokenLen
        const inner = m[1]
        const pipeIdx = inner.indexOf('|')
        const targetPart = pipeIdx !== -1 ? inner.slice(0, pipeIdx) : inner
        const aliasPart = pipeIdx !== -1 ? inner.slice(pipeIdx + 1) : undefined
        if (isRangeActive(absStart, absEnd, ctx)) {
          out += `<span class="md-src-syntax">[[</span><span class="md-src-wikilink">${escapeHtml(targetPart)}</span>`
          if (aliasPart !== undefined) {
            out += `<span class="md-src-syntax">|</span><span class="md-src-link-label">${escapeHtml(aliasPart)}</span>`
          }
          out += `<span class="md-src-syntax">]]</span>`
        } else {
          const displayLabel = aliasPart !== undefined ? aliasPart : targetPart
          const prefixRaw = aliasPart !== undefined ? `[[${targetPart}|` : '[['
          out += `${hiddenDelim(prefixRaw)}<span class="md-live-link">${escapeHtml(displayLabel)}</span>${hiddenDelim(']]')}`
        }
        i += tokenLen
        continue
      }
    }

    // 5. Link [text](url) (non-image; image ![alt](url) tetap sintaks agar path terlihat)
    const linkMatch = rest.match(/^\[([^\]\n]+)\]\(([^)\n]*)\)/)
    if (linkMatch && (i === 0 || text[i - 1] !== '!')) {
      const tokenLen = linkMatch[0].length
      const absEnd = absStart + tokenLen
      const label = linkMatch[1]
      const url = linkMatch[2]
      if (isRangeActive(absStart, absEnd, ctx)) {
        out +=
          `<span class="md-src-syntax">[</span>` +
          `<span class="md-src-link-label">${escapeHtml(label)}</span>` +
          `<span class="md-src-syntax">](</span>` +
          `<span class="md-src-link-url">${escapeHtml(url)}</span>` +
          `<span class="md-src-syntax">)</span>`
      } else {
        out +=
          `${hiddenDelim('[')}` +
          `<span class="md-live-link" title="${escapeAttr(url)}">${escapeHtml(label)}</span>` +
          `${hiddenDelim(`](${url})`)}`
      }
      i += tokenLen
      continue
    }

    // 6. Bare URL
    const urlMatch = rest.match(/^https?:\/\/[^\s<>()]+/)
    if (urlMatch) {
      out += `<span class="md-src-link-url">${escapeHtml(urlMatch[0])}</span>`
      i += urlMatch[0].length
      continue
    }

    // 7. Bold + Italic (***text*** atau ___text___)
    const biMatch = rest.match(/^(\*\*\*|___)(?=\S)([^\n]*?\S)\1/)
    if (biMatch) {
      const delim = biMatch[1]
      const inner = biMatch[2]
      const tokenLen = biMatch[0].length
      const absEnd = absStart + tokenLen
      if (isRangeActive(absStart, absEnd, ctx)) {
        out += `<span class="md-src-syntax">${escapeHtml(delim)}</span><span class="md-src-bold-italic">${escapeHtml(inner)}</span><span class="md-src-syntax">${escapeHtml(delim)}</span>`
      } else {
        out += `${hiddenDelim(delim)}<strong class="md-live-bold"><em class="md-live-italic">${escapeHtml(inner)}</em></strong>${hiddenDelim(delim)}`
      }
      i += tokenLen
      continue
    }

    // 8. Bold (**text** atau __text__)
    const boldMatch = rest.match(/^(\*\*|__)(?=\S)([^\n]*?\S)\1/)
    if (boldMatch) {
      const delim = boldMatch[1]
      const inner = boldMatch[2]
      const tokenLen = boldMatch[0].length
      const absEnd = absStart + tokenLen
      const innerHtml = renderInlineSegment(inner, absStart + delim.length, ctx)
      if (isRangeActive(absStart, absEnd, ctx)) {
        out += `<span class="md-src-syntax">${escapeHtml(delim)}</span><span class="md-src-bold">${innerHtml}</span><span class="md-src-syntax">${escapeHtml(delim)}</span>`
      } else {
        out += `${hiddenDelim(delim)}<strong class="md-live-bold">${innerHtml}</strong>${hiddenDelim(delim)}`
      }
      i += tokenLen
      continue
    }

    // 9. Italic (*text* atau _text_)
    const italicStarMatch = rest.match(/^\*(?!\*)([^\n*]+?)\*(?!\*)/)
    if (italicStarMatch && italicStarMatch[1].trim()) {
      const inner = italicStarMatch[1]
      const tokenLen = italicStarMatch[0].length
      const absEnd = absStart + tokenLen
      const innerHtml = renderInlineSegment(inner, absStart + 1, ctx)
      if (isRangeActive(absStart, absEnd, ctx)) {
        out += `<span class="md-src-syntax">*</span><span class="md-src-italic">${innerHtml}</span><span class="md-src-syntax">*</span>`
      } else {
        out += `${hiddenDelim('*')}<em class="md-live-italic">${innerHtml}</em>${hiddenDelim('*')}`
      }
      i += tokenLen
      continue
    }

    const prevChar = i > 0 ? text[i - 1] : ' '
    if (text[i] === '_' && !/[a-zA-Z0-9]/.test(prevChar)) {
      const italicUnderMatch = rest.match(/^_(?!_)([^\n_]+?)_(?![a-zA-Z0-9_])/)
      if (italicUnderMatch && italicUnderMatch[1].trim()) {
        const inner = italicUnderMatch[1]
        const tokenLen = italicUnderMatch[0].length
        const absEnd = absStart + tokenLen
        const innerHtml = renderInlineSegment(inner, absStart + 1, ctx)
        if (isRangeActive(absStart, absEnd, ctx)) {
          out += `<span class="md-src-syntax">_</span><span class="md-src-italic">${innerHtml}</span><span class="md-src-syntax">_</span>`
        } else {
          out += `${hiddenDelim('_')}<em class="md-live-italic">${innerHtml}</em>${hiddenDelim('_')}`
        }
        i += tokenLen
        continue
      }
    }

    // 10. Strikethrough (~~text~~)
    const strikeMatch = rest.match(/^~~([^\n~]+?)~~/)
    if (strikeMatch) {
      const inner = strikeMatch[1]
      const tokenLen = strikeMatch[0].length
      const absEnd = absStart + tokenLen
      if (isRangeActive(absStart, absEnd, ctx)) {
        out += `<span class="md-src-syntax">~~</span><span class="md-src-strike">${escapeHtml(inner)}</span><span class="md-src-syntax">~~</span>`
      } else {
        out += `${hiddenDelim('~~')}<del class="md-live-strike">${escapeHtml(inner)}</del>${hiddenDelim('~~')}`
      }
      i += tokenLen
      continue
    }

    out += escapeHtml(text[i])
    i += 1
  }

  return out
}

/**
 * Merender segmen inline tanpa blok (cocok untuk AiChatComposer di antara token @mention / /skill).
 */
export function renderLiveMarkdownInline(
  text,
  { selStart = -1, selEnd = -1, isFocused = false, baseOffset = 0 } = {}
) {
  return renderInlineSegment(String(text || ''), baseOffset, { selStart, selEnd, isFocused })
}

/**
 * Merender dokumen Markdown gaya Obsidian Live Preview:
 * - Sintaks inline & blok terformat otomatis saat kursor di luar token.
 * - Karakter pembuka/penutup sintaks muncul kembali saat kursor berada di dalam token.
 */
export function renderLiveMarkdownHtml(
  rawText,
  { selStart = -1, selEnd = -1, isFocused = false } = {}
) {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n')
  if (!normalized) return ''

  const ctx = { selStart, selEnd, isFocused }
  const lines = normalized.split('\n')
  const outLines = []

  let offset = 0
  let inCodeFence = false
  let codeFenceMarker = '```'
  let codeFenceLang = ''

  let inMathBlock = false
  let mathBlockStart = 0
  let mathBlockLines = []

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx]
    const lineStart = offset
    const lineEnd = offset + line.length
    offset = lineEnd + 1 // +1 untuk '\n'

    // Sedang di dalam blok kode berpagar ```
    if (inCodeFence) {
      const closeMatch = line.match(/^([ \t]*)(`{3,}|~{3,})([ \t]*)$/)
      if (closeMatch && closeMatch[2][0] === codeFenceMarker[0] && closeMatch[2].length >= codeFenceMarker.length) {
        outLines.push(`${escapeHtml(closeMatch[1])}<span class="md-src-fence">${escapeHtml(closeMatch[2])}</span>${escapeHtml(closeMatch[3])}`)
        inCodeFence = false
        codeFenceLang = ''
      } else {
        const { html } = highlightCodeHtml(line, codeFenceLang)
        const plainCheck = html
          .replace(/<[^>]+>/g, '')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#(?:x27|39);/gi, "'")
          .replace(/&amp;/g, '&')
        const safeLineHtml = plainCheck === line ? html : escapeHtml(line)
        outLines.push(`<span class="md-src-code-line">${safeLineHtml}</span>`)
      }
      continue
    }

    // Sedang di dalam blok matematika $$ ... $$
    if (inMathBlock) {
      mathBlockLines.push(line)
      if (/^[ \t]*\$\$[ \t]*$/.test(line)) {
        const blockEnd = lineEnd
        const rawBlock = mathBlockLines.join('\n')
        const innerTex = mathBlockLines.slice(1, -1).join('\n')
        if (isRangeActive(mathBlockStart, blockEnd, ctx)) {
          const renderedMathLines = mathBlockLines.map((mLine, mIdx) => {
            if (mIdx === 0 || mIdx === mathBlockLines.length - 1) {
              return `<span class="md-src-math-delim">${escapeHtml(mLine)}</span>`
            }
            return highlightMathTex(mLine)
          })
          outLines.push(renderedMathLines.join('\n'))
        } else {
          const katexHtml = renderKatexMarkup(innerTex.trim(), true, rawBlock)
          outLines.push(
            `<span class="md-live-math-block" contenteditable="false" data-raw-text="${escapeAttr(rawBlock)}" data-token-start="${mathBlockStart}" data-token-end="${blockEnd}">${katexHtml}</span>`
          )
        }
        inMathBlock = false
        mathBlockLines = []
      }
      continue
    }

    // Pembuka blok kode ```
    const openFence = line.match(/^([ \t]*)(`{3,}|~{3,})(.*)$/)
    if (openFence) {
      inCodeFence = true
      codeFenceMarker = openFence[2]
      codeFenceLang = openFence[3].trim().split(/\s+/)[0] || ''
      outLines.push(
        `${escapeHtml(openFence[1])}<span class="md-src-fence">${escapeHtml(openFence[2])}</span>` +
          `<span class="md-src-syntax">${escapeHtml(openFence[3])}</span>`
      )
      continue
    }

    // Blok matematika satu baris: $$ ... $$
    const singleMath = line.match(/^[ \t]*\$\$(.+?)\$\$[ \t]*$/)
    if (singleMath && singleMath[1].trim()) {
      if (isRangeActive(lineStart, lineEnd, ctx)) {
        const leadIdx = line.indexOf('$$')
        const trailIdx = line.lastIndexOf('$$')
        outLines.push(
          `${escapeHtml(line.slice(0, leadIdx))}<span class="md-src-math-delim">$$</span>${highlightMathTex(line.slice(leadIdx + 2, trailIdx))}<span class="md-src-math-delim">$$</span>${escapeHtml(line.slice(trailIdx + 2))}`
        )
      } else {
        const katexHtml = renderKatexMarkup(singleMath[1].trim(), true, line)
        outLines.push(
          `<span class="md-live-math-block" contenteditable="false" data-raw-text="${escapeAttr(line)}" data-token-start="${lineStart}" data-token-end="${lineEnd}">${katexHtml}</span>`
        )
      }
      continue
    }

    // Pembuka blok matematika multi-baris $$
    if (/^[ \t]*\$\$[ \t]*$/.test(line)) {
      inMathBlock = true
      mathBlockStart = lineStart
      mathBlockLines = [line]
      continue
    }

    const lineActive = isRangeActive(lineStart, lineEnd, ctx)

    // Heading (# .. ######)
    const headingMatch = line.match(/^(#{1,6})([ \t]+)(.*)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const prefix = `${headingMatch[1]}${headingMatch[2]}`
      const contentOffset = lineStart + prefix.length
      const contentHtml = renderInlineSegment(headingMatch[3], contentOffset, ctx)
      if (lineActive) {
        outLines.push(
          `<span class="md-src-h${level}"><span class="md-src-heading-mark">${escapeHtml(prefix)}</span>${contentHtml}</span>`
        )
      } else {
        outLines.push(
          `<span class="md-live-h${level}">${hiddenDelim(prefix)}${contentHtml}</span>`
        )
      }
      continue
    }

    // Horizontal rule (---, ***, ___)
    if (/^[ \t]*(?:-[ \t]*){3,}$|^[ \t]*(?:\*[ \t]*){3,}$|^[ \t]*(?:_[ \t]*){3,}$/.test(line)) {
      if (lineActive) {
        outLines.push(`<span class="md-src-hr">${escapeHtml(line)}</span>`)
      } else {
        outLines.push(`<span class="md-live-hr" contenteditable="false" data-raw-text="${escapeAttr(line)}"></span>`)
      }
      continue
    }

    // Blockquote (> ...)
    const quoteMatch = line.match(/^([ \t]*>[ \t]?)(.*)$/)
    if (quoteMatch) {
      const prefix = quoteMatch[1]
      const contentHtml = renderInlineSegment(quoteMatch[2], lineStart + prefix.length, ctx)
      if (lineActive) {
        outLines.push(`<span class="md-src-quote-mark">${escapeHtml(prefix)}</span>${contentHtml}`)
      } else {
        outLines.push(`<span class="md-live-quote">${hiddenDelim(prefix)}${contentHtml}</span>`)
      }
      continue
    }

    // Task list (- [ ] / - [x])
    const taskMatch = line.match(/^([ \t]*[-*+][ \t]+)(\[[ xX]\])([ \t]+)(.*)$/)
    if (taskMatch) {
      const prefix = `${taskMatch[1]}${taskMatch[2]}${taskMatch[3]}`
      const contentHtml = renderInlineSegment(taskMatch[4], lineStart + prefix.length, ctx)
      outLines.push(
        `<span class="md-src-list-mark">${escapeHtml(taskMatch[1])}</span>` +
          `<span class="md-src-task">${escapeHtml(taskMatch[2])}</span>` +
          `${escapeHtml(taskMatch[3])}${contentHtml}`
      )
      continue
    }

    // Bullet / ordered list
    const listMatch = line.match(/^([ \t]*(?:[-*+]|\d+[.)])[ \t]+)(.*)$/)
    if (listMatch) {
      const contentHtml = renderInlineSegment(listMatch[2], lineStart + listMatch[1].length, ctx)
      outLines.push(`<span class="md-src-list-mark">${escapeHtml(listMatch[1])}</span>${contentHtml}`)
      continue
    }

    // Paragraf biasa
    outLines.push(renderInlineSegment(line, lineStart, ctx))
  }

  // Jika blok $$ belum ditutup saat user masih mengetik
  if (inMathBlock && mathBlockLines.length > 0) {
    for (let mIdx = 0; mIdx < mathBlockLines.length; mIdx += 1) {
      outLines.push(
        mIdx === 0
          ? `<span class="md-src-math-delim">${escapeHtml(mathBlockLines[mIdx])}</span>`
          : highlightMathTex(mathBlockLines[mIdx])
      )
    }
  }

  let html = outLines.join('\n')
  if (normalized.endsWith('\n')) {
    html += SENTINEL_BR
  }
  return html
}

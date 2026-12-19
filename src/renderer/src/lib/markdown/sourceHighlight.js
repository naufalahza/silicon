import { escapeHtml, highlightCodeHtml } from '../code/codeHighlight.js'

const SENTINEL_BR = '<br data-trailing-sentinel="true">'

function unquoteYamlScalar(val) {
  const s = String(val ?? '').trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
  }
  return s
}

/**
 * Parser sisi renderer untuk file SKILL.md (termasuk frontmatter dan instruksi).
 * Menghindari regex lintas-baris agar field kosong (mis. `description:`) tidak menyerap baris berikutnya.
 */
export function parseSkillDocumentClient(skillId = '', rawContent = '') {
  const normalized = String(rawContent || '').replace(/\r\n/g, '\n')
  let name = skillId || 'Skill'
  let description = ''
  let enabled = true
  let tools = []
  let body = normalized

  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = normalized.slice(fmMatch[0].length).replace(/^\n+/, '')

    let activeListKey = null
    for (const line of fmBlock.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue

      const itemMatch = line.match(/^[ \t]*-[ \t]*(.*?)[ \t]*$/)
      if (itemMatch && activeListKey) {
        const val = unquoteYamlScalar(itemMatch[1])
        if (val && activeListKey === 'tools' && !tools.includes(val)) {
          tools.push(val)
        }
        continue
      }

      const inlineArrayMatch = line.match(/^([a-zA-Z0-9_-]+):[ \t]*\[(.*)\][ \t]*$/)
      if (inlineArrayMatch) {
        const key = inlineArrayMatch[1].toLowerCase()
        const rawItems = inlineArrayMatch[2].trim()
        const parsedItems = rawItems
          ? rawItems.split(',').map((s) => unquoteYamlScalar(s)).filter(Boolean)
          : []
        if (key === 'tools') tools = parsedItems
        activeListKey = null
        continue
      }

      const keyMatch = line.match(/^([a-zA-Z0-9_-]+):[ \t]*(.*?)[ \t]*$/)
      if (keyMatch) {
        const key = keyMatch[1].toLowerCase()
        const rawVal = keyMatch[2]
        if (rawVal === '') {
          if (key === 'tools') {
            activeListKey = key
          } else {
            activeListKey = null
            if (key === 'description') description = ''
          }
          continue
        }
        activeListKey = null
        const val = unquoteYamlScalar(rawVal)
        if (key === 'name') {
          name = val || skillId || 'Skill'
        } else if (key === 'description') {
          description = val
        } else if (key === 'enabled') {
          enabled = val.toLowerCase() === 'true'
        }
        continue
      }

      if (!/^[ \t]/.test(line)) {
        activeListKey = null
      }
    }
  }

  return {
    id: skillId,
    name,
    description,
    enabled,
    tools: tools.length > 0 ? tools : ['read_file'],
    instructions: body
  }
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

/**
 * Menyorot sintaks inline Markdown secara 1-to-1 tanpa mengubah satu karakter pun.
 */
function highlightInlineMarkdown(text) {
  if (!text) return ''
  let out = ''
  let i = 0
  const len = text.length

  while (i < len) {
    const rest = text.slice(i)

    // 1. Escaped character (\*, \`, \$, etc.)
    if (text[i] === '\\' && i + 1 < len && /[\\`*_{}[\]()#+\-.!~$|<>]/.test(text[i + 1])) {
      out += `<span class="md-src-syntax">\\</span>${escapeHtml(text[i + 1])}`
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
        out += `<span class="md-src-code"><span class="md-src-syntax">${escapeHtml(fence)}</span>${escapeHtml(inner)}<span class="md-src-syntax">${escapeHtml(fence)}</span></span>`
        i = closeIdx + ticks
        continue
      }
    }

    // 3. Inline LaTeX math ($...$) — bukan $$
    if (text[i] === '$' && text[i + 1] !== '$') {
      const m = rest.match(/^\$([^\n$]+?)\$/)
      if (m && m[1].trim()) {
        out += `<span class="md-src-math-delim">$</span>${highlightMathTex(m[1])}<span class="md-src-math-delim">$</span>`
        i += m[0].length
        continue
      }
    }

    // 4. Wikilink [[Target]] atau [[Target|Alias]] (mendukung escaped \| di tabel)
    if (rest.startsWith('[[')) {
      const m = rest.match(/^\[\[([^\]\n]+?)\]\]/)
      if (m) {
        const inner = m[1]
        const pipeIdx = inner.indexOf('|')
        const targetPart = pipeIdx !== -1 ? inner.slice(0, pipeIdx) : inner
        const aliasPart = pipeIdx !== -1 ? inner.slice(pipeIdx + 1) : undefined
        out += `<span class="md-src-syntax">[[</span><span class="md-src-wikilink">${escapeHtml(targetPart)}</span>`
        if (aliasPart !== undefined) {
          out += `<span class="md-src-syntax">|</span><span class="md-src-link-label">${escapeHtml(aliasPart)}</span>`
        }
        out += `<span class="md-src-syntax">]]</span>`
        i += m[0].length
        continue
      }
    }

    // 4b. Referensi catatan kaki [^id]
    if (rest.startsWith('[^')) {
      const fnMatch = rest.match(/^\[\^([^\s\]\[\n]+)\](?!:)/)
      if (fnMatch) {
        out += `<span class="md-src-syntax">[^</span><span class="md-src-footnote-ref">${escapeHtml(fnMatch[1])}</span><span class="md-src-syntax">]</span>`
        i += fnMatch[0].length
        continue
      }
    }

    // 5. Image or Link ![alt](url) or [text](url)
    const linkMatch = rest.match(/^(!?)\[([^\]\n]*)\]\(([^)\n]*)\)/)
    if (linkMatch) {
      const bang = linkMatch[1]
      const label = linkMatch[2]
      const url = linkMatch[3]
      out +=
        `<span class="md-src-syntax">${bang}[</span>` +
        `<span class="md-src-link-label">${escapeHtml(label)}</span>` +
        `<span class="md-src-syntax">](</span>` +
        `<span class="md-src-link-url">${escapeHtml(url)}</span>` +
        `<span class="md-src-syntax">)</span>`
      i += linkMatch[0].length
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
    const biMatch = rest.match(/^(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/)
    if (biMatch) {
      out += `<span class="md-src-syntax">${escapeHtml(biMatch[1])}</span><span class="md-src-bold-italic">${escapeHtml(biMatch[2])}</span><span class="md-src-syntax">${escapeHtml(biMatch[1])}</span>`
      i += biMatch[0].length
      continue
    }

    // 8. Bold (**text** atau __text__)
    const boldMatch = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/)
    if (boldMatch) {
      out += `<span class="md-src-syntax">${escapeHtml(boldMatch[1])}</span><span class="md-src-bold">${highlightInlineMarkdown(boldMatch[2])}</span><span class="md-src-syntax">${escapeHtml(boldMatch[1])}</span>`
      i += boldMatch[0].length
      continue
    }

    // 9. Italic (*text* atau _text_)
    const italicStarMatch = rest.match(/^\*(?!\*)([^\n*]+?)\*(?!\*)/)
    if (italicStarMatch && italicStarMatch[1].trim()) {
      out += `<span class="md-src-syntax">*</span><span class="md-src-italic">${highlightInlineMarkdown(italicStarMatch[1])}</span><span class="md-src-syntax">*</span>`
      i += italicStarMatch[0].length
      continue
    }
    const prevChar = i > 0 ? text[i - 1] : ' '
    if (text[i] === '_' && !/[a-zA-Z0-9]/.test(prevChar)) {
      const italicUnderMatch = rest.match(/^_(?!_)([^\n_]+?)_(?![a-zA-Z0-9_])/)
      if (italicUnderMatch && italicUnderMatch[1].trim()) {
        out += `<span class="md-src-syntax">_</span><span class="md-src-italic">${highlightInlineMarkdown(italicUnderMatch[1])}</span><span class="md-src-syntax">_</span>`
        i += italicUnderMatch[0].length
        continue
      }
    }

    // 10. Strikethrough (~~text~~)
    const strikeMatch = rest.match(/^~~([^\n~]+?)~~/)
    if (strikeMatch) {
      out += `<span class="md-src-syntax">~~</span><span class="md-src-strike">${escapeHtml(strikeMatch[1])}</span><span class="md-src-syntax">~~</span>`
      i += strikeMatch[0].length
      continue
    }

    out += escapeHtml(text[i])
    i += 1
  }

  return out
}

function highlightYamlScalarValue(rawVal) {
  if (!rawVal) return ''
  const trimmed = rawVal.trim()
  if (/^(true|false|null|~)$/i.test(trimmed)) {
    return rawVal.replace(trimmed, () => `<span class="md-src-yaml-bool">${escapeHtml(trimmed)}</span>`)
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return rawVal.replace(trimmed, () => `<span class="md-src-yaml-num">${escapeHtml(trimmed)}</span>`)
  }
  if (trimmed === '[]' || trimmed === '{}') {
    return `<span class="md-src-syntax">${escapeHtml(rawVal)}</span>`
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1)
    const lead = rawVal.slice(0, rawVal.indexOf('['))
    const trail = rawVal.slice(rawVal.lastIndexOf(']') + 1)
    return `${escapeHtml(lead)}<span class="md-src-syntax">[</span><span class="md-src-yaml-str">${escapeHtml(inner)}</span><span class="md-src-syntax">]</span>${escapeHtml(trail)}`
  }
  return `<span class="md-src-yaml-str">${escapeHtml(rawVal)}</span>`
}

function highlightYamlLine(line) {
  if (!line) return ''
  if (/^[ \t]*#/.test(line)) {
    return `<span class="md-src-yaml-comment">${escapeHtml(line)}</span>`
  }
  const listItemMatch = line.match(/^([ \t]*)(-)([ \t]+)(.*)$/)
  if (listItemMatch) {
    return (
      escapeHtml(listItemMatch[1]) +
      `<span class="md-src-yaml-bullet">${escapeHtml(listItemMatch[2])}</span>` +
      escapeHtml(listItemMatch[3]) +
      highlightYamlScalarValue(listItemMatch[4])
    )
  }
  const kvMatch = line.match(/^([ \t]*)([a-zA-Z0-9_-]+)(:)([ \t]*)(.*)$/)
  if (kvMatch) {
    return (
      escapeHtml(kvMatch[1]) +
      `<span class="md-src-yaml-key">${escapeHtml(kvMatch[2])}</span>` +
      `<span class="md-src-syntax">${escapeHtml(kvMatch[3])}</span>` +
      escapeHtml(kvMatch[4]) +
      highlightYamlScalarValue(kvMatch[5])
    )
  }
  return escapeHtml(line)
}

function highlightCodeLinesSafe(lines, lang) {
  const joined = lines.join('\n')
  if (!joined) return ''
  const normLang =
    lang === 'question' || lang === 'coding-spec'
      ? 'yaml'
      : lang || 'plaintext'
  const { html } = highlightCodeHtml(joined, normLang)
  // Verifikasi cepat agar karakter tidak pernah berubah dari teks asli
  const plainCheck = html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:x27|39);/gi, "'")
    .replace(/&amp;/g, '&')
  if (plainCheck === joined) {
    return `<span class="md-src-code-block">${html}</span>`
  }
  return `<span class="md-src-code-block">${escapeHtml(joined)}</span>`
}

function highlightSingleMarkdownLine(line) {
  if (!line) return ''

  // Heading (# ... ######) — ukuran font tetap seragam, hanya style warna + bold
  const headingMatch = line.match(/^(#{1,6})([ \t]+)(.*)$/)
  if (headingMatch) {
    const level = headingMatch[1].length
    const cls = `md-src-h${Math.min(6, level)}`
    return (
      `<span class="md-src-heading-mark">${escapeHtml(headingMatch[1] + headingMatch[2])}</span>` +
      `<span class="${cls}">${highlightInlineMarkdown(headingMatch[3])}</span>`
    )
  }

  // Horizontal rule (---, ***, ___)
  if (/^[ \t]*([-*_])(?:\s*\1){2,}[ \t]*$/.test(line)) {
    return `<span class="md-src-hr">${escapeHtml(line)}</span>`
  }

  // Definisi catatan kaki ([^id]: ...)
  const fnDefMatch = line.match(/^([ \t]{0,3}\[\^)([^\s\]\[\n]+)(\]:)([ \t]*)(.*)$/)
  if (fnDefMatch) {
    return (
      `<span class="md-src-syntax">${escapeHtml(fnDefMatch[1])}</span>` +
      `<span class="md-src-footnote-ref">${escapeHtml(fnDefMatch[2])}</span>` +
      `<span class="md-src-syntax">${escapeHtml(fnDefMatch[3])}</span>` +
      escapeHtml(fnDefMatch[4]) +
      highlightInlineMarkdown(fnDefMatch[5])
    )
  }

  // Blockquote (> ...)
  const quoteMatch = line.match(/^([ \t]*(?:>[ \t]?)+)(.*)$/)
  if (quoteMatch) {
    return (
      `<span class="md-src-quote-mark">${escapeHtml(quoteMatch[1])}</span>` +
      `<span class="md-src-quote">${highlightInlineMarkdown(quoteMatch[2])}</span>`
    )
  }

  // Task checklist (- [ ] / - [x])
  const taskMatch = line.match(/^([ \t]*[-*+][ \t]+)(\[[ xX]\])([ \t]*)(.*)$/)
  if (taskMatch) {
    const isChecked = /\[[xX]\]/.test(taskMatch[2])
    const bodyCls = isChecked ? 'md-src-task-done' : ''
    const renderedBody = isChecked
      ? `<span class="${bodyCls}">${escapeHtml(taskMatch[4])}</span>`
      : highlightInlineMarkdown(taskMatch[4])
    return (
      `<span class="md-src-list-mark">${escapeHtml(taskMatch[1])}</span>` +
      `<span class="md-src-task-box">${escapeHtml(taskMatch[2])}</span>` +
      escapeHtml(taskMatch[3]) +
      renderedBody
    )
  }

  // Unordered & Ordered lists
  const listMatch = line.match(/^([ \t]*(?:[-*+]|\d+\.)[ \t]+)(.*)$/)
  if (listMatch) {
    return (
      `<span class="md-src-list-mark">${escapeHtml(listMatch[1])}</span>` +
      highlightInlineMarkdown(listMatch[2])
    )
  }

  // Tabel Markdown (| a | b |)
  if (/^[ \t]*\|/.test(line)) {
    if (/^[ \t]*\|[ \t:| \-]+\|[ \t]*$/.test(line)) {
      return `<span class="md-src-pipe">${escapeHtml(line)}</span>`
    }
    return line
      .split(/(\|)/)
      .map((part) => (part === '|' ? '<span class="md-src-pipe">|</span>' : highlightInlineMarkdown(part)))
      .join('')
  }

  // Single-line display math $$ ... $$
  const singleMathBlock = line.match(/^([ \t]*\$\$)([^$]+)(\$\$[ \t]*)$/)
  if (singleMathBlock) {
    return (
      `<span class="md-src-math-delim">${escapeHtml(singleMathBlock[1])}</span>` +
      highlightMathTex(singleMathBlock[2]) +
      `<span class="md-src-math-delim">${escapeHtml(singleMathBlock[3])}</span>`
    )
  }

  return highlightInlineMarkdown(line)
}

/**
 * Menghasilkan HTML berwarna/ber-style untuk editor teks mentah Markdown atau File Lengkap (Mentah).
 * Menjaga seluruh karakter input secara 1-to-1 dan hanya memakai ukuran font seragam.
 */
export function renderStyledMarkdownSourceHtml(rawText = '', { isRawDocument = false } = {}) {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n')
  if (!normalized) {
    return SENTINEL_BR
  }

  const lines = normalized.split('\n')
  const htmlParts = []
  let i = 0

  // 1. YAML Frontmatter di awal dokumen saat mode Mentah
  if (isRawDocument && lines[0] === '---') {
    let fmEndIdx = -1
    for (let j = 1; j < lines.length; j += 1) {
      if (lines[j] === '---') {
        fmEndIdx = j
        break
      }
    }
    if (fmEndIdx !== -1) {
      htmlParts.push(`<span class="md-src-yaml-delim">${escapeHtml(lines[0])}</span>`)
      for (let j = 1; j < fmEndIdx; j += 1) {
        htmlParts.push(highlightYamlLine(lines[j]))
      }
      htmlParts.push(`<span class="md-src-yaml-delim">${escapeHtml(lines[fmEndIdx])}</span>`)
      i = fmEndIdx + 1
    }
  }

  // 2. Blok & Baris Markdown
  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block (``` atau ~~~)
    const fenceOpen = line.match(/^[ \t]*(`{3,}|~{3,})(.*)$/)
    if (fenceOpen) {
      const fenceToken = fenceOpen[1]
      const fenceChar = fenceToken[0]
      const minLen = fenceToken.length
      const lang = fenceOpen[2].trim().split(/\s+/)[0].toLowerCase() || 'plaintext'
      htmlParts.push(`<span class="md-src-fence">${escapeHtml(line)}</span>`)
      i += 1

      const codeLines = []
      let closed = false
      while (i < lines.length) {
        const cur = lines[i]
        const closeMatch = cur.match(/^[ \t]*(`{3,}|~{3,})[ \t]*$/)
        if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= minLen) {
          if (codeLines.length > 0) {
            htmlParts.push(highlightCodeLinesSafe(codeLines, lang))
          }
          htmlParts.push(`<span class="md-src-fence">${escapeHtml(cur)}</span>`)
          closed = true
          i += 1
          break
        }
        codeLines.push(cur)
        i += 1
      }
      if (!closed && codeLines.length > 0) {
        htmlParts.push(highlightCodeLinesSafe(codeLines, lang))
      }
      continue
    }

    // Multi-line display math $$ ... $$
    if (/^[ \t]*\$\$[ \t]*$/.test(line)) {
      htmlParts.push(`<span class="md-src-math-delim">${escapeHtml(line)}</span>`)
      i += 1
      while (i < lines.length) {
        const cur = lines[i]
        if (/^[ \t]*\$\$[ \t]*$/.test(cur)) {
          htmlParts.push(`<span class="md-src-math-delim">${escapeHtml(cur)}</span>`)
          i += 1
          break
        }
        htmlParts.push(highlightMathTex(cur))
        i += 1
      }
      continue
    }

    htmlParts.push(highlightSingleMarkdownLine(line))
    i += 1
  }

  let out = htmlParts.join('\n')
  if (normalized.endsWith('\n')) {
    out += SENTINEL_BR
  }
  return out
}

/**
 * Membaca teks mentah dan posisi seleksi karakter dari elemen contenteditable="plaintext-only".
 */
export function readSourceDomTextAndOffsets(rootEl) {
  if (!rootEl) {
    return { text: '', selStart: 0, selEnd: 0, direction: 'none' }
  }

  const sel = window.getSelection()
  const activeRange =
    sel && sel.rangeCount > 0 && rootEl.contains(sel.anchorNode) ? sel.getRangeAt(0) : null

  let direction = 'none'
  if (activeRange && !activeRange.collapsed && sel.anchorNode && sel.focusNode) {
    if (sel.anchorNode === sel.focusNode) {
      direction = sel.focusOffset < sel.anchorOffset ? 'backward' : 'forward'
    } else {
      const pos = sel.anchorNode.compareDocumentPosition(sel.focusNode)
      direction = pos & Node.DOCUMENT_POSITION_PRECEDING ? 'backward' : 'forward'
    }
  }

  let text = ''
  let selStart = null
  let selEnd = null

  function checkBoundary(node, offset) {
    if (!activeRange) return
    if (activeRange.startContainer === node && activeRange.startOffset === offset && selStart === null) {
      selStart = text.length
    }
    if (activeRange.endContainer === node && activeRange.endOffset === offset && selEnd === null) {
      selEnd = text.length
    }
  }

  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue || ''
      if (activeRange) {
        if (activeRange.startContainer === node) {
          selStart = text.length + Math.min(val.length, Math.max(0, activeRange.startOffset))
        }
        if (activeRange.endContainer === node) {
          selEnd = text.length + Math.min(val.length, Math.max(0, activeRange.endOffset))
        }
      }
      text += val
      return
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return

    if (node.hasAttribute('data-raw-text')) {
      const raw = node.getAttribute('data-raw-text') || ''
      if (activeRange) {
        if (node.contains(activeRange.startContainer) && selStart === null) {
          selStart = text.length
        }
        if (node.contains(activeRange.endContainer) && selEnd === null) {
          selEnd = text.length + raw.length
        }
      }
      text += raw
      return
    }

    const tag = node.tagName.toLowerCase()
    if (tag === 'br') {
      if (node.hasAttribute('data-trailing-sentinel')) {
        return
      }
      // Browser-inserted placeholder <br> saat elemen benar-benar kosong diabaikan
      if (rootEl.childNodes.length === 1 && !(rootEl.textContent || '')) {
        return
      }
      text += '\n'
      return
    }

    const isBlock = ['div', 'p', 'li'].includes(tag) && node !== rootEl
    if (isBlock && text.length > 0 && !text.endsWith('\n')) {
      text += '\n'
    }

    const children = node.childNodes
    for (let idx = 0; idx < children.length; idx += 1) {
      checkBoundary(node, idx)
      walk(children[idx])
    }
    checkBoundary(node, children.length)
  }

  const children = rootEl.childNodes
  for (let idx = 0; idx < children.length; idx += 1) {
    checkBoundary(rootEl, idx)
    walk(children[idx])
  }
  checkBoundary(rootEl, children.length)

  if (selStart === null) selStart = text.length
  if (selEnd === null) selEnd = selStart
  return { text, selStart, selEnd, direction }
}

export function setSourceDomSelectionOffsets(
  rootEl,
  startOffset = 0,
  endOffset = startOffset,
  direction = 'forward'
) {
  if (!rootEl) return
  const sel = window.getSelection()
  if (!sel) return

  const sentinel = rootEl.querySelector('br[data-trailing-sentinel="true"]')

  function resolvePoint(targetOffset) {
    const target = Math.max(0, Number(targetOffset) || 0)
    const walker = document.createTreeWalker(
      rootEl,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
      {
        acceptNode(n) {
          if (n.nodeType === Node.ELEMENT_NODE) {
            if (n.hasAttribute('data-raw-text')) return NodeFilter.FILTER_ACCEPT
            return NodeFilter.FILTER_SKIP
          }
          let p = n.parentNode
          while (p && p !== rootEl) {
            if (p.nodeType === Node.ELEMENT_NODE && p.hasAttribute('data-raw-text')) {
              return NodeFilter.FILTER_REJECT
            }
            p = p.parentNode
          }
          return NodeFilter.FILTER_ACCEPT
        }
      }
    )
    let pos = 0
    let node = walker.nextNode()
    let lastTextNode = null

    while (node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const raw = node.getAttribute('data-raw-text') || ''
        if (target <= pos + raw.length) {
          const parent = node.parentNode
          const idx = Array.prototype.indexOf.call(parent.childNodes, node)
          if (idx >= 0) {
            return { container: parent, offset: target <= pos ? idx : idx + 1 }
          }
        }
        pos += raw.length
        node = walker.nextNode()
        continue
      }

      const len = node.nodeValue?.length || 0
      if (target < pos + len) {
        return { container: node, offset: target - pos }
      }
      if (target === pos + len) {
        const nextNode = walker.nextNode()
        if (!nextNode && sentinel) {
          const parent = sentinel.parentNode
          const idx = Array.prototype.indexOf.call(parent.childNodes, sentinel)
          if (idx >= 0) {
            return { container: parent, offset: idx }
          }
        }
        if (nextNode && (node.nodeValue || '').endsWith('\n')) {
          if (nextNode.nodeType === Node.TEXT_NODE) {
            return { container: nextNode, offset: 0 }
          }
          const parent = nextNode.parentNode
          const idx = Array.prototype.indexOf.call(parent.childNodes, nextNode)
          if (idx >= 0) return { container: parent, offset: idx }
        }
        return { container: node, offset: len }
      }
      pos += len
      lastTextNode = node
      node = walker.nextNode()
    }

    if (sentinel && sentinel.parentNode) {
      const parent = sentinel.parentNode
      const idx = Array.prototype.indexOf.call(parent.childNodes, sentinel)
      if (idx >= 0) {
        return { container: parent, offset: idx }
      }
    }
    if (lastTextNode) {
      return { container: lastTextNode, offset: lastTextNode.nodeValue?.length || 0 }
    }
    return { container: rootEl, offset: 0 }
  }

  const startPt = resolvePoint(startOffset)
  const endPt = endOffset === startOffset ? startPt : resolvePoint(endOffset)

  try {
    if (
      direction === 'backward' &&
      startOffset !== endOffset &&
      typeof sel.setBaseAndExtent === 'function'
    ) {
      sel.setBaseAndExtent(endPt.container, endPt.offset, startPt.container, startPt.offset)
    } else {
      const range = document.createRange()
      range.setStart(startPt.container, startPt.offset)
      range.setEnd(endPt.container, endPt.offset)
      sel.removeAllRanges()
      sel.addRange(range)
    }
  } catch {
    // Abaikan jika DOM sedang berubah
  }
}

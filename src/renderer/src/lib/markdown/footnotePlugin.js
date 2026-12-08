/**
 * Plugin markdown-it ringan untuk sintaks catatan kaki Markdown standar (`[^label]` & `[^label]: ...`).
 * Mendukung definisi multi-baris, matematika LaTeX & kode di dalam catatan kaki,
 * tautan balik (`↩`), serta atribut `data-footnote-label` untuk round-trip WYSIWYG lossless.
 */

const BLOCK_INTERRUPT_RE = /^(?:#{1,6}(?:\s|$)|```|~~~|>|[-*_](?:\s*\1){2,}\s*$|[-*+]\s+|\d+[.)]\s+|\[\^[^\s\]\[]+\]:)/

function sanitizeFootnoteSlug(label = '') {
  const slug = String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'item'
}

function getFootnoteIds(id, subId, label) {
  const num = id + 1
  const slug = sanitizeFootnoteSlug(label)
  const defId = `fn-${num}-${slug}`
  const refSuffix = subId > 0 ? `-${subId + 1}` : ''
  const refId = `fnref-${num}-${slug}${refSuffix}`
  return { num, defId, refId }
}

function stripIndentCols(line = '', colsToStrip = 4) {
  let col = 0
  let i = 0
  while (i < line.length && col < colsToStrip) {
    const ch = line.charCodeAt(i)
    if (ch === 0x20) {
      col += 1
      i += 1
    } else if (ch === 0x09) {
      col += 4 - (col % 4)
      i += 1
    } else {
      break
    }
  }
  return line.slice(i)
}

function extractRawLine(state, lineIdx) {
  const start = state.bMarks[lineIdx]
  const max = state.eMarks[lineIdx]
  return state.src.slice(start, max)
}

function parseFootnoteDefLabel(lineSrc, startPos, maxPos) {
  if (startPos + 3 >= maxPos) return null
  if (lineSrc.charCodeAt(startPos) !== 0x5b || lineSrc.charCodeAt(startPos + 1) !== 0x5e) {
    return null
  }
  let pos = startPos + 2
  while (pos < maxPos) {
    const ch = lineSrc.charCodeAt(pos)
    if (ch === 0x5d) {
      if (pos === startPos + 2) return null
      if (pos + 1 < maxPos && lineSrc.charCodeAt(pos + 1) === 0x3a) {
        return {
          label: lineSrc.slice(startPos + 2, pos),
          afterColonPos: pos + 2
        }
      }
      return null
    }
    if (ch === 0x5b || ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) {
      return null
    }
    pos += 1
  }
  return null
}

function ensureFootnoteEnv(state) {
  if (!state.env || typeof state.env !== 'object') {
    state.env = {}
  }
  if (!state.env.footnotes || typeof state.env.footnotes !== 'object') {
    state.env.footnotes = {
      refs: new Map(),
      list: [],
      labelToId: new Map()
    }
  }
  return state.env.footnotes
}

function footnoteDefRule(state, startLine, endLine, silent) {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false

  const pos = state.bMarks[startLine] + state.tShift[startLine]
  const max = state.eMarks[startLine]
  const parsed = parseFootnoteDefLabel(state.src, pos, max)
  if (!parsed) return false
  if (silent) return true

  let firstLineStart = parsed.afterColonPos
  while (firstLineStart < max) {
    const ch = state.src.charCodeAt(firstLineStart)
    if (ch !== 0x20 && ch !== 0x09) break
    firstLineStart += 1
  }

  const bodyLines = [state.src.slice(firstLineStart, max)]
  let nextLine = startLine + 1
  let lastContentLine = startLine
  let pendingBlankCount = 0

  while (nextLine < endLine) {
    if (state.isEmpty(nextLine)) {
      pendingBlankCount += 1
      nextLine += 1
      continue
    }

    const indent = state.sCount[nextLine] - state.blkIndent
    const rawLine = extractRawLine(state, nextLine)
    const trimmed = rawLine.trimStart()

    if (pendingBlankCount > 0) {
      if (indent >= 4) {
        for (let b = 0; b < pendingBlankCount; b += 1) {
          bodyLines.push('')
        }
        pendingBlankCount = 0
        bodyLines.push(stripIndentCols(rawLine, 4))
        lastContentLine = nextLine
        nextLine += 1
        continue
      }
      break
    }

    if (indent >= 4) {
      bodyLines.push(stripIndentCols(rawLine, 4))
      lastContentLine = nextLine
      nextLine += 1
      continue
    }

    if (BLOCK_INTERRUPT_RE.test(trimmed)) {
      break
    }

    bodyLines.push(trimmed)
    lastContentLine = nextLine
    nextLine += 1
  }

  const fnEnv = ensureFootnoteEnv(state)
  if (!fnEnv.refs.has(parsed.label)) {
    fnEnv.refs.set(parsed.label, {
      label: parsed.label,
      rawBody: bodyLines.join('\n').trimEnd()
    })
  }

  state.line = lastContentLine + 1
  return true
}

function footnoteRefRule(state, silent) {
  const max = state.posMax
  const start = state.pos
  if (start + 3 > max) return false
  if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5e) {
    return false
  }

  let pos = start + 2
  while (pos < max) {
    const ch = state.src.charCodeAt(pos)
    if (ch === 0x5d) break
    if (ch === 0x5b || ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) {
      return false
    }
    pos += 1
  }
  if (pos >= max || pos === start + 2) return false

  const label = state.src.slice(start + 2, pos)
  const fnEnv = state.env?.footnotes
  if (!fnEnv?.refs?.has(label)) return false

  if (!silent) {
    let id = fnEnv.labelToId.get(label)
    if (id === undefined) {
      id = fnEnv.list.length
      fnEnv.labelToId.set(label, id)
      fnEnv.list.push({
        label,
        count: 0,
        def: fnEnv.refs.get(label),
        referenced: true
      })
    }
    const entry = fnEnv.list[id]
    const subId = entry.count
    entry.count += 1

    const token = state.push('footnote_ref', '', 0)
    token.meta = { id, subId, label }
  }

  state.pos = pos + 1
  return true
}

export function createFootnotePlugin({ editable = false } = {}) {
  return function footnotePlugin(md) {
    const escapeHtml = md.utils.escapeHtml

    md.block.ruler.before('reference', 'footnote_def', footnoteDefRule, {
      alt: ['paragraph', 'reference']
    })
    md.inline.ruler.before('link', 'footnote_ref', footnoteRefRule)

    md.core.ruler.after('inline', 'footnote_tail', (state) => {
      if (state.env?.__insideFootnote) return
      const fnEnv = state.env?.footnotes
      if (!fnEnv) return

      if (editable && fnEnv.refs instanceof Map) {
        for (const [label, def] of fnEnv.refs.entries()) {
          if (!fnEnv.labelToId.has(label)) {
            const id = fnEnv.list.length
            fnEnv.labelToId.set(label, id)
            fnEnv.list.push({
              label,
              count: 0,
              def,
              referenced: false
            })
          }
        }
      }

      if (!Array.isArray(fnEnv.list) || fnEnv.list.length === 0) return

      const Token = state.Token
      const subEnv = { ...state.env, __insideFootnote: true }

      const blockOpen = new Token('footnote_block_open', '', 1)
      state.tokens.push(blockOpen)

      for (let i = 0; i < fnEnv.list.length; i += 1) {
        const entry = fnEnv.list[i]
        const itemOpen = new Token('footnote_open', '', 1)
        itemOpen.meta = {
          id: i,
          label: entry.label,
          referenced: entry.referenced !== false
        }
        state.tokens.push(itemOpen)

        const rawBody = entry.def?.rawBody ?? ''
        const parsedTokens = rawBody ? md.parse(rawBody, subEnv) : []

        if (parsedTokens.length === 0) {
          const pOpen = new Token('paragraph_open', 'p', 1)
          const inlineTok = new Token('inline', '', 0)
          inlineTok.content = ''
          inlineTok.children = []
          const pClose = new Token('paragraph_close', 'p', -1)
          parsedTokens.push(pOpen, inlineTok, pClose)
        }

        const anchorTokens = []
        for (let subId = 0; subId < entry.count; subId += 1) {
          const anchor = new Token('footnote_anchor', '', 0)
          anchor.meta = {
            id: i,
            subId,
            label: entry.label,
            totalRefs: entry.count
          }
          anchorTokens.push(anchor)
        }

        const lastTok = parsedTokens[parsedTokens.length - 1]
        if (anchorTokens.length > 0 && lastTok?.type === 'paragraph_close') {
          const prevInline = parsedTokens[parsedTokens.length - 2]
          if (prevInline?.type === 'inline' && Array.isArray(prevInline.children)) {
            prevInline.children.push(...anchorTokens)
          } else {
            parsedTokens.splice(parsedTokens.length - 1, 0, ...anchorTokens)
          }
        } else if (anchorTokens.length > 0) {
          parsedTokens.push(...anchorTokens)
        }

        state.tokens.push(...parsedTokens)

        const itemClose = new Token('footnote_close', '', -1)
        state.tokens.push(itemClose)
      }

      const blockClose = new Token('footnote_block_close', '', -1)
      state.tokens.push(blockClose)
    })

    const ceAttr = editable ? ' contenteditable="false"' : ''

    md.renderer.rules.footnote_ref = (tokens, idx) => {
      const { id, subId, label } = tokens[idx].meta || { id: 0, subId: 0, label: '1' }
      const { num, defId, refId } = getFootnoteIds(id, subId, label)
      const escLabel = escapeHtml(label)
      return (
        `<sup class="wysiwyg-footnote-ref" data-footnote-label="${escLabel}" data-footnote-index="${num}"${ceAttr}>` +
        `<a id="${escapeHtml(refId)}" href="#${escapeHtml(defId)}" class="wysiwyg-footnote-link" data-footnote-target="${escapeHtml(defId)}" title="Catatan kaki ${num}">[${num}]</a>` +
        `</sup>`
      )
    }

    md.renderer.rules.footnote_block_open = () =>
      `<section class="wysiwyg-footnotes" data-footnotes="true"><hr class="wysiwyg-footnotes-sep" /><ol class="wysiwyg-footnotes-list">\n`

    md.renderer.rules.footnote_block_close = () => `</ol></section>\n`

    md.renderer.rules.footnote_open = (tokens, idx) => {
      const { id, label, referenced } = tokens[idx].meta || { id: 0, label: '1', referenced: true }
      const { num, defId } = getFootnoteIds(id, 0, label)
      const escLabel = escapeHtml(label)
      const unrefAttr = referenced ? '' : ' data-unreferenced="true"'
      return `<li id="${escapeHtml(defId)}" class="wysiwyg-footnote-item" data-footnote-label="${escLabel}" data-footnote-index="${num}"${unrefAttr}>`
    }

    md.renderer.rules.footnote_close = () => `</li>\n`

    md.renderer.rules.footnote_anchor = (tokens, idx) => {
      const { id, subId, label, totalRefs } = tokens[idx].meta || {
        id: 0,
        subId: 0,
        label: '1',
        totalRefs: 1
      }
      const { refId } = getFootnoteIds(id, subId, label)
      const suffix = totalRefs > 1 ? String(subId + 1) : ''
      return ` <a href="#${escapeHtml(refId)}" class="wysiwyg-footnote-backref" data-footnote-target="${escapeHtml(refId)}" title="Kembali ke teks"${ceAttr}>↩${suffix}</a>`
    }
  }
}

/**
 * Menggulir kontainer editor/baca ke target catatan kaki atau referensi balik (`#fn-...` / `#fnref-...`)
 * dan memberi sorotan singkat tanpa membuka URL eksternal.
 */
function normalizeHeadingMatchText(raw = '') {
  return String(raw || '')
    .replace(/\^[a-zA-Z0-9-]+\s*$/, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

function slugifyHeadingMatchText(raw = '') {
  return normalizeHeadingMatchText(raw)
    .replace(/[^a-z0-9\s_-]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function flashScrolledTarget(targetEl) {
  if (!targetEl) return false
  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
  targetEl.classList.add('is-footnote-target')
  window.setTimeout(() => {
    targetEl.classList.remove('is-footnote-target')
  }, 1600)
  return true
}

/**
 * Menggulir kontainer editor/baca ke fragment internal Obsidian (#Heading, #H1#H2, #^block-id)
 * atau ID DOM catatan kaki (#fn-..., #fnref-...).
 */
export function scrollToNoteFragment(rawFragment, containerEl = null) {
  if (!rawFragment || typeof document === 'undefined') return false
  let cleanFragment = String(rawFragment || '').trim().replace(/^#/, '')
  if (!cleanFragment) return false
  try {
    cleanFragment = decodeURIComponent(cleanFragment)
  } catch {
    // Biarkan apa adanya jika bukan percent-encoding valid
  }

  const root = containerEl && typeof containerEl.querySelector === 'function' ? containerEl : document

  if (typeof CSS?.escape === 'function') {
    const byId = root.querySelector(`[id="${CSS.escape(cleanFragment)}"]`) || document.getElementById(cleanFragment)
    if (byId) return flashScrolledTarget(byId)
  }

  if (cleanFragment.startsWith('^')) {
    const blockId = cleanFragment.slice(1).trim()
    if (!blockId) return false
    const escapedSuffix = blockId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const blockSuffixRe = new RegExp(`(?:^|\\s)\\^${escapedSuffix}$`)
    const candidates = root.querySelectorAll(
      'p, li, blockquote, pre, h1, h2, h3, h4, h5, h6, td, div.wysiwyg-math-block, div.wysiwyg-code-block'
    )
    for (const el of candidates) {
      if (el.getAttribute('data-block-id') === blockId) {
        return flashScrolledTarget(el)
      }
      const txt = (el.textContent || '').trim()
      if (blockSuffixRe.test(txt)) {
        return flashScrolledTarget(el)
      }
    }
    return false
  }

  const segments = cleanFragment
    .split('#')
    .map((s) => s.trim())
    .filter(Boolean)
  if (segments.length === 0) return false

  const headings = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))
  if (headings.length === 0) return false

  let searchStartIdx = 0
  let matchedHeading = null
  for (const seg of segments) {
    const segNorm = normalizeHeadingMatchText(seg)
    const segSlug = slugifyHeadingMatchText(seg)
    let foundIdx = -1
    for (let i = searchStartIdx; i < headings.length; i += 1) {
      const hText = headings[i].textContent || ''
      const hNorm = normalizeHeadingMatchText(hText)
      const hSlug = slugifyHeadingMatchText(hText)
      if ((segNorm && hNorm === segNorm) || (segSlug && hSlug === segSlug)) {
        foundIdx = i
        break
      }
    }
    if (foundIdx === -1) {
      matchedHeading = null
      break
    }
    matchedHeading = headings[foundIdx]
    searchStartIdx = foundIdx + 1
  }

  if (!matchedHeading && segments.length > 1) {
    const lastSeg = segments[segments.length - 1]
    const lastNorm = normalizeHeadingMatchText(lastSeg)
    const lastSlug = slugifyHeadingMatchText(lastSeg)
    matchedHeading =
      headings.find((h) => {
        const txt = h.textContent || ''
        return normalizeHeadingMatchText(txt) === lastNorm || slugifyHeadingMatchText(txt) === lastSlug
      }) || null
  }

  return matchedHeading ? flashScrolledTarget(matchedHeading) : false
}

export function scrollToFootnoteTarget(anchorEl, containerEl = null) {
  if (!anchorEl || typeof document === 'undefined') return false
  const href = anchorEl.getAttribute('href') || ''
  const dataTarget = anchorEl.getAttribute('data-footnote-target') || ''
  const targetId = dataTarget || (href.startsWith('#') ? href.slice(1) : '')
  if (!targetId) return false
  return scrollToNoteFragment(targetId, containerEl)
}

/**
 * Svelte Action `use:footnoteAction` untuk menggulir dan menyorot catatan kaki di tampilan baca non-editor.
 */
export function footnoteAction(node) {
  if (!node) return {}
  const handleClick = (e) => {
    const anchor = e.target?.closest?.('a.wysiwyg-footnote-link, a.wysiwyg-footnote-backref, a[href^="#fn"]')
    if (!anchor || !node.contains(anchor)) return
    e.preventDefault()
    e.stopPropagation()
    scrollToFootnoteTarget(anchor, node)
  }
  node.addEventListener('click', handleClick)
  return {
    destroy() {
      node.removeEventListener('click', handleClick)
    }
  }
}

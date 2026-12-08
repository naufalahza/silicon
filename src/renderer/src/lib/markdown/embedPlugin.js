/**
 * Plugin markdown-it untuk konten embed bergaya Markdown (`![alt](target "title")`).
 * Mendukung path relatif workspace (mis. `../../assets/Figures/Figure%203.1.png`),
 * gambar `https://`, serta mempromosikan embed berdiri sendiri menjadi `<figure>`
 * tanpa melonggarkan validasi ketat `isSafeMarkdownLink` pada tautan `<a href>`.
 */

import { isSafeMarkdownEmbedTarget } from './safeLink.js'
import { parseUnencodedRelativeDestination } from './workspaceLinkPlugin.js'

export { isSafeMarkdownEmbedTarget }

function isSpaceCode(code) {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d
}

function normalizeRefKey(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

function embedImageRule(state, silent) {
  const oldPos = state.pos
  const max = state.posMax

  if (state.src.charCodeAt(state.pos) !== 0x21 /* ! */) return false
  if (state.src.charCodeAt(state.pos + 1) !== 0x5b /* [ */) return false

  const labelStart = state.pos + 2
  const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos + 1, false)
  if (labelEnd < 0) return false

  let pos = labelEnd + 1
  let href = ''
  let title = ''

  if (pos < max && state.src.charCodeAt(pos) === 0x28 /* ( */) {
    pos += 1
    while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1
    if (pos >= max) return false

    let destRes = state.md.helpers.parseLinkDestination(state.src, pos, max)
    let afterDestPos = destRes.ok ? destRes.pos : pos
    let skipSpacesAfterDest = afterDestPos
    while (skipSpacesAfterDest < max && isSpaceCode(state.src.charCodeAt(skipSpacesAfterDest))) {
      skipSpacesAfterDest += 1
    }

    // Jika destination gagal karena spasi tidak di-encode (mis. `Figure 3.1.png`), coba fallback aman satu baris
    if (
      !destRes.ok ||
      (skipSpacesAfterDest < max &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x29 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x22 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x27 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x28)
    ) {
      const fallbackRes = parseUnencodedRelativeDestination(state.src, pos, max, state.md.helpers.parseLinkTitle)
      if (fallbackRes.ok) {
        destRes = fallbackRes
      }
    }

    if (destRes.ok) {
      const candidate = String(destRes.str || '').trim()
      if (isSafeMarkdownEmbedTarget(candidate)) {
        href = candidate
        pos = destRes.pos
      } else {
        state.pos = oldPos
        return false
      }
    } else {
      state.pos = oldPos
      return false
    }

    const spaceStart = pos
    while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1

    const titleRes = state.md.helpers.parseLinkTitle(state.src, pos, max)
    if (pos < max && spaceStart !== pos && titleRes.ok) {
      title = titleRes.str
      pos = titleRes.pos
      while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1
    }

    if (pos >= max || state.src.charCodeAt(pos) !== 0x29 /* ) */) {
      state.pos = oldPos
      return false
    }
    pos += 1
  } else {
    const wsRefs = state.env?.workspaceReferences
    const stdRefs = state.env?.references
    if (!wsRefs && !stdRefs) return false
    let label = ''
    if (pos < max && state.src.charCodeAt(pos) === 0x5b /* [ */) {
      const start = pos + 1
      const nextPos = state.md.helpers.parseLinkLabel(state, pos)
      if (nextPos >= 0) {
        label = state.src.slice(start, nextPos)
        pos = nextPos + 1
      } else {
        pos = labelEnd + 1
      }
    } else {
      pos = labelEnd + 1
    }
    if (!label) label = state.src.slice(labelStart, labelEnd)
    const refKey = normalizeRefKey(label)
    const ref =
      (wsRefs && Object.prototype.hasOwnProperty.call(wsRefs, refKey) ? wsRefs[refKey] : null) ||
      (stdRefs && Object.prototype.hasOwnProperty.call(stdRefs, refKey) ? stdRefs[refKey] : null)
    if (!ref || !isSafeMarkdownEmbedTarget(ref.href)) {
      state.pos = oldPos
      return false
    }
    href = ref.href
    title = ref.title || ''
  }

  if (!href) {
    state.pos = oldPos
    return false
  }

  if (!silent) {
    const content = state.src.slice(labelStart, labelEnd)
    const tokens = []
    state.md.inline.parse(content, state.md, state.env, tokens)

    const token = state.push('image', 'img', 0)
    const attrs = [
      ['src', href],
      ['data-embed-src', href],
      ['alt', '']
    ]
    if (title) {
      attrs.push(['title', title])
    }
    token.attrs = attrs
    token.children = tokens
    token.content = content
  }

  state.pos = pos
  state.posMax = max
  return true
}

function getStandaloneImageToken(inlineToken) {
  if (!inlineToken || inlineToken.type !== 'inline' || !Array.isArray(inlineToken.children)) {
    return null
  }
  let foundImg = null
  for (const child of inlineToken.children) {
    if (child.type === 'image') {
      if (foundImg) return null
      foundImg = child
      continue
    }
    if (child.type === 'softbreak' || child.type === 'hardbreak') continue
    if (child.type === 'text' && !(child.content || '').trim()) continue
    return null
  }
  return foundImg
}

export function createEmbedPlugin({ editable = false } = {}) {
  return function embedPlugin(md) {
    const escapeHtml = md.utils.escapeHtml
    const ceAttr = editable ? ' contenteditable="false"' : ''

    md.inline.ruler.at('image', embedImageRule)

    md.core.ruler.after('inline', 'promote_standalone_embeds', (state) => {
      const tokens = state.tokens
      for (let i = 0; i <= tokens.length - 3; i += 1) {
        if (
          tokens[i]?.type === 'paragraph_open' &&
          tokens[i + 1]?.type === 'inline' &&
          tokens[i + 2]?.type === 'paragraph_close'
        ) {
          const imgTok = getStandaloneImageToken(tokens[i + 1])
          if (!imgTok) continue
          const blockTok = new state.Token('embed_block', 'figure', 0)
          blockTok.attrs = imgTok.attrs ? imgTok.attrs.map(([k, v]) => [k, v]) : []
          blockTok.children = imgTok.children
          blockTok.content = imgTok.content
          blockTok.meta = { block: true }
          tokens.splice(i, 3, blockTok)
        }
      }
    })

    const extractTokenMeta = (tokens, idx, options, env, self) => {
      const tok = tokens[idx]
      const rawSrc = tok.attrGet('data-embed-src') || tok.attrGet('src') || ''
      const title = tok.attrGet('title') || ''
      const alt = tok.children?.length
        ? self.renderInlineAsText(tok.children, options, env)
        : tok.content || ''
      return { rawSrc, alt, title }
    }

    md.renderer.rules.embed_block = (tokens, idx, options, env, self) => {
      const { rawSrc, alt, title } = extractTokenMeta(tokens, idx, options, env, self)
      const label = alt || rawSrc.split('/').pop() || rawSrc
      const escSrc = escapeHtml(rawSrc)
      const escAlt = escapeHtml(alt)
      const escTitle = escapeHtml(title)
      const escLabel = escapeHtml(label)
      const deleteBtn = editable
        ? '<button type="button" class="wysiwyg-embed-btn is-delete" data-action="delete-embed" title="Hapus konten">Hapus</button>'
        : ''
      const captionHtml = alt
        ? `<figcaption class="wysiwyg-embed-caption">${escAlt}</figcaption>`
        : ''

      return (
        `<figure class="wysiwyg-embed-block"${ceAttr} data-embed-src="${escSrc}" data-embed-alt="${escAlt}" data-embed-title="${escTitle}" data-embed-state="loading">` +
        `<div class="wysiwyg-embed-stage">` +
        `<div class="wysiwyg-embed-loading">Memuat konten: ${escLabel}</div>` +
        `</div>` +
        `<div class="wysiwyg-embed-actions">` +
        `<button type="button" class="wysiwyg-embed-btn" data-action="zoom-embed" title="Perbesar konten">Perbesar</button>` +
        `<button type="button" class="wysiwyg-embed-btn" data-action="open-embed" title="Buka file atau tautan">Buka</button>` +
        deleteBtn +
        `</div>` +
        captionHtml +
        `</figure>\n`
      )
    }

    md.renderer.rules.image = (tokens, idx, options, env, self) => {
      const { rawSrc, alt, title } = extractTokenMeta(tokens, idx, options, env, self)
      const label = alt || rawSrc.split('/').pop() || rawSrc
      const escSrc = escapeHtml(rawSrc)
      const escAlt = escapeHtml(alt)
      const escTitle = escapeHtml(title)
      return (
        `<span class="wysiwyg-embed-inline"${ceAttr} data-embed-src="${escSrc}" data-embed-alt="${escAlt}" data-embed-title="${escTitle}" data-embed-state="loading">` +
        `<span class="wysiwyg-embed-inline-stage"><span class="wysiwyg-embed-loading">${escapeHtml(label)}</span></span>` +
        `</span>`
      )
    }
  }
}

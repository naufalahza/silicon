import { isSafeMarkdownLink, isSafeWorkspaceRelativeTarget } from './safeLink.js'

const FILE_EXT_LINKIFY_RE =
  /\.(?:md|markdown|py|js|mjs|cjs|ts|tsx|jsx|json|ya?ml|toml|sql|sh|bash|cpp|hpp|c|h|java|rs|go|rb|php|css|html?|xml|svg|png|jpe?g|gif|webp|avif|bmp|ico|pdf|txt|csv|mp3|wav|ogg|m4a|mp4|webm|obj)(?:[?#].*)?$/i

function isSpaceCode(code) {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d
}

function normalizeRefKey(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()
}

export function parseUnencodedRelativeDestination(src, startPos, maxPos, parseLinkTitle) {
  let depth = 0
  let pos = startPos
  while (pos < maxPos) {
    const ch = src.charCodeAt(pos)
    if (ch === 0x0a || ch === 0x0d) return { ok: false, pos: startPos, str: '' }
    if (ch === 0x5c && pos + 1 < maxPos) {
      pos += 2
      continue
    }
    if (depth === 0 && (ch === 0x20 || ch === 0x09) && typeof parseLinkTitle === 'function') {
      let nextPos = pos
      while (nextPos < maxPos && (src.charCodeAt(nextPos) === 0x20 || src.charCodeAt(nextPos) === 0x09)) {
        nextPos += 1
      }
      const nextCh = nextPos < maxPos ? src.charCodeAt(nextPos) : 0
      if (nextCh === 0x22 /* " */ || nextCh === 0x27 /* ' */) {
        const titleRes = parseLinkTitle(src, nextPos, maxPos)
        if (titleRes.ok) {
          let afterTitle = titleRes.pos
          while (
            afterTitle < maxPos &&
            (src.charCodeAt(afterTitle) === 0x20 || src.charCodeAt(afterTitle) === 0x09)
          ) {
            afterTitle += 1
          }
          if (afterTitle < maxPos && src.charCodeAt(afterTitle) === 0x29 /* ) */) {
            const raw = src.slice(startPos, pos).trim()
            if (!raw || /["']/.test(raw)) {
              return { ok: false, pos: startPos, str: '' }
            }
            return { ok: true, pos, str: raw }
          }
        }
      }
    }
    if (ch === 0x28 /* ( */) {
      depth += 1
    } else if (ch === 0x29 /* ) */) {
      if (depth === 0) {
        const raw = src.slice(startPos, pos).trim()
        if (!raw || /["']/.test(raw)) {
          return { ok: false, pos: startPos, str: '' }
        }
        return { ok: true, pos, str: raw }
      }
      depth -= 1
    }
    pos += 1
  }
  return { ok: false, pos: startPos, str: '' }
}

function workspaceLinkRule(state, silent) {
  const oldPos = state.pos
  const max = state.posMax

  if (state.src.charCodeAt(state.pos) !== 0x5b /* [ */) return false
  // Jangan sentuh sintaks catatan kaki `[^...]` atau wikilink `[[...]]`
  const nextChar = state.src.charCodeAt(state.pos + 1)
  if (nextChar === 0x5e /* ^ */ || nextChar === 0x5b /* [ */) return false

  const labelStart = state.pos + 1
  const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos, true)
  if (labelEnd < 0) return false

  let pos = labelEnd + 1
  let href = ''
  let title = ''

  if (pos < max && state.src.charCodeAt(pos) === 0x28 /* ( */) {
    pos += 1
    while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1
    if (pos >= max) return false

    let destRes = state.md.helpers.parseLinkDestination(state.src, pos, max)
    let skipSpacesAfterDest = destRes.ok ? destRes.pos : pos
    while (skipSpacesAfterDest < max && isSpaceCode(state.src.charCodeAt(skipSpacesAfterDest))) {
      skipSpacesAfterDest += 1
    }

    if (
      !destRes.ok ||
      (skipSpacesAfterDest < max &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x29 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x22 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x27 &&
        state.src.charCodeAt(skipSpacesAfterDest) !== 0x28)
    ) {
      const fallbackRes = parseUnencodedRelativeDestination(
        state.src,
        pos,
        max,
        state.md.helpers.parseLinkTitle
      )
      if (fallbackRes.ok) {
        destRes = fallbackRes
      }
    }

    if (!destRes.ok) return false

    const candidate = String(destRes.str || '').trim()
    // Biarkan rule `link` bawaan menangani URL eksternal (`https:`, `http:`, `#anchor`) dan penolakan skema berbahaya
    if (isSafeMarkdownLink(candidate) || !isSafeWorkspaceRelativeTarget(candidate)) {
      return false
    }

    href = candidate
    pos = destRes.pos

    const spaceStart = pos
    while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1

    const titleRes = state.md.helpers.parseLinkTitle(state.src, pos, max)
    if (pos < max && spaceStart !== pos && titleRes.ok) {
      title = titleRes.str
      pos = titleRes.pos
      while (pos < max && isSpaceCode(state.src.charCodeAt(pos))) pos += 1
    }

    if (pos >= max || state.src.charCodeAt(pos) !== 0x29 /* ) */) {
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
    const ref = wsRefs?.[refKey] || stdRefs?.[refKey]
    if (!ref || isSafeMarkdownLink(ref.href) || !isSafeWorkspaceRelativeTarget(ref.href)) {
      return false
    }
    href = ref.href
    title = ref.title || ''
  }

  if (!href) return false

  if (!silent) {
    const oldPosMax = state.posMax
    const openTok = state.push('workspace_link_open', 'a', 1)
    openTok.attrs = [['data-workspace-href', href]]
    if (title) {
      openTok.attrs.push(['data-link-title', title])
    }

    state.pos = labelStart
    state.posMax = labelEnd
    state.md.inline.tokenize(state)

    state.push('workspace_link_close', 'a', -1)
    state.posMax = oldPosMax
  }

  state.pos = pos
  state.posMax = max
  return true
}

function workspaceReferenceRule(state, startLine, _endLine, silent) {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false
  const src = state.src
  let pos = state.bMarks[startLine] + state.tShift[startLine]
  const max = state.eMarks[startLine]

  if (src.charCodeAt(pos) !== 0x5b /* [ */) return false
  if (src.charCodeAt(pos + 1) === 0x5e /* ^ */) return false

  pos += 1
  const labelStart = pos
  let labelEnd = -1
  while (pos < max) {
    const ch = src.charCodeAt(pos)
    if (ch === 0x5b /* [ */) return false
    if (ch === 0x5d /* ] */) {
      labelEnd = pos
      break
    }
    if (ch === 0x5c /* \ */) pos += 1
    pos += 1
  }
  if (labelEnd < 0 || src.charCodeAt(labelEnd + 1) !== 0x3a /* : */) return false

  const rawLabel = src.slice(labelStart, labelEnd)
  const refKey = normalizeRefKey(rawLabel)
  if (!refKey) return false

  pos = labelEnd + 2
  while (pos < max && isSpaceCode(src.charCodeAt(pos))) pos += 1
  if (pos >= max) return false

  const destRes = state.md.helpers.parseLinkDestination(src, pos, max)
  if (!destRes.ok) return false

  const rawHref = String(destRes.str || '').trim()
  // Biarkan rule `reference` bawaan menangani link eksternal/anchor atau menolak skema berbahaya
  if (isSafeMarkdownLink(rawHref) || !isSafeWorkspaceRelativeTarget(rawHref)) {
    return false
  }

  pos = destRes.pos
  const destEndPos = pos
  while (pos < max && isSpaceCode(src.charCodeAt(pos))) pos += 1

  let title = ''
  if (pos > destEndPos && pos < max) {
    const titleRes = state.md.helpers.parseLinkTitle(src, pos, max)
    if (titleRes.ok) {
      title = titleRes.str
      pos = titleRes.pos
      while (pos < max && isSpaceCode(src.charCodeAt(pos))) pos += 1
    } else {
      pos = destEndPos
    }
  }

  if (pos < max) {
    if (title) {
      title = ''
      pos = destEndPos
      while (pos < max && isSpaceCode(src.charCodeAt(pos))) pos += 1
    }
    if (pos < max) return false
  }

  if (silent) return true

  if (!state.env.workspaceReferences) {
    state.env.workspaceReferences = Object.create(null)
  }
  if (!Object.prototype.hasOwnProperty.call(state.env.workspaceReferences, refKey)) {
    state.env.workspaceReferences[refKey] = { href: rawHref, title }
  }
  state.line = startLine + 1
  return true
}

function shouldRevertLinkifyFilename(linkOpenTok, textTok) {
  if (!linkOpenTok || linkOpenTok.markup !== 'linkify' || !textTok || textTok.type !== 'text') {
    return false
  }
  const rawText = String(textTok.content || '').trim()
  if (!rawText || /^https?:\/\//i.test(rawText) || /^mailto:/i.test(rawText)) {
    return false
  }
  return FILE_EXT_LINKIFY_RE.test(rawText)
}

/**
 * Plugin markdown-it untuk tautan berkas relatif workspace (`[Section 6.1](6.1-Heaps.md)`)
 * sekaligus mencegah `linkify` salah menganggap nama file `.md` sebagai domain `http://...md`.
 */
export function createWorkspaceLinkPlugin() {
  return function workspaceLinkPlugin(md) {
    const escapeHtml = md.utils.escapeHtml

    md.block.ruler.before('reference', 'workspace_reference', workspaceReferenceRule)
    md.inline.ruler.before('link', 'workspace_link', workspaceLinkRule)

    md.core.ruler.after('linkify', 'filter_file_linkify', (state) => {
      for (const blockTok of state.tokens) {
        if (blockTok.type !== 'inline' || !Array.isArray(blockTok.children)) continue
        const children = blockTok.children
        let changed = false
        for (let i = 0; i <= children.length - 3; i += 1) {
          const openTok = children[i]
          const textTok = children[i + 1]
          const closeTok = children[i + 2]
          if (
            openTok?.type === 'link_open' &&
            closeTok?.type === 'link_close' &&
            shouldRevertLinkifyFilename(openTok, textTok)
          ) {
            children.splice(i, 3, textTok)
            changed = true
          }
        }
        if (changed) {
          blockTok.children = children
        }
      }
    })

    md.renderer.rules.workspace_link_open = (tokens, idx) => {
      const tok = tokens[idx]
      const href = tok.attrGet('data-workspace-href') || ''
      const title = tok.attrGet('data-link-title') || ''
      const titleAttr = title
        ? ` data-link-title="${escapeHtml(title)}" title="${escapeHtml(title)}"`
        : ` title="${escapeHtml(href)}"`
      return `<a class="wysiwyg-workspace-link" data-workspace-href="${escapeHtml(href)}"${titleAttr} role="link" tabindex="0">`
    }

    md.renderer.rules.workspace_link_close = () => '</a>'
  }
}

export async function openWorkspaceRelativeTarget({
  workspacePath = '',
  notePath = '',
  targetHref = '',
  onOpenNoteFile = null,
  onNotify = null
} = {}) {
  const cleanTarget = String(targetHref || '').trim()
  if (!cleanTarget || !workspacePath) return false
  if (typeof window === 'undefined' || !window.api?.workspace?.resolveLink) return false

  try {
    const res = await window.api.workspace.resolveLink({
      workspacePath,
      currentFilePath: notePath || null,
      targetPath: cleanTarget
    })
    if (!res?.ok || !res.path) {
      onNotify?.('Tautan tidak ditemukan', res?.message || `File "${cleanTarget}" tidak ditemukan di workspace.`)
      return false
    }
    if (res.isMarkdown && typeof onOpenNoteFile === 'function') {
      await onOpenNoteFile(res.path, res.fragment || '')
      return true
    }
    if (window.api?.workspace?.openInDefaultApp) {
      await window.api.workspace.openInDefaultApp({
        workspacePath,
        filePath: res.path
      })
      return true
    }
    return false
  } catch (err) {
    onNotify?.('Gagal membuka tautan', err?.message || `Tidak dapat membuka "${cleanTarget}".`)
    return false
  }
}

/**
 * Svelte Action `use:workspaceLinkAction` untuk membuka tautan relatif workspace
 * di panel baca non-editor (Chat AI, Roadmap, dan Latihan).
 */
export function workspaceLinkAction(node, initialParams = {}) {
  if (!node) return {}
  let params = {
    workspacePath: '',
    notePath: '',
    onOpenNoteFile: null,
    onNotify: null,
    ...(initialParams || {})
  }

  const handleClick = (e) => {
    const linkEl = e.target?.closest?.('.wysiwyg-workspace-link')
    if (!linkEl || !node.contains(linkEl)) return
    const targetHref = linkEl.getAttribute('data-workspace-href') || ''
    if (!targetHref) return
    e.preventDefault()
    e.stopPropagation()
    void openWorkspaceRelativeTarget({
      workspacePath: params.workspacePath,
      notePath: params.notePath,
      targetHref,
      onOpenNoteFile: params.onOpenNoteFile,
      onNotify: params.onNotify
    })
  }

  const handleKeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const linkEl = e.target?.closest?.('.wysiwyg-workspace-link')
      if (linkEl && node.contains(linkEl)) {
        handleClick(e)
      }
    }
  }

  node.addEventListener('click', handleClick)
  node.addEventListener('keydown', handleKeydown)
  return {
    update(nextParams = {}) {
      params = {
        workspacePath: '',
        notePath: '',
        onOpenNoteFile: null,
        onNotify: null,
        ...(nextParams || {})
      }
    },
    destroy() {
      node.removeEventListener('click', handleClick)
      node.removeEventListener('keydown', handleKeydown)
    }
  }
}

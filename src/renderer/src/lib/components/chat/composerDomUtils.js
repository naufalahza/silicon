export function serializeEditorDom(rootEl) {
  if (!rootEl) return ''
  // Contenteditable browsers insert a sentinel <br> when cleared; treat it as empty.
  if (
    !rootEl.querySelector('[data-inline-token]') &&
    String(rootEl.textContent || '').replace(/[\u200B\r\n]/g, '') === '' &&
    rootEl.querySelectorAll('br').length <= 1 &&
    rootEl.querySelectorAll('div, p').length <= 1
  ) {
    return ''
  }
  let out = ''
  const walk = (parent) => {
    const children = Array.from(parent.childNodes || [])
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i]
      if (node.nodeType === Node.TEXT_NODE) {
        out += String(node.textContent || '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ')
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.dataset?.inlineToken) {
          out += node.dataset.raw || node.textContent || ''
        } else if (node.hasAttribute('data-raw-text')) {
          out += node.getAttribute('data-raw-text') || ''
        } else if (node.tagName === 'BR') {
          if (node.hasAttribute('data-trailing-sentinel')) continue
          out += '\n'
        } else if (node.tagName === 'DIV' || node.tagName === 'P') {
          if (out.length > 0 && !out.endsWith('\n')) {
            out += '\n'
          }
          walk(node)
        } else {
          walk(node)
        }
      }
    }
  }
  walk(rootEl)
  return out
}

export function getNodeSerializedLength(node) {
  if (!node) return 0
  if (node.nodeType === Node.TEXT_NODE) {
    return String(node.textContent || '').replace(/\u200B/g, '').length
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    if (node.dataset?.inlineToken) {
      return String(node.dataset.raw || node.textContent || '').length
    }
    if (node.hasAttribute('data-raw-text')) {
      return String(node.getAttribute('data-raw-text') || '').length
    }
    if (node.tagName === 'BR') return node.hasAttribute('data-trailing-sentinel') ? 0 : 1
    let len = 0
    for (const child of Array.from(node.childNodes || [])) {
      len += getNodeSerializedLength(child)
    }
    return len
  }
  return 0
}

function measureDomPointOffset(rootEl, targetNode, targetOffset) {
  let total = 0
  let found = false

  const walk = (node) => {
    if (found) return
    if (node === targetNode) {
      if (node.nodeType === Node.TEXT_NODE) {
        const slice = String(node.textContent || '').slice(0, targetOffset).replace(/\u200B/g, '')
        total += slice.length
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const children = Array.from(node.childNodes || [])
        for (let i = 0; i < Math.min(targetOffset, children.length); i += 1) {
          total += getNodeSerializedLength(children[i])
        }
      }
      found = true
      return
    }
    if (node.nodeType === Node.TEXT_NODE) {
      total += String(node.textContent || '').replace(/\u200B/g, '').length
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.dataset?.inlineToken) {
        if (node.contains(targetNode)) {
          total += String(node.dataset.raw || node.textContent || '').length
          found = true
          return
        }
        total += String(node.dataset.raw || node.textContent || '').length
        return
      }
      if (node.hasAttribute('data-raw-text')) {
        const raw = String(node.getAttribute('data-raw-text') || '')
        if (node.contains(targetNode)) {
          total += raw.length
          found = true
          return
        }
        total += raw.length
        return
      }
      if (node.tagName === 'BR') {
        total += node.hasAttribute('data-trailing-sentinel') ? 0 : 1
        return
      }
      if ((node.tagName === 'DIV' || node.tagName === 'P') && total > 0) {
        total += 1
      }
      for (const child of Array.from(node.childNodes || [])) {
        walk(child)
        if (found) return
      }
    }
  }

  const topChildren = Array.from(rootEl.childNodes || [])
  if (rootEl === targetNode) {
    for (let i = 0; i < Math.min(targetOffset, topChildren.length); i += 1) {
      if (i > 0 && (topChildren[i].tagName === 'DIV' || topChildren[i].tagName === 'P')) {
        total += 1
      }
      total += getNodeSerializedLength(topChildren[i])
    }
    return total
  }

  for (let i = 0; i < topChildren.length; i += 1) {
    walk(topChildren[i])
    if (found) break
  }
  return total
}

export function getCursorOffsetFromDom(rootEl) {
  if (!rootEl) return 0
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return serializeEditorDom(rootEl).length
  const range = sel.getRangeAt(0)
  if (!rootEl.contains(range.endContainer)) return serializeEditorDom(rootEl).length
  return measureDomPointOffset(rootEl, range.endContainer, range.endOffset)
}

export function readSelectionOffsetsFromDom(rootEl) {
  if (!rootEl) return { start: 0, end: 0, direction: 'none' }
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) {
    const end = serializeEditorDom(rootEl).length
    return { start: end, end, direction: 'none' }
  }
  const range = sel.getRangeAt(0)
  if (!rootEl.contains(range.startContainer) || !rootEl.contains(range.endContainer)) {
    const end = serializeEditorDom(rootEl).length
    return { start: end, end, direction: 'none' }
  }
  const start = measureDomPointOffset(rootEl, range.startContainer, range.startOffset)
  const end = range.collapsed
    ? start
    : measureDomPointOffset(rootEl, range.endContainer, range.endOffset)

  let direction = 'none'
  if (!range.collapsed && sel.anchorNode && sel.focusNode) {
    if (sel.anchorNode === sel.focusNode) {
      direction = sel.focusOffset < sel.anchorOffset ? 'backward' : 'forward'
    } else {
      const pos = sel.anchorNode.compareDocumentPosition(sel.focusNode)
      direction = pos & Node.DOCUMENT_POSITION_PRECEDING ? 'backward' : 'forward'
    }
  }
  return { start, end, direction }
}

function resolveDomOffsetPoint(rootEl, targetOffset) {
  let pos = 0
  let result = null
  const clampedTarget = Math.max(0, Number(targetOffset) || 0)

  const walk = (container) => {
    const children = Array.from(container.childNodes || [])
    for (let i = 0; i < children.length; i += 1) {
      if (result) return
      const node = children[i]
      if (node.nodeType === Node.TEXT_NODE) {
        const len = String(node.textContent || '').length
        if (pos + len >= clampedTarget) {
          result = { container: node, offset: Math.max(0, Math.min(len, clampedTarget - pos)) }
          return
        }
        pos += len
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.dataset?.inlineToken || node.hasAttribute('data-raw-text') || node.tagName === 'BR') {
          const len = getNodeSerializedLength(node)
          if (pos + len >= clampedTarget) {
            const parent = node.parentNode
            const idx = Array.prototype.indexOf.call(parent.childNodes, node)
            if (idx >= 0) {
              result = {
                container: parent,
                offset: clampedTarget <= pos || node.hasAttribute('data-trailing-sentinel') ? idx : idx + 1
              }
              return
            }
          }
          pos += len
        } else {
          walk(node)
        }
      }
    }
  }

  walk(rootEl)
  return result
}

export function setSelectionOffsetsInDom(rootEl, startOffset, endOffset = startOffset, direction = 'forward') {
  if (!rootEl) return
  const sel = window.getSelection()
  if (!sel) return

  const startPt = resolveDomOffsetPoint(rootEl, startOffset)
  const endPt = endOffset === startOffset ? startPt : resolveDomOffsetPoint(rootEl, endOffset)

  if (!startPt || !endPt) {
    const range = document.createRange()
    range.selectNodeContents(rootEl)
    range.collapse(false)
    sel.removeAllRanges()
    sel.addRange(range)
    return
  }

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
    // Ignore transient DOM selection mismatches.
  }
}

export function setCursorOffsetInDom(rootEl, targetOffset) {
  setSelectionOffsetsInDom(rootEl, targetOffset, targetOffset, 'none')
}

export function createSvgIconElement(kind, mentionType = '', mentionCategory = '') {
  const svgNS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('w-3', 'h-3', 'shrink-0')

  const addPath = (d) => {
    const p = document.createElementNS(svgNS, 'path')
    p.setAttribute('d', d)
    svg.appendChild(p)
  }
  const addCircle = (cx, cy, r) => {
    const c = document.createElementNS(svgNS, 'circle')
    c.setAttribute('cx', String(cx))
    c.setAttribute('cy', String(cy))
    c.setAttribute('r', String(r))
    svg.appendChild(c)
  }

  if (kind === 'skill') {
    addPath('M15 12h-5')
    addPath('M15 8h-5')
    addPath('M19 17V5a2 2 0 0 0-2-2H4')
    addPath(
      'M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3'
    )
  } else if (mentionType === 'field') {
    addPath(
      'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z'
    )
    addPath('m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65')
    addPath('m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65')
  } else if (mentionType === 'folder') {
    addPath(
      'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
    )
  } else if (mentionType === 'roadmap-node') {
    addPath('M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z')
    addCircle(12, 10, 3)
  } else if (mentionType === 'practice' && mentionCategory === 'coding') {
    addPath('m18 16 4-4-4-4')
    addPath('m6 8-4 4 4 4')
    addPath('m14.5 4-5 16')
  } else if (mentionType === 'practice') {
    addPath('M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z')
    addPath('M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2')
    addPath('m9 14 2 2 4-4')
  } else {
    addPath('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z')
    addPath('M14 2v4a2 2 0 0 0 2 2h4')
    addPath('M10 9H8')
    addPath('M16 13H8')
    addPath('M16 17H8')
  }
  return svg
}

export function createInlineChipElement(seg) {
  const span = document.createElement('span')
  span.setAttribute('contenteditable', 'false')
  span.dataset.inlineToken = seg.kind
  span.dataset.raw = seg.value
  span.className =
    seg.kind === 'skill'
      ? 'inline-chat-token inline-chat-token-skill select-none'
      : 'inline-chat-token inline-chat-token-mention select-none'
  if (seg.kind === 'mention' && seg.mention) {
    span.title = seg.mention.path || seg.mention.fieldName || seg.mention.label || seg.value
  } else if (seg.kind === 'skill' && seg.skill) {
    span.title = seg.skill.description || seg.skill.name || seg.value
  }
  span.appendChild(
    createSvgIconElement(seg.kind, seg.mention?.type || '', seg.mention?.category || '')
  )
  const txt = document.createElement('span')
  txt.textContent = seg.value
  span.appendChild(txt)
  return span
}

export function getDomChipSignatures(rootEl) {
  if (!rootEl) return ''
  return Array.from(rootEl.querySelectorAll('[data-inline-token]'))
    .map((el) => `${el.dataset.inlineToken}:${el.dataset.raw || ''}`)
    .join('|')
}

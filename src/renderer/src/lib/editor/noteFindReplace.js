export const FIND_HIGHLIGHT_ALL = 'note-find-match'
export const FIND_HIGHLIGHT_ACTIVE = 'note-find-active'

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u

function isWordChar(char) {
  return Boolean(char) && WORD_CHAR_RE.test(char)
}

export function isWordBoundary(text, start, end) {
  const before = start > 0 ? text[start - 1] : ''
  const after = end < text.length ? text[end] : ''
  return !isWordChar(before) && !isWordChar(after)
}

export function findTextMatches(text, query, { matchCase = false, wholeWord = false } = {}) {
  const haystack = String(text ?? '')
  const needle = String(query ?? '')
  if (!haystack || !needle) return []

  const searchHaystack = matchCase ? haystack : haystack.toLowerCase()
  const searchNeedle = matchCase ? needle : needle.toLowerCase()
  if (!searchNeedle) return []

  const matches = []
  let fromIndex = 0

  while (fromIndex <= searchHaystack.length - searchNeedle.length) {
    const foundAt = searchHaystack.indexOf(searchNeedle, fromIndex)
    if (foundAt === -1) break

    const endAt = foundAt + searchNeedle.length
    if (!wholeWord || isWordBoundary(haystack, foundAt, endAt)) {
      matches.push({ start: foundAt, end: endAt })
      fromIndex = endAt
    } else {
      fromIndex = foundAt + 1
    }
  }

  return matches
}

export function stepMatchIndex(currentIndex, totalMatches, direction = 1, { wrapAround = true } = {}) {
  if (!Number.isFinite(totalMatches) || totalMatches <= 0) return -1

  const step = direction < 0 ? -1 : 1
  if (currentIndex < 0 || currentIndex >= totalMatches) {
    return step > 0 ? 0 : totalMatches - 1
  }

  const next = currentIndex + step
  if (wrapAround) {
    return ((next % totalMatches) + totalMatches) % totalMatches
  }

  if (next < 0) return 0
  if (next >= totalMatches) return totalMatches - 1
  return next
}

export function replaceSingleMatch(text, match, replacement) {
  const source = String(text ?? '')
  const rep = String(replacement ?? '')
  if (!match || match.start < 0 || match.end < match.start || match.end > source.length) {
    return { nextText: source, nextCaret: 0, replaced: false }
  }

  const nextText = source.slice(0, match.start) + rep + source.slice(match.end)
  return {
    nextText,
    nextCaret: match.start + rep.length,
    replaced: true
  }
}

export function replaceAllMatches(text, query, replacement, options = {}) {
  const source = String(text ?? '')
  const rep = String(replacement ?? '')
  const matches = findTextMatches(source, query, options)
  if (!matches.length) {
    return { nextText: source, count: 0 }
  }

  let cursor = 0
  let result = ''
  for (const match of matches) {
    result += source.slice(cursor, match.start) + rep
    cursor = match.end
  }
  result += source.slice(cursor)

  return { nextText: result, count: matches.length }
}

function shouldSkipElementForSearch(el, rootEl) {
  if (!el || el === rootEl) return false
  const tag = el.tagName
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG') return true
  if (el.classList?.contains('katex-mathml')) return true
  if (el.classList?.contains('md-live-delim')) return true
  if (el.hasAttribute?.('data-mermaid-svg')) return true
  return false
}

export function collectSearchableTextNodes(rootEl) {
  if (!rootEl || typeof document === 'undefined' || !document.createTreeWalker) return []

  const nodes = []
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT
      let parent = node.parentElement
      while (parent && parent !== rootEl) {
        if (shouldSkipElementForSearch(parent, rootEl)) {
          return NodeFilter.FILTER_REJECT
        }
        parent = parent.parentElement
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })

  let current = walker.nextNode()
  while (current) {
    nodes.push(current)
    current = walker.nextNode()
  }
  return nodes
}

function resolveTextPoint(segments, offset) {
  for (const seg of segments) {
    if (offset >= seg.start && offset <= seg.end) {
      return { node: seg.node, offset: offset - seg.start }
    }
  }
  const last = segments[segments.length - 1]
  return last ? { node: last.node, offset: last.node.nodeValue.length } : null
}

export function findDomMatches(rootEl, query, options = {}) {
  const needle = String(query ?? '')
  if (!rootEl || !needle || typeof document === 'undefined') return []

  const textNodes = collectSearchableTextNodes(rootEl)
  if (!textNodes.length) return []

  const segments = []
  let combined = ''
  for (const node of textNodes) {
    const start = combined.length
    const value = node.nodeValue || ''
    combined += value
    segments.push({ node, start, end: combined.length })
  }

  const matches = findTextMatches(combined, needle, options)
  const ranges = []
  for (const match of matches) {
    const startPoint = resolveTextPoint(segments, match.start)
    const endPoint = resolveTextPoint(segments, match.end)
    if (!startPoint || !endPoint) continue

    const range = document.createRange()
    range.setStart(startPoint.node, startPoint.offset)
    range.setEnd(endPoint.node, endPoint.offset)
    ranges.push(range)
  }

  return ranges
}

export function clearFindHighlights() {
  if (typeof CSS === 'undefined' || !CSS.highlights) return
  CSS.highlights.delete(FIND_HIGHLIGHT_ALL)
  CSS.highlights.delete(FIND_HIGHLIGHT_ACTIVE)
}

export function applyFindHighlights(ranges, activeIndex = -1) {
  if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return

  clearFindHighlights()
  if (!ranges?.length) return

  const inactiveRanges = []
  let activeRange = null

  for (let i = 0; i < ranges.length; i += 1) {
    if (i === activeIndex) activeRange = ranges[i]
    else inactiveRanges.push(ranges[i])
  }

  if (inactiveRanges.length) {
    CSS.highlights.set(FIND_HIGHLIGHT_ALL, new Highlight(...inactiveRanges))
  }
  if (activeRange) {
    CSS.highlights.set(FIND_HIGHLIGHT_ACTIVE, new Highlight(activeRange))
  }
}

export function scrollRangeIntoView(range, scrollContainerEl, topOffsetPx = 92) {
  if (!range || !scrollContainerEl) return
  const rect = range.getBoundingClientRect?.()
  if (!rect || (rect.width === 0 && rect.height === 0)) return

  const containerRect = scrollContainerEl.getBoundingClientRect()
  const visibleTop = containerRect.top + topOffsetPx
  const visibleBottom = containerRect.bottom - 36

  if (rect.top < visibleTop) {
    scrollContainerEl.scrollTop -= visibleTop - rect.top + 16
  } else if (rect.bottom > visibleBottom) {
    scrollContainerEl.scrollTop += rect.bottom - visibleBottom + 16
  }
}

export function replaceDomRange(range, replacement) {
  if (!range || typeof document === 'undefined') return false
  const textNode = document.createTextNode(String(replacement ?? ''))
  range.deleteContents()
  range.insertNode(textNode)
  return true
}

export function replaceAllDomRanges(ranges, replacement) {
  if (!ranges?.length) return 0
  let count = 0
  // Iterate backward so mutating later ranges does not invalidate earlier offsets.
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    if (replaceDomRange(ranges[i], replacement)) {
      count += 1
    }
  }
  return count
}

export function getSelectedSingleLineText() {
  if (typeof window === 'undefined') return ''
  const selected = String(window.getSelection?.()?.toString() ?? '')
  if (!selected || selected.includes('\n')) return ''
  return selected.trim()
}

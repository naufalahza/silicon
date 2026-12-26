import { highlightCodeHtml } from '$lib/code/codeHighlight.js'
import { formatCodeSnippet } from '$lib/code/codeFormatter.js'

export function getVisualCaretOffset(rootEl) {
  if (!rootEl) return 0
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return 0
  const range = sel.getRangeAt(0)
  if (!rootEl.contains(range.endContainer)) return 0
  try {
    const pre = range.cloneRange()
    pre.selectNodeContents(rootEl)
    pre.setEnd(range.endContainer, range.endOffset)
    return pre.toString().length
  } catch {
    return 0
  }
}

export function setVisualCaretOffset(rootEl, targetOffset) {
  if (!rootEl) return
  const sel = window.getSelection()
  if (!sel) return
  const clamped = Math.max(0, Number(targetOffset) || 0)
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null)
  let pos = 0
  let node = walker.nextNode()
  while (node) {
    const len = node.nodeValue?.length || 0
    if (pos + len >= clamped) {
      const r = document.createRange()
      r.setStart(node, Math.max(0, Math.min(len, clamped - pos)))
      r.collapse(true)
      sel.removeAllRanges()
      sel.addRange(r)
      return
    }
    pos += len
    node = walker.nextNode()
  }
  const r = document.createRange()
  if (clamped === 0 && rootEl.firstElementChild) {
    r.setStart(rootEl.firstElementChild, 0)
    r.collapse(true)
  } else {
    r.selectNodeContents(rootEl)
    r.collapse(false)
  }
  sel.removeAllRanges()
  sel.addRange(r)
}

export function isNonZeroRect(rect) {
  return Boolean(rect && (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0))
}

export function getValidRangeRect(range, editorEl) {
  if (!range) return null
  const rect = range.getBoundingClientRect()
  if (isNonZeroRect(rect)) return rect

  const clientRects = range.getClientRects?.()
  if (clientRects && clientRects.length > 0) {
    const candidate = clientRects[clientRects.length - 1]
    if (isNonZeroRect(candidate)) return candidate
  }

  let node = range.startContainer
  if (node && editorEl && node === editorEl) {
    const children = editorEl.children
    if (children.length > 0) {
      const idx = Math.min(Math.max(0, range.startOffset), children.length - 1)
      const childRect = children[idx]?.getBoundingClientRect?.()
      if (isNonZeroRect(childRect)) return childRect
    }
  }

  if (node && node.nodeType === Node.TEXT_NODE) {
    node = node.parentElement
  } else if (node && node.nodeType === Node.ELEMENT_NODE && node.childNodes.length > 0) {
    const idx = Math.min(Math.max(0, range.startOffset), node.childNodes.length - 1)
    const childAtOffset = node.childNodes[idx]
    if (childAtOffset && childAtOffset.nodeType === Node.ELEMENT_NODE && childAtOffset.tagName !== 'BR') {
      const childRect = childAtOffset.getBoundingClientRect?.()
      if (isNonZeroRect(childRect)) return childRect
    }
  }

  if (node && node.nodeType === Node.ELEMENT_NODE) {
    const elRect = node.getBoundingClientRect()
    if (isNonZeroRect(elRect)) return elRect
  }

  return null
}

export function getRelativeCoordsFromRange(
  range,
  editorScrollEl,
  editorEl,
  { popupWidth = 288, popupHeight = 220, fallbackClient = null } = {}
) {
  if (!editorScrollEl) return { top: 80, left: 40 }
  const containerRect = editorScrollEl.getBoundingClientRect()
  const rect = getValidRangeRect(range, editorEl)

  let rawTop
  let rawLeft
  if (rect) {
    rawTop = rect.bottom - containerRect.top + editorScrollEl.scrollTop + 6
    rawLeft = rect.left - containerRect.left
  } else if (fallbackClient && (fallbackClient.x > 0 || fallbackClient.y > 0)) {
    rawTop = fallbackClient.y - containerRect.top + editorScrollEl.scrollTop + 6
    rawLeft = fallbackClient.x - containerRect.left
  } else {
    rawTop = editorScrollEl.scrollTop + 80
    rawLeft = 48
  }

  const minVisibleTop = editorScrollEl.scrollTop + 12
  const maxVisibleTop = editorScrollEl.scrollTop + Math.max(40, editorScrollEl.clientHeight - popupHeight - 12)
  let top = Math.max(minVisibleTop, rawTop)
  if (top > maxVisibleTop) {
    const anchorTop = rect
      ? rect.top - containerRect.top + editorScrollEl.scrollTop
      : fallbackClient
        ? fallbackClient.y - containerRect.top + editorScrollEl.scrollTop
        : rawTop
    const flippedTop = anchorTop - popupHeight - 6
    top = flippedTop >= minVisibleTop ? flippedTop : maxVisibleTop
  }

  const maxLeft = Math.max(16, containerRect.width - popupWidth - 16)
  const left = Math.max(16, Math.min(maxLeft, rawLeft))
  return { top, left }
}

export function isSelectionInsideCodeBlock(editorEl) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return false
  let node = sel.anchorNode
  while (node && node !== editorEl) {
    if (
      node.nodeType === Node.ELEMENT_NODE &&
      (node.classList?.contains('wysiwyg-code-block') || node.classList?.contains('wysiwyg-mermaid-block'))
    ) {
      return true
    }
    node = node.parentNode
  }
  return false
}

export function getActiveBlockElement(editorEl) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !editorEl) return null
  let node = sel.anchorNode
  while (node && node !== editorEl) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase()
      if (['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote'].includes(tag)) {
        return node
      }
    }
    node = node.parentNode
  }
  return null
}

export function placeCaretAtEnd(el) {
  if (!el) return
  const range = document.createRange()
  range.selectNodeContents(el)
  range.collapse(false)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

export function placeCaretAfterNode(node) {
  if (!node || !node.parentNode) return
  const range = document.createRange()
  range.setStartAfter(node)
  range.collapse(true)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
}

export function stripTriggerBeforeCaret(triggerToken) {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return
  const range = sel.getRangeAt(0)
  if (range.startContainer.nodeType === Node.TEXT_NODE) {
    const val = range.startContainer.nodeValue || ''
    const before = val.slice(0, range.startOffset)
    const triggerIdx = before.lastIndexOf(triggerToken)
    if (triggerIdx !== -1) {
      const delRange = document.createRange()
      delRange.setStart(range.startContainer, triggerIdx)
      delRange.setEnd(range.startContainer, range.startOffset)
      delRange.deleteContents()
    }
  }
}

export function refreshCodeBlockHighlighting(codeBlock, langOverride = null) {
  if (!codeBlock) return
  const select = codeBlock.querySelector('.wysiwyg-code-lang-select')
  const lang = langOverride || select?.value || codeBlock.getAttribute('data-lang') || 'plaintext'
  const codeEl = codeBlock.querySelector('pre code')
  if (!codeEl) return
  const raw = (codeEl.textContent || '').replace(/\r\n/g, '\n')
  const { html, language } = highlightCodeHtml(raw, lang)
  codeEl.className = `hljs language-${language}`
  codeEl.innerHTML = html
}

export async function formatCodeBlockInDom(codeBlock, formatBtn, { onSync, onNotify }) {
  if (!codeBlock) return
  const select = codeBlock.querySelector('.wysiwyg-code-lang-select')
  const lang = select?.value || codeBlock.getAttribute('data-lang') || 'plaintext'
  const codeEl = codeBlock.querySelector('pre code')
  if (!codeEl) return
  const raw = (codeEl.textContent || '').replace(/\r\n/g, '\n')
  if (!raw.trim()) return

  if (formatBtn) formatBtn.disabled = true
  try {
    const res = await formatCodeSnippet(raw, lang)
    if (!codeEl.isConnected) return
    const currentRaw = (codeEl.textContent || '').replace(/\r\n/g, '\n')
    if (currentRaw !== raw) return
    if (!res.ok) {
      onNotify('Gagal merapikan kode', res.error || 'Periksa kembali sintaks kode pada blok ini.')
      return
    }
    const { html, language } = highlightCodeHtml(res.formatted, lang)
    codeEl.className = `hljs language-${language}`
    codeEl.innerHTML = html
    if (res.changed) {
      onSync()
    }
    if (formatBtn && formatBtn.isConnected) {
      const nextLabel = res.changed ? 'Dirapikan' : 'Sudah rapi'
      formatBtn.setAttribute('data-formatted', 'true')
      formatBtn.setAttribute('title', nextLabel)
      formatBtn.setAttribute('aria-label', nextLabel)
      setTimeout(() => {
        if (!formatBtn.isConnected) return
        formatBtn.removeAttribute('data-formatted')
        formatBtn.setAttribute('title', 'Rapikan / format kode')
        formatBtn.setAttribute('aria-label', 'Rapikan kode')
      }, 1300)
    }
  } finally {
    if (formatBtn && formatBtn.isConnected) formatBtn.disabled = false
  }
}

export function closestMathContainer(node) {
  const el = node instanceof Element ? node : node?.parentElement
  return el?.closest?.('.wysiwyg-math-block, .wysiwyg-math-inline, .katex') || null
}

export function handleReadModeMathCopy(e) {
  if (!e.clipboardData) return
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return

  const range = sel.getRangeAt(0).cloneRange()
  const startMath = closestMathContainer(range.startContainer)
  if (startMath) range.setStartBefore(startMath)
  const endMath = closestMathContainer(range.endContainer)
  if (endMath) range.setEndAfter(endMath)

  const fragment = range.cloneContents()
  if (!fragment.querySelector('.wysiwyg-math-block, .wysiwyg-math-inline, .katex-mathml')) {
    return
  }

  const htmlContents = Array.from(fragment.childNodes)
    .map((node) => (node instanceof Text ? node.textContent : node.outerHTML))
    .join('')
  e.clipboardData.setData('text/html', htmlContents)

  fragment.querySelectorAll('.wysiwyg-math-block').forEach((blockEl) => {
    const rawLatex = blockEl.getAttribute('data-latex') || blockEl.querySelector('annotation')?.textContent || ''
    const clean = rawLatex.trim()
    const tex = clean.includes('\n') ? `$$\n${clean}\n$$` : `$$${clean}$$`
    blockEl.replaceWith(document.createTextNode(tex))
  })

  fragment.querySelectorAll('.wysiwyg-math-inline').forEach((inlineEl) => {
    const rawLatex = inlineEl.getAttribute('data-latex') || inlineEl.querySelector('annotation')?.textContent || ''
    const clean = rawLatex.trim()
    inlineEl.replaceWith(document.createTextNode(`$${clean}$`))
  })

  fragment.querySelectorAll('.katex').forEach((katexEl) => {
    const ann = katexEl.querySelector('annotation')?.textContent?.trim() || ''
    const isDisp = Boolean(katexEl.closest('.katex-display'))
    const tex = isDisp ? `$$${ann}$$` : `$${ann}$`
    katexEl.replaceWith(document.createTextNode(tex))
  })

  const scratch = document.createElement('div')
  scratch.style.cssText = 'position:fixed;left:-99999px;top:0;white-space:pre-wrap;pointer-events:none;'
  scratch.appendChild(fragment)
  document.body.appendChild(scratch)
  const plainText = scratch.innerText
  scratch.remove()

  e.clipboardData.setData('text/plain', plainText)
  e.preventDefault()
}

export function computeSourceBlockIndent(text, selStart, selEnd, shiftKey) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1
  const lineEndIdx = text.indexOf('\n', selEnd)
  const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx
  const block = text.slice(lineStart, blockEnd)
  const lines = block.split('\n')
  let deltaFirst = 0
  let deltaTotal = 0
  const updated = lines.map((ln, idx) => {
    if (!shiftKey) {
      if (idx === 0) deltaFirst = 2
      deltaTotal += 2
      return '  ' + ln
    }
    const m = ln.match(/^ {1,2}|^\t/)
    const removed = m ? m[0].length : 0
    if (idx === 0) deltaFirst = -removed
    deltaTotal -= removed
    return ln.slice(removed)
  })
  const nextText = text.slice(0, lineStart) + updated.join('\n') + text.slice(blockEnd)
  const nextStart = Math.max(lineStart, selStart + deltaFirst)
  const nextEnd = Math.max(nextStart, selEnd + deltaTotal)
  return { nextText, nextStart, nextEnd }
}

export function handleVisualFocusOutInDom(e, onSync) {
  if (!(e.target instanceof HTMLElement)) return
  const codeEl = e.target.closest('.wysiwyg-code-block pre code')
  if (codeEl) refreshCodeBlockHighlighting(codeEl.closest('.wysiwyg-code-block'))
  const mermaidCodeEl = e.target.closest('.wysiwyg-mermaid-block .wysiwyg-mermaid-source code')
  if (mermaidCodeEl) {
    const mBlock = mermaidCodeEl.closest('.wysiwyg-mermaid-block')
    if (mBlock) {
      mBlock.setAttribute('data-mermaid', (mermaidCodeEl.textContent || '').replace(/\r\n/g, '\n'))
      onSync()
    }
  }
}

export function selectAllEditorContents(editorEl) {
  if (!editorEl) return false
  editorEl.focus()
  const range = document.createRange()
  range.selectNodeContents(editorEl)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
  return true
}

export function focusFirstEditorChild(editorEl) {
  if (!editorEl) return
  editorEl.focus()
  if (editorEl.firstChild) {
    const range = document.createRange()
    range.setStart(editorEl.firstChild, 0)
    range.collapse(true)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}

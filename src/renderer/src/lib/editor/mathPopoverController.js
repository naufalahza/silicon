import {
  buildMathBlockHtml,
  buildInlineMathHtml
} from '$lib/markdown/noteSerializer.js'
import {
  placeCaretAtEnd,
  placeCaretAfterNode
} from './wysiwygDomHelpers.js'

export function resizeMathTextareaDom({ mathTextareaEl, mathMeasureEl, mathPopoverEl, editorScrollEl, latex }) {
  if (!mathTextareaEl) return 200
  const raw = latex || ''
  const longestLine = raw.split('\n').reduce((best, line) => (line.length > best.length ? line : best), '')
  const containerWidth = editorScrollEl?.clientWidth || 720
  const minW = 200
  const maxW = Math.max(minW, Math.min(580, containerWidth - 36))
  let boxWidth = minW
  if (mathMeasureEl) {
    mathMeasureEl.textContent = (raw ? longestLine : 'x^2 + y^2 = r^2') || ' '
    boxWidth = Math.max(minW, Math.min(maxW, Math.ceil(mathMeasureEl.getBoundingClientRect().width + 32)))
  }
  if (mathPopoverEl) mathPopoverEl.style.width = `${boxWidth}px`
  mathTextareaEl.style.height = 'auto'
  const nextH = Math.min(320, Math.max(24, mathTextareaEl.scrollHeight))
  mathTextareaEl.style.height = `${nextH}px`
  mathTextareaEl.style.overflowY = mathTextareaEl.scrollHeight > 320 ? 'auto' : 'hidden'
  return boxWidth
}

export function computeMathPopoverCoords(targetEl, editorScrollEl, boxWidth = 200) {
  if (!targetEl || !editorScrollEl) return { top: 90, left: 48 }
  const rect = targetEl.getBoundingClientRect()
  const cRect = editorScrollEl.getBoundingClientRect()
  const maxLeft = Math.max(16, cRect.width - (boxWidth || 200) - 16)
  return {
    top: rect.bottom - cRect.top + editorScrollEl.scrollTop + 6,
    left: Math.max(16, Math.min(maxLeft, rect.left - cRect.left))
  }
}

export function finalizeMathTargetOnClose({ targetEl, latex, displayMode, editorEl, restoreEditorCaret, onSync }) {
  const cleanLatex = (latex || '').trim()
  if (!targetEl) return
  targetEl.classList.remove('is-math-editing')
  if (!cleanLatex) {
    const fallbackSibling = targetEl.nextElementSibling || targetEl.previousElementSibling
    targetEl.remove()
    if (editorEl && !editorEl.innerHTML.trim()) editorEl.innerHTML = '<p><br></p>'
    onSync()
    if (restoreEditorCaret && editorEl) {
      editorEl.focus()
      if (fallbackSibling && editorEl.contains(fallbackSibling)) placeCaretAtEnd(fallbackSibling)
      else if (editorEl.firstElementChild) placeCaretAtEnd(editorEl.firstElementChild)
    }
    return
  }
  if (restoreEditorCaret && editorEl && targetEl.isConnected) {
    editorEl.focus()
    if (displayMode) {
      const nextEl = targetEl.nextElementSibling
      if (nextEl) placeCaretAtEnd(nextEl)
      else placeCaretAfterNode(targetEl)
    } else {
      const nextSib = targetEl.nextSibling
      if (nextSib && nextSib.nodeType === Node.TEXT_NODE) {
        const range = document.createRange()
        range.setStart(nextSib, nextSib.nodeValue?.startsWith('\u00A0') ? 1 : 0)
        range.collapse(true)
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      } else {
        placeCaretAfterNode(targetEl)
      }
    }
  }
}

export function createMathTargetInEditor({
  editorEl,
  isBlock,
  initialLatex,
  compactInlineFractions,
  insertHtmlBlockAtSelection,
  onSync
}) {
  if (isBlock) {
    return {
      target: insertHtmlBlockAtSelection(buildMathBlockHtml(initialLatex, true), null, { focusAfter: false }),
      latex: initialLatex
    }
  }
  let resolvedLatex = initialLatex
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0 && editorEl?.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0)
    const selectedText = range.toString().trim()
    if (selectedText && !selectedText.includes('\n')) resolvedLatex = selectedText
    const temp = document.createElement('span')
    temp.innerHTML = buildInlineMathHtml(resolvedLatex, true, compactInlineFractions)
    const target = temp.firstElementChild
    range.deleteContents()
    range.insertNode(target)
    const nextSib = target.nextSibling
    if (
      !nextSib ||
      (nextSib.nodeType === Node.TEXT_NODE &&
        !(nextSib.nodeValue || '').startsWith('\u00A0') &&
        !(nextSib.nodeValue || '').startsWith(' '))
    ) {
      target.after(document.createTextNode('\u00A0'))
    }
    onSync()
    return { target, latex: resolvedLatex }
  }
  const inserted = insertHtmlBlockAtSelection(
    `<p>${buildInlineMathHtml(resolvedLatex, true, compactInlineFractions)}\u00A0</p>`,
    null,
    { focusAfter: false }
  )
  return { target: inserted?.querySelector('.wysiwyg-math-inline') || null, latex: resolvedLatex }
}

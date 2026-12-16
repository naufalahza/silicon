import {
  buildMermaidBlockHtml,
  buildWikilinkHtml
} from '$lib/markdown/noteSerializer.js'
import {
  isSelectionInsideCodeBlock,
  placeCaretAtEnd,
  placeCaretAfterNode,
  stripTriggerBeforeCaret
} from './wysiwygDomHelpers.js'

export function insertMermaidBlockInEditor(insertHtmlBlockAtSelection, initialCode) {
  const code =
    initialCode ?? 'flowchart TD\n    A[Mulai] --> B[Proses]\n    B --> C[Selesai]'
  const node = insertHtmlBlockAtSelection(buildMermaidBlockHtml(code, true), null)
  if (node) {
    node.setAttribute('data-view', 'code')
    const toggleBtn = node.querySelector('[data-action="toggle-mermaid-view"]')
    if (toggleBtn) toggleBtn.textContent = 'Diagram'
    const codeEl = node.querySelector('.wysiwyg-mermaid-source code')
    if (codeEl) {
      codeEl.focus()
      placeCaretAtEnd(codeEl)
    }
  }
}

export function insertTaskItemInEditor(insertHtmlBlockAtSelection, initialText, onSync) {
  const ul = insertHtmlBlockAtSelection(
    `<ul><li class="wysiwyg-task-item" data-checked="false"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox" /></label><span class="wysiwyg-task-text"><br></span></li></ul>`,
    '.wysiwyg-task-text'
  )
  const textSpan = ul?.querySelector('.wysiwyg-task-text')
  if (textSpan) {
    if (initialText) {
      textSpan.textContent = String(initialText)
      onSync()
    }
    placeCaretAtEnd(textSpan)
  }
}

export function insertWikilinkInEditor({ targetTitle, alias = '', editorEl, restoreSavedSelection, onSync }) {
  const cleanTarget = String(targetTitle || '').trim()
  if (!cleanTarget || !editorEl) return false
  restoreSavedSelection()
  stripTriggerBeforeCaret('[[')
  const temp = document.createElement('span')
  temp.innerHTML = buildWikilinkHtml(cleanTarget, alias, true)
  const pill = temp.firstElementChild
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0 && pill) {
    sel.getRangeAt(0).insertNode(pill)
    const space = document.createTextNode('\u00A0')
    pill.after(space)
    placeCaretAfterNode(space)
  }
  onSync()
  return true
}

export function executeVisualSlashCommand(cmdId, actions) {
  if (cmdId === 'h1') actions.applyHeading(1)
  else if (cmdId === 'h2') actions.applyHeading(2)
  else if (cmdId === 'h3') actions.applyHeading(3)
  else if (cmdId === 'bullet') actions.execFormat('insertUnorderedList')
  else if (cmdId === 'ordered') actions.execFormat('insertOrderedList')
  else if (cmdId === 'task') actions.insertTaskItem('')
  else if (cmdId === 'quote') actions.execFormat('formatBlock', 'blockquote')
  else if (cmdId === 'code') actions.insertCodeBlock('plaintext', '')
  else if (cmdId === 'mermaid') actions.insertMermaidBlock()
  else if (cmdId === 'math-block') actions.openMathEditor({ displayMode: true, targetEl: null })
  else if (cmdId === 'math-inline') actions.openMathEditor({ displayMode: false, targetEl: null })
  else if (cmdId === 'wikilink') actions.triggerWikilinkFromToolbar()
  else if (cmdId === 'table') actions.insertTableBlock()
  else if (cmdId === 'divider') actions.insertHorizontalRule()
}

export function computeSelectionBubblePosition({ editorMode, editorEl, editorScrollEl }) {
  if (editorMode !== 'visual' || !editorEl || !editorScrollEl) return { visible: false }
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0 || isSelectionInsideCodeBlock(editorEl)) {
    return { visible: false }
  }
  const range = sel.getRangeAt(0)
  if (!editorEl.contains(range.commonAncestorContainer) || !range.toString().trim()) {
    return { visible: false }
  }
  const rect = range.getBoundingClientRect()
  const cRect = editorScrollEl.getBoundingClientRect()
  const top = Math.max(8, rect.top - cRect.top + editorScrollEl.scrollTop - 44)
  const left = Math.max(120, Math.min(cRect.width - 140, rect.left + rect.width / 2 - cRect.left))
  return { visible: true, top, left }
}

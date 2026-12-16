import { markdownToEditorHtml } from '$lib/markdown/noteSerializer.js'
import {
  isSelectionInsideCodeBlock,
  getActiveBlockElement,
  placeCaretAtEnd,
  getRelativeCoordsFromRange,
  formatCodeBlockInDom
} from './wysiwygDomHelpers.js'
import { handleEnterBlockShortcuts } from './markdownShortcuts.js'

export function detectSlashOrWikiTriggerInDom({ editorEl, editorScrollEl, saveCurrentSelection }) {
  if (isSelectionInsideCodeBlock(editorEl)) return { type: 'none' }
  const sel = window.getSelection()
  if (
    !sel ||
    sel.rangeCount === 0 ||
    !sel.isCollapsed ||
    sel.getRangeAt(0).startContainer.nodeType !== Node.TEXT_NODE
  ) {
    return { type: 'none' }
  }
  const range = sel.getRangeAt(0)
  const before = (range.startContainer.nodeValue || '').slice(0, range.startOffset)
  const wikiMatch = before.match(/\[\[([^\[\]\n]*)$/)
  if (wikiMatch) {
    saveCurrentSelection()
    const coords = getRelativeCoordsFromRange(range, editorScrollEl, editorEl)
    return { type: 'wiki', top: coords.top, left: coords.left, query: wikiMatch[1] }
  }
  const slashMatch = before.match(/(?:^|\s)\/([a-zA-Z0-9-]*)$/)
  if (slashMatch) {
    saveCurrentSelection()
    const coords = getRelativeCoordsFromRange(range, editorScrollEl, editorEl)
    return { type: 'slash', top: coords.top, left: coords.left, query: slashMatch[1] }
  }
  return { type: 'none' }
}

export function handleVisualKeydownEvent(e, ctx) {
  const {
    editorEl,
    slashMenu,
    filteredSlashCommands,
    setSlashMenu,
    executeSlashCommand,
    wikiMenu,
    filteredWikiNotes,
    setWikiMenu,
    insertWikilinkNode,
    performVisualUndo,
    performVisualRedo,
    execFormat,
    toggleInlineCode,
    openLinkEditor,
    openMathEditor,
    onSync,
    onNotify
  } = ctx

  if (slashMenu.visible) {
    const count = filteredSlashCommands.length
    if (e.key === 'ArrowDown' && count > 0) {
      e.preventDefault()
      setSlashMenu({ ...slashMenu, selectedIndex: (slashMenu.selectedIndex + 1) % count })
      return
    }
    if (e.key === 'ArrowUp' && count > 0) {
      e.preventDefault()
      setSlashMenu({ ...slashMenu, selectedIndex: (slashMenu.selectedIndex - 1 + count) % count })
      return
    }
    if (e.key === 'Enter' && count > 0) {
      e.preventDefault()
      executeSlashCommand(filteredSlashCommands[slashMenu.selectedIndex]?.id)
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setSlashMenu({ ...slashMenu, visible: false })
      return
    }
  }

  if (wikiMenu.visible) {
    const totalItems = filteredWikiNotes.length + (wikiMenu.query.trim() ? 1 : 0)
    if (e.key === 'ArrowDown' && totalItems > 0) {
      e.preventDefault()
      setWikiMenu({ ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex + 1) % totalItems })
      return
    }
    if (e.key === 'ArrowUp' && totalItems > 0) {
      e.preventDefault()
      setWikiMenu({ ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex - 1 + totalItems) % totalItems })
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (wikiMenu.selectedIndex < filteredWikiNotes.length) {
        insertWikilinkNode(filteredWikiNotes[wikiMenu.selectedIndex].title)
      } else if (wikiMenu.query.trim()) {
        insertWikilinkNode(wikiMenu.query.trim())
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setWikiMenu({ ...wikiMenu, visible: false })
      return
    }
  }

  if (e.ctrlKey || e.metaKey) {
    const key = e.key.toLowerCase()
    if (key === 'z' && !e.shiftKey && !e.altKey) { e.preventDefault(); performVisualUndo(); return }
    if (((key === 'z' && e.shiftKey) || key === 'y') && !e.altKey) { e.preventDefault(); performVisualRedo(); return }
    if (key === 'b') { e.preventDefault(); execFormat('bold'); return }
    if (key === 'i') { e.preventDefault(); execFormat('italic'); return }
    if (key === 'e') { e.preventDefault(); toggleInlineCode(); return }
    if (key === 'k') { e.preventDefault(); openLinkEditor(); return }
  }

  if (isSelectionInsideCodeBlock(editorEl)) {
    if (e.shiftKey && e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      const codeBlock = window.getSelection()?.anchorNode?.parentElement?.closest?.('.wysiwyg-code-block')
      if (codeBlock) {
        formatCodeBlockInDom(codeBlock, codeBlock.querySelector('[data-action="format-code"]'), { onSync, onNotify })
      }
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      document.execCommand('insertText', false, '  ')
      onSync()
      return
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault()
      const codeBlock = window.getSelection()?.anchorNode?.parentElement?.closest?.('.wysiwyg-code-block')
      if (codeBlock) {
        let nextP = codeBlock.nextElementSibling
        if (!nextP || nextP.tagName.toLowerCase() !== 'p') {
          nextP = document.createElement('p')
          nextP.innerHTML = '<br>'
          codeBlock.after(nextP)
        }
        editorEl?.focus()
        placeCaretAtEnd(nextP)
      }
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      document.execCommand('insertText', false, '\n')
      onSync()
      return
    }
    return
  }

  if (e.key === 'Enter' && handleEnterBlockShortcuts({ e, editorEl, openMathEditor, onSync })) {
    return
  }

  if (e.key === 'Tab') {
    const block = getActiveBlockElement(editorEl)
    if (block && block.tagName.toLowerCase() === 'li') {
      e.preventDefault()
      document.execCommand(e.shiftKey ? 'outdent' : 'indent')
      onSync()
    }
  }
}

export function insertPastedTextInEditor({ plain, asPlainText, editorEl, compactInlineFractions, onSync }) {
  if (!plain || !editorEl) return
  if (asPlainText || isSelectionInsideCodeBlock(editorEl)) {
    document.execCommand('insertText', false, plain)
    onSync()
    return
  }
  const looksLikeMarkdown = /(^#{1,6}\s|^[-*]\s|^\d+\.\s|\*\*[^*]+\*\*|```|\$\$|\[\[[^\]]+\]\])/m.test(plain)
  if (looksLikeMarkdown) {
    document.execCommand('insertHTML', false, markdownToEditorHtml(plain, { compactInlineFractions }))
  } else {
    document.execCommand('insertText', false, plain)
  }
  onSync()
}

export async function copySelectionTextToClipboard() {
  const text = window.getSelection()?.toString() || ''
  if (!text) return false
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text)
    else document.execCommand('copy')
  } catch {
    document.execCommand('copy')
  }
  return true
}

export async function cutSelectionInEditor(editorEl, onSync) {
  const sel = window.getSelection()
  const text = sel?.toString() || ''
  if (!text || !sel || sel.rangeCount === 0) return
  await copySelectionTextToClipboard()
  sel.getRangeAt(0).deleteContents()
  if (editorEl && !editorEl.innerHTML.trim()) editorEl.innerHTML = '<p><br></p>'
  onSync()
}

export function buildContextMenuStateFromEvent(e, editorEl, saveCurrentSelection) {
  const sel = window.getSelection()
  const hasActiveInEditor =
    sel && sel.rangeCount > 0 && editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)
  if (!hasActiveInEditor && document.caretRangeFromPoint) {
    const caretRange = document.caretRangeFromPoint(e.clientX, e.clientY)
    if (caretRange && editorEl.contains(caretRange.startContainer)) {
      sel?.removeAllRanges()
      sel?.addRange(caretRange)
    }
  }
  saveCurrentSelection()
  const updatedSel = window.getSelection()
  const hasSelection = Boolean(
    updatedSel &&
      updatedSel.rangeCount > 0 &&
      !updatedSel.isCollapsed &&
      editorEl.contains(updatedSel.getRangeAt(0).commonAncestorContainer) &&
      updatedSel.toString().length > 0
  )
  const x = Math.max(8, Math.min(window.innerWidth - 252, e.clientX))
  const y = Math.max(8, Math.min(window.innerHeight - 368, e.clientY))
  return {
    visible: true,
    x,
    y,
    clientX: e.clientX,
    clientY: e.clientY,
    flipSubmenuLeft: x + 464 > window.innerWidth,
    flipSubmenuUp: y + 360 > window.innerHeight,
    activeSubmenu: null,
    hasSelection,
    inCodeBlock: isSelectionInsideCodeBlock(editorEl)
  }
}

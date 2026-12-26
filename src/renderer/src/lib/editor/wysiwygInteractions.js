import {
  renderKatexHtml,
  buildMermaidBlockHtml
} from '$lib/markdown/noteSerializer.js'
import { renderEnhancedKatexHtml } from '$lib/markdown/mathUtils.js'
import { isMermaidLanguage } from '$lib/markdown/mermaidRenderer.js'
import { scrollToFootnoteTarget } from '$lib/markdown/footnotePlugin.js'
import { openWorkspaceRelativeTarget } from '$lib/markdown/workspaceLinkPlugin.js'
import { isSafeMarkdownLink, isSafeWorkspaceRelativeTarget } from '$lib/markdown/safeLink.js'
import {
  getCodeLanguageIconSvg,
  handleCopyCodeButton,
  toggleCodeBlockLineNumbers
} from '$lib/code/codeLanguageIcons.js'
import {
  getActiveBlockElement,
  placeCaretAtEnd,
  placeCaretAfterNode,
  refreshCodeBlockHighlighting,
  formatCodeBlockInDom
} from './wysiwygDomHelpers.js'

export function updateInlineMathNodesInDom(editorEl, compactPref) {
  if (!editorEl) return
  const inlineNodes = editorEl.querySelectorAll('.wysiwyg-math-inline')
  for (const mathNode of inlineNodes) {
    const rawLatex =
      mathNode.getAttribute('data-latex') || mathNode.getAttribute('data-math-latex') || ''
    if (rawLatex) {
      mathNode.setAttribute('data-math-latex', rawLatex)
      const res = renderEnhancedKatexHtml(rawLatex, {
        displayMode: false,
        compactInlineFractions: compactPref
      })
      if (res.html) {
        mathNode.innerHTML = res.html
        mathNode.classList.toggle('is-compacted-math', Boolean(res.wasCompacted))
      } else {
        mathNode.innerHTML = renderKatexHtml(rawLatex, false, {
          compactInlineFractions: compactPref
        })
        mathNode.classList.remove('is-compacted-math')
      }
    }
  }
}

export function updateTargetMathLiveDom(targetEl, rawLatex, displayMode, compactPref) {
  if (!targetEl) return
  const cleanLatex = String(rawLatex || '').trim()
  targetEl.setAttribute('data-latex', cleanLatex)
  targetEl.setAttribute('data-math-latex', cleanLatex)
  if (displayMode) {
    const holder = targetEl.querySelector('.wysiwyg-math-rendered')
    if (holder) {
      holder.innerHTML = renderKatexHtml(cleanLatex, true)
    }
  } else if (!cleanLatex) {
    targetEl.innerHTML = '<span class="wysiwyg-math-empty">rumus</span>'
    targetEl.classList.remove('is-compacted-math')
  } else {
    const res = renderEnhancedKatexHtml(cleanLatex, {
      displayMode: false,
      compactInlineFractions: compactPref
    })
    targetEl.innerHTML =
      res.html ||
      renderKatexHtml(cleanLatex, false, {
        compactInlineFractions: compactPref
      })
    targetEl.classList.toggle('is-compacted-math', Boolean(res.wasCompacted))
  }
}

export function insertHtmlBlockInEditor(editorEl, htmlString, focusSelector = null, options = {}) {
  const { focusAfter = true } = options
  if (!editorEl) return null
  editorEl.focus()

  const wrapper = document.createElement('div')
  wrapper.innerHTML = htmlString.trim()
  const newNode = wrapper.firstElementChild
  if (!newNode) return null

  const activeBlock = getActiveBlockElement(editorEl)
  if (activeBlock && activeBlock.parentNode === editorEl) {
    const isEmptyBlock = !activeBlock.textContent?.trim()
    if (isEmptyBlock) {
      activeBlock.replaceWith(newNode)
    } else {
      activeBlock.after(newNode)
    }
  } else {
    editorEl.appendChild(newNode)
  }

  // Ensure a trailing paragraph exists so users can always continue typing below block widgets
  if (!newNode.nextElementSibling) {
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    newNode.after(p)
  }

  if (focusAfter) {
    if (focusSelector) {
      const target = newNode.querySelector(focusSelector)
      if (target) {
        target.focus()
        placeCaretAtEnd(target)
      }
    } else if (newNode.nextElementSibling) {
      placeCaretAtEnd(newNode.nextElementSibling)
    }
  }

  return newNode
}

export function toggleInlineCodeInEditor(editorEl) {
  if (!editorEl) return false
  editorEl.focus()
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return false
  const range = sel.getRangeAt(0)

  let parent = range.commonAncestorContainer
  if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentNode
  if (
    parent &&
    parent.nodeType === Node.ELEMENT_NODE &&
    parent.tagName.toLowerCase() === 'code' &&
    !parent.closest('.wysiwyg-code-block')
  ) {
    const textNode = document.createTextNode(parent.textContent || '')
    parent.parentNode.replaceChild(textNode, parent)
    placeCaretAfterNode(textNode)
    return true
  }

  const selectedText = range.toString()
  const codeEl = document.createElement('code')
  codeEl.textContent = selectedText || 'kode'
  range.deleteContents()
  range.insertNode(codeEl)
  const space = document.createTextNode('\u00A0')
  codeEl.after(space)
  if (selectedText) {
    placeCaretAfterNode(space)
  } else {
    const r = document.createRange()
    r.selectNodeContents(codeEl)
    sel.removeAllRanges()
    sel.addRange(r)
  }
  return true
}

export function applyLinkToSelection({ rawInput, text, restoreSavedSelection, onNotify }) {
  if (!rawInput) return false
  const looksLikeWorkspaceFile =
    /^(?:\.\.?\/|\/)/.test(rawInput) ||
    (/\.(?:md|markdown|pdf|png|jpe?g|gif|webp|avif|svg|txt|csv|json|py|js|ts|html?)(?:[?#].*)?$/i.test(
      rawInput
    ) &&
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawInput))

  const isWorkspaceLink = looksLikeWorkspaceFile && isSafeWorkspaceRelativeTarget(rawInput)
  let cleanUrl = rawInput
  if (!isWorkspaceLink && !cleanUrl.startsWith('#') && !/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`
  }
  if (!isWorkspaceLink && !isSafeMarkdownLink(cleanUrl)) {
    onNotify('Tautan tidak valid', 'Gunakan URL https/http, anchor #, atau path berkas relatif di workspace.')
    return false
  }

  const label = text.trim() || cleanUrl
  restoreSavedSelection()
  const sel = window.getSelection()
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0)
    const a = document.createElement('a')
    if (isWorkspaceLink) {
      a.className = 'wysiwyg-workspace-link'
      a.setAttribute('data-workspace-href', cleanUrl)
      a.title = cleanUrl
      a.setAttribute('role', 'link')
      a.tabIndex = 0
    } else {
      a.href = cleanUrl
      if (!cleanUrl.startsWith('#')) {
        a.target = '_blank'
        a.rel = 'noopener noreferrer'
      }
    }
    a.textContent = label
    range.deleteContents()
    range.insertNode(a)
    const space = document.createTextNode(' ')
    a.after(space)
    placeCaretAfterNode(space)
  }
  return true
}

export function handleVisualEditorClickEvent(e, ctx) {
  const {
    editorEl,
    editorScrollEl,
    editorMode,
    workspacePath,
    notePath,
    firstTag,
    onSync,
    onNotify,
    onOpenMathEditor,
    onOpenWikilink,
    onOpenNoteFile,
    onScrollToFragment
  } = ctx
  const target = e.target
  if (!target || !(target instanceof HTMLElement)) return

  if (target.tagName.toLowerCase() === 'input' && target.getAttribute('type') === 'checkbox') {
    const li = target.closest('li.wysiwyg-task-item')
    if (li) {
      li.setAttribute('data-checked', target.checked ? 'true' : 'false')
      onSync()
    }
    return
  }

  const formatBtn = target.closest('[data-action="format-code"]')
  if (formatBtn) {
    e.preventDefault()
    e.stopPropagation()
    const codeBlock = formatBtn.closest('.wysiwyg-code-block')
    formatCodeBlockInDom(codeBlock, formatBtn, { onSync, onNotify })
    return
  }

  const copyBtn = target.closest('[data-action="copy-code"]')
  if (copyBtn) {
    e.stopPropagation()
    handleCopyCodeButton(copyBtn)
    return
  }

  const lineNumBtn = target.closest('[data-action="toggle-code-line-numbers"]')
  if (lineNumBtn) {
    e.stopPropagation()
    toggleCodeBlockLineNumbers(lineNumBtn)
    return
  }

  const removeWidgetBlock = (block) => {
    if (!block) return
    block.remove()
    if (editorEl && !editorEl.innerHTML.trim()) {
      editorEl.innerHTML = '<p><br></p>'
    }
    onSync()
  }

  const delMermaidBtn = target.closest('[data-action="delete-mermaid"]')
  if (delMermaidBtn) {
    removeWidgetBlock(delMermaidBtn.closest('.wysiwyg-mermaid-block'))
    return
  }

  const delEmbedBtn = target.closest('[data-action="delete-embed"]')
  if (delEmbedBtn && editorMode === 'visual') {
    e.preventDefault()
    e.stopPropagation()
    removeWidgetBlock(delEmbedBtn.closest('.wysiwyg-embed-block'))
    return
  }

  const delCodeBtn = target.closest('[data-action="delete-code"]')
  if (delCodeBtn) {
    removeWidgetBlock(delCodeBtn.closest('.wysiwyg-code-block'))
    return
  }

  const mathEl = target.closest('.wysiwyg-math-inline, .wysiwyg-math-block')
  if (mathEl && editorMode === 'visual') {
    e.preventDefault()
    onOpenMathEditor({
      displayMode: mathEl.classList.contains('wysiwyg-math-block'),
      targetEl: mathEl
    })
    return
  }

  const wikiEl = target.closest('.wysiwyg-wikilink')
  if (wikiEl) {
    e.preventDefault()
    const linkTarget = wikiEl.getAttribute('data-target') || wikiEl.textContent?.trim()
    if (linkTarget) {
      if (linkTarget.startsWith('#')) {
        onScrollToFragment(linkTarget.slice(1))
      } else {
        onOpenWikilink(linkTarget, firstTag, notePath)
      }
    }
    return
  }

  const wsLink = target.closest('.wysiwyg-workspace-link')
  if (wsLink) {
    const wsHref = wsLink.getAttribute('data-workspace-href') || ''
    if (e.ctrlKey || e.metaKey || editorMode === 'read') {
      e.preventDefault()
      e.stopPropagation()
      if (wsHref) {
        void openWorkspaceRelativeTarget({
          workspacePath,
          notePath,
          targetHref: wsHref,
          onOpenNoteFile,
          onNotify
        })
      }
    }
    return
  }

  const anchor = target.closest('a[href]')
  if (anchor) {
    const href = anchor.getAttribute('href') || ''
    const isFootnoteAnchor =
      anchor.hasAttribute('data-footnote-target') ||
      anchor.classList.contains('wysiwyg-footnote-link') ||
      anchor.classList.contains('wysiwyg-footnote-backref')
    if (href.startsWith('#') || isFootnoteAnchor) {
      if (editorMode === 'read' || e.ctrlKey || e.metaKey || isFootnoteAnchor) {
        e.preventDefault()
        e.stopPropagation()
        scrollToFootnoteTarget(anchor, editorScrollEl)
      }
      return
    }
    if (e.ctrlKey || e.metaKey || editorMode === 'read') {
      e.preventDefault()
      if (href) window.api?.workspace?.openExternalUrl?.(href)
    }
  }
}

export function handleVisualEditorChangeEvent(e, onSync) {
  const target = e.target
  if (target instanceof HTMLSelectElement && target.classList.contains('wysiwyg-code-lang-select')) {
    const codeBlock = target.closest('.wysiwyg-code-block')
    if (codeBlock) {
      if (isMermaidLanguage(target.value)) {
        const rawCode = (codeBlock.querySelector('pre code')?.textContent || '').replace(/\r\n/g, '\n')
        const wrapper = document.createElement('div')
        wrapper.innerHTML = buildMermaidBlockHtml(rawCode, true)
        const mBlock = wrapper.firstElementChild
        if (mBlock) {
          codeBlock.replaceWith(mBlock)
          onSync()
        }
        return
      }
      codeBlock.setAttribute('data-lang', target.value)
      const iconSlot = codeBlock.querySelector('.wysiwyg-code-icon-slot')
      if (iconSlot) {
        iconSlot.innerHTML = getCodeLanguageIconSvg(target.value)
      }
      refreshCodeBlockHighlighting(codeBlock, target.value)
      onSync()
    }
  }
}

export function handleReadModeClickEvent(e, ctx) {
  const {
    editorScrollEl,
    workspacePath,
    notePath,
    firstTag,
    onOpenWikilink,
    onOpenNoteFile,
    onNotify,
    onScrollToFragment
  } = ctx
  const target = e.target
  if (!target || !(target instanceof HTMLElement)) return

  const wikiEl = target.closest('.wysiwyg-wikilink')
  if (wikiEl) {
    e.preventDefault()
    const linkTarget = wikiEl.getAttribute('data-target') || wikiEl.textContent?.trim()
    if (linkTarget) {
      if (linkTarget.startsWith('#')) {
        onScrollToFragment(linkTarget.slice(1))
      } else {
        onOpenWikilink(linkTarget, firstTag, notePath)
      }
    }
    return
  }

  const copyBtn = target.closest('[data-action="copy-code"]')
  if (copyBtn) {
    e.stopPropagation()
    handleCopyCodeButton(copyBtn)
    return
  }

  const lineNumBtn = target.closest('[data-action="toggle-code-line-numbers"]')
  if (lineNumBtn) {
    e.stopPropagation()
    toggleCodeBlockLineNumbers(lineNumBtn)
    return
  }

  const wsLink = target.closest('.wysiwyg-workspace-link')
  if (wsLink) {
    e.preventDefault()
    e.stopPropagation()
    const wsHref = wsLink.getAttribute('data-workspace-href') || ''
    if (wsHref) {
      void openWorkspaceRelativeTarget({
        workspacePath,
        notePath,
        targetHref: wsHref,
        onOpenNoteFile,
        onNotify
      })
    }
    return
  }

  const anchor = target.closest('a[href]')
  if (anchor) {
    const href = anchor.getAttribute('href') || ''
    const isFootnoteAnchor =
      anchor.hasAttribute('data-footnote-target') ||
      anchor.classList.contains('wysiwyg-footnote-link') ||
      anchor.classList.contains('wysiwyg-footnote-backref')
    e.preventDefault()
    if (href.startsWith('#') || isFootnoteAnchor) {
      scrollToFootnoteTarget(anchor, editorScrollEl)
      return
    }
    if (href) window.api?.workspace?.openExternalUrl?.(href)
  }
}

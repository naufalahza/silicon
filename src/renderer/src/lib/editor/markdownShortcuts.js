import {
  buildCodeBlockHtml,
  buildMermaidBlockHtml,
  buildInlineMathHtml,
  buildWikilinkHtml
} from '$lib/markdown/noteSerializer.js'
import { isMermaidLanguage } from '$lib/markdown/mermaidRenderer.js'
import {
  isSelectionInsideCodeBlock,
  getActiveBlockElement,
  placeCaretAtEnd
} from './wysiwygDomHelpers.js'

export function tryApplyBlockMarkdownShortcut({ editorEl, openMathEditor }) {
  if (isSelectionInsideCodeBlock(editorEl)) return false
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false

  const block = getActiveBlockElement(editorEl)
  if (!block || !['p', 'div'].includes(block.tagName.toLowerCase())) return false

  const text = (block.textContent || '').replace(/\u00A0/g, ' ')

  const headingMatch = text.match(/^(#{1,4})\s(.*)$/)
  if (headingMatch) {
    const level = headingMatch[1].length
    const rest = headingMatch[2]
    const h = document.createElement(`h${level}`)
    if (rest) h.textContent = rest
    else h.innerHTML = '<br>'
    block.replaceWith(h)
    placeCaretAtEnd(h)
    return true
  }

  const taskMatch = text.match(/^(?:-\s*\[([ xX]?)\]|\[([ xX]?)\])\s(.*)$/)
  if (taskMatch) {
    const mark = (taskMatch[1] || taskMatch[2] || '').toLowerCase()
    const checked = mark === 'x'
    const rest = taskMatch[3]
    const ul = document.createElement('ul')
    ul.innerHTML = `<li class="wysiwyg-task-item" data-checked="${checked ? 'true' : 'false'}"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox"${checked ? ' checked' : ''} /></label><span class="wysiwyg-task-text"><br></span></li>`
    const textSpan = ul.querySelector('.wysiwyg-task-text')
    if (rest && textSpan) textSpan.textContent = rest
    block.replaceWith(ul)
    placeCaretAtEnd(textSpan)
    return true
  }

  const bulletMatch = text.match(/^[-*]\s(.*)$/)
  if (bulletMatch) {
    const ul = document.createElement('ul')
    const li = document.createElement('li')
    if (bulletMatch[1]) li.textContent = bulletMatch[1]
    else li.innerHTML = '<br>'
    ul.appendChild(li)
    block.replaceWith(ul)
    placeCaretAtEnd(li)
    return true
  }

  const orderedMatch = text.match(/^1\.\s(.*)$/)
  if (orderedMatch) {
    const ol = document.createElement('ol')
    const li = document.createElement('li')
    if (orderedMatch[1]) li.textContent = orderedMatch[1]
    else li.innerHTML = '<br>'
    ol.appendChild(li)
    block.replaceWith(ol)
    placeCaretAtEnd(li)
    return true
  }

  const quoteMatch = text.match(/^>\s(.*)$/)
  if (quoteMatch) {
    const bq = document.createElement('blockquote')
    const p = document.createElement('p')
    if (quoteMatch[1]) p.textContent = quoteMatch[1]
    else p.innerHTML = '<br>'
    bq.appendChild(p)
    block.replaceWith(bq)
    placeCaretAtEnd(p)
    return true
  }

  if (/^---\s$/.test(text)) {
    const hr = document.createElement('hr')
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    block.replaceWith(hr)
    hr.after(p)
    placeCaretAtEnd(p)
    return true
  }

  const fenceMatch = text.match(/^```([a-zA-Z0-9_+-]*)\s$/)
  if (fenceMatch) {
    const lang = fenceMatch[1] || 'plaintext'
    const wrapper = document.createElement('div')
    if (isMermaidLanguage(lang)) {
      wrapper.innerHTML = buildMermaidBlockHtml('', true)
      const mBlock = wrapper.firstElementChild
      mBlock.setAttribute('data-view', 'code')
      const toggleBtn = mBlock.querySelector('[data-action="toggle-mermaid-view"]')
      if (toggleBtn) toggleBtn.textContent = 'Diagram'
      block.replaceWith(mBlock)
      if (!mBlock.nextElementSibling) {
        const p = document.createElement('p')
        p.innerHTML = '<br>'
        mBlock.after(p)
      }
      const codeEl = mBlock.querySelector('.wysiwyg-mermaid-source code')
      if (codeEl) {
        codeEl.focus()
        placeCaretAtEnd(codeEl)
      }
      return true
    }
    wrapper.innerHTML = buildCodeBlockHtml(lang, '', true)
    const codeBlock = wrapper.firstElementChild
    block.replaceWith(codeBlock)
    if (!codeBlock.nextElementSibling) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      codeBlock.after(p)
    }
    const codeEl = codeBlock.querySelector('pre code')
    if (codeEl) {
      codeEl.focus()
      placeCaretAtEnd(codeEl)
    }
    return true
  }

  if (/^\$\$\s$/.test(text)) {
    block.innerHTML = '<br>'
    placeCaretAtEnd(block)
    openMathEditor({ displayMode: true, targetEl: null })
    return true
  }

  return false
}

export function tryApplyInlineMarkdownShortcut({ editorEl, compactInlineFractions }) {
  if (isSelectionInsideCodeBlock(editorEl)) return false
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false

  const range = sel.getRangeAt(0)
  const textNode = range.startContainer
  if (textNode.nodeType !== Node.TEXT_NODE) return false

  const offset = range.startOffset
  const before = (textNode.nodeValue || '').slice(0, offset)
  const after = (textNode.nodeValue || '').slice(offset)

  const patterns = [
    {
      regex: /\*\*([^*\n]+)\*\*$/,
      build: (m) => {
        const el = document.createElement('strong')
        el.textContent = m[1]
        return el
      }
    },
    {
      regex: /(?<!\*)\*([^*\n]+)\*$/,
      build: (m) => {
        const el = document.createElement('em')
        el.textContent = m[1]
        return el
      }
    },
    {
      regex: /~~([^~\n]+)~~$/,
      build: (m) => {
        const el = document.createElement('del')
        el.textContent = m[1]
        return el
      }
    },
    {
      regex: /`([^`\n]+)`$/,
      build: (m) => {
        const el = document.createElement('code')
        el.textContent = m[1]
        return el
      }
    },
    {
      regex: /(?<!\$)\$([^$\n]+)\$$/,
      build: (m) => {
        const temp = document.createElement('span')
        temp.innerHTML = buildInlineMathHtml(m[1], true, compactInlineFractions)
        return temp.firstElementChild
      }
    },
    {
      regex: /(?<!!)\[\[([^\]\n]+?)\]\]$/,
      build: (m) => {
        const inner = m[1]
        const splitIdx = inner.indexOf('|')
        const rawTarget = splitIdx !== -1 ? inner.slice(0, splitIdx).replace(/\\$/, '') : inner
        const rawAlias = splitIdx !== -1 ? inner.slice(splitIdx + 1) : ''
        if (!rawTarget.trim()) return null
        const temp = document.createElement('span')
        temp.innerHTML = buildWikilinkHtml(rawTarget, rawAlias, true)
        return temp.firstElementChild
      }
    }
  ]

  for (const pat of patterns) {
    const m = before.match(pat.regex)
    if (m) {
      const prefix = before.slice(0, before.length - m[0].length)
      const formattedEl = pat.build(m)
      const parent = textNode.parentNode
      if (!parent || !formattedEl) return false

      const frag = document.createDocumentFragment()
      if (prefix) frag.appendChild(document.createTextNode(prefix))
      frag.appendChild(formattedEl)
      const trailingText = document.createTextNode(after ? after : '\u00A0')
      frag.appendChild(trailingText)
      parent.replaceChild(frag, textNode)

      const newRange = document.createRange()
      newRange.setStart(trailingText, after ? 0 : 1)
      newRange.collapse(true)
      sel.removeAllRanges()
      sel.addRange(newRange)
      return true
    }
  }

  return false
}

export function handleEnterBlockShortcuts({ e, editorEl, openMathEditor, onSync }) {
  const block = getActiveBlockElement(editorEl)
  if (!block) return false
  const text = (block.textContent || '').trim()

  if (['p', 'div'].includes(block.tagName.toLowerCase()) && text === '---') {
    e.preventDefault()
    const hr = document.createElement('hr')
    const p = document.createElement('p')
    p.innerHTML = '<br>'
    block.replaceWith(hr)
    hr.after(p)
    placeCaretAtEnd(p)
    onSync()
    return true
  }

  const fenceEnter =
    ['p', 'div'].includes(block.tagName.toLowerCase()) && text.match(/^```([a-zA-Z0-9_+-]*)$/)
  if (fenceEnter) {
    e.preventDefault()
    const wrapper = document.createElement('div')
    wrapper.innerHTML = buildCodeBlockHtml(fenceEnter[1] || 'plaintext', '', true)
    const cb = wrapper.firstElementChild
    block.replaceWith(cb)
    if (!cb.nextElementSibling) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      cb.after(p)
    }
    const codeEl = cb.querySelector('pre code')
    if (codeEl) {
      codeEl.focus()
      placeCaretAtEnd(codeEl)
    }
    onSync()
    return true
  }

  if (['p', 'div'].includes(block.tagName.toLowerCase()) && text === '$$') {
    e.preventDefault()
    block.innerHTML = '<br>'
    placeCaretAtEnd(block)
    openMathEditor({ displayMode: true, targetEl: null })
    return true
  }

  const taskLi = block.closest?.('li.wysiwyg-task-item')
  if (taskLi) {
    e.preventDefault()
    const spanText = (taskLi.querySelector('.wysiwyg-task-text')?.textContent || '').trim()
    if (!spanText) {
      const ul = taskLi.parentElement
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      ul?.after(p)
      taskLi.remove()
      if (ul && ul.children.length === 0) ul.remove()
      placeCaretAtEnd(p)
    } else {
      const nextLi = document.createElement('li')
      nextLi.className = 'wysiwyg-task-item'
      nextLi.setAttribute('data-checked', 'false')
      nextLi.innerHTML = `<label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox" /></label><span class="wysiwyg-task-text"><br></span>`
      taskLi.after(nextLi)
      placeCaretAtEnd(nextLi.querySelector('.wysiwyg-task-text'))
    }
    onSync()
    return true
  }

  return false
}

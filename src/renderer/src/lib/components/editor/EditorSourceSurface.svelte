<script>
  import { onDestroy, tick } from 'svelte'
  import {
    renderStyledMarkdownSourceHtml,
    readSourceDomTextAndOffsets,
    setSourceDomSelectionOffsets
  } from '$lib/markdown/sourceHighlight.js'
  import { renderLiveMarkdownHtml } from '$lib/markdown/liveMarkdown.js'
  import { createSnapshotHistory } from '$lib/editor/undoHistory.js'
  import { computeSourceBlockIndent } from '$lib/editor/wysiwygDomHelpers.js'

  let {
    editorMode = 'source',
    isSkillDoc = false,
    isEmpty = false,
    getActiveText = () => '',
    onApplyText = () => {},
    onMarkDirty = () => {}
  } = $props()

  let sourceEditorEl = $state(null)
  let isSourceComposing = false
  let isSourceFocused = false
  let sourceHighlightRafId = null
  let lastLiveSelKey = ''

  const sourceUndo = createSnapshotHistory({
    isSame: (a, b) => a.text === b.text
  })

  function cancelPendingSourceHighlight() {
    if (sourceHighlightRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(sourceHighlightRafId)
      sourceHighlightRafId = null
    }
  }

  function renderSourceDomFromText(
    text,
    { preserveSelection = false, selStart = null, selEnd = null, selDirection = 'forward' } = {}
  ) {
    if (!sourceEditorEl) return
    let targetStart = selStart
    let targetEnd = selEnd
    let targetDirection = selDirection
    if (preserveSelection && (targetStart === null || targetEnd === null)) {
      const current = readSourceDomTextAndOffsets(sourceEditorEl)
      targetStart = current.selStart
      targetEnd = current.selEnd
      targetDirection = current.direction
    }
    const cleanText = String(text ?? '')
    if (editorMode === 'source') {
      const activeStart = isSourceFocused && targetStart !== null ? targetStart : -1
      const activeEnd = isSourceFocused && targetEnd !== null ? targetEnd : activeStart
      sourceEditorEl.innerHTML = renderLiveMarkdownHtml(cleanText, {
        selStart: activeStart,
        selEnd: activeEnd,
        isFocused: isSourceFocused
      })
      lastLiveSelKey = `${cleanText.length}:${activeStart}:${activeEnd}:${targetDirection}:${isSourceFocused}`
    } else {
      sourceEditorEl.innerHTML = renderStyledMarkdownSourceHtml(cleanText, {
        isRawDocument: editorMode === 'raw'
      })
    }
    if (targetStart !== null && targetEnd !== null) {
      setSourceDomSelectionOffsets(sourceEditorEl, targetStart, targetEnd, targetDirection)
    }
  }

  function refreshLiveSourceSelection() {
    if (!sourceEditorEl || editorMode !== 'source' || isSourceComposing) return
    const { text, selStart, selEnd, direction } = readSourceDomTextAndOffsets(sourceEditorEl)
    const nextKey = `${text.length}:${selStart}:${selEnd}:${direction}:${isSourceFocused}`
    if (nextKey !== lastLiveSelKey) {
      renderSourceDomFromText(text, { selStart, selEnd, selDirection: direction })
    }
  }

  function handleSourceClick(e) {
    if (!sourceEditorEl || editorMode !== 'source') return
    const widget = e?.target?.closest?.('[data-token-start]')
    if (widget && sourceEditorEl.contains(widget)) {
      const tokStart = Number(widget.getAttribute('data-token-start'))
      const tokEnd = Number(widget.getAttribute('data-token-end'))
      if (Number.isFinite(tokStart) && Number.isFinite(tokEnd)) {
        const raw = widget.getAttribute('data-raw-text') || ''
        const innerOffset = raw.startsWith('$$') ? 2 : raw.startsWith('$') ? 1 : 0
        const { text } = readSourceDomTextAndOffsets(sourceEditorEl)
        isSourceFocused = true
        sourceEditorEl.focus()
        const caret = Math.min(tokEnd, tokStart + innerOffset)
        renderSourceDomFromText(text, { selStart: caret, selEnd: caret })
        return
      }
    }
    refreshLiveSourceSelection()
  }

  export async function hydrate() {
    await tick()
    if (sourceEditorEl && (editorMode === 'source' || editorMode === 'raw')) {
      renderSourceDomFromText(getActiveText())
    }
  }

  export function resetHistory(initialText = getActiveText()) {
    sourceUndo.reset({ text: String(initialText ?? ''), selStart: 0, selEnd: 0 })
  }

  export function getEditorEl() {
    return sourceEditorEl
  }

  export function applyReplacedText(nextText, selStart = 0, selEnd = selStart) {
    const clean = String(nextText ?? '').replace(/\r\n/g, '\n')
    onApplyText(clean)
    renderSourceDomFromText(clean, { selStart, selEnd })
    recordUndo(clean, selStart, selEnd, 'replace', true)
    onMarkDirty()
  }

  function recordUndo(text, selStart = 0, selEnd = 0, kind = 'replace', forceNew = false) {
    sourceUndo.record(
      { text: String(text || ''), selStart, selEnd },
      {
        kind,
        forceNew,
        onSame: (cur) => {
          cur.selStart = selStart
          cur.selEnd = selEnd
        }
      }
    )
  }

  async function applyHistorySnapshot(snap) {
    if (!snap) return
    onApplyText(snap.text)
    await tick()
    if (sourceEditorEl) {
      renderSourceDomFromText(snap.text, { selStart: snap.selStart, selEnd: snap.selEnd })
    }
    onMarkDirty()
  }

  function replaceSelectionWithText(insertText, { forceSnapshot = true } = {}) {
    if (!sourceEditorEl) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const normalizedInsert = String(insertText ?? '').replace(/\r\n/g, '\n')
    const nextText = text.slice(0, selStart) + normalizedInsert + text.slice(selEnd)
    const nextCaret = selStart + normalizedInsert.length
    const prev = sourceUndo.current()?.text ?? ''
    onApplyText(nextText)
    renderSourceDomFromText(nextText, { selStart: nextCaret, selEnd: nextCaret })
    recordUndo(nextText, nextCaret, nextCaret, nextText.length >= prev.length ? 'insert' : 'delete', forceSnapshot)
    onMarkDirty()
  }

  function handleInput(e) {
    if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
    if (isSourceComposing || e?.isComposing) {
      const { text } = readSourceDomTextAndOffsets(sourceEditorEl)
      onApplyText(text.replace(/\r\n/g, '\n'))
      onMarkDirty()
      return
    }
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const clean = text.replace(/\r\n/g, '\n')
    const prev = sourceUndo.current()?.text ?? ''
    onApplyText(clean)
    recordUndo(clean, selStart, selEnd, clean.length >= prev.length ? 'insert' : 'delete', false)
    onMarkDirty()
    if (clean.length > 3000 && typeof requestAnimationFrame === 'function') {
      cancelPendingSourceHighlight()
      sourceHighlightRafId = requestAnimationFrame(() => {
        sourceHighlightRafId = null
        if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
        const latest = readSourceDomTextAndOffsets(sourceEditorEl)
        renderSourceDomFromText(latest.text.replace(/\r\n/g, '\n'), {
          selStart: latest.selStart,
          selEnd: latest.selEnd
        })
      })
    } else {
      cancelPendingSourceHighlight()
      renderSourceDomFromText(clean, { selStart, selEnd })
    }
  }

  function handleCompositionEnd() {
    isSourceComposing = false
    if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const clean = text.replace(/\r\n/g, '\n')
    onApplyText(clean)
    renderSourceDomFromText(clean, { selStart, selEnd })
    recordUndo(clean, selStart, selEnd, 'insert', true)
    onMarkDirty()
  }

  function handlePaste(e) {
    if (editorMode !== 'source' && editorMode !== 'raw') return
    e.preventDefault()
    replaceSelectionWithText((e.clipboardData?.getData('text/plain') || '').replace(/\r\n/g, '\n'), {
      forceSnapshot: true
    })
  }

  function handleKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        cancelPendingSourceHighlight()
        applyHistorySnapshot(sourceUndo.undo())
        return
      }
      if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        cancelPendingSourceHighlight()
        applyHistorySnapshot(sourceUndo.redo())
        return
      }
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      replaceSelectionWithText('\n', { forceSnapshot: true })
      return
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && sourceEditorEl) {
      e.preventDefault()
      const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
      if (selStart === selEnd && !e.shiftKey) {
        replaceSelectionWithText('  ', { forceSnapshot: true })
        return
      }
      const { nextText, nextStart, nextEnd } = computeSourceBlockIndent(text, selStart, selEnd, e.shiftKey)
      onApplyText(nextText)
      renderSourceDomFromText(nextText, { selStart: nextStart, selEnd: nextEnd })
      recordUndo(nextText, nextStart, nextEnd, 'replace', true)
      onMarkDirty()
    }
  }

  onDestroy(() => {
    cancelPendingSourceHighlight()
  })
</script>

<div
  bind:this={sourceEditorEl}
  contenteditable="plaintext-only"
  role="textbox"
  tabindex="0"
  aria-multiline="true"
  aria-label={editorMode === 'raw'
    ? 'Editor teks mentah file lengkap'
    : isSkillDoc
      ? 'Instruksi skill dalam format Markdown'
      : 'Isi catatan dalam format Markdown'}
  spellcheck="false"
  data-placeholder={editorMode === 'raw'
    ? 'Tulis seluruh isi file Markdown termasuk properti YAML...'
    : isSkillDoc
      ? 'Tulis pedoman & instruksi skill dalam format Markdown...'
      : 'Tulis isi catatan dalam format Markdown...'}
  oninput={handleInput}
  oncompositionstart={() => {
    isSourceComposing = true
  }}
  oncompositionend={handleCompositionEnd}
  onpaste={handlePaste}
  onclick={handleSourceClick}
  onkeyup={refreshLiveSourceSelection}
  onmouseup={refreshLiveSourceSelection}
  onfocus={() => {
    isSourceFocused = true
    refreshLiveSourceSelection()
  }}
  onblur={() => {
    isSourceFocused = false
    if (sourceEditorEl && editorMode === 'source') {
      const { text } = readSourceDomTextAndOffsets(sourceEditorEl)
      renderSourceDomFromText(text)
    }
  }}
  onkeydown={handleKeydown}
  class="md-source-editor w-full flex-1 min-h-[280px] pb-12 relative focus:outline-none {isEmpty ? 'is-empty' : ''}"
></div>

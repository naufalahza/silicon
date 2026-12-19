<script>
  import { onDestroy, onMount, tick } from 'svelte'
  import { renderLiveMarkdownHtml } from '$lib/markdown/liveMarkdown.js'
  import {
    readSourceDomTextAndOffsets,
    setSourceDomSelectionOffsets
  } from '$lib/markdown/sourceHighlight.js'
  import { createSnapshotHistory } from '$lib/editor/undoHistory.js'
  import { computeSourceBlockIndent } from '$lib/editor/wysiwygDomHelpers.js'

  let {
    id = undefined,
    value = $bindable(''),
    placeholder = 'Tulis dengan format Markdown & $LaTeX$...',
    disabled = false,
    minRows = 3,
    maxRows = 10,
    padY = 18,
    ariaLabel = 'Editor Markdown',
    class: extraClass = '',
    onChange = () => {}
  } = $props()

  let editorEl = $state(null)
  let isFocused = $state(false)
  let isComposing = false
  let lastRenderedText = ''
  let lastSelStart = -1
  let lastSelEnd = -1
  let lastSelDirection = 'none'
  let lastFocused = false
  let savedSelStart = -1
  let savedSelEnd = -1
  let savedSelDirection = 'none'
  let isPointerDown = false
  let syncRafId = null

  const history = createSnapshotHistory({
    isSame: (a, b) => a.text === b.text
  })

  function cancelPendingRaf() {
    if (syncRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(syncRafId)
      syncRafId = null
    }
  }

  function renderDom(
    text,
    {
      selStart = lastSelStart,
      selEnd = lastSelEnd,
      selDirection = lastSelDirection,
      focused = isFocused,
      restoreSelection = true
    } = {}
  ) {
    if (!editorEl) return
    const normalized = String(text ?? '').replace(/\r\n/g, '\n')
    const html = renderLiveMarkdownHtml(normalized, {
      selStart,
      selEnd,
      isFocused: focused
    })
    editorEl.innerHTML = html
    lastRenderedText = normalized
    lastSelStart = selStart
    lastSelEnd = selEnd
    lastSelDirection = selDirection
    lastFocused = focused
    if (focused && selStart >= 0) {
      savedSelStart = selStart
      savedSelEnd = selEnd >= 0 ? selEnd : selStart
      savedSelDirection = selDirection
    }
    if (restoreSelection && focused && selStart >= 0) {
      setSourceDomSelectionOffsets(
        editorEl,
        selStart,
        selEnd >= 0 ? selEnd : selStart,
        selDirection
      )
    }
  }

  function recordUndo(text, selStart = 0, selEnd = 0, kind = 'replace', forceNew = false) {
    history.record(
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

  function applyTextUpdate(nextText, selStart, selEnd, { kind = 'replace', forceSnapshot = false } = {}) {
    const clean = String(nextText ?? '').replace(/\r\n/g, '\n')
    value = clean
    onChange(clean)
    renderDom(clean, { selStart, selEnd, focused: true, restoreSelection: true })
    recordUndo(clean, selStart, selEnd, kind, forceSnapshot)
  }

  function replaceSelectionWithText(insertText, { forceSnapshot = true } = {}) {
    if (!editorEl || disabled) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(editorEl)
    const normalizedInsert = String(insertText ?? '').replace(/\r\n/g, '\n')
    const nextText = text.slice(0, selStart) + normalizedInsert + text.slice(selEnd)
    const nextCaret = selStart + normalizedInsert.length
    const prev = history.current()?.text ?? ''
    applyTextUpdate(nextText, nextCaret, nextCaret, {
      kind: nextText.length >= prev.length ? 'insert' : 'delete',
      forceSnapshot
    })
  }

  function refreshSelectionLivePreview() {
    if (!editorEl || isComposing || disabled) return
    const { text, selStart, selEnd, direction } = readSourceDomTextAndOffsets(editorEl)
    const clean = text.replace(/\r\n/g, '\n')
    if (
      clean !== lastRenderedText ||
      selStart !== lastSelStart ||
      selEnd !== lastSelEnd ||
      direction !== lastSelDirection ||
      isFocused !== lastFocused
    ) {
      renderDom(clean, {
        selStart,
        selEnd,
        selDirection: direction,
        focused: isFocused,
        restoreSelection: isFocused
      })
    }
  }

  function scheduleSelectionRefresh() {
    cancelPendingRaf()
    if (typeof requestAnimationFrame === 'function') {
      syncRafId = requestAnimationFrame(() => {
        syncRafId = null
        refreshSelectionLivePreview()
      })
    } else {
      refreshSelectionLivePreview()
    }
  }

  function handleInput(e) {
    if (!editorEl || disabled) return
    if (isComposing || e?.isComposing) {
      const { text } = readSourceDomTextAndOffsets(editorEl)
      const clean = text.replace(/\r\n/g, '\n')
      value = clean
      onChange(clean)
      return
    }
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(editorEl)
    const clean = text.replace(/\r\n/g, '\n')
    const prev = history.current()?.text ?? ''
    applyTextUpdate(clean, selStart, selEnd, {
      kind: clean.length >= prev.length ? 'insert' : 'delete',
      forceSnapshot: false
    })
  }

  function handleCompositionEnd() {
    isComposing = false
    if (!editorEl || disabled) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(editorEl)
    applyTextUpdate(text, selStart, selEnd, { kind: 'insert', forceSnapshot: true })
  }

  function handlePaste(e) {
    if (disabled) return
    e.preventDefault()
    const pasted = (e.clipboardData?.getData('text/plain') || '').replace(/\r\n/g, '\n')
    replaceSelectionWithText(pasted, { forceSnapshot: true })
  }

  function handleClick(e) {
    if (disabled || !editorEl) return
    const widget = e.target?.closest?.('[data-token-start]')
    if (widget && editorEl.contains(widget)) {
      const tokStart = Number(widget.getAttribute('data-token-start'))
      const tokEnd = Number(widget.getAttribute('data-token-end'))
      if (Number.isFinite(tokStart) && Number.isFinite(tokEnd)) {
        const raw = widget.getAttribute('data-raw-text') || ''
        const innerOffset = raw.startsWith('$$') ? 2 : raw.startsWith('$') ? 1 : 0
        const caret = Math.min(tokEnd, tokStart + innerOffset)
        isFocused = true
        editorEl.focus()
        renderDom(value, { selStart: caret, selEnd: caret, focused: true, restoreSelection: true })
        return
      }
    }
    scheduleSelectionRefresh()
  }

  function handleFocus() {
    isFocused = true
    const fromPointer = isPointerDown
    isPointerDown = false
    if (!fromPointer && savedSelStart >= 0) {
      const normalized = String(value ?? '').replace(/\r\n/g, '\n')
      const restoredStart = Math.min(savedSelStart, normalized.length)
      const restoredEnd = Math.min(savedSelEnd >= 0 ? savedSelEnd : restoredStart, normalized.length)
      cancelPendingRaf()
      renderDom(normalized, {
        selStart: restoredStart,
        selEnd: restoredEnd,
        selDirection: savedSelDirection,
        focused: true,
        restoreSelection: true
      })
      return
    }
    scheduleSelectionRefresh()
  }

  function handleBlur() {
    isFocused = false
    isPointerDown = false
    if (editorEl) {
      const sel = typeof window !== 'undefined' ? window.getSelection?.() : null
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
        const { selStart, selEnd, direction } = readSourceDomTextAndOffsets(editorEl)
        if (selStart >= 0) {
          savedSelStart = selStart
          savedSelEnd = selEnd >= 0 ? selEnd : selStart
          savedSelDirection = direction
        }
      }
    }
    cancelPendingRaf()
    renderDom(value, { selStart: -1, selEnd: -1, selDirection: 'none', focused: false, restoreSelection: false })
  }

  function handleKeydown(e) {
    if (disabled) return
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        const snap = history.undo()
        if (snap) {
          value = snap.text
          onChange(snap.text)
          renderDom(snap.text, {
            selStart: snap.selStart,
            selEnd: snap.selEnd,
            focused: true,
            restoreSelection: true
          })
        }
        return
      }
      if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        const snap = history.redo()
        if (snap) {
          value = snap.text
          onChange(snap.text)
          renderDom(snap.text, {
            selStart: snap.selStart,
            selEnd: snap.selEnd,
            focused: true,
            restoreSelection: true
          })
        }
        return
      }
    }

    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      replaceSelectionWithText('\n', { forceSnapshot: true })
      return
    }

    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && editorEl) {
      e.preventDefault()
      const { text, selStart, selEnd } = readSourceDomTextAndOffsets(editorEl)
      if (selStart === selEnd && !e.shiftKey) {
        replaceSelectionWithText('  ', { forceSnapshot: true })
        return
      }
      const { nextText, nextStart, nextEnd } = computeSourceBlockIndent(text, selStart, selEnd, e.shiftKey)
      applyTextUpdate(nextText, nextStart, nextEnd, { kind: 'replace', forceSnapshot: true })
    }
  }

  $effect(() => {
    const externalVal = String(value ?? '').replace(/\r\n/g, '\n')
    if (editorEl && externalVal !== lastRenderedText) {
      const nextCaret = isFocused ? Math.min(lastSelStart >= 0 ? lastSelStart : externalVal.length, externalVal.length) : -1
      renderDom(externalVal, {
        selStart: nextCaret,
        selEnd: nextCaret,
        focused: isFocused,
        restoreSelection: isFocused
      })
    }
  })

  onMount(async () => {
    await tick()
    const initial = String(value ?? '').replace(/\r\n/g, '\n')
    history.reset({ text: initial, selStart: 0, selEnd: 0 })
    renderDom(initial, { selStart: -1, selEnd: -1, focused: false, restoreSelection: false })
  })

  onDestroy(() => {
    cancelPendingRaf()
  })

  const lineBoxStyle = $derived(
    `min-height: calc(${Math.max(1, Number(minRows) || 2)} * 1.6em + ${padY}px);` +
      (maxRows
        ? ` max-height: calc(${Math.max(1, Number(maxRows))} * 1.6em + ${padY}px); overflow-y: auto;`
        : '')
  )
</script>

<div class="relative w-full">
  {#if !String(value || '')}
    <span
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 px-3.5 py-2 font-sans text-[13px] leading-[1.6] text-[var(--text-muted)] select-none truncate"
    >
      {placeholder}
    </span>
  {/if}
  <div
    {id}
    bind:this={editorEl}
    role="textbox"
    tabindex={disabled ? -1 : 0}
    aria-multiline="true"
    aria-label={ariaLabel}
    aria-disabled={disabled}
    contenteditable={disabled ? 'false' : 'plaintext-only'}
    spellcheck="false"
    style={lineBoxStyle}
    oninput={handleInput}
    oncompositionstart={() => {
      isComposing = true
    }}
    oncompositionend={handleCompositionEnd}
    onpaste={handlePaste}
    onmousedown={() => {
      if (!disabled) isPointerDown = true
    }}
    onclick={handleClick}
    onfocus={handleFocus}
    onblur={handleBlur}
    onkeyup={scheduleSelectionRefresh}
    onmouseup={() => {
      isPointerDown = false
      scheduleSelectionRefresh()
    }}
    onkeydown={handleKeydown}
    class="md-source-editor md-live-editor w-full px-3.5 py-2 text-[13px] leading-[1.6] text-[var(--text-primary)] focus:outline-none {disabled
      ? 'opacity-65 pointer-events-none'
      : ''} {extraClass}"
  ></div>
</div>

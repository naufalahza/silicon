<script>
  import { onDestroy, tick, untrack } from 'svelte'
  import {
    markdownToEditorHtml, markdownToReadHtml, editorDomToMarkdown, buildCodeBlockHtml, computeNoteStats
  } from '$lib/markdown/noteSerializer.js'
  import { isMermaidLanguage, mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { scrollToNoteFragment } from '$lib/markdown/footnotePlugin.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { matchesHotkeyEvent } from '$lib/hotkeys.js'
  import EditorTopBar from './editor/EditorTopBar.svelte'
  import EditorDocumentHeader from './editor/EditorDocumentHeader.svelte'
  import EditorPopovers from './editor/EditorPopovers.svelte'
  import EditorContextMenu from './editor/EditorContextMenu.svelte'
  import EditorSourceSurface from './editor/EditorSourceSurface.svelte'
  import EditorStatusBar from './editor/EditorStatusBar.svelte'
  import EditorFindBar from './editor/EditorFindBar.svelte'
  import { createSnapshotHistory } from '$lib/editor/undoHistory.js'
  import {
    SLASH_COMMANDS, buildSerializedDocumentMarkdown, isDefaultUntitledDocument,
    EMPTY_BUBBLE_MENU, EMPTY_SLASH_MENU, EMPTY_WIKI_MENU, EMPTY_MATH_POPOVER, EMPTY_LINK_POPOVER, EMPTY_CONTEXT_MENU
  } from '$lib/editor/editorCommands.js'
  import {
    getVisualCaretOffset, setVisualCaretOffset, getRelativeCoordsFromRange,
    getActiveBlockElement, stripTriggerBeforeCaret, handleReadModeMathCopy,
    handleVisualFocusOutInDom, selectAllEditorContents, focusFirstEditorChild
  } from '$lib/editor/wysiwygDomHelpers.js'
  import {
    tryApplyBlockMarkdownShortcut,
    tryApplyInlineMarkdownShortcut
  } from '$lib/editor/markdownShortcuts.js'
  import {
    updateInlineMathNodesInDom,
    updateTargetMathLiveDom,
    insertHtmlBlockInEditor,
    toggleInlineCodeInEditor,
    applyLinkToSelection,
    handleVisualEditorClickEvent,
    handleVisualEditorChangeEvent,
    handleReadModeClickEvent
  } from '$lib/editor/wysiwygInteractions.js'
  import {
    resizeMathTextareaDom,
    computeMathPopoverCoords,
    finalizeMathTargetOnClose,
    createMathTargetInEditor
  } from '$lib/editor/mathPopoverController.js'
  import {
    detectSlashOrWikiTriggerInDom,
    handleVisualKeydownEvent,
    insertPastedTextInEditor,
    copySelectionTextToClipboard,
    cutSelectionInEditor,
    buildContextMenuStateFromEvent
  } from '$lib/editor/visualKeydownHandler.js'
  import {
    parseDocumentIntoEditorState, executeDocumentPersist, deleteDocumentFromDisk,
    parseRawMarkdownIntoFields, filterSlashCommands, filterWikiCandidates
  } from '$lib/editor/notePersistence.js'
  import {
    insertMermaidBlockInEditor,
    insertTaskItemInEditor,
    insertWikilinkInEditor,
    executeVisualSlashCommand,
    computeSelectionBubblePosition
  } from '$lib/editor/visualFormatCommands.js'

  let {
    note,
    docType = 'note',
    workspacePath = '',
    fields = [],
    allNotes = [],
    fileSaveMode = 'onChange',
    saveNoteHotkey = 'Ctrl + S',
    findInNoteHotkey = 'Ctrl + F',
    replaceInNoteHotkey = 'Ctrl + H',
    onSaved = () => {},
    onDirtyChange = () => {},
    onDraftChange = () => {},
    initialMode = null,
    onModeChange = () => {},
    onOpenWikilink = () => {},
    onOpenNoteFile = null,
    fragmentRequest = null,
    onFragmentConsumed = () => {},
    onDeleted = () => {},
    onNotify = () => {}
  } = $props()

  let mainMode = $state('editor')
  let viewMode = $state('visual')
  let editorMode = $derived(
    mainMode === 'read' ? 'read' : viewMode === 'markdown' ? 'source' : viewMode === 'raw' ? 'raw' : 'visual'
  )
  let isViewMenuOpen = $state(false)
  let viewMenuEl = $state(null)
  let rawFileText = $state('')

  let loadedNotePath = $state(null)
  let frontmatter = $state({ title: '', tags: [], links: [], properties: [], extraLines: [] })
  let markdownBody = $state('')
  let skillMeta = $state({ id: '', description: '', enabled: true, tools: ['read_file'], isBuiltIn: false })
  let isSkillDoc = $derived(docType === 'skill')
  let isDirty = $state(false)
  let saveState = $state('saved')
  let lastSavedContent = $state('')

  let containerEl = $state(null)
  let editorEl = $state(null)
  let readEl = $state(null)
  let editorScrollEl = $state(null)
  let sourceSurfaceRef = $state(null)
  let findBarRef = $state(null)
  let isFindOpen = $state(false)
  let titleInputEl = $state(null)

  let isMoreMenuOpen = $state(false)
  let isConfirmingDelete = $state(false)
  let bubbleMenu = $state({ ...EMPTY_BUBBLE_MENU })
  let slashMenu = $state({ ...EMPTY_SLASH_MENU })
  let wikiMenu = $state({ ...EMPTY_WIKI_MENU })
  let wikiSearchInputEl = $state(null)
  let mathPopover = $state({ ...EMPTY_MATH_POPOVER })
  let mathPopoverEl = $state(null)
  let mathTextareaEl = $state(null)
  let mathMeasureEl = $state(null)
  let mathBoxWidth = $state(200)
  let linkPopover = $state({ ...EMPTY_LINK_POPOVER })
  let editorContextMenu = $state({ ...EMPTY_CONTEXT_MENU })
  let editorContextMenuEl = $state(null)

  let savedSelectionRange = null
  let autoSaveTimer = null
  let focusOutTimer = null
  let visualSyncTimer = null
  let loadSeq = 0
  let saveSeq = 0
  let lastHandledFragmentSeq = -1
  let lastAppliedCompactPref = null

  const visualUndo = createSnapshotHistory({
    isSame: (a, b) => a.html === b.html && a.markdown === b.markdown
  })

  let filteredSlashCommands = $derived(filterSlashCommands(SLASH_COMMANDS, slashMenu.query))
  let filteredWikiNotes = $derived(filterWikiCandidates(allNotes, note?.path || '', wikiMenu.query))

  let noteStats = $derived(computeNoteStats(markdownBody))
  let readHtml = $derived(
    editorMode === 'read'
      ? markdownToReadHtml(markdownBody, { compactInlineFractions: getCompactInlineMathHover() })
      : ''
  )
  let isCanvasEmpty = $derived(!markdownBody.trim())
  let isSourceCanvasEmpty = $derived(editorMode === 'raw' ? !rawFileText : !markdownBody)

  $effect(() => {
    const compactPref = getCompactInlineMathHover()
    if (compactPref === lastAppliedCompactPref) return
    lastAppliedCompactPref = compactPref
    if (editorMode === 'visual' && editorEl) updateInlineMathNodesInDom(editorEl, compactPref)
  })

  $effect(() => {
    const target = note
    if (target?.path && target.path !== loadedNotePath) untrack(() => loadNoteIntoEditor(target))
  })

  $effect(() => {
    const req = fragmentRequest
    if (
      req?.fragment &&
      req?.path &&
      req.seq !== lastHandledFragmentSeq &&
      loadedNotePath &&
      String(req.path).toLowerCase() === String(loadedNotePath).toLowerCase()
    ) {
      lastHandledFragmentSeq = req.seq
      untrack(() => {
        tick().then(() => {
          scrollToActiveNoteFragment(req.fragment)
          onFragmentConsumed(req.seq)
        })
      })
    }
  })

  function toggleSkillArrayValue(key, val) {
    if (skillMeta.isBuiltIn && editorMode === 'read') return
    const current = Array.isArray(skillMeta[key]) ? skillMeta[key] : []
    const next = current.includes(val)
      ? current.length > 1 ? current.filter((item) => item !== val) : current
      : [...current, val]
    skillMeta = { ...skillMeta, [key]: next }
    markDirtyAndScheduleSave()
  }

  function buildSerializedMarkdownFromFields() {
    return buildSerializedDocumentMarkdown({ isSkillDoc, frontmatter, skillMeta, markdownBody })
  }

  function buildFullMarkdown() {
    return editorMode === 'raw' ? String(rawFileText || '') : buildSerializedMarkdownFromFields()
  }

  function syncParsedStateFromRaw(rawTextValue) {
    const parsed = parseRawMarkdownIntoFields({ rawTextValue, isSkillDoc, skillMeta, frontmatter, note })
    if (parsed.skillMeta) skillMeta = parsed.skillMeta
    frontmatter = parsed.frontmatter
    markdownBody = parsed.markdownBody
  }

  function getActiveSourceText(mode = editorMode) {
    return mode === 'raw' ? rawFileText : markdownBody
  }

  function applySourceTextValue(nextText, { mode = editorMode } = {}) {
    const clean = String(nextText ?? '').replace(/\r\n/g, '\n')
    if (mode === 'raw') {
      rawFileText = clean
      syncParsedStateFromRaw(clean)
    } else {
      markdownBody = clean
    }
  }

  function resetVisualUndoHistory() {
    visualUndo.reset({ html: editorEl ? editorEl.innerHTML : '', markdown: markdownBody || '', caret: 0 })
  }

  function recordVisualUndoSnapshot(kind = 'replace', forceNew = false, precomputedMarkdown = null) {
    if (!editorEl || editorMode !== 'visual') return
    const html = editorEl.innerHTML
    const md = precomputedMarkdown !== null ? precomputedMarkdown : editorDomToMarkdown(editorEl)
    const caret = getVisualCaretOffset(editorEl)
    visualUndo.record({ html, markdown: md, caret }, { kind, forceNew, onSame: (cur) => { cur.caret = caret } })
  }

  function applyVisualSnapshot(snap) {
    if (!editorEl || !snap) return
    editorEl.innerHTML = snap.html
    markdownBody = snap.markdown
    setVisualCaretOffset(editorEl, snap.caret)
    markDirtyAndScheduleSave()
  }

  function performVisualUndo() {
    flushPendingVisualSync()
    applyVisualSnapshot(visualUndo.undo())
  }

  function performVisualRedo() {
    flushPendingVisualSync()
    applyVisualSnapshot(visualUndo.redo())
  }

  async function hydrateVisualDom() {
    await tick()
    if (editorEl && editorMode === 'visual') {
      editorEl.innerHTML = markdownToEditorHtml(markdownBody, {
        compactInlineFractions: getCompactInlineMathHover()
      })
    }
  }

  async function hydrateSourceDom() {
    await tick()
    await sourceSurfaceRef?.hydrate?.()
  }

  async function loadNoteIntoEditor(targetNote) {
    if (!targetNote?.path) return
    const myLoadSeq = ++loadSeq
    clearTimeout(autoSaveTimer)
    clearTimeout(focusOutTimer)
    focusOutTimer = null
    loadedNotePath = targetNote.path
    mainMode = initialMode?.mainMode === 'read' ? 'read' : 'editor'
    viewMode = ['visual', 'markdown', 'raw'].includes(initialMode?.viewMode) ? initialMode.viewMode : 'visual'

    const parsed = parseDocumentIntoEditorState({ targetNote, isSkillDoc })
    if (parsed.skillMeta) skillMeta = parsed.skillMeta
    frontmatter = parsed.frontmatter
    markdownBody = parsed.markdownBody
    rawFileText = parsed.rawFileText
    lastSavedContent = parsed.lastSavedContent

    isDirty = Boolean(targetNote.isDirty)
    saveState = isDirty ? 'dirty' : 'saved'
    onDirtyChange(targetNote.path, isDirty)
    closeAllPopovers()
    await hydrateVisualDom()
    if (myLoadSeq !== loadSeq) return
    await hydrateSourceDom()
    if (myLoadSeq !== loadSeq) return
    resetVisualUndoHistory()
    sourceSurfaceRef?.resetHistory?.(getActiveSourceText())

    const shouldFocusTitle = isSkillDoc
      ? !skillMeta.isBuiltIn && /^skill-baru(?:-\d+)?$/i.test(skillMeta.id) && editorMode !== 'read' && editorMode !== 'raw'
      : !markdownBody.trim() && /^Catatan Baru(\s+\d+)?$/i.test(frontmatter.title || '') && editorMode !== 'read'
    if (shouldFocusTitle) {
      await tick()
      if (myLoadSeq !== loadSeq) return
      titleInputEl?.focus()
      titleInputEl?.select()
    }
    if (
      !isSkillDoc &&
      fragmentRequest?.fragment &&
      fragmentRequest?.path &&
      String(fragmentRequest.path).toLowerCase() === String(targetNote.path || '').toLowerCase()
    ) {
      lastHandledFragmentSeq = fragmentRequest.seq
      await tick()
      if (myLoadSeq !== loadSeq) return
      scrollToActiveNoteFragment(fragmentRequest.fragment)
      onFragmentConsumed(fragmentRequest.seq)
    }
  }

  function scrollToActiveNoteFragment(fragment) {
    if (!fragment) return false
    const rootEl = editorMode === 'visual' ? editorEl : editorMode === 'read' ? editorScrollEl : null
    return rootEl ? scrollToNoteFragment(fragment, rootEl) : false
  }

  function closeAllPopovers() {
    if (mathPopover.visible) closeMathEditor({ restoreEditorCaret: false })
    else mathPopover = { ...EMPTY_MATH_POPOVER }
    bubbleMenu = { ...EMPTY_BUBBLE_MENU }
    slashMenu = { ...EMPTY_SLASH_MENU }
    wikiMenu = { ...EMPTY_WIKI_MENU }
    linkPopover = { ...EMPTY_LINK_POPOVER }
    isViewMenuOpen = false
    isMoreMenuOpen = false
    isConfirmingDelete = false
    closeEditorContextMenu()
  }

  function flushPendingVisualSync() {
    if (visualSyncTimer) {
      clearTimeout(visualSyncTimer)
      visualSyncTimer = null
      if (editorEl && editorMode === 'visual') syncMarkdownFromDom()
    }
  }

  function scheduleVisualMarkdownSync() {
    if (!editorEl || editorMode !== 'visual') return
    markDirtyAndScheduleSave()
    if (visualSyncTimer) clearTimeout(visualSyncTimer)
    visualSyncTimer = setTimeout(() => {
      visualSyncTimer = null
      if (editorEl && editorMode === 'visual') syncMarkdownFromDom()
    }, 120)
  }

  function markDirtyAndScheduleSave() {
    if (!note?.path) return
    isDirty = true
    saveState = 'dirty'
    onDirtyChange(note.path, true)
    clearTimeout(autoSaveTimer)
    if (fileSaveMode === 'onChange') {
      autoSaveTimer = setTimeout(() => persistNote(false), 900)
    }
  }

  function handleContainerFocusOut() {
    clearTimeout(focusOutTimer)
    focusOutTimer = setTimeout(() => {
      focusOutTimer = null
      if (fileSaveMode === 'onBlur' && isDirty && containerEl && !containerEl.contains(document.activeElement)) {
        persistNote(false)
      }
    }, 0)
  }

  function syncMarkdownFromDom({ editKind = 'replace', forceNewSnapshot = false } = {}) {
    if (visualSyncTimer) { clearTimeout(visualSyncTimer); visualSyncTimer = null }
    if (!editorEl || editorMode !== 'visual') return
    const prevBody = String(markdownBody || '')
    const nextBody = editorDomToMarkdown(editorEl)
    const inferredKind =
      editKind !== 'replace' ? editKind : nextBody.length >= prevBody.length ? 'insert' : 'delete'
    markdownBody = nextBody
    recordVisualUndoSnapshot(inferredKind, forceNewSnapshot, nextBody)
    markDirtyAndScheduleSave()
  }

  export async function flushSave() {
    if (!isDirty) return
    if (fileSaveMode === 'manual') {
      if (editorMode === 'visual' && editorEl) markdownBody = editorDomToMarkdown(editorEl)
      else if (editorMode === 'raw') syncParsedStateFromRaw(rawFileText)
      if (note?.path) onDraftChange(note.path, buildFullMarkdown(), lastSavedContent)
      return
    }
    await persistNote(false)
  }

  async function persistNote(renameFile = false) {
    const targetNote = note
    const targetPath = targetNote?.path
    const targetWs = workspacePath
    if (!targetPath || !targetWs) return
    const mySaveSeq = ++saveSeq
    clearTimeout(autoSaveTimer)
    if (editorMode === 'visual' && editorEl) markdownBody = editorDomToMarkdown(editorEl)
    else if (editorMode === 'raw') syncParsedStateFromRaw(rawFileText)
    await executeDocumentPersist({
      renameFile, isSkillDoc, targetNote, targetPath, targetWs, mySaveSeq,
      getSaveSeq: () => saveSeq,
      getActiveState: () => ({
        notePath: note?.path, workspacePath, frontmatter, skillMeta, markdownBody,
        lastSavedContent, isDirty, editorMode, editorEl, buildFullMarkdown
      }),
      onStateChange: (patch) => {
        if ('loadedNotePath' in patch) loadedNotePath = patch.loadedNotePath
        if ('skillMeta' in patch) skillMeta = patch.skillMeta
        if ('frontmatter' in patch) frontmatter = patch.frontmatter
        if ('lastSavedContent' in patch) lastSavedContent = patch.lastSavedContent
        if ('isDirty' in patch) isDirty = patch.isDirty
        if ('saveState' in patch) saveState = patch.saveState
      },
      onSaved, onDirtyChange, onNotify
    })
  }

  async function finalizeModeTransition(prevEditorMode, prevViewMode) {
    if (prevEditorMode === 'visual' && editorEl) markdownBody = editorDomToMarkdown(editorEl)
    else if (prevEditorMode === 'raw') syncParsedStateFromRaw(rawFileText)
    closeAllPopovers()
    if (editorMode === 'raw' && prevViewMode !== 'raw') rawFileText = buildSerializedMarkdownFromFields()
    if (editorMode === 'visual') {
      await hydrateVisualDom()
      resetVisualUndoHistory()
    } else if (editorMode === 'source' || editorMode === 'raw') {
      await hydrateSourceDom()
      sourceSurfaceRef?.resetHistory?.(getActiveSourceText())
    }
  }

  async function switchMainMode(nextMain) {
    if (nextMain === mainMode) return
    const prevEditorMode = editorMode
    const prevViewMode = viewMode
    mainMode = nextMain
    onModeChange(note?.path, { mainMode, viewMode })
    await finalizeModeTransition(prevEditorMode, prevViewMode)
  }

  async function switchViewMode(nextView) {
    isViewMenuOpen = false
    if (nextView === viewMode && mainMode === 'editor') return
    const prevEditorMode = editorMode
    const prevViewMode = viewMode
    viewMode = nextView
    mainMode = 'editor'
    onModeChange(note?.path, { mainMode, viewMode })
    await finalizeModeTransition(prevEditorMode, prevViewMode)
  }

  function maybeAutoRenameUntitled() {
    if (fileSaveMode === 'manual') return
    const cleanTitle = (frontmatter.title || '').trim()
    if (
      cleanTitle &&
      isDefaultUntitledDocument(note, isSkillDoc, skillMeta) &&
      !(isSkillDoc ? /^skill-baru(?:-\d+)?$/i : /^Catatan Baru(\s+\d+)?$/i).test(cleanTitle)
    ) {
      persistNote(true)
    }
  }

  function handleTitleKeydown(e) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    maybeAutoRenameUntitled()
    if (editorMode === 'visual') focusFirstEditorChild(editorEl)
  }

  function saveCurrentSelection() {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && editorEl?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      savedSelectionRange = sel.getRangeAt(0).cloneRange()
    }
  }

  function restoreSavedSelection() {
    if (!editorEl) return false
    editorEl.focus()
    if (savedSelectionRange && editorEl.contains(savedSelectionRange.commonAncestorContainer)) {
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(savedSelectionRange)
      return true
    }
    return false
  }

  function execFormat(command, value = null) {
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    document.execCommand(command, false, value)
    bubbleMenu = { ...bubbleMenu, visible: false }
    syncMarkdownFromDom()
  }

  function applyHeading(level) {
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    const targetTag = `h${level}`
    document.execCommand('formatBlock', false, getActiveBlockElement(editorEl)?.tagName.toLowerCase() === targetTag ? 'p' : targetTag)
    bubbleMenu = { ...bubbleMenu, visible: false }
    syncMarkdownFromDom()
  }

  function toggleInlineCode() {
    if (editorMode !== 'visual' || !editorEl) return
    if (toggleInlineCodeInEditor(editorEl)) {
      bubbleMenu = { ...bubbleMenu, visible: false }
      syncMarkdownFromDom()
    }
  }

  function insertHtmlBlockAtSelection(htmlString, focusSelector = null, options = {}) {
    const node = insertHtmlBlockInEditor(editorEl, htmlString, focusSelector, options)
    if (node) syncMarkdownFromDom()
    return node
  }

  function insertCodeBlock(lang = 'plaintext', initialCode = '') {
    if (isMermaidLanguage(lang)) { insertMermaidBlockInEditor(insertHtmlBlockAtSelection, initialCode); return }
    insertHtmlBlockAtSelection(buildCodeBlockHtml(lang, initialCode, true), 'pre code')
  }

  function insertTaskItem(initialText = '') {
    insertTaskItemInEditor(insertHtmlBlockAtSelection, initialText, syncMarkdownFromDom)
  }

  function insertTableBlock() {
    insertHtmlBlockAtSelection(
      `<table><thead><tr><th>Kolom 1</th><th>Kolom 2</th><th>Kolom 3</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table>`,
      'tbody td'
    )
  }

  function insertHorizontalRule() {
    insertHtmlBlockAtSelection('<hr />')
  }

  function repositionMathPopover() {
    const coords = computeMathPopoverCoords(mathPopover.targetEl, editorScrollEl, mathBoxWidth)
    if (mathPopover.top !== coords.top || mathPopover.left !== coords.left) {
      mathPopover = { ...mathPopover, top: coords.top, left: coords.left }
    }
  }

  async function handleMathInput() {
    updateTargetMathLiveDom(mathPopover.targetEl, mathPopover.latex, mathPopover.displayMode, getCompactInlineMathHover())
    mathBoxWidth = resizeMathTextareaDom({ mathTextareaEl, mathMeasureEl, mathPopoverEl, editorScrollEl, latex: mathPopover.latex })
    syncMarkdownFromDom()
    await tick()
    repositionMathPopover()
  }

  function closeMathEditor({ restoreEditorCaret = false } = {}) {
    finalizeMathTargetOnClose({
      targetEl: mathPopover.targetEl, latex: mathPopover.latex, displayMode: mathPopover.displayMode,
      editorEl, restoreEditorCaret, onSync: syncMarkdownFromDom
    })
    mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
  }

  function closeEditorContextMenu() {
    if (!editorContextMenu.visible && !editorContextMenu.activeSubmenu) return
    editorContextMenu = { ...EMPTY_CONTEXT_MENU }
  }

  function handleWindowMouseDown(e) {
    const target = e.target
    if (!(target instanceof Node)) return
    if (isViewMenuOpen && !viewMenuEl?.contains(target)) isViewMenuOpen = false
    if (editorContextMenu.visible && !editorContextMenuEl?.contains(target)) closeEditorContextMenu()
    if (!mathPopover.visible) return
    if (mathPopoverEl?.contains(target) || mathPopover.targetEl?.contains(target)) return
    closeMathEditor({ restoreEditorCaret: false })
  }

  function handleWindowKeydown(e) {
    if (matchesHotkeyEvent(e, saveNoteHotkey)) { e.preventDefault(); persistNote(false); return }
    if (matchesHotkeyEvent(e, findInNoteHotkey)) { e.preventDefault(); findBarRef?.openFind({ expandReplace: false }); return }
    if (matchesHotkeyEvent(e, replaceInNoteHotkey)) { e.preventDefault(); findBarRef?.openFind({ expandReplace: true }); return }
    if (e.key === 'F3' && isFindOpen) { e.preventDefault(); findBarRef?.stepMatch(e.shiftKey ? -1 : 1); return }
    if (e.key === 'Escape' && isFindOpen) { e.preventDefault(); findBarRef?.closeFind(); return }
    if (e.key === 'Escape' && isViewMenuOpen) { e.preventDefault(); isViewMenuOpen = false; return }
    if (e.key === 'Escape' && editorContextMenu.visible) {
      e.preventDefault()
      closeEditorContextMenu()
      restoreSavedSelection()
    }
  }

  async function openMathEditor({ displayMode = false, targetEl = null } = {}) {
    if (mathPopover.visible) {
      if (targetEl && mathPopover.targetEl === targetEl) { await tick(); mathTextareaEl?.focus(); return }
      closeMathEditor({ restoreEditorCaret: false })
    }
    saveCurrentSelection()
    let resolvedTarget = targetEl
    const isBlock = targetEl ? targetEl.classList.contains('wysiwyg-math-block') : Boolean(displayMode)
    let initialLatex = targetEl ? targetEl.getAttribute('data-latex') || targetEl.getAttribute('data-math-latex') || '' : ''
    if (!resolvedTarget) {
      restoreSavedSelection()
      const created = createMathTargetInEditor({
        editorEl, isBlock, initialLatex, compactInlineFractions: getCompactInlineMathHover(),
        insertHtmlBlockAtSelection, onSync: syncMarkdownFromDom
      })
      resolvedTarget = created.target
      initialLatex = created.latex
    }
    if (!resolvedTarget) return
    resolvedTarget.classList.add('is-math-editing')
    const coords = computeMathPopoverCoords(resolvedTarget, editorScrollEl, 200)
    mathPopover = { visible: true, top: coords.top, left: coords.left, latex: initialLatex, displayMode: isBlock, targetEl: resolvedTarget }
    await tick()
    mathBoxWidth = resizeMathTextareaDom({ mathTextareaEl, mathMeasureEl, mathPopoverEl, editorScrollEl, latex: mathPopover.latex })
    repositionMathPopover()
    await tick()
    mathTextareaEl?.focus()
    if (mathTextareaEl) {
      const len = mathTextareaEl.value.length
      mathTextareaEl.setSelectionRange(len, len)
    }
    mathPopoverEl?.scrollIntoView?.({ block: 'nearest' })
  }

  function openLinkEditor(fallbackClient = null) {
    saveCurrentSelection()
    const validFallback = fallbackClient && typeof fallbackClient.x === 'number' ? fallbackClient : null
    const coords = getRelativeCoordsFromRange(savedSelectionRange, editorScrollEl, editorEl, {
      popupWidth: 288, popupHeight: 196, fallbackClient: validFallback
    })
    linkPopover = {
      visible: true, top: coords.top, left: coords.left,
      text: savedSelectionRange ? savedSelectionRange.toString() : '', url: ''
    }
    bubbleMenu = { ...bubbleMenu, visible: false }
  }

  function applyLinkPopover(e) {
    e?.preventDefault()
    if (applyLinkToSelection({ rawInput: linkPopover.url.trim(), text: linkPopover.text, restoreSavedSelection, onNotify })) {
      linkPopover = { visible: false, top: 0, left: 0, text: '', url: '' }
      syncMarkdownFromDom()
    }
  }

  function insertWikilinkNode(targetTitle, alias = '') {
    if (insertWikilinkInEditor({ targetTitle, alias, editorEl, restoreSavedSelection, onSync: syncMarkdownFromDom })) {
      wikiMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0, fromToolbar: false }
    }
  }

  function triggerWikilinkFromToolbar(fallbackClient = null) {
    if (editorMode !== 'visual' || !editorEl) return
    saveCurrentSelection()
    const validFallback = fallbackClient && typeof fallbackClient.x === 'number' ? fallbackClient : null
    const coords = getRelativeCoordsFromRange(savedSelectionRange, editorScrollEl, editorEl, {
      popupWidth: 288, popupHeight: 260, fallbackClient: validFallback
    })
    wikiMenu = { visible: true, top: coords.top, left: coords.left, query: '', selectedIndex: 0, fromToolbar: true }
    tick().then(() => wikiSearchInputEl?.focus())
  }

  function executeSlashCommand(cmdId) {
    restoreSavedSelection()
    stripTriggerBeforeCaret('/')
    slashMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
    executeVisualSlashCommand(cmdId, {
      applyHeading, execFormat, insertTaskItem, insertCodeBlock,
      insertMermaidBlock: () => insertMermaidBlockInEditor(insertHtmlBlockAtSelection),
      openMathEditor, triggerWikilinkFromToolbar, insertTableBlock, insertHorizontalRule
    })
  }

  function handleEditorInput() {
    if (editorMode !== 'visual' || !editorEl) return
    const didBlock = tryApplyBlockMarkdownShortcut({ editorEl, openMathEditor })
    const didInline = !didBlock
      ? tryApplyInlineMarkdownShortcut({ editorEl, compactInlineFractions: getCompactInlineMathHover() })
      : false
    const trigger = detectSlashOrWikiTriggerInDom({ editorEl, editorScrollEl, saveCurrentSelection })
    if (trigger.type === 'wiki') {
      wikiMenu = { visible: true, top: trigger.top, left: trigger.left, query: trigger.query, selectedIndex: 0, fromToolbar: false }
      slashMenu = { ...slashMenu, visible: false }
    } else if (trigger.type === 'slash') {
      slashMenu = { visible: true, top: trigger.top, left: trigger.left, query: trigger.query, selectedIndex: 0 }
      wikiMenu = { ...wikiMenu, visible: false }
    } else {
      slashMenu = { ...slashMenu, visible: false }
      wikiMenu = { ...wikiMenu, visible: false }
    }
    if (didBlock || didInline) syncMarkdownFromDom({ forceNewSnapshot: true })
    else scheduleVisualMarkdownSync()
  }

  function handleEditorKeydown(e) {
    if (editorMode !== 'visual') return
    handleVisualKeydownEvent(e, {
      editorEl, slashMenu, filteredSlashCommands, setSlashMenu: (next) => { slashMenu = next },
      executeSlashCommand, wikiMenu, filteredWikiNotes, setWikiMenu: (next) => { wikiMenu = next },
      insertWikilinkNode, performVisualUndo, performVisualRedo, execFormat, toggleInlineCode,
      openLinkEditor, openMathEditor, onSync: syncMarkdownFromDom, onNotify
    })
  }

  function handleEditorPaste(e) {
    if (editorMode !== 'visual') return
    e.preventDefault()
    insertPastedTextInEditor({
      plain: e.clipboardData?.getData('text/plain') || '', asPlainText: false,
      editorEl, compactInlineFractions: getCompactInlineMathHover(), onSync: syncMarkdownFromDom
    })
  }

  function handleEditorContextMenu(e) {
    if (editorMode !== 'visual' || !editorEl) return
    e.preventDefault()
    e.stopPropagation()
    if (mathPopover.visible) closeMathEditor({ restoreEditorCaret: false })
    bubbleMenu = { ...bubbleMenu, visible: false }
    slashMenu = { ...slashMenu, visible: false }
    wikiMenu = { ...wikiMenu, visible: false }
    linkPopover = { ...linkPopover, visible: false }
    isMoreMenuOpen = false
    editorContextMenu = buildContextMenuStateFromEvent(e, editorEl, saveCurrentSelection)
  }

  function runContextAction(actionFn) {
    const fallbackClient = editorContextMenu.visible ? { x: editorContextMenu.clientX, y: editorContextMenu.clientY } : null
    closeEditorContextMenu()
    restoreSavedSelection()
    actionFn(fallbackClient)
  }

  async function handleContextPaste(asPlainText = false) {
    closeEditorContextMenu()
    restoreSavedSelection()
    try {
      const plain = await navigator.clipboard?.readText?.()
      if (plain) {
        insertPastedTextInEditor({
          plain, asPlainText, editorEl, compactInlineFractions: getCompactInlineMathHover(), onSync: syncMarkdownFromDom
        })
      }
    } catch {
      onNotify('Gagal menempel', 'Gunakan pintasan Ctrl+V untuk menempel teks dari papan klip.')
    }
  }

  function handleContextSelectAll() {
    closeEditorContextMenu()
    if (editorMode !== 'visual' || !selectAllEditorContents(editorEl)) return
    saveCurrentSelection()
    handleSelectionCheck()
  }

  function handleEditorFocusOut(e) {
    if (editorMode === 'visual') handleVisualFocusOutInDom(e, syncMarkdownFromDom)
  }

  function handleSelectionCheck() {
    const pos = computeSelectionBubblePosition({ editorMode, editorEl, editorScrollEl })
    bubbleMenu = pos.visible ? pos : { ...bubbleMenu, visible: false }
  }

  async function handleCopyFullMarkdown() {
    isMoreMenuOpen = false
    if (editorMode === 'visual' && editorEl) markdownBody = editorDomToMarkdown(editorEl)
    else if (editorMode === 'raw') syncParsedStateFromRaw(rawFileText)
    await navigator.clipboard?.writeText(buildFullMarkdown())
    onNotify(
      'Markdown disalin',
      isSkillDoc ? 'Seluruh definisi skill telah disalin ke papan klip.' : 'Seluruh isi catatan telah disalin ke papan klip.'
    )
  }

  async function handleDeleteNote() {
    if (!note?.path || !workspacePath) return
    if (isSkillDoc && skillMeta.isBuiltIn) return
    clearTimeout(autoSaveTimer)
    try {
      const result = await deleteDocumentFromDisk({
        isSkillDoc, workspacePath, notePath: note.path, skillId: skillMeta.id
      })
      if (result) {
        isMoreMenuOpen = false
        isConfirmingDelete = false
        onDeleted(result)
      }
    } catch (err) {
      onNotify(
        isSkillDoc ? 'Gagal menghapus skill' : 'Gagal menghapus catatan',
        err?.message || (isSkillDoc ? 'Terjadi kesalahan saat menghapus skill.' : 'Terjadi kesalahan saat menghapus file.')
      )
    }
  }

  onDestroy(() => {
    clearTimeout(autoSaveTimer)
    clearTimeout(focusOutTimer)
    focusOutTimer = null
    clearTimeout(visualSyncTimer)
    visualSyncTimer = null
    if (mathPopover.targetEl) {
      mathPopover.targetEl.classList.remove('is-math-editing')
      if (!(mathPopover.latex || '').trim()) mathPopover.targetEl.remove()
    }
    if (isDirty) {
      if (fileSaveMode === 'manual') {
        if (editorMode === 'visual' && editorEl) markdownBody = editorDomToMarkdown(editorEl)
        else if (editorMode === 'raw') syncParsedStateFromRaw(rawFileText)
        if (note?.path) onDraftChange(note.path, buildFullMarkdown(), lastSavedContent)
      } else {
        persistNote(false)
      }
    }
  })
</script>

<svelte:window onmousedown={handleWindowMouseDown} onkeydown={handleWindowKeydown} />

<div bind:this={containerEl} onfocusout={handleContainerFocusOut} class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] min-w-0 min-h-0 relative">
  <EditorTopBar
    {mainMode}
    {viewMode}
    {isSkillDoc}
    isBuiltInSkill={skillMeta.isBuiltIn}
    bind:isViewMenuOpen
    bind:isMoreMenuOpen
    bind:isConfirmingDelete
    bind:viewMenuEl
    onSwitchViewMode={switchViewMode}
    onSwitchMainMode={switchMainMode}
    onSyncFileName={() => persistNote(true)}
    onCopyFullMarkdown={handleCopyFullMarkdown}
    onDeleteNote={handleDeleteNote}
  />

  <EditorFindBar
    bind:this={findBarRef}
    bind:isOpen={isFindOpen}
    {editorMode}
    notePath={note?.path || ''}
    scrollContainerEl={editorScrollEl}
    getSearchRoot={() => (editorMode === 'visual' ? editorEl : editorMode === 'read' ? readEl : sourceSurfaceRef?.getEditorEl?.() || null)}
    getSourceText={() => getActiveSourceText()}
    applySourceText={(nextText, selStart, selEnd) => sourceSurfaceRef?.applyReplacedText?.(nextText, selStart, selEnd)}
    onVisualReplaced={() => syncMarkdownFromDom({ forceNewSnapshot: true })}
    onRestoreFocus={() => (editorMode === 'visual' ? editorEl : sourceSurfaceRef?.getEditorEl?.())?.focus?.()}
    {onNotify}
  />

  <div
    bind:this={editorScrollEl}
    onscroll={() => { if (editorContextMenu.visible) closeEditorContextMenu() }}
    class="flex-1 overflow-y-auto relative min-h-0 flex flex-col"
  >
    <div class="w-full max-w-[780px] mx-auto px-8 sm:px-12 pt-9 pb-12 flex-1 shrink-0 flex flex-col">
      <EditorDocumentHeader
        {editorMode}
        {isSkillDoc}
        bind:frontmatter
        bind:skillMeta
        {fields}
        {allNotes}
        bind:titleInputEl
        onTitleInput={markDirtyAndScheduleSave}
        onTitleBlur={maybeAutoRenameUntitled}
        onTitleKeydown={handleTitleKeydown}
        onToggleSkillEnabled={() => { skillMeta = { ...skillMeta, enabled: !skillMeta.enabled }; markDirtyAndScheduleSave() }}
        onSkillDescriptionInput={(val) => { skillMeta = { ...skillMeta, description: val }; markDirtyAndScheduleSave() }}
        onToggleSkillTool={(toolId) => toggleSkillArrayValue('tools', toolId)}
        onPropertiesUpdate={(nextFm) => { frontmatter = nextFm; markDirtyAndScheduleSave() }}
      />

      {#if editorMode === 'visual'}
        <div
          bind:this={editorEl}
          use:mermaidAction
          use:embedAction={{ workspacePath, notePath: note?.path || '', onOpenNoteFile }}
          contenteditable="true"
          role="textbox"
          tabindex="0"
          aria-multiline="true"
          aria-label={isSkillDoc ? 'Instruksi skill' : 'Isi catatan'}
          spellcheck="false"
          data-placeholder=""
          oninput={handleEditorInput}
          onkeydown={handleEditorKeydown}
          onpaste={handleEditorPaste}
          onclick={(e) =>
            handleVisualEditorClickEvent(e, {
              editorEl, editorScrollEl, editorMode, workspacePath,
              notePath: note?.path || '', firstTag: frontmatter.tags?.[0] || null,
              onSync: syncMarkdownFromDom, onNotify, onOpenMathEditor: openMathEditor,
              onOpenWikilink, onOpenNoteFile, onScrollToFragment: scrollToActiveNoteFragment
            })}
          onchange={(e) => handleVisualEditorChangeEvent(e, syncMarkdownFromDom)}
          onfocusout={handleEditorFocusOut}
          onmouseup={handleSelectionCheck}
          onkeyup={handleSelectionCheck}
          oncontextmenu={handleEditorContextMenu}
          class="note-wysiwyg-prose is-editor-mode flex-1 min-h-[280px] pb-12 relative focus:outline-none {isCanvasEmpty ? 'is-empty' : ''}"
        ></div>
      {:else if editorMode === 'source' || editorMode === 'raw'}
        <EditorSourceSurface
          bind:this={sourceSurfaceRef}
          {editorMode}
          {isSkillDoc}
          isEmpty={isSourceCanvasEmpty}
          getActiveText={getActiveSourceText}
          onApplyText={applySourceTextValue}
          onMarkDirty={markDirtyAndScheduleSave}
        />
      {:else}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
          bind:this={readEl}
          use:mermaidAction
          use:embedAction={{ workspacePath, notePath: note?.path || '', onOpenNoteFile }}
          role="document"
          onclick={(e) =>
            handleReadModeClickEvent(e, {
              editorScrollEl, workspacePath, notePath: note?.path || '',
              firstTag: frontmatter.tags?.[0] || null,
              onOpenWikilink, onOpenNoteFile, onNotify, onScrollToFragment: scrollToActiveNoteFragment
            })}
          oncopy={(e) => { if (editorMode === 'read') handleReadModeMathCopy(e) }}
          class="note-wysiwyg-prose is-read-mode flex-1 min-h-[280px] pb-12"
        >
          {#if readHtml}
            {@html readHtml}
          {:else}
            <p class="text-[var(--text-muted)] italic">{isSkillDoc ? 'Skill ini belum memiliki instruksi.' : 'Catatan ini belum memiliki isi.'}</p>
          {/if}
        </div>
      {/if}
    </div>

    <EditorPopovers
      {editorMode}
      {bubbleMenu}
      bind:slashMenu
      {filteredSlashCommands}
      bind:wikiMenu
      {filteredWikiNotes}
      bind:wikiSearchInputEl
      bind:mathPopover
      bind:mathPopoverEl
      bind:mathTextareaEl
      bind:mathMeasureEl
      {mathBoxWidth}
      bind:linkPopover
      onExecFormat={execFormat}
      onToggleInlineCode={toggleInlineCode}
      onOpenLinkEditor={openLinkEditor}
      onApplyHeading={applyHeading}
      onExecuteSlashCommand={executeSlashCommand}
      onInsertWikilink={insertWikilinkNode}
      onMathInput={handleMathInput}
      onCloseMathEditor={closeMathEditor}
      onApplyLinkPopover={applyLinkPopover}
    />
  </div>

  {#if editorMode === 'visual'}
    <EditorContextMenu
      bind:editorContextMenu
      bind:editorContextMenuEl
      onRunAction={runContextAction}
      onTriggerWikilink={triggerWikilinkFromToolbar}
      onOpenLinkEditor={openLinkEditor}
      onExecFormat={execFormat}
      onToggleInlineCode={toggleInlineCode}
      onApplyHeading={applyHeading}
      onInsertTaskItem={insertTaskItem}
      onInsertTableBlock={insertTableBlock}
      onInsertHorizontalRule={insertHorizontalRule}
      onInsertCodeBlock={insertCodeBlock}
      onOpenMathEditor={openMathEditor}
      onCut={async () => { closeEditorContextMenu(); restoreSavedSelection(); await cutSelectionInEditor(editorEl, syncMarkdownFromDom) }}
      onCopy={async () => { closeEditorContextMenu(); restoreSavedSelection(); await copySelectionTextToClipboard() }}
      onPaste={handleContextPaste}
      onSelectAll={handleContextSelectAll}
    />
  {/if}

  <EditorStatusBar
    {isDirty}
    {saveState}
    relativePath={note?.relativePath || note?.fileName || ''}
    words={noteStats.words}
    chars={noteStats.chars}
  />
</div>

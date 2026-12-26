<script>
  import { onMount, untrack } from 'svelte'
  import { Square, SendHorizontal } from 'lucide-svelte'
  import {
    CORE_FALLBACK_SKILLS,
    buildMentionCandidates,
    rankAndFilterMentionSuggestions,
    findInlineSlashQuery,
    extractInlineMentions,
    tokenizeMessageWithMentions
  } from '$lib/chat/chatComposerUtils.js'
  import {
    serializeEditorDom,
    getCursorOffsetFromDom,
    readSelectionOffsetsFromDom,
    setCursorOffsetInDom,
    setSelectionOffsetsInDom,
    createInlineChipElement,
    getDomChipSignatures
  } from './chat/composerDomUtils.js'
  import ComposerSuggestionsPopover from './chat/ComposerSuggestionsPopover.svelte'
  import ComposerControlsBar from './chat/ComposerControlsBar.svelte'
  import { renderLiveMarkdownInline } from '$lib/markdown/liveMarkdown.js'

  let {
    workspacePath = '',
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
    practiceItems = [],
    placeholder = 'Tanya AI, ketik / untuk skill, atau @ untuk referensi...',
    isSidebarMode = false,
    isEmptyState = false,
    showInputBox = true,
    isBusy = false,
    isThinking = false,
    isCancelingTurn = false,
    showContextWindow = false,
    contextWindowInfo = null,
    selectedModel = $bindable('gemini-4-hydrogen'),
    selectedThinking = $bindable('Medium'),
    selectedExternalAgentId = $bindable(null),
    selectedAgentMode = $bindable('default'),
    aiModels = [],
    acpAgents = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    onSubmit = () => {},
    onCancelTurn = () => {},
    onRefreshModels = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onSelectExternalAgent = null,
    onAiDefaultsChanged = () => {},
    onAuthenticateAcp = null,
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {},
    onSkillsChanged = () => {}
  } = $props()

  let inputText = $state('')
  let inputEl = $state(null)
  let inputCursorPos = $state(0)
  let draftMentionPool = $state([])
  let mentionDismissedAt = $state(-1)
  let slashDismissedAt = $state(-1)
  let activeSlashIndex = $state(0)
  let activeMentionIndex = $state(0)
  let openDropdown = $state(null)

  let workspaceSkills = $state([])
  let hasLoadedWorkspaceSkills = $state(false)

  function formatSkillUsage(skillId) {
    if (skillId === 'learn') return '/learn <topik atau bidang>'
    if (skillId === 'create-soal') return '/create-soal <topik materi>'
    return `/${skillId} [instruksi]`
  }

  let allSlashCommands = $derived.by(() => {
    const source = hasLoadedWorkspaceSkills ? workspaceSkills : CORE_FALLBACK_SKILLS
    return (Array.isArray(source) ? source : [])
      .filter((s) => s && s.id && s.enabled !== false)
      .map((s) => {
        const id = String(s.id).trim().toLowerCase()
        return {
          id,
          cmd: `/${id}`,
          label: `/${id}`,
          name: String(s.name || id).trim(),
          usage: formatSkillUsage(id),
          description: String(s.description || `Aktifkan skill ${s.name || id}`).trim()
        }
      })
  })

  $effect(() => {
    const cmds = allSlashCommands
    untrack(() => onSkillsChanged(cmds))
  })

  let skillsSeq = 0

  async function refreshWorkspaceSkills(targetWorkspacePath = workspacePath) {
    const reqSeq = ++skillsSeq
    if (!targetWorkspacePath) {
      workspaceSkills = []
      hasLoadedWorkspaceSkills = false
      return
    }
    try {
      const details = await window.api?.settings?.loadAiDetails?.(targetWorkspacePath)
      if (reqSeq !== skillsSeq || targetWorkspacePath !== workspacePath) return
      if (Array.isArray(details?.skills)) {
        workspaceSkills = details.skills
        hasLoadedWorkspaceSkills = true
      }
    } catch {
      // Fallback to built-in skills outside Electron runtime.
    }
  }

  $effect(() => {
    const wp = workspacePath
    if (wp) {
      refreshWorkspaceSkills(wp)
    } else {
      workspaceSkills = []
      hasLoadedWorkspaceSkills = false
    }
  })

  let allMentionCandidates = $derived.by(() =>
    buildMentionCandidates({
      fields,
      allNotes,
      roadmaps,
      fileTree,
      practiceItems
    })
  )

  let mentionQueryState = $derived.by(() => {
    const text = String(inputText || '')
    const pos = Math.min(text.length, Math.max(0, Number(inputCursorPos) ?? text.length))
    const before = text.slice(0, pos)
    const match = before.match(/(?:^|[\s([{'"`])@([^\r\n@]{0,64})$/)
    if (!match) return null
    const atIndex = before.lastIndexOf('@')
    if (atIndex < 0 || atIndex === mentionDismissedAt) return null
    const afterAt = before.slice(atIndex + 1)
    const completedPool = [...draftMentionPool, ...allMentionCandidates].sort(
      (a, b) => b.label.length - a.label.length
    )
    for (const picked of completedPool) {
      if (
        afterAt.slice(0, picked.label.length).toLowerCase() === picked.label.toLowerCase() &&
        afterAt.length > picked.label.length &&
        /[\s,.;:!?()\]}"'`]/.test(afterAt[picked.label.length])
      ) {
        return null
      }
    }
    return {
      start: atIndex,
      end: pos,
      query: String(match[1] || '').trim().toLowerCase()
    }
  })

  let mentionSuggestions = $derived.by(() => {
    if (!mentionQueryState) return []
    const textOutsideActiveQuery = `${inputText.slice(0, mentionQueryState.start)} ${inputText.slice(mentionQueryState.end)}`
    const usedKeys = new Set(
      extractInlineMentions(textOutsideActiveQuery, {
        allMentionCandidates,
        draftMentionPool
      }).map((m) => m.key)
    )
    return rankAndFilterMentionSuggestions(allMentionCandidates, mentionQueryState.query, usedKeys)
  })

  let slashQueryState = $derived.by(() => {
    if (mentionQueryState) return null
    const text = String(inputText || '')
    const pos = Math.min(text.length, Math.max(0, Number(inputCursorPos) ?? text.length))
    const before = text.slice(0, pos)
    const q = findInlineSlashQuery(before)
    if (!q || q.start === slashDismissedAt) return null
    return q
  })

  let slashSuggestions = $derived.by(() => {
    if (!slashQueryState) return []
    const needle = slashQueryState.query
    const q = `/${needle}`
    return allSlashCommands
      .filter(
        (c) =>
          !needle ||
          c.cmd.toLowerCase().startsWith(q) ||
          c.id.includes(needle) ||
          c.name.toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aPrefix = a.cmd.toLowerCase().startsWith(q) ? 0 : 1
        const bPrefix = b.cmd.toLowerCase().startsWith(q) ? 0 : 1
        if (aPrefix !== bPrefix) return aPrefix - bPrefix
        return a.cmd.localeCompare(b.cmd)
      })
  })

  let isInputFocused = false
  let isPointerDown = false
  let savedSelStart = -1
  let savedSelEnd = -1
  let savedSelDirection = 'none'
  let lastLiveRenderKey = ''

  function renderDomFromText(
    rawText,
    targetCursorPos = null,
    { restoreSelection = true, selStart = null, selEnd = null, selDirection = 'none' } = {}
  ) {
    const clean = String(rawText || '')
    inputText = clean
    const resolvedStart =
      selStart !== null
        ? Math.max(0, Math.min(clean.length, selStart))
        : targetCursorPos !== null
          ? Math.max(0, Math.min(clean.length, targetCursorPos))
          : clean.length
    const resolvedEnd =
      selEnd !== null
        ? Math.max(resolvedStart, Math.min(clean.length, selEnd))
        : resolvedStart
    inputCursorPos = selDirection === 'backward' ? resolvedStart : resolvedEnd
    if (!inputEl) return
    if (!clean) {
      inputEl.innerHTML = ''
      lastLiveRenderKey = ''
      savedSelStart = 0
      savedSelEnd = 0
      savedSelDirection = 'none'
      return
    }

    const segments = tokenizeMessageWithMentions(clean, [], {
      allMentionCandidates,
      draftMentionPool,
      availableSkills: allSlashCommands
    })

    const frag = document.createDocumentFragment()
    let segOffset = 0
    for (const seg of segments) {
      if (seg.kind === 'mention' || seg.kind === 'skill') {
        frag.appendChild(createInlineChipElement(seg))
        segOffset += String(seg.value || '').length
      } else if (seg.value) {
        const html = renderLiveMarkdownInline(seg.value, {
          selStart: isInputFocused ? resolvedStart : -1,
          selEnd: isInputFocused ? resolvedEnd : -1,
          isFocused: isInputFocused,
          baseOffset: segOffset
        })
        const tpl = document.createElement('template')
        tpl.innerHTML = html
        frag.appendChild(tpl.content)
        segOffset += String(seg.value || '').length
      }
    }
    if (clean.endsWith('\n')) {
      const sentinel = document.createElement('br')
      sentinel.setAttribute('data-trailing-sentinel', 'true')
      frag.appendChild(sentinel)
    }
    inputEl.replaceChildren(frag)
    lastLiveRenderKey = `${clean}::${isInputFocused ? resolvedStart : -1}:${isInputFocused ? resolvedEnd : -1}:${selDirection}`
    if (isInputFocused) {
      savedSelStart = resolvedStart
      savedSelEnd = resolvedEnd
      savedSelDirection = selDirection
    }
    if (restoreSelection && isInputFocused) {
      setSelectionOffsetsInDom(inputEl, resolvedStart, resolvedEnd, selDirection)
    }
  }

  let undoStack = [{ text: '', cursor: 0 }]
  let undoIndex = 0
  let lastEditGroupTime = 0
  let lastEditKind = 'init'

  function resetUndoHistory() {
    undoStack = [{ text: '', cursor: 0 }]
    undoIndex = 0
    lastEditGroupTime = 0
    lastEditKind = 'init'
  }

  function recordUndoSnapshot(nextText, nextCursor, kind = 'replace', forceNew = false) {
    const snap = {
      text: String(nextText || ''),
      cursor: Math.max(0, Number(nextCursor) || 0)
    }
    const cur = undoStack[undoIndex]
    if (cur && cur.text === snap.text) {
      cur.cursor = snap.cursor
      return
    }
    const now = Date.now()
    if (undoIndex < undoStack.length - 1) {
      undoStack = undoStack.slice(0, undoIndex + 1)
    }
    const canMerge =
      !forceNew &&
      undoIndex > 0 &&
      lastEditKind === kind &&
      (kind === 'insert' || kind === 'delete') &&
      now - lastEditGroupTime < 700
    if (canMerge) {
      undoStack[undoIndex] = snap
    } else {
      undoStack.push(snap)
      if (undoStack.length > 120) {
        undoStack.shift()
      }
      undoIndex = undoStack.length - 1
    }
    lastEditGroupTime = now
    lastEditKind = kind
  }

  function performUndo() {
    if (undoIndex <= 0) {
      if (inputText) {
        renderDomFromText('', 0)
      }
      return
    }
    undoIndex -= 1
    const snap = undoStack[undoIndex] || { text: '', cursor: 0 }
    lastEditKind = 'replace'
    lastEditGroupTime = 0
    renderDomFromText(snap.text, snap.cursor)
  }

  function performRedo() {
    if (undoIndex >= undoStack.length - 1) return
    undoIndex += 1
    const snap = undoStack[undoIndex]
    if (!snap) return
    lastEditKind = 'replace'
    lastEditGroupTime = 0
    renderDomFromText(snap.text, snap.cursor)
  }

  export function resetDraft() {
    inputText = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    slashDismissedAt = -1
    inputCursorPos = 0
    savedSelStart = -1
    savedSelEnd = -1
    savedSelDirection = 'none'
    activeSlashIndex = 0
    activeMentionIndex = 0
    openDropdown = null
    resetUndoHistory()
    if (inputEl) {
      inputEl.innerHTML = ''
    }
  }

  export function focusInput() {
    if (!inputEl) return
    inputEl.focus()
    setCursorOffsetInDom(inputEl, inputCursorPos)
  }

  function syncInputCursorPos() {
    if (!inputEl) {
      inputCursorPos = String(inputText || '').length
      return
    }
    const { start, end, direction } = readSelectionOffsetsFromDom(inputEl)
    savedSelStart = start
    savedSelEnd = end
    savedSelDirection = direction
    inputCursorPos = direction === 'backward' ? start : end
    const text = String(inputText || '')
    const before = text.slice(0, inputCursorPos)
    if (
      mentionDismissedAt >= 0 &&
      (text[mentionDismissedAt] !== '@' || !before.includes('@'))
    ) {
      mentionDismissedAt = -1
    }
    if (slashDismissedAt >= 0 && !before.includes('/')) {
      slashDismissedAt = -1
    }
    const nextKey = `${text}::${isInputFocused ? start : -1}:${isInputFocused ? end : -1}:${direction}`
    if (text && nextKey !== lastLiveRenderKey && !mentionQueryState && !slashQueryState) {
      renderDomFromText(text, inputCursorPos, {
        selStart: start,
        selEnd: end,
        selDirection: direction
      })
    }
  }

  function handleComposerClick(e) {
    const widget = e?.target?.closest?.('[data-token-start]')
    if (widget && inputEl?.contains(widget)) {
      const tokStart = Number(widget.getAttribute('data-token-start'))
      const tokEnd = Number(widget.getAttribute('data-token-end'))
      if (Number.isFinite(tokStart) && Number.isFinite(tokEnd)) {
        const raw = widget.getAttribute('data-raw-text') || ''
        const innerOffset = raw.startsWith('$$') ? 2 : raw.startsWith('$') ? 1 : 0
        isInputFocused = true
        inputEl.focus()
        renderDomFromText(inputText, Math.min(tokEnd, tokStart + innerOffset))
        return
      }
    }
    syncInputCursorPos()
  }

  function handleComposerFocus() {
    isInputFocused = true
    const fromPointer = isPointerDown
    isPointerDown = false
    if (!fromPointer && savedSelStart >= 0) {
      const clean = String(inputText || '')
      const restoredStart = Math.min(savedSelStart, clean.length)
      const restoredEnd = Math.min(
        savedSelEnd >= 0 ? savedSelEnd : restoredStart,
        clean.length
      )
      renderDomFromText(clean, restoredEnd, {
        selStart: restoredStart,
        selEnd: restoredEnd,
        selDirection: savedSelDirection,
        restoreSelection: true
      })
      return
    }
    syncInputCursorPos()
  }

  function handleComposerBlur() {
    isInputFocused = false
    isPointerDown = false
    if (inputEl) {
      const sel = typeof window !== 'undefined' ? window.getSelection?.() : null
      if (sel && sel.rangeCount > 0 && inputEl.contains(sel.anchorNode)) {
        const { start, end, direction } = readSelectionOffsetsFromDom(inputEl)
        savedSelStart = start
        savedSelEnd = end
        savedSelDirection = direction
        inputCursorPos = direction === 'backward' ? start : end
      }
    }
    if (inputText) {
      renderDomFromText(inputText, inputCursorPos, {
        selStart: savedSelStart >= 0 ? savedSelStart : inputCursorPos,
        selEnd: savedSelEnd >= 0 ? savedSelEnd : inputCursorPos,
        selDirection: savedSelDirection,
        restoreSelection: false
      })
    }
  }

  function handleInput(e) {
    if (!inputEl) return
    const prevText = String(inputText || '')
    const serialized = serializeEditorDom(inputEl)
    if (!serialized) {
      inputEl.innerHTML = ''
      inputText = ''
      inputCursorPos = 0
      mentionDismissedAt = -1
      slashDismissedAt = -1
      recordUndoSnapshot('', 0, 'delete', prevText.length > 0)
      return
    }

    const cursorPos = getCursorOffsetFromDom(inputEl)
    const editKind = serialized.length >= prevText.length ? 'insert' : 'delete'
    inputText = serialized
    inputCursorPos = cursorPos
    recordUndoSnapshot(serialized, cursorPos, editKind, false)

    const before = serialized.slice(0, cursorPos)
    if (e?.data === '@') {
      mentionDismissedAt = -1
      activeMentionIndex = 0
    } else if (
      mentionDismissedAt >= 0 &&
      (serialized[mentionDismissedAt] !== '@' || !before.includes('@'))
    ) {
      mentionDismissedAt = -1
    }
    if (slashDismissedAt >= 0 && !before.includes('/')) {
      slashDismissedAt = -1
    }

    const segments = tokenizeMessageWithMentions(serialized, [], {
      allMentionCandidates,
      draftMentionPool,
      availableSkills: allSlashCommands
    })

    let offset = 0
    const expectedTokens = []
    let cursorInsideCompletedToken = false
    for (const seg of segments) {
      const segLen = String(seg.value || '').length
      const start = offset
      const end = offset + segLen
      offset = end
      if (seg.kind === 'mention' || seg.kind === 'skill') {
        if (cursorPos > start && cursorPos <= end && serialized.length === end) {
          // Allow user to keep typing a longer suffix before locking token into a chip.
          cursorInsideCompletedToken = true
        }
        expectedTokens.push(`${seg.kind}:${seg.value}`)
      }
    }

    const currentSigs = getDomChipSignatures(inputEl)
    const expectedSigs = expectedTokens.join('|')
    const hasLiveSyntax = /[*_`~$[\]]/.test(serialized)
    if ((currentSigs !== expectedSigs || hasLiveSyntax) && !cursorInsideCompletedToken) {
      renderDomFromText(serialized, cursorPos)
    }
  }

  function handlePaste(e) {
    e.preventDefault()
    if (isBusy || !inputEl) return
    const pasted = e.clipboardData?.getData('text/plain') || ''
    if (!pasted) return
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0 && inputEl.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0)
      range.deleteContents()
      const textNode = document.createTextNode(pasted)
      range.insertNode(textNode)
      range.setStartAfter(textNode)
      range.collapse(true)
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      inputEl.appendChild(document.createTextNode(pasted))
    }
    const nextText = serializeEditorDom(inputEl)
    const nextCursor = getCursorOffsetFromDom(inputEl)
    recordUndoSnapshot(nextText, nextCursor, 'replace', true)
    renderDomFromText(nextText, nextCursor)
  }

  function applySlashCommand(cmdOrItem) {
    const cmdStr =
      typeof cmdOrItem === 'string'
        ? cmdOrItem
        : String(cmdOrItem?.cmd || (cmdOrItem?.id ? `/${cmdOrItem.id}` : '')).trim()
    if (!cmdStr) return

    const text = String(inputText || '')
    const qState = slashQueryState
    const start = qState ? qState.start : inputCursorPos
    const end = qState ? qState.end : inputCursorPos
    const before = text.slice(0, start)
    const after = text.slice(end)
    const needsLeadingSpace =
      before.length > 0 && !/[\s([{"'`]$/.test(before) ? ' ' : ''
    const trailing = /^\s/.test(after) ? '' : ' '
    const nextText = `${before}${needsLeadingSpace}${cmdStr}${trailing}${after}`
    const nextCursor = before.length + needsLeadingSpace.length + cmdStr.length + 1

    activeSlashIndex = 0
    slashDismissedAt = -1
    recordUndoSnapshot(nextText, nextCursor, 'replace', true)
    renderDomFromText(nextText, nextCursor)
    inputEl?.focus?.()
    setCursorOffsetInDom(inputEl, nextCursor)
  }

  function applyMentionSuggestion(item) {
    if (!item || !mentionQueryState) return
    if (!draftMentionPool.some((m) => m.key === item.key)) {
      draftMentionPool = [...draftMentionPool, item]
    }
    const text = String(inputText || '')
    const beforeAt = text.slice(0, mentionQueryState.start)
    const afterCursor = text.slice(mentionQueryState.end)
    const token = `@${item.label}`
    const trailing = /^\s/.test(afterCursor) ? '' : ' '
    const nextText = `${beforeAt}${token}${trailing}${afterCursor}`
    const nextCursor = beforeAt.length + token.length + 1
    activeMentionIndex = 0
    mentionDismissedAt = -1
    recordUndoSnapshot(nextText, nextCursor, 'replace', true)
    renderDomFromText(nextText, nextCursor)
    inputEl?.focus?.()
    setCursorOffsetInDom(inputEl, nextCursor)
  }

  function handleKeydown(e) {
    if (isBusy || e.isComposing) return
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault()
        performUndo()
        return
      }
      if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault()
        performRedo()
        return
      }
    }
    if (mentionSuggestions.length > 0 && mentionQueryState) {
      const safeIdx = Math.min(Math.max(0, activeMentionIndex), mentionSuggestions.length - 1)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        activeMentionIndex = (safeIdx + 1) % mentionSuggestions.length
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        activeMentionIndex = (safeIdx - 1 + mentionSuggestions.length) % mentionSuggestions.length
        return
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault()
        const picked = mentionSuggestions[safeIdx] || mentionSuggestions[0]
        if (picked) applyMentionSuggestion(picked)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        mentionDismissedAt = mentionQueryState.start
        return
      }
    }

    if (slashSuggestions.length > 0 && slashQueryState) {
      const safeIdx = Math.min(Math.max(0, activeSlashIndex), slashSuggestions.length - 1)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        activeSlashIndex = (safeIdx + 1) % slashSuggestions.length
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        activeSlashIndex = (safeIdx - 1 + slashSuggestions.length) % slashSuggestions.length
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        const picked = slashSuggestions[safeIdx] || slashSuggestions[0]
        if (picked) applySlashCommand(picked.cmd)
        return
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const typedCmd = `/${slashQueryState.query}`.toLowerCase()
        const exactMatch = slashSuggestions.find((c) => c.cmd.toLowerCase() === typedCmd)
        if (!exactMatch) {
          e.preventDefault()
          const picked = slashSuggestions[safeIdx] || slashSuggestions[0]
          if (picked) applySlashCommand(picked.cmd)
          return
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        slashDismissedAt = slashQueryState.start
        return
      }
    }

    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      const text = String(inputText || '')
      const pos = getCursorOffsetFromDom(inputEl)
      const nextText = `${text.slice(0, pos)}\n${text.slice(pos)}`
      recordUndoSnapshot(nextText, pos + 1, 'replace', true)
      renderDomFromText(nextText, pos + 1)
      return
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleFormSubmit()
    }
  }

  async function handleFormSubmit(e) {
    e?.preventDefault?.()
    const clean = (inputEl ? serializeEditorDom(inputEl) : inputText).trim()
    if (!clean || isBusy) return

    const mentionsSnapshot = extractInlineMentions(clean, {
      allMentionCandidates,
      draftMentionPool
    }).map((m) => ({
      type: m.type,
      label: m.label,
      ...(m.path ? { path: m.path } : {}),
      ...(m.fieldName ? { fieldName: m.fieldName } : {}),
      ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {})
    }))

    const submitResult = await onSubmit({ text: clean, mentions: mentionsSnapshot })
    if (submitResult !== false) {
      resetDraft()
    }
  }

  async function chooseExternalAgent(agentId) {
    openDropdown = null
    if (onSelectExternalAgent) {
      await onSelectExternalAgent(agentId || null)
      return
    }
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Ignore outside Electron runtime.
    }
    if (nextId) {
      onFetchExternalAgentModels(nextId, false)
    }
  }

  onMount(() => {
    const unsubSkills = window.api?.settings?.onSkillsUpdated?.((payload) => {
      if (!workspacePath) return
      if (payload?.workspacePath && payload.workspacePath !== workspacePath) return
      if (Array.isArray(payload?.skills)) {
        workspaceSkills = payload.skills
        hasLoadedWorkspaceSkills = true
      } else {
        refreshWorkspaceSkills(workspacePath)
      }
    })
    return () => {
      unsubSkills?.()
    }
  })
</script>

<svelte:window
  onclick={(e) => {
    const target = e.target
    if (target && !target.closest?.('[data-ai-composer-dropdown]')) {
      openDropdown = null
    }
  }}
  onblur={() => {
    isPointerDown = false
  }}
/>

<div class="w-full flex flex-col gap-2 cursor-default" onwheel={(e) => e.stopPropagation()}>
  {#if showInputBox}
    <div class="relative flex flex-col gap-1.5">
      <ComposerSuggestionsPopover
        {mentionSuggestions}
        {mentionQueryState}
        allMentionCandidatesCount={allMentionCandidates.length}
        bind:activeMentionIndex
        {slashSuggestions}
        bind:activeSlashIndex
        onApplyMention={applyMentionSuggestion}
        onApplySlash={applySlashCommand}
      />

      <form onsubmit={handleFormSubmit}>
        <div
          class="flex items-end gap-2 rounded-xl bg-[var(--bg-secondary)] shadow-lg transition-colors pl-3.5 pr-2 py-2"
        >
          <div class="relative flex-1 min-w-0">
            {#if !inputText}
              <span
                aria-hidden="true"
                class="pointer-events-none absolute inset-x-0 top-1 text-sm font-sans text-[var(--text-secondary)] leading-relaxed truncate select-none"
              >
                {placeholder}
              </span>
            {/if}
            <div
              bind:this={inputEl}
              role="textbox"
              tabindex={isBusy ? -1 : 0}
              aria-multiline="true"
              aria-label={placeholder}
              aria-disabled={isBusy}
              contenteditable={isBusy ? 'false' : 'true'}
              spellcheck="false"
              oninput={handleInput}
              onpaste={handlePaste}
              onmousedown={() => {
                if (!isBusy) isPointerDown = true
              }}
              onmouseup={() => {
                isPointerDown = false
                syncInputCursorPos()
              }}
              onclick={handleComposerClick}
              onkeyup={syncInputCursorPos}
              onfocus={handleComposerFocus}
              onblur={handleComposerBlur}
              onkeydown={handleKeydown}
              onwheel={(e) => e.stopPropagation()}
              style="max-height: calc(15 * 1.625em + 8px);"
              class="composer-ce w-full bg-transparent py-1 text-sm font-sans text-[var(--text-primary)] leading-[1.625] focus:outline-none {isEmptyState
                ? 'min-h-[60px]'
                : 'min-h-[30px]'} overflow-y-auto whitespace-pre-wrap break-words cursor-text {isBusy
                ? 'opacity-60 pointer-events-none'
                : ''}"
            ></div>
          </div>
          <div class="relative group/chat-action shrink-0 self-end flex items-center">
            {#if isThinking}
              <button
                type="button"
                disabled={isCancelingTurn}
                onclick={onCancelTurn}
                data-testid="chat-stop-button"
                aria-label={isCancelingTurn ? 'Menghentikan respons...' : 'Hentikan'}
                title={isCancelingTurn ? 'Menghentikan respons...' : 'Hentikan'}
                class="w-8 h-8 rounded-lg flex items-center justify-center bg-[color-mix(in_srgb,var(--accent-red)_16%,var(--bg-surface))] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_26%,var(--bg-surface))] disabled:opacity-50 transition-colors cursor-pointer focus:outline-none"
              >
                <Square class="w-3.5 h-3.5 fill-current" />
              </button>
              <span
                role="tooltip"
                class="pointer-events-none opacity-0 group-hover/chat-action:opacity-100 group-focus-within/chat-action:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 px-2 py-1 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] text-[11px] font-sans whitespace-nowrap shadow-lg z-50"
              >
                {isCancelingTurn ? 'Menghentikan respons...' : 'Hentikan'}
              </span>
            {:else}
              {@const canSend = Boolean(inputText.trim()) && !isBusy}
              <button
                type="submit"
                disabled={!canSend}
                data-testid="chat-send-button"
                aria-label="Kirim pesan"
                title={isBusy ? 'Menunggu proses AI selesai...' : canSend ? 'Kirim pesan' : 'Ketik pesan untuk mengirim'}
                class="w-8 h-8 rounded-lg flex items-center justify-center transition-all focus:outline-none {canSend
                  ? 'bg-[var(--accent-blue)] text-[var(--bg-primary)] hover:opacity-90 cursor-pointer shadow-sm'
                  : 'bg-[var(--bg-surface)] text-[var(--text-muted)] opacity-60 cursor-not-allowed'}"
              >
                <SendHorizontal class="w-4 h-4" />
              </button>
              <span
                role="tooltip"
                class="pointer-events-none opacity-0 group-hover/chat-action:opacity-100 group-focus-within/chat-action:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 px-2 py-1 rounded-md bg-[var(--bg-surface)] text-[var(--text-primary)] text-[11px] font-sans whitespace-nowrap shadow-lg z-50"
              >
                {isBusy ? 'Menunggu AI...' : canSend ? 'Kirim pesan (Enter)' : 'Ketik pesan'}
              </span>
            {/if}
          </div>
        </div>
      </form>
    </div>
  {/if}

  <ComposerControlsBar
    {isSidebarMode}
    {showContextWindow}
    {contextWindowInfo}
    bind:openDropdown
    {acpAgents}
    {selectedExternalAgentId}
    {selectedModel}
    bind:selectedThinking
    bind:selectedAgentMode
    {thinkingLevels}
    {externalAgentModelsState}
    {selectedExternalModel}
    {selectedExternalThinking}
    onChooseExternalAgent={chooseExternalAgent}
    {onRefreshModels}
    {onFetchExternalAgentModels}
    {onSelectExternalModel}
    {onSelectExternalThinking}
    {onAiDefaultsChanged}
    {onAuthenticateAcp}
    {onOpenAiSettings}
    {onOpenAcpRegistry}
  />
</div>

<style>
  .composer-ce {
    cursor: text;
  }
  .composer-ce :global([data-inline-token]) {
    cursor: default;
  }
</style>

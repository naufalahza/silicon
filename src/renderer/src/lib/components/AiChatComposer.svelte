<script>
  import { onMount, tick, untrack } from 'svelte'
  import {
    Check,
    Loader2,
    Layers,
    Settings,
    Plug,
    Store,
    RefreshCw,
    FileText,
    Folder,
    MapPin,
    ScrollText,
    AtSign,
    Square,
    SendHorizontal
  } from 'lucide-svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'
  import {
    CORE_FALLBACK_SKILLS,
    buildMentionCandidates,
    rankAndFilterMentionSuggestions,
    findInlineSlashQuery,
    extractInlineMentions,
    tokenizeMessageWithMentions
  } from '$lib/chat/chatComposerUtils.js'

  let {
    workspacePath = '',
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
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

  let isExternalAgentDropdownOpen = $state(false)
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)
  let isAgentModeDropdownOpen = $state(false)

  const AGENT_MODE_OPTIONS = [
    { id: 'default', label: 'Default', desc: 'Konfirmasi izin sesuai standar' },
    { id: 'accept-edit', label: 'Accept-edit', desc: 'Izinkan otomatis edit & roadmap' },
    { id: 'auto', label: 'Auto', desc: 'Jalankan alat & izin otomatis' },
    { id: 'plan', label: 'Plan', desc: 'Rencana saja tanpa menulis berkas' }
  ]
  let activeAgentModeMeta = $derived(
    AGENT_MODE_OPTIONS.find((m) => m.id === selectedAgentMode) || AGENT_MODE_OPTIONS[0]
  )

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
      // Gunakan fallback bawaan jika di luar Electron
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
      fileTree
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

  let activeExternalAgent = $derived(
    acpAgents.find((a) => a.id === selectedExternalAgentId) || null
  )
  let externalModelList = $derived(
    Array.isArray(externalAgentModelsState?.models) ? externalAgentModelsState.models : []
  )
  let effectiveExternalModelValue = $derived(
    selectedExternalModel ||
      activeExternalAgent?.preferredModel ||
      externalAgentModelsState?.currentModelId ||
      externalModelList[0]?.id ||
      ''
  )
  let effectiveExternalModelObj = $derived.by(() => {
    if (!effectiveExternalModelValue || externalModelList.length === 0) return null
    const lower = effectiveExternalModelValue.toLowerCase()
    return (
      externalModelList.find(
        (m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower
      ) || null
    )
  })
  let effectiveExternalModelLabel = $derived.by(() => {
    if (!activeExternalAgent) return ''
    if (effectiveExternalModelObj?.name) return effectiveExternalModelObj.name
    if (effectiveExternalModelValue) return effectiveExternalModelValue
    if (externalAgentModelsState?.loading) return 'Memuat model...'
    if (externalAgentModelsState?.requiresAuth) return 'Perlu Login'
    if (externalAgentModelsState?.supportsModelSelection === false) return 'Model default agen'
    return 'Pilih Model'
  })
  let effectiveThinkingOptions = $derived.by(() => {
    if (!activeExternalAgent) return thinkingLevels
    if (effectiveExternalModelObj?.thinkingLevels?.length > 0) {
      return effectiveExternalModelObj.thinkingLevels
    }
    if (externalAgentModelsState?.thinkingLevels?.length > 0) {
      return externalAgentModelsState.thinkingLevels
    }
    if (externalAgentModelsState && externalAgentModelsState.supportsThinkingSelection === false) {
      return []
    }
    return thinkingLevels
  })
  let effectiveExternalThinkingValue = $derived.by(() => {
    if (!activeExternalAgent) return selectedThinking
    const opts = effectiveThinkingOptions
    const saved =
      selectedExternalThinking ||
      activeExternalAgent?.preferredThinkingLevel ||
      externalAgentModelsState?.currentThinkingLevel ||
      selectedThinking
    if (opts.length > 0 && !opts.some((o) => o.toLowerCase() === String(saved).toLowerCase())) {
      return opts.includes('Medium') ? 'Medium' : opts[0]
    }
    return saved
  })

  function getModelTriggerLabel(val) {
    if (activeExternalAgent) return effectiveExternalModelLabel
    return val
  }

  // --- ContentEditable Inline Token Editor Helpers ---

  function serializeEditorDom(rootEl) {
    if (!rootEl) return ''
    // Browser contenteditable menyisipkan satu <br> sentinel saat kosong setelah teks dihapus
    if (
      !rootEl.querySelector('[data-inline-token]') &&
      String(rootEl.textContent || '').replace(/[\u200B\r\n]/g, '') === '' &&
      rootEl.querySelectorAll('br').length <= 1 &&
      rootEl.querySelectorAll('div, p').length <= 1
    ) {
      return ''
    }
    let out = ''
    const walk = (parent) => {
      const children = Array.from(parent.childNodes || [])
      for (let i = 0; i < children.length; i += 1) {
        const node = children[i]
        if (node.nodeType === Node.TEXT_NODE) {
          out += String(node.textContent || '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ')
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          if (node.dataset?.inlineToken) {
            out += node.dataset.raw || node.textContent || ''
          } else if (node.tagName === 'BR') {
            out += '\n'
          } else if (node.tagName === 'DIV' || node.tagName === 'P') {
            if (out.length > 0 && !out.endsWith('\n')) {
              out += '\n'
            }
            walk(node)
          } else {
            walk(node)
          }
        }
      }
    }
    walk(rootEl)
    return out
  }

  function getNodeSerializedLength(node) {
    if (!node) return 0
    if (node.nodeType === Node.TEXT_NODE) {
      return String(node.textContent || '').replace(/\u200B/g, '').length
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.dataset?.inlineToken) {
        return String(node.dataset.raw || node.textContent || '').length
      }
      if (node.tagName === 'BR') return 1
      let len = 0
      for (const child of Array.from(node.childNodes || [])) {
        len += getNodeSerializedLength(child)
      }
      return len
    }
    return 0
  }

  function getCursorOffsetFromDom(rootEl) {
    if (!rootEl) return 0
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return serializeEditorDom(rootEl).length
    const range = sel.getRangeAt(0)
    const targetNode = range.endContainer
    const targetOffset = range.endOffset
    if (!rootEl.contains(targetNode)) return serializeEditorDom(rootEl).length

    let total = 0
    let found = false

    const walk = (node) => {
      if (found) return
      if (node === targetNode) {
        if (node.nodeType === Node.TEXT_NODE) {
          const slice = String(node.textContent || '').slice(0, targetOffset).replace(/\u200B/g, '')
          total += slice.length
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const children = Array.from(node.childNodes || [])
          for (let i = 0; i < Math.min(targetOffset, children.length); i += 1) {
            total += getNodeSerializedLength(children[i])
          }
        }
        found = true
        return
      }
      if (node.nodeType === Node.TEXT_NODE) {
        total += String(node.textContent || '').replace(/\u200B/g, '').length
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.dataset?.inlineToken) {
          if (node.contains(targetNode)) {
            total += String(node.dataset.raw || node.textContent || '').length
            found = true
            return
          }
          total += String(node.dataset.raw || node.textContent || '').length
          return
        }
        if (node.tagName === 'BR') {
          total += 1
          return
        }
        if ((node.tagName === 'DIV' || node.tagName === 'P') && total > 0) {
          total += 1
        }
        for (const child of Array.from(node.childNodes || [])) {
          walk(child)
          if (found) return
        }
      }
    }

    const topChildren = Array.from(rootEl.childNodes || [])
    if (rootEl === targetNode) {
      for (let i = 0; i < Math.min(targetOffset, topChildren.length); i += 1) {
        if (i > 0 && (topChildren[i].tagName === 'DIV' || topChildren[i].tagName === 'P')) {
          total += 1
        }
        total += getNodeSerializedLength(topChildren[i])
      }
      return total
    }

    for (let i = 0; i < topChildren.length; i += 1) {
      walk(topChildren[i])
      if (found) break
    }
    return total
  }

  function setCursorOffsetInDom(rootEl, targetOffset) {
    if (!rootEl) return
    const sel = window.getSelection()
    if (!sel) return
    const range = document.createRange()

    let pos = 0
    let placed = false
    const clampedTarget = Math.max(0, Number(targetOffset) || 0)

    const children = Array.from(rootEl.childNodes || [])
    for (let i = 0; i < children.length; i += 1) {
      const node = children[i]
      if (node.nodeType === Node.TEXT_NODE) {
        const len = String(node.textContent || '').length
        if (pos + len >= clampedTarget) {
          range.setStart(node, Math.max(0, Math.min(len, clampedTarget - pos)))
          range.collapse(true)
          placed = true
          break
        }
        pos += len
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const len = getNodeSerializedLength(node)
        if (pos + len >= clampedTarget) {
          if (clampedTarget <= pos) {
            range.setStartBefore(node)
          } else {
            range.setStartAfter(node)
          }
          range.collapse(true)
          placed = true
          break
        }
        pos += len
      }
    }

    if (!placed) {
      range.selectNodeContents(rootEl)
      range.collapse(false)
    }

    sel.removeAllRanges()
    sel.addRange(range)
  }

  function createSvgIconElement(kind, mentionType = '') {
    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '2')
    svg.setAttribute('stroke-linecap', 'round')
    svg.setAttribute('stroke-linejoin', 'round')
    svg.setAttribute('aria-hidden', 'true')
    svg.classList.add('w-3', 'h-3', 'shrink-0')

    const addPath = (d) => {
      const p = document.createElementNS(svgNS, 'path')
      p.setAttribute('d', d)
      svg.appendChild(p)
    }
    const addCircle = (cx, cy, r) => {
      const c = document.createElementNS(svgNS, 'circle')
      c.setAttribute('cx', String(cx))
      c.setAttribute('cy', String(cy))
      c.setAttribute('r', String(r))
      svg.appendChild(c)
    }

    if (kind === 'skill') {
      addPath('M15 12h-5')
      addPath('M15 8h-5')
      addPath('M19 17V5a2 2 0 0 0-2-2H4')
      addPath(
        'M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3'
      )
    } else if (mentionType === 'field') {
      addPath('m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z')
      addPath('m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65')
      addPath('m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65')
    } else if (mentionType === 'folder') {
      addPath(
        'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'
      )
    } else if (mentionType === 'roadmap-node') {
      addPath('M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z')
      addCircle(12, 10, 3)
    } else {
      addPath('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z')
      addPath('M14 2v4a2 2 0 0 0 2 2h4')
      addPath('M10 9H8')
      addPath('M16 13H8')
      addPath('M16 17H8')
    }
    return svg
  }

  function createInlineChipElement(seg) {
    const span = document.createElement('span')
    span.setAttribute('contenteditable', 'false')
    span.dataset.inlineToken = seg.kind
    span.dataset.raw = seg.value
    span.className =
      seg.kind === 'skill'
        ? 'inline-chat-token inline-chat-token-skill select-none'
        : 'inline-chat-token inline-chat-token-mention select-none'
    if (seg.kind === 'mention' && seg.mention) {
      span.title = seg.mention.path || seg.mention.fieldName || seg.mention.label || seg.value
    } else if (seg.kind === 'skill' && seg.skill) {
      span.title = seg.skill.description || seg.skill.name || seg.value
    }
    span.appendChild(createSvgIconElement(seg.kind, seg.mention?.type || ''))
    const txt = document.createElement('span')
    txt.textContent = seg.value
    span.appendChild(txt)
    return span
  }

  function renderDomFromText(rawText, targetCursorPos = null) {
    const clean = String(rawText || '')
    inputText = clean
    if (targetCursorPos !== null) {
      inputCursorPos = Math.max(0, Math.min(clean.length, targetCursorPos))
    } else {
      inputCursorPos = clean.length
    }
    if (!inputEl) return
    if (!clean) {
      inputEl.innerHTML = ''
      return
    }

    const segments = tokenizeMessageWithMentions(clean, [], {
      allMentionCandidates,
      draftMentionPool,
      availableSkills: allSlashCommands
    })

    const frag = document.createDocumentFragment()
    for (const seg of segments) {
      if (seg.kind === 'mention' || seg.kind === 'skill') {
        frag.appendChild(createInlineChipElement(seg))
      } else if (seg.value) {
        frag.appendChild(document.createTextNode(seg.value))
      }
    }
    inputEl.replaceChildren(frag)
    setCursorOffsetInDom(inputEl, inputCursorPos)
  }

  function getDomChipSignatures(rootEl) {
    if (!rootEl) return ''
    return Array.from(rootEl.querySelectorAll('[data-inline-token]'))
      .map((el) => `${el.dataset.inlineToken}:${el.dataset.raw || ''}`)
      .join('|')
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
    activeSlashIndex = 0
    activeMentionIndex = 0
    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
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
    inputCursorPos = getCursorOffsetFromDom(inputEl)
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

    // Reconcile tokens ke badge inline hanya jika token lengkap berubah & user sudah melewati batas token (atau chip dihapus)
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
          // Biarkan user menyelesaikan pengetikan kata yang mungkin memiliki sufiks lebih panjang
          cursorInsideCompletedToken = true
        }
        expectedTokens.push(`${seg.kind}:${seg.value}`)
      }
    }

    const currentSigs = getDomChipSignatures(inputEl)
    const expectedSigs = expectedTokens.join('|')
    if (currentSigs !== expectedSigs && !cursorInsideCompletedToken) {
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

    resetDraft()
    await onSubmit({ text: clean, mentions: mentionsSnapshot })
  }

  async function chooseExternalAgent(agentId) {
    isExternalAgentDropdownOpen = false
    if (onSelectExternalAgent) {
      await onSelectExternalAgent(agentId || null)
      return
    }
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Abaikan bila di luar Electron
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
      isExternalAgentDropdownOpen = false
      isModelDropdownOpen = false
      isThinkingDropdownOpen = false
      isAgentModeDropdownOpen = false
    }
  }}
/>

<div class="w-full flex flex-col gap-2 cursor-default" onwheel={(e) => e.stopPropagation()}>
  {#if showInputBox}
  <!-- Input Bar with @ Mention & Inline Slash Command Suggestions -->
  <div class="relative flex flex-col gap-1.5">
    {#if mentionSuggestions.length > 0}
      <div
        role="listbox"
        aria-label="Referensi Konteks Workspace"
        onwheel={(e) => e.stopPropagation()}
        class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto cursor-default"
      >
        <div
          class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          <span class="inline-flex items-center gap-1.5">
            <AtSign class="w-3 h-3 text-[var(--inline-mention-color)]" />
            <span>Referensi Bidang, Folder, Catatan &amp; File</span>
          </span>
          <span class="font-sans font-normal normal-case">{mentionSuggestions.length} hasil</span>
        </div>
        {#each mentionSuggestions as item, idx (item.key)}
          {@const isActiveMention = idx === Math.min(activeMentionIndex, mentionSuggestions.length - 1)}
          <button
            type="button"
            role="option"
            aria-selected={isActiveMention}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => applyMentionSuggestion(item)}
            onmouseenter={() => (activeMentionIndex = idx)}
            class="w-full px-3 py-2 text-left flex items-center justify-between gap-2.5 transition-colors {isActiveMention
              ? 'bg-[var(--bg-hover)]'
              : 'hover:bg-[var(--bg-hover)]/70'}"
          >
            <div class="flex items-center gap-2 min-w-0">
              {#if item.type === 'field'}
                <Layers class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
              {:else if item.type === 'folder'}
                <Folder class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
              {:else if item.type === 'roadmap-node'}
                <MapPin class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
              {:else}
                <FileText class="w-3.5 h-3.5 text-[var(--inline-mention-color)] shrink-0" />
              {/if}
              <div class="min-w-0">
                <div class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
                  {item.label}
                </div>
                <div class="text-[10px] font-sans text-[var(--text-muted)] truncate">
                  {item.subtitle}
                </div>
              </div>
            </div>
            <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] shrink-0">
              {item.typeLabel}
            </span>
          </button>
        {/each}
      </div>
    {:else if mentionQueryState && mentionQueryState.query.length <= 32}
      <div
        role="status"
        class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] px-3 py-2.5 shadow-2xl z-40 text-xs font-sans text-[var(--text-secondary)] cursor-default"
      >
        {allMentionCandidates.length === 0
          ? 'Belum ada bidang, folder, catatan, atau file yang bisa direferensikan.'
          : 'Tidak ada bidang, folder, catatan, atau file yang cocok.'}
      </div>
    {:else if slashSuggestions.length > 0}
      <div
        role="listbox"
        aria-label="Perintah Skill AI"
        onwheel={(e) => e.stopPropagation()}
        class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto cursor-default"
      >
        <div
          class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          <span>Perintah Skill AI</span>
          <span class="font-sans font-normal normal-case">{slashSuggestions.length} skill</span>
        </div>
        {#each slashSuggestions as item, idx (item.cmd)}
          {@const isActiveSlash = idx === Math.min(activeSlashIndex, slashSuggestions.length - 1)}
          <button
            type="button"
            role="option"
            aria-selected={isActiveSlash}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => applySlashCommand(item.cmd)}
            onmouseenter={() => (activeSlashIndex = idx)}
            class="w-full px-3 py-2 text-left flex items-center gap-2 transition-colors {isActiveSlash
              ? 'bg-[var(--bg-hover)]'
              : 'hover:bg-[var(--bg-hover)]/70'}"
          >
            <ScrollText class="w-3.5 h-3.5 text-[var(--inline-skill-color)] shrink-0" />
            <span class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">{item.label}</span>
          </button>
        {/each}
      </div>
    {/if}

    <form onsubmit={handleFormSubmit}>
      <div
        class="flex items-end gap-2 rounded-xl bg-[color-mix(in_srgb,var(--bg-secondary)_82%,transparent)] backdrop-blur-md shadow-lg transition-colors pl-3.5 pr-2 py-2"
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
            onclick={syncInputCursorPos}
            onkeyup={syncInputCursorPos}
            onfocus={syncInputCursorPos}
            onkeydown={handleKeydown}
            onwheel={(e) => e.stopPropagation()}
            class="composer-ce w-full bg-transparent py-1 text-sm font-sans text-[var(--text-primary)] leading-relaxed focus:outline-none {isEmptyState
              ? 'min-h-[60px]'
              : 'min-h-[30px]'} max-h-[min(460px,52vh)] overflow-y-auto whitespace-pre-wrap break-words cursor-text {isBusy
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

  <!-- Baris Bawah: Kiri = Agen Eksekutor (+ Context Window opsional), Kanan = Model AI & Thinking Level -->
  <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1 text-xs font-sans text-[var(--text-secondary)]">
    <div class="flex items-center gap-2 min-w-0">
      <!-- Selector Agen Eksternal / Bawaan -->
      <div class="relative min-w-0" data-ai-composer-dropdown>
        <button
          type="button"
          onclick={() => {
            const nextOpen = !isExternalAgentDropdownOpen
            isExternalAgentDropdownOpen = nextOpen
            isModelDropdownOpen = false
            isThinkingDropdownOpen = false
            if (nextOpen) onRefreshModels()
          }}
          class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} transition-colors focus:outline-none {activeExternalAgent
            ? 'text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
          title={activeExternalAgent
            ? `Menggunakan agen eksternal: ${activeExternalAgent.name}`
            : 'Menggunakan agen bawaan aplikasi'}
        >
          {#if activeExternalAgent}
            <AcpAgentIcon agent={activeExternalAgent} sizeClass="w-3.5 h-3.5" fallbackClass="text-[var(--text-primary)]" />
          {:else}
            <Plug class="w-3 h-3 shrink-0" />
          {/if}
          <span class="truncate">
            {activeExternalAgent ? activeExternalAgent.name : 'Agen Bawaan'}
          </span>
        </button>

        {#if isExternalAgentDropdownOpen}
          <div
            onwheel={(e) => e.stopPropagation()}
            class="absolute left-0 bottom-full mb-2 w-60 max-h-72 overflow-y-auto rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Agen Eksekutor
            </div>
            <button
              type="button"
              onclick={() => chooseExternalAgent(null)}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {!selectedExternalAgentId
                ? 'text-[var(--accent-blue)] font-medium'
                : 'text-[var(--text-primary)]'}"
            >
              <span class="truncate pr-2">Agen Bawaan (Internal)</span>
              {#if !selectedExternalAgentId}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              {/if}
            </button>
            {#if acpAgents.length > 0}
              <div class="my-1.5"></div>
              <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Agen Eksternal (ACP)
              </div>
              {#each acpAgents as agent (agent.id)}
                <button
                  type="button"
                  onclick={() => chooseExternalAgent(agent.id)}
                  class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {selectedExternalAgentId ===
                  agent.id
                    ? 'text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-primary)]'}"
                >
                  <span class="inline-flex items-center gap-2 min-w-0">
                    <AcpAgentIcon {agent} sizeClass="w-3.5 h-3.5" />
                    <span class="truncate" title={agent.name}>{agent.name}</span>
                  </span>
                  {#if selectedExternalAgentId === agent.id}
                    <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                  {/if}
                </button>
              {/each}
            {/if}
            <div class="my-1.5"></div>
            <button
              type="button"
              onclick={() => {
                isExternalAgentDropdownOpen = false
                onOpenAcpRegistry()
              }}
              class="w-full px-3 py-1.5 text-left text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-1.5"
            >
              <Store class="w-3 h-3 shrink-0" />
              <span>Jelajahi ACP Registry...</span>
            </button>
            <button
              type="button"
              onclick={() => {
                isExternalAgentDropdownOpen = false
                onOpenAiSettings('external-agents')
              }}
              class="w-full px-3 py-1.5 text-left text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-1.5"
            >
              <Settings class="w-3 h-3 shrink-0" />
              <span>Kelola Agen Eksternal...</span>
            </button>
          </div>
        {/if}
      </div>

      {#if showContextWindow && contextWindowInfo}
        <span
          class="text-[11px] font-sans tabular-nums whitespace-nowrap shrink-0 select-none {contextWindowInfo.pctRaw >= 90
            ? 'text-[var(--accent-red)]'
            : contextWindowInfo.pctRaw >= 75
              ? 'text-[var(--accent-yellow)]'
              : 'text-[var(--text-muted)]'}"
          title={`Penggunaan Context Window: ${contextWindowInfo.usedTokens.toLocaleString('id-ID')} / ${contextWindowInfo.maxTokens.toLocaleString('id-ID')} token`}
        >
          {contextWindowInfo.summary}
        </span>
      {/if}
    </div>

    <!-- Kanan: Pilihan Model AI & Level Thinking -->
    <div class="flex items-center gap-2 shrink-0">
      <div class="relative" data-ai-composer-dropdown>
        <button
          type="button"
          onclick={() => {
            const nextOpen = !isModelDropdownOpen
            isModelDropdownOpen = nextOpen
            isThinkingDropdownOpen = false
            isExternalAgentDropdownOpen = false
            if (nextOpen) {
              if (activeExternalAgent) {
                onFetchExternalAgentModels(activeExternalAgent.id, externalModelList.length === 0)
              } else {
                onRefreshModels()
              }
            }
          }}
          class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} hover:text-[var(--text-primary)] transition-colors focus:outline-none"
          title={getModelTriggerLabel(selectedModel)}
        >
          {#if activeExternalAgent && externalAgentModelsState?.loading}
            <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)] shrink-0" />
          {/if}
          <span class="truncate">{getModelTriggerLabel(selectedModel)}</span>
        </button>

        {#if isModelDropdownOpen}
          <div
            onwheel={(e) => e.stopPropagation()}
            class="absolute right-0 bottom-full mb-2 w-64 max-h-72 overflow-y-auto rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
          >
            {#if activeExternalAgent}
              <div class="px-3 py-1 flex items-center justify-between gap-2">
                <div class="min-w-0 flex items-center gap-1.5">
                  <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                    Model {activeExternalAgent.name}
                  </span>
                  {#if externalAgentModelsState?.tier?.name}
                    <span class="text-[9px] font-sans px-1 py-0.5 rounded bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] shrink-0">
                      {externalAgentModelsState.tier.name}
                    </span>
                  {/if}
                </div>
                <button
                  type="button"
                  disabled={externalAgentModelsState?.loading}
                  onclick={() => onFetchExternalAgentModels(activeExternalAgent.id, true)}
                  title="Muat ulang daftar model dari akun"
                  class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors shrink-0"
                >
                  <RefreshCw class="w-3 h-3 {externalAgentModelsState?.loading ? 'animate-spin text-[var(--accent-blue)]' : ''}" />
                </button>
              </div>

              {#if externalAgentModelsState?.loading && externalModelList.length === 0}
                <div class="px-3 py-3 flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
                  <Loader2 class="w-3.5 h-3.5 animate-spin text-[var(--accent-blue)] shrink-0" />
                  <span>Mengambil model dari akun...</span>
                </div>
              {:else if externalAgentModelsState?.requiresAuth}
                <div class="px-3 py-2.5 space-y-2">
                  <p class="text-[11px] font-sans text-[var(--accent-yellow)] leading-relaxed">
                    Login akun diperlukan untuk memuat model yang tersedia.
                  </p>
                  <button
                    type="button"
                    onclick={() => {
                      isModelDropdownOpen = false
                      if (
                        onAuthenticateAcp &&
                        (activeExternalAgent.id === 'antigravity-acp' || activeExternalAgent.id === 'gemini')
                      ) {
                        onAuthenticateAcp(activeExternalAgent.id, 'oauth-personal')
                      } else {
                        onOpenAiSettings('external-agents')
                      }
                    }}
                    class="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                  >
                    {onAuthenticateAcp &&
                    (activeExternalAgent.id === 'antigravity-acp' || activeExternalAgent.id === 'gemini')
                      ? 'Login Google'
                      : 'Buka Setelan Login'}
                  </button>
                </div>
              {:else if externalAgentModelsState?.error && externalModelList.length === 0}
                <div class="px-3 py-2.5 space-y-2">
                  <p class="text-[11px] font-sans text-[var(--accent-red)] leading-relaxed">
                    {externalAgentModelsState.error}
                  </p>
                  <button
                    type="button"
                    onclick={() => onFetchExternalAgentModels(activeExternalAgent.id, true)}
                    class="w-full px-2.5 py-1 rounded-lg text-[11px] font-sans font-medium bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    Coba Lagi
                  </button>
                </div>
              {:else if externalModelList.length === 0}
                <div class="px-3 py-2 text-[11px] font-sans text-[var(--text-muted)]">
                  Agen ini menggunakan model bawaannya sendiri.
                </div>
              {:else}
                {#each externalModelList as extModel (extModel.id)}
                  {@const isSel =
                    effectiveExternalModelValue.toLowerCase() === extModel.id.toLowerCase() ||
                    effectiveExternalModelValue.toLowerCase() === extModel.name.toLowerCase()}
                  <button
                    type="button"
                    onclick={() => {
                      onSelectExternalModel(activeExternalAgent.id, extModel.id)
                      isModelDropdownOpen = false
                    }}
                    class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {isSel
                      ? 'text-[var(--accent-blue)] font-medium'
                      : 'text-[var(--text-primary)]'}"
                  >
                    <span class="truncate pr-2" title={`${extModel.name} (${extModel.id})`}>
                      {extModel.name}
                    </span>
                    {#if isSel}
                      <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                    {/if}
                  </button>
                {/each}
              {/if}
            {:else}
              <div class="px-3 py-1 flex items-center justify-between gap-2">
                <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Pilih Model AI
                </span>
                <button
                  type="button"
                  onclick={() => {
                    isModelDropdownOpen = false
                    onOpenAiSettings('llm-providers')
                  }}
                  title="Atur nama model & daftar model valid di Setelan"
                  class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                >
                  <Settings class="w-3 h-3" />
                </button>
              </div>
              {#each aiModels as modelName (modelName)}
                <button
                  type="button"
                  onclick={() => {
                    selectedModel = modelName
                    isModelDropdownOpen = false
                    onAiDefaultsChanged(modelName, selectedThinking)
                  }}
                  class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedModel ===
                  modelName
                    ? 'text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-primary)]'}"
                >
                  <span class="truncate pr-2" title={modelName}>{modelName}</span>
                  {#if selectedModel === modelName}
                    <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                  {/if}
                </button>
              {/each}
            {/if}
          </div>
        {/if}
      </div>

      {#if !activeExternalAgent || effectiveThinkingOptions.length > 0}
        <div class="relative ml-1.5" data-ai-composer-dropdown>
          <button
            type="button"
            onclick={() => {
              isThinkingDropdownOpen = !isThinkingDropdownOpen
              isModelDropdownOpen = false
              isExternalAgentDropdownOpen = false
              isAgentModeDropdownOpen = false
            }}
            class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
          >
            <span>{activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}</span>
          </button>

          {#if isThinkingDropdownOpen}
            <div
              onwheel={(e) => e.stopPropagation()}
              class="absolute right-0 bottom-full mb-2 w-36 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
            >
              <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Thinking Level
              </div>
              {#each effectiveThinkingOptions as lvl (lvl)}
                {@const curThink = activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}
                <button
                  type="button"
                  onclick={() => {
                    if (activeExternalAgent) {
                      onSelectExternalThinking(activeExternalAgent.id, lvl)
                    } else {
                      selectedThinking = lvl
                      onAiDefaultsChanged(selectedModel, lvl)
                    }
                    isThinkingDropdownOpen = false
                  }}
                  class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {curThink ===
                  lvl
                    ? 'text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-primary)]'}"
                >
                  <span>{lvl}</span>
                  {#if curThink === lvl}
                    <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                  {/if}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <div class="relative ml-1.5" data-ai-composer-dropdown>
        <button
          type="button"
          onclick={() => {
            isAgentModeDropdownOpen = !isAgentModeDropdownOpen
            isModelDropdownOpen = false
            isThinkingDropdownOpen = false
            isExternalAgentDropdownOpen = false
          }}
          title={`Mode Agent: ${activeAgentModeMeta.label} — ${activeAgentModeMeta.desc}`}
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        >
          <span>{activeAgentModeMeta.label}</span>
        </button>

        {#if isAgentModeDropdownOpen}
          <div
            onwheel={(e) => e.stopPropagation()}
            class="absolute right-0 bottom-full mb-2 w-56 rounded-xl bg-[color-mix(in_srgb,var(--bg-surface)_94%,transparent)] backdrop-blur-md py-1.5 shadow-2xl z-50 cursor-default"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Mode Agent
            </div>
            {#each AGENT_MODE_OPTIONS as modeOpt (modeOpt.id)}
              {@const isSel = selectedAgentMode === modeOpt.id}
              <button
                type="button"
                onclick={() => {
                  selectedAgentMode = modeOpt.id
                  isAgentModeDropdownOpen = false
                }}
                class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-start justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {isSel
                  ? 'text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--text-primary)]'}"
              >
                <div class="min-w-0">
                  <div class="leading-tight">{modeOpt.label}</div>
                  <div class="text-[10px] font-normal text-[var(--text-muted)] leading-snug mt-0.5">
                    {modeOpt.desc}
                  </div>
                </div>
                {#if isSel}
                  <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0 mt-0.5" />
                {/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .composer-ce {
    cursor: text;
  }
  .composer-ce :global([data-inline-token]) {
    cursor: default;
  }
</style>

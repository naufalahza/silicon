<script>
  import { onMount, tick } from 'svelte'
  import MarkdownIt from 'markdown-it'
  import {
    renderEnhancedKatexHtml,
    extractMarkdownMath,
    applyMathPlaceholders
  } from '../markdown/mathUtils.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { buildHighlightedCodeBlockHtml } from '$lib/code/codeHighlight.js'
  import {
    Sparkles,
    Brain,
    ChevronRight,
    Check,
    ArrowUpRight,
    Loader2,
    CheckCircle2,
    XCircle,
    HelpCircle,
    AlertCircle,
    Layers,
    CornerDownLeft,
    Settings,
    RotateCcw,
    FolderOpen,
    X,
    Plug,
    ShieldAlert,
    Square,
    LogIn,
    ExternalLink,
    Plus,
    Maximize2,
    Minimize2,
    Store,
    RefreshCw,
    ClipboardCheck,
    FileText,
    MapPin,
    AtSign,
    SendHorizontal
  } from 'lucide-svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'

  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true
  })

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx]
    const info = token.info ? token.info.trim().split(/\s+/)[0] : 'plaintext'
    const code = token.content.replace(/\n$/, '')
    return buildHighlightedCodeBlockHtml(info || 'plaintext', code, false) + '\n'
  }

  md.renderer.rules.code_block = (tokens, idx) => {
    const code = tokens[idx].content.replace(/\n$/, '')
    return buildHighlightedCodeBlockHtml('plaintext', code, false) + '\n'
  }

  // Pastikan tautan eksternal terbuka dengan target _blank agar ditangani shell.openExternal
  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const targetIdx = tokens[idx].attrIndex('target')
    if (targetIdx < 0) tokens[idx].attrPush(['target', '_blank'])
    else tokens[idx].attrs[targetIdx][1] = '_blank'

    const relIdx = tokens[idx].attrIndex('rel')
    if (relIdx < 0) tokens[idx].attrPush(['rel', 'noopener noreferrer'])
    else tokens[idx].attrs[relIdx][1] = 'noopener noreferrer'

    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  function escapeHtmlAttr(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  function renderMathSafe(latex, displayMode = false) {
    const clean = String(latex || '').trim()
    if (!clean) return null
    const compact = !displayMode && getCompactInlineMathHover()
    const res = renderEnhancedKatexHtml(clean, {
      displayMode,
      compactInlineFractions: compact
    })
    if (!res.html) return null
    return res
  }

  function buildChatMathTag(res, asBlock = false) {
    if (!res) return ''
    const escaped = escapeHtmlAttr(res.originalLatex)
    if (asBlock) {
      return `<div class="ai-math-block" data-math-latex="${escaped}">${res.html}</div>`
    }
    const compactCls = res.wasCompacted ? ' is-compacted-math' : ''
    return `<span class="ai-math-inline${compactCls}" data-math-latex="${escaped}">${res.html}</span>`
  }

  function renderMarkdownWithKatex(rawText, { inline = false } = {}) {
    if (!rawText) return ''
    const { text, placeholders } = extractMarkdownMath(rawText, {
      inline,
      tokenPrefix: 'CHAT_MATH',
      renderBlock: (latex) => {
        const rendered = renderMathSafe(latex, !inline)
        return rendered ? buildChatMathTag(rendered, !inline) : ''
      },
      renderInline: (latex) => {
        const rendered = renderMathSafe(latex, false)
        return rendered ? buildChatMathTag(rendered, false) : ''
      }
    })
    const rendered = inline ? md.renderInline(text) : md.render(text)
    return applyMathPlaceholders(rendered, placeholders, 'CHAT_MATH')
  }

  function renderMarkdown(text) {
    return renderMarkdownWithKatex(text, { inline: false })
  }

  function renderInlineMarkdown(text) {
    return renderMarkdownWithKatex(text, { inline: true })
  }

  let {
    workspacePath = '',
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
    isSidebarMode = false,
    isExpanded = false,
    selectedModel = $bindable('Gemini 3.8 Flash'),
    selectedThinking = $bindable('Medium'),
    selectedExternalAgentId = $bindable(null),
    aiModels = [],
    acpAgents = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onRefreshModels = () => {},
    onToggleExpand = () => {},
    onClose = () => {},
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {},
    onWorkspaceDataUpdated = () => {},
    onOpenRoadmap = () => {},
    onOpenPracticeFile = () => {},
    onPracticeCreated = () => {},
    initialThreadId = null,
    onAiDefaultsChanged = () => {},
    onThreadsUpdated = () => {},
    onActiveThreadChanged = () => {}
  } = $props()

  let chatScrollContainer = $state(null)
  let followUpInput = $state('')
  let followUpInputEl = $state(null)
  let customAnswerInput = $state('')
  let activeSlashIndex = $state(0)
  let activeMentionIndex = $state(0)
  let inputCursorPos = $state(0)
  let draftMentionPool = $state([])
  let mentionDismissedAt = $state(-1)
  let workspaceSkills = $state([])
  let hasLoadedWorkspaceSkills = $state(false)

  const CORE_FALLBACK_SKILLS = [
    {
      id: 'create-field',
      name: 'create-field',
      enabled: true,
      description: 'Buat bidang belajar baru lengkap dengan probing acak & roadmap kurikulum'
    },
    {
      id: 'create-soal',
      name: 'create-soal',
      enabled: true,
      description: 'Buat latihan soal (kesulitan 1–5) atau coding dengan klarifikasi interaktif'
    }
  ]

  function formatSkillUsage(skillId) {
    if (skillId === 'create-field') return '/create-field <nama bidang>'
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

  async function refreshWorkspaceSkills(targetWorkspacePath = workspacePath) {
    if (!targetWorkspacePath) {
      workspaceSkills = []
      hasLoadedWorkspaceSkills = false
      return
    }
    try {
      const details = await window.api?.settings?.loadAiDetails?.(targetWorkspacePath)
      if (Array.isArray(details?.skills)) {
        workspaceSkills = details.skills
        hasLoadedWorkspaceSkills = true
      }
    } catch {
      // Biarkan fallback bawaan jika di luar Electron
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

  function parseClientSlashCommand(text = '') {
    const clean = String(text || '').trim()
    if (!clean.startsWith('/')) return { command: null, argsText: clean }
    const match = clean.match(/^\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i)
    if (!match) return { command: null, argsText: clean }
    return {
      command: match[1].toLowerCase(),
      argsText: String(match[2] || '').trim()
    }
  }

  let allMentionCandidates = $derived.by(() => {
    const items = []
    const seenKeys = new Set()
    const seenFilePaths = new Set()

    const addItem = (entry) => {
      if (!entry?.key || seenKeys.has(entry.key)) return
      seenKeys.add(entry.key)
      items.push(entry)
    }

    for (const f of Array.isArray(fields) ? fields : []) {
      const name = String(f?.name || '').trim()
      if (!name) continue
      addItem({
        key: `field:${name.toLowerCase()}`,
        type: 'field',
        typeLabel: 'Bidang',
        label: name,
        fieldName: name,
        subtitle: `Bidang Belajar${f?.nodeCount ? ` · ${f.nodeCount} catatan` : ''}`,
        searchText: name.toLowerCase()
      })
    }

    for (const n of Array.isArray(allNotes) ? allNotes : []) {
      const rel = String(n?.relativePath || '').replace(/\\/g, '/').trim()
      const title = String(n?.title || n?.fileName || '').trim()
      if (!title || !rel || rel.toLowerCase().startsWith('.app')) continue
      seenFilePaths.add(rel.toLowerCase())
      addItem({
        key: `note:${rel.toLowerCase()}`,
        type: 'note',
        typeLabel: 'Catatan',
        label: title,
        path: rel,
        fieldName: String(n?.field || '').trim(),
        subtitle: rel,
        searchText: `${title} ${rel} ${n?.field || ''}`.toLowerCase()
      })
    }

    const walkTree = (nodes) => {
      if (!Array.isArray(nodes)) return
      for (const node of nodes) {
        if (!node) continue
        const rel = String(node.relativePath || node.name || '').replace(/\\/g, '/').trim()
        const relLower = rel.toLowerCase()
        if (relLower === '.app' || relLower.startsWith('.app/')) continue
        if (node.type === 'file') {
          if (!seenFilePaths.has(relLower) && rel) {
            seenFilePaths.add(relLower)
            addItem({
              key: `file:${relLower}`,
              type: 'file',
              typeLabel: 'File',
              label: String(node.name || rel).trim(),
              path: rel,
              subtitle: rel,
              searchText: `${node.name || ''} ${rel}`.toLowerCase()
            })
          }
        } else if (Array.isArray(node.children)) {
          walkTree(node.children)
        }
      }
    }
    walkTree(fileTree)

    for (const [rmFieldName, rm] of Object.entries(roadmaps || {})) {
      const nodes = Array.isArray(rm?.nodes) ? rm.nodes : []
      for (const rNode of nodes) {
        const nodeTitle = String(rNode?.title || '').trim()
        if (!nodeTitle) continue
        addItem({
          key: `roadmap-node:${rmFieldName.toLowerCase()}:${nodeTitle.toLowerCase()}`,
          type: 'roadmap-node',
          typeLabel: 'Node',
          label: nodeTitle,
          fieldName: rmFieldName,
          nodeTitle,
          subtitle: `Roadmap · ${rmFieldName}${rNode?.group ? ` / ${rNode.group}` : ''}`,
          searchText: `${nodeTitle} ${rmFieldName} ${rNode?.group || ''}`.toLowerCase()
        })
      }
    }

    return items
  })

  function buildMentionPool(extraCandidates = []) {
    const pool = []
    const seenKeys = new Set()
    const seenLabels = new Set()
    for (const cand of [
      ...(Array.isArray(extraCandidates) ? extraCandidates : []),
      ...draftMentionPool,
      ...allMentionCandidates
    ]) {
      const label = String(cand?.label || '').trim()
      if (!label) continue
      const key = String(
        cand?.key || `${cand?.type || 'file'}:${cand?.path || cand?.fieldName || label}`
      ).toLowerCase()
      const labelLower = label.toLowerCase()
      if (!seenKeys.has(key) || !seenLabels.has(labelLower)) {
        seenKeys.add(key)
        seenLabels.add(labelLower)
        pool.push({ ...cand, label, key })
      }
    }
    pool.sort((a, b) => b.label.length - a.label.length)
    return pool
  }

  function findInlineMentionMatches(text, extraCandidates = []) {
    const raw = String(text || '')
    if (!raw.includes('@')) return []
    const pool = buildMentionPool(extraCandidates)
    const matches = []
    let i = 0
    while (i < raw.length) {
      if (raw[i] === '@' && (i === 0 || /\s|[(\[{'"`]/.test(raw[i - 1]))) {
        const rest = raw.slice(i + 1)
        let matched = null
        for (const cand of pool) {
          if (rest.slice(0, cand.label.length).toLowerCase() === cand.label.toLowerCase()) {
            const nextCh = rest[cand.label.length]
            if (nextCh === undefined || /[\s,.;:!?()\]}"'`]/.test(nextCh)) {
              matched = cand
              break
            }
          }
        }
        if (matched) {
          matches.push({ start: i, end: i + 1 + matched.label.length, mention: matched })
          i += 1 + matched.label.length
          continue
        }
      }
      i += 1
    }
    return matches
  }

  function extractInlineMentions(text) {
    const matches = findInlineMentionMatches(text)
    const seen = new Set()
    const out = []
    for (const m of matches) {
      const cand = m.mention
      const dedupeKey = `${cand.type}:${(cand.path || cand.fieldName || cand.label || '').toLowerCase()}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      out.push(cand)
    }
    return out
  }

  function tokenizeMessageWithMentions(text, explicitMentions = []) {
    const raw = String(text || '')
    const matches = findInlineMentionMatches(raw, explicitMentions)
    const matchedKeys = new Set(
      matches.map((m) =>
        `${m.mention.type}:${(m.mention.path || m.mention.fieldName || m.mention.label || '').toLowerCase()}`
      )
    )
    const missingExplicit = (Array.isArray(explicitMentions) ? explicitMentions : []).filter((m) => {
      if (!m?.label) return false
      const k = `${m.type || 'file'}:${(m.path || m.fieldName || m.label || '').toLowerCase()}`
      return !matchedKeys.has(k)
    })

    const segments = []
    for (let idx = 0; idx < missingExplicit.length; idx++) {
      segments.push({ kind: 'mention', value: `@${missingExplicit[idx].label}`, mention: missingExplicit[idx] })
      segments.push({ kind: 'text', value: ' ' })
    }

    let cursor = 0
    for (const match of matches) {
      if (match.start > cursor) {
        segments.push({ kind: 'text', value: raw.slice(cursor, match.start) })
      }
      segments.push({ kind: 'mention', value: raw.slice(match.start, match.end), mention: match.mention })
      cursor = match.end
    }
    if (cursor < raw.length) {
      segments.push({ kind: 'text', value: raw.slice(cursor) })
    }
    return segments
  }

  let mentionQueryState = $derived.by(() => {
    const text = String(followUpInput || '')
    const pos = Math.min(text.length, Math.max(0, Number(inputCursorPos) || text.length))
    const before = text.slice(0, pos)
    const match = before.match(/(?:^|\s)@([^\r\n@]{0,64})$/)
    if (!match) return null
    const atIndex = before.lastIndexOf('@')
    if (atIndex < 0 || atIndex === mentionDismissedAt) return null
    const afterAt = before.slice(atIndex + 1)
    const sortedDraftPool = [...draftMentionPool].sort((a, b) => b.label.length - a.label.length)
    for (const picked of sortedDraftPool) {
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
    const q = mentionQueryState.query
    const usedKeys = new Set(extractInlineMentions(followUpInput).map((m) => m.key))
    const pool = allMentionCandidates.filter((item) => !usedKeys.has(item.key))
    if (!q) return pool.slice(0, 16)
    return pool
      .filter((item) => item.searchText.includes(q))
      .sort((a, b) => {
        const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1
        const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1
        if (aStarts !== bStarts) return aStarts - bStarts
        return a.label.localeCompare(b.label, 'id')
      })
      .slice(0, 18)
  })

  let slashSuggestions = $derived.by(() => {
    if (mentionQueryState) return []
    const raw = String(followUpInput || '')
    if (!raw.startsWith('/') || /\s/.test(raw)) return []
    const q = raw.toLowerCase()
    const needle = q.slice(1)
    return allSlashCommands
      .filter((c) => c.cmd.toLowerCase().startsWith(q) || (needle && c.name.toLowerCase().includes(needle)))
      .sort((a, b) => {
        const aPrefix = a.cmd.toLowerCase().startsWith(q) ? 0 : 1
        const bPrefix = b.cmd.toLowerCase().startsWith(q) ? 0 : 1
        if (aPrefix !== bPrefix) return aPrefix - bPrefix
        return a.cmd.localeCompare(b.cmd)
      })
  })

  function resizeFollowUpTextarea() {
    if (!followUpInputEl) return
    followUpInputEl.style.height = 'auto'
    const nextHeight = Math.min(160, Math.max(32, followUpInputEl.scrollHeight || 32))
    followUpInputEl.style.height = `${nextHeight}px`
  }

  $effect(() => {
    followUpInput
    tick().then(resizeFollowUpTextarea)
  })

  function syncInputCursorPos() {
    if (typeof followUpInputEl?.selectionStart === 'number') {
      inputCursorPos = followUpInputEl.selectionStart
    } else {
      inputCursorPos = String(followUpInput || '').length
    }
    if (mentionDismissedAt >= 0 && !String(followUpInput || '').slice(0, inputCursorPos).includes('@')) {
      mentionDismissedAt = -1
    }
  }

  function handleFollowUpInput() {
    syncInputCursorPos()
    resizeFollowUpTextarea()
  }

  function applySlashCommand(cmd) {
    followUpInput = `${cmd} `
    activeSlashIndex = 0
    inputCursorPos = followUpInput.length
    tick().then(() => {
      followUpInputEl?.focus?.()
      followUpInputEl?.setSelectionRange?.(followUpInput.length, followUpInput.length)
      resizeFollowUpTextarea()
    })
  }

  function applyMentionSuggestion(item) {
    if (!item || !mentionQueryState) return
    if (!draftMentionPool.some((m) => m.key === item.key)) {
      draftMentionPool = [...draftMentionPool, item]
    }
    const text = String(followUpInput || '')
    const beforeAt = text.slice(0, mentionQueryState.start)
    const afterCursor = text.slice(mentionQueryState.end)
    const token = `@${item.label}`
    const trailing = /^\s/.test(afterCursor) ? '' : ' '
    const nextText = `${beforeAt}${token}${trailing}${afterCursor}`
    const nextCursor = beforeAt.length + token.length + 1
    followUpInput = nextText
    inputCursorPos = nextCursor
    activeMentionIndex = 0
    mentionDismissedAt = -1
    tick().then(() => {
      followUpInputEl?.focus?.()
      followUpInputEl?.setSelectionRange?.(nextCursor, nextCursor)
      resizeFollowUpTextarea()
    })
  }

  function handleFollowUpKeydown(e) {
    if (mentionSuggestions.length > 0 && mentionQueryState) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        activeMentionIndex = (activeMentionIndex + 1) % mentionSuggestions.length
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        activeMentionIndex = (activeMentionIndex - 1 + mentionSuggestions.length) % mentionSuggestions.length
        return
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault()
        const picked = mentionSuggestions[activeMentionIndex] || mentionSuggestions[0]
        if (picked) applyMentionSuggestion(picked)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        mentionDismissedAt = mentionQueryState.start
        return
      }
    }

    if (slashSuggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        activeSlashIndex = (activeSlashIndex + 1) % slashSuggestions.length
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        activeSlashIndex = (activeSlashIndex - 1 + slashSuggestions.length) % slashSuggestions.length
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        const picked = slashSuggestions[activeSlashIndex] || slashSuggestions[0]
        if (picked) applySlashCommand(picked.cmd)
        return
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        const trimmed = followUpInput.trim().toLowerCase()
        const exactMatch = slashSuggestions.find((c) => c.cmd === trimmed)
        if (!exactMatch) {
          e.preventDefault()
          const picked = slashSuggestions[activeSlashIndex] || slashSuggestions[0]
          if (picked) applySlashCommand(picked.cmd)
          return
        }
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleFollowUpSubmit()
    }
  }
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)
  let isExternalAgentDropdownOpen = $state(false)

  // State thread persisten yang tersinkronisasi dengan proses utama Electron
  let activeThread = $state(null)
  let isLoadingThread = $state(false)
  let isThinking = $state(false)
  let isConfirmingPlan = $state(false)
  let inFlightSteps = $state([])
  let streamingThinking = $state('')
  let streamingText = $state('')
  let expandedThinkingMap = $state({})

  function toggleThinkingMessage(msgId) {
    if (!msgId) return
    expandedThinkingMap = {
      ...expandedThinkingMap,
      [msgId]: !expandedThinkingMap[msgId]
    }
  }

  function getVisibleThoughtSteps(rawSteps, { includeStatus = false } = {}) {
    if (!Array.isArray(rawSteps)) return []
    return rawSteps.filter((step) => {
      if (!step) return false
      if (!includeStatus) {
        if ((step.type === 'status' || step.type === 'thinking-status') && step.status !== 'error') {
          return false
        }
        if (step.status !== 'error' && /^Terhubung ke agen eksternal\b/i.test(String(step.label || ''))) {
          return false
        }
      }
      return true
    })
  }

  function getToolStepCount(steps) {
    return getVisibleThoughtSteps(steps, { includeStatus: false }).filter(
      (s) => s.type !== 'status' && s.type !== 'thinking-status'
    ).length
  }
  let pendingPermission = $state(null)
  let isRespondingPermission = $state(false)
  let isCancelingTurn = $state(false)
  let isAuthenticatingAcp = $state(false)
  let acpAuthProgress = $state(null)

  function canUseOAuthPersonal(err) {
    if (!err || err.code !== 'ACP_AUTH_REQUIRED') return false
    const agentId = err.agentId || activeAcpAgentId
    if (!agentId) return false
    if (agentId === 'antigravity-acp' || agentId === 'gemini') return true
    return Array.isArray(err.authMethods) && err.authMethods.some((m) => m?.id === 'oauth-personal')
  }
  let optimisticUserMsg = $state(null)
  let optimisticProbingResult = $state(null)
  let optimisticPermissionResults = $state([])
  let activeError = $state(null)

  function buildOptimisticQuestionResult(q, answerText, answerKey) {
    if (!q) return null
    const isProbing = q.kind === 'probing'
    const options = Array.isArray(q.options) ? q.options : []
    const correctKey = isProbing && q.correctKey ? String(q.correctKey).trim().toUpperCase() : null
    const rawKey = String(answerKey || 'custom').trim()
    const isIDontKnow = rawKey.toLowerCase() === 'idontknow'
    let selectedKey = isIDontKnow
      ? 'idontknow'
      : rawKey.toLowerCase() === 'custom'
        ? 'custom'
        : rawKey.toUpperCase()
    if (selectedKey !== 'custom' && selectedKey !== 'idontknow' && !options.some((o) => o.key === selectedKey)) {
      selectedKey = 'custom'
    }
    let outcome = 'answered'

    if (isIDontKnow) {
      outcome = 'idontknow'
    } else if (isProbing && selectedKey !== 'custom' && options.some((o) => o.key === selectedKey)) {
      outcome = correctKey ? (selectedKey === correctKey ? 'correct' : 'incorrect') : 'answered'
    } else if (isProbing && correctKey) {
      const cleanUpper = String(answerText || '').trim().toUpperCase()
      const correctOpt = options.find((o) => o.key === correctKey)
      const matches =
        cleanUpper === correctKey ||
        cleanUpper.startsWith(`${correctKey}.`) ||
        cleanUpper.startsWith(`${correctKey})`) ||
        (correctOpt && cleanUpper === correctOpt.title.trim().toUpperCase())
      outcome = matches ? 'correct' : 'incorrect'
    }

    return {
      kind: q.kind || 'preference',
      badge:
        q.badge ||
        (isProbing
          ? 'Pertanyaan Probing'
          : q.kind === 'clarification'
            ? 'Spesifikasi Latihan'
            : 'Klarifikasi Preferensi'),
      prompt: q.prompt || '',
      options,
      allowCustom: Boolean(q.allowCustom),
      showIDontKnow: Boolean(q.showIDontKnow),
      selectedKey,
      selectedText: answerText,
      correctKey,
      outcome,
      explanation: isProbing ? q.explanation || '' : ''
    }
  }
  let isLinkedFromCreation = $state(false)

  let activeExternalAgent = $derived(
    acpAgents.find((a) => a.id === selectedExternalAgentId) || null
  )

  let activeAcpAgentId = $derived(selectedExternalAgentId || null)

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
  let effectiveModelForRequest = $derived(
    activeExternalAgent ? effectiveExternalModelValue || selectedModel : selectedModel
  )
  let effectiveThinkingForRequest = $derived(
    activeExternalAgent ? effectiveExternalThinkingValue || selectedThinking : selectedThinking
  )

  function getModelTriggerLabel(val) {
    if (activeExternalAgent) return effectiveExternalModelLabel
    return val
  }

  function resolveClientModelContextLimit(modelName = '') {
    const lower = String(modelName || '').trim().toLowerCase()
    if (!lower) return 128000
    if (lower.includes('gemini')) return 1000000
    if (lower.includes('claude')) return 200000
    if (lower.includes('gpt-4.1')) return 1000000
    if (/(?:^|[-_\s])(?:o1|o3|o4|gpt-5)(?:$|[-_\s])/i.test(lower)) return 200000
    if (
      lower.includes('gpt-4o') ||
      lower.includes('gpt-4') ||
      lower.includes('deepseek') ||
      lower.includes('qwen')
    ) {
      return 128000
    }
    if (
      lower.includes('llama') ||
      lower.includes('mistral') ||
      lower.includes('gemma') ||
      lower.includes('ollama') ||
      lower.includes('phi')
    ) {
      return 32768
    }
    return 128000
  }

  function formatTokenCompact(tokens = 0) {
    const n = Math.max(0, Math.round(Number(tokens) || 0))
    if (n === 0) return '0K'
    if (n >= 1000000) {
      const m = n / 1000000
      return Number.isInteger(m) ? `${m}M` : `${m.toFixed(1).replace(/\.0$/, '')}M`
    }
    if (n >= 1000) {
      return `${Math.round(n / 1000)}K`
    }
    return `${n}`
  }

  let contextWindowInfo = $derived.by(() => {
    const activeModelName = String(effectiveModelForRequest || selectedModel || '').trim()
    const fallbackMax = resolveClientModelContextLimit(activeModelName)
    const saved = activeThread?.contextUsage
    const maxTokens =
      Number(saved?.maxTokens) > 0 && (!saved?.model || saved.model === activeModelName)
        ? Number(saved.maxTokens)
        : fallbackMax

    let usedTokens = Number(saved?.usedTokens) || 0
    if (usedTokens === 0 && Array.isArray(activeThread?.uiMessages) && activeThread.uiMessages.length > 0) {
      let chars = 0
      for (const m of activeThread.uiMessages) {
        if (m?.text) chars += String(m.text).length
        if (m?.thinking) chars += String(m.thinking).length
        if (m?.probingResult?.prompt) chars += String(m.probingResult.prompt).length
        if (m?.questionResult?.prompt) chars += String(m.questionResult.prompt).length
      }
      if (chars > 0) usedTokens = Math.ceil(chars / 3.6)
    }

    const pctRaw = maxTokens > 0 ? Math.min(100, (usedTokens / maxTokens) * 100) : 0
    const pctText = pctRaw > 0 && pctRaw < 1 ? pctRaw.toFixed(1) : String(Math.round(pctRaw))
    return {
      usedTokens,
      maxTokens,
      pctRaw,
      pctText,
      summary: `${pctText}% • ${formatTokenCompact(usedTokens)} / ${formatTokenCompact(maxTokens)}`
    }
  })

  async function selectExternalAgent(agentId) {
    const nextId = agentId || null
    selectedExternalAgentId = nextId
    isExternalAgentDropdownOpen = false
    try {
      await window.api?.acp?.setActiveAgent?.(nextId)
    } catch {
      // Abaikan bila di luar Electron
    }
    if (nextId) {
      onFetchExternalAgentModels(nextId, false)
    }
  }

  let messages = $derived(Array.isArray(activeThread?.uiMessages) ? activeThread.uiMessages : [])
  let pendingQuestion = $derived(!isThinking ? activeThread?.pendingQuestion || null : null)
  let linkedTopicName = $derived(activeThread?.topicName || null)
  let displayTitle = $derived(
    linkedTopicName || activeThread?.proposedPlan?.fieldName || activeThread?.title || ''
  )
  let headerTitle = $derived(displayTitle || 'Chat AI')
  let isBusy = $derived(isLoadingThread || isThinking || isConfirmingPlan || isAuthenticatingAcp)

  function getMasteryBadgeClass(mastery) {
    const m = String(mastery || '').toUpperCase()
    if (m === 'MAHIR') return 'text-[var(--accent-green)] border-[color-mix(in_srgb,var(--accent-green)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-green)_10%,transparent)]'
    if (m === 'MENENGAH') return 'text-[var(--accent-yellow)] border-[color-mix(in_srgb,var(--accent-yellow)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-yellow)_10%,transparent)]'
    if (m === 'PEMULA') return 'text-[var(--accent-blue)] border-[color-mix(in_srgb,var(--accent-blue)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)]'
    return 'text-[var(--text-secondary)] border-[var(--border-color)] bg-[var(--bg-surface)]'
  }

  async function scrollToBottom(smooth = true) {
    await tick()
    if (chatScrollContainer) {
      chatScrollContainer.scrollTo({
        top: chatScrollContainer.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      })
    }
  }

  function applyAiResponse(res, fallbackErrorText) {
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false

    if (res?.thread) {
      activeThread = res.thread
      onThreadsUpdated()
    }

    if (res?.ok === false) {
      activeError = res.error || {
        code: 'AI_ERROR',
        provider: selectedModel,
        message: fallbackErrorText || 'Gagal memproses permintaan AI.',
        needsSettings: false
      }
    } else {
      activeError = null
    }

    if (res?.practiceUpdated && res?.createdPractice) {
      onPracticeCreated(res.createdPractice)
    }

    if (res?.workspaceUpdated && res?.workspaceData) {
      const createdPracticeTitle = res?.createdPractice?.title || ''
      onWorkspaceDataUpdated({
        workspaceData: res.workspaceData,
        linkedTopic: res.linkedTopic || res.thread?.topicName || null,
        notifyTitle: createdPracticeTitle
          ? `Latihan "${createdPracticeTitle}" dibuat`
          : res.linkedTopic
            ? `Bidang "${res.linkedTopic}" diperbarui`
            : 'Workspace diperbarui oleh AI',
        notifySubtitle: createdPracticeTitle
          ? 'Paket latihan siap dikerjakan di halaman Latihan.'
          : res.linkedTopic
            ? 'Graf pengetahuan dan roadmap telah disinkronkan.'
            : 'Perubahan catatan telah disimpan ke workspace.'
      })
    }

    scrollToBottom()
  }

  $effect(() => {
    onActiveThreadChanged(activeThread?.id || null)
  })

  export function startFreshIdleThread() {
    if (isBusy) return
    activeThread = null
    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    followUpInput = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    inputCursorPos = 0
    isLinkedFromCreation = false
  }

  export function handleFieldDeleted(fieldName) {
    const clean = String(fieldName || '').trim().toLowerCase()
    if (!clean || !activeThread?.topicName) return
    if (activeThread.topicName.trim().toLowerCase() === clean) {
      if (!isBusy) {
        startFreshIdleThread()
      } else {
        activeThread = { ...activeThread, topicName: null }
      }
    }
  }

  async function createAndDispatchThread(promptText, mode = 'general', mentions = []) {
    const cleanPrompt = String(promptText || '').trim()
    if (!cleanPrompt || !workspacePath) return

    const parsedSlash = parseClientSlashCommand(cleanPrompt)
    const matchedSkill = parsedSlash.command
      ? allSlashCommands.find((s) => s.id === parsedSlash.command) || null
      : null

    const inferredMode =
      parsedSlash.command === 'create-soal'
        ? 'create-soal'
        : parsedSlash.command === 'create-field'
          ? 'create-field'
          : mode
    const activeSkill =
      matchedSkill?.id ||
      (inferredMode === 'create-soal' ? 'create-soal' : inferredMode === 'create-field' ? 'create-field' : null)

    const cleanedTitleSource = parsedSlash.command ? parsedSlash.argsText : cleanPrompt
    let initialTitle = ''
    if (inferredMode === 'create-soal') {
      initialTitle = cleanedTitleSource ? `Latihan: ${cleanedTitleSource.slice(0, 52)}` : 'Buat Latihan Soal'
    } else if (matchedSkill && matchedSkill.id !== 'create-field') {
      initialTitle = cleanedTitleSource
        ? `${matchedSkill.name}: ${cleanedTitleSource.slice(0, 48)}`
        : matchedSkill.name
    } else {
      initialTitle = (cleanedTitleSource || cleanPrompt).slice(0, 64)
    }

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    followUpInput = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    inputCursorPos = 0
    isLinkedFromCreation = false
    isLoadingThread = true

    try {
      const created = await window.api?.ai?.createThread({
        workspacePath,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        externalAgentId: selectedExternalAgentId || null,
        initialTitle,
        mode: inferredMode,
        activeSkill
      })
      activeThread = created
      onThreadsUpdated()
    } catch (err) {
      activeError = {
        code: 'THREAD_CREATE_ERROR',
        provider: '',
        message: err?.message || 'Gagal menginisialisasi sesi percakapan baru.',
        needsSettings: false
      }
      isLoadingThread = false
      return
    } finally {
      isLoadingThread = false
    }

    await dispatchUserMessage(cleanPrompt, mentions)
  }

  export async function startNewChatThread(promptText) {
    await createAndDispatchThread(promptText, 'general')
  }

  export async function startNewFieldThread(promptText) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    const formatted = clean.startsWith('/') ? clean : `/create-field ${clean}`
    await createAndDispatchThread(formatted, 'create-field')
  }

  export async function startNewPracticeThread(promptText) {
    const clean = String(promptText || '').trim()
    if (!clean) return
    const formatted = clean.startsWith('/') ? clean : `/create-soal ${clean}`
    await createAndDispatchThread(formatted, 'create-soal')
  }

  export async function openLinkedTopicThread(topicName, fieldNodes = []) {
    const cleanName = String(topicName || '').trim()
    if (!cleanName || !workspacePath) return

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    followUpInput = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    isLoadingThread = true

    try {
      const res = await window.api?.ai?.getTopicThread({
        workspacePath,
        topicName: cleanName,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        externalAgentId: selectedExternalAgentId || null,
        fieldNodes
      })
      if (res?.thread) {
        activeThread = res.thread
        isLinkedFromCreation = Boolean(res.isLinkedFromCreation)
        onThreadsUpdated()
      }
    } catch (err) {
      activeError = {
        code: 'THREAD_LOAD_ERROR',
        provider: '',
        message: err?.message || `Gagal memuat riwayat percakapan untuk bidang "${cleanName}".`,
        needsSettings: false
      }
    } finally {
      isLoadingThread = false
      await scrollToBottom(false)
    }
  }

  export async function openThreadById(threadId) {
    const cleanId = String(threadId || '').trim()
    if (!cleanId || !workspacePath) return

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    optimisticUserMsg = null
    optimisticProbingResult = null
    optimisticPermissionResults = []
    customAnswerInput = ''
    followUpInput = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    isLoadingThread = true

    try {
      const loaded = await window.api?.ai?.getThread({
        workspacePath,
        threadId: cleanId
      })
      if (loaded?.id) {
        activeThread = loaded
        isLinkedFromCreation = Boolean(loaded.topicName)
      }
    } catch (err) {
      activeError = {
        code: 'THREAD_LOAD_ERROR',
        provider: '',
        message: err?.message || 'Gagal memuat riwayat percakapan thread.',
        needsSettings: false
      }
    } finally {
      isLoadingThread = false
      await scrollToBottom(false)
    }
  }

  async function dispatchUserMessage(cleanText, mentions = []) {
    if (!cleanText || !workspacePath || isBusy) return
    const cleanMentions = Array.isArray(mentions)
      ? mentions.map((m) => ({
          type: m.type,
          label: m.label,
          ...(m.path ? { path: m.path } : {}),
          ...(m.fieldName ? { fieldName: m.fieldName } : {}),
          ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {})
        }))
      : []

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    pendingPermission = null
    isCancelingTurn = false
    isThinking = true

    const lastExisting = messages[messages.length - 1]
    const alreadyDisplayed = lastExisting && lastExisting.role === 'user' && lastExisting.text === cleanText
    if (!alreadyDisplayed) {
      optimisticUserMsg = {
        id: `optimistic-${Date.now()}`,
        role: 'user',
        text: cleanText,
        ...(cleanMentions.length > 0 ? { mentions: cleanMentions } : {})
      }
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.sendMessage({
        workspacePath,
        threadId: activeThread?.id || null,
        topicName: activeThread?.topicName || null,
        messageText: cleanText,
        mentions: cleanMentions,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        externalAgentId: selectedExternalAgentId || null
      })
      applyAiResponse(res, 'Tidak dapat memproses pesan ke layanan AI.')
    } catch (err) {
      optimisticUserMsg = null
      inFlightSteps = []
      streamingThinking = ''
      streamingText = ''
      pendingPermission = null
      isCancelingTurn = false
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat menghubungi layanan AI.',
        needsSettings: true,
        retryPayload: { type: 'message', text: cleanText, mentions: cleanMentions }
      }
    } finally {
      isThinking = false
      await scrollToBottom()
    }
  }

  async function submitQuestionResponse(answerText, answerKey, toolCallIdOverride = null) {
    const currentQ = activeThread?.pendingQuestion
    const targetToolCallId = toolCallIdOverride || currentQ?.toolCallId
    if (!activeThread?.id || !answerText || isBusy) return

    activeError = null
    inFlightSteps = []
    streamingThinking = ''
    streamingText = ''
    isThinking = true
    if (currentQ) {
      optimisticUserMsg = null
      optimisticProbingResult = buildOptimisticQuestionResult(currentQ, answerText, answerKey)
    } else {
      optimisticProbingResult = null
      optimisticUserMsg = {
        id: `optimistic-ans-${Date.now()}`,
        role: 'user',
        badge: 'Jawaban',
        text: answerText
      }
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.answerQuestion({
        workspacePath,
        threadId: activeThread.id,
        toolCallId: targetToolCallId,
        answerText,
        answerKey,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest,
        externalAgentId: selectedExternalAgentId || null
      })
      applyAiResponse(res, 'Tidak dapat memproses jawaban ke layanan AI.')
    } catch (err) {
      optimisticUserMsg = null
      optimisticProbingResult = null
      inFlightSteps = []
      streamingThinking = ''
      streamingText = ''
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat mengirim jawaban ke layanan AI.',
        needsSettings: true,
        retryPayload: {
          type: 'answer',
          toolCallId: targetToolCallId,
          answerText,
          answerKey
        }
      }
    } finally {
      isThinking = false
      await scrollToBottom()
    }
  }

  function handleSelectOption(option) {
    if (!pendingQuestion || isBusy) return
    const label = `${option.key}. ${option.title}`
    submitQuestionResponse(label, option.key)
  }

  function handleSelectIDontKnow() {
    if (!pendingQuestion || isBusy) return
    submitQuestionResponse('Saya belum tahu bagian ini', 'idontknow')
  }

  function handleCustomAnswerSubmit(e) {
    e?.preventDefault()
    const clean = customAnswerInput.trim()
    if (!clean || !pendingQuestion || isBusy) return
    customAnswerInput = ''
    submitQuestionResponse(clean, 'custom')
  }

  async function handleFollowUpSubmit(e) {
    e?.preventDefault()
    const clean = followUpInput.trim()
    const mentionsSnapshot = extractInlineMentions(clean).map((m) => ({
      type: m.type,
      label: m.label,
      ...(m.path ? { path: m.path } : {}),
      ...(m.fieldName ? { fieldName: m.fieldName } : {}),
      ...(m.nodeTitle ? { nodeTitle: m.nodeTitle } : {})
    }))
    if (!clean || isBusy) return

    followUpInput = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    inputCursorPos = 0
    tick().then(resizeFollowUpTextarea)

    if (!activeThread) {
      await createAndDispatchThread(clean, 'general', mentionsSnapshot)
      return
    }

    await dispatchUserMessage(clean, mentionsSnapshot)
  }

  async function handleConfirmTopicPlan(fieldNameOverride = '') {
    if (!activeThread?.id || !workspacePath || isBusy) return

    activeError = null
    isConfirmingPlan = true
    try {
      const res = await window.api?.ai?.confirmTopicPlan({
        workspacePath,
        threadId: activeThread.id,
        fieldNameOverride,
        model: effectiveModelForRequest,
        thinkingLevel: effectiveThinkingForRequest
      })
      if (res?.thread) {
        activeThread = res.thread
        onThreadsUpdated()
      }
      if (res?.workspaceData) {
        onWorkspaceDataUpdated({
          workspaceData: res.workspaceData,
          linkedTopic: res.createdField,
          notifyTitle: `Bidang "${res.createdField}" dibuat`,
          notifySubtitle: 'Bidang ditambahkan ke Graph View dan Roadmap.'
        })
      }
      await scrollToBottom()
    } catch (err) {
      activeError = {
        code: 'CONFIRM_ERROR',
        provider: '',
        message: err?.message || 'Gagal membuat bidang dari rencana pembelajaran.',
        needsSettings: false
      }
    } finally {
      isConfirmingPlan = false
    }
  }

  async function handleRespondPermission(outcome, optionId = null) {
    if (!pendingPermission?.requestId || isRespondingPermission) return
    isRespondingPermission = true
    const snapshot = pendingPermission
    const reqId = snapshot.requestId
    const chosenOpt = (snapshot.options || []).find((o) => o.optionId === optionId)
    const selectedLabel =
      outcome === 'cancelled'
        ? 'Dibatalkan'
        : chosenOpt?.name || optionId || 'Dipilih'

    optimisticPermissionResults = [
      ...optimisticPermissionResults,
      {
        id: `perm-${Date.now()}`,
        badge: 'Konfirmasi Izin',
        title: snapshot.title || 'Konfirmasi Izin Agen',
        options: Array.isArray(snapshot.options) ? snapshot.options : [],
        selectedOptionId: optionId || '',
        selectedLabel,
        outcome: outcome === 'cancelled' ? 'cancelled' : 'selected'
      }
    ]
    await scrollToBottom()

    try {
      await window.api?.acp?.respondPermission({
        requestId: reqId,
        outcome,
        optionId,
        workspacePath,
        threadId: activeThread?.id || null,
        permissionTitle: snapshot.title || 'Konfirmasi Izin Agen',
        permissionOptions: Array.isArray(snapshot.options) ? snapshot.options : [],
        selectedLabel
      })
    } finally {
      if (pendingPermission?.requestId === reqId) {
        pendingPermission = null
      }
      isRespondingPermission = false
    }
  }

  async function handleCancelTurn() {
    if (!isThinking || isCancelingTurn) return
    const threadId = activeThread?.id || null
    if (!threadId) return
    isCancelingTurn = true
    try {
      if (window.api?.ai?.cancelTurn) {
        await window.api.ai.cancelTurn({
          workspacePath,
          threadId,
          agentId: activeAcpAgentId || null
        })
      } else if (activeAcpAgentId) {
        await window.api?.acp?.cancelTurn({
          agentId: activeAcpAgentId,
          workspacePath,
          threadId
        })
      }
    } catch {
      // Abaikan jika sesi sudah berakhir
    }
  }

  async function handleAuthenticateAcpFromChat(agentId, methodId = 'oauth-personal') {
    const targetAgentId = agentId || activeAcpAgentId
    if (!targetAgentId || isAuthenticatingAcp) return
    const savedRetryPayload = activeError?.retryPayload || null
    isAuthenticatingAcp = true
    acpAuthProgress = {
      agentId: targetAgentId,
      methodId,
      status: 'starting',
      authUrl: null,
      message: `Memulai login Google (${methodId})...`
    }
    try {
      const res = await window.api?.acp?.authenticate({
        agentId: targetAgentId,
        methodId,
        workspacePath
      })
      if (res?.ok) {
        acpAuthProgress = null
        isAuthenticatingAcp = false
        onRefreshModels()
        onFetchExternalAgentModels(targetAgentId, true)
        if (savedRetryPayload) {
          activeError = null
          if (savedRetryPayload.type === 'answer') {
            await submitQuestionResponse(
              savedRetryPayload.answerText,
              savedRetryPayload.answerKey,
              savedRetryPayload.toolCallId
            )
          } else if (savedRetryPayload.type === 'message' && savedRetryPayload.text) {
            await dispatchUserMessage(savedRetryPayload.text, savedRetryPayload.mentions || [])
          }
        } else {
          activeError = null
        }
        return
      }
      if (!res?.cancelled) {
        activeError = {
          ...(activeError || {}),
          code: res?.code || 'ACP_AUTH_REQUIRED',
          agentId: targetAgentId,
          message: res?.message || `Gagal melakukan autentikasi ${methodId}.`,
          needsSettings: true,
          retryPayload: savedRetryPayload
        }
      }
    } catch (err) {
      activeError = {
        ...(activeError || {}),
        code: 'ACP_AUTH_REQUIRED',
        agentId: targetAgentId,
        message: err?.message || `Gagal melakukan autentikasi ${methodId}.`,
        needsSettings: true,
        retryPayload: savedRetryPayload
      }
    } finally {
      isAuthenticatingAcp = false
      acpAuthProgress = null
    }
  }

  async function handleCancelAcpAuth(agentId) {
    const targetAgentId = agentId || acpAuthProgress?.agentId || activeError?.agentId || activeAcpAgentId
    if (!targetAgentId) return
    try {
      await window.api?.acp?.cancelAuth(targetAgentId)
    } catch {
      // Abaikan jika proses sudah berakhir
    }
  }

  async function handleRetry() {
    const payload = activeError?.retryPayload
    if (!payload || isBusy) return
    activeError = null
    if (payload.type === 'answer') {
      await submitQuestionResponse(payload.answerText, payload.answerKey, payload.toolCallId)
    } else if (payload.type === 'message' && payload.text) {
      await dispatchUserMessage(payload.text, payload.mentions || [])
    }
  }

  let lastAppliedInitialThreadId = null
  $effect(() => {
    const tid = initialThreadId
    if (tid && tid !== lastAppliedInitialThreadId && workspacePath && !isBusy) {
      lastAppliedInitialThreadId = tid
      if (activeThread?.id !== tid) {
        openThreadById(tid)
      }
    } else if (!tid) {
      lastAppliedInitialThreadId = null
    }
  })

  onMount(() => {

    const unsubProgress = window.api?.ai?.onProgress?.((payload) => {
      if (!payload) return
      if (activeThread?.id && payload.threadId === activeThread.id) {
        inFlightSteps = Array.isArray(payload.steps) ? payload.steps : []
        if (typeof payload.streamingThinking === 'string') {
          streamingThinking = payload.streamingThinking
        }
        if (typeof payload.streamingText === 'string') {
          streamingText = payload.streamingText
        }
        scrollToBottom()
      }
    })

    const unsubPermission = window.api?.acp?.onPermissionRequest?.((payload) => {
      if (!payload) return
      if (!activeThread?.id || !payload.threadId || payload.threadId === activeThread.id) {
        pendingPermission = payload
        scrollToBottom()
      }
    })

    const unsubAuthProgress = window.api?.acp?.onAuthProgress?.((payload) => {
      if (!payload) return
      if (payload.status === 'authenticated' || payload.status === 'cancelled' || payload.status === 'error') {
        acpAuthProgress = null
      } else {
        acpAuthProgress = payload
        scrollToBottom()
      }
    })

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
      unsubProgress?.()
      unsubPermission?.()
      unsubAuthProgress?.()
      unsubSkills?.()
    }
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  onclick={() => {
    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
  }}
  class="w-full h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden relative select-text min-w-0"
>
  <!-- Top Header Bar (h-9 konsisten dengan Pohon Folder & Tab Roadmap) -->
  <div
    class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0 select-none"
  >
    <div class="flex items-center gap-2 min-w-0">
      {#if activeExternalAgent}
        <AcpAgentIcon agent={activeExternalAgent} sizeClass="w-3.5 h-3.5" fallbackClass="text-[var(--text-primary)]" />
      {:else}
        <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
      {/if}
      <span
        class="text-[13px] font-mono font-medium text-[var(--text-primary)] truncate"
        title={headerTitle}
      >
        {headerTitle}
      </span>
    </div>

    <div class="flex items-center gap-1 shrink-0">
      {#if activeThread?.proposedPlan?.fieldName && !linkedTopicName}
        <button
          type="button"
          onclick={() => handleConfirmTopicPlan(activeThread.proposedPlan.fieldName)}
          disabled={isBusy}
          class="inline-flex items-center gap-1 px-2 py-0.5 mr-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <span>{isConfirmingPlan ? 'Membuat...' : 'Buat Bidang'}</span>
          <ArrowUpRight class="w-3 h-3" />
        </button>
      {/if}

      <button
        type="button"
        onclick={startFreshIdleThread}
        disabled={isBusy}
        title="Thread Baru"
        aria-label="Thread Baru"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors"
      >
        <Plus class="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onclick={onToggleExpand}
        title={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
        aria-label={isExpanded ? 'Perkecil ke Sidebar' : 'Perluas Panel Chat AI'}
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        {#if isExpanded}
          <Minimize2 class="w-3.5 h-3.5" />
        {:else}
          <Maximize2 class="w-3.5 h-3.5" />
        {/if}
      </button>

      <button
        type="button"
        onclick={onClose}
        title="Tutup Chat AI"
        aria-label="Tutup Chat AI"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>

  <!-- Main Scrollable Conversation Feed -->
  <div
    bind:this={chatScrollContainer}
    class="flex-1 overflow-y-auto {isSidebarMode ? 'px-4 py-4' : 'px-8 py-6'}"
  >
    <div class="{isSidebarMode ? 'w-full gap-4' : 'w-full max-w-[1040px] mx-auto gap-5'} min-h-full flex flex-col">
      {#if isLoadingThread}
        <div class="py-12 flex items-center justify-center gap-2.5 text-sm font-mono text-[var(--text-secondary)]">
          <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
          <span>Memuat riwayat percakapan...</span>
        </div>
      {:else if messages.length === 0 && !optimisticUserMsg && !isThinking}
        <!-- Clean Idle State -->
        <div class="flex-1 flex flex-col items-center justify-center text-center px-4 py-10 select-none">
          <div class="w-10 h-10 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-center mb-3 shadow-sm">
            <Sparkles class="w-5 h-5 text-[var(--accent-blue)]" />
          </div>
          <h3 class="text-base font-mono font-semibold text-[var(--text-primary)]">
            Asisten Belajar AI
          </h3>
          <p class="mt-2 text-sm font-sans text-[var(--text-secondary)] max-w-[400px] leading-relaxed">
            Tanyakan konsep Software Engineering, bedah kode, buat bidang belajar, atau rancang latihan soal interaktif.
          </p>
        </div>
      {:else}
        {#snippet probingResultCard(res)}
          {@const outcome = res.outcome || 'answered'}
          <div class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm flex flex-col gap-3">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {res.badge || 'Pertanyaan Probing'}
              </span>
              {#if outcome === 'correct'}
                <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--accent-green)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--accent-green)]">
                  <CheckCircle2 class="w-3 h-3" />
                  <span>Benar</span>
                </span>
              {:else if outcome === 'incorrect'}
                <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--accent-red)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--accent-red)]">
                  <XCircle class="w-3 h-3" />
                  <span>Kurang Tepat</span>
                </span>
              {:else if outcome === 'idontknow'}
                <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--accent-yellow)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-yellow)_10%,transparent)] text-[var(--accent-yellow)]">
                  <HelpCircle class="w-3 h-3" />
                  <span>Belum Tahu</span>
                </span>
              {:else}
                <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded border border-[color-mix(in_srgb,var(--accent-blue)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)]">
                  <Check class="w-3 h-3" />
                  <span>Terjawab</span>
                </span>
              {/if}
            </div>

            <div class="ai-markdown ai-markdown-compact text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
              {@html renderMarkdown(res.prompt)}
            </div>

            {#if Array.isArray(res.options) && res.options.length > 0}
              <div class="flex flex-col gap-1.5">
                {#each res.options as opt (opt.key)}
                  {@const isCorrectOpt = Boolean(res.correctKey && opt.key === res.correctKey)}
                  {@const isSelectedOpt = opt.key === res.selectedKey}
                  {@const isWrongSelected = isSelectedOpt && !isCorrectOpt && Boolean(res.correctKey)}
                  {@const isNeutralSelected = isSelectedOpt && !res.correctKey}
                  <div
                    class="w-full rounded-lg border px-3 py-2 flex items-center justify-between gap-2.5 transition-colors {isCorrectOpt
                      ? 'border-[color-mix(in_srgb,var(--accent-green)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)]'
                      : isWrongSelected
                        ? 'border-[color-mix(in_srgb,var(--accent-red)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)]'
                        : isNeutralSelected
                          ? 'border-[color-mix(in_srgb,var(--accent-blue)_45%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-secondary)] opacity-75'}"
                  >
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        class="w-6 h-6 rounded text-xs font-mono font-semibold flex items-center justify-center shrink-0 {isCorrectOpt
                          ? 'bg-[var(--accent-green)] text-[#21252B]'
                          : isWrongSelected
                            ? 'bg-[var(--accent-red)] text-[#21252B]'
                            : isNeutralSelected
                              ? 'bg-[var(--accent-blue)] text-[#21252B]'
                              : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                      >
                        {opt.key}
                      </span>
                      <div class="min-w-0 flex-1">
                        <div
                          class="ai-markdown-inline text-sm font-sans leading-snug break-words {isCorrectOpt || isWrongSelected || isNeutralSelected
                            ? 'text-[var(--text-primary)] font-medium'
                            : 'text-[var(--text-secondary)]'}"
                        >
                          {@html renderInlineMarkdown(opt.title)}
                        </div>
                        {#if res.kind !== 'probing' && opt.description}
                          <div class="ai-markdown-inline text-xs font-sans text-[var(--text-muted)] mt-0.5 leading-snug break-words">
                            {@html renderInlineMarkdown(opt.description)}
                          </div>
                        {/if}
                      </div>
                    </div>

                    {#if isCorrectOpt}
                      <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-[var(--accent-green)] shrink-0">
                        <CheckCircle2 class="w-3.5 h-3.5" />
                        <span>{isSelectedOpt ? 'Benar' : 'Jawaban Benar'}</span>
                      </span>
                    {:else if isWrongSelected}
                      <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-[var(--accent-red)] shrink-0">
                        <XCircle class="w-3.5 h-3.5" />
                        <span>Pilihan Anda</span>
                      </span>
                    {:else if isNeutralSelected}
                      <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-[var(--accent-blue)] shrink-0">
                        <CheckCircle2 class="w-3.5 h-3.5" />
                        <span>Dipilih</span>
                      </span>
                    {/if}
                  </div>
                {/each}

                {#if res.showIDontKnow || res.selectedKey === 'idontknow'}
                  {@const isIdkSelected = res.selectedKey === 'idontknow'}
                  <div
                    class="w-full rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {isIdkSelected
                      ? 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] shadow-xs'
                      : 'border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-75'}"
                  >
                    <div class="flex items-center gap-2 min-w-0">
                      <HelpCircle class="w-3.5 h-3.5 shrink-0 {isIdkSelected ? 'text-[var(--accent-yellow)]' : 'text-[var(--text-muted)]'}" />
                      <span class="truncate">Saya belum tahu bagian ini</span>
                    </div>
                    {#if isIdkSelected}
                      <span class="text-[10px] font-mono font-medium text-[var(--accent-yellow)] shrink-0">
                        Dipilih
                      </span>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}

            {#if res.selectedKey === 'custom' && res.selectedText}
              <div
                class="w-full rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm font-sans {outcome === 'correct'
                  ? 'border-[color-mix(in_srgb,var(--accent-green)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-green)_12%,transparent)] text-[var(--text-primary)]'
                  : outcome === 'incorrect'
                    ? 'border-[color-mix(in_srgb,var(--accent-red)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] text-[var(--text-primary)]'
                    : 'border-[color-mix(in_srgb,var(--accent-blue)_45%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--text-primary)]'}"
              >
                <span class="ai-markdown-inline min-w-0 break-words">Jawaban Anda: {@html renderInlineMarkdown(res.selectedText)}</span>
                {#if outcome === 'correct'}
                  <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                {:else if outcome === 'incorrect'}
                  <XCircle class="w-3.5 h-3.5 text-[var(--accent-red)] shrink-0" />
                {:else}
                  <span class="inline-flex items-center gap-1 text-[10px] font-mono font-medium text-[var(--accent-blue)] shrink-0">
                    <CheckCircle2 class="w-3.5 h-3.5" />
                    <span>Dijawab</span>
                  </span>
                {/if}
              </div>
            {/if}

            {#if res.explanation}
              <div class="ai-markdown ai-markdown-compact pt-2.5 border-t border-[var(--border-color)] text-[13px] font-sans text-[var(--text-secondary)] leading-relaxed break-words">
                {@html renderMarkdown(res.explanation)}
              </div>
            {/if}
          </div>
        {/snippet}

        {#snippet permissionResultCard(perm)}
          {@const isCancelled = perm.outcome === 'cancelled'}
          <div class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 shadow-sm flex flex-col gap-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                <ShieldAlert class="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
                <span>{perm.badge || 'Konfirmasi Izin'}</span>
              </span>
              <span
                class="inline-flex items-center gap-1 text-[10px] font-mono font-medium px-2 py-0.5 rounded border {isCancelled
                  ? 'border-[color-mix(in_srgb,var(--accent-red)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] text-[var(--accent-red)]'
                  : 'border-[color-mix(in_srgb,var(--accent-blue)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)]'}"
              >
                {#if isCancelled}
                  <XCircle class="w-3 h-3" />
                {:else}
                  <CheckCircle2 class="w-3 h-3" />
                {/if}
                <span>{perm.selectedLabel || (isCancelled ? 'Dibatalkan' : 'Dipilih')}</span>
              </span>
            </div>
            <p class="text-sm font-sans font-medium text-[var(--text-primary)] leading-snug break-words">
              {perm.title}
            </p>
            {#if Array.isArray(perm.options) && perm.options.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each perm.options as opt (opt.optionId)}
                  {@const isChosen = !isCancelled && opt.optionId === perm.selectedOptionId}
                  <span
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-sans {isChosen
                      ? 'border-[color-mix(in_srgb,var(--accent-blue)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_12%,transparent)] text-[var(--accent-blue)] font-medium'
                      : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-70'}"
                  >
                    {#if isChosen}
                      <Check class="w-3 h-3" />
                    {/if}
                    <span>{opt.name}</span>
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        {/snippet}

        {#snippet inlineUserText(rawText, rawMentions)}
          {@const segments = tokenizeMessageWithMentions(rawText, rawMentions)}
          {#each segments as seg, segIdx (segIdx)}{#if seg.kind === 'mention'}<span
                class="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] text-[var(--accent-blue)] text-[12px] font-mono align-baseline"
                title={seg.mention.path || seg.mention.fieldName || seg.mention.label}
              >{#if seg.mention.type === 'field'}<Layers class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'roadmap-node'}<MapPin class="w-3 h-3 shrink-0" />{:else}<FileText class="w-3 h-3 shrink-0" />{/if}<span>{seg.value}</span></span>{:else}{seg.value}{/if}{/each}
        {/snippet}

        {#each messages as msg (msg.id)}
          {#if msg.role === 'probing_result' && msg.probingResult}
            {@render probingResultCard(msg.probingResult)}
          {:else if msg.role === 'question_result' && msg.questionResult}
            {@render probingResultCard(msg.questionResult)}
          {:else if msg.role === 'permission_result' && msg.permissionResult}
            {@render permissionResultCard(msg.permissionResult)}
          {:else if msg.role === 'user'}
            <!-- User Prompt Bubble dengan referensi @ inline -->
            <div class="flex flex-col items-end">
              {#if msg.badge}
                <span class="text-[10px] font-mono text-[var(--text-muted)] mb-1 px-1">
                  {msg.badge}
                </span>
              {/if}
              <div
                class="{isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%] min-w-[180px]'} rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-sm font-mono text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] break-words"
              >{@render inlineUserText(msg.text, msg.mentions)}</div>
            </div>
          {:else}
            <!-- AI Assistant Response & Unified Proses Berpikir (Alat + Penalaran) -->
            {@const visibleSteps = getVisibleThoughtSteps(msg.steps)}
            {@const hasThoughtProcess = Boolean(msg.thinking) || visibleSteps.length > 0}
            <div class="flex flex-col items-start gap-2.5">
              {#if hasThoughtProcess}
                {@const isThoughtOpen = Boolean(expandedThinkingMap[msg.id])}
                <div class="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden">
                  <button
                    type="button"
                    onclick={() => toggleThinkingMessage(msg.id)}
                    class="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <span class="inline-flex items-center gap-1.5 min-w-0">
                      <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
                      <span>Proses Berpikir</span>
                      {#if visibleSteps.length > 0}
                        <span class="text-[11px] text-[var(--text-muted)] truncate">
                          · {visibleSteps.length} alat
                        </span>
                      {/if}
                    </span>
                    <ChevronRight
                      class="w-3.5 h-3.5 shrink-0 transition-transform duration-150 {isThoughtOpen ? 'rotate-90' : ''}"
                    />
                  </button>
                  {#if isThoughtOpen}
                    <div class="px-3.5 py-2.5 border-t border-[var(--border-color)] flex flex-col gap-2.5 max-h-72 overflow-y-auto">
                      {#if visibleSteps.length > 0}
                        <div class="flex flex-col gap-1.5">
                          {#each visibleSteps as step, sIdx (step.id || sIdx)}
                            <div class="rounded-md border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                              <div class="flex items-start justify-between gap-2 text-xs font-mono">
                                <div class="flex items-start gap-2 min-w-0">
                                  {#if step.status === 'loading'}
                                    <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                                  {:else if step.status === 'error'}
                                    <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                                  {:else}
                                    <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                                  {/if}
                                  <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                                </div>
                                {#if step.toolName}
                                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--accent-cyan)] shrink-0">
                                    {step.toolName}
                                  </span>
                                {/if}
                              </div>
                              {#if step.inputSummary}
                                <div class="text-[11px] font-mono text-[var(--text-muted)] pl-5 break-words leading-snug">
                                  <span class="text-[var(--text-secondary)]">Input:</span> {step.inputSummary}
                                </div>
                              {/if}
                              {#if step.outputSummary || step.detail}
                                <div class="text-[11px] font-mono text-[var(--text-secondary)] pl-5 break-words leading-snug">
                                  <span class="text-[var(--text-muted)]">Output:</span> {step.outputSummary || step.detail}
                                </div>
                              {/if}
                            </div>
                          {/each}
                        </div>
                      {/if}
                      {#if msg.thinking}
                        <div
                          class="{visibleSteps.length > 0 ? 'pt-2 border-t border-[var(--border-color)]/70 ' : ''}text-xs font-mono text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
                        >
                          {msg.thinking}
                        </div>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}

              {#if msg.text}
                <div
                  class="ai-markdown w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3.5 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
                >
                  {@html renderMarkdown(msg.text)}
                </div>
              {/if}

              <!-- Rencana Pembelajaran / Silabus Card dari function call propose_topic_plan -->
              {#if msg.syllabus}
                <div
                  class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 shadow-lg flex flex-col gap-3"
                >
                  <div class="flex items-start justify-between gap-2.5 border-b border-[var(--border-color)] pb-2.5">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <Layers class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                        <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)] break-words">
                          Rencana Bidang: {msg.syllabus.fieldName}
                        </h3>
                      </div>
                      {#if msg.syllabus.seConnection}
                        <p class="text-[13px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                          {msg.syllabus.seConnection}
                        </p>
                      {/if}
                    </div>
                    {#if linkedTopicName}
                      <span
                        class="text-[10px] font-mono px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-green)_14%,transparent)] text-[var(--accent-green)] border border-[color-mix(in_srgb,var(--accent-green)_35%,var(--border-color))] shrink-0"
                      >
                        Sudah Dibuat
                      </span>
                    {:else}
                      <span
                        class="text-[10px] font-mono px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] text-[var(--accent-blue)] border border-[color-mix(in_srgb,var(--accent-blue)_35%,var(--border-color))] shrink-0"
                      >
                        Siap Dikonfirmasi
                      </span>
                    {/if}
                  </div>

                  <div class="grid grid-cols-1 {isSidebarMode ? '' : 'sm:grid-cols-2'} gap-2 text-xs">
                    <div class="rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] px-3 py-2">
                      <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                        Fokus & Preferensi
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {msg.syllabus.focusSummary || 'Keseimbangan Teori & Implementasi SE'}
                      </span>
                    </div>
                    <div class="rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] px-3 py-2">
                      <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                        Pemetaan Pemahaman Awal
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {msg.syllabus.baselineSummary || 'Pemetaan bertahap dari fondasi hingga lanjutan'}
                      </span>
                    </div>
                  </div>

                  {#if Array.isArray(msg.syllabus.modules) && msg.syllabus.modules.length > 0}
                    <div class="space-y-2">
                      <div class="text-[11px] font-mono text-[var(--text-secondary)]">
                        Node Materi Roadmap ({msg.syllabus.modules.length} materi spesifik):
                      </div>
                      <div class="grid grid-cols-1 gap-1.5 max-h-[320px] overflow-y-auto pr-1">
                        {#each msg.syllabus.modules as mod, mIdx (mIdx)}
                          <div
                            class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-3 py-2 flex items-start justify-between gap-2.5"
                          >
                            <div class="min-w-0">
                              <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="text-[11px] font-mono text-[var(--accent-blue)]">
                                  {String(mIdx + 1).padStart(2, '0')}
                                </span>
                                <span class="text-sm font-sans font-medium text-[var(--text-primary)]">
                                  {mod.title}
                                </span>
                                {#if mod.group}
                                  <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                                    {mod.group}
                                  </span>
                                {/if}
                              </div>
                              {#if mod.description}
                                <p class="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                                  {mod.description}
                                </p>
                              {/if}
                            </div>
                            <div class="flex flex-col items-end gap-1 shrink-0">
                              {#if mod.level}
                                <span
                                  class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]"
                                >
                                  {mod.level}
                                </span>
                              {/if}
                              {#if mod.mastery}
                                <span
                                  class="text-[9px] font-mono px-1.5 py-0.5 rounded border {getMasteryBadgeClass(mod.mastery)}"
                                >
                                  {mod.mastery}
                                </span>
                              {/if}
                            </div>
                          </div>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="pt-1 flex items-center justify-end gap-2">
                    {#if linkedTopicName}
                      <button
                        type="button"
                        onclick={() => onOpenRoadmap(linkedTopicName)}
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium border border-[color-mix(in_srgb,var(--accent-blue)_50%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)] hover:bg-[color-mix(in_srgb,var(--accent-blue)_20%,transparent)] transition-colors"
                      >
                        <FolderOpen class="w-3.5 h-3.5" />
                        <span>Buka Roadmap</span>
                      </button>
                    {:else}
                      <button
                        type="button"
                        onclick={() => handleConfirmTopicPlan(msg.syllabus.fieldName)}
                        disabled={isBusy}
                        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shadow-sm"
                      >
                        <span>{isConfirmingPlan ? 'Membuat Bidang...' : 'Konfirmasi & Buat Bidang'}</span>
                        <ArrowUpRight class="w-3.5 h-3.5" />
                      </button>
                    {/if}
                  </div>
                </div>
              {/if}

              <!-- Banner Konfirmasi saat Bidang Berhasil Dibuat -->
              {#if msg.createdTopicName}
                <div
                  class="w-full rounded-xl border border-[color-mix(in_srgb,var(--accent-green)_35%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-green)_10%,transparent)] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-primary)] min-w-0">
                    <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)] shrink-0" />
                    <span class="truncate">
                      Bidang <strong class="font-semibold">{msg.createdTopicName}</strong> siap dipelajari.
                    </span>
                  </div>
                  <button
                    type="button"
                    onclick={() => onOpenRoadmap(msg.createdTopicName)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-green)] text-[#21252B] hover:opacity-90 transition-opacity shrink-0"
                  >
                    <span>Buka Roadmap</span>
                    <ArrowUpRight class="w-3 h-3" />
                  </button>
                </div>
              {/if}

              <!-- Banner Konfirmasi saat Latihan Soal/Coding Berhasil Dibuat -->
              {#if msg.createdPractice}
                <div
                  class="w-full rounded-xl border border-[color-mix(in_srgb,var(--accent-blue)_40%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div class="w-8 h-8 rounded-lg border border-[color-mix(in_srgb,var(--accent-blue)_35%,var(--border-color))] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-blue)] shrink-0">
                      <ClipboardCheck class="w-4 h-4" />
                    </div>
                    <div class="min-w-0">
                      <div class="text-xs font-sans font-semibold text-[var(--text-primary)] truncate">
                        {msg.createdPractice.title}
                      </div>
                      <div class="mt-0.5 flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-[var(--text-secondary)]">
                        <span>{msg.createdPractice.category === 'coding'
                          ? `Coding · ${msg.createdPractice.codingMode === 'debugging' ? 'Debugging' : 'Implementasi'} · ${msg.createdPractice.languageMode === 'free' ? 'Bahasa Bebas' : (msg.createdPractice.language || 'Python')}`
                          : msg.createdPractice.subQuestionCount > 0
                            ? `Teks Panjang · ${msg.createdPractice.totalParts || msg.createdPractice.subQuestionCount} Bagian`
                            : msg.createdPractice.style === 'long_form'
                              ? 'Soal Teks Panjang'
                              : 'Soal Langsung'}</span>
                        <span>·</span>
                        <span>Level {Math.min(5, Math.max(1, Number(msg.createdPractice.difficulty) || 3))}/5</span>
                        {#if msg.createdPractice.field}
                          <span>·</span>
                          <span class="truncate max-w-[140px]">{msg.createdPractice.field}</span>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onclick={() => onOpenPracticeFile(msg.createdPractice.path)}
                    class="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity shrink-0"
                  >
                    <span>Buka Latihan</span>
                    <ArrowUpRight class="w-3 h-3" />
                  </button>
                </div>
              {/if}
            </div>
          {/if}
        {/each}

        <!-- Optimistic Question / Probing Result Card -->
        {#if optimisticProbingResult}
          {@render probingResultCard(optimisticProbingResult)}
        {/if}

        <!-- Optimistic Permission Decision Cards -->
        {#each optimisticPermissionResults as perm (perm.id)}
          {@render permissionResultCard(perm)}
        {/each}

        <!-- Optimistic User Message dengan referensi @ inline -->
        {#if optimisticUserMsg}
          <div class="flex flex-col items-end">
            {#if optimisticUserMsg.badge}
              <span class="text-[10px] font-mono text-[var(--text-muted)] mb-1 px-1">
                {optimisticUserMsg.badge}
              </span>
            {/if}
            <div
              class="{isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%] min-w-[180px]'} rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-sm font-mono text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] break-words"
            >{@render inlineUserText(optimisticUserMsg.text, optimisticUserMsg.mentions)}</div>
          </div>
        {/if}

        <!-- Live Proses Berpikir (Alat + Penalaran) & Streaming Indicator -->
        {#if isThinking}
          {@const hasLoadingStep = inFlightSteps.some((s) => s.status === 'loading')}
          {@const liveToolCount = getToolStepCount(inFlightSteps)}
          <div class="flex flex-col items-start gap-2.5 w-full">
            <div class="w-full rounded-lg border border-[color-mix(in_srgb,var(--accent-purple)_35%,var(--border-color))] bg-[var(--bg-secondary)] overflow-hidden">
              <div class="px-3.5 py-2 flex items-center justify-between gap-2 border-b border-[var(--border-color)]/80">
                <div class="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-primary)] min-w-0">
                  <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-pulse shrink-0" />
                  <span>Proses Berpikir</span>
                  {#if liveToolCount > 0}
                    <span class="text-[11px] text-[var(--text-muted)] truncate">
                      · {liveToolCount} alat
                    </span>
                  {/if}
                </div>


              </div>

              <div class="px-3.5 py-2.5 flex flex-col gap-2 max-h-72 overflow-y-auto">
                {#if inFlightSteps.length > 0}
                  <div class="flex flex-col gap-1.5">
                    {#each inFlightSteps as step (step.id)}
                      {#if step.type === 'status' || step.type === 'thinking-status'}
                        <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)] py-0.5">
                          {#if step.status === 'loading'}
                            <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                          {:else if step.status === 'error'}
                            <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
                          {:else}
                            <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                          {/if}
                          <span class="break-words">{step.label}</span>
                        </div>
                      {:else}
                        <div class="rounded-md border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                          <div class="flex items-start justify-between gap-2 text-xs font-mono">
                            <div class="flex items-start gap-2 min-w-0">
                              {#if step.status === 'loading'}
                                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                              {:else if step.status === 'error'}
                                <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                              {:else}
                                <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                              {/if}
                              <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                            </div>
                            {#if step.toolName}
                              <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--accent-cyan)] shrink-0">
                                {step.toolName}
                              </span>
                            {/if}
                          </div>
                          {#if step.inputSummary}
                            <div class="text-[11px] font-mono text-[var(--text-muted)] pl-5 break-words leading-snug">
                              <span class="text-[var(--text-secondary)]">Input:</span> {step.inputSummary}
                            </div>
                          {/if}
                          {#if step.outputSummary || step.detail}
                            <div class="text-[11px] font-mono text-[var(--text-secondary)] pl-5 break-words leading-snug">
                              <span class="text-[var(--text-muted)]">Output:</span> {step.outputSummary || step.detail}
                            </div>
                          {/if}
                        </div>
                      {/if}
                    {/each}
                  </div>
                  {#if !hasLoadingStep && !streamingText}
                    <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)] pt-0.5">
                      <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                      <span class="break-words">Menyusun respons...</span>
                    </div>
                  {/if}
                {:else}
                  <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                    <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                    <span class="break-words">Sedang berpikir &amp; memproses...</span>
                  </div>
                {/if}

                {#if streamingThinking}
                  <div
                    class="{inFlightSteps.length > 0 ? 'pt-2 border-t border-[var(--border-color)]/70 ' : ''}text-xs font-mono text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
                  >
                    {streamingThinking}
                  </div>
                {/if}
              </div>
            </div>

            {#if acpAuthProgress?.authUrl}
              <div class="pl-1">
                <button
                  type="button"
                  onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
                >
                  <ExternalLink class="w-3.5 h-3.5" />
                  <span>Buka Tautan Login Google di Browser</span>
                </button>
              </div>
            {/if}

            {#if streamingText}
              <div
                class="ai-markdown w-full rounded-xl border border-[color-mix(in_srgb,var(--accent-blue)_45%,var(--border-color))] bg-[var(--bg-secondary)] px-4 py-3.5 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
              >
                {@html renderMarkdown(streamingText)}
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  </div>

  <!-- Bottom Interactive Area -->
  <div
    class="{isSidebarMode
      ? 'w-full px-4 pb-4 pt-2'
      : 'w-full max-w-[1040px] mx-auto px-8 pb-6 pt-2'} shrink-0 select-none flex flex-col gap-2.5"
  >
    <!-- Transparent Error Banner (Zero-Fallback Policy) -->
    {#if activeError}
      <div
        role="alert"
        class="rounded-xl border border-[color-mix(in_srgb,var(--accent-red)_45%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] px-3.5 py-3 flex flex-col gap-2.5 shadow-lg select-text"
      >
        <div class="flex items-start justify-between gap-2.5">
          <div class="flex items-start gap-2 min-w-0">
            <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                  {activeError.isRateLimit
                    ? 'Batas Penggunaan AI Tercapai'
                    : activeError.needsSettings
                      ? 'Konfigurasi Layanan AI Diperlukan'
                      : 'Layanan AI Tidak Dapat Merespons'}
                </span>
                {#if activeError.provider}
                  <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    {activeError.provider}
                  </span>
                {/if}
              </div>
              <p class="text-xs font-sans text-[var(--text-secondary)] mt-1 leading-relaxed break-words">
                {activeError.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (activeError = null)}
            class="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors shrink-0"
            aria-label="Tutup pesan galat"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        {#if isAuthenticatingAcp && acpAuthProgress}
          <div class="rounded-lg border border-[color-mix(in_srgb,var(--accent-blue)_45%,var(--border-color))] bg-[var(--bg-surface)] px-3 py-2 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
              <div class="flex items-center gap-2 min-w-0">
                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                <span class="leading-snug">{acpAuthProgress.message}</span>
              </div>
              <button
                type="button"
                onclick={() => handleCancelAcpAuth(activeError.agentId)}
                class="px-2 py-0.5 rounded text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] shrink-0"
              >
                Batalkan
              </button>
            </div>
            {#if acpAuthProgress.authUrl}
              <div>
                <button
                  type="button"
                  onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
                >
                  <ExternalLink class="w-3 h-3" />
                  <span>Buka Tautan Login di Browser</span>
                </button>
              </div>
            {/if}
          </div>
        {/if}

        <div class="flex items-center flex-wrap gap-2">
          {#if canUseOAuthPersonal(activeError)}
            <button
              type="button"
              disabled={isAuthenticatingAcp}
              onclick={() => handleAuthenticateAcpFromChat(activeError.agentId, 'oauth-personal')}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {#if isAuthenticatingAcp}
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                <span>Menunggu Login...</span>
              {:else}
                <LogIn class="w-3.5 h-3.5" />
                <span>Login Google</span>
              {/if}
            </button>
          {/if}
          {#if activeError.needsSettings}
            <button
              type="button"
              disabled={isAuthenticatingAcp}
              onclick={() => onOpenAiSettings(activeError?.agentId ? 'external-agents' : 'llm-providers')}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium {canUseOAuthPersonal(activeError)
                ? 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                : 'bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90'} disabled:opacity-50 transition-colors"
            >
              <Settings class="w-3.5 h-3.5" />
              <span>Setelan AI</span>
            </button>
          {/if}
          {#if activeError.retryPayload}
            <button
              type="button"
              onclick={handleRetry}
              disabled={isBusy}
              class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Interactive ACP Permission Request Card -->
    {#if pendingPermission}
      <div
        role="alertdialog"
        aria-label="Permintaan Izin Agen Eksternal"
        class="rounded-xl border border-[color-mix(in_srgb,var(--accent-yellow)_50%,var(--border-color))] bg-[var(--bg-secondary)] backdrop-blur-md p-3.5 shadow-2xl flex flex-col gap-2.5 select-text"
      >
        <div class="flex items-start gap-2.5 min-w-0">
          <ShieldAlert class="w-4 h-4 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                Permintaan Izin Agen Eksternal
              </span>
              {#if pendingPermission.agentName}
                <span
                  class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-purple)_14%,transparent)] text-[var(--accent-purple)]"
                >
                  {pendingPermission.agentName}
                </span>
              {/if}
            </div>
            <p class="text-xs font-sans text-[var(--text-primary)] mt-1 leading-snug">
              {pendingPermission.title}
            </p>
            {#if pendingPermission.description}
              <p class="text-[11px] font-mono text-[var(--text-secondary)] mt-1 break-all">
                {pendingPermission.description}
              </p>
            {/if}
          </div>
        </div>

        <div class="flex items-center flex-wrap gap-2">
          {#each pendingPermission.options || [] as opt (opt.optionId)}
            {@const isAllow = String(opt.kind || '').startsWith('allow')}
            <button
              type="button"
              disabled={isRespondingPermission}
              onclick={() => handleRespondPermission('selected', opt.optionId)}
              class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium transition-colors disabled:opacity-50 {isAllow
                ? 'bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90'
                : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
            >
              {opt.name}
            </button>
          {/each}
          <button
            type="button"
            disabled={isRespondingPermission}
            onclick={() => handleRespondPermission('cancelled', null)}
            class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium border border-[color-mix(in_srgb,var(--accent-red)_45%,var(--border-color))] bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_20%,transparent)] disabled:opacity-50 transition-colors"
          >
            Batalkan
          </button>
        </div>
      </div>
    {/if}

    {#if pendingQuestion}
      <!-- Interactive Question / Probing Card -->
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] backdrop-blur-md p-4 shadow-2xl flex flex-col gap-3"
      >
        <div class="flex flex-col gap-1.5 mb-0.5">
          {#if pendingQuestion.badge}
            <div class="flex items-center justify-between gap-2">
              <span
                class="inline-flex items-center text-[11px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--accent-blue)] border border-[var(--border-color)]"
              >
                {pendingQuestion.badge}
              </span>
            </div>
          {/if}
          <div class="ai-markdown ai-markdown-compact w-full min-w-0 text-[15px] font-sans font-medium text-[var(--text-primary)] leading-relaxed break-words">
            {@html renderMarkdown(pendingQuestion.prompt)}
          </div>
        </div>

        {#if Array.isArray(pendingQuestion.options) && pendingQuestion.options.length > 0}
          <div class="flex flex-col gap-1.5 max-h-[45vh] overflow-y-auto pr-0.5">
            {#each pendingQuestion.options as opt (opt.key)}
              <button
                type="button"
                onclick={() => handleSelectOption(opt)}
                disabled={isBusy}
                class="group w-full text-left rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)] px-3.5 py-2.5 transition-all flex items-center gap-3 focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-50"
              >
                <span
                  class="w-6 h-6 rounded text-xs font-mono font-semibold flex items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)] group-hover:bg-[var(--accent-blue)] group-hover:text-[#21252B] transition-colors shrink-0"
                >
                  {opt.key}
                </span>
                <div class="min-w-0 flex-1">
                  <div class="ai-markdown-inline text-sm font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug break-words">
                    {@html renderInlineMarkdown(opt.title)}
                  </div>
                  {#if pendingQuestion.kind !== 'probing' && opt.description}
                    <div class="ai-markdown-inline text-xs font-sans text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                      {@html renderInlineMarkdown(opt.description)}
                    </div>
                  {/if}
                </div>
              </button>
            {/each}

            {#if pendingQuestion.showIDontKnow}
              <button
                type="button"
                onclick={handleSelectIDontKnow}
                disabled={isBusy}
                class="w-full text-left rounded-lg border border-dashed border-[var(--border-color)] bg-transparent hover:bg-[var(--bg-surface)] px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 text-sm font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <span>Saya belum tahu bagian ini</span>
                {#if !isSidebarMode}
                  <span class="text-xs font-sans text-[var(--text-muted)]">Identifikasi sebagai fokus dasar</span>
                {/if}
              </button>
            {/if}
          </div>
        {/if}

        {#if pendingQuestion.allowCustom}
          <form onsubmit={handleCustomAnswerSubmit} class="mt-0.5">
            <div
              class="h-11 flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] focus-within:border-[var(--accent-blue)] transition-colors {customAnswerInput.trim() ? 'pr-2' : ''}"
            >
              <input
                type="text"
                bind:value={customAnswerInput}
                disabled={isBusy}
                placeholder={pendingQuestion.customPlaceholder || 'Tulis pilihan custom..'}
                class="flex-1 min-w-0 h-full bg-transparent pl-3.5 {customAnswerInput.trim() ? 'pr-2' : 'pr-3.5'} text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              {#if customAnswerInput.trim()}
                <button
                  type="submit"
                  disabled={isBusy}
                  class="inline-flex items-center gap-1 px-2.5 h-6 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                >
                  <span>Kirim</span>
                  <CornerDownLeft class="w-3 h-3" />
                </button>
              {/if}
            </div>
          </form>
        {/if}
      </div>
    {:else}
      <!-- Bottom Input Bar with @ Mention & Slash Command Suggestions -->
      <div class="relative flex flex-col gap-1.5">
        {#if mentionSuggestions.length > 0}
          <div
            role="listbox"
            aria-label="Referensi Konteks Workspace"
            class="absolute left-0 right-0 bottom-full mb-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto"
          >
            <div class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <span class="inline-flex items-center gap-1.5">
                <AtSign class="w-3 h-3 text-[var(--accent-blue)]" />
                <span>Referensi Catatan, File &amp; Bidang</span>
              </span>
              <span class="font-mono font-normal normal-case">{mentionSuggestions.length} hasil</span>
            </div>
            {#each mentionSuggestions as item, idx (item.key)}
              {@const isActiveMention = idx === Math.min(activeMentionIndex, mentionSuggestions.length - 1)}
              <button
                type="button"
                role="option"
                aria-selected={isActiveMention}
                onclick={() => applyMentionSuggestion(item)}
                onmouseenter={() => (activeMentionIndex = idx)}
                class="w-full px-3 py-2 text-left flex items-center justify-between gap-2.5 transition-colors {isActiveMention
                  ? 'bg-[var(--bg-hover)]'
                  : 'hover:bg-[var(--bg-hover)]/70'}"
              >
                <div class="flex items-center gap-2 min-w-0">
                  {#if item.type === 'field'}
                    <Layers class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
                  {:else if item.type === 'roadmap-node'}
                    <MapPin class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
                  {:else}
                    <FileText class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                  {/if}
                  <div class="min-w-0">
                    <div class="text-xs font-mono font-medium text-[var(--text-primary)] truncate">
                      {item.label}
                    </div>
                    <div class="text-[10px] font-mono text-[var(--text-muted)] truncate">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
                <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] shrink-0">
                  {item.typeLabel}
                </span>
              </button>
            {/each}
          </div>
        {:else if slashSuggestions.length > 0}
          <div
            role="listbox"
            aria-label="Perintah Skill AI"
            class="absolute left-0 right-0 bottom-full mb-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto"
          >
            <div class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <span>Perintah Skill AI</span>
              <span class="font-mono font-normal normal-case">{slashSuggestions.length} skill</span>
            </div>
            {#each slashSuggestions as item, idx (item.cmd)}
              {@const isActiveSlash = idx === Math.min(activeSlashIndex, slashSuggestions.length - 1)}
              <button
                type="button"
                role="option"
                aria-selected={isActiveSlash}
                onclick={() => applySlashCommand(item.cmd)}
                onmouseenter={() => (activeSlashIndex = idx)}
                class="w-full px-3 py-2 text-left flex items-center gap-2 transition-colors {isActiveSlash
                  ? 'bg-[var(--bg-hover)]'
                  : 'hover:bg-[var(--bg-hover)]/70'}"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                  data-icon="file-text-sparkles"
                  class="lucide lucide-file-text-sparkles w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0"
                >
                  <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h6" />
                  <path d="M14 2v4a2 2 0 0 0 2 2h4" />
                  <path d="M15 2l5 5v4" />
                  <path d="M10 9H8" />
                  <path d="M14 13H8" />
                  <path d="M11 17H8" />
                  <path d="M18 14c.2 1.8.7 2.8 3 3-2.3.2-2.8 1.2-3 3-.2-1.8-.7-2.8-3-3 2.3-.2 2.8-1.2 3-3Z" />
                </svg>
                <span class="text-xs font-mono font-medium text-[var(--text-primary)] truncate">{item.label}</span>
              </button>
            {/each}
          </div>
        {/if}

      <form onsubmit={handleFollowUpSubmit}>
        <div
          class="flex items-end gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] backdrop-blur-md shadow-lg focus-within:border-[var(--accent-blue)] transition-colors pl-3.5 pr-2 py-2"
        >
          <textarea
            bind:this={followUpInputEl}
            rows={1}
            bind:value={followUpInput}
            oninput={handleFollowUpInput}
            onclick={syncInputCursorPos}
            onkeyup={syncInputCursorPos}
            onfocus={syncInputCursorPos}
            onkeydown={handleFollowUpKeydown}
            disabled={isBusy}
            placeholder={linkedTopicName
              ? `Tanya tentang ${linkedTopicName}, ketik / untuk skill, atau @ untuk referensi...`
              : activeThread?.proposedPlan
                ? 'Tulis revisi rencana belajar atau konfirmasi...'
                : 'Tanya AI, ketik / untuk skill, atau @ untuk referensi...'}
            class="flex-1 min-w-0 w-full resize-none bg-transparent py-1 text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] leading-relaxed focus:outline-none max-h-40 overflow-y-auto [overflow-wrap:anywhere] break-words disabled:opacity-60"
          ></textarea>
          <div class="relative group/chat-action shrink-0 self-end flex items-center">
            {#if isThinking}
              <button
                type="button"
                disabled={isCancelingTurn}
                onclick={handleCancelTurn}
                data-testid="chat-stop-button"
                aria-label={isCancelingTurn ? 'Menghentikan respons...' : 'Hentikan'}
                title={isCancelingTurn ? 'Menghentikan respons...' : 'Hentikan'}
                class="w-8 h-8 rounded-lg border-0 flex items-center justify-center bg-[color-mix(in_srgb,var(--accent-red)_16%,var(--bg-surface))] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_26%,var(--bg-surface))] disabled:opacity-50 transition-colors cursor-pointer focus:outline-none"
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
              {@const canSend = Boolean(followUpInput.trim()) && !isBusy}
              <button
                type="submit"
                disabled={!canSend}
                data-testid="chat-send-button"
                aria-label="Kirim pesan"
                title={isBusy ? 'Menunggu proses AI selesai...' : canSend ? 'Kirim pesan' : 'Ketik pesan untuk mengirim'}
                class="w-8 h-8 rounded-lg border-0 flex items-center justify-center transition-all focus:outline-none {canSend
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

    <!-- Baris Bawah: Kiri = Agen Eksekutor & Context Window, Kanan = Model AI & Thinking Level -->
    <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1 text-xs font-mono text-[var(--text-secondary)]">
      <!-- Kiri: Selector Agen + Indikator Context Window -->
      <div class="flex items-center gap-2 min-w-0">
      <!-- Selector Agen Eksternal / Bawaan -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="relative min-w-0"
        onclick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onclick={() => {
            const nextOpen = !isExternalAgentDropdownOpen
            isExternalAgentDropdownOpen = nextOpen
            isModelDropdownOpen = false
            isThinkingDropdownOpen = false
            if (nextOpen) onRefreshModels()
          }}
          class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border-0 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} transition-colors focus:outline-none {activeExternalAgent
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
            class="absolute left-0 bottom-full mb-2 w-60 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Agen Eksekutor
            </div>
            <button
              type="button"
              onclick={() => selectExternalAgent(null)}
              class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {!selectedExternalAgentId
                ? 'text-[var(--accent-blue)] font-medium'
                : 'text-[var(--text-primary)]'}"
            >
              <span class="truncate pr-2">Agen Bawaan (Internal)</span>
              {#if !selectedExternalAgentId}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              {/if}
            </button>
            {#if acpAgents.length > 0}
              <div class="my-1 border-t border-[var(--border-color)]"></div>
              <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Agen Eksternal (ACP)
              </div>
              {#each acpAgents as agent (agent.id)}
                <button
                  type="button"
                  onclick={() => selectExternalAgent(agent.id)}
                  class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {selectedExternalAgentId ===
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
            <div class="my-1 border-t border-[var(--border-color)]"></div>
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

        <!-- Indikator Context Window -->
        <span
          class="text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 select-none {contextWindowInfo.pctRaw >= 90
            ? 'text-[var(--accent-red)]'
            : contextWindowInfo.pctRaw >= 75
              ? 'text-[var(--accent-yellow)]'
              : 'text-[var(--text-muted)]'}"
          title={`Penggunaan Context Window: ${contextWindowInfo.usedTokens.toLocaleString('id-ID')} / ${contextWindowInfo.maxTokens.toLocaleString('id-ID')} token`}
        >
          {contextWindowInfo.summary}
        </span>
      </div>

      <!-- Kanan: Pilihan Model AI & Level Thinking -->
      <div class="flex items-center gap-2 shrink-0">
        <!-- Selector Model AI -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="relative"
          onclick={(e) => e.stopPropagation()}
        >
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
            class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border-0 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} hover:text-[var(--text-primary)] transition-colors focus:outline-none"
            title={getModelTriggerLabel(selectedModel)}
          >
            {#if activeExternalAgent && externalAgentModelsState?.loading}
              <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)] shrink-0" />
            {/if}
            <span class="truncate">{getModelTriggerLabel(selectedModel)}</span>
          </button>

          {#if isModelDropdownOpen}
            <div
              class="absolute right-0 bottom-full mb-2 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
            >
              {#if activeExternalAgent}
                <div class="px-3 py-1 flex items-center justify-between gap-2">
                  <div class="min-w-0 flex items-center gap-1.5">
                    <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
                      Model {activeExternalAgent.name}
                    </span>
                    {#if externalAgentModelsState?.tier?.name}
                      <span class="text-[9px] font-mono px-1 py-0.5 rounded bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] shrink-0">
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
                        if (activeExternalAgent.id === 'antigravity-acp' || activeExternalAgent.id === 'gemini') {
                          handleAuthenticateAcpFromChat(activeExternalAgent.id, 'oauth-personal')
                        } else {
                          onOpenAiSettings('external-agents')
                        }
                      }}
                      class="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
                    >
                      {activeExternalAgent.id === 'antigravity-acp' || activeExternalAgent.id === 'gemini'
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
                      class="w-full px-2.5 py-1 rounded-lg text-[11px] font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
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
                      class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {isSel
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
                <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Pilih Model AI
                </div>
                {#each aiModels as modelName (modelName)}
                  <button
                    type="button"
                    onclick={() => {
                      selectedModel = modelName
                      isModelDropdownOpen = false
                      onAiDefaultsChanged(modelName, selectedThinking)
                    }}
                    class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedModel ===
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

        <!-- Selector Level Thinking -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        {#if !activeExternalAgent || effectiveThinkingOptions.length > 0}
          <div
            class="relative ml-1.5"
            onclick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onclick={() => {
                isThinkingDropdownOpen = !isThinkingDropdownOpen
                isModelDropdownOpen = false
                isExternalAgentDropdownOpen = false
              }}
              class="inline-flex items-center gap-1 px-2 py-1 rounded-md border-0 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
            >
              <span>{activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}</span>
            </button>

            {#if isThinkingDropdownOpen}
              <div
                class="absolute right-0 bottom-full mb-2 w-36 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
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
                    class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {curThink ===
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
      </div>
    </div>
  </div>
</div>

<style>
  .ai-markdown :global(p) {
    margin: 0 0 0.5rem 0;
  }
  .ai-markdown :global(p:last-child) {
    margin-bottom: 0;
  }
  .ai-markdown :global(h1),
  .ai-markdown :global(h2),
  .ai-markdown :global(h3) {
    font-weight: 600;
    color: var(--text-primary);
    margin: 0.75rem 0 0.35rem 0;
    line-height: 1.35;
  }
  .ai-markdown :global(h1:first-child),
  .ai-markdown :global(h2:first-child),
  .ai-markdown :global(h3:first-child) {
    margin-top: 0;
  }
  .ai-markdown :global(ul),
  .ai-markdown :global(ol) {
    margin: 0.35rem 0 0.5rem 1.25rem;
    padding: 0;
  }
  .ai-markdown :global(ul) {
    list-style-type: disc;
  }
  .ai-markdown :global(ol) {
    list-style-type: decimal;
  }
  .ai-markdown :global(li) {
    margin-bottom: 0.25rem;
  }
  .ai-markdown :global(strong) {
    font-weight: 600;
    color: var(--text-primary);
  }
  .ai-markdown :global(em) {
    font-style: italic;
    color: var(--accent-blue);
  }
  .ai-markdown :global(code:not(pre code)) {
    font-family: var(--font-mono);
    font-size: 0.92em;
    padding: 0.1rem 0.35rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    color: var(--accent-blue);
  }
  .ai-markdown :global(pre:not(.wysiwyg-code-block pre)) {
    margin: 0.5rem 0;
    padding: 0.75rem;
    border-radius: 0.5rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    overflow-x: auto;
  }
  .ai-markdown :global(pre:not(.wysiwyg-code-block pre) code) {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
  }
  .ai-markdown :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .ai-markdown :global(a:hover),
  .ai-markdown-inline :global(a:hover) {
    opacity: 0.85;
  }
  .ai-markdown-compact :global(p) {
    margin: 0 0 0.35rem 0;
  }
  .ai-markdown-compact :global(p:last-child) {
    margin-bottom: 0;
  }
  .ai-markdown-inline :global(strong) {
    font-weight: 600;
  }
  .ai-markdown-inline :global(em) {
    font-style: italic;
  }
  .ai-markdown-inline :global(code) {
    font-family: var(--font-mono);
    font-size: 0.92em;
    padding: 0.05rem 0.3rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    color: var(--accent-blue);
  }
  .ai-markdown-inline :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .ai-markdown :global(.ai-math-block) {
    margin: 0.5rem 0;
    overflow-x: auto;
    text-align: center;
  }
  .ai-markdown :global(.katex),
  .ai-markdown-inline :global(.katex) {
    font-size: 1.03em;
    line-height: 1.2;
  }
</style>

<script>
  import { onMount, tick } from 'svelte'
  import {
    Check,
    Loader2,
    Layers,
    Settings,
    Plug,
    Store,
    RefreshCw,
    FileText,
    MapPin,
    AtSign,
    Square,
    SendHorizontal
  } from 'lucide-svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'
  import {
    CORE_FALLBACK_SKILLS,
    buildMentionCandidates,
    findInlineMentionMatches,
    extractInlineMentions
  } from '$lib/chat/chatComposerUtils.js'

  let {
    workspacePath = '',
    fields = [],
    allNotes = [],
    roadmaps = {},
    fileTree = [],
    placeholder = 'Tanya AI, ketik / untuk skill, atau @ untuk referensi...',
    isSidebarMode = false,
    showInputBox = true,
    isBusy = false,
    isThinking = false,
    isCancelingTurn = false,
    showContextWindow = false,
    contextWindowInfo = null,
    selectedModel = $bindable('Gemini 3.8 Flash'),
    selectedThinking = $bindable('Medium'),
    selectedExternalAgentId = $bindable(null),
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
  let activeSlashIndex = $state(0)
  let activeMentionIndex = $state(0)

  let isExternalAgentDropdownOpen = $state(false)
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)

  let workspaceSkills = $state([])
  let hasLoadedWorkspaceSkills = $state(false)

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

  $effect(() => {
    onSkillsChanged(allSlashCommands)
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
    const usedKeys = new Set(
      extractInlineMentions(inputText, { allMentionCandidates, draftMentionPool }).map((m) => m.key)
    )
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
    const raw = String(inputText || '')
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

  function resizeTextarea() {
    if (!inputEl) return
    inputEl.style.height = 'auto'
    const nextHeight = Math.min(160, Math.max(32, inputEl.scrollHeight || 32))
    inputEl.style.height = `${nextHeight}px`
  }

  $effect(() => {
    inputText
    tick().then(resizeTextarea)
  })

  export function resetDraft() {
    inputText = ''
    draftMentionPool = []
    mentionDismissedAt = -1
    inputCursorPos = 0
    activeSlashIndex = 0
    activeMentionIndex = 0
    isExternalAgentDropdownOpen = false
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
    tick().then(resizeTextarea)
  }

  export function focusInput() {
    inputEl?.focus?.()
  }

  function syncInputCursorPos() {
    if (typeof inputEl?.selectionStart === 'number') {
      inputCursorPos = inputEl.selectionStart
    } else {
      inputCursorPos = String(inputText || '').length
    }
    if (mentionDismissedAt >= 0 && !String(inputText || '').slice(0, inputCursorPos).includes('@')) {
      mentionDismissedAt = -1
    }
  }

  function handleInput() {
    syncInputCursorPos()
    resizeTextarea()
  }

  function applySlashCommand(cmd) {
    inputText = `${cmd} `
    activeSlashIndex = 0
    inputCursorPos = inputText.length
    tick().then(() => {
      inputEl?.focus?.()
      inputEl?.setSelectionRange?.(inputText.length, inputText.length)
      resizeTextarea()
    })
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
    inputText = nextText
    inputCursorPos = nextCursor
    activeMentionIndex = 0
    mentionDismissedAt = -1
    tick().then(() => {
      inputEl?.focus?.()
      inputEl?.setSelectionRange?.(nextCursor, nextCursor)
      resizeTextarea()
    })
  }

  function handleKeydown(e) {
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
        const trimmed = inputText.trim().toLowerCase()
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
      handleFormSubmit()
    }
  }

  async function handleFormSubmit(e) {
    e?.preventDefault?.()
    const clean = inputText.trim()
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
    }
  }}
/>

<div class="w-full flex flex-col gap-2">
  {#if showInputBox}
  <!-- Input Bar with @ Mention & Slash Command Suggestions -->
  <div class="relative flex flex-col gap-1.5">
    {#if mentionSuggestions.length > 0}
      <div
        role="listbox"
        aria-label="Referensi Konteks Workspace"
        class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto"
      >
        <div
          class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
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
        class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto"
      >
        <div
          class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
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

    <form onsubmit={handleFormSubmit}>
      <div
        class="flex items-end gap-2 rounded-xl bg-[var(--bg-secondary)] backdrop-blur-md shadow-lg transition-colors pl-3.5 pr-2 py-2"
      >
        <textarea
          bind:this={inputEl}
          rows={1}
          bind:value={inputText}
          oninput={handleInput}
          onclick={syncInputCursorPos}
          onkeyup={syncInputCursorPos}
          onfocus={syncInputCursorPos}
          onkeydown={handleKeydown}
          disabled={isBusy}
          {placeholder}
          class="flex-1 min-w-0 w-full resize-none bg-transparent py-1 text-sm font-sans text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] leading-relaxed focus:outline-none max-h-40 overflow-y-auto [overflow-wrap:anywhere] break-words disabled:opacity-60"
        ></textarea>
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
  <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1 text-xs font-mono text-[var(--text-secondary)]">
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
            class="absolute left-0 bottom-full mb-2 w-60 max-h-72 overflow-y-auto rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Agen Eksekutor
            </div>
            <button
              type="button"
              onclick={() => chooseExternalAgent(null)}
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
              <div class="my-1.5"></div>
              <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Agen Eksternal (ACP)
              </div>
              {#each acpAgents as agent (agent.id)}
                <button
                  type="button"
                  onclick={() => chooseExternalAgent(agent.id)}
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
          class="text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 select-none {contextWindowInfo.pctRaw >= 90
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
            class="absolute right-0 bottom-full mb-2 w-64 max-h-72 overflow-y-auto rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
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
                      if (
                        onAuthenticateAcp &&
                        (activeExternalAgent.id === 'antigravity-acp' || activeExternalAgent.id === 'gemini')
                      ) {
                        onAuthenticateAcp(activeExternalAgent.id, 'oauth-personal')
                      } else {
                        onOpenAiSettings('external-agents')
                      }
                    }}
                    class="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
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

      {#if !activeExternalAgent || effectiveThinkingOptions.length > 0}
        <div class="relative ml-1.5" data-ai-composer-dropdown>
          <button
            type="button"
            onclick={() => {
              isThinkingDropdownOpen = !isThinkingDropdownOpen
              isModelDropdownOpen = false
              isExternalAgentDropdownOpen = false
            }}
            class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
          >
            <span>{activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}</span>
          </button>

          {#if isThinkingDropdownOpen}
            <div
              class="absolute right-0 bottom-full mb-2 w-36 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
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

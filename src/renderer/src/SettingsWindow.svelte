<script>
  import { onMount } from 'svelte'
  import {
    Search,
    Minus,
    Square,
    Copy,
    X,
    RefreshCw,
    AlertCircle,
    CheckCircle2,
    ChevronDown
  } from 'lucide-svelte'
  import SiliconIcon from './lib/components/SiliconIcon.svelte'
  import ExternalAgentsSettingsSection from './lib/components/ExternalAgentsSettingsSection.svelte'
  import CliToolsSettingsSection from './lib/components/CliToolsSettingsSection.svelte'
  import SettingsGeneralSection from './lib/components/settings/SettingsGeneralSection.svelte'
  import SettingsAppearanceSection from './lib/components/settings/SettingsAppearanceSection.svelte'
  import SettingsEditorSections from './lib/components/settings/SettingsEditorSections.svelte'
  import SettingsHotkeysSection from './lib/components/settings/SettingsHotkeysSection.svelte'
  import SettingsAiGeneralAndSkills from './lib/components/settings/SettingsAiGeneralAndSkills.svelte'
  import {
    NAV_TABS,
    ALLOWED_TABS,
    getHeaderBreadcrumbs,
    createDefaultSettings,
    applyVisualSettings,
    normalizeLoadedAppSettings,
    computeSettingsSearchMatches
  } from './lib/components/settings/settingsConfig.js'

  const initialParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams()
  const rawRequestedTab = initialParams.get('tab')
  const requestedTab = rawRequestedTab === 'llm-providers' ? 'external-agents' : rawRequestedTab
  const startTab = ALLOWED_TABS.includes(requestedTab) ? requestedTab : 'general'

  let activeTab = $state(startTab)
  let expandedMenus = $state({ ai: ['external-agents', 'skills'].includes(startTab) })
  let searchQuery = $state('')
  let isMaximized = $state(false)
  let isLoading = $state(false)
  let isApplying = $state(false)
  let applyFeedback = $state(null)

  let workspacePath = $state(initialParams.get('workspace') || '')
  let workspaceDisplayName = $state(initialParams.get('workspaceName') || '')

  let settings = $state(createDefaultSettings())
  let workspaceNameInput = $state('')
  let workspaceDescInput = $state('')
  let savedSnapshot = $state('')

  let systemFonts = $state(['Segoe UI', 'Consolas', 'Roboto', 'Roboto Mono'])
  let isFontsLoading = $state(false)
  let hasLoadedFonts = $state(false)

  let acpInstalledAgents = $state([])
  let hasLoadedAiMetadata = $state(false)
  let isLoadingAiMetadata = $state(false)
  let skills = $state([])

  let hotkeysSectionRef = $state(null)

  function buildSnapshotString() {
    return JSON.stringify({
      settings: $state.snapshot(settings),
      workspaceNameInput: workspaceNameInput.trim(),
      workspaceDescInput
    })
  }

  let currentSnapshot = $derived(buildSnapshotString())
  let isDirty = $derived(Boolean(savedSnapshot) && currentSnapshot !== savedSnapshot)

  let saveDebounceTimer = null
  let inFlightSavePromise = null
  let needsFollowUpSave = false
  let isClosingWindow = $state(false)

  let searchMatches = $derived.by(() =>
    computeSettingsSearchMatches({
      searchQuery,
      workspacePath,
      settings,
      acpInstalledAgents,
      skills
    })
  )

  let hasAnySearchMatch = $derived(
    searchMatches ? Object.values(searchMatches).some(Boolean) : true
  )

  let isHotkeysVisible = $derived(
    (!searchQuery.trim() && activeTab === 'hotkeys') || Boolean(searchMatches?.hotkeys)
  )

  function showApplyFeedback(type, text) {
    applyFeedback = { type, text }
    setTimeout(() => {
      if (applyFeedback?.text === text) {
        applyFeedback = null
      }
    }, 3500)
  }

  let settingsLoadSeq = 0
  let aiMetaLoadSeq = 0

  async function loadAiMetadata(force = false) {
    if (!force && (isLoadingAiMetadata || hasLoadedAiMetadata)) return
    const reqSeq = ++aiMetaLoadSeq
    const targetWs = workspacePath || null
    isLoadingAiMetadata = true
    try {
      const [aiDetailsRes, installedRes] = await Promise.allSettled([
        window.api?.settings?.loadAiDetails(targetWs),
        window.api?.acp?.listInstalled()
      ])
      if (reqSeq !== aiMetaLoadSeq || (workspacePath || null) !== targetWs) return
      if (aiDetailsRes.status === 'fulfilled' && aiDetailsRes.value) {
        if (Array.isArray(aiDetailsRes.value.skills)) {
          skills = aiDetailsRes.value.skills
        }
      }
      if (installedRes.status === 'fulfilled' && Array.isArray(installedRes.value)) {
        acpInstalledAgents = installedRes.value
      }
      hasLoadedAiMetadata = true
    } finally {
      if (reqSeq === aiMetaLoadSeq) {
        isLoadingAiMetadata = false
      }
    }
  }

  function applyLoadedSettingsPayload(res) {
    if (res?.appSettings) {
      settings = normalizeLoadedAppSettings(res.appSettings)
      applyVisualSettings(settings.appearance)
    }
    if (Array.isArray(res?.skills)) {
      skills = res.skills
    }
    if (workspacePath) {
      workspaceNameInput = res?.workspaceSettings?.workspaceName || workspaceDisplayName || ''
      workspaceDescInput = res?.workspaceSettings?.description ?? ''
      workspaceDisplayName = workspaceNameInput
    } else {
      workspaceNameInput = ''
      workspaceDescInput = ''
      skills = []
    }
    savedSnapshot = buildSnapshotString()
  }

  async function loadSettingsData(prefetched = null) {
    const reqSeq = ++settingsLoadSeq
    const targetWs = workspacePath || null
    if (prefetched) {
      applyLoadedSettingsPayload(prefetched)
      isLoading = false
      return
    }
    const isInitialLoad = !savedSnapshot
    if (isInitialLoad) {
      isLoading = true
    }
    try {
      const res = await window.api?.settings?.load(targetWs, {
        includeAiDetails: false
      })
      if (reqSeq !== settingsLoadSeq || (workspacePath || null) !== targetWs) return
      applyLoadedSettingsPayload(res)
    } catch (err) {
      if (reqSeq !== settingsLoadSeq || (workspacePath || null) !== targetWs) return
      showApplyFeedback('error', err?.message || 'Tidak dapat memuat setelan.')
    } finally {
      if (reqSeq === settingsLoadSeq) {
        isLoading = false
      }
    }
  }

  async function loadSystemFonts(forceRefresh = false) {
    if (isFontsLoading || (hasLoadedFonts && !forceRefresh)) return
    isFontsLoading = true
    try {
      const fontRes = await window.api?.system?.getFonts(forceRefresh)
      if (Array.isArray(fontRes?.fonts) && fontRes.fonts.length > 0) {
        systemFonts = fontRes.fonts
      }
      hasLoadedFonts = true
    } catch {
      // Keep default font list if system font enumeration fails.
    } finally {
      isFontsLoading = false
    }
  }

  function getAutoApplyDelay() {
    if (typeof document === 'undefined') return 15
    const el = document.activeElement
    if (!el) return 15
    if (el.tagName === 'TEXTAREA') return 250
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      if (type === 'range') return 140
      if (['text', 'url', 'email', 'search', 'number'].includes(type)) return 250
    }
    return 15
  }

  async function performAutoSave() {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer)
      saveDebounceTimer = null
    }
    if (inFlightSavePromise) {
      needsFollowUpSave = true
      return await inFlightSavePromise
    }

    const snapshotToSave = buildSnapshotString()
    if (!savedSnapshot || snapshotToSave === savedSnapshot) {
      return
    }

    const payload = {
      workspacePath: workspacePath || null,
      appSettings: $state.snapshot(settings),
      workspaceMeta: workspacePath
        ? {
            workspaceName: workspaceNameInput.trim(),
            description: workspaceDescInput
          }
        : null
    }

    isApplying = true
    const run = (async () => {
      try {
        const res = await window.api?.settings?.save(payload)
        savedSnapshot = snapshotToSave
        if (res?.workspaceSettings?.workspaceName) {
          workspaceDisplayName = res.workspaceSettings.workspaceName
        } else if (workspacePath && workspaceNameInput.trim()) {
          workspaceDisplayName = workspaceNameInput.trim()
        }
        if (
          !applyFeedback ||
          applyFeedback.type === 'error' ||
          applyFeedback.text === 'Perubahan diterapkan otomatis.'
        ) {
          showApplyFeedback('success', 'Perubahan diterapkan otomatis.')
        }
      } catch (err) {
        showApplyFeedback('error', err?.message || 'Gagal menerapkan perubahan setelan.')
      } finally {
        isApplying = false
        inFlightSavePromise = null
        if (needsFollowUpSave) {
          needsFollowUpSave = false
          if (buildSnapshotString() !== savedSnapshot) {
            performAutoSave()
          }
        }
      }
    })()

    inFlightSavePromise = run
    return await run
  }

  function scheduleAutoApply() {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer)
      saveDebounceTimer = null
    }
    const delay = getAutoApplyDelay()
    saveDebounceTimer = setTimeout(() => {
      saveDebounceTimer = null
      performAutoSave()
    }, delay)
  }

  async function handleCloseWindow() {
    if (isClosingWindow) return
    isClosingWindow = true
    try {
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
      }
      if (inFlightSavePromise) {
        await inFlightSavePromise
      }
      if (savedSnapshot && buildSnapshotString() !== savedSnapshot) {
        await performAutoSave()
      }
      window.api?.window?.close()
    } finally {
      isClosingWindow = false
    }
  }

  function syncActiveAcpAgentFromExternal(nextAgentId) {
    const clean = nextAgentId || null
    if (!settings?.ai?.acp) return
    settings.ai.acp.activeAgentId = clean
    if (savedSnapshot) {
      try {
        const parsed = JSON.parse(savedSnapshot)
        if (parsed?.settings?.ai?.acp) {
          parsed.settings.ai.acp.activeAgentId = clean
          savedSnapshot = JSON.stringify(parsed)
        }
      } catch {
        // Ignore malformed snapshot.
      }
    }
  }

  async function startCreateSkill() {
    if (!workspacePath) return
    try {
      const res = await window.api?.settings?.createSkillTab?.({ workspacePath })
      if (Array.isArray(res?.skills)) {
        skills = res.skills
      }
      if (!res?.ok) {
        showApplyFeedback('error', 'Jendela utama tidak tersedia untuk membuka editor skill.')
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal membuat skill baru.')
    }
  }

  async function startEditSkill(skill) {
    if (!workspacePath || !skill?.id) return
    try {
      const res = await window.api?.settings?.openSkillTab?.({
        workspacePath,
        skillId: skill.id
      })
      if (!res?.ok) {
        showApplyFeedback('error', 'Jendela utama tidak tersedia untuk membuka editor skill.')
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal membuka tab editor skill.')
    }
  }

  async function handleToggleSkill(skill) {
    if (!workspacePath) return
    try {
      const updated = await window.api?.settings?.toggleSkill({
        workspacePath,
        skillId: skill.id,
        enabled: !skill.enabled
      })
      if (Array.isArray(updated)) {
        skills = updated
      }
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal mengubah status skill.')
    }
  }

  async function handleDeleteSkill(skill) {
    if (!workspacePath || skill.isBuiltIn) return
    try {
      const updated = await window.api?.settings?.deleteSkill({
        workspacePath,
        skillId: skill.id
      })
      if (Array.isArray(updated)) {
        skills = updated
      }
      showApplyFeedback('success', `Skill "${skill.name}" dihapus dari workspace.`)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal menghapus skill.')
    }
  }

  async function handleResetSkill(skill) {
    if (!workspacePath || !skill?.isBuiltIn) return
    try {
      const updated = await window.api?.settings?.resetSkill({
        workspacePath,
        skillId: skill.id
      })
      if (Array.isArray(updated)) {
        skills = updated
      }
      showApplyFeedback('success', `Skill "${skill.name}" direset ke setelan default.`)
    } catch (err) {
      showApplyFeedback('error', err?.message || 'Gagal mereset skill.')
    }
  }

  $effect(() => {
    const isSearching = searchQuery.trim().length > 0
    if ((activeTab === 'appearance' || isSearching) && !hasLoadedFonts) {
      loadSystemFonts()
    }
    if (
      (['ai', 'external-agents', 'skills'].includes(activeTab) || isSearching) &&
      !hasLoadedAiMetadata
    ) {
      loadAiMetadata()
    }
  })

  $effect(() => {
    if (isLoading || !savedSnapshot) return
    applyVisualSettings(settings.appearance)
  })

  $effect(() => {
    const snap = currentSnapshot
    if (isLoading || !savedSnapshot || snap === savedSnapshot) return
    scheduleAutoApply()
  })

  onMount(() => {
    let destroyed = false
    let contextSeq = 0
    let unsubMax = null
    let unsubContext = null
    let unsubApplied = null
    let unsubSkills = null

    try {
      unsubMax = window.api?.window?.onMaximizedChanged?.((val) => {
        isMaximized = val
      })
    } catch {
      // Ignore outside Electron runtime.
    }

    try {
      unsubSkills = window.api?.settings?.onSkillsUpdated?.((payload) => {
        if (payload?.workspacePath && payload.workspacePath === workspacePath && Array.isArray(payload.skills)) {
          skills = payload.skills
        }
      })
    } catch {
      // Ignore outside Electron runtime.
    }

    try {
      unsubApplied = window.api?.settings?.onApplied?.((payload) => {
        if (payload?.appSettings?.ai?.acp !== undefined) {
          syncActiveAcpAgentFromExternal(payload.appSettings.ai.acp.activeAgentId || null)
        }
      })
    } catch {
      // Ignore outside Electron runtime.
    }

    try {
      unsubContext = window.api?.settings?.onContextChanged?.(async (ctx) => {
        const mySeq = ++contextSeq
        const nextPath = ctx?.workspacePath || ''
        const nextName = ctx?.workspaceName || ''
        const pathChanged = nextPath !== workspacePath
        const normalizedTab = ctx?.tab === 'llm-providers' ? 'external-agents' : ctx?.tab
        if (normalizedTab && ALLOWED_TABS.includes(normalizedTab)) {
          activeTab = normalizedTab
          expandedMenus = {
            ai: ['external-agents', 'skills'].includes(normalizedTab)
          }
        }
        if (pathChanged) {
          if (saveDebounceTimer) {
            clearTimeout(saveDebounceTimer)
            saveDebounceTimer = null
            performAutoSave()
          }
          if (inFlightSavePromise) {
            await inFlightSavePromise.catch(() => {})
          }
          if (destroyed || mySeq !== contextSeq) return
          workspacePath = nextPath
          workspaceDisplayName = nextName
          hasLoadedAiMetadata = false
        } else if (nextName && nextName !== workspaceDisplayName) {
          workspaceDisplayName = nextName
        }
        if (ctx?.initialData) {
          if (!saveDebounceTimer && !inFlightSavePromise) {
            loadSettingsData(ctx.initialData)
          }
        } else if (pathChanged) {
          loadSettingsData()
        }
      })
    } catch {
      // Ignore outside Electron runtime.
    }

    loadSettingsData()

    ;(async () => {
      try {
        const maxState = (await window.api?.window?.isMaximized()) || false
        if (!destroyed) {
          isMaximized = maxState
        }
      } catch {
        // Ignore outside Electron runtime.
      }
    })()

    const handleBeforeUnload = () => {
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
        performAutoSave()
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      destroyed = true
      window.removeEventListener('beforeunload', handleBeforeUnload)
      if (saveDebounceTimer) {
        clearTimeout(saveDebounceTimer)
        saveDebounceTimer = null
      }
      unsubMax?.()
      unsubContext?.()
      unsubApplied?.()
      unsubSkills?.()
    }
  })
</script>

<svelte:window onkeydown={(e) => hotkeysSectionRef?.handleWindowKeydown?.(e)} />

<div
  class="h-screen w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans select-none overflow-hidden"
>
  <header
    class="h-8 w-full flex items-stretch justify-between pl-3 pr-0 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] titlebar-drag shrink-0"
  >
    <div class="flex items-center gap-2 min-w-0">
      <SiliconIcon size={15} class="shrink-0" />
      <span class="text-xs font-medium text-[var(--text-primary)]">Setelan</span>
      {#if workspaceDisplayName}
        <span class="text-[11px] text-[var(--text-muted)]">·</span>
        <span class="text-[11px] font-sans text-[var(--text-secondary)] truncate max-w-[260px]">
          {workspaceDisplayName}
        </span>
      {/if}
    </div>

    <div class="flex items-stretch titlebar-no-drag shrink-0">
      <button
        type="button"
        onclick={() => window.api?.window?.minimize()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        aria-label="Minimize"
      >
        <Minus class="w-3.5 h-3.5 stroke-[1.8]" />
      </button>

      <button
        type="button"
        onclick={() => window.api?.window?.maximize()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        aria-label="Maximize"
      >
        {#if isMaximized}
          <Copy class="w-3 h-3 stroke-[1.8] rotate-90" />
        {:else}
          <Square class="w-3 h-3 stroke-[1.8]" />
        {/if}
      </button>

      <button
        type="button"
        onclick={handleCloseWindow}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#E06C75] hover:text-white transition-colors"
        aria-label="Close"
      >
        <X class="w-4 h-4 stroke-[1.8]" />
      </button>
    </div>
  </header>

  <div class="flex-1 min-h-0 flex">
    <aside
      class="w-[228px] shrink-0 bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col select-none"
    >
      <div class="p-3 border-b border-[var(--border-color)]/70">
        <div class="relative">
          <Search
            class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="text"
            bind:value={searchQuery}
            placeholder="Cari Pengaturan..."
            class="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
          />
          {#if searchQuery}
            <button
              type="button"
              onclick={() => (searchQuery = '')}
              aria-label="Bersihkan pencarian"
              class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X class="w-3 h-3" />
            </button>
          {/if}
        </div>
      </div>

      <nav aria-label="Kategori Setelan" class="flex-1 overflow-y-auto p-2 space-y-1">
        {#each NAV_TABS as tab (tab.id)}
          {@const IconComp = tab.icon}
          {@const hasChildren = Boolean(tab.children?.length)}
          {@const isExpanded = Boolean(expandedMenus[tab.id])}
          {@const isActive = !searchQuery.trim() && activeTab === tab.id}
          {@const isChildActive =
            !searchQuery.trim() &&
            hasChildren &&
            tab.children.some((c) => c.id === activeTab)}
          <div>
            <div
              class="relative w-full rounded-lg flex items-center transition-colors {isActive
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : isChildActive
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'}"
            >
              {#if isActive}
                <span
                  class="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[var(--accent-blue)]"
                  aria-hidden="true"
                ></span>
              {/if}
              <button
                type="button"
                onclick={() => {
                  searchQuery = ''
                  activeTab = tab.id
                }}
                class="flex-1 min-w-0 text-left px-3 py-2 flex items-center gap-2.5 focus:outline-none"
              >
                <IconComp
                  class="w-4 h-4 shrink-0 {isActive || isChildActive
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-secondary)]'}"
                />
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-medium leading-tight truncate">{tab.label}</div>
                </div>
              </button>
              {#if hasChildren}
                <button
                  type="button"
                  onclick={(e) => {
                    e.stopPropagation()
                    expandedMenus = { ...expandedMenus, [tab.id]: !isExpanded }
                  }}
                  aria-label={isExpanded ? 'Tutup submenu ' + tab.label : 'Buka submenu ' + tab.label}
                  aria-expanded={isExpanded}
                  class="mr-1.5 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isExpanded ? 'rotate-0' : '-rotate-90'}"
                  />
                </button>
              {/if}
            </div>

            {#if hasChildren && isExpanded}
              <div class="ml-4 pl-2 border-l border-[var(--border-color)]/70 space-y-0.5 mt-1">
                {#each tab.children as child (child.id)}
                  {@const ChildIcon = child.icon}
                  {@const isSubActive = !searchQuery.trim() && activeTab === child.id}
                  <button
                    type="button"
                    onclick={() => {
                      searchQuery = ''
                      activeTab = child.id
                    }}
                    class="relative w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 transition-colors focus:outline-none {isSubActive
                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/70'}"
                  >
                    {#if isSubActive}
                      <span
                        class="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[var(--accent-blue)]"
                        aria-hidden="true"
                      ></span>
                    {/if}
                    <ChildIcon
                      class="w-3.5 h-3.5 shrink-0 {isSubActive
                        ? 'text-[var(--accent-blue)]'
                        : 'text-[var(--text-secondary)]'}"
                    />
                    <div class="min-w-0 flex-1">
                      <div class="text-xs font-medium leading-tight truncate">{child.label}</div>
                    </div>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </nav>
    </aside>

    <section class="flex-1 flex flex-col min-w-0 bg-[var(--bg-primary)]">
      <div
        class="h-11 px-6 border-b border-[var(--border-color)] flex items-center justify-between shrink-0"
      >
        <h1 class="text-sm font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
          {#if searchQuery.trim()}
            <span>Hasil Pencarian Setelan</span>
          {:else}
            {@const crumbs = getHeaderBreadcrumbs(activeTab)}
            {#each crumbs as crumb, idx}
              {#if idx > 0}
                <span class="text-[var(--text-muted)] font-normal">/</span>
              {/if}
              <span class={idx < crumbs.length - 1 ? 'text-[var(--text-secondary)] font-medium' : 'text-[var(--text-primary)]'}>
                {crumb}
              </span>
            {/each}
          {/if}
        </h1>
        {#if isApplying}
          <span
            class="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30 shrink-0"
          >
            <RefreshCw class="w-3 h-3 animate-spin" />
            Menerapkan...
          </span>
        {:else if applyFeedback?.type === 'success'}
          <span
            class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--accent-green)]/12 text-[var(--accent-green)] border border-[var(--accent-green)]/30 max-w-[320px] truncate shrink-0"
            title={applyFeedback.text}
          >
            <CheckCircle2 class="w-3 h-3 shrink-0" />
            <span class="truncate">{applyFeedback.text}</span>
          </span>
        {:else if applyFeedback?.type === 'error'}
          <div class="flex items-center gap-2 shrink-0 min-w-0">
            <span
              class="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--accent-red)]/15 text-[var(--accent-red)] border border-[var(--accent-red)]/30 max-w-[280px] truncate"
              title={applyFeedback.text}
            >
              <AlertCircle class="w-3 h-3 shrink-0" />
              <span class="truncate">{applyFeedback.text}</span>
            </span>
            {#if isDirty}
              <button
                type="button"
                onclick={() => performAutoSave()}
                disabled={isApplying}
                class="px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/20 disabled:opacity-50 transition-colors shrink-0"
              >
                Coba Lagi
              </button>
            {/if}
          </div>
        {/if}
      </div>

      <div class="flex-1 overflow-y-auto px-6 py-5 space-y-7 select-text">
        {#if isLoading}
          <div class="py-12 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <RefreshCw class="w-4 h-4 animate-spin text-[var(--accent-blue)]" />
            <span>Memuat konfigurasi setelan...</span>
          </div>
        {:else if searchQuery.trim() && !hasAnySearchMatch}
          <div class="py-14 text-center space-y-1.5">
            <p class="text-sm font-medium text-[var(--text-primary)]">
              Tidak ada setelan yang cocok
            </p>
            <p class="text-xs text-[var(--text-muted)]">
              Coba kata kunci lain seperti "tema", "font", "simpan", "kursor", "roadmap", "provider", atau "skill".
            </p>
          </div>
        {:else}
          {#if (!searchQuery.trim() && activeTab === 'general') || searchMatches?.generalWorkspace || searchMatches?.generalPrefs}
            <SettingsGeneralSection
              {settings}
              {workspacePath}
              bind:workspaceNameInput
              bind:workspaceDescInput
              {searchQuery}
              {searchMatches}
            />
          {/if}

          {#if (!searchQuery.trim() && activeTab === 'appearance') || searchMatches?.appearanceTheme || searchMatches?.appearanceFont || searchMatches?.appearanceMath || searchMatches?.appearanceRoadmap || searchMatches?.appearancePractice || searchMatches?.appearanceInlineTokens || searchMatches?.appearanceCodeEditor}
            <SettingsAppearanceSection
              {settings}
              {systemFonts}
              {searchQuery}
              {searchMatches}
            />
          {/if}

          {#if (!searchQuery.trim() && (activeTab === 'editor' || activeTab === 'code-editor')) || searchMatches?.editorSettings || searchMatches?.codeEditorBehavior}
            <SettingsEditorSections
              {settings}
              showEditorSection={(!searchQuery.trim() && activeTab === 'editor') || Boolean(searchMatches?.editorSettings)}
              showCodeEditorSection={(!searchQuery.trim() && activeTab === 'code-editor') || Boolean(searchMatches?.codeEditorBehavior)}
            />
          {/if}

          {#if (!searchQuery.trim() && activeTab === 'cli-tools') || searchMatches?.cliTools}
            <CliToolsSettingsSection
              bind:cliTools={settings.cliTools}
              onFeedback={showApplyFeedback}
            />
          {/if}

          {#if isHotkeysVisible}
            <SettingsHotkeysSection
              bind:this={hotkeysSectionRef}
              {settings}
              isVisible={isHotkeysVisible}
            />
          {/if}

          {#if (!searchQuery.trim() && activeTab === 'ai') || searchMatches?.aiGeneral}
            <SettingsAiGeneralAndSkills
              {settings}
              {workspacePath}
              {skills}
              showAiGeneral={true}
              showSkills={false}
            />
          {/if}

          {#if (!searchQuery.trim() && activeTab === 'external-agents') || searchMatches?.aiAcp}
            <ExternalAgentsSettingsSection
              bind:registryUrl={settings.ai.acp.registryUrl}
              activeAgentId={settings.ai.acp.activeAgentId || null}
              {workspacePath}
              onFeedback={showApplyFeedback}
              onActiveAgentChange={(nextId) => syncActiveAcpAgentFromExternal(nextId)}
              onInstalledChange={(list) => {
                acpInstalledAgents = Array.isArray(list) ? list : []
              }}
            />
          {/if}

          {#if (!searchQuery.trim() && activeTab === 'skills') || searchMatches?.aiSkills}
            <SettingsAiGeneralAndSkills
              {settings}
              {workspacePath}
              {skills}
              showAiGeneral={false}
              showSkills={true}
              onCreateSkill={startCreateSkill}
              onEditSkill={startEditSkill}
              onResetSkill={handleResetSkill}
              onDeleteSkill={handleDeleteSkill}
              onToggleSkill={handleToggleSkill}
            />
          {/if}
        {/if}
      </div>
    </section>
  </div>
</div>

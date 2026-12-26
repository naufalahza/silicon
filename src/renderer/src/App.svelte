<script>
  import { onMount, tick } from 'svelte'
  import 'katex/dist/katex.min.css'
  import {
    ChevronRight,
    Search,
    Minus,
    Square,
    Copy,
    X,
    FolderCheck,
    Trash2,
    Menu,
    Home,
    FolderOpen,
    Plus,
    Settings,
    Plug
  } from 'lucide-svelte'
  import SiliconIcon from '$lib/components/SiliconIcon.svelte'
  import CreateWorkspaceModal from '$lib/components/CreateWorkspaceModal.svelte'
  import WorkspaceGraphView from '$lib/components/WorkspaceGraphView.svelte'
  import { createLazyViewRegistry } from '$lib/graph/workspaceLazyViews.svelte.js'
  import { setCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { setShowCodeBlockLineNumbers } from '$lib/stores/codeBlockPreferences.svelte.js'
  import { handleCopyCodeButton, toggleCodeBlockLineNumbers } from '$lib/code/codeLanguageIcons.js'
  import {
    resolveHotkeyMap,
    shouldTriggerHotkeyOnEvent,
    formatHotkeyCompact
  } from '$lib/hotkeys.js'

  let searchQuery = $state('')
  let isMaximized = $state(false)

  let recentWorkspaces = $state([])

  // 'home' | 'create-workspace' | 'workspace' | 'acp-registry'
  let activeView = $state('home')
  let activeWorkspace = $state(null)
  let isAppMenuOpen = $state(false)
  let isOtherWorkspacesMenuOpen = $state(false)
  let workspaceGraphRef = $state(null)
  let isStartupResolving = $state(true)

  let appSettings = $state(null)
  let activeNotification = $state(null)
  const lazyRegistry = createLazyViewRegistry()

  $effect(() => {
    if (activeView === 'acp-registry') {
      lazyRegistry.ensureLoaded('acpRegistry')
    }
  })

  let otherWorkspaces = $derived(
    recentWorkspaces.filter((w) => w.path !== activeWorkspace?.path)
  )

  let filteredWorkspaces = $derived(
    recentWorkspaces.filter((ws) => {
      const q = searchQuery.trim().toLowerCase()
      if (!q) return true
      return (
        ws.name.toLowerCase().includes(q) ||
        ws.path.toLowerCase().includes(q)
      )
    })
  )

  function isValidHexColor(val) {
    return /^#[0-9a-fA-F]{6}$/.test(String(val || '').trim())
  }

  function applyAppearanceTokens(appearance) {
    if (typeof document === 'undefined' || !appearance) return
    const isDark = appearance.theme !== 'atom-one-light'
    document.documentElement.classList.toggle('dark', isDark)
    const defaultMention = isDark ? '#61AFEF' : '#4078F2'
    const defaultSkill = isDark ? '#C678DD' : '#A626A4'
    document.documentElement.style.setProperty(
      '--inline-mention-color',
      isValidHexColor(appearance.mentionColor) ? appearance.mentionColor.trim() : defaultMention
    )
    document.documentElement.style.setProperty(
      '--inline-skill-color',
      isValidHexColor(appearance.skillColor) ? appearance.skillColor.trim() : defaultSkill
    )
    if (appearance.fontSans) {
      const safeFontSans = String(appearance.fontSans).replace(/['";\\]/g, '').trim()
      if (safeFontSans) {
        document.documentElement.style.setProperty(
          '--font-sans',
          `'${safeFontSans}', 'Segoe UI', 'Roboto', system-ui, -apple-system, sans-serif`
        )
      }
    }
    if (appearance.fontMono) {
      const safeFontMono = String(appearance.fontMono).replace(/['";\\]/g, '').trim()
      if (safeFontMono) {
        document.documentElement.style.setProperty(
          '--font-mono',
          `'${safeFontMono}', 'Consolas', 'Roboto Mono', monospace`
        )
      }
    }
    if (appearance.fontSize) {
      document.documentElement.style.setProperty('--ui-font-size', `${appearance.fontSize}px`)
    }
    const mathEnhance = appearance.compactInlineMathHover !== false
    setCompactInlineMathHover(mathEnhance)
    document.documentElement.dataset.mathCompactHover = mathEnhance ? 'true' : 'false'
    setShowCodeBlockLineNumbers(appearance.showCodeBlockLineNumbers === true)
  }

  async function openSettingsWindow(tab = 'general') {
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
    try {
      await window.api?.settings?.openWindow({
        workspacePath: activeView === 'workspace' && activeWorkspace ? activeWorkspace.path : null,
        workspaceName: activeView === 'workspace' && activeWorkspace ? activeWorkspace.name : null,
        tab
      })
    } catch (err) {
      showNotification('Gagal membuka setelan', err?.message || 'Tidak dapat membuka jendela setelan.')
    }
  }

  function handleSettingsApplied(payload) {
    if (payload?.appSettings) {
      appSettings = payload.appSettings
      applyAppearanceTokens(payload.appSettings.appearance)
    }
    if (payload?.workspaceSettings?.workspaceName && activeWorkspace) {
      activeWorkspace = {
        ...activeWorkspace,
        name: payload.workspaceSettings.workspaceName,
        description: payload.workspaceSettings.description ?? activeWorkspace.description
      }
    }
    if (Array.isArray(payload?.recent)) {
      recentWorkspaces = payload.recent
    }
  }

  let resolvedHotkeys = $derived(resolveHotkeyMap(appSettings))

  function handleGlobalKeydown(e) {
    if (shouldTriggerHotkeyOnEvent(e, resolvedHotkeys['open-settings'])) {
      e.preventDefault()
      openSettingsWindow('general')
    }
  }

  function handleGlobalClick(e) {
    const target = e.target
    if (!(target instanceof HTMLElement)) return
    const copyBtn = target.closest('[data-action="copy-code"]')
    if (copyBtn) {
      handleCopyCodeButton(copyBtn)
      return
    }
    const lineNumBtn = target.closest('[data-action="toggle-code-line-numbers"]')
    if (lineNumBtn) {
      toggleCodeBlockLineNumbers(lineNumBtn)
    }
  }

  function showNotification(title, subtitle) {
    activeNotification = { title, subtitle }
    setTimeout(() => {
      if (activeNotification?.title === title) {
        activeNotification = null
      }
    }, 5000)
  }

  function enterWorkspaceGraphView(workspaceObj) {
    if (!workspaceObj) return
    activeWorkspace = workspaceObj
    activeView = 'workspace'
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
    window.api?.workspace?.setActive({
      path: workspaceObj.path,
      name: workspaceObj.name
    })
  }

  async function flushCurrentWorkspaceBeforeLeave() {
    try {
      await workspaceGraphRef?.flushSessionState?.()
    } catch {
      // Abaikan kegagalan flush sebelum pindah tampilan
    }
  }

  async function handleWindowClose() {
    await flushCurrentWorkspaceBeforeLeave()
    window.api?.window?.close()
  }

  async function returnToWorkspaceHome() {
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
    await flushCurrentWorkspaceBeforeLeave()
    activeWorkspace = null
    activeView = 'home'
    window.api?.workspace?.setActive(null)
  }

  async function openNewWorkspaceView() {
    await flushCurrentWorkspaceBeforeLeave()
    activeView = 'create-workspace'
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
  }

  async function handleOpenExistingFolder() {
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
    try {
      const res = await window.api?.workspace?.openDialog()
      if (res && res.workspace) {
        await flushCurrentWorkspaceBeforeLeave()
        recentWorkspaces = res.recent || recentWorkspaces
        enterWorkspaceGraphView(res.workspace)
      }
    } catch (err) {
      showNotification('Gagal membuka folder', err?.message || 'Terjadi kesalahan.')
    }
  }

  async function handleSelectWorkspaceItem(ws) {
    if (!ws?.path) return
    try {
      const res = await window.api?.workspace?.openPath(ws.path)
      if (res && res.workspace) {
        await flushCurrentWorkspaceBeforeLeave()
        recentWorkspaces = res.recent || recentWorkspaces
        enterWorkspaceGraphView(res.workspace)
      }
    } catch (err) {
      showNotification('Gagal membuka workspace', err?.message || 'Direktori tidak dapat diakses.')
    }
  }

  async function handleRemoveRecent(e, wsPath) {
    e.stopPropagation()
    try {
      const updated = await window.api?.workspace?.removeRecent(wsPath)
      if (Array.isArray(updated)) {
        recentWorkspaces = updated
      } else {
        recentWorkspaces = recentWorkspaces.filter((w) => w.path !== wsPath)
      }
    } catch {
      recentWorkspaces = recentWorkspaces.filter((w) => w.path !== wsPath)
    }
  }

  function handleWorkspaceCreated(result) {
    if (result?.recent) {
      recentWorkspaces = result.recent
    }
    if (result?.workspace) {
      enterWorkspaceGraphView(result.workspace)
    }
  }

  onMount(() => {
    let destroyed = false
    let unsubMax = null
    let unsubSettings = null
    let unsubOpenRegistry = null
    let unsubOpenSkillTab = null

    try {
      unsubMax = window.api?.window?.onMaximizedChanged?.((val) => {
        isMaximized = val
      })
    } catch {
      // Abaikan bila bukan di Electron
    }

    try {
      unsubSettings = window.api?.settings?.onApplied?.((payload) => {
        handleSettingsApplied(payload)
      })
    } catch {
      // Abaikan bila bukan di Electron
    }

    try {
      unsubOpenRegistry = window.api?.acp?.onOpenRegistryTab?.(() => {
        isStartupResolving = false
        isAppMenuOpen = false
        if (activeView === 'workspace' && activeWorkspace) {
          workspaceGraphRef?.openAcpRegistryTab?.()
        } else {
          activeView = 'acp-registry'
        }
      })
    } catch {
      // Abaikan bila bukan di Electron
    }

    try {
      unsubOpenSkillTab = window.api?.settings?.onOpenSkillTab?.(async (payload) => {
        if (destroyed || !payload?.skillId || !payload?.workspacePath) return
        isStartupResolving = false
        isAppMenuOpen = false
        if (activeWorkspace?.path !== payload.workspacePath) {
          try {
            const res = await window.api?.workspace?.openPath(payload.workspacePath)
            if (destroyed) return
            if (res?.workspace) {
              recentWorkspaces = res.recent || recentWorkspaces
              enterWorkspaceGraphView(res.workspace)
              await tick()
            }
          } catch {
            return
          }
        } else if (activeView !== 'workspace') {
          activeView = 'workspace'
          await tick()
        }
        if (!destroyed) {
          workspaceGraphRef?.openSkillTab?.(payload)
        }
      })
    } catch {
      // Abaikan bila bukan di Electron
    }

    ;(async () => {
      try {
        const loaded = await window.api?.settings?.load(null)
        if (destroyed) return
        if (loaded?.appSettings) {
          appSettings = loaded.appSettings
          applyAppearanceTokens(loaded.appSettings.appearance)
        }
      } catch {
        // Abaikan bila di luar Electron
      }

      try {
        const recent = await window.api?.workspace?.listRecent()
        if (destroyed) return
        if (Array.isArray(recent)) {
          recentWorkspaces = recent
        }
      } catch {
        // Fallback bila di luar Electron
      }

      try {
        const lastOpened = await window.api?.workspace?.openLast?.()
        if (destroyed) return
        if (lastOpened?.workspace) {
          recentWorkspaces = lastOpened.recent || recentWorkspaces
          enterWorkspaceGraphView(lastOpened.workspace)
        }
      } catch {
        // Fallback ke halaman daftar workspace bila membuka workspace terakhir gagal
      } finally {
        if (!destroyed) {
          isStartupResolving = false
        }
      }

      try {
        const maxState = (await window.api?.window?.isMaximized()) || false
        if (!destroyed) {
          isMaximized = maxState
        }
      } catch {
        // Abaikan bila bukan di Electron
      }
    })()

    return () => {
      destroyed = true
      unsubMax?.()
      unsubSettings?.()
      unsubOpenRegistry?.()
      unsubOpenSkillTab?.()
    }
  })
</script>

<svelte:window onkeydown={handleGlobalKeydown} onclick={handleGlobalClick} />

<div class="h-screen w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans select-none">
  <header
    class="h-8 w-full flex items-stretch justify-between pl-2.5 pr-0 titlebar-drag shrink-0 {activeView ===
    'workspace'
      ? 'bg-[var(--bg-secondary)] border-b border-[var(--border-color)]'
      : ''}"
  >
    <div class="flex items-center gap-2 titlebar-no-drag relative">
      {#if activeView === 'workspace' && activeWorkspace}
        <button
          type="button"
          onclick={() => {
            isAppMenuOpen = !isAppMenuOpen
            isOtherWorkspacesMenuOpen = false
          }}
          class="w-6 h-6 rounded flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          aria-label="Menu Workspace"
          title="Menu Workspace"
        >
          <Menu class="w-3.5 h-3.5 stroke-[2]" />
        </button>

        <SiliconIcon size={15} class="shrink-0" />

        <span class="text-xs font-sans font-medium text-[var(--text-primary)] truncate max-w-[320px]">
          {activeWorkspace.name}
        </span>

        {#if isAppMenuOpen}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            onclick={() => {
              isAppMenuOpen = false
              isOtherWorkspacesMenuOpen = false
            }}
            class="fixed inset-0 z-40"
          ></div>
          <div
            class="absolute left-0 top-full mt-1 w-60 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-50"
          >
            <button
              type="button"
              onmouseenter={() => (isOtherWorkspacesMenuOpen = false)}
              onclick={returnToWorkspaceHome}
              class="w-full px-2.5 py-1 text-left text-[11px] font-sans flex items-center gap-2 whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Home class="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
              <span>Kembali ke Daftar Workspace</span>
            </button>
            <button
              type="button"
              onmouseenter={() => (isOtherWorkspacesMenuOpen = false)}
              onclick={openNewWorkspaceView}
              class="w-full px-2.5 py-1 text-left text-[11px] font-sans flex items-center gap-2 whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Plus class="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
              <span>Workspace Baru...</span>
            </button>
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div
              class="relative"
              onmouseenter={() => (isOtherWorkspacesMenuOpen = true)}
              onmouseleave={() => (isOtherWorkspacesMenuOpen = false)}
            >
              <button
                type="button"
                onclick={() => (isOtherWorkspacesMenuOpen = !isOtherWorkspacesMenuOpen)}
                class="w-full px-2.5 py-1 text-left text-[11px] font-sans flex items-center justify-between gap-2 whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors {isOtherWorkspacesMenuOpen ? 'bg-[var(--bg-hover)]' : ''}"
              >
                <span class="flex items-center gap-2 min-w-0">
                  <FolderOpen class="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
                  <span class="truncate">Buka Workspace Lain...</span>
                </span>
                <ChevronRight class="w-3 h-3 text-[var(--text-muted)] shrink-0" />
              </button>

              {#if isOtherWorkspacesMenuOpen}
                <div class="absolute left-full top-0 pl-1 z-50">
                  <div class="w-64 max-h-72 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl">
                    {#if otherWorkspaces.length > 0}
                      {#each otherWorkspaces as ws (ws.path)}
                        <button
                          type="button"
                          onclick={() => handleSelectWorkspaceItem(ws)}
                          title={ws.path}
                          class="w-full px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors flex flex-col gap-0.5"
                        >
                          <span class="text-[11px] font-sans font-medium text-[var(--text-primary)] truncate">
                            {ws.name}
                          </span>
                          <span class="text-[10px] font-sans text-[var(--text-muted)] truncate">
                            {ws.path}
                          </span>
                        </button>
                      {/each}
                      <div class="my-1 border-t border-[var(--border-color)]/70"></div>
                    {/if}
                    <button
                      type="button"
                      onclick={handleOpenExistingFolder}
                      class="w-full px-2.5 py-1.5 text-left text-[11px] font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <FolderOpen class="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
                      <span>Pilih Folder Lain...</span>
                    </button>
                  </div>
                </div>
              {/if}
            </div>
            <div class="my-0.5 border-t border-[var(--border-color)]/70"></div>
            <button
              type="button"
              onmouseenter={() => (isOtherWorkspacesMenuOpen = false)}
              onclick={() => openSettingsWindow('general')}
              class="w-full px-2.5 py-1 text-left text-[11px] font-sans flex items-center justify-between gap-2 whitespace-nowrap text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span class="flex items-center gap-2">
                <Settings class="w-3 h-3 text-[var(--text-secondary)] shrink-0" />
                <span>Setelan...</span>
              </span>
              {#if resolvedHotkeys['open-settings']}
                <span class="text-[10px] font-sans text-[var(--text-muted)]">
                  {formatHotkeyCompact(resolvedHotkeys['open-settings'])}
                </span>
              {/if}
            </button>
          </div>
        {/if}
      {:else}
        <div class="flex items-center gap-1.5 pl-0.5">
          <SiliconIcon size={15} class="shrink-0" />
          <span class="text-xs font-sans font-semibold tracking-tight text-[var(--text-secondary)]">
            Silicon
          </span>
        </div>
      {/if}
    </div>

    <div class="flex items-stretch titlebar-no-drag">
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
        onclick={handleWindowClose}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#E06C75] hover:text-white transition-colors"
        aria-label="Close"
      >
        <X class="w-4 h-4 stroke-[1.8]" />
      </button>
    </div>
  </header>

  {#if activeView === 'workspace' && activeWorkspace}
    <main class="flex-1 overflow-hidden flex">
      <WorkspaceGraphView
        bind:this={workspaceGraphRef}
        workspace={activeWorkspace}
        {appSettings}
        onNotify={showNotification}
        onOpenSettings={(tab = 'general') => openSettingsWindow(tab)}
      />
    </main>
  {:else if activeView === 'acp-registry'}
    <main class="flex-1 overflow-hidden flex flex-col bg-[var(--bg-primary)]">
      <div
        role="tablist"
        aria-label="Tab Utama"
        class="h-9 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] flex items-stretch shrink-0 select-none"
      >
        <div
          role="tab"
          aria-selected="true"
          class="inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans font-medium text-[var(--text-primary)] border-t-2 border-t-[var(--accent-blue)]"
        >
          <Plug class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
          <span>ACP Registry</span>
          <button
            type="button"
            onclick={() => (activeView = activeWorkspace ? 'workspace' : 'home')}
            title="Tutup tab ACP Registry"
            aria-label="Tutup tab ACP Registry"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      </div>
      {#if lazyRegistry.views.acpRegistry}
        {@const AcpRegistryView = lazyRegistry.views.acpRegistry}
        <AcpRegistryView
          registryUrl={appSettings?.ai?.acp?.registryUrl || 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'}
          onOpenSettings={(tab = 'external-agents') => openSettingsWindow(tab)}
          onNotify={showNotification}
        />
      {:else if lazyRegistry.errors.acpRegistry}
        <div class="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <p class="text-sm text-[var(--accent-red)]">{lazyRegistry.errors.acpRegistry}</p>
          <button
            type="button"
            onclick={() => lazyRegistry.ensureLoaded('acpRegistry')}
            class="px-3 py-1.5 text-xs font-medium rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      {:else}
        <div class="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
          Memuat ACP Registry...
        </div>
      {/if}
    </main>
  {:else if isStartupResolving && activeView === 'home'}
    <main class="flex-1 overflow-hidden bg-[var(--bg-primary)]"></main>
  {:else}
    <main class="flex-1 overflow-y-auto px-10 py-8 flex flex-col items-center">
      {#if activeView === 'create-workspace'}
        <CreateWorkspaceModal
          onBack={() => {
            activeWorkspace = null
            activeView = 'home'
            window.api?.workspace?.setActive(null)
          }}
          onCreated={handleWorkspaceCreated}
        />
      {:else}
        <div class="w-full max-w-[920px] flex flex-col">
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-5">
            <div class="relative w-full sm:max-w-[440px]">
              <Search
                class="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                bind:value={searchQuery}
                placeholder="Cari Workspace"
                class="w-full pl-9 pr-3.5 py-2 text-xs font-sans rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
              />
            </div>

            <div class="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                type="button"
                onclick={openNewWorkspaceView}
                class="px-4 py-2 text-xs font-sans font-medium rounded-lg bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
              >
                Workspace Baru
              </button>

              <button
                type="button"
                onclick={handleOpenExistingFolder}
                class="px-4 py-2 text-xs font-sans font-medium rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Buka
              </button>

              <button
                type="button"
                onclick={() => openSettingsWindow('general')}
                title="Buka Setelan Aplikasi"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-sans font-medium rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Settings class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Setelan</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col space-y-1">
            {#if recentWorkspaces.length === 0}
              <div class="py-10 text-center text-xs font-sans text-[var(--text-muted)]">
                Workspace Kosong
              </div>
            {:else if filteredWorkspaces.length === 0}
              <div class="py-10 text-center text-xs font-sans text-[var(--text-muted)]">
                Tidak ada workspace yang cocok dengan pencarian "{searchQuery}".
              </div>
            {:else}
              {#each filteredWorkspaces as ws (ws.path)}
                <div
                  role="button"
                  tabindex="0"
                  onclick={() => handleSelectWorkspaceItem(ws)}
                  onkeydown={(e) => e.key === 'Enter' && handleSelectWorkspaceItem(ws)}
                  class="group flex items-center justify-between py-2.5 px-3 -mx-3 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                >
                  <div class="flex flex-col min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-sans text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors truncate">
                        {ws.name}
                      </span>
                    </div>
                    <span class="font-sans text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                      {ws.path}
                    </span>
                  </div>

                  <button
                    type="button"
                    onclick={(e) => handleRemoveRecent(e, ws.path)}
                    class="opacity-0 group-hover:opacity-100 p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)] transition-all shrink-0"
                    title="Hapus dari daftar riwayat"
                    aria-label="Hapus dari daftar riwayat"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              {/each}
            {/if}
          </div>
        </div>
      {/if}
    </main>
  {/if}

  {#if activeNotification}
    <div
      class="fixed bottom-5 right-5 z-40 max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 shadow-xl flex items-start gap-3 font-sans"
    >
      <FolderCheck class="w-4 h-4 text-[var(--accent-green)] shrink-0 mt-0.5" />
      <div class="flex-1 min-w-0">
        <p class="text-xs font-medium text-[var(--text-primary)]">
          {activeNotification.title}
        </p>
        <p class="text-[11px] font-sans text-[var(--text-secondary)] break-all mt-0.5">
          {activeNotification.subtitle}
        </p>
      </div>
      <button
        type="button"
        onclick={() => (activeNotification = null)}
        class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        aria-label="Tutup notifikasi"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  {/if}
</div>

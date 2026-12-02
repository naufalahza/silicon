<script>
  import { onMount, tick } from 'svelte'
  import 'katex/dist/katex.min.css'
  import {
    ChevronDown,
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
  import TemplateIcon from '$lib/components/TemplateIcon.svelte'
  import CreateWorkspaceModal from '$lib/components/CreateWorkspaceModal.svelte'
  import WorkspaceGraphView from '$lib/components/WorkspaceGraphView.svelte'
  import AcpRegistryView from '$lib/components/AcpRegistryView.svelte'
  import { setCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import {
    resolveHotkeyMap,
    shouldTriggerHotkeyOnEvent,
    formatHotkeyCompact
  } from '$lib/hotkeys.js'

  const TEMPLATES = [
    {
      id: 'backend-engineer',
      title: 'Backend Engineer',
      description: 'Arsitektur server, perancangan API, dan sistem basis data terdistribusi.'
    },
    {
      id: 'devops',
      title: 'DevOps',
      description: 'Otomasi pipeline CI/CD, orkestrasi kontainer, dan observabilitas infrastruktur.'
    },
    {
      id: 'quantitative-developer',
      title: 'Quantitative Developer',
      description: 'Pemodelan matematis, struktur data algoritmik, dan komputasi latensi rendah.'
    },
    {
      id: 'ai-engineer',
      title: 'AI Engineer',
      description: 'Rekayasa sistem cerdas, evaluasi model pembelajaran mesin, dan orkestrasi agen.'
    }
  ]

  let isTemplateExpanded = $state(true)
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
  let selectedTemplateForCreate = $state(null)
  let activeNotification = $state(null)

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
      document.documentElement.style.setProperty(
        '--font-sans',
        `'${appearance.fontSans}', 'Roboto', system-ui, -apple-system, sans-serif`
      )
    }
    if (appearance.fontMono) {
      document.documentElement.style.setProperty(
        '--font-mono',
        `'${appearance.fontMono}', 'Roboto Mono', 'Cascadia Code', Consolas, monospace`
      )
    }
    if (appearance.fontSize) {
      document.documentElement.style.setProperty('--ui-font-size', `${appearance.fontSize}px`)
    }
    const mathEnhance = appearance.compactInlineMathHover !== false
    setCompactInlineMathHover(mathEnhance)
    document.documentElement.dataset.mathCompactHover = mathEnhance ? 'true' : 'false'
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
      const codeBlock = copyBtn.closest('.wysiwyg-code-block')
      const codeText = codeBlock?.querySelector('pre code')?.textContent || ''
      navigator.clipboard?.writeText(codeText)
      copyBtn.textContent = 'Tersalin'
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = 'Salin'
      }, 1300)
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

  async function returnToWorkspaceHome() {
    isAppMenuOpen = false
    isOtherWorkspacesMenuOpen = false
    await flushCurrentWorkspaceBeforeLeave()
    activeWorkspace = null
    activeView = 'home'
    window.api?.workspace?.setActive(null)
  }

  async function openNewWorkspaceView(template = null) {
    await flushCurrentWorkspaceBeforeLeave()
    selectedTemplateForCreate = template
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
    let unsubMax = null
    let unsubSettings = null
    let unsubOpenRegistry = null
    let unsubOpenSkillTab = null

    ;(async () => {
      try {
        const loaded = await window.api?.settings?.load(null)
        if (loaded?.appSettings) {
          appSettings = loaded.appSettings
          applyAppearanceTokens(loaded.appSettings.appearance)
        }
      } catch {
        // Abaikan bila di luar Electron
      }

      try {
        const recent = await window.api?.workspace?.listRecent()
        if (Array.isArray(recent)) {
          recentWorkspaces = recent
        }
      } catch {
        // Fallback bila di luar Electron
      }

      try {
        const lastOpened = await window.api?.workspace?.openLast?.()
        if (lastOpened?.workspace) {
          recentWorkspaces = lastOpened.recent || recentWorkspaces
          enterWorkspaceGraphView(lastOpened.workspace)
        }
      } catch {
        // Fallback ke halaman daftar workspace bila membuka workspace terakhir gagal
      } finally {
        isStartupResolving = false
      }

      try {
        isMaximized = (await window.api?.window?.isMaximized()) || false
        unsubMax = window.api?.window?.onMaximizedChanged((val) => {
          isMaximized = val
        })
      } catch {
        // Abaikan bila bukan di Electron
      }

      try {
        unsubSettings = window.api?.settings?.onApplied((payload) => {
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
          if (!payload?.skillId || !payload?.workspacePath) return
          isStartupResolving = false
          isAppMenuOpen = false
          if (activeWorkspace?.path !== payload.workspacePath) {
            try {
              const res = await window.api?.workspace?.openPath(payload.workspacePath)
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
          workspaceGraphRef?.openSkillTab?.(payload)
        })
      } catch {
        // Abaikan bila bukan di Electron
      }
    })()

    return () => {
      unsubMax?.()
      unsubSettings?.()
      unsubOpenRegistry?.()
      unsubOpenSkillTab?.()
    }
  })
</script>

<svelte:window onkeydown={handleGlobalKeydown} onclick={handleGlobalClick} />

<div class="h-screen w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] font-sans select-none">
  <!-- Top Window Bar: Flush to top-right corner (Fitts's Law overshoot friendly) -->
  <header
    class="h-8 w-full flex items-stretch justify-between pl-2.5 pr-0 titlebar-drag shrink-0 {activeView ===
    'workspace'
      ? 'bg-[var(--bg-secondary)] border-b border-[var(--border-color)]'
      : ''}"
  >
    <!-- Left Section: Hamburger Menu & Nama Workspace saat di halaman Graph View -->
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

        <span class="text-xs font-mono font-medium text-[var(--text-primary)] truncate max-w-[320px]">
          {activeWorkspace.name}
        </span>

        {#if activeWorkspace.templateName}
          <span class="text-[10px] font-sans font-medium px-1.5 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]">
            {activeWorkspace.templateName}
          </span>
        {/if}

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
              onclick={() => openNewWorkspaceView(null)}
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
                          <span class="text-[10px] font-mono text-[var(--text-muted)] truncate">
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
                <span class="text-[10px] font-mono text-[var(--text-muted)]">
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
      <!-- Minimize -->
      <button
        type="button"
        onclick={() => window.api?.window?.minimize()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        aria-label="Minimize"
      >
        <Minus class="w-3.5 h-3.5 stroke-[1.8]" />
      </button>

      <!-- Maximize / Restore -->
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

      <!-- Close (Flush right & top edge for cursor overshoot) -->
      <button
        type="button"
        onclick={() => window.api?.window?.close()}
        class="w-11 h-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#E06C75] hover:text-white transition-colors"
        aria-label="Close"
      >
        <X class="w-4 h-4 stroke-[1.8]" />
      </button>
    </div>
  </header>

  <!-- Main Content Area -->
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
      <AcpRegistryView
        registryUrl={appSettings?.ai?.acp?.registryUrl || 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'}
        onOpenSettings={(tab = 'external-agents') => openSettingsWindow(tab)}
        onNotify={showNotification}
      />
    </main>
  {:else if isStartupResolving && activeView === 'home'}
    <main class="flex-1 overflow-hidden bg-[var(--bg-primary)]"></main>
  {:else}
    <main class="flex-1 overflow-y-auto px-10 py-8 flex flex-col items-center">
      {#if activeView === 'create-workspace'}
        <CreateWorkspaceModal
          initialTemplate={selectedTemplateForCreate}
          onBack={() => {
            activeWorkspace = null
            selectedTemplateForCreate = null
            activeView = 'home'
            window.api?.workspace?.setActive(null)
          }}
          onCreated={handleWorkspaceCreated}
        />
      {:else}
        <div class="w-full max-w-[920px] flex flex-col">
          <!-- Collapsible "Jelajahi Template" Section -->
          <div class="mb-4">
            <button
              type="button"
              onclick={() => (isTemplateExpanded = !isTemplateExpanded)}
              class="group inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
            >
              <ChevronDown
                class="w-4 h-4 transition-transform duration-200 {isTemplateExpanded
                  ? 'rotate-0'
                  : '-rotate-90'}"
              />
              <span class="text-sm font-medium text-[var(--text-primary)]">Jelajahi Template</span>
            </button>
          </div>

          {#if isTemplateExpanded}
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
              {#each TEMPLATES as tpl (tpl.id)}
                <button
                  type="button"
                  onclick={() => openNewWorkspaceView(tpl)}
                  class="group text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 p-4 flex flex-col justify-between transition-all duration-150 focus:outline-none focus:ring-1 focus:ring-[var(--accent-blue)]"
                >
                  <!-- Template Career Visual Emblem -->
                  <div class="mb-4">
                    <TemplateIcon type={tpl.id} />
                  </div>

                  <!-- Card Text Content (Sans Serif) -->
                  <div>
                    <h2 class="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors mb-1">
                      {tpl.title}
                    </h2>
                    <p class="text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-2">
                      {tpl.description}
                    </p>
                  </div>
                </button>
              {/each}
            </div>
          {/if}

          <!-- Search Bar & Workspace Actions Row -->
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-5">
            <!-- Cari Workspace -->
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

            <!-- Tombol Aksi: Workspace Baru & Buka -->
            <div class="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                type="button"
                onclick={() => openNewWorkspaceView(null)}
                class="px-4 py-2 text-xs font-sans font-medium rounded-lg bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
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

          <!-- Recent Workspaces List (Tanpa Garis Perbatasan / Divider) -->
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
                      {#if ws.templateName}
                        <span class="text-[11px] font-sans font-medium px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]">
                          {ws.templateName}
                        </span>
                      {/if}
                    </div>
                    <!-- Hanya path yang menggunakan font monospace -->
                    <span class="font-mono text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                      {ws.path}
                    </span>
                  </div>

                  <button
                    type="button"
                    onclick={(e) => handleRemoveRecent(e, ws.path)}
                    class="opacity-0 group-hover:opacity-100 p-1.5 rounded-md text-[var(--text-muted)] hover:text-[#E06C75] hover:bg-[var(--bg-hover)] transition-all shrink-0"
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

  <!-- Toast Notification -->
  {#if activeNotification}
    <div
      class="fixed bottom-5 right-5 z-40 max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 shadow-xl flex items-start gap-3 font-sans"
    >
      <FolderCheck class="w-4 h-4 text-[var(--accent-green)] shrink-0 mt-0.5" />
      <div class="flex-1 min-w-0">
        <p class="text-xs font-medium text-[var(--text-primary)]">
          {activeNotification.title}
        </p>
        <p class="text-[11px] font-mono text-[var(--text-secondary)] break-all mt-0.5">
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

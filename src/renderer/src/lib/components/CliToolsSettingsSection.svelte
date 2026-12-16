<script>
  import { onMount, untrack } from 'svelte'
  import {
    Terminal,
    RefreshCw,
    CheckCircle2,
    AlertCircle,
    Loader2,
    FolderOpen,
    Play,
    RotateCcw,
    Plus,
    Trash2,
    ChevronDown,
    ChevronRight,
    SlidersHorizontal,
    GitBranch,
    Package,
    Box
  } from 'lucide-svelte'
  import ProgrammingLanguageIcon from './ProgrammingLanguageIcon.svelte'
  import LanguageExecutionSettings, {
    formatLanguageExecutionBadge
  } from './LanguageExecutionSettings.svelte'

  let {
    cliTools = $bindable({ overrides: {}, customTools: [] }),
    onFeedback = () => {}
  } = $props()

  let detectedTools = $state([])
  let detectedPlatform = $state('win32')
  let isScanning = $state(false)
  let scanError = $state('')
  let activeCategory = $state('all')
  let expandedToolIds = $state({})
  let probingToolId = $state(null)
  let probeResults = $state({})

  let isAddCustomOpen = $state(false)
  let newToolName = $state('')
  let newToolCommand = $state('')
  let newToolProbeArgs = $state('--version')
  let isProbingNewTool = $state(false)
  let newToolProbeResult = $state(null)

  let detectSeq = 0

  let languageTools = $derived(detectedTools.filter((t) => t.category === 'language'))
  let systemCliTools = $derived(detectedTools.filter((t) => t.category === 'cli'))
  let customDetectedTools = $derived(detectedTools.filter((t) => t.category === 'custom'))

  let availableLanguageCount = $derived(
    languageTools.filter((t) => t.status === 'available').length
  )
  let availableSystemCliCount = $derived(
    systemCliTools.filter((t) => t.status === 'available').length
  )

  let showLanguages = $derived(activeCategory === 'all' || activeCategory === 'language')
  let showSystemCli = $derived(activeCategory === 'all' || activeCategory === 'cli')
  let showCustomTools = $derived(activeCategory === 'all' || activeCategory === 'custom')

  function ensureCliToolsShape() {
    if (!cliTools || typeof cliTools !== 'object') {
      cliTools = { overrides: {}, customTools: [] }
      return
    }
    if (!cliTools.overrides || typeof cliTools.overrides !== 'object') {
      cliTools = { ...cliTools, overrides: {} }
    }
    if (!Array.isArray(cliTools.customTools)) {
      cliTools = { ...cliTools, customTools: [] }
    }
  }

  function getOverride(toolId) {
    return cliTools?.overrides?.[toolId] || { enabled: true, command: '', execution: null }
  }

  function updateOverride(toolId, patch) {
    ensureCliToolsShape()
    const prev = getOverride(toolId)
    const nextEnabled = patch.enabled !== undefined ? Boolean(patch.enabled) : prev.enabled !== false
    const nextCommand = patch.command !== undefined ? String(patch.command) : prev.command || ''
    const nextExecution =
      patch.execution !== undefined ? patch.execution : prev.execution || null

    const nextEntry = nextExecution
      ? { enabled: nextEnabled, command: nextCommand, execution: nextExecution }
      : { enabled: nextEnabled, command: nextCommand }

    const nextOverrides = { ...(cliTools.overrides || {}) }
    if (nextEntry.enabled && !nextEntry.command.trim() && !nextExecution) {
      delete nextOverrides[toolId]
    } else {
      nextOverrides[toolId] = nextEntry
    }
    cliTools = {
      ...cliTools,
      overrides: nextOverrides
    }
  }

  function toggleExpand(toolId) {
    expandedToolIds = {
      ...expandedToolIds,
      [toolId]: !expandedToolIds[toolId]
    }
  }

  function getStatusMeta(tool) {
    if (tool.status === 'disabled') {
      return {
        label: 'Dinonaktifkan',
        colorVar: 'var(--text-muted)'
      }
    }
    if (tool.status === 'available') {
      return {
        label: 'Terdeteksi',
        colorVar: 'var(--accent-green)'
      }
    }
    return {
      label: 'Tidak Ditemukan',
      colorVar: 'var(--accent-yellow)'
    }
  }

  function getCliIcon(iconKey) {
    if (iconKey === 'git') return GitBranch
    if (iconKey === 'npm' || iconKey === 'uv') return Package
    if (iconKey === 'docker') return Box
    return Terminal
  }

  async function scanTools(forceRefresh = false, showToast = false) {
    if (!window.api?.system?.detectCliTools) return
    const reqId = ++detectSeq
    isScanning = true
    scanError = ''

    try {
      const snapshot = $state.snapshot(cliTools)
      const res = await window.api.system.detectCliTools({
        forceRefresh,
        cliToolsSettings: snapshot
      })
      if (reqId !== detectSeq) return
      detectedTools = Array.isArray(res?.tools) ? res.tools : []
      if (res?.platform) detectedPlatform = res.platform
      if (showToast) {
        onFeedback('success', 'Pemindaian bahasa pemrograman dan tool CLI selesai.')
      }
    } catch (error) {
      if (reqId !== detectSeq) return
      scanError = error?.message || 'Gagal memindai bahasa pemrograman dan tool CLI.'
    } finally {
      if (reqId === detectSeq) {
        isScanning = false
      }
    }
  }

  async function handlePickExecutable(toolId) {
    if (!window.api?.system?.pickCliExecutable) return
    try {
      const picked = await window.api.system.pickCliExecutable()
      if (!picked) return
      updateOverride(toolId, { command: picked })
      await handleProbeBuiltIn(toolId, picked)
    } catch {
      onFeedback('error', 'Gagal membuka dialog pemilihan berkas.')
    }
  }

  async function handleProbeBuiltIn(toolId, explicitCommand = null) {
    if (!window.api?.system?.probeCliCommand) return
    const cmd = explicitCommand !== null ? explicitCommand : getOverride(toolId).command
    const trimmed = String(cmd || '').trim()
    if (!trimmed) {
      await scanTools(true, false)
      return
    }
    probingToolId = toolId
    try {
      const res = await window.api.system.probeCliCommand({
        command: trimmed,
        toolId
      })
      probeResults = { ...probeResults, [toolId]: res }
      await scanTools(true, false)
    } catch (error) {
      probeResults = {
        ...probeResults,
        [toolId]: {
          ok: false,
          error: error?.message || 'Gagal memeriksa perintah.'
        }
      }
    } finally {
      if (probingToolId === toolId) {
        probingToolId = null
      }
    }
  }

  async function handleSelectCandidate(toolId, candidateCmd) {
    const currentCmd = getOverride(toolId).command.trim()
    const nextCmd = currentCmd === candidateCmd ? '' : candidateCmd
    updateOverride(toolId, { command: nextCmd, enabled: true })
    probeResults = { ...probeResults, [toolId]: null }
    await scanTools(true, false)
  }

  async function handleResetBuiltIn(toolId) {
    updateOverride(toolId, { command: '', enabled: true })
    probeResults = { ...probeResults, [toolId]: null }
    await scanTools(true, false)
  }

  async function handleToggleBuiltIn(toolId, nextEnabled) {
    updateOverride(toolId, { enabled: nextEnabled })
    await scanTools(true, false)
  }

  async function handlePickNewCustomExecutable() {
    if (!window.api?.system?.pickCliExecutable) return
    try {
      const picked = await window.api.system.pickCliExecutable()
      if (picked) {
        newToolCommand = picked
        newToolProbeResult = null
      }
    } catch {
      onFeedback('error', 'Gagal membuka dialog pemilihan berkas.')
    }
  }

  async function handleProbeNewCustomTool() {
    if (!window.api?.system?.probeCliCommand) return
    const cmd = newToolCommand.trim()
    if (!cmd) {
      newToolProbeResult = { ok: false, error: 'Masukkan perintah atau path terlebih dahulu.' }
      return
    }
    isProbingNewTool = true
    try {
      newToolProbeResult = await window.api.system.probeCliCommand({
        command: cmd,
        probeArgs: newToolProbeArgs.trim() || '--version'
      })
    } catch (error) {
      newToolProbeResult = { ok: false, error: error?.message || 'Gagal memeriksa perintah.' }
    } finally {
      isProbingNewTool = false
    }
  }

  async function handleAddCustomTool() {
    const name = newToolName.trim()
    const command = newToolCommand.trim()
    if (!name || !command) {
      onFeedback('error', 'Nama tool dan perintah executable wajib diisi.')
      return
    }
    ensureCliToolsShape()
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
    const id = `custom-${slug || 'tool'}-${Date.now().toString(36).slice(-4)}`
    const probeArgs = newToolProbeArgs
      .trim()
      .split(/\s+/)
      .filter(Boolean)

    cliTools = {
      ...cliTools,
      customTools: [
        ...(cliTools.customTools || []),
        {
          id,
          name,
          command,
          probeArgs: probeArgs.length > 0 ? probeArgs : ['--version'],
          enabled: true
        }
      ]
    }
    newToolName = ''
    newToolCommand = ''
    newToolProbeArgs = '--version'
    newToolProbeResult = null
    isAddCustomOpen = false
    await scanTools(true, false)
  }

  async function handleToggleCustomTool(toolId, nextEnabled) {
    ensureCliToolsShape()
    cliTools = {
      ...cliTools,
      customTools: (cliTools.customTools || []).map((item) =>
        item.id === toolId ? { ...item, enabled: nextEnabled } : item
      )
    }
    await scanTools(true, false)
  }

  async function handleDeleteCustomTool(toolId) {
    ensureCliToolsShape()
    cliTools = {
      ...cliTools,
      customTools: (cliTools.customTools || []).filter((item) => item.id !== toolId)
    }
    await scanTools(true, false)
  }

  onMount(() => {
    untrack(() => {
      ensureCliToolsShape()
      scanTools(false, false)
    })
  })
</script>

<section class="space-y-5">
  <header class="flex flex-wrap items-start justify-between gap-3">
    <div class="space-y-1">
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Bahasa Pemrograman & Tool CLI
      </h2>
      <p class="text-xs text-[var(--text-muted)] max-w-2xl">
        Deteksi otomatis compiler, runtime bahasa pemrograman, dan utilitas CLI di sistem Anda.
        Anda dapat memilih perintah kandidat (mis. <code class="font-mono">py</code> vs
        <code class="font-mono">python3</code>, <code class="font-mono">gcc</code> vs
        <code class="font-mono">clang</code>) atau menetapkan path executable secara manual.
      </p>
    </div>

    <button
      type="button"
      onclick={() => scanTools(true, true)}
      disabled={isScanning}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors shrink-0"
    >
      <RefreshCw class="w-3.5 h-3.5 {isScanning ? 'animate-spin' : ''}" />
      <span>{isScanning ? 'Memindai...' : 'Pindai Ulang'}</span>
    </button>
  </header>

  <div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
      >
        <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)]" />
        <span>Bahasa: {availableLanguageCount}/{languageTools.length}</span>
      </span>
      <span
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
      >
        <Terminal class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
        <span>Tool CLI: {availableSystemCliCount}/{systemCliTools.length}</span>
      </span>
      {#if customDetectedTools.length > 0}
        <span
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
        >
          <span>Kustom: {customDetectedTools.length}</span>
        </span>
      {/if}
    </div>

    <div
      class="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5 text-xs"
      role="tablist"
      aria-label="Filter kategori tool"
    >
      {#each [
        { id: 'all', label: 'Semua' },
        { id: 'language', label: 'Bahasa' },
        { id: 'cli', label: 'Tool CLI' },
        { id: 'custom', label: 'Kustom' }
      ] as tab (tab.id)}
        <button
          type="button"
          role="tab"
          aria-selected={activeCategory === tab.id}
          onclick={() => (activeCategory = tab.id)}
          class="px-2.5 py-1 rounded transition-colors {activeCategory === tab.id
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium shadow-sm'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
        >
          {tab.label}
        </button>
      {/each}
    </div>
  </div>

  {#if scanError}
    <div
      class="flex items-start gap-2 rounded-lg border p-3 text-xs text-[var(--accent-red)]"
      style="background-color: color-mix(in srgb, var(--accent-red) 10%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 30%, transparent);"
    >
      <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
      <span>{scanError}</span>
    </div>
  {/if}

  {#if isScanning && detectedTools.length === 0}
    <div class="flex items-center gap-2 py-8 justify-center text-xs text-[var(--text-muted)]">
      <Loader2 class="w-4 h-4 animate-spin" />
      <span>Memeriksa compiler, runtime, dan utilitas CLI di sistem...</span>
    </div>
  {:else}
    {#if showLanguages}
      <div class="space-y-2.5">
        <h3 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Bahasa Pemrograman
        </h3>
        <div class="space-y-2">
          {#each languageTools as tool (tool.id)}
            {@const statusMeta = getStatusMeta(tool)}
            {@const override = getOverride(tool.id)}
            {@const isExpanded = Boolean(expandedToolIds[tool.id])}
            {@const probeFeedback = probeResults[tool.id]}
            {@const execBadge = formatLanguageExecutionBadge(tool.id, override.execution, detectedPlatform)}
            <div
              class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] transition-colors"
            >
              <div class="p-3 flex items-start justify-between gap-3">
                <div class="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    class="w-7 h-7 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5"
                  >
                    <ProgrammingLanguageIcon language={tool.iconKey} sizeClass="w-4 h-4" />
                  </div>
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-semibold text-[var(--text-primary)]">
                        {tool.name}
                      </span>
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium border"
                        style="color: {statusMeta.colorVar}; border-color: color-mix(in srgb, {statusMeta.colorVar} 35%, transparent); background-color: color-mix(in srgb, {statusMeta.colorVar} 10%, transparent);"
                      >
                        {statusMeta.label}
                      </span>
                      {#if tool.isUsingCustom}
                        <span
                          class="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-[var(--bg-surface)] text-[var(--accent-blue)] border border-[var(--border-subtle)]"
                        >
                          Manual
                        </span>
                      {/if}
                      {#if execBadge}
                        <span
                          class="px-1.5 py-0.5 rounded text-[10.5px] font-mono bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
                        >
                          {execBadge}
                        </span>
                      {/if}
                    </div>

                    {#if tool.available && tool.version}
                      <p class="text-[11px] font-mono text-[var(--text-secondary)] truncate" title={tool.version}>
                        {tool.version}
                      </p>
                    {:else}
                      <p class="text-[11px] text-[var(--text-muted)]">
                        {tool.description}
                      </p>
                    {/if}

                    {#if tool.available && tool.resolvedPath}
                      <p
                        class="text-[10.5px] font-mono text-[var(--text-muted)] truncate"
                        title={tool.resolvedPath}
                      >
                        {tool.resolvedPath}
                      </p>
                    {/if}

                    {#if tool.candidates?.length > 0}
                      <div class="flex flex-wrap items-center gap-1.5 pt-1">
                        {#each tool.candidates as cand (cand.command)}
                          {@const isSelectedCustom = override.command.trim() === cand.command}
                          {@const isActiveAuto = !tool.isUsingCustom && tool.activeCommand === cand.command}
                          <button
                            type="button"
                            onclick={() => handleSelectCandidate(tool.id, cand.command)}
                            title={cand.available
                              ? `${cand.command} tersedia (${cand.version || cand.resolvedPath}). Klik untuk memilih perintah ini.`
                              : `${cand.command} tidak ditemukan di PATH sistem.`}
                            class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono border transition-colors {isSelectedCustom || isActiveAuto
                              ? 'border-[var(--accent-blue)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                          >
                            <span
                              class="w-1.5 h-1.5 rounded-full shrink-0"
                              style="background-color: {cand.available ? 'var(--accent-green)' : 'var(--text-muted)'}; opacity: {cand.available ? 1 : 0.4};"
                            ></span>
                            <span>{cand.command}</span>
                          </button>
                        {/each}
                      </div>
                    {/if}
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onclick={() => toggleExpand(tool.id)}
                    class="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    title="Atur perintah atau path executable manual"
                  >
                    <SlidersHorizontal class="w-3 h-3" />
                    <span>Atur</span>
                    {#if isExpanded}
                      <ChevronDown class="w-3 h-3" />
                    {:else}
                      <ChevronRight class="w-3 h-3" />
                    {/if}
                  </button>

                  <label class="inline-flex items-center cursor-pointer" title={override.enabled !== false ? 'Nonaktifkan runtime ini' : 'Aktifkan runtime ini'}>
                    <input
                      type="checkbox"
                      class="sr-only"
                      checked={override.enabled !== false}
                      onchange={(e) => handleToggleBuiltIn(tool.id, e.currentTarget.checked)}
                    />
                    <span
                      class="w-8 h-4.5 rounded-full transition-colors relative inline-flex items-center px-0.5"
                      style="background-color: {override.enabled !== false ? 'var(--accent-blue)' : 'var(--border-color)'};"
                    >
                      <span
                        class="w-3.5 h-3.5 rounded-full bg-white shadow transition-transform {override.enabled !== false ? 'translate-x-3.5' : 'translate-x-0'}"
                      ></span>
                    </span>
                  </label>
                </div>
              </div>

              {#if isExpanded}
                <div class="px-3 pb-3 pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={override.command}
                      oninput={(e) => updateOverride(tool.id, { command: e.currentTarget.value })}
                      placeholder="Kosongkan untuk deteksi otomatis, atau isi perintah / path executable..."
                      class="flex-1 min-w-[220px] px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <button
                      type="button"
                      onclick={() => handlePickExecutable(tool.id)}
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <FolderOpen class="w-3.5 h-3.5" />
                      <span>Pilih File</span>
                    </button>
                    <button
                      type="button"
                      onclick={() => handleProbeBuiltIn(tool.id)}
                      disabled={probingToolId === tool.id}
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors"
                    >
                      {#if probingToolId === tool.id}
                        <Loader2 class="w-3.5 h-3.5 animate-spin" />
                      {:else}
                        <Play class="w-3.5 h-3.5" />
                      {/if}
                      <span>Uji</span>
                    </button>
                    {#if override.command.trim() || override.enabled === false}
                      <button
                        type="button"
                        onclick={() => handleResetBuiltIn(tool.id)}
                        class="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                        title="Kembalikan ke deteksi otomatis"
                      >
                        <RotateCcw class="w-3.5 h-3.5" />
                        <span>Otomatis</span>
                      </button>
                    {/if}
                  </div>

                  {#if probeFeedback}
                    <div
                      class="text-[11px] flex items-center gap-1.5"
                      style="color: {probeFeedback.ok ? 'var(--accent-green)' : 'var(--accent-red)'};"
                    >
                      {#if probeFeedback.ok}
                        <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
                        <span class="font-mono truncate">
                          {probeFeedback.version || 'Perintah valid'} — {probeFeedback.resolvedPath}
                        </span>
                      {:else}
                        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                        <span>{probeFeedback.error}</span>
                      {/if}
                    </div>
                  {/if}

                  <LanguageExecutionSettings
                    toolId={tool.id}
                    activeCommand={override.command.trim() || tool.activeCommand || ''}
                    platform={detectedPlatform}
                    execution={override.execution || null}
                    onChange={(nextExec) => updateOverride(tool.id, { execution: nextExec })}
                  />
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if showSystemCli}
      <div class="space-y-2.5">
        <h3 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Tool CLI Sistem
        </h3>
        <div class="space-y-2">
          {#each systemCliTools as tool (tool.id)}
            {@const statusMeta = getStatusMeta(tool)}
            {@const override = getOverride(tool.id)}
            {@const isExpanded = Boolean(expandedToolIds[tool.id])}
            {@const probeFeedback = probeResults[tool.id]}
            {@const CliIcon = getCliIcon(tool.iconKey)}
            <div class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
              <div class="p-3 flex items-start justify-between gap-3">
                <div class="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    class="w-7 h-7 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5 text-[var(--text-secondary)]"
                  >
                    <CliIcon class="w-4 h-4" />
                  </div>
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-semibold text-[var(--text-primary)]">
                        {tool.name}
                      </span>
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium border"
                        style="color: {statusMeta.colorVar}; border-color: color-mix(in srgb, {statusMeta.colorVar} 35%, transparent); background-color: color-mix(in srgb, {statusMeta.colorVar} 10%, transparent);"
                      >
                        {statusMeta.label}
                      </span>
                      {#if tool.isUsingCustom}
                        <span
                          class="px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-[var(--bg-surface)] text-[var(--accent-blue)] border border-[var(--border-subtle)]"
                        >
                          Manual
                        </span>
                      {/if}
                    </div>

                    {#if tool.available && tool.version}
                      <p class="text-[11px] font-mono text-[var(--text-secondary)] truncate" title={tool.version}>
                        {tool.version}
                      </p>
                    {:else}
                      <p class="text-[11px] text-[var(--text-muted)]">
                        {tool.description}
                      </p>
                    {/if}

                    {#if tool.available && tool.resolvedPath}
                      <p
                        class="text-[10.5px] font-mono text-[var(--text-muted)] truncate"
                        title={tool.resolvedPath}
                      >
                        {tool.resolvedPath}
                      </p>
                    {/if}
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onclick={() => toggleExpand(tool.id)}
                    class="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <SlidersHorizontal class="w-3 h-3" />
                    <span>Atur</span>
                    {#if isExpanded}
                      <ChevronDown class="w-3 h-3" />
                    {:else}
                      <ChevronRight class="w-3 h-3" />
                    {/if}
                  </button>

                  <label class="inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      class="sr-only"
                      checked={override.enabled !== false}
                      onchange={(e) => handleToggleBuiltIn(tool.id, e.currentTarget.checked)}
                    />
                    <span
                      class="w-8 h-4.5 rounded-full transition-colors relative inline-flex items-center px-0.5"
                      style="background-color: {override.enabled !== false ? 'var(--accent-blue)' : 'var(--border-color)'};"
                    >
                      <span
                        class="w-3.5 h-3.5 rounded-full bg-white shadow transition-transform {override.enabled !== false ? 'translate-x-3.5' : 'translate-x-0'}"
                      ></span>
                    </span>
                  </label>
                </div>
              </div>

              {#if isExpanded}
                <div class="px-3 pb-3 pt-2 border-t border-[var(--border-subtle)] space-y-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={override.command}
                      oninput={(e) => updateOverride(tool.id, { command: e.currentTarget.value })}
                      placeholder="Kosongkan untuk deteksi otomatis, atau isi perintah / path executable..."
                      class="flex-1 min-w-[220px] px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <button
                      type="button"
                      onclick={() => handlePickExecutable(tool.id)}
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <FolderOpen class="w-3.5 h-3.5" />
                      <span>Pilih File</span>
                    </button>
                    <button
                      type="button"
                      onclick={() => handleProbeBuiltIn(tool.id)}
                      disabled={probingToolId === tool.id}
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors"
                    >
                      {#if probingToolId === tool.id}
                        <Loader2 class="w-3.5 h-3.5 animate-spin" />
                      {:else}
                        <Play class="w-3.5 h-3.5" />
                      {/if}
                      <span>Uji</span>
                    </button>
                    {#if override.command.trim() || override.enabled === false}
                      <button
                        type="button"
                        onclick={() => handleResetBuiltIn(tool.id)}
                        class="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <RotateCcw class="w-3.5 h-3.5" />
                        <span>Otomatis</span>
                      </button>
                    {/if}
                  </div>

                  {#if probeFeedback}
                    <div
                      class="text-[11px] flex items-center gap-1.5"
                      style="color: {probeFeedback.ok ? 'var(--accent-green)' : 'var(--accent-red)'};"
                    >
                      {#if probeFeedback.ok}
                        <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
                        <span class="font-mono truncate">
                          {probeFeedback.version || 'Perintah valid'} — {probeFeedback.resolvedPath}
                        </span>
                      {:else}
                        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                        <span>{probeFeedback.error}</span>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if showCustomTools}
      <div class="space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tool CLI Kustom
          </h3>
          <button
            type="button"
            onclick={() => (isAddCustomOpen = !isAddCustomOpen)}
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah Tool</span>
          </button>
        </div>

        {#if isAddCustomOpen}
          <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3 space-y-2.5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div class="space-y-1">
                <label for="custom-cli-name" class="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Nama Tool
                </label>
                <input
                  id="custom-cli-name"
                  type="text"
                  bind:value={newToolName}
                  placeholder="Contoh: CMake, Kotlin, Zig"
                  class="w-full px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
              </div>
              <div class="space-y-1">
                <label for="custom-cli-args" class="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Argumen Cek Versi
                </label>
                <input
                  id="custom-cli-args"
                  type="text"
                  bind:value={newToolProbeArgs}
                  placeholder="--version"
                  class="w-full px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
              </div>
            </div>

            <div class="space-y-1">
              <label for="custom-cli-cmd" class="block text-[11px] font-medium text-[var(--text-secondary)]">
                Perintah atau Path Executable
              </label>
              <div class="flex flex-wrap items-center gap-2">
                <input
                  id="custom-cli-cmd"
                  type="text"
                  bind:value={newToolCommand}
                  placeholder="Contoh: cmake atau path lengkap ke executable"
                  class="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <button
                  type="button"
                  onclick={handlePickNewCustomExecutable}
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <FolderOpen class="w-3.5 h-3.5" />
                  <span>Pilih File</span>
                </button>
                <button
                  type="button"
                  onclick={handleProbeNewCustomTool}
                  disabled={isProbingNewTool}
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-60 transition-colors"
                >
                  {#if isProbingNewTool}
                    <Loader2 class="w-3.5 h-3.5 animate-spin" />
                  {:else}
                    <Play class="w-3.5 h-3.5" />
                  {/if}
                  <span>Uji</span>
                </button>
              </div>
            </div>

            {#if newToolProbeResult}
              <div
                class="text-[11px] flex items-center gap-1.5"
                style="color: {newToolProbeResult.ok ? 'var(--accent-green)' : 'var(--accent-red)'};"
              >
                {#if newToolProbeResult.ok}
                  <CheckCircle2 class="w-3.5 h-3.5 shrink-0" />
                  <span class="font-mono truncate">
                    {newToolProbeResult.version || 'Perintah valid'} — {newToolProbeResult.resolvedPath}
                  </span>
                {:else}
                  <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                  <span>{newToolProbeResult.error}</span>
                {/if}
              </div>
            {/if}

            <div class="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onclick={() => {
                  isAddCustomOpen = false
                  newToolProbeResult = null
                }}
                class="px-2.5 py-1.5 rounded-md text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onclick={handleAddCustomTool}
                class="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
              >
                Tambahkan
              </button>
            </div>
          </div>
        {/if}

        {#if customDetectedTools.length === 0 && !isAddCustomOpen}
          <p class="text-xs text-[var(--text-muted)] py-2">
            Belum ada tool CLI kustom. Klik "Tambah Tool" untuk mendaftarkan compiler atau utilitas tambahan.
          </p>
        {:else if customDetectedTools.length > 0}
          <div class="space-y-2">
            {#each customDetectedTools as tool (tool.id)}
              {@const statusMeta = getStatusMeta(tool)}
              <div class="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 flex items-start justify-between gap-3">
                <div class="flex items-start gap-2.5 min-w-0 flex-1">
                  <div
                    class="w-7 h-7 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5 text-[var(--text-secondary)]"
                  >
                    <Terminal class="w-4 h-4" />
                  </div>
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-semibold text-[var(--text-primary)]">{tool.name}</span>
                      <span
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium border"
                        style="color: {statusMeta.colorVar}; border-color: color-mix(in srgb, {statusMeta.colorVar} 35%, transparent); background-color: color-mix(in srgb, {statusMeta.colorVar} 10%, transparent);"
                      >
                        {statusMeta.label}
                      </span>
                      <code class="text-[11px] font-mono text-[var(--text-muted)]">{tool.customCommand}</code>
                    </div>
                    {#if tool.available && tool.version}
                      <p class="text-[11px] font-mono text-[var(--text-secondary)] truncate">{tool.version}</p>
                    {/if}
                    {#if tool.available && tool.resolvedPath}
                      <p class="text-[10.5px] font-mono text-[var(--text-muted)] truncate">{tool.resolvedPath}</p>
                    {/if}
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0">
                  <label class="inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      class="sr-only"
                      checked={tool.enabled !== false}
                      onchange={(e) => handleToggleCustomTool(tool.id, e.currentTarget.checked)}
                    />
                    <span
                      class="w-8 h-4.5 rounded-full transition-colors relative inline-flex items-center px-0.5"
                      style="background-color: {tool.enabled !== false ? 'var(--accent-blue)' : 'var(--border-color)'};"
                    >
                      <span
                        class="w-3.5 h-3.5 rounded-full bg-white shadow transition-transform {tool.enabled !== false ? 'translate-x-3.5' : 'translate-x-0'}"
                      ></span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onclick={() => handleDeleteCustomTool(tool.id)}
                    class="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)] transition-colors"
                    title="Hapus tool kustom"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</section>

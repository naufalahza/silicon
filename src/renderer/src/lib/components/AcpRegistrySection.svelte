<script>
  import { onMount } from 'svelte'
  import {
    Plug,
    Search,
    RefreshCw,
    Download,
    Trash2,
    CheckCircle2,
    AlertCircle,
    Loader2,
    Terminal,
    ExternalLink,
    RotateCcw,
    Play,
    SlidersHorizontal,
    ArrowUpCircle,
    LogIn,
    LogOut,
    ShieldCheck,
    X
  } from 'lucide-svelte'

  const OFFICIAL_REGISTRY_URL =
    'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'

  let {
    registryUrl = $bindable(OFFICIAL_REGISTRY_URL),
    activeAgentId = null,
    workspacePath = '',
    onFeedback = () => {},
    onInstalledChange = () => {},
    onActiveAgentChange = () => {}
  } = $props()

  let registryAgents = $state([])
  let installedAgents = $state([])
  let registryVersion = $state('')
  let fetchedAt = $state('')
  let fromCache = $state(false)
  let isLoadingRegistry = $state(false)
  let registryError = $state('')

  let filterTab = $state('all') // 'all' | 'installed'
  let searchText = $state('')

  let installingAgentId = $state(null)
  let installProgressByAgent = $state({}) // { [agentId]: { stage, downloadedBytes, totalBytes, percent } }
  let uninstallingAgentId = $state(null)

  function formatBytesMb(bytes) {
    if (!bytes || bytes <= 0) return '0 MB'
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  let togglingAgentId = $state(null)
  let settingActiveAgentId = $state(null)
  let testingAgentId = $state(null)
  let testResults = $state({}) // { [agentId]: { ok, message, authMethods } }
  let authenticatingAgentId = $state(null)
  let loggingOutAgentId = $state(null)
  let authProgressByAgent = $state({}) // { [agentId]: { status, message, authUrl, methodId } }

  // Env Editor State
  let editingEnvAgentId = $state(null)
  let envEditorText = $state('')
  let isSavingEnv = $state(false)

  // Track broken icon URLs so we gracefully fall back to Lucide Plug icon
  let brokenIcons = $state({})

  let installedById = $derived.by(() => {
    const map = {}
    for (const item of installedAgents) {
      map[item.id] = item
    }
    return map
  })

  let enabledCount = $derived(
    installedAgents.filter((a) => a.enabled !== false).length
  )

  let displayItems = $derived.by(() => {
    const q = searchText.trim().toLowerCase()
    const matchQuery = (item) => {
      if (!q) return true
      return (
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.id || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q) ||
        String(item.preferredDistribution || item.distributionType || '').toLowerCase().includes(q)
      )
    }

    if (filterTab === 'installed') {
      return installedAgents
        .map((inst) => {
          const fromReg = registryAgents.find((r) => r.id === inst.id)
          if (fromReg) {
            return {
              ...fromReg,
              installed: true,
              enabled: inst.enabled !== false,
              installedVersion: inst.version,
              installedInfo: inst
            }
          }
          return {
            id: inst.id,
            name: inst.name || inst.id,
            version: inst.version || '0.0.0',
            installedVersion: inst.version || '0.0.0',
            description: inst.description || 'Agen ACP terpasang lokal.',
            authors: inst.authors || [],
            license: inst.license || '',
            website: inst.website || '',
            repository: inst.repository || '',
            icon: inst.icon || '',
            supported: true,
            preferredDistribution: inst.distributionType || 'binary',
            installed: true,
            enabled: inst.enabled !== false,
            hasUpdate: false,
            installedInfo: inst
          }
        })
        .filter(matchQuery)
    }

    return registryAgents
      .map((agent) => {
        const inst = installedById[agent.id] || null
        return {
          ...agent,
          installed: Boolean(inst),
          enabled: inst ? inst.enabled !== false : false,
          installedVersion: inst?.version || null,
          hasUpdate: Boolean(inst && agent.version && inst.version !== agent.version),
          installedInfo: inst
        }
      })
      .filter(matchQuery)
  })

  function supportsOAuthPersonal(agent) {
    if (!agent) return false
    if (agent.id === 'antigravity-acp' || agent.id === 'gemini') return true
    const methods = agent.installedInfo?.auth?.authMethods || []
    return methods.some((m) => m?.id === 'oauth-personal')
  }

  function supportsLogoutAction(agent) {
    if (!agent) return false
    if (agent.installedInfo?.auth?.supportsLogout) return true
    return agent.id === 'antigravity-acp'
  }

  function formatDistributionLabel(type) {
    if (type === 'binary') return 'Binary'
    if (type === 'npx') return 'NPX'
    if (type === 'uvx') return 'UVX'
    return type || 'N/A'
  }

  function formatEnvObjectToText(envObj) {
    if (!envObj || typeof envObj !== 'object') return ''
    return Object.entries(envObj)
      .map(([k, v]) => `${k}=${v ?? ''}`)
      .join('\n')
  }

  function parseEnvTextToObject(text) {
    const result = {}
    const lines = String(text || '').split(/\r?\n/)
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const eqIdx = line.indexOf('=')
      if (eqIdx <= 0) continue
      const key = line.slice(0, eqIdx).trim()
      const val = line.slice(eqIdx + 1).trim()
      if (key) {
        result[key] = val
      }
    }
    return result
  }

  async function loadRegistry(forceRefresh = false) {
    if (isLoadingRegistry) return
    isLoadingRegistry = true
    registryError = ''
    try {
      const res = await window.api?.acp?.fetchRegistry({
        registryUrlOverride: (registryUrl || '').trim() || OFFICIAL_REGISTRY_URL,
        forceRefresh
      })
      if (activeAgentId === agent.id) {
        onActiveAgentChange(null)
      }
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      if (res?.ok) {
        registryAgents = Array.isArray(res.agents) ? res.agents : []
        registryVersion = res.version || '1.0.0'
        fetchedAt = res.fetchedAt || ''
        fromCache = Boolean(res.fromCache)
        if (forceRefresh) {
          onFeedback('success', `Katalog ACP Registry diperbarui (${registryAgents.length} agen).`)
        }
      } else {
        registryAgents = []
        registryError = res?.error || 'Tidak dapat memuat katalog ACP Registry.'
        if (installedAgents.length > 0) {
          filterTab = 'installed'
        }
      }
    } catch (err) {
      registryError = err?.message || 'Gagal menjangkau ACP Registry.'
    } finally {
      isLoadingRegistry = false
    }
  }

  async function handleInstallAgent(agent) {
    if (!agent?.id || installingAgentId) return
    installingAgentId = agent.id
    installProgressByAgent = {
      ...installProgressByAgent,
      [agent.id]: { stage: 'connecting', downloadedBytes: 0, totalBytes: 0, percent: 0 }
    }
    try {
      const payload = $state.snapshot(agent)
      const res = await window.api?.acp?.install(payload)
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      onFeedback('success', `Agen "${agent.name}" berhasil dipasang dan siap digunakan.`)
    } catch (err) {
      onFeedback('error', err?.message || `Gagal memasang agen "${agent.name}".`)
    } finally {
      installingAgentId = null
      const next = { ...installProgressByAgent }
      delete next[agent.id]
      installProgressByAgent = next
    }
  }

  async function handleCancelInstall(agentId) {
    if (!agentId) return
    try {
      await window.api?.acp?.cancelInstall(agentId)
    } catch {
      // Abaikan
    }
  }

  async function handleUninstallAgent(agent) {
    if (!agent?.id || uninstallingAgentId) return
    uninstallingAgentId = agent.id
    try {
      const res = await window.api?.acp?.uninstall(agent.id)
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      if (editingEnvAgentId === agent.id) {
        editingEnvAgentId = null
      }
      const nextTests = { ...testResults }
      delete nextTests[agent.id]
      testResults = nextTests
      onFeedback('success', `Agen "${agent.name}" telah dihapus.`)
    } catch (err) {
      onFeedback('error', err?.message || `Gagal menghapus agen "${agent.name}".`)
    } finally {
      uninstallingAgentId = null
    }
  }

  async function handleToggleEnabled(agent) {
    if (!agent?.id || togglingAgentId) return
    togglingAgentId = agent.id
    try {
      const nextEnabled = !agent.enabled
      const res = await window.api?.acp?.setEnabled({
        agentId: agent.id,
        enabled: nextEnabled
      })
      if (!nextEnabled && activeAgentId === agent.id) {
        onActiveAgentChange(null)
      }
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
    } catch (err) {
      onFeedback('error', err?.message || `Gagal mengubah status agen "${agent.name}".`)
    } finally {
      togglingAgentId = null
    }
  }

  async function handleToggleActiveInChat(agent) {
    if (!agent?.id || settingActiveAgentId || !agent.enabled) return
    settingActiveAgentId = agent.id
    try {
      const nextId = activeAgentId === agent.id ? null : agent.id
      const res = await window.api?.acp?.setActiveAgent(nextId)
      const resolvedId = res?.activeAgentId ?? nextId
      onActiveAgentChange(resolvedId)
      onFeedback(
        'success',
        resolvedId
          ? `Agen eksternal "${agent.name}" sekarang aktif digunakan di Chat AI.`
          : 'Kembali menggunakan Agen Bawaan aplikasi untuk Chat AI.'
      )
    } catch (err) {
      onFeedback('error', err?.message || 'Gagal mengatur agen eksternal aktif.')
    } finally {
      settingActiveAgentId = null
    }
  }

  async function handleTestAgent(agent) {
    if (!agent?.id || testingAgentId) return
    testingAgentId = agent.id
    try {
      const res = await window.api?.acp?.testAgent({
        agentId: agent.id,
        workspacePath: workspacePath || null
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      testResults = {
        ...testResults,
        [agent.id]: res || { ok: false, message: 'Tidak ada respons dari agen.' }
      }
    } catch (err) {
      testResults = {
        ...testResults,
        [agent.id]: {
          ok: false,
          message: err?.message || `Gagal melakukan uji koneksi ke "${agent.name}".`
        }
      }
    } finally {
      testingAgentId = null
    }
  }

  async function handleAuthenticateAgent(agent, methodId = 'oauth-personal', forceRelogin = false) {
    if (!agent?.id || authenticatingAgentId) return
    authenticatingAgentId = agent.id
    authProgressByAgent = {
      ...authProgressByAgent,
      [agent.id]: {
        status: 'starting',
        methodId,
        authUrl: null,
        message: `Memulai autentikasi ${methodId} untuk ${agent.name}...`
      }
    }
    try {
      const res = await window.api?.acp?.authenticate({
        agentId: agent.id,
        methodId,
        workspacePath: workspacePath || null,
        forceRelogin
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      if (res?.ok) {
        testResults = {
          ...testResults,
          [agent.id]: {
            ok: true,
            message: res.message || `Berhasil login ke ${agent.name} dengan ${methodId}.`
          }
        }
        onFeedback('success', res.message || `Berhasil login ke ${agent.name} (${methodId}).`)
      } else if (!res?.cancelled) {
        testResults = {
          ...testResults,
          [agent.id]: {
            ok: false,
            message: res?.message || `Gagal melakukan autentikasi ${methodId}.`
          }
        }
        onFeedback('error', res?.message || `Gagal melakukan autentikasi ${methodId}.`)
      }
    } catch (err) {
      const errMsg = err?.message || `Gagal menjalankan autentikasi ${methodId}.`
      testResults = {
        ...testResults,
        [agent.id]: { ok: false, message: errMsg }
      }
      onFeedback('error', errMsg)
    } finally {
      authenticatingAgentId = null
      const next = { ...authProgressByAgent }
      delete next[agent.id]
      authProgressByAgent = next
    }
  }

  async function handleCancelAuth(agentId) {
    if (!agentId) return
    try {
      await window.api?.acp?.cancelAuth(agentId)
    } catch {
      // Abaikan jika proses sudah selesai
    }
  }

  async function handleLogoutAgent(agent) {
    if (!agent?.id || loggingOutAgentId || authenticatingAgentId) return
    loggingOutAgentId = agent.id
    try {
      const res = await window.api?.acp?.logout({
        agentId: agent.id,
        workspacePath: workspacePath || null
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      testResults = {
        ...testResults,
        [agent.id]: {
          ok: true,
          message: res?.message || `Berhasil keluar dari sesi ${agent.name}.`
        }
      }
      onFeedback('success', res?.message || `Sesi autentikasi ${agent.name} dikeluarkan.`)
    } catch (err) {
      onFeedback('error', err?.message || `Gagal keluar dari sesi ${agent.name}.`)
    } finally {
      loggingOutAgentId = null
    }
  }

  function openEnvEditor(agent) {
    if (editingEnvAgentId === agent.id) {
      editingEnvAgentId = null
      return
    }
    editingEnvAgentId = agent.id
    envEditorText = formatEnvObjectToText(agent.installedInfo?.customEnv || {})
  }

  async function handleSaveEnv(agent) {
    if (!agent?.id || isSavingEnv) return
    isSavingEnv = true
    try {
      const parsedEnv = parseEnvTextToObject(envEditorText)
      const res = await window.api?.acp?.saveEnv({
        agentId: agent.id,
        customEnv: parsedEnv
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      editingEnvAgentId = null
      onFeedback('success', `Variabel lingkungan untuk "${agent.name}" disimpan.`)
    } catch (err) {
      onFeedback('error', err?.message || 'Gagal menyimpan variabel lingkungan.')
    } finally {
      isSavingEnv = false
    }
  }

  function resetRegistryUrl() {
    registryUrl = OFFICIAL_REGISTRY_URL
    loadRegistry(true)
  }

  onMount(() => {
    loadRegistry(false)
    const unsub = window.api?.acp?.onAgentsUpdated?.((list) => {
      if (Array.isArray(list)) {
        installedAgents = list
        onInstalledChange(list)
      }
    })
    const unsubAuth = window.api?.acp?.onAuthProgress?.((payload) => {
      if (!payload?.agentId) return
      if (payload.status === 'authenticated' || payload.status === 'cancelled' || payload.status === 'error') {
        const next = { ...authProgressByAgent }
        delete next[payload.agentId]
        authProgressByAgent = next
      } else {
        authProgressByAgent = {
          ...authProgressByAgent,
          [payload.agentId]: payload
        }
      }
    })
    const unsubInstall = window.api?.acp?.onInstallProgress?.((payload) => {
      if (!payload?.agentId) return
      installProgressByAgent = {
        ...installProgressByAgent,
        [payload.agentId]: payload
      }
    })
    return () => {
      unsub?.()
      unsubAuth?.()
      unsubInstall?.()
    }
  })
</script>

<div class="space-y-3">
  <div class="flex items-start justify-between gap-2">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Agen Eksternal (ACP Registry)
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Temukan, pasang, dan jalankan agen eksternal standar Agent Client Protocol langsung dari Registry resmi.
      </p>
    </div>
    <div class="flex items-center gap-1.5 shrink-0">
      {#if enabledCount > 0}
        <span
          class="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
        >
          <Plug class="w-3 h-3" />
          {enabledCount} Aktif
        </span>
      {/if}
      <button
        type="button"
        disabled={isLoadingRegistry}
        onclick={() => loadRegistry(true)}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
      >
        <RefreshCw class="w-3 h-3 {isLoadingRegistry ? 'animate-spin text-[var(--accent-blue)]' : ''}" />
        <span>Segarkan</span>
      </button>
    </div>
  </div>

  <!-- Registry URL & Filter Bar -->
  <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3">
    <div class="flex flex-col sm:flex-row sm:items-end gap-2">
      <div class="flex-1 min-w-0">
        <label
          for="acp-registry-url"
          class="block text-[10px] font-medium text-[var(--text-muted)] mb-1"
        >
          URL Sumber ACP Registry
        </label>
        <input
          id="acp-registry-url"
          type="text"
          bind:value={registryUrl}
          placeholder={OFFICIAL_REGISTRY_URL}
          class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        {#if registryUrl !== OFFICIAL_REGISTRY_URL}
          <button
            type="button"
            onclick={resetRegistryUrl}
            title="Kembalikan ke URL ACP Registry resmi"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <RotateCcw class="w-3 h-3" />
            <span>Default</span>
          </button>
        {/if}
        <button
          type="button"
          disabled={isLoadingRegistry}
          onclick={() => loadRegistry(true)}
          class="px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
        >
          Muat Katalog
        </button>
      </div>
    </div>

    <!-- Search & Tabs -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-[var(--border-color)]/60">
      <div class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-0.5 shrink-0">
        <button
          type="button"
          onclick={() => (filterTab = 'all')}
          class="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors {filterTab === 'all'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          Semua Registry ({registryAgents.length})
        </button>
        <button
          type="button"
          onclick={() => (filterTab = 'installed')}
          class="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors {filterTab === 'installed'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          Terpasang ({installedAgents.length})
        </button>
      </div>

      <div class="relative flex-1 sm:max-w-[260px]">
        <Search class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          bind:value={searchText}
          placeholder="Cari agen (mis. Claude, Gemini, Codex)..."
          class="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
        {#if searchText}
          <button
            type="button"
            onclick={() => (searchText = '')}
            aria-label="Hapus pencarian agen"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-3 h-3" />
          </button>
        {/if}
      </div>
    </div>

    {#if registryVersion && !registryError}
      <div class="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
        <span>ACP Registry v{registryVersion} {fromCache ? '· Cache lokal' : '· Langsung dari CDN'}</span>
        {#if fetchedAt}
          <span>Disinkronkan {new Date(fetchedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
        {/if}
      </div>
    {/if}
  </div>

  <!-- Transparent Error Banner (Zero-Fallback) -->
  {#if registryError}
    <div
      role="alert"
      class="rounded-xl border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 p-3.5 flex items-start justify-between gap-3"
    >
      <div class="flex items-start gap-2.5 min-w-0">
        <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
        <div class="min-w-0">
          <div class="text-xs font-semibold text-[var(--text-primary)]">
            Gagal Memuat Katalog ACP Registry
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
            {registryError}
          </p>
        </div>
      </div>
      <button
        type="button"
        onclick={() => loadRegistry(true)}
        class="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
      >
        Coba Lagi
      </button>
    </div>
  {/if}

  <!-- Agent Catalog List -->
  {#if isLoadingRegistry && displayItems.length === 0}
    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]"
    >
      <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
      <span>Mengambil daftar agen dari ACP Registry...</span>
    </div>
  {:else if displayItems.length === 0}
    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]"
    >
      {#if filterTab === 'installed'}
        Belum ada agen eksternal ACP yang terpasang. Pilih tab <strong class="text-[var(--text-primary)]">Semua Registry</strong> untuk memasang agen.
      {:else if searchText.trim()}
        Tidak ada agen yang cocok dengan pencarian "{searchText.trim()}".
      {:else}
        Daftar agen ACP Registry kosong.
      {/if}
    </div>
  {:else}
    <div class="space-y-2.5 max-h-[440px] overflow-y-auto pr-1">
      {#each displayItems as agent (agent.id)}
        {@const isInstalling = installingAgentId === agent.id}
        {@const installProgress = installProgressByAgent[agent.id] || null}
        {@const isUninstalling = uninstallingAgentId === agent.id}
        {@const isTesting = testingAgentId === agent.id}
        {@const isAuthenticating = authenticatingAgentId === agent.id}
        {@const isLoggingOut = loggingOutAgentId === agent.id}
        {@const authState = agent.installedInfo?.auth || null}
        {@const isAuthenticated = Boolean(authState?.authenticated)}
        {@const hasOAuthPersonal = supportsOAuthPersonal(agent)}
        {@const authProgress = authProgressByAgent[agent.id] || null}
        {@const testRes = testResults[agent.id] || null}
        {@const envCount = Object.keys(agent.installedInfo?.customEnv || {}).length}
        <div
          class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 space-y-2.5 transition-colors {agent.installed && agent.enabled
            ? 'border-[var(--accent-blue)]/40'
            : ''}"
        >
          <div class="flex items-start justify-between gap-3">
            <!-- Left: Icon + Metadata -->
            <div class="flex items-start gap-2.5 min-w-0 flex-1">
              <div
                class="w-8 h-8 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden mt-0.5"
              >
                {#if agent.icon && !brokenIcons[agent.id]}
                  <img
                    src={agent.icon}
                    alt={agent.name}
                    class="w-4 h-4 object-contain dark:invert opacity-85"
                    onerror={() => {
                      brokenIcons = { ...brokenIcons, [agent.id]: true }
                    }}
                  />
                {:else}
                  <Plug class="w-4 h-4 text-[var(--accent-blue)]" />
                {/if}
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs font-semibold text-[var(--text-primary)]">
                    {agent.name}
                  </span>
                  <span
                    class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)]/70 text-[var(--text-secondary)]"
                  >
                    v{agent.installed ? agent.installedVersion || agent.version : agent.version}
                  </span>
                  {#if agent.preferredDistribution}
                    <span
                      class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-purple)]/12 text-[var(--accent-purple)]"
                    >
                      {formatDistributionLabel(agent.preferredDistribution)}
                    </span>
                  {/if}
                  {#if agent.installed}
                    <span
                      class="text-[10px] px-1.5 py-0.5 rounded font-medium {agent.enabled
                        ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)]'
                        : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                    >
                      {agent.enabled ? 'Aktif' : 'Nonaktif'}
                    </span>
                    {#if agent.enabled && activeAgentId === agent.id}
                      <span
                        class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-[var(--accent-purple)]/15 text-[var(--accent-purple)] border border-[var(--accent-purple)]/30"
                      >
                        <Plug class="w-2.5 h-2.5" />
                        <span>Digunakan di Chat</span>
                      </span>
                    {/if}
                    {#if isAuthenticated}
                      <span
                        class="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
                      >
                        <ShieldCheck class="w-2.5 h-2.5" />
                        <span>{authState?.methodId || 'oauth-personal'}</span>
                      </span>
                    {:else if hasOAuthPersonal}
                      <span
                        class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)]"
                      >
                        Perlu Login
                      </span>
                    {/if}
                  {:else if !agent.supported}
                    <span
                      class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)]"
                    >
                      Platform tidak didukung
                    </span>
                  {/if}
                </div>

                {#if agent.description}
                  <p class="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    {agent.description}
                  </p>
                {/if}

                <div class="flex items-center gap-3 mt-1.5 flex-wrap text-[10px] text-[var(--text-muted)]">
                  {#if agent.authors?.length > 0}
                    <span>Oleh {agent.authors.slice(0, 2).join(', ')}</span>
                  {/if}
                  {#if agent.license}
                    <span class="font-mono">{agent.license}</span>
                  {/if}
                  {#if agent.website}
                    <a
                      href={agent.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-0.5 text-[var(--accent-blue)] hover:underline"
                    >
                      <span>Situs</span>
                      <ExternalLink class="w-2.5 h-2.5" />
                    </a>
                  {/if}
                  {#if agent.repository}
                    <a
                      href={agent.repository}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-0.5 text-[var(--accent-blue)] hover:underline"
                    >
                      <span>Repositori</span>
                      <ExternalLink class="w-2.5 h-2.5" />
                    </a>
                  {/if}
                </div>
              </div>
            </div>

            <!-- Right: Install / Toggle Controls -->
            <div class="flex items-center gap-2 shrink-0">
              {#if !agent.installed}
                <button
                  type="button"
                  disabled={!agent.supported || Boolean(installingAgentId)}
                  onclick={() => handleInstallAgent(agent)}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-40 transition-opacity"
                >
                  {#if isInstalling}
                    <Loader2 class="w-3.5 h-3.5 animate-spin" />
                    <span>Memasang...</span>
                  {:else}
                    <Download class="w-3.5 h-3.5" />
                    <span>Pasang</span>
                  {/if}
                </button>
              {:else}
                <button
                  type="button"
                  role="switch"
                  aria-checked={agent.enabled}
                  aria-label={`Aktifkan agen ${agent.name}`}
                  disabled={togglingAgentId === agent.id}
                  onclick={() => handleToggleEnabled(agent)}
                  class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {agent.enabled
                    ? 'bg-[var(--accent-blue)]'
                    : 'bg-[var(--border-color)]'}"
                >
                  <span
                    class="block w-4 h-4 rounded-full bg-white shadow transition-transform {agent.enabled
                      ? 'translate-x-4'
                      : 'translate-x-0'}"
                  ></span>
                </button>
              {/if}
            </div>
          </div>

          <!-- Installed Management Action Row -->
          {#if agent.installed}
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]/60 flex-wrap">
              <div class="flex items-center gap-1.5 flex-wrap">
                {#if agent.enabled}
                  {@const isActiveInChat = activeAgentId === agent.id}
                  <button
                    type="button"
                    disabled={settingActiveAgentId === agent.id || Boolean(installingAgentId)}
                    onclick={() => handleToggleActiveInChat(agent)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50 {isActiveInChat
                      ? 'bg-[var(--accent-purple)] text-[#21252B] hover:opacity-90'
                      : 'border border-[var(--accent-purple)]/40 bg-[var(--accent-purple)]/10 text-[var(--accent-purple)] hover:bg-[var(--accent-purple)]/20'}"
                  >
                    <Plug class="w-3 h-3" />
                    <span>{isActiveInChat ? 'Aktif di Chat' : 'Pakai di Chat'}</span>
                  </button>
                {/if}
                {#if hasOAuthPersonal}
                  <button
                    type="button"
                    disabled={isAuthenticating || isLoggingOut || Boolean(installingAgentId)}
                    onclick={() => handleAuthenticateAgent(agent, 'oauth-personal', isAuthenticated)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50 {isAuthenticated
                      ? 'border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      : 'bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90'}"
                  >
                    {#if isAuthenticating}
                      <Loader2 class="w-3 h-3 animate-spin" />
                      <span>Menunggu Login...</span>
                    {:else}
                      <LogIn class="w-3 h-3" />
                      <span>{isAuthenticated ? 'Ganti Akun (oauth-personal)' : 'Login Google (oauth-personal)'}</span>
                    {/if}
                  </button>

                  {#if isAuthenticated && supportsLogoutAction(agent)}
                    <button
                      type="button"
                      disabled={isLoggingOut || isAuthenticating}
                      onclick={() => handleLogoutAgent(agent)}
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
                    >
                      {#if isLoggingOut}
                        <Loader2 class="w-3 h-3 animate-spin" />
                        <span>Keluar...</span>
                      {:else}
                        <LogOut class="w-3 h-3" />
                        <span>Keluar</span>
                      {/if}
                    </button>
                  {/if}
                {/if}

                <button
                  type="button"
                  disabled={isTesting || isAuthenticating || Boolean(installingAgentId)}
                  onclick={() => handleTestAgent(agent)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
                >
                  {#if isTesting}
                    <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)]" />
                    <span>Menguji...</span>
                  {:else}
                    <Play class="w-3 h-3 text-[var(--accent-green)]" />
                    <span>Uji Koneksi</span>
                  {/if}
                </button>

                <button
                  type="button"
                  onclick={() => openEnvEditor(agent)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors {editingEnvAgentId === agent.id
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                >
                  <SlidersHorizontal class="w-3 h-3" />
                  <span>Env{envCount > 0 ? ` (${envCount})` : ''}</span>
                </button>

                {#if agent.hasUpdate}
                  <button
                    type="button"
                    disabled={Boolean(installingAgentId)}
                    onclick={() => handleInstallAgent(agent)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20 disabled:opacity-50 transition-colors"
                  >
                    {#if isInstalling}
                      <Loader2 class="w-3 h-3 animate-spin" />
                      <span>Memperbarui...</span>
                    {:else}
                      <ArrowUpCircle class="w-3 h-3" />
                      <span>Perbarui ke v{agent.version}</span>
                    {/if}
                  </button>
                {/if}
              </div>

              <button
                type="button"
                disabled={isUninstalling || Boolean(installingAgentId)}
                onclick={() => handleUninstallAgent(agent)}
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 disabled:opacity-50 transition-colors"
              >
                {#if isUninstalling}
                  <Loader2 class="w-3 h-3 animate-spin" />
                  <span>Menghapus...</span>
                {:else}
                  <Trash2 class="w-3 h-3" />
                  <span>Hapus</span>
                {/if}
              </button>
            </div>
          {/if}

          <!-- Inline Env Editor -->
          {#if editingEnvAgentId === agent.id}
            <div
              class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 space-y-2"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                  <Terminal class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                  <span>Variabel Lingkungan Khusus (KEY=VALUE per baris)</span>
                </span>
                <button
                  type="button"
                  onclick={() => (editingEnvAgentId = null)}
                  class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </div>
              <textarea
                rows="3"
                bind:value={envEditorText}
                placeholder="ANTHROPIC_API_KEY=sk-ant-...&#10;OPENAI_API_KEY=sk-..."
                class="w-full px-2.5 py-2 text-[11px] font-mono rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-y"
              ></textarea>
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] text-[var(--text-muted)]">
                  Diteruskan saat proses agen ACP dijalankan (seperti API key atau konfigurasi proxy).
                </span>
                <button
                  type="button"
                  disabled={isSavingEnv}
                  onclick={() => handleSaveEnv(agent)}
                  class="px-3 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                >
                  {isSavingEnv ? 'Menyimpan...' : 'Simpan Env'}
                </button>
              </div>
            </div>
          {/if}

          <!-- Live Install / Download Progress Banner -->
          {#if isInstalling && installProgress}
            <div
              class="rounded-lg px-3 py-2 text-[11px] flex flex-col gap-1.5 border border-[var(--accent-blue)]/35 bg-[var(--accent-blue)]/8 text-[var(--text-primary)]"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0 font-mono text-[10px]">
                  <Loader2 class="w-3 h-3 text-[var(--accent-blue)] animate-spin shrink-0" />
                  {#if installProgress.stage === 'connecting'}
                    <span>Menghubungkan ke server unduhan...</span>
                  {:else if installProgress.stage === 'verifying'}
                    <span>Memverifikasi integritas SHA-256...</span>
                  {:else if installProgress.stage === 'extracting'}
                    <span>Mengekstrak paket agen...</span>
                  {:else if installProgress.totalBytes > 0}
                    <span>
                      Mengunduh {formatBytesMb(installProgress.downloadedBytes)} / {formatBytesMb(installProgress.totalBytes)} ({installProgress.percent ?? 0}%)
                    </span>
                  {:else}
                    <span>Mengunduh {formatBytesMb(installProgress.downloadedBytes)}...</span>
                  {/if}
                </div>
                {#if installProgress.stage === 'connecting' || installProgress.stage === 'downloading'}
                  <button
                    type="button"
                    onclick={() => handleCancelInstall(agent.id)}
                    class="px-2 py-0.5 rounded text-[10px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 shrink-0"
                  >
                    Batalkan
                  </button>
                {/if}
              </div>
              {#if installProgress.stage === 'downloading' && installProgress.totalBytes > 0}
                <div class="w-full h-1.5 rounded-full bg-[var(--bg-primary)] overflow-hidden">
                  <div
                    class="h-full bg-[var(--accent-blue)] transition-all duration-150"
                    style="width: {installProgress.percent ?? 0}%"
                  ></div>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Live OAuth Progress Banner -->
          {#if isAuthenticating || authProgress}
            <div
              class="rounded-lg px-3 py-2.5 text-[11px] flex flex-col gap-2 border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/10 text-[var(--text-primary)]"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-start gap-2 min-w-0">
                  <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                  <span class="leading-relaxed">
                    {authProgress?.message || 'Menunggu proses autentikasi Google (oauth-personal) di browser...'}
                  </span>
                </div>
                <button
                  type="button"
                  onclick={() => handleCancelAuth(agent.id)}
                  class="px-2 py-0.5 rounded text-[10px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 shrink-0"
                >
                  Batalkan
                </button>
              </div>
              {#if authProgress?.authUrl}
                <div class="pl-5">
                  <button
                    type="button"
                    onclick={() => window.api?.acp?.openAuthUrl(authProgress.authUrl)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
                  >
                    <ExternalLink class="w-3 h-3" />
                    <span>Buka Tautan Login di Browser</span>
                  </button>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Live Handshake Test Result -->
          {#if testRes}
            <div
              class="rounded-lg px-3 py-2 text-[11px] flex items-start gap-2 border {testRes.ok
                ? 'bg-[var(--accent-green)]/10 border-[var(--accent-green)]/30 text-[var(--accent-green)]'
                : 'bg-[var(--accent-red)]/10 border-[var(--accent-red)]/30 text-[var(--accent-red)]'}"
            >
              {#if testRes.ok}
                <CheckCircle2 class="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {:else}
                <AlertCircle class="w-3.5 h-3.5 shrink-0 mt-0.5" />
              {/if}
              <span class="leading-relaxed">{testRes.message}</span>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

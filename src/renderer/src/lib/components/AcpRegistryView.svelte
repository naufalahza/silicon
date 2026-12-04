<script>
  import { onMount } from 'svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'
  import {
    Search,
    RefreshCw,
    Download,
    Trash2,
    CheckCircle2,
    AlertCircle,
    Loader2,
    ArrowUpRight,
    ArrowUpCircle,
    GitBranch,
    Link,
    FileText,
    SlidersHorizontal,
    X
  } from 'lucide-svelte'

  const OFFICIAL_REGISTRY_URL =
    'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json'
  const ACP_LEARN_MORE_URL = 'https://agentclientprotocol.com/'

  let {
    registryUrl = OFFICIAL_REGISTRY_URL,
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let registryAgents = $state([])
  let installedAgents = $state([])
  let registryVersion = $state('')
  let fetchedAt = $state('')
  let fromCache = $state(false)
  let isLoadingRegistry = $state(false)
  let registryError = $state('')
  let actionError = $state('')

  let filterTab = $state('all') // 'all' | 'installed' | 'not-installed'
  let searchText = $state('')

  let installingAgentId = $state(null)
  let installProgressByAgent = $state({}) // { [agentId]: { stage, downloadedBytes, totalBytes, percent } }
  let uninstallingAgentId = $state(null)

  function formatBytesMb(bytes) {
    if (!bytes || bytes <= 0) return '0 MB'
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  let installedById = $derived.by(() => {
    const map = {}
    for (const item of installedAgents) {
      map[item.id] = item
    }
    return map
  })

  let mergedAgents = $derived.by(() => {
    const seen = new Set()
    const list = []

    for (const agent of registryAgents) {
      seen.add(agent.id)
      const inst = installedById[agent.id] || null
      list.push({
        ...agent,
        installed: Boolean(inst),
        enabled: inst ? inst.enabled !== false : false,
        installedVersion: inst?.version || null,
        hasUpdate: Boolean(inst && agent.version && inst.version !== agent.version),
        installedInfo: inst
      })
    }

    for (const inst of installedAgents) {
      if (seen.has(inst.id)) continue
      list.push({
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
      })
    }

    return list
  })

  let counts = $derived.by(() => {
    let installed = 0
    let notInstalled = 0
    for (const item of mergedAgents) {
      if (item.installed) installed += 1
      else notInstalled += 1
    }
    return {
      all: mergedAgents.length,
      installed,
      notInstalled
    }
  })

  let displayItems = $derived.by(() => {
    const q = searchText.trim().toLowerCase()
    return mergedAgents.filter((item) => {
      if (filterTab === 'installed' && !item.installed) return false
      if (filterTab === 'not-installed' && item.installed) return false
      if (!q) return true
      return (
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.id || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q) ||
        String(item.preferredDistribution || item.distributionType || '').toLowerCase().includes(q)
      )
    })
  })

  function openExternalUrl(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  async function loadRegistry(forceRefresh = false) {
    if (isLoadingRegistry) return
    isLoadingRegistry = true
    registryError = ''
    try {
      const effectiveUrl = (registryUrl || '').trim() || OFFICIAL_REGISTRY_URL
      const res = await window.api?.acp?.fetchRegistry({
        registryUrlOverride: effectiveUrl,
        forceRefresh
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
      }
      if (res?.ok) {
        registryAgents = Array.isArray(res.agents) ? res.agents : []
        registryVersion = res.version || '1.0.0'
        fetchedAt = res.fetchedAt || ''
        fromCache = Boolean(res.fromCache)
        if (forceRefresh) {
          onNotify('ACP Registry diperbarui', `${registryAgents.length} agen tersedia di katalog.`)
        }
      } else {
        registryAgents = []
        registryError = res?.error || 'Tidak dapat memuat katalog ACP Registry.'
      }
    } catch (err) {
      registryError = err?.message || 'Gagal menjangkau ACP Registry.'
    } finally {
      isLoadingRegistry = false
    }
  }

  async function handleInstallAgent(agent) {
    if (!agent?.id || installingAgentId) return
    actionError = ''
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
      }
      onNotify(
        `Agen "${agent.name}" terpasang`,
        'Agen eksternal siap dikonfigurasi dan digunakan di Chat AI.'
      )
    } catch (err) {
      actionError = err?.message || `Gagal memasang agen "${agent.name}".`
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
    actionError = ''
    uninstallingAgentId = agent.id
    try {
      const res = await window.api?.acp?.uninstall(agent.id)
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
      }
      onNotify(`Agen "${agent.name}" dihapus`, 'Agen eksternal telah dihapus dari perangkat.')
    } catch (err) {
      actionError = err?.message || `Gagal menghapus agen "${agent.name}".`
    } finally {
      uninstallingAgentId = null
    }
  }

  let lastLoadedUrl = ''
  $effect(() => {
    const cleanUrl = (registryUrl || '').trim() || OFFICIAL_REGISTRY_URL
    if (lastLoadedUrl && cleanUrl !== lastLoadedUrl) {
      lastLoadedUrl = cleanUrl
      loadRegistry(true)
    }
  })

  onMount(() => {
    lastLoadedUrl = (registryUrl || '').trim() || OFFICIAL_REGISTRY_URL
    loadRegistry(false)

    const unsubAgents = window.api?.acp?.onAgentsUpdated?.((list) => {
      if (Array.isArray(list)) {
        installedAgents = list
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
      unsubAgents?.()
      unsubInstall?.()
    }
  })
</script>

<div class="flex-1 h-full overflow-y-auto bg-[var(--bg-primary)] text-[var(--text-primary)] select-text">
  <div class="max-w-7xl mx-auto px-6 py-6 space-y-5">
    <!-- Top Header -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="flex items-center gap-2.5">
          <h1 class="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            ACP Registry
          </h1>
          {#if registryVersion && !registryError}
            <span class="text-[11px] font-sans text-[var(--text-muted)]">
              v{registryVersion}
            </span>
          {/if}
        </div>
        {#if fetchedAt && !registryError}
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            {counts.all} agen tersedia · {counts.installed} terpasang ·
            {fromCache ? 'Cache lokal' : 'Langsung dari CDN'} · Disinkronkan
            {new Date(fetchedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
          </p>
        {/if}
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={isLoadingRegistry}
          onclick={() => loadRegistry(true)}
          title="Muat ulang katalog ACP Registry"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
        >
          <RefreshCw class="w-3.5 h-3.5 {isLoadingRegistry ? 'animate-spin text-[var(--accent-blue)]' : ''}" />
          <span>Segarkan</span>
        </button>

        <button
          type="button"
          onclick={() => onOpenSettings('external-agents')}
          title="Atur agen terinstal, autentikasi, dan environment di Setelan"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <SlidersHorizontal class="w-3.5 h-3.5" />
          <span>Kelola Terinstal</span>
        </button>

        <button
          type="button"
          onclick={() => openExternalUrl(ACP_LEARN_MORE_URL)}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <span>Learn More</span>
          <ArrowUpRight class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
        </button>
      </div>
    </div>

    <!-- Search Input & Segmented Filter Tabs -->
    <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
      <div class="relative flex-1 min-w-0">
        <Search
          class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          type="text"
          bind:value={searchText}
          placeholder="Cari agen..."
          class="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
        />
        {#if searchText}
          <button
            type="button"
            onclick={() => (searchText = '')}
            aria-label="Hapus pencarian agen"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        {/if}
      </div>

      <div
        role="tablist"
        aria-label="Filter status agen ACP"
        class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5 shrink-0 self-start sm:self-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={filterTab === 'all'}
          onclick={() => (filterTab = 'all')}
          class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors {filterTab === 'all'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          Semua ({counts.all})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filterTab === 'installed'}
          onclick={() => (filterTab = 'installed')}
          class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors {filterTab === 'installed'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          Terpasang ({counts.installed})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filterTab === 'not-installed'}
          onclick={() => (filterTab = 'not-installed')}
          class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors {filterTab === 'not-installed'
            ? 'bg-[var(--bg-surface)] text-[var(--accent-blue)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        >
          Belum Terpasang ({counts.notInstalled})
        </button>
      </div>
    </div>

    <!-- Transparent Error Banners (Zero-Fallback) -->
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

    {#if actionError}
      <div
        role="alert"
        class="rounded-xl border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 p-3 flex items-start justify-between gap-3"
      >
        <div class="flex items-start gap-2 min-w-0">
          <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
          <p class="text-xs text-[var(--text-primary)] leading-relaxed">{actionError}</p>
        </div>
        <button
          type="button"
          onclick={() => (actionError = '')}
          aria-label="Tutup pesan kesalahan"
          class="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    {/if}

    <!-- Agent Cards List -->
    {#if isLoadingRegistry && displayItems.length === 0}
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-10 flex items-center justify-center gap-2.5 text-xs text-[var(--text-secondary)]"
      >
        <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
        <span>Mengambil daftar agen dari ACP Registry...</span>
      </div>
    {:else if displayItems.length === 0}
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-10 text-center text-xs text-[var(--text-muted)]"
      >
        {#if searchText.trim()}
          Tidak ada agen yang cocok dengan pencarian "{searchText.trim()}".
        {:else if filterTab === 'installed'}
          Belum ada agen eksternal yang terpasang. Pilih tab <strong class="text-[var(--text-primary)]">Semua</strong> atau <strong class="text-[var(--text-primary)]">Belum Terpasang</strong> untuk memasang agen.
        {:else if filterTab === 'not-installed'}
          Semua agen dari katalog sudah terpasang.
        {:else}
          Daftar agen ACP Registry kosong.
        {/if}
      </div>
    {:else}
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 pb-6">
        {#each displayItems as agent (agent.id)}
          {@const isInstalling = installingAgentId === agent.id}
          {@const installProgress = installProgressByAgent[agent.id] || null}
          {@const isUninstalling = uninstallingAgentId === agent.id}
          {@const distLabel = String(agent.preferredDistribution || agent.distributionType || 'acp').toUpperCase()}

          <div
            class="rounded-xl border bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3 transition-colors {agent.installed
              ? 'border-[var(--accent-green)]/40'
              : 'border-[var(--border-color)] hover:border-[var(--accent-blue)]/40'}"
          >
            <div class="space-y-2.5 min-w-0">
              <!-- Card Header: Icon + Name + Version -->
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    class="w-8 h-8 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]/80 flex items-center justify-center shrink-0 overflow-hidden"
                  >
                    <AcpAgentIcon
                      {agent}
                      sizeClass="w-4 h-4"
                      fallbackClass="text-[var(--accent-blue)]"
                    />
                  </div>

                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span
                        class="text-sm font-semibold text-[var(--text-primary)] truncate"
                        title={agent.name}
                      >
                        {agent.name}
                      </span>
                    </div>
                    <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
                      {#if agent.installed}
                        <span
                          class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-[var(--accent-green)]/12 text-[var(--accent-green)]"
                        >
                          <CheckCircle2 class="w-2.5 h-2.5" />
                          <span>Terpasang</span>
                        </span>
                      {:else if !agent.supported}
                        <span
                          class="text-[10px] px-1.5 py-0.5 rounded font-medium bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)]"
                        >
                          Tidak didukung
                        </span>
                      {:else}
                        <span class="text-[10px] font-sans text-[var(--text-muted)] truncate">
                          {agent.id}
                        </span>
                      {/if}
                    </div>
                  </div>
                </div>

                <span
                  class="text-[11px] font-sans text-[var(--text-muted)] shrink-0 pt-0.5"
                  title={agent.installed && agent.hasUpdate ? `Terpasang v${agent.installedVersion} → Tersedia v${agent.version}` : `Versi ${agent.installed ? agent.installedVersion || agent.version : agent.version}`}
                >
                  {agent.installed ? agent.installedVersion || agent.version : agent.version}
                </span>
              </div>

              <!-- Card Description -->
              <p
                class="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2 min-h-[2.25rem]"
                title={agent.description || ''}
              >
                {agent.description || 'Agen eksternal standar Agent Client Protocol.'}
              </p>

              <!-- Live Install / Download Progress Banner -->
              {#if isInstalling && installProgress}
                <div
                  class="rounded-lg px-2.5 py-2 text-[11px] flex flex-col gap-1.5 border border-[var(--accent-blue)]/35 bg-[var(--accent-blue)]/8 text-[var(--text-primary)]"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 min-w-0 font-sans text-[10px]">
                      <Loader2 class="w-3 h-3 text-[var(--accent-blue)] animate-spin shrink-0" />
                      {#if installProgress.stage === 'connecting'}
                        <span class="truncate">Menghubungkan...</span>
                      {:else if installProgress.stage === 'verifying'}
                        <span class="truncate">Memverifikasi SHA-256...</span>
                      {:else if installProgress.stage === 'extracting'}
                        <span class="truncate">Mengekstrak...</span>
                      {:else if installProgress.totalBytes > 0}
                        <span class="truncate">
                          {formatBytesMb(installProgress.downloadedBytes)} / {formatBytesMb(installProgress.totalBytes)} ({installProgress.percent ?? 0}%)
                        </span>
                      {:else}
                        <span class="truncate">Mengunduh {formatBytesMb(installProgress.downloadedBytes)}...</span>
                      {/if}
                    </div>
                    {#if installProgress.stage === 'connecting' || installProgress.stage === 'downloading'}
                      <button
                        type="button"
                        onclick={() => handleCancelInstall(agent.id)}
                        class="px-1.5 py-0.5 rounded text-[10px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 shrink-0"
                      >
                        Batal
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
            </div>

            <!-- Card Footer: Distribution Badge + Metadata Links + Actions -->
            <div class="pt-2.5 border-t border-[var(--border-color)]/50 flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                <span
                  class="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] shrink-0"
                >
                  {distLabel}
                </span>

                {#if agent.repository}
                  <button
                    type="button"
                    onclick={() => openExternalUrl(agent.repository)}
                    title={`Repositori: ${agent.repository}`}
                    aria-label={`Repositori ${agent.name}`}
                    class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                  >
                    <GitBranch class="w-3 h-3" />
                  </button>
                {/if}

                {#if agent.website}
                  <button
                    type="button"
                    onclick={() => openExternalUrl(agent.website)}
                    title={`Situs: ${agent.website}`}
                    aria-label={`Situs ${agent.name}`}
                    class="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                  >
                    <Link class="w-3 h-3" />
                  </button>
                {/if}

                {#if agent.license}
                  <span
                    title={`Lisensi: ${agent.license}`}
                    class="inline-flex items-center gap-1 text-[10px] font-sans text-[var(--text-muted)] truncate max-w-[72px]"
                  >
                    <FileText class="w-2.5 h-2.5 shrink-0" />
                    <span class="truncate">{agent.license}</span>
                  </span>
                {/if}
              </div>

              <!-- Right Action Buttons -->
              <div class="flex items-center gap-1 shrink-0">
                {#if !agent.installed}
                  <button
                    type="button"
                    disabled={!agent.supported || Boolean(installingAgentId)}
                    onclick={() => handleInstallAgent(agent)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/50 disabled:opacity-40 transition-colors"
                  >
                    {#if isInstalling}
                      <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)]" />
                      <span>Memasang</span>
                    {:else}
                      <Download class="w-3 h-3 text-[var(--accent-blue)]" />
                      <span>Pasang</span>
                    {/if}
                  </button>
                {:else}
                  {#if agent.hasUpdate}
                    <button
                      type="button"
                      disabled={Boolean(installingAgentId)}
                      onclick={() => handleInstallAgent(agent)}
                      title={`Perbarui ke v${agent.version}`}
                      class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20 disabled:opacity-50 transition-colors"
                    >
                      {#if isInstalling}
                        <Loader2 class="w-3 h-3 animate-spin" />
                      {:else}
                        <ArrowUpCircle class="w-3 h-3" />
                        <span>Perbarui</span>
                      {/if}
                    </button>
                  {/if}

                  <button
                    type="button"
                    onclick={() => onOpenSettings('external-agents')}
                    title="Atur autentikasi, status aktif, & environment"
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <SlidersHorizontal class="w-3 h-3" />
                    <span>Atur</span>
                  </button>

                  <button
                    type="button"
                    disabled={isUninstalling || Boolean(installingAgentId)}
                    onclick={() => handleUninstallAgent(agent)}
                    title="Hapus agen dari perangkat"
                    aria-label={`Hapus agen ${agent.name}`}
                    class="p-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 disabled:opacity-50 transition-colors"
                  >
                    {#if isUninstalling}
                      <Loader2 class="w-3 h-3 animate-spin" />
                    {:else}
                      <Trash2 class="w-3 h-3" />
                    {/if}
                  </button>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

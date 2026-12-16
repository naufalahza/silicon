<script>
  import { onMount } from 'svelte'
  import {
    Plug,
    RefreshCw,
    Trash2,
    CheckCircle2,
    AlertCircle,
    Loader2,
    Terminal,
    ExternalLink,
    RotateCcw,
    Play,
    SlidersHorizontal,
    LogIn,
    LogOut,
    ShieldCheck,
    X,
    Store,
    Sparkles
  } from 'lucide-svelte'
  import AcpAgentIcon from './AcpAgentIcon.svelte'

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

  let installedAgents = $state([])
  let isLoadingInstalled = $state(false)
  let uninstallingAgentId = $state(null)
  let togglingAgentId = $state(null)
  let settingActiveAgentId = $state(null)
  let testingAgentId = $state(null)
  let testResults = $state({}) // { [agentId]: { ok, message, authMethods } }
  let fetchingModelsAgentId = $state(null)
  let modelFetchErrors = $state({}) // { [agentId]: { message, requiresAuth } }
  let selectingModelAgentId = $state(null)
  let authenticatingAgentId = $state(null)
  let loggingOutAgentId = $state(null)
  let authProgressByAgent = $state({}) // { [agentId]: { status, message, authUrl, methodId } }

  // Env Editor State
  let editingEnvAgentId = $state(null)
  let envEditorText = $state('')
  let isSavingEnv = $state(false)

  let enabledCount = $derived(
    installedAgents.filter((a) => a.enabled !== false).length
  )

  function supportsOAuthPersonal(agent) {
    if (!agent) return false
    if (agent.id === 'antigravity-acp' || agent.id === 'gemini') return true
    const methods = agent.auth?.authMethods || []
    return methods.some((m) => m?.id === 'oauth-personal')
  }

  function supportsLogoutAction(agent) {
    if (!agent) return false
    if (agent.auth?.supportsLogout) return true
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

  function openExternalUrl(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  async function openAcpRegistryInMainWindow() {
    try {
      await window.api?.acp?.openRegistryTab?.()
    } catch {
      onFeedback('error', 'Tidak dapat membuka tab ACP Registry di jendela utama.')
    }
  }

  async function loadInstalledAgents(showSuccessToast = false) {
    if (isLoadingInstalled) return
    isLoadingInstalled = true
    try {
      const list = await window.api?.acp?.listInstalled?.()
      if (Array.isArray(list)) {
        installedAgents = list
        onInstalledChange(list)
      }
      if (showSuccessToast) {
        onFeedback('success', `Daftar agen eksternal diperbarui (${installedAgents.length} terinstal).`)
      }
    } catch (err) {
      onFeedback('error', err?.message || 'Gagal memuat daftar agen eksternal terinstal.')
    } finally {
      isLoadingInstalled = false
    }
  }

  async function handleUninstallAgent(agent) {
    if (!agent?.id || uninstallingAgentId) return
    uninstallingAgentId = agent.id
    try {
      const res = await window.api?.acp?.uninstall(agent.id)
      if (activeAgentId === agent.id) {
        onActiveAgentChange(null)
      }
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
      const nextEnabled = !(agent.enabled !== false)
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
    if (!agent?.id || settingActiveAgentId || agent.enabled === false) return
    if (activeAgentId === agent.id) {
      onFeedback('success', `Agen ACP "${agent.name}" sudah aktif sebagai agen utama di Chat AI.`)
      return
    }
    settingActiveAgentId = agent.id
    try {
      const res = await window.api?.acp?.setActiveAgent(agent.id)
      const resolvedId = res?.activeAgentId ?? agent.id
      onActiveAgentChange(resolvedId)
      onFeedback('success', `Agen ACP "${agent.name}" sekarang aktif digunakan di Chat AI.`)
    } catch (err) {
      onFeedback('error', err?.message || 'Gagal mengatur agen ACP aktif.')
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

  async function handleFetchAgentModels(agent, forceRefresh = true) {
    if (!agent?.id || fetchingModelsAgentId) return
    fetchingModelsAgentId = agent.id
    const nextErrs = { ...modelFetchErrors }
    delete nextErrs[agent.id]
    modelFetchErrors = nextErrs

    try {
      const res = await window.api?.acp?.listModels({
        agentId: agent.id,
        workspacePath: workspacePath || null,
        forceRefresh
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
      if (!res?.ok) {
        modelFetchErrors = {
          ...modelFetchErrors,
          [agent.id]: {
            message: res?.message || `Gagal memuat model dari "${agent.name}".`,
            requiresAuth: Boolean(res?.requiresAuth)
          }
        }
        onFeedback('error', res?.message || `Gagal memuat daftar model ${agent.name}.`)
      } else {
        const count = Array.isArray(res.models) ? res.models.length : 0
        onFeedback(
          'success',
          count > 0
            ? `${count} model tersedia untuk "${agent.name}" berhasil dimuat dari kredensial akun.`
            : `"${agent.name}" menggunakan konfigurasi model bawaannya sendiri.`
        )
      }
    } catch (err) {
      const errMsg = err?.message || `Gagal mengambil model untuk "${agent.name}".`
      modelFetchErrors = {
        ...modelFetchErrors,
        [agent.id]: { message: errMsg, requiresAuth: false }
      }
      onFeedback('error', errMsg)
    } finally {
      fetchingModelsAgentId = null
    }
  }

  async function handleSelectPreferredModel(agent, modelId) {
    if (!agent?.id || !modelId || selectingModelAgentId) return
    selectingModelAgentId = agent.id
    try {
      const res = await window.api?.acp?.setPreferredModel({
        agentId: agent.id,
        model: modelId
      })
      if (Array.isArray(res?.installed)) {
        installedAgents = res.installed
        onInstalledChange(res.installed)
      }
    } catch (err) {
      onFeedback('error', err?.message || 'Gagal mengatur model agen eksternal.')
    } finally {
      selectingModelAgentId = null
    }
  }

  async function handleAuthenticateAgent(agent, methodId = 'oauth-personal', forceRelogin = false) {
    if (!agent?.id || authenticatingAgentId) return
    const friendlyAuthMethod = methodId === 'oauth-personal' ? 'Akun Google' : 'akun agen'
    authenticatingAgentId = agent.id
    authProgressByAgent = {
      ...authProgressByAgent,
      [agent.id]: {
        status: 'starting',
        methodId,
        authUrl: null,
        message: `Memulai autentikasi ${friendlyAuthMethod} untuk ${agent.name}...`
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
            message: res.message || `Berhasil login ke ${agent.name} dengan ${friendlyAuthMethod}.`
          }
        }
        onFeedback('success', res.message || `Berhasil login ke ${agent.name} (${friendlyAuthMethod}).`)
      } else if (!res?.cancelled) {
        testResults = {
          ...testResults,
          [agent.id]: {
            ok: false,
            message: res?.message || `Gagal melakukan autentikasi ${friendlyAuthMethod}.`
          }
        }
        onFeedback('error', res?.message || `Gagal melakukan autentikasi ${friendlyAuthMethod}.`)
      }
    } catch (err) {
      const errMsg = err?.message || `Gagal menjalankan autentikasi ${friendlyAuthMethod}.`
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
    envEditorText = formatEnvObjectToText(agent.customEnv || {})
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
    onFeedback('success', 'URL sumber ACP Registry dikembalikan ke default resmi.')
  }

  onMount(() => {
    loadInstalledAgents(false)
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
    return () => {
      unsub?.()
      unsubAuth?.()
    }
  })
</script>

<div class="space-y-4">
  <!-- Header -->
  <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Agen Eksternal Terinstal
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Atur agen eksternal standar Agent Client Protocol yang sudah terpasang, autentikasi akun, uji koneksi, dan variabel lingkungan.
      </p>
    </div>

    <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
      {#if enabledCount > 0}
        <span
          class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
        >
          <Plug class="w-3 h-3" />
          {enabledCount} Aktif
        </span>
      {/if}
      <button
        type="button"
        disabled={isLoadingInstalled}
        onclick={() => loadInstalledAgents(true)}
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
      >
        <RefreshCw class="w-3 h-3 {isLoadingInstalled ? 'animate-spin text-[var(--accent-blue)]' : ''}" />
        <span>Segarkan</span>
      </button>
      <button
        type="button"
        onclick={openAcpRegistryInMainWindow}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
      >
        <Store class="w-3.5 h-3.5" />
        <span>Jelajahi ACP Registry</span>
      </button>
    </div>
  </div>

  <!-- Registry URL Configuration -->
  <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-2">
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
          class="w-full px-2.5 py-1.5 text-xs font-sans rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
      </div>
      {#if registryUrl !== OFFICIAL_REGISTRY_URL}
        <button
          type="button"
          onclick={resetRegistryUrl}
          title="Kembalikan ke URL ACP Registry resmi"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Default</span>
        </button>
      {/if}
    </div>
    <p class="text-[11px] text-[var(--text-muted)]">
      Digunakan oleh tab <strong class="text-[var(--text-secondary)]">ACP Registry</strong> di jendela utama saat mencari dan memasang agen baru.
    </p>
  </div>

  <!-- Installed Agents List -->
  {#if isLoadingInstalled && installedAgents.length === 0}
    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]"
    >
      <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
      <span>Memuat agen eksternal terinstal...</span>
    </div>
  {:else if installedAgents.length === 0}
    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center space-y-3"
    >
      <div
        class="w-10 h-10 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center justify-center mx-auto"
      >
        <Plug class="w-5 h-5 text-[var(--accent-blue)]" />
      </div>
      <div class="space-y-1 max-w-md mx-auto">
        <div class="text-xs font-semibold text-[var(--text-primary)]">
          Belum ada agen eksternal terinstal
        </div>
        <p class="text-[11px] text-[var(--text-muted)] leading-relaxed">
          Pencarian dan penginstalan agen eksternal kini tersedia di tab khusus <strong class="text-[var(--text-secondary)]">ACP Registry</strong> pada jendela utama.
        </p>
      </div>
      <div>
        <button
          type="button"
          onclick={openAcpRegistryInMainWindow}
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
        >
          <Store class="w-3.5 h-3.5" />
          <span>Buka ACP Registry</span>
        </button>
      </div>
    </div>
  {:else}
    <div class="space-y-2.5">
      {#each installedAgents as agent (agent.id)}
        {@const isEnabled = agent.enabled !== false}
        {@const isUninstalling = uninstallingAgentId === agent.id}
        {@const isTesting = testingAgentId === agent.id}
        {@const isAuthenticating = authenticatingAgentId === agent.id}
        {@const isLoggingOut = loggingOutAgentId === agent.id}
        {@const authState = agent.auth || null}
        {@const isAuthenticated = Boolean(authState?.authenticated)}
        {@const hasOAuthPersonal = supportsOAuthPersonal(agent)}
        {@const authProgress = authProgressByAgent[agent.id] || null}
        {@const testRes = testResults[agent.id] || null}
        {@const envCount = Object.keys(agent.customEnv || {}).length}
        {@const isActiveInChat = activeAgentId === agent.id}

        <div
          class="rounded-xl border bg-[var(--bg-surface)] p-4 space-y-3 transition-colors {isEnabled
            ? 'border-[var(--accent-blue)]/40'
            : 'border-[var(--border-color)]'}"
        >
          <div class="flex items-start justify-between gap-3">
            <!-- Left: Icon + Metadata -->
            <div class="flex items-start gap-2.5 min-w-0 flex-1">
              <div
                class="w-8 h-8 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center justify-center shrink-0 overflow-hidden mt-0.5"
              >
                <AcpAgentIcon
                  {agent}
                  sizeClass="w-4 h-4"
                  fallbackClass="text-[var(--accent-blue)]"
                />
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs font-semibold text-[var(--text-primary)]">
                    {agent.name || agent.id}
                  </span>
                  {#if agent.version}
                    <span
                      class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)]/70 text-[var(--text-secondary)]"
                    >
                      v{agent.version}
                    </span>
                  {/if}
                  {#if agent.distributionType}
                    <span
                      class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--accent-purple)]/12 text-[var(--accent-purple)]"
                    >
                      {formatDistributionLabel(agent.distributionType)}
                    </span>
                  {/if}
                  <span
                    class="text-[10px] px-1.5 py-0.5 rounded font-medium {isEnabled
                      ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)]'
                      : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                  >
                    {isEnabled ? 'Aktif' : 'Nonaktif'}
                  </span>
                  {#if isEnabled && isActiveInChat}
                    <span
                      class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded font-medium bg-[var(--accent-purple)]/15 text-[var(--accent-purple)] border border-[var(--accent-purple)]/30"
                    >
                      <Plug class="w-2.5 h-2.5" />
                      <span>Digunakan di Chat</span>
                    </span>
                  {/if}
                  {#if isAuthenticated}
                    <span
                      class="inline-flex items-center gap-1 text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
                    >
                      <ShieldCheck class="w-2.5 h-2.5" />
                      <span>{authState?.methodId === 'oauth-personal' || !authState?.methodId ? 'Akun Google' : 'Terautentikasi'}</span>
                    </span>
                  {:else if hasOAuthPersonal}
                    <span
                      class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-yellow)]/12 text-[var(--accent-yellow)]"
                    >
                      Perlu Login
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
                    <span class="font-sans">{agent.license}</span>
                  {/if}
                  {#if agent.website}
                    <button
                      type="button"
                      onclick={() => openExternalUrl(agent.website)}
                      class="inline-flex items-center gap-0.5 text-[var(--accent-blue)] hover:underline"
                    >
                      <span>Situs</span>
                      <ExternalLink class="w-2.5 h-2.5" />
                    </button>
                  {/if}
                  {#if agent.repository}
                    <button
                      type="button"
                      onclick={() => openExternalUrl(agent.repository)}
                      class="inline-flex items-center gap-0.5 text-[var(--accent-blue)] hover:underline"
                    >
                      <span>Repositori</span>
                      <ExternalLink class="w-2.5 h-2.5" />
                    </button>
                  {/if}
                </div>
              </div>
            </div>

            <!-- Right: Enable Switch -->
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                role="switch"
                aria-checked={isEnabled}
                aria-label={`Aktifkan agen ${agent.name || agent.id}`}
                disabled={togglingAgentId === agent.id}
                onclick={() => handleToggleEnabled(agent)}
                class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {isEnabled
                  ? 'bg-[var(--accent-blue)]'
                  : 'bg-[var(--border-color)]'}"
              >
                <span
                  class="block w-4 h-4 rounded-full bg-white shadow transition-transform {isEnabled
                    ? 'translate-x-4'
                    : 'translate-x-0'}"
                ></span>
              </button>
            </div>
          </div>

          <!-- Management Action Row -->
          <div class="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-color)]/60 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              {#if isEnabled}
                <button
                  type="button"
                  disabled={settingActiveAgentId === agent.id}
                  onclick={() => handleToggleActiveInChat(agent)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50 {isActiveInChat
                    ? 'bg-[var(--accent-purple)] text-[var(--on-accent)] hover:opacity-90'
                    : 'border border-[var(--accent-purple)]/40 bg-[var(--accent-purple)]/10 text-[var(--accent-purple)] hover:bg-[var(--accent-purple)]/20'}"
                >
                  <Plug class="w-3 h-3" />
                  <span>{isActiveInChat ? 'Aktif di Chat' : 'Pakai di Chat'}</span>
                </button>
              {/if}

              {#if hasOAuthPersonal}
                <button
                  type="button"
                  disabled={isAuthenticating || isLoggingOut}
                  onclick={() => handleAuthenticateAgent(agent, 'oauth-personal', isAuthenticated)}
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50 {isAuthenticated
                    ? 'border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    : 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90'}"
                >
                  {#if isAuthenticating}
                    <Loader2 class="w-3 h-3 animate-spin" />
                    <span>Menunggu Login...</span>
                  {:else}
                    <LogIn class="w-3 h-3" />
                    <span>{isAuthenticated ? 'Ganti Akun Google' : 'Login Google'}</span>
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
                disabled={isTesting || isAuthenticating}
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
                disabled={fetchingModelsAgentId === agent.id || isAuthenticating}
                onclick={() => handleFetchAgentModels(agent, true)}
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
              >
                {#if fetchingModelsAgentId === agent.id}
                  <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)]" />
                  <span>Memuat Model...</span>
                {:else}
                  <Sparkles class="w-3 h-3 text-[var(--accent-blue)]" />
                  <span>Muat Model Akun</span>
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
            </div>

            <button
              type="button"
              disabled={isUninstalling}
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
                  class="px-3 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                >
                  {isSavingEnv ? 'Menyimpan...' : 'Simpan Env'}
                </button>
              </div>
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
                    {authProgress?.message || 'Menunggu proses autentikasi Google di browser...'}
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
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                  >
                    <ExternalLink class="w-3 h-3" />
                    <span>Buka Tautan Login di Browser</span>
                  </button>
                </div>
              {/if}
            </div>
          {/if}

          <!-- Discovered Models Based on Account Credentials -->
          {#if agent.modelsCatalog?.models?.length > 0 || modelFetchErrors[agent.id]}
            {@const catalog = agent.modelsCatalog}
            {@const fetchErr = modelFetchErrors[agent.id]}
            {@const activePrefModel = agent.preferredModel || catalog?.currentModelId || ''}
            {#if fetchErr}
              <div
                class="rounded-lg px-3 py-2 text-[11px] flex items-start gap-2 border {fetchErr.requiresAuth
                  ? 'bg-[var(--accent-yellow)]/10 border-[var(--accent-yellow)]/30 text-[var(--accent-yellow)]'
                  : 'bg-[var(--accent-red)]/10 border-[var(--accent-red)]/30 text-[var(--accent-red)]'}"
              >
                <AlertCircle class="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span class="leading-relaxed">{fetchErr.message}</span>
              </div>
            {/if}
            {#if catalog?.models?.length > 0}
              <div class="rounded-lg border border-[var(--border-color)]/80 bg-[var(--bg-primary)]/70 p-2.5 space-y-2">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                    <Sparkles class="w-3 h-3 text-[var(--accent-blue)]" />
                    <span>Model Akun ({catalog.models.length})</span>
                    {#if catalog.tier?.name}
                      <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]">
                        {catalog.tier.name}
                      </span>
                    {/if}
                  </div>
                  {#if catalog.thinkingLevels?.length > 0}
                    <span class="text-[10px] font-sans text-[var(--text-muted)]">
                      Thinking: {catalog.thinkingLevels.join(', ')}
                    </span>
                  {/if}
                </div>
                <div class="flex flex-wrap gap-1.5">
                  {#each catalog.models as m (m.id)}
                    {@const isChosen = activePrefModel.toLowerCase() === m.id.toLowerCase() || activePrefModel.toLowerCase() === m.name.toLowerCase()}
                    <button
                      type="button"
                      disabled={selectingModelAgentId === agent.id}
                      onclick={() => handleSelectPreferredModel(agent, m.id)}
                      title={`${m.name} (${m.id})`}
                      class="px-2 py-0.5 rounded-md text-[11px] font-sans border transition-colors {isChosen
                        ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] font-medium'
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-blue)]/50'}"
                    >
                      {m.name}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}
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

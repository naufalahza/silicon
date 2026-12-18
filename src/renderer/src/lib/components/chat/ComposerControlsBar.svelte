<script>
  import { Check, Loader2, Settings, Plug, Store, RefreshCw } from 'lucide-svelte'
  import AcpAgentIcon from '../AcpAgentIcon.svelte'

  let {
    isSidebarMode = false,
    showContextWindow = false,
    contextWindowInfo = null,
    openDropdown = $bindable(null),
    acpAgents = [],
    selectedExternalAgentId = null,
    selectedModel = '',
    selectedThinking = $bindable('Medium'),
    selectedAgentMode = $bindable('default'),
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    onChooseExternalAgent = () => {},
    onRefreshModels = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onAiDefaultsChanged = () => {},
    onAuthenticateAcp = null,
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {}
  } = $props()

  const AGENT_MODE_OPTIONS = [
    { id: 'default', label: 'Default', desc: 'Konfirmasi izin sesuai standar' },
    { id: 'accept-edit', label: 'Accept-edit', desc: 'Izinkan otomatis edit & roadmap' },
    { id: 'auto', label: 'Auto', desc: 'Jalankan alat & izin otomatis' },
    { id: 'plan', label: 'Plan', desc: 'Rencana saja tanpa menulis berkas' }
  ]

  let activeAgentModeMeta = $derived(
    AGENT_MODE_OPTIONS.find((m) => m.id === selectedAgentMode) || AGENT_MODE_OPTIONS[0]
  )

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

  function getModelTriggerLabel() {
    if (activeExternalAgent) return effectiveExternalModelLabel
    return 'Belum ada agen'
  }
</script>

<div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1 text-xs font-sans text-[var(--text-secondary)]">
  <div class="flex items-center gap-2 min-w-0">
    <div class="relative min-w-0" data-ai-composer-dropdown>
      <button
        type="button"
        onclick={() => {
          const nextOpen = openDropdown !== 'agent'
          openDropdown = nextOpen ? 'agent' : null
          if (nextOpen) onRefreshModels()
        }}
        class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} transition-colors focus:outline-none {activeExternalAgent
          ? 'text-[var(--text-primary)] font-medium'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
        title={activeExternalAgent
          ? `Menggunakan agen ACP: ${activeExternalAgent.name}`
          : 'Belum ada agen ACP aktif'}
      >
        {#if activeExternalAgent}
          <AcpAgentIcon agent={activeExternalAgent} sizeClass="w-3.5 h-3.5" fallbackClass="text-[var(--text-primary)]" />
        {:else}
          <Plug class="w-3 h-3 shrink-0" />
        {/if}
        <span class="truncate">
          {activeExternalAgent ? activeExternalAgent.name : 'Pilih Agen ACP'}
        </span>
      </button>

      {#if openDropdown === 'agent'}
        <div
          onwheel={(e) => e.stopPropagation()}
          class="absolute left-0 bottom-full mb-2 w-60 max-h-72 overflow-y-auto rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
        >
          <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Agen ACP
          </div>
          {#if acpAgents.length > 0}
            {#each acpAgents as agent (agent.id)}
              <button
                type="button"
                onclick={() => {
                  openDropdown = null
                  onChooseExternalAgent(agent.id)
                }}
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
          {:else}
            <div class="px-3 py-2 text-[11px] font-sans text-[var(--text-muted)] leading-relaxed">
              Belum ada agen ACP terpasang atau aktif.
            </div>
          {/if}
          <div class="my-1.5"></div>
          <button
            type="button"
            onclick={() => {
              openDropdown = null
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
              openDropdown = null
              onOpenAiSettings('external-agents')
            }}
            class="w-full px-3 py-1.5 text-left text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-1.5"
          >
            <Settings class="w-3 h-3 shrink-0" />
            <span>Kelola Agen ACP...</span>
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

  <div class="flex items-center gap-2 shrink-0">
    <div class="relative" data-ai-composer-dropdown>
      <button
        type="button"
        onclick={() => {
          const nextOpen = openDropdown !== 'model'
          openDropdown = nextOpen ? 'model' : null
          if (nextOpen) {
            if (activeExternalAgent) {
              onFetchExternalAgentModels(activeExternalAgent.id, externalModelList.length === 0)
            } else {
              onRefreshModels()
            }
          }
        }}
        class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] {isSidebarMode ? 'max-w-[140px]' : 'max-w-[220px]'} hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        title={getModelTriggerLabel()}
      >
        {#if activeExternalAgent && externalAgentModelsState?.loading}
          <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)] shrink-0" />
        {/if}
        <span class="truncate">{getModelTriggerLabel()}</span>
      </button>

      {#if openDropdown === 'model'}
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
                    openDropdown = null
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
                    openDropdown = null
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
            <div class="px-3 py-2.5 space-y-2">
              <div class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Model Agen ACP
              </div>
              <p class="text-[11px] font-sans text-[var(--text-muted)] leading-relaxed">
                Pasang dan aktifkan agen ACP terlebih dahulu untuk memilih model AI.
              </p>
              <button
                type="button"
                onclick={() => {
                  openDropdown = null
                  onOpenAiSettings('external-agents')
                }}
                class="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
              >
                Kelola Agen ACP
              </button>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    {#if !activeExternalAgent || effectiveThinkingOptions.length > 0}
      <div class="relative ml-1.5" data-ai-composer-dropdown>
        <button
          type="button"
          onclick={() => (openDropdown = openDropdown === 'thinking' ? null : 'thinking')}
          class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        >
          <span>{activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}</span>
        </button>

        {#if openDropdown === 'thinking'}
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
                  openDropdown = null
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
        onclick={() => (openDropdown = openDropdown === 'mode' ? null : 'mode')}
        title={`Mode Agent: ${activeAgentModeMeta.label} — ${activeAgentModeMeta.desc}`}
        class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
      >
        <span>{activeAgentModeMeta.label}</span>
      </button>

      {#if openDropdown === 'mode'}
        <div
          onwheel={(e) => e.stopPropagation()}
          class="absolute right-0 bottom-full mb-2 w-56 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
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
                onAiDefaultsChanged(selectedModel, selectedThinking, modeOpt.id)
                openDropdown = null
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

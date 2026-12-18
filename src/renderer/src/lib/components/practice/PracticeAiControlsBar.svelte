<script>
  import { onMount } from 'svelte'
  import { Check, Loader2, Settings, Plug, Store, RefreshCw } from 'lucide-svelte'
  import AcpAgentIcon from '../AcpAgentIcon.svelte'
  import { formatTokenCompact, resolveClientModelContextLimit } from '../chat/chatHelpers.js'

  let {
    acpAgents = [],
    selectedExternalAgentId = null,
    selectedModel = '',
    selectedThinking = 'Medium',
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    totalTokensUsed = 0,
    onChooseExternalAgent = () => {},
    onRefreshModels = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onAiDefaultsChanged = () => {},
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {}
  } = $props()

  let openDropdown = $state(null)
  let rootEl = $state(null)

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
    if (!activeExternalAgent) return 'Belum ada agen'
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

  let tokenSummary = $derived.by(() => {
    const cleanModel = String(effectiveExternalModelValue || selectedModel || '').trim()
    const maxTokens = resolveClientModelContextLimit(cleanModel)
    const used = Math.max(0, Number(totalTokensUsed) || 0)
    const pctRaw = maxTokens > 0 ? Math.min(100, (used / maxTokens) * 100) : 0
    const pctText = pctRaw > 0 && pctRaw < 1 ? pctRaw.toFixed(1) : String(Math.round(pctRaw))
    return {
      used,
      maxTokens,
      pctRaw,
      text: `${pctText}% • ${formatTokenCompact(used)} / ${formatTokenCompact(maxTokens)}`
    }
  })

  onMount(() => {
    const handlePointerDown = (event) => {
      if (!openDropdown) return
      if (rootEl && !rootEl.contains(event.target)) {
        openDropdown = null
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && openDropdown) {
        openDropdown = null
      }
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  })
</script>

<div
  bind:this={rootEl}
  class="flex flex-wrap items-center justify-end gap-2 text-xs font-sans text-[var(--text-secondary)]"
>
  <div class="relative min-w-0">
    <button
      type="button"
      onclick={() => {
        const nextOpen = openDropdown !== 'agent'
        openDropdown = nextOpen ? 'agent' : null
        if (nextOpen) onRefreshModels()
      }}
      class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] max-w-[180px] transition-colors focus:outline-none {activeExternalAgent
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
        class="absolute right-0 top-full mt-2 w-60 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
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
        <div class="my-1.5 border-t border-[var(--border-subtle)]"></div>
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

  <span
    class="text-[11px] font-sans tabular-nums whitespace-nowrap shrink-0 select-none {tokenSummary.pctRaw >= 90
      ? 'text-[var(--accent-red)]'
      : tokenSummary.pctRaw >= 75
        ? 'text-[var(--accent-yellow)]'
        : 'text-[var(--text-muted)]'}"
    title={`Total Token Digunakan: ${tokenSummary.used.toLocaleString('id-ID')} / ${tokenSummary.maxTokens.toLocaleString('id-ID')} token`}
  >
    {tokenSummary.text}
  </span>

  <div class="relative">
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
      class="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] max-w-[180px] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
      title={effectiveExternalModelLabel}
    >
      {#if activeExternalAgent && externalAgentModelsState?.loading}
        <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)] shrink-0" />
      {/if}
      <span class="truncate">{effectiveExternalModelLabel}</span>
    </button>

    {#if openDropdown === 'model'}
      <div
        onwheel={(e) => e.stopPropagation()}
        class="absolute right-0 top-full mt-2 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
      >
        {#if activeExternalAgent}
          <div class="px-3 py-1 flex items-center justify-between gap-2">
            <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)] truncate">
              Model {activeExternalAgent.name}
            </span>
            <button
              type="button"
              onclick={(e) => {
                e.stopPropagation()
                onFetchExternalAgentModels(activeExternalAgent.id, true)
              }}
              class="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors shrink-0"
              title="Muat ulang daftar model agen"
            >
              <RefreshCw class="w-3 h-3 {externalAgentModelsState?.loading ? 'animate-spin' : ''}" />
            </button>
          </div>
          {#if externalAgentModelsState?.loading && externalModelList.length === 0}
            <div class="px-3 py-2 text-xs text-[var(--text-muted)] flex items-center gap-2">
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              <span>Memuat katalog model...</span>
            </div>
          {:else if externalModelList.length > 0}
            {#each externalModelList as m (m.id)}
              <button
                type="button"
                onclick={() => {
                  onSelectExternalModel(activeExternalAgent.id, m.id)
                  openDropdown = null
                }}
                class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] transition-colors {effectiveExternalModelValue.toLowerCase() ===
                m.id.toLowerCase()
                  ? 'text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--text-primary)]'}"
              >
                <span class="truncate" title={m.id}>{m.name}</span>
                {#if effectiveExternalModelValue.toLowerCase() === m.id.toLowerCase()}
                  <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                {/if}
              </button>
            {/each}
          {:else}
            <div class="px-3 py-2 text-[11px] font-sans text-[var(--text-muted)] leading-relaxed">
              {externalAgentModelsState?.error || 'Agen menggunakan model bawaan atau memerlukan konfigurasi di Setelan.'}
            </div>
          {/if}
        {:else}
          <div class="px-3 py-2 text-[11px] font-sans text-[var(--text-muted)] leading-relaxed">
            Pilih agen ACP terlebih dahulu untuk melihat daftar modelnya.
          </div>
        {/if}
      </div>
    {/if}
  </div>

  {#if !activeExternalAgent || effectiveThinkingOptions.length > 0}
    <div class="relative">
      <button
        type="button"
        onclick={() => (openDropdown = openDropdown === 'thinking' ? null : 'thinking')}
        class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        title="Kemampuan Berpikir"
      >
        <span>{activeExternalAgent ? effectiveExternalThinkingValue : selectedThinking}</span>
      </button>

      {#if openDropdown === 'thinking'}
        <div
          onwheel={(e) => e.stopPropagation()}
          class="absolute right-0 top-full mt-2 w-36 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 cursor-default"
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
</div>

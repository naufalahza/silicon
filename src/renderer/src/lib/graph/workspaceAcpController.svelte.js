import {
  resolveActiveExternalModelValue,
  resolveEffectiveThinkingOptions,
  resolveActiveExternalThinkingValue,
  computeSeededExternalModels,
  buildFetchedExternalModelEntry
} from './workspaceAcpHelpers.js'

export function createWorkspaceAcpController({ getWorkspacePath }) {
  let availableModels = $state([])
  let acpAgents = $state([])
  let selectedExternalAgentId = $state(null)
  let selectedModel = $state('gemini-4-hydrogen')
  let selectedThinking = $state('Medium')
  let selectedAgentMode = $state('default')
  let externalModelsByAgent = $state({})
  let selectedExternalModelByAgent = $state({})
  let selectedExternalThinkingByAgent = $state({})
  const lastBackendPreferredModelByAgent = {}
  const lastBackendPreferredThinkingByAgent = {}

  let activeExternalAgent = $derived(
    acpAgents.find((a) => a.id === selectedExternalAgentId) || null
  )
  let activeExternalModelState = $derived(
    selectedExternalAgentId ? externalModelsByAgent[selectedExternalAgentId] || null : null
  )
  let activeExternalModelList = $derived(
    Array.isArray(activeExternalModelState?.models) ? activeExternalModelState.models : []
  )
  let activeExternalModelValue = $derived(
    resolveActiveExternalModelValue({
      selectedExternalAgentId,
      selectedExternalModelByAgent,
      activeExternalAgent,
      activeExternalModelState,
      activeExternalModelList
    })
  )
  let activeExternalModelObj = $derived.by(() => {
    if (!activeExternalModelValue || activeExternalModelList.length === 0) return null
    const lower = activeExternalModelValue.toLowerCase()
    return (
      activeExternalModelList.find(
        (m) => m.id.toLowerCase() === lower || m.name.toLowerCase() === lower
      ) || null
    )
  })
  let effectiveThinkingOptions = $derived(
    resolveEffectiveThinkingOptions({
      selectedExternalAgentId,
      activeExternalModelObj,
      activeExternalModelState
    })
  )
  let activeExternalThinkingValue = $derived(
    resolveActiveExternalThinkingValue({
      selectedExternalAgentId,
      selectedThinking,
      effectiveThinkingOptions,
      selectedExternalThinkingByAgent,
      activeExternalAgent,
      activeExternalModelState
    })
  )

  function seedFromAgents(agentsList) {
    const res = computeSeededExternalModels(agentsList, {
      externalModelsByAgent,
      selectedExternalModelByAgent,
      selectedExternalThinkingByAgent,
      lastBackendPreferredModelByAgent,
      lastBackendPreferredThinkingByAgent
    })
    if (res.changedModels) externalModelsByAgent = res.nextModels
    if (res.changedSelM) selectedExternalModelByAgent = res.nextSelModels
    if (res.changedSelT) selectedExternalThinkingByAgent = res.nextSelThinking
  }

  async function fetchModels(agentId, { forceRefresh = false } = {}) {
    if (!agentId) return
    const prev = externalModelsByAgent[agentId] || {}
    if (prev.loading && !forceRefresh) return
    externalModelsByAgent = {
      ...externalModelsByAgent,
      [agentId]: { ...prev, loading: true, error: '' }
    }
    try {
      const res = await window.api?.acp?.listModels?.({
        agentId,
        workspacePath: getWorkspacePath() || null,
        forceRefresh
      })
      if (Array.isArray(res?.installed)) {
        acpAgents = res.installed
          .filter((a) => a.enabled !== false)
          .map((a) => ({ ...a, authenticated: Boolean(a.auth?.authenticated) }))
      }
      if (!res) {
        externalModelsByAgent = {
          ...externalModelsByAgent,
          [agentId]: {
            ...(externalModelsByAgent[agentId] || {}),
            loading: false,
            error: 'Tidak ada respons saat memuat daftar model agen.'
          }
        }
        return
      }
      externalModelsByAgent = {
        ...externalModelsByAgent,
        [agentId]: buildFetchedExternalModelEntry(res)
      }
      if (res.ok && Array.isArray(res.models) && res.models.length > 0) {
        const curSel = selectedExternalModelByAgent[agentId]
        const validCur =
          curSel &&
          res.models.some(
            (m) => m.id.toLowerCase() === curSel.toLowerCase() || m.name.toLowerCase() === curSel.toLowerCase()
          )
        if (!validCur) {
          selectedExternalModelByAgent = {
            ...selectedExternalModelByAgent,
            [agentId]: res.preferredModel || res.currentModelId || res.models[0].id
          }
        }
      }
      if (res.ok && Array.isArray(res.thinkingLevels) && res.thinkingLevels.length > 0) {
        const curThink = selectedExternalThinkingByAgent[agentId]
        const validThink =
          curThink && res.thinkingLevels.some((t) => t.toLowerCase() === curThink.toLowerCase())
        if (!validThink && (res.preferredThinkingLevel || res.currentThinkingLevel)) {
          selectedExternalThinkingByAgent = {
            ...selectedExternalThinkingByAgent,
            [agentId]: res.preferredThinkingLevel || res.currentThinkingLevel
          }
        }
      }
    } catch (err) {
      externalModelsByAgent = {
        ...externalModelsByAgent,
        [agentId]: {
          ...prev,
          loading: false,
          ok: false,
          requiresAuth: false,
          error: err?.message || 'Gagal mengambil daftar model agen eksternal.',
          models: prev.models || []
        }
      }
    }
  }

  async function selectModel(agentId, modelId) {
    if (!agentId || !modelId) return
    lastBackendPreferredModelByAgent[agentId] = modelId
    selectedExternalModelByAgent = { ...selectedExternalModelByAgent, [agentId]: modelId }
    try { await window.api?.acp?.setPreferredModel?.({ agentId, model: modelId }) } catch {}
  }

  async function selectThinking(agentId, level) {
    if (!agentId || !level) return
    lastBackendPreferredThinkingByAgent[agentId] = level
    selectedExternalThinkingByAgent = { ...selectedExternalThinkingByAgent, [agentId]: level }
    try { await window.api?.acp?.setPreferredModel?.({ agentId, thinkingLevel: level }) } catch {}
  }

  async function refreshAvailableModels() {
    try {
      const res = await window.api?.ai?.listModels()
      if (Array.isArray(res?.acpAgents)) {
        acpAgents = res.acpAgents
        seedFromAgents(res.acpAgents)
      }
      const nextId = res?.activeExternalAgentId || null
      if (nextId && acpAgents.some((a) => a.id === nextId)) selectedExternalAgentId = nextId
      else if (!selectedExternalAgentId || !acpAgents.some((a) => a.id === selectedExternalAgentId)) {
        selectedExternalAgentId = acpAgents[0]?.id || null
      }
      if (selectedExternalAgentId && !externalModelsByAgent[selectedExternalAgentId]?.models?.length) {
        fetchModels(selectedExternalAgentId, { forceRefresh: false })
      }
    } catch {}
  }

  return {
    get availableModels() { return availableModels },
    get acpAgents() { return acpAgents },
    get selectedExternalAgentId() { return selectedExternalAgentId },
    set selectedExternalAgentId(v) { selectedExternalAgentId = v },
    get selectedModel() { return selectedModel },
    set selectedModel(v) { selectedModel = v },
    get selectedThinking() { return selectedThinking },
    set selectedThinking(v) { selectedThinking = v },
    get selectedAgentMode() { return selectedAgentMode },
    set selectedAgentMode(v) { selectedAgentMode = v },
    get activeExternalModelState() { return activeExternalModelState },
    get activeExternalModelValue() { return activeExternalModelValue },
    get activeExternalThinkingValue() { return activeExternalThinkingValue },
    fetchModels,
    selectModel,
    selectThinking,
    refreshAvailableModels
  }
}

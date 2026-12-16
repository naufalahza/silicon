import { THINKING_LEVELS } from './workspaceLayoutHelpers.js'

export function resolveActiveExternalModelValue({
  selectedExternalAgentId,
  selectedExternalModelByAgent,
  activeExternalAgent,
  activeExternalModelState,
  activeExternalModelList
}) {
  if (!selectedExternalAgentId) return ''
  const chosen = selectedExternalModelByAgent[selectedExternalAgentId]
  if (chosen) return chosen
  if (activeExternalAgent?.preferredModel) return activeExternalAgent.preferredModel
  if (activeExternalModelState?.currentModelId) return activeExternalModelState.currentModelId
  return activeExternalModelList[0]?.id || ''
}

export function resolveEffectiveThinkingOptions({
  selectedExternalAgentId,
  activeExternalModelObj,
  activeExternalModelState
}) {
  if (!selectedExternalAgentId) return THINKING_LEVELS
  if (activeExternalModelObj?.thinkingLevels?.length > 0) return activeExternalModelObj.thinkingLevels
  if (activeExternalModelState?.thinkingLevels?.length > 0) return activeExternalModelState.thinkingLevels
  if (activeExternalModelState && activeExternalModelState.supportsThinkingSelection === false) return []
  return THINKING_LEVELS
}

export function resolveActiveExternalThinkingValue({
  selectedExternalAgentId,
  selectedThinking,
  effectiveThinkingOptions,
  selectedExternalThinkingByAgent,
  activeExternalAgent,
  activeExternalModelState
}) {
  if (!selectedExternalAgentId) return selectedThinking
  const saved =
    selectedExternalThinkingByAgent[selectedExternalAgentId] ||
    activeExternalAgent?.preferredThinkingLevel ||
    activeExternalModelState?.currentThinkingLevel ||
    selectedThinking
  if (
    effectiveThinkingOptions.length > 0 &&
    !effectiveThinkingOptions.some((o) => o.toLowerCase() === String(saved).toLowerCase())
  ) {
    return effectiveThinkingOptions.includes('Medium') ? 'Medium' : effectiveThinkingOptions[0]
  }
  return saved
}

export function computeSeededExternalModels(
  agentsList,
  {
    externalModelsByAgent,
    selectedExternalModelByAgent,
    selectedExternalThinkingByAgent,
    lastBackendPreferredModelByAgent,
    lastBackendPreferredThinkingByAgent
  }
) {
  if (!Array.isArray(agentsList)) {
    return { changedModels: false, changedSelM: false, changedSelT: false }
  }
  const nextModels = { ...externalModelsByAgent }
  const nextSelModels = { ...selectedExternalModelByAgent }
  const nextSelThinking = { ...selectedExternalThinkingByAgent }
  let changedModels = false
  let changedSelM = false
  let changedSelT = false

  for (const a of agentsList) {
    if (!a?.id) continue
    if (a.modelsCatalog && Array.isArray(a.modelsCatalog.models) && a.authenticated !== false) {
      if (!nextModels[a.id]?.loading) {
        nextModels[a.id] = {
          loading: false,
          ok: true,
          requiresAuth: false,
          authMethods: [],
          error: '',
          models: a.modelsCatalog.models || [],
          thinkingLevels: a.modelsCatalog.thinkingLevels || [],
          supportsModelSelection: a.modelsCatalog.supportsModelSelection !== false,
          supportsThinkingSelection: a.modelsCatalog.supportsThinkingSelection !== false,
          tier: a.modelsCatalog.tier || null,
          currentModelId: a.modelsCatalog.currentModelId || '',
          currentThinkingLevel: a.modelsCatalog.currentThinkingLevel || ''
        }
        changedModels = true
      }
    } else if (nextModels[a.id] && !nextModels[a.id]?.loading) {
      delete nextModels[a.id]
      changedModels = true
    }

    const backendPrefM = String(a.preferredModel || '').trim()
    if (backendPrefM && (!nextSelModels[a.id] || backendPrefM !== lastBackendPreferredModelByAgent[a.id])) {
      nextSelModels[a.id] = backendPrefM
      lastBackendPreferredModelByAgent[a.id] = backendPrefM
      changedSelM = true
    }
    const backendPrefT = String(a.preferredThinkingLevel || '').trim()
    if (backendPrefT && (!nextSelThinking[a.id] || backendPrefT !== lastBackendPreferredThinkingByAgent[a.id])) {
      nextSelThinking[a.id] = backendPrefT
      lastBackendPreferredThinkingByAgent[a.id] = backendPrefT
      changedSelT = true
    }
  }

  return { changedModels, nextModels, changedSelM, nextSelModels, changedSelT, nextSelThinking }
}

export function buildFetchedExternalModelEntry(res) {
  return {
    loading: false,
    ok: Boolean(res.ok),
    requiresAuth: Boolean(res.requiresAuth),
    authMethods: Array.isArray(res.authMethods) ? res.authMethods : [],
    error: res.ok ? '' : res.message || 'Gagal memuat daftar model agen eksternal.',
    models: Array.isArray(res.models) ? res.models : [],
    thinkingLevels: Array.isArray(res.thinkingLevels) ? res.thinkingLevels : [],
    supportsModelSelection: res.supportsModelSelection !== false,
    supportsThinkingSelection: res.supportsThinkingSelection !== false,
    tier: res.tier || null,
    currentModelId: res.currentModelId || '',
    currentThinkingLevel: res.currentThinkingLevel || ''
  }
}

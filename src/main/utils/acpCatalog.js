const THINKING_LABEL_BY_KEY = {
  off: 'Off',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'XHigh'
}

const THINKING_ORDER = {
  Off: 0,
  Minimal: 1,
  Low: 2,
  Medium: 3,
  High: 4,
  XHigh: 5
}

const VARIANT_THINKING_SUFFIXES = new Set(['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra'])

export function flattenAcpConfigOptions(opts) {
  const out = []
  if (!Array.isArray(opts)) return out
  for (const item of opts) {
    if (!item) continue
    if (Array.isArray(item.options)) {
      out.push(...flattenAcpConfigOptions(item.options))
    } else if (item.value !== undefined) {
      out.push(item)
    }
  }
  return out
}

export function canonicalizeAcpThinkingKey(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const compact = s.toLowerCase().replace(/[\s_-]+/g, '')
  if (compact === 'xhigh' || compact === 'extra' || compact === 'extrahigh') return 'xhigh'
  if (compact === 'low') return 'low'
  if (compact === 'medium' || compact === 'med') return 'medium'
  if (compact === 'high') return 'high'
  if (compact === 'minimal' || compact === 'min') return 'minimal'
  if (compact === 'none' || compact === 'off') return 'off'
  return s.toLowerCase()
}

export function formatAcpThinkingLabel(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const key = canonicalizeAcpThinkingKey(s)
  if (THINKING_LABEL_BY_KEY[key]) {
    return THINKING_LABEL_BY_KEY[key]
  }
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function sortThinkingLabels(labels) {
  return Array.from(labels).sort((a, b) => {
    const orderDiff = (THINKING_ORDER[a] ?? 99) - (THINKING_ORDER[b] ?? 99)
    if (orderDiff !== 0) return orderDiff
    return a.localeCompare(b)
  })
}

export function findAcpConfigOptionMatch(cfg, desired, { isThinking = false } = {}) {
  if (!cfg || !desired) return null
  const target = String(desired).trim().toLowerCase()
  const targetSlug = target.replace(/[^a-z0-9]+/g, '')
  const targetThinkingKey = isThinking ? canonicalizeAcpThinkingKey(desired) : ''
  const flat = flattenAcpConfigOptions(cfg.options)
  return (
    flat.find((o) => String(o.value || '').toLowerCase() === target) ||
    flat.find((o) => String(o.name || '').toLowerCase() === target) ||
    (isThinking && targetThinkingKey
      ? flat.find(
          (o) =>
            canonicalizeAcpThinkingKey(o.value) === targetThinkingKey ||
            canonicalizeAcpThinkingKey(o.name) === targetThinkingKey
        )
      : null) ||
    flat.find(
      (o) => String(o.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === targetSlug
    ) ||
    flat.find(
      (o) => String(o.value || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === targetSlug
    ) ||
    null
  )
}

export function extractAcpSessionCatalog(sessionRes) {
  if (!sessionRes || typeof sessionRes !== 'object') return null

  const configOptions = Array.isArray(sessionRes.configOptions) ? sessionRes.configOptions : []
  const modelConfig =
    configOptions.find((c) => String(c?.category || '').toLowerCase() === 'model') ||
    configOptions.find((c) => ['model', 'model_id'].includes(String(c?.id || '').toLowerCase())) ||
    null

  const thinkingConfig =
    configOptions.find((c) => String(c?.category || '').toLowerCase() === 'thought_level') ||
    configOptions.find((c) =>
      ['thinking_level', 'thinkinglevel', 'thinking', 'reasoning_effort'].includes(
        String(c?.id || '').toLowerCase()
      )
    ) ||
    null

  const rawModelsObj =
    sessionRes.models && typeof sessionRes.models === 'object' ? sessionRes.models : null
  const rawAvailableModels = Array.isArray(rawModelsObj?.availableModels)
    ? rawModelsObj.availableModels
        .map((m) => ({
          modelId: String(m?.modelId || m?.id || '').trim(),
          name: String(m?.name || m?.label || m?.modelId || m?.id || '').trim(),
          description: String(m?.description || '').trim()
        }))
        .filter((m) => m.modelId)
    : []

  const baseThinkingOptions = thinkingConfig ? flattenAcpConfigOptions(thinkingConfig.options) : []
  const baseThinkingSet = new Set()
  for (const opt of baseThinkingOptions) {
    const label = formatAcpThinkingLabel(opt.value || opt.name)
    if (label) baseThinkingSet.add(label)
  }
  const baseThinkingLevels = sortThinkingLabels(baseThinkingSet)

  const modelEntries = []
  const seenModelIds = new Set()

  if (modelConfig) {
    const flatModels = flattenAcpConfigOptions(modelConfig.options)
    for (const opt of flatModels) {
      const id = String(opt.value || '').trim()
      if (!id || seenModelIds.has(id.toLowerCase())) continue
      seenModelIds.add(id.toLowerCase())

      const idLower = id.toLowerCase()
      const variantIds = {}
      const variantThinkingSet = new Set()

      for (const rawM of rawAvailableModels) {
        const rawLower = rawM.modelId.toLowerCase()
        if (rawLower.startsWith(idLower + '-')) {
          const suffix = rawLower.slice(idLower.length + 1)
          if (VARIANT_THINKING_SUFFIXES.has(suffix)) {
            const canonKey = canonicalizeAcpThinkingKey(suffix)
            variantIds[canonKey] = rawM.modelId
            variantThinkingSet.add(formatAcpThinkingLabel(canonKey))
          }
        }
      }

      // Gunakan daftar varian eksplisit milik model bila tersedia agar model tidak mewarisi level yang tak didukungnya (mis. XHigh pada Carbon)
      const perModelThinkingLevels =
        variantThinkingSet.size > 0
          ? sortThinkingLabels(variantThinkingSet)
          : [...baseThinkingLevels]

      modelEntries.push({
        id,
        name: String(opt.name || id).trim(),
        description: String(opt.description || '').trim(),
        thinkingLevels: perModelThinkingLevels,
        variantIds,
        source: 'configOptions'
      })
    }

    // Jika availableModels memiliki model tambahan di luar grup varian configOptions
    for (const rawM of rawAvailableModels) {
      const rawLower = rawM.modelId.toLowerCase()
      const belongsToExisting = modelEntries.some(
        (m) =>
          m.id.toLowerCase() === rawLower ||
          Object.values(m.variantIds || {}).some((v) => String(v).toLowerCase() === rawLower)
      )
      if (!belongsToExisting && !seenModelIds.has(rawLower)) {
        seenModelIds.add(rawLower)
        modelEntries.push({
          id: rawM.modelId,
          name: rawM.name || rawM.modelId,
          description: rawM.description || '',
          thinkingLevels: [...baseThinkingLevels],
          variantIds: {},
          source: 'availableModels'
        })
      }
    }
  } else if (rawAvailableModels.length > 0) {
    for (const rawM of rawAvailableModels) {
      const lowerId = rawM.modelId.toLowerCase()
      if (seenModelIds.has(lowerId)) continue
      seenModelIds.add(lowerId)
      modelEntries.push({
        id: rawM.modelId,
        name: rawM.name || rawM.modelId,
        description: rawM.description || '',
        thinkingLevels: [...baseThinkingLevels],
        variantIds: {},
        source: 'availableModels'
      })
    }
  }

  let currentModelId = ''
  let currentModelName = ''
  if (modelConfig?.currentValue) {
    const valLower = String(modelConfig.currentValue).trim().toLowerCase()
    const match = modelEntries.find((m) => m.id.toLowerCase() === valLower)
    currentModelId = match ? match.id : String(modelConfig.currentValue).trim()
    currentModelName = match ? match.name : currentModelId
  } else if (rawModelsObj?.currentModelId) {
    const curLower = String(rawModelsObj.currentModelId).trim().toLowerCase()
    const match = modelEntries.find(
      (m) =>
        m.id.toLowerCase() === curLower ||
        Object.values(m.variantIds || {}).some((v) => String(v).toLowerCase() === curLower)
    )
    currentModelId = match ? match.id : String(rawModelsObj.currentModelId).trim()
    currentModelName = match ? match.name : currentModelId
  } else if (modelEntries.length > 0) {
    currentModelId = modelEntries[0].id
    currentModelName = modelEntries[0].name
  }

  const allThinkingSet = new Set(baseThinkingLevels)
  for (const m of modelEntries) {
    for (const lvl of m.thinkingLevels || []) {
      allThinkingSet.add(lvl)
    }
  }
  const thinkingLevels = sortThinkingLabels(allThinkingSet)

  let currentThinkingLevel = thinkingConfig?.currentValue
    ? formatAcpThinkingLabel(thinkingConfig.currentValue)
    : thinkingLevels[0] || ''

  const agyTier = sessionRes?._meta?.antigravity?.tier || null
  const tier =
    agyTier && (agyTier.name || agyTier.id)
      ? {
          id: String(agyTier.id || ''),
          name: String(agyTier.name || agyTier.id || ''),
          upgradeUri: String(agyTier.upgradeUri || '')
        }
      : null

  return {
    models: modelEntries,
    rawAvailableModels,
    currentModelId,
    currentModelName,
    thinkingLevels,
    currentThinkingLevel,
    supportsModelSelection: modelEntries.length > 0,
    supportsThinkingSelection: thinkingLevels.length > 0,
    tier,
    fetchedAt: new Date().toISOString()
  }
}

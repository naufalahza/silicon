import { isForbiddenYamlKey } from '../../../../main/utils/yamlLite.js'
import { computeUnderstandingNodeRadius } from './understandingGraph.js'

export const GRAPH_COLOR_MODES = ['group', 'progress', 'level']
export const VALID_GRAPH_GROUP_PROPERTIES = new Set(['', 'field', 'group', 'status', 'level'])

export const DEFAULT_GRAPH_SETTINGS = {
  colorMode: 'group',
  scaleByProgress: true,
  progressScaleStrength: 1.0,
  showProgressRing: true,
  showClusterAura: true,
  arrows: false,
  textFadeThreshold: 0,
  nodeSize: 1.0,
  linkThickness: 1.0,
  centerForce: 0.52,
  repelForce: 10.0,
  linkForce: 1.0,
  linkDistance: 165
}

export const DEFAULT_GRAPH_GROUP_BY = {
  property: 'field',
  direction: 'asc'
}

function clampFloat(val, min, max, fallback) {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function sanitizeGraphSettings(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_GRAPH_SETTINGS }
  }
  const colorMode = GRAPH_COLOR_MODES.includes(raw.colorMode)
    ? raw.colorMode
    : DEFAULT_GRAPH_SETTINGS.colorMode
  return {
    colorMode,
    scaleByProgress:
      raw.scaleByProgress === undefined
        ? DEFAULT_GRAPH_SETTINGS.scaleByProgress
        : Boolean(raw.scaleByProgress),
    progressScaleStrength: clampFloat(
      raw.progressScaleStrength,
      0.5,
      2.0,
      DEFAULT_GRAPH_SETTINGS.progressScaleStrength
    ),
    showProgressRing:
      raw.showProgressRing === undefined
        ? DEFAULT_GRAPH_SETTINGS.showProgressRing
        : Boolean(raw.showProgressRing),
    showClusterAura:
      raw.showClusterAura === undefined
        ? DEFAULT_GRAPH_SETTINGS.showClusterAura
        : Boolean(raw.showClusterAura),
    arrows: Boolean(raw.arrows),
    textFadeThreshold: clampFloat(
      raw.textFadeThreshold,
      -3,
      3,
      DEFAULT_GRAPH_SETTINGS.textFadeThreshold
    ),
    nodeSize: clampFloat(raw.nodeSize, 0.4, 2.5, DEFAULT_GRAPH_SETTINGS.nodeSize),
    linkThickness: clampFloat(raw.linkThickness, 0.3, 3.0, DEFAULT_GRAPH_SETTINGS.linkThickness),
    centerForce: clampFloat(raw.centerForce, 0, 1, DEFAULT_GRAPH_SETTINGS.centerForce),
    repelForce: clampFloat(raw.repelForce, 0, 20, DEFAULT_GRAPH_SETTINGS.repelForce),
    linkForce: clampFloat(raw.linkForce, 0, 1, DEFAULT_GRAPH_SETTINGS.linkForce),
    linkDistance: Math.round(
      clampFloat(raw.linkDistance, 40, 500, DEFAULT_GRAPH_SETTINGS.linkDistance)
    )
  }
}

export function sanitizeGraphGroupBy(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_GRAPH_GROUP_BY }
  }
  const direction = raw.direction === 'desc' ? 'desc' : 'asc'
  const rawProp = typeof raw.property === 'string' ? raw.property.trim().slice(0, 120) : ''
  if (isForbiddenYamlKey(rawProp) || (rawProp.startsWith('prop:') && isForbiddenYamlKey(rawProp.slice(5)))) {
    return { property: '', direction }
  }
  if (VALID_GRAPH_GROUP_PROPERTIES.has(rawProp)) {
    return { property: rawProp, direction }
  }
  // Migrasi aman dari sesi Graf Catatan lama (folder/tags/aliases/prop:*) ke default Bidang
  return {
    property: DEFAULT_GRAPH_GROUP_BY.property,
    direction
  }
}

export function computeLabelOpacity(scale, threshold = 0, isHighlighted = false) {
  if (isHighlighted) return 1
  const s = Number(scale) || 1
  const th = Number(threshold) || 0
  const fullAt = 0.65 + th * 0.25
  const zeroAt = fullAt - 0.3
  if (s >= fullAt) return 1
  if (s <= zeroAt) return 0
  return Math.max(0, Math.min(1, (s - zeroAt) / (fullAt - zeroAt)))
}

export function getEffectiveRepelStrength(repelForce) {
  return -(Number(repelForce ?? DEFAULT_GRAPH_SETTINGS.repelForce) * 26)
}

export function getEffectiveLinkStrength(linkForce) {
  return Number(linkForce ?? DEFAULT_GRAPH_SETTINGS.linkForce) * 0.62
}

export function getEffectiveCenterStrength(centerForce, hasGroup = false) {
  return Number(centerForce ?? DEFAULT_GRAPH_SETTINGS.centerForce) * (hasGroup ? 0.24 : 0.18)
}

export function getEffectiveCollideRadius(nodeOrSize, settings = DEFAULT_GRAPH_SETTINGS) {
  if (nodeOrSize && typeof nodeOrSize === 'object') {
    const r = computeUnderstandingNodeRadius(nodeOrSize, settings, { isHovered: false })
    const ringPad = settings?.showProgressRing !== false && (nodeOrSize.progressPct || 0) > 0 ? 5 : 2
    return Math.max(12, r + ringPad + 6)
  }
  return Math.max(16, 32 * Number(nodeOrSize ?? DEFAULT_GRAPH_SETTINGS.nodeSize))
}

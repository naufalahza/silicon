import { isForbiddenYamlKey } from '../../../../main/utils/yamlLite.js'

export const DEFAULT_GRAPH_SETTINGS = {
  arrows: false,
  textFadeThreshold: 0,
  nodeSize: 1.0,
  linkThickness: 1.0,
  centerForce: 0.52,
  repelForce: 10.0,
  linkForce: 1.0,
  linkDistance: 250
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
  return {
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
  let prop = typeof raw.property === 'string' ? raw.property.trim().slice(0, 120) : ''
  if (isForbiddenYamlKey(prop) || (prop.startsWith('prop:') && isForbiddenYamlKey(prop.slice(5)))) {
    prop = ''
  }
  const direction = raw.direction === 'desc' ? 'desc' : 'asc'
  return {
    property: prop,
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
  return -(Number(repelForce ?? DEFAULT_GRAPH_SETTINGS.repelForce) * 32)
}

export function getEffectiveLinkStrength(linkForce) {
  return Number(linkForce ?? DEFAULT_GRAPH_SETTINGS.linkForce) * 0.55
}

export function getEffectiveCenterStrength(centerForce, hasGroup = false) {
  return Number(centerForce ?? DEFAULT_GRAPH_SETTINGS.centerForce) * (hasGroup ? 0.27 : 0.23)
}

export function getEffectiveCollideRadius(nodeSize) {
  return Math.max(16, 36 * Number(nodeSize ?? DEFAULT_GRAPH_SETTINGS.nodeSize))
}

import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCollide,
  forceX,
  forceY
} from 'd3-force'
import {
  DEFAULT_GRAPH_SETTINGS,
  getEffectiveRepelStrength,
  getEffectiveLinkStrength,
  getEffectiveCenterStrength,
  getEffectiveCollideRadius
} from './graphSettings.js'

const CLUSTER_CENTER_CLEAR_RADIUS = 86

function createClusterCenterRepelForce(
  activeGroupCenters,
  activeNodeGroupMap,
  minClearRadius = CLUSTER_CENTER_CLEAR_RADIUS
) {
  let nodes = []

  function force(alpha) {
    if (!nodes.length || !activeGroupCenters || !activeNodeGroupMap) return
    const strength = 2.4 * alpha
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i]
      if (node.fx != null || node.fy != null) continue
      const gKey = activeNodeGroupMap.get(node.id)
      if (!gKey) continue
      const center = activeGroupCenters.get(gKey)
      if (!center) continue

      let dx = node.x - center.x
      let dy = node.y - center.y
      let dist = Math.hypot(dx, dy)
      if (dist >= minClearRadius) continue

      if (dist < 0.01) {
        const angle = (i * 2.399963229728653) % (Math.PI * 2)
        dx = Math.cos(angle)
        dy = Math.sin(angle)
        dist = 1
      }

      const push = ((minClearRadius - dist) / minClearRadius) * minClearRadius * strength * 0.25
      node.vx += (dx / dist) * push
      node.vy += (dy / dist) * push
    }
  }

  force.initialize = (initNodes) => {
    nodes = Array.isArray(initNodes) ? initNodes : []
  }

  return force
}

export function createUnderstandingForceSimulation({
  simNodes,
  simLinks,
  activeGroupCenters,
  activeNodeGroupMap,
  graphGroupBy,
  graphSettings,
  onTick
}) {
  const linkDist = Math.max(
    24,
    Number(graphSettings.linkDistance ?? DEFAULT_GRAPH_SETTINGS.linkDistance) * 0.65
  )
  const linkStr = getEffectiveLinkStrength(graphSettings.linkForce)
  const repelStr = getEffectiveRepelStrength(graphSettings.repelForce)
  const activeSettings = graphSettings

  return forceSimulation(simNodes)
    .force(
      'link',
      forceLink(simLinks)
        .id((d) => d.id)
        .distance(linkDist)
        .strength(linkStr)
    )
    .force('charge', forceManyBody().strength(repelStr))
    .force('collide', forceCollide((d) => getEffectiveCollideRadius(d, activeSettings)))
    .force('clusterRepel', createClusterCenterRepelForce(activeGroupCenters, activeNodeGroupMap))
    .force(
      'x',
      forceX((d) => {
        const gKey = activeNodeGroupMap.get(d.id)
        if (gKey && activeGroupCenters.has(gKey)) return activeGroupCenters.get(gKey).x
        return graphGroupBy?.property ? -170 : 0
      }).strength((d) =>
        getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
      )
    )
    .force(
      'y',
      forceY((d) => {
        const gKey = activeNodeGroupMap.get(d.id)
        if (gKey && activeGroupCenters.has(gKey)) return activeGroupCenters.get(gKey).y
        return graphGroupBy?.property ? 10 : 0
      }).strength((d) =>
        getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
      )
    )
    .alphaDecay(0.035)
    .on('tick', onTick)
}

export function applyForceSettingsToSimulation({
  simulation,
  graphSettings,
  activeNodeGroupMap,
  restartAlpha = 0.35
}) {
  if (!simulation) return
  const linkDist = Math.max(
    24,
    Number(graphSettings.linkDistance ?? DEFAULT_GRAPH_SETTINGS.linkDistance) * 0.65
  )
  const linkStr = getEffectiveLinkStrength(graphSettings.linkForce)
  const repelStr = getEffectiveRepelStrength(graphSettings.repelForce)
  const activeSettings = graphSettings

  const linkForceObj = simulation.force('link')
  if (linkForceObj) linkForceObj.distance(linkDist).strength(linkStr)
  const chargeForceObj = simulation.force('charge')
  if (chargeForceObj) chargeForceObj.strength(repelStr)
  const collideForceObj = simulation.force('collide')
  if (collideForceObj) collideForceObj.radius((d) => getEffectiveCollideRadius(d, activeSettings))
  const xForceObj = simulation.force('x')
  if (xForceObj) {
    xForceObj.strength((d) =>
      getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
    )
  }
  const yForceObj = simulation.force('y')
  if (yForceObj) {
    yForceObj.strength((d) =>
      getEffectiveCenterStrength(graphSettings.centerForce, activeNodeGroupMap.has(d.id))
    )
  }
  simulation.alpha(restartAlpha).restart()
}

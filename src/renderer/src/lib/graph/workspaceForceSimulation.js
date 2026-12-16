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

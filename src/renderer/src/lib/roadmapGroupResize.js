export const GROUP_DEFAULT_WIDTH = 320
export const GROUP_DEFAULT_HEIGHT = 220
export const GROUP_MIN_WIDTH = 288
export const GROUP_MIN_HEIGHT = 152
export const GROUP_MIN_CHILD_X = 12
export const GROUP_MIN_CHILD_Y = 50
export const GROUP_PAD_RIGHT = 12
export const GROUP_PAD_BOTTOM = 12
export const GROUP_TOPIC_FALLBACK_WIDTH = 240
export const GROUP_TOPIC_FALLBACK_HEIGHT = 84

export function normalizeGroupDimensions(group) {
  const rawW = Number(group?.width)
  const rawH = Number(group?.height)
  return {
    width: Math.max(GROUP_MIN_WIDTH, Number.isFinite(rawW) ? Math.round(rawW) : GROUP_DEFAULT_WIDTH),
    height: Math.max(GROUP_MIN_HEIGHT, Number.isFinite(rawH) ? Math.round(rawH) : GROUP_DEFAULT_HEIGHT)
  }
}

export function computeGroupMemberBounds(group, memberNodes = [], measuredById = null) {
  const gx = Number.isFinite(Number(group?.position?.x)) ? Number(group.position.x) : 0
  const gy = Number.isFinite(Number(group?.position?.y)) ? Number(group.position.y) : 0

  if (!Array.isArray(memberNodes) || memberNodes.length === 0) {
    return {
      hasMembers: false,
      minWidthForRightEdge: GROUP_MIN_WIDTH,
      minHeightForBottomEdge: GROUP_MIN_HEIGHT,
      minSpanWidth: GROUP_MIN_WIDTH,
      minSpanHeight: GROUP_MIN_HEIGHT,
      maxLeftWorldX: Infinity,
      maxTopWorldY: Infinity,
      minRightWorldX: gx + GROUP_MIN_WIDTH,
      minBottomWorldY: gy + GROUP_MIN_HEIGHT
    }
  }

  let minRelX = Infinity
  let minRelY = Infinity
  let maxRelRight = 0
  let maxRelBottom = 0

  for (const node of memberNodes) {
    const rx = Math.max(
      GROUP_MIN_CHILD_X,
      Number.isFinite(Number(node?.position?.x)) ? Number(node.position.x) : GROUP_MIN_CHILD_X
    )
    const ry = Math.max(
      GROUP_MIN_CHILD_Y,
      Number.isFinite(Number(node?.position?.y)) ? Number(node.position.y) : GROUP_MIN_CHILD_Y
    )
    const measured = measuredById?.get?.(node?.id)
    const mw =
      measured && Number.isFinite(Number(measured.width)) && Number(measured.width) > 0
        ? Math.round(Number(measured.width))
        : GROUP_TOPIC_FALLBACK_WIDTH
    const mh =
      measured && Number.isFinite(Number(measured.height)) && Number(measured.height) > 0
        ? Math.round(Number(measured.height))
        : GROUP_TOPIC_FALLBACK_HEIGHT

    if (rx < minRelX) minRelX = rx
    if (ry < minRelY) minRelY = ry
    if (rx + mw + GROUP_PAD_RIGHT > maxRelRight) maxRelRight = rx + mw + GROUP_PAD_RIGHT
    if (ry + mh + GROUP_PAD_BOTTOM > maxRelBottom) maxRelBottom = ry + mh + GROUP_PAD_BOTTOM
  }

  const maxLeftWorldX = gx + (minRelX - GROUP_MIN_CHILD_X)
  const maxTopWorldY = gy + (minRelY - GROUP_MIN_CHILD_Y)
  const minRightWorldX = gx + maxRelRight
  const minBottomWorldY = gy + maxRelBottom

  return {
    hasMembers: true,
    minWidthForRightEdge: Math.max(GROUP_MIN_WIDTH, Math.ceil(maxRelRight)),
    minHeightForBottomEdge: Math.max(GROUP_MIN_HEIGHT, Math.ceil(maxRelBottom)),
    minSpanWidth: Math.max(GROUP_MIN_WIDTH, Math.ceil(minRightWorldX - maxLeftWorldX)),
    minSpanHeight: Math.max(GROUP_MIN_HEIGHT, Math.ceil(minBottomWorldY - maxTopWorldY)),
    maxLeftWorldX,
    maxTopWorldY,
    minRightWorldX,
    minBottomWorldY
  }
}

export function canResizeGroupTo(nextParams, memberBounds) {
  if (!nextParams || typeof nextParams !== 'object') return false
  const { x, y, width, height } = nextParams
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return false
  }
  if (width < GROUP_MIN_WIDTH || height < GROUP_MIN_HEIGHT) {
    return false
  }
  if (!memberBounds?.hasMembers) {
    return true
  }
  if (x > memberBounds.maxLeftWorldX + 0.5) return false
  if (y > memberBounds.maxTopWorldY + 0.5) return false
  if (x + width < memberBounds.minRightWorldX - 0.5) return false
  if (y + height < memberBounds.minBottomWorldY - 0.5) return false
  return true
}

export function applyGroupResizeToRoadmap(roadmap, groupId, params, measuredById = null) {
  if (!roadmap || !groupId || !params) return roadmap
  const next = JSON.parse(JSON.stringify(roadmap))
  const target = (next.groups || []).find((g) => g.id === groupId)
  if (!target) return next

  const oldX = Math.round(Number.isFinite(Number(target.position?.x)) ? Number(target.position.x) : 0)
  const oldY = Math.round(Number.isFinite(Number(target.position?.y)) ? Number(target.position.y) : 0)
  const { width: fallbackW, height: fallbackH } = normalizeGroupDimensions(target)

  const members = (next.nodes || []).filter((n) => n.groupId === groupId)
  const memberBounds = computeGroupMemberBounds(
    { ...target, position: { x: oldX, y: oldY } },
    members,
    measuredById
  )

  const rawX = Number.isFinite(Number(params.x)) ? Math.round(Number(params.x)) : oldX
  const rawY = Number.isFinite(Number(params.y)) ? Math.round(Number(params.y)) : oldY
  const rawW = Math.max(
    GROUP_MIN_WIDTH,
    Number.isFinite(Number(params.width)) ? Math.round(Number(params.width)) : fallbackW
  )
  const rawH = Math.max(
    GROUP_MIN_HEIGHT,
    Number.isFinite(Number(params.height)) ? Math.round(Number(params.height)) : fallbackH
  )

  let nextX = rawX
  let nextY = rawY
  let nextW = rawW
  let nextH = rawH

  if (memberBounds.hasMembers) {
    nextX = Math.min(rawX, Math.floor(memberBounds.maxLeftWorldX))
    nextY = Math.min(rawY, Math.floor(memberBounds.maxTopWorldY))
    const rightEdge = Math.max(rawX + rawW, Math.ceil(memberBounds.minRightWorldX))
    const bottomEdge = Math.max(rawY + rawH, Math.ceil(memberBounds.minBottomWorldY))
    nextW = Math.max(GROUP_MIN_WIDTH, rightEdge - nextX)
    nextH = Math.max(GROUP_MIN_HEIGHT, bottomEdge - nextY)
  }

  const dx = nextX - oldX
  const dy = nextY - oldY

  target.position = { x: nextX, y: nextY }
  target.width = nextW
  target.height = nextH

  if (dx !== 0 || dy !== 0) {
    for (const node of members) {
      const rx = Number.isFinite(Number(node.position?.x)) ? Number(node.position.x) : GROUP_MIN_CHILD_X
      const ry = Number.isFinite(Number(node.position?.y)) ? Number(node.position.y) : GROUP_MIN_CHILD_Y
      node.position = {
        x: Math.max(GROUP_MIN_CHILD_X, Math.round(rx - dx)),
        y: Math.max(GROUP_MIN_CHILD_Y, Math.round(ry - dy))
      }
    }
  }

  return next
}

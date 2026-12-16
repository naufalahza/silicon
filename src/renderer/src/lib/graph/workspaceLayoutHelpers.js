export const THINKING_LEVELS = ['Low', 'Medium', 'High']
export const RAIL_WIDTH = 44
export const SASH_WIDTH = 4
export const MIN_CENTER_WORKSPACE_WIDTH = 120
export const FILE_TREE_MIN_WIDTH = 170
export const FILE_TREE_MAX_WIDTH = 400
export const AI_SIDEBAR_MIN_WIDTH = 280
export const AI_SIDEBAR_MAX_WIDTH = 820

export function computeSidebarBudget({
  viewportWidth,
  hasRightRailButtons,
  leftActivePanel,
  rightActivePanel,
  fileTreeWidth,
  leftAiSidebarWidth,
  rightAiSidebarWidth
}) {
  const hasLeftDockedPanel = leftActivePanel !== null
  const hasRightDockedPanel = rightActivePanel !== null
  const fixedChrome =
    RAIL_WIDTH +
    (hasRightRailButtons ? RAIL_WIDTH : 0) +
    (hasLeftDockedPanel ? SASH_WIDTH : 0) +
    (hasRightDockedPanel ? SASH_WIDTH : 0)
  const totalBudget = Math.max(0, viewportWidth - fixedChrome - MIN_CENTER_WORKSPACE_WIDTH)
  const rawLeft = leftActivePanel === 'file-tree' ? fileTreeWidth : leftAiSidebarWidth
  const rawRight = rightAiSidebarWidth

  if (!hasLeftDockedPanel && !hasRightDockedPanel) {
    return { totalBudget, left: rawLeft, right: rawRight }
  }
  if (hasLeftDockedPanel && !hasRightDockedPanel) {
    return { totalBudget, left: Math.max(0, Math.min(rawLeft, totalBudget)), right: rawRight }
  }
  if (!hasLeftDockedPanel && hasRightDockedPanel) {
    return { totalBudget, left: rawLeft, right: Math.max(0, Math.min(rawRight, totalBudget)) }
  }
  if (rawLeft + rawRight <= totalBudget) {
    return { totalBudget, left: rawLeft, right: rawRight }
  }

  const leftMin = leftActivePanel === 'file-tree' ? FILE_TREE_MIN_WIDTH : AI_SIDEBAR_MIN_WIDTH
  const rightMin = AI_SIDEBAR_MIN_WIDTH

  if (leftMin + rightMin >= totalBudget) {
    const ratio = totalBudget / Math.max(1, rawLeft + rawRight)
    const left = Math.floor(rawLeft * ratio)
    const right = Math.max(0, totalBudget - left)
    return { totalBudget, left, right }
  }

  const extraBudget = totalBudget - leftMin - rightMin
  const leftExcess = Math.max(0, rawLeft - leftMin)
  const rightExcess = Math.max(0, rawRight - rightMin)
  const totalExcess = leftExcess + rightExcess
  if (totalExcess <= 0) {
    return { totalBudget, left: leftMin, right: rightMin }
  }
  const left = Math.floor(leftMin + extraBudget * (leftExcess / totalExcess))
  const right = Math.max(rightMin, totalBudget - left)
  return { totalBudget, left, right }
}

export function computeHoverContext(hoveredNodeId, simLinks) {
  if (!hoveredNodeId) {
    return {
      active: false,
      neighborNodes: new Set(),
      incidentLinks: new Set(),
      incomingLinks: new Set(),
      outgoingLinks: new Set()
    }
  }
  const neighborNodes = new Set([hoveredNodeId])
  const incidentLinks = new Set()
  const incomingLinks = new Set()
  const outgoingLinks = new Set()

  for (const l of simLinks) {
    const sId = typeof l.source === 'object' ? l.source.id : l.source
    const tId = typeof l.target === 'object' ? l.target.id : l.target
    if (sId === hoveredNodeId) {
      neighborNodes.add(tId)
      incidentLinks.add(l.id)
      outgoingLinks.add(l.id)
    } else if (tId === hoveredNodeId) {
      neighborNodes.add(sId)
      incidentLinks.add(l.id)
      incomingLinks.add(l.id)
    }
  }

  return { active: true, neighborNodes, incidentLinks, incomingLinks, outgoingLinks }
}

export function normalizeSlashes(p) {
  return String(p || '').replace(/\\/g, '/')
}

export function normalizeTreeFolderKey(rawPath) {
  return normalizeSlashes(rawPath).replace(/^\/+|\/+$/g, '').trim()
}

export function getParentDirPath(filePath) {
  const str = String(filePath || '')
  const idx = Math.max(str.lastIndexOf('\\'), str.lastIndexOf('/'))
  return idx > 0 ? str.slice(0, idx) : ''
}

export function sanitizeFolderName(rawName) {
  return String(rawName || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .trim()
}

export function extractFieldFromFolderItem(dirItem, fields) {
  const rel = normalizeSlashes(dirItem?.relativePath || '')
  if (!rel) return null
  const segments = rel.split('/').filter(Boolean)
  const registered = Array.isArray(fields) ? fields : []
  for (const seg of segments) {
    const segLower = seg.toLowerCase()
    const matched = registered.find((f) => {
      const name = String(f?.name || '').trim()
      return name.toLowerCase() === segLower || sanitizeFolderName(name).toLowerCase() === segLower
    })
    if (matched?.name) return matched.name
  }
  return null
}

export function resolveDropTargetDirectory(targetItem, workspacePath) {
  if (!workspacePath) return null
  if (!targetItem) return workspacePath
  if (targetItem.type === 'directory') return targetItem.path
  return getParentDirPath(targetItem.path) || workspacePath
}

export function isValidFileDrop(sourceItem, targetDirPath) {
  if (!sourceItem || sourceItem.type !== 'file' || !targetDirPath) return false
  const sourceParent = normalizeSlashes(getParentDirPath(sourceItem.path)).toLowerCase()
  const targetNorm = normalizeSlashes(targetDirPath).toLowerCase()
  return Boolean(targetNorm && sourceParent !== targetNorm)
}

export function formatThreadRelativeTime(isoStr) {
  const ts = Date.parse(isoStr || '')
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'Baru saja'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} mnt`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} jam`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay} hr`
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export function renameFieldInGraphFilter(node, lowerOld, cleanNew) {
  if (!node || typeof node !== 'object') return node
  if (node.type === 'rule') {
    if (node.property === 'field' && String(node.value || '').trim().toLowerCase() === lowerOld) {
      return { ...node, value: cleanNew }
    }
    return node
  }
  if (node.type === 'group' && Array.isArray(node.items)) {
    let changed = false
    const nextItems = node.items.map((child) => {
      const updated = renameFieldInGraphFilter(child, lowerOld, cleanNew)
      if (updated !== child) changed = true
      return updated
    })
    return changed ? { ...node, items: nextItems } : node
  }
  return node
}

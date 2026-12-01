/**
 * Helper geometri murni untuk tata letak klaster & inisialisasi posisi Graph View (`d3-force`).
 * Diekstrak dari WorkspaceGraphView.svelte agar mudah diuji dan tidak membebani komponen UI.
 */

const STANDALONE_OFFSETS = [
  { x: -120, y: -70 },
  { x: -200, y: 80 },
  { x: -240, y: -20 },
  { x: -150, y: 155 }
]

const CLUSTER_RING_OFFSETS = [
  { x: 110, y: -20 },
  { x: -50, y: -110 },
  { x: 190, y: -155 },
  { x: -125, y: 30 },
  { x: -235, y: 145 }
]

export function computeFieldCenters(fieldList = []) {
  const map = new Map()
  if (!Array.isArray(fieldList) || fieldList.length === 0) return map

  if (fieldList.length === 1) {
    map.set(fieldList[0].name, { x: 110, y: 10 })
    return map
  }

  const radius = Math.min(340, 175 + fieldList.length * 32)
  fieldList.forEach((f, idx) => {
    const angle = (idx / fieldList.length) * Math.PI * 2 - Math.PI / 4
    map.set(f.name, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * 0.78
    })
  })
  return map
}

export function prepareForceGraphData(nodesData = [], linksData = [], fieldList = [], prevNodes = []) {
  const prevPos = new Map(
    (Array.isArray(prevNodes) ? prevNodes : []).map((n) => [n.id, { x: n.x, y: n.y }])
  )
  const fieldCenters = computeFieldCenters(fieldList)

  let standaloneIdx = 0
  const fieldMemberCounter = new Map()

  const preparedNodes = (Array.isArray(nodesData) ? nodesData : []).map((n) => {
    const existing = prevPos.get(n.id)
    if (existing && Number.isFinite(existing.x) && Number.isFinite(existing.y)) {
      return { ...n, x: existing.x, y: existing.y }
    }

    if (n.field && fieldCenters.has(n.field)) {
      const center = fieldCenters.get(n.field)
      const idxInField = fieldMemberCounter.get(n.field) || 0
      fieldMemberCounter.set(n.field, idxInField + 1)
      const preset =
        CLUSTER_RING_OFFSETS[idxInField % CLUSTER_RING_OFFSETS.length] || {
          x: Math.cos(idxInField) * 90,
          y: Math.sin(idxInField) * 90
        }
      return {
        ...n,
        x: center.x + preset.x,
        y: center.y + preset.y
      }
    }

    const preset = STANDALONE_OFFSETS[standaloneIdx % STANDALONE_OFFSETS.length]
    standaloneIdx += 1
    return {
      ...n,
      x: preset.x,
      y: preset.y
    }
  })

  const preparedLinks = (Array.isArray(linksData) ? linksData : []).map((l) => ({
    ...l,
    source: l.source,
    target: l.target
  }))

  return {
    preparedNodes,
    preparedLinks,
    fieldCenters
  }
}

export function computeFieldClusters({
  fields = [],
  simNodes = [],
  selectedFieldFilter = '',
  getFieldColor = () => ({ hex: '#61AFEF' })
} = {}) {
  const result = []
  const activeFilterLower = String(selectedFieldFilter || '').trim().toLowerCase()
  const visibleFields = activeFilterLower
    ? fields.filter((f) => String(f?.name || '').trim().toLowerCase() === activeFilterLower)
    : fields

  for (const f of visibleFields) {
    const memberNodes = simNodes.filter(
      (n) => n.field === f.name && Number.isFinite(n.x) && Number.isFinite(n.y)
    )
    if (memberNodes.length === 0) continue

    const count = memberNodes.length
    let sumX = 0
    let sumY = 0
    for (const n of memberNodes) {
      sumX += n.x
      sumY += n.y
    }
    const cx = sumX / count
    const cy = sumY / count

    let sxx = 0
    let syy = 0
    let sxy = 0
    for (const n of memberNodes) {
      const dx = n.x - cx
      const dy = n.y - cy
      sxx += dx * dx
      syy += dy * dy
      sxy += dx * dy
    }
    sxx /= count
    syy /= count
    sxy /= count

    const angleRad = 0.5 * Math.atan2(2 * sxy, sxx - syy)
    const angleDeg = (angleRad * 180) / Math.PI
    const cosA = Math.cos(-angleRad)
    const sinA = Math.sin(-angleRad)

    let maxAlong = 70
    let maxPerp = 55
    for (const n of memberNodes) {
      const dx = n.x - cx
      const dy = n.y - cy
      const rx = Math.abs(dx * cosA - dy * sinA)
      const ry = Math.abs(dx * sinA + dy * cosA)
      if (rx > maxAlong) maxAlong = rx
      if (ry > maxPerp) maxPerp = ry
    }

    const rx = maxAlong + 95
    const ry = Math.max(115, maxPerp + 85)
    const color = getFieldColor(f.name)

    const words = String(f.name || '').split(/\s+/)
    let line1 = f.name
    let line2 = ''
    if (words.length >= 3) {
      const mid = Math.ceil(words.length / 2)
      line1 = words.slice(0, mid).join(' ')
      line2 = words.slice(mid).join(' ')
    }

    result.push({
      name: f.name,
      cx,
      cy,
      rx,
      ry,
      angleDeg,
      color,
      line1,
      line2,
      nodeCount: count
    })
  }

  return result
}

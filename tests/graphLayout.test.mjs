import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeFieldCenters,
  prepareForceGraphData,
  computeFieldClusters
} from '../src/renderer/src/lib/graph/graphLayout.js'

test('graphLayout: computeFieldCenters produces deterministic finite coordinates', () => {
  assert.equal(computeFieldCenters([]).size, 0)

  const single = computeFieldCenters([{ name: 'Sistem Operasi' }])
  assert.deepEqual(single.get('Sistem Operasi'), { x: 0, y: 0 })

  const multi = computeFieldCenters([
    { name: 'Algoritma' },
    { name: 'Basis Data' },
    { name: 'Jaringan' }
  ])
  assert.equal(multi.size, 3)
  for (const pos of multi.values()) {
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y))
  }
})

test('graphLayout: prepareForceGraphData preserves existing coordinates and spreads 50+ nodes without overlap', () => {
  const fields = [{ name: 'Algoritma' }]
  const prevNodes = [{ id: 'Algoritma::n0', field: 'Algoritma', x: 123, y: 456 }]
  const nodesData = Array.from({ length: 55 }, (_, i) => ({
    id: `Algoritma::n${i}`,
    field: 'Algoritma',
    title: `Topik ${i}`
  }))
  const linksData = [{ id: 'l1', source: 'Algoritma::n0', target: 'Algoritma::n1' }]

  const { preparedNodes, preparedLinks } = prepareForceGraphData(nodesData, linksData, fields, prevNodes)
  assert.equal(preparedNodes.length, 55)
  assert.equal(preparedNodes[0].x, 123)
  assert.equal(preparedNodes[0].y, 456)

  const uniqueCoords = new Set(
    preparedNodes.slice(1).map((n) => `${Math.round(n.x * 10)}:${Math.round(n.y * 10)}`)
  )
  assert.equal(uniqueCoords.size, 54)
  assert.equal(preparedLinks.length, 1)
})

test('graphLayout: computeFieldClusters builds bounding ellipses and respects selectedFieldFilter', () => {
  const fields = [
    { name: 'Algoritma Struktur Data' },
    { name: 'Basis Data' }
  ]
  const simNodes = [
    { id: '1', field: 'Algoritma Struktur Data', x: 0, y: 0 },
    { id: '2', field: 'Algoritma Struktur Data', x: 100, y: 40 },
    { id: '3', field: 'Basis Data', x: -200, y: 50 }
  ]

  const all = computeFieldClusters({ fields, simNodes })
  assert.equal(all.length, 2)
  assert.equal(all[0].cx, 50)
  assert.equal(all[0].cy, 20)
  assert.equal(all[0].line1, 'Algoritma Struktur')
  assert.equal(all[0].line2, 'Data')
  assert.ok(all[0].rx >= 160 && all[0].ry >= 110)

  const filtered = computeFieldClusters({
    fields,
    simNodes,
    selectedFieldFilter: 'basis data'
  })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].name, 'Basis Data')
})

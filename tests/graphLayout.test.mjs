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
  assert.deepEqual(single.get('Sistem Operasi'), { x: 110, y: 10 })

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

test('graphLayout: prepareForceGraphData preserves existing coordinates and assigns new node positions', () => {
  const fields = [{ name: 'Algoritma' }]
  const prevNodes = [{ id: 'n1', field: 'Algoritma', x: 123, y: 456 }]
  const nodesData = [
    { id: 'n1', field: 'Algoritma', title: 'Tree' },
    { id: 'n2', field: 'Algoritma', title: 'Graph' },
    { id: 'n3', field: '', title: 'Standalone' }
  ]
  const linksData = [{ id: 'l1', source: 'n1', target: 'n2' }]

  const { preparedNodes, preparedLinks } = prepareForceGraphData(nodesData, linksData, fields, prevNodes)
  assert.equal(preparedNodes.length, 3)
  assert.equal(preparedNodes[0].x, 123)
  assert.equal(preparedNodes[0].y, 456)
  assert.ok(Number.isFinite(preparedNodes[1].x) && Number.isFinite(preparedNodes[1].y))
  assert.ok(Number.isFinite(preparedNodes[2].x) && Number.isFinite(preparedNodes[2].y))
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
  assert.ok(all[0].rx >= 165 && all[0].ry >= 115)

  const filtered = computeFieldClusters({
    fields,
    simNodes,
    selectedFieldFilter: 'basis data'
  })
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].name, 'Basis Data')
})

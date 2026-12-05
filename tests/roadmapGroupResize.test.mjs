import test from 'node:test'
import assert from 'node:assert/strict'
import {
  GROUP_DEFAULT_WIDTH,
  GROUP_DEFAULT_HEIGHT,
  GROUP_MIN_WIDTH,
  GROUP_MIN_HEIGHT,
  normalizeGroupDimensions,
  computeGroupMemberBounds,
  canResizeGroupTo,
  applyGroupResizeToRoadmap
} from '../src/renderer/src/lib/roadmapGroupResize.js'

test('roadmapGroupResize: normalizeGroupDimensions handles missing, negative, and sub-minimum values', () => {
  assert.deepEqual(normalizeGroupDimensions(null), {
    width: GROUP_DEFAULT_WIDTH,
    height: GROUP_DEFAULT_HEIGHT
  })
  assert.deepEqual(normalizeGroupDimensions({ width: -192, height: -88 }), {
    width: GROUP_MIN_WIDTH,
    height: GROUP_MIN_HEIGHT
  })
  assert.deepEqual(normalizeGroupDimensions({ width: 100, height: 80 }), {
    width: GROUP_MIN_WIDTH,
    height: GROUP_MIN_HEIGHT
  })
  assert.deepEqual(normalizeGroupDimensions({ width: 412.6, height: 299.4 }), {
    width: 413,
    height: 299
  })
})

test('roadmapGroupResize: computeGroupMemberBounds and canResizeGroupTo protect child topic nodes', () => {
  const group = { id: 'g1', position: { x: 100, y: 100 }, width: 440, height: 320 }
  const members = [
    { id: 'n1', groupId: 'g1', position: { x: 48, y: 80 } } // world: x=148..388 (+12 = 400), y=180..264 (+12 = 276)
  ]
  const bounds = computeGroupMemberBounds(group, members)
  assert.equal(bounds.hasMembers, true)
  assert.equal(bounds.maxLeftWorldX, 136) // 100 + (48 - 12)
  assert.equal(bounds.maxTopWorldY, 130) // 100 + (80 - 50)
  assert.equal(bounds.minRightWorldX, 400) // 100 + 48 + 240 + 12
  assert.equal(bounds.minBottomWorldY, 276) // 100 + 80 + 84 + 12

  // Expanding outward in all directions is valid
  assert.equal(canResizeGroupTo({ x: 80, y: 80, width: 460, height: 340 }, bounds), true)
  // Shrinking right edge inside child bounds (100 + 290 = 390 < 400) is rejected
  assert.equal(canResizeGroupTo({ x: 100, y: 100, width: 290, height: 300 }, bounds), false)
  // Shrinking bottom edge inside child bounds (100 + 160 = 260 < 276) is rejected
  assert.equal(canResizeGroupTo({ x: 100, y: 100, width: 400, height: 160 }, bounds), false)
  // Shrinking left edge past child min X is rejected
  assert.equal(canResizeGroupTo({ x: 150, y: 100, width: 350, height: 300 }, bounds), false)
  // Shrinking top edge past child min Y is rejected
  assert.equal(canResizeGroupTo({ x: 100, y: 140, width: 400, height: 260 }, bounds), false)
  // Negative dimensions are always rejected
  assert.equal(canResizeGroupTo({ x: 100, y: 100, width: -192, height: -88 }, bounds), false)
})

test('roadmapGroupResize: applyGroupResizeToRoadmap shifts child relative positions when top/left moves', () => {
  const roadmap = {
    groups: [{ id: 'g1', title: 'G1', position: { x: 100, y: 100 }, width: 360, height: 260 }],
    nodes: [{ id: 'n1', groupId: 'g1', title: 'Topic', position: { x: 32, y: 64 } }]
  }

  // Drag top-left outward by (-32, -16) -> new x=68, y=84, w=392, h=276
  const updated = applyGroupResizeToRoadmap(roadmap, 'g1', {
    x: 68,
    y: 84,
    width: 392,
    height: 276
  })

  assert.deepEqual(updated.groups[0].position, { x: 68, y: 84 })
  assert.equal(updated.groups[0].width, 392)
  assert.equal(updated.groups[0].height, 276)
  // Child world position remains (100+32=132, 100+64=164) => relative (64, 80)
  assert.deepEqual(updated.nodes[0].position, { x: 64, y: 80 })
})

test('roadmapGroupResize: applyGroupResizeToRoadmap clamps invalid negative or cropping params', () => {
  const roadmap = {
    groups: [{ id: 'g1', title: 'G1', position: { x: 80, y: 80 }, width: 320, height: 220 }],
    nodes: [{ id: 'n1', groupId: 'g1', title: 'Topic', position: { x: 20, y: 60 } }]
  }

  const clamped = applyGroupResizeToRoadmap(roadmap, 'g1', {
    x: 120,
    y: 120,
    width: -192,
    height: -88
  })

  // maxLeftWorldX = 80 + (20 - 12) = 88, maxTopWorldY = 80 + (60 - 50) = 90
  assert.deepEqual(clamped.groups[0].position, { x: 88, y: 90 })
  assert.ok(clamped.groups[0].width >= GROUP_MIN_WIDTH)
  assert.ok(clamped.groups[0].height >= GROUP_MIN_HEIGHT)
  assert.ok(clamped.nodes[0].position.x >= 12)
  assert.ok(clamped.nodes[0].position.y >= 50)
})

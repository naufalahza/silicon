import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultGraphFilter,
  createFilterGroup,
  createFilterRule,
  filterGraphData,
  getFilterableProperties,
  getSingleActiveFieldFilter,
  migrateLegacyFieldFilter,
  sanitizeGraphFilterTree
} from '../src/renderer/src/lib/graph/graphFilter.js'
import {
  computeNodeGroups,
  getGroupableProperties,
  prepareGroupedForceData
} from '../src/renderer/src/lib/graph/graphLayout.js'
import {
  DEFAULT_GRAPH_SETTINGS,
  computeLabelOpacity,
  sanitizeGraphGroupBy,
  sanitizeGraphSettings
} from '../src/renderer/src/lib/graph/graphSettings.js'
import { sanitizeWorkspaceSession } from '../src/main/utils/sessionSanitizer.js'

const SAMPLE_NODES = [
  {
    id: 'Algo/BFS.md',
    title: 'Breadth-First Search',
    fileName: 'BFS.md',
    relativePath: 'Algo/BFS.md',
    folder: 'Algo',
    field: 'Algoritma',
    tags: ['graph', 'search'],
    aliases: ['BFS'],
    properties: {
      bidang: ['Algoritma'],
      'Bahasa Pemrograman': ['Python', 'C++'],
      difficulty: 3,
      reviewed: true,
      due: '2026-10-01'
    },
    x: 10,
    y: 20
  },
  {
    id: 'Algo/DFS.md',
    title: 'Depth-First Search',
    fileName: 'DFS.md',
    relativePath: 'Algo/DFS.md',
    folder: 'Algo',
    field: 'Algoritma',
    tags: ['graph'],
    aliases: ['DFS'],
    properties: {
      bidang: ['Algoritma'],
      'Bahasa Pemrograman': ['Rust'],
      difficulty: 4,
      reviewed: false,
      due: '2026-12-01'
    },
    x: 50,
    y: 30
  },
  {
    id: 'DB/SQL.md',
    title: 'SQL Basics',
    fileName: 'SQL.md',
    relativePath: 'DB/SQL.md',
    folder: 'DB',
    field: 'Basis Data',
    tags: ['database'],
    aliases: [],
    properties: {
      difficulty: 2,
      reviewed: true
    },
    x: -100,
    y: 40
  }
]

const SAMPLE_LINKS = [
  {
    id: 'Algo/BFS.md::Algo/DFS.md',
    source: 'Algo/BFS.md',
    target: 'Algo/DFS.md',
    bidirectional: false,
    isImplicitClusterLink: false
  },
  {
    id: 'Algo/BFS.md::DB/SQL.md',
    source: 'Algo/BFS.md',
    target: 'DB/SQL.md',
    bidirectional: false,
    isImplicitClusterLink: true
  }
]

test('graphFilter: discovers built-in and custom properties and supports recursive All/Any/None', () => {
  const props = getFilterableProperties(SAMPLE_NODES, [{ name: 'Algoritma' }, { name: 'Basis Data' }])
  assert.ok(props.some((p) => p.id === 'file'))
  assert.ok(props.some((p) => p.id === 'folder'))
  assert.ok(props.some((p) => p.id === 'prop:Bahasa Pemrograman' && p.type === 'list'))
  assert.ok(props.some((p) => p.id === 'prop:difficulty' && p.type === 'number'))
  assert.ok(props.some((p) => p.id === 'prop:reviewed' && p.type === 'checkbox'))
  assert.ok(props.some((p) => p.id === 'prop:due' && p.type === 'date'))

  // links_to ignores implicit cluster link and respects direction
  const linksToFilter = createFilterGroup({
    match: 'all',
    items: [createFilterRule({ property: 'file', operator: 'links_to', value: 'DFS' })]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, linksToFilter).nodes.map((n) => n.id),
    ['Algo/BFS.md']
  )

  const linkedFromFilter = createFilterGroup({
    match: 'all',
    items: [createFilterRule({ property: 'file', operator: 'linked_from', value: 'BFS' })]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, linkedFromFilter).nodes.map((n) => n.id),
    ['Algo/DFS.md']
  )

  // Implicit cluster link must NOT satisfy links_to
  const implicitCheck = createFilterGroup({
    match: 'all',
    items: [createFilterRule({ property: 'file', operator: 'links_to', value: 'SQL' })]
  })
  assert.equal(filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, implicitCheck).nodes.length, 0)

  // Nested group: (reviewed == true) AND NOT (difficulty <= 2)
  const nestedFilter = createFilterGroup({
    match: 'all',
    items: [
      createFilterRule({ property: 'prop:reviewed', operator: 'is_true' }),
      createFilterGroup({
        match: 'none',
        items: [createFilterRule({ property: 'prop:difficulty', operator: 'lte', value: '2' })]
      })
    ]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, nestedFilter).nodes.map((n) => n.id),
    ['Algo/BFS.md']
  )
})

test('graphFilter: legacy field filter migration and sanitizer depth/prototype guards', () => {
  const migrated = migrateLegacyFieldFilter('Algoritma')
  assert.equal(getSingleActiveFieldFilter(migrated, [{ name: 'Algoritma' }]), 'Algoritma')
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, migrated).nodes.map((n) => n.id),
    ['Algo/BFS.md', 'Algo/DFS.md']
  )

  const sanitized = sanitizeGraphFilterTree({
    type: 'group',
    match: 'invalid',
    items: [
      { type: 'rule', property: 'prop:__proto__', operator: 'is', value: 'x' },
      { type: 'rule', property: 'folder', operator: 'is', value: 'Algo' }
    ]
  })
  assert.equal(sanitized.match, 'all')
  assert.equal(sanitized.items.length, 1)
  assert.equal(sanitized.items[0].property, 'folder')
})

test('graphLayout: groups nodes by folder, tags, or custom property with asc/desc sorting', () => {
  const groupProps = getGroupableProperties(SAMPLE_NODES)
  assert.ok(groupProps.some((p) => p.id === 'field'))
  assert.ok(groupProps.some((p) => p.id === 'folder'))
  assert.ok(groupProps.some((p) => p.id === 'prop:Bahasa Pemrograman'))

  const folderAsc = computeNodeGroups({
    simNodes: SAMPLE_NODES,
    groupBy: { property: 'folder', direction: 'asc' }
  })
  assert.deepEqual(
    folderAsc.map((g) => g.name),
    ['Algo', 'DB']
  )
  assert.equal(folderAsc[0].isFieldGroup, false)

  const folderDesc = computeNodeGroups({
    simNodes: SAMPLE_NODES,
    groupBy: { property: 'folder', direction: 'desc' }
  })
  assert.deepEqual(
    folderDesc.map((g) => g.name),
    ['DB', 'Algo']
  )

  const customLang = prepareGroupedForceData(
    SAMPLE_NODES,
    SAMPLE_LINKS,
    { property: 'prop:Bahasa Pemrograman', direction: 'asc' },
    []
  )
  assert.equal(customLang.nodeGroupMap.get('Algo/BFS.md'), 'Python')
  assert.equal(customLang.nodeGroupMap.get('Algo/DFS.md'), 'Rust')
  assert.equal(customLang.nodeGroupMap.has('DB/SQL.md'), false)
})

test('graphSettings & sessionSanitizer: clamps settings and persists graphFilter, graphGroupBy, graphSettings', () => {
  const clamped = sanitizeGraphSettings({
    arrows: 1,
    textFadeThreshold: 99,
    nodeSize: 0.01,
    linkThickness: 99,
    centerForce: -2,
    repelForce: 50,
    linkForce: 5,
    linkDistance: 10
  })
  assert.equal(clamped.arrows, true)
  assert.equal(clamped.textFadeThreshold, 3)
  assert.equal(clamped.nodeSize, 0.4)
  assert.equal(clamped.linkThickness, 3)
  assert.equal(clamped.centerForce, 0)
  assert.equal(clamped.repelForce, 20)
  assert.equal(clamped.linkForce, 1)
  assert.equal(clamped.linkDistance, 40)

  assert.equal(computeLabelOpacity(0.2, 0, false), 0)
  assert.equal(computeLabelOpacity(0.2, 0, true), 1)
  assert.equal(computeLabelOpacity(1.0, 0, false), 1)

  const groupClean = sanitizeGraphGroupBy({ property: 'prop:__proto__', direction: 'desc' })
  assert.equal(groupClean.property, '')

  const session = sanitizeWorkspaceSession({
    activeMainPane: 'graph',
    graphFilter: createDefaultGraphFilter(),
    graphGroupBy: { property: 'folder', direction: 'desc' },
    graphSettings: { ...DEFAULT_GRAPH_SETTINGS, arrows: true, nodeSize: 1.5 }
  })
  assert.equal(session.graphGroupBy.property, 'folder')
  assert.equal(session.graphGroupBy.direction, 'desc')
  assert.equal(session.graphSettings.arrows, true)
  assert.equal(session.graphSettings.nodeSize, 1.5)
})

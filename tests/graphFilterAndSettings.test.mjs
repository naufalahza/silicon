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
    id: 'Algoritma::n_bfs',
    roadmapNodeId: 'n_bfs',
    title: 'Breadth-First Search',
    field: 'Algoritma',
    group: 'Penelusuran Graf',
    level: 'dasar',
    levelLabel: 'Dasar',
    status: 'completed',
    statusLabel: 'Selesai',
    completed: true,
    progressPct: 100,
    notesCount: 2,
    hasNotes: true,
    solvedPracticeCount: 3,
    totalPracticeCount: 3,
    completedReferencesCount: 2,
    totalReferencesCount: 2,
    growthFactor: 0.9,
    x: 10,
    y: 20
  },
  {
    id: 'Algoritma::n_dfs',
    roadmapNodeId: 'n_dfs',
    title: 'Depth-First Search',
    field: 'Algoritma',
    group: 'Penelusuran Graf',
    level: 'menengah',
    levelLabel: 'Menengah',
    status: 'in_progress',
    statusLabel: 'Sedang Dipelajari',
    completed: false,
    progressPct: 50,
    notesCount: 1,
    hasNotes: true,
    solvedPracticeCount: 1,
    totalPracticeCount: 2,
    completedReferencesCount: 1,
    totalReferencesCount: 2,
    growthFactor: 0.48,
    x: 50,
    y: 30
  },
  {
    id: 'Basis Data::n_sql',
    roadmapNodeId: 'n_sql',
    title: 'SQL Indexing',
    field: 'Basis Data',
    group: 'Optimasi Query',
    level: 'lanjut',
    levelLabel: 'Lanjut',
    status: 'not_started',
    statusLabel: 'Belum Dimulai',
    completed: false,
    progressPct: 0,
    notesCount: 0,
    hasNotes: false,
    solvedPracticeCount: 0,
    totalPracticeCount: 1,
    completedReferencesCount: 0,
    totalReferencesCount: 2,
    growthFactor: 0,
    x: -100,
    y: 40
  }
]

const SAMPLE_LINKS = [
  {
    id: 'Algoritma::n_bfs->Algoritma::n_dfs',
    source: 'Algoritma::n_bfs',
    target: 'Algoritma::n_dfs',
    field: 'Algoritma',
    bidirectional: false,
    isImplicitClusterLink: false
  }
]

test('graphFilter: exposes Roadmap Understanding attributes and supports recursive All/Any/None', () => {
  const props = getFilterableProperties(SAMPLE_NODES, [{ name: 'Algoritma' }, { name: 'Basis Data' }])
  assert.ok(props.some((p) => p.id === 'topic'))
  assert.ok(props.some((p) => p.id === 'field'))
  assert.ok(props.some((p) => p.id === 'group'))
  assert.ok(props.some((p) => p.id === 'status' && p.type === 'enum'))
  assert.ok(props.some((p) => p.id === 'level' && p.type === 'enum'))
  assert.ok(props.some((p) => p.id === 'progress' && p.type === 'number'))
  assert.ok(props.some((p) => p.id === 'notesCount' && p.type === 'number'))
  assert.ok(props.some((p) => p.id === 'solvedPracticeCount' && p.type === 'number'))
  assert.ok(props.some((p) => p.id === 'hasNotes' && p.type === 'checkbox'))
  assert.ok(props.some((p) => p.id === 'completed' && p.type === 'checkbox'))

  // links_to & linked_from follow directed roadmap prerequisite edges
  const linksToFilter = createFilterGroup({
    match: 'all',
    items: [createFilterRule({ property: 'topic', operator: 'links_to', value: 'Depth-First' })]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, linksToFilter).nodes.map((n) => n.id),
    ['Algoritma::n_bfs']
  )

  const linkedFromFilter = createFilterGroup({
    match: 'all',
    items: [createFilterRule({ property: 'topic', operator: 'linked_from', value: 'Breadth-First' })]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, linkedFromFilter).nodes.map((n) => n.id),
    ['Algoritma::n_dfs']
  )

  // Nested group: (hasNotes == true) AND NOT (progress >= 100)
  const nestedFilter = createFilterGroup({
    match: 'all',
    items: [
      createFilterRule({ property: 'hasNotes', operator: 'is_true' }),
      createFilterGroup({
        match: 'none',
        items: [createFilterRule({ property: 'progress', operator: 'gte', value: '100' })]
      })
    ]
  })
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, nestedFilter).nodes.map((n) => n.id),
    ['Algoritma::n_dfs']
  )
})

test('graphFilter: migrates legacy field filter and drops legacy note-only/prototype rules safely', () => {
  const migrated = migrateLegacyFieldFilter('Algoritma')
  assert.equal(getSingleActiveFieldFilter(migrated, [{ name: 'Algoritma' }]), 'Algoritma')
  assert.deepEqual(
    filterGraphData(SAMPLE_NODES, SAMPLE_LINKS, migrated).nodes.map((n) => n.id),
    ['Algoritma::n_bfs', 'Algoritma::n_dfs']
  )

  const sanitized = sanitizeGraphFilterTree({
    type: 'group',
    match: 'invalid',
    items: [
      { type: 'rule', property: 'prop:__proto__', operator: 'is', value: 'x' },
      { type: 'rule', property: 'folder', operator: 'is', value: 'Algo' },
      { type: 'rule', property: 'status', operator: 'is', value: 'Selesai' }
    ]
  })
  assert.equal(sanitized.match, 'all')
  assert.equal(sanitized.items.length, 1)
  assert.equal(sanitized.items[0].property, 'status')
})

test('graphLayout: groups roadmap nodes by field, group, status, and level with semantic ordering', () => {
  const groupProps = getGroupableProperties()
  assert.deepEqual(
    groupProps.map((p) => p.id),
    ['field', 'group', 'status', 'level']
  )

  const statusAsc = computeNodeGroups({
    simNodes: SAMPLE_NODES,
    groupBy: { property: 'status', direction: 'asc' }
  })
  assert.deepEqual(
    statusAsc.map((g) => g.name),
    ['Selesai', 'Sedang Dipelajari', 'Belum Dimulai']
  )
  assert.equal(statusAsc[0].color.hex, '#98C379')
  assert.equal(statusAsc[0].isFieldGroup, false)

  const levelDesc = computeNodeGroups({
    simNodes: SAMPLE_NODES,
    groupBy: { property: 'level', direction: 'desc' }
  })
  assert.deepEqual(
    levelDesc.map((g) => g.name),
    ['Lanjut', 'Menengah', 'Dasar']
  )

  const byModule = prepareGroupedForceData(
    SAMPLE_NODES,
    SAMPLE_LINKS,
    { property: 'group', direction: 'asc' },
    []
  )
  assert.equal(byModule.nodeGroupMap.get('Algoritma::n_bfs'), 'Penelusuran Graf')
  assert.equal(byModule.nodeGroupMap.get('Basis Data::n_sql'), 'Optimasi Query')
})

test('graphSettings & sessionSanitizer: clamps Graf Pemahaman settings and migrates legacy groupBy', () => {
  const clamped = sanitizeGraphSettings({
    colorMode: 'progress',
    scaleByProgress: false,
    progressScaleStrength: 99,
    showProgressRing: false,
    showClusterAura: false,
    arrows: 1,
    textFadeThreshold: 99,
    nodeSize: 0.01,
    linkThickness: 99,
    centerForce: -2,
    repelForce: 50,
    linkForce: 5,
    linkDistance: 10
  })
  assert.equal(clamped.colorMode, 'progress')
  assert.equal(clamped.scaleByProgress, false)
  assert.equal(clamped.progressScaleStrength, 2)
  assert.equal(clamped.showProgressRing, false)
  assert.equal(clamped.showClusterAura, false)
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

  const forbiddenClean = sanitizeGraphGroupBy({ property: 'prop:__proto__', direction: 'desc' })
  assert.equal(forbiddenClean.property, '')

  const legacyFolderClean = sanitizeGraphGroupBy({ property: 'folder', direction: 'desc' })
  assert.equal(legacyFolderClean.property, 'field')
  assert.equal(legacyFolderClean.direction, 'desc')

  const session = sanitizeWorkspaceSession({
    activeMainPane: 'graph',
    graphFilter: createDefaultGraphFilter(),
    graphGroupBy: { property: 'status', direction: 'desc' },
    graphSettings: {
      ...DEFAULT_GRAPH_SETTINGS,
      colorMode: 'level',
      scaleByProgress: true,
      progressScaleStrength: 1.5,
      arrows: true,
      nodeSize: 1.5
    }
  })
  assert.equal(session.graphGroupBy.property, 'status')
  assert.equal(session.graphGroupBy.direction, 'desc')
  assert.equal(session.graphSettings.colorMode, 'level')
  assert.equal(session.graphSettings.progressScaleStrength, 1.5)
  assert.equal(session.graphSettings.arrows, true)
  assert.equal(session.graphSettings.nodeSize, 1.5)

  const aiChatSession = sanitizeWorkspaceSession({
    activeMainPane: 'ai-chat',
    tabs: [
      { kind: 'ai-chat', title: 'Diskusi Algoritma' },
      { kind: 'ai-chat', title: 'Duplikat' },
      { kind: 'note', path: 'D:/ws/Catatan.md', relativePath: 'Catatan.md', fileName: 'Catatan.md', title: 'Catatan' }
    ],
    panels: {
      isFileTreeOpen: true,
      expandedTreeFolders: ['sources', 'sources/Part-I', '.silicon/secret', 'sources/Part-I']
    }
  })
  assert.equal(aiChatSession.activeMainPane, 'ai-chat')
  assert.deepEqual(
    aiChatSession.tabs.map((t) => t.kind),
    ['ai-chat', 'note']
  )
  assert.equal(aiChatSession.tabs[0].title, 'Diskusi Algoritma')
  assert.deepEqual(aiChatSession.panels.expandedTreeFolders, ['sources', 'sources/Part-I'])
})

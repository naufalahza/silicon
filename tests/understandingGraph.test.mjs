import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildUnderstandingGraphData,
  computeUnderstandingGrowthFactor,
  computeUnderstandingNodeProgress,
  computeUnderstandingNodeRadius,
  normalizeUnderstandingLevel,
  resolveUnderstandingNodeVisual
} from '../src/renderer/src/lib/graph/understandingGraph.js'

const SAMPLE_ROADMAPS = {
  Algoritma: {
    fieldName: 'Algoritma',
    groups: [
      { id: 'grp_1', title: 'Fondasi', level: 'dasar', position: { x: 0, y: 0 } },
      { id: 'grp_2', title: 'Graf & Jalur', level: 'lanjut', position: { x: 400, y: 0 } }
    ],
    nodes: [
      {
        id: 'node_1',
        title: 'Notasi Big-O',
        groupId: 'grp_1',
        description: 'Analisis asimtotik dasar.',
        completed: true,
        references: [
          { id: 'r1', title: 'CLRS Ch. 3', url: 'https://example.com/clrs', completed: true },
          { id: 'r2', title: 'Video Opsional', url: 'https://example.com/opt', optional: true, completed: false }
        ],
        notes: [{ id: 'n1', title: 'Ringkasan Big-O', relativePath: 'Algo/Big-O.md' }],
        questions: [{ id: 'q1', title: 'Latihan Big-O', completed: true }],
        coding: []
      },
      {
        id: 'node_2',
        title: 'Algoritma Dijkstra',
        groupId: 'grp_2',
        description: 'Shortest path berbobot non-negatif.',
        completed: false,
        references: [
          { id: 'r3', title: 'CP-Algorithms Dijkstra', url: 'https://cp-algorithms.com', completed: true },
          { id: 'r4', title: 'CLRS Ch. 24', url: 'https://example.com/24', completed: false }
        ],
        notes: [],
        questions: [],
        coding: [{ id: 'c1', title: 'Implementasi Dijkstra', completed: false }]
      },
      {
        id: 'node_3',
        title: 'A* Search',
        groupId: 'grp_2',
        description: 'Heuristik pencarian jalur.',
        completed: false,
        references: [],
        notes: [],
        questions: [],
        coding: []
      }
    ],
    edges: [
      { id: 'e1', source: 'node_1', target: 'node_2' },
      { id: 'e2', source: 'node_2', target: 'node_3' }
    ]
  },
  'Basis Data': {
    fieldName: 'Basis Data',
    groups: [{ id: 'grp_db', title: 'Relasional', level: 'menengah' }],
    nodes: [
      {
        id: 'node_1', // sengaja sama dengan Algoritma untuk menguji namespace ID per bidang
        title: 'Normalisasi 3NF',
        groupId: 'grp_db',
        completed: false,
        references: [],
        notes: [{ id: 'n_db', title: 'Catatan 3NF', relativePath: 'DB/3NF.md' }],
        questions: [],
        coding: []
      }
    ],
    edges: []
  }
}

test('understandingGraph: builds composite-ID nodes & prerequisite links across multiple fields', () => {
  const { nodes, links, summary } = buildUnderstandingGraphData(SAMPLE_ROADMAPS, [
    { name: 'Algoritma' },
    { name: 'Basis Data' }
  ])

  assert.equal(nodes.length, 4)
  assert.equal(links.length, 2)

  const bigO = nodes.find((n) => n.id === 'Algoritma::node_1')
  const dijkstra = nodes.find((n) => n.id === 'Algoritma::node_2')
  const astar = nodes.find((n) => n.id === 'Algoritma::node_3')
  const db3nf = nodes.find((n) => n.id === 'Basis Data::node_1')

  assert.ok(bigO && dijkstra && astar && db3nf)
  assert.equal(bigO.group, 'Fondasi')
  assert.equal(bigO.level, 'dasar')
  assert.equal(bigO.levelLabel, 'Dasar')
  assert.equal(bigO.progressPct, 100)
  assert.equal(bigO.status, 'completed')
  assert.equal(bigO.totalReferencesCount, 1) // optional reference excluded from progress
  assert.equal(bigO.nextCount, 1)
  assert.equal(bigO.prereqCount, 0)

  assert.equal(dijkstra.level, 'lanjut')
  assert.equal(dijkstra.progressPct, 33) // 1 of 3 (2 refs + 1 coding)
  assert.equal(dijkstra.status, 'in_progress')
  assert.equal(dijkstra.prereqCount, 1)
  assert.equal(dijkstra.nextCount, 1)

  assert.equal(astar.status, 'not_started')
  assert.equal(astar.progressPct, 0)

  // Node tanpa trackable item namun punya catatan tetap berstatus Sedang Dipelajari
  assert.equal(db3nf.status, 'in_progress')
  assert.equal(db3nf.notesCount, 1)
  assert.equal(db3nf.hasNotes, true)

  assert.equal(summary.totalNodes, 4)
  assert.equal(summary.completedNodes, 1)
  assert.equal(summary.inProgressNodes, 2)
  assert.equal(summary.notStartedNodes, 1)
})

test('understandingGraph: node radius grows smoothly with progress/notes and respects scaleByProgress toggle', () => {
  const untouched = computeUnderstandingGrowthFactor({
    progressPct: 0,
    notesCount: 0,
    completedQuestionsCount: 0,
    completedCodingCount: 0,
    completedReferencesCount: 0,
    completed: false
  })
  const partial = computeUnderstandingGrowthFactor({
    progressPct: 50,
    notesCount: 1,
    completedQuestionsCount: 1,
    completedCodingCount: 0,
    completedReferencesCount: 1,
    completed: false
  })
  const mastered = computeUnderstandingGrowthFactor({
    progressPct: 100,
    notesCount: 3,
    completedQuestionsCount: 4,
    completedCodingCount: 2,
    completedReferencesCount: 3,
    completed: true
  })

  assert.equal(untouched.growthFactor, 0)
  assert.ok(partial.growthFactor > untouched.growthFactor)
  assert.ok(mastered.growthFactor > partial.growthFactor)
  assert.ok(mastered.growthFactor <= 1)

  const settingsScaled = { scaleByProgress: true, progressScaleStrength: 1.0, nodeSize: 1.0 }
  const rUntouched = computeUnderstandingNodeRadius(untouched, settingsScaled)
  const rPartial = computeUnderstandingNodeRadius(partial, settingsScaled)
  const rMastered = computeUnderstandingNodeRadius(mastered, settingsScaled)
  assert.ok(rUntouched < rPartial && rPartial < rMastered)

  const settingsUniform = { scaleByProgress: false, progressScaleStrength: 1.5, nodeSize: 1.0 }
  assert.equal(
    computeUnderstandingNodeRadius(untouched, settingsUniform),
    computeUnderstandingNodeRadius(mastered, settingsUniform)
  )
})

test('understandingGraph: level normalization, progress helper, and visual color modes work cleanly', () => {
  assert.deepEqual(normalizeUnderstandingLevel('advanced'), { key: 'lanjut', label: 'Lanjut' })
  assert.deepEqual(normalizeUnderstandingLevel(''), { key: 'dasar', label: 'Dasar' })

  const p = computeUnderstandingNodeProgress({ title: 'Solo', completed: true })
  assert.equal(p.progressPct, 100)
  assert.equal(p.status, 'completed')

  const visProgress = resolveUnderstandingNodeVisual(
    { status: 'completed', level: 'dasar', field: 'Algoritma' },
    { colorMode: 'progress' }
  )
  assert.equal(visProgress.fill, 'var(--accent-green)')

  const visLevel = resolveUnderstandingNodeVisual(
    { status: 'in_progress', level: 'lanjut', field: 'Algoritma' },
    { colorMode: 'level' }
  )
  assert.equal(visLevel.fill, 'var(--accent-purple)')

  const visGroup = resolveUnderstandingNodeVisual(
    { status: 'not_started', level: 'dasar', field: 'Algoritma' },
    { colorMode: 'group', getFieldColor: () => ({ hex: '#61AFEF' }) }
  )
  assert.equal(visGroup.fill, '#61AFEF')
  assert.ok(visGroup.fillOpacity < 1)
})

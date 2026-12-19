import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getMentionDedupeKey,
  buildMentionCandidates,
  rankAndFilterMentionSuggestions,
  extractInlineMentions,
  tokenizeMessageWithMentions,
  computeContextWindowInfo
} from '../src/renderer/src/lib/chat/chatComposerUtils.js'
import { mergeUsageMetrics } from '../src/main/acp/acpTurnFormatter.js'
import {
  sanitizeCodingContext,
  buildCodingTutorPromptSection,
  formatCodingReviewMarkdown
} from '../src/main/ai/codingTutorHelpers.js'

test('chatComposerUtils: getMentionDedupeKey distinguishes multiple roadmap-node mentions in the same field', () => {
  const k1 = getMentionDedupeKey({
    type: 'roadmap-node',
    fieldName: 'Algoritma',
    nodeTitle: 'Binary Search',
    label: 'Binary Search'
  })
  const k2 = getMentionDedupeKey({
    type: 'roadmap-node',
    fieldName: 'Algoritma',
    nodeTitle: 'Merge Sort',
    label: 'Merge Sort'
  })
  const kField = getMentionDedupeKey({
    type: 'field',
    fieldName: 'Algoritma',
    label: 'Algoritma'
  })

  assert.notEqual(k1, k2)
  assert.notEqual(k1, kField)
})

test('chatComposerUtils: extractInlineMentions and tokenizeMessageWithMentions keep distinct roadmap nodes in one prompt', () => {
  const roadmaps = {
    Algoritma: {
      nodes: [
        { id: 'n1', title: 'Binary Search' },
        { id: 'n2', title: 'Merge Sort' }
      ]
    }
  }
  const allMentionCandidates = buildMentionCandidates({
    fields: [{ name: 'Algoritma' }],
    roadmaps
  })

  const prompt = 'Bandingkan @Binary Search dengan @Merge Sort dong'
  const extracted = extractInlineMentions(prompt, { allMentionCandidates })
  assert.equal(extracted.length, 2)
  assert.deepEqual(
    extracted.map((m) => m.nodeTitle),
    ['Binary Search', 'Merge Sort']
  )

  const segments = tokenizeMessageWithMentions(prompt, extracted)
  const mentionSegments = segments.filter((s) => s.kind === 'mention')
  assert.equal(mentionSegments.length, 2)
  assert.equal(mentionSegments[0].value, '@Binary Search')
  assert.equal(mentionSegments[1].value, '@Merge Sort')
})

test('chatComposerUtils: buildMentionCandidates exposes folders (nested, tanpa .silicon) dan disambiguasi file duplikat', () => {
  const fileTree = [
    {
      type: 'directory',
      name: 'Kuliah',
      relativePath: 'Kuliah',
      children: [
        { type: 'directory', name: 'Notes', relativePath: 'Kuliah/Notes', children: [] },
        { type: 'file', name: 'jadwal.pdf', relativePath: 'Kuliah/jadwal.pdf' },
        { type: 'file', name: 'index.html', relativePath: 'Kuliah/index.html' }
      ]
    },
    {
      type: 'directory',
      name: 'Notes',
      relativePath: 'Notes',
      children: [{ type: 'file', name: 'index.html', relativePath: 'Notes/index.html' }]
    },
    { type: 'directory', name: '.silicon', relativePath: '.silicon', children: [] }
  ]
  const candidates = buildMentionCandidates({ fields: [{ name: 'Algoritma' }], fileTree })
  const folders = candidates.filter((c) => c.type === 'folder')
  const files = candidates.filter((c) => c.type === 'file')

  assert.deepEqual(
    folders.map((f) => f.path),
    ['Kuliah', 'Notes', 'Kuliah/Notes']
  )
  assert.equal(folders[0].label, 'Kuliah')
  assert.equal(folders[1].label, 'Notes')
  // Nama bentrok -> label memakai path relatif agar tidak ambigu
  assert.equal(folders[2].label, 'Kuliah/Notes')
  assert.equal(files.find((f) => f.path === 'Kuliah/jadwal.pdf')?.label, 'jadwal.pdf')
  assert.equal(files.find((f) => f.path === 'Kuliah/index.html')?.label, 'Kuliah/index.html')
  assert.equal(files.find((f) => f.path === 'Notes/index.html')?.label, 'Notes/index.html')
  assert.ok(candidates.findIndex((c) => c.type === 'folder') > candidates.findIndex((c) => c.type === 'field'))

  const extracted = extractInlineMentions('Rangkum isi @Kuliah/Notes dan @Notes/index.html ya', {
    allMentionCandidates: candidates
  })
  assert.deepEqual(
    extracted.map((m) => m.path),
    ['Kuliah/Notes', 'Notes/index.html']
  )
})

test('chatComposerUtils: rankAndFilterMentionSuggestions ranks exact match first and balances empty query', () => {
  const manyFolders = Array.from({ length: 20 }, (_, i) => ({
    type: 'directory',
    name: `sub-${i}`,
    relativePath: `sources/sub-${i}`,
    children: []
  }))
  const fileTree = [
    {
      type: 'directory',
      name: 'sources',
      relativePath: 'sources',
      children: [
        ...manyFolders,
        { type: 'file', name: 'silabus.pdf', relativePath: 'sources/silabus.pdf' }
      ]
    }
  ]
  const allNotes = [
    { title: 'Struktur Data', relativePath: 'Struktur Data.md', field: 'Algoritma' }
  ]
  const candidates = buildMentionCandidates({
    fields: [{ name: 'Algoritma' }],
    allNotes,
    fileTree
  })

  // Empty query must still include field, folder, note, and file despite >20 folders
  const emptyResults = rankAndFilterMentionSuggestions(candidates, '')
  const emptyTypes = new Set(emptyResults.map((r) => r.type))
  assert.ok(emptyTypes.has('field'))
  assert.ok(emptyTypes.has('folder'))
  assert.ok(emptyTypes.has('note'))
  assert.ok(emptyTypes.has('file'))

  // Exact query 'sources' must place folder 'sources' at #1 before nested 'sources/sub-*'
  const queryResults = rankAndFilterMentionSuggestions(candidates, 'sources')
  assert.equal(queryResults[0]?.type, 'folder')
  assert.equal(queryResults[0]?.path, 'sources')
})

test('chatHelpers: computeContextWindowInfo updates in real-time from streamingUsage and in-flight text', () => {
  const baseThread = {
    contextUsage: { usedTokens: 2000, maxTokens: 1000000, model: 'gemini-2.5-pro' },
    uiMessages: [{ role: 'user', text: 'Halo' }]
  }

  // 1. Live provider usage_update overrides saved count and maxTokens
  const withStreamUsage = computeContextWindowInfo({
    activeModelName: 'gemini-2.5-pro',
    activeThread: baseThread,
    streamingUsage: { promptTokens: 4500, completionTokens: 500, totalTokens: 5000, maxTokens: 1000000 },
    streamingText: 'Sedang mengetik...'
  })
  assert.equal(withStreamUsage.usedTokens, 5000)
  assert.equal(withStreamUsage.summary, '0.5% • 5K / 1M')

  // 2. Without streamingUsage yet, in-flight characters are added to saved tokens
  const withInFlightChars = computeContextWindowInfo({
    activeModelName: 'gemini-2.5-pro',
    activeThread: baseThread,
    streamingUsage: null,
    optimisticUserText: 'A'.repeat(360),
    streamingText: 'B'.repeat(360),
    streamingThinking: 'C'.repeat(360)
  })
  assert.equal(withInFlightChars.usedTokens, 2000 + 300)
})

test('acpTurnFormatter: mergeUsageMetrics merges incremental ACP usage updates', () => {
  const first = mergeUsageMetrics(null, { input_tokens: 1000, output_tokens: 200, contextWindow: 1000000 })
  assert.equal(first.promptTokens, 1000)
  assert.equal(first.completionTokens, 200)
  assert.equal(first.totalTokens, 1200)
  assert.equal(first.maxTokens, 1000000)

  const second = mergeUsageMetrics(first, { used: 1850, size: 1000000 })
  assert.equal(second.totalTokens, 1850)
  assert.equal(second.maxTokens, 1000000)
})

test('codingTutorHelpers: buildCodingTutorPromptSection enforces no-direct-answer tutor role and includes problem context', () => {
  const ctx = sanitizeCodingContext({
    title: 'Two Sum',
    field: 'Algoritma',
    difficulty: 3,
    codingMode: 'implementation',
    language: 'Python',
    descriptionMarkdown: 'Cari dua indeks yang jumlahnya sama dengan target.',
    visibleTestCases: [{ description: 'Dasar', input: '2 7 11 15\n9', expectedOutput: '0 1' }],
    currentCode: 'def solve():\n    pass'
  })
  const prompt = buildCodingTutorPromptSection(ctx)
  assert.match(prompt, /Pengajar \/ Mentor Latihan Coding/i)
  assert.match(prompt, /DILARANG KERAS MEMBERIKAN JAWABAN LANGSUNG/i)
  assert.match(prompt, /Two Sum/)
  assert.match(prompt, /def solve\(\):/)

  const md = formatCodingReviewMarkdown({
    runResult: { passed: 3, total: 4 },
    review: {
      verdict: 'needs_improvement',
      summary: 'Solusi hampir benar tetapi gagal pada kasus duplikat.',
      timeComplexity: 'O(n^2)',
      spaceComplexity: 'O(1)',
      strengths: ['Kode mudah dibaca'],
      improvements: ['Gunakan hash map untuk lookup O(1)'],
      guidance: 'Pikirkan struktur data apa yang menyimpan nilai yang sudah dilihat.'
    }
  })
  assert.match(md, /Perlu Perbaikan/)
  assert.match(md, /3 \/ 4 lulus/)
  assert.match(md, /Gunakan hash map/)
})

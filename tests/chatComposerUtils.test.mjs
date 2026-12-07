import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getMentionDedupeKey,
  buildMentionCandidates,
  extractInlineMentions,
  tokenizeMessageWithMentions
} from '../src/renderer/src/lib/chat/chatComposerUtils.js'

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

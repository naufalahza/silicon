import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'

import {
  buildCodingThreadId,
  resolveCodingSessionFilePath,
  isCodingThreadId
} from '../src/main/ai/codingSessionStorage.js'
import {
  readThread,
  writeThread,
  listWorkspaceThreads,
  deleteWorkspaceThread,
  getThreadsDir
} from '../src/main/ai/threadStorage.js'
import {
  sanitizeCodingContext,
  buildCodingTutorPromptSection,
  getNextCodingSubmissionNumber,
  buildCodingSubmissionMention,
  buildPracticeReferenceTutorRules,
  buildPracticeMentionSection
} from '../src/main/ai/codingTutorHelpers.js'

async function makeTempWorkspace() {
  const dir = await fs.mkdtemp(join(os.tmpdir(), 'silicon-coding-session-'))
  await fs.mkdir(join(dir, '.silicon', 'practice', 'coding', 'two-sum'), { recursive: true })
  const problemPath = join(dir, '.silicon', 'practice', 'coding', 'two-sum', 'problem.json')
  await fs.writeFile(problemPath, JSON.stringify({ schemaVersion: 1, meta: { title: 'Two Sum' } }), 'utf-8')
  return { dir, problemPath }
}

test('codingSessionStorage: stores coding AI session alongside problem.json and excludes from thread list', async () => {
  const { dir, problemPath } = await makeTempWorkspace()
  try {
    const threadId = buildCodingThreadId(dir, problemPath)
    assert.equal(isCodingThreadId(threadId), true)

    const resolvedSessionPath = await resolveCodingSessionFilePath(dir, threadId)
    assert.equal(
      resolvedSessionPath,
      join(dir, '.silicon', 'practice', 'coding', 'two-sum', 'ai_session.json')
    )

    const codingThread = {
      id: threadId,
      title: 'Review: Two Sum',
      createdAt: new Date().toISOString(),
      codingContext: {
        filePath: problemPath,
        title: 'Two Sum',
        language: 'Python'
      },
      uiMessages: [{ id: 'm1', role: 'assistant', text: 'Bagus!' }],
      llmHistory: [{ role: 'assistant', content: 'Bagus!' }]
    }

    const saved = await writeThread(dir, codingThread)
    assert.equal(saved.id, threadId)
    assert.equal(existsSync(resolvedSessionPath), true)
    assert.equal(existsSync(join(getThreadsDir(dir), `${threadId}.json`)), false)

    const loaded = await readThread(dir, threadId)
    assert.equal(loaded.id, threadId)
    assert.equal(loaded.uiMessages.length, 1)

    const generalThread = {
      id: 'thread_general_1',
      title: 'Diskusi Umum',
      createdAt: new Date().toISOString(),
      uiMessages: [{ id: 'm2', role: 'user', text: 'Halo' }],
      llmHistory: [{ role: 'user', content: 'Halo' }]
    }
    await writeThread(dir, generalThread)

    const legacyCodingThread = {
      id: 'thread_legacy_coding_1',
      title: 'Review Latihan Coding',
      createdAt: new Date().toISOString(),
      codingContext: { filePath: problemPath, title: 'Two Sum' },
      uiMessages: [{ id: 'm3', role: 'assistant', text: 'Legacy' }],
      llmHistory: [{ role: 'assistant', content: 'Legacy' }]
    }
    await fs.mkdir(getThreadsDir(dir), { recursive: true })
    await fs.writeFile(
      join(getThreadsDir(dir), 'thread_legacy_coding_1.json'),
      JSON.stringify(legacyCodingThread),
      'utf-8'
    )

    const list = await listWorkspaceThreads(dir)
    assert.equal(list.length, 1)
    assert.equal(list[0].id, 'thread_general_1')

    const delRes = await deleteWorkspaceThread(dir, threadId)
    assert.equal(delRes.ok, true)
    assert.equal(existsSync(resolvedSessionPath), false)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('codingSessionStorage: rejects traversal thread IDs outside practice dir', async () => {
  const { dir } = await makeTempWorkspace()
  try {
    const evilRel = '../../outside.json'
    const evilId = `coding__${Buffer.from(evilRel, 'utf-8').toString('base64url')}`
    const resolved = await resolveCodingSessionFilePath(dir, evilId)
    assert.equal(resolved, null)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})

test('codingTutorHelpers: includes all involved files in prompt when multi-file', () => {
  const ctx = sanitizeCodingContext({
    title: 'Multi-file Test',
    language: 'Python',
    files: [
      { name: 'main.py', content: 'def solve(): pass', readOnly: false, isEntry: true },
      { name: 'main_test.py', content: 'assert solve() == 1', readOnly: true, isEntry: false }
    ]
  })
  assert.equal(ctx.files.length, 2)
  const prompt = buildCodingTutorPromptSection(ctx)
  assert.match(prompt, /File Kode Terlibat/)
  assert.match(prompt, /\*\*main\.py\*\*/)
  assert.match(prompt, /\*\*main_test\.py\*\* \[Terkunci \/ Read-Only\]/)
})

test('codingTutorHelpers: computes sequential Pengajuan numbers for fresh, tagged, and legacy sessions', () => {
  assert.equal(getNextCodingSubmissionNumber(null), 1)
  assert.equal(getNextCodingSubmissionNumber({ uiMessages: [] }), 1)
  assert.equal(getNextCodingSubmissionNumber({ codingSubmissionCount: 2, uiMessages: [] }), 3)
  assert.equal(
    getNextCodingSubmissionNumber({
      uiMessages: [
        { role: 'user', text: 'Pengajuan #1', meta: { kind: 'coding_submission', submissionNumber: 1 } },
        { role: 'assistant', text: '### Perlu Perbaikan\n\nCoba lagi.' },
        { role: 'user', text: 'Kenapa error?' },
        { role: 'assistant', text: 'Periksa indeks loop.' }
      ]
    }),
    2
  )
  assert.equal(
    getNextCodingSubmissionNumber({
      uiMessages: [
        { role: 'assistant', text: '### Perlu Perbaikan\n\nPertama.' },
        { role: 'user', text: 'Maksudnya?' },
        { role: 'assistant', text: 'Penjelasan tambahan.' },
        { role: 'assistant', text: '### Solusi Diterima\n\nBagus!' }
      ]
    }),
    3
  )
})

test('codingTutorHelpers: builds coding submission mention and practice tutor rules', () => {
  const mention = buildCodingSubmissionMention('/ws', {
    filePath: '/ws/.silicon/practice/coding/two-sum/problem.json',
    title: 'Two Sum',
    field: 'Algoritma'
  })
  assert.deepEqual(mention, {
    type: 'practice',
    category: 'coding',
    label: 'Two Sum',
    path: '.silicon/practice/coding/two-sum/problem.json',
    fieldName: 'Algoritma'
  })

  assert.equal(
    buildCodingSubmissionMention('/ws', {
      filePath: '/outside/problem.json',
      title: 'Evil'
    }),
    null
  )

  const rules = buildPracticeReferenceTutorRules(['question', 'coding'])
  assert.match(rules, /latihan soal & latihan coding/i)
  assert.match(rules, /DILARANG KERAS MEMBERIKAN JAWABAN LANGSUNG/i)
})

test('codingTutorHelpers: builds safe practice mention sections without leaking answers or hidden tests', () => {
  const qSection = buildPracticeMentionSection({
    category: 'question',
    meta: { title: 'Analisis Big-O', field: 'Algoritma', difficulty: 3 },
    spec: {
      style: 'to_the_point',
      question: {
        prompt: 'Berapa kompleksitas waktu binary search?',
        answerType: 'multiple_choice',
        options: { A: 'O(1)', B: 'O(log n)', C: 'O(n)' },
        correctAnswer: 'B'
      }
    }
  })
  assert.match(qSection, /Latihan Soal Referensi: Analisis Big-O/)
  assert.match(qSection, /Berapa kompleksitas waktu binary search\?/)
  assert.match(qSection, /A\. O\(1\)/)
  assert.doesNotMatch(qSection, /correctAnswer/)

  const cSection = buildPracticeMentionSection({
    category: 'coding',
    meta: { title: 'Two Sum', field: 'Algoritma', language: 'Python', difficulty: 3 },
    descriptionMarkdown: 'Temukan dua indeks.',
    spec: {
      codingMode: 'implementation',
      testCases: [
        { input: '1 2', expectedOutput: '3', isHidden: false },
        { input: 'SECRET', expectedOutput: 'HIDDEN', isHidden: true }
      ]
    }
  })
  assert.match(cSection, /Latihan Coding Referensi: Two Sum/)
  assert.match(cSection, /Input `1 2`/)
  assert.doesNotMatch(cSection, /SECRET|HIDDEN/)
})

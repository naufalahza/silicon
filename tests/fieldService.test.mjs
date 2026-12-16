import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs/promises'
import { renameFieldResources } from '../src/main/fieldService.js'

async function createTempWorkspace() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-field-rename-'))
  await fs.mkdir(path.join(dir, '.silicon', 'ai', 'threads'), { recursive: true })
  await fs.mkdir(path.join(dir, '.silicon', 'practice', 'questions'), { recursive: true })
  await fs.mkdir(path.join(dir, '.silicon', 'practice', 'coding', 'two-sum'), { recursive: true })
  return dir
}

test('renameFieldResources: updates settings, roadmaps, AI threads, and practice metadata', async () => {
  const ws = await createTempWorkspace()
  try {
    await fs.writeFile(
      path.join(ws, '.silicon', 'settings.json'),
      JSON.stringify({ fields: ['Matematika Untuk Ilmu Komputer', 'Sistem Operasi'] }, null, 2)
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'roadmaps.json'),
      JSON.stringify(
        {
          'Matematika Untuk Ilmu Komputer': {
            schemaVersion: 4,
            fieldName: 'Matematika Untuk Ilmu Komputer',
            description: 'Dasar matematika diskrit',
            nodes: []
          },
          'Sistem Operasi': {
            schemaVersion: 4,
            fieldName: 'Sistem Operasi',
            nodes: []
          }
        },
        null,
        2
      )
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'ai', 'threads', 'index.json'),
      JSON.stringify(
        {
          topicToThread: { 'Matematika Untuk Ilmu Komputer': 'thread_1' },
          threads: [{ id: 'thread_1', topicName: 'Matematika Untuk Ilmu Komputer', mode: 'topic' }]
        },
        null,
        2
      )
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'ai', 'threads', 'thread_1.json'),
      JSON.stringify({ id: 'thread_1', topicName: 'Matematika Untuk Ilmu Komputer', messages: [] }, null, 2)
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'practice', 'questions', 'induksi.json'),
      JSON.stringify(
        {
          schemaVersion: 1,
          field: 'Matematika Untuk Ilmu Komputer',
          question: { field: 'Matematika Untuk Ilmu Komputer', prompt: 'Buktikan...' }
        },
        null,
        2
      )
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'practice', 'coding', 'two-sum', 'problem.json'),
      JSON.stringify({ schemaVersion: 1, field: 'Matematika Untuk Ilmu Komputer', title: 'Two Sum' }, null, 2)
    )

    const result = await renameFieldResources(
      ws,
      'Matematika Untuk Ilmu Komputer',
      'Matematika Diskrit'
    )
    assert.equal(result.oldFieldName, 'Matematika Untuk Ilmu Komputer')
    assert.equal(result.newFieldName, 'Matematika Diskrit')
    assert.equal(result.unchanged, false)

    const settings = JSON.parse(await fs.readFile(path.join(ws, '.silicon', 'settings.json'), 'utf-8'))
    assert.deepEqual(settings.fields, ['Matematika Diskrit', 'Sistem Operasi'])

    const roadmaps = JSON.parse(await fs.readFile(path.join(ws, '.silicon', 'roadmaps.json'), 'utf-8'))
    assert.equal(roadmaps['Matematika Untuk Ilmu Komputer'], undefined)
    assert.equal(roadmaps['Matematika Diskrit'].fieldName, 'Matematika Diskrit')
    assert.equal(roadmaps['Matematika Diskrit'].description, 'Dasar matematika diskrit')

    const threadsIndex = JSON.parse(
      await fs.readFile(path.join(ws, '.silicon', 'ai', 'threads', 'index.json'), 'utf-8')
    )
    assert.equal(threadsIndex.topicToThread['Matematika Untuk Ilmu Komputer'], undefined)
    assert.equal(threadsIndex.topicToThread['Matematika Diskrit'], 'thread_1')
    assert.equal(threadsIndex.threads[0].topicName, 'Matematika Diskrit')

    const threadDoc = JSON.parse(
      await fs.readFile(path.join(ws, '.silicon', 'ai', 'threads', 'thread_1.json'), 'utf-8')
    )
    assert.equal(threadDoc.topicName, 'Matematika Diskrit')

    const questionDoc = JSON.parse(
      await fs.readFile(path.join(ws, '.silicon', 'practice', 'questions', 'induksi.json'), 'utf-8')
    )
    assert.equal(questionDoc.field, 'Matematika Diskrit')
    assert.equal(questionDoc.question.field, 'Matematika Diskrit')

    const codingDoc = JSON.parse(
      await fs.readFile(path.join(ws, '.silicon', 'practice', 'coding', 'two-sum', 'problem.json'), 'utf-8')
    )
    assert.equal(codingDoc.field, 'Matematika Diskrit')
  } finally {
    await fs.rm(ws, { recursive: true, force: true })
  }
})

test('renameFieldResources: rejects duplicate names and supports case-only rename', async () => {
  const ws = await createTempWorkspace()
  try {
    await fs.writeFile(
      path.join(ws, '.silicon', 'settings.json'),
      JSON.stringify({ fields: ['algoritma', 'Basis Data'] }, null, 2)
    )
    await fs.writeFile(
      path.join(ws, '.silicon', 'roadmaps.json'),
      JSON.stringify(
        {
          algoritma: { schemaVersion: 4, fieldName: 'algoritma', nodes: [] },
          'Basis Data': { schemaVersion: 4, fieldName: 'Basis Data', nodes: [] }
        },
        null,
        2
      )
    )

    await assert.rejects(
      () => renameFieldResources(ws, 'algoritma', 'basis data'),
      /sudah ada/i
    )

    const caseRes = await renameFieldResources(ws, 'algoritma', 'Algoritma')
    assert.equal(caseRes.newFieldName, 'Algoritma')
    const settings = JSON.parse(await fs.readFile(path.join(ws, '.silicon', 'settings.json'), 'utf-8'))
    assert.deepEqual(settings.fields, ['Algoritma', 'Basis Data'])
  } finally {
    await fs.rm(ws, { recursive: true, force: true })
  }
})

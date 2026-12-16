import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createTurnRollbackJournal } from '../src/main/utils/turnRollbackJournal.js'

async function withTempWorkspace(fn) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-rollback-test-'))
  try {
    await fn(tmpDir)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
}

test('rollback restores modified files of any type to their original pre-turn content even after multiple writes', async () => {
  await withTempWorkspace(async (ws) => {
    const mdFile = path.join(ws, 'Catatan.md')
    const jsonFile = path.join(ws, '.silicon', 'roadmaps.json')
    const pyFile = path.join(ws, 'script.py')
    await fs.mkdir(path.dirname(jsonFile), { recursive: true })

    const origMd = '# Asli\nIsi awal catatan.\n'
    const origJson = '{"version":4,"fields":{"Algoritma":{"nodes":[]}}}'
    const origPy = 'def solve(x):\n    return x + 1\n'

    await fs.writeFile(mdFile, origMd, 'utf-8')
    await fs.writeFile(jsonFile, origJson, 'utf-8')
    await fs.writeFile(pyFile, origPy, 'utf-8')

    const journal = createTurnRollbackJournal(ws)

    // Penulisan pertama
    await journal.recordBeforeWrite(mdFile)
    await fs.writeFile(mdFile, '# Diubah 1', 'utf-8')
    // Penulisan kedua pada file yang sama dalam giliran yang sama
    await journal.recordBeforeWrite(mdFile)
    await fs.writeFile(mdFile, '# Diubah 2', 'utf-8')

    await journal.recordBeforeWrite(jsonFile)
    await fs.writeFile(jsonFile, '{"version":4,"fields":{"Baru":{"nodes":[{"id":"1"}]}}}', 'utf-8')

    await journal.recordBeforeWrite(pyFile)
    await fs.writeFile(pyFile, 'print("corrupted")', 'utf-8')

    assert.equal(journal.hasWrites(), true)

    const res = await journal.rollback()
    assert.equal(res.rolledBack, true)
    assert.equal(res.restoredCount, 3)
    assert.equal(res.deletedCount, 0)
    assert.deepEqual(res.errors, [])

    assert.equal(await fs.readFile(mdFile, 'utf-8'), origMd)
    assert.equal(await fs.readFile(jsonFile, 'utf-8'), origJson)
    assert.equal(await fs.readFile(pyFile, 'utf-8'), origPy)

    // Idempoten
    const secondRes = await journal.rollback()
    assert.equal(secondRes.rolledBack, false)
  })
})

test('rollback removes newly created files and empty new directories while preserving pre-existing sibling files', async () => {
  await withTempWorkspace(async (ws) => {
    const existingDir = path.join(ws, 'existing-folder')
    const existingSibling = path.join(existingDir, 'keep.txt')
    await fs.mkdir(existingDir, { recursive: true })
    await fs.writeFile(existingSibling, 'stay', 'utf-8')

    const newFileInExisting = path.join(existingDir, 'new-note.md')
    const newNestedFile = path.join(ws, 'brand-new', 'nested', 'data.csv')
    const newCodingDir = path.join(ws, '.silicon', 'practice', 'coding', 'two-sum')
    const newCodingProblem = path.join(newCodingDir, 'problem.json')
    const newCodingSolution = path.join(newCodingDir, 'solutions', 'solution.py')

    const journal = createTurnRollbackJournal(ws)

    await journal.recordBeforeWrite(newFileInExisting)
    await fs.writeFile(newFileInExisting, '# Baru', 'utf-8')

    await journal.recordBeforeWrite(newNestedFile)
    await fs.mkdir(path.dirname(newNestedFile), { recursive: true })
    await fs.writeFile(newNestedFile, 'a,b\n1,2\n', 'utf-8')

    await fs.mkdir(path.dirname(newCodingSolution), { recursive: true })
    await fs.writeFile(newCodingProblem, '{"title":"Two Sum"}', 'utf-8')
    await fs.writeFile(newCodingSolution, 'def two_sum(): pass\n', 'utf-8')
    journal.recordNewIsolatedDirectory(newCodingDir)
    journal.recordNewFile(newCodingProblem)

    const res = await journal.rollback()
    assert.equal(res.rolledBack, true)
    assert.deepEqual(res.errors, [])

    assert.equal(existsSync(newFileInExisting), false)
    assert.equal(existsSync(newNestedFile), false)
    assert.equal(existsSync(path.join(ws, 'brand-new')), false)
    assert.equal(existsSync(newCodingDir), false)
    assert.equal(existsSync(existingSibling), true)
    assert.equal(await fs.readFile(existingSibling, 'utf-8'), 'stay')
  })
})

test('rollback waits for in-flight tracked writes before restoring disk state', async () => {
  await withTempWorkspace(async (ws) => {
    const targetFile = path.join(ws, 'async.json')
    await fs.writeFile(targetFile, '{"state":"original"}', 'utf-8')

    const journal = createTurnRollbackJournal(ws)

    const writePromise = journal.trackWrite(async () => {
      await journal.recordBeforeWrite(targetFile)
      await new Promise((r) => setTimeout(r, 40))
      await fs.writeFile(targetFile, '{"state":"partial-write"}', 'utf-8')
    })

    // Simulasikan pengguna menekan Berhenti saat penulisan masih berjalan
    const rollbackRes = await journal.rollback()
    await writePromise

    assert.equal(rollbackRes.rolledBack, true)
    assert.equal(await fs.readFile(targetFile, 'utf-8'), '{"state":"original"}')
  })
})

test('journal ignores paths outside workspace', async () => {
  await withTempWorkspace(async (ws) => {
    const outsidePath = path.resolve(ws, '..', 'outside-should-not-track.txt')
    const journal = createTurnRollbackJournal(ws)
    const recorded = await journal.recordBeforeWrite(outsidePath)
    assert.equal(recorded, false)
    assert.equal(journal.hasWrites(), false)
  })
})

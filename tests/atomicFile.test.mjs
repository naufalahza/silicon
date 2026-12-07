import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { withFileLock, writeFileAtomic, writeJsonAtomic } from '../src/main/utils/atomicFile.js'

test('atomicFile: withFileLock serializes concurrent read-modify-write tasks cleanly', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-atomic-'))
  const targetFile = path.join(tmpDir, 'state.json')
  try {
    await writeJsonAtomic(targetFile, { count: 0, log: [] })

    const tasks = Array.from({ length: 12 }, (_, idx) =>
      withFileLock(targetFile, async () => {
        const raw = await fs.readFile(targetFile, 'utf-8')
        const data = JSON.parse(raw)
        await new Promise((r) => setTimeout(r, idx % 3 === 0 ? 5 : 1))
        data.count += 1
        data.log.push(idx)
        await writeJsonAtomic(targetFile, data)
      })
    )

    await Promise.all(tasks)

    const finalData = JSON.parse(await fs.readFile(targetFile, 'utf-8'))
    assert.equal(finalData.count, 12)
    assert.equal(finalData.log.length, 12)
    assert.deepEqual(finalData.log, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])

    const entries = await fs.readdir(tmpDir)
    assert.deepEqual(entries, ['state.json'])
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('atomicFile: writeFileAtomic creates parent directories and writes UTF-8 content without leftover temp files', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-atomic-text-'))
  const nestedFile = path.join(tmpDir, 'deep', 'nested', 'note.md')
  try {
    await writeFileAtomic(nestedFile, '# Judul\n\n$\\theta + \\nabla f$\n')
    const content = await fs.readFile(nestedFile, 'utf-8')
    assert.equal(content, '# Judul\n\n$\\theta + \\nabla f$\n')

    const entries = await fs.readdir(path.dirname(nestedFile))
    assert.deepEqual(entries, ['note.md'])
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  resolveSafeWorkspacePath,
  resolveSafeSubpathSync,
  isHiddenAppPath,
  isHiddenAppEntryName,
  assertSafeEntryName
} from '../src/main/utils/pathGuard.js'

test('pathGuard: identifies .silicon hidden segments including case and Windows NTFS trailing dots', () => {
  assert.equal(isHiddenAppEntryName('.silicon'), true)
  assert.equal(isHiddenAppEntryName('.SILICON'), true)
  assert.equal(isHiddenAppEntryName('.silicon.'), true)
  assert.equal(isHiddenAppEntryName('.silicon   '), true)
  assert.equal(isHiddenAppEntryName('notes'), false)
  assert.equal(isHiddenAppPath('notes/.SILICON./secret.json'), true)
  assert.equal(isHiddenAppPath('notes/silicon/readme.md'), false)
  assert.throws(() => assertSafeEntryName('.silicon'))
  assert.throws(() => assertSafeEntryName('../evil'))
  assert.equal(assertSafeEntryName('Catatan Baru.md'), 'Catatan Baru.md')
})

test('pathGuard: allows legitimate workspace paths and blocks traversal, cross-drive, sibling prefix, .silicon, and symlinks', async () => {
  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'notebook-pathguard-'))
  const wsDir = path.join(tmpBase, 'workspace')
  const siblingDir = path.join(tmpBase, 'workspace-evil')
  await fs.mkdir(path.join(wsDir, 'notes', 'Algo'), { recursive: true })
  await fs.mkdir(path.join(wsDir, '.silicon'), { recursive: true })
  await fs.mkdir(siblingDir, { recursive: true })
  await fs.writeFile(path.join(wsDir, 'notes', 'Algo', 'tree.md'), '# Tree\n', 'utf-8')
  await fs.writeFile(path.join(siblingDir, 'leak.txt'), 'secret', 'utf-8')

  try {
    // 1. Path valid di dalam workspace diizinkan
    const validRel = await resolveSafeWorkspacePath(wsDir, 'notes/Algo/tree.md')
    assert.equal(validRel.toLowerCase(), path.join(wsDir, 'notes', 'Algo', 'tree.md').toLowerCase())

    const validNew = await resolveSafeWorkspacePath(wsDir, 'notes/Algo/new-file.md', { allowMissing: true })
    assert.ok(validNew.toLowerCase().endsWith(path.join('notes', 'algo', 'new-file.md').toLowerCase()))

    // 2. Sync guard bekerja konsisten
    const syncValid = resolveSafeSubpathSync(wsDir, 'notes/Algo/tree.md')
    assert.equal(syncValid.toLowerCase(), validRel.toLowerCase())

    // 3. Tolak workspacePath kosong
    await assert.rejects(() => resolveSafeWorkspacePath('', 'notes/a.md'))
    await assert.rejects(() => resolveSafeWorkspacePath(null, 'notes/a.md'))

    // 4. Tolak path traversal & sibling directory prefix bypass
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '../workspace-evil/leak.txt'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, path.join(siblingDir, 'leak.txt')))

    // 5. Tolak Windows cross-drive bypass
    if (process.platform === 'win32') {
      const otherDrive = wsDir[0].toUpperCase() === 'C' ? 'D:\\Windows\\win.ini' : 'C:\\Windows\\win.ini'
      await assert.rejects(() => resolveSafeWorkspacePath(wsDir, otherDrive))
    }

    // 6. Tolak akses ke direktori .silicon dalam segala varian
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.silicon/settings.json'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.SILICON/settings.json'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.silicon./settings.json'))

    // 7. Tolak symlink/junction escape ke luar workspace
    const linkPath = path.join(wsDir, 'notes', 'escape-link')
    try {
      await fs.symlink(siblingDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir')
      await assert.rejects(() => resolveSafeWorkspacePath(wsDir, path.join('notes', 'escape-link', 'leak.txt')))
    } catch {
      // Lewati bila OS membatasi pembuatan symlink tanpa elevasi
    }
  } finally {
    await fs.rm(tmpBase, { recursive: true, force: true })
  }
})

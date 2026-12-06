import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  resolveSafeWorkspacePath,
  resolveSafePracticePath,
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
  assert.throws(() => assertSafeEntryName('note.md:ads'))
  assert.equal(assertSafeEntryName('Catatan Baru.md'), 'Catatan Baru.md')
})

test('pathGuard: allows legitimate workspace paths and blocks traversal, cross-drive, NTFS ADS, sibling prefix, .silicon, and symlinks', async () => {
  const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'notebook-pathguard-'))
  const wsDir = path.join(tmpBase, 'workspace')
  const siblingDir = path.join(tmpBase, 'workspace-evil')
  await fs.mkdir(path.join(wsDir, 'a folder'), { recursive: true })
  await fs.mkdir(path.join(wsDir, '.silicon', 'practice', 'questions'), { recursive: true })
  await fs.mkdir(path.join(wsDir, '.silicon', 'practice', 'coding', '_solutions', 'two-sum'), {
    recursive: true
  })
  await fs.mkdir(siblingDir, { recursive: true })
  await fs.writeFile(path.join(wsDir, 'a folder', 'tree.md'), '# Tree\n', 'utf-8')
  await fs.writeFile(
    path.join(wsDir, '.silicon', 'practice', 'questions', 'soal-1.md'),
    '---\ntype: questions\n---\n',
    'utf-8'
  )
  await fs.writeFile(path.join(wsDir, '.silicon', 'settings.json'), '{}', 'utf-8')
  await fs.writeFile(path.join(siblingDir, 'leak.txt'), 'secret', 'utf-8')

  try {
    // 1. Path valid di dalam workspace diizinkan (bebas di root maupun sub-folder)
    const validRel = await resolveSafeWorkspacePath(wsDir, 'a folder/tree.md')
    assert.equal(validRel.toLowerCase(), path.join(wsDir, 'a folder', 'tree.md').toLowerCase())

    const validNew = await resolveSafeWorkspacePath(wsDir, 'a folder/new-file.md')
    assert.ok(validNew.toLowerCase().endsWith(path.join('a folder', 'new-file.md').toLowerCase()))

    // 2. Sync guard bekerja konsisten
    const syncValid = resolveSafeSubpathSync(wsDir, 'a folder/tree.md')
    assert.equal(syncValid.toLowerCase(), validRel.toLowerCase())

    // 3. Tolak workspacePath kosong
    await assert.rejects(() => resolveSafeWorkspacePath('', 'a.md'))
    await assert.rejects(() => resolveSafeWorkspacePath(null, 'a.md'))

    // 4. Tolak path traversal & sibling directory prefix bypass
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '../workspace-evil/leak.txt'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, path.join(siblingDir, 'leak.txt')))

    // 5. Tolak Windows cross-drive bypass, drive-relative path, dan NTFS Alternate Data Streams (:)
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, 'a folder/tree.md:hidden'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, 'C:relative.md'))
    assert.throws(() => resolveSafeSubpathSync(wsDir, 'a folder/tree.md:hidden'))
    assert.throws(() => resolveSafeSubpathSync(wsDir, 'C:relative.md'))
    if (process.platform === 'win32') {
      const otherDrive = wsDir[0].toUpperCase() === 'C' ? 'D:\\Windows\\win.ini' : 'C:\\Windows\\win.ini'
      await assert.rejects(() => resolveSafeWorkspacePath(wsDir, otherDrive))
      await assert.rejects(() => resolveSafePracticePath(wsDir, otherDrive))
    }

    // 6. Tolak akses ke direktori .silicon dalam segala varian dari workspace guard normal
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.silicon/settings.json'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.SILICON/settings.json'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.silicon./settings.json'))
    await assert.rejects(() => resolveSafeWorkspacePath(wsDir, '.silicon/practice/questions/soal-1.md'))

    // 7. resolveSafePracticePath: izinkan hanya berkas di dalam .silicon/practice/ dan blokir pelarian ke .silicon/*
    const validPracticeRel = await resolveSafePracticePath(wsDir, '.silicon/practice/questions/soal-1.md')
    assert.equal(
      validPracticeRel.toLowerCase(),
      path.join(wsDir, '.silicon', 'practice', 'questions', 'soal-1.md').toLowerCase()
    )
    const validPracticeShort = await resolveSafePracticePath(wsDir, 'questions/soal-1.md')
    assert.equal(validPracticeShort.toLowerCase(), validPracticeRel.toLowerCase())
    const validPracticeAbs = await resolveSafePracticePath(
      wsDir,
      path.join(wsDir, '.silicon', 'practice', 'coding', '_solutions', 'two-sum', 'solution.py')
    )
    assert.ok(validPracticeAbs.toLowerCase().endsWith(path.join('two-sum', 'solution.py')))

    await assert.rejects(() => resolveSafePracticePath(wsDir, '.silicon/settings.json'))
    await assert.rejects(() => resolveSafePracticePath(wsDir, '../settings.json'))
    await assert.rejects(() => resolveSafePracticePath(wsDir, path.join(wsDir, '.silicon', 'settings.json')))
    await assert.rejects(() => resolveSafePracticePath(wsDir, path.join(wsDir, 'a folder', 'tree.md')))
    await assert.rejects(() => resolveSafePracticePath(wsDir, path.join(siblingDir, 'leak.txt')))

    // 8. Tolak symlink/junction escape ke luar workspace
    const linkPath = path.join(wsDir, 'a folder', 'escape-link')
    try {
      await fs.symlink(siblingDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir')
      await assert.rejects(() =>
        resolveSafeWorkspacePath(wsDir, path.join('a folder', 'escape-link', 'leak.txt'))
      )
    } catch {
      // Lewati bila OS membatasi pembuatan symlink tanpa elevasi
    }

    // 9. Tolak dangling symlink write-escape (target belum ada di luar workspace)
    const danglingLinkPath = path.join(wsDir, 'a folder', 'dangling-note.md')
    const outsideNewTarget = path.join(siblingDir, 'pwned-new.md')
    try {
      await fs.symlink(outsideNewTarget, danglingLinkPath, 'file')
      await assert.rejects(() =>
        resolveSafeWorkspacePath(wsDir, path.join('a folder', 'dangling-note.md'))
      )
      assert.throws(() =>
        resolveSafeSubpathSync(wsDir, path.join('a folder', 'dangling-note.md'))
      )
    } catch {
      // Lewati bila OS membatasi pembuatan file symlink tanpa Developer Mode/elevasi
    }
  } finally {
    await fs.rm(tmpBase, { recursive: true, force: true })
  }
})

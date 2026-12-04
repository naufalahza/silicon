import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createNoteFile, findExistingNoteByTitle } from '../src/main/noteService.js'
import {
  getPracticeQuestionsDir,
  getPracticeCodingDir,
  collectPracticeMdFiles,
  migrateLegacyPracticeDirectory
} from '../src/main/utils/practiceStorage.js'
import { parseCodingPracticeDocument } from '../src/main/practiceParser.js'

test('free-form workspace: createNoteFile writes to root or target folder without forcing notes/', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-ws-notes-'))
  try {
    await fs.mkdir(path.join(wsDir, '.silicon'), { recursive: true })
    await fs.mkdir(path.join(wsDir, 'a folder'), { recursive: true })

    // 1. Default creates note directly in workspace root
    const rootNote = await createNoteFile({
      workspacePath: wsDir,
      title: 'Note A',
      field: 'Algoritma',
      tags: ['Struktur Data'],
      body: 'Halo dunia'
    })
    assert.equal(rootNote.relativePath, 'Note A.md')
    assert.equal(existsSync(path.join(wsDir, 'Note A.md')), true)
    assert.equal(existsSync(path.join(wsDir, 'notes')), false)
    assert.match(rootNote.content, /tags:\n  - Algoritma\n  - Struktur Data/)

    // 2. Explicit targetDirPath creates note inside arbitrary user folder
    const folderNote = await createNoteFile({
      workspacePath: wsDir,
      title: 'Note C',
      targetDirPath: path.join(wsDir, 'a folder'),
      field: 'Algoritma',
      body: 'Catatan di dalam folder bebas'
    })
    assert.equal(folderNote.relativePath, 'a folder/Note C.md')
    assert.equal(existsSync(path.join(wsDir, 'a folder', 'Note C.md')), true)

    // 3. findExistingNoteByTitle finds notes anywhere in workspace and ignores .silicon/
    await fs.mkdir(path.join(wsDir, '.silicon', 'practice', 'questions'), { recursive: true })
    await fs.writeFile(
      path.join(wsDir, '.silicon', 'practice', 'questions', 'Hidden.md'),
      '---\ntitle: Hidden\n---\n',
      'utf-8'
    )

    const foundRoot = await findExistingNoteByTitle(wsDir, 'Note A')
    assert.equal(foundRoot?.toLowerCase(), path.join(wsDir, 'Note A.md').toLowerCase())

    const foundNested = await findExistingNoteByTitle(wsDir, 'Note C')
    assert.equal(foundNested?.toLowerCase(), path.join(wsDir, 'a folder', 'Note C.md').toLowerCase())

    const foundHidden = await findExistingNoteByTitle(wsDir, 'Hidden')
    assert.equal(foundHidden, null)
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

test('practice storage: migrates legacy practice/ into .silicon/practice/ and preserves unrelated user files', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-ws-practice-'))
  try {
    const legacyQDir = path.join(wsDir, 'practice', 'questions')
    const legacyCDir = path.join(wsDir, 'practice', 'coding')
    const legacySolDir = path.join(legacyCDir, '_solutions', 'two-sum')
    await fs.mkdir(legacyQDir, { recursive: true })
    await fs.mkdir(legacySolDir, { recursive: true })

    // Legacy Silicon question file
    await fs.writeFile(
      path.join(legacyQDir, 'Binary Search.md'),
      `---\ntitle: Binary Search\ntype: questions\nfield: Algoritma\ndifficulty: 2\nstatus: unanswered\n---\n\n~~~question\nstyle: to_the_point\ndifficulty: 2\nfield: Algoritma\nprompt: |\n  Kompleksitas waktu binary search?\nanswer:\n  type: short_text\n  status: unanswered\n  value: ""\n~~~\n`,
      'utf-8'
    )

    // Legacy Silicon coding file + solution
    await fs.writeFile(
      path.join(legacySolDir, 'solution.py'),
      'def solve():\n    return 42\n',
      'utf-8'
    )
    await fs.writeFile(
      path.join(legacyCDir, 'Two Sum.md'),
      `---\ntitle: Two Sum\ntype: coding\nfield: Algoritma\nlanguage: Python\ndifficulty: 2\nstatus: unanswered\nsolution_file: practice/coding/_solutions/two-sum/solution.py\n---\n\nCari dua angka.\n\n~~~coding-spec\n{"language":"Python","codingMode":"implementation","starterCode":"def solve():\\n    pass","testCases":[{"id":"tc_1","description":"Basic","input":"","expectedOutput":"42","isHidden":false}]}\n~~~\n`,
      'utf-8'
    )

    // Unrelated user markdown file inside practice/questions (NOT a Silicon practice file)
    await fs.writeFile(
      path.join(legacyQDir, 'Catatan Pribadi.md'),
      '---\ntitle: Catatan Pribadi\ntags:\n  - Umum\n---\n\nIni catatan biasa.\n',
      'utf-8'
    )

    const migration = await migrateLegacyPracticeDirectory(wsDir)
    assert.equal(migration.migratedCount, 2)

    // Migrated files live under .silicon/practice/
    const newQPath = path.join(getPracticeQuestionsDir(wsDir), 'Binary Search.md')
    const newCPath = path.join(getPracticeCodingDir(wsDir), 'Two Sum.md')
    const newSolPath = path.join(
      getPracticeCodingDir(wsDir),
      '_solutions',
      'two-sum',
      'solution.py'
    )
    assert.equal(existsSync(newQPath), true)
    assert.equal(existsSync(newCPath), true)
    assert.equal(existsSync(newSolPath), true)

    // Unrelated user file was NOT touched!
    assert.equal(existsSync(path.join(legacyQDir, 'Catatan Pribadi.md')), true)

    // Collect & parse migrated coding doc verifies rewritten solution_file path
    const qFiles = await collectPracticeMdFiles(getPracticeQuestionsDir(wsDir))
    const cFiles = await collectPracticeMdFiles(getPracticeCodingDir(wsDir))
    assert.equal(qFiles.length, 1)
    assert.equal(cFiles.length, 1)

    const codingRaw = await fs.readFile(newCPath, 'utf-8')
    const parsedCoding = parseCodingPracticeDocument(codingRaw, 'Two Sum')
    assert.equal(
      parsedCoding.meta.solution_file,
      '.silicon/practice/coding/_solutions/two-sum/solution.py'
    )
    const solContent = await fs.readFile(newSolPath, 'utf-8')
    assert.match(solContent, /return 42/)
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

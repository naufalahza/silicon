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
  collectPracticeQuestionFiles,
  collectPracticeCodingFiles,
  resolveUniqueQuestionJsonPath,
  resolveUniqueCodingDir,
  writeJsonAtomic,
  derivePracticeFallbackTitle,
  sanitizeQuestionFileSlug,
  sanitizeCodingFolderSlug,
  migrateLegacyPracticeDirectory
} from '../src/main/utils/practiceStorage.js'
import {
  parseQuestionPracticeJson,
  parseCodingPracticeJson
} from '../src/main/utils/practiceJson.js'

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

test('practice storage: migrates legacy and intermediate .md files to JSON + <slug>/solutions and remaps references', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-ws-practice-json-'))
  try {
    // 1. Legacy <workspace>/practice/ files
    const legacyQDir = path.join(wsDir, 'practice', 'questions')
    const legacyCDir = path.join(wsDir, 'practice', 'coding')
    const legacySolDir = path.join(legacyCDir, '_solutions', 'two-sum')
    await fs.mkdir(legacyQDir, { recursive: true })
    await fs.mkdir(legacySolDir, { recursive: true })

    const legacyQPath = path.join(legacyQDir, 'Binary Search.md')
    await fs.writeFile(
      legacyQPath,
      `---\ntitle: Binary Search\ntype: questions\nfield: Algoritma\ndifficulty: 2\nstatus: solved\nscore: 100\n---\n\n~~~question\nstyle: to_the_point\ndifficulty: 2\nfield: Algoritma\nprompt: |\n  Kompleksitas waktu binary search adalah $\\\\Theta(\\\\log n)$?\nanswer:\n  type: short_text\n  status: correct\n  value: "O(log n)"\n  explanation: |\n    Pembagian dua per iterasi.\n~~~\n`,
      'utf-8'
    )

    await fs.writeFile(
      path.join(legacySolDir, 'solution.py'),
      'def solve():\n    return 42\n',
      'utf-8'
    )
    const legacyCPath = path.join(legacyCDir, 'Two Sum.md')
    await fs.writeFile(
      legacyCPath,
      `---\ntitle: Two Sum\ntype: coding\nfield: Algoritma\nlanguage: Python\ndifficulty: 2\nstatus: unanswered\nsolution_file: practice/coding/_solutions/two-sum/solution.py\n---\n\nCari dua angka.\n\n~~~coding-spec\n{"language":"Python","codingMode":"implementation","starterCode":"def solve():\\n    pass","testCases":[{"id":"tc_1","description":"Basic","input":"","expectedOutput":"42","isHidden":false}]}\n~~~\n`,
      'utf-8'
    )

    // Unrelated user markdown file inside practice/questions (NOT a Silicon practice file)
    await fs.writeFile(
      path.join(legacyQDir, 'Catatan Pribadi.md'),
      '---\ntitle: Catatan Pribadi\ntags:\n  - Umum\n---\n\nIni catatan biasa.\n',
      'utf-8'
    )

    // 2. Intermediate .silicon/practice/*.md files
    const siliconQDir = getPracticeQuestionsDir(wsDir)
    const siliconCDir = getPracticeCodingDir(wsDir)
    const siliconSolDir = path.join(siliconCDir, '_solutions', 'merge-sort')
    await fs.mkdir(siliconQDir, { recursive: true })
    await fs.mkdir(siliconSolDir, { recursive: true })

    const interQPath = path.join(siliconQDir, 'Graph BFS.md')
    await fs.writeFile(
      interQPath,
      `---\ntitle: Graph BFS\ntype: questions\nfield: Algoritma\ndifficulty: 3\nstatus: unanswered\n---\n\n~~~question\nstyle: to_the_point\ndifficulty: 3\nfield: Algoritma\nprompt: |\n  Struktur data utama BFS?\nanswer:\n  type: short_text\n  status: unanswered\n  value: ""\n~~~\n`,
      'utf-8'
    )

    await fs.writeFile(
      path.join(siliconSolDir, 'solution.js'),
      'console.log("merge");\n',
      'utf-8'
    )
    const interCPath = path.join(siliconCDir, 'Merge Sort.md')
    await fs.writeFile(
      interCPath,
      `---\ntitle: Merge Sort\ntype: coding\nfield: Algoritma\nlanguage: JavaScript\ndifficulty: 3\nstatus: attempted\nsolution_file: .silicon/practice/coding/_solutions/merge-sort/solution.js\n---\n\nImplementasikan merge sort.\n\n~~~coding-spec\n{"language":"JavaScript","codingMode":"implementation","starterCode":"function sort() {}","testCases":[{"id":"tc_1","description":"Basic","input":"","expectedOutput":"merge","isHidden":false}]}\n~~~\n`,
      'utf-8'
    )

    // 3. Session & roadmap references pointing to old .md paths
    await writeJsonAtomic(path.join(wsDir, '.silicon', 'session.json'), {
      version: 1,
      activeMainPane: 'practice-item',
      tabs: [
        {
          id: `practice-item:${interQPath}`,
          kind: 'practice-item',
          path: interQPath,
          fileName: 'Graph BFS.md'
        }
      ],
      practice: {
        activeFilePath: interCPath
      }
    })
    await writeJsonAtomic(path.join(wsDir, '.silicon', 'roadmaps.json'), {
      Algoritma: {
        field: 'Algoritma',
        nodes: [
          {
            id: 'node-1',
            title: 'Pencarian & Graf',
            linkedPracticeKeys: ['practice/questions/Binary Search.md', '.silicon/practice/questions/Graph BFS.md'],
            unlinkedPracticeKeys: [],
            questions: [
              {
                id: 'practice/questions/Binary Search.md',
                filePath: legacyQPath,
                relativePath: 'practice/questions/Binary Search.md'
              }
            ],
            coding: []
          }
        ]
      }
    })

    const migration = await migrateLegacyPracticeDirectory(wsDir)
    assert.equal(migration.migratedCount, 4)

    // Migrated files live as JSON in .silicon/practice/
    const newQ1 = path.join(siliconQDir, 'Binary Search.json')
    const newQ2 = path.join(siliconQDir, 'Graph BFS.json')
    const newC1 = path.join(siliconCDir, 'two-sum', 'problem.json')
    const newSol1 = path.join(siliconCDir, 'two-sum', 'solutions', 'solution.py')
    const newC2 = path.join(siliconCDir, 'merge-sort', 'problem.json')
    const newSol2 = path.join(siliconCDir, 'merge-sort', 'solutions', 'solution.js')

    assert.equal(existsSync(newQ1), true)
    assert.equal(existsSync(newQ2), true)
    assert.equal(existsSync(newC1), true)
    assert.equal(existsSync(newSol1), true)
    assert.equal(existsSync(newC2), true)
    assert.equal(existsSync(newSol2), true)

    // Old .md files were removed; unrelated user file was NOT touched
    assert.equal(existsSync(legacyQPath), false)
    assert.equal(existsSync(legacyCPath), false)
    assert.equal(existsSync(interQPath), false)
    assert.equal(existsSync(interCPath), false)
    assert.equal(existsSync(path.join(legacyQDir, 'Catatan Pribadi.md')), true)

    // Collectors find JSON files and ignore solutions/ directory
    const qFiles = await collectPracticeQuestionFiles(siliconQDir)
    const cFiles = await collectPracticeCodingFiles(siliconCDir)
    assert.equal(qFiles.length, 2)
    assert.equal(cFiles.length, 2)

    const parsedQ1 = parseQuestionPracticeJson(await fs.readFile(newQ1, 'utf-8'), derivePracticeFallbackTitle(newQ1))
    assert.equal(parsedQ1.meta.title, 'Binary Search')
    assert.equal(parsedQ1.meta.status, 'solved')
    assert.equal(parsedQ1.question.answer.value, 'O(log n)')

    const parsedC1 = parseCodingPracticeJson(await fs.readFile(newC1, 'utf-8'), derivePracticeFallbackTitle(newC1))
    assert.equal(parsedC1.meta.solution_file, '.silicon/practice/coding/two-sum/solutions/solution.py')
    assert.match(await fs.readFile(newSol1, 'utf-8'), /return 42/)

    // Session & roadmaps references were remapped to JSON paths
    const remappedSession = JSON.parse(await fs.readFile(path.join(wsDir, '.silicon', 'session.json'), 'utf-8'))
    assert.equal(remappedSession.tabs[0].path, newQ2)
    assert.equal(remappedSession.tabs[0].id, `practice-item:${newQ2}`)
    assert.equal(remappedSession.practice.activeFilePath, newC2)

    const remappedRoadmaps = JSON.parse(await fs.readFile(path.join(wsDir, '.silicon', 'roadmaps.json'), 'utf-8'))
    assert.deepEqual(remappedRoadmaps.Algoritma.nodes[0].linkedPracticeKeys, [
      '.silicon/practice/questions/Binary Search.json',
      '.silicon/practice/questions/Graph BFS.json'
    ])
    assert.equal(
      remappedRoadmaps.Algoritma.nodes[0].questions[0].relativePath,
      '.silicon/practice/questions/Binary Search.json'
    )
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

test('practice storage: safe slug allocation, Windows reserved names, and unique JSON paths', async () => {
  const wsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-ws-slugs-'))
  try {
    assert.equal(sanitizeQuestionFileSlug('con'), 'con-soal')
    assert.equal(sanitizeQuestionFileSlug('Soal... '), 'Soal')
    assert.equal(sanitizeCodingFolderSlug('nul'), 'nul-item')
    assert.equal(sanitizeCodingFolderSlug('solutions'), 'solutions-item')

    const qDir = getPracticeQuestionsDir(wsDir)
    const q1 = await resolveUniqueQuestionJsonPath(qDir, 'Latihan Graf')
    await writeJsonAtomic(q1, { schemaVersion: 1 })
    const q2 = await resolveUniqueQuestionJsonPath(qDir, 'Latihan Graf')
    assert.notEqual(q1, q2)
    assert.match(q2, /Latihan Graf 2\.json$/)

    const cDir = getPracticeCodingDir(wsDir)
    const c1 = await resolveUniqueCodingDir(cDir, 'Two Sum')
    await writeJsonAtomic(c1.problemJsonPath, { schemaVersion: 1 })
    const c2 = await resolveUniqueCodingDir(cDir, 'Two Sum')
    assert.equal(c1.slug, 'two-sum')
    assert.equal(c2.slug, 'two-sum-2')
    assert.equal(derivePracticeFallbackTitle(c2.problemJsonPath), 'two-sum-2')
  } finally {
    await fs.rm(wsDir, { recursive: true, force: true })
  }
})

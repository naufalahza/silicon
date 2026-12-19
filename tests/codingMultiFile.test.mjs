import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeCodingFiles,
  parseCodingPracticeJson,
  sanitizeCodingRelativeFileName,
  serializeCodingPracticeJson
} from '../src/main/utils/practiceJson.js'
import {
  buildLanguageExecutionPlan,
  normalizeFilesOverrideMap,
  resolveCompileFilesForLanguage
} from '../src/main/utils/codingRunnerConfig.js'

describe('codingMultiFile', () => {
  it('sanitizes relative coding filenames and rejects traversal or invalid paths', () => {
    assert.equal(sanitizeCodingRelativeFileName('main.py'), 'main.py')
    assert.equal(sanitizeCodingRelativeFileName('src\\helper.cpp'), 'src/helper.cpp')
    assert.equal(sanitizeCodingRelativeFileName('./utils/math.py'), 'utils/math.py')
    assert.equal(sanitizeCodingRelativeFileName('../secret.py'), '')
    assert.equal(sanitizeCodingRelativeFileName('/etc/passwd'), '')
    assert.equal(sanitizeCodingRelativeFileName('C:\\Windows\\win.ini'), '')
    assert.equal(sanitizeCodingRelativeFileName('.silicon/settings.json'), '')
  })

  it('normalizes coding files, deduplicates names, and ensures an entry file', () => {
    const normalized = normalizeCodingFiles([
      { name: 'main_test.py', content: 'assert True', readOnly: true },
      { name: 'main.py', content: 'def solve(): pass', readOnly: false },
      { name: 'MAIN.PY', content: 'duplicate', readOnly: false },
      { name: '../bad.py', content: 'evil' }
    ])

    assert.equal(normalized.length, 2)
    assert.equal(normalized[0].name, 'main_test.py')
    assert.equal(normalized[0].readOnly, true)
    assert.equal(normalized[0].isEntry, false)
    assert.equal(normalized[1].name, 'main.py')
    assert.equal(normalized[1].readOnly, false)
    assert.equal(normalized[1].isEntry, true)
  })

  it('round-trips multi-file coding spec through serializeCodingPracticeJson and parseCodingPracticeJson', () => {
    const json = serializeCodingPracticeJson({
      meta: { title: 'Multi File Test', type: 'coding', language: 'Python' },
      descriptionMarkdown: 'Test multi-file',
      spec: {
        language: 'Python',
        starterCode: 'def solve():\n    pass\n',
        files: [
          { name: 'main.py', content: 'def solve():\n    pass\n', readOnly: false, isEntry: true },
          { name: 'main_test.py', content: 'import main\n', readOnly: true, isEntry: false }
        ],
        testCases: [{ description: 'Case 1', input: '1', expectedOutput: '1', isHidden: false }]
      }
    })
    const parsed = parseCodingPracticeJson(json)
    assert.equal(parsed.spec.files.length, 2)
    assert.equal(parsed.spec.files[0].name, 'main.py')
    assert.equal(parsed.spec.files[1].readOnly, true)
  })

  it('filters compile source files by language and builds multi-file compilation plans', () => {
    const cppSources = resolveCompileFilesForLanguage('C++', [
      { name: 'main.cpp', abs: '/ws/main.cpp' },
      { name: 'helper.hpp', abs: '/ws/helper.hpp' },
      { name: 'helper.cpp', abs: '/ws/helper.cpp' }
    ])
    assert.deepEqual(cppSources, ['/ws/main.cpp', '/ws/helper.cpp'])

    const cppPlan = buildLanguageExecutionPlan({
      toolId: 'cpp',
      command: 'g++',
      solutionAbs: '/ws/main.cpp',
      compileFiles: cppSources,
      solutionDir: '/ws',
      outBin: '/ws/solution_run',
      platform: 'linux'
    })
    assert.deepEqual(cppPlan.compileArgs, [
      '-std=c++17',
      '-O2',
      '/ws/main.cpp',
      '/ws/helper.cpp',
      '-o',
      '/ws/solution_run'
    ])

    const javaPlan = buildLanguageExecutionPlan({
      toolId: 'java',
      command: 'javac',
      javaRunCommand: 'java',
      solutionAbs: '/ws/App.java',
      compileFiles: ['/ws/App.java', '/ws/Helper.java'],
      solutionDir: '/ws',
      outBin: '/ws/solution_run',
      platform: 'linux'
    })
    assert.deepEqual(javaPlan.compileArgs, ['/ws/App.java', '/ws/Helper.java'])
    assert.deepEqual(javaPlan.runArgs, ['-cp', '/ws', 'App'])

    assert.deepEqual(
      normalizeFilesOverrideMap([{ name: 'a.py', content: 'x=1' }]),
      { 'a.py': 'x=1' }
    )
  })
})

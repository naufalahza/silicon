import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  BUILT_IN_CLI_TOOLS,
  buildCustomCommandCandidate,
  getBuiltInCliTool,
  normalizeToolIdForLanguage,
  parseVersionSummary,
  resolveEffectiveCandidates,
  sanitizeCliCommand,
  sanitizeCliToolsSettings,
  sanitizeProbeArgs
} from '../src/main/utils/cliToolsRegistry.js'
import {
  detectAllCliTools,
  invalidateCliToolCache,
  probeCliCommand,
  resolveLanguageToolchain
} from '../src/main/cliToolService.js'

describe('cliToolsRegistry', () => {
  it('maps programming language labels and aliases to canonical tool IDs', () => {
    assert.equal(normalizeToolIdForLanguage('Python'), 'python')
    assert.equal(normalizeToolIdForLanguage('py'), 'python')
    assert.equal(normalizeToolIdForLanguage('C++'), 'cpp')
    assert.equal(normalizeToolIdForLanguage('cpp'), 'cpp')
    assert.equal(normalizeToolIdForLanguage('C'), 'c')
    assert.equal(normalizeToolIdForLanguage('JavaScript'), 'javascript')
    assert.equal(normalizeToolIdForLanguage('TypeScript'), 'typescript')
    assert.equal(normalizeToolIdForLanguage('Go'), 'go')
    assert.equal(normalizeToolIdForLanguage('Java'), 'java')
    assert.equal(normalizeToolIdForLanguage('Rust'), 'rust')
    assert.equal(normalizeToolIdForLanguage('UnknownLang'), null)
  })

  it('rejects shell metacharacters and control characters in CLI commands', () => {
    assert.equal(sanitizeCliCommand('python3'), 'python3')
    assert.equal(sanitizeCliCommand('C:\\Python312\\python.exe'), 'C:\\Python312\\python.exe')
    assert.equal(sanitizeCliCommand('/usr/local/bin/clang++'), '/usr/local/bin/clang++')
    assert.equal(sanitizeCliCommand('python && calc.exe'), '')
    assert.equal(sanitizeCliCommand('gcc; rm -rf /'), '')
    assert.equal(sanitizeCliCommand('node | cat'), '')
    assert.equal(sanitizeCliCommand('python\nwhoami'), '')
    assert.equal(sanitizeCliCommand('`whoami`'), '')
    assert.equal(sanitizeCliCommand('$(whoami)'), '')
    assert.equal(sanitizeCliCommand('powershell'), '')
    assert.equal(sanitizeCliCommand('C:\\Windows\\System32\\cmd.exe'), '')
    assert.equal(sanitizeCliCommand('pwsh.exe'), '')
    assert.equal(sanitizeCliCommand('/bin/bash'), '')
  })

  it('sanitizes probe arguments safely', () => {
    assert.deepEqual(sanitizeProbeArgs('--version'), ['--version'])
    assert.deepEqual(sanitizeProbeArgs(['-3', '--version']), ['-3', '--version'])
    assert.deepEqual(sanitizeProbeArgs(['--version', '; evil']), ['--version'])
    assert.deepEqual(sanitizeProbeArgs(['-NoProfile', '-EncodedCommand', 'abc']), ['--version'])
    assert.deepEqual(sanitizeProbeArgs(['-e', 'process.exit(1)']), ['--version'])
    assert.deepEqual(sanitizeProbeArgs(''), ['--version'])
  })

  it('sanitizes cliTools settings, dropping invalid overrides and duplicate custom IDs', () => {
    const sanitized = sanitizeCliToolsSettings({
      overrides: {
        python: { enabled: true, command: 'py' },
        c: { enabled: false, command: 'clang' },
        cpp: { enabled: true, command: 'g++ && bad' },
        nonexistent: { enabled: false, command: 'foo' }
      },
      customTools: [
        { id: 'cmake', name: 'CMake', command: 'cmake', probeArgs: '--version', enabled: true },
        { id: 'cmake', name: 'CMake 2', command: 'cmake', probeArgs: ['--version'] },
        { id: 'python', name: 'Shadow Python', command: 'python' },
        { id: 'bad', name: 'Bad', command: 'cmd & whoami' }
      ]
    })

    assert.deepEqual(sanitized.overrides, {
      python: { enabled: true, command: 'py' },
      c: { enabled: false, command: 'clang' }
    })
    assert.equal(sanitized.customTools.length, 3)
    assert.equal(sanitized.customTools[0].id, 'cmake')
    assert.notEqual(sanitized.customTools[1].id, 'cmake')
    assert.notEqual(sanitized.customTools[2].id, 'python')
  })

  it('resolves platform-aware default candidates and custom command candidates', () => {
    const pyDef = getBuiltInCliTool('python')
    const winDefault = resolveEffectiveCandidates(pyDef, null, 'win32')
    assert.deepEqual(
      winDefault.map((c) => c.command),
      ['python', 'py', 'python3']
    )

    const linuxDefault = resolveEffectiveCandidates(pyDef, null, 'linux')
    assert.deepEqual(
      linuxDefault.map((c) => c.command),
      ['python3', 'python']
    )

    const pyCustom = resolveEffectiveCandidates(pyDef, { enabled: true, command: 'py' }, 'win32')
    assert.equal(pyCustom.length, 1)
    assert.equal(pyCustom[0].command, 'py')
    assert.deepEqual(pyCustom[0].args, ['-3'])

    const tsNode = buildCustomCommandCandidate('typescript', 'C:\\Program Files\\nodejs\\node.exe')
    assert.deepEqual(tsNode.args, ['--experimental-strip-types'])

    const tsDeno = buildCustomCommandCandidate('typescript', 'deno')
    assert.deepEqual(tsDeno.args, ['run'])
  })

  it('extracts clean first-line version summaries', () => {
    assert.equal(parseVersionSummary('Python 3.12.4\r\nExtra line', ''), 'Python 3.12.4')
    assert.equal(parseVersionSummary('', 'javac 21.0.2\n'), 'javac 21.0.2')
    assert.equal(parseVersionSummary('', ''), '')
  })
})

describe('cliToolService', () => {
  it('probes the currently running Node.js executable successfully', async () => {
    const res = await probeCliCommand({
      command: process.execPath,
      probeArgs: ['--version']
    })
    assert.equal(res.ok, true)
    assert.equal(res.available, true)
    assert.ok(res.version.startsWith('v'))
  })

  it('reports unavailable for non-existent commands', async () => {
    const res = await probeCliCommand({
      command: 'nonexistent-silicon-cli-tool-xyz-99999'
    })
    assert.equal(res.ok, false)
    assert.equal(res.available, false)
  })

  it('resolves JavaScript toolchain using custom override and respects disabled state', async () => {
    const enabledRes = await resolveLanguageToolchain('JavaScript', {
      overrides: {
        javascript: { enabled: true, command: process.execPath }
      }
    })
    assert.equal(enabledRes.ok, true)
    assert.equal(enabledRes.toolId, 'javascript')
    assert.ok(enabledRes.version.startsWith('v'))

    const disabledRes = await resolveLanguageToolchain('JavaScript', {
      overrides: {
        javascript: { enabled: false, command: process.execPath }
      }
    })
    assert.equal(disabledRes.ok, false)
    assert.equal(disabledRes.disabled, true)
  })

  it('detects all built-in tools and custom tools cleanly', async () => {
    invalidateCliToolCache()
    const detection = await detectAllCliTools({
      forceRefresh: true,
      cliToolsSettings: {
        overrides: {
          javascript: { enabled: true, command: process.execPath }
        },
        customTools: [
          {
            id: 'custom-node-check',
            name: 'Node Check',
            command: process.execPath,
            probeArgs: ['--version'],
            enabled: true
          }
        ]
      }
    })

    assert.equal(detection.tools.length, BUILT_IN_CLI_TOOLS.length + 1)
    const jsTool = detection.tools.find((t) => t.id === 'javascript')
    assert.equal(jsTool.status, 'available')
    assert.equal(jsTool.isUsingCustom, true)

    const customTool = detection.tools.find((t) => t.id === 'custom-node-check')
    assert.equal(customTool.status, 'available')
    assert.equal(customTool.isCustomTool, true)
  })
})

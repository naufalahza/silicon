import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildLanguageExecutionPlan,
  diagnoseExecutionEnvironmentError,
  getDefaultLanguageExecution,
  sanitizeCliArgTokens,
  sanitizeLanguageExecution
} from '../src/main/utils/codingRunnerConfig.js'
import { sanitizeCliToolsSettings } from '../src/main/utils/cliToolsRegistry.js'

describe('codingRunnerConfig', () => {
  it('enables -static by default on Windows for C++ and C, and disables by default on Linux', () => {
    const winCpp = getDefaultLanguageExecution('cpp', 'win32')
    assert.equal(winCpp.standard, 'c++17')
    assert.equal(winCpp.optimization, '-O2')
    assert.equal(winCpp.staticLink, true)

    const linuxCpp = getDefaultLanguageExecution('cpp', 'linux')
    assert.equal(linuxCpp.staticLink, false)

    const planWin = buildLanguageExecutionPlan({
      toolId: 'cpp',
      command: 'g++',
      solutionAbs: 'D:\\ws\\solution.cpp',
      solutionDir: 'D:\\ws',
      outBin: 'D:\\ws\\solution_run.exe',
      platform: 'win32'
    })
    assert.deepEqual(planWin.compileArgs, [
      '-std=c++17',
      '-O2',
      '-static',
      'D:\\ws\\solution.cpp',
      '-o',
      'D:\\ws\\solution_run.exe'
    ])
  })

  it('respects custom language standards, optimization, staticLink toggle, and extra flags', () => {
    const planCpp20 = buildLanguageExecutionPlan({
      toolId: 'cpp',
      command: 'g++',
      solutionAbs: 'solution.cpp',
      solutionDir: '.',
      outBin: 'solution_run.exe',
      execution: {
        standard: 'c++20',
        optimization: '-O3',
        staticLink: false,
        compileFlags: '-Wall -Wextra',
        runFlags: '--fast'
      },
      platform: 'win32'
    })
    assert.deepEqual(planCpp20.compileArgs, [
      '-std=c++20',
      '-O3',
      '-Wall',
      '-Wextra',
      'solution.cpp',
      '-o',
      'solution_run.exe'
    ])
    assert.deepEqual(planCpp20.runArgs, ['--fast'])

    const planJava = buildLanguageExecutionPlan({
      toolId: 'java',
      command: 'javac',
      javaRunCommand: 'java',
      solutionAbs: 'Main.java',
      solutionDir: '/tmp/sol',
      outBin: '/tmp/sol/solution_run',
      execution: { standard: '21', compileFlags: '-Xlint:all', runFlags: '-Xmx256m' },
      platform: 'linux'
    })
    assert.deepEqual(planJava.compileArgs, ['--release', '21', '-Xlint:all', 'Main.java'])
    assert.deepEqual(planJava.runArgs, ['-Xmx256m', '-cp', '/tmp/sol', 'Main'])

    const planRust = buildLanguageExecutionPlan({
      toolId: 'rust',
      command: 'rustc',
      solutionAbs: 'solution.rs',
      solutionDir: '.',
      outBin: 'solution_run',
      execution: { standard: '2024', optimization: '3' },
      platform: 'linux'
    })
    assert.deepEqual(planRust.compileArgs, [
      '--edition',
      '2024',
      '-C',
      'opt-level=3',
      'solution.rs',
      '-o',
      'solution_run'
    ])
  })

  it('strips shell metacharacters from compiler and runtime flag strings', () => {
    assert.deepEqual(sanitizeCliArgTokens('-Wall && calc.exe; -O2 | cat'), ['-Wall', '-O2', 'cat'])
    assert.deepEqual(sanitizeCliArgTokens('-Wall;rm -Wextra $(whoami) `id`'), ['-Wextra'])
  })

  it('sanitizes language execution overrides inside cliTools settings cleanly', () => {
    const sanitized = sanitizeCliToolsSettings({
      overrides: {
        cpp: {
          enabled: true,
          command: '',
          execution: { standard: 'c++20', compileFlags: '-Wall;evil -Wextra' }
        },
        git: {
          enabled: true,
          command: '',
          execution: { compileFlags: '-O2' }
        }
      }
    })
    assert.deepEqual(sanitized.overrides.cpp, {
      enabled: true,
      command: '',
      execution: { standard: 'c++20', compileFlags: '-Wextra' }
    })
    assert.equal(sanitized.overrides.git, undefined)
  })

  it('diagnoses Windows DLL entry point & missing DLL loader errors as environment errors', () => {
    const entryPointErr = diagnoseExecutionEnvironmentError({
      exitCode: 3221225785,
      stdout: '',
      stderr: '',
      timedOut: false,
      platform: 'win32'
    })
    assert.equal(entryPointErr?.isEnvironmentError, true)
    assert.equal(entryPointErr?.codeHex, '0xC0000139')

    const signedEntryPointErr = diagnoseExecutionEnvironmentError({
      exitCode: -1073741511,
      stdout: '',
      stderr: '',
      timedOut: false,
      platform: 'win32'
    })
    assert.equal(signedEntryPointErr?.codeHex, '0xC0000139')

    const dllNotFound = diagnoseExecutionEnvironmentError({
      exitCode: 3221225781,
      stdout: '',
      stderr: '',
      timedOut: false,
      platform: 'win32'
    })
    assert.equal(dllNotFound?.codeHex, '0xC0000135')

    const normalRuntimeErr = diagnoseExecutionEnvironmentError({
      exitCode: 1,
      stdout: '',
      stderr: 'IndexError: list index out of range',
      timedOut: false,
      platform: 'win32'
    })
    assert.equal(normalRuntimeErr, null)
  })
})

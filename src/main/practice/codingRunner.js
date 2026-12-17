import { join, resolve, relative, basename, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { spawn, execFile } from 'child_process'
import {
  getPracticeCodingDir,
  assertInsidePracticeDir,
  derivePracticeFallbackTitle,
  writeTextAtomic,
  sanitizeCodingFolderSlug
} from '../utils/practiceStorage.js'
import { readAppSettings } from '../settingsService.js'
import { resolveLanguageToolchain } from '../cliToolService.js'
import {
  buildLanguageExecutionPlan,
  diagnoseExecutionEnvironmentError
} from '../utils/codingRunnerConfig.js'
import {
  normalizeOutputForCompare,
  diagnoseTestConfigIssue
} from '../utils/codingEvaluation.js'
import { normalizeCodingLanguageLabel } from '../practiceParser.js'
import { getLangMeta, buildDefaultStarterTemplate } from './codingTemplates.js'
import { readPracticeItemInternal } from './practiceRepository.js'

const MAX_OUTPUT_BYTES = 256 * 1024
const RUN_TIMEOUT_MS = 8000
const COMPILE_TIMEOUT_MS = 15000

const SANDBOX_ENV_ALLOWLIST = [
  'PATH',
  'Path',
  'SYSTEMROOT',
  'SystemRoot',
  'COMSPEC',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LC_ALL',
  'JAVA_HOME',
  'GOROOT',
  'GOPATH',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'DOTNET_ROOT'
]

function buildSanitizedSandboxEnv() {
  const safeEnv = {
    PYTHONUTF8: '1',
    NODE_ENV: 'production'
  }
  for (const key of SANDBOX_ENV_ALLOWLIST) {
    if (process.env[key] !== undefined) {
      safeEnv[key] = process.env[key]
    }
  }
  return safeEnv
}

function killProcessTree(child) {
  if (!child || !child.pid) return
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    } catch {
      // Fall through to direct child.kill
    }
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // Fall through to direct child.kill
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    // Process already exited
  }
}

function spawnSandboxedCommand(cmd, args, { cwd, stdinText = '', timeoutMs = RUN_TIMEOUT_MS }) {
  return new Promise((resolvePromise) => {
    const start = Date.now()
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    let child
    try {
      child = spawn(cmd, args, {
        cwd,
        env: buildSanitizedSandboxEnv(),
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      })
    } catch (err) {
      resolvePromise({
        spawnError: err,
        exitCode: -1,
        stdout: '',
        stderr: err?.message || String(err),
        timedOut: false,
        durationMs: Date.now() - start
      })
      return
    }

    const timer = setTimeout(() => {
      timedOut = true
      killProcessTree(child)
    }, timeoutMs)

    const finish = (payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise({
        ...payload,
        durationMs: Date.now() - start
      })
    }

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stdout.length)
      }
    })

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stderr.length)
      }
    })

    child.on('error', (err) => {
      finish({
        spawnError: err,
        exitCode: -1,
        stdout,
        stderr: stderr || err?.message || String(err),
        timedOut
      })
    })

    child.on('close', (code) => {
      finish({
        spawnError: null,
        exitCode: code ?? 0,
        stdout,
        stderr,
        timedOut
      })
    })

    if (child.stdin) {
      // Ignore EPIPE when the child exits before consuming all stdin
      child.stdin.on('error', () => {})
      if (stdinText !== undefined && stdinText !== null) {
        child.stdin.write(String(stdinText))
      }
      child.stdin.end()
    }
  })
}

function resolveSiblingJavaBinary(javacPath = '') {
  if (!javacPath) return 'java'
  const binaryName = process.platform === 'win32' ? 'java.exe' : 'java'
  const sibling = join(dirname(javacPath), binaryName)
  return existsSync(sibling) ? sibling : 'java'
}

async function prepareExecutionCommand(language, solutionAbs, solutionDir) {
  const key = String(language || 'Python').trim().toLowerCase()
  const isWin = process.platform === 'win32'
  const outBin = join(solutionDir, isWin ? 'solution_run.exe' : 'solution_run')

  const appSettings = await readAppSettings()
  const toolchain = await resolveLanguageToolchain(key, appSettings?.cliTools)
  if (!toolchain.ok) {
    return {
      ok: false,
      runtimeMissing: true,
      error: toolchain.error
    }
  }

  const plan = buildLanguageExecutionPlan({
    toolId: toolchain.toolId,
    command: toolchain.command,
    prefixArgs: toolchain.prefixArgs || [],
    javaRunCommand:
      toolchain.toolId === 'java'
        ? resolveSiblingJavaBinary(toolchain.resolvedPath || toolchain.command)
        : 'java',
    solutionAbs,
    solutionDir,
    outBin,
    execution: toolchain.execution
  })

  if (!plan) {
    return {
      ok: false,
      runtimeMissing: true,
      error: `Eksekusi lokal untuk bahasa "${language}" belum didukung.`
    }
  }

  if (plan.compileCmd) {
    const buildRes = await spawnSandboxedCommand(plan.compileCmd, plan.compileArgs, {
      cwd: solutionDir,
      timeoutMs: COMPILE_TIMEOUT_MS
    })
    if (buildRes.exitCode !== 0) {
      return {
        ok: false,
        compileError: true,
        error: buildRes.stderr || buildRes.stdout || `Kompilasi ${language} gagal.`
      }
    }
  }

  return {
    ok: true,
    runCmd: plan.runCmd,
    runArgs: plan.runArgs
  }
}

export async function ensureSolutionFile(workspacePath, doc, codeOverride = null, languageOverride = null) {
  const activeLang = normalizeCodingLanguageLabel(
    languageOverride || doc.meta.language || doc.spec?.language || 'Python',
    'Python'
  )
  const langMeta = getLangMeta(activeLang)
  const codingDir = resolve(getPracticeCodingDir(workspacePath))
  const docParentDir = resolve(dirname(doc.path))
  const slug = sanitizeCodingFolderSlug(derivePracticeFallbackTitle(doc.path))

  const defaultSolutionDir =
    basename(doc.path).toLowerCase() === 'problem.json' && docParentDir !== codingDir
      ? join(docParentDir, 'solutions')
      : join(codingDir, slug, 'solutions')

  let solutionDir = defaultSolutionDir
  if (doc.meta.solution_file) {
    try {
      const existingAbs = await assertInsidePracticeDir(
        workspacePath,
        join(workspacePath, doc.meta.solution_file)
      )
      solutionDir = dirname(existingAbs)
    } catch {
      solutionDir = defaultSolutionDir
    }
  }

  const solutionAbs = await assertInsidePracticeDir(
    workspacePath,
    join(solutionDir, langMeta.fileName)
  )
  await fs.mkdir(solutionDir, { recursive: true })

  if (codeOverride !== null && codeOverride !== undefined) {
    await writeTextAtomic(solutionAbs, String(codeOverride))
  } else if (!existsSync(solutionAbs)) {
    const initialCode =
      doc.spec?.starterCodeByLanguage?.[langMeta.label] ||
      (langMeta.label === (doc.spec?.language || doc.meta?.language) ? doc.spec?.starterCode : '') ||
      buildDefaultStarterTemplate(langMeta.label, doc.meta?.title || 'Solusi')
    await writeTextAtomic(solutionAbs, String(initialCode))
  }

  return {
    solutionAbs,
    solutionDir,
    solutionRel: relative(workspacePath, solutionAbs).replace(/\\/g, '/'),
    langMeta
  }
}

export async function runCodingTests({
  workspacePath,
  filePath,
  code,
  includeHidden = false,
  customInput = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const language = doc.meta.language || doc.spec?.language || 'Python'
  const { solutionAbs, solutionDir } = await ensureSolutionFile(workspacePath, doc, code)
  const prepared = await prepareExecutionCommand(language, solutionAbs, solutionDir)

  if (!prepared.ok) {
    return {
      ok: false,
      runtimeMissing: Boolean(prepared.runtimeMissing),
      compileError: Boolean(prepared.compileError),
      error: prepared.error,
      ranAt: new Date().toISOString(),
      passedCount: 0,
      totalCount: (doc.spec?.testCases || []).length,
      results: []
    }
  }

  if (customInput !== null && customInput !== undefined) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(customInput),
      timeoutMs: RUN_TIMEOUT_MS
    })
    return {
      ok: true,
      mode: 'custom',
      stdout: execRes.stdout,
      stderr: execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      ranAt: new Date().toISOString()
    }
  }

  const allCases = Array.isArray(doc.spec?.testCases) ? doc.spec.testCases : []
  const effectiveCases = includeHidden ? allCases : allCases.filter((tc) => !tc.isHidden)

  const results = []
  const rawCaseOutcomes = []
  let passedCount = 0
  let firstEnvironmentError = null

  for (const tc of effectiveCases) {
    const execRes = await spawnSandboxedCommand(prepared.runCmd, prepared.runArgs, {
      cwd: solutionDir,
      stdinText: String(tc.input ?? ''),
      timeoutMs: RUN_TIMEOUT_MS
    })

    rawCaseOutcomes.push({
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      stdout: execRes.stdout
    })

    const actualNorm = normalizeOutputForCompare(execRes.stdout)
    const expectedNorm = normalizeOutputForCompare(tc.expectedOutput)
    const passed = !execRes.timedOut && execRes.exitCode === 0 && actualNorm === expectedNorm
    const isHiddenCase = Boolean(tc.isHidden)
    const environmentError = passed
      ? null
      : diagnoseExecutionEnvironmentError({
          exitCode: execRes.exitCode,
          stdout: execRes.stdout,
          stderr: execRes.stderr,
          timedOut: execRes.timedOut
        })

    if (environmentError && !firstEnvironmentError) {
      firstEnvironmentError = environmentError
    }

    if (passed) passedCount += 1

    results.push({
      id: tc.id,
      description: isHiddenCase ? 'Kasus Uji Tersembunyi' : tc.description,
      isHidden: isHiddenCase,
      input: isHiddenCase ? null : tc.input,
      expectedOutput: isHiddenCase ? null : tc.expectedOutput,
      actualOutput: isHiddenCase ? null : execRes.stdout,
      stderr: isHiddenCase
        ? execRes.stderr
          ? 'Terjadi galat runtime pada kasus uji tersembunyi.'
          : ''
        : execRes.stderr,
      exitCode: execRes.exitCode,
      timedOut: execRes.timedOut,
      durationMs: execRes.durationMs,
      environmentError,
      passed
    })
  }

  const allPassed = effectiveCases.length > 0 && passedCount === effectiveCases.length
  const testConfigIssue = allPassed ? null : diagnoseTestConfigIssue(effectiveCases, rawCaseOutcomes)

  return {
    ok: true,
    mode: includeHidden ? 'all' : 'visible',
    ranAt: new Date().toISOString(),
    passedCount,
    totalCount: effectiveCases.length,
    allPassed,
    hasEnvironmentError: Boolean(firstEnvironmentError),
    environmentError: firstEnvironmentError,
    hasTestConfigIssue: Boolean(testConfigIssue),
    testConfigIssue,
    results
  }
}

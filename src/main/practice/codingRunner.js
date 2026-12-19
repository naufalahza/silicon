import { join, resolve, relative, basename, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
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
  diagnoseExecutionEnvironmentError,
  resolveCompileFilesForLanguage,
  normalizeFilesOverrideMap
} from '../utils/codingRunnerConfig.js'
import {
  normalizeOutputForCompare,
  diagnoseTestConfigIssue
} from '../utils/codingEvaluation.js'
import {
  RUN_TIMEOUT_MS,
  COMPILE_TIMEOUT_MS,
  spawnSandboxedCommand,
  warmupExecutionCommand
} from '../utils/codingSandbox.js'
import { normalizeCodingLanguageLabel } from '../practiceParser.js'
import { getLangMeta, buildDefaultStarterTemplate } from './codingTemplates.js'
import { readPracticeItemInternal } from './practiceRepository.js'

function resolveSiblingJavaBinary(javacPath = '') {
  if (!javacPath) return 'java'
  const binaryName = process.platform === 'win32' ? 'java.exe' : 'java'
  const sibling = join(dirname(javacPath), binaryName)
  return existsSync(sibling) ? sibling : 'java'
}

async function prepareExecutionCommand(language, solutionAbs, solutionDir, compileFiles = null) {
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
    compileFiles,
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

export async function ensureSolutionFile(
  workspacePath,
  doc,
  codeOverride = null,
  languageOverride = null,
  filesOverride = null
) {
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

  await fs.mkdir(solutionDir, { recursive: true })

  const specFiles = Array.isArray(doc.spec?.files) ? doc.spec.files : []
  if (specFiles.length > 0 && !languageOverride) {
    const overrideMap = normalizeFilesOverrideMap(filesOverride)
    const fileRecords = []
    for (const fileSpec of specFiles) {
      const fileAbs = await assertInsidePracticeDir(workspacePath, join(solutionDir, fileSpec.name))
      await fs.mkdir(dirname(fileAbs), { recursive: true })

      if (fileSpec.readOnly) {
        await writeTextAtomic(fileAbs, String(fileSpec.content ?? ''))
      } else if (overrideMap && Object.prototype.hasOwnProperty.call(overrideMap, fileSpec.name)) {
        await writeTextAtomic(fileAbs, String(overrideMap[fileSpec.name] ?? ''))
      } else if (fileSpec.isEntry && codeOverride !== null && codeOverride !== undefined) {
        await writeTextAtomic(fileAbs, String(codeOverride))
      } else if (!existsSync(fileAbs)) {
        await writeTextAtomic(fileAbs, String(fileSpec.content ?? ''))
      }

      fileRecords.push({
        name: fileSpec.name,
        abs: fileAbs,
        isEntry: Boolean(fileSpec.isEntry),
        readOnly: Boolean(fileSpec.readOnly)
      })
    }

    const entryRecord =
      fileRecords.find((rec) => rec.isEntry) ||
      fileRecords.find((rec) => !rec.readOnly) ||
      fileRecords[0]
    return {
      solutionAbs: entryRecord.abs,
      solutionDir,
      solutionRel: relative(workspacePath, entryRecord.abs).replace(/\\/g, '/'),
      langMeta,
      compileFiles: resolveCompileFilesForLanguage(activeLang, fileRecords)
    }
  }

  const solutionAbs = await assertInsidePracticeDir(
    workspacePath,
    join(solutionDir, langMeta.fileName)
  )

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
    langMeta,
    compileFiles: null
  }
}

export async function runCodingTests({
  workspacePath,
  filePath,
  code,
  files = null,
  includeHidden = false,
  customInput = null
}) {
  const doc = await readPracticeItemInternal(workspacePath, filePath)
  if (!doc || doc.category !== 'coding') {
    throw new Error('Dokumen latihan coding tidak ditemukan.')
  }

  const language = doc.meta.language || doc.spec?.language || 'Python'
  const { solutionAbs, solutionDir, compileFiles } = await ensureSolutionFile(
    workspacePath,
    doc,
    code,
    null,
    files
  )
  const prepared = await prepareExecutionCommand(language, solutionAbs, solutionDir, compileFiles)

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
    await warmupExecutionCommand(prepared.runCmd, prepared.runArgs, solutionDir)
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

  if (effectiveCases.length > 0) {
    await warmupExecutionCommand(prepared.runCmd, prepared.runArgs, solutionDir)
  }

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

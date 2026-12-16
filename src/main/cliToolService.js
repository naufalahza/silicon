import { spawn, execFile } from 'child_process'
import { existsSync } from 'fs'
import { dirname, isAbsolute, join, resolve } from 'path'
import {
  BUILT_IN_CLI_TOOLS,
  buildCustomCommandCandidate,
  getBuiltInCliTool,
  getDefaultCandidatesForTool,
  normalizeToolIdForLanguage,
  parseVersionSummary,
  resolveEffectiveCandidates,
  sanitizeCliCommand,
  sanitizeCliToolsSettings,
  sanitizeProbeArgs
} from './utils/cliToolsRegistry.js'
import { resolveEffectiveLanguageExecution } from './utils/codingRunnerConfig.js'

const PROBE_TIMEOUT_MS = 3000
const MAX_PROBE_OUTPUT_BYTES = 16 * 1024
const DETECT_CONCURRENCY = 6

const PROBE_ENV_ALLOWLIST = [
  'PATH',
  'Path',
  'PATHEXT',
  'SYSTEMROOT',
  'SystemRoot',
  'WINDIR',
  'COMSPEC',
  'HOME',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'LOCALAPPDATA',
  'APPDATA',
  'TMP',
  'TEMP',
  'TMPDIR',
  'JAVA_HOME',
  'GOROOT',
  'GOPATH',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'DOTNET_ROOT',
  'NVM_HOME',
  'NVM_SYMLINK'
]

let cachedDetection = null
let cachedDetectionKey = ''
let pendingDetectionPromise = null
let pendingDetectionKey = ''

function buildProbeEnv() {
  const safeEnv = { PYTHONUTF8: '1' }
  for (const key of PROBE_ENV_ALLOWLIST) {
    if (process.env[key] !== undefined) {
      safeEnv[key] = process.env[key]
    }
  }
  return safeEnv
}

function killProbeProcessTree(child) {
  if (!child || !child.pid) return
  if (process.platform === 'win32') {
    try {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
    } catch {
      // Abaikan jika proses sudah keluar sebelum taskkill dijalankan.
    }
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // Fallback ke child.kill di bawah.
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    // Proses sudah berhenti.
  }
}

function runProbeProcess(cmd, args = [], timeoutMs = PROBE_TIMEOUT_MS) {
  return new Promise((resolvePromise) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false
    let child

    try {
      child = spawn(cmd, args, {
        env: buildProbeEnv(),
        detached: process.platform !== 'win32',
        windowsHide: true,
        shell: false
      })
    } catch (error) {
      resolvePromise({
        ok: false,
        exitCode: -1,
        stdout: '',
        stderr: error?.message || String(error),
        timedOut: false,
        spawnError: error
      })
      return
    }

    const timer = setTimeout(() => {
      timedOut = true
      killProbeProcessTree(child)
    }, timeoutMs)

    const finish = (payload) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolvePromise(payload)
    }

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < MAX_PROBE_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8').slice(0, MAX_PROBE_OUTPUT_BYTES - stdout.length)
      }
    })

    child.stderr?.on('data', (chunk) => {
      if (stderr.length < MAX_PROBE_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8').slice(0, MAX_PROBE_OUTPUT_BYTES - stderr.length)
      }
    })

    child.on('error', (error) => {
      finish({
        ok: false,
        exitCode: -1,
        stdout,
        stderr: stderr || error?.message || String(error),
        timedOut,
        spawnError: error
      })
    })

    child.on('close', (code) => {
      finish({
        ok: !timedOut && code === 0,
        exitCode: code ?? 0,
        stdout,
        stderr,
        timedOut,
        spawnError: null
      })
    })
  })
}

function lookupExecutablePaths(command) {
  const clean = sanitizeCliCommand(command)
  if (!clean) return Promise.resolve([])

  if (isAbsolute(clean) || clean.includes('/') || clean.includes('\\')) {
    const resolved = resolve(clean)
    return Promise.resolve(existsSync(resolved) ? [resolved] : [])
  }

  const finder = process.platform === 'win32' ? 'where.exe' : 'which'
  return new Promise((resolvePromise) => {
    execFile(
      finder,
      [clean],
      { env: buildProbeEnv(), timeout: 2500, windowsHide: true },
      (error, stdout) => {
        if (error || !stdout) {
          resolvePromise([])
          return
        }
        const lines = String(stdout)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && existsSync(line))
        resolvePromise(lines)
      }
    )
  })
}

async function resolveWindowsNodeWrapper(command, args) {
  const baseName = command
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.cmd$|\.bat$|\.exe$/i, '')

  if (baseName !== 'npm' && baseName !== 'npx') return null

  const nodePaths = await lookupExecutablePaths('node')
  const nodeExe = nodePaths.find((p) => p.toLowerCase().endsWith('.exe'))
  if (!nodeExe) return null

  const toolPaths = await lookupExecutablePaths(command)
  const scriptFile = baseName === 'npx' ? 'npx-cli.js' : 'npm-cli.js'
  const candidates = [
    join(dirname(nodeExe), 'node_modules', 'npm', 'bin', scriptFile),
    ...toolPaths.map((p) => join(dirname(p), 'node_modules', 'npm', 'bin', scriptFile))
  ]

  const cliScript = candidates.find((p) => existsSync(p))
  if (!cliScript) return null

  return {
    execFile: nodeExe,
    execArgs: [cliScript, ...args],
    resolvedPath: toolPaths[0] || cliScript
  }
}

async function probeCandidate(candidate) {
  const cleanCommand = sanitizeCliCommand(candidate?.command || '')
  if (!cleanCommand) {
    return {
      command: '',
      available: false,
      version: '',
      resolvedPath: '',
      error: 'Perintah tidak valid.'
    }
  }

  const probeArgs = sanitizeProbeArgs(candidate.probeArgs, ['--version'])
  let execFilePath = cleanCommand
  let execArgs = probeArgs
  let resolvedPath = ''

  if (process.platform === 'win32') {
    const wrapped = await resolveWindowsNodeWrapper(cleanCommand, probeArgs)
    if (wrapped) {
      execFilePath = wrapped.execFile
      execArgs = wrapped.execArgs
      resolvedPath = wrapped.resolvedPath
    }
  }

  if (!resolvedPath) {
    const foundPaths = await lookupExecutablePaths(cleanCommand)
    resolvedPath = foundPaths[0] || ''
    // Pada Windows, spawn tanpa shell tidak bisa langsung menjalankan file tanpa ekstensi jika ada .exe di PATH.
    if (process.platform === 'win32' && !isAbsolute(cleanCommand)) {
      const exePath = foundPaths.find((p) => p.toLowerCase().endsWith('.exe'))
      if (exePath) {
        execFilePath = exePath
        resolvedPath = exePath
      }
    }
  }

  const res = await runProbeProcess(execFilePath, execArgs, PROBE_TIMEOUT_MS)
  if (!res.ok) {
    return {
      command: cleanCommand,
      args: Array.isArray(candidate.args) ? [...candidate.args] : [],
      available: false,
      version: '',
      resolvedPath,
      error: res.timedOut
        ? 'Pemeriksaan perintah melebihi batas waktu.'
        : 'Perintah tidak ditemukan atau gagal dijalankan.'
    }
  }

  return {
    command: cleanCommand,
    args: Array.isArray(candidate.args) ? [...candidate.args] : [],
    available: true,
    version: parseVersionSummary(res.stdout, res.stderr),
    resolvedPath: resolvedPath || cleanCommand,
    error: ''
  }
}

async function detectBuiltInTool(toolDef, override) {
  const enabled = override?.enabled !== false
  const customCommand = sanitizeCliCommand(override?.command || '')
  const defaultCandidates = getDefaultCandidatesForTool(toolDef, process.platform)

  const defaultProbes = await Promise.all(defaultCandidates.map((cand) => probeCandidate(cand)))
  const availableDefaults = defaultProbes.filter((item) => item.available)

  let activeProbe = null
  let isUsingCustom = false

  if (customCommand) {
    isUsingCustom = true
    const customCand = buildCustomCommandCandidate(toolDef.id, customCommand)
    activeProbe = customCand ? await probeCandidate(customCand) : null
  } else {
    activeProbe = availableDefaults[0] || null
  }

  let status = 'missing'
  if (!enabled) {
    status = 'disabled'
  } else if (activeProbe?.available) {
    status = 'available'
  }

  return {
    id: toolDef.id,
    name: toolDef.name,
    category: toolDef.category,
    iconKey: toolDef.iconKey,
    description: toolDef.description,
    isCustomTool: false,
    enabled,
    status,
    available: Boolean(activeProbe?.available),
    isUsingCustom,
    customCommand,
    activeCommand: activeProbe?.available ? activeProbe.command : '',
    activeArgs: activeProbe?.available ? activeProbe.args || [] : [],
    resolvedPath: activeProbe?.available ? activeProbe.resolvedPath : '',
    version: activeProbe?.available ? activeProbe.version : '',
    candidates: defaultProbes.map((item) => ({
      command: item.command,
      available: item.available,
      version: item.version,
      resolvedPath: item.resolvedPath
    }))
  }
}

async function detectCustomTool(customTool) {
  const probe = await probeCandidate({
    command: customTool.command,
    args: [],
    probeArgs: customTool.probeArgs
  })

  let status = 'missing'
  if (customTool.enabled === false) {
    status = 'disabled'
  } else if (probe.available) {
    status = 'available'
  }

  return {
    id: customTool.id,
    name: customTool.name,
    category: 'custom',
    iconKey: 'custom',
    description: customTool.description || '',
    isCustomTool: true,
    enabled: customTool.enabled !== false,
    status,
    available: probe.available,
    isUsingCustom: true,
    customCommand: customTool.command,
    probeArgs: customTool.probeArgs,
    activeCommand: probe.available ? probe.command : '',
    activeArgs: [],
    resolvedPath: probe.available ? probe.resolvedPath : '',
    version: probe.available ? probe.version : '',
    candidates: [
      {
        command: customTool.command,
        available: probe.available,
        version: probe.version,
        resolvedPath: probe.resolvedPath
      }
    ]
  }
}

async function runWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await worker(items[idx], idx)
    }
  }

  const workerCount = Math.min(concurrency, items.length)
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  return results
}

export function invalidateCliToolCache() {
  cachedDetection = null
  cachedDetectionKey = ''
}

export async function detectAllCliTools({ forceRefresh = false, cliToolsSettings = null } = {}) {
  const sanitized = sanitizeCliToolsSettings(cliToolsSettings)
  const cacheKey = JSON.stringify(sanitized)

  if (!forceRefresh && cachedDetection && cachedDetectionKey === cacheKey) {
    return cachedDetection
  }
  if (!forceRefresh && pendingDetectionPromise && pendingDetectionKey === cacheKey) {
    return await pendingDetectionPromise
  }

  const task = (async () => {
    const builtInResults = await runWithConcurrency(
      BUILT_IN_CLI_TOOLS,
      DETECT_CONCURRENCY,
      (toolDef) => detectBuiltInTool(toolDef, sanitized.overrides[toolDef.id] || null)
    )

    const customResults = await runWithConcurrency(
      sanitized.customTools,
      DETECT_CONCURRENCY,
      (customTool) => detectCustomTool(customTool)
    )

    const tools = [...builtInResults, ...customResults]
    const result = {
      platform: process.platform,
      detectedAt: new Date().toISOString(),
      tools
    }
    cachedDetection = result
    cachedDetectionKey = cacheKey
    return result
  })()

  pendingDetectionPromise = task
  pendingDetectionKey = cacheKey

  try {
    return await task
  } finally {
    if (pendingDetectionPromise === task) {
      pendingDetectionPromise = null
      pendingDetectionKey = ''
    }
  }
}

export async function probeCliCommand({ command = '', probeArgs = null, toolId = '' } = {}) {
  const cleanCommand = sanitizeCliCommand(command)
  if (!cleanCommand) {
    return {
      ok: false,
      command: '',
      available: false,
      version: '',
      resolvedPath: '',
      error: 'Masukkan nama perintah atau path executable yang valid (tanpa karakter shell).'
    }
  }

  let candidate
  if (toolId) {
    candidate = buildCustomCommandCandidate(toolId, cleanCommand)
  } else {
    candidate = {
      command: cleanCommand,
      args: [],
      probeArgs: sanitizeProbeArgs(probeArgs, ['--version'])
    }
  }

  const probe = await probeCandidate(candidate)
  return {
    ok: probe.available,
    command: probe.command,
    available: probe.available,
    version: probe.version,
    resolvedPath: probe.resolvedPath,
    error: probe.available ? '' : probe.error
  }
}

export async function resolveLanguageToolchain(language, cliToolsSettings = null) {
  const toolId = normalizeToolIdForLanguage(language)
  const toolDef = toolId ? getBuiltInCliTool(toolId) : null
  if (!toolDef) {
    return {
      ok: false,
      disabled: false,
      toolId: null,
      error: `Eksekusi lokal untuk bahasa "${language}" belum didukung.`
    }
  }

  const sanitized = sanitizeCliToolsSettings(cliToolsSettings)
  const override = sanitized.overrides[toolDef.id] || null
  if (override?.enabled === false) {
    return {
      ok: false,
      disabled: true,
      toolId: toolDef.id,
      error: `Runtime ${toolDef.name} sedang dinonaktifkan di Setelan Bahasa & CLI. Aktifkan kembali untuk menjalankan uji lokal.`
    }
  }

  const candidates = resolveEffectiveCandidates(toolDef, override, process.platform)
  for (const candidate of candidates) {
    const probe = await probeCandidate(candidate)
    if (probe.available) {
      return {
        ok: true,
        disabled: false,
        toolId: toolDef.id,
        command: probe.resolvedPath || probe.command,
        displayCommand: probe.command,
        prefixArgs: probe.args || [],
        resolvedPath: probe.resolvedPath,
        version: probe.version,
        execution: resolveEffectiveLanguageExecution(toolDef.id, override?.execution)
      }
    }
  }

  const customCmd = sanitizeCliCommand(override?.command || '')
  if (customCmd) {
    return {
      ok: false,
      disabled: false,
      toolId: toolDef.id,
      error: `Perintah kustom "${customCmd}" untuk ${toolDef.name} tidak ditemukan atau gagal dijalankan. Periksa konfigurasi di Setelan Bahasa & CLI.`
    }
  }

  const expectedNames = candidates.map((c) => c.command).join(' / ')
  return {
    ok: false,
    disabled: false,
    toolId: toolDef.id,
    error: `Runtime ${toolDef.name} (${expectedNames}) tidak ditemukan di PATH sistem. Instal runtime tersebut atau atur path manual di Setelan Bahasa & CLI.`
  }
}

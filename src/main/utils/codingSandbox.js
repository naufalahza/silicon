import { spawn, execFile } from 'child_process'

export const MAX_OUTPUT_BYTES = 256 * 1024
export const RUN_TIMEOUT_MS = 8000
export const COMPILE_TIMEOUT_MS = 15000
export const WARMUP_TIMEOUT_MS = 2000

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

export function buildSanitizedSandboxEnv() {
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

export function killProcessTree(child) {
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

function getElapsedMs(startNs) {
  return Math.max(0, Math.round(Number(process.hrtime.bigint() - startNs) / 1e6))
}

/**
 * Spawns a sandboxed child process with allowlisted env, output cap, and monotonic hrtime timing.
 */
export function spawnSandboxedCommand(cmd, args, { cwd, stdinText = '', timeoutMs = RUN_TIMEOUT_MS }) {
  return new Promise((resolvePromise) => {
    const env = buildSanitizedSandboxEnv()
    let stdout = ''
    let stderr = ''
    let timedOut = false
    let settled = false

    const startNs = process.hrtime.bigint()
    let child
    try {
      child = spawn(cmd, args, {
        cwd,
        env,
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
        durationMs: getElapsedMs(startNs)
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
        durationMs: getElapsedMs(startNs)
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

/**
 * Runs a silent warm-up invocation so OS page cache, AV scan on newly compiled binaries,
 * and runtime/transpiler cold-start overhead do not skew Kasus #1's reported duration.
 */
export async function warmupExecutionCommand(runCmd, runArgs, cwd, timeoutMs = WARMUP_TIMEOUT_MS) {
  await spawnSandboxedCommand(runCmd, runArgs, {
    cwd,
    stdinText: '',
    timeoutMs
  })
}

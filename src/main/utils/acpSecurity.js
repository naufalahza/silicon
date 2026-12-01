import { join, basename, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { execFile, execFileSync } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

const DANGEROUS_ACP_ENV_KEYS = new Set([
  'NODE_OPTIONS',
  'ELECTRON_RUN_AS_NODE',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'DYLD_FRAMEWORK_PATH',
  'PATH',
  'PATHEXT',
  'COMSPEC',
  'SYSTEMROOT',
  'WINDIR',
  'PYTHONPATH',
  'PYTHONSTARTUP',
  'PYTHONHOME',
  'RUBYOPT',
  'PERL5OPT',
  'BASH_ENV',
  'ENV',
  'PROMPT_COMMAND',
  'PSMODULEPATH',
  'IFS',
  'GCONV_PATH',
  'LOCPATH',
  'HOSTALIASES',
  'SSL_CERT_FILE',
  'NODE_EXTRA_CA_CERTS'
])

const NPM_PACKAGE_REGEX = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9._^~+-]+)?$/i
const UVX_PACKAGE_REGEX = /^[a-z0-9][a-z0-9._-]*(\[[a-z0-9,._-]+\])?((==|>=|<=|~=|!=|>|<|@)[a-z0-9._+-]+)?$/i
const WIN_SHELL_META_REGEX = /[&|<>^%\r\n"!()`;]/

function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return true
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])]
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 169 && b === 254) return true
    if (a === 192 && b === 168) return true
    if (a === 172 && b >= 16 && b <= 31) return true
  }
  return false
}

/**
 * Memastikan URL eksternal untuk registry / paket ACP strictly HTTPS publik (bukan HTTP/file/loopback/private IP).
 */
export function assertSafeHttpsUrl(rawUrl, label = 'URL') {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) {
    throw new Error(`${label} tidak boleh kosong.`)
  }
  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`${label} tidak valid.`)
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`${label} wajib menggunakan protokol HTTPS yang aman.`)
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} tidak boleh mengandung kredensial tertanam.`)
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(`${label} tidak boleh mengarah ke jaringan lokal atau loopback.`)
  }
  return parsed.toString()
}

/**
 * Menyaring variabel lingkungan yang berasal dari manifest registry ACP agar tidak bisa
 * melakukan hijacking loader/runtime (NODE_OPTIONS, LD_PRELOAD, PATH, COMSPEC, dsb.).
 */
export function sanitizeRegistryEnv(rawEnv) {
  const clean = {}
  if (!rawEnv || typeof rawEnv !== 'object') return clean
  for (const [key, val] of Object.entries(rawEnv)) {
    const k = String(key || '').trim()
    if (!k || k.includes('\0') || k.includes('=')) continue
    if (DANGEROUS_ACP_ENV_KEYS.has(k.toUpperCase())) continue
    if (val === undefined || val === null) continue
    const v = String(val)
    if (v.includes('\0')) continue
    clean[k] = v
  }
  return clean
}

/**
 * Memvalidasi nama paket `npx` / `uvx` dari manifest ACP agar bebas flag/command injection.
 */
export function assertValidCliPackageName(pkg, runtime) {
  const clean = String(pkg || '').trim()
  if (!clean || clean.length > 200 || clean.startsWith('-') || clean.includes('\0')) {
    throw new Error(`Nama paket ${runtime} dari manifest agen tidak valid.`)
  }
  const regex = runtime === 'npx' ? NPM_PACKAGE_REGEX : UVX_PACKAGE_REGEX
  if (!regex.test(clean) || WIN_SHELL_META_REGEX.test(clean)) {
    throw new Error(`Nama paket ${runtime} mengandung karakter yang tidak diizinkan.`)
  }
  return clean
}

/**
 * Memvalidasi daftar argumen CLI peluncuran agen ACP.
 */
export function assertSafeCliArgs(args = [], { disallowShellMeta = false } = {}) {
  if (!Array.isArray(args)) return []
  const validated = []
  for (const rawArg of args) {
    const arg = String(rawArg ?? '')
    if (arg.includes('\0') || arg.includes('\r') || arg.includes('\n')) {
      throw new Error('Argumen peluncuran agen mengandung karakter kontrol yang tidak diizinkan.')
    }
    if (disallowShellMeta && WIN_SHELL_META_REGEX.test(arg)) {
      throw new Error('Argumen peluncuran agen mengandung metakarakter shell yang tidak diizinkan.')
    }
    validated.push(arg)
  }
  return validated
}

/**
 * Menyelesaikan executable langsung untuk `npx` (node.exe + npx-cli.js) atau `uvx` (uvx.exe)
 * di Windows agar menghindari `cmd.exe /c` dan CVE-2024-27980.
 * Fallback terakhir ke `cmd.exe` hanya diizinkan setelah menolak seluruh metakarakter shell.
 */
export function resolveWindowsCliInvocationSync(toolName, args = []) {
  const cleanTool = String(toolName || '').trim().toLowerCase()
  if (cleanTool !== 'npx' && cleanTool !== 'uvx') {
    throw new Error(`Runtime CLI "${toolName}" tidak diizinkan.`)
  }

  const findWhereLines = (cmd) => {
    try {
      const out = execFileSync('where.exe', [cmd], {
        encoding: 'utf-8',
        timeout: 4000,
        windowsHide: true
      })
      return out
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && existsSync(line))
    } catch {
      return []
    }
  }

  if (cleanTool === 'uvx') {
    const uvxCandidates = findWhereLines('uvx')
    const exePath = uvxCandidates.find((p) => p.toLowerCase().endsWith('.exe'))
    if (exePath) {
      return { file: exePath, args }
    }
  }

  if (cleanTool === 'npx') {
    const nodeCandidates = findWhereLines('node')
    const nodeExe = nodeCandidates.find((p) => p.toLowerCase().endsWith('.exe'))
    if (nodeExe) {
      const npxCandidates = findWhereLines('npx')
      const cliCandidates = [
        join(dirname(nodeExe), 'node_modules', 'npm', 'bin', 'npx-cli.js'),
        ...npxCandidates.map((p) => join(dirname(p), 'node_modules', 'npm', 'bin', 'npx-cli.js')),
        process.env.PROGRAMFILES
          ? join(process.env.PROGRAMFILES, 'nodejs', 'node_modules', 'npm', 'bin', 'npx-cli.js')
          : ''
      ].filter(Boolean)

      const npxCli = cliCandidates.find((p) => existsSync(p))
      if (npxCli) {
        return { file: nodeExe, args: [npxCli, ...args] }
      }
    }
  }

  const strictArgs = assertSafeCliArgs(args, { disallowShellMeta: true })
  return {
    file: 'cmd.exe',
    args: ['/d', '/s', '/c', cleanTool, ...strictArgs]
  }
}

/**
 * Memvalidasi satu entry path di dalam arsip (anti Zip-Slip / Tar-Slip).
 */
export function assertSafeArchiveEntryPath(rawEntry) {
  const entry = String(rawEntry || '').replace(/\r$/, '').trim()
  if (!entry) return
  if (entry.includes('\0')) {
    throw new Error('Arsip paket mengandung karakter null tidak valid.')
  }
  if (entry.startsWith('/') || entry.startsWith('\\') || /^[a-zA-Z]:/.test(entry)) {
    throw new Error(`Arsip paket ditolak karena mengandung path absolut: ${entry}`)
  }
  const normalized = entry.replace(/\\/g, '/')
  const parts = normalized.split('/').filter((seg) => seg !== '')
  for (const part of parts) {
    if (part === '..') {
      throw new Error(`Arsip paket ditolak karena mengandung path traversal: ${entry}`)
    }
  }
}

/**
 * Memeriksa tidak ada symlink di dalam direktori hasil ekstraksi arsip.
 */
export async function assertNoSymlinksInDirectory(rootDir) {
  if (!existsSync(rootDir)) return
  const walk = async (dir) => {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = join(dir, entry.name)
      const stat = await fs.lstat(fullPath)
      if (stat.isSymbolicLink()) {
        throw new Error('Arsip paket mengandung tautan simbolik yang tidak diizinkan.')
      }
      if (stat.isDirectory()) {
        await walk(fullPath)
      }
    }
  }
  await walk(rootDir)
}

/**
 * Memeriksa seluruh entri arsip SEBELUM diekstrak ke disk untuk mencegah Zip-Slip / Tar-Slip
 * serta menolak symlink, hardlink, dan device nodes.
 */
export async function inspectArchiveBeforeExtract(archivePath) {
  const lower = archivePath.toLowerCase()

  const validateTarArchive = async (listFlag, verboseFlag) => {
    const { stdout: listOut } = await execFileAsync('tar', [listFlag, archivePath], {
      timeout: 30000,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024
    })
    for (const line of String(listOut || '').split(/\r?\n/)) {
      if (line.trim()) assertSafeArchiveEntryPath(line)
    }

    const { stdout: verboseOut } = await execFileAsync('tar', [verboseFlag, archivePath], {
      timeout: 30000,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024
    })
    for (const line of String(verboseOut || '').split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const modeChar = trimmed[0]
      if (modeChar === 'l' || modeChar === 'h' || modeChar === 'c' || modeChar === 'b') {
        throw new Error('Arsip paket ditolak karena mengandung tautan simbolik/hardlink atau entri perangkat.')
      }
    }
  }

  if (lower.endsWith('.zip')) {
    if (process.platform === 'win32') {
      try {
        await validateTarArchive('-tf', '-tvf')
        return
      } catch (tarErr) {
        if (String(tarErr?.message || '').startsWith('Arsip paket')) {
          throw tarErr
        }
        const { stdout } = await execFileAsync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead($env:NOTEBOOK_ARCHIVE_PATH); try { $z.Entries | ForEach-Object { $_.FullName } } finally { $z.Dispose() }'
          ],
          {
            timeout: 30000,
            windowsHide: true,
            maxBuffer: 16 * 1024 * 1024,
            env: { ...process.env, NOTEBOOK_ARCHIVE_PATH: archivePath }
          }
        )
        for (const line of String(stdout || '').split(/\r?\n/)) {
          if (line.trim()) assertSafeArchiveEntryPath(line)
        }
        return
      }
    }

    const { stdout: listOut } = await execFileAsync('unzip', ['-Z1', archivePath], {
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024
    })
    for (const line of String(listOut || '').split(/\r?\n/)) {
      if (line.trim()) assertSafeArchiveEntryPath(line)
    }
    const { stdout: detailOut } = await execFileAsync('unzip', ['-Z', archivePath], {
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024
    })
    for (const line of String(detailOut || '').split(/\r?\n/)) {
      if (/^l[rwx-]{9}\s/.test(line.trim())) {
        throw new Error('Arsip ZIP ditolak karena mengandung tautan simbolik.')
      }
    }
    return
  }

  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
    await validateTarArchive('-tzf', '-tvzf')
    return
  }

  if (lower.endsWith('.tar.bz2') || lower.endsWith('.tbz2')) {
    await validateTarArchive('-tjf', '-tvjf')
    return
  }

  throw new Error(`Format arsip tidak didukung: ${basename(archivePath)}`)
}

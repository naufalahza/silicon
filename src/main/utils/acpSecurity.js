import { join, basename, dirname } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { execFile, execFileSync } from 'child_process'
import { promisify } from 'util'
import dns from 'dns/promises'
import net from 'net'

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
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308])

function isPrivateIpv4Octets(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true // Link-local / Cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 0 && c === 0) return true
  if (a === 192 && b === 168) return true
  if (a === 198 && (b === 18 || b === 19)) return true // Benchmark / private testing
  if (a >= 224) return true // Multicast (224.0.0.0/4) & Reserved (240.0.0.0/4)
  return false
}

function expandIpv6ToWords(rawHost) {
  let addr = rawHost.toLowerCase()
  const zoneIdx = addr.indexOf('%')
  if (zoneIdx >= 0) addr = addr.slice(0, zoneIdx)

  // Tangani akhiran IPv4 dotted-quad di IPv6 (mis. ::ffff:127.0.0.1)
  const lastColon = addr.lastIndexOf(':')
  if (lastColon >= 0 && addr.slice(lastColon + 1).includes('.')) {
    const ipv4Part = addr.slice(lastColon + 1)
    const m = ipv4Part.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
    if (!m) return null
    const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
    if (octets.some((n) => n > 255)) return null
    const hi = ((octets[0] << 8) | octets[1]).toString(16)
    const lo = ((octets[2] << 8) | octets[3]).toString(16)
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`
  }

  const halves = addr.split('::')
  if (halves.length > 2) return null

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : []
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : []
  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0
  if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null

  const full = [...left, ...Array(missing).fill('0'), ...right]
  if (full.length !== 8) return null
  const words = []
  for (const part of full) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null
    words.push(parseInt(part, 16))
  }
  return words
}

export function isPrivateOrLoopbackHost(hostname) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }

  // Tolak representasi integer/hex tunggal IPv4 (mis. 2130706433 / 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4Match) {
    return isPrivateIpv4Octets(
      Number(ipv4Match[1]),
      Number(ipv4Match[2]),
      Number(ipv4Match[3]),
      Number(ipv4Match[4])
    )
  }

  if (host.includes(':')) {
    const words = expandIpv6ToWords(host)
    if (!words) return true

    const allZeroPrefix5 = words[0] === 0 && words[1] === 0 && words[2] === 0 && words[3] === 0 && words[4] === 0
    const isUnspecified = allZeroPrefix5 && words[5] === 0 && words[6] === 0 && words[7] === 0
    const isLoopback = allZeroPrefix5 && words[5] === 0 && words[6] === 0 && words[7] === 1
    if (isUnspecified || isLoopback) return true

    // IPv4-mapped IPv6 (::ffff:0:0/96) dan IPv4-translated / NAT64 well-known prefix (64:ff9b::/96)
    const isIpv4Mapped = allZeroPrefix5 && words[5] === 0xffff
    const isIpv4Compatible = allZeroPrefix5 && words[5] === 0 && (words[6] !== 0 || words[7] > 1)
    const isNat64WellKnown =
      words[0] === 0x0064 &&
      words[1] === 0xff9b &&
      words[2] === 0 &&
      words[3] === 0 &&
      words[4] === 0 &&
      words[5] === 0
    if (isIpv4Mapped || isIpv4Compatible || isNat64WellKnown) {
      const a = (words[6] >> 8) & 0xff
      const b = words[6] & 0xff
      const c = (words[7] >> 8) & 0xff
      const d = words[7] & 0xff
      return isPrivateIpv4Octets(a, b, c, d)
    }

    // Unique Local Address fc00::/7, Link-local fe80::/10, Multicast ff00::/8
    if ((words[0] & 0xfe00) === 0xfc00) return true
    if ((words[0] & 0xffc0) === 0xfe80) return true
    if ((words[0] & 0xff00) === 0xff00) return true
  }

  return false
}

/**
 * Memastikan URL eksternal untuk registry / paket ACP strictly HTTPS publik
 * (menolak HTTP, file, kredensial tertanam, loopback, IP privat, dan IPv4-mapped IPv6).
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

async function assertPublicDnsResolution(urlStr, label, resolveHost) {
  const parsed = new URL(urlStr)
  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(cleanHost)) {
    if (isPrivateOrLoopbackHost(cleanHost)) {
      throw new Error(`${label} tidak boleh mengarah ke alamat IP lokal atau privat.`)
    }
    return
  }

  const resolver =
    typeof resolveHost === 'function'
      ? resolveHost
      : async (host) => dns.lookup(host, { all: true, verbatim: true })

  let records
  try {
    records = await resolver(cleanHost)
  } catch {
    // Jika resolver lokal gagal (mis. di balik proxy korporat), tetap lanjutkan ke httpFetch
    // selama hostname sudah lolos assertSafeHttpsUrl.
    return
  }
  if (!Array.isArray(records) || records.length === 0) return
  for (const rec of records) {
    const ip = typeof rec === 'string' ? rec : rec?.address
    if (ip && isPrivateOrLoopbackHost(ip)) {
      throw new Error(`${label} mengarah ke alamat IP lokal/privat yang diblokir.`)
    }
  }
}

/**
 * Melakukan HTTP fetch HTTPS dengan `redirect: 'manual'` dan memvalidasi setiap hop redirect
 * terhadap SSRF (HTTPS publik, blokir IP privat & `::ffff:`, plus pengecekan DNS).
 */
export async function fetchSafeHttpsWithRedirects(
  httpFetch,
  initialUrl,
  { signal, headers = {}, maxRedirects = 5, label = 'URL', resolveHost = null } = {}
) {
  let currentUrl = assertSafeHttpsUrl(initialUrl, label)

  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertPublicDnsResolution(currentUrl, label, resolveHost)
    const res = await httpFetch(currentUrl, {
      signal,
      redirect: 'manual',
      headers
    })

    if (REDIRECT_STATUS_CODES.has(res.status)) {
      const location = res.headers?.get?.('location') || ''
      try {
        await res.body?.cancel?.()
      } catch {
        // Abaikan error pembuangan body redirect
      }
      if (!location) {
        throw new Error(`${label} mengembalikan redirect tanpa tujuan Location.`)
      }
      if (hop === maxRedirects) {
        throw new Error(`${label} melebihi batas maksimum pengalihan (redirect).`)
      }
      let nextUrl
      try {
        nextUrl = new URL(location, currentUrl).toString()
      } catch {
        throw new Error(`${label} mengarah ke URL redirect yang tidak valid.`)
      }
      currentUrl = assertSafeHttpsUrl(nextUrl, `URL redirect ${label}`)
      continue
    }

    if (res.url) {
      assertSafeHttpsUrl(res.url, `URL tujuan ${label}`)
    }
    return res
  }

  throw new Error(`${label} melebihi batas maksimum pengalihan (redirect).`)
}

/**
 * Menyaring variabel lingkungan yang berasal dari manifest registry atau konfigurasi agen ACP
 * agar tidak bisa melakukan hijacking loader/runtime (NODE_OPTIONS, LD_PRELOAD, PATH, COMSPEC, dsb.).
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

  throw new Error(
    cleanTool === 'npx'
      ? 'Runtime Node.js / npx-cli.js tidak ditemukan di PATH sistem. Pasang Node.js terlebih dahulu agar agen ACP dapat dijalankan secara aman.'
      : 'Executable uvx.exe tidak ditemukan di PATH sistem. Pasang uv terlebih dahulu agar agen ACP dapat dijalankan secara aman.'
  )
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
            'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::OpenRead($env:SILICON_ARCHIVE_PATH); try { $z.Entries | ForEach-Object { $_.FullName } } finally { $z.Dispose() }'
          ],
          {
            timeout: 30000,
            windowsHide: true,
            maxBuffer: 16 * 1024 * 1024,
            env: { ...process.env, SILICON_ARCHIVE_PATH: archivePath }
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

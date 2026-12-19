const SHELL_METACHAR_RE = /[;&|`$<>()\r\n\0]/
const MAX_FLAG_TOKENS = 16
const MAX_FLAG_TOKEN_LEN = 64

export const LANGUAGE_EXECUTION_SCHEMAS = Object.freeze({
  cpp: Object.freeze({
    compiled: true,
    standards: Object.freeze(['c++11', 'c++14', 'c++17', 'c++20', 'c++23']),
    defaultStandard: 'c++17',
    optimizations: Object.freeze(['-O0', '-O1', '-O2', '-O3']),
    defaultOptimization: '-O2',
    supportsStaticLink: true
  }),
  c: Object.freeze({
    compiled: true,
    standards: Object.freeze(['c99', 'c11', 'c17', 'c23']),
    defaultStandard: 'c17',
    optimizations: Object.freeze(['-O0', '-O1', '-O2', '-O3']),
    defaultOptimization: '-O2',
    supportsStaticLink: true
  }),
  java: Object.freeze({
    compiled: true,
    standards: Object.freeze(['default', '11', '17', '21']),
    defaultStandard: 'default',
    optimizations: Object.freeze([]),
    defaultOptimization: '',
    supportsStaticLink: false
  }),
  rust: Object.freeze({
    compiled: true,
    standards: Object.freeze(['2018', '2021', '2024']),
    defaultStandard: '2021',
    optimizations: Object.freeze(['0', '1', '2', '3']),
    defaultOptimization: '2',
    supportsStaticLink: false
  }),
  go: Object.freeze({
    compiled: true,
    standards: Object.freeze([]),
    defaultStandard: '',
    optimizations: Object.freeze([]),
    defaultOptimization: '',
    supportsStaticLink: false
  }),
  python: Object.freeze({
    compiled: false,
    standards: Object.freeze([]),
    defaultStandard: '',
    optimizations: Object.freeze([]),
    defaultOptimization: '',
    supportsStaticLink: false
  }),
  javascript: Object.freeze({
    compiled: false,
    standards: Object.freeze([]),
    defaultStandard: '',
    optimizations: Object.freeze([]),
    defaultOptimization: '',
    supportsStaticLink: false
  }),
  typescript: Object.freeze({
    compiled: false,
    standards: Object.freeze([]),
    defaultStandard: '',
    optimizations: Object.freeze([]),
    defaultOptimization: '',
    supportsStaticLink: false
  })
})

export function getDefaultLanguageExecution(toolId, platform = process.platform) {
  const schema = LANGUAGE_EXECUTION_SCHEMAS[toolId]
  if (!schema) return null

  const defaults = {
    runFlags: ''
  }
  if (schema.compiled) {
    defaults.compileFlags = ''
  }
  if (schema.standards.length > 0) {
    defaults.standard = schema.defaultStandard
  }
  if (schema.optimizations.length > 0) {
    defaults.optimization = schema.defaultOptimization
  }
  if (schema.supportsStaticLink) {
    defaults.staticLink = platform === 'win32'
  }
  return defaults
}

export function sanitizeCliArgTokens(rawArgs = '') {
  let rawTokens = []
  if (Array.isArray(rawArgs)) {
    rawTokens = rawArgs.map((token) => String(token ?? '').trim()).filter(Boolean)
  } else if (typeof rawArgs === 'string') {
    rawTokens = rawArgs
      .trim()
      .split(/\s+/)
      .map((token) => token.trim())
      .filter(Boolean)
  }

  return rawTokens
    .filter((token) => token.length <= MAX_FLAG_TOKEN_LEN && !SHELL_METACHAR_RE.test(token))
    .slice(0, MAX_FLAG_TOKENS)
}

export function sanitizeCliFlagString(rawArgs = '') {
  return sanitizeCliArgTokens(rawArgs).join(' ')
}

export function sanitizeLanguageExecution(toolId, rawExecution, platform = process.platform) {
  const schema = LANGUAGE_EXECUTION_SCHEMAS[toolId]
  if (!schema || !rawExecution || typeof rawExecution !== 'object' || Array.isArray(rawExecution)) {
    return null
  }

  const defaults = getDefaultLanguageExecution(toolId, platform)
  const sanitized = {}
  let hasNonDefault = false

  if (schema.standards.length > 0 && rawExecution.standard !== undefined) {
    const candidate = String(rawExecution.standard || '').trim()
    if (schema.standards.includes(candidate)) {
      sanitized.standard = candidate
      if (candidate !== defaults.standard) hasNonDefault = true
    }
  }

  if (schema.optimizations.length > 0 && rawExecution.optimization !== undefined) {
    const candidate = String(rawExecution.optimization || '').trim()
    if (schema.optimizations.includes(candidate)) {
      sanitized.optimization = candidate
      if (candidate !== defaults.optimization) hasNonDefault = true
    }
  }

  if (schema.supportsStaticLink && typeof rawExecution.staticLink === 'boolean') {
    sanitized.staticLink = rawExecution.staticLink
    if (rawExecution.staticLink !== defaults.staticLink) hasNonDefault = true
  }

  if (schema.compiled && rawExecution.compileFlags !== undefined) {
    const cleanCompileFlags = sanitizeCliFlagString(rawExecution.compileFlags)
    if (cleanCompileFlags) {
      sanitized.compileFlags = cleanCompileFlags
      hasNonDefault = true
    }
  }

  if (rawExecution.runFlags !== undefined) {
    const cleanRunFlags = sanitizeCliFlagString(rawExecution.runFlags)
    if (cleanRunFlags) {
      sanitized.runFlags = cleanRunFlags
      hasNonDefault = true
    }
  }

  return hasNonDefault ? sanitized : null
}

export function resolveEffectiveLanguageExecution(
  toolId,
  rawExecution = null,
  platform = process.platform
) {
  const defaults = getDefaultLanguageExecution(toolId, platform)
  if (!defaults) return null
  const custom = sanitizeLanguageExecution(toolId, rawExecution, platform)
  return custom ? { ...defaults, ...custom } : { ...defaults }
}

export function resolveCompileFilesForLanguage(language, fileRecords = []) {
  const key = String(language || '').trim().toLowerCase()
  const isMatch = (name) => {
    const lower = String(name || '').toLowerCase()
    if (key === 'c++' || key === 'cpp') return /\.(cpp|cc|cxx)$/.test(lower)
    if (key === 'c') return lower.endsWith('.c')
    if (key === 'java') return lower.endsWith('.java')
    if (key === 'go') return lower.endsWith('.go') && !lower.endsWith('_test.go')
    return false
  }
  const matched = fileRecords.filter((rec) => isMatch(rec.name)).map((rec) => rec.abs)
  return matched.length > 0 ? matched : null
}

export function normalizeFilesOverrideMap(filesOverride) {
  if (!filesOverride) return null
  if (Array.isArray(filesOverride)) {
    const map = {}
    for (const entry of filesOverride) {
      if (entry && typeof entry === 'object' && entry.name) {
        map[entry.name] = String(entry.content ?? '')
      }
    }
    return map
  }
  if (typeof filesOverride === 'object') {
    return filesOverride
  }
  return null
}

export function buildLanguageExecutionPlan({
  toolId,
  command,
  prefixArgs = [],
  javaRunCommand = 'java',
  solutionAbs,
  compileFiles = null,
  solutionDir,
  outBin,
  execution = null,
  platform = process.platform
}) {
  const effective = resolveEffectiveLanguageExecution(toolId, execution, platform)
  if (!effective) return null

  const extraCompileFlags = sanitizeCliArgTokens(effective.compileFlags || '')
  const extraRunFlags = sanitizeCliArgTokens(effective.runFlags || '')
  const targetSources =
    Array.isArray(compileFiles) && compileFiles.length > 0 ? compileFiles : [solutionAbs]

  if (toolId === 'python' || toolId === 'javascript' || toolId === 'typescript') {
    return {
      compileCmd: null,
      compileArgs: [],
      runCmd: command,
      runArgs: [...(prefixArgs || []), ...extraRunFlags, solutionAbs]
    }
  }

  if (toolId === 'cpp') {
    const compileArgs = [`-std=${effective.standard}`, effective.optimization]
    if (effective.staticLink && !extraCompileFlags.includes('-static')) {
      compileArgs.push('-static')
    }
    compileArgs.push(...extraCompileFlags, ...targetSources, '-o', outBin)
    return {
      compileCmd: command,
      compileArgs,
      runCmd: outBin,
      runArgs: extraRunFlags
    }
  }

  if (toolId === 'c') {
    const compileArgs = [`-std=${effective.standard}`, effective.optimization]
    if (effective.staticLink && !extraCompileFlags.includes('-static')) {
      compileArgs.push('-static')
    }
    compileArgs.push(...extraCompileFlags, ...targetSources, '-o', outBin)
    return {
      compileCmd: command,
      compileArgs,
      runCmd: outBin,
      runArgs: extraRunFlags
    }
  }

  if (toolId === 'go') {
    return {
      compileCmd: command,
      compileArgs: ['build', ...extraCompileFlags, '-o', outBin, ...targetSources],
      runCmd: outBin,
      runArgs: extraRunFlags
    }
  }

  if (toolId === 'java') {
    const compileArgs = []
    if (effective.standard && effective.standard !== 'default') {
      compileArgs.push('--release', effective.standard)
    }
    compileArgs.push(...extraCompileFlags, ...targetSources)
    const entryBase = String(solutionAbs || '')
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .replace(/\.java$/i, '')
    const mainClass = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(entryBase) ? entryBase : 'Main'
    return {
      compileCmd: command,
      compileArgs,
      runCmd: javaRunCommand,
      runArgs: [...extraRunFlags, '-cp', solutionDir, mainClass]
    }
  }

  if (toolId === 'rust') {
    const compileArgs = [
      '--edition',
      effective.standard,
      '-C',
      `opt-level=${effective.optimization}`,
      ...extraCompileFlags,
      solutionAbs,
      '-o',
      outBin
    ]
    return {
      compileCmd: command,
      compileArgs,
      runCmd: outBin,
      runArgs: extraRunFlags
    }
  }

  return null
}

const WINDOWS_LOADER_EXIT_CODES = Object.freeze({
  3221225785: {
    codeHex: '0xC0000139',
    title: 'Entry Point Pustaka Dinamis (DLL) Tidak Ditemukan',
    message:
      'Program gagal dijalankan oleh sistem operasi karena konflik versi DLL runtime (misalnya libstdc++-6.dll / libgcc pada MinGW). Ini bukan kesalahan pada kode solusi.',
    suggestion:
      'Aktifkan opsi Link Statis (-static) pada Setelan Bahasa & CLI untuk C/C++ agar binary tidak bergantung pada DLL eksternal.'
  },
  3221225781: {
    codeHex: '0xC0000135',
    title: 'Pustaka Dinamis (DLL) Tidak Ditemukan',
    message:
      'Program gagal dijalankan oleh sistem operasi karena file DLL runtime yang dibutuhkan tidak ditemukan di PATH. Ini bukan kesalahan pada kode solusi.',
    suggestion:
      'Aktifkan opsi Link Statis (-static) pada Setelan Bahasa & CLI atau pastikan folder bin compiler terdaftar di PATH.'
  },
  3221225794: {
    codeHex: '0xC0000142',
    title: 'Inisialisasi DLL Gagal',
    message:
      'Sistem operasi gagal menginisialisasi pustaka dinamis saat menjalankan binary. Ini merupakan masalah lingkungan eksekusi, bukan kesalahan kode solusi.',
    suggestion:
      'Aktifkan opsi Link Statis (-static) pada Setelan Bahasa & CLI atau periksa instalasi compiler.'
  },
  3221225595: {
    codeHex: '0xC000007B',
    title: 'Format Binary / Arsitektur DLL Tidak Cocok',
    message:
      'Terjadi ketidakcocokan arsitektur 32-bit/64-bit antara binary hasil kompilasi dan DLL di sistem. Ini bukan kesalahan pada kode solusi.',
    suggestion:
      'Aktifkan opsi Link Statis (-static) atau pilih compiler yang sesuai di Setelan Bahasa & CLI.'
  }
})

export function diagnoseExecutionEnvironmentError({
  exitCode,
  stdout = '',
  stderr = '',
  timedOut = false,
  platform = process.platform
}) {
  if (timedOut || exitCode === 0 || exitCode === null || exitCode === undefined) {
    return null
  }

  const numericCode = Number(exitCode)
  const unsignedCode = Number.isInteger(numericCode) ? numericCode >>> 0 : null

  if (platform === 'win32' && unsignedCode !== null && WINDOWS_LOADER_EXIT_CODES[unsignedCode]) {
    const info = WINDOWS_LOADER_EXIT_CODES[unsignedCode]
    return {
      isEnvironmentError: true,
      exitCode: unsignedCode,
      codeHex: info.codeHex,
      title: info.title,
      message: info.message,
      suggestion: info.suggestion
    }
  }

  const stderrText = String(stderr || '')
  const hasSharedLibFailure =
    /error while loading shared libraries|cannot open shared object file|dyld:\s*Library not loaded/i.test(
      stderrText
    )
  if (hasSharedLibFailure && !String(stdout || '').trim()) {
    return {
      isEnvironmentError: true,
      exitCode: numericCode,
      codeHex: null,
      title: 'Pustaka Shared Library Tidak Ditemukan',
      message:
        'Program gagal dimulai karena sistem operasi tidak dapat memuat pustaka dinamis yang dibutuhkan. Ini merupakan masalah lingkungan eksekusi, bukan kesalahan kode solusi.',
      suggestion:
        'Periksa konfigurasi compiler atau flag link statis pada Setelan Bahasa & CLI.'
    }
  }

  return null
}

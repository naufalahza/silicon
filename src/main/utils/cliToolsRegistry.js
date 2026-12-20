import { sanitizeLanguageExecution } from './codingRunnerConfig.js'

const SHELL_METACHAR_RE = /[;&|`$<>()\r\n\0]/
const CUSTOM_TOOL_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/
const SAFE_PROBE_ARG_RE =
  /^(?:--version|-v|-V|-version|--short-version|version|-3|-2|--help|-h|help|--list|--info|info)$/
const BLOCKED_CLI_INTERPRETERS = new Set([
  'cmd',
  'powershell',
  'pwsh',
  'mshta',
  'wscript',
  'cscript',
  'rundll32',
  'regsvr32',
  'certutil',
  'bitsadmin',
  'msiexec',
  'reg',
  'sc',
  'schtasks',
  'wmic',
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'wsl'
])

function extractExecutableBaseName(command = '') {
  return String(command || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.(?:exe|cmd|bat|com|ps1|vbs|js|msi|scr)$/i, '')
}

export const BUILT_IN_CLI_TOOLS = Object.freeze([
  {
    id: 'python',
    name: 'Python',
    category: 'language',
    iconKey: 'python',
    description: 'Interpreter Python untuk menjalankan latihan coding Python.',
    defaultCandidates: {
      win32: [
        { command: 'python', args: [], probeArgs: ['--version'] },
        { command: 'py', args: ['-3'], probeArgs: ['-3', '--version'] },
        { command: 'python3', args: [], probeArgs: ['--version'] }
      ],
      default: [
        { command: 'python3', args: [], probeArgs: ['--version'] },
        { command: 'python', args: [], probeArgs: ['--version'] }
      ]
    }
  },
  {
    id: 'javascript',
    name: 'JavaScript (Node.js)',
    category: 'language',
    iconKey: 'javascript',
    description: 'Runtime Node.js untuk menjalankan latihan coding JavaScript.',
    defaultCandidates: {
      default: [{ command: 'node', args: [], probeArgs: ['--version'] }]
    }
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    category: 'language',
    iconKey: 'typescript',
    description: 'Runtime TypeScript (Node.js strip-types, Bun, atau Deno).',
    defaultCandidates: {
      default: [
        { command: 'node', args: ['--experimental-strip-types'], probeArgs: ['--version'] },
        { command: 'bun', args: [], probeArgs: ['--version'] },
        { command: 'deno', args: ['run'], probeArgs: ['--version'] }
      ]
    }
  },
  {
    id: 'c',
    name: 'C',
    category: 'language',
    iconKey: 'c',
    description: 'Compiler bahasa C (GCC atau Clang) untuk kompilasi latihan coding C.',
    defaultCandidates: {
      default: [
        { command: 'gcc', args: [], probeArgs: ['--version'] },
        { command: 'clang', args: [], probeArgs: ['--version'] },
        { command: 'cc', args: [], probeArgs: ['--version'] }
      ]
    }
  },
  {
    id: 'cpp',
    name: 'C++',
    category: 'language',
    iconKey: 'cpp',
    description: 'Compiler bahasa C++ (G++ atau Clang++) untuk kompilasi latihan coding C++.',
    defaultCandidates: {
      default: [
        { command: 'g++', args: [], probeArgs: ['--version'] },
        { command: 'clang++', args: [], probeArgs: ['--version'] }
      ]
    }
  },
  {
    id: 'go',
    name: 'Go',
    category: 'language',
    iconKey: 'go',
    description: 'Compiler Go untuk membangun dan menjalankan latihan coding Go.',
    defaultCandidates: {
      default: [{ command: 'go', args: [], probeArgs: ['version'] }]
    }
  },
  {
    id: 'java',
    name: 'Java (JDK)',
    category: 'language',
    iconKey: 'java',
    description: 'Java Development Kit (javac & java) untuk kompilasi dan eksekusi Java.',
    defaultCandidates: {
      default: [{ command: 'javac', args: [], probeArgs: ['-version'] }]
    }
  },
  {
    id: 'rust',
    name: 'Rust',
    category: 'language',
    iconKey: 'rust',
    description: 'Compiler Rust (rustc) untuk kompilasi latihan coding Rust.',
    defaultCandidates: {
      default: [{ command: 'rustc', args: [], probeArgs: ['--version'] }]
    }
  },
  {
    id: 'git',
    name: 'Git',
    category: 'cli',
    iconKey: 'git',
    description: 'Sistem kontrol versi Git untuk proyek dan latihan CLI.',
    defaultCandidates: {
      default: [{ command: 'git', args: [], probeArgs: ['--version'] }]
    }
  },
  {
    id: 'npm',
    name: 'npm / npx',
    category: 'cli',
    iconKey: 'npm',
    description: 'Package manager Node.js dan runner npx untuk paket CLI serta agen eksternal.',
    defaultCandidates: {
      default: [{ command: 'npm', args: [], probeArgs: ['--version'] }]
    }
  },
  {
    id: 'uv',
    name: 'uv / uvx',
    category: 'cli',
    iconKey: 'uv',
    description: 'Runner dan pengelola paket Python cepat untuk utilitas CLI dan agen berbasis uvx.',
    defaultCandidates: {
      default: [
        { command: 'uv', args: [], probeArgs: ['--version'] },
        { command: 'uvx', args: [], probeArgs: ['--version'] }
      ]
    }
  },
  {
    id: 'docker',
    name: 'Docker',
    category: 'cli',
    iconKey: 'docker',
    description: 'Container engine Docker untuk simulasi lingkungan dan proyek pengembangan.',
    defaultCandidates: {
      default: [{ command: 'docker', args: [], probeArgs: ['--version'] }]
    }
  }
])

const BUILT_IN_TOOL_MAP = new Map(BUILT_IN_CLI_TOOLS.map((tool) => [tool.id, tool]))

const LANGUAGE_TO_TOOL_ID = Object.freeze({
  python: 'python',
  py: 'python',
  javascript: 'javascript',
  js: 'javascript',
  typescript: 'typescript',
  ts: 'typescript',
  c: 'c',
  'c++': 'cpp',
  cpp: 'cpp',
  cplusplus: 'cpp',
  go: 'go',
  golang: 'go',
  java: 'java',
  rust: 'rust',
  rs: 'rust'
})

export const DEFAULT_CLI_TOOLS_SETTINGS = Object.freeze({
  overrides: Object.freeze({}),
  customTools: Object.freeze([])
})

export function getBuiltInCliTool(toolId) {
  return BUILT_IN_TOOL_MAP.get(String(toolId || '').trim().toLowerCase()) || null
}

export function normalizeToolIdForLanguage(language = '') {
  const key = String(language || '').trim().toLowerCase()
  return LANGUAGE_TO_TOOL_ID[key] || null
}

export function sanitizeCliCommand(rawCommand = '') {
  if (typeof rawCommand !== 'string') return ''
  const trimmed = rawCommand.trim()
  if (!trimmed || trimmed.length > 512) return ''
  if (SHELL_METACHAR_RE.test(trimmed)) return ''
  const baseName = extractExecutableBaseName(trimmed)
  if (!baseName || BLOCKED_CLI_INTERPRETERS.has(baseName)) return ''
  return trimmed
}

export function sanitizeProbeArgs(rawArgs, fallback = ['--version']) {
  let tokens = []
  if (Array.isArray(rawArgs)) {
    tokens = rawArgs.map((item) => String(item ?? '').trim()).filter(Boolean)
  } else if (typeof rawArgs === 'string') {
    tokens = rawArgs
      .trim()
      .split(/\s+/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  const safeTokens = tokens
    .filter((token) => token.length <= 32 && !SHELL_METACHAR_RE.test(token) && SAFE_PROBE_ARG_RE.test(token))
    .slice(0, 3)
  return safeTokens.length > 0 ? safeTokens : [...fallback]
}

export function sanitizeCustomToolId(rawId = '', fallbackName = '') {
  const candidate = String(rawId || '')
    .trim()
    .toLowerCase()
  if (CUSTOM_TOOL_ID_RE.test(candidate) && !BUILT_IN_TOOL_MAP.has(candidate)) {
    return candidate
  }
  const slug = String(fallbackName || 'tool')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  const base = slug ? `custom-${slug}` : 'custom-tool'
  return CUSTOM_TOOL_ID_RE.test(base) ? base : 'custom-tool'
}

export function sanitizeCliToolsSettings(raw = {}) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const rawOverrides =
    input.overrides && typeof input.overrides === 'object' && !Array.isArray(input.overrides)
      ? input.overrides
      : {}

  const overrides = {}
  for (const tool of BUILT_IN_CLI_TOOLS) {
    const entry = rawOverrides[tool.id]
    if (!entry || typeof entry !== 'object') continue
    const enabled = entry.enabled !== false
    const command = sanitizeCliCommand(entry.command || '')
    const execution =
      tool.category === 'language' ? sanitizeLanguageExecution(tool.id, entry.execution) : null
    if (!enabled || command || execution) {
      overrides[tool.id] = execution ? { enabled, command, execution } : { enabled, command }
    }
  }

  const rawCustomTools = Array.isArray(input.customTools) ? input.customTools : []
  const seenCustomIds = new Set()
  const customTools = []

  for (const rawItem of rawCustomTools) {
    if (!rawItem || typeof rawItem !== 'object') continue
    const name = String(rawItem.name || '').trim().slice(0, 64)
    const command = sanitizeCliCommand(rawItem.command || '')
    if (!name || !command) continue

    let id = sanitizeCustomToolId(rawItem.id, name)
    let suffix = 2
    while (seenCustomIds.has(id) || BUILT_IN_TOOL_MAP.has(id)) {
      id = `${sanitizeCustomToolId('', name).slice(0, 42)}-${suffix++}`
    }
    seenCustomIds.add(id)

    customTools.push({
      id,
      name,
      command,
      probeArgs: sanitizeProbeArgs(rawItem.probeArgs, ['--version']),
      enabled: rawItem.enabled !== false,
      description: String(rawItem.description || '').trim().slice(0, 160)
    })

    if (customTools.length >= 30) break
  }

  return { overrides, customTools }
}

export function getDefaultCandidatesForTool(toolDef, platform = process.platform) {
  if (!toolDef?.defaultCandidates) return []
  const platformList = toolDef.defaultCandidates[platform]
  const list = Array.isArray(platformList) ? platformList : toolDef.defaultCandidates.default || []
  return list.map((item) => ({
    command: item.command,
    args: Array.isArray(item.args) ? [...item.args] : [],
    probeArgs: Array.isArray(item.probeArgs) ? [...item.probeArgs] : ['--version'],
    isCustom: false
  }))
}

export function buildCustomCommandCandidate(toolId, customCommand) {
  const cleanCommand = sanitizeCliCommand(customCommand)
  if (!cleanCommand) return null

  const baseName = cleanCommand
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .toLowerCase()
    .replace(/\.exe$|\.cmd$|\.bat$/i, '')

  if (toolId === 'python' && baseName === 'py') {
    return { command: cleanCommand, args: ['-3'], probeArgs: ['-3', '--version'], isCustom: true }
  }
  if (toolId === 'typescript') {
    if (baseName === 'node') {
      return {
        command: cleanCommand,
        args: ['--experimental-strip-types'],
        probeArgs: ['--version'],
        isCustom: true
      }
    }
    if (baseName === 'deno') {
      return { command: cleanCommand, args: ['run'], probeArgs: ['--version'], isCustom: true }
    }
    return { command: cleanCommand, args: [], probeArgs: ['--version'], isCustom: true }
  }
  if (toolId === 'go') {
    return { command: cleanCommand, args: [], probeArgs: ['version'], isCustom: true }
  }
  if (toolId === 'java') {
    return { command: cleanCommand, args: [], probeArgs: ['-version'], isCustom: true }
  }
  return { command: cleanCommand, args: [], probeArgs: ['--version'], isCustom: true }
}

export function resolveEffectiveCandidates(toolDef, override = null, platform = process.platform) {
  const customCommand = sanitizeCliCommand(override?.command || '')
  if (customCommand) {
    const customCandidate = buildCustomCommandCandidate(toolDef.id, customCommand)
    return customCandidate ? [customCandidate] : []
  }
  return getDefaultCandidatesForTool(toolDef, platform)
}

export function parseVersionSummary(stdout = '', stderr = '') {
  const combined = `${String(stdout || '')}\n${String(stderr || '')}`
  const lines = combined
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length === 0) return ''
  const firstLine = lines[0]
  return firstLine.length > 96 ? `${firstLine.slice(0, 93)}...` : firstLine
}

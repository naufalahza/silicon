import { app } from 'electron'
import { relative, sep } from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { spawn } from 'child_process'
import { resolveSafeWorkspacePath, resolveSafeSubpathSync } from '../utils/pathGuard.js'
import {
  sanitizeRegistryEnv,
  assertSafeCliArgs,
  resolveWindowsCliInvocationSync
} from '../utils/acpSecurity.js'
import { isRegisteredMcpTool } from '../acpMcpBridge.js'
import { withFileLock, writeFileAtomic } from '../utils/atomicFile.js'
import { AcpError, decryptCustomEnvMap, generateId } from './acpAgentStore.js'

export function extractAuthUrlFromText(text) {
  if (!text) return null
  const matches = String(text).match(/https?:\/\/[^\s"'<>)\]]+/gi)
  if (!matches || matches.length === 0) return null
  const preferred = matches.find((u) =>
    /accounts\.google\.com|oauth|auth|login|antigravity|googleapis/i.test(u)
  )
  return (preferred || matches[0]).replace(/[.,;:]+$/, '')
}

export function spawnAcpSubprocess(agentEntry, cwd) {
  const spec = agentEntry.launchSpec
  if (!spec || !spec.command) {
    throw new AcpError(
      `Konfigurasi peluncuran agen "${agentEntry.name}" rusak. Pasang ulang dari ACP Registry.`,
      {
        code: 'INVALID_LAUNCH_SPEC',
        agentName: agentEntry.name,
        needsSettings: true
      }
    )
  }

  const env = {
    ...process.env,
    ...sanitizeRegistryEnv(spec.env),
    ...sanitizeRegistryEnv(decryptCustomEnvMap(agentEntry))
  }

  const spawnOpts = {
    cwd: cwd && existsSync(cwd) ? cwd : app.getPath('home'),
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true
  }

  if (spec.type === 'binary') {
    let safeCommand = spec.command
    if (spec.installDir) {
      safeCommand = resolveSafeSubpathSync(spec.installDir, spec.command, { allowRoot: false })
    }
    if (!existsSync(safeCommand)) {
      throw new AcpError(
        `File binary agen "${agentEntry.name}" tidak ditemukan di disk. Silakan pasang ulang melalui Setelan AI → Agen Eksternal (ACP Registry).`,
        {
          code: 'BINARY_MISSING',
          agentName: agentEntry.name,
          needsSettings: true
        }
      )
    }
    return spawn(safeCommand, assertSafeCliArgs(spec.args || []), spawnOpts)
  }

  const safeRuntime = String(spec.command || '').trim().toLowerCase()
  if (safeRuntime !== 'npx' && safeRuntime !== 'uvx') {
    throw new AcpError(`Runtime peluncuran agen "${agentEntry.name}" tidak diizinkan.`, {
      code: 'INVALID_LAUNCH_SPEC',
      agentName: agentEntry.name,
      needsSettings: true
    })
  }

  const validatedArgs = assertSafeCliArgs(spec.args || [], {
    disallowShellMeta: process.platform === 'win32'
  })

  if (process.platform === 'win32') {
    const invocation = resolveWindowsCliInvocationSync(safeRuntime, validatedArgs)
    return spawn(invocation.file, invocation.args, spawnOpts)
  }

  return spawn(safeRuntime, validatedArgs, spawnOpts)
}

export async function isPathInsideWorkspace(workspacePath, requestedPath) {
  if (!workspacePath || !requestedPath) {
    return { allowed: false, resolved: null, reason: 'Path tidak valid.' }
  }
  try {
    const canonical = await resolveSafeWorkspacePath(workspacePath, requestedPath, {
      allowRoot: false
    })
    const canonicalRoot = await resolveSafeWorkspacePath(workspacePath, workspacePath, {
      allowRoot: true
    })
    const rel = relative(canonicalRoot, canonical).split(sep).join('/')
    return { allowed: true, resolved: canonical, relativePath: rel }
  } catch (err) {
    return {
      allowed: false,
      resolved: null,
      reason: err?.message || 'Akses path di luar workspace tidak diizinkan.'
    }
  }
}

export async function handleAgentReadTextFile(workspacePath, params) {
  const check = await isPathInsideWorkspace(workspacePath, params.path)
  if (!check.allowed) {
    const err = new Error(check.reason || 'Akses file ditolak.')
    err.rpcCode = -32602
    throw err
  }
  if (!existsSync(check.resolved)) {
    const err = new Error(`File tidak ditemukan: ${params.path}`)
    err.rpcCode = -32002
    throw err
  }
  const rawContent = await fs.readFile(check.resolved, 'utf-8')
  if (params.line !== undefined || params.limit !== undefined) {
    const lines = rawContent.split(/\r?\n/)
    const startIdx = Math.max(0, (Number(params.line) || 1) - 1)
    const limitCount = params.limit ? Math.max(1, Number(params.limit)) : lines.length
    return { content: lines.slice(startIdx, startIdx + limitCount).join('\n') }
  }
  return { content: rawContent }
}

export async function handleAgentWriteTextFile(workspacePath, turnCtx, params) {
  const check = await isPathInsideWorkspace(workspacePath, params.path)
  if (!check.allowed) {
    const err = new Error(check.reason || 'Penulisan file di luar workspace ditolak.')
    err.rpcCode = -32602
    throw err
  }
  if (turnCtx?.allowNoteCreation !== true) {
    const err = new Error(
      'Penulisan berkas workspace tidak diizinkan pada konteks sesi ini. Gunakan alat resmi yang tersedia.'
    )
    err.rpcCode = -32602
    throw err
  }
  if (turnCtx?.abortSignal?.aborted) {
    const err = new Error('Penulisan berkas dibatalkan karena respons AI dihentikan oleh pengguna.')
    err.rpcCode = -32000
    throw err
  }
  const runTrackedWrite = async () => {
    await withFileLock(check.resolved, async () => {
      if (turnCtx?.abortSignal?.aborted) {
        const err = new Error('Penulisan berkas dibatalkan karena respons AI dihentikan oleh pengguna.')
        err.rpcCode = -32000
        throw err
      }
      await turnCtx.onBeforeWorkspaceWrite?.(check.resolved)
      if (turnCtx?.abortSignal?.aborted) {
        const err = new Error('Penulisan berkas dibatalkan karena respons AI dihentikan oleh pengguna.')
        err.rpcCode = -32000
        throw err
      }
      await writeFileAtomic(check.resolved, String(params.content ?? ''))
    })
  }
  if (typeof turnCtx.trackWorkspaceWrite === 'function') {
    await turnCtx.trackWorkspaceWrite(runTrackedWrite)
  } else {
    await runTrackedWrite()
  }
  turnCtx.onWorkspaceWrite?.(check.resolved)
  return {}
}

export async function handleAgentPermissionRequest({
  agent,
  clientKey,
  turnCtx,
  params,
  pendingPermissions
}) {
  const options = Array.isArray(params.options) ? params.options : []
  const toolCall = params.toolCall || params.subject || {}
  const mcpMeta = toolCall?._meta?.mcp
  const rawPermTitle = String(params.title || toolCall.title || toolCall.name || '').trim()
  const candidateToolNames = [
    mcpMeta?.tool,
    toolCall.name,
    rawPermTitle,
    rawPermTitle.replace(/^silicon_app[_.:/-]/i, '')
  ]
    .map((n) => String(n || '').trim())
    .filter(Boolean)

  const claimsSiliconMcp =
    mcpMeta?.server === 'silicon_app' ||
    (toolCall?._meta?.is_mcp_tool_call && rawPermTitle.startsWith('silicon_app_'))
  const rawPermLabel =
    `${params.title || ''} ${toolCall.title || ''} ${toolCall.name || ''} ${toolCall.kind || ''}`.toLowerCase()
  const toolKind = String(toolCall.kind || '').toLowerCase()
  const isShellOrExecAction =
    /\b(?:execute|shell|bash|terminal|command|run_command|exec|powershell|cmd)\b/.test(toolKind) ||
    /\b(?:run_shell|execute_command|shell_exec|bash|powershell|cmd\.exe)\b/.test(rawPermLabel)

  const pickExplicitAllowOption = (preferAlways = false) =>
    (preferAlways
      ? options.find((o) => String(o.kind || '').toLowerCase() === 'allow_always') ||
        options.find((o) => String(o.kind || '').toLowerCase() === 'allow_once')
      : options.find((o) => String(o.kind || '').toLowerCase() === 'allow_once') ||
        options.find((o) => String(o.kind || '').toLowerCase() === 'allow_always')) ||
    options.find((o) => String(o.kind || '').toLowerCase().startsWith('allow')) ||
    null

  const isVerifiedSiliconMcpTool =
    !isShellOrExecAction &&
    claimsSiliconMcp &&
    Boolean(turnCtx?.threadId) &&
    candidateToolNames.some((name) => isRegisteredMcpTool(turnCtx.threadId, name))

  if (isVerifiedSiliconMcpTool) {
    const allowOpt = pickExplicitAllowOption(true)
    if (allowOpt) {
      return {
        outcome: {
          outcome: 'selected',
          optionId: String(allowOpt.optionId || allowOpt.id || '')
        }
      }
    }
    return { outcome: { outcome: 'cancelled' } }
  }

  const agentMode = String(turnCtx?.agentMode || 'default').toLowerCase()
  const isEditLikeAction = /\b(?:edit|write|create|save|patch|update|note|roadmap|practice|soal)\b/.test(rawPermLabel)
  const isReadLikeAction = /\b(?:read|list|search|grep|find|glob|view|fetch|web_search)\b/.test(rawPermLabel)

  if (agentMode === 'plan' && (isEditLikeAction || isShellOrExecAction)) {
    return { outcome: { outcome: 'cancelled' } }
  }
  if (
    agentMode === 'auto' ||
    (agentMode === 'accept-edit' && !isShellOrExecAction && (isEditLikeAction || isReadLikeAction))
  ) {
    const allowOpt = pickExplicitAllowOption(false)
    if (allowOpt) {
      return {
        outcome: {
          outcome: 'selected',
          optionId: String(allowOpt.optionId || allowOpt.id || '')
        }
      }
    }
  }

  if (!turnCtx?.onPermissionRequest) {
    return { outcome: { outcome: 'cancelled' } }
  }

  const requestId = generateId('perm')
  const title =
    params.title ||
    toolCall.title ||
    toolCall.name ||
    toolCall.kind ||
    'Agen meminta izin menjalankan tindakan'
  const description =
    params.description ||
    (Array.isArray(toolCall.locations) && toolCall.locations.length > 0
      ? toolCall.locations.map((l) => l.path || l).join(', ')
      : '')

  const permPromise = new Promise((resolvePerm) => {
    pendingPermissions.set(requestId, {
      resolve: resolvePerm,
      clientKey,
      sessionId: params.sessionId || turnCtx.sessionId,
      threadId: turnCtx.threadId
    })
  })

  turnCtx.onPermissionRequest({
    requestId,
    threadId: turnCtx.threadId,
    agentId: agent.id,
    agentName: agent.name,
    title: String(title),
    description: String(description || ''),
    options: options.map((opt) => ({
      optionId: String(opt.optionId || opt.id || ''),
      name: String(opt.name || opt.label || opt.optionId || 'Izinkan'),
      kind: String(opt.kind || 'allow_once')
    }))
  })

  const decision = await permPromise
  if (decision?.outcome === 'selected' && decision?.optionId) {
    return {
      outcome: {
        outcome: 'selected',
        optionId: decision.optionId
      }
    }
  }
  return { outcome: { outcome: 'cancelled' } }
}

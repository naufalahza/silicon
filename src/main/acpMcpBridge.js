import http from 'http'
import crypto from 'crypto'

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_SSE_CLIENTS = 32
const MAX_THREAD_CATALOG_ENTRIES = 64

let sharedServer = null
let sharedPort = 0
let sharedAuthToken = null
let startPromise = null
const TURN_HANDLERS = new Map() // key: threadId -> { tools, onToolCall }
const THREAD_TOOLS_CATALOG = new Map() // key: threadId -> tools[] (tahan lintas-giliran untuk tools/list)
const SSE_CLIENTS = new Set()
const SSE_CLIENTS_BY_THREAD = new Map() // key: threadId -> Set<res>
const SSE_KEEP_ALIVE_TIMERS = new Set()

function getToolNamesSignature(tools = []) {
  return (Array.isArray(tools) ? tools : [])
    .map((t) => String(t?.name || '').trim())
    .filter(Boolean)
    .join(',')
}

function notifyToolsListChanged(threadKey) {
  const clients = SSE_CLIENTS_BY_THREAD.get(threadKey)
  if (!clients || clients.size === 0) return
  const payload = `event: message\ndata: ${JSON.stringify({
    jsonrpc: '2.0',
    method: 'notifications/tools/list_changed'
  })}\n\n`
  for (const res of clients) {
    if (res.writableEnded || res.destroyed) continue
    try {
      res.write(payload)
    } catch {
      // Abaikan stream yang sudah tertutup
    }
  }
}

function sanitizeSessionHeaderValue(rawKey) {
  const safe = String(rawKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128)
  return `silicon_mcp_${safe || 'default'}`
}

function isAllowedHostHeader(hostHeader, port) {
  if (!hostHeader || typeof hostHeader !== 'string' || !port) return false
  return hostHeader.trim().toLowerCase() === `127.0.0.1:${port}`
}

function verifyBearerToken(authHeader, expectedToken) {
  if (!expectedToken || typeof authHeader !== 'string') return false
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  if (!match) return false
  const provided = match[1].trim()
  const providedBuf = Buffer.from(provided, 'utf-8')
  const expectedBuf = Buffer.from(expectedToken, 'utf-8')
  if (providedBuf.length !== expectedBuf.length) return false
  try {
    return crypto.timingSafeEqual(providedBuf, expectedBuf)
  } catch {
    return false
  }
}

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let totalBytes = 0
    let settled = false

    const fail = (err) => {
      if (settled) return
      settled = true
      reject(err)
    }

    req.on('data', (chunk) => {
      if (settled) return
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf-8')
      totalBytes += buf.length
      if (totalBytes > MAX_BODY_BYTES) {
        const err = new Error('Payload terlalu besar')
        err.code = 'PAYLOAD_TOO_LARGE'
        fail(err)
        req.destroy()
        return
      }
      chunks.push(buf)
    })

    req.on('end', () => {
      if (settled) return
      const raw = Buffer.concat(chunks).toString('utf-8')
      if (!raw.trim()) {
        settled = true
        resolve({})
        return
      }
      try {
        settled = true
        resolve(JSON.parse(raw))
      } catch (err) {
        fail(err)
      }
    })

    req.on('error', fail)
  })
}

function writeJsonResponse(res, statusCode, payload, extraHeaders = {}) {
  const body = payload === null ? '' : JSON.stringify(payload)
  res.writeHead(statusCode, {
    ...(payload !== null ? { 'Content-Type': 'application/json' } : {}),
    ...extraHeaders
  })
  res.end(body)
}

function extractThreadKeyFromUrl(reqUrl = '/') {
  try {
    const parsed = new URL(reqUrl, 'http://127.0.0.1')
    const pathname = parsed.pathname || '/'
    if (pathname === '/mcp') {
      return parsed.searchParams.get('thread') || 'default'
    }
    if (pathname.startsWith('/mcp/')) {
      return decodeURIComponent(pathname.slice(5)) || 'default'
    }
    return null
  } catch {
    return null
  }
}

async function handleMcpHttpRequest(req, res) {
  // 1. Tolak seluruh permintaan lintas-origin browser (anti-CSRF & anti-DNS-rebinding)
  if (req.headers?.origin && String(req.headers.origin).trim() !== '') {
    writeJsonResponse(res, 403, { error: 'Forbidden origin' })
    return
  }

  // 2. Pastikan header Host persis cocok dengan loopback listener aktif
  if (!isAllowedHostHeader(req.headers?.host, sharedPort)) {
    writeJsonResponse(res, 403, { error: 'Forbidden host' })
    return
  }

  // 3. Wajib autentikasi Bearer token per-proses dengan constant-time comparison
  if (!verifyBearerToken(req.headers?.authorization, sharedAuthToken)) {
    writeJsonResponse(
      res,
      401,
      { error: 'Unauthorized' },
      { 'WWW-Authenticate': 'Bearer' }
    )
    return
  }

  const threadKey = extractThreadKeyFromUrl(req.url)
  if (!threadKey) {
    res.writeHead(404)
    res.end()
    return
  }

  const sessionHeader = { 'Mcp-Session-Id': sanitizeSessionHeaderValue(threadKey) }

  if (req.method === 'GET') {
    const accept = String(req.headers?.accept || '').toLowerCase()
    if (accept.includes('text/event-stream')) {
      if (SSE_CLIENTS.size >= MAX_SSE_CLIENTS) {
        writeJsonResponse(res, 503, { error: 'Too many active event streams' })
        return
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        ...sessionHeader
      })
      try {
        res.write(': connected\n\n')
      } catch {
        return
      }
      SSE_CLIENTS.add(res)
      if (!SSE_CLIENTS_BY_THREAD.has(threadKey)) {
        SSE_CLIENTS_BY_THREAD.set(threadKey, new Set())
      }
      SSE_CLIENTS_BY_THREAD.get(threadKey).add(res)

      let cleaned = false
      const cleanupSse = () => {
        if (cleaned) return
        cleaned = true
        clearInterval(keepAlive)
        SSE_KEEP_ALIVE_TIMERS.delete(keepAlive)
        SSE_CLIENTS.delete(res)
        const threadSet = SSE_CLIENTS_BY_THREAD.get(threadKey)
        if (threadSet) {
          threadSet.delete(res)
          if (threadSet.size === 0) {
            SSE_CLIENTS_BY_THREAD.delete(threadKey)
          }
        }
      }

      const keepAlive = setInterval(() => {
        if (res.writableEnded || res.destroyed) {
          cleanupSse()
          return
        }
        try {
          res.write(': ping\n\n')
        } catch {
          cleanupSse()
        }
      }, 25000)
      keepAlive.unref?.()
      SSE_KEEP_ALIVE_TIMERS.add(keepAlive)

      req.once('close', cleanupSse)
      req.once('error', cleanupSse)
      res.once('close', cleanupSse)
      res.once('error', cleanupSse)
      return
    }
    res.writeHead(405)
    res.end()
    return
  }

  if (req.method === 'DELETE') {
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method !== 'POST') {
    res.writeHead(405)
    res.end()
    return
  }

  let rpc
  try {
    rpc = await parseJsonBody(req)
  } catch (err) {
    if (err?.code === 'PAYLOAD_TOO_LARGE') {
      if (!res.headersSent && !res.writableEnded) {
        writeJsonResponse(res, 413, {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'Payload too large' }
        })
      }
      return
    }
    writeJsonResponse(res, 400, {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Invalid JSON payload' }
    })
    return
  }

  const method = rpc?.method
  const id = rpc?.id
  const params = rpc?.params || {}

  // Notifications tidak memerlukan body JSON-RPC balikan
  if (id === undefined || id === null) {
    res.writeHead(202, sessionHeader)
    res.end()
    return
  }

  if (method === 'initialize') {
    writeJsonResponse(
      res,
      200,
      {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params.protocolVersion || '2025-11-25',
          capabilities: {
            tools: {
              listChanged: true
            }
          },
          serverInfo: {
            name: 'silicon_app',
            version: '0.1.0'
          }
        }
      },
      sessionHeader
    )
    return
  }

  if (method === 'ping') {
    writeJsonResponse(res, 200, { jsonrpc: '2.0', id, result: {} }, sessionHeader)
    return
  }

  if (method === 'tools/list') {
    const handler = TURN_HANDLERS.get(threadKey)
    const tools = Array.isArray(handler?.tools)
      ? handler.tools
      : Array.isArray(THREAD_TOOLS_CATALOG.get(threadKey))
        ? THREAD_TOOLS_CATALOG.get(threadKey)
        : []
    writeJsonResponse(
      res,
      200,
      {
        jsonrpc: '2.0',
        id,
        result: {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.parameters || { type: 'object', properties: {} }
          }))
        }
      },
      sessionHeader
    )
    return
  }

  if (method === 'tools/call') {
    const handler = TURN_HANDLERS.get(threadKey)
    const toolName = params?.name
    const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {}

    if (!handler || typeof handler.onToolCall !== 'function') {
      writeJsonResponse(
        res,
        200,
        {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: false,
                  error: 'Sesi giliran aplikasi tidak aktif. Hentikan panggilan alat.'
                })
              }
            ]
          }
        },
        sessionHeader
      )
      return
    }

    try {
      const outcome = await handler.onToolCall(toolName, toolArgs)
      writeJsonResponse(
        res,
        200,
        {
          jsonrpc: '2.0',
          id,
          result: {
            ...(outcome?.ok === false ? { isError: true } : {}),
            content: [
              {
                type: 'text',
                text: JSON.stringify(outcome ?? { ok: true })
              }
            ]
          }
        },
        sessionHeader
      )
    } catch (err) {
      writeJsonResponse(
        res,
        200,
        {
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  ok: false,
                  error: err?.message || 'Gagal mengeksekusi alat aplikasi.'
                })
              }
            ]
          }
        },
        sessionHeader
      )
    }
    return
  }

  writeJsonResponse(
    res,
    200,
    {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32601,
        message: `Method "${method}" not supported`
      }
    },
    sessionHeader
  )
}

function buildServerHandle() {
  return {
    port: sharedPort,
    authToken: sharedAuthToken,
    getEndpointUrl: (threadId) =>
      `http://127.0.0.1:${sharedPort}/mcp/${encodeURIComponent(String(threadId || 'default'))}`,
    getAuthHeaders: () => [
      {
        name: 'Authorization',
        value: `Bearer ${sharedAuthToken}`
      }
    ]
  }
}

export async function ensureAcpMcpServer() {
  if (sharedServer && sharedPort > 0 && sharedAuthToken) {
    return buildServerHandle()
  }

  if (startPromise) {
    return await startPromise
  }

  startPromise = new Promise((resolveStart, rejectStart) => {
    const token = crypto.randomBytes(32).toString('hex')
    const server = http.createServer((req, res) => {
      handleMcpHttpRequest(req, res).catch(() => {
        if (!res.headersSent) {
          res.writeHead(500)
          res.end()
        }
      })
    })

    const onBootError = (err) => {
      startPromise = null
      rejectStart(err)
    }
    server.once('error', onBootError)

    server.listen(0, '127.0.0.1', () => {
      server.off('error', onBootError)
      // Cegah uncaughtException jika error socket muncul setelah listen sukses
      server.on('error', () => {})
      const addr = server.address()
      sharedServer = server
      sharedPort = typeof addr === 'object' && addr ? addr.port : 0
      sharedAuthToken = token
      startPromise = null
      resolveStart(buildServerHandle())
    })
  })

  return await startPromise
}

export function registerMcpTurnHandler(threadId, handler) {
  const key = String(threadId || 'default')
  const prevSig = getToolNamesSignature(THREAD_TOOLS_CATALOG.get(key))
  const nextTools = Array.isArray(handler?.tools) ? handler.tools : []
  const nextSig = getToolNamesSignature(nextTools)
  TURN_HANDLERS.set(key, handler)
  THREAD_TOOLS_CATALOG.delete(key)
  THREAD_TOOLS_CATALOG.set(key, nextTools)
  while (THREAD_TOOLS_CATALOG.size > MAX_THREAD_CATALOG_ENTRIES) {
    const oldestKey = THREAD_TOOLS_CATALOG.keys().next().value
    if (oldestKey === undefined) break
    THREAD_TOOLS_CATALOG.delete(oldestKey)
  }
  if (prevSig && nextSig !== prevSig) {
    notifyToolsListChanged(key)
  }
  return handler
}

export function clearMcpThreadCatalog(threadId) {
  const key = String(threadId || 'default')
  THREAD_TOOLS_CATALOG.delete(key)
}

export function unregisterMcpTurnHandler(threadId, expectedHandler = null) {
  const key = String(threadId || 'default')
  if (expectedHandler && TURN_HANDLERS.get(key) !== expectedHandler) {
    return
  }
  TURN_HANDLERS.delete(key)
}

export function isRegisteredMcpTool(threadId, toolName) {
  const key = String(threadId || 'default')
  const handler = TURN_HANDLERS.get(key)
  if (!handler || !Array.isArray(handler.tools)) return false
  const cleanName = String(toolName || '').trim()
  if (!cleanName) return false
  return handler.tools.some((t) => t?.name === cleanName)
}

export function disposeAcpMcpServer() {
  TURN_HANDLERS.clear()
  THREAD_TOOLS_CATALOG.clear()
  SSE_CLIENTS_BY_THREAD.clear()
  startPromise = null
  for (const timer of SSE_KEEP_ALIVE_TIMERS) {
    clearInterval(timer)
  }
  SSE_KEEP_ALIVE_TIMERS.clear()
  for (const res of SSE_CLIENTS) {
    try {
      res.end()
    } catch {
      // Abaikan
    }
  }
  SSE_CLIENTS.clear()
  if (sharedServer) {
    try {
      sharedServer.closeAllConnections?.()
      sharedServer.close()
    } catch {
      // Abaikan
    }
    sharedServer = null
    sharedPort = 0
    sharedAuthToken = null
  }
}

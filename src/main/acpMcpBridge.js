import http from 'http'

let sharedServer = null
let sharedPort = 0
let startPromise = null
const TURN_HANDLERS = new Map() // key: encoded/raw threadId -> { tools, onToolCall }
const SSE_CLIENTS = new Set()

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.setEncoding('utf-8')
    req.on('data', (chunk) => {
      raw += chunk
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload terlalu besar'))
      }
    })
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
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
  const threadKey = extractThreadKeyFromUrl(req.url)
  if (!threadKey) {
    res.writeHead(404)
    res.end()
    return
  }

  const sessionHeader = { 'Mcp-Session-Id': `notebook_mcp_${threadKey}` }

  if (req.method === 'GET') {
    const accept = String(req.headers?.accept || '').toLowerCase()
    if (accept.includes('text/event-stream')) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        ...sessionHeader
      })
      res.write(': connected\n\n')
      SSE_CLIENTS.add(res)
      const keepAlive = setInterval(() => {
        if (!res.writableEnded) {
          res.write(': ping\n\n')
        }
      }, 25000)
      req.on('close', () => {
        clearInterval(keepAlive)
        SSE_CLIENTS.delete(res)
      })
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
  } catch {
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
            tools: {}
          },
          serverInfo: {
            name: 'notebook_app',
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
    const tools = Array.isArray(handler?.tools) ? handler.tools : []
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

export async function ensureAcpMcpServer() {
  if (sharedServer && sharedPort > 0) {
    return {
      port: sharedPort,
      getEndpointUrl: (threadId) =>
        `http://127.0.0.1:${sharedPort}/mcp/${encodeURIComponent(String(threadId || 'default'))}`
    }
  }

  if (startPromise) {
    return await startPromise
  }

  startPromise = new Promise((resolveStart, rejectStart) => {
    const server = http.createServer((req, res) => {
      handleMcpHttpRequest(req, res).catch(() => {
        if (!res.headersSent) {
          res.writeHead(500)
          res.end()
        }
      })
    })

    server.once('error', (err) => {
      startPromise = null
      rejectStart(err)
    })

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      sharedServer = server
      sharedPort = typeof addr === 'object' && addr ? addr.port : 0
      startPromise = null
      resolveStart({
        port: sharedPort,
        getEndpointUrl: (threadId) =>
          `http://127.0.0.1:${sharedPort}/mcp/${encodeURIComponent(String(threadId || 'default'))}`
      })
    })
  })

  return await startPromise
}

export function registerMcpTurnHandler(threadId, handler) {
  const key = String(threadId || 'default')
  TURN_HANDLERS.set(key, handler)
}

export function unregisterMcpTurnHandler(threadId) {
  const key = String(threadId || 'default')
  TURN_HANDLERS.delete(key)
}

export function disposeAcpMcpServer() {
  TURN_HANDLERS.clear()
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
      sharedServer.close()
    } catch {
      // Abaikan
    }
    sharedServer = null
    sharedPort = 0
  }
}

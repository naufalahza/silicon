import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  ensureAcpMcpServer,
  registerMcpTurnHandler,
  unregisterMcpTurnHandler,
  isRegisteredMcpTool,
  disposeAcpMcpServer
} from '../src/main/acpMcpBridge.js'

const ROOT_DIR = resolve(process.cwd())

async function postMcp(server, threadId, rpcBody) {
  const url = server.getEndpointUrl(threadId)
  const headers = Object.fromEntries(server.getAuthHeaders().map((h) => [h.name, h.value]))
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    body: JSON.stringify(rpcBody)
  })
  return {
    status: res.status,
    json: await res.json()
  }
}

test('acpMcpBridge: tools/list returns registered tools during session setup and keeps catalog across turns while tools/call stays fail-closed', async () => {
  const server = await ensureAcpMcpServer()
  const threadId = 'thread_mcp_regression_1'
  const mockTools = [
    {
      name: 'propose_topic_plan',
      description: 'Susun draf roadmap',
      parameters: { type: 'object', properties: { field_name: { type: 'string' } } }
    },
    {
      name: 'create_topic_field',
      description: 'Simpan roadmap ke workspace',
      parameters: { type: 'object', properties: { field_name: { type: 'string' } } }
    },
    {
      name: 'create_practice_soal',
      description: 'Buat latihan soal/coding',
      parameters: { type: 'object', properties: { title: { type: 'string' } } }
    }
  ]

  let calledWith = null
  const handler = registerMcpTurnHandler(threadId, {
    tools: mockTools,
    onToolCall: async (name, args) => {
      calledWith = { name, args }
      return { ok: true, saved: true }
    }
  })

  try {
    const initRes = await postMcp(server, threadId, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' }
    })
    assert.equal(initRes.status, 200)
    assert.equal(initRes.json.result.serverInfo.name, 'silicon_app')
    assert.equal(initRes.json.result.capabilities.tools.listChanged, true)

    const listRes = await postMcp(server, threadId, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {}
    })
    assert.equal(listRes.status, 200)
    const names = listRes.json.result.tools.map((t) => t.name)
    assert.deepEqual(names, ['propose_topic_plan', 'create_topic_field', 'create_practice_soal'])
    assert.equal(isRegisteredMcpTool(threadId, 'propose_topic_plan'), true)

    const callRes = await postMcp(server, threadId, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'create_topic_field',
        arguments: { field_name: 'Dasar Ilmu Komputer' }
      }
    })
    assert.equal(callRes.status, 200)
    assert.equal(callRes.json.result.isError, undefined)
    assert.deepEqual(calledWith, {
      name: 'create_topic_field',
      args: { field_name: 'Dasar Ilmu Komputer' }
    })

    // Setelah giliran berakhir: tools/list tetap mengembalikan katalog alat thread,
    // tetapi tools/call dan isRegisteredMcpTool wajib fail-closed.
    unregisterMcpTurnHandler(threadId, handler)
    assert.equal(isRegisteredMcpTool(threadId, 'propose_topic_plan'), false)

    const listAfterTurn = await postMcp(server, threadId, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
      params: {}
    })
    assert.deepEqual(
      listAfterTurn.json.result.tools.map((t) => t.name),
      ['propose_topic_plan', 'create_topic_field', 'create_practice_soal']
    )

    const callAfterTurn = await postMcp(server, threadId, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'create_topic_field', arguments: {} }
    })
    assert.equal(callAfterTurn.json.result.isError, true)
  } finally {
    unregisterMcpTurnHandler(threadId, handler)
    disposeAcpMcpServer()
  }
})

test('acpService & aiChatService: registerMcpTurnHandler runs before ensureSession and ACP exposes full AI_TOOLS catalog', () => {
  const acpSrc = readFileSync(resolve(ROOT_DIR, 'src/main/acpService.js'), 'utf8')
  const aiChatSrc = readFileSync(resolve(ROOT_DIR, 'src/main/aiChatService.js'), 'utf8')

  const runTurnStart = acpSrc.indexOf('export async function runAcpPromptTurn(')
  assert.ok(runTurnStart > 0)
  const runTurnBody = acpSrc.slice(runTurnStart)
  const registerIdx = runTurnBody.indexOf('registerMcpTurnHandler(')
  const ensureSessionIdx = runTurnBody.indexOf('client.ensureSession(')
  const unregisterIdx = runTurnBody.indexOf('unregisterMcpTurnHandler(')

  assert.ok(registerIdx > 0, 'registerMcpTurnHandler harus dipanggil di runAcpPromptTurn')
  assert.ok(ensureSessionIdx > 0, 'client.ensureSession harus dipanggil di runAcpPromptTurn')
  assert.ok(
    registerIdx < ensureSessionIdx,
    'registerMcpTurnHandler WAJIB dipanggil sebelum client.ensureSession agar tools/list saat session/new tidak kosong'
  )
  assert.ok(unregisterIdx > ensureSessionIdx, 'unregisterMcpTurnHandler harus membersihkan handler di finally')

  assert.match(aiChatSrc, /mcpTools:\s*\[\.\.\.AI_TOOLS\]/)
})

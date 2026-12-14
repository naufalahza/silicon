/**
 * Multi-Provider Direct LLM Adapters (Google Gemini, Anthropic Claude, OpenAI-Compatible, Ollama).
 * Diekstrak dari aiChatService.js agar modular dan mudah diuji terpisah.
 */

import { normalizeThinkingLevelString, resolveGeminiThinkingBudget } from './modelCatalog.js'
import { SYSTEM_PROMPT_DYNAMIC_MARKER } from './systemPromptBuilder.js'
import { safeParseToolArguments } from './roadmapPlanUtils.js'

export class AiServiceError extends Error {
  constructor(message, { code = 'AI_ERROR', provider = '', isRateLimit = false, needsSettings = false } = {}) {
    super(message)
    this.name = 'AiServiceError'
    this.code = code
    this.provider = provider
    this.isRateLimit = isRateLimit
    this.needsSettings = needsSettings
  }
}

function generateCallId() {
  return `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function handleHttpErrorStatus(status, providerLabel, rawBody = '') {
  let detail = ''
  try {
    const parsed = JSON.parse(rawBody)
    detail =
      parsed?.error?.message ||
      parsed?.message ||
      (typeof parsed?.error === 'string' ? parsed.error : '')
  } catch {
    detail = rawBody.slice(0, 220)
  }

  if (status === 401 || status === 403) {
    throw new AiServiceError(
      `Autentikasi ke ${providerLabel} ditolak (${status}). Periksa kembali Kunci API di Setelan → AI → LLM Provider.${detail ? ` (${detail})` : ''}`,
      { code: 'AUTH_ERROR', provider: providerLabel, needsSettings: true }
    )
  }
  if (status === 429) {
    throw new AiServiceError(
      `Batas penggunaan atau kuota API ${providerLabel} tercapai (429). Tunggu beberapa saat atau beralih ke model lain.${detail ? ` (${detail})` : ''}`,
      { code: 'RATE_LIMIT', provider: providerLabel, isRateLimit: true }
    )
  }
  if (status === 404) {
    throw new AiServiceError(
      `Model tidak ditemukan pada layanan ${providerLabel} (404).${detail ? ` (${detail})` : ''}`,
      { code: 'MODEL_NOT_FOUND', provider: providerLabel, needsSettings: true }
    )
  }
  throw new AiServiceError(
    `Layanan ${providerLabel} mengembalikan galat HTTP ${status}.${detail ? ` ${detail}` : ''}`,
    { code: 'HTTP_ERROR', provider: providerLabel }
  )
}

export function sanitizeSchemaForGemini(schema) {
  if (!schema || typeof schema !== 'object') return schema
  const copy = {}
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties') continue
    if (k === 'properties' && v && typeof v === 'object') {
      const nextProps = {}
      for (const [pk, pv] of Object.entries(v)) {
        nextProps[pk] = sanitizeSchemaForGemini(pv)
      }
      copy[k] = nextProps
    } else if (k === 'items' && v && typeof v === 'object') {
      copy[k] = sanitizeSchemaForGemini(v)
    } else {
      copy[k] = v
    }
  }
  return copy
}

export async function callGoogleGemini({
  apiKey,
  apiModel,
  supportsThinkingBudget = true,
  omitTemperature = false,
  thinkingLevel,
  temperature = 0.45,
  systemPrompt,
  llmHistory,
  tools = [],
  signal
}) {
  const contents = []
  let i = 0
  while (i < llmHistory.length) {
    const msg = llmHistory[i]
    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: String(msg.content || '') }]
      })
      i += 1
    } else if (msg.role === 'assistant') {
      const parts = []
      if (msg.content) {
        parts.push({
          text: String(msg.content),
          ...(msg.textThoughtSignature ? { thoughtSignature: msg.textThoughtSignature } : {})
        })
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          parts.push({
            functionCall: {
              name: tc.name,
              args: tc.args || {}
            },
            ...(tc.thoughtSignature ? { thoughtSignature: tc.thoughtSignature } : {})
          })
        }
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts })
      }
      i += 1
    } else if (msg.role === 'tool') {
      const responseParts = []
      while (i < llmHistory.length && llmHistory[i].role === 'tool') {
        const tm = llmHistory[i]
        responseParts.push({
          functionResponse: {
            name: tm.name,
            response: { result: tm.result }
          }
        })
        i += 1
      }
      contents.push({ role: 'user', parts: responseParts })
    } else {
      i += 1
    }
  }

  const generationConfig = {
    maxOutputTokens: 32768
  }
  if (!omitTemperature && Number.isFinite(Number(temperature))) {
    generationConfig.temperature = Math.min(1.5, Math.max(0, Number(temperature)))
  }
  if (supportsThinkingBudget) {
    generationConfig.thinkingConfig = {
      thinkingBudget: resolveGeminiThinkingBudget(thinkingLevel),
      includeThoughts: true
    }
  }

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents,
    ...(Array.isArray(tools) && tools.length > 0
      ? {
          tools: [
            {
              functionDeclarations: tools.map((t) => ({
                name: t.name,
                description: t.description,
                parameters: sanitizeSchemaForGemini(t.parameters)
              }))
            }
          ]
        }
      : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {})
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(apiModel)}:generateContent`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Google Gemini', raw)
  }

  const data = await res.json()
  const candidate = data?.candidates?.[0]
  if (!candidate?.content?.parts) {
    const reason = candidate?.finishReason || 'NO_CONTENT'
    throw new AiServiceError(
      `Google Gemini tidak mengembalikan konten jawaban (${reason}). Silakan coba ulangi permintaan.`,
      { code: 'EMPTY_RESPONSE', provider: 'Google Gemini' }
    )
  }

  const thoughtSegments = []
  const textSegments = []
  const toolCalls = []
  let textThoughtSignature = null

  for (const part of candidate.content.parts) {
    if (part.thought) {
      if (typeof part.text === 'string' && part.text.trim()) {
        thoughtSegments.push(part.text.trim())
      }
      continue
    }
    if (typeof part.text === 'string' && part.text.trim()) {
      textSegments.push(part.text)
      if (part.thoughtSignature) {
        textThoughtSignature = part.thoughtSignature
      }
    }
    if (part.functionCall?.name) {
      const parsed = safeParseToolArguments(part.functionCall.args || {})
      toolCalls.push({
        id: generateCallId(),
        name: part.functionCall.name,
        args: parsed.args,
        ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {})
      })
    }
  }

  const gMeta = data?.usageMetadata
  const gUsage = gMeta
    ? {
        inputTokens: Number(gMeta.promptTokenCount || 0),
        outputTokens: Number(gMeta.candidatesTokenCount || 0) + Number(gMeta.thoughtsTokenCount || 0),
        totalTokens:
          Number(gMeta.totalTokenCount || 0) ||
          Number(gMeta.promptTokenCount || 0) + Number(gMeta.candidatesTokenCount || 0)
      }
    : null

  return {
    content: textSegments.join('\n\n').trim(),
    thoughtText: thoughtSegments.join('\n\n').trim(),
    toolCalls,
    finishReason: String(candidate?.finishReason || ''),
    ...(textThoughtSignature ? { textThoughtSignature } : {}),
    ...(gUsage ? { usage: gUsage } : {})
  }
}

export async function callAnthropic({
  apiKey,
  apiModel,
  supportsAdaptiveEffort = false,
  thinkingLevel,
  temperature = 0.45,
  systemPrompt,
  llmHistory,
  tools = [],
  signal
}) {
  const messages = []
  let i = 0
  while (i < llmHistory.length) {
    const msg = llmHistory[i]
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
      i += 1
    } else if (msg.role === 'assistant') {
      const blocks = []
      if (Array.isArray(msg.thinkingBlocks)) {
        for (const tb of msg.thinkingBlocks) {
          blocks.push(tb)
        }
      }
      if (msg.content) {
        blocks.push({ type: 'text', text: String(msg.content) })
      }
      if (Array.isArray(msg.toolCalls)) {
        for (const tc of msg.toolCalls) {
          blocks.push({
            type: 'tool_use',
            id: tc.id,
            name: tc.name,
            input: tc.args || {}
          })
        }
      }
      if (blocks.length > 0) {
        messages.push({ role: 'assistant', content: blocks })
      }
      i += 1
    } else if (msg.role === 'tool') {
      const blocks = []
      while (i < llmHistory.length && llmHistory[i].role === 'tool') {
        const tm = llmHistory[i]
        blocks.push({
          type: 'tool_result',
          tool_use_id: tm.toolCallId,
          content: JSON.stringify(tm.result ?? {})
        })
        i += 1
      }
      messages.push({ role: 'user', content: blocks })
    } else {
      i += 1
    }
  }

  const systemBlocks = (() => {
    const rawSys = String(systemPrompt || '')
    const markerIdx = rawSys.indexOf(SYSTEM_PROMPT_DYNAMIC_MARKER)
    if (markerIdx > 0) {
      const staticPart = rawSys.slice(0, markerIdx).trim()
      const dynamicPart = rawSys.slice(markerIdx + SYSTEM_PROMPT_DYNAMIC_MARKER.length).trim()
      const blocks = []
      if (staticPart) {
        blocks.push({ type: 'text', text: staticPart, cache_control: { type: 'ephemeral' } })
      }
      if (dynamicPart) {
        blocks.push({ type: 'text', text: dynamicPart })
      }
      return blocks.length > 0 ? blocks : rawSys
    }
    return rawSys
      ? [{ type: 'text', text: rawSys, cache_control: { type: 'ephemeral' } }]
      : ''
  })()

  const anthropicTools = Array.isArray(tools) && tools.length > 0
    ? tools.map((t, idx) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
        ...(idx === tools.length - 1 ? { cache_control: { type: 'ephemeral' } } : {})
      }))
    : null

  const body = {
    model: apiModel,
    max_tokens: 16384,
    ...(Number.isFinite(Number(temperature))
      ? { temperature: Math.min(1, Math.max(0, Number(temperature))) }
      : {}),
    system: systemBlocks,
    ...(anthropicTools ? { tools: anthropicTools } : {}),
    messages,
    ...(supportsAdaptiveEffort
      ? { output_config: { effort: normalizeThinkingLevelString(thinkingLevel) } }
      : {})
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Anthropic Claude', raw)
  }

  const data = await res.json()
  const blocks = Array.isArray(data?.content) ? data.content : []
  const thoughtSegments = []
  const textSegments = []
  const toolCalls = []
  const thinkingBlocks = []

  for (const block of blocks) {
    if (block.type === 'thinking' || block.type === 'redacted_thinking') {
      thinkingBlocks.push(block)
      if (block.type === 'thinking' && typeof block.thinking === 'string' && block.thinking.trim()) {
        thoughtSegments.push(block.thinking.trim())
      }
    } else if (block.type === 'text' && block.text) {
      textSegments.push(block.text)
    } else if (block.type === 'tool_use' && block.name) {
      const parsed = safeParseToolArguments(block.input || {})
      toolCalls.push({
        id: block.id || generateCallId(),
        name: block.name,
        args: parsed.args
      })
    }
  }

  const aUsageMeta = data?.usage
  const aIn = Number(aUsageMeta?.input_tokens || 0)
  const aOut = Number(aUsageMeta?.output_tokens || 0)
  const aUsage = aUsageMeta ? { inputTokens: aIn, outputTokens: aOut, totalTokens: aIn + aOut } : null

  return {
    content: textSegments.join('\n\n').trim(),
    thoughtText: thoughtSegments.join('\n\n').trim(),
    toolCalls,
    finishReason: String(data?.stop_reason || ''),
    ...(thinkingBlocks.length > 0 ? { thinkingBlocks } : {}),
    ...(aUsage ? { usage: aUsage } : {})
  }
}

export async function callOpenAICompatible({
  endpoint,
  apiKey = '',
  apiModel,
  providerLabel,
  temperature = 0.45,
  systemPrompt,
  llmHistory,
  tools = [],
  signal
}) {
  const messages = [{ role: 'system', content: systemPrompt }]

  for (const msg of llmHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
    } else if (msg.role === 'assistant') {
      const entry = {
        role: 'assistant',
        content: msg.content || null
      }
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.args || {})
          }
        }))
      }
      messages.push(entry)
    } else if (msg.role === 'tool') {
      messages.push({
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: JSON.stringify(msg.result ?? {})
      })
    }
  }

  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`
  }

  const isReasoningOnlyModel = /^(?:o1|o3|o4|gpt-5)(?:$|[-_])/i.test(String(apiModel || '').trim())
  const body = {
    model: apiModel,
    messages,
    ...(!isReasoningOnlyModel && Number.isFinite(Number(temperature))
      ? { temperature: Math.min(1.4, Math.max(0, Number(temperature))) }
      : {}),
    ...(Array.isArray(tools) && tools.length > 0
      ? {
          tools: tools.map((t) => ({
            type: 'function',
            function: {
              name: t.name,
              description: t.description,
              parameters: t.parameters
            }
          })),
          tool_choice: 'auto'
        }
      : {})
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    ...(signal ? { signal } : {})
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, providerLabel, raw)
  }

  const data = await res.json()
  const choice = data?.choices?.[0]
  const message = choice?.message
  if (!message) {
    throw new AiServiceError(`${providerLabel} tidak mengembalikan respons yang valid.`, {
      code: 'EMPTY_RESPONSE',
      provider: providerLabel
    })
  }

  const toolCalls = []
  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      const parsed = safeParseToolArguments(tc.function?.arguments)
      toolCalls.push({
        id: tc.id || generateCallId(),
        name: tc.function?.name || '',
        args: parsed.args
      })
    }
  }

  const oUsageMeta = data?.usage
  const oUsage = oUsageMeta
    ? {
        inputTokens: Number(oUsageMeta.prompt_tokens || 0),
        outputTokens: Number(oUsageMeta.completion_tokens || 0),
        totalTokens:
          Number(oUsageMeta.total_tokens || 0) ||
          Number(oUsageMeta.prompt_tokens || 0) + Number(oUsageMeta.completion_tokens || 0)
      }
    : null

  return {
    content: String(message.content || '').trim(),
    thoughtText: String(message.reasoning_content || message.reasoning || '').trim(),
    toolCalls: toolCalls.filter((t) => t.name),
    finishReason: String(choice?.finish_reason || ''),
    ...(oUsage ? { usage: oUsage } : {})
  }
}

export async function callOllama({
  baseUrl,
  apiModel,
  temperature = 0.45,
  systemPrompt,
  llmHistory,
  tools = [],
  signal
}) {
  const messages = [{ role: 'system', content: systemPrompt }]

  for (const msg of llmHistory) {
    if (msg.role === 'user') {
      messages.push({ role: 'user', content: String(msg.content || '') })
    } else if (msg.role === 'assistant') {
      const entry = {
        role: 'assistant',
        content: String(msg.content || '')
      }
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          function: {
            name: tc.name,
            arguments: tc.args || {}
          }
        }))
      }
      messages.push(entry)
    } else if (msg.role === 'tool') {
      messages.push({
        role: 'tool',
        content: JSON.stringify(msg.result ?? {})
      })
    }
  }

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(signal ? { signal } : {}),
    body: JSON.stringify({
      model: apiModel,
      stream: false,
      ...(Number.isFinite(Number(temperature))
        ? { options: { temperature: Math.min(1.4, Math.max(0, Number(temperature))) } }
        : {}),
      messages,
      ...(Array.isArray(tools) && tools.length > 0
        ? {
            tools: tools.map((t) => ({
              type: 'function',
              function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters
              }
            }))
          }
        : {})
    })
  })

  if (!res.ok) {
    const raw = await res.text()
    handleHttpErrorStatus(res.status, 'Ollama (Lokal)', raw)
  }

  const data = await res.json()
  const message = data?.message
  if (!message) {
    throw new AiServiceError('Server Ollama tidak mengembalikan pesan respons.', {
      code: 'EMPTY_RESPONSE',
      provider: 'Ollama (Lokal)'
    })
  }

  const toolCalls = []
  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      const parsed = safeParseToolArguments(tc.function?.arguments)
      if (tc.function?.name) {
        toolCalls.push({
          id: generateCallId(),
          name: tc.function.name,
          args: parsed.args
        })
      }
    }
  }

  const olIn = Number(data?.prompt_eval_count || 0)
  const olOut = Number(data?.eval_count || 0)
  const olUsage = olIn > 0 || olOut > 0 ? { inputTokens: olIn, outputTokens: olOut, totalTokens: olIn + olOut } : null

  return {
    content: String(message.content || '').trim(),
    thoughtText: String(message.thinking || message.reasoning || '').trim(),
    toolCalls,
    finishReason: String(data?.done_reason || ''),
    ...(olUsage ? { usage: olUsage } : {})
  }
}

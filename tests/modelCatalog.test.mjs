import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_CLOUD_MODEL,
  CLOUD_MODEL_CATALOG,
  CLOUD_MODEL_CONFIGS,
  normalizeCloudModelName,
  resolveGeminiThinkingBudget
} from '../src/main/ai/modelCatalog.js'

test('modelCatalog: catalog only lists real production models and migrates legacy aliases', () => {
  assert.equal(DEFAULT_CLOUD_MODEL, 'Gemini 2.5 Flash')
  assert.ok(CLOUD_MODEL_CATALOG.includes('Gemini 2.5 Pro'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('Gemini 2.5 Flash'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('Claude Sonnet 4.5'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('GPT-4.1'))

  for (const name of CLOUD_MODEL_CATALOG) {
    const cfg = CLOUD_MODEL_CONFIGS[name.toLowerCase()]
    assert.ok(cfg && cfg.apiModel, `Missing CLOUD_MODEL_CONFIGS entry for ${name}`)
  }

  // Migrasi nama fiktif legacy
  assert.equal(normalizeCloudModelName('Gemini 4 Neon'), 'Gemini 2.5 Pro')
  assert.equal(normalizeCloudModelName('Gemini 3.8 Flash'), 'Gemini 2.5 Flash')
  assert.equal(normalizeCloudModelName('Claude Opus 5.5'), 'Claude Opus 4.1')
  assert.equal(normalizeCloudModelName('Claude Sonnet 5.5'), 'Claude Sonnet 4.5')
  assert.equal(normalizeCloudModelName(''), DEFAULT_CLOUD_MODEL)

  // Thinking budget Gemini 2.5
  assert.equal(resolveGeminiThinkingBudget('Low'), 1024)
  assert.equal(resolveGeminiThinkingBudget('Medium'), 4096)
  assert.equal(resolveGeminiThinkingBudget('High'), 8192)
})

test('modelCatalog: zero fictional model IDs exist anywhere in src/ outside LEGACY_CLOUD_MODEL_ALIASES', () => {
  const srcRoot = path.resolve('src')
  const modelCatalogFile = path.join(srcRoot, 'main', 'ai', 'modelCatalog.js')
  const fictionalPattern =
    /Gemini 4|Gemini 3\.8|Claude Opus 5|Claude Sonnet 5|Claude Haiku 5|gemini-4-|gemini-3\.8|claude-.*-5-5/i

  function walk(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, out)
      else if (/\.(js|mjs|svelte|json)$/.test(entry.name)) out.push(full)
    }
    return out
  }

  for (const file of walk(srcRoot)) {
    const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/)
    lines.forEach((line, idx) => {
      if (!fictionalPattern.test(line)) return
      if (file !== modelCatalogFile) {
        assert.fail(`Unexpected fictional model reference at ${file}:${idx + 1}: ${line.trim()}`)
      }
      assert.match(
        line,
        /'(gemini|claude)[^']*'\s*:\s*'(Gemini 2\.5 (Pro|Flash|Flash-Lite)|Claude (Opus 4\.1|Sonnet 4\.5|Haiku 4\.5))'/,
        `Non-alias fictional model reference at ${file}:${idx + 1}: ${line.trim()}`
      )
    })
  }
})

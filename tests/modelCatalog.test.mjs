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

test('modelCatalog: catalog lists configured default models, production models, and migrates legacy aliases', () => {
  assert.equal(DEFAULT_CLOUD_MODEL, 'gemini-4-hydrogen')
  assert.ok(CLOUD_MODEL_CATALOG.includes('gemini-4-hydrogen'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('claude-sonnet-5-5'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('gpt-6.2-sol'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('Gemini 2.5 Pro'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('Gemini 2.5 Flash'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('Claude Sonnet 4.5'))
  assert.ok(CLOUD_MODEL_CATALOG.includes('GPT-4.1'))

  for (const name of CLOUD_MODEL_CATALOG) {
    const cfg = CLOUD_MODEL_CONFIGS[name.toLowerCase()]
    assert.ok(cfg && cfg.apiModel, `Missing CLOUD_MODEL_CONFIGS entry for ${name}`)
  }

  // Migrasi nama fiktif legacy & preservasi model default baru
  assert.equal(normalizeCloudModelName('Gemini 4 Neon'), 'Gemini 2.5 Pro')
  assert.equal(normalizeCloudModelName('Gemini 3.8 Flash'), 'gemini-4-hydrogen')
  assert.equal(normalizeCloudModelName('gemini-4-hydrogen'), 'gemini-4-hydrogen')
  assert.equal(normalizeCloudModelName('Claude Opus 5.5'), 'Claude Opus 4.1')
  assert.equal(normalizeCloudModelName('claude-sonnet-5-5'), 'claude-sonnet-5-5')
  assert.equal(normalizeCloudModelName('gpt-6.2-sol'), 'gpt-6.2-sol')
  assert.equal(normalizeCloudModelName(''), DEFAULT_CLOUD_MODEL)

  // Thinking budget Gemini
  assert.equal(resolveGeminiThinkingBudget('Low'), 1024)
  assert.equal(resolveGeminiThinkingBudget('Medium'), 4096)
  assert.equal(resolveGeminiThinkingBudget('High'), 8192)
})

test('modelCatalog: zero unapproved outdated/fictional model IDs exist anywhere in src/ outside LEGACY_CLOUD_MODEL_ALIASES', () => {
  const srcRoot = path.resolve('src')
  const modelCatalogFile = path.join(srcRoot, 'main', 'ai', 'modelCatalog.js')
  const outdatedPattern =
    /Gemini 4 Neon|Gemini 4 Argon|gemini-4-neon|gemini-4-argon|Gemini 3\.8|gemini-3\.8|Claude Opus 5|Claude Haiku 5|claude-opus-5-5|claude-haiku-5-5/i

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
      if (!outdatedPattern.test(line)) return
      if (file !== modelCatalogFile) {
        assert.fail(`Unexpected outdated fictional model reference at ${file}:${idx + 1}: ${line.trim()}`)
      }
      assert.match(
        line,
        /'(gemini|claude)[^']*'\s*:\s*'(Gemini 2\.5 Pro|gemini-4-hydrogen|Claude (Opus 4\.1|Haiku 4\.5))'|gemini-4-hydrogen/,
        `Non-alias outdated model reference at ${file}:${idx + 1}: ${line.trim()}`
      )
    })
  }
})

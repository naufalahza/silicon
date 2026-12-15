import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canonicalizeAcpThinkingKey,
  extractAcpSessionCatalog,
  findAcpConfigOptionMatch,
  formatAcpThinkingLabel
} from '../src/main/utils/acpCatalog.js'

test('canonicalizeAcpThinkingKey dan formatAcpThinkingLabel menyatukan Extra dan XHigh', () => {
  assert.equal(canonicalizeAcpThinkingKey('Extra'), 'xhigh')
  assert.equal(canonicalizeAcpThinkingKey('xhigh'), 'xhigh')
  assert.equal(canonicalizeAcpThinkingKey('extra_high'), 'xhigh')
  assert.equal(canonicalizeAcpThinkingKey('extra-high'), 'xhigh')
  assert.equal(formatAcpThinkingLabel('Extra'), 'XHigh')
  assert.equal(formatAcpThinkingLabel('xhigh'), 'XHigh')
  assert.equal(formatAcpThinkingLabel('none'), 'Off')
})

test('extractAcpSessionCatalog menduplikasi Extra/XHigh dan membatasi thinkingLevels per model sesuai variannya', () => {
  const sessionRes = {
    configOptions: [
      {
        id: 'model',
        category: 'model',
        currentValue: 'gemini-4-neon',
        options: [
          { value: 'gemini-4-neon', name: 'Gemini 4 Neon' },
          { value: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
          { value: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' }
        ]
      },
      {
        id: 'thinking_level',
        category: 'thought_level',
        currentValue: 'extra',
        options: [
          { value: 'low', name: 'Low' },
          { value: 'medium', name: 'Medium' },
          { value: 'high', name: 'High' },
          { value: 'extra', name: 'Extra' }
        ]
      }
    ],
    models: {
      currentModelId: 'gemini-4-neon-high',
      availableModels: [
        { modelId: 'gemini-4-neon-low', name: 'Gemini 4 Neon (Low)' },
        { modelId: 'gemini-4-neon-medium', name: 'Gemini 4 Neon (Medium)' },
        { modelId: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' },
        { modelId: 'gemini-4-neon-xhigh', name: 'Gemini 4 Neon (XHigh)' },
        { modelId: 'gemini-4-carbon-low', name: 'Gemini 4 Carbon (Low)' },
        { modelId: 'gemini-4-carbon-medium', name: 'Gemini 4 Carbon (Medium)' },
        { modelId: 'gemini-4-carbon-high', name: 'Gemini 4 Carbon (High)' },
        { modelId: 'gemini-4-hydrogen-low', name: 'Gemini 4 Hydrogen (Low)' },
        { modelId: 'gemini-4-hydrogen-medium', name: 'Gemini 4 Hydrogen (Medium)' },
        { modelId: 'gemini-4-hydrogen-high', name: 'Gemini 4 Hydrogen (High)' },
        { modelId: 'gemini-4-hydrogen-xhigh', name: 'Gemini 4 Hydrogen (XHigh)' }
      ]
    }
  }

  const catalog = extractAcpSessionCatalog(sessionRes)
  assert.deepEqual(catalog.thinkingLevels, ['Low', 'Medium', 'High', 'XHigh'])
  assert.equal(catalog.currentThinkingLevel, 'XHigh')

  const neon = catalog.models.find((m) => m.id === 'gemini-4-neon')
  const carbon = catalog.models.find((m) => m.id === 'gemini-4-carbon')
  const hydrogen = catalog.models.find((m) => m.id === 'gemini-4-hydrogen')

  assert.deepEqual(neon.thinkingLevels, ['Low', 'Medium', 'High', 'XHigh'])
  assert.deepEqual(carbon.thinkingLevels, ['Low', 'Medium', 'High'])
  assert.deepEqual(hydrogen.thinkingLevels, ['Low', 'Medium', 'High', 'XHigh'])
})

test('findAcpConfigOptionMatch mencocokkan XHigh ke opsi thinking Extra', () => {
  const thinkingCfg = {
    id: 'thinking_level',
    options: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
      { value: 'extra', name: 'Extra' }
    ]
  }
  const matched = findAcpConfigOptionMatch(thinkingCfg, 'XHigh', { isThinking: true })
  assert.equal(matched?.value, 'extra')
})

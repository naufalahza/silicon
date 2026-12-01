import test from 'node:test'
import assert from 'node:assert/strict'
import {
  unquoteYaml,
  parseYamlScalar,
  escapeYamlScalar,
  parseSimpleYaml
} from '../src/main/utils/yamlLite.js'

test('yamlLite: single-pass unquoteYaml preserves LaTeX commands without control-char corruption', () => {
  const samples = [
    '$\\theta + \\nabla f(\\rho) = \\frac{\\alpha}{\\beta}$',
    '\\text{Turunan parsial } \\forall x \\in \\mathbb{R}, \\theta \\neq 0, \\to \\infty',
    'Baris ganda \\\\ dan tanda kutip "aman" serta tab nyata:\tOK'
  ]

  for (const original of samples) {
    const escaped = escapeYamlScalar(original)
    assert.ok(escaped.startsWith('"') && escaped.endsWith('"'), `Expected quoted scalar for: ${original}`)
    const decoded = unquoteYaml(escaped)
    assert.equal(decoded, original)
  }

  // Pastikan string yang hanya berisi \theta / \nabla / \rho tidak menghasilkan \t / \n / \r
  const latexOnly = escapeYamlScalar('$\\theta + \\nabla + \\rho + \\beta + \\frac{1}{2}$')
  const roundTripped = unquoteYaml(latexOnly)
  assert.equal(roundTripped, '$\\theta + \\nabla + \\rho + \\beta + \\frac{1}{2}$')
  assert.ok(!roundTripped.includes('\t'))
  assert.ok(!roundTripped.includes('\n'))
  assert.ok(!roundTripped.includes('\r'))
  assert.ok(!roundTripped.includes('\b'))
  assert.ok(!roundTripped.includes('\f'))
})

test('yamlLite: parseYamlScalar handles booleans, numbers, nulls, inline comments, and single quotes', () => {
  assert.equal(parseYamlScalar('true # komentar'), true)
  assert.equal(parseYamlScalar('false'), false)
  assert.equal(parseYamlScalar('null'), null)
  assert.equal(parseYamlScalar('~'), null)
  assert.equal(parseYamlScalar('42'), 42)
  assert.equal(parseYamlScalar('-3.14e2'), -314)
  assert.equal(parseYamlScalar("'It''s # not a comment' # trailing"), "It's # not a comment")
  assert.deepEqual(parseYamlScalar('[]'), [])
  assert.deepEqual(parseYamlScalar('{}'), {})
})

test('yamlLite: parseSimpleYaml parses nested mappings, sequences, and literal/folded block scalars', () => {
  const yaml = `
title: "Gradien $\\\\nabla \\\\theta$"
difficulty: 4
tags:
  - kalkulus
  - "aljabar: linear"
prompt: |
  Hitung $\\nabla f(\\theta)$ pada titik $\\theta = 0$.
  Pastikan langkah lengkap.
items:
  - id: a
    label: "Bagian a"
    score: 10
  - id: b
    label: "Bagian b"
    score: 20
`
  const parsed = parseSimpleYaml(yaml)
  assert.equal(parsed.title, 'Gradien $\\nabla \\theta$')
  assert.equal(parsed.difficulty, 4)
  assert.deepEqual(parsed.tags, ['kalkulus', 'aljabar: linear'])
  assert.equal(parsed.prompt, 'Hitung $\\nabla f(\\theta)$ pada titik $\\theta = 0$.\nPastikan langkah lengkap.')
  assert.equal(parsed.items.length, 2)
  assert.equal(parsed.items[0].id, 'a')
  assert.equal(parsed.items[1].score, 20)
})

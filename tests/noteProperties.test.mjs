import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSimpleYaml, parseYamlScalar } from '../src/main/utils/yamlLite.js'
import {
  parseFrontmatterToNoteMeta,
  serializeNoteFrontmatter,
  propertiesArrayToRecord,
  coercePropertyValue,
  collectWorkspacePropertyCatalog
} from '../src/renderer/src/lib/markdown/noteProperties.js'
import {
  parseNoteDocument,
  serializeNoteDocument
} from '../src/renderer/src/lib/markdown/noteSerializer.js'

test('yamlLite: parses inline YAML arrays and rejects prototype pollution keys', () => {
  assert.deepEqual(parseYamlScalar('[Python, "C++", Rust]'), ['Python', 'C++', 'Rust'])
  assert.deepEqual(parseYamlScalar('["a, b", c]'), ['a, b', 'c'])

  const unsafeYaml = `
title: Aman
__proto__:
  polluted: true
constructor: evil
safeKey: ok
`
  const parsed = parseSimpleYaml(unsafeYaml)
  assert.equal(parsed.title, 'Aman')
  assert.equal(parsed.safeKey, 'ok')
  assert.equal(({}).polluted, undefined)
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false)
})

test('noteProperties: round-trips text, list, number, checkbox, date, aliases, and LaTeX safely', () => {
  const md = `---
title: "Turunan $\\\\nabla f(\\\\theta)$"
tags:
  - Kalkulus
aliases:
  - Gradient
  - "\\\\rho-test"
bidang:
  - Matematika
Bahasa Pemrograman:
  - Python
  - C++
difficulty: 4
reviewed: true
due: 2026-12-31
---

Isi catatan tentang $\\theta + \\nabla f(\\rho)$.
`

  const doc = parseNoteDocument(md, 'Fallback')
  assert.equal(doc.frontmatter.title, 'Turunan $\\nabla f(\\theta)$')
  assert.deepEqual(doc.frontmatter.tags, ['Kalkulus'])

  const byKey = new Map(doc.frontmatter.properties.map((p) => [p.key, p]))
  assert.equal(byKey.get('aliases')?.type, 'list')
  assert.deepEqual(byKey.get('aliases')?.value, ['Gradient', '\\rho-test'])
  assert.equal(byKey.get('bidang')?.type, 'list')
  assert.deepEqual(byKey.get('bidang')?.value, ['Matematika'])
  assert.equal(byKey.get('Bahasa Pemrograman')?.type, 'list')
  assert.deepEqual(byKey.get('Bahasa Pemrograman')?.value, ['Python', 'C++'])
  assert.equal(byKey.get('difficulty')?.type, 'number')
  assert.equal(byKey.get('difficulty')?.value, '4')
  assert.equal(byKey.get('reviewed')?.type, 'checkbox')
  assert.equal(byKey.get('reviewed')?.value, true)
  assert.equal(byKey.get('due')?.type, 'date')
  assert.equal(byKey.get('due')?.value, '2026-12-31')

  const reserialized = serializeNoteDocument(doc.frontmatter, doc.body)
  const reparsed = parseNoteDocument(reserialized, 'Fallback')
  assert.equal(reparsed.frontmatter.title, 'Turunan $\\nabla f(\\theta)$')
  const reByKey = new Map(reparsed.frontmatter.properties.map((p) => [p.key, p]))
  assert.deepEqual(reByKey.get('aliases')?.value, ['Gradient', '\\rho-test'])
  assert.equal(reByKey.get('difficulty')?.value, '4')
  assert.equal(propertiesArrayToRecord(reparsed.frontmatter.properties).difficulty, 4)
  assert.equal(reByKey.get('reviewed')?.value, true)
  assert.equal(reByKey.get('due')?.value, '2026-12-31')
  assert.ok(!reparsed.frontmatter.title.includes('\t'))
  assert.ok(!reparsed.frontmatter.title.includes('\n'))
})

test('noteProperties: coercePropertyValue and collectWorkspacePropertyCatalog work cleanly', () => {
  assert.deepEqual(coercePropertyValue({ key: 'tags', value: 'a, b, c' }, 'list').value, ['a', 'b', 'c'])
  assert.equal(coercePropertyValue({ key: 'score', value: '42.5' }, 'number').value, '42.5')
  assert.equal(coercePropertyValue({ key: 'done', value: 'true' }, 'checkbox').value, true)
  assert.equal(coercePropertyValue({ key: 'due', value: '2026-05-01' }, 'date').value, '2026-05-01')

  const catalog = collectWorkspacePropertyCatalog([
    {
      tags: ['OS'],
      aliases: ['Kernel'],
      properties: {
        aliases: ['Kernel'],
        bidang: ['Sistem Operasi'],
        'Bahasa Pemrograman': ['C', 'Rust'],
        rating: 5
      }
    }
  ])

  const keys = catalog.map((c) => c.key)
  assert.ok(keys.includes('aliases'))
  assert.ok(keys.includes('bidang'))
  assert.ok(keys.includes('Bahasa Pemrograman'))
  assert.ok(keys.includes('rating'))
  assert.equal(catalog.find((c) => c.key === 'rating')?.type, 'number')
})

test('noteProperties: preserves raw unknown YAML sub-blocks cleanly without throwing', () => {
  const parsed = parseFrontmatterToNoteMeta(
    [
      'title: Nested Test',
      'customObj:',
      '  nestedA: 1',
      '  nestedB: 2',
      'author: Budi'
    ].join('\n'),
    'Fallback'
  )
  assert.equal(parsed.properties.find((p) => p.key === 'author')?.value, 'Budi')
  assert.ok(parsed.extraLines.some((l) => l.includes('customObj:')))
  const out = serializeNoteFrontmatter(parsed)
  assert.ok(out.includes('customObj:'))
  assert.ok(out.includes('nestedA: 1'))
  assert.ok(out.includes('author: Budi'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { extractMarkdownMath, applyMathPlaceholders } from '../src/renderer/src/lib/markdown/mathUtils.js'

test('mathUtils: generates unique per-invocation nonces and prevents forged placeholder injection', () => {
  const r1 = extractMarkdownMath('Nilai $x^2$ dan teks @@MATH_TOK_INL_0@@', {
    tokenPrefix: 'MATH_TOK',
    renderInline: (latex) => `<span class="math">${latex}</span>`
  })
  const r2 = extractMarkdownMath('Nilai $y^2$', {
    tokenPrefix: 'MATH_TOK',
    renderInline: (latex) => `<span class="math">${latex}</span>`
  })

  assert.notEqual(r1.tokenPrefix, 'MATH_TOK')
  assert.notEqual(r1.tokenPrefix, r2.tokenPrefix)

  const html = applyMathPlaceholders(`<p>${r1.text}</p>`, r1.placeholders, r1.tokenPrefix)
  assert.match(html, /<span class="math">x\^2<\/span>/)
  // Forged static placeholder must remain literal text, never replaced
  assert.match(html, /@@MATH_TOK_INL_0@@/)
})

test('mathUtils: applyMathPlaceholders never substitutes inside HTML attributes or code/pre blocks', () => {
  const { text, placeholders, tokenPrefix } = extractMarkdownMath('Rumus $a+b$', {
    tokenPrefix: 'TEST',
    renderInline: () => '<span class="katex-ok">OK</span>'
  })
  const tokenMatch = text.match(/@@TEST_[a-z0-9]+_INL_0@@/)
  assert.ok(tokenMatch, 'Expected generated inline placeholder token')
  const tok = tokenMatch[0]

  const simulatedHtml =
    `<p>Teks: ${tok}</p>` +
    `<a href="https://example.com/?q=${tok}" title="${tok}">Link ${tok}</a>` +
    `<p><code>${tok}</code></p>` +
    `<pre><code>${tok}</code></pre>`

  const out = applyMathPlaceholders(simulatedHtml, placeholders, tokenPrefix)

  // Normal text nodes MUST be replaced
  assert.ok(out.includes('<p>Teks: <span class="katex-ok">OK</span></p>'))
  assert.ok(out.includes('>Link <span class="katex-ok">OK</span></a>'))

  // Attributes and code/pre MUST NOT be replaced
  assert.ok(out.includes(`href="https://example.com/?q=${tok}"`))
  assert.ok(out.includes(`title="${tok}"`))
  assert.ok(out.includes(`<p><code>${tok}</code></p>`))
  assert.ok(out.includes(`<pre><code>${tok}</code></pre>`))
})

import test from 'node:test'
import assert from 'node:assert/strict'

import {
  highlightCodeHtml,
  normalizeDisplayLanguage,
  resolveHljsLanguage
} from '../src/renderer/src/lib/code/codeHighlight.js'
import { renderStyledMarkdownSourceHtml } from '../src/renderer/src/lib/markdown/sourceHighlight.js'
import { renderMarkdownWithMath } from '../src/renderer/src/lib/markdown/markdownRenderer.js'

test('codeHighlight: resolves pseudocode aliases consistently', () => {
  assert.equal(normalizeDisplayLanguage('pseudo'), 'pseudocode')
  assert.equal(normalizeDisplayLanguage('algo'), 'pseudocode')
  assert.equal(normalizeDisplayLanguage('algoritma'), 'pseudocode')
  assert.equal(resolveHljsLanguage('pseudo'), 'pseudocode')
  assert.equal(resolveHljsLanguage('algo'), 'pseudocode')
  assert.equal(resolveHljsLanguage('algoritma'), 'pseudocode')
})

test('codeHighlight: highlights Rinaldi Munir pseudocode tokens matching Atom One palette roles', () => {
  const src = [
    'program InsertionSortProgram',
    '{ Mengurutkan larik secara menaik }',
    'kamus',
    'const NMAX = 100',
    'type Mahasiswa : < nim : string, ipk : real >',
    'tab : array [1..NMAX] of integer',
    'm : Mahasiswa',
    '',
    'procedure InsertionSort(input/output A : array [1..NMAX] of integer, input n : integer)',
    'algoritma',
    '    for i ← 2 to n do',
    '        while (j >= 1) and (A[j] > key) do',
    '            A[j + 1] ← A[j]',
    '        endwhile',
    '    endfor',
    '',
    'function BinarySearch(input A : array [1..NMAX] of integer, input target : integer) -> integer',
    'algoritma',
    '    depend on (target div 10)',
    '        10, 9 : m.nim ← "A"',
    '        otherwise : m.nim ← \'C\'',
    '    enddepend',
    '    output(length(A), m.ipk, true, null)',
    '    return -1'
  ].join('\n')

  const { html, language } = highlightCodeHtml(src, 'pseudocode')
  assert.equal(language, 'pseudocode')

  // Keywords (purple)
  assert.match(html, /<span class="hljs-keyword">program<\/span> <span class="hljs-title class_">InsertionSortProgram<\/span>/)
  assert.match(html, /<span class="hljs-keyword">kamus<\/span>/)
  assert.match(html, /<span class="hljs-keyword">algoritma<\/span>/)
  assert.match(html, /<span class="hljs-keyword">procedure<\/span> <span class="hljs-title function_">InsertionSort<\/span>/)
  assert.match(html, /<span class="hljs-keyword">function<\/span> <span class="hljs-title function_">BinarySearch<\/span>/)
  assert.match(html, /<span class="hljs-keyword">type<\/span> <span class="hljs-title class_">Mahasiswa<\/span>/)
  assert.match(html, /<span class="hljs-keyword">depend<\/span> <span class="hljs-keyword">on<\/span>/)
  assert.match(html, /<span class="hljs-keyword">otherwise<\/span>/)
  assert.match(html, /<span class="hljs-keyword">enddepend<\/span>/)
  assert.match(html, /<span class="hljs-keyword">div<\/span>/)
  assert.match(html, /<span class="hljs-keyword">and<\/span>/)
  assert.match(html, /<span class="hljs-keyword">return<\/span>/)

  // Comments ({ ... })
  assert.match(html, /<span class="hljs-comment">\{ Mengurutkan larik secara menaik \}<\/span>/)

  // Constants (orange), numbers (orange), range operator '..' (cyan), and single-letter variables (red)
  assert.match(html, /<span class="hljs-variable constant_">NMAX<\/span>/)
  assert.match(html, /<span class="hljs-number">1<\/span><span class="hljs-operator">\.\.<\/span><span class="hljs-variable constant_">NMAX<\/span>/)
  assert.match(html, /<span class="hljs-variable">A<\/span>/)
  assert.match(html, /<span class="hljs-variable">i<\/span>/)
  assert.match(html, /<span class="hljs-literal">true<\/span>/)
  assert.match(html, /<span class="hljs-literal">null<\/span>/)

  // Built-in types & helpers (cyan) vs custom PascalCase types (yellow)
  assert.match(html, /<span class="hljs-built_in">string<\/span>/)
  assert.match(html, /<span class="hljs-built_in">real<\/span>/)
  assert.match(html, /<span class="hljs-built_in">integer<\/span>/)
  assert.match(html, /<span class="hljs-built_in">length<\/span>/)
  assert.match(html, /<span class="hljs-variable">m<\/span> <span class="hljs-punctuation">:<\/span> <span class="hljs-type">Mahasiswa<\/span>/)

  // Function calls (blue) vs parameter modes (purple)
  assert.match(html, /<span class="hljs-keyword">input<\/span><span class="hljs-operator">\/<\/span><span class="hljs-keyword">output<\/span>/)
  assert.match(html, /<span class="hljs-title function_">output<\/span><span class="hljs-punctuation">\(/)

  // Property access (red) & strings (green)
  assert.match(html, /<span class="hljs-variable">m<\/span><span class="hljs-punctuation">\.<\/span><span class="hljs-property">ipk<\/span>/)
  assert.match(html, /<span class="hljs-string">&quot;A&quot;<\/span>/)
  assert.match(html, /<span class="hljs-string">&#x27;C&#x27;<\/span>/)
})

test('codeHighlight: curly braces on block statements in C-style pseudocode are not treated as comments', () => {
  const src = [
    'if (x > 0) {',
    '    return x',
    '}'
  ].join('\n')

  const { html } = highlightCodeHtml(src, 'pseudocode')
  assert.doesNotMatch(html, /hljs-comment/)
  assert.match(html, /<span class="hljs-keyword">if<\/span>/)
  assert.match(html, /<span class="hljs-keyword">return<\/span> <span class="hljs-variable">x<\/span>/)
})

test('sourceHighlight & markdownRenderer: highlight pseudocode blocks with single quotes 1-to-1', () => {
  const src = [
    '```pseudocode',
    'if c = \'A\' then',
    '    output(c)',
    'endif',
    '```'
  ].join('\n')

  const sourceHtml = renderStyledMarkdownSourceHtml(src)
  assert.match(sourceHtml, /<span class="hljs-keyword">if<\/span>/)
  assert.match(sourceHtml, /<span class="hljs-string">&#x27;A&#x27;<\/span>/)
  assert.match(sourceHtml, /<span class="hljs-title function_">output<\/span>/)

  const plain = sourceHtml
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:x27|39);/gi, "'")
  assert.equal(plain, src)

  const rendered = renderMarkdownWithMath(src)
  assert.match(rendered, /class="hljs language-pseudocode"/)
  assert.match(rendered, /<span class="hljs-keyword">then<\/span>/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseCodeFenceInfo,
  getCodeLanguageIconSvg
} from '../src/renderer/src/lib/code/codeLanguageIcons.js'
import { buildHighlightedCodeBlockHtml } from '../src/renderer/src/lib/code/codeHighlight.js'

test('parseCodeFenceInfo: parses lang, title, highlight lines, and line number flags', () => {
  assert.deepEqual(parseCodeFenceInfo('cpp'), {
    lang: 'cpp',
    title: '',
    highlightLines: [],
    showLineNumbers: null,
    rawMeta: ''
  })

  const full = parseCodeFenceInfo('ts title="src/app.ts" {1,3-5} showLineNumbers')
  assert.equal(full.lang, 'ts')
  assert.equal(full.title, 'src/app.ts')
  assert.deepEqual(full.highlightLines, [1, 3, 4, 5])
  assert.equal(full.showLineNumbers, true)

  const hidden = parseCodeFenceInfo("py filename='main.py' noLineNumbers")
  assert.equal(hidden.lang, 'py')
  assert.equal(hidden.title, 'main.py')
  assert.equal(hidden.showLineNumbers, false)
})

test('getCodeLanguageIconSvg: emits valid SVGs with unique gradient/clipPath IDs', () => {
  const py1 = getCodeLanguageIconSvg('python')
  const py2 = getCodeLanguageIconSvg('python')
  assert.ok(py1.includes('<svg'))
  assert.notEqual(py1, py2)

  const c1 = getCodeLanguageIconSvg('c')
  const c2 = getCodeLanguageIconSvg('c')
  assert.ok(c1.includes('<clipPath'))
  assert.notEqual(c1, c2)

  assert.ok(getCodeLanguageIconSvg('bash').includes('currentColor'))
  assert.ok(getCodeLanguageIconSvg('cpp').includes('#649AD2'))
  assert.ok(getCodeLanguageIconSvg('markdown').includes('currentColor'))
})

test('buildHighlightedCodeBlockHtml: renders icon, ghost copy button, title, highlight lines, and preserves text', () => {
  const html = buildHighlightedCodeBlockHtml(
    'cpp',
    'int x = 1;\nstd::cout << x;\nreturn 0;',
    false,
    { title: 'main.cpp', highlightLines: [2], showLineNumbers: true, rawMeta: 'title="main.cpp" {2} showLineNumbers' }
  )

  assert.ok(html.includes('wysiwyg-code-lang-icon'))
  assert.ok(html.includes('wysiwyg-code-title">main.cpp'))
  assert.ok(html.includes('wysiwyg-code-lang-pill">cpp'))
  assert.ok(html.includes('data-line-numbers="true"'))
  assert.ok(html.includes('data-action="copy-code"'))
  assert.ok(html.includes('class="wysiwyg-code-line is-highlighted"'))
  assert.ok(html.includes('dir="ltr"'))
  assert.ok(!html.includes('>Salin</button>'))
})

test('buildHighlightedCodeBlockHtml: applies diff line classes accurately', () => {
  const html = buildHighlightedCodeBlockHtml(
    'diff',
    '@@ -1,2 +1,2 @@\n-const a = 1\n+const a = 2',
    false
  )

  assert.ok(html.includes('is-diff-hunk'))
  assert.ok(html.includes('is-diff-del'))
  assert.ok(html.includes('is-diff-add'))
})

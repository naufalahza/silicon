import test from 'node:test'
import assert from 'node:assert/strict'
import { renderLiveMarkdownHtml, renderLiveMarkdownInline } from '../src/renderer/src/lib/markdown/liveMarkdown.js'

test('liveMarkdown hides formatting delimiters when cursor is outside and reveals them when cursor is inside', () => {
  const text = 'teks biasa **teks bold** *teks italic*'
  // Bold spans [11, 24], Italic spans [25, 38]

  // Cursor inside **teks bold** (offset 15)
  const htmlInsideBold = renderLiveMarkdownHtml(text, { selStart: 15, selEnd: 15, isFocused: true })
  assert.match(htmlInsideBold, /<span class="md-src-syntax">\*\*<\/span><span class="md-src-bold">teks bold<\/span><span class="md-src-syntax">\*\*<\/span>/)
  assert.match(htmlInsideBold, /<span class="md-live-delim" contenteditable="false" data-raw-text="\*"><\/span><em class="md-live-italic">teks italic<\/em>/)

  // Cursor outside everything (blurred)
  const htmlBlurred = renderLiveMarkdownHtml(text, { selStart: -1, selEnd: -1, isFocused: false })
  assert.match(htmlBlurred, /<strong class="md-live-bold">teks bold<\/strong>/)
  assert.match(htmlBlurred, /<em class="md-live-italic">teks italic<\/em>/)
  assert.doesNotMatch(htmlBlurred, /md-src-syntax/)
})

test('liveMarkdown renders KaTeX when cursor is outside math and expands raw LaTeX when cursor is inside', () => {
  const text = 'Hitung $x^2 + 1$ lalu $y^3$'
  // First math: [7, 16]

  // Cursor inside first math (offset 10)
  const insideFirst = renderLiveMarkdownHtml(text, { selStart: 10, selEnd: 10, isFocused: true })
  assert.match(insideFirst, /<span class="md-src-math-delim">\$<\/span>/)
  assert.match(insideFirst, /data-raw-text="\$y\^3\$"/)

  // Cursor outside
  const outside = renderLiveMarkdownHtml(text, { selStart: 0, selEnd: 0, isFocused: true })
  assert.match(outside, /data-raw-text="\$x\^2 \+ 1\$"/)
  assert.match(outside, /data-raw-text="\$y\^3\$"/)
  assert.match(outside, /class="katex"/)
})

test('liveMarkdown renders headings cleanly with # hidden when cursor is on another line', () => {
  const text = '# Judul Utama\nParagraf biasa'
  // Line 2 starts at offset 14
  const html = renderLiveMarkdownHtml(text, { selStart: 16, selEnd: 16, isFocused: true })
  assert.match(html, /<span class="md-live-h1"><span class="md-live-delim" contenteditable="false" data-raw-text="# "><\/span>Judul Utama<\/span>/)

  // Cursor on line 1 (offset 3)
  const htmlOnHeading = renderLiveMarkdownHtml(text, { selStart: 3, selEnd: 3, isFocused: true })
  assert.match(htmlOnHeading, /<span class="md-src-h1"><span class="md-src-heading-mark"># <\/span>Judul Utama<\/span>/)
})

test('renderLiveMarkdownInline respects baseOffset for segments inside AiChatComposer', () => {
  const seg = 'pakai `kode` dan **tebal**'
  const baseOffset = 10
  // `kode` in seg is [6, 12], so absolute [16, 22]
  const html = renderLiveMarkdownInline(seg, {
    selStart: 18,
    selEnd: 18,
    isFocused: true,
    baseOffset
  })
  assert.match(html, /<span class="md-src-code"><span class="md-src-syntax">`<\/span>kode<span class="md-src-syntax">`<\/span><\/span>/)
  assert.match(html, /<strong class="md-live-bold">tebal<\/strong>/)
})

test('liveMarkdown highlights fenced code blocks without [object Object] corruption', () => {
  const text = '```js\nconst total = 42\n```'
  const html = renderLiveMarkdownHtml(text, { selStart: -1, selEnd: -1, isFocused: false })
  assert.doesNotMatch(html, /\[object Object\]/)
  assert.match(html, /const/)
  assert.match(html, /42/)
})

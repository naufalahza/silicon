import test from 'node:test'
import assert from 'node:assert/strict'

import { isMermaidLanguage, buildMermaidBlockHtml } from '../src/renderer/src/lib/markdown/mermaidRenderer.js'
import { markdownToReadHtml, markdownToEditorHtml } from '../src/renderer/src/lib/markdown/noteSerializer.js'

test('mermaidRenderer: isMermaidLanguage matches mermaid and mmd only', () => {
  assert.equal(isMermaidLanguage('mermaid'), true)
  assert.equal(isMermaidLanguage('MERMAID'), true)
  assert.equal(isMermaidLanguage('mmd'), true)
  assert.equal(isMermaidLanguage('  mmd  '), true)
  assert.equal(isMermaidLanguage('javascript'), false)
  assert.equal(isMermaidLanguage('python'), false)
  assert.equal(isMermaidLanguage(''), false)
})

test('mermaidRenderer: buildMermaidBlockHtml builds safe markup and escapes XSS payloads', () => {
  const malicious = 'flowchart TD\n  A["<script>alert(1)</script>"] --> B["\\" onclick=alert(2)"]'
  const readHtml = buildMermaidBlockHtml(malicious, false)

  assert.match(readHtml, /class="wysiwyg-mermaid-block"/)
  assert.match(readHtml, /data-lang="mermaid"/)
  assert.match(readHtml, /data-view="diagram"/)
  assert.match(readHtml, /data-action="toggle-mermaid-view"/)
  assert.match(readHtml, /data-action="zoom-mermaid"/)
  assert.match(readHtml, /data-action="copy-mermaid"/)
  assert.doesNotMatch(readHtml, /data-action="delete-mermaid"/)
  assert.doesNotMatch(readHtml, /<script>/i)
  assert.match(readHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)

  const editorHtml = buildMermaidBlockHtml('graph LR\n  A --> B', true)
  assert.match(editorHtml, /data-action="delete-mermaid"/)
  assert.match(editorHtml, /contenteditable="true"/)
})

test('noteSerializer: renders mermaid and mmd fences as Mermaid blocks while preserving code blocks', () => {
  const md = [
    '# Arsitektur Sistem',
    '',
    '```mermaid',
    'flowchart LR',
    '    Client --> API',
    '    API --> DB[(Database)]',
    '```',
    '',
    '```mmd',
    'sequenceDiagram',
    '    User->>Server: Request',
    '    Server-->>User: Response',
    '```',
    '',
    '```python',
    'def add(a: int, b: int) -> int:',
    '    return a + b',
    '```'
  ].join('\n')

  const readHtml = markdownToReadHtml(md)
  const mermaidMatches = readHtml.match(/class="wysiwyg-mermaid-block"/g) || []
  const codeMatches = readHtml.match(/class="wysiwyg-code-block"/g) || []
  assert.equal(mermaidMatches.length, 2)
  assert.equal(codeMatches.length, 1)
  assert.match(readHtml, /data-mermaid="flowchart LR/)
  assert.match(readHtml, /data-mermaid="sequenceDiagram/)

  const editorHtml = markdownToEditorHtml(md)
  const editorMermaidMatches = editorHtml.match(/class="wysiwyg-mermaid-block"/g) || []
  assert.equal(editorMermaidMatches.length, 2)
  assert.match(editorHtml, /data-action="delete-mermaid"/)
})

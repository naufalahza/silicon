import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isSafeMarkdownLink } from '../src/renderer/src/lib/markdown/safeLink.js'
import { renderMarkdownWithMath } from '../src/renderer/src/lib/markdown/markdownRenderer.js'
import { isSafeMarkdownEmbedTarget } from '../src/renderer/src/lib/markdown/embedPlugin.js'
import {
  markdownToReadHtml,
  markdownToEditorHtml,
  editorDomToMarkdown
} from '../src/renderer/src/lib/markdown/noteSerializer.js'
import { renderStyledMarkdownSourceHtml } from '../src/renderer/src/lib/markdown/sourceHighlight.js'
import { readWorkspaceAsset, resolveWorkspaceLink } from '../src/main/utils/assetService.js'
import { sanitizeWorkspaceSession } from '../src/main/utils/sessionSanitizer.js'

function createMiniDom() {
  const NodeConst = { ELEMENT_NODE: 1, TEXT_NODE: 3 }
  globalThis.Node = NodeConst

  function txt(value) {
    return { nodeType: 3, nodeValue: String(value ?? ''), textContent: String(value ?? '') }
  }

  function el(tagName, attrs = {}, children = []) {
    const classNames = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean))
    const node = {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      attrs: { ...attrs },
      childNodes: [],
      get children() {
        return this.childNodes.filter((c) => c.nodeType === 1)
      },
      get textContent() {
        return this.childNodes.map((c) => c.textContent ?? c.nodeValue ?? '').join('')
      },
      classList: {
        contains: (c) => classNames.has(c)
      },
      getAttribute: (name) => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
      querySelectorAll: (selector) => {
        if (selector === 'ol.wysiwyg-footnotes-list > li.wysiwyg-footnote-item') {
          const ol = node.children.find(
            (c) => c.tagName === 'OL' && c.classList.contains('wysiwyg-footnotes-list')
          )
          return ol
            ? ol.children.filter((li) => li.tagName === 'LI' && li.classList.contains('wysiwyg-footnote-item'))
            : []
        }
        return []
      },
      querySelector: () => null
    }
    node.childNodes = children.map((c) => (typeof c === 'string' ? txt(c) : c))
    return node
  }

  return { el, txt }
}

test('footnotes: renders inline references, math/code in definitions, multi-line bodies, and escapes XSS', () => {
  const md = [
    'the RAM model each instruction or data access takes a constant amount of time—even indexing into an array. [^1]',
    '',
    'Second mention.[^1] Unreferenced note.[^2]',
    '',
    '[^1]: We assume that each element of a given array occupies the same number of bytes. For example, if array $A[1..n]$ starts at memory address `1000`, then element $A[i]$ is computed.',
    '    Lanjutan paragraf catatan kaki dengan baris terindentasi.',
    '',
    '[^2]: <script>alert(1)</script> isi aman.',
    '',
    '[^unused]: Tersembunyi di mode baca.'
  ].join('\n')

  const readHtml = markdownToReadHtml(md)
  assert.match(readHtml, /class="wysiwyg-footnote-ref"/)
  assert.match(readHtml, /data-footnote-label="1"/)
  assert.match(readHtml, /href="#fn-1-1"/)
  assert.match(readHtml, /class="wysiwyg-footnotes"/)
  assert.match(readHtml, /id="fn-1-1"/)
  assert.match(readHtml, /class="wysiwyg-footnote-backref"/)
  assert.match(readHtml, /↩1/)
  assert.match(readHtml, /↩2/)
  assert.match(readHtml, /katex/)
  assert.match(readHtml, /<code>1000<\/code>/)
  assert.match(readHtml, /Lanjutan paragraf catatan kaki/)
  assert.doesNotMatch(readHtml, /<script>/i)
  assert.match(readHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(readHtml, /Tersembunyi di mode baca/)

  const editorHtml = markdownToEditorHtml(md)
  assert.match(editorHtml, /data-unreferenced="true"/)
  assert.match(editorHtml, /Tersembunyi di mode baca/)
})

test('sourceHighlight: highlights inline [^1] and definition [^1]: keeping exact 1-to-1 text length', () => {
  const src = [
    'Teks dengan referensi[^1] dan definisi:',
    '[^1]: Penjelasan singkat dengan `kode`.'
  ].join('\n')

  const html = renderStyledMarkdownSourceHtml(src)
  assert.match(html, /md-src-footnote-ref/)

  const plain = html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
  assert.equal(plain, src)
})

test('embeds: promotes standalone markdown embeds, handles spaces, and enforces strict link vs embed URL policy', () => {
  assert.equal(isSafeMarkdownEmbedTarget('../../assets/Figures/Figure%203.1.png'), true)
  assert.equal(isSafeMarkdownEmbedTarget('../../assets/Figures/Figure 3.1.png'), true)
  assert.equal(isSafeMarkdownEmbedTarget('https://example.com/diagram.png'), true)

  assert.equal(isSafeMarkdownEmbedTarget('http://example.com/insecure.png'), false)
  assert.equal(isSafeMarkdownEmbedTarget('javascript:alert(1)'), false)
  assert.equal(isSafeMarkdownEmbedTarget('file:///C:/Windows/win.ini'), false)
  assert.equal(isSafeMarkdownEmbedTarget('data:image/svg+xml,<svg/>'), false)
  assert.equal(isSafeMarkdownEmbedTarget('C:\\secret\\img.png'), false)
  assert.equal(isSafeMarkdownEmbedTarget('//evil.host/share.png'), false)
  assert.equal(isSafeMarkdownEmbedTarget('notes/img.png:ads'), false)

  // Normal clickable links MUST still block relative file paths & non-https protocols
  assert.equal(isSafeMarkdownLink('../../assets/Figures/Figure%203.1.png'), false)
  assert.equal(isSafeMarkdownLink('#fn-1-1'), true)
  assert.equal(isSafeMarkdownLink('https://pele.run/'), true)

  const md = [
    '![Figure 3.1](../../assets/Figures/Figure%203.1.png)',
    '',
    '![Figure 3.2](../../assets/Figures/Figure 3.2.png "Diagram pohon")',
    '',
    'Inline icon ![badge](assets/badge.svg) inside sentence.',
    '',
    '![bad](javascript:alert(1))'
  ].join('\n')

  const readHtml = renderMarkdownWithMath(md)
  assert.match(readHtml, /<figure class="wysiwyg-embed-block"[^>]*data-embed-src="\.\.\/\.\.\/assets\/Figures\/Figure%203\.1\.png"[^>]*data-embed-alt="Figure 3\.1"/)
  assert.match(readHtml, /<figure class="wysiwyg-embed-block"[^>]*data-embed-src="\.\.\/\.\.\/assets\/Figures\/Figure 3\.2\.png"[^>]*data-embed-title="Diagram pohon"/)
  assert.match(readHtml, /<span class="wysiwyg-embed-inline"[^>]*data-embed-src="assets\/badge\.svg"/)
  assert.doesNotMatch(readHtml, /data-embed-src="javascript:|<img|<a/i)
  assert.match(readHtml, /<p>!\[bad\]\(javascript:alert\(1\)\)<\/p>/)
})

test('noteSerializer: editorDomToMarkdown round-trips embeds and footnotes cleanly without leaking backref UI', () => {
  const { el } = createMiniDom()
  const root = el('div', {}, [
    el('p', {}, [
      'Akses array membutuhkan ',
      el('span', { class: 'wysiwyg-math-inline', 'data-latex': 'O(1)' }, []),
      '.',
      el('span', { class: 'wysiwyg-footnote-ref', 'data-footnote-label': '1' }, [
        el('a', { class: 'wysiwyg-footnote-link', href: '#fn-1-1' }, ['[1]'])
      ])
    ]),
    el('figure', {
      class: 'wysiwyg-embed-block',
      'data-embed-src': '../../assets/Figures/Figure%203.1.png',
      'data-embed-alt': 'Figure 3.1',
      'data-embed-title': 'Master Tree'
    }, [
      el('figcaption', { class: 'wysiwyg-embed-caption' }, ['Figure 3.1'])
    ]),
    el('section', { class: 'wysiwyg-footnotes' }, [
      el('ol', { class: 'wysiwyg-footnotes-list' }, [
        el('li', { class: 'wysiwyg-footnote-item', 'data-footnote-label': '1' }, [
          el('p', {}, [
            'Array ',
            el('span', { class: 'wysiwyg-math-inline', 'data-latex': 'A[1..n]' }, []),
            ' di ',
            el('code', {}, ['1000']),
            '.',
            el('a', { class: 'wysiwyg-footnote-backref', href: '#fnref-1-1' }, ['↩'])
          ])
        ])
      ])
    ])
  ])

  const md = editorDomToMarkdown(root)
  assert.equal(
    md,
    [
      'Akses array membutuhkan $O(1)$.[^1]',
      '',
      '![Figure 3.1](../../assets/Figures/Figure%203.1.png "Master Tree")',
      '',
      '[^1]: Array $A[1..n]$ di `1000`.'
    ].join('\n')
  )
})

test('assetService: resolves workspace-relative image & markdown embeds securely and blocks escapes/.silicon', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-asset-test-'))
  try {
    const noteDir = path.join(tmpDir, 'notes', 'ch3')
    const figDir = path.join(tmpDir, 'assets', 'Figures')
    const hiddenDir = path.join(tmpDir, '.silicon')
    await fs.mkdir(noteDir, { recursive: true })
    await fs.mkdir(figDir, { recursive: true })
    await fs.mkdir(hiddenDir, { recursive: true })

    const notePath = path.join(noteDir, 'ram.md')
    const imgPath = path.join(figDir, 'Figure 3.1.png')
    const refNotePath = path.join(tmpDir, 'notes', 'appendix.md')
    const hiddenFile = path.join(hiddenDir, 'settings.json')

    await fs.writeFile(notePath, '# RAM', 'utf8')
    // Minimal 1x1 PNG header bytes
    await fs.writeFile(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    await fs.writeFile(refNotePath, '---\ntitle: Lampiran\n---\nIsi ringkas lampiran.', 'utf8')
    await fs.writeFile(hiddenFile, '{"secret":true}', 'utf8')

    const imgRes = await readWorkspaceAsset({
      workspacePath: tmpDir,
      currentFilePath: notePath,
      targetPath: '../../assets/Figures/Figure%203.1.png'
    })
    assert.equal(imgRes.ok, true)
    assert.equal(imgRes.kind, 'image')
    assert.equal(imgRes.fileName, 'Figure 3.1.png')
    assert.match(imgRes.dataUrl, /^data:image\/png;base64,/)

    const mdRes = await readWorkspaceAsset({
      workspacePath: tmpDir,
      currentFilePath: notePath,
      targetPath: '../appendix.md'
    })
    assert.equal(mdRes.ok, true)
    assert.equal(mdRes.kind, 'markdown')
    assert.match(mdRes.textContent, /Isi ringkas lampiran/)

    const escapeRes = await readWorkspaceAsset({
      workspacePath: tmpDir,
      currentFilePath: notePath,
      targetPath: '../../../../outside.png'
    })
    assert.equal(escapeRes.ok, false)

    const hiddenRes = await readWorkspaceAsset({
      workspacePath: tmpDir,
      currentFilePath: notePath,
      targetPath: '../../.silicon/settings.json'
    })
    assert.equal(hiddenRes.ok, false)

    const missingRes = await readWorkspaceAsset({
      workspacePath: tmpDir,
      currentFilePath: notePath,
      targetPath: '../../assets/Figures/Missing.png'
    })
    assert.equal(missingRes.ok, false)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('sessionSanitizer: persists expandedTreeFolders and noteViewModes safely with prototype guards', () => {
  const sanitized = sanitizeWorkspaceSession({
    activeMainPane: 'note',
    panels: {
      isFileTreeOpen: true,
      expandedTreeFolders: [
        'sources\\ch1',
        '/sources/ch1/',
        '.silicon/ai',
        'notes/algoritma',
        '..'
      ]
    },
    noteViewModes: {
      'D:\\Workspace\\Catatan A.md': { mainMode: 'read', viewMode: 'markdown' },
      'D:\\Workspace\\Catatan B.md': { mainMode: 'invalid', viewMode: 'raw' },
      __proto__: { mainMode: 'read', viewMode: 'visual' },
      constructor: { mainMode: 'read', viewMode: 'visual' },
      'D:\\Workspace\\Invalid.md': { mainMode: 'bogus', viewMode: 'bogus' }
    },
    lastNoteViewMode: { mainMode: 'read', viewMode: 'visual' }
  })

  assert.deepEqual(sanitized.panels.expandedTreeFolders, ['sources/ch1', 'notes/algoritma'])
  assert.deepEqual(sanitized.noteViewModes['D:/Workspace/Catatan A.md'], {
    mainMode: 'read',
    viewMode: 'markdown'
  })
  assert.deepEqual(sanitized.noteViewModes['D:/Workspace/Catatan B.md'], {
    mainMode: 'editor',
    viewMode: 'raw'
  })
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.noteViewModes, '__proto__'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(sanitized.noteViewModes, 'constructor'), false)
  assert.equal(sanitized.noteViewModes['D:/Workspace/Invalid.md'], undefined)
  assert.deepEqual(sanitized.lastNoteViewMode, { mainMode: 'read', viewMode: 'visual' })
})

test('workspaceLinks: renders workspace-relative markdown links cleanly and prevents linkify .md hijack', () => {
  const md = [
    'Lihat [Section 6.1](6.1-Heaps.md) dan [Bab 6](../ch6/6.1 Heaps.md "Pohon Heap").',
    '',
    'Tautan referensi: [Ringkasan][ref-heap].',
    '',
    'Nama berkas polos 6.1-Heaps.md atau main.py tidak boleh menjadi URL, berbeda dengan https://pele.run/ dan google.com.',
    '',
    'Tautan berbahaya [xss](javascript:alert(1)) [file](file:///C:/secret.md) [win](C:\\secret.md) tetap diblokir.',
    '',
    '[ref-heap]: 6.1-Heaps.md#definisi "Definisi"'
  ].join('\n')

  const html = renderMarkdownWithMath(md)
  assert.match(
    html,
    /<a class="wysiwyg-workspace-link" data-workspace-href="6\.1-Heaps\.md" title="6\.1-Heaps\.md" role="link" tabindex="0">Section 6\.1<\/a>/
  )
  assert.match(
    html,
    /<a class="wysiwyg-workspace-link" data-workspace-href="\.\.\/ch6\/6\.1 Heaps\.md" data-link-title="Pohon Heap" title="Pohon Heap" role="link" tabindex="0">Bab 6<\/a>/
  )
  assert.match(
    html,
    /<a class="wysiwyg-workspace-link" data-workspace-href="6\.1-Heaps\.md#definisi" data-link-title="Definisi" title="Definisi" role="link" tabindex="0">Ringkasan<\/a>/
  )

  assert.doesNotMatch(html, /http:\/\/6\.1-Heaps\.md/i)
  assert.doesNotMatch(html, /http:\/\/main\.py/i)
  assert.doesNotMatch(html, /\[Section 6\.1\]/)
  assert.match(html, /href="https:\/\/pele\.run\/"/)
  assert.match(html, /href="http:\/\/google\.com"/)
  assert.doesNotMatch(html, /(?:href|data-workspace-href)="[^"]*(?:javascript:|file:|C:\\)/i)
  assert.match(html, /\[xss\]\(javascript:alert\(1\)\)/)
  assert.equal(isSafeMarkdownLink('6.1-Heaps.md'), false)
})

test('noteSerializer: editorDomToMarkdown round-trips workspace links with spaces and titles', () => {
  const { el } = createMiniDom()
  const root = el('div', {}, [
    el('p', {}, [
      'Buka ',
      el(
        'a',
        {
          class: 'wysiwyg-workspace-link',
          'data-workspace-href': '6.1-Heaps.md'
        },
        ['Section 6.1']
      ),
      ' atau ',
      el(
        'a',
        {
          class: 'wysiwyg-workspace-link',
          'data-workspace-href': '../ch6/6.1 Heaps.md',
          'data-link-title': 'Materi Heap'
        },
        ['Bab 6']
      ),
      '.'
    ])
  ])

  const md = editorDomToMarkdown(root)
  assert.equal(
    md,
    'Buka [Section 6.1](6.1-Heaps.md) atau [Bab 6](<../ch6/6.1 Heaps.md> "Materi Heap").'
  )
})

test('assetService: resolveWorkspaceLink resolves relative files, omitted .md, fragments, and blocks escapes/.silicon', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-wslink-test-'))
  try {
    const chDir = path.join(tmpDir, 'notes', 'ch6')
    const hiddenDir = path.join(tmpDir, '.silicon')
    await fs.mkdir(chDir, { recursive: true })
    await fs.mkdir(hiddenDir, { recursive: true })

    const currentNote = path.join(chDir, 'intro.md')
    const heapsNote = path.join(chDir, '6.1-heaps.md')
    const hiddenFile = path.join(hiddenDir, 'settings.json')

    await fs.writeFile(currentNote, '# Intro', 'utf8')
    await fs.writeFile(heapsNote, '# Heaps', 'utf8')
    await fs.writeFile(hiddenFile, '{}', 'utf8')

    const directRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: currentNote,
      targetPath: '6.1-heaps.md#overview'
    })
    assert.equal(directRes.ok, true)
    assert.equal(directRes.isMarkdown, true)
    assert.equal(directRes.fragment, 'overview')
    assert.equal(directRes.relativePath, 'notes/ch6/6.1-heaps.md')

    const omittedExtRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: currentNote,
      targetPath: '6.1-heaps'
    })
    assert.equal(omittedExtRes.ok, true)
    assert.equal(omittedExtRes.isMarkdown, true)
    assert.equal(omittedExtRes.fileName, '6.1-heaps.md')

    const escapeRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: currentNote,
      targetPath: '../../../outside.md'
    })
    assert.equal(escapeRes.ok, false)

    const hiddenRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: currentNote,
      targetPath: '../../.silicon/settings.json'
    })
    assert.equal(hiddenRes.ok, false)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

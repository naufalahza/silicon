import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  parseFrontmatterAliases,
  normalizeInternalLinkTarget,
  parseMarkdownLinkTargetsFromBody,
  buildNoteLinkLookup,
  resolveNoteTarget
} from '../src/main/utils/noteLinkResolver.js'
import { resolveWorkspaceLink } from '../src/main/utils/assetService.js'
import { findExistingNoteByTitle, createNoteFile } from '../src/main/noteService.js'
import {
  markdownToReadHtml,
  markdownToEditorHtml,
  editorDomToMarkdown
} from '../src/renderer/src/lib/markdown/noteSerializer.js'
import { renderStyledMarkdownSourceHtml } from '../src/renderer/src/lib/markdown/sourceHighlight.js'

test('noteLinkResolver: parses frontmatter aliases in inline, scalar, and list YAML formats', () => {
  const fm1 = [
    'title: Asymptotic Notation',
    'aliases: [Big-O, "Theta, Omega", \'Asymptotics\']',
    'tags: [Algorithms]'
  ].join('\n')
  assert.deepEqual(parseFrontmatterAliases(fm1), ['Big-O', 'Theta, Omega', 'Asymptotics'])

  const fm2 = [
    'title: Master Theorem',
    'aliases:',
    '  - Teorema Master',
    '  - "Divide and Conquer Recurrence"',
    '  - Teorema Master',
    'tags: []'
  ].join('\n')
  assert.deepEqual(parseFrontmatterAliases(fm2), [
    'Teorema Master',
    'Divide and Conquer Recurrence'
  ])

  const fm3 = 'alias: "Single Alias"\n'
  assert.deepEqual(parseFrontmatterAliases(fm3), ['Single Alias'])
})

test('noteLinkResolver: extracts markdown relative/vault links & wikilinks while ignoring code blocks and external URLs', () => {
  const body = [
    '- [4.1 Multiplying square matrices](Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md)',
    '- [Bab 3](../Chapter-03/3.1%20Growth%20of%20Functions.md#Asymptotic%20Notation)',
    '- [Spasi](<docs/My Note.md> "Judul")',
    '- [Ref Link][heap-ref]',
    '- [[00-Introduction#Overview|Intro]] and [[TablePage\\|Alias in Table]]',
    '- Note embed: ![[Appendix Note#^key-point]]',
    '- Same note links should not make edges: [[#Local Heading]] and [Jump](#^blk1)',
    '- External & assets ignored: [Site](https://obsidian.md/help/links), ![Diagram](assets/fig1.png)',
    '',
    'Inline code `[[FakeLink]]` and `[Fake](Part-I/Fake.md)` must be ignored.',
    '',
    '```markdown',
    '- [Code Example](Part-I-Foundations/Should-Not-Link.md)',
    '[[AlsoIgnored]]',
    '```',
    '',
    '[heap-ref]: Part-II-Sorting/Chapter-06-Heapsort/6.1-Heaps.md'
  ].join('\n')

  const targets = parseMarkdownLinkTargetsFromBody(body)
  assert.deepEqual(targets, [
    'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md',
    '../Chapter-03/3.1%20Growth%20of%20Functions.md#Asymptotic%20Notation',
    'docs/My Note.md',
    'Part-II-Sorting/Chapter-06-Heapsort/6.1-Heaps.md',
    '00-Introduction#Overview',
    'TablePage',
    'Appendix Note#^key-point'
  ])
})

test('noteLinkResolver: resolves vault-root markdown links, relative paths, shortest names, titles, and aliases', () => {
  const nodes = [
    {
      id: 'README.md',
      relativePath: 'README.md',
      fileName: 'README.md',
      title: 'CLRS Index',
      aliases: ['Daftar Isi'],
      field: 'Algorithms'
    },
    {
      id: 'Part-I-Foundations/README.md',
      relativePath: 'Part-I-Foundations/README.md',
      fileName: 'README.md',
      title: 'Foundations Overview',
      aliases: [],
      field: 'Algorithms'
    },
    {
      id: 'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md',
      relativePath:
        'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md',
      fileName: '4.1-Multiplying-Square-Matrices.md',
      title: '4.1 Multiplying square matrices',
      aliases: ['Strassen Prep', 'Matrix Multiplication'],
      field: 'Algorithms'
    },
    {
      id: 'Part-I-Foundations/Chapter-03/3.1 Growth of Functions.md',
      relativePath: 'Part-I-Foundations/Chapter-03/3.1 Growth of Functions.md',
      fileName: '3.1 Growth of Functions.md',
      title: 'Growth of Functions',
      aliases: [],
      field: 'Algorithms'
    }
  ]

  const lookup = buildNoteLinkLookup(nodes)
  const subReadme = nodes[1]
  const ch4Note = nodes[2]

  // Vault-root relative markdown link from inside Part-I-Foundations/README.md
  assert.equal(
    resolveNoteTarget(
      subReadme,
      'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md',
      lookup
    )?.id,
    ch4Note.id
  )

  // Relative ../ link with %20 and #fragment
  assert.equal(
    resolveNoteTarget(
      ch4Note,
      '../Chapter-03/3.1%20Growth%20of%20Functions.md#Big-O',
      lookup
    )?.id,
    nodes[3].id
  )

  // Shortest filename without extension
  assert.equal(
    resolveNoteTarget(subReadme, '4.1-Multiplying-Square-Matrices', lookup)?.id,
    ch4Note.id
  )

  // Title lookup
  assert.equal(
    resolveNoteTarget(subReadme, '4.1 Multiplying square matrices', lookup)?.id,
    ch4Note.id
  )

  // Alias lookup with block ID fragment
  assert.equal(
    resolveNoteTarget(subReadme, 'Strassen Prep#^block-1', lookup)?.id,
    ch4Note.id
  )

  // Relative README.md prefers current folder over root README.md
  assert.equal(
    resolveNoteTarget(ch4Note, '../README.md', lookup)?.id,
    subReadme.id
  )

  // Same-note anchor returns null (no self-edge)
  assert.equal(resolveNoteTarget(ch4Note, '#Theorem', lookup), null)
  assert.equal(normalizeInternalLinkTarget('#^blk1').isSameNoteOnly, true)
})

test('assetService & noteService: resolves Obsidian vault-root, shortest-path, fragment, and alias links safely', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'silicon-obsidian-links-'))
  try {
    const ch4Dir = path.join(tmpDir, 'Part-I-Foundations', 'Chapter-04-Divide-and-Conquer')
    const hiddenDir = path.join(tmpDir, '.silicon')
    await fs.mkdir(ch4Dir, { recursive: true })
    await fs.mkdir(hiddenDir, { recursive: true })

    const partReadme = path.join(tmpDir, 'Part-I-Foundations', 'README.md')
    const targetNote = path.join(ch4Dir, '4.1-Multiplying-Square-Matrices.md')
    const hiddenSecret = path.join(hiddenDir, 'settings.json')

    await fs.writeFile(partReadme, '---\ntitle: Foundations\n---\n# Foundations', 'utf8')
    await fs.writeFile(
      targetNote,
      '---\ntitle: Multiplying Square Matrices\naliases:\n  - MatMul\n---\n## Algorithm\nDetails ^algo-block\n',
      'utf8'
    )
    await fs.writeFile(hiddenSecret, '{}', 'utf8')

    // 1. Sub-note linking via vault-root path `Part-I-Foundations/Chapter-04-.../4.1-Multiplying-Square-Matrices.md`
    const vaultRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: partReadme,
      targetPath:
        'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md#Algorithm'
    })
    assert.equal(vaultRes.ok, true)
    assert.equal(vaultRes.isMarkdown, true)
    assert.equal(vaultRes.fragment, 'Algorithm')
    assert.equal(
      vaultRes.relativePath,
      'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md'
    )

    // 2. Shortest-name / alias markdown link
    const aliasLinkRes = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: partReadme,
      targetPath: 'MatMul#^algo-block'
    })
    assert.equal(aliasLinkRes.ok, true)
    assert.equal(aliasLinkRes.fragment, '^algo-block')
    assert.equal(aliasLinkRes.fileName, '4.1-Multiplying-Square-Matrices.md')

    // 3. findExistingNoteByTitle & createNoteFile(openIfExists: true) with .md, #Heading, path, and alias
    const byPathAndHeading = await findExistingNoteByTitle(
      tmpDir,
      'Part-I-Foundations/Chapter-04-Divide-and-Conquer/4.1-Multiplying-Square-Matrices.md#Algorithm',
      null,
      partReadme
    )
    assert.equal(path.resolve(byPathAndHeading), path.resolve(targetNote))

    const openAlias = await createNoteFile({
      workspacePath: tmpDir,
      title: 'MatMul#^algo-block',
      currentFilePath: partReadme,
      openIfExists: true
    })
    assert.equal(openAlias.existed, true)
    assert.equal(openAlias.fragment, '^algo-block')
    assert.equal(path.resolve(openAlias.path), path.resolve(targetNote))

    // 4. Security boundaries remain intact
    const esc = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: partReadme,
      targetPath: '../../outside.md'
    })
    assert.equal(esc.ok, false)

    const hid = await resolveWorkspaceLink({
      workspacePath: tmpDir,
      currentFilePath: partReadme,
      targetPath: '../.silicon/settings.json'
    })
    assert.equal(hid.ok, false)
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('noteSerializer & sourceHighlight: Obsidian wikilink display formatting, table escaped pipe, and 1-to-1 highlight', () => {
  const md = [
    'Lihat [[00-Introduction]] dan [[00-Introduction#Overview]] serta [[#Local Section]].',
    '',
    '| Topik | Tautan |',
    '| --- | --- |',
    '| Matriks | [[4.1-Multiplying-Square-Matrices\\|Perkalian Matriks]] |'
  ].join('\n')

  const readHtml = markdownToReadHtml(md)
  assert.match(readHtml, /class="wysiwyg-wikilink"[^>]*data-target="00-Introduction"[^>]*>00-Introduction<\/span>/)
  assert.match(
    readHtml,
    /class="wysiwyg-wikilink"[^>]*data-target="00-Introduction#Overview"[^>]*>00-Introduction &gt; Overview<\/span>/
  )
  assert.match(
    readHtml,
    /class="wysiwyg-wikilink"[^>]*data-target="#Local Section"[^>]*>Local Section<\/span>/
  )
  assert.match(
    readHtml,
    /class="wysiwyg-wikilink"[^>]*data-target="4\.1-Multiplying-Square-Matrices"[^>]*data-alias="Perkalian Matriks"[^>]*>Perkalian Matriks<\/span>/
  )

  const editorHtml = markdownToEditorHtml(md)
  assert.match(editorHtml, /contenteditable="false"/)

  const srcHtml = renderStyledMarkdownSourceHtml(md)
  const plain = srcHtml
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
  assert.equal(plain, md)
})

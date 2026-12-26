import hljs from 'highlight.js/lib/core'
import python from 'highlight.js/lib/languages/python'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import cpp from 'highlight.js/lib/languages/cpp'
import c from 'highlight.js/lib/languages/c'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import bash from 'highlight.js/lib/languages/bash'
import json from 'highlight.js/lib/languages/json'
import yaml from 'highlight.js/lib/languages/yaml'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import markdown from 'highlight.js/lib/languages/markdown'
import diff from 'highlight.js/lib/languages/diff'
import plaintext from 'highlight.js/lib/languages/plaintext'
import {
  getCodeLanguageIconSvg,
  COPY_ACTION_ICON_SVG,
  CHECK_ACTION_ICON_SVG,
  LINE_NUMBERS_ACTION_ICON_SVG,
  FORMAT_ACTION_ICON_SVG,
  DELETE_ACTION_ICON_SVG
} from './codeLanguageIcons.js'

hljs.registerLanguage('python', python)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('cpp', cpp)
hljs.registerLanguage('c', c)
hljs.registerLanguage('go', go)
hljs.registerLanguage('java', java)
hljs.registerLanguage('rust', rust)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('json', json)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)
hljs.registerLanguage('markdown', markdown)
hljs.registerLanguage('diff', diff)
hljs.registerLanguage('plaintext', plaintext)

const PSEUDOCODE_KEYWORDS = [
  'program',
  'kamus',
  'deklarasi',
  'algoritma',
  'algorithm',
  'procedure',
  'function',
  'endprocedure',
  'endfunction',
  'begin',
  'end',
  'return',
  'const',
  'type',
  'record',
  'struct',
  'class',
  'enum',
  'var',
  'let',
  'array',
  'of',
  'set',
  'list',
  'matrix',
  'pointer',
  'if',
  'then',
  'else',
  'elif',
  'elseif',
  'endif',
  'depend',
  'on',
  'otherwise',
  'enddepend',
  'switch',
  'case',
  'default',
  'endcase',
  'endswitch',
  'for',
  'each',
  'to',
  'downto',
  'step',
  'by',
  'do',
  'endfor',
  'while',
  'endwhile',
  'repeat',
  'until',
  'loop',
  'endloop',
  'break',
  'continue',
  'exit',
  'input',
  'output',
  'inout',
  'ref',
  'read',
  'write',
  'print',
  'println',
  'and',
  'or',
  'not',
  'xor',
  'in',
  'is',
  'div',
  'mod',
  'void',
  'new',
  'delete',
  'pass',
  'raise',
  'throw',
  'try',
  'catch',
  'yield',
  'async',
  'await'
]

const PSEUDOCODE_LITERALS = ['true', 'false', 'null', 'nil', 'none', 'undefined']

const PSEUDOCODE_BUILT_INS = [
  'integer',
  'real',
  'char',
  'string',
  'boolean',
  'int',
  'float',
  'double',
  'bool',
  'byte',
  'length',
  'size',
  'len',
  'append',
  'push',
  'pop',
  'enqueue',
  'dequeue',
  'swap',
  'min',
  'max',
  'abs',
  'floor',
  'ceil',
  'round',
  'sqrt',
  'pow',
  'ord',
  'chr',
  'typeof',
  'sizeof'
]

const PSEUDOCODE_NON_CALL_KEYWORDS = [
  'if',
  'while',
  'for',
  'until',
  'depend',
  'switch',
  'return',
  'not',
  'and',
  'or',
  'xor',
  'div',
  'mod',
  'in',
  'is',
  'else',
  'elif',
  'elseif',
  'then',
  'do',
  'to',
  'downto',
  'of',
  'on',
  'case',
  'program',
  'kamus',
  'deklarasi',
  'algoritma',
  'procedure',
  'function',
  'algorithm',
  'begin',
  'end',
  'type',
  'record',
  'struct',
  'class',
  'enum',
  'const',
  'var',
  'let',
  'array',
  'repeat',
  ...PSEUDOCODE_LITERALS,
  ...PSEUDOCODE_BUILT_INS
]

const PSEUDOCODE_RESERVED_PATTERN = [...PSEUDOCODE_KEYWORDS, ...PSEUDOCODE_LITERALS, ...PSEUDOCODE_BUILT_INS].join('|')
const PSEUDOCODE_PASCAL_TYPE_LOOKAHEAD = `(?!(?:${PSEUDOCODE_RESERVED_PATTERN})\\b)[A-Z][a-zA-Z0-9_]*[a-z][a-zA-Z0-9_]*(?!\\s*(?:\\(|←|<-))`

hljs.registerLanguage('pseudocode', () => ({
  name: 'pseudocode',
  // Case-sensitivity tetap aktif agar konstanta ALL_CAPS & tipe PascalCase tidak tertukar dengan variabel biasa,
  // sementara mode keyword/literal/built_in memakai flag /i secara eksplisit.
  case_insensitive: false,
  contains: [
    hljs.HASH_COMMENT_MODE,
    hljs.C_LINE_COMMENT_MODE,
    hljs.C_BLOCK_COMMENT_MODE,
    // Komentar kurung kurawal standar Rinaldi Munir ({ ... }), menghindari '{' kosong di akhir baris pada blok gaya C
    hljs.COMMENT(/\{(?![ \t]*$)/, /\}/),
    hljs.QUOTE_STRING_MODE,
    hljs.APOS_STRING_MODE,
    {
      match: [/\b(?:procedure|function|algorithm)\b/i, /[ \t]+/, /[a-zA-Z_][a-zA-Z0-9_]*/],
      scope: { 1: 'keyword', 3: 'title.function' }
    },
    {
      match: [/\b(?:program|type|record|struct|class|enum)\b/i, /[ \t]+/, /[a-zA-Z_][a-zA-Z0-9_]*/],
      scope: { 1: 'keyword', 3: 'title.class' }
    },
    {
      match: [/->/, /[ \t]+/, new RegExp(PSEUDOCODE_PASCAL_TYPE_LOOKAHEAD)],
      scope: { 1: 'operator', 3: 'type' }
    },
    {
      match: [/\bof\b/i, /[ \t]+/, new RegExp(PSEUDOCODE_PASCAL_TYPE_LOOKAHEAD)],
      scope: { 1: 'keyword', 3: 'type' }
    },
    {
      match: [/:/, /[ \t]+/, new RegExp(PSEUDOCODE_PASCAL_TYPE_LOOKAHEAD)],
      scope: { 1: 'punctuation', 3: 'type' }
    },
    {
      match: [new RegExp(`(?!(?:${PSEUDOCODE_RESERVED_PATTERN})\\b)[A-Z][a-zA-Z0-9_]*[a-z][a-zA-Z0-9_]*`), /::/, /[a-zA-Z_][a-zA-Z0-9_]*/],
      scope: { 1: 'type', 2: 'operator', 3: 'property' }
    },
    {
      scope: 'title.function',
      match: new RegExp(`\\b(?!(?:${PSEUDOCODE_NON_CALL_KEYWORDS.join('|')})\\b)[a-zA-Z_][a-zA-Z0-9_]*(?=\\s*\\()`, 'i')
    },
    {
      scope: 'literal',
      match: new RegExp(`\\b(?:${PSEUDOCODE_LITERALS.join('|')})\\b`, 'i')
    },
    {
      scope: 'built_in',
      match: new RegExp(`\\b(?:${PSEUDOCODE_BUILT_INS.join('|')})\\b`, 'i')
    },
    {
      scope: 'keyword',
      match: new RegExp(`\\b(?:${PSEUDOCODE_KEYWORDS.join('|')})\\b`, 'i')
    },
    {
      match: [/\./, /(?!\d)[a-zA-Z_][a-zA-Z0-9_]*(?!\s*\()/],
      scope: { 1: 'punctuation', 2: 'property' }
    },
    {
      // Harus memerlukan digit setelah titik agar rentang '1..100' tetap terpisah menjadi angka '1', operator '..', dan angka '100'
      scope: 'number',
      match: /\b(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/
    },
    {
      scope: 'operator',
      match: /←|<-|->|:=|\.\.|::|≠|!=|<=|>=|<>|\+\+|--|&&|\|\||[=<>+\-*/%^!&|]/
    },
    {
      scope: 'punctuation',
      match: /[()[\]{}:,;.]/
    },
    {
      scope: 'variable.constant',
      match: /\b[A-Z][A-Z0-9_]+\b/
    },
    {
      scope: 'variable',
      match: /\b[a-zA-Z_][a-zA-Z0-9_]*\b/
    }
  ]
}))

hljs.registerLanguage('mermaid', () => ({
  name: 'mermaid',
  case_insensitive: false,
  keywords: {
    keyword:
      'graph flowchart sequenceDiagram classDiagram stateDiagram stateDiagram-v2 erDiagram gantt pie journey gitGraph mindmap timeline quadrantChart subgraph end participant actor note over left right of loop alt else opt par and rect activate deactivate style classDef class click direction TB TD BT RL LR',
    literal: 'true false'
  },
  contains: [
    { className: 'comment', begin: /%%/, end: /$/ },
    hljs.QUOTE_STRING_MODE,
    { className: 'operator', begin: /-->|==>|-.->|--x|--o|<-->|---|-.-|<<|>>/ },
    hljs.C_NUMBER_MODE
  ]
}))

export const CODE_LANGUAGES = [
  'plaintext',
  'javascript',
  'typescript',
  'python',
  'go',
  'cpp',
  'c',
  'rust',
  'java',
  'sql',
  'bash',
  'json',
  'yaml',
  'html',
  'css',
  'markdown',
  'pseudocode',
  'mermaid'
]

const LANGUAGE_ALIASES = {
  py: 'python',
  python3: 'python',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  h: 'c',
  golang: 'go',
  rs: 'rust',
  sh: 'bash',
  zsh: 'bash',
  shell: 'bash',
  console: 'bash',
  yml: 'yaml',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  scss: 'css',
  less: 'css',
  md: 'markdown',
  text: 'plaintext',
  txt: 'plaintext',
  plain: 'plaintext',
  pseudo: 'pseudocode',
  algo: 'pseudocode',
  algoritma: 'pseudocode',
  mmd: 'mermaid'
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function normalizeDisplayLanguage(lang = 'plaintext') {
  const raw = String(lang || 'plaintext').trim().toLowerCase()
  if (!raw) return 'plaintext'
  if (raw === 'py' || raw === 'python3') return 'python'
  if (raw === 'js' || raw === 'mjs' || raw === 'cjs' || raw === 'jsx') return 'javascript'
  if (raw === 'ts' || raw === 'tsx') return 'typescript'
  if (raw === 'c++' || raw === 'cc' || raw === 'cxx' || raw === 'hpp' || raw === 'cplusplus') return 'cpp'
  if (raw === 'h') return 'c'
  if (raw === 'md') return 'markdown'
  if (raw === 'htm' || raw === 'svg') return 'html'
  if (raw === 'golang') return 'go'
  if (raw === 'rs') return 'rust'
  if (raw === 'yml') return 'yaml'
  if (raw === 'sh' || raw === 'zsh' || raw === 'shell') return 'bash'
  if (raw === 'text' || raw === 'txt' || raw === 'plain') return 'plaintext'
  if (raw === 'pseudo' || raw === 'algo' || raw === 'algoritma') return 'pseudocode'
  if (raw === 'mmd') return 'mermaid'
  return raw
}

export function resolveHljsLanguage(lang = 'plaintext') {
  const raw = String(lang || 'plaintext').trim().toLowerCase()
  if (!raw || raw === 'plaintext' || raw === 'text' || raw === 'txt' || raw === 'plain') {
    return 'plaintext'
  }
  const mapped = LANGUAGE_ALIASES[raw] || raw
  return hljs.getLanguage(mapped) ? mapped : 'plaintext'
}

export function highlightCodeHtml(code = '', lang = 'plaintext') {
  const rawCode = String(code ?? '').replace(/\r\n/g, '\n')
  const hljsLang = resolveHljsLanguage(lang)
  if (!rawCode) {
    return { html: '', language: hljsLang }
  }
  if (hljsLang === 'plaintext') {
    return { html: escapeHtml(rawCode), language: 'plaintext' }
  }
  try {
    const result = hljs.highlight(rawCode, { language: hljsLang, ignoreIllegals: true })
    return { html: result.value, language: hljsLang }
  } catch {
    return { html: escapeHtml(rawCode), language: hljsLang }
  }
}

function wrapHighlightedLines(highlightedHtml, rawCode, { lang = 'plaintext', highlightLines = [] } = {}) {
  const htmlLines = String(highlightedHtml ?? '').split('\n')
  const rawLines = String(rawCode ?? '').replace(/\r\n/g, '\n').split('\n')
  const highlightSet = new Set(Array.isArray(highlightLines) ? highlightLines : [])
  const isDiff = lang === 'diff'
  const openSpanTags = []

  const wrapped = htmlLines.map((lineHtml, index) => {
    const prefix = openSpanTags.join('')
    const tagRegex = /<\/?span(?:\s[^>]*)?>/g
    let match
    while ((match = tagRegex.exec(lineHtml)) !== null) {
      const tag = match[0]
      if (tag.startsWith('</')) {
        openSpanTags.pop()
      } else {
        openSpanTags.push(tag)
      }
    }
    const suffix = openSpanTags.length > 0 ? '</span>'.repeat(openSpanTags.length) : ''

    const classes = ['wysiwyg-code-line']
    if (highlightSet.has(index + 1)) classes.push('is-highlighted')
    if (isDiff) {
      const rawLine = rawLines[index] || ''
      if (rawLine.startsWith('@@')) classes.push('is-diff-hunk')
      else if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) classes.push('is-diff-add')
      else if (rawLine.startsWith('-') && !rawLine.startsWith('---')) classes.push('is-diff-del')
    }

    return `<span class="${classes.join(' ')}">${prefix}${lineHtml}${suffix}</span>`
  })

  return wrapped.join('\n')
}

export function buildHighlightedCodeBlockHtml(lang = 'plaintext', code = '', editable = false, meta = {}) {
  const cleanLang = normalizeDisplayLanguage(lang)
  const { html: highlightedHtml, language: hljsLang } = highlightCodeHtml(code, cleanLang)
  const iconSvg = getCodeLanguageIconSvg(cleanLang)
  const title = typeof meta?.title === 'string' ? meta.title.trim() : ''
  const highlightLines = Array.isArray(meta?.highlightLines) ? meta.highlightLines : []
  const showLineNumbers =
    meta?.showLineNumbers === true ? true : meta?.showLineNumbers === false ? false : null
  const rawMeta = typeof meta?.rawMeta === 'string' ? meta.rawMeta.trim() : ''

  const lineNumberAttr = showLineNumbers === null ? '' : ` data-line-numbers="${showLineNumbers}"`
  const metaAttr = rawMeta ? ` data-meta="${escapeHtml(rawMeta)}"` : ''
  const titleAttr = title ? ` data-title="${escapeHtml(title)}"` : ''
  const copyButtonHtml = `<button type="button" class="wysiwyg-code-icon-btn wysiwyg-code-copy" data-action="copy-code" aria-label="Salin kode" title="Salin kode">${COPY_ACTION_ICON_SVG}${CHECK_ACTION_ICON_SVG}</button>`
  const lineNumberToggleHtml = `<button type="button" class="wysiwyg-code-icon-btn wysiwyg-code-lines-toggle" data-action="toggle-code-line-numbers" aria-label="Tampilkan atau sembunyikan nomor baris" title="${showLineNumbers === true ? 'Sembunyikan nomor baris' : 'Tampilkan nomor baris'}" aria-pressed="${showLineNumbers === true ? 'true' : 'false'}">${LINE_NUMBERS_ACTION_ICON_SVG}</button>`

  if (!editable) {
    const labelHtml = title
      ? `<span class="wysiwyg-code-title">${escapeHtml(title)}</span><span class="wysiwyg-code-lang-pill">${escapeHtml(cleanLang)}</span>`
      : `<span class="wysiwyg-code-lang-label">${escapeHtml(cleanLang)}</span>`
    const bodyHtml = wrapHighlightedLines(highlightedHtml, code, {
      lang: hljsLang,
      highlightLines
    })
    return `<div class="wysiwyg-code-block" data-lang="${escapeHtml(cleanLang)}"${lineNumberAttr}${metaAttr}${titleAttr}><div class="wysiwyg-code-header"><div class="wysiwyg-code-heading">${iconSvg}${labelHtml}</div><div class="wysiwyg-code-actions">${lineNumberToggleHtml}${copyButtonHtml}</div></div><pre><code dir="ltr" class="hljs language-${escapeHtml(hljsLang)}">${bodyHtml}</code></pre></div>`
  }

  const optionsHtml = CODE_LANGUAGES.map(
    (l) => `<option value="${l}"${l === cleanLang ? ' selected' : ''}>${l}</option>`
  ).join('')
  const extraOption = CODE_LANGUAGES.includes(cleanLang)
    ? ''
    : `<option value="${escapeHtml(cleanLang)}" selected>${escapeHtml(cleanLang)}</option>`
  const formatButtonHtml = `<button type="button" class="wysiwyg-code-icon-btn wysiwyg-code-format" data-action="format-code" aria-label="Rapikan kode" title="Rapikan / format kode">${FORMAT_ACTION_ICON_SVG}</button>`
  const deleteButtonHtml = `<button type="button" class="wysiwyg-code-icon-btn wysiwyg-code-delete" data-action="delete-code" aria-label="Hapus blok kode" title="Hapus blok kode">${DELETE_ACTION_ICON_SVG}</button>`

  return `<div class="wysiwyg-code-block" data-lang="${escapeHtml(cleanLang)}"${lineNumberAttr}${metaAttr}${titleAttr}><div class="wysiwyg-code-header" contenteditable="false"><div class="wysiwyg-code-heading"><span class="wysiwyg-code-icon-slot">${iconSvg}</span><select class="wysiwyg-code-lang-select" aria-label="Bahasa kode">${extraOption}${optionsHtml}</select></div><div class="wysiwyg-code-actions">${formatButtonHtml}${lineNumberToggleHtml}${copyButtonHtml}${deleteButtonHtml}</div></div><pre><code dir="ltr" contenteditable="true" spellcheck="false" class="hljs language-${escapeHtml(hljsLang)}">${highlightedHtml}</code></pre></div>`
}

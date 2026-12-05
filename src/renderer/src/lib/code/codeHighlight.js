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

hljs.registerLanguage('pseudocode', () => ({
  name: 'pseudocode',
  case_insensitive: true,
  keywords: {
    keyword:
      'algorithm function procedure begin end return if then else elif endif for each to downto while do endwhile repeat until switch case default break continue input output print read write var let const',
    literal: 'true false null nil none',
    built_in: 'length size append push pop swap min max abs floor ceil'
  },
  contains: [
    hljs.HASH_COMMENT_MODE,
    hljs.C_LINE_COMMENT_MODE,
    hljs.C_BLOCK_COMMENT_MODE,
    hljs.QUOTE_STRING_MODE,
    hljs.APOS_STRING_MODE,
    hljs.C_NUMBER_MODE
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
  if (raw === 'js' || raw === 'mjs' || raw === 'cjs') return 'javascript'
  if (raw === 'ts') return 'typescript'
  if (raw === 'c++' || raw === 'cc' || raw === 'cxx') return 'cpp'
  if (raw === 'golang') return 'go'
  if (raw === 'rs') return 'rust'
  if (raw === 'yml') return 'yaml'
  if (raw === 'sh' || raw === 'zsh' || raw === 'shell') return 'bash'
  if (raw === 'text' || raw === 'txt' || raw === 'plain') return 'plaintext'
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

export function buildHighlightedCodeBlockHtml(lang = 'plaintext', code = '', editable = false) {
  const cleanLang = normalizeDisplayLanguage(lang)
  const { html: highlightedHtml, language: hljsLang } = highlightCodeHtml(code, cleanLang)

  if (!editable) {
    return `<div class="wysiwyg-code-block" data-lang="${escapeHtml(cleanLang)}"><div class="wysiwyg-code-header"><span class="wysiwyg-code-lang-label">${escapeHtml(cleanLang)}</span><div class="wysiwyg-code-actions"><button type="button" class="wysiwyg-code-copy" data-action="copy-code" title="Salin kode">Salin</button></div></div><pre><code class="hljs language-${escapeHtml(hljsLang)}">${highlightedHtml}</code></pre></div>`
  }

  const optionsHtml = CODE_LANGUAGES.map(
    (l) => `<option value="${l}"${l === cleanLang ? ' selected' : ''}>${l}</option>`
  ).join('')
  const extraOption = CODE_LANGUAGES.includes(cleanLang)
    ? ''
    : `<option value="${escapeHtml(cleanLang)}" selected>${escapeHtml(cleanLang)}</option>`

  return `<div class="wysiwyg-code-block" data-lang="${escapeHtml(cleanLang)}"><div class="wysiwyg-code-header" contenteditable="false"><select class="wysiwyg-code-lang-select" aria-label="Bahasa kode">${extraOption}${optionsHtml}</select><div class="wysiwyg-code-actions"><button type="button" class="wysiwyg-code-format" data-action="format-code" title="Rapikan / format kode">Rapikan</button><button type="button" class="wysiwyg-code-copy" data-action="copy-code" title="Salin kode">Salin</button><button type="button" class="wysiwyg-code-delete" data-action="delete-code" title="Hapus blok kode">×</button></div></div><pre><code contenteditable="true" spellcheck="false" class="hljs language-${escapeHtml(hljsLang)}">${highlightedHtml}</code></pre></div>`
}

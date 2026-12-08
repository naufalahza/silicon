import {
  renderEnhancedKatexHtml,
  extractMarkdownMath,
  applyMathPlaceholders
} from './mathUtils.js'
import { createSafeMarkdownIt } from './markdownRenderer.js'
import {
  CODE_LANGUAGES,
  buildHighlightedCodeBlockHtml,
  escapeHtml as escapeCodeHtml
} from '../code/codeHighlight.js'
import { buildMermaidBlockHtml } from './mermaidRenderer.js'

const MAX_READ_HTML_CACHE_ENTRIES = 400
const readHtmlCache = new Map()

function setReadHtmlCache(key, value) {
  if (readHtmlCache.has(key)) {
    readHtmlCache.delete(key)
  } else if (readHtmlCache.size >= MAX_READ_HTML_CACHE_ENTRIES) {
    const oldestKey = readHtmlCache.keys().next().value
    if (oldestKey !== undefined) {
      readHtmlCache.delete(oldestKey)
    }
  }
  readHtmlCache.set(key, value)
}

export { CODE_LANGUAGES, buildMermaidBlockHtml }

export const NOTE_TEMPLATES = [
  {
    id: 'blank',
    name: 'Catatan Kosong',
    description: 'Lembar kosong bersih untuk langsung menulis catatan.',
    buildBody: () => ''
  },
  {
    id: 'summary',
    name: 'Ringkasan Materi',
    description: 'Struktur ringkas untuk discovery learning: konsep, cara kerja, dan referensi.',
    buildBody: (title) =>
      `## Konsep Utama\n\nJelaskan inti dari **${title}** dengan bahasamu sendiri.\n\n## Cara Kerja & Mekanisme\n\n- Poin mekanisme pertama\n- Poin mekanisme kedua\n\n## Contoh & Penerapan di Software Engineering\n\n\`\`\`plaintext\n// Tulis ilustrasi kode atau alur di sini\n\`\`\`\n\n## Daftar Periksa Pemahaman\n\n- [ ] Memahami definisi dan alasan penggunaan\n- [ ] Mampu menjelaskan trade-off utama\n- [ ] Sudah mengerjakan latihan terkait\n\n## Referensi Bacaan\n\n- \n`
  },
  {
    id: 'concept',
    name: 'Catatan Konsep',
    description: 'Format terstruktur untuk definisi, rumus/analisis, dan koneksi konsep.',
    buildBody: (title) =>
      `## Definisi\n\n**${title}** adalah ...\n\n## Analisis & Trade-off\n\n| Aspek | Kelebihan | Keterbatasan |\n| --- | --- | --- |\n| Performa | | |\n| Kompleksitas | | |\n\n## Koneksi Konsep\n\n> Hubungkan catatan ini dengan topik lain menggunakan \`[[Nama Catatan]]\`.\n`
  }
]

function escapeHtml(str) {
  return escapeCodeHtml(str)
}

function unquoteYaml(val) {
  const s = String(val ?? '').trim()
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'")
  }
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/\\([\\"])/g, '$1')
  }
  return s
}

function escapeYamlScalar(value) {
  const str = String(value ?? '').trim()
  if (!str) return '""'
  if (/[:#[\]{}&*!|>'"%@`,?]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
  }
  return str
}

/**
 * Memisahkan YAML frontmatter dan isi Markdown dari file catatan (.md)
 */
export function parseNoteDocument(rawMarkdown = '', fallbackTitle = 'Tanpa Judul') {
  const normalized = String(rawMarkdown || '').replace(/\r\n/g, '\n')
  const frontmatter = {
    title: fallbackTitle,
    tags: [],
    links: [],
    extraLines: []
  }

  let body = normalized
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)

  if (fmMatch) {
    const fmBlock = fmMatch[1]
    body = normalized.slice(fmMatch[0].length).replace(/^\n+/, '')

    const lines = fmBlock.split('\n')
    let activeListKey = null

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue

      const titleMatch = line.match(/^title:[ \t]*(.*?)[ \t]*$/)
      if (titleMatch) {
        frontmatter.title = unquoteYaml(titleMatch[1]) || fallbackTitle
        activeListKey = null
        continue
      }

      const masteryMatch = line.match(/^(?:mastery|penguasaan):[ \t]*(.*?)[ \t]*$/i)
      if (masteryMatch) {
        activeListKey = null
        continue
      }

      // Inline array: tags: [A, B] or tags: []
      const inlineListMatch = line.match(/^(tags|bidang|links|connections):[ \t]*\[(.*)\][ \t]*$/i)
      if (inlineListMatch) {
        const key = inlineListMatch[1].toLowerCase()
        const rawItems = inlineListMatch[2].trim()
        if (rawItems) {
          const parsedItems = rawItems
            .split(',')
            .map((s) => unquoteYaml(s))
            .filter(Boolean)
          if (key === 'tags' || key === 'bidang') {
            frontmatter.tags.push(...parsedItems)
          } else {
            frontmatter.links.push(...parsedItems)
          }
        }
        activeListKey = null
        continue
      }

      const listHeaderMatch = line.match(/^([a-zA-Z0-9_-]+):\s*$/)
      if (listHeaderMatch) {
        const key = listHeaderMatch[1].toLowerCase()
        if (key === 'tags' || key === 'bidang' || key === 'links' || key === 'connections') {
          activeListKey = key
          continue
        }
        activeListKey = null
        frontmatter.extraLines.push(line)
        continue
      }

      const listItemMatch = line.match(/^\s*-\s*(.+?)\s*$/)
      if (listItemMatch && activeListKey) {
        const val = unquoteYaml(listItemMatch[1])
        if (val) {
          if (activeListKey === 'tags' || activeListKey === 'bidang') {
            if (!frontmatter.tags.includes(val)) frontmatter.tags.push(val)
          } else if (activeListKey === 'links' || activeListKey === 'connections') {
            if (!frontmatter.links.includes(val)) frontmatter.links.push(val)
          }
        }
        continue
      }

      activeListKey = null
      frontmatter.extraLines.push(line)
    }
  }

  return {
    frontmatter,
    body
  }
}

/**
 * Menggabungkan kembali frontmatter YAML dan isi body Markdown
 */
export function serializeNoteDocument(frontmatter, body = '') {
  const title = String(frontmatter?.title || 'Tanpa Judul').trim()
  const tags = Array.isArray(frontmatter?.tags)
    ? [...new Set(frontmatter.tags.map((t) => String(t || '').trim()).filter(Boolean))]
    : []
  const links = Array.isArray(frontmatter?.links)
    ? [...new Set(frontmatter.links.map((l) => String(l || '').trim()).filter(Boolean))]
    : []
  const extraLines = Array.isArray(frontmatter?.extraLines)
    ? frontmatter.extraLines.filter((l) => String(l || '').trim())
    : []

  const fmParts = [`title: ${escapeYamlScalar(title)}`]
  if (tags.length > 0) {
    fmParts.push(`tags:\n${tags.map((t) => `  - ${escapeYamlScalar(t)}`).join('\n')}`)
  } else {
    fmParts.push('tags: []')
  }
  if (links.length > 0) {
    fmParts.push(`links:\n${links.map((l) => `  - ${escapeYamlScalar(l)}`).join('\n')}`)
  }
  for (const extra of extraLines) {
    fmParts.push(extra)
  }

  const cleanBody = String(body || '').replace(/\r\n/g, '\n').replace(/^\n+/, '').replace(/\n+$/, '')
  return `---\n${fmParts.join('\n')}\n---\n\n${cleanBody ? `${cleanBody}\n` : ''}`
}

/**
 * Merender ekspresi LaTeX menggunakan KaTeX secara aman
 */
export function renderKatexHtml(latex, displayMode = false, options = {}) {
  const clean = String(latex || '').trim()
  if (!clean) {
    return `<span class="wysiwyg-math-empty">${displayMode ? 'Klik untuk menulis rumus matematika...' : 'rumus'}</span>`
  }
  const { html } = renderEnhancedKatexHtml(clean, {
    displayMode,
    compactInlineFractions: Boolean(options?.compactInlineFractions),
    includeMathml: options?.includeMathml !== false
  })
  return html || `<code class="wysiwyg-math-error">${escapeHtml(clean)}</code>`
}

export function buildCodeBlockHtml(lang = 'plaintext', code = '', editable = true) {
  return buildHighlightedCodeBlockHtml(lang, code, editable)
}

export function buildMathBlockHtml(latex = '', editable = true, includeMathml = true) {
  const clean = String(latex || '').trim()
  const rendered = renderKatexHtml(clean, true, { includeMathml })
  const ceAttr = editable ? ' contenteditable="false"' : ''
  const escaped = escapeHtml(clean)
  return `<div class="wysiwyg-math-block"${ceAttr} data-latex="${escaped}" data-math-latex="${escaped}" title="${editable ? 'Klik untuk menyunting rumus' : ''}"><div class="wysiwyg-math-rendered">${rendered}</div></div>`
}

export function buildInlineMathHtml(
  latex = '',
  editable = true,
  compactInlineFractions = false,
  includeMathml = true
) {
  const clean = String(latex || '').trim()
  const ceAttr = editable ? ' contenteditable="false"' : ''
  const escaped = escapeHtml(clean)
  if (!clean) {
    return `<span class="wysiwyg-math-inline"${ceAttr} data-latex="" data-math-latex="" title="${editable ? 'Klik untuk menyunting rumus' : ''}"><span class="wysiwyg-math-empty">rumus</span></span>`
  }
  const { html, wasCompacted } = renderEnhancedKatexHtml(clean, {
    displayMode: false,
    compactInlineFractions: Boolean(compactInlineFractions),
    includeMathml
  })
  const rendered = html || `<code class="wysiwyg-math-error">${escaped}</code>`
  const compactCls = wasCompacted ? ' is-compacted-math' : ''
  return `<span class="wysiwyg-math-inline${compactCls}"${ceAttr} data-latex="${escaped}" data-math-latex="${escaped}" title="${editable ? 'Klik untuk menyunting rumus' : ''}">${rendered}</span>`
}

function formatWikilinkDefaultDisplay(cleanTarget = '') {
  const hashIdx = cleanTarget.indexOf('#')
  if (hashIdx === -1) return cleanTarget
  const pathPart = cleanTarget.slice(0, hashIdx).trim()
  const fragPart = cleanTarget.slice(hashIdx + 1).trim()
  const fragDisplay = fragPart
    .split('#')
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' > ')
  if (pathPart && fragDisplay) return `${pathPart} > ${fragDisplay}`
  if (fragDisplay) return fragDisplay
  return cleanTarget
}

export function buildWikilinkHtml(target = '', alias = '', editable = true) {
  const cleanTarget = String(target || '').trim()
  const cleanAlias = String(alias || '').trim()
  const display = cleanAlias || formatWikilinkDefaultDisplay(cleanTarget)
  const ceAttr = editable ? ' contenteditable="false"' : ''
  const titleText = cleanTarget.startsWith('#')
    ? `Lompat ke bagian: ${cleanTarget}`
    : `Buka catatan: ${cleanTarget}`
  return `<span class="wysiwyg-wikilink"${ceAttr} data-target="${escapeHtml(cleanTarget)}" data-alias="${escapeHtml(cleanAlias)}" title="${escapeHtml(titleText)}">${escapeHtml(display)}</span>`
}

function createMarkdownRenderer(editable = true) {
  return createSafeMarkdownIt({
    breaks: false,
    typographer: false,
    wrapTables: false,
    editable,
    renderCodeBlock: (lang, code) => buildCodeBlockHtml(lang, code, editable)
  })
}

/**
 * Melindungi blok kode & kode inline sebelum mengekstrak sintaks LaTeX dan [[Wikilink]]
 */
function preprocessCustomSyntax(markdownBody, editable = true, options = {}) {
  const compactInlineFractions = Boolean(options?.compactInlineFractions)
  const includeMathml = options?.includeMathml !== false
  return extractMarkdownMath(markdownBody, {
    inline: false,
    tokenPrefix: 'WYSIWYG',
    renderBlock: (latex) => buildMathBlockHtml(latex, editable, includeMathml),
    renderInline: (latex) => buildInlineMathHtml(latex, editable, compactInlineFractions, includeMathml),
    onBeforeRestoreCode: (text, makeToken) =>
      text.replace(/(?<!!)\[\[([^\]\n]+?)\]\]/g, (_m, inner) => {
        const splitIdx = inner.indexOf('|')
        const rawTarget = splitIdx !== -1 ? inner.slice(0, splitIdx).replace(/\\$/, '') : inner
        const rawAlias = splitIdx !== -1 ? inner.slice(splitIdx + 1) : ''
        if (!rawTarget.trim()) return _m
        return makeToken(buildWikilinkHtml(rawTarget, rawAlias, editable), false)
      })
  })
}

function postprocessRenderedHtml(html, placeholders, tokenPrefix, editable = true) {
  let out = applyMathPlaceholders(html, placeholders, tokenPrefix)

  // Konversi item task list (- [ ] / - [x]) menjadi checkbox interaktif
  const ceAttr = editable ? ' contenteditable="false"' : ''
  out = out.replace(
    /<li>\s*(?:<p>)?\[([ xX])\]\s*([\s\S]*?)(?:<\/p>)?\s*<\/li>/g,
    (_m, mark, content) => {
      const checked = mark.toLowerCase() === 'x'
      return `<li class="wysiwyg-task-item" data-checked="${checked ? 'true' : 'false'}"><label class="wysiwyg-task-check"${ceAttr}><input type="checkbox"${checked ? ' checked' : ''} /></label><span class="wysiwyg-task-text">${content}</span></li>`
    }
  )

  return out
}

const editableMd = createMarkdownRenderer(true)
const readMd = createMarkdownRenderer(false)

/**
 * Mengonversi isi Markdown catatan ke HTML siap-edit untuk kanvas WYSIWYG
 */
export function markdownToEditorHtml(markdownBody = '', options = {}) {
  const trimmed = String(markdownBody || '').trim()
  if (!trimmed) {
    return '<p><br></p>'
  }
  const { text, placeholders, tokenPrefix } = preprocessCustomSyntax(markdownBody, true, options)
  const rendered = editableMd.render(text)
  const finalHtml = postprocessRenderedHtml(rendered, placeholders, tokenPrefix, true).trim()
  return finalHtml || '<p><br></p>'
}

/**
 * Mengonversi isi Markdown catatan ke HTML mode Baca (Pratinjau)
 */
export function markdownToReadHtml(markdownBody = '', options = {}) {
  const src = String(markdownBody || '')
  const trimmed = src.trim()
  if (!trimmed) {
    return ''
  }

  const compactFlag = options?.compactInlineFractions ? 1 : 0
  const mathmlFlag = options?.includeMathml === false ? 0 : 1
  const canCache = src.length <= 24000
  const cacheKey = canCache ? `${compactFlag}|${mathmlFlag}|${src}` : ''

  if (canCache && readHtmlCache.has(cacheKey)) {
    const cached = readHtmlCache.get(cacheKey)
    readHtmlCache.delete(cacheKey)
    readHtmlCache.set(cacheKey, cached)
    return cached
  }

  const { text, placeholders, tokenPrefix } = preprocessCustomSyntax(src, false, options)
  const rendered = readMd.render(text)
  const result = postprocessRenderedHtml(rendered, placeholders, tokenPrefix, false)

  if (canCache) {
    setReadHtmlCache(cacheKey, result)
  }

  return result
}

function serializeEmbedElement(el) {
  const src = (el.getAttribute('data-embed-src') || '').trim()
  if (!src) return ''
  const alt = (el.getAttribute('data-embed-alt') || '').replace(/[\r\n]+/g, ' ').trim()
  const title = (el.getAttribute('data-embed-title') || '').replace(/[\r\n]+/g, ' ').trim()
  const formattedSrc =
    /[\s()]/.test(src) && !(src.startsWith('<') && src.endsWith('>')) ? `<${src}>` : src
  const escapedTitle = title ? ` "${title.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : ''
  return `![${alt}](${formattedSrc}${escapedTitle})`
}

function serializeFootnotesSection(sectionEl) {
  const items = Array.from(
    sectionEl.querySelectorAll('ol.wysiwyg-footnotes-list > li.wysiwyg-footnote-item')
  )
  if (items.length === 0) return ''
  const defs = []
  for (const li of items) {
    const label = (
      li.getAttribute('data-footnote-label') ||
      li.getAttribute('data-footnote-index') ||
      ''
    ).trim()
    if (!label) continue
    const bodyMd = serializeContainerChildren(li).trim()
    if (!bodyMd) {
      defs.push(`[^${label}]:`)
      continue
    }
    const lines = bodyMd.split('\n')
    const formattedLines = [
      `[^${label}]: ${lines[0]}`,
      ...lines.slice(1).map((line) => (line.trim() ? `    ${line}` : ''))
    ]
    defs.push(formattedLines.join('\n').trimEnd())
  }
  return defs.join('\n\n')
}

/**
 * Mengonversi elemen inline DOM di dalam editor WYSIWYG menjadi sintaks Markdown
 */
function serializeInlineNodes(node) {
  if (!node) return ''

  if (node.nodeType === Node.TEXT_NODE) {
    return (node.nodeValue || '').replace(/\u00A0/g, ' ')
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node
  const tag = el.tagName.toLowerCase()

  if (el.classList.contains('wysiwyg-math-inline')) {
    const latex = (el.getAttribute('data-latex') || '').trim()
    return latex ? `$${latex}$` : ''
  }

  if (el.classList.contains('wysiwyg-wikilink')) {
    const target = (el.getAttribute('data-target') || el.textContent || '').trim()
    const alias = (el.getAttribute('data-alias') || '').trim()
    if (!target) return ''
    return alias && alias !== target ? `[[${target}|${alias}]]` : `[[${target}]]`
  }

  if (el.classList.contains('wysiwyg-footnote-ref')) {
    const label = (el.getAttribute('data-footnote-label') || '').trim()
    return label ? `[^${label}]` : ''
  }

  if (el.classList.contains('wysiwyg-footnote-backref')) {
    return ''
  }

  if (el.classList.contains('wysiwyg-embed-inline')) {
    return serializeEmbedElement(el)
  }

  if (tag === 'br') {
    return '\n'
  }

  if (tag === 'img') {
    const embedSrc = el.getAttribute('data-embed-src')
    const alt = el.getAttribute('data-embed-alt') || el.getAttribute('alt') || ''
    const src = embedSrc || el.getAttribute('src') || ''
    if (!src || (!embedSrc && src.startsWith('data:'))) return ''
    return `![${alt}](${src})`
  }

  const childrenText = Array.from(el.childNodes).map(serializeInlineNodes).join('')

  if (tag === 'strong' || tag === 'b') {
    const inner = childrenText.trim()
    if (!inner) return childrenText
    const lead = childrenText.match(/^\s*/)[0]
    const trail = childrenText.match(/\s*$/)[0]
    return `${lead}**${inner}**${trail}`
  }

  if (tag === 'em' || tag === 'i') {
    const inner = childrenText.trim()
    if (!inner) return childrenText
    const lead = childrenText.match(/^\s*/)[0]
    const trail = childrenText.match(/\s*$/)[0]
    return `${lead}*${inner}*${trail}`
  }

  if (tag === 'del' || tag === 's' || tag === 'strike') {
    const inner = childrenText.trim()
    if (!inner) return childrenText
    const lead = childrenText.match(/^\s*/)[0]
    const trail = childrenText.match(/\s*$/)[0]
    return `${lead}~~${inner}~~${trail}`
  }

  if (tag === 'code') {
    const raw = el.textContent || ''
    if (!raw) return ''
    return raw.includes('`') ? `\`\` ${raw} \`\`` : `\`${raw}\``
  }

  if (tag === 'a') {
    const wsHref = (el.getAttribute('data-workspace-href') || '').trim()
    const href = wsHref || (el.getAttribute('href') || '').trim()
    const text = childrenText.trim() || href
    if (!href) return text
    const formattedHref =
      /[\s()]/.test(href) && !(href.startsWith('<') && href.endsWith('>')) ? `<${href}>` : href
    const linkTitle = (el.getAttribute('data-link-title') || '').replace(/[\r\n]+/g, ' ').trim()
    const escapedTitle = linkTitle ? ` "${linkTitle.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : ''
    return `[${text}](${formattedHref}${escapedTitle})`
  }

  if (tag === 'input' || el.classList.contains('wysiwyg-task-check')) {
    return ''
  }

  return childrenText
}

function serializeList(listEl, indentLevel = 0) {
  const isOrdered = listEl.tagName.toLowerCase() === 'ol'
  const indent = '  '.repeat(indentLevel)
  const lines = []
  let index = 1

  for (const child of Array.from(listEl.children)) {
    if (child.tagName.toLowerCase() !== 'li') continue

    const isTask = child.classList.contains('wysiwyg-task-item')
    const checkbox = isTask ? child.querySelector('input[type="checkbox"]') : null
    const isChecked = checkbox
      ? checkbox.checked
      : child.getAttribute('data-checked') === 'true'

    const nestedLists = []
    let itemInline = ''

    for (const liChild of Array.from(child.childNodes)) {
      if (
        liChild.nodeType === Node.ELEMENT_NODE &&
        (liChild.tagName.toLowerCase() === 'ul' || liChild.tagName.toLowerCase() === 'ol')
      ) {
        nestedLists.push(liChild)
      } else if (
        liChild.nodeType === Node.ELEMENT_NODE &&
        liChild.classList.contains('wysiwyg-task-check')
      ) {
        continue
      } else {
        itemInline += serializeInlineNodes(liChild)
      }
    }

    const cleanInline = itemInline.replace(/\n+$/, '').trim()
    const prefix = isTask
      ? `- [${isChecked ? 'x' : ' '}] `
      : isOrdered
        ? `${index}. `
        : '- '
    lines.push(`${indent}${prefix}${cleanInline}`)

    for (const nested of nestedLists) {
      const nestedMd = serializeList(nested, indentLevel + 1)
      if (nestedMd) lines.push(nestedMd)
    }

    index += 1
  }

  return lines.join('\n')
}

function serializeTable(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'))
  if (rows.length === 0) return ''

  const matrix = rows.map((tr) =>
    Array.from(tr.children).map((cell) =>
      serializeInlineNodes(cell).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim()
    )
  )

  const colCount = Math.max(...matrix.map((r) => r.length), 1)
  const padRow = (row) => {
    const padded = [...row]
    while (padded.length < colCount) padded.push('')
    return `| ${padded.join(' | ')} |`
  }

  const header = padRow(matrix[0])
  const separator = `| ${Array(colCount).fill('---').join(' | ')} |`
  const bodyRows = matrix.slice(1).map(padRow)

  return [header, separator, ...bodyRows].join('\n')
}

function serializeBlockNode(node) {
  if (!node) return ''

  if (node.nodeType === Node.TEXT_NODE) {
    return (node.nodeValue || '').replace(/\u00A0/g, ' ').trim()
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node
  const tag = el.tagName.toLowerCase()

  if (el.classList.contains('wysiwyg-math-block')) {
    const latex = (el.getAttribute('data-latex') || '').trim()
    return latex ? `$$\n${latex}\n$$` : ''
  }

  if (el.classList.contains('wysiwyg-mermaid-block')) {
    const codeEl = el.querySelector('.wysiwyg-mermaid-source code')
    const rawFromCode = codeEl ? (codeEl.textContent || '').replace(/\r\n/g, '\n').replace(/\n$/, '') : ''
    const rawFromAttr = (el.getAttribute('data-mermaid') || '').replace(/\r\n/g, '\n').replace(/\n$/, '')
    const rawCode = codeEl?.isContentEditable ? rawFromCode : rawFromAttr || rawFromCode
    const fence = rawCode.includes('```') ? '~~~~' : '```'
    return `${fence}mermaid\n${rawCode}\n${fence}`
  }

  if (el.classList.contains('wysiwyg-embed-block')) {
    return serializeEmbedElement(el)
  }

  if (el.classList.contains('wysiwyg-footnotes')) {
    return serializeFootnotesSection(el)
  }

  if (el.classList.contains('wysiwyg-code-block')) {
    const select = el.querySelector('.wysiwyg-code-lang-select')
    const lang = select ? select.value : el.getAttribute('data-lang') || 'plaintext'
    const codeEl = el.querySelector('pre code') || el.querySelector('pre')
    const rawCode = (codeEl?.textContent || '').replace(/\r\n/g, '\n').replace(/\n$/, '')
    const fence = rawCode.includes('```') ? '~~~~' : '```'
    return `${fence}${lang === 'plaintext' ? '' : lang}\n${rawCode}\n${fence}`
  }

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1])
    const text = serializeInlineNodes(el).replace(/\n+/g, ' ').trim()
    return text ? `${'#'.repeat(level)} ${text}` : ''
  }

  if (tag === 'hr') {
    return '---'
  }

  if (tag === 'ul' || tag === 'ol') {
    return serializeList(el, 0)
  }

  if (tag === 'blockquote') {
    const innerBlocks = serializeContainerChildren(el)
    if (!innerBlocks) return ''
    return innerBlocks
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n')
  }

  if (tag === 'pre') {
    const code = (el.textContent || '').replace(/\r\n/g, '\n').replace(/\n$/, '')
    return `\`\`\`\n${code}\n\`\`\``
  }

  if (tag === 'table') {
    return serializeTable(el)
  }

  if (tag === 'p' || tag === 'div') {
    // Jika div berisi elemen blok anak (mis. hasil paste/edit browser), serialisasi rekursif
    const hasBlockChild = Array.from(el.children).some((child) => {
      const ct = child.tagName.toLowerCase()
      return (
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote', 'pre', 'table', 'hr', 'figure', 'section'].includes(ct) &&
        !child.classList.contains('wysiwyg-math-inline') &&
        !child.classList.contains('wysiwyg-wikilink') &&
        !child.classList.contains('wysiwyg-embed-inline') &&
        !child.classList.contains('wysiwyg-footnote-ref')
      )
    })
    if (hasBlockChild) {
      return serializeContainerChildren(el)
    }

    const text = serializeInlineNodes(el).replace(/\n+$/, '')
    return text.trim() ? text : ''
  }

  // Fallback untuk elemen inline yang langsung berada di root
  return serializeInlineNodes(el).trim()
}

function serializeContainerChildren(containerEl) {
  const blocks = []
  let inlineBuffer = ''

  const flushInline = () => {
    const trimmed = inlineBuffer.trim()
    if (trimmed) blocks.push(trimmed)
    inlineBuffer = ''
  }

  for (const child of Array.from(containerEl.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const val = (child.nodeValue || '').replace(/\u00A0/g, ' ')
      if (val.trim()) inlineBuffer += val
      continue
    }

    if (child.nodeType === Node.ELEMENT_NODE) {
      const tag = child.tagName.toLowerCase()
      const isInlineEl =
        ['span', 'strong', 'b', 'em', 'i', 'code', 'del', 's', 'a', 'img', 'sup'].includes(tag) ||
        child.classList.contains('wysiwyg-math-inline') ||
        child.classList.contains('wysiwyg-wikilink') ||
        child.classList.contains('wysiwyg-embed-inline') ||
        child.classList.contains('wysiwyg-footnote-ref')

      if (isInlineEl) {
        inlineBuffer += serializeInlineNodes(child)
        continue
      }

      flushInline()
      const blockMd = serializeBlockNode(child)
      if (blockMd) {
        blocks.push(blockMd)
      }
    }
  }

  flushInline()
  return blocks.join('\n\n')
}

/**
 * Mengonversi seluruh isi DOM kanvas WYSIWYG kembali ke teks Markdown standar
 */
export function editorDomToMarkdown(rootEl) {
  if (!rootEl) return ''
  return serializeContainerChildren(rootEl).replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Menghitung jumlah kata dan karakter pada dokumen
 */
export function computeNoteStats(markdownBody = '') {
  const plain = String(markdownBody || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/[#>*_`~[\]()]/g, ' ')
    .trim()

  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0
  const chars = String(markdownBody || '').length

  return { words, chars }
}

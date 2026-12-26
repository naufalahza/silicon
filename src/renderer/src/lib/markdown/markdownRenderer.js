import MarkdownIt from 'markdown-it'
import { isSafeMarkdownLink } from './safeLink.js'
import {
  renderEnhancedKatexHtml,
  extractMarkdownMath,
  applyMathPlaceholders
} from './mathUtils.js'
import { buildHighlightedCodeBlockHtml, escapeHtml } from '../code/codeHighlight.js'
import { parseCodeFenceInfo } from '../code/codeLanguageIcons.js'
import { isMermaidLanguage, buildMermaidBlockHtml } from './mermaidRenderer.js'
import { createFootnotePlugin } from './footnotePlugin.js'
import { createEmbedPlugin } from './embedPlugin.js'
import { createWorkspaceLinkPlugin } from './workspaceLinkPlugin.js'

/**
 * Factory terpusat MarkdownIt dengan proteksi anti-XSS (`html: false`, validasi tautan aman,
 * target `_blank` + `noopener noreferrer`), diagram Mermaid, embed konten, catatan kaki,
 * dan syntax highlighting.
 */
export function createSafeMarkdownIt({
  breaks = true,
  typographer = false,
  wrapTables = false,
  editable = false,
  renderCodeBlock = null
} = {}) {
  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: Boolean(breaks),
    typographer: Boolean(typographer)
  })
  md.validateLink = isSafeMarkdownLink
  md.use(createFootnotePlugin({ editable }))
  md.use(createWorkspaceLinkPlugin())
  md.use(createEmbedPlugin({ editable }))

  const codeBlockFn =
    typeof renderCodeBlock === 'function'
      ? renderCodeBlock
      : (lang, code, meta) => buildHighlightedCodeBlockHtml(lang || 'plaintext', code, editable, meta)

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx]
    const parsedInfo = parseCodeFenceInfo(token.info)
    const code = token.content.replace(/\n$/, '')
    if (isMermaidLanguage(parsedInfo.lang)) {
      return buildMermaidBlockHtml(code, editable) + '\n'
    }
    return codeBlockFn(parsedInfo.lang || 'plaintext', code, parsedInfo) + '\n'
  }

  md.renderer.rules.code_block = (tokens, idx) => {
    const code = tokens[idx].content.replace(/\n$/, '')
    return codeBlockFn('plaintext', code) + '\n'
  }

  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = tokens[idx].attrGet('href') || ''
    if (!href.startsWith('#')) {
      const targetIdx = tokens[idx].attrIndex('target')
      if (targetIdx < 0) tokens[idx].attrPush(['target', '_blank'])
      else tokens[idx].attrs[targetIdx][1] = '_blank'

      const relIdx = tokens[idx].attrIndex('rel')
      if (relIdx < 0) tokens[idx].attrPush(['rel', 'noopener noreferrer'])
      else tokens[idx].attrs[relIdx][1] = 'noopener noreferrer'
    }
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  if (wrapTables) {
    const defaultTableOpen =
      md.renderer.rules.table_open ||
      ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
    const defaultTableClose =
      md.renderer.rules.table_close ||
      ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

    md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
      `<div class="ai-table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`
    md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
      `${defaultTableClose(tokens, idx, options, env, self)}</div>`
  }

  return md
}

const richChatMd = createSafeMarkdownIt({ breaks: true, wrapTables: true })
const plainDescMd = createSafeMarkdownIt({ breaks: true, wrapTables: false })

function buildMathHtmlTag(res, asBlock = false) {
  if (!res || !res.html) return ''
  const escaped = escapeHtml(res.originalLatex)
  if (asBlock) {
    return `<div class="ai-math-block" data-math-latex="${escaped}">${res.html}</div>`
  }
  const compactCls = res.wasCompacted ? ' is-compacted-math' : ''
  return `<span class="ai-math-inline${compactCls}" data-math-latex="${escaped}">${res.html}</span>`
}

/**
 * Pipeline terpusat untuk merender Markdown + KaTeX + Mermaid + Embed + Footnote + Highlight.js
 * di chat AI, deskripsi node roadmap, dan tampilan read-only lainnya.
 */
export function renderMarkdownWithMath(
  rawText = '',
  { inline = false, wrapTables = true, compactInlineFractions = false } = {}
) {
  if (!rawText) return ''
  const renderSafe = (latex, displayMode) => {
    const clean = String(latex || '').trim()
    if (!clean) return null
    const res = renderEnhancedKatexHtml(clean, {
      displayMode,
      compactInlineFractions: !displayMode && Boolean(compactInlineFractions)
    })
    return res.html ? res : null
  }

  const { text, placeholders, tokenPrefix } = extractMarkdownMath(rawText, {
    inline,
    tokenPrefix: 'MD_MATH',
    renderBlock: (latex) => buildMathHtmlTag(renderSafe(latex, !inline), !inline),
    renderInline: (latex) => buildMathHtmlTag(renderSafe(latex, false), false)
  })

  const md = wrapTables ? richChatMd : plainDescMd
  const rendered = inline ? md.renderInline(text) : md.render(text)
  return applyMathPlaceholders(rendered, placeholders, tokenPrefix)
}

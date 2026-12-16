import { escapeHtml, highlightCodeHtml } from '../code/codeHighlight.js'

const MAX_SVG_CACHE_ENTRIES = 150
const svgCache = new Map()

let peleModulePromise = null
let renderIdCounter = 0
let activeZoomCleanup = null
let activeZoomSourceBlock = null

export function isMermaidLanguage(lang = '') {
  const clean = String(lang || '').trim().toLowerCase()
  return clean === 'mermaid' || clean === 'mmd'
}

function setCachedSvg(cacheKey, svg) {
  if (svgCache.has(cacheKey)) {
    svgCache.delete(cacheKey)
  } else if (svgCache.size >= MAX_SVG_CACHE_ENTRIES) {
    const oldest = svgCache.keys().next().value
    if (oldest !== undefined) svgCache.delete(oldest)
  }
  svgCache.set(cacheKey, svg)
}

async function loadPele() {
  if (!peleModulePromise) {
    peleModulePromise = import('pele/lazy').catch((err) => {
      peleModulePromise = null
      throw err
    })
  }
  return peleModulePromise
}

function getResolvedFonts(el) {
  const fallbackSans = "'Segoe UI', 'Roboto', system-ui, -apple-system, sans-serif"
  const fallbackMono = "'Consolas', 'Roboto Mono', monospace"
  if (typeof window === 'undefined' || !el || typeof window.getComputedStyle !== 'function') {
    return { fontFamily: fallbackSans, fontFamilyMono: fallbackMono }
  }
  try {
    const computed = window.getComputedStyle(el)
    const fontFamily = (computed.fontFamily || '').trim() || fallbackSans
    const rootComputed = window.getComputedStyle(document.documentElement)
    const monoVar = rootComputed.getPropertyValue('--font-mono').trim()
    return {
      fontFamily,
      fontFamilyMono: monoVar || fallbackMono
    }
  } catch {
    return { fontFamily: fallbackSans, fontFamilyMono: fallbackMono }
  }
}

function isSafeSvgHref(val) {
  const trimmed = String(val || '').trim()
  if (!trimmed) return false
  if (trimmed.startsWith('#')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function sanitizeRenderedSvgElement(svgMarkup) {
  if (typeof DOMParser === 'undefined') return null
  const parser = new DOMParser()
  const doc = parser.parseFromString(String(svgMarkup || ''), 'image/svg+xml')
  const parseErr = doc.querySelector('parsererror')
  const svgEl = doc.documentElement
  if (parseErr || !svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
    return null
  }
  // Defense-in-depth di atas sanitasi bawaan Pele
  for (const dangerous of svgEl.querySelectorAll('script, iframe, object, embed, foreignObject')) {
    dangerous.remove()
  }
  for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if ((name === 'href' || name === 'xlink:href') && !isSafeSvgHref(attr.value)) {
        el.removeAttribute(attr.name)
      }
    }
  }
  svgEl.style.maxWidth = '100%'
  svgEl.style.height = 'auto'
  return svgEl
}

function openExternalDiagramLink(href) {
  const raw = String(href || '').trim()
  if (!raw || raw.startsWith('#')) return false
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false
    }
    if (typeof window !== 'undefined' && window.api?.workspace?.openExternalUrl) {
      void window.api.workspace.openExternalUrl(parsed.toString())
    }
    return true
  } catch {
    return false
  }
}

function handleSvgLinkClick(e) {
  const linkEl = e.target?.closest?.('a[href], a[xlink\\:href]')
  if (!linkEl) return
  const href =
    linkEl.getAttribute('href') ||
    linkEl.getAttributeNS?.('http://www.w3.org/1999/xlink', 'href') ||
    ''
  if (!href || href.startsWith('#')) return
  e.preventDefault()
  e.stopPropagation()
  openExternalDiagramLink(href)
}

/**
 * Membangun HTML statis awal untuk blok diagram Mermaid pada pipeline Markdown.
 * Konten diagram akan dihidrasi secara lazy menjadi SVG oleh Svelte action `mermaidAction`
 * menggunakan renderer Pele.
 */
export function buildMermaidBlockHtml(code = '', editable = false) {
  const rawCode = String(code ?? '').replace(/\r\n/g, '\n')
  const escapedCodeAttr = escapeHtml(rawCode)
  const { html: highlightedCode } = highlightCodeHtml(rawCode, 'mermaid')

  const headerCeAttr = editable ? ' contenteditable="false"' : ''
  const previewCeAttr = editable ? ' contenteditable="false"' : ''
  const codeCeAttrs = editable ? ' contenteditable="true" spellcheck="false"' : ''
  const deleteBtn = editable
    ? '<button type="button" class="wysiwyg-code-delete" data-action="delete-mermaid" title="Hapus diagram">×</button>'
    : ''

  return (
    `<div class="wysiwyg-mermaid-block" data-lang="mermaid" data-view="diagram" data-mermaid="${escapedCodeAttr}">` +
    `<div class="wysiwyg-mermaid-header"${headerCeAttr}>` +
    `<span class="wysiwyg-mermaid-badge">mermaid</span>` +
    `<div class="wysiwyg-code-actions">` +
    `<button type="button" class="wysiwyg-mermaid-btn" data-action="toggle-mermaid-view" title="Lihat atau ubah sumber diagram">Kode</button>` +
    `<button type="button" class="wysiwyg-mermaid-btn" data-action="zoom-mermaid" title="Perbesar diagram">Perbesar</button>` +
    `<button type="button" class="wysiwyg-code-copy" data-action="copy-mermaid" title="Salin kode diagram">Salin</button>` +
    deleteBtn +
    `</div>` +
    `</div>` +
    `<div class="wysiwyg-mermaid-preview"${previewCeAttr}>` +
    `<div class="wysiwyg-mermaid-loading">Memuat diagram...</div>` +
    `</div>` +
    `<pre class="wysiwyg-mermaid-source"><code${codeCeAttrs} class="hljs language-mermaid">${highlightedCode}</code></pre>` +
    `</div>`
  )
}

export async function renderMermaidSvg(code = '', optionsOrTheme = {}) {
  const cleanCode = String(code ?? '').replace(/\r\n/g, '\n').trim()
  if (!cleanCode) {
    return { ok: false, empty: true, error: 'Diagram masih kosong.' }
  }

  const opts = typeof optionsOrTheme === 'object' && optionsOrTheme !== null ? optionsOrTheme : {}
  const fontFamily = String(opts.fontFamily || "'Segoe UI', 'Roboto', system-ui, sans-serif")
  const fontFamilyMono = String(opts.fontFamilyMono || "'Consolas', 'Roboto Mono', monospace")
  const fontSize = Number.isFinite(Number(opts.fontSize)) ? Number(opts.fontSize) : 13
  const padding = Number.isFinite(Number(opts.padding)) ? Number(opts.padding) : 16

  const cacheKey = `${fontSize}|${fontFamily}|${fontFamilyMono}|${cleanCode}`
  if (svgCache.has(cacheKey)) {
    return { ok: true, svg: svgCache.get(cacheKey), cached: true }
  }

  try {
    const pele = await loadPele()
    renderIdCounter += 1
    const result = await pele.renderAsync(cleanCode, {
      fontFamily,
      fontFamilyMono,
      fontSize,
      padding,
      idPrefix: `silicon-pele-${renderIdCounter}-`,
      responsive: true,
      linkSchemes: ['http', 'https'],
      imageSchemes: ['https'],
      linkRel: 'noopener noreferrer',
      limit: 50000,
      maxEdges: 1000
    })

    const svgStr = typeof result?.svg === 'string' ? result.svg : ''
    if (!svgStr) {
      return { ok: false, error: 'Diagram tidak menghasilkan gambar SVG.' }
    }
    setCachedSvg(cacheKey, svgStr)
    return {
      ok: true,
      svg: svgStr,
      width: result.width,
      height: result.height,
      type: result.type
    }
  } catch (err) {
    const rawMsg = String(err?.message || 'Sintaks diagram tidak valid.')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      ok: false,
      error: rawMsg.length > 240 ? `${rawMsg.slice(0, 239)}…` : rawMsg
    }
  }
}

export const renderPeleSvg = renderMermaidSvg

function getBlockSourceCode(blockEl) {
  const codeEl = blockEl.querySelector('.wysiwyg-mermaid-source code')
  if (codeEl && codeEl.isContentEditable) {
    return (codeEl.textContent || '').replace(/\r\n/g, '\n')
  }
  const attrVal = blockEl.getAttribute('data-mermaid')
  if (attrVal !== null) return attrVal.replace(/\r\n/g, '\n')
  return (codeEl?.textContent || '').replace(/\r\n/g, '\n')
}

function mountPreviewState(previewEl, kind, message = '') {
  previewEl.replaceChildren()
  const box = document.createElement('div')
  box.className = kind === 'error' ? 'wysiwyg-mermaid-error' : 'wysiwyg-mermaid-loading'
  box.textContent = message
  previewEl.appendChild(box)
}

async function hydrateSingleMermaidBlock(blockEl, { streaming = false, force = false } = {}) {
  if (!blockEl || !blockEl.isConnected) return
  const previewEl = blockEl.querySelector('.wysiwyg-mermaid-preview')
  if (!previewEl) return

  const fonts = getResolvedFonts(previewEl)
  const code = getBlockSourceCode(blockEl)
  const trimmed = code.trim()
  const signature = `${fonts.fontFamily}|${fonts.fontFamilyMono}|${trimmed}`

  if (!force && blockEl.dataset.mermaidRendered === signature && previewEl.querySelector('svg')) {
    return
  }

  if (!trimmed) {
    blockEl.dataset.mermaidRendered = signature
    mountPreviewState(previewEl, 'loading', 'Ketik sintaks diagram pada tampilan Kode...')
    return
  }

  const renderToken = String(++renderIdCounter)
  blockEl.dataset.mermaidPendingToken = renderToken

  const res = await renderMermaidSvg(trimmed, fonts)
  if (!blockEl.isConnected || blockEl.dataset.mermaidPendingToken !== renderToken) return

  if (res.ok && res.svg) {
    const svgNode = sanitizeRenderedSvgElement(res.svg)
    if (svgNode) {
      previewEl.replaceChildren(svgNode)
      blockEl.dataset.mermaidRendered = signature
      blockEl.dataset.mermaidStatus = 'ok'
      return
    }
  }

  if (streaming) {
    blockEl.dataset.mermaidStatus = 'streaming'
    mountPreviewState(previewEl, 'loading', 'Menyusun diagram...')
    return
  }

  blockEl.dataset.mermaidRendered = signature
  blockEl.dataset.mermaidStatus = 'error'
  const errWrap = document.createElement('div')
  errWrap.className = 'wysiwyg-mermaid-error'
  const titleEl = document.createElement('div')
  titleEl.className = 'wysiwyg-mermaid-error-title'
  titleEl.textContent = 'Diagram tidak dapat dirender'
  const detailEl = document.createElement('div')
  detailEl.className = 'wysiwyg-mermaid-error-detail'
  detailEl.textContent = res.error || 'Periksa kembali sintaks diagram pada tampilan Kode.'
  errWrap.appendChild(titleEl)
  errWrap.appendChild(detailEl)
  previewEl.replaceChildren(errWrap)
}

function openMermaidZoomModal(blockEl) {
  if (typeof document === 'undefined') return
  const svgEl = blockEl.querySelector('.wysiwyg-mermaid-preview svg')
  if (!svgEl) return

  if (activeZoomCleanup) {
    activeZoomCleanup()
  }
  window.dispatchEvent(new CustomEvent('silicon:close-zoom-modal'))
  const existing = document.querySelector('.mermaid-zoom-overlay')
  if (existing) existing.remove()

  let scale = 1
  let tx = 0
  let ty = 0
  let dragging = false
  let startX = 0
  let startY = 0

  const overlay = document.createElement('div')
  overlay.className = 'mermaid-zoom-overlay'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', 'Pratinjau Diagram')

  const toolbar = document.createElement('div')
  toolbar.className = 'mermaid-zoom-toolbar'

  const label = document.createElement('span')
  label.className = 'mermaid-zoom-label'
  label.textContent = '100%'

  const makeBtn = (text, title, onClick) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'mermaid-zoom-btn'
    btn.textContent = text
    btn.title = title
    btn.addEventListener('click', onClick)
    return btn
  }

  const stage = document.createElement('div')
  stage.className = 'mermaid-zoom-stage'

  const content = document.createElement('div')
  content.className = 'mermaid-zoom-content'

  const clonedSvg = svgEl.cloneNode(true)
  clonedSvg.style.maxWidth = 'none'
  clonedSvg.style.height = 'auto'
  content.appendChild(clonedSvg)
  content.addEventListener('click', handleSvgLinkClick)
  stage.appendChild(content)

  const applyTransform = () => {
    content.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
    label.textContent = `${Math.round(scale * 100)}%`
  }

  const closeModal = () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('silicon:close-zoom-modal', closeModal)
    overlay.remove()
    if (activeZoomCleanup === closeModal) {
      activeZoomCleanup = null
      activeZoomSourceBlock = null
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      closeModal()
    } else if (e.key === '+' || e.key === '=') {
      scale = Math.min(4, +(scale + 0.2).toFixed(2))
      applyTransform()
    } else if (e.key === '-') {
      scale = Math.max(0.3, +(scale - 0.2).toFixed(2))
      applyTransform()
    } else if (e.key === '0') {
      scale = 1
      tx = 0
      ty = 0
      applyTransform()
    }
  }

  toolbar.appendChild(
    makeBtn('−', 'Perkecil', () => {
      scale = Math.max(0.3, +(scale - 0.2).toFixed(2))
      applyTransform()
    })
  )
  toolbar.appendChild(label)
  toolbar.appendChild(
    makeBtn('+', 'Perbesar', () => {
      scale = Math.min(4, +(scale + 0.2).toFixed(2))
      applyTransform()
    })
  )
  toolbar.appendChild(
    makeBtn('Reset', 'Kembalikan ukuran awal', () => {
      scale = 1
      tx = 0
      ty = 0
      applyTransform()
    })
  )
  toolbar.appendChild(makeBtn('Tutup', 'Tutup pratinjau (Esc)', closeModal))

  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const delta = e.deltaY < 0 ? 0.15 : -0.15
      scale = Math.min(4, Math.max(0.3, +(scale + delta).toFixed(2)))
      applyTransform()
    },
    { passive: false }
  )

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    if (e.target?.closest?.('a[href], a[xlink\\:href]')) return
    dragging = true
    startX = e.clientX - tx
    startY = e.clientY - ty
    stage.setPointerCapture?.(e.pointerId)
    stage.classList.add('is-dragging')
  })

  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return
    tx = e.clientX - startX
    ty = e.clientY - startY
    applyTransform()
  })

  const endDrag = () => {
    dragging = false
    stage.classList.remove('is-dragging')
  }
  stage.addEventListener('pointerup', endDrag)
  stage.addEventListener('pointercancel', endDrag)

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeModal()
  })

  overlay.appendChild(toolbar)
  overlay.appendChild(stage)
  document.body.appendChild(overlay)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('silicon:close-zoom-modal', closeModal)
  activeZoomCleanup = closeModal
  activeZoomSourceBlock = blockEl
}

/**
 * Svelte Action `use:mermaidAction` untuk menghidrasi blok `.wysiwyg-mermaid-block`
 * pada seluruh permukaan render Markdown (Catatan Visual/Read, Chat AI, Latihan, Roadmap).
 */
export function mermaidAction(node, initialParams = {}) {
  let params = { streaming: false, ...(initialParams || {}) }
  let rafId = 0
  let pendingForce = false

  const hydrateAll = (force = false) => {
    if (!node || !node.isConnected) return
    const blocks = node.querySelectorAll('.wysiwyg-mermaid-block')
    for (const block of blocks) {
      void hydrateSingleMermaidBlock(block, { streaming: Boolean(params.streaming), force })
    }
  }

  const scheduleHydrate = (force = false) => {
    if (force) pendingForce = true
    if (rafId) return
    rafId = window.requestAnimationFrame(() => {
      rafId = 0
      const doForce = pendingForce
      pendingForce = false
      hydrateAll(doForce)
    })
  }

  const handleClick = (e) => {
    if (e.target?.closest?.('.wysiwyg-mermaid-preview a[href], .wysiwyg-mermaid-preview a[xlink\\:href]')) {
      handleSvgLinkClick(e)
      return
    }

    const btn = e.target?.closest?.('[data-action]')
    if (!btn || !node.contains(btn)) return
    const action = btn.getAttribute('data-action')
    const block = btn.closest('.wysiwyg-mermaid-block')
    if (!block) return

    if (action === 'toggle-mermaid-view') {
      e.preventDefault()
      e.stopPropagation()
      const currentView = block.getAttribute('data-view') || 'diagram'
      const nextView = currentView === 'diagram' ? 'code' : 'diagram'
      block.setAttribute('data-view', nextView)
      btn.textContent = nextView === 'diagram' ? 'Kode' : 'Diagram'
      if (nextView === 'diagram') {
        const codeEl = block.querySelector('.wysiwyg-mermaid-source code')
        if (codeEl) {
          const updated = (codeEl.textContent || '').replace(/\r\n/g, '\n')
          block.setAttribute('data-mermaid', updated)
        }
        void hydrateSingleMermaidBlock(block, { streaming: false, force: true })
      } else {
        const codeEl = block.querySelector('.wysiwyg-mermaid-source code')
        if (codeEl && codeEl.isContentEditable) {
          codeEl.focus()
        }
      }
      return
    }

    if (action === 'copy-mermaid') {
      e.preventDefault()
      e.stopPropagation()
      const code = getBlockSourceCode(block)
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).catch(() => {})
      }
      const prev = btn.textContent
      btn.textContent = 'Tersalin!'
      window.setTimeout(() => {
        if (btn.isConnected) btn.textContent = prev || 'Salin'
      }, 1400)
      return
    }

    if (action === 'zoom-mermaid') {
      e.preventDefault()
      e.stopPropagation()
      openMermaidZoomModal(block)
    }
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'childList') {
        // Hindari loop mutasi dari hasil injeksi SVG di dalam .wysiwyg-mermaid-preview
        if (m.target?.closest?.('.wysiwyg-mermaid-preview')) continue
        scheduleHydrate(false)
        break
      } else if (m.type === 'attributes' && m.attributeName === 'data-mermaid') {
        scheduleHydrate(false)
        break
      }
    }
  })

  observer.observe(node, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-mermaid']
  })
  node.addEventListener('click', handleClick)
  scheduleHydrate(false)

  return {
    update(nextParams = {}) {
      const wasStreaming = Boolean(params.streaming)
      params = { streaming: false, ...(nextParams || {}) }
      if (wasStreaming && !params.streaming) {
        scheduleHydrate(true)
      } else {
        scheduleHydrate(false)
      }
    },
    destroy() {
      if (rafId) window.cancelAnimationFrame(rafId)
      observer.disconnect()
      node.removeEventListener('click', handleClick)
      if (activeZoomCleanup && activeZoomSourceBlock && node.contains(activeZoomSourceBlock)) {
        activeZoomCleanup()
      }
    }
  }
}

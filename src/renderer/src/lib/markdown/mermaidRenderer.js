import { escapeHtml, highlightCodeHtml } from '../code/codeHighlight.js'

const MAX_SVG_CACHE_ENTRIES = 150
const svgCache = new Map()

let mermaidModulePromise = null
let activeThemeKey = ''
let renderIdCounter = 0
let renderQueue = Promise.resolve()

const mountedContainers = new Set()
let themeObserver = null

export function isMermaidLanguage(lang = '') {
  const clean = String(lang || '').trim().toLowerCase()
  return clean === 'mermaid' || clean === 'mmd'
}

function getCurrentThemeKey() {
  if (typeof document === 'undefined') return 'dark'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

function getMermaidThemeConfig(themeKey) {
  const isDark = themeKey === 'dark'
  const fontFamily = 'var(--font-sans, "Segoe UI", Roboto, sans-serif)'
  if (isDark) {
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'base',
      flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
      sequence: { useMaxWidth: true, mirrorActors: false },
      themeVariables: {
        darkMode: true,
        background: '#21252b',
        primaryColor: '#2c313c',
        primaryTextColor: '#d7dae0',
        primaryBorderColor: '#61afef',
        secondaryColor: '#282c34',
        secondaryTextColor: '#abb2bf',
        secondaryBorderColor: '#c678dd',
        tertiaryColor: '#252932',
        tertiaryTextColor: '#abb2bf',
        tertiaryBorderColor: '#98c379',
        lineColor: '#7f848e',
        textColor: '#d7dae0',
        mainBkg: '#2c313c',
        nodeBorder: '#61afef',
        clusterBkg: '#252932',
        clusterBorder: '#3e4451',
        titleColor: '#e5c07b',
        edgeLabelBackground: '#282c34',
        actorBkg: '#2c313c',
        actorBorder: '#61afef',
        actorTextColor: '#d7dae0',
        signalColor: '#abb2bf',
        signalTextColor: '#d7dae0',
        labelBoxBkgColor: '#2c313c',
        labelBoxBorderColor: '#3e4451',
        labelTextColor: '#d7dae0',
        noteBkgColor: '#353b45',
        noteBorderColor: '#e5c07b',
        noteTextColor: '#d7dae0',
        fontFamily,
        fontSize: '13px'
      }
    }
  }
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: 'base',
    flowchart: { useMaxWidth: true, htmlLabels: true, curve: 'basis' },
    sequence: { useMaxWidth: true, mirrorActors: false },
    themeVariables: {
      darkMode: false,
      background: '#ffffff',
      primaryColor: '#f0f2f5',
      primaryTextColor: '#2c313a',
      primaryBorderColor: '#4078f2',
      secondaryColor: '#f5f6f8',
      secondaryTextColor: '#383a42',
      secondaryBorderColor: '#a626a4',
      tertiaryColor: '#fafafa',
      tertiaryTextColor: '#383a42',
      tertiaryBorderColor: '#50a14f',
      lineColor: '#696c77',
      textColor: '#2c313a',
      mainBkg: '#f0f2f5',
      nodeBorder: '#4078f2',
      clusterBkg: '#fafafa',
      clusterBorder: '#d0d3d8',
      titleColor: '#2c313a',
      edgeLabelBackground: '#ffffff',
      actorBkg: '#f0f2f5',
      actorBorder: '#4078f2',
      actorTextColor: '#2c313a',
      signalColor: '#383a42',
      signalTextColor: '#2c313a',
      labelBoxBkgColor: '#f5f6f8',
      labelBoxBorderColor: '#d0d3d8',
      labelTextColor: '#2c313a',
      noteBkgColor: '#fef9e7',
      noteBorderColor: '#c18401',
      noteTextColor: '#2c313a',
      fontFamily,
      fontSize: '13px'
    }
  }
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

async function loadMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid').then((mod) => mod.default || mod)
  }
  return mermaidModulePromise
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
  // Defense-in-depth di atas securityLevel:'strict'
  for (const dangerous of svgEl.querySelectorAll('script, iframe, object, embed')) {
    dangerous.remove()
  }
  for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const val = String(attr.value || '').trim().toLowerCase()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if ((name === 'href' || name === 'xlink:href') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name)
      }
    }
  }
  svgEl.style.maxWidth = '100%'
  svgEl.style.height = 'auto'
  return svgEl
}

/**
 * Membangun HTML statis awal untuk blok diagram Mermaid pada pipeline Markdown.
 * Konten diagram akan dihidrasi secara lazy menjadi SVG oleh Svelte action `mermaidAction`.
 */
export function buildMermaidBlockHtml(code = '', editable = false) {
  const rawCode = String(code ?? '').replace(/\r\n/g, '\n')
  const escapedCodeAttr = escapeHtml(rawCode)
  const { html: highlightedCode } = highlightCodeHtml(rawCode, 'mermaid')

  const headerCeAttr = editable ? ' contenteditable="false"' : ''
  const previewCeAttr = editable ? ' contenteditable="false"' : ''
  const codeCeAttrs = editable ? ' contenteditable="true" spellcheck="false"' : ''
  const deleteBtn = editable
    ? '<button type="button" class="wysiwyg-code-delete" data-action="delete-mermaid" title="Hapus diagram Mermaid">×</button>'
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

export async function renderMermaidSvg(code = '', themeKey = getCurrentThemeKey()) {
  const cleanCode = String(code ?? '').replace(/\r\n/g, '\n').trim()
  if (!cleanCode) {
    return { ok: false, empty: true, error: 'Diagram Mermaid masih kosong.' }
  }

  const cacheKey = `${themeKey}|${cleanCode}`
  if (svgCache.has(cacheKey)) {
    return { ok: true, svg: svgCache.get(cacheKey), cached: true }
  }

  const task = renderQueue.then(async () => {
    // Cek ulang cache bila batch sebelumnya baru selesai merender kode yang sama
    if (svgCache.has(cacheKey)) {
      return { ok: true, svg: svgCache.get(cacheKey), cached: true }
    }
    const mermaid = await loadMermaid()
    if (activeThemeKey !== themeKey) {
      mermaid.initialize(getMermaidThemeConfig(themeKey))
      activeThemeKey = themeKey
    }
    renderIdCounter += 1
    const renderId = `silicon-mmd-${renderIdCounter}`
    try {
      const result = await mermaid.render(renderId, cleanCode)
      const svgStr = typeof result === 'string' ? result : result?.svg || ''
      if (!svgStr) {
        return { ok: false, error: 'Diagram tidak menghasilkan gambar SVG.' }
      }
      setCachedSvg(cacheKey, svgStr)
      return { ok: true, svg: svgStr }
    } catch (err) {
      // Bersihkan elemen sementara yang mungkin disisipkan Mermaid ke body saat error
      if (typeof document !== 'undefined') {
        const stray = document.getElementById(`d${renderId}`) || document.getElementById(renderId)
        if (stray && stray.parentNode === document.body) {
          stray.remove()
        }
      }
      const rawMsg = String(err?.message || err?.str || 'Sintaks diagram Mermaid tidak valid.')
        .replace(/\s+/g, ' ')
        .trim()
      return {
        ok: false,
        error: rawMsg.length > 220 ? `${rawMsg.slice(0, 219)}…` : rawMsg
      }
    }
  })

  renderQueue = task.catch(() => {})
  return task
}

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

  const themeKey = getCurrentThemeKey()
  const code = getBlockSourceCode(blockEl)
  const trimmed = code.trim()
  const signature = `${themeKey}|${trimmed}`

  if (!force && blockEl.dataset.mermaidRendered === signature && previewEl.querySelector('svg')) {
    return
  }

  if (!trimmed) {
    blockEl.dataset.mermaidRendered = signature
    mountPreviewState(previewEl, 'loading', 'Ketik sintaks Mermaid pada tampilan Kode...')
    return
  }

  // Tandai sedang merender agar tidak tumpang tindih
  const renderToken = String(++renderIdCounter)
  blockEl.dataset.mermaidPendingToken = renderToken

  const res = await renderMermaidSvg(trimmed, themeKey)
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
  titleEl.textContent = 'Diagram Mermaid tidak dapat dirender'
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
  overlay.setAttribute('aria-label', 'Pratinjau Diagram Mermaid')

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
  clonedSvg.style.width = 'auto'
  clonedSvg.style.height = 'auto'
  content.appendChild(clonedSvg)
  stage.appendChild(content)

  const applyTransform = () => {
    content.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
    label.textContent = `${Math.round(scale * 100)}%`
  }

  const closeModal = () => {
    window.removeEventListener('keydown', onKeyDown)
    overlay.remove()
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
}

function ensureThemeObserver() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
  if (themeObserver) return
  let lastTheme = getCurrentThemeKey()
  themeObserver = new MutationObserver(() => {
    const nextTheme = getCurrentThemeKey()
    if (nextTheme === lastTheme) return
    lastTheme = nextTheme
    for (const entry of mountedContainers) {
      entry.scheduleHydrate(true)
    }
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })
}

function teardownThemeObserverIfIdle() {
  if (mountedContainers.size === 0 && themeObserver) {
    themeObserver.disconnect()
    themeObserver = null
  }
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

  const entry = { scheduleHydrate }
  mountedContainers.add(entry)
  ensureThemeObserver()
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
      mountedContainers.delete(entry)
      teardownThemeObserverIfIdle()
    }
  }
}

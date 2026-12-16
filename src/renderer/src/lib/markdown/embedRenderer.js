import { renderMarkdownWithMath } from './markdownRenderer.js'

const MAX_EMBED_CACHE_ENTRIES = 120
const embedAssetCache = new Map()

let renderCounter = 0
let activeImageZoomCleanup = null
let activeImageZoomSourceEl = null

function getParentDirNormalized(filePath = '') {
  const norm = String(filePath || '').replace(/\\/g, '/')
  const idx = norm.lastIndexOf('/')
  return idx > 0 ? norm.slice(0, idx) : ''
}

function setBoundedAssetCache(key, value) {
  if (embedAssetCache.has(key)) {
    embedAssetCache.delete(key)
  } else if (embedAssetCache.size >= MAX_EMBED_CACHE_ENTRIES) {
    const oldest = embedAssetCache.keys().next().value
    if (oldest !== undefined) embedAssetCache.delete(oldest)
  }
  embedAssetCache.set(key, value)
}

export function invalidateEmbedAssetCache(workspacePath = null) {
  if (!workspacePath) {
    embedAssetCache.clear()
    return
  }
  const normPrefix = `${String(workspacePath).replace(/\\/g, '/')}|`
  for (const key of Array.from(embedAssetCache.keys())) {
    if (key.startsWith(normPrefix)) {
      embedAssetCache.delete(key)
    }
  }
}

function formatBytes(bytes) {
  const n = Number(bytes)
  if (!Number.isFinite(n) || n <= 0) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function isHttpsUrl(raw = '') {
  try {
    const parsed = new URL(String(raw || '').trim())
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function renderEmbedError(stageEl, el, message, rawSrc) {
  el.dataset.embedState = 'error'
  stageEl.replaceChildren()
  const wrap = document.createElement('div')
  wrap.className = 'wysiwyg-embed-error'
  const titleEl = document.createElement('div')
  titleEl.className = 'wysiwyg-embed-error-title'
  titleEl.textContent = 'Konten tidak dapat dimuat'
  const detailEl = document.createElement('div')
  detailEl.className = 'wysiwyg-embed-error-detail'
  detailEl.textContent = message || rawSrc || 'Lokasi file tidak ditemukan.'
  wrap.appendChild(titleEl)
  wrap.appendChild(detailEl)
  stageEl.appendChild(wrap)
}

function renderFileCard(stageEl, el, asset, { isInline = false } = {}) {
  el.dataset.embedState = 'ok'
  el.dataset.embedKind = asset.kind || 'file'
  el.dataset.resolvedPath = asset.path || ''
  stageEl.replaceChildren()

  if (isInline) {
    const badge = document.createElement('button')
    badge.type = 'button'
    badge.className = 'wysiwyg-embed-inline-pill'
    badge.setAttribute('data-action', 'open-embed')
    badge.textContent = asset.fileName || el.getAttribute('data-embed-alt') || 'Lampiran'
    badge.title = asset.relativePath || asset.fileName || ''
    stageEl.appendChild(badge)
    return
  }

  const card = document.createElement('div')
  card.className = 'wysiwyg-embed-file-card'

  const header = document.createElement('div')
  header.className = 'wysiwyg-embed-file-header'

  const metaWrap = document.createElement('div')
  metaWrap.className = 'wysiwyg-embed-file-meta'

  const badge = document.createElement('span')
  badge.className = 'wysiwyg-embed-file-badge'
  badge.textContent =
    asset.kind === 'pdf'
      ? 'PDF'
      : asset.kind === 'markdown'
        ? 'CATATAN'
        : (asset.extension || 'FILE').replace(/^\./, '').toUpperCase() || 'FILE'

  const nameEl = document.createElement('span')
  nameEl.className = 'wysiwyg-embed-file-name'
  nameEl.textContent = asset.fileName || el.getAttribute('data-embed-alt') || 'Berkas'

  metaWrap.appendChild(badge)
  metaWrap.appendChild(nameEl)

  if (asset.sizeBytes) {
    const sizeEl = document.createElement('span')
    sizeEl.className = 'wysiwyg-embed-file-size'
    sizeEl.textContent = formatBytes(asset.sizeBytes)
    metaWrap.appendChild(sizeEl)
  }

  header.appendChild(metaWrap)

  const openBtn = document.createElement('button')
  openBtn.type = 'button'
  openBtn.className = 'wysiwyg-embed-btn'
  openBtn.setAttribute('data-action', 'open-embed')
  openBtn.textContent = asset.kind === 'markdown' ? 'Buka Catatan' : 'Buka File'
  header.appendChild(openBtn)

  card.appendChild(header)

  if (asset.kind === 'markdown' && asset.textContent) {
    const preview = document.createElement('div')
    preview.className = 'wysiwyg-embed-note-excerpt'
    const stripped = String(asset.textContent)
      .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
      .trim()
      .slice(0, 1400)
    preview.innerHTML = renderMarkdownWithMath(stripped, { wrapTables: false })
    card.appendChild(preview)
  }

  stageEl.appendChild(card)
}

function renderImageElement(stageEl, el, { src, alt, title, resolvedPath = '', isInline = false }) {
  el.dataset.embedKind = 'image'
  el.dataset.resolvedPath = resolvedPath
  const img = document.createElement('img')
  img.className = isInline ? 'wysiwyg-embed-inline-img' : 'wysiwyg-embed-img'
  img.src = src
  img.alt = alt || ''
  if (title) img.title = title
  img.loading = 'lazy'
  img.draggable = false

  img.addEventListener('load', () => {
    if (!el.isConnected) return
    el.dataset.embedState = 'ok'
  })
  img.addEventListener('error', () => {
    if (!el.isConnected) return
    renderEmbedError(stageEl, el, 'Gambar gagal dimuat atau format tidak didukung.', src)
  })

  stageEl.replaceChildren(img)
}

function openImageZoomModal(embedEl) {
  if (typeof document === 'undefined') return
  const imgEl = embedEl?.querySelector('img')
  if (!imgEl || !imgEl.getAttribute('src')) return

  if (activeImageZoomCleanup) {
    activeImageZoomCleanup()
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
  overlay.setAttribute('aria-label', imgEl.alt || 'Pratinjau Gambar')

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

  const previewImg = document.createElement('img')
  previewImg.src = imgEl.getAttribute('src')
  previewImg.alt = imgEl.alt || ''
  previewImg.className = 'wysiwyg-embed-zoom-img'
  previewImg.draggable = false
  content.appendChild(previewImg)
  stage.appendChild(content)

  const applyTransform = () => {
    content.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`
    label.textContent = `${Math.round(scale * 100)}%`
  }

  const closeModal = () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('silicon:close-zoom-modal', closeModal)
    overlay.remove()
    if (activeImageZoomCleanup === closeModal) {
      activeImageZoomCleanup = null
      activeImageZoomSourceEl = null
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
  activeImageZoomCleanup = closeModal
  activeImageZoomSourceEl = embedEl
}

async function hydrateEmbedElement(el, params = {}, force = false) {
  if (!el || !el.isConnected) return
  const isInline = el.classList.contains('wysiwyg-embed-inline')
  const stageEl = el.querySelector(isInline ? '.wysiwyg-embed-inline-stage' : '.wysiwyg-embed-stage')
  if (!stageEl) return

  const rawSrc = (el.getAttribute('data-embed-src') || '').trim()
  const alt = el.getAttribute('data-embed-alt') || ''
  const title = el.getAttribute('data-embed-title') || ''
  const workspacePath = String(params.workspacePath || '')
  const notePath = String(params.notePath || '')
  const noteDir = getParentDirNormalized(notePath)
  const signature = `${workspacePath}|${noteDir}|${rawSrc}`

  if (!force && el.dataset.embedHydratedSig === signature && el.dataset.embedState === 'ok') {
    return
  }

  if (!rawSrc) {
    renderEmbedError(stageEl, el, 'Path konten kosong.', rawSrc)
    return
  }

  if (isHttpsUrl(rawSrc)) {
    el.dataset.embedHydratedSig = signature
    renderImageElement(stageEl, el, { src: rawSrc, alt, title, isInline })
    return
  }

  if (!workspacePath || typeof window === 'undefined' || !window.api?.workspace?.readAsset) {
    renderEmbedError(stageEl, el, 'Konten lokal hanya tersedia di dalam workspace aktif.', rawSrc)
    return
  }

  const token = String(++renderCounter)
  el.dataset.embedPendingToken = token

  let asset = embedAssetCache.get(signature)
  if (!asset || force) {
    try {
      asset = await window.api.workspace.readAsset({
        workspacePath,
        currentFilePath: notePath || null,
        targetPath: rawSrc
      })
      if (asset?.ok && asset.kind !== 'markdown') {
        setBoundedAssetCache(signature, asset)
      }
    } catch (err) {
      asset = { ok: false, message: err?.message || 'Gagal membaca file konten.' }
    }
  }

  if (!el.isConnected || el.dataset.embedPendingToken !== token) return

  el.dataset.embedHydratedSig = signature
  if (!asset || !asset.ok) {
    renderEmbedError(stageEl, el, asset?.message || 'File konten tidak ditemukan.', rawSrc)
    return
  }

  if (asset.kind === 'image' && asset.dataUrl) {
    renderImageElement(stageEl, el, {
      src: asset.dataUrl,
      alt,
      title,
      resolvedPath: asset.path || '',
      isInline
    })
    return
  }

  if (asset.kind === 'audio' && asset.dataUrl && !isInline) {
    el.dataset.embedState = 'ok'
    el.dataset.embedKind = 'audio'
    el.dataset.resolvedPath = asset.path || ''
    const audio = document.createElement('audio')
    audio.controls = true
    audio.className = 'wysiwyg-embed-audio'
    audio.src = asset.dataUrl
    stageEl.replaceChildren(audio)
    return
  }

  if (asset.kind === 'video' && asset.dataUrl && !isInline) {
    el.dataset.embedState = 'ok'
    el.dataset.embedKind = 'video'
    el.dataset.resolvedPath = asset.path || ''
    const video = document.createElement('video')
    video.controls = true
    video.className = 'wysiwyg-embed-video'
    video.src = asset.dataUrl
    stageEl.replaceChildren(video)
    return
  }

  renderFileCard(stageEl, el, asset, { isInline })
}

/**
 * Svelte Action `use:embedAction` untuk menghidrasi embed konten Markdown-style
 * (`![alt](../../assets/Figures/Figure%203.1.png)`) secara aman dengan path relatif workspace.
 */
export function embedAction(node, initialParams = {}) {
  let params = { workspacePath: '', notePath: '', onOpenNoteFile: null, ...(initialParams || {}) }
  let rafId = 0
  let pendingForce = false

  const hydrateAll = (force = false) => {
    if (!node || !node.isConnected) return
    const blocks = node.querySelectorAll('.wysiwyg-embed-block, .wysiwyg-embed-inline')
    for (const el of blocks) {
      void hydrateEmbedElement(el, params, force)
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
    const embedEl = e.target?.closest?.('.wysiwyg-embed-block, .wysiwyg-embed-inline')
    if (!embedEl || !node.contains(embedEl)) return

    const actionBtn = e.target?.closest?.('[data-action]')
    if (actionBtn && embedEl.contains(actionBtn)) {
      const action = actionBtn.getAttribute('data-action')
      if (action === 'zoom-embed') {
        e.preventDefault()
        e.stopPropagation()
        openImageZoomModal(embedEl)
        return
      }
      if (action === 'open-embed') {
        e.preventDefault()
        e.stopPropagation()
        const rawSrc = embedEl.getAttribute('data-embed-src') || ''
        const resolvedPath = embedEl.dataset.resolvedPath || ''
        const kind = embedEl.dataset.embedKind || ''
        if (isHttpsUrl(rawSrc)) {
          void window.api?.workspace?.openExternalUrl?.(rawSrc)
        } else if (kind === 'markdown' && resolvedPath && typeof params.onOpenNoteFile === 'function') {
          params.onOpenNoteFile(resolvedPath)
        } else if (resolvedPath && params.workspacePath) {
          void window.api?.workspace?.openInDefaultApp?.({
            workspacePath: params.workspacePath,
            filePath: resolvedPath
          })
        }
        return
      }
      return
    }

    if (e.target instanceof HTMLImageElement && embedEl.dataset.embedKind === 'image') {
      const isEditableCanvas = Boolean(embedEl.closest('.is-editor-mode'))
      if (!isEditableCanvas) {
        e.preventDefault()
        e.stopPropagation()
        openImageZoomModal(embedEl)
      }
    }
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'childList') {
        if (
          m.target?.closest?.('.wysiwyg-embed-stage, .wysiwyg-embed-inline-stage')
        ) {
          continue
        }
        scheduleHydrate(false)
        break
      } else if (m.type === 'attributes' && m.attributeName === 'data-embed-src') {
        scheduleHydrate(false)
        break
      }
    }
  })

  observer.observe(node, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-embed-src']
  })
  node.addEventListener('click', handleClick)
  scheduleHydrate(false)

  return {
    update(nextParams = {}) {
      const prevWs = params.workspacePath
      const prevNoteDir = getParentDirNormalized(params.notePath)
      params = { workspacePath: '', notePath: '', onOpenNoteFile: null, ...(nextParams || {}) }
      const nextNoteDir = getParentDirNormalized(params.notePath)
      const contextChanged = prevWs !== params.workspacePath || prevNoteDir !== nextNoteDir
      scheduleHydrate(contextChanged)
    },
    destroy() {
      if (rafId) window.cancelAnimationFrame(rafId)
      observer.disconnect()
      node.removeEventListener('click', handleClick)
      if (activeImageZoomCleanup && activeImageZoomSourceEl && node.contains(activeImageZoomSourceEl)) {
        activeImageZoomCleanup()
      }
    }
  }
}

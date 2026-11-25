import katex from 'katex'

const MATH_SELECTOR =
  '.ai-math-inline, .ai-math-block, .wysiwyg-math-inline, .wysiwyg-math-block, [data-math-latex]'

let popoverEl = null
let activeTargetEl = null
let activeOwnerNode = null
let hideTimer = null

function ensurePopoverElement() {
  if (typeof document === 'undefined') return null
  if (popoverEl && document.body.contains(popoverEl)) return popoverEl

  const el = document.createElement('div')
  el.id = 'notebook-math-hover-preview'
  el.className = 'math-hover-preview-popover'
  el.setAttribute('role', 'tooltip')
  el.setAttribute('aria-hidden', 'true')
  el.style.display = 'none'
  document.body.appendChild(el)
  popoverEl = el
  return el
}

function restoreTargetTitle(target) {
  if (!target || !(target instanceof HTMLElement)) return
  const saved = target.getAttribute('data-saved-title')
  if (saved !== null) {
    target.setAttribute('title', saved)
    target.removeAttribute('data-saved-title')
  }
}

export function hideMathHoverPreview() {
  clearTimeout(hideTimer)
  if (activeTargetEl) {
    restoreTargetTitle(activeTargetEl)
  }
  activeTargetEl = null
  activeOwnerNode = null
  if (popoverEl) {
    popoverEl.style.display = 'none'
    popoverEl.classList.remove('is-visible')
    popoverEl.setAttribute('aria-hidden', 'true')
  }
}

function positionPopover(pop, targetEl) {
  const rect = targetEl.getBoundingClientRect()
  const vw = window.innerWidth || 1200
  const vh = window.innerHeight || 800
  const gap = 10
  const margin = 12

  pop.style.display = 'block'
  pop.style.visibility = 'hidden'
  pop.style.left = '0px'
  pop.style.top = '0px'

  const popRect = pop.getBoundingClientRect()
  const popW = Math.min(popRect.width || 180, vw - margin * 2)
  const popH = popRect.height || 56

  let left = rect.left + rect.width / 2 - popW / 2
  left = Math.max(margin, Math.min(vw - popW - margin, left))

  // Prioritaskan posisi di atas persamaan yang di-hover; balik ke bawah jika ruang atas sempit
  let top = rect.top - popH - gap
  let placement = 'top'
  if (top < margin && rect.bottom + popH + gap <= vh - margin) {
    top = rect.bottom + gap
    placement = 'bottom'
  } else if (top < margin) {
    top = Math.max(margin, Math.min(vh - popH - margin, rect.bottom + gap))
  }

  pop.dataset.placement = placement
  pop.style.left = `${Math.round(left)}px`
  pop.style.top = `${Math.round(top)}px`
  pop.style.visibility = 'visible'
  pop.classList.add('is-visible')
  pop.setAttribute('aria-hidden', 'false')
}

function showMathHoverPreview(targetEl, ownerNode) {
  if (!targetEl || !(targetEl instanceof HTMLElement)) return
  const latex = (
    targetEl.getAttribute('data-math-latex') ||
    targetEl.getAttribute('data-latex') ||
    ''
  ).trim()

  if (!latex) {
    hideMathHoverPreview()
    return
  }

  clearTimeout(hideTimer)
  if (activeTargetEl && activeTargetEl !== targetEl) {
    restoreTargetTitle(activeTargetEl)
  }

  // Cegah tooltip title bawaan browser menutupi kartu persamaan KaTeX saat hover aktif
  const nativeTitle = targetEl.getAttribute('title')
  if (nativeTitle) {
    targetEl.setAttribute('data-saved-title', nativeTitle)
    targetEl.removeAttribute('title')
  }

  activeTargetEl = targetEl
  activeOwnerNode = ownerNode

  const pop = ensurePopoverElement()
  if (!pop) return

  let rendered = ''
  try {
    rendered = katex.renderToString(latex, {
      displayMode: true,
      throwOnError: false,
      strict: false,
      trust: false
    })
  } catch {
    rendered = ''
  }

  if (!rendered) {
    hideMathHoverPreview()
    return
  }

  pop.innerHTML = `<div class="math-hover-preview-content">${rendered}</div>`
  positionPopover(pop, targetEl)
}

/**
 * Svelte action untuk menampilkan pratinjau persamaan matematika yang diperbesar
 * saat kursor diarahkan ke rumus inline maupun blok.
 */
export function mathHoverPreview(node, enabled = true) {
  let isEnabled = Boolean(enabled)

  const handleMouseOver = (e) => {
    if (!isEnabled) return
    const target = e.target
    if (!target || !(target instanceof HTMLElement)) return
    const mathEl = target.closest(MATH_SELECTOR)
    if (!mathEl || !node.contains(mathEl)) return
    if (activeTargetEl === mathEl && popoverEl?.classList.contains('is-visible')) return
    showMathHoverPreview(mathEl, node)
  }

  const handleMouseOut = (e) => {
    if (!activeTargetEl || activeOwnerNode !== node) return
    const rel = e.relatedTarget
    if (rel && rel instanceof Node && activeTargetEl.contains(rel)) return
    const nextMath =
      rel && rel instanceof HTMLElement && node.contains(rel) ? rel.closest(MATH_SELECTOR) : null
    if (nextMath && nextMath === activeTargetEl) return
    hideTimer = setTimeout(() => {
      if (activeOwnerNode === node) {
        hideMathHoverPreview()
      }
    }, 35)
  }

  const handleHideTrigger = () => {
    if (activeOwnerNode === node) {
      hideMathHoverPreview()
    }
  }

  node.addEventListener('mouseover', handleMouseOver)
  node.addEventListener('mouseout', handleMouseOut)
  node.addEventListener('mouseleave', handleHideTrigger)
  node.addEventListener('scroll', handleHideTrigger, true)
  node.addEventListener('pointerdown', handleHideTrigger)

  return {
    update(nextEnabled) {
      isEnabled = Boolean(nextEnabled)
      if (!isEnabled && activeOwnerNode === node) {
        hideMathHoverPreview()
      }
    },
    destroy() {
      node.removeEventListener('mouseover', handleMouseOver)
      node.removeEventListener('mouseout', handleMouseOut)
      node.removeEventListener('mouseleave', handleHideTrigger)
      node.removeEventListener('scroll', handleHideTrigger, true)
      node.removeEventListener('pointerdown', handleHideTrigger)
      if (activeOwnerNode === node) {
        hideMathHoverPreview()
      }
    }
  }
}

/**
 * Svelte action untuk backdrop dialog: hanya memicu penutupan jika aksi menekan
 * (pointerdown) dan melepas (pointerup) tombol utama sama-sama terjadi langsung
 * pada elemen backdrop di luar isi dialog, bukan akibat drag seleksi teks dari dalam dialog.
 */
export function backdropDismiss(node, onDismiss) {
  let handler = typeof onDismiss === 'function' ? onDismiss : null
  let activePointerId = null

  function handlePointerDown(event) {
    if (event.button !== 0) {
      activePointerId = null
      return
    }
    activePointerId = event.target === node ? event.pointerId : null
  }

  function handlePointerUp(event) {
    if (activePointerId === null || event.pointerId !== activePointerId) {
      activePointerId = null
      return
    }
    const isDirectBackdrop = event.target === node
    activePointerId = null
    if (isDirectBackdrop) {
      handler?.(event)
    }
  }

  function resetPointer() {
    activePointerId = null
  }

  node.addEventListener('pointerdown', handlePointerDown)
  node.addEventListener('pointerup', handlePointerUp)
  node.addEventListener('pointercancel', resetPointer)
  window.addEventListener('blur', resetPointer)

  return {
    update(nextOnDismiss) {
      handler = typeof nextOnDismiss === 'function' ? nextOnDismiss : null
    },
    destroy() {
      node.removeEventListener('pointerdown', handlePointerDown)
      node.removeEventListener('pointerup', handlePointerUp)
      node.removeEventListener('pointercancel', resetPointer)
      window.removeEventListener('blur', resetPointer)
    }
  }
}

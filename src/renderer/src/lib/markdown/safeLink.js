/**
 * Validator URL ketat untuk seluruh instance markdown-it di renderer.
 * `isSafeMarkdownLink` khusus untuk tautan `<a href>` standar (`#...`, `http:`, `https:`).
 * `isSafeWorkspaceRelativeTarget` memvalidasi path berkas relatif di dalam workspace
 * (mis. `6.1-Heaps.md`, `../../assets/Figures/Figure%203.1.png`) tanpa skema eksternal.
 */
export function isSafeMarkdownLink(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return false
  if (url.startsWith('#')) {
    return !/[\s<>"'`]/.test(url)
  }
  if (url.startsWith('//')) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function isSafeWorkspaceRelativeTarget(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return false
  if (url.startsWith('#')) return false
  if (/[\x00-\x1f\x7f<>`"'\\]/.test(url)) return false
  if (url.startsWith('//')) return false

  // Tolak seluruh skema URL eksplisit (http:, https:, file:, javascript:, data:, vbscript:, dll.)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) return false
  // Tolak Windows drive letter dan NTFS Alternate Data Streams
  if (url.includes(':')) return false

  return true
}

export function isSafeMarkdownEmbedTarget(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return false
  if (/[\x00-\x1f\x7f<>`"'\\]/.test(url)) return false
  if (url.startsWith('//')) return false

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) {
    if (/^[a-zA-Z]:(?:[/\\]|$)/.test(url)) return false
    try {
      const parsed = new URL(url)
      return parsed.protocol === 'https:'
    } catch {
      return false
    }
  }

  if (url.includes(':')) return false
  return true
}

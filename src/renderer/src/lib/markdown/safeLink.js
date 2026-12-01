/**
 * Validator URL ketat untuk seluruh instance markdown-it di renderer.
 * Hanya mengizinkan anchor internal (`#...`) serta URL eksplisit `http:` / `https:`.
 * Menolak path relatif (`/Windows/System32/...`), protocol-relative (`//evil/share`),
 * `file:`, `javascript:`, `data:`, `vbscript:`, dan skema lainnya.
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

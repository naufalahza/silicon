function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function unwrapDuckDuckGoUrl(rawHref = '') {
  try {
    const cleanHref = String(rawHref || '').replace(/&amp;/g, '&').trim()
    if (cleanHref.includes('uddg=')) {
      const u = new URL(
        cleanHref.startsWith('//') ? `https:${cleanHref}` : cleanHref,
        'https://duckduckgo.com'
      )
      const target = u.searchParams.get('uddg')
      if (target) return decodeURIComponent(target)
    }
    if (cleanHref.startsWith('//')) return `https:${cleanHref}`
    return cleanHref
  } catch {
    return String(rawHref || '').replace(/&amp;/g, '&').trim()
  }
}

function unwrapBingUrl(rawHref = '') {
  try {
    const cleanHref = String(rawHref || '').replace(/&amp;/g, '&').trim()
    if (!cleanHref) return ''
    if (/^https?:\/\/(?:www\.)?bing\.com\/ck\/a/i.test(cleanHref)) {
      const u = new URL(cleanHref)
      const encoded = u.searchParams.get('u') || ''
      if (encoded.startsWith('a1') && encoded.length > 2) {
        const b64 = encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/')
        const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
        const decoded = Buffer.from(b64 + pad, 'base64').toString('utf8')
        if (/^https?:\/\//i.test(decoded)) return decoded
      }
    }
    return cleanHref
  } catch {
    return String(rawHref || '').replace(/&amp;/g, '&').trim()
  }
}

async function resolveHttpFetch(customFetch = null) {
  if (typeof customFetch === 'function') return customFetch
  return globalThis.fetch.bind(globalThis)
}

async function performTimedFetch(url, options = {}, timeoutMs = 7500, customFetch = null) {
  const httpFetch = await resolveHttpFetch(customFetch)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await httpFetch(url, {
      ...options,
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

export function simplifySearchQuery(rawQuery = '') {
  return String(rawQuery || '')
    .replace(/["'`]+/g, ' ')
    .replace(/\bsite:\S+/gi, ' ')
    .replace(/\s+(?:OR|AND|NOT)\s+/g, ' ')
    .replace(/[()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractCoreKeywords(rawQuery = '') {
  const stopWords = new Set([
    'the', 'a', 'an', 'in', 'on', 'at', 'of', 'for', 'to', 'and', 'or', 'with', 'from', 'by', 'as', 'is', 'are',
    'how', 'what', 'why', 'which', 'best', 'guide', 'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada',
    'dengan', 'adalah', 'belajar', 'cara', 'materi', 'tutorial', 'course', 'syllabus', 'silabus', 'kurikulum',
    'lengkap', 'dasar', 'pengenalan', 'introduction', 'overview'
  ])
  const tokens = simplifySearchQuery(rawQuery)
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()))
  return tokens.slice(0, 5).join(' ')
}

export function parseBingHtmlResults(html = '', limit = 4) {
  const raw = String(html || '')
  if (!raw.trim()) return { blocked: false, results: [] }
  if (/please complete the security check|one moment, please|verify you are human|cf-turnstile/i.test(raw)) {
    return { blocked: true, results: [] }
  }
  const results = []
  const seenUrls = new Set()
  const blockRe = /<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi
  let m
  while ((m = blockRe.exec(raw)) !== null && results.length < limit) {
    const block = m[1]
    const linkMatch = /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block)
    if (!linkMatch) continue
    const cleanUrl = unwrapBingUrl(linkMatch[1])
    const cleanTitle = decodeHtmlEntities(linkMatch[2])
    if (!cleanUrl || !cleanTitle || seenUrls.has(cleanUrl)) continue
    if (!/^https?:\/\//i.test(cleanUrl)) continue
    if (/^https?:\/\/(?:www\.)?bing\.com\/(?:search|aclick|ck\/)/i.test(cleanUrl)) continue
    const snipMatch =
      /<div[^>]*class="[^"]*b_caption[^"]*"[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i.exec(block) ||
      /<p[^>]*>([\s\S]*?)<\/p>/i.exec(block)
    const snippet = snipMatch ? decodeHtmlEntities(snipMatch[1]) : ''
    seenUrls.add(cleanUrl)
    results.push({ title: cleanTitle, url: cleanUrl, snippet })
  }
  return { blocked: false, results }
}

export function parseDuckDuckGoHtmlResults(html = '', limit = 4) {
  const raw = String(html || '')
  if (!raw.trim()) return { blocked: false, results: [] }
  if (/anomaly-modal|challenge-form|please complete the following challenge|verify you are human/i.test(raw)) {
    return { blocked: true, results: [] }
  }
  const results = []
  const seenUrls = new Set()
  const addResult = (title, url, snippet = '') => {
    const cleanUrl = unwrapDuckDuckGoUrl(url)
    const cleanTitle = decodeHtmlEntities(title)
    if (!cleanUrl || !cleanTitle || seenUrls.has(cleanUrl)) return
    if (!/^https?:\/\//i.test(cleanUrl)) return
    seenUrls.add(cleanUrl)
    results.push({ title: cleanTitle, url: cleanUrl, snippet: decodeHtmlEntities(snippet) })
  }

  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  const snippetRegex = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi
  const links = []
  const snippets = []
  let m
  while ((m = linkRegex.exec(raw)) !== null && links.length < limit * 2) {
    links.push({ url: m[1], title: m[2] })
  }
  while ((m = snippetRegex.exec(raw)) !== null && snippets.length < limit * 2) {
    snippets.push(m[1])
  }
  for (let i = 0; i < links.length && results.length < limit; i++) {
    addResult(links[i].title, links[i].url, snippets[i] || '')
  }

  if (results.length === 0) {
    const liteLinks = []
    const liteSnippets = []
    const liteLinkRe =
      /<a[^>]*href="([^"]+)"[^>]*class=['"][^'"]*result-link[^'"]*['"][^>]*>([\s\S]*?)<\/a>|<a[^>]*class=['"][^'"]*result-link[^'"]*['"][^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
    const liteSnipRe = /<td[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/gi
    while ((m = liteLinkRe.exec(raw)) !== null && liteLinks.length < limit * 2) {
      liteLinks.push({ url: m[1] || m[3], title: m[2] || m[4] })
    }
    while ((m = liteSnipRe.exec(raw)) !== null && liteSnippets.length < limit * 2) {
      liteSnippets.push(m[1])
    }
    for (let i = 0; i < liteLinks.length && results.length < limit; i++) {
      addResult(liteLinks[i].title, liteLinks[i].url, liteSnippets[i] || '')
    }
  }

  return { blocked: false, results }
}

export async function executeWebSearch(query, maxResults = 4, options = {}) {
  const cleanQuery = String(query || '').trim()
  const limit = Math.min(6, Math.max(1, Number(maxResults) || 4))
  if (!cleanQuery) {
    return { ok: false, query: '', results: [], error: 'Kata kunci pencarian kosong.' }
  }

  const customFetch = options?.fetchImpl || null
  const timeoutMs = Number(options?.timeoutMs) > 500 ? Number(options.timeoutMs) : 7500
  const simplifiedQuery = simplifySearchQuery(cleanQuery) || cleanQuery
  const browserHeaders = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9,id;q=0.8'
  }
  const apiHeaders = {
    'User-Agent': 'Silicon/0.1.0',
    Accept: 'application/json'
  }
  const results = []
  const seenUrls = new Set()
  const errors = []
  let webSearchEngineSucceeded = false
  let anyApiSucceeded = false

  const pushUniqueResults = (items = []) => {
    for (const item of items) {
      if (!item?.url || !item?.title || seenUrls.has(item.url)) continue
      seenUrls.add(item.url)
      results.push(item)
      if (results.length >= limit) break
    }
  }

  const fetchBing = async (q) => {
    try {
      const res = await performTimedFetch(
        `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=en`,
        { headers: browserHeaders },
        timeoutMs,
        customFetch
      )
      if (!res.ok) {
        errors.push(`Bing HTTP ${res.status}`)
        return
      }
      const html = await res.text()
      const parsed = parseBingHtmlResults(html, limit)
      if (parsed.blocked) {
        errors.push('Bing terbatasi verifikasi anti-bot')
        return
      }
      webSearchEngineSucceeded = true
      pushUniqueResults(parsed.results)
    } catch (err) {
      errors.push(err?.name === 'AbortError' ? 'Timeout' : err?.message || 'Koneksi Bing gagal')
    }
  }

  const fetchDdg = async (endpointBase, q) => {
    try {
      const res = await performTimedFetch(
        `${endpointBase}?q=${encodeURIComponent(q)}`,
        { headers: browserHeaders },
        timeoutMs,
        customFetch
      )
      if (!res.ok) {
        errors.push(`DDG HTTP ${res.status}`)
        return
      }
      const html = await res.text()
      const parsed = parseDuckDuckGoHtmlResults(html, limit)
      if (parsed.blocked) {
        errors.push('DDG terbatasi verifikasi anti-bot')
        return
      }
      webSearchEngineSucceeded = true
      pushUniqueResults(parsed.results)
    } catch (err) {
      errors.push(err?.name === 'AbortError' ? 'Timeout' : err?.message || 'Koneksi DDG gagal')
    }
  }

  const fetchWiki = async (lang, q, cap) => {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${cap}&format=json`
    const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
    if (!res.ok) throw new Error(`Wiki${lang.toUpperCase()} ${res.status}`)
    const data = await res.json()
    anyApiSucceeded = true
    return (data?.query?.search || []).map((h) => ({
      title: h.title,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(h.title || '').replace(/ /g, '_'))}`,
      snippet: decodeHtmlEntities(h.snippet || '')
    }))
  }

  const fetchOpenAlex = async (q, cap) => {
    const u = `https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=${cap}`
    const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
    if (!res.ok) throw new Error(`OpenAlex ${res.status}`)
    const data = await res.json()
    anyApiSucceeded = true
    return (data?.results || [])
      .map((w) => {
        const workUrl = w?.primary_location?.landing_page_url || w?.doi || w?.id || ''
        const title = decodeHtmlEntities(w?.display_name || w?.title || '')
        if (!workUrl || !title) return null
        const sourceName = w?.primary_location?.source?.display_name || 'Publikasi Akademik'
        const year = w?.publication_year ? ` (${w.publication_year})` : ''
        return {
          title,
          url: workUrl,
          snippet: `${sourceName}${year} — Sitasi: ${w?.cited_by_count || 0}`
        }
      })
      .filter(Boolean)
  }

  await Promise.allSettled([
    fetchBing(simplifiedQuery),
    fetchDdg('https://html.duckduckgo.com/html/', simplifiedQuery)
  ])

  if (results.length < limit) {
    await fetchDdg('https://lite.duckduckgo.com/lite/', simplifiedQuery)
  }

  if (results.length === 0) {
    const apiQueries = await Promise.allSettled([
      fetchWiki('en', simplifiedQuery, limit),
      fetchWiki('id', simplifiedQuery, Math.min(3, limit)),
      fetchOpenAlex(simplifiedQuery, Math.min(3, limit)),
      (async () => {
        const u = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(simplifiedQuery)}&tags=story&hitsPerPage=${Math.min(3, limit)}`
        const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
        if (!res.ok) throw new Error(`HN ${res.status}`)
        const data = await res.json()
        anyApiSucceeded = true
        return (data?.hits || [])
          .filter((h) => h?.url && h?.title)
          .map((h) => ({
            title: decodeHtmlEntities(h.title),
            url: h.url,
            snippet: decodeHtmlEntities(h.story_text || `Diskusi teknis (${h.points || 0} poin)`)
          }))
      })(),
      (async () => {
        const u = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(simplifiedQuery)}&site=stackoverflow&pagesize=${Math.min(3, limit)}`
        const res = await performTimedFetch(u, { headers: apiHeaders }, timeoutMs, customFetch)
        if (!res.ok) throw new Error(`SE ${res.status}`)
        const data = await res.json()
        anyApiSucceeded = true
        return (data?.items || [])
          .filter((h) => h?.link && h?.title)
          .map((h) => ({
            title: decodeHtmlEntities(h.title),
            url: h.link,
            snippet: Array.isArray(h.tags) && h.tags.length ? `Topik: ${h.tags.join(', ')}` : ''
          }))
      })()
    ])

    for (const settled of apiQueries) {
      if (settled.status === 'fulfilled' && Array.isArray(settled.value)) {
        pushUniqueResults(settled.value)
      } else if (settled.status === 'rejected') {
        errors.push(
          settled.reason?.name === 'AbortError' ? 'Timeout' : settled.reason?.message || 'API gagal'
        )
      }
      if (results.length >= limit) break
    }
  }

  if (results.length === 0) {
    const coreQuery = extractCoreKeywords(simplifiedQuery)
    if (coreQuery && coreQuery.toLowerCase() !== simplifiedQuery.toLowerCase()) {
      const retrySettled = await Promise.allSettled([
        fetchBing(coreQuery),
        fetchWiki('en', coreQuery, limit),
        fetchOpenAlex(coreQuery, Math.min(3, limit))
      ])
      for (const settled of retrySettled) {
        if (settled.status === 'fulfilled' && Array.isArray(settled.value)) {
          pushUniqueResults(settled.value)
        }
        if (results.length >= limit) break
      }
    }
  }

  if (results.length > 0) {
    return { ok: true, query: simplifiedQuery, resultCount: results.length, results }
  }

  if (webSearchEngineSucceeded || (anyApiSucceeded && errors.length === 0)) {
    return { ok: true, query: simplifiedQuery, resultCount: 0, results: [] }
  }

  const allTimedOut = errors.length > 0 && errors.every((e) => e === 'Timeout')
  return {
    ok: false,
    query: simplifiedQuery,
    results: [],
    error: allTimedOut
      ? 'Pencarian web habis waktu pada seluruh layanan pencarian.'
      : `Gagal menjangkau layanan pencarian web (${errors[0] || 'jaringan tidak tersedia'}).`,
    details: errors.slice(0, 4)
  }
}

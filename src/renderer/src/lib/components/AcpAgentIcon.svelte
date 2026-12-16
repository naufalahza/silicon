<script>
  import { Plug } from 'lucide-svelte'

  let {
    agent = null,
    iconUrl = '',
    agentId = '',
    agentName = '',
    sizeClass = 'w-3.5 h-3.5',
    fallbackClass = ''
  } = $props()

  let hasError = $state(false)

  let resolvedId = $derived(String(agent?.id || agentId || '').trim())
  let resolvedName = $derived(String(agent?.name || agentName || resolvedId || 'Agen Eksternal').trim())
  let resolvedSrc = $derived.by(() => {
    const explicit = String(iconUrl || agent?.icon || '').trim()
    if (explicit) {
      try {
        const parsed = new URL(explicit)
        if (parsed.protocol === 'https:') return parsed.href
      } catch {
        // reject invalid or non-HTTPS icon URLs
      }
    }
    if (resolvedId) {
      return `https://cdn.agentclientprotocol.com/registry/v1/latest/${encodeURIComponent(resolvedId)}.svg`
    }
    return ''
  })

  $effect(() => {
    resolvedSrc
    hasError = false
  })
</script>

{#if resolvedSrc && !hasError}
  <img
    src={resolvedSrc}
    alt={resolvedName}
    class="{sizeClass} object-contain brightness-0 dark:invert opacity-90 shrink-0 select-none pointer-events-none"
    onerror={() => {
      hasError = true
    }}
  />
{:else}
  <Plug class="{sizeClass} shrink-0 {fallbackClass}" />
{/if}

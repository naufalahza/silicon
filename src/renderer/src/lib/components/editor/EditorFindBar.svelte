<script>
  import { onDestroy, tick } from 'svelte'
  import {
    ChevronDown,
    Search,
    ArrowDown,
    ArrowUp,
    SlidersHorizontal,
    X,
    Check
  } from 'lucide-svelte'
  import {
    findTextMatches,
    stepMatchIndex,
    replaceSingleMatch,
    replaceAllMatches,
    findDomMatches,
    applyFindHighlights,
    clearFindHighlights,
    scrollRangeIntoView,
    replaceDomRange,
    replaceAllDomRanges,
    getSelectedSingleLineText
  } from '$lib/editor/noteFindReplace.js'

  let {
    isOpen = $bindable(false),
    editorMode = 'visual',
    notePath = '',
    scrollContainerEl = null,
    getSearchRoot = () => null,
    getSourceText = () => '',
    applySourceText = () => {},
    onVisualReplaced = () => {},
    onRestoreFocus = () => {},
    onNotify = () => {}
  } = $props()

  let findInputEl = $state(null)
  let replaceInputEl = $state(null)
  let optionsEl = $state(null)

  let query = $state('')
  let replacement = $state('')
  let isReplaceExpanded = $state(false)
  let isOptionsOpen = $state(false)
  let matchCase = $state(false)
  let wholeWord = $state(false)
  let wrapAround = $state(true)

  let matchCount = $state(0)
  let activeIndex = $state(-1)
  let domRanges = []
  let sourceMatches = []
  let lastNotePath = ''

  let isSourceMode = $derived(editorMode === 'source' || editorMode === 'raw')
  let isReadOnly = $derived(editorMode === 'read')
  let hasQuery = $derived(query.length > 0)
  let canReplace = $derived(!isReadOnly && hasQuery && matchCount > 0 && activeIndex >= 0)
  let canReplaceAll = $derived(!isReadOnly && hasQuery && matchCount > 0)
  let matchCounterLabel = $derived(
    !hasQuery ? '' : matchCount === 0 ? '0/0' : `${activeIndex + 1}/${matchCount}`
  )
  let activeOptionsCount = $derived(
    Number(matchCase) + Number(wholeWord) + Number(!wrapAround)
  )

  function getSearchOptions() {
    return { matchCase, wholeWord }
  }

  function recomputeMatches({ preferredIndex = activeIndex, shouldScroll = false } = {}) {
    if (!isOpen || !query) {
      domRanges = []
      sourceMatches = []
      matchCount = 0
      activeIndex = -1
      clearFindHighlights()
      return
    }

    const rootEl = getSearchRoot()
    const options = getSearchOptions()

    if (isSourceMode) {
      const text = String(getSourceText() ?? '')
      sourceMatches = findTextMatches(text, query, options)
      domRanges = rootEl ? findDomMatches(rootEl, query, options) : []
      matchCount = sourceMatches.length
    } else {
      sourceMatches = []
      domRanges = rootEl ? findDomMatches(rootEl, query, options) : []
      matchCount = domRanges.length
    }

    if (matchCount === 0) {
      activeIndex = -1
      clearFindHighlights()
      return
    }

    const nextIndex =
      preferredIndex >= 0 && preferredIndex < matchCount ? preferredIndex : 0
    activeIndex = nextIndex
    applyFindHighlights(domRanges, activeIndex)

    if (shouldScroll && domRanges[activeIndex]) {
      scrollRangeIntoView(domRanges[activeIndex], scrollContainerEl, isReplaceExpanded ? 116 : 72)
    }
  }

  export async function openFind({ expandReplace = false } = {}) {
    const selected = getSelectedSingleLineText()
    const wasOpen = isOpen

    isOpen = true
    if (expandReplace) {
      isReplaceExpanded = true
    } else if (!wasOpen) {
      isReplaceExpanded = false
    }

    if (selected) {
      query = selected
    }

    await tick()
    recomputeMatches({ preferredIndex: 0, shouldScroll: Boolean(query) })

    if (expandReplace && !isReadOnly) {
      replaceInputEl?.focus()
      replaceInputEl?.select()
    } else {
      findInputEl?.focus()
      findInputEl?.select()
    }
  }

  export function closeFind() {
    if (!isOpen) return
    isOpen = false
    isOptionsOpen = false
    domRanges = []
    sourceMatches = []
    matchCount = 0
    activeIndex = -1
    clearFindHighlights()
    onRestoreFocus()
  }

  export function stepMatch(direction = 1) {
    if (!isOpen || !query) return
    if (matchCount === 0) {
      recomputeMatches({ preferredIndex: 0, shouldScroll: true })
      return
    }

    const nextIndex = stepMatchIndex(activeIndex, matchCount, direction, { wrapAround })
    if (nextIndex === -1) return

    activeIndex = nextIndex
    applyFindHighlights(domRanges, activeIndex)
    if (domRanges[activeIndex]) {
      scrollRangeIntoView(domRanges[activeIndex], scrollContainerEl, isReplaceExpanded ? 116 : 72)
    }
  }

  export async function refreshMatches() {
    if (!isOpen) return
    await tick()
    recomputeMatches({ preferredIndex: activeIndex, shouldScroll: false })
  }

  async function handleReplaceCurrent() {
    if (!canReplace) return

    if (isSourceMode) {
      const currentMatch = sourceMatches[activeIndex]
      const { nextText, nextCaret, replaced } = replaceSingleMatch(
        getSourceText(),
        currentMatch,
        replacement
      )
      if (!replaced) return

      applySourceText(nextText, nextCaret, nextCaret)
      await tick()
      recomputeMatches({ preferredIndex: activeIndex, shouldScroll: true })
      return
    }

    const range = domRanges[activeIndex]
    if (!range) return

    replaceDomRange(range, replacement)
    onVisualReplaced()
    await tick()
    recomputeMatches({ preferredIndex: activeIndex, shouldScroll: true })
  }

  async function handleReplaceAll() {
    if (!canReplaceAll) return

    let replacedCount = 0
    if (isSourceMode) {
      const { nextText, count } = replaceAllMatches(
        getSourceText(),
        query,
        replacement,
        getSearchOptions()
      )
      if (!count) return

      replacedCount = count
      applySourceText(nextText, 0, 0)
    } else {
      replacedCount = replaceAllDomRanges(domRanges, replacement)
      if (!replacedCount) return
      onVisualReplaced()
    }

    await tick()
    recomputeMatches({ preferredIndex: 0, shouldScroll: false })
    onNotify('Teks diganti', `${replacedCount} kecocokan berhasil diganti.`)
  }

  function handleInputKeydown(e, source) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeFind()
      return
    }
    if (e.key === 'F3') {
      e.preventDefault()
      e.stopPropagation()
      stepMatch(e.shiftKey ? -1 : 1)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) {
        stepMatch(-1)
      } else if (source === 'replace' && !isReadOnly) {
        handleReplaceCurrent()
      } else {
        stepMatch(1)
      }
    }
  }

  function handleWindowMouseDown(e) {
    if (!isOptionsOpen) return
    if (e.target instanceof Node && !optionsEl?.contains(e.target)) {
      isOptionsOpen = false
    }
  }

  $effect(() => {
    const _open = isOpen
    const _q = query
    const _mc = matchCase
    const _ww = wholeWord
    const _mode = editorMode
    const _path = notePath

    if (!_open) return

    if (_path !== lastNotePath) {
      lastNotePath = _path
    }
    void _q
    void _mc
    void _ww
    void _mode

    tick().then(() => {
      if (isOpen) recomputeMatches({ preferredIndex: 0, shouldScroll: true })
    })
  })

  onDestroy(() => {
    clearFindHighlights()
  })
</script>

<svelte:window onmousedown={handleWindowMouseDown} />

{#if isOpen}
  <section
    aria-label="Cari dan ganti dalam catatan"
    class="absolute right-4 top-12 z-40 w-[min(430px,calc(100%-2rem))] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-2xl p-2 font-sans"
  >
    <div class="flex items-center gap-1.5">
      <button
        type="button"
        onclick={() => (isReplaceExpanded = !isReplaceExpanded)}
        aria-label={isReplaceExpanded ? 'Sembunyikan ganti teks' : 'Tampilkan ganti teks'}
        aria-expanded={isReplaceExpanded}
        title={isReplaceExpanded ? 'Sembunyikan Ganti' : 'Tampilkan Ganti (Ctrl+H)'}
        class="h-8 w-7 shrink-0 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ChevronDown
          class="w-3.5 h-3.5 transition-transform duration-150 {isReplaceExpanded ? '' : '-rotate-90'}"
        />
      </button>

      <div class="relative flex-1 min-w-0 flex items-center">
        <input
          bind:this={findInputEl}
          bind:value={query}
          type="text"
          placeholder="Cari"
          aria-label="Cari teks"
          onkeydown={(e) => handleInputKeydown(e, 'find')}
          class="w-full h-8 pl-2.5 pr-16 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
        />
        {#if matchCounterLabel}
          <span
            class="absolute right-7 text-[11px] tabular-nums pointer-events-none select-none {matchCount === 0
              ? 'text-[var(--accent-red)]'
              : 'text-[var(--text-muted)]'}"
          >
            {matchCounterLabel}
          </span>
        {/if}
        <Search class="w-3.5 h-3.5 absolute right-2 text-[var(--text-secondary)] pointer-events-none" />
      </div>

      <button
        type="button"
        onclick={() => stepMatch(1)}
        disabled={!hasQuery}
        aria-label="Cari berikutnya"
        title="Berikutnya (Enter)"
        class="h-8 w-7 shrink-0 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
      >
        <ArrowDown class="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onclick={() => stepMatch(-1)}
        disabled={!hasQuery}
        aria-label="Cari sebelumnya"
        title="Sebelumnya (Shift+Enter)"
        class="h-8 w-7 shrink-0 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 disabled:hover:bg-transparent transition-colors"
      >
        <ArrowUp class="w-3.5 h-3.5" />
      </button>

      <div bind:this={optionsEl} class="relative shrink-0">
        <button
          type="button"
          onclick={() => (isOptionsOpen = !isOptionsOpen)}
          aria-label="Opsi pencarian"
          aria-expanded={isOptionsOpen}
          title="Opsi pencarian"
          class="h-8 w-7 rounded-md flex items-center justify-center transition-colors {isOptionsOpen ||
          activeOptionsCount > 0
            ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          <SlidersHorizontal class="w-3.5 h-3.5" />
        </button>

        {#if isOptionsOpen}
          <div
            role="menu"
            aria-label="Opsi pencarian"
            class="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-50"
          >
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={matchCase}
              onclick={() => (matchCase = !matchCase)}
              class="w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span>Sesuaikan huruf besar/kecil</span>
              {#if matchCase}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              {/if}
            </button>

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={wholeWord}
              onclick={() => (wholeWord = !wholeWord)}
              class="w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span>Kata utuh</span>
              {#if wholeWord}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              {/if}
            </button>

            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={wrapAround}
              onclick={() => (wrapAround = !wrapAround)}
              class="w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span>Ulang dari awal</span>
              {#if wrapAround}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
              {/if}
            </button>
          </div>
        {/if}
      </div>

      <button
        type="button"
        onclick={closeFind}
        aria-label="Tutup cari dan ganti"
        title="Tutup (Esc)"
        class="h-8 w-7 shrink-0 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    {#if isReplaceExpanded}
      <div class="mt-2 pl-[34px] flex items-center gap-1.5">
        <input
          bind:this={replaceInputEl}
          bind:value={replacement}
          type="text"
          placeholder={isReadOnly ? 'Mode baca (tidak dapat mengganti)' : 'Ganti'}
          aria-label="Ganti dengan teks"
          disabled={isReadOnly}
          onkeydown={(e) => handleInputKeydown(e, 'replace')}
          class="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-50 transition-colors"
        />

        <button
          type="button"
          onclick={handleReplaceCurrent}
          disabled={!canReplace}
          title={isReadOnly ? 'Ganti teks hanya tersedia di mode Editor' : 'Ganti kecocokan aktif (Enter)'}
          class="h-8 px-2.5 shrink-0 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:hover:bg-[var(--bg-primary)] transition-colors"
        >
          Ganti
        </button>

        <button
          type="button"
          onclick={handleReplaceAll}
          disabled={!canReplaceAll}
          title={isReadOnly ? 'Ganti teks hanya tersedia di mode Editor' : 'Ganti semua kecocokan'}
          class="h-8 px-2.5 shrink-0 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:hover:bg-[var(--bg-primary)] transition-colors"
        >
          Ganti semua
        </button>
      </div>
    {/if}
  </section>
{/if}

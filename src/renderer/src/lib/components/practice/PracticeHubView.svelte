<script>
  import { untrack } from 'svelte'
  import { Trash2, Code2, ClipboardCheck, Loader2, RotateCcw } from 'lucide-svelte'
  import QuestionPracticeSolver from './QuestionPracticeSolver.svelte'
  import CodingPracticeWorkspace from './CodingPracticeWorkspace.svelte'
  import PracticeCatalogToolbar from './PracticeCatalogToolbar.svelte'
  import PracticeCatalogTable from './PracticeCatalogTable.svelte'
  import { CODING_LANGUAGES } from './practiceUtils.js'
  import { backdropDismiss } from '../../actions/backdropDismiss.js'

  let {
    workspacePath = null,
    fields = [],
    roadmaps = {},
    allNotes = [],
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    practiceNavigatorPosition = 'left',
    editorSettings = null,
    initialSessionState = null,
    onStateChange = () => {},
    onOpenPracticeItem = null,
    onActiveItemChange = () => {},
    onFileTreeUpdated = () => {},
    onPracticeUpdated = () => {},
    onPracticeDeleted = () => {},
    onOpenSettings = () => {},
    onNotify = () => {}
  } = $props()

  let items = $state([])
  let isLoadingList = $state(false)
  let activeItem = $state(null)
  let isLoadingItem = $state(false)

  let activeCatalogPage = $state('questions')

  let searchQuery = $state('')
  let sortBy = $state('default')
  let sortDir = $state('desc')
  let showFieldTags = $state(true)
  let showSortPopover = $state(false)

  let showFilterPopover = $state(false)
  let filterMatchMode = $state('all')
  let filterRules = $state([])

  let pendingDeleteItem = $state(null)
  let isDeleting = $state(false)

  let lastLoadedWorkspace = ''
  let lastReportedItemKey = null
  let inFlightListPromise = null
  let inFlightListWorkspace = ''
  let needsListSync = false
  let appliedInitialStateWorkspace = ''
  let isApplyingSessionState = false
  let lastReportedSessionJson = ''
  let listRequestSeq = 0
  let openRequestSeq = 0
  let sessionApplySeq = 0

  function buildSessionStateSnapshot() {
    return {
      activeFilePath: activeItem?.path || null,
      activeCatalogPage,
      searchQuery,
      sortBy,
      sortDir,
      showFieldTags,
      filterMatchMode,
      filterRules: filterRules.map((r) => ({
        id: r.id,
        field: r.field,
        operator: r.operator,
        value: r.value
      }))
    }
  }

  export function getSessionState() {
    return buildSessionStateSnapshot()
  }

  export async function applySessionState(state, targetWs = workspacePath) {
    if (!state || typeof state !== 'object') return
    const applySeq = ++sessionApplySeq
    isApplyingSessionState = true
    try {
      if (state.activeCatalogPage === 'questions' || state.activeCatalogPage === 'coding') {
        activeCatalogPage = state.activeCatalogPage
      }
      if (typeof state.searchQuery === 'string') {
        searchQuery = state.searchQuery
      }
      if (['default', 'difficulty', 'status', 'title', 'lastSubmitted'].includes(state.sortBy)) {
        sortBy = state.sortBy
      }
      if (state.sortDir === 'asc' || state.sortDir === 'desc') {
        sortDir = state.sortDir
      }
      if (typeof state.showFieldTags === 'boolean') {
        showFieldTags = state.showFieldTags
      }
      if (state.filterMatchMode === 'all' || state.filterMatchMode === 'any') {
        filterMatchMode = state.filterMatchMode
      }
      if (Array.isArray(state.filterRules)) {
        filterRules = state.filterRules
          .filter((r) => r && r.field && r.field !== 'category')
          .map((r) => ({
            id: String(r.id || `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
            field: String(r.field),
            operator: r.operator === 'is_not' ? 'is_not' : 'is',
            value: String(r.value ?? '')
          }))
      }
      if (!onOpenPracticeItem && state.activeFilePath && targetWs && window.api?.practice?.read) {
        try {
          const doc = await window.api.practice.read({
            workspacePath: targetWs,
            filePath: state.activeFilePath
          })
          if (applySeq === sessionApplySeq && doc && workspacePath === targetWs) {
            activeItem = doc
          }
        } catch {
          if (applySeq === sessionApplySeq && workspacePath === targetWs) activeItem = null
        }
      } else {
        activeItem = null
      }
    } finally {
      if (applySeq === sessionApplySeq) {
        isApplyingSessionState = false
        if (workspacePath === targetWs) {
          const snap = buildSessionStateSnapshot()
          lastReportedSessionJson = JSON.stringify(snap)
          untrack(() => onStateChange(snap))
        }
      }
    }
  }

  $effect(() => {
    const item = activeItem
    const key = item ? `${item.path || ''}::${item?.meta?.title || ''}` : ''
    if (key === lastReportedItemKey) return
    lastReportedItemKey = key
    untrack(() => {
      onActiveItemChange(item)
    })
  })

  $effect(() => {
    const ws = workspacePath
    if (ws && ws !== lastLoadedWorkspace) {
      lastLoadedWorkspace = ws
      activeItem = null
      needsListSync = false
      refreshList()
      const initSess = untrack(() => initialSessionState)
      if (initSess && appliedInitialStateWorkspace !== ws) {
        appliedInitialStateWorkspace = ws
        untrack(() => applySessionState(initSess, ws))
      }
    }
  })

  $effect(() => {
    if (!workspacePath || isApplyingSessionState) return
    const snap = buildSessionStateSnapshot()
    const serialized = JSON.stringify(snap)
    if (serialized === lastReportedSessionJson) return
    lastReportedSessionJson = serialized
    untrack(() => {
      onStateChange(snap)
    })
  })

  export function syncList(nextList) {
    if (Array.isArray(nextList)) {
      items = nextList
      needsListSync = false
    } else {
      needsListSync = true
    }
  }

  export function clearActiveItem() {
    activeItem = null
  }

  export async function refreshList({ force = false } = {}) {
    if (!workspacePath || !window.api?.practice?.list) return
    if (!force && inFlightListPromise && inFlightListWorkspace === workspacePath) {
      return await inFlightListPromise
    }
    const targetWs = workspacePath
    const reqSeq = ++listRequestSeq
    isLoadingList = items.length === 0
    inFlightListWorkspace = targetWs
    const req = (async () => {
      try {
        const list = await window.api.practice.list(targetWs)
        if (reqSeq === listRequestSeq && workspacePath === targetWs) {
          items = Array.isArray(list) ? list : []
          needsListSync = false
        }
      } catch (err) {
        if (reqSeq === listRequestSeq && workspacePath === targetWs) {
          onNotify({ type: 'error', message: err?.message || 'Gagal memuat daftar latihan.' })
        }
      } finally {
        if (inFlightListPromise === req) {
          inFlightListPromise = null
          inFlightListWorkspace = ''
        }
        if (reqSeq === listRequestSeq) {
          isLoadingList = false
        }
      }
    })()
    inFlightListPromise = req
    return await req
  }

  export async function openPracticeFile(filePath) {
    const targetWs = workspacePath
    if (!targetWs || !filePath) return
    if (onOpenPracticeItem) {
      await onOpenPracticeItem(filePath)
      return
    }
    if (!window.api?.practice?.read) return
    const reqSeq = ++openRequestSeq
    isLoadingItem = true
    try {
      const doc = await window.api.practice.read({ workspacePath: targetWs, filePath })
      if (reqSeq !== openRequestSeq || workspacePath !== targetWs) return
      activeItem = doc
      if (items.length === 0) {
        refreshList()
      }
    } catch (err) {
      if (reqSeq !== openRequestSeq || workspacePath !== targetWs) return
      onNotify({ type: 'error', message: err?.message || 'Gagal membuka berkas latihan.' })
    } finally {
      if (reqSeq === openRequestSeq) {
        isLoadingItem = false
      }
    }
  }

  export function applyFieldFilter(fieldName) {
    activeItem = null
    if (!fieldName) return
    filterMatchMode = 'all'
    filterRules = [
      {
        id: `f-${Date.now()}`,
        field: 'field',
        operator: 'is',
        value: fieldName
      }
    ]
  }

  export function openBrowseWithFilter({ field = '', category = '', search = '' } = {}) {
    activeItem = null
    if (category === 'coding') {
      activeCatalogPage = 'coding'
    } else if (category === 'questions') {
      activeCatalogPage = 'questions'
    }
    searchQuery = search || ''
    if (field) {
      filterMatchMode = 'all'
      filterRules = [
        {
          id: `f-${Date.now()}`,
          field: 'field',
          operator: 'is',
          value: field
        }
      ]
    } else {
      filterRules = []
    }
    refreshList()
  }

  const availableFieldNames = $derived.by(() => {
    const set = new Set()
    for (const f of fields || []) {
      if (f?.name) set.add(f.name)
    }
    for (const it of items) {
      if (it?.field) set.add(it.field)
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  })

  function evaluateRule(item, rule) {
    if (!rule || !rule.value) return true
    let match = false
    if (rule.field === 'status') {
      match = (item.status || 'unanswered') === rule.value
    } else if (rule.field === 'field') {
      match = String(item.field || '').toLowerCase() === String(rule.value).toLowerCase()
    } else if (rule.field === 'language') {
      const targetVal = String(rule.value || '').toLowerCase()
      if (targetVal === 'free') {
        match = item.category === 'coding' && item.languageMode === 'free'
      } else if (targetVal === 'agnostik') {
        match = item.category !== 'coding' && !String(item.language || '').trim()
      } else {
        const allowed = Array.isArray(item.allowedLanguages)
          ? item.allowedLanguages.map((l) => String(l || '').toLowerCase())
          : []
        match =
          (item.category === 'coding' && item.languageMode === 'free') ||
          String(item.language || '').toLowerCase() === targetVal ||
          allowed.includes(targetVal)
      }
    } else if (rule.field === 'difficulty') {
      const d = Number(item.difficulty || 2)
      match = d === Number(rule.value)
    }
    return rule.operator === 'is_not' ? !match : match
  }

  const allQuestionItems = $derived(items.filter((item) => item.category !== 'coding'))
  const allCodingItems = $derived(items.filter((item) => item.category === 'coding'))

  const filteredAndSortedItems = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase()
    const activeRules = filterRules.filter((r) => Boolean(r.value) && r.field !== 'category')

    const filtered = items.filter((item) => {
      if (q) {
        const hay = `${item.title || ''} ${item.field || ''} ${item.subtopic || ''} ${item.language || ''} ${item.category !== 'coding' && !item.language ? 'agnostik' : ''} ${item.category === 'coding' ? (item.codingMode === 'debugging' ? 'debugging' : 'implementasi') : ''} ${item.languageMode === 'free' ? 'bebas' : ''} ${(item.allowedLanguages || []).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }

      if (activeRules.length > 0) {
        if (filterMatchMode === 'all') {
          if (!activeRules.every((r) => evaluateRule(item, r))) return false
        } else if (!activeRules.some((r) => evaluateRule(item, r))) {
          return false
        }
      }

      return true
    })

    const statusRank = { solved: 2, attempted: 1, unanswered: 0 }
    const dirMul = sortDir === 'asc' ? 1 : -1

    return [...filtered].sort((a, b) => {
      if (sortBy === 'difficulty') {
        return ((a.difficulty || 2) - (b.difficulty || 2)) * dirMul
      }
      if (sortBy === 'status') {
        return ((statusRank[a.status] ?? 0) - (statusRank[b.status] ?? 0)) * dirMul
      }
      if (sortBy === 'title') {
        return String(a.title || '').localeCompare(String(b.title || '')) * dirMul
      }
      if (sortBy === 'lastSubmitted') {
        const ta = new Date(a.lastSubmittedAt || 0).getTime()
        const tb = new Date(b.lastSubmittedAt || 0).getTime()
        return (ta - tb) * dirMul
      }
      const ta = new Date(a.createdAt || 0).getTime()
      const tb = new Date(b.createdAt || 0).getTime()
      return (ta - tb) * dirMul
    })
  })

  const questionItems = $derived(
    filteredAndSortedItems.filter((item) => item.category !== 'coding')
  )
  const codingItems = $derived(
    filteredAndSortedItems.filter((item) => item.category === 'coding')
  )

  const currentPageAllItems = $derived(
    activeCatalogPage === 'coding' ? allCodingItems : allQuestionItems
  )
  const currentPageItems = $derived(
    activeCatalogPage === 'coding' ? codingItems : questionItems
  )

  const solvedSummary = $derived.by(() => {
    const solved = currentPageAllItems.filter((i) => i.status === 'solved').length
    const total = currentPageAllItems.length
    const pct = total > 0 ? Math.round((solved / total) * 100) : 0
    return { solved, total, pct }
  })

  function addFilterRule() {
    filterRules = [
      ...filterRules,
      {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        field: 'status',
        operator: 'is',
        value: 'unanswered'
      }
    ]
  }

  function updateFilterRule(id, patch) {
    filterRules = filterRules.map((r) => {
      if (r.id !== id) return r
      const next = { ...r, ...patch }
      if (patch.field && patch.field !== r.field) {
        if (patch.field === 'status') next.value = 'unanswered'
        else if (patch.field === 'difficulty') next.value = '3'
        else if (patch.field === 'language') next.value = CODING_LANGUAGES[0]
        else if (patch.field === 'field') next.value = availableFieldNames[0] || ''
      }
      return next
    })
  }

  function removeFilterRule(id) {
    filterRules = filterRules.filter((r) => r.id !== id)
  }

  function resetFilters() {
    filterRules = []
    searchQuery = ''
  }

  function selectSortOption(nextSort) {
    if (sortBy === nextSort) {
      sortDir = sortDir === 'asc' ? 'desc' : 'asc'
    } else {
      sortBy = nextSort
      sortDir = nextSort === 'title' ? 'asc' : 'desc'
    }
  }

  function handleActiveItemUpdated(nextItem, nextList) {
    if (nextItem) activeItem = nextItem
    if (Array.isArray(nextList)) {
      items = nextList
      needsListSync = false
    } else {
      needsListSync = true
    }
    onPracticeUpdated()
  }

  function handleReturnToCatalog() {
    activeItem = null
    if (needsListSync || items.length === 0) {
      refreshList()
    }
  }

  async function confirmDeleteItem() {
    if (!pendingDeleteItem || isDeleting || !window.api?.practice?.delete) return
    const targetWs = workspacePath
    isDeleting = true
    const targetPath = pendingDeleteItem.path
    const targetTitle = pendingDeleteItem.title
    try {
      const res = await window.api.practice.delete({
        workspacePath: targetWs,
        filePath: targetPath
      })
      if (workspacePath !== targetWs) return
      if (Array.isArray(res?.list)) {
        items = res.list
        needsListSync = false
      }
      if (res?.fileTree) onFileTreeUpdated(res.fileTree)
      if (activeItem?.path === targetPath) activeItem = null
      onPracticeDeleted(targetPath)
      onPracticeUpdated()
      onNotify({ type: 'info', message: `Latihan "${targetTitle}" telah dihapus.` })
      pendingDeleteItem = null
    } catch (err) {
      if (workspacePath === targetWs) {
        onNotify({ type: 'error', message: err?.message || 'Gagal menghapus latihan.' })
      }
    } finally {
      isDeleting = false
    }
  }
</script>

<svelte:window
  onclick={(e) => {
    const target = e.target
    if (showSortPopover && target && !target.closest?.('[data-practice-sort-popover]')) {
      showSortPopover = false
    }
    if (showFilterPopover && target && !target.closest?.('[data-practice-filter-popover]')) {
      showFilterPopover = false
    }
  }}
/>

<div class="h-full w-full flex flex-col bg-[var(--bg-primary)] overflow-hidden relative">
  {#if isLoadingItem}
    <div class="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
      <Loader2 class="w-5 h-5 animate-spin text-[var(--accent-blue)]" />
      <span>Membuka latihan...</span>
    </div>
  {:else if activeItem && !onOpenPracticeItem}
    {#if activeItem.category === 'coding'}
      <CodingPracticeWorkspace
        item={activeItem}
        {workspacePath}
        {fields}
        {roadmaps}
        {selectedModel}
        {selectedThinking}
        {selectedExternalAgentId}
        {editorSettings}
        onBack={handleReturnToCatalog}
        onItemUpdated={handleActiveItemUpdated}
        {onOpenSettings}
        {onNotify}
      />
    {:else}
      <QuestionPracticeSolver
        item={activeItem}
        {workspacePath}
        {fields}
        {roadmaps}
        {selectedModel}
        {selectedThinking}
        {selectedExternalAgentId}
        navigatorPosition={practiceNavigatorPosition}
        onBack={handleReturnToCatalog}
        onItemUpdated={handleActiveItemUpdated}
        {onOpenSettings}
        {onNotify}
      />
    {/if}
  {:else}
    <div class="flex-1 flex flex-col min-h-0 overflow-hidden">
      <header class="shrink-0 px-6 pt-5 pb-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/55">
        <div class="max-w-6xl mx-auto space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="space-y-1">
              <h1 class="text-lg font-semibold text-[var(--text-primary)] tracking-tight">
                {activeCatalogPage === 'coding' ? 'Latihan Coding' : 'Latihan Soal'}
              </h1>
              <p class="text-xs text-[var(--text-secondary)]">
                {activeCatalogPage === 'coding'
                  ? 'Selesaikan tantangan implementasi dan debugging kode berbasis catatan belajarmu.'
                  : 'Uji pemahaman konsep, analisis, dan pembuktian berbasis catatan belajarmu.'}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-4 shrink-0">
              <div class="flex items-center gap-3">
                <div class="text-xs font-medium text-[var(--text-secondary)]">
                  <span class="font-sans font-semibold text-[var(--text-primary)]">
                    {solvedSummary.solved}/{solvedSummary.total}
                  </span>
                  <span> Terselesaikan</span>
                </div>
                <div class="w-24 h-2 rounded-full bg-[var(--bg-primary)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    style={`width: ${solvedSummary.pct}%; background-color: var(--accent-green);`}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Kategori Latihan"
              class="inline-flex items-center gap-1 p-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/75"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeCatalogPage === 'questions'}
                onclick={() => (activeCatalogPage = 'questions')}
                class="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors {activeCatalogPage === 'questions'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'}"
              >
                <ClipboardCheck
                  class="w-3.5 h-3.5 {activeCatalogPage === 'questions'
                    ? 'text-[var(--accent-blue)]'
                    : 'text-[var(--text-muted)]'}"
                />
                <span>Latihan Soal</span>
                <span
                  class="px-1.5 py-0.2 rounded-full text-[10.5px] font-sans {activeCatalogPage === 'questions'
                    ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'}"
                >
                  {questionItems.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeCatalogPage === 'coding'}
                onclick={() => (activeCatalogPage = 'coding')}
                class="inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors {activeCatalogPage === 'coding'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'}"
              >
                <Code2
                  class="w-3.5 h-3.5 {activeCatalogPage === 'coding'
                    ? 'text-[var(--accent-cyan)]'
                    : 'text-[var(--text-muted)]'}"
                />
                <span>Latihan Coding</span>
                <span
                  class="px-1.5 py-0.2 rounded-full text-[10.5px] font-sans {activeCatalogPage === 'coding'
                    ? 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)]'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'}"
                >
                  {codingItems.length}
                </span>
              </button>
            </div>
          </div>

          <PracticeCatalogToolbar
            bind:searchQuery
            {sortBy}
            {sortDir}
            bind:showFieldTags
            bind:showSortPopover
            bind:showFilterPopover
            bind:filterMatchMode
            {filterRules}
            {availableFieldNames}
            onSelectSort={selectSortOption}
            onAddFilterRule={addFilterRule}
            onUpdateFilterRule={updateFilterRule}
            onRemoveFilterRule={removeFilterRule}
            onClearFilterRules={() => (filterRules = [])}
          />
        </div>
      </header>

      <div class="flex-1 overflow-y-auto px-6 py-5">
        <div class="max-w-6xl mx-auto">
          {#if isLoadingList}
            <div class="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 class="w-5 h-5 animate-spin text-[var(--accent-blue)]" />
              <span>Memuat katalog latihan...</span>
            </div>
          {:else if currentPageAllItems.length === 0}
            <div
              class="my-8 rounded-2xl border border-[var(--border-color)]/70 bg-[var(--bg-secondary)]/45 p-10 text-center max-w-lg mx-auto space-y-4"
            >
              <div class="space-y-1.5">
                <h2 class="text-sm font-semibold text-[var(--text-primary)]">
                  {activeCatalogPage === 'coding'
                    ? 'Belum Ada Latihan Coding di Workspace Ini'
                    : 'Belum Ada Latihan Soal di Workspace Ini'}
                </h2>
                <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Gunakan skill <code class="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--accent-blue)]">/create-soal</code> di Chat AI untuk menyusun {activeCatalogPage === 'coding' ? 'latihan coding' : 'latihan soal'} baru.
                </p>
              </div>
              {#if (activeCatalogPage === 'questions' && allCodingItems.length > 0) || (activeCatalogPage === 'coding' && allQuestionItems.length > 0)}
                <div class="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {#if activeCatalogPage === 'questions' && allCodingItems.length > 0}
                    <button
                      type="button"
                      onclick={() => (activeCatalogPage = 'coding')}
                      class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Code2 class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
                      <span>Buka Latihan Coding ({allCodingItems.length})</span>
                    </button>
                  {:else if activeCatalogPage === 'coding' && allQuestionItems.length > 0}
                    <button
                      type="button"
                      onclick={() => (activeCatalogPage = 'questions')}
                      class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <ClipboardCheck class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                      <span>Buka Latihan Soal ({allQuestionItems.length})</span>
                    </button>
                  {/if}
                </div>
              {/if}
            </div>
          {:else if currentPageItems.length === 0}
            <div
              class="my-8 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 p-10 text-center space-y-3"
            >
              <p class="text-sm font-medium text-[var(--text-primary)]">
                Tidak ada latihan yang cocok dengan pencarian atau filter saat ini.
              </p>
              <button
                type="button"
                onclick={() => resetFilters()}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RotateCcw class="w-3.5 h-3.5" />
                <span>Reset Semua Filter</span>
              </button>
            </div>
          {:else}
            <PracticeCatalogTable
              items={currentPageItems}
              category={activeCatalogPage}
              {showFieldTags}
              {fields}
              {roadmaps}
              onOpen={openPracticeFile}
              onRequestDelete={(item) => (pendingDeleteItem = item)}
            />
          {/if}
        </div>
      </div>
    </div>
  {/if}

  {#if pendingDeleteItem}
    <div
      use:backdropDismiss={() => {
        if (!isDeleting) pendingDeleteItem = null
      }}
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
    >
      <div
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        class="w-full max-w-sm rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-2xl p-5 space-y-4"
      >
        <div class="space-y-1.5">
          <h3 class="text-sm font-semibold text-[var(--text-primary)]">Hapus Latihan?</h3>
          <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
            Latihan <span class="font-medium text-[var(--text-primary)]">"{pendingDeleteItem.title}"</span> beserta riwayat jawabannya akan dihapus secara permanen dari workspace.
          </p>
        </div>
        <div class="flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={() => (pendingDeleteItem = null)}
            disabled={isDeleting}
            class="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={confirmDeleteItem}
            disabled={isDeleting}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-red)] text-[var(--on-accent)] hover:brightness-110 disabled:opacity-50"
          >
            {#if isDeleting}
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              <span>Menghapus...</span>
            {:else}
              <Trash2 class="w-3.5 h-3.5" />
              <span>Hapus</span>
            {/if}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>

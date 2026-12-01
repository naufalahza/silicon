<script>
  import { untrack } from 'svelte'
  import {
    Search,
    ArrowUpDown,
    Filter,
    Plus,
    Upload,
    CheckCircle2,
    CircleDot,
    Circle,
    Trash2,
    X,
    Code2,
    ClipboardCheck,
    Loader2,
    RotateCcw,
    ArrowUp,
    ArrowDown,
    Sparkles,
    Globe
  } from 'lucide-svelte'
  import QuestionPracticeSolver from './QuestionPracticeSolver.svelte'
  import CodingPracticeWorkspace from './CodingPracticeWorkspace.svelte'
  import ImportPracticeModal from './ImportPracticeModal.svelte'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'
  import {
    CODING_LANGUAGES,
    getDifficultyMeta,
    getFieldBadgeStyle,
    stripBorderCss
  } from './practiceUtils.js'

  let {
    workspacePath = null,
    fields = [],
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

  // Halaman terpisah: 'questions' (Latihan Soal) | 'coding' (Latihan Coding)
  let activeCatalogPage = $state('questions')

  // Filter & Sort state
  let searchQuery = $state('')
  let sortBy = $state('default') // 'default' | 'difficulty' | 'status' | 'title' | 'lastSubmitted'
  let sortDir = $state('desc') // 'asc' | 'desc'
  let showFieldTags = $state(true)
  let showSortPopover = $state(false)

  let showFilterPopover = $state(false)
  let filterMatchMode = $state('all') // 'all' | 'any'
  let filterRules = $state([]) // [{ id, field, operator, value }]

  // Modals
  let showImportModal = $state(false)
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
          if (doc && workspacePath === targetWs) {
            activeItem = doc
          }
        } catch {
          if (workspacePath === targetWs) activeItem = null
        }
      } else {
        activeItem = null
      }
    } finally {
      isApplyingSessionState = false
      const snap = buildSessionStateSnapshot()
      lastReportedSessionJson = JSON.stringify(snap)
      untrack(() => onStateChange(snap))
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

  // Muat daftar latihan setiap kali workspace aktif berubah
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
    isLoadingList = items.length === 0
    inFlightListWorkspace = targetWs
    const req = (async () => {
      try {
        const list = await window.api.practice.list(targetWs)
        if (workspacePath === targetWs) {
          items = Array.isArray(list) ? list : []
          needsListSync = false
        }
      } catch (err) {
        onNotify({ type: 'error', message: err?.message || 'Gagal memuat daftar latihan.' })
      } finally {
        if (inFlightListPromise === req) {
          inFlightListPromise = null
          inFlightListWorkspace = ''
        }
        isLoadingList = false
      }
    })()
    inFlightListPromise = req
    return await req
  }

  export async function openPracticeFile(filePath) {
    if (!workspacePath || !filePath) return
    if (onOpenPracticeItem) {
      showImportModal = false
      await onOpenPracticeItem(filePath)
      return
    }
    if (!window.api?.practice?.read) return
    showImportModal = false
    isLoadingItem = true
    try {
      const doc = await window.api.practice.read({ workspacePath, filePath })
      activeItem = doc
      if (items.length === 0) {
        refreshList()
      }
    } catch (err) {
      onNotify({ type: 'error', message: err?.message || 'Gagal membuka berkas latihan.' })
    } finally {
      isLoadingItem = false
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
    showImportModal = false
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
        } else {
          if (!activeRules.some((r) => evaluateRule(item, r))) return false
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

  const activeFilterCount = $derived(
    filterRules.filter((r) => Boolean(r.value) && r.field !== 'category').length
  )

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

  function formatRuleLabel(rule) {
    const fieldLabels = {
      status: 'Status',
      difficulty: 'Kesulitan',
      field: 'Bidang',
      language: 'Bahasa'
    }
    const valLabels = {
      solved: 'Selesai',
      attempted: 'Dicoba',
      unanswered: 'Belum Dijawab',
      '1': 'Level 1 (Dasar)',
      '2': 'Level 2 (Mudah)',
      '3': 'Level 3 (Sedang)',
      '4': 'Level 4 (Menantang)',
      '5': 'Level 5 (Sulit)',
      free: 'Bahasa Bebas',
      agnostik: 'Agnostik'
    }
    const op = rule.operator === 'is_not' ? '≠' : '='
    return `${fieldLabels[rule.field] || rule.field} ${op} ${valLabels[rule.value] || rule.value}`
  }

  function handlePracticeImported(item, list, fileTree, importedDirectly) {
    if (Array.isArray(list)) {
      items = list
      needsListSync = false
    } else {
      needsListSync = true
    }
    if (fileTree) onFileTreeUpdated(fileTree)
    if (item) {
      activeCatalogPage = item.category === 'coding' ? 'coding' : 'questions'
      if (onOpenPracticeItem) {
        onOpenPracticeItem(item)
      } else {
        activeItem = item
      }
    }
    onPracticeUpdated()
    onNotify({
      type: 'success',
      message: importedDirectly
        ? `Soal "${item?.meta?.title || ''}" berhasil diimpor langsung.`
        : `Berkas berhasil dikonversi menjadi latihan "${item?.meta?.title || ''}".`
    })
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
    isDeleting = true
    const targetPath = pendingDeleteItem.path
    const targetTitle = pendingDeleteItem.title
    try {
      const res = await window.api.practice.delete({
        workspacePath,
        filePath: targetPath
      })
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
      onNotify({ type: 'error', message: err?.message || 'Gagal menghapus latihan.' })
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
    <!-- Katalog Latihan Utama (Halaman Terpisah: Latihan Soal & Latihan Coding) -->
    <div class="flex-1 flex flex-col min-h-0 overflow-hidden">
      <!-- Header Katalog -->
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
              <!-- Indikator Progres X/Y Terselesaikan -->
              <div class="flex items-center gap-3">
                <div class="text-xs font-medium text-[var(--text-secondary)]">
                  <span class="font-mono font-semibold text-[var(--text-primary)]">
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

              <button
                type="button"
                onclick={() => (showImportModal = true)}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Upload class="w-3.5 h-3.5" />
                <span>Impor Soal</span>
              </button>
            </div>
          </div>

          <!-- Navigasi Halaman: Latihan Soal vs Latihan Coding -->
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
                  class="px-1.5 py-0.2 rounded-full text-[10.5px] font-mono {activeCatalogPage === 'questions'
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
                  class="px-1.5 py-0.2 rounded-full text-[10.5px] font-mono {activeCatalogPage === 'coding'
                    ? 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)]'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'}"
                >
                  {codingItems.length}
                </span>
              </button>
            </div>
          </div>

          <!-- Toolbar Search, Sort Popover, Multi-Filter Builder -->
          <div class="flex flex-wrap items-center gap-2">
            <!-- Pencarian -->
            <div class="relative flex-1 min-w-[220px] max-w-md">
              <Search class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                bind:value={searchQuery}
                placeholder="Cari soal, bidang, atau bahasa..."
                class="w-full pl-8 pr-8 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
              />
              {#if searchQuery}
                <button
                  type="button"
                  onclick={() => (searchQuery = '')}
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              {/if}
            </div>

            <!-- Tombol Sort + Popover -->
            <div class="relative" data-practice-sort-popover>
              <button
                type="button"
                onclick={() => {
                  showSortPopover = !showSortPopover
                  showFilterPopover = false
                }}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors
                  {showSortPopover || sortBy !== 'default'
                    ? 'border-[var(--accent-blue)]/45 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
              >
                <ArrowUpDown class="w-3.5 h-3.5" />
                <span>Urutkan</span>
              </button>

              {#if showSortPopover}
                <div
                  class="absolute left-0 mt-1.5 w-60 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl p-2 z-30 space-y-1"
                >
                  <div class="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Urutkan Berdasarkan
                  </div>
                  {#each [
                    { id: 'default', label: 'Default (Terbaru)' },
                    { id: 'difficulty', label: 'Kesulitan' },
                    { id: 'status', label: 'Status' },
                    { id: 'title', label: 'Judul (A–Z)' },
                    { id: 'lastSubmitted', label: 'Terakhir Dikerjakan' }
                  ] as opt (opt.id)}
                    {@const active = sortBy === opt.id}
                    <button
                      type="button"
                      onclick={() => selectSortOption(opt.id)}
                      class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors
                        {active
                          ? 'bg-[var(--accent-blue)]/14 text-[var(--accent-blue)] font-medium'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                    >
                      <span>{opt.label}</span>
                      {#if active}
                        {#if sortDir === 'asc'}
                          <ArrowUp class="w-3.5 h-3.5" />
                        {:else}
                          <ArrowDown class="w-3.5 h-3.5" />
                        {/if}
                      {/if}
                    </button>
                  {/each}

                  <div class="my-1 border-t border-[var(--border-subtle)]"></div>

                  <button
                    type="button"
                    onclick={() => (showFieldTags = !showFieldTags)}
                    class="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <span>Tampilkan Tag Bidang</span>
                    <span
                      class="w-8 h-4 rounded-full p-0.5 transition-colors flex items-center {showFieldTags
                        ? 'bg-[var(--accent-blue)] justify-end'
                        : 'bg-[var(--bg-surface)] border border-[var(--border-color)] justify-start'}"
                    >
                      <span class="w-3 h-3 rounded-full bg-white shadow-sm"></span>
                    </span>
                  </button>
                </div>
              {/if}
            </div>

            <!-- Tombol Filter + Multi-Filter Builder Popover -->
            <div class="relative" data-practice-filter-popover>
              <button
                type="button"
                onclick={() => {
                  showFilterPopover = !showFilterPopover
                  showSortPopover = false
                  if (showFilterPopover && filterRules.length === 0) {
                    addFilterRule()
                  }
                }}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors
                  {showFilterPopover || activeFilterCount > 0
                    ? 'border-[var(--accent-blue)]/45 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
              >
                <Filter class="w-3.5 h-3.5" />
                <span>Filter</span>
                {#if activeFilterCount > 0}
                  <span
                    class="text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded-full bg-[var(--accent-blue)] text-[#1E222A]"
                  >
                    {activeFilterCount}
                  </span>
                {/if}
              </button>

              {#if showFilterPopover}
                <div
                  class="absolute left-0 mt-1.5 w-[440px] max-w-[90vw] rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl p-3.5 z-30 space-y-3"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span>Cocokkan</span>
                      <select
                        bind:value={filterMatchMode}
                        class="px-2 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                      >
                        <option value="all">Semua</option>
                        <option value="any">Salah Satu</option>
                      </select>
                      <span>kriteria berikut:</span>
                    </div>

                    {#if filterRules.length > 0}
                      <button
                        type="button"
                        onclick={() => (filterRules = [])}
                        class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <RotateCcw class="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    {/if}
                  </div>

                  <div class="space-y-2 max-h-56 overflow-y-auto">
                    {#each filterRules as rule (rule.id)}
                      <div class="flex items-center gap-1.5">
                        <!-- Field -->
                        <select
                          value={rule.field}
                          onchange={(e) => updateFilterRule(rule.id, { field: e.currentTarget.value })}
                          class="w-32 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                        >
                          <option value="status">Status</option>
                          <option value="difficulty">Kesulitan</option>
                          <option value="field">Bidang</option>
                          <option value="language">Bahasa</option>
                        </select>

                        <!-- Operator -->
                        <select
                          value={rule.operator}
                          onchange={(e) => updateFilterRule(rule.id, { operator: e.currentTarget.value })}
                          class="w-24 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                        >
                          <option value="is">adalah</option>
                          <option value="is_not">bukan</option>
                        </select>

                        <!-- Value -->
                        <select
                          value={rule.value}
                          onchange={(e) => updateFilterRule(rule.id, { value: e.currentTarget.value })}
                          class="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
                        >
                          {#if rule.field === 'status'}
                            <option value="unanswered">Belum Dijawab</option>
                            <option value="attempted">Dicoba</option>
                            <option value="solved">Selesai</option>
                          {:else if rule.field === 'difficulty'}
                            {#each [
                              { lv: 1, label: 'Level 1 — Dasar' },
                              { lv: 2, label: 'Level 2 — Mudah' },
                              { lv: 3, label: 'Level 3 — Sedang' },
                              { lv: 4, label: 'Level 4 — Menantang' },
                              { lv: 5, label: 'Level 5 — Sulit' }
                            ] as opt (opt.lv)}
                              <option value={String(opt.lv)}>{opt.label}</option>
                            {/each}
                          {:else if rule.field === 'language'}
                            <option value="agnostik">Agnostik</option>
                            <option value="free">Bahasa Bebas</option>
                            {#each CODING_LANGUAGES as lang (lang)}
                              <option value={lang}>{lang}</option>
                            {/each}
                          {:else}
                            {#if availableFieldNames.length === 0}
                              <option value="">(Belum ada bidang)</option>
                            {:else}
                              {#each availableFieldNames as fName (fName)}
                                <option value={fName}>{fName}</option>
                              {/each}
                            {/if}
                          {/if}
                        </select>

                        <button
                          type="button"
                          onclick={() => removeFilterRule(rule.id)}
                          class="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)]"
                        >
                          <X class="w-3.5 h-3.5" />
                        </button>
                      </div>
                    {/each}
                  </div>

                  <div class="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                    <button
                      type="button"
                      onclick={addFilterRule}
                      class="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-blue)] hover:underline"
                    >
                      <Plus class="w-3.5 h-3.5" />
                      <span>Tambah Filter</span>
                    </button>

                    <button
                      type="button"
                      onclick={() => (showFilterPopover = false)}
                      class="px-3 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      Selesai
                    </button>
                  </div>
                </div>
              {/if}
            </div>

            <!-- Active Filter Chips -->
            {#if activeFilterCount > 0}
              <div class="flex flex-wrap items-center gap-1.5">
                {#each filterRules.filter((r) => Boolean(r.value) && r.field !== 'category') as rule (rule.id)}
                  <span
                    class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30"
                  >
                    <span>{formatRuleLabel(rule)}</span>
                    <button
                      type="button"
                      onclick={() => removeFilterRule(rule.id)}
                      class="hover:text-[var(--text-primary)]"
                    >
                      <X class="w-3 h-3" />
                    </button>
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        </div>
      </header>

      <!-- Area Konten Halaman Aktif (Latihan Soal ATAU Latihan Coding) -->
      <div class="flex-1 overflow-y-auto px-6 py-5">
        <div class="max-w-6xl mx-auto">
          {#if isLoadingList}
            <div class="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 class="w-5 h-5 animate-spin text-[var(--accent-blue)]" />
              <span>Memuat katalog latihan...</span>
            </div>
          {:else if currentPageAllItems.length === 0}
            <!-- Empty State Kategori Aktif -->
            <div
              class="my-8 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/45 p-10 text-center max-w-lg mx-auto space-y-4"
            >
              <div
                class="w-12 h-12 mx-auto rounded-xl bg-[var(--accent-blue)]/12 border border-[var(--accent-blue)]/30 flex items-center justify-center text-[var(--accent-blue)]"
              >
                <Sparkles class="w-6 h-6" />
              </div>
              <div class="space-y-1.5">
                <h2 class="text-sm font-semibold text-[var(--text-primary)]">
                  {activeCatalogPage === 'coding'
                    ? 'Belum Ada Latihan Coding di Workspace Ini'
                    : 'Belum Ada Latihan Soal di Workspace Ini'}
                </h2>
                <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Gunakan perintah <code class="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[11px] text-[var(--accent-blue)]">/create-soal</code> di Chat AI untuk menyusun {activeCatalogPage === 'coding' ? 'latihan coding' : 'latihan soal'} baru, atau impor berkas soal yang sudah kamu miliki.
                </p>
              </div>
              <div class="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onclick={() => (showImportModal = true)}
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Upload class="w-3.5 h-3.5" />
                  <span>Impor Soal</span>
                </button>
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
            </div>
          {:else if currentPageItems.length === 0}
            <!-- Empty State Filter -->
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
          {:else if activeCatalogPage === 'questions'}
            <!-- Halaman Latihan Soal -->
            <section class="space-y-2.5" data-practice-section="questions">
              <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 overflow-hidden">
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr
                        class="border-b border-[var(--border-color)] bg-[var(--bg-surface)]/45 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                      >
                        <th class="py-2.5 pl-4 pr-2 w-10"></th>
                        <th class="py-2.5 px-3">Judul</th>
                        {#if showFieldTags}
                          <th class="py-2.5 px-3 w-44">Bidang</th>
                        {/if}
                        <th class="py-2.5 px-3 w-40">Bahasa Pmrgmn.</th>
                        <th class="py-2.5 px-3 w-28">Kesulitan</th>
                        <th class="py-2.5 pl-2 pr-4 w-12 text-right"></th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[var(--border-subtle)] text-xs">
                      {#each questionItems as item (item.id)}
                        {@const diff = getDifficultyMeta(item.difficulty)}
                        {@const qLang = String(item.language || '').trim()}
                        <tr
                          onclick={() => openPracticeFile(item.path)}
                          style="content-visibility: auto; contain-intrinsic-size: auto 48px;"
                          class="group cursor-pointer hover:bg-[var(--bg-hover)]/80 transition-colors"
                        >
                          <!-- Status -->
                          <td class="py-3 pl-4 pr-2 align-middle">
                            {#if item.status === 'solved'}
                              <span title="Selesai">
                                <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
                              </span>
                            {:else if item.status === 'attempted'}
                              <span title="Dicoba">
                                <CircleDot class="w-4 h-4 text-[var(--accent-yellow)]" />
                              </span>
                            {:else}
                              <span title="Belum Dijawab">
                                <Circle class="w-4 h-4 text-[var(--text-muted)]/55" />
                              </span>
                            {/if}
                          </td>

                          <!-- Judul -->
                          <td class="py-3 px-3 align-middle">
                            <span
                              class="block font-medium text-[13px] text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors truncate"
                            >
                              {item.title}
                            </span>
                          </td>

                          <!-- Bidang -->
                          {#if showFieldTags}
                            <td class="py-3 px-3 align-middle">
                              <span
                                class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border-0 max-w-[160px] truncate"
                                style={stripBorderCss(getFieldBadgeStyle(item.field))}
                                title={item.field}
                              >
                                {item.field || 'Umum'}
                              </span>
                            </td>
                          {/if}

                          <!-- Bahasa Pemrograman -->
                          <td class="py-3 px-3 align-middle">
                            {#if qLang}
                              <span
                                class="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)] border-0 bg-transparent"
                                title={`Bahasa: ${qLang}`}
                              >
                                <ProgrammingLanguageIcon language={qLang} sizeClass="w-3.5 h-3.5" />
                                <span>{qLang}</span>
                              </span>
                            {:else}
                              <span
                                class="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)] border-0 bg-transparent"
                                title="Tidak terikat bahasa pemrograman tertentu"
                              >
                                <Globe class="w-3.5 h-3.5 opacity-75 shrink-0" />
                                <span>Agnostik</span>
                              </span>
                            {/if}
                          </td>

                          <!-- Kesulitan -->
                          <td class="py-3 px-3 align-middle">
                            <span
                              class="inline-flex items-center justify-center min-w-[24px] px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border-0"
                              style={stripBorderCss(diff.badgeStyle)}
                              title={`${diff.label} (${diff.mode === 'masokis' ? 'Masokis' : 'Normal'})`}
                            >
                              {diff.level}
                            </span>
                          </td>

                          <!-- Hapus -->
                          <td class="py-3 pl-2 pr-4 align-middle text-right">
                            <button
                              type="button"
                              title="Hapus latihan"
                              onclick={(e) => {
                                e.stopPropagation()
                                pendingDeleteItem = item
                              }}
                              class="p-1 rounded-md text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-opacity"
                            >
                              <Trash2 class="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          {:else}
            <!-- Halaman Latihan Coding -->
            <section class="space-y-2.5" data-practice-section="coding">
              <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 overflow-hidden">
                <div class="overflow-x-auto">
                  <table class="w-full text-left border-collapse">
                    <thead>
                      <tr
                        class="border-b border-[var(--border-color)] bg-[var(--bg-surface)]/45 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                      >
                        <th class="py-2.5 pl-4 pr-2 w-10"></th>
                        <th class="py-2.5 px-3">Judul</th>
                        {#if showFieldTags}
                          <th class="py-2.5 px-3 w-44">Bidang</th>
                        {/if}
                        <th class="py-2.5 px-3 w-40">Bahasa Pmrgmn.</th>
                        <th class="py-2.5 px-3 w-28">Kesulitan</th>
                        <th class="py-2.5 pl-2 pr-4 w-12 text-right"></th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[var(--border-subtle)] text-xs">
                      {#each codingItems as item (item.id)}
                        {@const diff = getDifficultyMeta(item.difficulty)}
                        {@const langText =
                          item.languageMode === 'free'
                            ? 'Bebas'
                            : item.allowedLanguages?.length > 1
                              ? item.allowedLanguages.join(' / ')
                              : item.language || ''}
                        {@const iconLang =
                          item.languageMode === 'free'
                            ? 'free'
                            : item.allowedLanguages?.[0] || item.language || ''}
                        <tr
                          onclick={() => openPracticeFile(item.path)}
                          style="content-visibility: auto; contain-intrinsic-size: auto 48px;"
                          class="group cursor-pointer hover:bg-[var(--bg-hover)]/80 transition-colors"
                        >
                          <!-- Status -->
                          <td class="py-3 pl-4 pr-2 align-middle">
                            {#if item.status === 'solved'}
                              <span title="Selesai">
                                <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
                              </span>
                            {:else if item.status === 'attempted'}
                              <span title="Dicoba">
                                <CircleDot class="w-4 h-4 text-[var(--accent-yellow)]" />
                              </span>
                            {:else}
                              <span title="Belum Dijawab">
                                <Circle class="w-4 h-4 text-[var(--text-muted)]/55" />
                              </span>
                            {/if}
                          </td>

                          <!-- Judul -->
                          <td class="py-3 px-3 align-middle">
                            <span
                              class="block font-medium text-[13px] text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors truncate"
                            >
                              {item.title}
                            </span>
                          </td>

                          <!-- Bidang -->
                          {#if showFieldTags}
                            <td class="py-3 px-3 align-middle">
                              <span
                                class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border-0 max-w-[160px] truncate"
                                style={stripBorderCss(getFieldBadgeStyle(item.field))}
                                title={item.field}
                              >
                                {item.field || 'Umum'}
                              </span>
                            </td>
                          {/if}

                          <!-- Bahasa Pemrograman -->
                          <td class="py-3 px-3 align-middle">
                            {#if langText}
                              <span
                                class="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-secondary)] border-0 bg-transparent"
                                title={item.languageMode === 'free'
                                  ? 'Bebas memilih bahasa pemrograman apa pun'
                                  : `Bahasa: ${(item.allowedLanguages?.length ? item.allowedLanguages : [item.language]).join(', ')}`}
                              >
                                <ProgrammingLanguageIcon language={iconLang} mode={item.languageMode || 'restricted'} sizeClass="w-3.5 h-3.5" />
                                <span>{langText}</span>
                              </span>
                            {:else}
                              <span class="text-[var(--text-muted)]">—</span>
                            {/if}
                          </td>

                          <!-- Kesulitan -->
                          <td class="py-3 px-3 align-middle">
                            <span
                              class="inline-flex items-center justify-center min-w-[24px] px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border-0"
                              style={stripBorderCss(diff.badgeStyle)}
                              title={`${diff.label} (${diff.mode === 'masokis' ? 'Masokis' : 'Normal'})`}
                            >
                              {diff.level}
                            </span>
                          </td>

                          <!-- Hapus -->
                          <td class="py-3 pl-2 pr-4 align-middle text-right">
                            <button
                              type="button"
                              title="Hapus latihan"
                              onclick={(e) => {
                                e.stopPropagation()
                                pendingDeleteItem = item
                              }}
                              class="p-1 rounded-md text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-opacity"
                            >
                              <Trash2 class="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      {/each}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <!-- Modal Impor Soal -->
  <ImportPracticeModal
    open={showImportModal}
    {workspacePath}
    {fields}
    {selectedModel}
    {selectedThinking}
    {selectedExternalAgentId}
    onClose={() => (showImportModal = false)}
    onImported={handlePracticeImported}
    {onOpenSettings}
  />

  <!-- Modal Konfirmasi Hapus Latihan -->
  {#if pendingDeleteItem}
    <div
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      role="dialog"
      aria-modal="true"
    >
      <div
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
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-red)] text-[#1E222A] hover:brightness-110 disabled:opacity-50"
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

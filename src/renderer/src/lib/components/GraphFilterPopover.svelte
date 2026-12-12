<script>
  import {
    Plus,
    X,
    BookOpen,
    Box,
    Layers,
    Gauge,
    CheckCircle2,
    FileText,
    ListChecks,
    Signal,
    Hash,
    CheckSquare,
    Type,
    RotateCcw
  } from 'lucide-svelte'
  import {
    GRAPH_FILTER_MAX_DEPTH,
    MATCH_MODE_LABELS,
    OPERATOR_LABELS,
    createDefaultGraphFilter,
    createFilterGroup,
    createFilterRule,
    getDefaultOperatorForPropertyType,
    getOperatorsForPropertyType,
    operatorRequiresValue,
    countTotalFilterRules,
    countActiveFilterRules
  } from '../graph/graphFilter.js'

  let {
    filter = createDefaultGraphFilter(),
    propertyOptions = [],
    matchedCount = 0,
    totalCount = 0,
    onchange = () => {},
    onclose = () => {}
  } = $props()

  let totalRulesCount = $derived(countTotalFilterRules(filter))
  let activeRulesCount = $derived(countActiveFilterRules(filter))

  function getPropertyDef(propId) {
    return (
      propertyOptions.find((p) => p.id === propId) || {
        id: propId || 'topic',
        label: propId || 'Topik',
        type: 'text',
        suggestions: []
      }
    )
  }

  function getPropertyIcon(propDef) {
    if (propDef.id === 'topic') return Box
    if (propDef.id === 'field') return Layers
    if (propDef.id === 'group') return BookOpen
    if (propDef.id === 'status') return CheckCircle2
    if (propDef.id === 'level') return Signal
    if (propDef.id === 'progress') return Gauge
    if (propDef.id === 'notesCount' || propDef.id === 'hasNotes') return FileText
    if (propDef.id === 'solvedPracticeCount' || propDef.id === 'totalPracticeCount') return ListChecks
    if (propDef.type === 'number') return Hash
    if (propDef.type === 'checkbox') return CheckSquare
    return Type
  }

  function mapTree(node, targetId, updater) {
    if (!node || typeof node !== 'object') return node
    if (node.id === targetId) {
      return updater(node)
    }
    if (node.type === 'group' && Array.isArray(node.items)) {
      let changed = false
      const nextItems = []
      for (const child of node.items) {
        const mapped = mapTree(child, targetId, updater)
        if (mapped !== child) changed = true
        if (mapped !== null) nextItems.push(mapped)
      }
      if (changed) {
        return { ...node, items: nextItems }
      }
    }
    return node
  }

  function handleGroupMatchChange(groupId, nextMatch) {
    onchange(mapTree(filter, groupId, (g) => ({ ...g, match: nextMatch })))
  }

  function handleAddRule(groupId) {
    const newRule = createFilterRule({
      property: 'topic',
      operator: 'contains',
      value: ''
    })
    onchange(
      mapTree(filter, groupId, (g) => ({
        ...g,
        items: [...(g.items || []), newRule]
      }))
    )
  }

  function handleAddSubgroup(groupId) {
    const newGroup = createFilterGroup({
      match: 'all',
      items: [
        createFilterRule({
          property: 'status',
          operator: 'is',
          value: ''
        })
      ]
    })
    onchange(
      mapTree(filter, groupId, (g) => ({
        ...g,
        items: [...(g.items || []), newGroup]
      }))
    )
  }

  function handleRemoveItem(itemId) {
    onchange(mapTree(filter, itemId, () => null))
  }

  function handleRulePropertyChange(ruleId, nextPropId) {
    const def = getPropertyDef(nextPropId)
    const validOps = getOperatorsForPropertyType(def.type)
    const defaultOp = getDefaultOperatorForPropertyType(def.type)
    onchange(
      mapTree(filter, ruleId, (r) => {
        const keepOp = validOps.includes(r.operator) ? r.operator : defaultOp
        const resetVal =
          !operatorRequiresValue(keepOp) || def.type === 'enum' || def.type === 'number'
            ? ''
            : r.value
        return {
          ...r,
          property: nextPropId,
          operator: keepOp,
          value: resetVal
        }
      })
    )
  }

  function handleRuleOperatorChange(ruleId, nextOp) {
    onchange(
      mapTree(filter, ruleId, (r) => ({
        ...r,
        operator: nextOp,
        value: operatorRequiresValue(nextOp) ? r.value : ''
      }))
    )
  }

  function handleRuleValueChange(ruleId, nextValue) {
    onchange(
      mapTree(filter, ruleId, (r) => ({
        ...r,
        value: nextValue
      }))
    )
  }

  function handleResetAll() {
    onchange(createDefaultGraphFilter())
  }
</script>

{#snippet renderFilterGroup(group, depth)}
  <div
    class={depth === 0
      ? 'space-y-2'
      : 'rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/55 p-2.5 space-y-2'}
  >
    <div class="flex items-center justify-between gap-2">
      <select
        aria-label="Mode pencocokan kondisi"
        value={group.match || 'all'}
        onchange={(e) => handleGroupMatchChange(group.id, e.currentTarget.value)}
        class="h-7 rounded-md border border-transparent hover:border-[var(--border-color)] bg-transparent px-1.5 text-xs font-sans font-medium text-[var(--text-primary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] cursor-pointer"
      >
        {#each Object.entries(MATCH_MODE_LABELS) as [modeKey, modeLabel] (modeKey)}
          <option value={modeKey} class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
            {modeLabel}
          </option>
        {/each}
      </select>

      {#if depth > 0}
        <button
          type="button"
          onclick={() => handleRemoveItem(group.id)}
          title="Hapus grup filter"
          aria-label="Hapus grup filter"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      {/if}
    </div>

    {#if Array.isArray(group.items) && group.items.length > 0}
      <div class="space-y-1.5">
        {#each group.items as item (item.id)}
          {#if item.type === 'group'}
            {@render renderFilterGroup(item, depth + 1)}
          {:else}
            {@const propDef = getPropertyDef(item.property)}
            {@const PropIcon = getPropertyIcon(propDef)}
            {@const ops = getOperatorsForPropertyType(propDef.type)}
            {@const needsValue = operatorRequiresValue(item.operator)}
            {@const listId = `flt-sug-${item.id}`}
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-sans text-[var(--text-muted)] w-11 text-right shrink-0 select-none">
                di mana
              </span>
              <div class="flex-1 min-w-0 flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)] transition-colors">
                <div class="flex items-center gap-1 pl-2 pr-1 h-7 shrink-0 max-w-[144px]">
                  <PropIcon class="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                  <select
                    aria-label="Atribut filter"
                    value={item.property}
                    onchange={(e) => handleRulePropertyChange(item.id, e.currentTarget.value)}
                    class="bg-transparent text-[11px] font-sans text-[var(--text-primary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] cursor-pointer truncate max-w-[114px]"
                  >
                    {#each propertyOptions as opt (opt.id)}
                      <option value={opt.id} class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                        {opt.label}
                      </option>
                    {/each}
                  </select>
                </div>

                <div class="w-px h-4 bg-[var(--border-color)] shrink-0"></div>

                <select
                  aria-label="Operator filter"
                  value={item.operator}
                  onchange={(e) => handleRuleOperatorChange(item.id, e.currentTarget.value)}
                  class="h-7 px-1.5 bg-transparent text-[11px] font-sans text-[var(--text-secondary)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] cursor-pointer shrink-0 max-w-[132px]"
                >
                  {#each ops as op (op)}
                    <option value={op} class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      {OPERATOR_LABELS[op] || op}
                    </option>
                  {/each}
                </select>

                {#if needsValue}
                  <div class="w-px h-4 bg-[var(--border-color)] shrink-0"></div>
                  {#if propDef.type === 'enum' && propDef.suggestions?.length}
                    <select
                      aria-label="Nilai filter"
                      value={item.value || ''}
                      onchange={(e) => handleRuleValueChange(item.id, e.currentTarget.value)}
                      class="flex-1 min-w-[80px] h-7 px-2 bg-transparent text-[11px] font-sans text-[var(--text-primary)] focus:outline-none cursor-pointer"
                    >
                      <option value="" class="bg-[var(--bg-surface)] text-[var(--text-muted)]">
                        Pilih...
                      </option>
                      {#each propDef.suggestions as sug (sug)}
                        <option value={sug} class="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                          {sug}
                        </option>
                      {/each}
                    </select>
                  {:else}
                    <input
                      type={propDef.type === 'number' ? 'number' : 'text'}
                      step={propDef.type === 'number' ? 'any' : undefined}
                      min={propDef.type === 'number' ? '0' : undefined}
                      max={propDef.id === 'progress' ? '100' : undefined}
                      value={item.value || ''}
                      list={propDef.suggestions?.length ? listId : undefined}
                      placeholder={propDef.id === 'progress' ? '0–100' : 'Nilai...'}
                      oninput={(e) => handleRuleValueChange(item.id, e.currentTarget.value)}
                      class="flex-1 min-w-[70px] h-7 px-2 bg-transparent text-[11px] font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    />
                    {#if propDef.suggestions?.length}
                      <datalist id={listId}>
                        {#each propDef.suggestions.slice(0, 60) as sug (sug)}
                          <option value={sug}></option>
                        {/each}
                      </datalist>
                    {/if}
                  {/if}
                {:else}
                  <div class="flex-1"></div>
                {/if}

                <button
                  type="button"
                  onclick={() => handleRemoveItem(item.id)}
                  title="Hapus aturan filter"
                  aria-label="Hapus aturan filter"
                  class="px-1.5 h-7 text-[var(--text-muted)] hover:text-[var(--accent-red)] hover:bg-[var(--bg-hover)] transition-colors shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {:else}
      <div class="text-[11px] font-sans text-[var(--text-muted)] px-1 py-0.5">
        Belum ada aturan filter. Menampilkan seluruh topik pada Graf Pemahaman.
      </div>
    {/if}

    <div class="flex items-center gap-2 pt-0.5">
      <button
        type="button"
        onclick={() => handleAddRule(group.id)}
        class="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <Plus class="w-3 h-3" />
        <span>Tambah filter</span>
      </button>
      {#if depth < GRAPH_FILTER_MAX_DEPTH}
        <button
          type="button"
          onclick={() => handleAddSubgroup(group.id)}
          class="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
        >
          <Plus class="w-3 h-3" />
          <span>Tambah grup filter</span>
        </button>
      {/if}
    </div>
  </div>
{/snippet}

<div
  role="dialog"
  aria-label="Filter Graf Pemahaman"
  class="absolute top-full right-0 mt-1.5 w-[min(490px,78vw)] max-h-[min(540px,calc(100vh-11rem))] flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden z-50"
>
  <div class="flex items-center justify-between px-3 py-2 border-b border-[var(--border-color)]/75 bg-[var(--bg-secondary)]/70 shrink-0">
    <div class="flex items-center gap-2">
      <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">Filter</span>
      <span class="px-1.5 py-0.5 rounded text-[10px] font-sans bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-color)]/70">
        {matchedCount}/{totalCount} topik
      </span>
      {#if activeRulesCount > 0}
        <span class="px-1.5 py-0.5 rounded text-[10px] font-sans bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] font-medium">
          {activeRulesCount} aktif
        </span>
      {/if}
    </div>
    <div class="flex items-center gap-1">
      {#if totalRulesCount > 0}
        <button
          type="button"
          onclick={handleResetAll}
          title="Reset semua filter"
          class="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Reset</span>
        </button>
      {/if}
      <button
        type="button"
        onclick={onclose}
        aria-label="Tutup panel filter"
        class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>

  <div class="p-3 overflow-y-auto">
    {@render renderFilterGroup(filter, 0)}
  </div>
</div>

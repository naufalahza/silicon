<script>
  import {
    ChevronRight,
    ChevronDown,
    Folder,
    FolderOpen,
    FileText,
    FileCode,
    File
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'

  let {
    item,
    depth = 0,
    selectedPath = null,
    onSelectFile = () => {}
  } = $props()

  let userToggled = $state(null)
  let isExpanded = $derived(
    userToggled !== null
      ? userToggled
      : depth === 0 && (item?.name === 'notes' || item?.name === 'practice')
  )

  function handleClick() {
    if (item.type === 'directory') {
      userToggled = !isExpanded
    } else {
      onSelectFile(item)
    }
  }

  let isSelected = $derived(selectedPath && item.relativePath === selectedPath)
</script>

<div class="select-none">
  <button
    type="button"
    onclick={handleClick}
    style="padding-left: {depth * 12 + 10}px"
    class="group relative w-full flex items-center gap-1.5 pr-2.5 py-1.5 text-left text-xs font-sans rounded-md transition-colors focus:outline-none {isSelected
      ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] font-medium'
      : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
  >
    {#if isSelected}
      <span
        class="absolute left-0 top-1 bottom-1 w-0.5 rounded-r bg-[var(--accent-blue)]"
        aria-hidden="true"
      ></span>
    {/if}

    {#if item.type === 'directory'}
      <span class="text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] shrink-0">
        {#if isExpanded}
          <ChevronDown class="w-3.5 h-3.5" />
        {:else}
          <ChevronRight class="w-3.5 h-3.5" />
        {/if}
      </span>
      <span class="text-[var(--accent-blue)]/80 shrink-0">
        {#if isExpanded}
          <FolderOpen class="w-3.5 h-3.5" />
        {:else}
          <Folder class="w-3.5 h-3.5" />
        {/if}
      </span>
      <span class="truncate">{item.name}</span>
    {:else}
      <span class="w-3.5 shrink-0"></span>
      <span
        class="shrink-0 {isSelected
          ? 'text-[var(--accent-blue)]'
          : 'text-[var(--text-secondary)]'}"
      >
        {#if item.extension === '.md'}
          <FileText class="w-3.5 h-3.5" />
        {:else if ['.js', '.ts', '.py', '.go', '.cpp', '.c', '.json'].includes(item.extension)}
          <FileCode class="w-3.5 h-3.5" />
        {:else}
          <File class="w-3.5 h-3.5" />
        {/if}
      </span>
      <span class="truncate">{item.name}</span>
    {/if}
  </button>

  {#if item.type === 'directory' && isExpanded && Array.isArray(item.children)}
    {#if item.children.length === 0}
      <div
        style="padding-left: {(depth + 1) * 12 + 28}px"
        class="py-1 text-[11px] font-sans italic text-[var(--text-muted)]"
      >
        Kosong
      </div>
    {:else}
      <div class="flex flex-col">
        {#each item.children as child (child.relativePath)}
          <FileTreeItem
            item={child}
            depth={depth + 1}
            {selectedPath}
            {onSelectFile}
          />
        {/each}
      </div>
    {/if}
  {/if}
</div>

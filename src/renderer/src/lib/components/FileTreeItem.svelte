<script>
  import { tick, onDestroy, untrack } from 'svelte'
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
  import FileTreeNewNoteRow from './FileTreeNewNoteRow.svelte'

  let {
    item,
    depth = 0,
    siblingItems = [],
    expandedFolders = [],
    activeOpenPath = null,
    selectedPath = null,
    renamingPath = null,
    pendingNewNote = null,
    isCreatingNewNote = false,
    draggedItem = null,
    dropTargetDirPath = null,
    onToggleFolder = () => {},
    onSelectItem = () => {},
    onOpenFile = () => {},
    onContextMenu = () => {},
    onStartRename = () => {},
    onCommitRename = () => {},
    onCancelRename = () => {},
    onConfirmNewNote = async () => false,
    onCancelNewNote = () => {},
    onDragStartItem = () => {},
    onDragEndItem = () => {},
    onDragOverTarget = () => {},
    onDragLeaveTarget = () => {},
    onDropOnTarget = () => {}
  } = $props()

  const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
  const INVALID_NAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/

  function normalizeFolderKey(rawPath = '') {
    return String(rawPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
  }

  let folderKey = $derived(normalizeFolderKey(item?.relativePath || ''))
  let isExpanded = $derived(
    Boolean(
      item?.type === 'directory' &&
        folderKey &&
        Array.isArray(expandedFolders) &&
        expandedFolders.includes(folderKey)
    )
  )

  let renameValue = $state('')
  let renameInputEl = $state(null)
  let renameHandled = false
  let autoExpandTimer = null

  let isOpenInEditor = $derived(Boolean(activeOpenPath && item.relativePath === activeOpenPath))
  let isSelected = $derived(Boolean(selectedPath && item.relativePath === selectedPath))
  let isRenaming = $derived(Boolean(renamingPath && item.relativePath === renamingPath))
  let isCreatingNoteHere = $derived(
    Boolean(
      item.type === 'directory' &&
        pendingNewNote &&
        pendingNewNote.targetDirRelativePath === item.relativePath
    )
  )
  let isDraggingSelf = $derived(Boolean(draggedItem && draggedItem.path === item.path))
  let isDropTarget = $derived(
    Boolean(item.type === 'directory' && dropTargetDirPath && dropTargetDirPath === item.path)
  )
  let isMarkdownFile = $derived(
    Boolean(
      item?.type === 'file' &&
        (item.extension === '.md' || item.name?.toLowerCase().endsWith('.md'))
    )
  )

  let renameWarning = $derived.by(() => {
    if (!isRenaming) return ''
    const trimmed = renameValue.trim()
    if (!trimmed || trimmed === item.name) return ''

    if (trimmed === '.' || trimmed === '..' || INVALID_NAME_CHARS_RE.test(trimmed)) {
      return 'Nama tidak boleh mengandung karakter khusus atau pemisah folder'
    }
    if (/[. ]$/.test(trimmed)) {
      return 'Nama tidak boleh diakhiri dengan titik atau spasi'
    }
    if (WINDOWS_RESERVED_NAME_RE.test(trimmed)) {
      return 'Nama tersebut dicadangkan oleh sistem'
    }
    if (trimmed.replace(/[. ]+$/, '').toLowerCase() === '.silicon') {
      return 'Nama tersebut tidak dapat digunakan'
    }

    const targetLower = trimmed.toLowerCase()
    const conflict = (Array.isArray(siblingItems) ? siblingItems : []).find((sib) => {
      if (!sib) return false
      if (sib.relativePath === item.relativePath || sib.path === item.path) return false
      return String(sib.name || '').toLowerCase() === targetLower
    })

    if (conflict) {
      if (conflict.type === 'directory' && item.type === 'directory') {
        return 'Sudah ada folder dengan nama yang sama'
      }
      if (conflict.type === 'file' && item.type === 'file') {
        return 'Sudah ada file dengan nama yang sama'
      }
      return 'Sudah ada file atau folder dengan nama yang sama'
    }

    return ''
  })

  $effect(() => {
    const targetDir = normalizeFolderKey(pendingNewNote?.targetDirRelativePath || '')
    if (
      item.type === 'directory' &&
      folderKey &&
      targetDir &&
      (targetDir === folderKey || targetDir.startsWith(`${folderKey}/`))
    ) {
      untrack(() => {
        if (!isExpanded) {
          onToggleFolder(item.relativePath, true)
        }
      })
    }
  })

  $effect(() => {
    if (isRenaming) {
      renameValue = item.name
      renameHandled = false
      tick().then(() => {
        if (!renameInputEl) return
        renameInputEl.focus()
        if (item.type === 'file') {
          const dotIdx = item.name.lastIndexOf('.')
          if (dotIdx > 0) {
            renameInputEl.setSelectionRange(0, dotIdx)
            return
          }
        }
        renameInputEl.select()
      })
    }
  })

  onDestroy(() => {
    clearTimeout(autoExpandTimer)
  })

  function submitRename() {
    if (renameHandled) return
    if (renameWarning) {
      renameInputEl?.focus()
      return
    }
    renameHandled = true
    const trimmed = renameValue.trim()
    if (!trimmed || trimmed === item.name) {
      onCancelRename()
      return
    }
    onCommitRename(item, trimmed)
  }

  function handleRenameBlur() {
    if (renameHandled) return
    if (renameWarning) {
      abortRename()
      return
    }
    submitRename()
  }

  function abortRename() {
    if (renameHandled) return
    renameHandled = true
    onCancelRename()
  }

  function handleRenameKeydown(e) {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      submitRename()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      abortRename()
    }
  }

  function handleRowClick(e) {
    if (isRenaming) return
    e.stopPropagation()
    onSelectItem(item)
    if (item.type === 'directory') {
      onToggleFolder(item.relativePath, !isExpanded)
    } else if (item.type === 'file') {
      onOpenFile(item, { preview: true })
    }
  }

  function handleRowDoubleClick(e) {
    if (isRenaming) return
    e.stopPropagation()
    if (item.type === 'file') {
      onOpenFile(item, { preview: false })
    }
  }

  function handleRowContextMenu(e) {
    e.preventDefault()
    e.stopPropagation()
    onSelectItem(item)
    onContextMenu(e, item)
  }

  function handleRowKeydown(e) {
    if (isRenaming) return
    if (e.key === 'F2') {
      e.preventDefault()
      e.stopPropagation()
      onStartRename(item)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      if (item.type === 'directory') {
        onToggleFolder(item.relativePath, !isExpanded)
      } else {
        onOpenFile(item, { preview: false })
      }
    } else if (e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      onSelectItem(item)
      if (item.type === 'directory') {
        onToggleFolder(item.relativePath, !isExpanded)
      }
    }
  }

  function handleDragStart(e) {
    if (item.type !== 'file' || isRenaming) {
      e.preventDefault()
      return
    }
    e.stopPropagation()
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', item.path)
    }
    onDragStartItem(e, item)
  }

  function handleDragEnd(e) {
    e.stopPropagation()
    clearTimeout(autoExpandTimer)
    autoExpandTimer = null
    onDragEndItem()
  }

  function handleDragOver(e) {
    if (!draggedItem) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move'
    }
    onDragOverTarget(e, item)

    if (item.type === 'directory' && !isExpanded && !autoExpandTimer) {
      autoExpandTimer = setTimeout(() => {
        onToggleFolder(item.relativePath, true)
        autoExpandTimer = null
      }, 550)
    }
  }

  function handleDragLeave(e) {
    e.stopPropagation()
    clearTimeout(autoExpandTimer)
    autoExpandTimer = null
    onDragLeaveTarget(e, item)
  }

  function handleDrop(e) {
    if (!draggedItem) return
    e.preventDefault()
    e.stopPropagation()
    clearTimeout(autoExpandTimer)
    autoExpandTimer = null
    onDropOnTarget(e, item)
  }
</script>

{#snippet renameInputField()}
  <div class="relative flex-1 min-w-0">
    <input
      bind:this={renameInputEl}
      bind:value={renameValue}
      type="text"
      aria-invalid={Boolean(renameWarning)}
      onclick={(e) => e.stopPropagation()}
      ondblclick={(e) => e.stopPropagation()}
      onkeydown={handleRenameKeydown}
      onblur={handleRenameBlur}
      class="w-full px-1.5 py-0.5 text-xs font-sans rounded border {renameWarning
        ? 'border-[var(--accent-red)] ring-1 ring-[var(--accent-red)]'
        : 'border-[var(--accent-blue)]'} bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none select-text"
    />
    {#if renameWarning}
      <div
        role="alert"
        class="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 w-max max-w-[172px] rounded-md bg-[var(--accent-red)] px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-white shadow-lg"
      >
        <span
          aria-hidden="true"
          class="absolute -top-1 left-1/2 -translate-x-1/2 h-2 w-2 rotate-45 bg-[var(--accent-red)]"
        ></span>
        <span class="relative block whitespace-normal">{renameWarning}</span>
      </div>
    {/if}
  </div>
{/snippet}

<div class="select-none">
  <div
    role="treeitem"
    tabindex="0"
    aria-selected={isSelected || isOpenInEditor}
    aria-expanded={item.type === 'directory' ? isExpanded : undefined}
    draggable={item.type === 'file' && !isRenaming}
    onclick={handleRowClick}
    ondblclick={handleRowDoubleClick}
    oncontextmenu={handleRowContextMenu}
    onkeydown={handleRowKeydown}
    ondragstart={handleDragStart}
    ondragend={handleDragEnd}
    ondragover={handleDragOver}
    ondragleave={handleDragLeave}
    ondrop={handleDrop}
    style="padding-left: {depth * 12 + 10}px"
    title={item.type === 'file'
      ? isMarkdownFile
        ? `${item.relativePath} (Klik 1x pratinjau, 2x tab permanen)`
        : `${item.relativePath} (Klik 2x untuk membuka)`
      : item.relativePath}
    class="group relative w-full flex items-center gap-1.5 pr-2.5 py-1.5 text-left text-xs font-sans rounded-md transition-colors cursor-pointer focus:outline-none {isDraggingSelf
      ? 'opacity-45'
      : ''} {isDropTarget
      ? 'bg-[var(--accent-blue)]/18 text-[var(--accent-blue)] ring-1 ring-inset ring-[var(--accent-blue)]/70'
      : isOpenInEditor
        ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] font-medium'
        : isSelected
          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--border-color)]'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
  >
    {#if isOpenInEditor && !isDropTarget}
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
      {#if isRenaming}
        {@render renameInputField()}
      {:else}
        <span class="truncate">{item.name}</span>
      {/if}
    {:else}
      <span class="w-3.5 shrink-0"></span>
      <span
        class="shrink-0 {isOpenInEditor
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
      {#if isRenaming}
        {@render renameInputField()}
      {:else}
        <span class="truncate">{item.name}</span>
      {/if}
    {/if}
  </div>

  {#if item.type === 'directory' && isExpanded}
    {@const childList = Array.isArray(item.children) ? item.children : []}
    {@const firstFileIdx = childList.findIndex((c) => c.type !== 'directory')}
    {#if childList.length > 0 || isCreatingNoteHere}
      <div class="flex flex-col">
        {#each childList as child, idx (child.relativePath)}
          {#if isCreatingNoteHere && idx === firstFileIdx}
            <FileTreeNewNoteRow
              depth={depth + 1}
              siblingItems={childList}
              isSubmitting={isCreatingNewNote}
              onConfirm={onConfirmNewNote}
              onCancel={onCancelNewNote}
            />
          {/if}
          <FileTreeItem
            item={child}
            depth={depth + 1}
            siblingItems={childList}
            {expandedFolders}
            {activeOpenPath}
            {selectedPath}
            {renamingPath}
            {pendingNewNote}
            {isCreatingNewNote}
            {draggedItem}
            {dropTargetDirPath}
            {onToggleFolder}
            {onSelectItem}
            {onOpenFile}
            {onContextMenu}
            {onStartRename}
            {onCommitRename}
            {onCancelRename}
            {onConfirmNewNote}
            {onCancelNewNote}
            {onDragStartItem}
            {onDragEndItem}
            {onDragOverTarget}
            {onDragLeaveTarget}
            {onDropOnTarget}
          />
        {/each}
        {#if isCreatingNoteHere && firstFileIdx === -1}
          <FileTreeNewNoteRow
            depth={depth + 1}
            siblingItems={childList}
            isSubmitting={isCreatingNewNote}
            onConfirm={onConfirmNewNote}
            onCancel={onCancelNewNote}
          />
        {/if}
      </div>
    {/if}
  {/if}
</div>

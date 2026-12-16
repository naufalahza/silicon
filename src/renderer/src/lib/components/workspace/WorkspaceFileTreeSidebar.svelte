<script>
  import { Plus, FolderPlus, RefreshCw, X } from 'lucide-svelte'
  import FileTreeItem from '../FileTreeItem.svelte'
  import FileTreeNewNoteRow from '../FileTreeNewNoteRow.svelte'
  import { formatHotkeyCompact } from '../../hotkeys.js'

  let {
    workspacePath = '',
    isLoading = false,
    fileTree = [],
    expandedTreeFolders = [],
    activeOpenPath = null,
    selectedTreePath = null,
    renamingTreePath = null,
    pendingNewNote = null,
    isCreatingNote = false,
    isCreatingNoteAtRoot = false,
    rootFirstFileIdx = -1,
    draggedTreeItem = null,
    dropTargetDirPath = null,
    resolvedHotkeys = {},
    onStartCreateNote = () => {},
    onOpenNewFolderModal = () => {},
    onRefresh = () => {},
    onClose = () => {},
    onCloseContextMenu = () => {},
    onOpenContextMenu = () => {},
    onRootDragOver = () => {},
    onRootDragLeave = () => {},
    onRootDrop = () => {},
    onToggleFolder = () => {},
    onSelectItem = () => {},
    onOpenFile = () => {},
    onStartRename = () => {},
    onCommitRename = () => {},
    onCancelRename = () => {},
    onConfirmNewNote = () => {},
    onCancelNewNote = () => {},
    onDragStartItem = () => {},
    onDragEndItem = () => {},
    onDragOverTarget = () => {},
    onDragLeaveTarget = () => {},
    onDropOnTarget = () => {}
  } = $props()
</script>

<div class="h-9 px-3 border-b border-[var(--border-color)] flex items-center justify-between shrink-0">
  <span class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
    Pohon Folder
  </span>
  <div class="flex items-center gap-1">
    <button
      type="button"
      onclick={() => onStartCreateNote()}
      title={resolvedHotkeys['new-note']
        ? `Tambah Catatan Baru (${formatHotkeyCompact(resolvedHotkeys['new-note'])})`
        : 'Tambah Catatan Baru'}
      class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <Plus class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onclick={() => onOpenNewFolderModal(null)}
      title="Folder Baru"
      class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <FolderPlus class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onclick={onRefresh}
      title="Muat ulang pohon folder"
      class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <RefreshCw class="w-3 h-3" />
    </button>
    <button
      type="button"
      onclick={onClose}
      title="Tutup Pohon Folder"
      class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      <X class="w-3 h-3" />
    </button>
  </div>
</div>

<div
  role="tree"
  tabindex="-1"
  aria-label="Daftar File Workspace"
  onscroll={onCloseContextMenu}
  oncontextmenu={(e) => onOpenContextMenu(e, null)}
  ondragover={onRootDragOver}
  ondragleave={onRootDragLeave}
  ondrop={onRootDrop}
  class="flex-1 overflow-y-auto py-2 px-1.5 space-y-0.5 transition-colors {dropTargetDirPath &&
  dropTargetDirPath === workspacePath
    ? 'bg-[var(--accent-blue)]/8 ring-1 ring-inset ring-[var(--accent-blue)]/50'
    : ''}"
>
  {#if isLoading}
    <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
      Memuat struktur folder...
    </div>
  {:else if fileTree.length === 0 && !isCreatingNoteAtRoot}
    <div class="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
      Workspace masih kosong.
    </div>
  {:else}
    {#each fileTree as item, idx (item.relativePath)}
      {#if isCreatingNoteAtRoot && idx === rootFirstFileIdx}
        <FileTreeNewNoteRow
          depth={0}
          siblingItems={fileTree}
          isSubmitting={isCreatingNote}
          onConfirm={onConfirmNewNote}
          onCancel={onCancelNewNote}
        />
      {/if}
      <FileTreeItem
        {item}
        siblingItems={fileTree}
        expandedFolders={expandedTreeFolders}
        {activeOpenPath}
        selectedPath={selectedTreePath}
        renamingPath={renamingTreePath}
        {pendingNewNote}
        isCreatingNewNote={isCreatingNote}
        draggedItem={draggedTreeItem}
        {dropTargetDirPath}
        onToggleFolder={onToggleFolder}
        onSelectItem={onSelectItem}
        onOpenFile={onOpenFile}
        onContextMenu={onOpenContextMenu}
        onStartRename={onStartRename}
        onCommitRename={onCommitRename}
        onCancelRename={onCancelRename}
        onConfirmNewNote={onConfirmNewNote}
        onCancelNewNote={onCancelNewNote}
        onDragStartItem={onDragStartItem}
        onDragEndItem={onDragEndItem}
        onDragOverTarget={onDragOverTarget}
        onDragLeaveTarget={onDragLeaveTarget}
        onDropOnTarget={onDropOnTarget}
      />
    {/each}
    {#if isCreatingNoteAtRoot && rootFirstFileIdx === -1}
      <FileTreeNewNoteRow
        depth={0}
        siblingItems={fileTree}
        isSubmitting={isCreatingNote}
        onConfirm={onConfirmNewNote}
        onCancel={onCancelNewNote}
      />
    {/if}
  {/if}
</div>

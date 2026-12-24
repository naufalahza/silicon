<script>
  import {
    FileText,
    ExternalLink,
    Pencil,
    Copy,
    ClipboardCopy,
    FolderOpen,
    Trash2,
    FilePlus2,
    FolderPlus,
    RefreshCw
  } from 'lucide-svelte'
  import { extractFieldFromFolderItem } from '../../graph/workspaceLayoutHelpers.js'

  let {
    treeContextMenu,
    fields = [],
    onClose = () => {},
    onOpenFile = () => {},
    onStartRename = () => {},
    onDuplicateFile = () => {},
    onCopyRelativePath = () => {},
    onRevealInExplorer = () => {},
    onRequestDelete = () => {},
    onStartCreateNote = () => {},
    onOpenNewFolderModal = () => {},
    onReloadWorkspace = () => {}
  } = $props()
</script>

{#if treeContextMenu.visible}
  <div
    role="presentation"
    onclick={onClose}
    oncontextmenu={(e) => {
      e.preventDefault()
      onClose()
    }}
    class="fixed inset-0 z-50"
  >
    <div
      role="menu"
      tabindex="-1"
      aria-label="Menu Aksi File"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
      style="left: {treeContextMenu.x}px; top: {treeContextMenu.y}px"
      class="fixed w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50 select-none"
    >
      {#if treeContextMenu.item?.type === 'file'}
        {@const ctxItem = treeContextMenu.item}
        {@const isMd = ctxItem.extension === '.md' || ctxItem.name?.toLowerCase().endsWith('.md')}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            const target = ctxItem
            onClose()
            onOpenFile(target)
          }}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          {#if isMd}
            <FileText class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
            <span>Buka File</span>
          {:else}
            <ExternalLink class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
            <span>Buka dengan Aplikasi Default</span>
          {/if}
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onStartRename(ctxItem)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <span class="flex items-center gap-2">
            <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Ubah Nama</span>
          </span>
          <span class="text-[10px] font-sans text-[var(--text-muted)]">F2</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onDuplicateFile(ctxItem)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Duplikat</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onCopyRelativePath(ctxItem)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ClipboardCopy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Salin Path Relatif</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onRevealInExplorer(ctxItem)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FolderOpen class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Tampilkan di Explorer</span>
        </button>

        <div class="my-1 border-t border-[var(--border-color)]/70"></div>

        <button
          type="button"
          role="menuitem"
          onclick={() => onRequestDelete(ctxItem)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-colors"
        >
          <Trash2 class="w-3.5 h-3.5 shrink-0" />
          <span>Hapus File</span>
        </button>
      {:else if treeContextMenu.item?.type === 'directory'}
        {@const ctxDir = treeContextMenu.item}
        {@const ctxField = extractFieldFromFolderItem(ctxDir, fields)}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            const targetField = ctxField
            const targetDir = ctxDir
            onClose()
            onStartCreateNote(targetField, targetDir)
          }}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FilePlus2 class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
          <span>Catatan Baru</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onOpenNewFolderModal(ctxDir)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FolderPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Folder Baru di Sini</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onStartRename(ctxDir)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <span class="flex items-center gap-2">
            <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span>Ubah Nama</span>
          </span>
          <span class="text-[10px] font-sans text-[var(--text-muted)]">F2</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onCopyRelativePath(ctxDir)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ClipboardCopy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Salin Path Relatif</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onRevealInExplorer(ctxDir)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FolderOpen class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Tampilkan di Explorer</span>
        </button>

        <div class="my-1 border-t border-[var(--border-color)]/70"></div>

        <button
          type="button"
          role="menuitem"
          onclick={() => onRequestDelete(ctxDir)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-colors"
        >
          <Trash2 class="w-3.5 h-3.5 shrink-0" />
          <span>Hapus Folder</span>
        </button>
      {:else}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            onClose()
            onStartCreateNote()
          }}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FilePlus2 class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
          <span>Catatan Baru</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => onOpenNewFolderModal(null)}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <FolderPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Folder Baru</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onclick={() => {
            onClose()
            onReloadWorkspace()
          }}
          class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <RefreshCw class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Muat Ulang Pohon Folder</span>
        </button>
      {/if}
    </div>
  </div>
{/if}

<script>
  import { Trash2, FolderPlus, X } from 'lucide-svelte'
  import { backdropDismiss } from '../../actions/backdropDismiss.js'

  let {
    pendingDeleteTreeItem = $bindable(null),
    isDeletingTreeItem = false,
    newFolderModal = $bindable(),
    newFolderInputEl = $bindable(null),
    onConfirmDelete = () => {},
    onSubmitNewFolder = () => {}
  } = $props()
</script>

{#if pendingDeleteTreeItem}
  <div
    use:backdropDismiss={() => {
      if (!isDeletingTreeItem) pendingDeleteTreeItem = null
    }}
    class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
  >
    <div
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      class="w-full max-w-[400px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
    >
      <div class="p-5 flex items-start gap-3">
        <div class="w-9 h-9 rounded-lg bg-[var(--accent-red)]/15 border border-[var(--accent-red)]/30 flex items-center justify-center text-[var(--accent-red)] shrink-0">
          <Trash2 class="w-4 h-4" />
        </div>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
            Hapus {pendingDeleteTreeItem.type === 'directory' ? 'Folder' : 'File'}?
          </h3>
          <p class="mt-1 text-xs font-sans text-[var(--text-secondary)] leading-relaxed break-words">
            {pendingDeleteTreeItem.type === 'directory'
              ? `Folder "${pendingDeleteTreeItem.name}" beserta seluruh isinya akan dihapus secara permanen dari workspace.`
              : `File "${pendingDeleteTreeItem.name}" akan dihapus secara permanen dari workspace.`}
          </p>
          <p class="mt-2 px-2.5 py-1.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)]/70 text-[11px] font-sans text-[var(--text-muted)] truncate">
            {pendingDeleteTreeItem.relativePath}
          </p>
        </div>
      </div>
      <div class="px-5 py-3 bg-[var(--bg-secondary)]/70 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={isDeletingTreeItem}
          onclick={() => (pendingDeleteTreeItem = null)}
          class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={isDeletingTreeItem}
          onclick={onConfirmDelete}
          class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-red)] text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {isDeletingTreeItem ? 'Menghapus...' : 'Hapus'}
        </button>
      </div>
    </div>
  </div>
{/if}

{#if newFolderModal.open}
  <div
    use:backdropDismiss={() => {
      if (!newFolderModal.isSubmitting) newFolderModal = { ...newFolderModal, open: false }
    }}
    class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
  >
    <div
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      class="w-full max-w-[400px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
    >
      <div class="px-5 py-3.5 border-b border-[var(--border-color)]/80 bg-[var(--bg-secondary)]/70 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <FolderPlus class="w-4 h-4 text-[var(--accent-blue)]" />
          <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">Folder Baru</h3>
        </div>
        <button
          type="button"
          disabled={newFolderModal.isSubmitting}
          onclick={() => (newFolderModal = { ...newFolderModal, open: false })}
          class="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          aria-label="Tutup dialog"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <form onsubmit={onSubmitNewFolder} class="p-5 space-y-3">
        <div>
          <label for="new-folder-name-input" class="block text-xs font-sans font-medium text-[var(--text-primary)] mb-1.5">
            Nama Folder
          </label>
          <input
            id="new-folder-name-input"
            bind:this={newFolderInputEl}
            bind:value={newFolderModal.name}
            type="text"
            disabled={newFolderModal.isSubmitting}
            placeholder="Contoh: Referensi, Ringkasan, Modul 1..."
            class="w-full h-9 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
          />
          {#if newFolderModal.error}
            <p class="mt-1.5 text-xs font-sans text-[var(--accent-red)]">{newFolderModal.error}</p>
          {/if}
        </div>
        <div class="px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)]/70 border border-[var(--border-color)]/60 flex items-center justify-between gap-2 text-[11px]">
          <span class="font-sans text-[var(--text-muted)] shrink-0">Lokasi induk</span>
          <span class="font-sans text-[var(--text-secondary)] truncate">{newFolderModal.parentLabel}</span>
        </div>
        <div class="pt-1 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={newFolderModal.isSubmitting}
            onclick={() => (newFolderModal = { ...newFolderModal, open: false })}
            class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!newFolderModal.name.trim() || newFolderModal.isSubmitting}
            class="px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-45 transition-opacity"
          >
            {newFolderModal.isSubmitting ? 'Membuat...' : 'Buat Folder'}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<script>
  import {
    MessagesSquare,
    Plus,
    RefreshCw,
    X,
    Search,
    Loader2,
    Check,
    Sparkles,
    MoreHorizontal,
    Pencil,
    Trash2
  } from 'lucide-svelte'
  import AcpAgentIcon from '../AcpAgentIcon.svelte'
  import { formatThreadRelativeTime } from '../../graph/workspaceLayoutHelpers.js'

  let {
    workspaceThreads = [],
    filteredThreads = [],
    acpAgents = [],
    isLoadingThreads = false,
    threadSearchQuery = $bindable(''),
    activeAiThreadId = null,
    isDraftingNewThread = false,
    renamingThreadId = null,
    renamingThreadTitle = $bindable(''),
    threadRenameInputEl = $bindable(null),
    threadMenuOpenId = $bindable(null),
    confirmDeleteThreadId = $bindable(null),
    onStartFreshThread = () => {},
    onReloadThreads = () => {},
    onClosePanel = () => {},
    onOpenThread = () => {},
    onStartRename = () => {},
    onCommitRename = () => {},
    onCancelRename = () => {},
    onDeleteThread = () => {}
  } = $props()
</script>

<div class="flex-1 min-h-0 flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] select-none">
  <div class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0">
    <div class="flex items-center gap-2 min-w-0">
      <MessagesSquare class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
      <span class="text-[11px] font-sans font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate">
        Semua Thread
      </span>
      {#if workspaceThreads.length > 0}
        <span class="text-[10px] font-sans px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]/70">
          {workspaceThreads.length}
        </span>
      {/if}
    </div>
    <div class="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onclick={onStartFreshThread}
        title="Thread Baru"
        aria-label="Thread Baru"
        class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Plus class="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onclick={onReloadThreads}
        title="Muat ulang daftar thread"
        aria-label="Muat ulang daftar thread"
        class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <RefreshCw class="w-3 h-3 {isLoadingThreads ? 'animate-spin' : ''}" />
      </button>
      <button
        type="button"
        onclick={onClosePanel}
        title="Tutup Daftar Thread"
        aria-label="Tutup Daftar Thread"
        class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <X class="w-3 h-3" />
      </button>
    </div>
  </div>

  <div class="p-2.5 border-b border-[var(--border-color)]/70 bg-[var(--bg-secondary)]/40 shrink-0">
    <div class="h-8 flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] focus-within:border-[var(--accent-blue)] transition-colors">
      <Search class="w-3.5 h-3.5 text-[var(--text-muted)] ml-2.5 shrink-0 pointer-events-none" />
      <input
        type="text"
        bind:value={threadSearchQuery}
        placeholder="Cari thread atau topik..."
        class="flex-1 min-w-0 h-full bg-transparent px-2 text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />
      {#if threadSearchQuery}
        <button
          type="button"
          onclick={() => (threadSearchQuery = '')}
          aria-label="Bersihkan pencarian"
          class="p-1 mr-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        >
          <X class="w-3 h-3" />
        </button>
      {/if}
    </div>
  </div>

  <div class="flex-1 overflow-y-auto p-2.5 space-y-2">
    {#if isLoadingThreads && workspaceThreads.length === 0}
      <div class="py-12 flex flex-col items-center justify-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
        <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
        <span>Memuat daftar thread...</span>
      </div>
    {:else if filteredThreads.length === 0}
      <div class="py-12 px-4 flex flex-col items-center justify-center text-center gap-2.5">
        <div class="text-xs font-sans font-medium text-[var(--text-primary)]">
          {threadSearchQuery ? 'Thread tidak ditemukan' : 'Belum ada thread percakapan'}
        </div>
        <p class="text-[11px] font-sans text-[var(--text-secondary)] leading-relaxed max-w-[230px]">
          {threadSearchQuery
            ? 'Coba kata kunci lain atau bersihkan kolom pencarian.'
            : 'Mulai percakapan baru untuk berdiskusi materi dengan AI atau membuat bidang belajar.'}
        </p>
        {#if !threadSearchQuery}
          <button
            type="button"
            onclick={onStartFreshThread}
            class="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Buat Thread Baru</span>
          </button>
        {/if}
      </div>
    {:else}
      {#each filteredThreads as thread (thread.id)}
        {@const isCurrent = !isDraftingNewThread && thread.id === activeAiThreadId}
        <div
          class="group relative rounded-xl transition-colors {isCurrent
            ? 'bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent-blue)_22%,transparent)]'
            : 'bg-transparent hover:bg-[var(--bg-hover)]'}"
        >
          {#if renamingThreadId === thread.id}
            <div class="px-3 py-2.5 flex items-center gap-1.5" data-thread-action-menu>
              <input
                bind:this={threadRenameInputEl}
                type="text"
                bind:value={renamingThreadTitle}
                placeholder="Nama thread..."
                aria-label="Ganti nama thread"
                onkeydown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    onCommitRename(thread.id)
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    onCancelRename()
                  }
                }}
                class="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--accent-blue)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] focus:outline-none"
              />
              <button
                type="button"
                onclick={() => onCommitRename(thread.id)}
                title="Simpan nama"
                aria-label="Simpan nama thread"
                class="p-1 rounded text-[var(--accent-green)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
              >
                <Check class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onclick={onCancelRename}
                title="Batal"
                aria-label="Batal ganti nama"
                class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors shrink-0"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </div>
          {:else}
            <div class="relative flex items-start">
              <button
                type="button"
                onclick={() => onOpenThread(thread.id)}
                class="flex-1 min-w-0 h-[72px] text-left px-3 py-2.5 pr-8 flex flex-col justify-start gap-1.5 focus:outline-none rounded-xl"
              >
                <div class="flex items-center justify-between gap-2 min-w-0 w-full h-4 shrink-0">
                  <div class="flex items-center gap-1.5 flex-1 min-w-0">
                    {#if thread.acpAgentId}
                      <AcpAgentIcon
                        agent={acpAgents.find((a) => a.id === thread.acpAgentId) || null}
                        agentId={thread.acpAgentId}
                        sizeClass="w-3.5 h-3.5"
                        fallbackClass="text-[var(--text-primary)]"
                      />
                    {:else}
                      <Sparkles class="w-3.5 h-3.5 shrink-0 {isCurrent ? 'text-[var(--accent-blue)]' : 'text-[var(--text-secondary)]'}" />
                    {/if}
                    <span
                      class="flex-1 min-w-0 text-xs font-sans font-medium overflow-hidden whitespace-nowrap thread-title-fade {isCurrent
                        ? 'text-[var(--accent-blue)]'
                        : 'text-[var(--text-primary)]'}"
                      title={thread.title}
                    >
                      {thread.title}
                    </span>
                  </div>
                  <span class="text-[10px] font-sans text-[var(--text-muted)] shrink-0">
                    {formatThreadRelativeTime(thread.updatedAt)}
                  </span>
                </div>

                <p class="w-full h-[30px] text-[11px] font-sans text-[var(--text-secondary)] line-clamp-2 leading-[15px] break-words">
                  {thread.lastMessagePreview || ''}
                </p>
              </button>

              <div class="absolute top-2 right-2" data-thread-action-menu>
                <button
                  type="button"
                  onclick={(e) => {
                    e.stopPropagation()
                    confirmDeleteThreadId = null
                    threadMenuOpenId = threadMenuOpenId === thread.id ? null : thread.id
                  }}
                  title="Opsi thread"
                  aria-label="Opsi thread {thread.title}"
                  aria-expanded={threadMenuOpenId === thread.id}
                  aria-haspopup="menu"
                  class="p-1 rounded transition-colors {threadMenuOpenId === thread.id
                    ? 'opacity-100 text-[var(--text-primary)] bg-[var(--bg-surface)]'
                    : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'}"
                >
                  <MoreHorizontal class="w-3.5 h-3.5" />
                </button>

                {#if threadMenuOpenId === thread.id}
                  <div
                    role="menu"
                    class="absolute right-0 top-full mt-1 w-36 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl py-1 z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onclick={(e) => {
                        e.stopPropagation()
                        onStartRename(thread)
                      }}
                      class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2 transition-colors"
                    >
                      <Pencil class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                      <span>Ganti Nama</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onclick={(e) => {
                        e.stopPropagation()
                        threadMenuOpenId = null
                        confirmDeleteThreadId = thread.id
                      }}
                      class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--accent-red)] hover:bg-[var(--bg-hover)] flex items-center gap-2 transition-colors"
                    >
                      <Trash2 class="w-3.5 h-3.5 shrink-0" />
                      <span>Hapus</span>
                    </button>
                  </div>
                {/if}
              </div>
            </div>
          {/if}

          {#if confirmDeleteThreadId === thread.id}
            <div class="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
              <span class="text-[10px] font-sans text-[var(--accent-red)]">Hapus thread ini?</span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  onclick={() => (confirmDeleteThreadId = null)}
                  class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onclick={() => onDeleteThread(thread.id)}
                  class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-red)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
                >
                  Hapus
                </button>
              </div>
            </div>
          {/if}
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .thread-title-fade {
    mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
    -webkit-mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
  }
</style>

<script>
  import { ChevronDown, Check, MoreHorizontal, FolderSync, Copy, Trash2 } from 'lucide-svelte'
  import { VIEW_MODE_OPTIONS } from '$lib/editor/editorCommands.js'

  let {
    mainMode = 'editor',
    viewMode = 'visual',
    isSkillDoc = false,
    isBuiltInSkill = false,
    isViewMenuOpen = $bindable(false),
    isMoreMenuOpen = $bindable(false),
    isConfirmingDelete = $bindable(false),
    viewMenuEl = $bindable(null),
    onSwitchViewMode = () => {},
    onSwitchMainMode = () => {},
    onSyncFileName = () => {},
    onCopyFullMarkdown = () => {},
    onDeleteNote = () => {}
  } = $props()

  let activeViewOption = $derived(
    VIEW_MODE_OPTIONS.find((opt) => opt.id === viewMode) || VIEW_MODE_OPTIONS[0]
  )
</script>

<div class="h-10 px-3 border-b border-[var(--border-color)]/80 bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0 select-none">
  <div bind:this={viewMenuEl} class="relative flex items-center min-w-0">
    <button
      type="button"
      onclick={() => (isViewMenuOpen = !isViewMenuOpen)}
      aria-haspopup="listbox"
      aria-expanded={isViewMenuOpen}
      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-colors {isViewMenuOpen
        ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
        : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
    >
      <span>{activeViewOption.label}</span>
      <ChevronDown class="w-3.5 h-3.5 opacity-70 transition-transform {isViewMenuOpen ? 'rotate-180' : ''}" />
    </button>

    {#if isViewMenuOpen}
      <div
        role="listbox"
        aria-label="Mode Tampilan Editor"
        class="absolute left-0 top-full mt-1 w-44 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-40"
      >
        {#each VIEW_MODE_OPTIONS as opt (opt.id)}
          {@const OptionIcon = opt.icon}
          <button
            type="button"
            role="option"
            aria-selected={viewMode === opt.id}
            onclick={() => onSwitchViewMode(opt.id)}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 transition-colors {viewMode === opt.id
              ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <span class="inline-flex items-center gap-2">
              <OptionIcon class="w-3.5 h-3.5 opacity-80" />
              <span>{opt.label}</span>
            </span>
            {#if viewMode === opt.id}
              <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="flex items-center gap-2 shrink-0">
    <div role="menubar" aria-label="Mode Utama" class="inline-flex items-center gap-1 text-xs font-sans">
      <button
        type="button"
        role="menuitemradio"
        aria-checked={mainMode === 'editor'}
        onclick={() => onSwitchMainMode('editor')}
        class="px-2.5 py-1 rounded-md transition-colors {mainMode === 'editor'
          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        Editor
      </button>
      <button
        type="button"
        role="menuitemradio"
        aria-checked={mainMode === 'read'}
        onclick={() => onSwitchMainMode('read')}
        class="px-2.5 py-1 rounded-md transition-colors {mainMode === 'read'
          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        Baca
      </button>
    </div>

    <div class="relative">
      <button
        type="button"
        onclick={() => {
          isMoreMenuOpen = !isMoreMenuOpen
          isConfirmingDelete = false
        }}
        aria-label={isSkillDoc ? 'Opsi Skill' : 'Opsi Catatan'}
        title={isSkillDoc ? 'Opsi Skill' : 'Opsi Catatan'}
        class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <MoreHorizontal class="w-4 h-4" />
      </button>

      {#if isMoreMenuOpen}
        <button
          type="button"
          aria-label="Tutup menu opsi"
          onclick={() => (isMoreMenuOpen = false)}
          class="fixed inset-0 z-30 cursor-default bg-transparent"
        ></button>
        <div class="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40">
          {#if !isSkillDoc || !isBuiltInSkill}
            <button
              type="button"
              onclick={() => {
                isMoreMenuOpen = false
                onSyncFileName()
              }}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <FolderSync class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>{isSkillDoc ? 'Samakan Slug & Nama Skill' : 'Samakan Nama File & Judul'}</span>
            </button>
          {/if}
          <button
            type="button"
            onclick={onCopyFullMarkdown}
            class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
            <span>Salin sebagai Markdown</span>
          </button>

          {#if !isSkillDoc || !isBuiltInSkill}
            <div class="my-1 border-t border-[var(--border-color)]/70"></div>

            {#if !isConfirmingDelete}
              <button
                type="button"
                onclick={() => (isConfirmingDelete = true)}
                class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
              >
                <Trash2 class="w-3.5 h-3.5" />
                <span>{isSkillDoc ? 'Hapus Skill' : 'Hapus Catatan'}</span>
              </button>
            {:else}
              <div class="px-3 py-2 space-y-2">
                <p class="text-[11px] font-sans text-[var(--text-secondary)]">
                  {isSkillDoc ? 'Hapus permanen skill ini?' : 'Hapus permanen file catatan ini?'}
                </p>
                <div class="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onclick={() => (isConfirmingDelete = false)}
                    class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onclick={onDeleteNote}
                    class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-red)] text-white hover:opacity-90"
                  >
                    Ya, Hapus
                  </button>
                </div>
              </div>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>

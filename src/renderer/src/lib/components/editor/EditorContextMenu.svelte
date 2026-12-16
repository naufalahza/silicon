<script>
  import {
    Bold,
    Italic,
    Strikethrough,
    Code,
    Heading1,
    Heading2,
    Heading3,
    List,
    ListOrdered,
    ListTodo,
    Quote,
    FileCode2,
    Sigma,
    Link2,
    Table,
    Minus,
    ExternalLink,
    Paintbrush,
    Pilcrow,
    ListPlus,
    ChevronRight,
    Scissors,
    Copy,
    ClipboardPaste,
    ClipboardType,
    SquareDashedMousePointer
  } from 'lucide-svelte'

  let {
    editorContextMenu = $bindable(),
    editorContextMenuEl = $bindable(null),
    onRunAction = () => {},
    onTriggerWikilink = () => {},
    onOpenLinkEditor = () => {},
    onExecFormat = () => {},
    onToggleInlineCode = () => {},
    onApplyHeading = () => {},
    onInsertTaskItem = () => {},
    onInsertTableBlock = () => {},
    onInsertHorizontalRule = () => {},
    onInsertCodeBlock = () => {},
    onOpenMathEditor = () => {},
    onCut = () => {},
    onCopy = () => {},
    onPaste = () => {},
    onSelectAll = () => {}
  } = $props()
</script>

{#if editorContextMenu.visible}
  <div
    bind:this={editorContextMenuEl}
    role="menu"
    tabindex="-1"
    style="top: {editorContextMenu.y}px; left: {editorContextMenu.x}px"
    oncontextmenu={(e) => e.preventDefault()}
    class="fixed z-50 w-[244px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none text-xs font-sans"
  >
    <div class="px-1 space-y-0.5">
      <button
        type="button"
        role="menuitem"
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={() => onRunAction(onTriggerWikilink)}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Link2 class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span class="truncate">Tambah tautan catatan</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={() => onRunAction(onOpenLinkEditor)}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ExternalLink class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span class="truncate">Tambah tautan eksternal</span>
      </button>
    </div>

    <div class="my-1.5 border-t border-[var(--border-color)]/75"></div>

    <div class="px-1 space-y-0.5">
      <div
        role="none"
        class="relative"
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'format' })}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={editorContextMenu.activeSubmenu === 'format'}
          onmousedown={(e) => e.preventDefault()}
          onclick={() =>
            (editorContextMenu = {
              ...editorContextMenu,
              activeSubmenu: editorContextMenu.activeSubmenu === 'format' ? null : 'format'
            })}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'format'
            ? 'bg-[var(--bg-hover)]'
            : 'hover:bg-[var(--bg-hover)]'}"
        >
          <span class="flex items-center gap-2.5 min-w-0">
            <Paintbrush class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span class="truncate">Format</span>
          </span>
          <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
        </button>

        {#if editorContextMenu.activeSubmenu === 'format'}
          <div
            class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
          >
            <div
              role="menu"
              class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
            >
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('bold'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span class="flex items-center gap-2.5">
                  <Bold class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Tebal</span>
                </span>
                <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+B</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('italic'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span class="flex items-center gap-2.5">
                  <Italic class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Miring</span>
                </span>
                <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+I</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('strikeThrough'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span class="flex items-center gap-2.5">
                  <Strikethrough class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Coret</span>
                </span>
                <span class="text-[10.5px] font-sans text-[var(--text-muted)]">~~teks~~</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(onToggleInlineCode)}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span class="flex items-center gap-2.5">
                  <Code class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Kode inline</span>
                </span>
                <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+E</span>
              </button>
            </div>
          </div>
        {/if}
      </div>

      <div
        role="none"
        class="relative"
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'paragraph' })}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={editorContextMenu.activeSubmenu === 'paragraph'}
          onmousedown={(e) => e.preventDefault()}
          onclick={() =>
            (editorContextMenu = {
              ...editorContextMenu,
              activeSubmenu: editorContextMenu.activeSubmenu === 'paragraph' ? null : 'paragraph'
            })}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'paragraph'
            ? 'bg-[var(--bg-hover)]'
            : 'hover:bg-[var(--bg-hover)]'}"
        >
          <span class="flex items-center gap-2.5 min-w-0">
            <Pilcrow class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span class="truncate">Paragraf</span>
          </span>
          <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
        </button>

        {#if editorContextMenu.activeSubmenu === 'paragraph'}
          <div
            class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
          >
            <div
              role="menu"
              class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
            >
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onApplyHeading(1))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Heading1 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Heading 1</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onApplyHeading(2))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Heading2 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Heading 2</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onApplyHeading(3))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Heading3 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Heading 3</span>
              </button>

              <div class="my-1 border-t border-[var(--border-color)]/75"></div>

              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('insertUnorderedList'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <List class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Daftar poin</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('insertOrderedList'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <ListOrdered class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Daftar bernomor</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onInsertTaskItem(''))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <ListTodo class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Daftar periksa</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('formatBlock', 'blockquote'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Quote class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Kutipan</span>
              </button>
            </div>
          </div>
        {/if}
      </div>

      <div
        role="none"
        class="relative"
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'insert' })}
      >
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={editorContextMenu.activeSubmenu === 'insert'}
          onmousedown={(e) => e.preventDefault()}
          onclick={() =>
            (editorContextMenu = {
              ...editorContextMenu,
              activeSubmenu: editorContextMenu.activeSubmenu === 'insert' ? null : 'insert'
            })}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'insert'
            ? 'bg-[var(--bg-hover)]'
            : 'hover:bg-[var(--bg-hover)]'}"
        >
          <span class="flex items-center gap-2.5 min-w-0">
            <ListPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
            <span class="truncate">Sisipkan</span>
          </span>
          <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
        </button>

        {#if editorContextMenu.activeSubmenu === 'insert'}
          <div
            class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
          >
            <div
              role="menu"
              class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
            >
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(onInsertTableBlock)}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Table class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Tabel</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onExecFormat('formatBlock', 'blockquote'))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Quote class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Kutipan</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(onInsertHorizontalRule)}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Minus class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Garis pemisah</span>
              </button>

              <div class="my-1 border-t border-[var(--border-color)]/75"></div>

              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onInsertCodeBlock('plaintext', ''))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <FileCode2 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Blok kode</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onOpenMathEditor({ displayMode: true, targetEl: null }))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Sigma class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Rumus blok</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onmousedown={(e) => e.preventDefault()}
                onclick={() => onRunAction(() => onOpenMathEditor({ displayMode: false, targetEl: null }))}
                class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Sigma class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Rumus inline</span>
              </button>
            </div>
          </div>
        {/if}
      </div>
    </div>

    <div class="my-1.5 border-t border-[var(--border-color)]/75"></div>

    <div class="px-1 space-y-0.5">
      <button
        type="button"
        role="menuitem"
        disabled={!editorContextMenu.hasSelection}
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={onCut}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
      >
        <Scissors class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span>Potong</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={!editorContextMenu.hasSelection}
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={onCopy}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
      >
        <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span>Salin</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={() => onPaste(false)}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ClipboardPaste class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span>Tempel</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={() => onPaste(true)}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ClipboardType class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span>Tempel sebagai teks polos</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onmousedown={(e) => e.preventDefault()}
        onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
        onclick={onSelectAll}
        class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <SquareDashedMousePointer class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
        <span>Pilih semua</span>
      </button>
    </div>
  </div>
{/if}

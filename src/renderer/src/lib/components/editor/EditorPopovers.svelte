<script>
  import {
    Bold,
    Italic,
    Strikethrough,
    Code,
    Link2,
    Heading2,
    X,
    Hash,
    Plus
  } from 'lucide-svelte'

  let {
    editorMode = 'visual',
    bubbleMenu,
    slashMenu = $bindable(),
    filteredSlashCommands = [],
    wikiMenu = $bindable(),
    filteredWikiNotes = [],
    wikiSearchInputEl = $bindable(null),
    mathPopover = $bindable(),
    mathPopoverEl = $bindable(null),
    mathTextareaEl = $bindable(null),
    mathMeasureEl = $bindable(null),
    mathBoxWidth = 200,
    linkPopover = $bindable(),
    onExecFormat = () => {},
    onToggleInlineCode = () => {},
    onOpenLinkEditor = () => {},
    onApplyHeading = () => {},
    onExecuteSlashCommand = () => {},
    onInsertWikilink = () => {},
    onMathInput = () => {},
    onCloseMathEditor = () => {},
    onApplyLinkPopover = () => {}
  } = $props()
</script>

{#if bubbleMenu.visible && editorMode === 'visual'}
  <div
    style="top: {bubbleMenu.top}px; left: {bubbleMenu.left}px"
    class="absolute -translate-x-1/2 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl select-none"
  >
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => onExecFormat('bold')}
      title="Tebal"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Bold class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => onExecFormat('italic')}
      title="Miring"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Italic class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => onExecFormat('strikeThrough')}
      title="Coret"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Strikethrough class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={onToggleInlineCode}
      title="Kode Inline"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Code class="w-3.5 h-3.5" />
    </button>
    <div class="w-[1px] h-3.5 bg-[var(--border-color)] mx-0.5"></div>
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => onOpenLinkEditor()}
      title="Tautan URL"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Link2 class="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => onApplyHeading(2)}
      title="Jadikan Heading 2"
      class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
    >
      <Heading2 class="w-3.5 h-3.5" />
    </button>
  </div>
{/if}

{#if slashMenu.visible && editorMode === 'visual'}
  <div
    style="top: {slashMenu.top}px; left: {slashMenu.left}px"
    class="absolute z-40 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none"
  >
    <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
      Sisipkan Blok
    </div>
    {#if filteredSlashCommands.length === 0}
      <div class="px-3 py-2 text-xs font-sans text-[var(--text-muted)]">
        Perintah tidak ditemukan.
      </div>
    {:else}
      {#each filteredSlashCommands as cmd, idx (cmd.id)}
        {@const CmdIcon = cmd.icon}
        <button
          type="button"
          onmousedown={(e) => {
            e.preventDefault()
            onExecuteSlashCommand(cmd.id)
          }}
          onmouseenter={() => (slashMenu = { ...slashMenu, selectedIndex: idx })}
          class="w-full px-3 py-1.5 text-left flex items-center gap-2.5 transition-colors {idx === slashMenu.selectedIndex
            ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          <CmdIcon class="w-4 h-4 shrink-0 opacity-85" />
          <div class="min-w-0">
            <div class="text-xs font-sans font-medium truncate">{cmd.label}</div>
            <div class="text-[10.5px] font-sans text-[var(--text-muted)] truncate">{cmd.desc}</div>
          </div>
        </button>
      {/each}
    {/if}
  </div>
{/if}

{#if wikiMenu.visible && editorMode === 'visual'}
  <div
    style="top: {wikiMenu.top}px; left: {wikiMenu.left}px"
    class="absolute z-40 w-72 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none"
  >
    <div class="px-3 py-1 flex items-center justify-between">
      <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        Tautkan ke Catatan
      </span>
      <button
        type="button"
        onclick={() => (wikiMenu = { ...wikiMenu, visible: false })}
        class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <X class="w-3 h-3" />
      </button>
    </div>

    {#if wikiMenu.fromToolbar}
      <div class="px-2.5 pb-1.5">
        <input
          bind:this={wikiSearchInputEl}
          type="text"
          bind:value={wikiMenu.query}
          oninput={() => {
            wikiMenu.selectedIndex = 0
          }}
          placeholder="Cari atau ketik judul catatan..."
          onkeydown={(e) => {
            const totalItems = filteredWikiNotes.length + (wikiMenu.query.trim() ? 1 : 0)
            if (e.key === 'ArrowDown' && totalItems > 0) {
              e.preventDefault()
              wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex + 1) % totalItems }
            } else if (e.key === 'ArrowUp' && totalItems > 0) {
              e.preventDefault()
              wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex - 1 + totalItems) % totalItems }
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (wikiMenu.selectedIndex < filteredWikiNotes.length) {
                onInsertWikilink(filteredWikiNotes[wikiMenu.selectedIndex].title)
              } else if (wikiMenu.query.trim()) {
                onInsertWikilink(wikiMenu.query.trim())
              }
            } else if (e.key === 'Escape') {
              e.preventDefault()
              wikiMenu = { ...wikiMenu, visible: false, fromToolbar: false }
            }
          }}
          class="w-full px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
        />
      </div>
    {/if}

    {#each filteredWikiNotes as candidate, idx (candidate.id)}
      <button
        type="button"
        onmousedown={(e) => {
          e.preventDefault()
          onInsertWikilink(candidate.title)
        }}
        onmouseenter={() => (wikiMenu = { ...wikiMenu, selectedIndex: idx })}
        class="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 transition-colors {idx === wikiMenu.selectedIndex
          ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <div class="flex items-center gap-2 min-w-0">
          <Hash class="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span class="text-xs font-sans font-medium truncate">{candidate.title}</span>
        </div>
        {#if candidate.field}
          <span class="text-[10px] font-sans text-[var(--text-muted)] truncate max-w-[100px]">
            {candidate.field}
          </span>
        {/if}
      </button>
    {/each}

    {#if wikiMenu.query.trim()}
      <button
        type="button"
        onmousedown={(e) => {
          e.preventDefault()
          onInsertWikilink(wikiMenu.query.trim())
        }}
        class="w-full px-3 py-1.5 text-left flex items-center gap-2 text-xs font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] border-t border-[var(--border-color)]/50 mt-1 pt-1.5"
      >
        <Plus class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">Tautkan ke "{wikiMenu.query.trim()}"</span>
      </button>
    {:else if filteredWikiNotes.length === 0}
      <div class="px-3 py-2 text-xs font-sans text-[var(--text-muted)]">
        Belum ada catatan lain di workspace.
      </div>
    {/if}
  </div>
{/if}

{#if mathPopover.visible}
  <div
    bind:this={mathPopoverEl}
    style="top: {mathPopover.top}px; left: {mathPopover.left}px; width: {mathBoxWidth}px"
    class="absolute z-40 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden select-none"
  >
    <div class="px-3 py-2 border-b border-[var(--border-color)] flex items-center">
      <span class="text-xs font-sans font-semibold text-[var(--text-primary)] tracking-tight">
        TeX
      </span>
    </div>

    <div class="relative px-3 py-2">
      <span
        bind:this={mathMeasureEl}
        aria-hidden="true"
        class="invisible fixed -top-[9999px] -left-[9999px] whitespace-pre font-mono text-[13px] leading-relaxed pointer-events-none"
      ></span>
      <textarea
        bind:this={mathTextareaEl}
        bind:value={mathPopover.latex}
        rows="1"
        spellcheck="false"
        placeholder="x^2 + y^2 = r^2"
        oninput={onMathInput}
        onkeydown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onCloseMathEditor({ restoreEditorCaret: true })
          } else if (
            e.key === 'Enter' &&
            ((!mathPopover.displayMode && !e.shiftKey) ||
              (mathPopover.displayMode && (e.ctrlKey || e.metaKey)))
          ) {
            e.preventDefault()
            onCloseMathEditor({ restoreEditorCaret: true })
          }
        }}
        class="block w-full bg-transparent font-mono text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-none overflow-hidden select-text"
      ></textarea>
    </div>
  </div>
{/if}

{#if linkPopover.visible}
  <form
    onsubmit={onApplyLinkPopover}
    style="top: {linkPopover.top}px; left: {linkPopover.left}px"
    class="absolute z-40 w-72 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 shadow-2xl space-y-2 select-none"
  >
    <div class="flex items-center justify-between">
      <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">Sisipkan Tautan</span>
      <button
        type="button"
        onclick={() => (linkPopover = { ...linkPopover, visible: false })}
        class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
    <input
      type="text"
      bind:value={linkPopover.text}
      placeholder="Teks tautan..."
      class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
    />
    <input
      type="text"
      bind:value={linkPopover.url}
      placeholder="https://..."
      class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
    />
    <div class="flex justify-end gap-1.5 pt-0.5">
      <button
        type="button"
        onclick={() => (linkPopover = { ...linkPopover, visible: false })}
        class="px-2.5 py-1 rounded-md text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
      >
        Batal
      </button>
      <button
        type="submit"
        disabled={!linkPopover.url.trim()}
        class="px-3 py-1 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-45"
      >
        Sisipkan
      </button>
    </div>
  </form>
{/if}

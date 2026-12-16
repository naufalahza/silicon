<script>
  import {
    FolderTree,
    Share2,
    Library,
    ListChecks,
    MessagesSquare,
    Settings
  } from 'lucide-svelte'
  import { formatHotkeyCompact } from '../../hotkeys.js'

  const ACTIVITY_ITEMS = [
    { id: 'file-tree', label: 'Buka Pohon Folder', icon: FolderTree },
    { id: 'graph-view', label: 'Graf Pemahaman', icon: Share2 },
    { id: 'topic-menu', label: 'Perpustakaan', icon: Library },
    { id: 'practice', label: 'Latihan', icon: ListChecks }
  ]

  let {
    side = 'left',
    activeMainPane = 'graph',
    isFileTreeOpen = false,
    isThreadsPanelOpen = false,
    threadButtonPosition = 'right',
    resolvedHotkeys = {},
    hoveredRailId = $bindable(null),
    onActivityClick = () => {},
    onThreadsClick = () => {},
    onOpenSettings = () => {}
  } = $props()
</script>

{#if side === 'left'}
  <aside
    aria-label="Navigasi Workspace"
    class="w-11 shrink-0 h-full bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex flex-col items-center justify-between py-2.5 z-30 select-none"
  >
    <div class="flex flex-col items-center gap-1.5 w-full">
      {#each ACTIVITY_ITEMS as item (item.id)}
        {@const IconComponent = item.icon}
        {@const isActive =
          (item.id === 'graph-view' && activeMainPane === 'graph') ||
          (item.id === 'file-tree' && isFileTreeOpen) ||
          (item.id === 'topic-menu' && activeMainPane === 'field-menu') ||
          (item.id === 'practice' && activeMainPane === 'practice')}
        <div class="relative w-full flex justify-center">
          {#if isActive}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}

          <button
            type="button"
            onclick={() => onActivityClick(item.id)}
            onmouseenter={() => (hoveredRailId = item.id)}
            onmouseleave={() => {
              if (hoveredRailId === item.id) hoveredRailId = null
            }}
            aria-label={item.label}
            class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isActive
              ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <IconComponent class="w-4 h-4 stroke-[1.85]" />
          </button>

          {#if hoveredRailId === item.id}
            <div
              role="tooltip"
              class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              {item.label}
            </div>
          {/if}
        </div>
      {/each}

      {#if threadButtonPosition === 'left'}
        <div class="w-5 h-[1px] bg-[var(--border-color)]/70 my-0.5" aria-hidden="true"></div>
        <div class="relative w-full flex justify-center">
          {#if isThreadsPanelOpen}
            <span
              class="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}
          <button
            type="button"
            onclick={onThreadsClick}
            onmouseenter={() => (hoveredRailId = 'ai-threads')}
            onmouseleave={() => {
              if (hoveredRailId === 'ai-threads') hoveredRailId = null
            }}
            aria-label="Semua Thread"
            class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isThreadsPanelOpen
              ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <MessagesSquare class="w-4 h-4 stroke-[1.85]" />
          </button>

          {#if hoveredRailId === 'ai-threads'}
            <div
              role="tooltip"
              class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Semua Thread
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <div class="flex flex-col items-center gap-1.5 w-full">
      <div class="relative w-full flex justify-center">
        <button
          type="button"
          onclick={() => onOpenSettings('general')}
          onmouseenter={() => (hoveredRailId = 'settings')}
          onmouseleave={() => {
            if (hoveredRailId === 'settings') hoveredRailId = null
          }}
          aria-label="Setelan"
          class="w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none"
        >
          <Settings class="w-4 h-4 stroke-[1.85]" />
        </button>
        {#if hoveredRailId === 'settings'}
          <div
            role="tooltip"
            class="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
          >
            {resolvedHotkeys['open-settings']
              ? `Setelan (${formatHotkeyCompact(resolvedHotkeys['open-settings'])})`
              : 'Setelan'}
          </div>
        {/if}
      </div>
    </div>
  </aside>
{:else if threadButtonPosition === 'right'}
  <aside
    aria-label="Panel Asisten AI"
    class="w-11 shrink-0 h-full bg-[var(--bg-secondary)] border-l border-[var(--border-color)] flex flex-col items-center justify-between py-2.5 z-30 select-none"
  >
    <div class="flex flex-col items-center gap-1.5 w-full">
      <div class="relative w-full flex justify-center">
        {#if isThreadsPanelOpen}
          <span
            class="absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-l bg-[var(--accent-blue)]"
            aria-hidden="true"
          ></span>
        {/if}
        <button
          type="button"
          onclick={onThreadsClick}
          onmouseenter={() => (hoveredRailId = 'ai-threads')}
          onmouseleave={() => {
            if (hoveredRailId === 'ai-threads') hoveredRailId = null
          }}
          aria-label="Semua Thread"
          class="w-8 h-8 rounded-md flex items-center justify-center transition-colors focus:outline-none {isThreadsPanelOpen
            ? 'bg-[var(--bg-hover)] text-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          <MessagesSquare class="w-4 h-4 stroke-[1.85]" />
        </button>

        {#if hoveredRailId === 'ai-threads'}
          <div
            role="tooltip"
            class="pointer-events-none absolute right-full mr-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
          >
            Semua Thread
          </div>
        {/if}
      </div>
    </div>
  </aside>
{/if}

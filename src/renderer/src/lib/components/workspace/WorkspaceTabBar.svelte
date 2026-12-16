<script>
  import {
    FileText,
    Map as MapIcon,
    Layers,
    ListChecks,
    Code2,
    ClipboardCheck,
    Plug,
    Sparkles,
    X
  } from 'lucide-svelte'

  let {
    workspaceTabs = [],
    activeMainPane = 'graph',
    activeNotePath = null,
    activeRoadmapField = null,
    activeSkillId = null,
    activePracticePath = null,
    activeAiTabTitle = 'Chat AI',
    onActivateTab = () => {},
    onPinNoteTab = () => {},
    onCloseNoteTab = () => {},
    onCloseRoadmapTab = () => {},
    onCloseSkillTab = () => {},
    onClosePracticeTab = () => {},
    onClosePracticeItemTab = () => {},
    onCloseAcpRegistryTab = () => {},
    onCloseAiChatTab = () => {}
  } = $props()

  function handleTabBarWheel(e) {
    const el = e.currentTarget
    if (!el || el.scrollWidth <= el.clientWidth) return
    const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (rawDelta !== 0) {
      e.preventDefault()
      const multiplier = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? el.clientWidth : 1
      el.scrollLeft += rawDelta * multiplier
    }
  }

  function handleTabKeydown(e, tab) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onActivateTab(tab)
    }
  }
</script>

{#if workspaceTabs.length > 0}
  <div
    role="tablist"
    aria-label="Tab Workspace"
    onwheel={handleTabBarWheel}
    class="h-9 bg-[var(--bg-secondary)] border-b border-[var(--border-color)] flex items-stretch overflow-x-auto no-scrollbar shrink-0 select-none"
  >
    {#each workspaceTabs as tab (tab.id)}
      {#if tab.kind === 'note'}
        {@const isTabActive = activeMainPane === 'note' && activeNotePath === tab.path}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isTabActive}
          onclick={() => onActivateTab(tab)}
          ondblclick={() => onPinNoteTab(tab.path)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onCloseNoteTab(tab.path, e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[220px] {isTabActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <FileText
            class="w-3.5 h-3.5 shrink-0 {isTabActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span
            class="truncate {tab.isPreview ? 'italic' : ''}"
            title={tab.isPreview
              ? `${tab.relativePath || tab.fileName} (Tab pratinjau — klik 2x untuk sematkan)`
              : tab.relativePath || tab.fileName}
          >
            {tab.fileName}
          </span>
          {#if tab.isDirty}
            <span
              class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"
              title="Perubahan belum tersimpan"
            ></span>
          {/if}
          <button
            type="button"
            onclick={(e) => onCloseNoteTab(tab.path, e)}
            title="Tutup tab"
            aria-label="Tutup tab {tab.fileName}"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'roadmap'}
        {@const isRoadmapActive = activeMainPane === 'roadmap' && activeRoadmapField === tab.fieldName}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isRoadmapActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onCloseRoadmapTab(tab.fieldName, e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isRoadmapActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <MapIcon
            class="w-3.5 h-3.5 shrink-0 {isRoadmapActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span class="truncate" title="Roadmap {tab.fieldName}">Roadmap {tab.fieldName}</span>
          <button
            type="button"
            onclick={(e) => onCloseRoadmapTab(tab.fieldName, e)}
            title="Tutup tab Roadmap"
            aria-label="Tutup tab Roadmap {tab.fieldName}"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'skill'}
        {@const isSkillActive = activeMainPane === 'skill' && activeSkillId === tab.skillId}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isSkillActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onCloseSkillTab(tab.skillId, e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[240px] {isSkillActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <Layers
            class="w-3.5 h-3.5 shrink-0 {isSkillActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span class="truncate" title="Skill AI: {tab.title || tab.skillId}">/{tab.skillId}</span>
          {#if tab.isDirty}
            <span
              class="w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0"
              title="Perubahan belum tersimpan"
            ></span>
          {/if}
          <button
            type="button"
            onclick={(e) => onCloseSkillTab(tab.skillId, e)}
            title="Tutup tab skill"
            aria-label="Tutup tab skill {tab.skillId}"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'practice'}
        {@const isPracticeActive = activeMainPane === 'practice'}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isPracticeActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onClosePracticeTab(e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isPracticeActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <ListChecks
            class="w-3.5 h-3.5 shrink-0 {isPracticeActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span class="truncate" title={tab.title || 'Latihan'}>{tab.title || 'Latihan'}</span>
          <button
            type="button"
            onclick={(e) => onClosePracticeTab(e)}
            title="Tutup tab Latihan"
            aria-label="Tutup tab Latihan"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'practice-item'}
        {@const isPracticeItemActive = activeMainPane === 'practice-item' && activePracticePath === tab.path}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isPracticeItemActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onClosePracticeItemTab(tab.path, e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[260px] {isPracticeItemActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          {#if tab.category === 'coding'}
            <Code2
              class="w-3.5 h-3.5 shrink-0 {isPracticeItemActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
            />
          {:else}
            <ClipboardCheck
              class="w-3.5 h-3.5 shrink-0 {isPracticeItemActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
            />
          {/if}
          <span class="truncate" title={tab.title || 'Latihan'}>{tab.title || 'Latihan'}</span>
          <button
            type="button"
            onclick={(e) => onClosePracticeItemTab(tab.path, e)}
            title="Tutup tab latihan"
            aria-label="Tutup tab {tab.title || 'Latihan'}"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'acp-registry'}
        {@const isRegistryActive = activeMainPane === 'acp-registry'}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isRegistryActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onCloseAcpRegistryTab(e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[200px] {isRegistryActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <Plug
            class="w-3.5 h-3.5 shrink-0 {isRegistryActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span class="truncate">ACP Registry</span>
          <button
            type="button"
            onclick={(e) => onCloseAcpRegistryTab(e)}
            title="Tutup tab ACP Registry"
            aria-label="Tutup tab ACP Registry"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {:else if tab.kind === 'ai-chat'}
        {@const isAiChatActive = activeMainPane === 'ai-chat'}
        <div
          role="tab"
          tabindex="0"
          aria-selected={isAiChatActive}
          onclick={() => onActivateTab(tab)}
          onkeydown={(e) => handleTabKeydown(e, tab)}
          onauxclick={(e) => {
            if (e.button === 1) onCloseAiChatTab(e)
          }}
          class="group inline-flex items-center gap-2 pl-3 pr-2 border-r border-[var(--border-color)] text-xs font-sans cursor-pointer transition-colors shrink-0 max-w-[240px] {isAiChatActive
            ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium border-t-2 border-t-[var(--accent-blue)]'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60 border-t-2 border-t-transparent'}"
        >
          <Sparkles
            class="w-3.5 h-3.5 shrink-0 {isAiChatActive ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}"
          />
          <span class="truncate" title={activeAiTabTitle}>{activeAiTabTitle}</span>
          <button
            type="button"
            onclick={(e) => onCloseAiChatTab(e)}
            title="Tutup tab Chat AI"
            aria-label="Tutup tab Chat AI"
            class="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          >
            <X class="w-3 h-3" />
          </button>
        </div>
      {/if}
    {/each}
  </div>
{/if}

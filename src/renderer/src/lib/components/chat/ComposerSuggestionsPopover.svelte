<script>
  import {
    Layers,
    Folder,
    MapPin,
    FileText,
    ScrollText,
    AtSign,
    Code2,
    ClipboardCheck
  } from 'lucide-svelte'

  let {
    mentionSuggestions = [],
    mentionQueryState = null,
    allMentionCandidatesCount = 0,
    activeMentionIndex = $bindable(0),
    slashSuggestions = [],
    activeSlashIndex = $bindable(0),
    onApplyMention = () => {},
    onApplySlash = () => {}
  } = $props()
</script>

{#if mentionSuggestions.length > 0}
  <div
    role="listbox"
    aria-label="Referensi Konteks Workspace"
    onwheel={(e) => e.stopPropagation()}
    class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto cursor-default"
  >
    <div
      class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
    >
      <span class="inline-flex items-center gap-1.5">
        <AtSign class="w-3 h-3 text-[var(--inline-mention-color)]" />
        <span>Referensi Bidang, Folder, Catatan, File &amp; Latihan</span>
      </span>
      <span class="font-sans font-normal normal-case">{mentionSuggestions.length} hasil</span>
    </div>
    {#each mentionSuggestions as item, idx (item.key)}
      {@const isActiveMention = idx === Math.min(activeMentionIndex, mentionSuggestions.length - 1)}
      <button
        type="button"
        role="option"
        aria-selected={isActiveMention}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => onApplyMention(item)}
        onmouseenter={() => (activeMentionIndex = idx)}
        class="w-full px-3 py-2 text-left flex items-center justify-between gap-2.5 transition-colors {isActiveMention
          ? 'bg-[var(--bg-hover)]'
          : 'hover:bg-[var(--bg-hover)]/70'}"
      >
        <div class="flex items-center gap-2 min-w-0">
          {#if item.type === 'field'}
            <Layers class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
          {:else if item.type === 'folder'}
            <Folder class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
          {:else if item.type === 'roadmap-node'}
            <MapPin class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
          {:else if item.type === 'practice' && item.category === 'coding'}
            <Code2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
          {:else if item.type === 'practice'}
            <ClipboardCheck class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
          {:else}
            <FileText class="w-3.5 h-3.5 text-[var(--inline-mention-color)] shrink-0" />
          {/if}
          <div class="min-w-0">
            <div class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
              {item.label}
            </div>
            <div class="text-[10px] font-sans text-[var(--text-muted)] truncate">
              {item.subtitle}
            </div>
          </div>
        </div>
        <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)] shrink-0">
          {item.typeLabel}
        </span>
      </button>
    {/each}
  </div>
{:else if mentionQueryState && mentionQueryState.query.length <= 32}
  <div
    role="status"
    class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] px-3 py-2.5 shadow-2xl z-40 text-xs font-sans text-[var(--text-secondary)] cursor-default"
  >
    {allMentionCandidatesCount === 0
      ? 'Belum ada bidang, folder, catatan, file, atau latihan yang bisa direferensikan.'
      : 'Tidak ada bidang, folder, catatan, file, atau latihan yang cocok.'}
  </div>
{:else if slashSuggestions.length > 0}
  <div
    role="listbox"
    aria-label="Perintah Skill AI"
    onwheel={(e) => e.stopPropagation()}
    class="absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40 max-h-60 overflow-y-auto cursor-default"
  >
    <div
      class="px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]"
    >
      <span>Perintah Skill AI</span>
      <span class="font-sans font-normal normal-case">{slashSuggestions.length} skill</span>
    </div>
    {#each slashSuggestions as item, idx (item.cmd)}
      {@const isActiveSlash = idx === Math.min(activeSlashIndex, slashSuggestions.length - 1)}
      <button
        type="button"
        role="option"
        aria-selected={isActiveSlash}
        onmousedown={(e) => e.preventDefault()}
        onclick={() => onApplySlash(item.cmd)}
        onmouseenter={() => (activeSlashIndex = idx)}
        class="w-full px-3 py-2 text-left flex items-center gap-2 transition-colors {isActiveSlash
          ? 'bg-[var(--bg-hover)]'
          : 'hover:bg-[var(--bg-hover)]/70'}"
      >
        <ScrollText class="w-3.5 h-3.5 text-[var(--inline-skill-color)] shrink-0" />
        <span class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">{item.label}</span>
      </button>
    {/each}
  </div>
{/if}

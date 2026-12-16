<script>
  import { Terminal, AlignLeft, Wrench } from 'lucide-svelte'
  import { SKILL_TOOL_OPTIONS } from '$lib/editor/editorCommands.js'

  let {
    skillMeta,
    readonly = false,
    onToggleEnabled = () => {},
    onDescriptionInput = () => {},
    onToggleTool = () => {}
  } = $props()
</script>

<div class="mt-4 mb-6 py-3 border-y border-[var(--border-color)]/50 space-y-2 select-none">
  <div class="flex items-center gap-4 text-xs">
    <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] font-sans">
      <Terminal class="w-3.5 h-3.5" />
      <span>Perintah</span>
    </div>
    <div class="flex-1 flex flex-wrap items-center gap-2 min-w-0">
      <span class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25">
        /{skillMeta.id}
      </span>
      {#if !readonly}
        <button
          type="button"
          onclick={onToggleEnabled}
          title="Klik untuk mengaktifkan atau menonaktifkan skill"
          class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border transition-colors {skillMeta.enabled
            ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
            : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'}"
        >
          {skillMeta.enabled ? 'Aktif' : 'Nonaktif'}
        </button>
      {:else}
        <span class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border {skillMeta.enabled
          ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
          : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'}">
          {skillMeta.enabled ? 'Aktif' : 'Nonaktif'}
        </span>
      {/if}
      {#if skillMeta.isBuiltIn}
        <span class="px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--text-muted)] bg-[var(--bg-surface)]">
          Bawaan
        </span>
      {/if}
    </div>
  </div>

  <div class="flex items-start gap-4 text-xs">
    <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
      <AlignLeft class="w-3.5 h-3.5" />
      <span>Deskripsi</span>
    </div>
    <div class="flex-1 min-w-0">
      {#if !readonly}
        <input
          type="text"
          value={skillMeta.description}
          oninput={(e) => onDescriptionInput(e.currentTarget.value)}
          placeholder="Jelaskan kapan asisten AI perlu menggunakan skill ini..."
          class="w-full px-2 py-1 rounded-md bg-transparent hover:bg-[var(--bg-surface)]/70 focus:bg-[var(--bg-surface)] border border-transparent focus:border-[var(--border-color)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text transition-colors"
        />
      {:else}
        <span class="block pt-1 text-xs font-sans text-[var(--text-secondary)]">
          {skillMeta.description || 'Tanpa deskripsi'}
        </span>
      {/if}
    </div>
  </div>

  <div class="flex items-start gap-4 text-xs">
    <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
      <Wrench class="w-3.5 h-3.5" />
      <span>Alat</span>
    </div>
    <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
      {#each SKILL_TOOL_OPTIONS as tool (tool.id)}
        {@const active = skillMeta.tools.includes(tool.id)}
        {#if !readonly}
          <button
            type="button"
            onclick={() => onToggleTool(tool.id)}
            class="px-2 py-0.5 rounded-md text-[11px] font-sans border transition-colors {active
              ? 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] border-[var(--accent-cyan)]/35 font-medium'
              : 'bg-[var(--bg-surface)]/50 text-[var(--text-muted)] border-[var(--border-color)]/60 hover:text-[var(--text-primary)]'}"
          >
            {tool.label}
          </button>
        {:else if active}
          <span class="px-2 py-0.5 rounded-md text-[11px] font-sans bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] border border-[var(--accent-cyan)]/30 font-medium">
            {tool.label}
          </span>
        {/if}
      {/each}
    </div>
  </div>
</div>

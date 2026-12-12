<script>
  import {
    BookOpen,
    CheckCircle2,
    Code2,
    FileText,
    HelpCircle,
    Share2
  } from 'lucide-svelte'

  let {
    summary = { totalNodes: 0, completedNodes: 0, inProgressNodes: 0, avgProgressPct: 0 },
    visibleCount = 0,
    hoveredNode = null,
    fieldColorHex = '#61AFEF'
  } = $props()

  let statusToneClass = $derived.by(() => {
    if (!hoveredNode) return ''
    if (hoveredNode.status === 'completed') {
      return 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/35'
    }
    if (hoveredNode.status === 'in_progress') {
      return 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border-[var(--accent-blue)]/35'
    }
    return 'bg-[var(--bg-primary)] text-[var(--text-muted)] border-[var(--border-color)]'
  })

  let levelToneClass = $derived.by(() => {
    if (!hoveredNode) return ''
    if (hoveredNode.level === 'lanjut') {
      return 'bg-[var(--accent-purple)]/15 text-[var(--accent-purple)]'
    }
    if (hoveredNode.level === 'menengah') {
      return 'bg-[var(--accent-yellow)]/15 text-[var(--accent-yellow)]'
    }
    return 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)]'
  })
</script>

{#if summary.totalNodes > 0 || hoveredNode}
  <div
    data-graph-overlay
    class="pointer-events-none absolute top-3.5 left-4 z-20 flex flex-col gap-2 max-w-[300px] select-none"
  >
    {#if summary.totalNodes > 0}
      <div
        class="inline-flex items-center gap-2 self-start rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/90 backdrop-blur px-2.5 h-8 shadow-md text-xs font-sans"
      >
        <Share2 class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
        <span class="font-semibold text-[var(--text-primary)]">Graf Pemahaman</span>
        <span class="w-px h-3.5 bg-[var(--border-color)]"></span>
        <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
          <CheckCircle2 class="w-3 h-3 text-[var(--accent-green)] shrink-0" />
          <span>{summary.completedNodes}/{summary.totalNodes}</span>
          <span class="text-[var(--text-muted)]">({summary.avgProgressPct}%)</span>
        </span>
        {#if visibleCount !== summary.totalNodes}
          <span class="px-1.5 py-0.5 rounded text-[10px] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] font-medium tabular-nums">
            {visibleCount} tampil
          </span>
        {/if}
      </div>
    {/if}

    {#if hoveredNode}
      <div
        class="w-[280px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur p-3 shadow-2xl space-y-2.5"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="inline-flex items-center gap-1.5 min-w-0 text-[11px] font-sans text-[var(--text-secondary)]">
            <span
              class="w-2 h-2 rounded-full shrink-0"
              style="background-color: {fieldColorHex};"
            ></span>
            <span class="truncate">{hoveredNode.field}</span>
          </span>
          <span class="px-1.5 py-0.5 rounded text-[10px] font-sans font-medium shrink-0 {levelToneClass}">
            {hoveredNode.levelLabel}
          </span>
        </div>

        <div class="space-y-0.5">
          <div class="text-xs font-sans font-semibold text-[var(--text-primary)] leading-snug">
            {hoveredNode.title}
          </div>
          {#if hoveredNode.group}
            <div class="text-[11px] font-sans text-[var(--text-muted)] truncate">
              {hoveredNode.group}
            </div>
          {/if}
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="px-1.5 py-0.5 rounded border text-[10px] font-sans font-medium {statusToneClass}">
              {hoveredNode.statusLabel}
            </span>
            <span class="text-[11px] font-mono font-medium text-[var(--text-primary)] tabular-nums">
              {hoveredNode.progressPct}%
            </span>
          </div>
          <div class="h-1.5 w-full rounded-full bg-[var(--bg-primary)] overflow-hidden">
            <div
              class="h-full rounded-full transition-[width] duration-150"
              style="width: {hoveredNode.progressPct}%; background-color: {hoveredNode.status === 'completed'
                ? 'var(--accent-green)'
                : 'var(--accent-blue)'};"
            ></div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-1.5 pt-0.5 text-[11px] font-sans text-[var(--text-secondary)]">
          <div class="flex items-center justify-between rounded-md bg-[var(--bg-primary)]/70 px-2 py-1">
            <span class="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <FileText class="w-3 h-3 shrink-0" />
              <span>Catatan</span>
            </span>
            <span class="font-mono text-[var(--text-primary)] tabular-nums">
              {hoveredNode.notesCount}
            </span>
          </div>
          <div class="flex items-center justify-between rounded-md bg-[var(--bg-primary)]/70 px-2 py-1">
            <span class="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <BookOpen class="w-3 h-3 shrink-0" />
              <span>Referensi</span>
            </span>
            <span class="font-mono text-[var(--text-primary)] tabular-nums">
              {hoveredNode.completedReferencesCount}/{hoveredNode.totalReferencesCount}
            </span>
          </div>
          <div class="flex items-center justify-between rounded-md bg-[var(--bg-primary)]/70 px-2 py-1">
            <span class="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <HelpCircle class="w-3 h-3 shrink-0" />
              <span>Soal</span>
            </span>
            <span class="font-mono text-[var(--text-primary)] tabular-nums">
              {hoveredNode.completedQuestionsCount}/{hoveredNode.totalQuestionsCount}
            </span>
          </div>
          <div class="flex items-center justify-between rounded-md bg-[var(--bg-primary)]/70 px-2 py-1">
            <span class="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <Code2 class="w-3 h-3 shrink-0" />
              <span>Coding</span>
            </span>
            <span class="font-mono text-[var(--text-primary)] tabular-nums">
              {hoveredNode.completedCodingCount}/{hoveredNode.totalCodingCount}
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between pt-1 border-t border-[var(--border-color)]/60 text-[10px] font-sans text-[var(--text-muted)]">
          <span>
            {hoveredNode.prereqCount} prasyarat · {hoveredNode.nextCount} lanjutan
          </span>
          <span class="text-[var(--accent-blue)]">Klik buka Roadmap</span>
        </div>
      </div>
    {/if}
  </div>
{/if}

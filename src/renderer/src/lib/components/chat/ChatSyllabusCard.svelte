<script>
  import { Layers, FolderOpen, ArrowUpRight } from 'lucide-svelte'
  import { getMasteryBadgeClass } from './chatHelpers.js'

  let {
    syllabus,
    isSidebarMode = false,
    isCreatedField = false,
    isBusy = false,
    isConfirmingPlan = false,
    onOpenRoadmap = () => {},
    onConfirmPlan = () => {}
  } = $props()
</script>

<div class="w-full rounded-xl bg-[var(--bg-surface)] p-3.5 shadow-lg flex flex-col gap-3">
  <div class="flex items-start justify-between gap-2.5 pb-2.5">
    <div class="min-w-0">
      <div class="flex items-center gap-2">
        <Layers class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
        <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)] break-words">
          Rencana Bidang: {syllabus.fieldName}
        </h3>
      </div>
      {#if syllabus.seConnection}
        <p class="text-[13px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">
          {syllabus.seConnection}
        </p>
      {/if}
    </div>
    {#if isCreatedField}
      <span
        class="text-[10px] font-sans px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-green)_14%,transparent)] text-[var(--accent-green)] shrink-0"
      >
        Sudah Dibuat
      </span>
    {:else}
      <span
        class="text-[10px] font-sans px-2 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-blue)_14%,transparent)] text-[var(--accent-blue)] shrink-0"
      >
        Siap Dikonfirmasi
      </span>
    {/if}
  </div>

  <div class="grid grid-cols-1 {isSidebarMode ? '' : 'sm:grid-cols-2'} gap-2 text-xs">
    <div class="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
      <span class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)] block">
        Fokus &amp; Preferensi
      </span>
      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
        {syllabus.focusSummary || 'Keseimbangan Teori & Implementasi SE'}
      </span>
    </div>
    <div class="rounded-lg bg-[var(--bg-secondary)] px-3 py-2">
      <span class="text-[10px] font-sans uppercase tracking-wider text-[var(--text-muted)] block">
        Pemetaan Pemahaman Awal
      </span>
      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
        {syllabus.baselineSummary || 'Pemetaan bertahap dari fondasi hingga lanjutan'}
      </span>
    </div>
  </div>

  {#if Array.isArray(syllabus.modules) && syllabus.modules.length > 0}
    <div class="space-y-2">
      <div class="text-[11px] font-sans text-[var(--text-secondary)]">
        Node Materi Roadmap ({syllabus.modules.length} materi spesifik):
      </div>
      <div class="grid grid-cols-1 gap-1.5 max-h-[320px] overflow-y-auto pr-1">
        {#each syllabus.modules as mod, mIdx (mIdx)}
          <div class="rounded-lg bg-[var(--bg-primary)] px-3 py-2 flex items-start justify-between gap-2.5">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-[11px] font-sans text-[var(--accent-blue)]">
                  {String(mIdx + 1).padStart(2, '0')}
                </span>
                <span class="text-sm font-sans font-medium text-[var(--text-primary)]">
                  {mod.title}
                </span>
                {#if mod.group}
                  <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                    {mod.group}
                  </span>
                {/if}
              </div>
              {#if mod.description}
                <p class="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                  {mod.description}
                </p>
              {/if}
            </div>
            <div class="flex flex-col items-end gap-1 shrink-0">
              {#if mod.level}
                <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                  {mod.level}
                </span>
              {/if}
              {#if mod.mastery}
                <span class="text-[9px] font-sans px-1.5 py-0.5 rounded {getMasteryBadgeClass(mod.mastery)}">
                  {mod.mastery}
                </span>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <div class="pt-1 flex items-center justify-end gap-2">
    {#if isCreatedField}
      <button
        type="button"
        onclick={() => onOpenRoadmap(syllabus.fieldName)}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] text-[var(--accent-blue)] hover:bg-[color-mix(in_srgb,var(--accent-blue)_20%,transparent)] transition-colors"
      >
        <FolderOpen class="w-3.5 h-3.5" />
        <span>Buka Roadmap</span>
      </button>
    {:else}
      <button
        type="button"
        onclick={() => onConfirmPlan(syllabus.fieldName)}
        disabled={isBusy}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent,#21252B)] hover:opacity-90 disabled:opacity-50 transition-opacity shadow-sm"
      >
        <span>{isConfirmingPlan ? 'Membuat Bidang...' : 'Konfirmasi & Buat Bidang'}</span>
        <ArrowUpRight class="w-3.5 h-3.5" />
      </button>
    {/if}
  </div>
</div>

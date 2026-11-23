<script>
  import { Flame, Gauge } from 'lucide-svelte'
  import { getDifficultyMeta } from './practiceUtils.js'

  let { value = $bindable(2) } = $props()

  let mode = $derived(value >= 6 ? 'masokis' : 'normal')
  let activeSteps = $derived(mode === 'masokis' ? [6, 7, 8, 9, 10] : [1, 2, 3, 4, 5])
  let activeMeta = $derived(getDifficultyMeta(value))

  function switchMode(nextMode) {
    if (nextMode === 'normal' && value >= 6) {
      value = 3
    } else if (nextMode === 'masokis' && value <= 5) {
      value = 6
    }
  }

  function handleRangeInput(e) {
    const num = Number(e.currentTarget.value)
    if (Number.isFinite(num)) {
      value = Math.min(10, Math.max(1, Math.round(num)))
    }
  }

  const STEP_COLORS = {
    1: '#38BDF8',
    2: '#4ADE80',
    3: '#FACC15',
    4: '#FB923C',
    5: '#F472B6',
    6: '#A855F7',
    7: '#D946EF',
    8: '#FB7185',
    9: '#EF4444',
    10: '#991B1B'
  }
</script>

<div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-4 space-y-3.5">
  <!-- Header: Mode Normal vs Masokis & Active Badge -->
  <div class="flex flex-wrap items-center justify-between gap-2">
    <div class="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
      <button
        type="button"
        onclick={() => switchMode('normal')}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-all {mode ===
        'normal'
          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Gauge class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
        <span>Normal (1–5)</span>
      </button>
      <button
        type="button"
        onclick={() => switchMode('masokis')}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-all {mode ===
        'masokis'
          ? 'bg-[var(--accent-red)]/15 text-[var(--accent-red)] shadow-sm'
          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
      >
        <Flame class="w-3.5 h-3.5 text-[var(--accent-red)]" />
        <span>Masokis (6–10)</span>
      </button>
    </div>

    <div class="flex items-center gap-2">
      <span
        style={activeMeta.badgeStyle}
        class="px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold border"
      >
        Level {value} · {activeMeta.label}
      </span>
    </div>
  </div>

  <!-- Interactive Gradient Track & Stepper -->
  <div class="pt-1 pb-0.5 px-1">
    <div class="relative flex items-center h-6">
      <!-- Gradient Track -->
      <div
        class="w-full h-1.5 rounded-full opacity-90"
        style="background: {mode === 'normal'
          ? 'linear-gradient(90deg, #38BDF8 0%, #4ADE80 25%, #FACC15 50%, #FB923C 75%, #F472B6 100%)'
          : 'linear-gradient(90deg, #A855F7 0%, #D946EF 25%, #FB7185 50%, #EF4444 75%, #991B1B 100%)'};"
      ></div>

      <!-- Native Range Overlay untuk Smooth Drag & Keyboard A11y -->
      <input
        type="range"
        min={mode === 'normal' ? 1 : 6}
        max={mode === 'normal' ? 5 : 10}
        step="1"
        {value}
        oninput={handleRangeInput}
        aria-label="Tingkat Kesulitan Latihan"
        class="difficulty-range absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
      />

      <!-- Step Dots -->
      <div class="absolute inset-x-0 flex items-center justify-between pointer-events-none z-10">
        {#each activeSteps as step (step)}
          {@const isSelected = value === step}
          <span
            style="background-color: {STEP_COLORS[step]}; box-shadow: {isSelected
              ? `0 0 0 4px color-mix(in srgb, ${STEP_COLORS[step]} 28%, transparent)`
              : 'none'};"
            class="rounded-full transition-all duration-150 {isSelected
              ? 'w-4 h-4 ring-2 ring-[var(--bg-primary)] scale-110'
              : 'w-2.5 h-2.5 opacity-90'}"
          ></span>
        {/each}
      </div>
    </div>

    <!-- Clickable Step Labels -->
    <div class="mt-1.5 flex items-center justify-between">
      {#each activeSteps as step (step)}
        {@const isSelected = value === step}
        <button
          type="button"
          onclick={() => (value = step)}
          class="w-6 text-center text-xs font-mono transition-colors {isSelected
            ? 'text-[var(--text-primary)] font-bold'
            : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}"
        >
          {step}
        </button>
      {/each}
    </div>
  </div>
</div>

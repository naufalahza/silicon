<script>
  import { ChevronDown, Play, RotateCcw, X } from 'lucide-svelte'
  import { DEFAULT_GRAPH_SETTINGS } from '../graph/graphSettings.js'

  let {
    settings = { ...DEFAULT_GRAPH_SETTINGS },
    onchange = () => {},
    onanimate = () => {},
    onclose = () => {}
  } = $props()

  let displayExpanded = $state(true)
  let forcesExpanded = $state(true)

  function updateField(key, value, isForce = false) {
    onchange(
      {
        ...settings,
        [key]: value
      },
      { isForce }
    )
  }

  function handleResetDefaults() {
    onchange({ ...DEFAULT_GRAPH_SETTINGS }, { isForce: true })
  }
</script>

<div
  role="dialog"
  aria-label="Setelan Graf Catatan"
  class="absolute top-full right-0 mt-1.5 w-64 max-h-[min(560px,calc(100vh-11rem))] flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden z-50 select-none"
>
  <div class="flex items-center justify-between px-3 py-2 border-b border-[var(--border-color)]/75 bg-[var(--bg-secondary)]/70 shrink-0">
    <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">Setelan Graf</span>
    <div class="flex items-center gap-1">
      <button
        type="button"
        onclick={handleResetDefaults}
        title="Reset setelan graf ke bawaan"
        aria-label="Reset setelan graf ke bawaan"
        class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <RotateCcw class="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onclick={onclose}
        aria-label="Tutup setelan graf"
        class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>
  </div>

  <div class="overflow-y-auto divide-y divide-[var(--border-color)]/70">
    <!-- Section: Tampilan -->
    <div class="p-3 space-y-2.5">
      <button
        type="button"
        onclick={() => (displayExpanded = !displayExpanded)}
        class="w-full flex items-center gap-1.5 text-left text-xs font-sans font-semibold text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] rounded"
      >
        <ChevronDown
          class="w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 {displayExpanded
            ? ''
            : '-rotate-90'}"
        />
        <span>Tampilan</span>
      </button>

      {#if displayExpanded}
        <div class="space-y-3 pt-0.5">
          <!-- Arrows toggle -->
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-sans text-[var(--text-secondary)]">Panah tautan</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.arrows)}
              aria-label="Panah tautan"
              onclick={() => updateField('arrows', !settings.arrows, false)}
              class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] {settings.arrows
                ? 'bg-[var(--accent-blue)]'
                : 'bg-[var(--bg-primary)] border-[var(--border-color)]'}"
            >
              <span
                class="pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform {settings.arrows
                  ? 'translate-x-4'
                  : 'translate-x-0.5'}"
              ></span>
            </button>
          </div>

          <!-- Text fade threshold -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">
              Ambang pudar teks
            </span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.textFadeThreshold ?? 0).toFixed(2)}
              </span>
              <input
                type="range"
                min="-3"
                max="3"
                step="0.1"
                value={settings.textFadeThreshold ?? 0}
                oninput={(e) => updateField('textFadeThreshold', Number(e.currentTarget.value), false)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Node size -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">
              Ukuran node
            </span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.nodeSize ?? 1).toFixed(2)}
              </span>
              <input
                type="range"
                min="0.4"
                max="2.5"
                step="0.05"
                value={settings.nodeSize ?? 1}
                oninput={(e) => updateField('nodeSize', Number(e.currentTarget.value), true)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Link thickness -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">
              Ketebalan tautan
            </span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.linkThickness ?? 1).toFixed(2)}
              </span>
              <input
                type="range"
                min="0.3"
                max="3"
                step="0.05"
                value={settings.linkThickness ?? 1}
                oninput={(e) => updateField('linkThickness', Number(e.currentTarget.value), false)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Animate button -->
          <div class="flex justify-end pt-0.5">
            <button
              type="button"
              onclick={onanimate}
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-hover)] text-xs font-sans font-medium text-[var(--text-primary)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
            >
              <Play class="w-3 h-3 fill-current" />
              <span>Animasikan</span>
            </button>
          </div>
        </div>
      {/if}
    </div>

    <!-- Section: Gaya Fisika -->
    <div class="p-3 space-y-2.5">
      <button
        type="button"
        onclick={() => (forcesExpanded = !forcesExpanded)}
        class="w-full flex items-center gap-1.5 text-left text-xs font-sans font-semibold text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] rounded"
      >
        <ChevronDown
          class="w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 {forcesExpanded
            ? ''
            : '-rotate-90'}"
        />
        <span>Gaya Fisika</span>
      </button>

      {#if forcesExpanded}
        <div class="space-y-3 pt-0.5">
          <!-- Center force -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">Gaya pusat</span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.centerForce ?? 0.52).toFixed(2)}
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={settings.centerForce ?? 0.52}
                oninput={(e) => updateField('centerForce', Number(e.currentTarget.value), true)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Repel force -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">Gaya tolak</span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.repelForce ?? 10).toFixed(2)}
              </span>
              <input
                type="range"
                min="0"
                max="20"
                step="0.1"
                value={settings.repelForce ?? 10}
                oninput={(e) => updateField('repelForce', Number(e.currentTarget.value), true)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Link force -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">Gaya tautan</span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Number(settings.linkForce ?? 1).toFixed(2)}
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={settings.linkForce ?? 1}
                oninput={(e) => updateField('linkForce', Number(e.currentTarget.value), true)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>

          <!-- Link distance -->
          <label class="block space-y-1">
            <span class="block text-xs font-sans text-[var(--text-secondary)]">Jarak tautan</span>
            <div class="flex items-center gap-2">
              <span class="w-10 text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                {Math.round(Number(settings.linkDistance ?? 250))}
              </span>
              <input
                type="range"
                min="40"
                max="500"
                step="5"
                value={settings.linkDistance ?? 250}
                oninput={(e) => updateField('linkDistance', Number(e.currentTarget.value), true)}
                class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-[var(--bg-primary)] accent-[var(--accent-blue)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
              />
            </div>
          </label>
        </div>
      {/if}
    </div>
  </div>
</div>

<script>
  import { ChevronUp, ChevronDown } from 'lucide-svelte'

  let {
    label = '',
    ariaLabel = '',
    incrementAriaLabel = '',
    decrementAriaLabel = '',
    incrementTitle = '',
    decrementTitle = '',
    value = 0,
    min = undefined,
    onChange = () => {},
    onStep = () => {}
  } = $props()

  function parseNumberInput(rawValue, fallback = 0) {
    const parsed = Number(rawValue)
    return Number.isFinite(parsed) ? Math.round(parsed) : fallback
  }
</script>

<div class="inspector-number-box flex items-stretch rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] overflow-hidden focus-within:border-[var(--accent-blue)]">
  <div class="flex items-center flex-1 min-w-0 px-2.5 py-1.5">
    <span class="text-[11px] font-sans font-semibold text-[var(--text-muted)] mr-2">{label}</span>
    <input
      type="number"
      {min}
      aria-label={ariaLabel}
      {value}
      oninput={(e) => onChange(parseNumberInput(e.currentTarget.value, value))}
      class="inspector-number-input w-full min-w-0 bg-transparent text-xs font-sans text-[var(--text-primary)] focus:outline-none select-text"
    />
  </div>
  <div class="inspector-spinner-col flex flex-col w-5 border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shrink-0">
    <button
      type="button"
      tabindex="-1"
      aria-label={incrementAriaLabel || `Tambah ${label}`}
      title={incrementTitle || undefined}
      onclick={(e) => onStep(1, e.shiftKey)}
      class="inspector-spinner-btn flex-1 flex items-center justify-center border-b border-[var(--border-color)]"
    >
      <ChevronUp class="w-2.5 h-2.5" />
    </button>
    <button
      type="button"
      tabindex="-1"
      aria-label={decrementAriaLabel || `Kurangi ${label}`}
      title={decrementTitle || undefined}
      onclick={(e) => onStep(-1, e.shiftKey)}
      class="inspector-spinner-btn flex-1 flex items-center justify-center"
    >
      <ChevronDown class="w-2.5 h-2.5" />
    </button>
  </div>
</div>

<style>
  .inspector-number-input::-webkit-inner-spin-button,
  .inspector-number-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .inspector-number-input {
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .inspector-spinner-btn {
    color: var(--text-muted);
    background-color: transparent;
    transition:
      background-color 120ms ease,
      color 120ms ease;
    cursor: pointer;
  }

  .inspector-spinner-btn:hover {
    background-color: var(--bg-hover);
    color: var(--accent-blue);
  }

  .inspector-spinner-btn:active {
    background-color: color-mix(in srgb, var(--accent-blue) 18%, var(--bg-surface));
  }
</style>

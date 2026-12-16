<script>
  let {
    isDirty = false,
    saveState = 'saved',
    relativePath = '',
    words = 0,
    chars = 0
  } = $props()
</script>

<footer class="h-7 px-3.5 border-t border-[var(--border-color)]/80 bg-[var(--bg-secondary)] flex items-center justify-between gap-4 text-[11px] text-[var(--text-secondary)] shrink-0 select-none">
  <div class="flex items-center gap-2.5 min-w-0">
    {#if isDirty || saveState === 'saving' || saveState === 'error'}
      <span class="inline-flex items-center gap-1.5 shrink-0">
        <span
          class="w-1.5 h-1.5 rounded-full {saveState === 'saving'
            ? 'bg-[var(--accent-yellow)] animate-pulse'
            : saveState === 'error'
              ? 'bg-[var(--accent-red)]'
              : 'bg-[var(--accent-blue)]'}"
        ></span>
        <span class="font-sans">
          {saveState === 'saving' ? 'Menyimpan...' : saveState === 'error' ? 'Gagal menyimpan' : 'Belum disimpan'}
        </span>
      </span>
      <span class="text-[var(--border-color)]">·</span>
    {/if}
    <span class="font-sans text-[var(--text-muted)] truncate" title={relativePath}>
      {relativePath}
    </span>
  </div>

  <div class="flex items-center gap-3 font-sans text-[10.5px] text-[var(--text-muted)] shrink-0">
    <span>{words} kata</span>
    <span>{chars} karakter</span>
  </div>
</footer>

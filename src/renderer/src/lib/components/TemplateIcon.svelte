<script>
  let { type = 'backend-engineer' } = $props()
</script>

<!-- Skeleton Placeholder (Kotak Kosong) sementara untuk area ikon template -->
<div
  data-template-icon={type}
  class="w-full h-32 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/60 flex items-center justify-center transition-colors group-hover:border-[var(--accent-blue)]/40"
  aria-hidden="true"
></div>

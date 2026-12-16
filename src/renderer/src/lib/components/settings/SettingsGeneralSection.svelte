<script>
  let {
    settings,
    workspacePath = '',
    workspaceNameInput = $bindable(''),
    workspaceDescInput = $bindable(''),
    searchQuery = '',
    searchMatches = null
  } = $props()
</script>

{#if (!searchQuery.trim() || searchMatches?.generalWorkspace) && workspacePath}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Workspace Aktif
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Identitas dan metadata pembelajaran untuk workspace yang sedang dibuka.
      </p>
    </div>

    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4"
    >
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
        <label for="set-ws-name" class="text-xs font-medium text-[var(--text-primary)]">
          Nama Workspace
        </label>
        <input
          id="set-ws-name"
          type="text"
          bind:value={workspaceNameInput}
          class="sm:col-span-2 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 items-start">
        <label for="set-ws-desc" class="text-xs font-medium text-[var(--text-primary)] pt-1.5">
          Deskripsi Singkat
        </label>
        <textarea
          id="set-ws-desc"
          rows="2"
          bind:value={workspaceDescInput}
          placeholder="Tuliskan fokus pembelajaran pada workspace ini..."
          class="sm:col-span-2 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-none"
        ></textarea>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.generalPrefs}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Preferensi Aplikasi
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Konfirmasi tindakan, tampilan awal, dan preferensi bahasa antarmuka.
      </p>
    </div>

    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
    >
      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Konfirmasi Sebelum Menghapus
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Tampilkan dialog konfirmasi saat menghapus catatan, bidang, atau skill.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.general.confirmBeforeDelete}
          aria-label="Konfirmasi Sebelum Menghapus"
          onclick={() =>
            (settings.general.confirmBeforeDelete = !settings.general.confirmBeforeDelete)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.general.confirmBeforeDelete
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.general.confirmBeforeDelete
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Tampilan Awal Saat Membuka Workspace
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Pilih panel yang langsung terbuka saat memasuki ruang kerja.
          </div>
        </div>
        <select
          bind:value={settings.general.defaultWorkspaceView}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        >
          <option value="graph">Graf Pemahaman</option>
          <option value="graph-with-tree">Graf Pemahaman + Pohon Folder</option>
        </select>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Bahasa Antarmuka
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Bahasa yang digunakan pada menu, navigasi, dan umpan balik pembelajaran.
          </div>
        </div>
        <select
          bind:value={settings.general.language}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
        >
          <option value="id">Bahasa Indonesia</option>
          <option value="en">English</option>
        </select>
      </div>
    </div>
  </div>
{/if}

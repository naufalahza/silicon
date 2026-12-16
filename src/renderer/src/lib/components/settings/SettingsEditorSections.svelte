<script>
  import { RotateCcw } from 'lucide-svelte'
  import { FILE_SAVE_MODE_OPTIONS, createDefaultSettings } from './settingsConfig.js'

  let {
    settings,
    showEditorSection = false,
    showCodeEditorSection = false
  } = $props()

  function resetCodeEditorBehaviorDefaults() {
    const def = createDefaultSettings().editor
    settings.editor.cursorSmoothCaretAnimation = def.cursorSmoothCaretAnimation
    settings.editor.tabSize = def.tabSize
    settings.editor.autoClosingBrackets = def.autoClosingBrackets
    settings.editor.smoothScrolling = def.smoothScrolling
  }
</script>

{#if showEditorSection}
  {@const activeSaveMode =
    FILE_SAVE_MODE_OPTIONS.find((o) => o.id === (settings.general.fileSaveMode || 'onChange')) ||
    FILE_SAVE_MODE_OPTIONS[0]}
  <div class="space-y-4">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Penyimpanan File
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Atur kapan perubahan pada file catatan disimpan ke disk.
      </p>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
        <div class="sm:col-span-2">
          <label for="file-save-mode-combobox" class="text-xs font-medium text-[var(--text-primary)]">
            Cara Menyimpan File
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {activeSaveMode.description}
          </p>
        </div>
        <div class="sm:col-span-1 flex sm:justify-end">
          <select
            id="file-save-mode-combobox"
            value={settings.general.fileSaveMode || 'onChange'}
            onchange={(e) => {
              const mode = e.currentTarget.value
              settings.general.fileSaveMode = mode
              settings.general.autoSaveNotes = mode !== 'manual'
            }}
            class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each FILE_SAVE_MODE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if showCodeEditorSection}
  <div class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Perilaku Editor Kode
        </h2>
        <p class="text-xs text-[var(--text-muted)] mt-0.5">
          Preferensi pengetikan, kursor, dan navigasi editor kode pada Latihan Coding.
        </p>
      </div>
      <button
        type="button"
        onclick={resetCodeEditorBehaviorDefaults}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <RotateCcw class="w-3 h-3" />
        <span>Reset Default</span>
      </button>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Animasi Pergerakan Kursor
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Mengaktifkan gerakan meluncur halus pada kursor saat berpindah posisi mengetik.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.editor.cursorSmoothCaretAnimation === true}
          aria-label="Animasi Pergerakan Kursor"
          onclick={() =>
            (settings.editor.cursorSmoothCaretAnimation =
              settings.editor.cursorSmoothCaretAnimation !== true)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.cursorSmoothCaretAnimation === true
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.cursorSmoothCaretAnimation === true
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">Lebar Tab (Indentasi)</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Jumlah spasi per level indentasi saat menekan tombol Tab.
          </div>
        </div>
        <div class="inline-flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-0.5 shrink-0">
          {#each [2, 4] as size (size)}
            <button
              type="button"
              onclick={() => (settings.editor.tabSize = size)}
              class="px-3 py-1 rounded-md text-xs font-sans transition-colors {Number(settings.editor.tabSize) === size
                ? 'bg-[var(--accent-blue)] text-[var(--on-accent)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
            >
              {size} spasi
            </button>
          {/each}
        </div>
      </div>

      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <label for="editor-auto-closing-brackets" class="text-xs font-medium text-[var(--text-primary)]">
            Penutup Kurung Otomatis
          </label>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Menyisipkan pasangan kurung atau tanda kutip secara otomatis saat mengetik.
          </div>
        </div>
        <select
          id="editor-auto-closing-brackets"
          bind:value={settings.editor.autoClosingBrackets}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
        >
          <option value="always">Selalu Aktif</option>
          <option value="languageDefined">Sesuai Bahasa</option>
          <option value="never">Nonaktif</option>
        </select>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">Smooth Scrolling</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Memberikan animasi gulir yang halus saat menggulir dokumen kode.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.editor.smoothScrolling !== false}
          aria-label="Smooth Scrolling"
          onclick={() =>
            (settings.editor.smoothScrolling = settings.editor.smoothScrolling === false)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.smoothScrolling !== false
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.smoothScrolling !== false
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>
    </div>
  </div>
{/if}

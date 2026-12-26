<script>
  import { RotateCcw } from 'lucide-svelte'
  import {
    THEME_OPTIONS,
    ROADMAP_EDGE_MODE_OPTIONS,
    INLINE_TOKEN_COLOR_SWATCHES,
    createDefaultSettings,
    isValidHexColor
  } from './settingsConfig.js'

  let {
    settings,
    systemFonts = [],
    searchQuery = '',
    searchMatches = null
  } = $props()

  let sansFontFilter = $state('')
  let monoFontFilter = $state('')

  let filteredSansFonts = $derived.by(() => {
    const q = sansFontFilter.trim().toLowerCase()
    const base = systemFonts.includes(settings.appearance.fontSans)
      ? systemFonts
      : [settings.appearance.fontSans, ...systemFonts]
    if (!q) return base
    return base.filter((f) => f.toLowerCase().includes(q))
  })

  let filteredMonoFonts = $derived.by(() => {
    const q = monoFontFilter.trim().toLowerCase()
    const base = systemFonts.includes(settings.appearance.fontMono)
      ? systemFonts
      : [settings.appearance.fontMono, ...systemFonts]
    if (!q) return base
    return base.filter((f) => f.toLowerCase().includes(q))
  })

  function getEffectiveInlineColor(kind) {
    const isDark = settings.appearance.theme !== 'atom-one-light'
    if (kind === 'mention') {
      return isValidHexColor(settings.appearance.mentionColor)
        ? settings.appearance.mentionColor
        : isDark
          ? '#61AFEF'
          : '#4078F2'
    }
    return isValidHexColor(settings.appearance.skillColor)
      ? settings.appearance.skillColor
      : isDark
        ? '#C678DD'
        : '#A626A4'
  }

  function resetTypographyDefaults() {
    settings.appearance.fontSans = 'Segoe UI'
    settings.appearance.fontMono = 'Consolas'
    settings.appearance.fontSize = 14
    sansFontFilter = ''
    monoFontFilter = ''
  }

  function resetCodeEditorVisualDefaults() {
    const def = createDefaultSettings().editor
    settings.editor.fontSize = def.fontSize
    settings.editor.lineNumbers = def.lineNumbers
    settings.editor.wordWrap = def.wordWrap
    settings.editor.minimap = def.minimap
    settings.editor.bracketPairColorization = def.bracketPairColorization
    settings.editor.renderWhitespace = def.renderWhitespace
    settings.editor.fontLigatures = def.fontLigatures
  }
</script>

{#if !searchQuery.trim() || searchMatches?.appearanceTheme}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Tema Warna
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Palet warna default bergaya IDE untuk kenyamanan membaca dan menulis jangka panjang.
      </p>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div>
          <label for="theme-combobox" class="text-xs font-medium text-[var(--text-primary)]">
            Tema Antarmuka
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Default: Atom One Dark
          </p>
        </div>
        <div class="sm:col-span-2 flex items-center gap-3">
          <select
            id="theme-combobox"
            bind:value={settings.appearance.theme}
            class="flex-1 px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each THEME_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceFont}
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Tipografi Sistem
        </h2>
        <p class="text-xs text-[var(--text-muted)] mt-0.5">
          Pilih font yang terinstal pada sistem operasi Anda
        </p>
      </div>
      <button
        type="button"
        onclick={resetTypographyDefaults}
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <RotateCcw class="w-3 h-3" />
        <span>Reset Default</span>
      </button>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
        <div>
          <label for="font-sans-select" class="text-xs font-medium text-[var(--text-primary)]">
            Font Antarmuka (Sans Serif)
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Default: Segoe UI
          </p>
        </div>
        <div class="sm:col-span-2 space-y-1.5">
          <input
            type="text"
            bind:value={sansFontFilter}
            placeholder="Filter font sistem (mis. Roboto, Inter, Segoe)..."
            class="w-full px-3 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          />
          <select
            id="font-sans-select"
            bind:value={settings.appearance.fontSans}
            class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each filteredSansFonts as fontName (fontName)}
              <option value={fontName}>{fontName}</option>
            {/each}
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start pt-3 border-t border-[var(--border-color)]/60">
        <div>
          <label for="font-mono-select" class="text-xs font-medium text-[var(--text-primary)]">
            Font Kode &amp; Path (Monospace)
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Default: Consolas
          </p>
        </div>
        <div class="sm:col-span-2 space-y-1.5">
          <input
            type="text"
            bind:value={monoFontFilter}
            placeholder="Filter font monospace (mis. Cascadia, JetBrains, Consolas)..."
            class="w-full px-3 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          />
          <select
            id="font-mono-select"
            bind:value={settings.appearance.fontMono}
            class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each filteredMonoFonts as fontName (fontName)}
              <option value={fontName}>{fontName}</option>
            {/each}
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-3 border-t border-[var(--border-color)]/60">
        <div>
          <label for="font-size-slider" class="text-xs font-medium text-[var(--text-primary)]">
            Ukuran Teks Catatan
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Skala pembacaan editor (10px – 24px)
          </p>
        </div>
        <div class="sm:col-span-2 space-y-1.5">
          <div class="flex items-center gap-3">
            <input
              id="font-size-slider"
              type="range"
              min={10}
              max={24}
              step={1}
              bind:value={settings.appearance.fontSize}
              aria-label="Ukuran Teks Catatan"
              style="--range-pct: {Math.max(0, Math.min(100, (((Number(settings.appearance.fontSize) || 14) - 10) / 14) * 100))}%;"
              class="settings-range-slider flex-1 cursor-pointer focus:outline-none"
            />
            <span
              class="min-w-[48px] text-center px-2 py-1 rounded-md text-xs font-sans font-semibold border border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/12 text-[var(--accent-blue)] tabular-nums shrink-0"
            >
              {settings.appearance.fontSize}px
            </span>
          </div>
          <div class="flex items-center justify-between text-[10px] font-sans text-[var(--text-muted)] pr-[60px]">
            <span>10px</span>
            <span>14px</span>
            <span>24px</span>
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3.5 space-y-2">
        <div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
          Pratinjau Tipografi
        </div>
        <p
          class="text-[var(--text-primary)] leading-relaxed"
          style="font-family: '{String(settings.appearance.fontSans || '').replace(/['";\\<>]/g, '').trim()}', 'Segoe UI', 'Roboto', sans-serif; font-size: {settings.appearance.fontSize}px;"
        >
          Pemahaman arsitektur perangkat lunak dibangun melalui catatan terstruktur dan uji mandiri.
        </p>
        <pre
          class="text-xs px-2.5 py-2 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)]/70 text-[var(--accent-cyan)] overflow-x-auto"
          style="font-family: '{String(settings.appearance.fontMono || '').replace(/['";\\<>]/g, '').trim()}', 'Consolas', 'Roboto Mono', monospace;"
        >func binarySearch(arr []int, target int) int {'{'} return mid {'}'}</pre>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceMath}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Notasi Matematika &amp; LaTeX
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Keterbacaan rumus pada chat, soal probing, latihan, dan catatan Markdown.
      </p>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Ringkas Pecahan Inline
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
            Menampilkan pecahan singkat pada teks inline dengan garis miring (mis. dy/dx) agar variabel tetap jelas dan tidak mengecil.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.appearance.compactInlineMathHover !== false}
          aria-label="Ringkas Pecahan Inline"
          onclick={() =>
            (settings.appearance.compactInlineMathHover =
              settings.appearance.compactInlineMathHover === false)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.appearance.compactInlineMathHover !== false
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.appearance.compactInlineMathHover !== false
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceCodeBlock}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Blok Kode Markdown
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Pengaturan tampilan default blok kode pada catatan, obrolan AI, latihan, dan roadmap.
      </p>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Tampilkan Nomor Baris
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
            Menampilkan kolom nomor baris di sisi kiri blok kode secara default. Nomor baris tidak ikut tersalin saat menyalin kode.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.appearance.showCodeBlockLineNumbers === true}
          aria-label="Tampilkan Nomor Baris Blok Kode"
          onclick={() =>
            (settings.appearance.showCodeBlockLineNumbers =
              settings.appearance.showCodeBlockLineNumbers !== true)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.appearance.showCodeBlockLineNumbers === true
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.appearance.showCodeBlockLineNumbers === true
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceRoadmap}
  {@const activeEdgeMode = ROADMAP_EDGE_MODE_OPTIONS.find((o) => o.id === (settings.appearance.roadmapHoverEdgeMode || 'both')) || ROADMAP_EDGE_MODE_OPTIONS[2]}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Roadmap
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Kontrol visibilitas panah (edge) antar-topik agar tampilan roadmap tetap bersih dan terbaca.
      </p>
    </div>
    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
        <div class="sm:col-span-2">
          <label for="roadmap-edge-mode-combobox" class="text-xs font-medium text-[var(--text-primary)]">
            Relasi Tetangga Saat Hover Node
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
            {activeEdgeMode.description}
          </p>
        </div>
        <div class="sm:col-span-1 flex sm:justify-end">
          <select
            id="roadmap-edge-mode-combobox"
            bind:value={settings.appearance.roadmapHoverEdgeMode}
            class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each ROADMAP_EDGE_MODE_OPTIONS as opt (opt.id)}
              <option value={opt.id}>{opt.label}</option>
            {/each}
          </select>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceInlineTokens}
  {@const effectiveMentionHex = getEffectiveInlineColor('mention')}
  {@const effectiveSkillHex = getEffectiveInlineColor('skill')}
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Penanda Inline Chat AI
        </h2>
        <p class="text-xs text-[var(--text-muted)] mt-0.5">
          Atur warna komponen inline untuk referensi (<span class="font-sans">@</span>) dan skill (<span class="font-sans">/</span>) di kolom ketik &amp; gelembung pesan.
        </p>
      </div>
      <button
        type="button"
        onclick={() => {
          settings.appearance.mentionColor = ''
          settings.appearance.skillColor = ''
        }}
        class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <RotateCcw class="w-3 h-3" />
        <span>Ikuti Tema</span>
      </button>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
        <div>
          <label for="inline-mention-color" class="text-xs font-medium text-[var(--text-primary)]">
            Warna Referensi (<span class="font-sans">@</span>)
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Untuk bidang, catatan, dan sumber belajar.
          </p>
        </div>
        <div class="sm:col-span-2 flex flex-wrap items-center gap-2">
          <label
            class="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer"
            title="Pilih warna kustom referensi"
          >
            <input
              id="inline-mention-color"
              type="color"
              value={effectiveMentionHex}
              oninput={(e) => (settings.appearance.mentionColor = e.currentTarget.value.toUpperCase())}
              class="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
            />
            <span class="text-[11px] font-sans text-[var(--text-primary)]">
              {settings.appearance.mentionColor || 'Otomatis'}
            </span>
          </label>
          <div class="flex items-center gap-1.5">
            {#each INLINE_TOKEN_COLOR_SWATCHES as sw (sw.hex)}
              <button
                type="button"
                title={sw.label}
                onclick={() => (settings.appearance.mentionColor = sw.hex)}
                class="w-4 h-4 rounded-full transition-transform hover:scale-110 {effectiveMentionHex.toUpperCase() === sw.hex ? 'ring-2 ring-offset-1 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)]' : ''}"
                style="background-color: {sw.hex};"
              ></button>
            {/each}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start pt-3 border-t border-[var(--border-color)]/60">
        <div>
          <label for="inline-skill-color" class="text-xs font-medium text-[var(--text-primary)]">
            Warna Skill (<span class="font-sans">/</span>)
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Untuk perintah dan skill AI inline.
          </p>
        </div>
        <div class="sm:col-span-2 flex flex-wrap items-center gap-2">
          <label
            class="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] cursor-pointer"
            title="Pilih warna kustom skill"
          >
            <input
              id="inline-skill-color"
              type="color"
              value={effectiveSkillHex}
              oninput={(e) => (settings.appearance.skillColor = e.currentTarget.value.toUpperCase())}
              class="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
            />
            <span class="text-[11px] font-sans text-[var(--text-primary)]">
              {settings.appearance.skillColor || 'Otomatis'}
            </span>
          </label>
          <div class="flex items-center gap-1.5">
            {#each INLINE_TOKEN_COLOR_SWATCHES as sw (sw.hex)}
              <button
                type="button"
                title={sw.label}
                onclick={() => (settings.appearance.skillColor = sw.hex)}
                class="w-4 h-4 rounded-full transition-transform hover:scale-110 {effectiveSkillHex.toUpperCase() === sw.hex ? 'ring-2 ring-offset-1 ring-offset-[var(--bg-surface)] ring-[var(--text-primary)]' : ''}"
                style="background-color: {sw.hex};"
              ></button>
            {/each}
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 space-y-1.5">
        <div class="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)]">
          Pratinjau Penanda Inline
        </div>
        <p class="text-xs text-[var(--text-primary)] leading-relaxed">
          Tolong buatkan contoh soal untuk
          <span class="inline-chat-token inline-chat-token-mention">@Struktur Data</span>
          menggunakan
          <span class="inline-chat-token inline-chat-token-skill">/pseudocode</span>
          dan evaluasi dengan
          <span class="inline-chat-token inline-chat-token-skill">/create-soal</span>.
        </p>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearancePractice}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Latihan
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Atur tata letak panel navigasi struktur sub-soal saat mengerjakan latihan soal bertingkat.
      </p>
    </div>
    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div class="sm:col-span-2">
          <label for="practice-nav-pos-combobox" class="text-xs font-medium text-[var(--text-primary)]">
            Posisi Navigasi Sub-Soal
          </label>
          <p class="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
            Pilih sisi tampilan panel struktur sub-soal di samping lembar latihan soal bertingkat.
          </p>
        </div>
        <div class="sm:col-span-1 flex sm:justify-end">
          <select
            id="practice-nav-pos-combobox"
            bind:value={settings.appearance.practiceNavigatorPosition}
            class="w-full px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            <option value="left">Kiri (Default)</option>
            <option value="right">Kanan</option>
          </select>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if !searchQuery.trim() || searchMatches?.appearanceCodeEditor}
  <div class="space-y-3">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Tampilan Editor Kode
        </h2>
        <p class="text-xs text-[var(--text-muted)] mt-0.5">
          Sesuaikan visual editor kode pada halaman Latihan Coding.
        </p>
      </div>
      <button
        type="button"
        onclick={resetCodeEditorVisualDefaults}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <RotateCcw class="w-3 h-3" />
        <span>Reset Default</span>
      </button>
    </div>

    <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60">
      <div class="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div>
          <label for="editor-font-size-slider" class="text-xs font-medium text-[var(--text-primary)]">
            Ukuran Font Editor
          </label>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Ukuran teks kode dalam piksel (11–24 px).
          </div>
        </div>
        <div class="sm:col-span-2 flex items-center gap-3">
          <input
            id="editor-font-size-slider"
            type="range"
            min="11"
            max="24"
            step="1"
            style="--range-pct: {(((settings.editor.fontSize || 14) - 11) / 13) * 100}%;"
            bind:value={settings.editor.fontSize}
            class="settings-range-slider flex-1 cursor-pointer"
          />
          <span
            class="w-14 text-right font-sans text-xs px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)]"
          >
            {settings.editor.fontSize || 14}px
          </span>
        </div>
      </div>

      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <label for="editor-line-numbers" class="text-xs font-medium text-[var(--text-primary)]">
            Nomor Baris (Line Numbers)
          </label>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Mode tampilan angka pada gutter sebelah kiri editor.
          </div>
        </div>
        <select
          id="editor-line-numbers"
          bind:value={settings.editor.lineNumbers}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
        >
          <option value="on">Aktif (Absolut)</option>
          <option value="relative">Relatif terhadap Kursor</option>
          <option value="off">Nonaktif</option>
        </select>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">Word Wrap</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Membungkus baris kode panjang secara otomatis agar tidak perlu scroll horizontal.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.editor.wordWrap === 'on'}
          aria-label="Word Wrap"
          onclick={() =>
            (settings.editor.wordWrap = settings.editor.wordWrap === 'on' ? 'off' : 'on')}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.wordWrap === 'on'
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.wordWrap === 'on'
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">Minimap Kode</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Tampilkan pratinjau mini struktur berkas kode di sisi kanan editor.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(settings.editor.minimap)}
          aria-label="Minimap Kode"
          onclick={() => (settings.editor.minimap = !settings.editor.minimap)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.minimap
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.minimap
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Pewarnaan Pasangan Kurung (Bracket Pair)
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Membedakan warna tiap level tanda kurung bersarang beserta garis bantu indentasi.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.editor.bracketPairColorization !== false}
          aria-label="Pewarnaan Pasangan Kurung"
          onclick={() =>
            (settings.editor.bracketPairColorization =
              settings.editor.bracketPairColorization === false)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.bracketPairColorization !== false
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.bracketPairColorization !== false
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <label for="editor-render-whitespace" class="text-xs font-medium text-[var(--text-primary)]">
            Tampilan Karakter Spasi (Whitespace)
          </label>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Menampilkan penanda titik untuk spasi dan panah untuk tab pada kode.
          </div>
        </div>
        <select
          id="editor-render-whitespace"
          bind:value={settings.editor.renderWhitespace}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
        >
          <option value="selection">Hanya Saat Diseleksi</option>
          <option value="all">Selalu Tampilkan</option>
          <option value="none">Sembunyikan</option>
        </select>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">Font Ligatures</div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Menggabungkan simbol operator seperti !=, ===, dan =&gt; jika font monospace mendukung ligatur.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.editor.fontLigatures !== false}
          aria-label="Font Ligatures"
          onclick={() =>
            (settings.editor.fontLigatures = settings.editor.fontLigatures === false)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.editor.fontLigatures !== false
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.editor.fontLigatures !== false
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .settings-range-slider {
    -webkit-appearance: none;
    appearance: none;
    height: 6px;
    border-radius: 9999px;
    border: 1px solid var(--border-color);
    background: linear-gradient(
      to right,
      var(--accent-blue) 0%,
      var(--accent-blue) var(--range-pct, 28.57%),
      var(--bg-primary) var(--range-pct, 28.57%),
      var(--bg-primary) 100%
    );
  }

  .settings-range-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 14px;
    height: 14px;
    border-radius: 9999px;
    background: var(--accent-blue);
    border: 2px solid var(--bg-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    cursor: pointer;
    transition: transform 0.12s ease;
  }

  .settings-range-slider::-webkit-slider-thumb:hover {
    transform: scale(1.12);
  }

  .settings-range-slider:focus-visible::-webkit-slider-thumb {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-blue) 30%, transparent);
  }
</style>

<script>
  import {
    X,
    Upload,
    FolderOpen,
    FileText,
    Trash2,
    AlertTriangle,
    Settings,
    Loader2,
    Sparkles
  } from 'lucide-svelte'
  import { CODING_LANGUAGES, getDifficultyMeta } from './practiceUtils.js'

  let {
    open = false,
    workspacePath = null,
    fields = [],
    initialField = '',
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    onClose = () => {},
    onImported = () => {},
    onOpenSettings = () => {}
  } = $props()

  let selectedFiles = $state([]) // [{ path, name }]
  let targetCategory = $state('questions') // 'questions' | 'coding'
  let codingMode = $state('implementation') // 'implementation' | 'debugging'
  let languageMode = $state('restricted') // 'restricted' | 'free'
  let field = $state('')
  let language = $state('Python')
  let difficulty = $state(3)
  let extraContext = $state('')
  let isDragging = $state(false)
  let isImporting = $state(false)
  let errorInfo = $state(null)

  const diffMeta = $derived(getDifficultyMeta(difficulty))

  $effect(() => {
    if (open) {
      selectedFiles = []
      targetCategory = 'questions'
      codingMode = 'implementation'
      languageMode = 'restricted'
      field = initialField || fields[0]?.name || ''
      language = 'Python'
      difficulty = 3
      extraContext = ''
      isDragging = false
      isImporting = false
      errorInfo = null
    }
  })

  function mergePickedFiles(filesToAdd) {
    const existing = new Set(selectedFiles.map((f) => f.path))
    const next = [...selectedFiles]
    for (const f of filesToAdd) {
      if (f?.path && !existing.has(f.path)) {
        existing.add(f.path)
        next.push({ path: f.path, name: f.name || f.path.split(/[\\/]/).pop() })
      }
    }
    selectedFiles = next
  }

  async function handleBrowseFiles() {
    if (isImporting || !window.api?.practice?.pickImportFiles) return
    errorInfo = null
    try {
      const picked = await window.api.practice.pickImportFiles()
      if (Array.isArray(picked) && picked.length > 0) {
        mergePickedFiles(picked)
      }
    } catch (err) {
      errorInfo = {
        message: err?.message || 'Gagal membuka dialog pemilihan berkas.'
      }
    }
  }

  function handleDrop(e) {
    e.preventDefault()
    isDragging = false
    if (isImporting) return
    errorInfo = null

    const dropped = Array.from(e.dataTransfer?.files || [])
    const withPaths = dropped
      .map((f) => ({ path: f.path, name: f.name }))
      .filter((f) => Boolean(f.path))

    if (withPaths.length > 0) {
      mergePickedFiles(withPaths)
    } else if (dropped.length > 0) {
      errorInfo = {
        message: 'Path berkas tidak dapat dibaca langsung dari drag-and-drop. Gunakan tombol "Jelajah File" untuk memilih berkas.'
      }
    }
  }

  function removeFile(targetPath) {
    selectedFiles = selectedFiles.filter((f) => f.path !== targetPath)
  }

  async function handleImport() {
    if (isImporting || selectedFiles.length === 0 || !window.api?.practice?.importFiles) return
    isImporting = true
    errorInfo = null

    try {
      const res = await window.api.practice.importFiles({
        workspacePath,
        filePaths: selectedFiles.map((f) => f.path),
        targetCategory,
        codingMode: targetCategory === 'coding' ? codingMode : 'implementation',
        languageMode:
          targetCategory === 'coding'
            ? codingMode === 'debugging'
              ? 'restricted'
              : languageMode
            : 'restricted',
        field: field.trim() || 'Software Engineering',
        language,
        difficulty: Math.min(5, Math.max(1, Math.round(Number(difficulty) || 3))),
        extraContext: extraContext.trim(),
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      })

      if (!res?.ok) {
        errorInfo = res?.error || {
          message: 'Gagal mengimpor berkas soal.'
        }
        return
      }

      onImported(res.item, res.list || [], res.fileTree || null, Boolean(res.importedDirectly))
      onClose()
    } catch (err) {
      errorInfo = {
        message: err?.message || 'Terjadi kesalahan saat mengimpor berkas soal.'
      }
    } finally {
      isImporting = false
    }
  }
</script>

{#if open}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-label="Impor Soal Latihan"
  >
    <div
      class="w-full max-w-xl max-h-[88vh] flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-2xl overflow-hidden"
    >
      <!-- Header -->
      <header
        class="shrink-0 px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3 bg-[var(--bg-surface)]/40"
      >
        <div class="space-y-0.5">
          <div class="flex items-center gap-2">
            <Upload class="w-4 h-4 text-[var(--accent-blue)]" />
            <h2 class="text-sm font-semibold text-[var(--text-primary)]">Impor Soal &amp; Latihan</h2>
          </div>
          <p class="text-[11.5px] text-[var(--text-muted)]">
            Impor berkas soal Markdown secara langsung atau konversi dokumen teks/kode dengan bantuan AI.
          </p>
        </div>

        <button
          type="button"
          onclick={onClose}
          disabled={isImporting}
          class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-40"
        >
          <X class="w-4 h-4" />
        </button>
      </header>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto p-5 space-y-4">
        <!-- Dropzone -->
        <div
          role="region"
          aria-label="Area unggah berkas soal"
          ondragover={(e) => {
            e.preventDefault()
            isDragging = true
          }}
          ondragleave={() => (isDragging = false)}
          ondrop={handleDrop}
          class="rounded-xl border-2 border-dashed p-6 text-center transition-colors space-y-3
            {isDragging
              ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
              : 'border-[var(--border-color)] bg-[var(--bg-primary)]/50 hover:border-[var(--text-muted)]'}"
        >
          <div
            class="w-10 h-10 mx-auto rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--accent-blue)]"
          >
            <Upload class="w-5 h-5" />
          </div>
          <div class="space-y-1">
            <div class="text-xs font-medium text-[var(--text-primary)]">
              Seret &amp; lepas berkas soal ke sini, atau pilih dari perangkat
            </div>
            <p class="text-[11px] text-[var(--text-muted)]">
              Mendukung .md, .txt, .json, .yaml, serta berkas kode (.py, .js, .ts, .cpp, .go, .java, .rs)
            </p>
          </div>
          <button
            type="button"
            onclick={handleBrowseFiles}
            disabled={isImporting}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
          >
            <FolderOpen class="w-3.5 h-3.5" />
            <span>Jelajah File</span>
          </button>
        </div>

        <!-- Daftar File Terpilih -->
        {#if selectedFiles.length > 0}
          <div class="space-y-1.5">
            <div class="text-xs font-medium text-[var(--text-secondary)]">
              Berkas Terpilih ({selectedFiles.length})
            </div>
            <div class="flex flex-wrap gap-2">
              {#each selectedFiles as f (f.path)}
                <div
                  class="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] max-w-full"
                >
                  <FileText class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
                  <span class="truncate max-w-[240px]" title={f.path}>{f.name}</span>
                  <button
                    type="button"
                    onclick={() => removeFile(f.path)}
                    disabled={isImporting}
                    class="text-[var(--text-muted)] hover:text-[var(--accent-red)] transition-colors"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Format Tujuan & Metadata -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <div class="text-xs font-medium text-[var(--text-secondary)]">Kategori Tujuan</div>
            <div class="grid grid-cols-2 gap-1.5">
              {#each [
                { id: 'questions', label: 'Latihan Soal' },
                { id: 'coding', label: 'Latihan Coding' }
              ] as cat (cat.id)}
                <button
                  type="button"
                  onclick={() => (targetCategory = cat.id)}
                  class="px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors
                    {targetCategory === cat.id
                      ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                >
                  {cat.label}
                </button>
              {/each}
            </div>
          </div>

          <div class="space-y-1.5">
            <label for="import-field-input" class="block text-xs font-medium text-[var(--text-secondary)]">
              Bidang Keilmuan
            </label>
            <input
              id="import-field-input"
              type="text"
              list="import-fields-datalist"
              bind:value={field}
              placeholder="Contoh: Sistem Operasi, Database..."
              class="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
            />
            <datalist id="import-fields-datalist">
              {#each fields as f (f.name)}
                <option value={f.name}></option>
              {/each}
            </datalist>
          </div>
        </div>

        {#if targetCategory === 'coding'}
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <div class="text-xs font-medium text-[var(--text-secondary)]">Mode Latihan Coding</div>
              <div class="grid grid-cols-2 gap-1.5">
                {#each [
                  { id: 'implementation', label: 'Implementasi' },
                  { id: 'debugging', label: 'Debugging' }
                ] as modeOpt (modeOpt.id)}
                  <button
                    type="button"
                    onclick={() => {
                      codingMode = modeOpt.id
                      if (modeOpt.id === 'debugging') languageMode = 'restricted'
                    }}
                    class="px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors
                      {codingMode === modeOpt.id
                        ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                  >
                    {modeOpt.label}
                  </button>
                {/each}
              </div>
            </div>

            <div class="space-y-1.5">
              <div class="text-xs font-medium text-[var(--text-secondary)]">Kebijakan Bahasa</div>
              <div class="grid grid-cols-2 gap-1.5">
                {#each [
                  { id: 'restricted', label: 'Dibatasi' },
                  { id: 'free', label: 'Bebas' }
                ] as lmOpt (lmOpt.id)}
                  <button
                    type="button"
                    disabled={codingMode === 'debugging' && lmOpt.id === 'free'}
                    onclick={() => (languageMode = lmOpt.id)}
                    class="px-2 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-40
                      {(codingMode === 'debugging' ? 'restricted' : languageMode) === lmOpt.id
                        ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                  >
                    {lmOpt.label}
                  </button>
                {/each}
              </div>
            </div>
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {#if targetCategory === 'coding'}
            <div class="space-y-1.5">
              <label for="import-lang-select" class="block text-xs font-medium text-[var(--text-secondary)]">
                {languageMode === 'free' && codingMode !== 'debugging'
                  ? 'Bahasa Awal (Default)'
                  : 'Bahasa Pemrograman'}
              </label>
              <select
                id="import-lang-select"
                bind:value={language}
                class="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
              >
                {#each CODING_LANGUAGES as lang (lang)}
                  <option value={lang}>{lang}</option>
                {/each}
              </select>
            </div>
          {/if}

          <div class="space-y-1.5 {targetCategory !== 'coding' ? 'sm:col-span-2' : ''}">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-[var(--text-secondary)]">Target Tingkat Kesulitan</span>
              <span class="font-mono text-[11px] px-2 py-0.5 rounded-full border" style={diffMeta.badgeStyle}>
                {diffMeta.level}/5 · {diffMeta.shortLabel}
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="5"
              bind:value={difficulty}
              class="w-full accent-[var(--accent-blue)]"
            />
          </div>
        </div>

        <!-- Tambahan Konteks -->
        <div class="space-y-1.5">
          <label for="import-extra-context" class="block text-xs font-medium text-[var(--text-secondary)]">
            Tambahan Konteks <span class="text-[var(--text-muted)]">(Opsional)</span>
          </label>
          <textarea
            id="import-extra-context"
            bind:value={extraContext}
            rows="3"
            placeholder="Tambahkan konteks, topik fokus, atau instruksi konversi soal..."
            class="w-full resize-none px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          ></textarea>
        </div>

        <!-- Banner Error -->
        {#if errorInfo}
          <div
            class="rounded-lg border p-3.5 flex items-start gap-3"
            style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);"
          >
            <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
            <div class="flex-1 min-w-0 space-y-1.5">
              <div class="text-xs font-semibold text-[var(--accent-red)]">
                Impor Soal Gagal
              </div>
              <p class="text-xs text-[var(--text-primary)] leading-relaxed">
                {errorInfo.message}
              </p>
              {#if errorInfo.needsSettings}
                <button
                  type="button"
                  onclick={() => onOpenSettings('llm-providers')}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Settings class="w-3.5 h-3.5" />
                  <span>Buka Setelan AI</span>
                </button>
              {/if}
            </div>
          </div>
        {/if}
      </div>

      <!-- Footer -->
      <footer
        class="shrink-0 px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/35 flex items-center justify-end gap-2"
      >
        <button
          type="button"
          onclick={onClose}
          disabled={isImporting}
          class="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleImport}
          disabled={isImporting || selectedFiles.length === 0}
          class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 transition-all disabled:opacity-45"
        >
          {#if isImporting}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Mengimpor...</span>
          {:else}
            <Sparkles class="w-3.5 h-3.5" />
            <span>Impor ke Latihan</span>
          {/if}
        </button>
      </footer>
    </div>
  </div>
{/if}

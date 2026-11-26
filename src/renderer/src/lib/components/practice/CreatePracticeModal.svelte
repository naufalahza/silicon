<script>
  import {
    X,
    ClipboardCheck,
    Code2,
    Briefcase,
    ChevronRight,
    ChevronLeft,
    Sparkles,
    Search,
    CheckSquare,
    Square,
    FileText,
    AlertTriangle,
    Settings,
    Loader2,
    Target,
    Bug,
    Rocket
  } from 'lucide-svelte'
  import DifficultySlider from './DifficultySlider.svelte'
  import { CODING_LANGUAGES } from './practiceUtils.js'

  let {
    open = false,
    workspacePath = null,
    fields = [],
    allNotes = [],
    initialMode = 'questions',
    initialField = '',
    initialSubtopic = '',
    selectedModel = null,
    selectedThinking = 'Medium',
    selectedExternalAgentId = undefined,
    onClose = () => {},
    onCreated = () => {},
    onOpenSettings = () => {}
  } = $props()

  let step = $state(1)
  let mode = $state('questions') // 'questions' | 'coding' | 'study_cases'
  let selectedField = $state('')
  let subtopic = $state('')
  let selectedNotePaths = $state([])
  let noteSearch = $state('')
  let showAllNotes = $state(false)

  let language = $state('Python')
  let questionCount = $state(5)
  let answerFormat = $state('mixed') // 'mixed' | 'multiple_choice' | 'numeric'

  let selectedGoalId = $state('concept')
  let customGoal = $state('')
  let extraInstructions = $state('')
  let difficulty = $state(2)

  let isGenerating = $state(false)
  let errorInfo = $state(null)

  const MODE_OPTIONS = [
    {
      id: 'questions',
      title: 'Latihan Soal',
      desc: 'Uji pemahaman konsep, analisis algoritma, dan perhitungan teknis melalui pilihan ganda & isian numerik.',
      icon: ClipboardCheck,
      accent: 'var(--accent-blue)'
    },
    {
      id: 'coding',
      title: 'Latihan Coding',
      desc: 'Selesaikan tantangan pemrograman nyata dengan eksekusi test case lokal dan tinjauan kompleksitas AI.',
      icon: Code2,
      accent: 'var(--accent-cyan)'
    },
    {
      id: 'study_cases',
      title: 'Studi Kasus',
      desc: 'Analisis skenario arsitektur dan rekayasa perangkat lunak melalui rangkaian pertanyaan bertahap.',
      icon: Briefcase,
      accent: 'var(--accent-purple)'
    }
  ]

  const GOAL_PRESETS = [
    {
      id: 'concept',
      title: 'Pemahaman Konsep Inti',
      desc: 'Memastikan fondasi teori, definisi, dan mekanisme kerja dipahami tanpa celah.',
      icon: Target
    },
    {
      id: 'tradeoff',
      title: 'Analisis Trade-off & Debugging',
      desc: 'Melatih evaluasi performa, identifikasi bug halus, dan perbandingan keputusan desain.',
      icon: Bug
    },
    {
      id: 'production',
      title: 'Penerapan Dunia Nyata & Wawancara',
      desc: 'Menguji kesiapan menghadapi kasus produksi, skalabilitas, dan wawancara teknis SE.',
      icon: Rocket
    }
  ]

  // Reset form ketika modal dibuka
  $effect(() => {
    if (open) {
      step = 1
      mode = ['questions', 'coding', 'study_cases'].includes(initialMode) ? initialMode : 'questions'
      selectedField = initialField || fields[0]?.name || ''
      subtopic = initialSubtopic || ''
      selectedNotePaths = []
      noteSearch = ''
      showAllNotes = false
      questionCount = mode === 'study_cases' ? 2 : 5
      answerFormat = 'mixed'
      selectedGoalId = 'concept'
      customGoal = ''
      extraInstructions = ''
      difficulty = 2
      isGenerating = false
      errorInfo = null
    }
  })

  // Sesuaikan default jumlah soal saat mode berubah
  $effect(() => {
    if (mode === 'study_cases' && questionCount > 4) {
      questionCount = 2
    } else if (mode === 'questions' && questionCount < 1) {
      questionCount = 5
    }
  })

  const normalizedNotes = $derived.by(() => {
    return (Array.isArray(allNotes) ? allNotes : []).map((n) => ({
      path: n.relativePath || n.filePath || n.path || '',
      title: n.title || n.label || n.name || 'Catatan',
      field: n.field || n.primaryField || (Array.isArray(n.tags) ? n.tags[0] : '') || ''
    })).filter((n) => Boolean(n.path))
  })

  const filteredNotes = $derived.by(() => {
    const q = noteSearch.trim().toLowerCase()
    const fieldLower = selectedField.trim().toLowerCase()
    return normalizedNotes.filter((n) => {
      if (!showAllNotes && fieldLower && n.field && n.field.toLowerCase() !== fieldLower) {
        return false
      }
      if (!q) return true
      return (
        n.title.toLowerCase().includes(q) ||
        n.path.toLowerCase().includes(q) ||
        n.field.toLowerCase().includes(q)
      )
    })
  })

  function toggleNote(path) {
    if (selectedNotePaths.includes(path)) {
      selectedNotePaths = selectedNotePaths.filter((p) => p !== path)
    } else {
      selectedNotePaths = [...selectedNotePaths, path]
    }
  }

  function selectAllVisibleNotes() {
    const merged = new Set(selectedNotePaths)
    for (const n of filteredNotes) merged.add(n.path)
    selectedNotePaths = [...merged]
  }

  function clearSelectedNotes() {
    selectedNotePaths = []
  }

  function resolveGoalText() {
    if (customGoal.trim()) return customGoal.trim()
    const preset = GOAL_PRESETS.find((g) => g.id === selectedGoalId)
    return preset ? `${preset.title}: ${preset.desc}` : 'Menguji pemahaman mendalam secara menyeluruh'
  }

  async function handleGenerate() {
    if (isGenerating) return
    errorInfo = null
    isGenerating = true

    try {
      const commonPayload = {
        workspacePath,
        field: selectedField.trim() || 'Software Engineering',
        subtopic: subtopic.trim(),
        selectedNotePaths,
        goal: resolveGoalText(),
        extraInstructions: extraInstructions.trim(),
        difficulty,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        externalAgentId: selectedExternalAgentId
      }

      let res
      if (mode === 'coding') {
        res = await window.api.practice.generateCoding({
          ...commonPayload,
          language
        })
      } else {
        res = await window.api.practice.generateQuestions({
          ...commonPayload,
          mode,
          questionCount,
          answerFormat
        })
      }

      if (!res?.ok) {
        errorInfo = res?.error || {
          message: 'Gagal membuat latihan dengan AI. Periksa pengaturan koneksi AI Anda.'
        }
        return
      }

      onCreated(res.item, res.list || [], res.fileTree || null)
      onClose()
    } catch (err) {
      errorInfo = {
        message: err?.message || 'Terjadi kesalahan saat menyusun latihan dengan AI.'
      }
    } finally {
      isGenerating = false
    }
  }
</script>

{#if open}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-label="Buat Latihan Baru"
  >
    <div
      class="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-2xl overflow-hidden"
    >
      <!-- Header Modal -->
      <header
        class="shrink-0 px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3 bg-[var(--bg-surface)]/40"
      >
        <div class="space-y-0.5">
          <div class="flex items-center gap-2">
            <Sparkles class="w-4 h-4 text-[var(--accent-blue)]" />
            <h2 class="text-sm font-semibold text-[var(--text-primary)]">
              {#if step === 1}
                Deskripsikan Cara Kamu Diuji
              {:else if step === 2}
                Pilih Bidang &amp; Catatan Acuan
              {:else}
                Tujuan Pemahaman &amp; Tingkat Kesulitan
              {/if}
            </h2>
          </div>
          <p class="text-[11.5px] text-[var(--text-muted)]">
            Langkah {step} dari 3 · AI akan menyusun latihan terstruktur sesuai materi belajarmu.
          </p>
        </div>

        <button
          type="button"
          onclick={onClose}
          disabled={isGenerating}
          class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-40"
        >
          <X class="w-4 h-4" />
        </button>
      </header>

      <!-- Step Indicator -->
      <div class="shrink-0 px-5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/40 flex items-center gap-2 text-[11px]">
        {#each [
          { n: 1, label: 'Jenis Latihan' },
          { n: 2, label: 'Catatan & Parameter' },
          { n: 3, label: 'Tujuan & Kesulitan' }
        ] as st (st.n)}
          <button
            type="button"
            disabled={isGenerating}
            onclick={() => (step = st.n)}
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors
              {step === st.n
                ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/35'
                : step > st.n
                  ? 'text-[var(--accent-green)] hover:bg-[var(--bg-hover)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'}"
          >
            <span class="font-mono">{st.n}.</span>
            <span>{st.label}</span>
          </button>
          {#if st.n < 3}
            <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)]" />
          {/if}
        {/each}
      </div>

      <!-- Konten Wizard -->
      <div class="flex-1 overflow-y-auto p-5 space-y-5">
        {#if step === 1}
          <div class="grid grid-cols-1 gap-3">
            {#each MODE_OPTIONS as opt (opt.id)}
              {@const IconComp = opt.icon}
              {@const isSelected = mode === opt.id}
              <button
                type="button"
                onclick={() => (mode = opt.id)}
                class="w-full flex items-start gap-4 p-4 rounded-xl border text-left transition-all
                  {isSelected
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 shadow-sm'
                    : 'border-[var(--border-color)] bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-hover)]'}"
              >
                <div
                  class="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border"
                  style={`background-color: color-mix(in srgb, ${opt.accent} 14%, transparent); color: ${opt.accent}; border-color: color-mix(in srgb, ${opt.accent} 32%, transparent);`}
                >
                  <IconComp class="w-5 h-5" />
                </div>
                <div class="flex-1 min-w-0 space-y-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm font-semibold text-[var(--text-primary)]">{opt.title}</span>
                    {#if isSelected}
                      <span class="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent-blue)] text-[#1E222A]">
                        Dipilih
                      </span>
                    {/if}
                  </div>
                  <p class="text-xs text-[var(--text-secondary)] leading-relaxed">{opt.desc}</p>
                </div>
              </button>
            {/each}
          </div>
        {:else if step === 2}
          <div class="space-y-4">
            <!-- Bidang & Subtopik -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label for="practice-field-input" class="block text-xs font-medium text-[var(--text-secondary)]">
                  Bidang Keilmuan
                </label>
                <input
                  id="practice-field-input"
                  type="text"
                  list="workspace-fields-datalist"
                  bind:value={selectedField}
                  placeholder="Contoh: Backend Engineering, Algoritma..."
                  class="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <datalist id="workspace-fields-datalist">
                  {#each fields as f (f.name)}
                    <option value={f.name}></option>
                  {/each}
                </datalist>
              </div>

              <div class="space-y-1.5">
                <label for="practice-subtopic-input" class="block text-xs font-medium text-[var(--text-secondary)]">
                  Subtopik Fokus <span class="text-[var(--text-muted)]">(Opsional)</span>
                </label>
                <input
                  id="practice-subtopic-input"
                  type="text"
                  bind:value={subtopic}
                  placeholder="Contoh: Indexing B-Tree, Concurrency..."
                  class="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
              </div>
            </div>

            <!-- Parameter Khusus Mode -->
            {#if mode === 'coding'}
              <div class="space-y-2">
                <div class="text-xs font-medium text-[var(--text-secondary)]">Bahasa Pemrograman</div>
                <div class="flex flex-wrap gap-1.5">
                  {#each CODING_LANGUAGES as lang (lang)}
                    <button
                      type="button"
                      onclick={() => (language = lang)}
                      class="px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors
                        {language === lang
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] font-semibold'
                          : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                    >
                      {lang}
                    </button>
                  {/each}
                </div>
              </div>
            {:else}
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1.5">
                  <div class="text-xs font-medium text-[var(--text-secondary)]">
                    Jumlah Soal ({mode === 'study_cases' ? '1–4' : '1–10'})
                  </div>
                  <div class="flex items-center gap-2">
                    <input
                      type="range"
                      min="1"
                      max={mode === 'study_cases' ? 4 : 10}
                      bind:value={questionCount}
                      class="flex-1 accent-[var(--accent-blue)]"
                    />
                    <span class="w-10 text-center font-mono text-xs font-semibold px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)]">
                      {questionCount}
                    </span>
                  </div>
                </div>

                <div class="space-y-1.5">
                  <div class="text-xs font-medium text-[var(--text-secondary)]">Format Jawaban</div>
                  <div class="grid grid-cols-3 gap-1.5">
                    {#each [
                      { id: 'mixed', label: 'Campuran' },
                      { id: 'multiple_choice', label: 'Pilihan Ganda' },
                      { id: 'numeric', label: 'Numerik' }
                    ] as fmt (fmt.id)}
                      <button
                        type="button"
                        onclick={() => (answerFormat = fmt.id)}
                        class="px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors
                          {answerFormat === fmt.id
                            ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                      >
                        {fmt.label}
                      </button>
                    {/each}
                  </div>
                </div>
              </div>
            {/if}

            <!-- Pilihan Catatan Acuan -->
            <div class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-medium text-[var(--text-secondary)]">
                  Catatan Acuan ({selectedNotePaths.length} dipilih)
                </span>
                <div class="flex items-center gap-2 text-[11px]">
                  <label class="inline-flex items-center gap-1.5 text-[var(--text-muted)] cursor-pointer">
                    <input type="checkbox" bind:checked={showAllNotes} class="accent-[var(--accent-blue)]" />
                    <span>Semua bidang</span>
                  </label>
                  <button
                    type="button"
                    onclick={selectAllVisibleNotes}
                    class="text-[var(--accent-blue)] hover:underline"
                  >
                    Pilih semua
                  </button>
                  {#if selectedNotePaths.length > 0}
                    <button
                      type="button"
                      onclick={clearSelectedNotes}
                      class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Bersihkan
                    </button>
                  {/if}
                </div>
              </div>

              <div class="relative">
                <Search class="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  bind:value={noteSearch}
                  placeholder="Cari catatan di workspace..."
                  class="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
              </div>

              <div
                class="max-h-44 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 divide-y divide-[var(--border-subtle)]"
              >
                {#if filteredNotes.length === 0}
                  <div class="p-4 text-center text-xs text-[var(--text-muted)]">
                    Tidak ada catatan ditemukan. Latihan tetap bisa dibuat berdasarkan nama bidang &amp; subtopik.
                  </div>
                {:else}
                  {#each filteredNotes as note (note.path)}
                    {@const checked = selectedNotePaths.includes(note.path)}
                    <button
                      type="button"
                      onclick={() => toggleNote(note.path)}
                      class="w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      {#if checked}
                        <CheckSquare class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                      {:else}
                        <Square class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      {/if}
                      <FileText class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      <span class="flex-1 truncate text-[var(--text-primary)]">{note.title}</span>
                      {#if note.field}
                        <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] shrink-0">
                          {note.field}
                        </span>
                      {/if}
                    </button>
                  {/each}
                {/if}
              </div>
            </div>
          </div>
        {:else}
          <div class="space-y-5">
            <!-- Pilihan Tujuan Pemahaman -->
            <div class="space-y-2">
              <div class="text-xs font-medium text-[var(--text-secondary)]">Tujuan Pengujian</div>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {#each GOAL_PRESETS as g (g.id)}
                  {@const GoalIcon = g.icon}
                  {@const active = selectedGoalId === g.id && !customGoal.trim()}
                  <button
                    type="button"
                    onclick={() => {
                      selectedGoalId = g.id
                      customGoal = ''
                    }}
                    class="p-3 rounded-xl border text-left space-y-1.5 transition-all
                      {active
                        ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
                        : 'border-[var(--border-color)] bg-[var(--bg-primary)]/60 hover:bg-[var(--bg-hover)]'}"
                  >
                    <GoalIcon class="w-4 h-4 {active ? 'text-[var(--accent-blue)]' : 'text-[var(--text-secondary)]'}" />
                    <div class="text-xs font-semibold text-[var(--text-primary)]">{g.title}</div>
                    <p class="text-[11px] text-[var(--text-muted)] leading-snug">{g.desc}</p>
                  </button>
                {/each}
              </div>

              <input
                type="text"
                bind:value={customGoal}
                placeholder="Atau tuliskan tujuan pemahaman spesifik versimu sendiri..."
                class="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
              />
            </div>

            <!-- Slider Kesulitan (Normal 1-5 & Masokis 6-10) -->
            <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)]/60 p-4">
              <DifficultySlider bind:value={difficulty} disabled={isGenerating} />
            </div>

            <!-- Instruksi Tambahan Opsional -->
            <div class="space-y-1.5">
              <label for="practice-extra-instructions" class="block text-xs font-medium text-[var(--text-secondary)]">
                Instruksi Tambahan <span class="text-[var(--text-muted)]">(Opsional)</span>
              </label>
              <textarea
                id="practice-extra-instructions"
                bind:value={extraInstructions}
                rows="3"
                placeholder="Contoh: Fokus pada kompleksitas memori, sertakan kasus konkurensi, atau hindari library eksternal..."
                class="w-full resize-none px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
              ></textarea>
            </div>

            <!-- Banner Error Transparan (Zero-Fallback) -->
            {#if errorInfo}
              <div
                class="rounded-lg border p-3.5 flex items-start gap-3"
                style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);"
              >
                <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
                <div class="flex-1 min-w-0 space-y-1.5">
                  <div class="text-xs font-semibold text-[var(--accent-red)]">
                    Gagal Menyusun Latihan dengan AI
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
        {/if}
      </div>

      <!-- Footer Wizard -->
      <footer
        class="shrink-0 px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/35 flex items-center justify-between gap-3"
      >
        <div>
          {#if step > 1}
            <button
              type="button"
              onclick={() => (step -= 1)}
              disabled={isGenerating}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
            >
              <ChevronLeft class="w-3.5 h-3.5" />
              <span>Sebelumnya</span>
            </button>
          {/if}
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={onClose}
            disabled={isGenerating}
            class="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
          >
            Batal
          </button>

          {#if step < 3}
            <button
              type="button"
              onclick={() => (step += 1)}
              class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 transition-all"
            >
              <span>Lanjut</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </button>
          {:else}
            <button
              type="button"
              onclick={handleGenerate}
              disabled={isGenerating}
              class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-blue)] text-[#1E222A] hover:brightness-110 transition-all disabled:opacity-55"
            >
              {#if isGenerating}
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                <span>Menyusun Latihan...</span>
              {:else}
                <Sparkles class="w-3.5 h-3.5" />
                <span>Buat Latihan</span>
              {/if}
            </button>
          {/if}
        </div>
      </footer>
    </div>
  </div>
{/if}

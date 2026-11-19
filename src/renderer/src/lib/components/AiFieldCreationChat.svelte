<script>
  import { tick } from 'svelte'
  import {
    Sparkles,
    ChevronDown,
    Check,
    ArrowLeft,
    ArrowUpRight,
    Loader2,
    CheckCircle2,
    Layers,
    CornerDownLeft
  } from 'lucide-svelte'

  let {
    initialPrompt = '',
    backLabel = 'Kembali ke Graf',
    selectedModel = $bindable('Gemini 3.8 Flash'),
    selectedThinking = $bindable('Medium'),
    aiModels = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    isSubmitting = false,
    onBackToGraph = () => {},
    onConfirmCreateField = async () => {}
  } = $props()

  let chatScrollContainer = $state(null)
  let followUpInput = $state('')
  let customAnswerInput = $state('')
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)

  // Sesi percakapan pembuatan bidang atau asisten topik dengan AI
  let chatMode = $state('create-field') // 'create-field' | 'topic-assistant'
  let messages = $state([])
  let activeQuestion = $state(null)
  let sessionStage = $state('idle') // 'idle' | 'analyzing' | 'question' | 'probing' | 'plan-ready' | 'topic-chat'
  let targetFieldName = $state('')
  let preferences = $state({
    focusArea: '',
    priorLevel: ''
  })
  let probingProgress = $state({
    current: 0,
    total: 3,
    answers: []
  })
  let proposedSyllabus = $state(null)

  function extractCleanFieldName(rawPrompt) {
    const cleaned = (rawPrompt || '')
      .trim()
      .replace(/^(saya\s+ingin\s+belajar|belajar|buat\s+bidang|pelajari|topik)\s+/i, '')
      .trim()
    if (!cleaned) return 'Rekayasa Perangkat Lunak'
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  }

  function buildClarificationQuestion(fieldName) {
    const lower = fieldName.toLowerCase()
    if (
      lower.includes('algoritma') ||
      lower.includes('struktur data') ||
      lower.includes('pemrograman') ||
      lower.includes('backend') ||
      lower.includes('sistem')
    ) {
      return {
        id: 'pref-lang',
        kind: 'preference',
        badge: 'Preferensi Teknis',
        prompt: `Apa bahasa pemrograman atau ekosistem utama yang ingin kamu gunakan saat mempelajari ${fieldName}?`,
        allowCustom: true,
        customPlaceholder: 'Tulis pilihan custom..',
        options: [
          {
            key: 'A',
            title: 'Go / Rust (Sistem & Backend Berkinerja Tinggi)',
            description: 'Fokus pada konkurensi, manajemen memori eksplisit, dan layanan mikro latensi rendah.'
          },
          {
            key: 'B',
            title: 'C / C++ (Fundamental Tingkat Rendah & Komputasi)',
            description: 'Fokus pada efisiensi perangkat keras, pointer, struktur memori, dan optimasi kompilator.'
          },
          {
            key: 'C',
            title: 'Python / TypeScript (Aplikasi Modern & Prototyping Cepat)',
            description: 'Fokus pada abstraksi bersih, arsitektur aplikasi skala produksi, dan pengujian otomatis.'
          }
        ]
      }
    }

    return {
      id: 'pref-focus',
      kind: 'preference',
      badge: 'Pendekatan Belajar',
      prompt: `Bagaimana fokus pendekatan yang kamu inginkan untuk mengaitkan ${fieldName} dengan Software Engineering?`,
      allowCustom: true,
      customPlaceholder: 'Tulis pilihan custom..',
      options: [
        {
          key: 'A',
          title: 'Fondasi Teoretis & Arsitektur Sistem',
          description: 'Memahami prinsip dasar setara kurikulum perguruan tinggi beserta analisis trade-off desain.'
        },
        {
          key: 'B',
          title: 'Implementasi Praktis & Studi Kasus Produksi',
          description: 'Langsung menghubungkan konsep inti dengan penulisan kode, debugging, dan reliabilitas sistem.'
        },
        {
          key: 'C',
          title: 'Keseimbangan Teori, Eksperimen Kode & Proyek',
          description: 'Kombinasi eksplorasi literatur teknis, latihan terarah, dan perancangan komponen perangkat lunak.'
        }
      ]
    }
  }

  function buildProbingQuestions(fieldName) {
    return [
      {
        id: 'probe-1',
        kind: 'probing',
        stepIndex: 1,
        totalSteps: 3,
        badge: 'Pemetaan Pemahaman Awal · 1/3',
        prompt: `Sejauh mana pengalamanmu saat ini terkait konsep dasar pada bidang ${fieldName}?`,
        allowCustom: true,
        customPlaceholder: 'Tulis penjelasan singkat pengalamanmu..',
        options: [
          {
            key: 'A',
            title: 'Baru Memulai dari Nol',
            description: 'Belum pernah mempelajari secara formal dan membutuhkan pemetaan fondasi dari konsep paling dasar.'
          },
          {
            key: 'B',
            title: 'Memahami Konsep Dasar, Perlu Pendalaman',
            description: 'Sudah mengenal istilah utamanya namun ingin memperkuat pemahaman cara kerja internal dan arsitekturnya.'
          },
          {
            key: 'C',
            title: 'Sudah Pernah Mengimplementasikan',
            description: 'Pernah menggunakan dalam proyek dan ingin fokus pada optimasi, edge-cases, serta skala sistem.'
          }
        ]
      },
      {
        id: 'probe-2',
        kind: 'probing',
        stepIndex: 2,
        totalSteps: 3,
        badge: 'Pemetaan Pemahaman Awal · 2/3',
        prompt: `Dalam konteks Software Engineering, ketika sebuah komponen pada ${fieldName} mengalami bottleneck performa, pendekatan analisis mana yang paling kamu pahami?`,
        allowCustom: false,
        showIDontKnow: true,
        options: [
          {
            key: 'A',
            title: 'Kompleksitas Algoritmik & Struktur Data (Time/Space Complexity)',
            description: 'Menganalisis pertumbuhan operasi asimtotik, lokalitas cache memori, dan struktur indeks.'
          },
          {
            key: 'B',
            title: 'Observabilitas, Profiling & Konkurensi I/O',
            description: 'Mengukur latensi, throughput, kontensi lock/thread, serta utilisasi sumber daya sistem.'
          },
          {
            key: 'C',
            title: 'Dekomposisi Modular & Isolasi Batas Layanan',
            description: 'Memisahkan tanggung jawab komponen, caching lapisan data, dan komunikasi asinkron.'
          }
        ]
      },
      {
        id: 'probe-3',
        kind: 'probing',
        stepIndex: 3,
        totalSteps: 3,
        badge: 'Pemetaan Pemahaman Awal · 3/3',
        prompt: `Apa target pencapaian utama yang ingin kamu kuasai setelah menyelesaikan rangkaian node catatan pada bidang ${fieldName}?`,
        allowCustom: true,
        customPlaceholder: 'Tulis target belajar spesifikmu..',
        options: [
          {
            key: 'A',
            title: 'Mampu Merancang & Menjelaskan Arsitektur Secara Mendalam',
            description: 'Kuat dalam penalaran konsep, pembuktian teknis, serta pengambilan keputusan rekayasa.'
          },
          {
            key: 'B',
            title: 'Mampu Membangun Implementasi Fungsional dari Dasar',
            description: 'Kuat dalam menerjemahkan spesifikasi teknis menjadi kode yang bersih, teruji, dan efisien.'
          },
          {
            key: 'C',
            title: 'Siap Menghadapi Evaluasi Teknis & Studi Kasus Kompleks',
            description: 'Menguasai penyelesaian soal analisis, debugging skenario nyata, dan perancangan sistem.'
          }
        ]
      }
    ]
  }

  function generateProposedSyllabus(fieldName, focusChoice, levelChoice) {
    return {
      fieldName,
      seConnection: `Mengintegrasikan prinsip ${fieldName} ke dalam perancangan, keandalan, dan efisiensi perangkat lunak modern.`,
      focusSummary: focusChoice || 'Keseimbangan Teori & Implementasi Software Engineering',
      baselineSummary: levelChoice || 'Pemetaan bertahap dari fondasi hingga arsitektur tingkat lanjut',
      modules: [
        {
          title: `Konsep Inti & Fondasi ${fieldName}`,
          level: 'Fondasi',
          description: 'Prinsip dasar, model abstraksi, serta terminologi formal setara kurikulum perguruan tinggi.'
        },
        {
          title: `Arsitektur, Mekanisme Internal & Pola Desain`,
          level: 'Inti',
          description: 'Cara kerja sistem di balik layar, struktur data pendukung, serta analisis trade-off teknis.'
        },
        {
          title: `Implementasi & Rekayasa dalam Software Engineering`,
          level: 'Terapan',
          description: 'Penerapan langsung pada kode produksi, pengujian keandalan, dan penanganan kasus batas.'
        },
        {
          title: `Optimasi Performa & Evaluasi Studi Kasus`,
          level: 'Lanjutan',
          description: 'Pengukuran efisiensi, pencarian bottleneck, dan penyelesaian masalah rekayasa skala nyata.'
        }
      ]
    }
  }

  async function scrollToBottom() {
    await tick()
    if (chatScrollContainer) {
      chatScrollContainer.scrollTo({
        top: chatScrollContainer.scrollHeight,
        behavior: 'smooth'
      })
    }
  }

  export function startFieldSession(promptText) {
    const cleanPrompt = (promptText || '').trim()
    if (!cleanPrompt) return

    chatMode = 'create-field'
    const fieldName = extractCleanFieldName(cleanPrompt)
    targetFieldName = fieldName
    customAnswerInput = ''
    followUpInput = ''
    probingProgress = { current: 0, total: 3, answers: [] }
    proposedSyllabus = null

    messages = [
      {
        id: `user-${Date.now()}`,
        role: 'user',
        text: cleanPrompt
      },
      {
        id: `ai-init-${Date.now() + 1}`,
        role: 'assistant',
        steps: [
          { label: 'Menjelajahi web...', status: 'done' },
          { label: 'Membuat rencana pembelajaran...', status: 'done' }
        ],
        text: `Saya telah memetakan keterkaitan antara **${fieldName}** dengan *Software Engineering*. Sebelum menyusun struktur topik dan node catatan awal, mari sesuaikan preferensi dan titik awal pemahamanmu.`
      }
    ]

    activeQuestion = buildClarificationQuestion(fieldName)
    sessionStage = 'question'
    scrollToBottom()
  }

  export function openTopicSession(fieldName, fieldNodes = []) {
    const cleanName = (fieldName || '').trim()
    if (!cleanName) return

    chatMode = 'topic-assistant'
    targetFieldName = cleanName
    customAnswerInput = ''
    followUpInput = ''
    activeQuestion = null
    proposedSyllabus = null
    sessionStage = 'topic-chat'

    messages = [
      {
        id: `ai-topic-welcome-${Date.now()}`,
        role: 'assistant',
        steps: [
          { label: `Membaca konteks ${fieldNodes.length} catatan pada topik ${cleanName}...`, status: 'done' }
        ],
        text: `Selamat datang di ruang diskusi AI untuk topik **${cleanName}**. Kamu dapat meminta rekomendasi sumber bacaan, menanyakan konsep yang belum dipahami, atau meminta saran pendalaman materi untuk node catatanmu.`
      }
    ]

    scrollToBottom()
  }

  function handleSelectOption(option) {
    if (!activeQuestion) return
    submitQuestionResponse(`${option.title}`, option.key)
  }

  function handleSelectIDontKnow() {
    if (!activeQuestion) return
    submitQuestionResponse('Saya belum tahu / lewati bagian ini', 'idontknow')
  }

  function handleCustomAnswerSubmit(e) {
    e?.preventDefault()
    const clean = customAnswerInput.trim()
    if (!clean || !activeQuestion) return
    customAnswerInput = ''
    submitQuestionResponse(clean, 'custom')
  }

  function submitQuestionResponse(answerText, answerKey) {
    const currentQ = activeQuestion
    if (!currentQ) return

    messages = [
      ...messages,
      {
        id: `user-ans-${Date.now()}`,
        role: 'user',
        badge: currentQ.badge,
        text: answerText
      }
    ]

    const probingQuestions = buildProbingQuestions(targetFieldName)

    if (currentQ.kind === 'preference') {
      preferences.focusArea = answerText
      const firstProbe = probingQuestions[0]
      messages = [
        ...messages,
        {
          id: `ai-probe-intro-${Date.now() + 1}`,
          role: 'assistant',
          steps: [
            { label: 'Menyesuaikan cakupan bahasa & fokus teknis...', status: 'done' },
            { label: 'Menyiapkan pertanyaan pemetaan kemampuan awal...', status: 'done' }
          ],
          text: `Preferensi dicatat. Sekarang saya akan mengajukan **${probingQuestions.length} pertanyaan singkat** untuk memetakan pemahaman dasar dan mengidentifikasi bagian yang perlu diperkuat.`
        }
      ]
      activeQuestion = firstProbe
      sessionStage = 'probing'
      scrollToBottom()
      return
    }

    // Jika sedang di tahap probing
    const nextAnswers = [
      ...probingProgress.answers,
      { questionId: currentQ.id, answerText, answerKey }
    ]
    probingProgress.answers = nextAnswers
    if (currentQ.stepIndex === 1) {
      preferences.priorLevel = answerText
    }

    const nextIdx = currentQ.stepIndex
    if (nextIdx < probingQuestions.length) {
      activeQuestion = probingQuestions[nextIdx]
      sessionStage = 'probing'
      scrollToBottom()
      return
    }

    // Selesai probing -> tampilkan rencana kurikulum bidang
    activeQuestion = null
    const syllabus = generateProposedSyllabus(
      targetFieldName,
      preferences.focusArea,
      preferences.priorLevel
    )
    proposedSyllabus = syllabus
    sessionStage = 'plan-ready'

    messages = [
      ...messages,
      {
        id: `ai-plan-${Date.now() + 1}`,
        role: 'assistant',
        steps: [
          { label: 'Menganalisis hasil pemetaan kemampuan awal...', status: 'done' },
          { label: 'Menyusun silabus & struktur klaster node catatan...', status: 'done' }
        ],
        text: `Berdasarkan jawabanmu, berikut rancangan struktur bidang **${targetFieldName}** yang siap ditambahkan ke Graph View Workspace kamu. Kamu dapat meminta revisi melalui kolom chat di bawah atau langsung mengonfirmasi pembuatan bidang.`,
        syllabus
      }
    ]
    scrollToBottom()
  }

  function handleFollowUpSubmit(e) {
    e?.preventDefault()
    const clean = followUpInput.trim()
    if (!clean) return
    followUpInput = ''

    if (messages.length === 0) {
      startFieldSession(clean)
      return
    }

    messages = [
      ...messages,
      {
        id: `user-msg-${Date.now()}`,
        role: 'user',
        text: clean
      }
    ]

    if (chatMode === 'topic-assistant') {
      messages = [
        ...messages,
        {
          id: `ai-topic-reply-${Date.now() + 1}`,
          role: 'assistant',
          steps: [{ label: `Menganalisis pertanyaan untuk topik ${targetFieldName}...`, status: 'done' }],
          text: `Permintaan terkait **${targetFieldName}** (*"${clean}"*) telah diterima. Integrasi inferensi penuh ke model **${selectedModel}** (${selectedThinking}) siap dihubungkan pada tahap pengembangan layanan AI berikutnya.`
        }
      ]
    } else if (sessionStage === 'plan-ready' && proposedSyllabus) {
      const updatedSyllabus = {
        ...proposedSyllabus,
        focusSummary: `${proposedSyllabus.focusSummary} · Revisi: ${clean}`
      }
      proposedSyllabus = updatedSyllabus
      messages = [
        ...messages,
        {
          id: `ai-rev-${Date.now() + 1}`,
          role: 'assistant',
          steps: [{ label: 'Memperbarui rencana pembelajaran sesuai masukan...', status: 'done' }],
          text: `Rencana pembelajaran untuk **${targetFieldName}** telah disesuaikan dengan catatan tambahan: *"${clean}"*.`,
          syllabus: updatedSyllabus
        }
      ]
    } else {
      messages = [
        ...messages,
        {
          id: `ai-reply-${Date.now() + 1}`,
          role: 'assistant',
          steps: [{ label: 'Memproses konteks tambahan...', status: 'done' }],
          text: `Konteks tambahan *"${clean}"* telah dicatat untuk bidang **${targetFieldName || 'baru'}**. Silakan lanjutkan memilih opsi di bawah atau konfirmasi pembuatan bidang.`
        }
      ]
    }

    scrollToBottom()
  }

  async function handleFinalizeField() {
    if (!targetFieldName || isSubmitting) return
    await onConfirmCreateField({
      fieldName: targetFieldName,
      model: selectedModel,
      thinkingLevel: selectedThinking,
      syllabus: proposedSyllabus
    })
  }

  $effect(() => {
    if (initialPrompt && messages.length === 0) {
      startFieldSession(initialPrompt)
    }
  })
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  onclick={() => {
    isModelDropdownOpen = false
    isThinkingDropdownOpen = false
  }}
  class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden relative select-text"
>
  <!-- Top Sub-Header Bar -->
  <div
    class="h-10 px-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/60 flex items-center justify-between shrink-0 select-none"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <button
        type="button"
        onclick={onBackToGraph}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </button>

      <div class="h-3.5 w-[1px] bg-[var(--border-color)]"></div>

      <div class="flex items-center gap-2 min-w-0">
        <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
        <span class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
          {chatMode === 'topic-assistant' ? 'Diskusi Topik dengan AI' : 'Pembuatan Bidang dengan AI'}
        </span>
        {#if targetFieldName}
          <span
            class="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] truncate max-w-[260px]"
          >
            {targetFieldName}
          </span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-2">
      {#if chatMode === 'create-field' && targetFieldName && sessionStage !== 'plan-ready'}
        <button
          type="button"
          onclick={handleFinalizeField}
          disabled={isSubmitting}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-blue)]/50 transition-colors"
          title="Langsung buat bidang dengan konfigurasi standar"
        >
          <span>Lewati & Buat Bidang</span>
          <ArrowUpRight class="w-3 h-3" />
        </button>
      {/if}
    </div>
  </div>

  <!-- Main Scrollable Conversation Feed -->
  <div
    bind:this={chatScrollContainer}
    class="flex-1 overflow-y-auto px-6 py-6"
  >
    <div class="max-w-[680px] mx-auto flex flex-col gap-5">
      {#each messages as msg (msg.id)}
        {#if msg.role === 'user'}
          <!-- User Prompt Bubble -->
          <div class="flex flex-col items-end">
            {#if msg.badge}
              <span class="text-[10px] font-mono text-[var(--text-muted)] mb-1 px-1">
                {msg.badge}
              </span>
            {/if}
            <div
              class="max-w-[82%] min-w-[220px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] shadow-sm leading-relaxed"
            >
              {msg.text}
            </div>
          </div>
        {:else}
          <!-- AI Assistant Response & Reasoning Activity Steps -->
          <div class="flex flex-col items-start gap-2.5">
            {#if Array.isArray(msg.steps) && msg.steps.length > 0}
              <div class="flex flex-col gap-1.5 pl-1">
                {#each msg.steps as step, sIdx (sIdx)}
                  <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                    {#if step.status === 'loading'}
                      <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                    {:else}
                      <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                    {/if}
                    <span>{step.label}</span>
                  </div>
                {/each}
              </div>
            {/if}

            {#if msg.text}
              <div
                class="w-full rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-secondary)]/70 px-4 py-3 text-xs font-sans text-[var(--text-primary)] leading-relaxed"
              >
                {@html msg.text
                  .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-[var(--text-primary)]">$1</strong>')
                  .replace(/\*(.+?)\*/g, '<em class="italic text-[var(--accent-blue)]">$1</em>')}
              </div>
            {/if}

            <!-- Rencana Pembelajaran / Silabus Card saat tahap Probing selesai -->
            {#if msg.syllabus}
              <div
                class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-lg flex flex-col gap-3.5"
              >
                <div class="flex items-start justify-between gap-3 border-b border-[var(--border-color)]/70 pb-3">
                  <div>
                    <div class="flex items-center gap-2">
                      <Layers class="w-4 h-4 text-[var(--accent-blue)]" />
                      <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
                        Rencana Bidang: {msg.syllabus.fieldName}
                      </h3>
                    </div>
                    <p class="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                      {msg.syllabus.seConnection}
                    </p>
                  </div>
                  <span
                    class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-green)]/15 text-[var(--accent-green)] border border-[var(--accent-green)]/30 shrink-0"
                  >
                    Siap Dibuat
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div class="rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)]/60 px-3 py-2">
                    <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                      Fokus & Preferensi
                    </span>
                    <span class="text-[var(--text-primary)] font-medium mt-0.5 block">
                      {msg.syllabus.focusSummary}
                    </span>
                  </div>
                  <div class="rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)]/60 px-3 py-2">
                    <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                      Titik Awal Pembelajaran
                    </span>
                    <span class="text-[var(--text-primary)] font-medium mt-0.5 block">
                      {msg.syllabus.baselineSummary}
                    </span>
                  </div>
                </div>

                <div class="space-y-2">
                  <div class="text-[11px] font-mono text-[var(--text-secondary)]">
                    Klaster Node Catatan Awal yang Akan Disiapkan:
                  </div>
                  <div class="grid grid-cols-1 gap-2">
                    {#each msg.syllabus.modules as mod, mIdx (mIdx)}
                      <div
                        class="rounded-lg border border-[var(--border-color)]/70 bg-[var(--bg-primary)]/70 px-3.5 py-2.5 flex items-start justify-between gap-3"
                      >
                        <div class="min-w-0">
                          <div class="flex items-center gap-2">
                            <span class="text-[11px] font-mono text-[var(--accent-blue)]">
                              0{mIdx + 1}
                            </span>
                            <span class="text-xs font-sans font-medium text-[var(--text-primary)]">
                              {mod.title}
                            </span>
                          </div>
                          <p class="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                            {mod.description}
                          </p>
                        </div>
                        <span
                          class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)] shrink-0"
                        >
                          {mod.level}
                        </span>
                      </div>
                    {/each}
                  </div>
                </div>

                <div class="pt-1 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onclick={handleFinalizeField}
                    disabled={isSubmitting}
                    class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shadow-sm"
                  >
                    <span>{isSubmitting ? 'Membuat Bidang...' : 'Konfirmasi & Buat Bidang di Graf'}</span>
                    <ArrowUpRight class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            {/if}
          </div>
        {/if}
      {/each}
    </div>
  </div>

  <!-- Bottom Interactive Area -->
  <div class="w-full max-w-[680px] mx-auto px-6 pb-5 pt-2 shrink-0 select-none">
    {#if activeQuestion}
      <!-- Interactive Question / Probing Card -->
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md p-4 shadow-2xl flex flex-col gap-2.5"
      >
        <div class="flex items-center justify-between gap-2 mb-0.5">
          <span class="text-xs font-mono font-medium text-[var(--text-primary)] leading-snug">
            {activeQuestion.prompt}
          </span>
          {#if activeQuestion.badge}
            <span
              class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] shrink-0"
            >
              {activeQuestion.badge}
            </span>
          {/if}
        </div>

        <!-- Daftar Opsi A / B / C -->
        <div class="flex flex-col gap-2">
          {#each activeQuestion.options as opt (opt.key)}
            <button
              type="button"
              onclick={() => handleSelectOption(opt)}
              class="group w-full text-left rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 px-3.5 py-2.5 transition-all flex items-start gap-3 focus:outline-none focus:border-[var(--accent-blue)]"
            >
              <span
                class="w-5 h-5 rounded text-[11px] font-mono font-semibold flex items-center justify-center bg-[var(--bg-secondary)] text-[var(--text-secondary)] group-hover:bg-[var(--accent-blue)] group-hover:text-[#21252B] transition-colors shrink-0 mt-0.5"
              >
                {opt.key}
              </span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-mono font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors">
                  {opt.title}
                </div>
                {#if opt.description}
                  <div class="text-[11px] font-sans text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {opt.description}
                  </div>
                {/if}
              </div>
            </button>
          {/each}

          {#if activeQuestion.showIDontKnow}
            <button
              type="button"
              onclick={handleSelectIDontKnow}
              class="w-full text-left rounded-lg border border-dashed border-[var(--border-color)] bg-transparent hover:bg-[var(--bg-surface)]/60 px-3.5 py-2 transition-colors flex items-center justify-between text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>Saya belum tahu bagian ini</span>
              <span class="text-[10px] font-sans text-[var(--text-muted)]">Identifikasi sebagai fokus dasar</span>
            </button>
          {/if}
        </div>

        <!-- Input "Tulis pilihan custom.." -->
        {#if activeQuestion.allowCustom}
          <form onsubmit={handleCustomAnswerSubmit} class="mt-0.5">
            <div
              class="h-10 flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-3.5 focus-within:border-[var(--accent-blue)] transition-colors"
            >
              <input
                type="text"
                bind:value={customAnswerInput}
                placeholder={activeQuestion.customPlaceholder || 'Tulis pilihan custom..'}
                class="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              {#if customAnswerInput.trim()}
                <button
                  type="submit"
                  class="inline-flex items-center gap-1 px-2.5 h-6 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity shrink-0"
                >
                  <span>Kirim</span>
                  <CornerDownLeft class="w-3 h-3" />
                </button>
              {/if}
            </div>
          </form>
        {/if}
      </div>
    {:else}
      <!-- Bottom Input Bar (tinggi tetap h-11 baik saat kosong maupun ada teks) -->
      <form onsubmit={handleFollowUpSubmit}>
        <div
          class="h-11 flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md px-4 shadow-2xl focus-within:border-[var(--accent-blue)] transition-colors"
        >
          <Sparkles class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
          <input
            type="text"
            bind:value={followUpInput}
            disabled={isSubmitting}
            placeholder={chatMode === 'topic-assistant'
              ? `Tanyakan tentang ${targetFieldName} atau minta saran materi...`
              : sessionStage === 'plan-ready'
                ? 'Tulis revisi rencana belajar atau pertanyaan tambahan...'
                : 'Buat Bidang yang ingin dipelajari'}
            class="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          {#if followUpInput.trim()}
            <button
              type="submit"
              disabled={isSubmitting}
              class="inline-flex items-center gap-1 px-2.5 h-7 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
            >
              <span>Kirim</span>
              <ArrowUpRight class="w-3.5 h-3.5" />
            </button>
          {/if}
        </div>
      </form>
    {/if}

    <!-- Baris Bawah Kanan: Pilihan Model AI (cukup nama model saja) & Level Thinking -->
    <div class="flex items-center justify-end gap-4 mt-1.5 px-1.5 text-xs font-mono text-[var(--text-secondary)]">
      <!-- Selector Model AI -->
      <div
        class="relative"
        onclick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onclick={() => {
            isModelDropdownOpen = !isModelDropdownOpen
            isThinkingDropdownOpen = false
          }}
          class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        >
          <span>{selectedModel}</span>
          <ChevronDown class="w-3 h-3 opacity-70" />
        </button>

        {#if isModelDropdownOpen}
          <div
            class="absolute right-0 bottom-full mb-2 w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Pilih Model AI
            </div>
            {#each aiModels as modelName (modelName)}
              <button
                type="button"
                onclick={() => {
                  selectedModel = modelName
                  isModelDropdownOpen = false
                }}
                class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedModel ===
                modelName
                  ? 'text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--text-primary)]'}"
              >
                <span>{modelName}</span>
                {#if selectedModel === modelName}
                  <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                {/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Selector Level Thinking -->
      <div
        class="relative"
        onclick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onclick={() => {
            isThinkingDropdownOpen = !isThinkingDropdownOpen
            isModelDropdownOpen = false
          }}
          class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        >
          <span>{selectedThinking}</span>
          <ChevronDown class="w-3 h-3 opacity-70" />
        </button>

        {#if isThinkingDropdownOpen}
          <div
            class="absolute right-0 bottom-full mb-2 w-36 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
          >
            <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Thinking Level
            </div>
            {#each thinkingLevels as lvl (lvl)}
              <button
                type="button"
                onclick={() => {
                  selectedThinking = lvl
                  isThinkingDropdownOpen = false
                }}
                class="w-full px-3 py-1.5 text-left text-xs font-mono flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors {selectedThinking ===
                lvl
                  ? 'text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--text-primary)]'}"
              >
                <span>{lvl}</span>
                {#if selectedThinking === lvl}
                  <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                {/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>

<script>
  import { onMount, tick } from 'svelte'
  import MarkdownIt from 'markdown-it'
  import {
    Sparkles,
    ChevronDown,
    Check,
    ArrowLeft,
    ArrowUpRight,
    Loader2,
    CheckCircle2,
    AlertCircle,
    Layers,
    CornerDownLeft,
    Settings,
    RotateCcw,
    Link2,
    FolderOpen,
    X
  } from 'lucide-svelte'

  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true
  })

  // Pastikan tautan eksternal terbuka dengan target _blank agar ditangani shell.openExternal
  const defaultLinkOpen =
    md.renderer.rules.link_open ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const targetIdx = tokens[idx].attrIndex('target')
    if (targetIdx < 0) tokens[idx].attrPush(['target', '_blank'])
    else tokens[idx].attrs[targetIdx][1] = '_blank'

    const relIdx = tokens[idx].attrIndex('rel')
    if (relIdx < 0) tokens[idx].attrPush(['rel', 'noopener noreferrer'])
    else tokens[idx].attrs[relIdx][1] = 'noopener noreferrer'

    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  function renderMarkdown(text) {
    if (!text) return ''
    return md.render(String(text))
  }

  let {
    workspacePath = '',
    backLabel = 'Kembali ke Graf',
    selectedModel = $bindable('Gemini 3.8 Flash'),
    selectedThinking = $bindable('Medium'),
    aiModels = [],
    thinkingLevels = ['Low', 'Medium', 'High'],
    onRefreshModels = () => {},
    onBackToGraph = () => {},
    onOpenAiSettings = () => {},
    onWorkspaceDataUpdated = () => {},
    onOpenTopicPage = () => {}
  } = $props()

  let chatScrollContainer = $state(null)
  let followUpInput = $state('')
  let customAnswerInput = $state('')
  let isModelDropdownOpen = $state(false)
  let isThinkingDropdownOpen = $state(false)

  // State thread persisten yang tersinkronisasi dengan proses utama Electron
  let activeThread = $state(null)
  let isLoadingThread = $state(false)
  let isThinking = $state(false)
  let isConfirmingPlan = $state(false)
  let inFlightSteps = $state([])
  let optimisticUserMsg = $state(null)
  let activeError = $state(null)
  let isLinkedFromCreation = $state(false)

  let messages = $derived(Array.isArray(activeThread?.uiMessages) ? activeThread.uiMessages : [])
  let pendingQuestion = $derived(!isThinking ? activeThread?.pendingQuestion || null : null)
  let linkedTopicName = $derived(activeThread?.topicName || null)
  let displayTitle = $derived(
    linkedTopicName || activeThread?.proposedPlan?.fieldName || activeThread?.title || ''
  )
  let isBusy = $derived(isLoadingThread || isThinking || isConfirmingPlan)

  function getMasteryBadgeClass(mastery) {
    const m = String(mastery || '').toUpperCase()
    if (m === 'MAHIR') return 'text-[var(--accent-green)] border-[var(--accent-green)]/30 bg-[var(--accent-green)]/10'
    if (m === 'MENENGAH') return 'text-[var(--accent-yellow)] border-[var(--accent-yellow)]/30 bg-[var(--accent-yellow)]/10'
    if (m === 'PEMULA') return 'text-[var(--accent-blue)] border-[var(--accent-blue)]/30 bg-[var(--accent-blue)]/10'
    return 'text-[var(--text-secondary)] border-[var(--border-color)] bg-[var(--bg-surface)]'
  }

  async function scrollToBottom(smooth = true) {
    await tick()
    if (chatScrollContainer) {
      chatScrollContainer.scrollTo({
        top: chatScrollContainer.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto'
      })
    }
  }

  function applyAiResponse(res, fallbackErrorText) {
    optimisticUserMsg = null
    inFlightSteps = []

    if (res?.thread) {
      activeThread = res.thread
    }

    if (res?.ok === false) {
      activeError = res.error || {
        code: 'AI_ERROR',
        provider: selectedModel,
        message: fallbackErrorText || 'Gagal memproses permintaan AI.',
        needsSettings: false
      }
    } else {
      activeError = null
    }

    if (res?.workspaceUpdated && res?.workspaceData) {
      onWorkspaceDataUpdated({
        workspaceData: res.workspaceData,
        linkedTopic: res.linkedTopic || res.thread?.topicName || null,
        notifyTitle: res.linkedTopic
          ? `Topik "${res.linkedTopic}" diperbarui`
          : 'Workspace diperbarui oleh AI',
        notifySubtitle: res.linkedTopic
          ? 'Graf pengetahuan dan pohon folder telah disinkronkan.'
          : 'Perubahan catatan telah disimpan ke workspace.'
      })
    }

    scrollToBottom()
  }

  export async function startNewFieldThread(promptText) {
    const cleanPrompt = String(promptText || '').trim()
    if (!cleanPrompt || !workspacePath) return

    activeError = null
    inFlightSteps = []
    optimisticUserMsg = null
    customAnswerInput = ''
    followUpInput = ''
    isLinkedFromCreation = false
    isLoadingThread = true

    try {
      const created = await window.api?.ai?.createThread({
        workspacePath,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        initialTitle: cleanPrompt.slice(0, 64)
      })
      activeThread = created
    } catch (err) {
      activeError = {
        code: 'THREAD_CREATE_ERROR',
        provider: '',
        message: err?.message || 'Gagal menginisialisasi sesi percakapan baru.',
        needsSettings: false
      }
      isLoadingThread = false
      return
    } finally {
      isLoadingThread = false
    }

    await dispatchUserMessage(cleanPrompt)
  }

  export async function openLinkedTopicThread(topicName, fieldNodes = []) {
    const cleanName = String(topicName || '').trim()
    if (!cleanName || !workspacePath) return

    activeError = null
    inFlightSteps = []
    optimisticUserMsg = null
    customAnswerInput = ''
    followUpInput = ''
    isLoadingThread = true

    try {
      const res = await window.api?.ai?.getTopicThread({
        workspacePath,
        topicName: cleanName,
        model: selectedModel,
        thinkingLevel: selectedThinking,
        fieldNodes
      })
      if (res?.thread) {
        activeThread = res.thread
        isLinkedFromCreation = Boolean(res.isLinkedFromCreation)
      }
    } catch (err) {
      activeError = {
        code: 'THREAD_LOAD_ERROR',
        provider: '',
        message: err?.message || `Gagal memuat riwayat percakapan untuk topik "${cleanName}".`,
        needsSettings: false
      }
    } finally {
      isLoadingThread = false
      await scrollToBottom(false)
    }
  }

  async function dispatchUserMessage(cleanText) {
    if (!cleanText || !workspacePath || isBusy) return

    activeError = null
    inFlightSteps = []
    isThinking = true

    const lastExisting = messages[messages.length - 1]
    const alreadyDisplayed = lastExisting && lastExisting.role === 'user' && lastExisting.text === cleanText
    if (!alreadyDisplayed) {
      optimisticUserMsg = {
        id: `optimistic-${Date.now()}`,
        role: 'user',
        text: cleanText
      }
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.sendMessage({
        workspacePath,
        threadId: activeThread?.id || null,
        topicName: activeThread?.topicName || null,
        messageText: cleanText,
        model: selectedModel,
        thinkingLevel: selectedThinking
      })
      applyAiResponse(res, 'Tidak dapat memproses pesan ke layanan AI.')
    } catch (err) {
      optimisticUserMsg = null
      inFlightSteps = []
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat menghubungi layanan AI.',
        needsSettings: true,
        retryPayload: { type: 'message', text: cleanText }
      }
    } finally {
      isThinking = false
      await scrollToBottom()
    }
  }

  async function submitQuestionResponse(answerText, answerKey, toolCallIdOverride = null) {
    const currentQ = activeThread?.pendingQuestion
    const targetToolCallId = toolCallIdOverride || currentQ?.toolCallId
    if (!activeThread?.id || !answerText || isBusy) return

    activeError = null
    inFlightSteps = []
    isThinking = true
    optimisticUserMsg = {
      id: `optimistic-ans-${Date.now()}`,
      role: 'user',
      badge: currentQ?.badge || 'Jawaban',
      text: answerText
    }
    await scrollToBottom()

    try {
      const res = await window.api?.ai?.answerQuestion({
        workspacePath,
        threadId: activeThread.id,
        toolCallId: targetToolCallId,
        answerText,
        answerKey,
        model: selectedModel,
        thinkingLevel: selectedThinking
      })
      applyAiResponse(res, 'Tidak dapat memproses jawaban ke layanan AI.')
    } catch (err) {
      optimisticUserMsg = null
      inFlightSteps = []
      activeError = {
        code: 'IPC_ERROR',
        provider: selectedModel,
        message: err?.message || 'Terjadi kendala saat mengirim jawaban ke layanan AI.',
        needsSettings: true,
        retryPayload: {
          type: 'answer',
          toolCallId: targetToolCallId,
          answerText,
          answerKey
        }
      }
    } finally {
      isThinking = false
      await scrollToBottom()
    }
  }

  function handleSelectOption(option) {
    if (!pendingQuestion || isBusy) return
    const label = option.description
      ? `${option.key}. ${option.title}`
      : `${option.key}. ${option.title}`
    submitQuestionResponse(label, option.key)
  }

  function handleSelectIDontKnow() {
    if (!pendingQuestion || isBusy) return
    submitQuestionResponse('Saya belum tahu bagian ini', 'idontknow')
  }

  function handleCustomAnswerSubmit(e) {
    e?.preventDefault()
    const clean = customAnswerInput.trim()
    if (!clean || !pendingQuestion || isBusy) return
    customAnswerInput = ''
    submitQuestionResponse(clean, 'custom')
  }

  async function handleFollowUpSubmit(e) {
    e?.preventDefault()
    const clean = followUpInput.trim()
    if (!clean || isBusy) return
    followUpInput = ''

    if (!activeThread) {
      await startNewFieldThread(clean)
      return
    }

    await dispatchUserMessage(clean)
  }

  async function handleConfirmTopicPlan(fieldNameOverride = '') {
    if (!activeThread?.id || !workspacePath || isBusy) return

    activeError = null
    isConfirmingPlan = true
    try {
      const res = await window.api?.ai?.confirmTopicPlan({
        workspacePath,
        threadId: activeThread.id,
        fieldNameOverride,
        model: selectedModel,
        thinkingLevel: selectedThinking
      })
      if (res?.thread) {
        activeThread = res.thread
      }
      if (res?.workspaceData) {
        onWorkspaceDataUpdated({
          workspaceData: res.workspaceData,
          linkedTopic: res.createdField,
          notifyTitle: `Bidang "${res.createdField}" dibuat`,
          notifySubtitle: 'Topik ditambahkan ke Graph View dan tersambung dengan thread chat ini.'
        })
      }
      await scrollToBottom()
    } catch (err) {
      activeError = {
        code: 'CONFIRM_ERROR',
        provider: '',
        message: err?.message || 'Gagal membuat bidang dari rencana pembelajaran.',
        needsSettings: false
      }
    } finally {
      isConfirmingPlan = false
    }
  }

  async function handleRetry() {
    const payload = activeError?.retryPayload
    if (!payload || isBusy) return
    activeError = null
    if (payload.type === 'answer') {
      await submitQuestionResponse(payload.answerText, payload.answerKey, payload.toolCallId)
    } else if (payload.type === 'message' && payload.text) {
      await dispatchUserMessage(payload.text)
    }
  }

  onMount(() => {
    const unsubProgress = window.api?.ai?.onProgress?.((payload) => {
      if (!payload) return
      if (activeThread?.id && payload.threadId === activeThread.id) {
        inFlightSteps = Array.isArray(payload.steps) ? payload.steps : []
        scrollToBottom()
      }
    })

    return () => {
      unsubProgress?.()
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
    class="h-10 px-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/60 flex items-center justify-between gap-3 shrink-0 select-none"
  >
    <div class="flex items-center gap-2.5 min-w-0">
      <button
        type="button"
        onclick={onBackToGraph}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </button>

      <div class="h-3.5 w-[1px] bg-[var(--border-color)] shrink-0"></div>

      <div class="flex items-center gap-2 min-w-0">
        <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
        <span class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
          {linkedTopicName ? 'Chat AI Topik' : 'Pembuatan Bidang dengan AI'}
        </span>
        {#if displayTitle}
          <span
            class="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] truncate max-w-[240px]"
          >
            {displayTitle}
          </span>
        {/if}
        {#if linkedTopicName && isLinkedFromCreation}
          <span
            class="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-green)]/12 text-[var(--accent-green)] border border-[var(--accent-green)]/25 shrink-0"
            title="Riwayat percakapan ini tersambung langsung dari sesi pembentukan topik"
          >
            <Link2 class="w-3 h-3" />
            <span>Tersambung</span>
          </span>
        {/if}
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      {#if linkedTopicName}
        <button
          type="button"
          onclick={() => onOpenTopicPage(linkedTopicName)}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent-blue)]/60 hover:text-[var(--accent-blue)] transition-colors"
        >
          <FolderOpen class="w-3.5 h-3.5" />
          <span>Halaman Topik</span>
        </button>
      {:else if activeThread?.proposedPlan?.fieldName}
        <button
          type="button"
          onclick={() => handleConfirmTopicPlan(activeThread.proposedPlan.fieldName)}
          disabled={isBusy}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <span>{isConfirmingPlan ? 'Membuat Bidang...' : 'Buat Bidang di Graf'}</span>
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
    <div class="max-w-[700px] mx-auto flex flex-col gap-5">
      {#if isLoadingThread}
        <div class="py-12 flex items-center justify-center gap-2.5 text-xs font-mono text-[var(--text-secondary)]">
          <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
          <span>Memuat riwayat percakapan...</span>
        </div>
      {:else}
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
                class="max-w-[82%] min-w-[180px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap"
              >
                {msg.text}
              </div>
            </div>
          {:else}
            <!-- AI Assistant Response & Tool Activity Steps -->
            <div class="flex flex-col items-start gap-2.5">
              {#if Array.isArray(msg.steps) && msg.steps.length > 0}
                <div class="flex flex-col gap-1.5 pl-1">
                  {#each msg.steps as step, sIdx (step.id || sIdx)}
                    <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                      {#if step.status === 'loading'}
                        <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                      {:else if step.status === 'error'}
                        <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
                      {:else}
                        <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                      {/if}
                      <span>{step.label}</span>
                      {#if step.detail}
                        <span class="text-[10px] text-[var(--text-muted)]">· {step.detail}</span>
                      {/if}
                    </div>
                  {/each}
                </div>
              {/if}

              {#if msg.text}
                <div
                  class="ai-markdown w-full rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-secondary)]/70 px-4 py-3 text-xs font-sans text-[var(--text-primary)] leading-relaxed"
                >
                  {@html renderMarkdown(msg.text)}
                </div>
              {/if}

              <!-- Rencana Pembelajaran / Silabus Card dari function call propose_topic_plan -->
              {#if msg.syllabus}
                <div
                  class="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-lg flex flex-col gap-3.5"
                >
                  <div class="flex items-start justify-between gap-3 border-b border-[var(--border-color)]/70 pb-3">
                    <div>
                      <div class="flex items-center gap-2">
                        <Layers class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
                        <h3 class="text-sm font-sans font-semibold text-[var(--text-primary)]">
                          Rencana Bidang: {msg.syllabus.fieldName}
                        </h3>
                      </div>
                      {#if msg.syllabus.seConnection}
                        <p class="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                          {msg.syllabus.seConnection}
                        </p>
                      {/if}
                    </div>
                    {#if linkedTopicName}
                      <span
                        class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-green)]/15 text-[var(--accent-green)] border border-[var(--accent-green)]/30 shrink-0"
                      >
                        Sudah Dibuat
                      </span>
                    {:else}
                      <span
                        class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/30 shrink-0"
                      >
                        Siap Dikonfirmasi
                      </span>
                    {/if}
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div class="rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)]/60 px-3 py-2">
                      <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                        Fokus & Preferensi
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {msg.syllabus.focusSummary || 'Keseimbangan Teori & Implementasi SE'}
                      </span>
                    </div>
                    <div class="rounded-lg bg-[var(--bg-secondary)]/80 border border-[var(--border-color)]/60 px-3 py-2">
                      <span class="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] block">
                        Pemetaan Pemahaman Awal
                      </span>
                      <span class="text-[var(--text-primary)] font-medium mt-0.5 block leading-snug">
                        {msg.syllabus.baselineSummary || 'Pemetaan bertahap dari fondasi hingga lanjutan'}
                      </span>
                    </div>
                  </div>

                  {#if Array.isArray(msg.syllabus.modules) && msg.syllabus.modules.length > 0}
                    <div class="space-y-2">
                      <div class="text-[11px] font-mono text-[var(--text-secondary)]">
                        Klaster Node Catatan Awal ({msg.syllabus.modules.length} node):
                      </div>
                      <div class="grid grid-cols-1 gap-2">
                        {#each msg.syllabus.modules as mod, mIdx (mIdx)}
                          <div
                            class="rounded-lg border border-[var(--border-color)]/70 bg-[var(--bg-primary)]/70 px-3.5 py-2.5 flex items-start justify-between gap-3"
                          >
                            <div class="min-w-0">
                              <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-[11px] font-mono text-[var(--accent-blue)]">
                                  {String(mIdx + 1).padStart(2, '0')}
                                </span>
                                <span class="text-xs font-sans font-medium text-[var(--text-primary)]">
                                  {mod.title}
                                </span>
                              </div>
                              {#if mod.description}
                                <p class="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                                  {mod.description}
                                </p>
                              {/if}
                            </div>
                            <div class="flex flex-col items-end gap-1 shrink-0">
                              {#if mod.level}
                                <span
                                  class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-color)]"
                                >
                                  {mod.level}
                                </span>
                              {/if}
                              {#if mod.mastery}
                                <span
                                  class="text-[9px] font-mono px-1.5 py-0.5 rounded border {getMasteryBadgeClass(mod.mastery)}"
                                >
                                  {mod.mastery}
                                </span>
                              {/if}
                            </div>
                          </div>
                        {/each}
                      </div>
                    </div>
                  {/if}

                  <div class="pt-1 flex items-center justify-end gap-2.5">
                    {#if linkedTopicName}
                      <button
                        type="button"
                        onclick={() => onOpenTopicPage(linkedTopicName)}
                        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-sans font-medium border border-[var(--accent-blue)]/50 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20 transition-colors"
                      >
                        <FolderOpen class="w-3.5 h-3.5" />
                        <span>Buka Halaman Topik</span>
                      </button>
                    {:else}
                      <button
                        type="button"
                        onclick={() => handleConfirmTopicPlan(msg.syllabus.fieldName)}
                        disabled={isBusy}
                        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shadow-sm"
                      >
                        <span>{isConfirmingPlan ? 'Membuat Bidang...' : 'Konfirmasi & Buat Bidang di Graf'}</span>
                        <ArrowUpRight class="w-3.5 h-3.5" />
                      </button>
                    {/if}
                  </div>
                </div>
              {/if}

              <!-- Banner Konfirmasi saat Topik Berhasil Dibuat & Ditautkan -->
              {#if msg.createdTopicName}
                <div
                  class="w-full rounded-xl border border-[var(--accent-green)]/35 bg-[var(--accent-green)]/10 px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-primary)] min-w-0">
                    <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)] shrink-0" />
                    <span class="truncate">
                      Topik <strong class="font-semibold">{msg.createdTopicName}</strong> tersambung dengan thread percakapan ini.
                    </span>
                  </div>
                  <button
                    type="button"
                    onclick={() => onOpenTopicPage(msg.createdTopicName)}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-green)] text-[#21252B] hover:opacity-90 transition-opacity shrink-0"
                  >
                    <span>Buka Topik</span>
                    <ArrowUpRight class="w-3 h-3" />
                  </button>
                </div>
              {/if}
            </div>
          {/if}
        {/each}

        <!-- Optimistic User Message (ditampilkan segera sebelum IPC selesai) -->
        {#if optimisticUserMsg}
          <div class="flex flex-col items-end">
            {#if optimisticUserMsg.badge}
              <span class="text-[10px] font-mono text-[var(--text-muted)] mb-1 px-1">
                {optimisticUserMsg.badge}
              </span>
            {/if}
            <div
              class="max-w-[82%] min-w-[180px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-mono text-[var(--text-primary)] shadow-sm leading-relaxed whitespace-pre-wrap"
            >
              {optimisticUserMsg.text}
            </div>
          </div>
        {/if}

        <!-- Live Activity Steps & Function Calling Indicator -->
        {#if isThinking}
          <div class="flex flex-col items-start gap-1.5 pl-1">
            {#if inFlightSteps.length > 0}
              {#each inFlightSteps as step (step.id)}
                <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                  {#if step.status === 'loading'}
                    <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                  {:else if step.status === 'error'}
                    <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
                  {:else}
                    <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                  {/if}
                  <span>{step.label}</span>
                  {#if step.detail}
                    <span class="text-[10px] text-[var(--text-muted)]">· {step.detail}</span>
                  {/if}
                </div>
              {/each}
            {:else}
              <div class="flex items-center gap-2 text-xs font-mono text-[var(--text-secondary)]">
                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
                <span>Memproses dengan {selectedModel}...</span>
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  </div>

  <!-- Bottom Interactive Area -->
  <div class="w-full max-w-[700px] mx-auto px-6 pb-5 pt-2 shrink-0 select-none flex flex-col gap-2.5">
    <!-- Transparent Error Banner (Zero-Fallback Policy) -->
    {#if activeError}
      <div
        role="alert"
        class="rounded-xl border border-[var(--accent-red)]/45 bg-[var(--accent-red)]/10 px-4 py-3 flex flex-col gap-2.5 shadow-lg select-text"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-start gap-2.5 min-w-0">
            <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                  {activeError.isRateLimit
                    ? 'Batas Penggunaan AI Tercapai'
                    : activeError.needsSettings
                      ? 'Konfigurasi Layanan AI Diperlukan'
                      : 'Layanan AI Tidak Dapat Merespons'}
                </span>
                {#if activeError.provider}
                  <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    {activeError.provider}
                  </span>
                {/if}
              </div>
              <p class="text-xs font-sans text-[var(--text-secondary)] mt-1 leading-relaxed">
                {activeError.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onclick={() => (activeError = null)}
            class="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors shrink-0"
            aria-label="Tutup pesan galat"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div class="flex items-center gap-2 pl-6">
          {#if activeError.needsSettings}
            <button
              type="button"
              onclick={onOpenAiSettings}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 transition-opacity"
            >
              <Settings class="w-3.5 h-3.5" />
              <span>Buka Setelan AI</span>
            </button>
          {/if}
          {#if activeError.retryPayload}
            <button
              type="button"
              onclick={handleRetry}
              disabled={isBusy}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          {/if}
        </div>
      </div>
    {/if}

    {#if pendingQuestion}
      <!-- Interactive Question / Probing Card dari function call ask_user_question -->
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md p-4 shadow-2xl flex flex-col gap-2.5"
      >
        <div class="flex items-start justify-between gap-2 mb-0.5">
          <span class="text-xs font-mono font-medium text-[var(--text-primary)] leading-snug">
            {pendingQuestion.prompt}
          </span>
          {#if pendingQuestion.badge}
            <span
              class="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] shrink-0"
            >
              {pendingQuestion.badge}
            </span>
          {/if}
        </div>

        <!-- Daftar Opsi A / B / C / D -->
        {#if Array.isArray(pendingQuestion.options) && pendingQuestion.options.length > 0}
          <div class="flex flex-col gap-2">
            {#each pendingQuestion.options as opt (opt.key)}
              <button
                type="button"
                onclick={() => handleSelectOption(opt)}
                disabled={isBusy}
                class="group w-full text-left rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 px-3.5 py-2.5 transition-all flex items-start gap-3 focus:outline-none focus:border-[var(--accent-blue)] disabled:opacity-50"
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

            {#if pendingQuestion.showIDontKnow}
              <button
                type="button"
                onclick={handleSelectIDontKnow}
                disabled={isBusy}
                class="w-full text-left rounded-lg border border-dashed border-[var(--border-color)] bg-transparent hover:bg-[var(--bg-surface)]/60 px-3.5 py-2 transition-colors flex items-center justify-between text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <span>Saya belum tahu bagian ini</span>
                <span class="text-[10px] font-sans text-[var(--text-muted)]">Identifikasi sebagai fokus dasar</span>
              </button>
            {/if}
          </div>
        {/if}

        <!-- Input "Tulis pilihan custom.." -->
        {#if pendingQuestion.allowCustom}
          <form onsubmit={handleCustomAnswerSubmit} class="mt-0.5">
            <div
              class="h-10 flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-3.5 focus-within:border-[var(--accent-blue)] transition-colors"
            >
              <input
                type="text"
                bind:value={customAnswerInput}
                disabled={isBusy}
                placeholder={pendingQuestion.customPlaceholder || 'Tulis pilihan custom..'}
                class="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              {#if customAnswerInput.trim()}
                <button
                  type="submit"
                  disabled={isBusy}
                  class="inline-flex items-center gap-1 px-2.5 h-6 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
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
      <!-- Bottom Input Bar (tinggi konsisten h-11 baik saat kosong maupun ada teks) -->
      <form onsubmit={handleFollowUpSubmit}>
        <div
          class="h-11 flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur-md px-4 shadow-2xl focus-within:border-[var(--accent-blue)] transition-colors"
        >
          <Sparkles class="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
          <input
            type="text"
            bind:value={followUpInput}
            disabled={isBusy}
            placeholder={linkedTopicName
              ? `Lanjutkan diskusi tentang ${linkedTopicName}...`
              : activeThread?.proposedPlan
                ? 'Tulis revisi rencana belajar atau ketik konfirmasi...'
                : 'Buat Bidang yang ingin dipelajari'}
            class="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          {#if followUpInput.trim()}
            <button
              type="submit"
              disabled={isBusy}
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
    <div class="flex items-center justify-end gap-4 px-1.5 text-xs font-mono text-[var(--text-secondary)]">
      <!-- Selector Model AI -->
      <div
        class="relative"
        onclick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onclick={() => {
            const nextOpen = !isModelDropdownOpen
            isModelDropdownOpen = nextOpen
            isThinkingDropdownOpen = false
            if (nextOpen) onRefreshModels()
          }}
          class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors focus:outline-none"
        >
          <span>{selectedModel}</span>
          <ChevronDown class="w-3 h-3 opacity-70" />
        </button>

        {#if isModelDropdownOpen}
          <div
            class="absolute right-0 bottom-full mb-2 w-56 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-50"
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
                <span class="truncate pr-2" title={modelName}>{modelName}</span>
                {#if selectedModel === modelName}
                  <Check class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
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

<style>
  .ai-markdown :global(p) {
    margin: 0 0 0.5rem 0;
  }
  .ai-markdown :global(p:last-child) {
    margin-bottom: 0;
  }
  .ai-markdown :global(h1),
  .ai-markdown :global(h2),
  .ai-markdown :global(h3) {
    font-weight: 600;
    color: var(--text-primary);
    margin: 0.75rem 0 0.35rem 0;
    line-height: 1.35;
  }
  .ai-markdown :global(h1:first-child),
  .ai-markdown :global(h2:first-child),
  .ai-markdown :global(h3:first-child) {
    margin-top: 0;
  }
  .ai-markdown :global(ul),
  .ai-markdown :global(ol) {
    margin: 0.35rem 0 0.5rem 1.25rem;
    padding: 0;
  }
  .ai-markdown :global(ul) {
    list-style-type: disc;
  }
  .ai-markdown :global(ol) {
    list-style-type: decimal;
  }
  .ai-markdown :global(li) {
    margin-bottom: 0.25rem;
  }
  .ai-markdown :global(strong) {
    font-weight: 600;
    color: var(--text-primary);
  }
  .ai-markdown :global(em) {
    font-style: italic;
    color: var(--accent-blue);
  }
  .ai-markdown :global(code) {
    font-family: var(--font-mono);
    font-size: 0.92em;
    padding: 0.1rem 0.35rem;
    border-radius: 0.25rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    color: var(--accent-blue);
  }
  .ai-markdown :global(pre) {
    margin: 0.5rem 0;
    padding: 0.75rem;
    border-radius: 0.5rem;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    overflow-x: auto;
  }
  .ai-markdown :global(pre code) {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
  }
  .ai-markdown :global(a) {
    color: var(--accent-blue);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .ai-markdown :global(a:hover) {
    opacity: 0.85;
  }
</style>

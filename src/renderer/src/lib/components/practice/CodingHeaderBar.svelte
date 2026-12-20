<script>
  import {
    ArrowLeft,
    CheckCircle2,
    Bug,
    Code2,
    Globe,
    RotateCcw,
    Play,
    Send,
    Lock,
    Loader2,
    Sparkles
  } from 'lucide-svelte'
  import { stripBorderCss } from './practiceUtils.js'
  import PracticeAiControlsBar from './PracticeAiControlsBar.svelte'

  let {
    title = 'Latihan Coding',
    field = '',
    fieldStyle = '',
    difficultyMeta,
    statusMeta,
    codingModeMeta,
    languageModeMeta,
    isDebugging = false,
    isBugGateActive = false,
    isRunning = false,
    isSubmitting = false,
    acpAgents = [],
    selectedExternalAgentId = null,
    selectedModel = '',
    selectedThinking = 'Medium',
    thinkingLevels = ['Low', 'Medium', 'High'],
    externalAgentModelsState = null,
    selectedExternalModel = '',
    selectedExternalThinking = '',
    totalTokensUsed = 0,
    onChooseExternalAgent = () => {},
    onRefreshModels = () => {},
    onFetchExternalAgentModels = () => {},
    onSelectExternalModel = () => {},
    onSelectExternalThinking = () => {},
    onAiDefaultsChanged = () => {},
    onOpenAiSettings = () => {},
    onOpenAcpRegistry = () => {},
    onBack = () => {},
    onReset = () => {},
    onRun = () => {},
    onSubmit = () => {},
    isAiChatOpen = false,
    onToggleAiChat = () => {}
  } = $props()

  let hoveredActionId = $state(null)
</script>

<header
  class="shrink-0 px-6 py-3.5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]"
>
  <div class="flex flex-wrap items-start justify-between gap-4">
    <div class="min-w-0 flex-1">
      <button
        type="button"
        onclick={onBack}
        class="inline-flex items-center gap-1.5 text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        <ArrowLeft class="w-3.5 h-3.5" />
        <span>Katalog</span>
      </button>

      <div class="mt-1.5 flex items-center gap-2 min-w-0">
        {#if statusMeta.key === 'solved'}
          <span title="Selesai" class="inline-flex shrink-0">
            <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
          </span>
        {/if}
        <h1 class="text-base font-semibold text-[var(--text-primary)] truncate">
          {title}
        </h1>
      </div>

      <div class="flex flex-wrap items-center gap-2 mt-1.5">
        {#if field}
          <span
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
            style={stripBorderCss(fieldStyle)}
          >
            {field}
          </span>
        {/if}

        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style={stripBorderCss(difficultyMeta.badgeStyle)}
          title={`${difficultyMeta.label} (Level ${difficultyMeta.level})`}
        >
          <span class="font-sans font-semibold">Level {difficultyMeta.level}</span>
          <span class="opacity-85">· {difficultyMeta.shortLabel}</span>
        </span>

        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
          style={stripBorderCss(codingModeMeta.badgeStyle)}
          title={codingModeMeta.description}
        >
          {#if isDebugging}
            <Bug class="w-3 h-3" />
          {:else}
            <Code2 class="w-3 h-3" />
          {/if}
          <span>{codingModeMeta.label}</span>
        </span>

        {#if languageModeMeta.isFree}
          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
            style={stripBorderCss(languageModeMeta.badgeStyle)}
            title={languageModeMeta.description}
          >
            <Globe class="w-3 h-3" />
            <span>Bahasa Bebas</span>
          </span>
        {/if}

        {#if statusMeta.key !== 'solved'}
          <span
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium {statusMeta.badgeClass}"
          >
            {statusMeta.label}
          </span>
        {/if}
      </div>
    </div>

    <div class="flex flex-col items-end justify-between gap-2 shrink-0">
      <PracticeAiControlsBar
        {acpAgents}
        {selectedExternalAgentId}
        {selectedModel}
        {selectedThinking}
        {thinkingLevels}
        {externalAgentModelsState}
        {selectedExternalModel}
        {selectedExternalThinking}
        {totalTokensUsed}
        {onChooseExternalAgent}
        {onRefreshModels}
        {onFetchExternalAgentModels}
        {onSelectExternalModel}
        {onSelectExternalThinking}
        {onAiDefaultsChanged}
        {onOpenAiSettings}
        {onOpenAcpRegistry}
      />

      <div class="flex items-center gap-2 shrink-0">
        <div class="relative inline-flex">
          <button
            type="button"
            onclick={onReset}
            onmouseenter={() => (hoveredActionId = 'reset')}
            onmouseleave={() => {
              if (hoveredActionId === 'reset') hoveredActionId = null
            }}
            onfocus={() => (hoveredActionId = 'reset')}
            onblur={() => {
              if (hoveredActionId === 'reset') hoveredActionId = null
            }}
            disabled={isRunning || isSubmitting || isBugGateActive}
            aria-label="Reset (Alt+R)"
            class="inline-flex items-center justify-center p-1.5 rounded-lg bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors disabled:opacity-45"
          >
            <RotateCcw class="w-4 h-4" />
          </button>
          {#if hoveredActionId === 'reset'}
            <div
              role="tooltip"
              class="pointer-events-none absolute top-full mt-1.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Alt+R
            </div>
          {/if}
        </div>

        <div class="relative inline-flex">
          <button
            type="button"
            onclick={onRun}
            onmouseenter={() => (hoveredActionId = 'run')}
            onmouseleave={() => {
              if (hoveredActionId === 'run') hoveredActionId = null
            }}
            onfocus={() => (hoveredActionId = 'run')}
            onblur={() => {
              if (hoveredActionId === 'run') hoveredActionId = null
            }}
            disabled={isRunning || isSubmitting}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--accent-green)]/40 bg-[var(--accent-green)]/14 text-[var(--accent-green)] hover:bg-[var(--accent-green)]/22 transition-colors disabled:opacity-45"
          >
            {#if isRunning}
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              <span>Menjalankan...</span>
            {:else}
              <Play class="w-3.5 h-3.5" />
              <span>Jalankan</span>
            {/if}
          </button>
          {#if hoveredActionId === 'run'}
            <div
              role="tooltip"
              class="pointer-events-none absolute top-full mt-1.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Ctrl+Enter
            </div>
          {/if}
        </div>

        <div class="relative inline-flex">
          <button
            type="button"
            onclick={onSubmit}
            onmouseenter={() => (hoveredActionId = 'submit')}
            onmouseleave={() => {
              if (hoveredActionId === 'submit') hoveredActionId = null
            }}
            onfocus={() => (hoveredActionId = 'submit')}
            onblur={() => {
              if (hoveredActionId === 'submit') hoveredActionId = null
            }}
            disabled={isRunning || isSubmitting}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-45
              {isBugGateActive
                ? 'bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                : 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:brightness-110'}"
          >
            {#if isSubmitting}
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              <span>Mengevaluasi...</span>
            {:else if isBugGateActive}
              <Lock class="w-3.5 h-3.5" />
              <span>Identifikasi Dulu</span>
            {:else}
              <Send class="w-3.5 h-3.5" />
              <span>Kirim &amp; Review AI</span>
            {/if}
          </button>
          {#if hoveredActionId === 'submit'}
            <div
              role="tooltip"
              class="pointer-events-none absolute top-full mt-1.5 right-0 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              Ctrl+Shift+Enter
            </div>
          {/if}
        </div>

        <div class="relative inline-flex">
          <button
            type="button"
            onclick={onToggleAiChat}
            onmouseenter={() => (hoveredActionId = 'ai-chat')}
            onmouseleave={() => {
              if (hoveredActionId === 'ai-chat') hoveredActionId = null
            }}
            onfocus={() => (hoveredActionId = 'ai-chat')}
            onblur={() => {
              if (hoveredActionId === 'ai-chat') hoveredActionId = null
            }}
            aria-label={isAiChatOpen ? 'Tutup Chat AI' : 'Buka Chat AI'}
            aria-pressed={isAiChatOpen}
            class="inline-flex items-center justify-center p-1.5 rounded-lg border transition-colors
              {isAiChatOpen
                ? 'bg-[var(--bg-surface)] border-[var(--accent-blue)]/50 text-[var(--accent-blue)]'
                : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <Sparkles class="w-4 h-4" />
          </button>
          {#if hoveredActionId === 'ai-chat'}
            <div
              role="tooltip"
              class="pointer-events-none absolute top-full mt-1.5 right-0 px-2.5 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] shadow-lg whitespace-nowrap z-50"
            >
              {isAiChatOpen ? 'Tutup Chat AI' : 'Buka Chat AI'}
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>
</header>

<script>
  import {
    Brain,
    ChevronRight,
    ArrowUpRight,
    Loader2,
    CheckCircle2,
    AlertCircle,
    Layers,
    ExternalLink,
    ClipboardCheck,
    FileText,
    Folder,
    MapPin,
    ScrollText,
    Code2
  } from 'lucide-svelte'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'
  import { tokenizeMessageWithMentions } from '$lib/chat/chatComposerUtils.js'
  import {
    formatFriendlyToolName,
    renderChatMarkdown,
    renderChatInlineMarkdown,
    getVisibleThoughtSteps,
    getToolStepCount,
    getMsgSyllabuses,
    getMsgCreatedTopics,
    getMsgCreatedPractices
  } from './chatHelpers.js'
  import ChatProbingResultCard from './ChatProbingResultCard.svelte'
  import ChatSyllabusCard from './ChatSyllabusCard.svelte'

  let {
    workspacePath = '',
    isSidebarMode = false,
    isLoadingThread = false,
    messages = [],
    optimisticProbingResult = null,
    optimisticUserMsg = null,
    isThinking = false,
    isBusy = false,
    isConfirmingPlan = false,
    inFlightSteps = [],
    streamingThinking = '',
    streamingText = '',
    acpAuthProgress = null,
    expandedThinkingMap = {},
    allMentionCandidates = [],
    composerSkills = [],
    isSyllabusFieldCreated = () => false,
    onToggleThinking = () => {},
    onOpenRoadmap = () => {},
    onConfirmTopicPlan = () => {},
    onOpenPracticeFile = () => {},
    onOpenNoteFile = null,
    onNotify = () => {}
  } = $props()
</script>

{#if isLoadingThread}
  <div class="py-12 flex items-center justify-center gap-2.5 text-sm font-sans text-[var(--text-secondary)]">
    <Loader2 class="w-4 h-4 text-[var(--accent-blue)] animate-spin" />
    <span>Memuat riwayat percakapan...</span>
  </div>
{:else}
  {#snippet inlineUserText(rawText, rawMentions)}
    {@const segments = tokenizeMessageWithMentions(rawText, rawMentions, {
      allMentionCandidates,
      availableSkills: composerSkills
    })}
    {#if segments.length > 0 && segments.every((seg) => seg.kind === 'text')}
      <div
        use:mermaidAction
        use:embedAction={{ workspacePath, onOpenNoteFile }}
        use:footnoteAction
        use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
        class="ai-markdown ai-markdown-compact break-words"
      >{@html renderChatMarkdown(rawText)}</div>
    {:else}
      <div
        use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
        class="ai-markdown-inline whitespace-pre-wrap break-words"
      >{#each segments as seg, segIdx (segIdx)}{#if seg.kind === 'mention'}<span
            class="inline-chat-token inline-chat-token-mention text-[12px] font-sans"
            title={seg.mention.path || seg.mention.fieldName || seg.mention.label}
          >{#if seg.mention.type === 'field'}<Layers class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'folder'}<Folder class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'roadmap-node'}<MapPin class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'practice' && seg.mention.category === 'coding'}<Code2 class="w-3 h-3 shrink-0" />{:else if seg.mention.type === 'practice'}<ClipboardCheck class="w-3 h-3 shrink-0" />{:else}<FileText class="w-3 h-3 shrink-0" />{/if}<span>{seg.value}</span></span>{:else if seg.kind === 'skill'}<span
            class="inline-chat-token inline-chat-token-skill text-[12px]"
            title={seg.skill?.description || seg.skill?.name || seg.value}
          ><ScrollText class="w-3 h-3 shrink-0" /><span>{seg.value}</span></span>{:else}{@html renderChatInlineMarkdown(seg.value)}{/if}{/each}</div>
    {/if}
  {/snippet}

  {#each messages as msg (msg.id)}
    {#if msg.role === 'probing_result' && msg.probingResult}
      <ChatProbingResultCard result={msg.probingResult} />
    {:else if msg.role === 'question_result' && msg.questionResult}
      <ChatProbingResultCard result={msg.questionResult} />
    {:else if msg.role === 'user'}
      <div class="flex flex-col items-end">
        {#if msg.badge}
          <span class="text-[10px] font-sans text-[var(--text-muted)] mb-1 px-1">
            {msg.badge}
          </span>
        {/if}
        <div
          class="w-fit {isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%]'} rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-sans text-[var(--text-primary)] shadow-sm leading-relaxed break-words"
        >{@render inlineUserText(msg.text, msg.mentions)}</div>
      </div>
    {:else}
      {@const visibleSteps = getVisibleThoughtSteps(msg.steps)}
      {@const hasThoughtProcess = Boolean(msg.thinking) || visibleSteps.length > 0}
      <div class="flex flex-col items-start gap-2.5">
        {#if hasThoughtProcess}
          {@const isThoughtOpen = Boolean(expandedThinkingMap[msg.id])}
          <div class="w-full rounded-lg bg-[var(--bg-secondary)] overflow-hidden">
            <button
              type="button"
              onclick={() => onToggleThinking(msg.id)}
              class="w-full px-3.5 py-2 flex items-center justify-between gap-2 text-left text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <span class="inline-flex items-center gap-1.5 min-w-0">
                <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] shrink-0" />
                <span>Proses Berpikir</span>
                {#if visibleSteps.length > 0}
                  <span class="text-[11px] text-[var(--text-muted)] truncate">
                    · {visibleSteps.length} alat
                  </span>
                {/if}
              </span>
              <ChevronRight
                class="w-3.5 h-3.5 shrink-0 transition-transform duration-150 {isThoughtOpen ? 'rotate-90' : ''}"
              />
            </button>
            {#if isThoughtOpen}
              <div class="px-3.5 py-2.5 flex flex-col gap-2.5 max-h-72 overflow-y-auto">
                {#if visibleSteps.length > 0}
                  <div class="flex flex-col gap-1.5">
                    {#each visibleSteps as step, sIdx (step.id || sIdx)}
                      <div class="rounded-md bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                        <div class="flex items-start justify-between gap-2 text-xs font-sans">
                          <div class="flex items-start gap-2 min-w-0">
                            {#if step.status === 'loading'}
                              <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                            {:else if step.status === 'error'}
                              <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                            {:else}
                              <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                            {/if}
                            <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                          </div>
                          {#if step.toolName}
                            <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--accent-cyan)] shrink-0">
                              {formatFriendlyToolName(step.toolName)}
                            </span>
                          {/if}
                        </div>
                        {#if step.inputSummary}
                          <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                            <span>Input:</span> {step.inputSummary}
                          </div>
                        {/if}
                        {#if step.outputSummary || step.detail}
                          <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                            <span>Output:</span> {step.outputSummary || step.detail}
                          </div>
                        {/if}
                      </div>
                    {/each}
                  </div>
                {/if}
                {#if msg.thinking}
                  <div
                    class="{visibleSteps.length > 0 ? 'pt-2 ' : ''}text-xs font-sans text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
                  >
                    {msg.thinking}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        {#if msg.text}
          <div
            use:mermaidAction
            use:embedAction={{ workspacePath, onOpenNoteFile }}
            use:footnoteAction
            use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
            class="ai-markdown w-full bg-transparent px-0.5 py-1 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
          >
            {@html renderChatMarkdown(msg.text)}
          </div>
        {/if}

        {#each getMsgSyllabuses(msg) as syllabus, sylIdx (`${syllabus.fieldName || 'syl'}-${sylIdx}`)}
          <ChatSyllabusCard
            {syllabus}
            {isSidebarMode}
            isCreatedField={isSyllabusFieldCreated(syllabus.fieldName)}
            {isBusy}
            {isConfirmingPlan}
            {onOpenRoadmap}
            onConfirmPlan={onConfirmTopicPlan}
          />
        {/each}

        {#each getMsgCreatedTopics(msg) as topicLabel, tIdx (`${topicLabel}-${tIdx}`)}
          <div
            class="w-full rounded-xl bg-[color-mix(in_srgb,var(--accent-green)_10%,transparent)] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
          >
            <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-primary)] min-w-0">
              <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)] shrink-0" />
              <span class="truncate">
                Bidang <strong class="font-semibold">{topicLabel}</strong> siap dipelajari.
              </span>
            </div>
            <button
              type="button"
              onclick={() => onOpenRoadmap(topicLabel)}
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-green)] text-[var(--on-accent,#21252B)] hover:opacity-90 transition-opacity shrink-0"
            >
              <span>Buka Roadmap</span>
              <ArrowUpRight class="w-3 h-3" />
            </button>
          </div>
        {/each}

        {#each getMsgCreatedPractices(msg) as practiceItem, pIdx (`${practiceItem.path || practiceItem.title || 'prac'}-${pIdx}`)}
          <div
            class="w-full rounded-xl bg-[color-mix(in_srgb,var(--accent-blue)_10%,transparent)] px-3.5 py-3 flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <div class="w-8 h-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent-blue)] shrink-0">
                <ClipboardCheck class="w-4 h-4" />
              </div>
              <div class="min-w-0">
                <div class="text-xs font-sans font-semibold text-[var(--text-primary)] truncate">
                  {practiceItem.title}
                </div>
                <div class="mt-0.5 flex items-center gap-1.5 flex-wrap text-[10px] font-sans text-[var(--text-secondary)]">
                  <span>{practiceItem.category === 'coding'
                    ? `Coding · ${practiceItem.codingMode === 'debugging' ? 'Debugging' : 'Implementasi'} · ${practiceItem.languageMode === 'free' ? 'Bahasa Bebas' : (practiceItem.language || 'Python')}`
                    : practiceItem.subQuestionCount > 0
                      ? `Teks Panjang · ${practiceItem.totalParts || practiceItem.subQuestionCount} Bagian`
                      : practiceItem.style === 'long_form'
                        ? 'Soal Teks Panjang'
                        : 'Soal Langsung'}</span>
                  <span>·</span>
                  <span>Level {Math.min(5, Math.max(1, Number(practiceItem.difficulty) || 3))}/5</span>
                  {#if practiceItem.field}
                    <span>·</span>
                    <span class="truncate max-w-[140px]">{practiceItem.field}</span>
                  {/if}
                </div>
              </div>
            </div>
            <button
              type="button"
              onclick={() => onOpenPracticeFile(practiceItem.path)}
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent,#21252B)] hover:opacity-90 transition-opacity shrink-0"
            >
              <span>Buka Latihan</span>
              <ArrowUpRight class="w-3 h-3" />
            </button>
          </div>
        {/each}
      </div>
    {/if}
  {/each}

  {#if optimisticProbingResult}
    <ChatProbingResultCard result={optimisticProbingResult} />
  {/if}

  {#if optimisticUserMsg}
    <div class="flex flex-col items-end">
      {#if optimisticUserMsg.badge}
        <span class="text-[10px] font-sans text-[var(--text-muted)] mb-1 px-1">
          {optimisticUserMsg.badge}
        </span>
      {/if}
      <div
        class="w-fit {isSidebarMode ? 'max-w-[92%]' : 'max-w-[82%]'} rounded-xl bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-sans text-[var(--text-primary)] shadow-sm leading-relaxed break-words"
      >{@render inlineUserText(optimisticUserMsg.text, optimisticUserMsg.mentions)}</div>
    </div>
  {/if}

  {#if isThinking}
    {@const hasLoadingStep = inFlightSteps.some((s) => s.status === 'loading')}
    {@const liveToolCount = getToolStepCount(inFlightSteps)}
    <div class="flex flex-col items-start gap-2.5 w-full">
      <div class="w-full rounded-lg bg-[var(--bg-secondary)] overflow-hidden">
        <div class="px-3.5 py-2 flex items-center justify-between gap-2">
          <div class="inline-flex items-center gap-1.5 text-xs font-sans text-[var(--text-primary)] min-w-0">
            <Brain class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-pulse shrink-0" />
            <span>Proses Berpikir</span>
            {#if liveToolCount > 0}
              <span class="text-[11px] text-[var(--text-muted)] truncate">
                · {liveToolCount} alat
              </span>
            {/if}
          </div>
        </div>

        <div class="px-3.5 py-2.5 flex flex-col gap-2 max-h-72 overflow-y-auto">
          {#if inFlightSteps.length > 0}
            <div class="flex flex-col gap-1.5">
              {#each inFlightSteps as step (step.id)}
                {#if step.type === 'status' || step.type === 'thinking-status'}
                  <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)] py-0.5">
                    {#if step.status === 'loading'}
                      <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                    {:else if step.status === 'error'}
                      <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0" />
                    {:else}
                      <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
                    {/if}
                    <span class="break-words">{step.label}</span>
                  </div>
                {:else}
                  <div class="rounded-md bg-[var(--bg-primary)]/70 px-2.5 py-2 flex flex-col gap-1">
                    <div class="flex items-start justify-between gap-2 text-xs font-sans">
                      <div class="flex items-start gap-2 min-w-0">
                        {#if step.status === 'loading'}
                          <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0 mt-0.5" />
                        {:else if step.status === 'error'}
                          <AlertCircle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
                        {:else}
                          <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
                        {/if}
                        <span class="text-[var(--text-primary)] break-words leading-snug">{step.label}</span>
                      </div>
                      {#if step.toolName}
                        <span class="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--accent-cyan)] shrink-0">
                          {formatFriendlyToolName(step.toolName)}
                        </span>
                      {/if}
                    </div>
                    {#if step.inputSummary}
                      <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                        <span>Input:</span> {step.inputSummary}
                      </div>
                    {/if}
                    {#if step.outputSummary || step.detail}
                      <div class="text-[11px] font-sans text-[var(--text-secondary)] pl-5 break-words leading-snug">
                        <span>Output:</span> {step.outputSummary || step.detail}
                      </div>
                    {/if}
                  </div>
                {/if}
              {/each}
            </div>
            {#if !hasLoadingStep && !streamingText}
              <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)] pt-0.5">
                <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
                <span class="break-words">Menyusun respons...</span>
              </div>
            {/if}
          {:else}
            <div class="flex items-center gap-2 text-xs font-sans text-[var(--text-secondary)]">
              <Loader2 class="w-3.5 h-3.5 text-[var(--accent-purple)] animate-spin shrink-0" />
              <span class="break-words">Sedang berpikir &amp; memproses...</span>
            </div>
          {/if}

          {#if streamingThinking}
            <div
              class="{inFlightSteps.length > 0 ? 'pt-2 ' : ''}text-xs font-sans text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words"
            >
              {streamingThinking}
            </div>
          {/if}
        </div>
      </div>

      {#if acpAuthProgress?.authUrl}
        <div class="pl-1">
          <button
            type="button"
            onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
          >
            <ExternalLink class="w-3.5 h-3.5" />
            <span>Buka Tautan Login Google di Browser</span>
          </button>
        </div>
      {/if}

      {#if streamingText}
        <div
          use:mermaidAction={{ streaming: true }}
          use:embedAction={{ workspacePath, onOpenNoteFile }}
          use:footnoteAction
          use:workspaceLinkAction={{ workspacePath, onOpenNoteFile, onNotify }}
          class="ai-markdown w-full bg-transparent px-0.5 py-1 text-sm font-sans text-[var(--text-primary)] leading-relaxed break-words"
        >
          {@html renderChatMarkdown(streamingText)}
        </div>
      {/if}
    </div>
  {/if}
{/if}

<script>
  import { CheckCircle2, XCircle } from 'lucide-svelte'
  import AnswerInputSection from './AnswerInputSection.svelte'
  import SubQuestionTreeNode from './SubQuestionTreeNode.svelte'
  import { getAnswerTypeMeta, renderPracticeMarkdown } from './practiceUtils.js'

  let {
    node,
    depth = 1,
    pathLabels = [],
    draftMap = {},
    evaluatingMap = {},
    errorMap = {},
    onDraftChange = () => {},
    onSubmitTarget = () => {},
    onResetTarget = () => {},
    onOpenSettings = () => {}
  } = $props()

  const currentLabels = $derived([...pathLabels, node?.label || ''])
  const displayLabel = $derived(node?.label ? `${node.label}.` : '')
  const fullPathLabel = $derived(currentLabels.filter(Boolean).join('.'))
  const promptHtml = $derived(
    node?.prompt && String(node.prompt).trim() ? renderPracticeMarkdown(node.prompt) : ''
  )
  const hasAnswer = $derived(Boolean(node?.answer))
  const hasChildren = $derived(Array.isArray(node?.sub_questions) && node.sub_questions.length > 0)
  const answerTypeMeta = $derived(hasAnswer ? getAnswerTypeMeta(node.answer.type) : null)
  const answerStatus = $derived(node?.answer?.status || 'unanswered')
  const isEvaluating = $derived(Boolean(evaluatingMap[node?.id]))
  const errorInfo = $derived(errorMap[node?.id] || null)
</script>

<section
  id={`practice-target-${node.id}`}
  class="scroll-mt-5 rounded-xl border transition-colors
    {depth === 1
      ? 'border-[var(--border-color)] bg-[var(--bg-secondary)]/75 shadow-sm'
      : 'border-[var(--border-subtle)] bg-[var(--bg-primary)]/55'}"
>
  <!-- Header Sub-Soal -->
  <div
    class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border-subtle)]/80
      {depth === 1 ? 'bg-[var(--bg-surface)]/40' : 'bg-[var(--bg-surface)]/25'}"
  >
    <div class="flex items-center gap-2 min-w-0">
      <span
        class="inline-flex items-center justify-center min-w-[26px] px-1.5 py-0.5 rounded-md font-sans text-xs font-semibold border
          {depth === 1
            ? 'bg-[var(--accent-blue)]/14 text-[var(--accent-blue)] border-[var(--accent-blue)]/32'
            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-color)]'}"
      >
        {displayLabel || fullPathLabel}
      </span>

      {#if depth > 1 && fullPathLabel}
        <span class="text-[11px] font-sans text-[var(--text-muted)]">
          Bagian {fullPathLabel}
        </span>
      {/if}

      {#if hasAnswer && answerStatus === 'correct'}
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border"
          style="background-color: color-mix(in srgb, var(--accent-green) 14%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);"
        >
          <CheckCircle2 class="w-3 h-3" />
          <span>Benar</span>
        </span>
      {:else if hasAnswer && answerStatus === 'incorrect'}
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border"
          style="background-color: color-mix(in srgb, var(--accent-red) 14%, transparent); color: var(--accent-red); border-color: color-mix(in srgb, var(--accent-red) 32%, transparent);"
        >
          <XCircle class="w-3 h-3" />
          <span>Salah</span>
        </span>
      {/if}
    </div>

    {#if answerTypeMeta}
      <span
        class="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-medium border shrink-0"
        style={answerTypeMeta.badgeStyle}
      >
        {answerTypeMeta.label}
      </span>
    {:else if hasChildren}
      <span class="text-[10.5px] font-sans text-[var(--text-muted)] shrink-0">
        {node.sub_questions.length} sub-bagian
      </span>
    {/if}
  </div>

  <!-- Isi & Input Sub-Soal -->
  <div class="p-4 space-y-4">
    {#if promptHtml}
      <div class="note-wysiwyg-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
        {@html promptHtml}
      </div>
    {/if}

    {#if hasAnswer}
      <AnswerInputSection
        targetId={node.id}
        answer={node.answer}
        draft={draftMap[node.id] || null}
        {isEvaluating}
        {errorInfo}
        submitLabel={`Periksa ${fullPathLabel || displayLabel}`}
        {onDraftChange}
        onSubmit={onSubmitTarget}
        onReset={onResetTarget}
        {onOpenSettings}
      />
    {/if}

    {#if hasChildren}
      <div class="pl-4 ml-1.5 border-l-2 border-[var(--border-color)]/75 space-y-3.5 pt-1">
        {#each node.sub_questions as child (child.id)}
          <SubQuestionTreeNode
            node={child}
            depth={depth + 1}
            pathLabels={currentLabels}
            {draftMap}
            {evaluatingMap}
            {errorMap}
            {onDraftChange}
            {onSubmitTarget}
            {onResetTarget}
            {onOpenSettings}
          />
        {/each}
      </div>
    {/if}
  </div>
</section>

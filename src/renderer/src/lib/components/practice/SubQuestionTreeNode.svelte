<script>
  import AnswerInputSection from './AnswerInputSection.svelte'
  import SubQuestionTreeNode from './SubQuestionTreeNode.svelte'
  import { renderPracticeMarkdown } from './practiceUtils.js'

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

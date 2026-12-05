<script>
  import AnswerInputSection from './AnswerInputSection.svelte'
  import SubQuestionTreeNode from './SubQuestionTreeNode.svelte'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import {
    getDifficultyMeta,
    getFieldBadgeStyle,
    getQuestionStyleMeta,
    renderPracticeMarkdown
  } from './practiceUtils.js'

  let {
    question,
    fields = [],
    roadmaps = {},
    draftMap = {},
    evaluatingMap = {},
    errorMap = {},
    onDraftChange = () => {},
    onSubmitTarget = () => {},
    onResetTarget = () => {},
    onOpenSettings = () => {}
  } = $props()

  const difficultyMeta = $derived(getDifficultyMeta(question?.difficulty || 2))
  const fieldStyle = $derived(getFieldBadgeStyle(question?.field || 'Umum', fields, roadmaps))
  const styleMeta = $derived(getQuestionStyleMeta(question?.style || 'to_the_point'))
  const promptHtml = $derived(renderPracticeMarkdown(question?.prompt || ''))
  const subQuestions = $derived(Array.isArray(question?.sub_questions) ? question.sub_questions : [])
</script>

<article
  use:mermaidAction
  class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 shadow-sm overflow-hidden"
>
  <header
    class="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/45"
  >
    <span
      class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
      style={styleMeta.badgeStyle}
    >
      {styleMeta.label}
    </span>

    <div class="flex items-center gap-2 shrink-0">
      <span
        class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
        style={difficultyMeta.badgeStyle}
        title={difficultyMeta.label}
      >
        Kesulitan: {difficultyMeta.level}
      </span>
      {#if question?.field}
        <span
          class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border max-w-[180px] truncate"
          style={fieldStyle}
          title={question.field}
        >
          {question.field}
        </span>
      {/if}
    </div>
  </header>

  <div class="p-5 space-y-5">
    {#if promptHtml}
      <div class="note-wysiwyg-prose text-[14px] leading-relaxed text-[var(--text-primary)]">
        {@html promptHtml}
      </div>
    {/if}

    {#if question?.answer}
      <AnswerInputSection
        targetId="root"
        answer={question.answer}
        draft={draftMap['root'] || null}
        isEvaluating={Boolean(evaluatingMap['root'])}
        errorInfo={errorMap['root'] || null}
        {onDraftChange}
        onSubmit={onSubmitTarget}
        onReset={onResetTarget}
        {onOpenSettings}
      />
    {/if}

    {#if subQuestions.length > 0}
      <div class="space-y-4">
        {#each subQuestions as sub (sub.id)}
          <SubQuestionTreeNode
            node={sub}
            depth={1}
            pathLabels={[]}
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
</article>

<script>
  import { onDestroy } from 'svelte'
  import {
    Lightbulb,
    Lock,
    Unlock,
    Eye,
    EyeOff,
    Copy,
    Check
  } from 'lucide-svelte'
  import { renderPracticeMarkdown } from './practiceUtils.js'
  import CodingBugIdentificationCard from './CodingBugIdentificationCard.svelte'
  import { mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { footnoteAction } from '$lib/markdown/footnotePlugin.js'
  import { workspaceLinkAction } from '$lib/markdown/workspaceLinkPlugin.js'

  let {
    item,
    workspacePath = null,
    isDebugging = false,
    isBugGateActive = false,
    bugIdentification = null,
    bugOptionEntries = [],
    bugSelectedOption = $bindable(null),
    bugAnswerText = $bindable(''),
    isEvaluatingBug = false,
    bugEvalError = $bindable(null),
    visibleTestCases = [],
    hiddenCount = 0,
    hints = [],
    onEvaluateBug = () => {},
    onOpenSettings = () => {},
    onOpenNoteFile = null,
    onNotify = () => {}
  } = $props()

  let revealedHints = $state({})
  let copiedKey = $state(null)
  let bugCardEl = $state(null)
  let lastItemId = ''
  let copiedTimer = null

  $effect(() => {
    const id = item?.id || item?.path || ''
    if (id !== lastItemId) {
      lastItemId = id
      revealedHints = {}
      copiedKey = null
      clearCopiedTimer()
    }
  })

  function clearCopiedTimer() {
    if (copiedTimer) {
      clearTimeout(copiedTimer)
      copiedTimer = null
    }
  }

  onDestroy(() => {
    clearCopiedTimer()
  })

  function toggleHint(idx) {
    revealedHints = { ...revealedHints, [idx]: !revealedHints[idx] }
  }

  async function copyTestValue(text, key, label) {
    const raw = String(text ?? '')
    if (!raw) return
    try {
      await navigator.clipboard.writeText(raw)
      clearCopiedTimer()
      copiedKey = key
      copiedTimer = setTimeout(() => {
        if (copiedKey === key) copiedKey = null
        copiedTimer = null
      }, 1500)
    } catch {
      onNotify({
        type: 'error',
        message: `Gagal menyalin ${label} ke klipboard.`
      })
    }
  }

  export function scrollToBugIdentification() {
    requestAnimationFrame(() => {
      bugCardEl?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
</script>

<div class="h-full min-h-0 flex flex-col bg-[var(--bg-primary)] overflow-hidden">
  {#if isDebugging && bugIdentification?.enabled}
    <div
      class="shrink-0 flex items-center justify-end px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60"
    >
      <button
        type="button"
        onclick={scrollToBugIdentification}
        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors"
        style={isBugGateActive
          ? 'background-color: color-mix(in srgb, var(--accent-yellow) 12%, transparent); color: var(--accent-yellow); border-color: color-mix(in srgb, var(--accent-yellow) 34%, transparent);'
          : 'background-color: color-mix(in srgb, var(--accent-green) 12%, transparent); color: var(--accent-green); border-color: color-mix(in srgb, var(--accent-green) 32%, transparent);'}
      >
        {#if isBugGateActive}
          <Lock class="w-3 h-3" />
          <span>Tahap 1/2: Identifikasi</span>
        {:else}
          <Unlock class="w-3 h-3" />
          <span>Tahap 2/2: Perbaikan</span>
        {/if}
      </button>
    </div>
  {/if}

  <div
    use:mermaidAction
    use:embedAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile }}
    use:footnoteAction
    use:workspaceLinkAction={{ workspacePath: workspacePath || '', notePath: item?.path || '', onOpenNoteFile, onNotify }}
    class="flex-1 min-h-0 overflow-y-auto p-5 space-y-5 select-text"
  >
    <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
      {@html renderPracticeMarkdown(item?.descriptionMarkdown || '')}
    </div>

    {#if isDebugging && bugIdentification?.enabled}
      <CodingBugIdentificationCard
        {bugIdentification}
        {bugOptionEntries}
        bind:bugSelectedOption
        bind:bugAnswerText
        {isEvaluatingBug}
        bind:bugEvalError
        bind:cardEl={bugCardEl}
        onEvaluate={onEvaluateBug}
        {onOpenSettings}
      />
    {/if}

    {#if visibleTestCases.length > 0}
      <div class="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Contoh Uji (Stdin / Stdout)
          </h2>
          {#if hiddenCount > 0}
            <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
              <Lock class="w-3 h-3" />
              +{hiddenCount} kasus tersembunyi saat Kirim
            </span>
          {/if}
        </div>

        {#each visibleTestCases as tc, idx (tc.id || idx)}
          {@const tcKey = tc.id || idx}
          {@const inputKey = `${tcKey}:input`}
          {@const outputKey = `${tcKey}:output`}
          {@const hasInput = Boolean(tc.input)}
          {@const hasOutput = Boolean(tc.expectedOutput)}
          <div
            class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-3.5 space-y-2.5"
          >
            <div class="text-xs font-medium text-[var(--text-primary)]">
              Contoh {idx + 1}{tc.description ? ` — ${tc.description}` : ''}
            </div>
            <div class="grid grid-cols-1 gap-2">
              <div>
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Input
                  </span>
                  {#if hasInput}
                    <button
                      type="button"
                      onclick={() => copyTestValue(tc.input, inputKey, `Input Contoh ${idx + 1}`)}
                      aria-label={`Salin input contoh ${idx + 1}`}
                      title={copiedKey === inputKey ? 'Disalin' : 'Salin input'}
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors
                        {copiedKey === inputKey
                          ? 'text-[var(--accent-green)] bg-[var(--accent-green)]/10'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                    >
                      {#if copiedKey === inputKey}
                        <Check class="w-3 h-3" />
                        <span>Disalin</span>
                      {:else}
                        <Copy class="w-3 h-3" />
                        <span>Salin</span>
                      {/if}
                    </button>
                  {/if}
                </div>
                <pre
                  class="text-xs font-mono p-2.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-primary)] overflow-x-auto whitespace-pre-wrap select-text cursor-text"
                >{tc.input || '(kosong)'}</pre>
              </div>
              <div>
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span class="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Output yang Diharapkan
                  </span>
                  {#if hasOutput}
                    <button
                      type="button"
                      onclick={() => copyTestValue(tc.expectedOutput, outputKey, `Output Contoh ${idx + 1}`)}
                      aria-label={`Salin output contoh ${idx + 1}`}
                      title={copiedKey === outputKey ? 'Disalin' : 'Salin output'}
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors
                        {copiedKey === outputKey
                          ? 'text-[var(--accent-green)] bg-[var(--accent-green)]/10'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
                    >
                      {#if copiedKey === outputKey}
                        <Check class="w-3 h-3" />
                        <span>Disalin</span>
                      {:else}
                        <Copy class="w-3 h-3" />
                        <span>Salin</span>
                      {/if}
                    </button>
                  {/if}
                </div>
                <pre
                  class="text-xs font-mono p-2.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--accent-green)] overflow-x-auto whitespace-pre-wrap select-text cursor-text"
                >{tc.expectedOutput || '(kosong)'}</pre>
              </div>
            </div>
          </div>
        {/each}
      </div>
    {/if}

    {#if hints.length > 0}
      <div class="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
        <div class="flex items-center gap-2">
          <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Petunjuk
          </h2>
          <span class="text-[10px] font-sans px-1.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
            {hints.length}
          </span>
        </div>

        <p class="text-xs text-[var(--text-secondary)] leading-relaxed">
          Buka petunjuk satu per satu apabila kamu membutuhkan arahan pendekatan tanpa membocorkan solusi penuh.
        </p>

        <div class="space-y-2.5">
          {#each hints as hintText, idx (idx)}
            {@const isOpen = Boolean(revealedHints[idx])}
            <div class="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 overflow-hidden">
              <button
                type="button"
                onclick={() => toggleHint(idx)}
                class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span class="inline-flex items-center gap-2">
                  <Lightbulb class="w-3.5 h-3.5 text-[var(--accent-yellow)]" />
                  <span>Petunjuk {idx + 1}</span>
                </span>
                <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  {#if isOpen}
                    <EyeOff class="w-3.5 h-3.5" />
                    Sembunyikan
                  {:else}
                    <Eye class="w-3.5 h-3.5" />
                    Tampilkan
                  {/if}
                </span>
              </button>
              {#if isOpen}
                <div
                  class="px-3.5 pb-3.5 pt-2 border-t border-[var(--border-subtle)] note-wysiwyg-prose text-[13px] text-[var(--text-primary)]"
                >
                  {@html renderPracticeMarkdown(hintText)}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</div>

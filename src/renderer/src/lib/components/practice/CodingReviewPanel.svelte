<script>
  import {
    AlertTriangle,
    Settings,
    CheckCircle2,
    Clock,
    Cpu,
    Sparkles
  } from 'lucide-svelte'
  import { renderPracticeMarkdown } from './practiceUtils.js'

  let {
    activeReview = null,
    lastAiError = null,
    onOpenSettings = () => {}
  } = $props()

  function isEmptyImprovementPlaceholder(text) {
    const norm = String(text || '')
      .trim()
      .toLowerCase()
      .replace(/[.;,!]+$/g, '')
    if (!norm || norm === '-' || norm === 'none' || norm === 'n/a') return true
    return (
      /^(tidak ada|belum ada|tanpa)\s+(perbaikan|saran|masalah|kekurangan|edge\s*case)/.test(norm) ||
      /tidak ada\s+(yang\s+perlu\s+)?diperbaiki/.test(norm) ||
      /no\s+(improvements?|changes?)\s+(needed|required)/.test(norm) ||
      /nothing\s+to\s+improve/.test(norm)
    )
  }

  let visibleImprovements = $derived(
    Array.isArray(activeReview?.improvements)
      ? activeReview.improvements.map((s) => String(s || '').trim()).filter((s) => s && !isEmptyImprovementPlaceholder(s))
      : []
  )
</script>

{#if lastAiError}
  <div
    class="rounded-lg border p-4 flex items-start gap-3"
    style="background-color: color-mix(in srgb, var(--accent-red) 11%, var(--bg-primary)); border-color: color-mix(in srgb, var(--accent-red) 34%, transparent);"
  >
    <AlertTriangle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
    <div class="flex-1 min-w-0 space-y-2">
      <div class="text-xs font-semibold text-[var(--accent-red)]">
        Review Kode AI Tidak Tersedia
      </div>
      <p class="text-xs text-[var(--text-primary)] leading-relaxed">
        {lastAiError.message || 'Gagal menghubungi layanan AI untuk meninjau kode.'}
      </p>
      {#if lastAiError.needsSettings}
        <button
          type="button"
          onclick={() => onOpenSettings('external-agents')}
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Settings class="w-3.5 h-3.5" />
          <span>Buka Setelan AI</span>
        </button>
      {/if}
    </div>
  </div>
{/if}

{#if activeReview}
  {@const isAccepted = activeReview.verdict === 'accepted'}
  <div class="space-y-4">
    <div
      class="rounded-xl border p-4 space-y-2"
      style={`background-color: color-mix(in srgb, ${
        isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'
      } 11%, var(--bg-secondary)); border-color: color-mix(in srgb, ${
        isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'
      } 34%, transparent);`}
    >
      <div
        class="flex items-center gap-2 text-xs font-semibold"
        style={`color: ${isAccepted ? 'var(--accent-green)' : 'var(--accent-yellow)'};`}
      >
        {#if isAccepted}
          <CheckCircle2 class="w-4 h-4" />
          <span>Solusi Diterima &amp; Solid</span>
        {:else}
          <AlertTriangle class="w-4 h-4" />
          <span>Perlu Penyempurnaan</span>
        {/if}
      </div>
      <p class="text-[13px] text-[var(--text-primary)] leading-relaxed">
        {activeReview.summary}
      </p>

      <div class="flex flex-wrap items-center gap-2 pt-1">
        <span
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
        >
          <Clock class="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
          Waktu: {activeReview.timeComplexity || '-'}
        </span>
        <span
          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
        >
          <Cpu class="w-3.5 h-3.5 text-[var(--accent-purple)]" />
          Ruang: {activeReview.spaceComplexity || '-'}
        </span>
      </div>
    </div>

    {#if activeReview.strengths?.length > 0}
      <div class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--accent-green)]">
          Kelebihan Implementasi
        </h3>
        <ul class="space-y-1.5">
          {#each activeReview.strengths as point, idx (idx)}
            <li
              class="text-[13px] text-[var(--text-primary)] flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-3 py-2"
            >
              <CheckCircle2 class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0 mt-0.5" />
              <span>{point}</span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if visibleImprovements.length > 0}
      <div class="space-y-1.5">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--accent-yellow)]">
          Saran Perbaikan &amp; Edge Case
        </h3>
        <ul class="space-y-1.5">
          {#each visibleImprovements as point, idx (idx)}
            <li
              class="text-[13px] text-[var(--text-primary)] flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 px-3 py-2"
            >
              <AlertTriangle class="w-3.5 h-3.5 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
              <span>{point}</span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if activeReview.guidance}
      <div class="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
        <h3 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Analisis &amp; Panduan Teknis
        </h3>
        <div class="note-wysiwyg-prose text-[13.5px] leading-relaxed text-[var(--text-primary)]">
          {@html renderPracticeMarkdown(activeReview.guidance)}
        </div>
      </div>
    {/if}
  </div>
{:else if !lastAiError}
  <div class="py-12 text-center space-y-2.5">
    <Sparkles class="w-7 h-7 mx-auto text-[var(--accent-purple)]/70" />
    <div class="text-xs font-medium text-[var(--text-primary)]">
      Belum Ada Review Kode
    </div>
    <p class="text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
      Klik <span class="text-[var(--text-primary)] font-medium">Kirim &amp; Review AI</span> untuk menguji semua kasus (termasuk kasus tersembunyi) serta mendapatkan analisis kompleksitas &amp; kualitas kode.
    </p>
  </div>
{/if}

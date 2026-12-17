<script>
  import {
    Terminal,
    ChevronDown,
    ChevronUp,
    Loader2,
    Settings,
    Lock,
    AlertTriangle
  } from 'lucide-svelte'

  let {
    runResult = null,
    isRunning = false,
    expanded = true,
    heightPx = 325,
    isResizing = false,
    onToggleExpand = () => {},
    onOpenSettings = () => {}
  } = $props()

  const results = $derived(Array.isArray(runResult?.results) ? runResult.results : [])

  const errorHeading = $derived.by(() => {
    if (!runResult || runResult.ok) return ''
    if (runResult.compileError) return 'Galat Kompilasi'
    if (runResult.runtimeMissing) return 'Runtime Tidak Ditemukan'
    return 'Eksekusi Gagal'
  })

  function getCaseStatus(resCase) {
    if (resCase.passed) {
      return { tag: 'PASS', color: 'var(--accent-green)' }
    }
    if (resCase.timedOut) {
      return { tag: 'TLE', color: 'var(--accent-red)' }
    }
    if (resCase.exitCode !== 0 && resCase.exitCode !== null && resCase.exitCode !== undefined) {
      return { tag: `EXIT ${resCase.exitCode}`, color: 'var(--accent-red)' }
    }
    return { tag: 'FAIL', color: 'var(--accent-red)' }
  }
</script>

<div
  class="shrink-0 bg-[var(--bg-secondary)] flex flex-col {isResizing ? '' : 'transition-[height] duration-150'}"
  style={expanded ? `height: ${heightPx}px;` : 'height: 38px;'}
>
  <div
    class="shrink-0 h-[38px] px-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)]"
  >
    <div class="flex items-center gap-2 min-w-0">
      <button
        type="button"
        onclick={onToggleExpand}
        class="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
      >
        <Terminal class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
        <span>Output</span>
      </button>

      {#if isRunning}
        <span class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--accent-blue)]">
          <Loader2 class="w-3 h-3 animate-spin" />
          <span>Menjalankan...</span>
        </span>
      {:else if runResult && !runResult.ok}
        <span
          class="text-[10.5px] font-sans font-medium px-2 py-0.5 rounded-full"
          style="background-color: color-mix(in srgb, var(--accent-red) 16%, transparent); color: var(--accent-red);"
        >
          {errorHeading}
        </span>
      {:else if runResult?.ok && runResult.totalCount > 0}
        <span
          class="text-[10.5px] font-sans font-medium px-2 py-0.5 rounded-full"
          style={runResult.allPassed
            ? 'background-color: color-mix(in srgb, var(--accent-green) 16%, transparent); color: var(--accent-green);'
            : 'background-color: color-mix(in srgb, var(--accent-red) 16%, transparent); color: var(--accent-red);'}
        >
          {runResult.passedCount}/{runResult.totalCount} lulus
        </span>
      {/if}
    </div>

    <button
      type="button"
      onclick={onToggleExpand}
      title={expanded ? 'Ciutkan output' : 'Perluas output'}
      class="p-1 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
    >
      {#if expanded}
        <ChevronDown class="w-4 h-4" />
      {:else}
        <ChevronUp class="w-4 h-4" />
      {/if}
    </button>
  </div>

  {#if expanded}
    <div class="flex-1 overflow-y-auto p-3.5 bg-[var(--bg-primary)] font-mono text-xs leading-relaxed select-text">
      {#if isRunning}
        <div class="flex items-center gap-2 text-[var(--text-muted)]">
          <Loader2 class="w-3.5 h-3.5 animate-spin text-[var(--accent-blue)]" />
          <span>Menjalankan program...</span>
        </div>
      {:else if !runResult}
        <div class="h-full flex flex-col items-center justify-center text-center gap-1.5 font-sans text-xs text-[var(--text-muted)]">
          <Terminal class="w-5 h-5 opacity-60" />
          <p>
            Klik <span class="text-[var(--text-primary)] font-medium">Jalankan</span> untuk melihat hasil standard output dan error.
          </p>
        </div>
      {:else if !runResult.ok}
        <div class="space-y-2.5">
          <div class="text-[var(--accent-red)] font-semibold">
            [{errorHeading}]
          </div>
          <pre class="whitespace-pre-wrap break-words text-[var(--accent-red)]">{runResult.error || 'Terjadi kesalahan saat menjalankan kode.'}</pre>
          {#if runResult.runtimeMissing}
            <div class="pt-1 font-sans">
              <button
                type="button"
                onclick={() => onOpenSettings('cli-tools')}
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Settings class="w-3.5 h-3.5" />
                <span>Konfigurasi Bahasa &amp; CLI</span>
              </button>
            </div>
          {/if}
        </div>
      {:else if results.length === 0}
        <div class="text-[var(--text-muted)]">(tidak ada output eksekusi)</div>
      {:else}
        <div class="space-y-3">
          {#if runResult.hasEnvironmentError && runResult.environmentError}
            <div
              class="rounded-lg border p-3 font-sans text-xs space-y-1.5"
              style="background-color: color-mix(in srgb, var(--accent-yellow) 10%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-yellow) 35%, transparent);"
            >
              <div class="flex items-center gap-1.5 font-semibold text-[var(--accent-yellow)]">
                <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
                <span>
                  Error Lingkungan Eksekusi ({runResult.environmentError.codeHex || `Exit ${runResult.environmentError.exitCode}`}): {runResult.environmentError.title}
                </span>
              </div>
              <p class="text-[var(--text-primary)] leading-relaxed">
                {runResult.environmentError.message}
              </p>
              <p class="text-[var(--text-secondary)] leading-relaxed">
                {runResult.environmentError.suggestion}
              </p>
              <div class="pt-0.5">
                <button
                  type="button"
                  onclick={() => onOpenSettings('cli-tools')}
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Settings class="w-3.5 h-3.5" />
                  <span>Buka Setelan Bahasa &amp; CLI</span>
                </button>
              </div>
            </div>
          {/if}

          {#if runResult.hasTestConfigIssue && runResult.testConfigIssue}
            <div
              class="rounded-lg border p-3 font-sans text-xs space-y-1.5"
              style="background-color: color-mix(in srgb, var(--accent-yellow) 10%, var(--bg-secondary)); border-color: color-mix(in srgb, var(--accent-yellow) 35%, transparent);"
            >
              <div class="flex items-center gap-1.5 font-semibold text-[var(--accent-yellow)]">
                <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
                <span>{runResult.testConfigIssue.title}</span>
              </div>
              <p class="text-[var(--text-primary)] leading-relaxed">
                {runResult.testConfigIssue.message}
              </p>
              <p class="text-[var(--text-secondary)] leading-relaxed">
                {runResult.testConfigIssue.suggestion}
              </p>
            </div>
          {/if}

          {#each results as resCase, idx (resCase.id || idx)}
            {@const status = getCaseStatus(resCase)}
            {@const hasStdout = String(resCase.actualOutput ?? '') !== ''}
            {@const hasStderr = String(resCase.stderr ?? '').trim() !== ''}
            <div class={idx > 0 ? 'pt-3 border-t border-[var(--border-subtle)]/70 space-y-1.5' : 'space-y-1.5'}>
              <div class="flex items-center justify-between gap-2 text-[11px]">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-semibold shrink-0" style={`color: ${status.color};`}>
                    [{status.tag}]
                  </span>
                  {#if resCase.isHidden}
                    <Lock class="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                    <span class="text-[var(--text-secondary)] truncate">Kasus #{idx + 1}</span>
                  {:else}
                    <span class="text-[var(--text-secondary)] truncate">
                      Kasus {idx + 1}{resCase.description ? ` — ${resCase.description}` : ''}
                    </span>
                  {/if}
                </div>
                <span class="text-[var(--text-muted)] shrink-0">{resCase.durationMs ?? 0} ms</span>
              </div>

              {#if resCase.isHidden}
                {#if hasStderr}
                  <pre class="whitespace-pre-wrap break-words text-[var(--accent-red)]">{resCase.stderr}</pre>
                {:else}
                  <div class="text-[var(--text-muted)]">
                    {resCase.passed
                      ? 'Kasus uji tersembunyi lulus.'
                      : resCase.timedOut
                        ? 'Batas waktu eksekusi terlampaui (TLE).'
                        : 'Output tidak sesuai pada kasus uji tersembunyi.'}
                  </div>
                {/if}
              {:else}
                {#if hasStdout}
                  <pre class="whitespace-pre-wrap break-words text-[var(--text-primary)]">{resCase.actualOutput}</pre>
                {:else if !hasStderr && !resCase.timedOut}
                  <div class="text-[var(--text-muted)] italic">(stdout kosong)</div>
                {/if}

                {#if hasStderr}
                  <pre class="whitespace-pre-wrap break-words text-[var(--accent-red)]">{resCase.stderr}</pre>
                {/if}

                {#if resCase.timedOut}
                  <div class="text-[var(--accent-red)]">Batas waktu eksekusi terlampaui (TLE).</div>
                {/if}
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

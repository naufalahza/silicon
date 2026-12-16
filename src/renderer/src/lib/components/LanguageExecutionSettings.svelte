<script module>
  const LANGUAGE_SCHEMAS = {
    cpp: {
      compiled: true,
      standardLabel: 'Standar C++',
      standards: [
        { value: 'c++11', label: 'C++11' },
        { value: 'c++14', label: 'C++14' },
        { value: 'c++17', label: 'C++17' },
        { value: 'c++20', label: 'C++20' },
        { value: 'c++23', label: 'C++23' }
      ],
      defaultStandard: 'c++17',
      optimizationLabel: 'Optimasi',
      optimizations: [
        { value: '-O0', label: '-O0 (Tanpa optimasi)' },
        { value: '-O1', label: '-O1' },
        { value: '-O2', label: '-O2 (Standar)' },
        { value: '-O3', label: '-O3 (Maksimal)' }
      ],
      defaultOptimization: '-O2',
      supportsStaticLink: true,
      compilePlaceholder: 'Contoh: -Wall -Wextra',
      runPlaceholder: 'Contoh: --verbose',
      sampleFile: 'solution.cpp'
    },
    c: {
      compiled: true,
      standardLabel: 'Standar C',
      standards: [
        { value: 'c99', label: 'C99' },
        { value: 'c11', label: 'C11' },
        { value: 'c17', label: 'C17' },
        { value: 'c23', label: 'C23' }
      ],
      defaultStandard: 'c17',
      optimizationLabel: 'Optimasi',
      optimizations: [
        { value: '-O0', label: '-O0 (Tanpa optimasi)' },
        { value: '-O1', label: '-O1' },
        { value: '-O2', label: '-O2 (Standar)' },
        { value: '-O3', label: '-O3 (Maksimal)' }
      ],
      defaultOptimization: '-O2',
      supportsStaticLink: true,
      compilePlaceholder: 'Contoh: -Wall -lm',
      runPlaceholder: 'Argumen program (opsional)',
      sampleFile: 'solution.c'
    },
    java: {
      compiled: true,
      standardLabel: 'Target Release JDK',
      standards: [
        { value: 'default', label: 'Bawaan JDK' },
        { value: '11', label: 'Java 11' },
        { value: '17', label: 'Java 17' },
        { value: '21', label: 'Java 21' }
      ],
      defaultStandard: 'default',
      optimizations: [],
      defaultOptimization: '',
      supportsStaticLink: false,
      compilePlaceholder: 'Contoh: -Xlint:all',
      runPlaceholder: 'Contoh: -Xmx256m',
      sampleFile: 'Main.java'
    },
    rust: {
      compiled: true,
      standardLabel: 'Edition Rust',
      standards: [
        { value: '2018', label: 'Edition 2018' },
        { value: '2021', label: 'Edition 2021' },
        { value: '2024', label: 'Edition 2024' }
      ],
      defaultStandard: '2021',
      optimizationLabel: 'Level Optimasi',
      optimizations: [
        { value: '0', label: '0 (Tanpa optimasi)' },
        { value: '1', label: '1' },
        { value: '2', label: '2 (Standar)' },
        { value: '3', label: '3 (Maksimal)' }
      ],
      defaultOptimization: '2',
      supportsStaticLink: false,
      compilePlaceholder: 'Contoh: -W warnings',
      runPlaceholder: 'Argumen program (opsional)',
      sampleFile: 'solution.rs'
    },
    go: {
      compiled: true,
      standards: [],
      defaultStandard: '',
      optimizations: [],
      defaultOptimization: '',
      supportsStaticLink: false,
      compilePlaceholder: 'Contoh: -race',
      runPlaceholder: 'Argumen program (opsional)',
      sampleFile: 'solution.go'
    },
    python: {
      compiled: false,
      standards: [],
      defaultStandard: '',
      optimizations: [],
      defaultOptimization: '',
      supportsStaticLink: false,
      runPlaceholder: 'Contoh: -u -W ignore',
      sampleFile: 'solution.py'
    },
    javascript: {
      compiled: false,
      standards: [],
      defaultStandard: '',
      optimizations: [],
      defaultOptimization: '',
      supportsStaticLink: false,
      runPlaceholder: 'Contoh: --max-old-space-size=512',
      sampleFile: 'solution.js'
    },
    typescript: {
      compiled: false,
      standards: [],
      defaultStandard: '',
      optimizations: [],
      defaultOptimization: '',
      supportsStaticLink: false,
      runPlaceholder: 'Argumen runtime (opsional)',
      sampleFile: 'solution.ts'
    }
  }

  export function getLanguageExecutionDefaults(toolId, platform = 'win32') {
    const schema = LANGUAGE_SCHEMAS[toolId]
    if (!schema) return null
    const defaults = { runFlags: '' }
    if (schema.compiled) defaults.compileFlags = ''
    if (schema.standards.length > 0) defaults.standard = schema.defaultStandard
    if (schema.optimizations.length > 0) defaults.optimization = schema.defaultOptimization
    if (schema.supportsStaticLink) defaults.staticLink = platform === 'win32'
    return defaults
  }

  export function formatLanguageExecutionBadge(toolId, execution = null, platform = 'win32') {
    const schema = LANGUAGE_SCHEMAS[toolId]
    if (!schema) return ''
    const defaults = getLanguageExecutionDefaults(toolId, platform)
    const effective = execution ? { ...defaults, ...execution } : defaults
    const parts = []
    if (effective.standard && effective.standard !== 'default') {
      parts.push(effective.standard.toUpperCase())
    }
    if (schema.supportsStaticLink && effective.staticLink) {
      parts.push('-static')
    }
    if (effective.compileFlags?.trim()) {
      parts.push(effective.compileFlags.trim())
    }
    return parts.join(' · ')
  }
</script>

<script>
  import { RotateCcw } from 'lucide-svelte'

  let {
    toolId,
    activeCommand = '',
    platform = 'win32',
    execution = null,
    onChange = () => {}
  } = $props()

  const schema = $derived(LANGUAGE_SCHEMAS[toolId] || null)
  const defaults = $derived(getLanguageExecutionDefaults(toolId, platform))
  const effective = $derived(
    defaults ? { ...defaults, ...(execution && typeof execution === 'object' ? execution : {}) } : null
  )

  const hasCustomExecution = $derived.by(() => {
    if (!defaults || !effective) return false
    return Object.keys(defaults).some((key) => {
      const a = typeof effective[key] === 'string' ? effective[key].trim() : effective[key]
      const b = typeof defaults[key] === 'string' ? defaults[key].trim() : defaults[key]
      return a !== b
    })
  })

  const commandPreview = $derived.by(() => {
    if (!schema || !effective) return ''
    const cmd = activeCommand || toolId
    const bin = platform === 'win32' ? 'solution_run.exe' : './solution_run'
    const extraCompile = String(effective.compileFlags || '').trim()
    const extraRun = String(effective.runFlags || '').trim()

    if (toolId === 'cpp' || toolId === 'c') {
      const parts = [cmd, `-std=${effective.standard}`, effective.optimization]
      if (effective.staticLink && !extraCompile.split(/\s+/).includes('-static')) {
        parts.push('-static')
      }
      if (extraCompile) parts.push(extraCompile)
      parts.push(schema.sampleFile, '-o', bin)
      return extraRun ? `${parts.join(' ')}  &&  ${bin} ${extraRun}` : parts.join(' ')
    }
    if (toolId === 'go') {
      const parts = [cmd, 'build']
      if (extraCompile) parts.push(extraCompile)
      parts.push('-o', bin, schema.sampleFile)
      return extraRun ? `${parts.join(' ')}  &&  ${bin} ${extraRun}` : parts.join(' ')
    }
    if (toolId === 'java') {
      const compileParts = [cmd]
      if (effective.standard && effective.standard !== 'default') {
        compileParts.push('--release', effective.standard)
      }
      if (extraCompile) compileParts.push(extraCompile)
      compileParts.push(schema.sampleFile)
      const runParts = ['java']
      if (extraRun) runParts.push(extraRun)
      runParts.push('Main')
      return `${compileParts.join(' ')}  &&  ${runParts.join(' ')}`
    }
    if (toolId === 'rust') {
      const parts = [cmd, '--edition', effective.standard, '-C', `opt-level=${effective.optimization}`]
      if (extraCompile) parts.push(extraCompile)
      parts.push(schema.sampleFile, '-o', bin)
      return extraRun ? `${parts.join(' ')}  &&  ${bin} ${extraRun}` : parts.join(' ')
    }
    const runParts = [cmd]
    if (extraRun) runParts.push(extraRun)
    runParts.push(schema.sampleFile)
    return runParts.join(' ')
  })

  function patchExecution(patch) {
    if (!defaults || !effective) return
    const merged = { ...effective, ...patch }
    const next = {}
    let changed = false
    for (const key of Object.keys(defaults)) {
      const val = typeof merged[key] === 'string' ? merged[key] : merged[key]
      const cmpVal = typeof val === 'string' ? val.trim() : val
      const defVal = typeof defaults[key] === 'string' ? defaults[key].trim() : defaults[key]
      if (cmpVal !== defVal) {
        next[key] = val
        changed = true
      }
    }
    onChange(changed ? next : null)
  }

  function handleResetExecution() {
    onChange(null)
  }
</script>

{#if schema && effective}
  <div class="pt-2.5 mt-2 border-t border-[var(--border-subtle)]/80 space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] font-semibold text-[var(--text-secondary)]">
        Konfigurasi Kompilasi &amp; Eksekusi Latihan Coding
      </span>
      {#if hasCustomExecution}
        <button
          type="button"
          onclick={handleResetExecution}
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Reset Bawaan</span>
        </button>
      {/if}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {#if schema.standards.length > 0}
        <label class="flex flex-col gap-1">
          <span class="text-[11px] text-[var(--text-muted)]">{schema.standardLabel}</span>
          <select
            value={effective.standard}
            onchange={(e) => patchExecution({ standard: e.currentTarget.value })}
            class="px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each schema.standards as opt (opt.value)}
              <option value={opt.value}>{opt.label}</option>
            {/each}
          </select>
        </label>
      {/if}

      {#if schema.optimizations.length > 0}
        <label class="flex flex-col gap-1">
          <span class="text-[11px] text-[var(--text-muted)]">{schema.optimizationLabel}</span>
          <select
            value={effective.optimization}
            onchange={(e) => patchExecution({ optimization: e.currentTarget.value })}
            class="px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)]"
          >
            {#each schema.optimizations as opt (opt.value)}
              <option value={opt.value}>{opt.label}</option>
            {/each}
          </select>
        </label>
      {/if}

      {#if schema.compiled}
        <label class="flex flex-col gap-1">
          <span class="text-[11px] text-[var(--text-muted)]">Flag Kompilasi Tambahan</span>
          <input
            type="text"
            value={effective.compileFlags || ''}
            oninput={(e) => patchExecution({ compileFlags: e.currentTarget.value })}
            placeholder={schema.compilePlaceholder}
            class="px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          />
        </label>
      {/if}

      <label class="flex flex-col gap-1 {schema.compiled ? '' : 'sm:col-span-2'}">
        <span class="text-[11px] text-[var(--text-muted)]">
          {schema.compiled ? 'Argumen Eksekusi Tambahan' : 'Argumen Runtime Tambahan'}
        </span>
        <input
          type="text"
          value={effective.runFlags || ''}
          oninput={(e) => patchExecution({ runFlags: e.currentTarget.value })}
          placeholder={schema.runPlaceholder}
          class="px-2.5 py-1.5 rounded-md text-xs font-mono bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
        />
      </label>
    </div>

    {#if schema.supportsStaticLink}
      <label class="flex items-start gap-2.5 pt-0.5 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={Boolean(effective.staticLink)}
          onchange={(e) => patchExecution({ staticLink: e.currentTarget.checked })}
          class="mt-0.5 rounded border-[var(--border-color)] accent-[var(--accent-blue)]"
        />
        <span class="text-[11.5px] leading-snug text-[var(--text-secondary)]">
          <span class="font-medium text-[var(--text-primary)]">Link Statis (<code class="font-mono">-static</code>)</span>
          — Menyertakan pustaka runtime ke dalam binary untuk mencegah error DLL / Entry Point Not Found pada MinGW Windows.
        </span>
      </label>
    {/if}

    {#if commandPreview}
      <div class="space-y-1">
        <span class="text-[10.5px] text-[var(--text-muted)]">Pratinjau Perintah</span>
        <pre class="px-2.5 py-1.5 rounded-md text-[11px] font-mono bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-[var(--text-secondary)] overflow-x-auto whitespace-pre-wrap break-all">{commandPreview}</pre>
      </div>
    {/if}
  </div>
{/if}

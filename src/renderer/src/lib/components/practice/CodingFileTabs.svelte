<script>
  import { Code2, Globe, Loader2, Lock } from 'lucide-svelte'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'

  let {
    files = [],
    activeFileName = '',
    dirtyFiles = {},
    language = 'Python',
    languageMode = 'restricted',
    canSwitchLanguage = false,
    selectableLanguages = [],
    savedLanguages = [],
    isSwitchingLanguage = false,
    isRunning = false,
    isSubmitting = false,
    isBugGateActive = false,
    saveState = 'saved',
    onSelectFile = () => {},
    onSwitchLanguage = () => {}
  } = $props()

  const isMultiFile = $derived(files.length > 1)
</script>

<div
  class="shrink-0 flex items-stretch justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 min-h-[36px]"
>
  <div class="flex items-stretch min-w-0 overflow-x-auto">
    {#if isMultiFile}
      {#each files as file (file.name)}
        {@const isActive = file.name === activeFileName}
        {@const isDirty = Boolean(dirtyFiles[file.name])}
        <button
          type="button"
          onclick={() => onSelectFile(file.name)}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono border-r border-[var(--border-subtle)] transition-colors shrink-0 relative
            {isActive
              ? 'bg-[var(--bg-primary)] text-[var(--text-primary)] font-medium'
              : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]/60'}"
        >
          {#if isActive}
            <span
              class="absolute top-0 left-0 right-0 h-[2px] bg-[var(--accent-blue)]"
              aria-hidden="true"
            ></span>
          {/if}
          {#if file.readOnly}
            <Lock class="w-3 h-3 text-[var(--text-muted)] shrink-0" />
          {/if}
          <span class="truncate max-w-[180px]">{file.name}</span>
          {#if isDirty && !file.readOnly}
            <span
              class="w-1.5 h-1.5 rounded-full bg-[var(--accent-yellow)] shrink-0"
              aria-label="Belum disimpan"
            ></span>
          {/if}
        </button>
      {/each}
    {:else}
      {@const singleFile = files[0]}
      <div class="flex items-center gap-2.5 px-3.5 py-1.5 text-xs min-w-0">
        {#if canSwitchLanguage}
          <div class="inline-flex items-center gap-1.5">
            <Globe class="w-3.5 h-3.5 text-[var(--accent-green)] shrink-0" />
            <select
              value={language}
              disabled={isSwitchingLanguage || isRunning || isSubmitting}
              onchange={(e) => onSwitchLanguage(e.currentTarget.value)}
              title={languageMode === 'free'
                ? 'Bahasa bebas — pilih bahasa pemrograman apa pun'
                : `Pilih bahasa yang diizinkan (${selectableLanguages.join(', ')})`}
              class="px-2 py-0.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-sans font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] cursor-pointer disabled:opacity-50"
            >
              {#each selectableLanguages as langOpt (langOpt)}
                <option value={langOpt}>
                  {langOpt}{savedLanguages.includes(langOpt) && langOpt !== language ? ' •' : ''}
                </option>
              {/each}
            </select>
            {#if isSwitchingLanguage}
              <Loader2 class="w-3 h-3 animate-spin text-[var(--accent-blue)]" />
            {/if}
          </div>
          {#if singleFile?.name}
            <span class="text-[var(--text-muted)] font-sans text-[11px] truncate hidden sm:inline">
              {singleFile.name}
            </span>
          {/if}
        {:else}
          <div class="inline-flex items-center gap-1.5 font-sans text-[var(--text-primary)] min-w-0">
            <Code2 class="w-3.5 h-3.5 text-[var(--accent-cyan)] shrink-0" />
            <span class="truncate">{singleFile?.name || `solution (${language})`}</span>
          </div>
          <span class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)] shrink-0">
            <ProgrammingLanguageIcon {language} sizeClass="w-3.5 h-3.5" />
            <span>{language}</span>
          </span>
        {/if}
      </div>
    {/if}
  </div>

  <div class="flex items-center gap-2.5 px-3.5 text-[11px] text-[var(--text-muted)] shrink-0">
    {#if isMultiFile}
      <span class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)] shrink-0">
        <ProgrammingLanguageIcon {language} sizeClass="w-3.5 h-3.5" />
        <span>{language}</span>
      </span>
    {/if}

    {#if isBugGateActive}
      <span class="inline-flex items-center gap-1 text-[var(--accent-yellow)]">
        <Lock class="w-3 h-3" />
        <span>Mode Baca</span>
      </span>
    {:else if saveState !== 'saved'}
      <span
        class={saveState === 'saving'
          ? 'text-[var(--accent-blue)]'
          : 'text-[var(--accent-yellow)]'}
      >
        {saveState === 'saving' ? 'Menyimpan...' : 'Belum disimpan'}
      </span>
    {/if}
  </div>
</div>

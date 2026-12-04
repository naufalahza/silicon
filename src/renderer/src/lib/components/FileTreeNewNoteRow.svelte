<script>
  import { onMount, tick } from 'svelte'
  import { FileText } from 'lucide-svelte'

  let {
    depth = 0,
    siblingItems = [],
    isSubmitting = false,
    onConfirm = async () => false,
    onCancel = () => {}
  } = $props()

  const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
  const INVALID_NAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/

  let noteName = $state('')
  let showEmptyError = $state(false)
  let rowEl = $state(null)
  let inputEl = $state(null)
  let handled = false

  let validationError = $derived.by(() => {
    const raw = noteName.trim()
    if (!raw) {
      return showEmptyError ? 'Nama catatan wajib diisi' : ''
    }

    const baseName = raw.replace(/\.md$/i, '').trim()
    if (!baseName) {
      return 'Nama catatan wajib diisi'
    }
    if (baseName === '.' || baseName === '..' || INVALID_NAME_CHARS_RE.test(baseName)) {
      return 'Nama tidak boleh mengandung karakter khusus atau pemisah folder'
    }
    if (/[. ]$/.test(baseName)) {
      return 'Nama tidak boleh diakhiri dengan titik atau spasi'
    }
    if (WINDOWS_RESERVED_NAME_RE.test(baseName)) {
      return 'Nama tersebut dicadangkan oleh sistem'
    }
    if (baseName.replace(/[. ]+$/, '').toLowerCase() === '.silicon') {
      return 'Nama tersebut tidak dapat digunakan'
    }

    const targetLower = `${baseName.toLowerCase()}.md`
    const conflict = (Array.isArray(siblingItems) ? siblingItems : []).find((sib) => {
      if (!sib) return false
      return String(sib.name || '').toLowerCase() === targetLower
    })

    if (conflict) {
      return 'Sudah ada file dengan nama yang sama'
    }

    return ''
  })

  onMount(async () => {
    await tick()
    inputEl?.focus()
    rowEl?.scrollIntoView({ block: 'nearest' })
  })

  function handleInput() {
    if (showEmptyError && noteName.trim()) {
      showEmptyError = false
    }
  }

  async function submitCreate() {
    if (handled || isSubmitting) return
    const raw = noteName.trim()
    const cleanBase = raw.replace(/\.md$/i, '').trim()
    if (!cleanBase) {
      showEmptyError = true
      inputEl?.focus()
      return
    }
    if (validationError) {
      inputEl?.focus()
      return
    }

    handled = true
    const ok = await onConfirm(cleanBase)
    if (!ok) {
      handled = false
      await tick()
      inputEl?.focus()
    }
  }

  function abortCreate() {
    if (handled || isSubmitting) return
    handled = true
    onCancel()
  }

  function handleBlur() {
    if (handled || isSubmitting) return
    const raw = noteName.trim()
    const cleanBase = raw.replace(/\.md$/i, '').trim()
    if (!cleanBase || validationError) {
      abortCreate()
      return
    }
    submitCreate()
  }

  function handleKeydown(e) {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      submitCreate()
    } else if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
      e.preventDefault()
      abortCreate()
    }
  }
</script>

<div bind:this={rowEl} class="select-none">
  <div
    style="padding-left: {depth * 12 + 10}px"
    class="relative w-full flex items-center gap-1.5 pr-2.5 py-1.5 text-left text-xs font-sans rounded-md"
  >
    <span class="w-3.5 shrink-0"></span>
    <span class="shrink-0 text-[var(--accent-blue)]">
      <FileText class="w-3.5 h-3.5" />
    </span>
    <div class="relative flex-1 min-w-0">
      <input
        bind:this={inputEl}
        bind:value={noteName}
        type="text"
        disabled={isSubmitting}
        placeholder="Nama catatan..."
        aria-label="Nama catatan baru"
        aria-invalid={Boolean(validationError)}
        onclick={(e) => e.stopPropagation()}
        ondblclick={(e) => e.stopPropagation()}
        oninput={handleInput}
        onkeydown={handleKeydown}
        onblur={handleBlur}
        class="w-full px-1.5 py-0.5 text-xs font-sans rounded border {validationError
          ? 'border-[var(--accent-red)] ring-1 ring-[var(--accent-red)]'
          : 'border-[var(--accent-blue)]'} bg-[var(--bg-primary)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text disabled:opacity-60"
      />
      {#if validationError}
        <div
          role="alert"
          class="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 w-max max-w-[172px] rounded-md bg-[var(--accent-red)] px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-white shadow-lg"
        >
          <span
            aria-hidden="true"
            class="absolute -top-1 left-1/2 -translate-x-1/2 h-2 w-2 rotate-45 bg-[var(--accent-red)]"
          ></span>
          <span class="relative block whitespace-normal">{validationError}</span>
        </div>
      {/if}
    </div>
  </div>
</div>

<script>
  import { onMount } from 'svelte'
  import { FolderOpen, ArrowLeft, Plus, AlertCircle } from 'lucide-svelte'

  let {
    initialTemplate = null,
    onBack = () => {},
    onCreated = () => {}
  } = $props()

  let workspaceName = $state('')
  let parentDir = $state('')
  let description = $state('')
  let isSubmitting = $state(false)
  let errorMessage = $state('')

  $effect(() => {
    if (initialTemplate?.title) {
      workspaceName = initialTemplate.title.replace(/\s+/g, '-') + '-Workspace'
      description = initialTemplate.description || ''
    } else {
      workspaceName = ''
      description = ''
    }
    errorMessage = ''
  })

  onMount(async () => {
    try {
      const defaultDir = await window.api?.workspace?.getDefaultDir()
      if (defaultDir && !parentDir) {
        parentDir = defaultDir
      }
    } catch {
      // Fallback tetap kosong hingga dipilih user
    }
  })

  let targetFullPath = $derived.by(() => {
    const base = parentDir.trim().replace(/[\\/]$/, '')
    const name = workspaceName.trim()
    if (!base && !name) return 'Path\\To\\Workspace'
    if (!base) return `Path\\To\\${name}`
    if (!name) return `${base}\\Workspace`
    return `${base}\\${name}`
  })

  async function handleBrowseFolder() {
    try {
      const picked = await window.api?.workspace?.pickDirectory('Pilih Lokasi Folder Induk')
      if (picked) {
        parentDir = picked
        errorMessage = ''
      }
    } catch (err) {
      errorMessage = err?.message || 'Gagal membuka pemilih folder.'
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!workspaceName.trim()) {
      errorMessage = 'Nama workspace wajib diisi.'
      return
    }
    if (!parentDir.trim()) {
      errorMessage = 'Lokasi folder induk wajib diisi.'
      return
    }

    isSubmitting = true
    errorMessage = ''
    try {
      const result = await window.api?.workspace?.create({
        name: workspaceName.trim(),
        parentDir: parentDir.trim(),
        description: description.trim(),
        templateId: initialTemplate?.id ?? null
      })
      if (result) {
        onCreated(result)
      }
    } catch (err) {
      errorMessage = err?.message || 'Gagal menginisialisasi workspace.'
    } finally {
      isSubmitting = false
    }
  }
</script>

<div class="w-full max-w-[560px] mx-auto flex flex-col font-sans py-4">
  <!-- Judul Halaman & Tombol Kembali sesuai create_workspace.png -->
  <div class="mb-3">
    <h1 class="text-lg font-medium text-[var(--text-primary)] mb-2">
      {initialTemplate?.title ? `Workspace Baru (${initialTemplate.title})` : 'Workspace Baru'}
    </h1>
    <button
      type="button"
      onclick={onBack}
      class="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors focus:outline-none"
    >
      <ArrowLeft class="w-3.5 h-3.5" />
      <span>Kembali</span>
    </button>
  </div>

  <!-- Kotak Kartu Utama Form -->
  <form
    onsubmit={handleSubmit}
    class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 flex flex-col space-y-5 shadow-lg"
  >
    {#if errorMessage}
      <div
        class="flex items-center gap-2 p-3 rounded-lg bg-[#E06C75]/15 border border-[#E06C75]/40 text-xs text-[#E06C75]"
      >
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span>{errorMessage}</span>
      </div>
    {/if}

    <!-- Nama Workspace -->
    <div>
      <label
        for="workspace-name"
        class="block text-xs font-medium text-[var(--text-primary)] mb-1.5"
      >
        Nama Workspace
      </label>
      <input
        id="workspace-name"
        type="text"
        bind:value={workspaceName}
        placeholder="Nama workspace"
        class="w-full sm:w-4/5 px-3 py-2 text-xs font-sans rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
      />
    </div>

    <!-- Lokasi Folder Induk -->
    <div>
      <label
        for="workspace-dir"
        class="block text-xs font-medium text-[var(--text-primary)] mb-1.5"
      >
        Lokasi Folder Induk
      </label>
      <div class="flex items-center gap-2">
        <input
          id="workspace-dir"
          type="text"
          bind:value={parentDir}
          placeholder="path"
          class="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors"
        />
        <button
          type="button"
          onclick={handleBrowseFolder}
          class="px-3 py-2 rounded-lg text-xs font-sans font-medium border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-1.5 transition-colors shrink-0"
          title="Pilih folder dari sistem"
        >
          <FolderOpen class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
          <span>Pilih</span>
        </button>
      </div>

      <div class="mt-2.5 text-xs">
        <div class="font-sans text-[var(--text-secondary)]">
          Folder workspace yang akan dibuat:
        </div>
        <div class="font-mono text-[var(--text-primary)] mt-0.5 break-all">
          {targetFullPath}
        </div>
      </div>
    </div>

    <!-- Deskripsi Workspace (Opsional) -->
    <div>
      <label
        for="workspace-desc"
        class="block text-xs font-medium text-[var(--text-primary)] mb-1.5"
      >
        Deskripsi Workspace (Opsional)
      </label>
      <textarea
        id="workspace-desc"
        rows="5"
        bind:value={description}
        placeholder="Tulis deskripsi disini"
        class="w-full px-3 py-2.5 text-xs font-sans rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] transition-colors resize-none"
      ></textarea>
    </div>

    <!-- Tombol Aksi di Kanan Bawah -->
    <div class="pt-4 flex justify-end">
      <button
        type="submit"
        disabled={isSubmitting}
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-semibold bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        <Plus class="w-3.5 h-3.5 stroke-[2.2]" />
        <span>{isSubmitting ? 'Membuat Workspace...' : 'Buat dan Buka Workspace'}</span>
      </button>
    </div>
  </form>
</div>

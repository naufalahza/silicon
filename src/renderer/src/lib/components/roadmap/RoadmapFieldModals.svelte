<script>
  import { tick } from 'svelte'
  import { Plus, X, Trash2 } from 'lucide-svelte'
  import { backdropDismiss } from '../../actions/backdropDismiss.js'

  let {
    isEmptyFieldModalOpen = $bindable(false),
    fieldPendingDelete = $bindable(null),
    fields = [],
    isCreatingEmptyField = $bindable(false),
    isDeletingField = false,
    onCreateEmptyField = async () => null,
    onConfirmDeleteField = async () => {}
  } = $props()

  let emptyFieldNameInput = $state('')
  let emptyFieldDescInput = $state('')
  let emptyFieldError = $state('')
  let emptyFieldNameInputEl = $state(null)

  export async function openCreateEmptyFieldModal() {
    emptyFieldNameInput = ''
    emptyFieldDescInput = ''
    emptyFieldError = ''
    isEmptyFieldModalOpen = true
    await tick()
    emptyFieldNameInputEl?.focus()
  }

  async function handleEmptyFieldSubmit(e) {
    e?.preventDefault()
    if (isCreatingEmptyField) return
    const cleanName = emptyFieldNameInput.trim()
    if (!cleanName) {
      emptyFieldError = 'Nama bidang wajib diisi.'
      return
    }
    const alreadyExists = fields.some(
      (f) => String(f?.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (alreadyExists) {
      emptyFieldError = `Bidang "${cleanName}" sudah ada di workspace ini.`
      return
    }

    emptyFieldError = ''
    isCreatingEmptyField = true
    try {
      const createdName = await onCreateEmptyField({
        fieldName: cleanName,
        description: emptyFieldDescInput.trim()
      })
      if (createdName) {
        isEmptyFieldModalOpen = false
        emptyFieldNameInput = ''
        emptyFieldDescInput = ''
      }
    } catch (err) {
      emptyFieldError = err?.message || 'Gagal membuat bidang kosong.'
    } finally {
      isCreatingEmptyField = false
    }
  }
</script>

{#if isEmptyFieldModalOpen}
  <div
    use:backdropDismiss={() => {
      if (!isCreatingEmptyField) isEmptyFieldModalOpen = false
    }}
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
  >
    <div
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-labelledby="empty-field-modal-title"
      class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
    >
      <div class="flex items-center justify-between mb-3">
        <h3 id="empty-field-modal-title" class="text-sm font-sans font-semibold text-[var(--text-primary)]">
          Buat Bidang Kosong
        </h3>
        <button
          type="button"
          disabled={isCreatingEmptyField}
          onclick={() => (isEmptyFieldModalOpen = false)}
          aria-label="Tutup dialog buat bidang kosong"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <p class="text-xs font-sans text-[var(--text-secondary)] mb-4 leading-relaxed">
        Buat bidang pembelajaran baru tanpa AI. Bidang akan langsung dibuka dalam Mode Editor agar Anda dapat menyusun node, kelompok, dan relasi secara manual.
      </p>

      <form onsubmit={handleEmptyFieldSubmit} class="space-y-3.5">
        <div>
          <label
            for="empty-field-name-input"
            class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1.5"
          >
            Nama Bidang
          </label>
          <input
            id="empty-field-name-input"
            bind:this={emptyFieldNameInputEl}
            type="text"
            bind:value={emptyFieldNameInput}
            oninput={() => {
              if (emptyFieldError) emptyFieldError = ''
            }}
            placeholder="Contoh: Arsitektur Komputer, Jaringan Komputer..."
            class="w-full h-10 px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
          />
        </div>

        <div>
          <label
            for="empty-field-desc-input"
            class="block text-[11px] font-sans text-[var(--text-secondary)] mb-1.5"
          >
            Deskripsi Singkat <span class="text-[var(--text-muted)]">(opsional)</span>
          </label>
          <textarea
            id="empty-field-desc-input"
            rows="3"
            bind:value={emptyFieldDescInput}
            placeholder="Cakupan topik atau tujuan belajar bidang ini..."
            class="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] resize-none leading-relaxed select-text"
          ></textarea>
        </div>

        {#if emptyFieldError}
          <div class="px-3 py-2 rounded-lg border border-[var(--accent-red)]/40 bg-[var(--accent-red)]/10 text-[11px] font-sans text-[var(--accent-red)]">
            {emptyFieldError}
          </div>
        {/if}

        <div class="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isCreatingEmptyField}
            onclick={() => (isEmptyFieldModalOpen = false)}
            class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!emptyFieldNameInput.trim() || isCreatingEmptyField}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{isCreatingEmptyField ? 'Membuat...' : 'Buat & Buka Editor'}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

{#if fieldPendingDelete}
  <div
    use:backdropDismiss={() => {
      if (!isDeletingField) fieldPendingDelete = null
    }}
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
  >
    <div
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-labelledby="delete-field-modal-title"
      class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
    >
      <div class="flex items-start justify-between gap-3 mb-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="roadmap-delete-modal-icon w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
            <Trash2 class="w-4 h-4" />
          </div>
          <h3 id="delete-field-modal-title" class="text-sm font-sans font-semibold text-[var(--text-primary)] truncate">
            Hapus Bidang "{fieldPendingDelete}"?
          </h3>
        </div>
        <button
          type="button"
          disabled={isDeletingField}
          onclick={() => (fieldPendingDelete = null)}
          aria-label="Tutup dialog konfirmasi"
          class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
      <p class="text-xs font-sans text-[var(--text-secondary)] mb-5 leading-relaxed">
        Tindakan ini akan menghapus bidang <span class="font-sans font-medium text-[var(--text-primary)]">{fieldPendingDelete}</span> beserta data roadmap terkait secara permanen. Catatan dan berkas bebas Anda di workspace tetap aman dan tidak akan dihapus.
      </p>
      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={isDeletingField}
          onclick={() => (fieldPendingDelete = null)}
          class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={isDeletingField}
          onclick={onConfirmDeleteField}
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-red)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-60 transition-opacity"
        >
          <Trash2 class="w-3.5 h-3.5" />
          <span>{isDeletingField ? 'Menghapus...' : 'Hapus Bidang'}</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .roadmap-delete-modal-icon {
    background-color: color-mix(in srgb, var(--accent-red) 15%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent-red) 35%, transparent);
    color: var(--accent-red);
  }
</style>

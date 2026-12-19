<script>
  import { Plus, Pencil, Trash2, RotateCcw } from 'lucide-svelte'

  let {
    settings,
    workspacePath = '',
    skills = [],
    showAiGeneral = false,
    showSkills = false,
    onCreateSkill = () => {},
    onEditSkill = () => {},
    onResetSkill = () => {},
    onDeleteSkill = () => {},
    onToggleSkill = () => {}
  } = $props()
</script>

{#if showAiGeneral}
  <div class="space-y-3">
    <div>
      <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        Umum
      </h2>
      <p class="text-xs text-[var(--text-muted)] mt-0.5">
        Atur posisi tombol akses daftar Thread pada bilah samping serta tab dan panel yang terbuka saat membuka workspace.
      </p>
    </div>

    <div
      class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]/60"
    >
      <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <label for="ai-thread-pos-combobox" class="text-xs font-medium text-[var(--text-primary)]">
            Posisi Tombol Akses Thread
          </label>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Pilih bilah sisi kiri atau kanan untuk menampilkan tombol akses daftar Thread.
          </div>
        </div>
        <select
          id="ai-thread-pos-combobox"
          bind:value={settings.ai.threadButtonPosition}
          class="px-3 py-1.5 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] shrink-0"
        >
          <option value="left">Kiri</option>
          <option value="right">Kanan</option>
        </select>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Buka Chat AI Secara Default
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Otomatis membuka tab Chat AI ketika membuka workspace.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.ai.openChatByDefault}
          aria-label="Buka Chat AI Secara Default"
          onclick={() => (settings.ai.openChatByDefault = !settings.ai.openChatByDefault)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.ai.openChatByDefault
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.ai.openChatByDefault
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>

      <div class="p-4 flex items-center justify-between gap-4">
        <div>
          <div class="text-xs font-medium text-[var(--text-primary)]">
            Buka Thread Secara Default
          </div>
          <div class="text-[11px] text-[var(--text-muted)] mt-0.5">
            Otomatis menampilkan panel daftar Thread ketika membuka workspace.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.ai.openThreadByDefault}
          aria-label="Buka Thread Secara Default"
          onclick={() => (settings.ai.openThreadByDefault = !settings.ai.openThreadByDefault)}
          class="w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 {settings.ai.openThreadByDefault
            ? 'bg-[var(--accent-blue)]'
            : 'bg-[var(--border-color)]'}"
        >
          <span
            class="block w-4 h-4 rounded-full bg-white shadow transition-transform {settings.ai.openThreadByDefault
              ? 'translate-x-4'
              : 'translate-x-0'}"
          ></span>
        </button>
      </div>
    </div>
  </div>
{/if}

{#if showSkills}
  <div class="space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div>
        <h2 class="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Skills
        </h2>
        <p class="text-xs text-[var(--text-muted)] mt-0.5">
          Atur skill dan pedoman modular yang membekali kemampuan asisten AI. Klik ubah atau Tambah Skill untuk mengedit di tab utama.
        </p>
      </div>
      {#if workspacePath}
        <button
          type="button"
          onclick={onCreateSkill}
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
        >
          <Plus class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
          <span>Tambah Skill</span>
        </button>
      {/if}
    </div>

    {#if !workspacePath}
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]"
      >
        Buka sebuah workspace terlebih dahulu untuk melihat dan mengatur daftar skill.
      </div>
    {:else if skills.length === 0}
      <div
        class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 text-center text-xs text-[var(--text-muted)]"
      >
        Belum ada skill terdaftar pada workspace ini. Klik "Tambah Skill" untuk membuat pedoman baru.
      </div>
    {:else}
      <div class="space-y-2.5">
        {#each skills as skill (skill.id)}
          <div
            class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 flex items-start justify-between gap-3"
          >
            <div class="min-w-0 space-y-1.5">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
                  {skill.name}
                </span>
                <span
                  class="text-[10px] px-1.5 py-0.5 rounded font-medium {skill.enabled
                    ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)]'
                    : 'bg-[var(--bg-primary)] text-[var(--text-muted)]'}"
                >
                  {skill.enabled ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              {#if skill.description}
                <p class="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  {skill.description}
                </p>
              {/if}
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onclick={() => onEditSkill(skill)}
                title="Ubah skill"
                aria-label={`Ubah skill ${skill.name}`}
                class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Pencil class="w-3.5 h-3.5" />
              </button>
              {#if skill.isBuiltIn}
                <button
                  type="button"
                  onclick={() => onResetSkill(skill)}
                  title="Reset skill ke setelan default"
                  aria-label={`Reset skill ${skill.name} ke setelan default`}
                  class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-yellow)] hover:bg-[var(--accent-yellow)]/10 transition-colors"
                >
                  <RotateCcw class="w-3.5 h-3.5" />
                </button>
              {:else}
                <button
                  type="button"
                  onclick={() => onDeleteSkill(skill)}
                  title="Hapus skill"
                  aria-label={`Hapus skill ${skill.name}`}
                  class="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              {/if}
              <button
                type="button"
                role="switch"
                aria-checked={skill.enabled}
                aria-label={`Aktifkan skill ${skill.name}`}
                onclick={() => onToggleSkill(skill)}
                class="ml-1 w-9 h-5 rounded-full transition-colors p-0.5 {skill.enabled
                  ? 'bg-[var(--accent-blue)]'
                  : 'bg-[var(--border-color)]'}"
              >
                <span
                  class="block w-4 h-4 rounded-full bg-white shadow transition-transform {skill.enabled
                    ? 'translate-x-4'
                    : 'translate-x-0'}"
                ></span>
              </button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}

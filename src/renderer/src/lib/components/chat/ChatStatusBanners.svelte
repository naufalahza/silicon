<script>
  import {
    AlertCircle,
    X,
    Loader2,
    ExternalLink,
    LogIn,
    Settings,
    RotateCcw,
    ShieldAlert
  } from 'lucide-svelte'

  let {
    activeError = null,
    canOAuth = false,
    isAuthenticatingAcp = false,
    acpAuthProgress = null,
    isBusy = false,
    pendingPermission = null,
    isRespondingPermission = false,
    onDismissError = () => {},
    onCancelAuth = () => {},
    onAuthenticate = () => {},
    onOpenAiSettings = () => {},
    onRetry = () => {},
    onRespondPermission = () => {}
  } = $props()
</script>

{#if activeError}
  <div
    role="alert"
    class="rounded-xl border border-[color-mix(in_srgb,var(--accent-red)_35%,transparent)] bg-[color-mix(in_srgb,var(--accent-red)_12%,var(--bg-secondary))] px-3.5 py-3 flex flex-col gap-2.5 shadow-lg select-text"
  >
    <div class="flex items-start justify-between gap-2.5">
      <div class="flex items-start gap-2 min-w-0">
        <AlertCircle class="w-4 h-4 text-[var(--accent-red)] shrink-0 mt-0.5" />
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
              {activeError.isRateLimit
                ? 'Batas Penggunaan AI Tercapai'
                : activeError.needsSettings
                  ? 'Konfigurasi Layanan AI Diperlukan'
                  : 'Layanan AI Tidak Dapat Merespons'}
            </span>
            {#if activeError.provider}
              <span class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                {activeError.provider}
              </span>
            {/if}
          </div>
          <p class="text-xs font-sans text-[var(--text-secondary)] mt-1 leading-relaxed break-words">
            {activeError.message}
          </p>
        </div>
      </div>
      <button
        type="button"
        onclick={onDismissError}
        class="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded transition-colors shrink-0"
        aria-label="Tutup pesan galat"
      >
        <X class="w-3.5 h-3.5" />
      </button>
    </div>

    {#if isAuthenticatingAcp && acpAuthProgress}
      <div class="rounded-lg bg-[var(--bg-surface)] px-3 py-2 flex flex-col gap-2">
        <div class="flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
          <div class="flex items-center gap-2 min-w-0">
            <Loader2 class="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" />
            <span class="leading-snug">{acpAuthProgress.message}</span>
          </div>
          <button
            type="button"
            onclick={() => onCancelAuth(activeError.agentId)}
            class="px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--bg-primary)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_12%,transparent)] shrink-0"
          >
            Batalkan
          </button>
        </div>
        {#if acpAuthProgress.authUrl}
          <div>
            <button
              type="button"
              onclick={() => window.api?.acp?.openAuthUrl(acpAuthProgress.authUrl)}
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 transition-opacity"
            >
              <ExternalLink class="w-3 h-3" />
              <span>Buka Tautan Login di Browser</span>
            </button>
          </div>
        {/if}
      </div>
    {/if}

    <div class="flex items-center flex-wrap gap-2">
      {#if canOAuth}
        <button
          type="button"
          disabled={isAuthenticatingAcp}
          onclick={() => onAuthenticate(activeError.agentId, 'oauth-personal')}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {#if isAuthenticatingAcp}
            <Loader2 class="w-3.5 h-3.5 animate-spin" />
            <span>Menunggu Login...</span>
          {:else}
            <LogIn class="w-3.5 h-3.5" />
            <span>Login Google</span>
          {/if}
        </button>
      {/if}
      {#if activeError.needsSettings}
        <button
          type="button"
          disabled={isAuthenticatingAcp}
          onclick={() => onOpenAiSettings('external-agents')}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium {canOAuth
            ? ' bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            : 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90'} disabled:opacity-50 transition-colors"
        >
          <Settings class="w-3.5 h-3.5" />
          <span>Setelan AI</span>
        </button>
      {/if}
      {#if activeError.retryPayload}
        <button
          type="button"
          onclick={onRetry}
          disabled={isBusy}
          class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-sans font-medium bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          <span>Coba Lagi</span>
        </button>
      {/if}
    </div>
  </div>
{/if}

{#if pendingPermission}
  <div
    role="alertdialog"
    aria-label="Permintaan Izin Agen Eksternal"
    class="rounded-xl bg-[var(--bg-secondary)] backdrop-blur-md p-3.5 shadow-2xl flex flex-col gap-2.5 select-text"
  >
    <div class="flex items-start gap-2.5 min-w-0">
      <ShieldAlert class="w-4 h-4 text-[var(--accent-yellow)] shrink-0 mt-0.5" />
      <div class="min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">
            Permintaan Izin Agen Eksternal
          </span>
          {#if pendingPermission.agentName}
            <span
              class="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent-purple)_14%,transparent)] text-[var(--accent-purple)]"
            >
              {pendingPermission.agentName}
            </span>
          {/if}
        </div>
        <p class="text-xs font-sans text-[var(--text-primary)] mt-1 leading-snug">
          {pendingPermission.title}
        </p>
        {#if pendingPermission.description}
          <p class="text-[11px] font-sans text-[var(--text-secondary)] mt-1 break-all">
            {pendingPermission.description}
          </p>
        {/if}
      </div>
    </div>

    <div class="flex items-center flex-wrap gap-2">
      {#each pendingPermission.options || [] as opt (opt.optionId)}
        {@const isAllow = String(opt.kind || '').startsWith('allow')}
        <button
          type="button"
          disabled={isRespondingPermission}
          onclick={() => onRespondPermission('selected', opt.optionId)}
          class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium transition-colors disabled:opacity-50 {isAllow
            ? 'bg-[var(--accent-blue)] text-[var(--on-accent)] hover:opacity-90'
            : ' bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          {opt.name}
        </button>
      {/each}
      <button
        type="button"
        disabled={isRespondingPermission}
        onclick={() => onRespondPermission('cancelled', null)}
        class="px-3 py-1.5 rounded-lg text-xs font-sans font-medium bg-[color-mix(in_srgb,var(--accent-red)_10%,transparent)] text-[var(--accent-red)] hover:bg-[color-mix(in_srgb,var(--accent-red)_20%,transparent)] disabled:opacity-50 transition-colors"
      >
        Batalkan
      </button>
    </div>
  </div>
{/if}

<script>
  import { CheckCircle2, CircleDot, Circle, Trash2, Globe } from 'lucide-svelte'
  import ProgrammingLanguageIcon from '../ProgrammingLanguageIcon.svelte'
  import { getDifficultyMeta, getFieldBadgeStyle, stripBorderCss } from './practiceUtils.js'

  let {
    items = [],
    category = 'questions',
    showFieldTags = true,
    fields = [],
    roadmaps = {},
    onOpen = () => {},
    onRequestDelete = () => {}
  } = $props()
</script>

<section class="space-y-2.5" data-practice-section={category}>
  <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 overflow-hidden">
    <div class="overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr
            class="border-b border-[var(--border-color)] bg-[var(--bg-surface)]/45 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            <th class="py-2.5 pl-4 pr-2 w-10"></th>
            <th class="py-2.5 px-3">Judul</th>
            {#if showFieldTags}
              <th class="py-2.5 px-3 w-44">Bidang</th>
            {/if}
            <th class="py-2.5 px-3 w-40">Bahasa Pmrgmn.</th>
            <th class="py-2.5 px-3 w-28">Kesulitan</th>
            <th class="py-2.5 pl-2 pr-4 w-12 text-right"></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--border-subtle)] text-xs">
          {#each items as item (item.id)}
            {@const diff = getDifficultyMeta(item.difficulty)}
            {@const qLang = String(item.language || '').trim()}
            {@const langText =
              item.languageMode === 'free'
                ? 'Bebas'
                : item.allowedLanguages?.length > 1
                  ? item.allowedLanguages.join(' / ')
                  : item.language || ''}
            {@const iconLang =
              item.languageMode === 'free'
                ? 'free'
                : item.allowedLanguages?.[0] || item.language || ''}
            <tr
              onclick={() => onOpen(item.path)}
              style="content-visibility: auto; contain-intrinsic-size: auto 48px;"
              class="group cursor-pointer hover:bg-[var(--bg-hover)]/80 transition-colors"
            >
              <td class="py-3 pl-4 pr-2 align-middle">
                {#if item.status === 'solved'}
                  <span title="Selesai">
                    <CheckCircle2 class="w-4 h-4 text-[var(--accent-green)]" />
                  </span>
                {:else if item.status === 'attempted'}
                  <span title="Dicoba">
                    <CircleDot class="w-4 h-4 text-[var(--accent-yellow)]" />
                  </span>
                {:else}
                  <span title="Belum Dijawab">
                    <Circle class="w-4 h-4 text-[var(--text-muted)]/55" />
                  </span>
                {/if}
              </td>

              <td class="py-3 px-3 align-middle">
                <span
                  class="block font-medium text-[13px] text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors truncate"
                >
                  {item.title}
                </span>
              </td>

              {#if showFieldTags}
                <td class="py-3 px-3 align-middle">
                  {#if item.field}
                    <span
                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border-0 max-w-[160px] truncate"
                      style={stripBorderCss(getFieldBadgeStyle(item.field, fields, roadmaps))}
                      title={item.field}
                    >
                      {item.field}
                    </span>
                  {:else}
                    <span class="text-[var(--text-muted)]">—</span>
                  {/if}
                </td>
              {/if}

              <td class="py-3 px-3 align-middle">
                {#if category === 'coding'}
                  {#if langText}
                    <span
                      class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)] border-0 bg-transparent"
                      title={item.languageMode === 'free'
                        ? 'Bebas memilih bahasa pemrograman apa pun'
                        : `Bahasa: ${(item.allowedLanguages?.length ? item.allowedLanguages : [item.language]).join(', ')}`}
                    >
                      <ProgrammingLanguageIcon
                        language={iconLang}
                        mode={item.languageMode || 'restricted'}
                        sizeClass="w-3.5 h-3.5"
                      />
                      <span>{langText}</span>
                    </span>
                  {:else}
                    <span class="text-[var(--text-muted)]">—</span>
                  {/if}
                {:else if qLang}
                  <span
                    class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-secondary)] border-0 bg-transparent"
                    title={`Bahasa: ${qLang}`}
                  >
                    <ProgrammingLanguageIcon language={qLang} sizeClass="w-3.5 h-3.5" />
                    <span>{qLang}</span>
                  </span>
                {:else}
                  <span
                    class="inline-flex items-center gap-1.5 text-[11px] font-sans text-[var(--text-muted)] border-0 bg-transparent"
                    title="Tidak terikat bahasa pemrograman tertentu"
                  >
                    <Globe class="w-3.5 h-3.5 opacity-75 shrink-0" />
                    <span>Agnostik</span>
                  </span>
                {/if}
              </td>

              <td class="py-3 px-3 align-middle">
                <span
                  class="inline-flex items-center justify-center min-w-[24px] px-2 py-0.5 rounded-full text-[11px] font-sans font-semibold border-0"
                  style={stripBorderCss(diff.badgeStyle)}
                  title={`${diff.label} (${diff.mode === 'masokis' ? 'Masokis' : 'Normal'})`}
                >
                  {diff.level}
                </span>
              </td>

              <td class="py-3 pl-2 pr-4 align-middle text-right">
                <button
                  type="button"
                  title="Hapus latihan"
                  onclick={(e) => {
                    e.stopPropagation()
                    onRequestDelete(item)
                  }}
                  class="p-1 rounded-md text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/12 transition-opacity"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</section>

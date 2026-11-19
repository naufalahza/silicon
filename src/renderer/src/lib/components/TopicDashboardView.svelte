<script>
  import { onMount, onDestroy } from 'svelte'
  import {
    Sparkles,
    Route,
    ListChecks,
    FilePlus2,
    X,
    ArrowLeft,
    ChevronRight,
    FileText,
    Plus,
    Network,
    BookOpen,
    TrendingUp
  } from 'lucide-svelte'

  let {
    fieldName = '',
    fieldNodes = [],
    isSubmittingNote = false,
    onBackToGraph = () => {},
    onOpenAiChat = () => {},
    onOpenRoadmap = () => {},
    onOpenPractice = () => {},
    onAddSource = () => {},
    onFocusNodeInGraph = () => {},
    onCreateNote = async () => {}
  } = $props()

  let containerEl = $state(null)
  let containerWidth = $state(900)
  let hoveredAxisIdx = $state(null)

  let isNewNoteOpen = $state(false)
  let newNoteTitle = $state('')
  let newNoteSummary = $state('')

  let isWideLayout = $derived(containerWidth >= 780)

  function getMasteryScore(mastery) {
    const m = (mastery || '').toUpperCase()
    if (m === 'MAHIR') return 92
    if (m === 'MENENGAH') return 64
    if (m === 'PEMULA') return 36
    if (m === 'BELUM DIUJI') return 14
    return 50
  }

  function getMasteryMeta(mastery) {
    const m = (mastery || 'PEMULA').toUpperCase()
    if (m === 'MAHIR') {
      return {
        label: 'MAHIR',
        badgeClass: 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
      }
    }
    if (m === 'MENENGAH') {
      return {
        label: 'MENENGAH',
        badgeClass: 'bg-[var(--accent-yellow)]/15 text-[var(--accent-yellow)] border-[var(--accent-yellow)]/30'
      }
    }
    if (m === 'PEMULA') {
      return {
        label: 'PEMULA',
        badgeClass: 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border-[var(--accent-blue)]/30'
      }
    }
    return {
      label: m,
      badgeClass: 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] border-[var(--border-color)]'
    }
  }

  // Ringkasan distribusi penguasaan node dalam topik
  let masteryStats = $derived.by(() => {
    const counts = { mahir: 0, menengah: 0, pemula: 0, belumDiuji: 0 }
    let totalScore = 0
    for (const n of fieldNodes) {
      const m = (n.mastery || '').toUpperCase()
      if (m === 'MAHIR') counts.mahir += 1
      else if (m === 'MENENGAH') counts.menengah += 1
      else if (m === 'PEMULA') counts.pemula += 1
      else counts.belumDiuji += 1
      totalScore += getMasteryScore(m)
    }
    const avg = fieldNodes.length > 0 ? Math.round(totalScore / fieldNodes.length) : 0
    return { ...counts, avg, total: fieldNodes.length }
  })

  // Sumbu Radar Chart (menggunakan node catatan aktual jika >= 3, atau dimensi kompetensi topik)
  let radarAxes = $derived.by(() => {
    if (fieldNodes.length >= 3) {
      return fieldNodes.slice(0, 6).map((n) => ({
        label: n.title.length > 18 ? `${n.title.slice(0, 16)}…` : n.title,
        fullTitle: n.title,
        score: getMasteryScore(n.mastery),
        mastery: (n.mastery || 'PEMULA').toUpperCase()
      }))
    }

    const baseAvg = masteryStats.avg || 25
    const fallbackLabels = [
      'Konsep Dasar',
      'Arsitektur',
      'Implementasi',
      'Analisis Kasus',
      'Optimasi'
    ]
    return fallbackLabels.map((lbl, idx) => {
      const nodeMatch = fieldNodes[idx]
      const score = nodeMatch ? getMasteryScore(nodeMatch.mastery) : Math.max(15, baseAvg - idx * 6)
      return {
        label: lbl,
        fullTitle: nodeMatch ? nodeMatch.title : lbl,
        score,
        mastery: nodeMatch ? (nodeMatch.mastery || 'PEMULA').toUpperCase() : 'BELUM DIUJI'
      }
    })
  })

  // Geometri SVG Radar Chart (viewBox 0 0 420 344)
  const CX = 210
  const CY = 172
  const RADIUS = 104
  const RINGS = [25, 50, 75, 100]

  let radarGeometry = $derived.by(() => {
    const count = radarAxes.length
    const angleStep = (Math.PI * 2) / count

    const ringPolygons = RINGS.map((pct) => {
      const r = (pct / 100) * RADIUS
      const pts = Array.from({ length: count }, (_, i) => {
        const angle = -Math.PI / 2 + i * angleStep
        return `${(CX + Math.cos(angle) * r).toFixed(1)},${(CY + Math.sin(angle) * r).toFixed(1)}`
      })
      return { pct, points: pts.join(' ') }
    })

    const axes = radarAxes.map((axis, i) => {
      const angle = -Math.PI / 2 + i * angleStep
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)
      const outerX = CX + cosA * RADIUS
      const outerY = CY + sinA * RADIUS
      const labelDist = RADIUS + 24
      const labelX = CX + cosA * labelDist
      const labelY = CY + sinA * labelDist

      let textAnchor = 'middle'
      if (cosA > 0.28) textAnchor = 'start'
      else if (cosA < -0.28) textAnchor = 'end'

      const valR = (axis.score / 100) * RADIUS
      const valX = CX + cosA * valR
      const valY = CY + sinA * valR

      return {
        ...axis,
        idx: i,
        outerX,
        outerY,
        labelX,
        labelY,
        textAnchor,
        valX,
        valY
      }
    })

    const valuePolygonPoints = axes
      .map((a) => `${a.valX.toFixed(1)},${a.valY.toFixed(1)}`)
      .join(' ')

    return { ringPolygons, axes, valuePolygonPoints }
  })

  async function handleCreateNoteSubmit(e) {
    e?.preventDefault()
    const cleanTitle = newNoteTitle.trim()
    if (!cleanTitle || isSubmittingNote) return
    await onCreateNote({
      title: cleanTitle,
      field: fieldName,
      summary: newNoteSummary.trim()
    })
    newNoteTitle = ''
    newNoteSummary = ''
    isNewNoteOpen = false
  }

  let resizeObserver = null

  onMount(() => {
    if (containerEl) {
      containerWidth = containerEl.getBoundingClientRect().width || 900
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0) {
            containerWidth = entry.contentRect.width
          }
        }
      })
      resizeObserver.observe(containerEl)
    }
  })

  onDestroy(() => {
    resizeObserver?.disconnect()
  })
</script>

<div
  bind:this={containerEl}
  class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden"
>
  <!-- Top Tab / Navigation Bar (selaras dengan tinggi header sidebar h-9) -->
  <div
    class="h-9 px-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/70 flex items-center justify-between shrink-0 select-none"
  >
    <div class="flex items-center gap-1 min-w-0">
      <button
        type="button"
        onclick={onBackToGraph}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
      >
        <Network class="w-3.5 h-3.5" />
        <span>Graph View</span>
      </button>

      <span class="text-[var(--text-muted)] text-xs">/</span>

      <div
        class="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-sans font-medium text-[var(--text-primary)] min-w-0 max-w-[320px]"
      >
        <BookOpen class="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0" />
        <span class="truncate">{fieldName}</span>
        <button
          type="button"
          onclick={onBackToGraph}
          title="Tutup halaman topik"
          aria-label="Tutup halaman topik"
          class="ml-0.5 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
        >
          <X class="w-3 h-3" />
        </button>
      </div>
    </div>

    <button
      type="button"
      onclick={onBackToGraph}
      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
    >
      <ArrowLeft class="w-3 h-3" />
      <span>Kembali ke Graf</span>
    </button>
  </div>

  <!-- Main Scrollable Topic Dashboard Content -->
  <div class="flex-1 overflow-y-auto px-7 py-6">
    <div class="max-w-[1060px] mx-auto flex flex-col gap-6">
      <!-- Header Row: Nama Topik di kiri, Tombol "Buka Chat AI" di kanan -->
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2 mb-1.5">
            <span
              class="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25"
            >
              Topik Pembelajaran
            </span>
            <span class="text-xs font-mono text-[var(--text-secondary)]">
              {fieldNodes.length} node catatan
            </span>
          </div>
          <h1 class="text-2xl font-sans font-semibold text-[var(--text-primary)] tracking-tight leading-tight">
            {fieldName}
          </h1>
          <p class="text-xs font-sans text-[var(--text-secondary)] mt-1">
            Ringkasan progres, navigasi kurikulum, latihan terarah, dan peta penguasaan konsep dalam Software Engineering.
          </p>
        </div>

        <button
          type="button"
          onclick={() => onOpenAiChat(fieldName)}
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 text-xs font-sans font-medium text-[var(--text-primary)] shadow-sm transition-all shrink-0"
        >
          <Sparkles class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
          <span>Buka Chat AI</span>
        </button>
      </div>

      <!-- Content Grid: Side-by-side saat lebar, Bertumpuk saat sempit -->
      <div
        class="grid gap-6 items-start {isWideLayout
          ? 'grid-cols-[minmax(300px,380px)_1fr]'
          : 'grid-cols-1'}"
      >
        <!-- Kolom Kiri: 3 Aksi Utama Topik + Daftar Node Catatan -->
        <div class="flex flex-col gap-4">
          <!-- Tiga Tombol Aksi Utama (Buka Roadmap, Latihan [Nama Topik], Tambahkan sumber) -->
          <div class="flex flex-col gap-2.5">
            <button
              type="button"
              onclick={() => onOpenRoadmap(fieldName)}
              class="group w-full text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 px-4 py-3 flex items-center justify-between gap-3 transition-all focus:outline-none"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div
                  class="w-8 h-8 rounded-lg bg-[var(--accent-blue)]/12 border border-[var(--accent-blue)]/25 flex items-center justify-center text-[var(--accent-blue)] shrink-0"
                >
                  <Route class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors">
                    Buka Roadmap
                  </div>
                  <div class="text-[11px] font-sans text-[var(--text-secondary)] truncate">
                    Peta kurikulum & urutan subtopik
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-blue)] transition-colors shrink-0" />
            </button>

            <button
              type="button"
              onclick={() => onOpenPractice(fieldName)}
              class="group w-full text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 px-4 py-3 flex items-center justify-between gap-3 transition-all focus:outline-none"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div
                  class="w-8 h-8 rounded-lg bg-[var(--accent-green)]/12 border border-[var(--accent-green)]/25 flex items-center justify-center text-[var(--accent-green)] shrink-0"
                >
                  <ListChecks class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors truncate">
                    Latihan {fieldName}
                  </div>
                  <div class="text-[11px] font-sans text-[var(--text-secondary)] truncate">
                    Soal pemahaman & studi kasus topik
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-blue)] transition-colors shrink-0" />
            </button>

            <button
              type="button"
              onclick={() => onAddSource(fieldName)}
              class="group w-full text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 px-4 py-3 flex items-center justify-between gap-3 transition-all focus:outline-none"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div
                  class="w-8 h-8 rounded-lg bg-[var(--accent-purple)]/12 border border-[var(--accent-purple)]/25 flex items-center justify-center text-[var(--accent-purple)] shrink-0"
                >
                  <FilePlus2 class="w-4 h-4" />
                </div>
                <div class="min-w-0">
                  <div class="text-xs font-sans font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors">
                    Tambahkan sumber
                  </div>
                  <div class="text-[11px] font-sans text-[var(--text-secondary)] truncate">
                    Impor buku, dokumen, atau referensi bacaan
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-blue)] transition-colors shrink-0" />
            </button>
          </div>

          <!-- Daftar Node Catatan di Topik Ini -->
          <div class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 overflow-hidden">
            <div class="px-4 py-2.5 border-b border-[var(--border-color)]/70 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <FileText class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span class="text-xs font-sans font-medium text-[var(--text-primary)]">
                  Catatan Materi
                </span>
              </div>
              <button
                type="button"
                onclick={() => (isNewNoteOpen = !isNewNoteOpen)}
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-sans font-medium text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/10 transition-colors"
              >
                <Plus class="w-3 h-3" />
                <span>Catatan Baru</span>
              </button>
            </div>

            {#if isNewNoteOpen}
              <form
                onsubmit={handleCreateNoteSubmit}
                class="p-3.5 border-b border-[var(--border-color)]/70 bg-[var(--bg-surface)]/50 space-y-2.5"
              >
                <input
                  type="text"
                  bind:value={newNoteTitle}
                  placeholder="Judul node catatan baru..."
                  class="w-full h-9 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <input
                  type="text"
                  bind:value={newNoteSummary}
                  placeholder="Ringkasan singkat konsep (opsional)..."
                  class="w-full h-9 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <div class="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onclick={() => (isNewNoteOpen = false)}
                    class="px-2.5 py-1 rounded-md text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!newNoteTitle.trim() || isSubmittingNote}
                    class="px-3 py-1 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50"
                  >
                    {isSubmittingNote ? 'Menyimpan...' : 'Simpan Catatan'}
                  </button>
                </div>
              </form>
            {/if}

            <div class="divide-y divide-[var(--border-color)]/50 max-h-[280px] overflow-y-auto">
              {#if fieldNodes.length === 0}
                <div class="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                  Belum ada catatan pada topik ini. Klik "Catatan Baru" untuk memulai.
                </div>
              {:else}
                {#each fieldNodes as node (node.id)}
                  {@const meta = getMasteryMeta(node.mastery)}
                  <button
                    type="button"
                    onclick={() => onFocusNodeInGraph(node)}
                    class="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-hover)]/60 transition-colors flex items-center justify-between gap-2.5"
                  >
                    <div class="min-w-0">
                      <div class="text-xs font-sans font-medium text-[var(--text-primary)] truncate">
                        {node.title}
                      </div>
                      {#if node.excerpt}
                        <div class="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                          {node.excerpt}
                        </div>
                      {/if}
                    </div>
                    <span
                      class="text-[10px] font-mono px-2 py-0.5 rounded border shrink-0 {meta.badgeClass}"
                    >
                      {meta.label}
                    </span>
                  </button>
                {/each}
              {/if}
            </div>
          </div>
        </div>

        <!-- Kolom Kanan: Radar Chart Performa Pelajar -->
        <div
          class="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/70 p-5 flex flex-col gap-4 shadow-sm"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-sans font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <TrendingUp class="w-4 h-4 text-[var(--accent-blue)]" />
                <span>Radar Chart Performa Pelajar</span>
              </h2>
              <p class="text-[11px] font-sans text-[var(--text-secondary)] mt-0.5">
                Pemetaan tingkat penguasaan pada setiap subtopik di bidang {fieldName}
              </p>
            </div>

            <div
              class="px-2.5 py-1 rounded-lg bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/30 text-xs font-mono font-semibold text-[var(--accent-blue)] shrink-0"
            >
              Rata-rata: {masteryStats.avg}%
            </div>
          </div>

          <!-- Interactive SVG Radar Chart -->
          <div class="relative w-full flex items-center justify-center py-2">
            <svg
              viewBox="0 0 420 344"
              class="w-full max-w-[440px] h-auto select-none overflow-visible"
              role="img"
              aria-label="Radar Chart Performa Pelajar untuk {fieldName}"
            >
              <!-- Concentric Grid Polygons -->
              {#each radarGeometry.ringPolygons as ring (ring.pct)}
                <polygon
                  points={ring.points}
                  fill="none"
                  stroke="var(--border-color)"
                  stroke-width="1"
                  stroke-opacity={ring.pct === 100 ? '0.85' : '0.45'}
                  stroke-dasharray={ring.pct === 100 ? 'none' : '3 3'}
                />
                <text
                  x={CX + 4}
                  y={CY - (ring.pct / 100) * RADIUS + 10}
                  fill="var(--text-muted)"
                  class="text-[9px] font-mono"
                >
                  {ring.pct}%
                </text>
              {/each}

              <!-- Radial Spokes & Axis Labels -->
              {#each radarGeometry.axes as axis (axis.idx)}
                <line
                  x1={CX}
                  y1={CY}
                  x2={axis.outerX}
                  y2={axis.outerY}
                  stroke="var(--border-color)"
                  stroke-width="1"
                  stroke-opacity={hoveredAxisIdx === axis.idx ? '0.95' : '0.5'}
                />

                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <text
                  x={axis.labelX}
                  y={axis.labelY}
                  text-anchor={axis.textAnchor}
                  dominant-baseline="middle"
                  fill={hoveredAxisIdx === axis.idx ? 'var(--accent-blue)' : 'var(--text-secondary)'}
                  class="text-[11px] font-mono transition-colors cursor-default"
                  onmouseenter={() => (hoveredAxisIdx = axis.idx)}
                  onmouseleave={() => (hoveredAxisIdx = null)}
                >
                  {axis.label}
                </text>
              {/each}

              <!-- Filled Performance Polygon -->
              <polygon
                points={radarGeometry.valuePolygonPoints}
                fill="var(--accent-blue)"
                fill-opacity="0.20"
                stroke="var(--accent-blue)"
                stroke-width="2"
                stroke-linejoin="round"
              />

              <!-- Interactive Vertex Dots -->
              {#each radarGeometry.axes as axis (axis.idx)}
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <g
                  onmouseenter={() => (hoveredAxisIdx = axis.idx)}
                  onmouseleave={() => (hoveredAxisIdx = null)}
                  class="cursor-pointer"
                >
                  <circle
                    cx={axis.valX}
                    cy={axis.valY}
                    r={hoveredAxisIdx === axis.idx ? 10 : 7}
                    fill="var(--accent-blue)"
                    fill-opacity={hoveredAxisIdx === axis.idx ? '0.25' : '0'}
                  />
                  <circle
                    cx={axis.valX}
                    cy={axis.valY}
                    r={hoveredAxisIdx === axis.idx ? 5 : 4}
                    fill="var(--accent-blue)"
                    stroke="var(--bg-primary)"
                    stroke-width="1.5"
                  />
                </g>
              {/each}
            </svg>

            <!-- Hover Tooltip untuk sumbu/titik radar -->
            {#if hoveredAxisIdx !== null && radarGeometry.axes[hoveredAxisIdx]}
              {@const activeAxis = radarGeometry.axes[hoveredAxisIdx]}
              <div
                class="pointer-events-none absolute top-2 right-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur px-3 py-2 shadow-lg text-xs"
              >
                <div class="font-sans font-semibold text-[var(--text-primary)]">
                  {activeAxis.fullTitle}
                </div>
                <div class="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  Skor: <span class="text-[var(--accent-blue)] font-semibold">{activeAxis.score}%</span> · {activeAxis.mastery}
                </div>
              </div>
            {/if}
          </div>

          <!-- Ringkasan Status Penguasaan -->
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border-color)]/60">
            <div class="rounded-lg bg-[var(--bg-secondary)]/80 px-3 py-2">
              <div class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Mahir</div>
              <div class="text-sm font-mono font-semibold text-[var(--accent-green)] mt-0.5">
                {masteryStats.mahir}
              </div>
            </div>
            <div class="rounded-lg bg-[var(--bg-secondary)]/80 px-3 py-2">
              <div class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Menengah</div>
              <div class="text-sm font-mono font-semibold text-[var(--accent-yellow)] mt-0.5">
                {masteryStats.menengah}
              </div>
            </div>
            <div class="rounded-lg bg-[var(--bg-secondary)]/80 px-3 py-2">
              <div class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Pemula</div>
              <div class="text-sm font-mono font-semibold text-[var(--accent-blue)] mt-0.5">
                {masteryStats.pemula}
              </div>
            </div>
            <div class="rounded-lg bg-[var(--bg-secondary)]/80 px-3 py-2">
              <div class="text-[10px] font-mono uppercase text-[var(--text-muted)]">Belum Diuji</div>
              <div class="text-sm font-mono font-semibold text-[var(--text-secondary)] mt-0.5">
                {masteryStats.belumDiuji}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

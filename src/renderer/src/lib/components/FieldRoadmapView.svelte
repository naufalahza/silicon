<script>
  import {
    SvelteFlow,
    Background,
    BackgroundVariant,
    Controls
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import {
    Plus,
    X,
    ArrowLeft,
    ChevronDown,
    Check,
    ExternalLink,
    FileText,
    Upload,
    Sparkles,
    Trash2
  } from 'lucide-svelte'
  import FileTreeItem from './FileTreeItem.svelte'
  import RoadmapFlowNode from './RoadmapFlowNode.svelte'

  const nodeTypes = {
    roadmapTopic: RoadmapFlowNode
  }

  let {
    workspacePath = '',
    fields = [],
    roadmaps = {},
    activeField = $bindable(null),
    onSelectField = () => {},
    onCreateNewFieldPrompt = () => {},
    onDeleteField = async () => {},
    onCreateNoteInWorkspace = async () => {},
    onOpenNoteInEditor = async () => {},
    onRoadmapUpdated = () => {},
    onFileTreeUpdated = () => {},
    onOpenPractice = () => {},
    onNotify = () => {}
  } = $props()

  // Node subtopik yang sedang dipilih untuk ditampilkan pada sidebar kanan
  let selectedNodeId = $state(null)

  // State accordion pada sidebar kanan subtopik
  let isNotesSectionOpen = $state(true)
  let isQuestionsSectionOpen = $state(true)
  let isCodingSectionOpen = $state(true)

  // Form inline di sidebar kanan subtopik
  let isAddingNote = $state(false)
  let newNoteTitle = $state('')
  let isSavingNote = $state(false)

  let isAddingQuestion = $state(false)
  let newQuestionTitle = $state('')
  let newQuestionDifficulty = $state('Sedang')

  let isAddingCoding = $state(false)
  let newCodingTitle = $state('')
  let newCodingDifficulty = $state('Mudah')

  // Form inline untuk menambah Sumber Web di sidebar kiri Roadmap
  let isAddingWebSource = $state(false)
  let newWebTitle = $state('')
  let newWebUrl = $state('')

  // Modal tambah bidang baru dari kartu "+"
  let isNewFieldModalOpen = $state(false)
  let newFieldInput = $state('')

  // Modal konfirmasi hapus bidang
  let fieldPendingDelete = $state(null)
  let isDeletingField = $state(false)

  // State Svelte Flow (wajib $state.raw untuk @xyflow/svelte v2)
  let flowNodes = $state.raw([])
  let flowEdges = $state.raw([])

  let currentRoadmap = $derived(activeField && roadmaps?.[activeField] ? roadmaps[activeField] : null)

  let selectedNode = $derived.by(() => {
    if (!currentRoadmap || !selectedNodeId) return null
    return (currentRoadmap.nodes || []).find((n) => n.id === selectedNodeId) || null
  })

  function computeNodeProgress(node) {
    const qs = Array.isArray(node?.questions) ? node.questions : []
    const cs = Array.isArray(node?.coding) ? node.coding : []
    const totalExercises = qs.length + cs.length

    if (totalExercises === 0) {
      return {
        completed: node?.completed ? 1 : 0,
        total: 1,
        pct: node?.completed ? 100 : 0
      }
    }

    let done = 0
    for (const q of qs) {
      if (q.completed) done += 1
    }
    for (const c of cs) {
      if (c.completed) done += 1
    }

    return {
      completed: done,
      total: totalExercises,
      pct: Math.round((done / totalExercises) * 100)
    }
  }

  let selectedNodeProgress = $derived(selectedNode ? computeNodeProgress(selectedNode) : null)

  // Sinkronkan data DAG roadmap ke nodes & edges Svelte Flow
  $effect(() => {
    if (!currentRoadmap) {
      flowNodes = []
      flowEdges = []
      return
    }

    const rawNodes = Array.isArray(currentRoadmap.nodes) ? currentRoadmap.nodes : []
    const rawEdges = Array.isArray(currentRoadmap.edges) ? currentRoadmap.edges : []

    flowNodes = rawNodes.map((n) => {
      const prog = computeNodeProgress(n)
      return {
        id: n.id,
        type: 'roadmapTopic',
        position: {
          x: Number.isFinite(n.position?.x) ? n.position.x : 0,
          y: Number.isFinite(n.position?.y) ? n.position.y : 0
        },
        selected: n.id === selectedNodeId,
        data: {
          title: n.title,
          progressPct: prog.pct,
          isCompleted: prog.pct >= 100 || Boolean(n.completed),
          completedCount: prog.completed,
          totalCount: prog.total
        }
      }
    })

    flowEdges = rawEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'default',
      selectable: false,
      focusable: false,
      style: 'stroke: var(--roadmap-edge-color, #6b7280); stroke-width: 2.2px;'
    }))
  })

  function getFieldCardMeta(fieldName) {
    const rm = roadmaps?.[fieldName]
    const completed = rm?.progress?.completed ?? 0
    const total = rm?.progress?.total ?? 1
    const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0
    const description =
      rm?.description ||
      `Kurikulum pembelajaran terstruktur untuk bidang ${fieldName} dalam Software Engineering.`
    return {
      completed,
      total,
      pct,
      description
    }
  }

  function getDifficultyBadgeClass(difficulty) {
    const d = String(difficulty || 'Sedang').toLowerCase()
    if (d === 'mudah') {
      return 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
    }
    if (d === 'sulit') {
      return 'bg-[var(--accent-red)]/15 text-[var(--accent-red)] border-[var(--accent-red)]/30'
    }
    return 'bg-[var(--accent-yellow)]/15 text-[var(--accent-yellow)] border-[var(--accent-yellow)]/30'
  }

  function openFieldRoadmap(fieldName) {
    activeField = fieldName
    selectedNodeId = null
    isAddingNote = false
    isAddingQuestion = false
    isAddingCoding = false
    onSelectField(fieldName)
  }

  function closeFieldRoadmap() {
    activeField = null
    selectedNodeId = null
    onSelectField(null)
  }

  function selectRoadmapNode(nodeId) {
    if (!nodeId) return
    selectedNodeId = nodeId
    isAddingNote = false
    isAddingQuestion = false
    isAddingCoding = false
  }

  async function persistCurrentRoadmap(mutatedRoadmap) {
    if (!workspacePath || !activeField || !mutatedRoadmap) return
    try {
      const saved = await window.api?.workspace?.saveRoadmap({
        workspacePath,
        fieldName: activeField,
        roadmap: mutatedRoadmap
      })
      if (saved) {
        onRoadmapUpdated(activeField, saved)
      }
    } catch (err) {
      onNotify('Gagal menyimpan perubahan roadmap', err?.message || 'Terjadi kesalahan.')
    }
  }

  async function handleNodeDragStop({ targetNode, nodes }) {
    if (!currentRoadmap) return
    const movedList = Array.isArray(nodes) && nodes.length > 0 ? nodes : targetNode ? [targetNode] : []
    if (movedList.length === 0) return

    const posMap = new Map(movedList.map((n) => [n.id, n.position]))
    let changed = false
    const next = JSON.parse(JSON.stringify(currentRoadmap))

    for (const rNode of next.nodes || []) {
      const newPos = posMap.get(rNode.id)
      if (!newPos) continue
      const nx = Math.round(newPos.x)
      const ny = Math.round(newPos.y)
      const ox = Math.round(rNode.position?.x ?? 0)
      const oy = Math.round(rNode.position?.y ?? 0)
      if (Math.abs(nx - ox) > 2 || Math.abs(ny - oy) > 2) {
        rNode.position = { x: nx, y: ny }
        changed = true
      }
    }

    if (changed) {
      await persistCurrentRoadmap(next)
    }
  }

  async function toggleNodeCompleted(nodeId) {
    if (!currentRoadmap || !nodeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === nodeId)
    if (!target) return

    const currentProg = computeNodeProgress(target)
    const nextDone = currentProg.pct < 100

    target.completed = nextDone
    if (Array.isArray(target.questions)) {
      target.questions = target.questions.map((q) => ({ ...q, completed: nextDone }))
    }
    if (Array.isArray(target.coding)) {
      target.coding = target.coding.map((c) => ({ ...c, completed: nextDone }))
    }

    await persistCurrentRoadmap(next)
  }

  async function toggleQuestionCompleted(qId) {
    if (!currentRoadmap || !selectedNodeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
    if (!target) return

    for (const q of target.questions || []) {
      if (q.id === qId) {
        q.completed = !q.completed
      }
    }
    target.completed = computeNodeProgress(target).pct >= 100
    await persistCurrentRoadmap(next)
  }

  async function toggleCodingCompleted(cId) {
    if (!currentRoadmap || !selectedNodeId) return
    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
    if (!target) return

    for (const c of target.coding || []) {
      if (c.id === cId) {
        c.completed = !c.completed
      }
    }
    target.completed = computeNodeProgress(target).pct >= 100
    await persistCurrentRoadmap(next)
  }

  async function handleAddSubtopicNote(e) {
    e?.preventDefault()
    const cleanTitle = newNoteTitle.trim()
    if (!cleanTitle || !currentRoadmap || !selectedNodeId || isSavingNote) return
    isSavingNote = true
    try {
      await onCreateNoteInWorkspace({
        title: cleanTitle,
        field: activeField,
        summary: `Catatan materi untuk subtopik **${selectedNode?.title || cleanTitle}** pada bidang *${activeField}*.`,
        openAfterCreate: true
      })

      const next = JSON.parse(JSON.stringify(currentRoadmap))
      const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
      if (target) {
        if (!Array.isArray(target.notes)) target.notes = []
        if (!target.notes.some((n) => n.title.toLowerCase() === cleanTitle.toLowerCase())) {
          target.notes.push({
            id: `note_${Date.now()}`,
            title: cleanTitle
          })
        }
      }
      await persistCurrentRoadmap(next)
      newNoteTitle = ''
      isAddingNote = false
    } finally {
      isSavingNote = false
    }
  }

  async function handleAddSubtopicQuestion(e) {
    e?.preventDefault()
    const cleanTitle = newQuestionTitle.trim()
    if (!cleanTitle || !currentRoadmap || !selectedNodeId) return

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
    if (target) {
      if (!Array.isArray(target.questions)) target.questions = []
      target.questions.push({
        id: `q_${Date.now()}`,
        title: cleanTitle,
        difficulty: newQuestionDifficulty,
        completed: false
      })
      target.completed = computeNodeProgress(target).pct >= 100
    }
    await persistCurrentRoadmap(next)
    newQuestionTitle = ''
    isAddingQuestion = false
  }

  async function handleAddSubtopicCoding(e) {
    e?.preventDefault()
    const cleanTitle = newCodingTitle.trim()
    if (!cleanTitle || !currentRoadmap || !selectedNodeId) return

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    const target = (next.nodes || []).find((n) => n.id === selectedNodeId)
    if (target) {
      if (!Array.isArray(target.coding)) target.coding = []
      target.coding.push({
        id: `c_${Date.now()}`,
        title: cleanTitle,
        difficulty: newCodingDifficulty,
        completed: false
      })
      target.completed = computeNodeProgress(target).pct >= 100
    }
    await persistCurrentRoadmap(next)
    newCodingTitle = ''
    isAddingCoding = false
  }

  async function handleAddWebSource(e) {
    e?.preventDefault()
    const cleanTitle = newWebTitle.trim()
    let cleanUrl = newWebUrl.trim()
    if (!cleanTitle || !cleanUrl || !currentRoadmap) return
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`
    }
    let domain = cleanUrl.replace(/^https?:\/\//i, '')
    if (domain.length > 34) {
      domain = `${domain.slice(0, 32)}...`
    }

    const next = JSON.parse(JSON.stringify(currentRoadmap))
    if (!Array.isArray(next.webSources)) next.webSources = []
    next.webSources.push({
      id: `web_${Date.now()}`,
      title: cleanTitle,
      url: cleanUrl,
      domain
    })
    await persistCurrentRoadmap(next)
    newWebTitle = ''
    newWebUrl = ''
    isAddingWebSource = false
  }

  async function handleImportSourceFiles() {
    if (!workspacePath || !activeField) return
    try {
      const res = await window.api?.workspace?.importSourceFiles({
        workspacePath,
        fieldName: activeField
      })
      if (res) {
        if (res.fileTree) {
          onFileTreeUpdated(res.fileTree)
        }
        if (currentRoadmap && res.fileSources) {
          onRoadmapUpdated(activeField, {
            ...currentRoadmap,
            fileSources: res.fileSources
          })
        }
        onNotify(
          'Sumber file ditambahkan',
          `${res.importedCount} file disimpan ke folder sources/${activeField}`
        )
      }
    } catch (err) {
      onNotify('Gagal mengimpor file sumber', err?.message || 'Terjadi kesalahan.')
    }
  }

  function handleOpenWebSource(url) {
    if (!url) return
    window.api?.workspace?.openExternalUrl?.(url)
  }

  function handleNewFieldSubmit(e) {
    e?.preventDefault()
    const clean = newFieldInput.trim()
    if (!clean) return
    isNewFieldModalOpen = false
    newFieldInput = ''
    onCreateNewFieldPrompt(clean)
  }

  async function confirmDeleteField() {
    const targetField = fieldPendingDelete
    if (!targetField || isDeletingField) return
    isDeletingField = true
    try {
      await onDeleteField(targetField)
      if (activeField && activeField.trim().toLowerCase() === targetField.trim().toLowerCase()) {
        activeField = null
        selectedNodeId = null
      }
      fieldPendingDelete = null
    } catch (err) {
      onNotify('Gagal menghapus bidang', err?.message || 'Terjadi kesalahan saat menghapus bidang.')
    } finally {
      isDeletingField = false
    }
  }
</script>

<div class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] overflow-hidden select-none min-w-0">
  {#if !activeField}
    <!-- ===================================================================== -->
    <!-- STATE 1: HALAMAN MENU BIDANG / PILIHAN BIDANG                         -->
    <!-- ===================================================================== -->
    <div class="flex-1 overflow-y-auto px-10 py-10">
      <div class="max-w-[1140px] mx-auto">
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {#each fields as field (field.name)}
            {@const meta = getFieldCardMeta(field.name)}
            <div
              role="button"
              tabindex="0"
              onclick={() => openFieldRoadmap(field.name)}
              onkeydown={(e) => e.key === 'Enter' && openFieldRoadmap(field.name)}
              class="group min-h-[196px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] hover:border-[var(--accent-blue)]/60 p-6 flex flex-col justify-between transition-all duration-150 cursor-pointer shadow-sm"
            >
              <div>
                <div class="flex items-start justify-between gap-2">
                  <h2 class="text-base font-mono font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors leading-snug">
                    {field.name}
                  </h2>
                  <button
                    type="button"
                    onclick={(e) => {
                      e.stopPropagation()
                      fieldPendingDelete = field.name
                    }}
                    onkeydown={(e) => e.stopPropagation()}
                    title="Hapus bidang {field.name}"
                    aria-label="Hapus bidang {field.name}"
                    class="p-1.5 -mr-1.5 -mt-1 rounded-lg text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-all shrink-0"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
                <p class="mt-2.5 text-xs font-mono text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                  {meta.description}
                </p>
              </div>

              <div class="mt-6">
                <div class="flex items-center justify-between text-xs font-mono mb-2">
                  <span class="text-[var(--text-primary)]">Progress</span>
                  <span class="text-[var(--text-primary)]">{meta.completed}/{meta.total}</span>
                </div>
                <div class="h-2.5 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]/60">
                  <div
                    class="h-full rounded-full bg-[#10b981] transition-all duration-300"
                    style="width: {meta.pct}%"
                  ></div>
                </div>
              </div>
            </div>
          {/each}

          <!-- Kartu "+" untuk Membuat Bidang Pembelajaran Baru -->
          <button
            type="button"
            onclick={() => (isNewFieldModalOpen = true)}
            aria-label="Tambah Bidang Pembelajaran Baru"
            class="group min-h-[196px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)]/60 hover:bg-[var(--bg-surface)] hover:border-[var(--accent-blue)]/60 p-6 flex flex-col items-center justify-center gap-2 transition-all duration-150 cursor-pointer shadow-sm focus:outline-none"
          >
            <Plus class="w-10 h-10 stroke-[1.5] text-[var(--text-secondary)] group-hover:text-[var(--accent-blue)] group-hover:scale-105 transition-all" />
            <span class="text-xs font-mono text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
              Tambah Bidang Baru
            </span>
          </button>
        </div>
      </div>
    </div>
  {:else}
    <!-- ===================================================================== -->
    <!-- STATE 2 & 3: HALAMAN ROADMAP (SVELTE FLOW) & SIDEBAR KANAN SUBTOPIK   -->
    <!-- ===================================================================== -->
    {@const progress = currentRoadmap?.progress || { completed: 0, total: 1 }}
    {@const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0}

    <!-- Top Tab Bar: Roadmap [Nama_Topik] x -->
    <div class="h-9 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-stretch justify-between pr-3 shrink-0">
      <div class="flex items-stretch">
        <div class="inline-flex items-center gap-2.5 px-3.5 bg-[var(--bg-surface)] border-r border-[var(--border-color)] text-xs font-mono font-medium text-[var(--text-primary)]">
          <span class="truncate max-w-[320px]">Roadmap {activeField}</span>
          <button
            type="button"
            onclick={closeFieldRoadmap}
            title="Tutup tab Roadmap"
            aria-label="Tutup tab Roadmap"
            class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- Main 3-Pane Body: [Panel Kiri: Progress & Sumber] | [Tengah: Svelte Flow DAG] | [Kanan: Detail Subtopik] -->
    <div class="flex-1 flex overflow-hidden min-h-0">
      <!-- 1. Kolom Kiri: Progress & Panel Sumber (File Tree + Web) -->
      <aside class="w-[244px] shrink-0 h-full px-4 py-4 flex flex-col gap-4 border-r border-[var(--border-color)]/40 bg-[var(--bg-primary)]">
        <!-- Progress Bar Bidang -->
        <div>
          <div class="flex items-center justify-between text-xs font-mono mb-1.5">
            <span class="text-[var(--text-primary)]">Progress</span>
            <span class="text-[var(--text-primary)]">{progress.completed}/{progress.total}</span>
          </div>
          <div class="h-3 w-full rounded-full bg-[var(--bg-secondary)] overflow-hidden border border-[var(--border-color)]">
            <div
              class="h-full rounded-full bg-[#10b981] transition-all duration-300"
              style="width: {progressPct}%"
            ></div>
          </div>
        </div>

        <!-- Kotak "Sumber" (File & Web) -->
        <div class="flex-1 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 p-3.5 flex flex-col gap-3 min-h-0">
          <div class="text-xs font-mono font-bold text-[var(--text-primary)]">
            Sumber
          </div>

          <!-- Seksi File -->
          <div class="flex-1 flex flex-col min-h-0">
            <div class="pb-1 border-b border-[var(--border-color)] flex items-center justify-between">
              <span class="text-[11px] font-mono text-[var(--text-secondary)]">File</span>
              <button
                type="button"
                onclick={handleImportSourceFiles}
                title="Impor file sumber ke folder sources"
                class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Plus class="w-3.5 h-3.5" />
              </button>
            </div>

            <div class="mt-2 flex-1 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-primary)]/40 p-1.5 overflow-y-auto min-h-[150px]">
              {#if Array.isArray(currentRoadmap?.fileSources) && currentRoadmap.fileSources.length > 0}
                <div class="space-y-0.5">
                  {#each currentRoadmap.fileSources as item (item.relativePath)}
                    <FileTreeItem {item} selectedPath={null} />
                  {/each}
                </div>
              {:else}
                <div class="h-full flex flex-col items-center justify-center text-center px-3 py-6">
                  <span class="text-xs font-mono text-[var(--text-secondary)] mb-2">File Tree</span>
                  <button
                    type="button"
                    onclick={handleImportSourceFiles}
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent-blue)]/60 text-[11px] font-sans text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <Upload class="w-3 h-3" />
                    <span>Impor File</span>
                  </button>
                </div>
              {/if}
            </div>
          </div>

          <!-- Seksi Web -->
          <div class="flex flex-col shrink-0">
            <div class="pb-1 border-b border-[var(--border-color)] flex items-center justify-between">
              <span class="text-[11px] font-mono text-[var(--text-secondary)]">Web</span>
              <button
                type="button"
                onclick={() => (isAddingWebSource = !isAddingWebSource)}
                title="Tambah tautan referensi web"
                class="p-0.5 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Plus class="w-3.5 h-3.5" />
              </button>
            </div>

            {#if isAddingWebSource}
              <form onsubmit={handleAddWebSource} class="mt-2 space-y-1.5 p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                <input
                  type="text"
                  bind:value={newWebTitle}
                  placeholder="Judul referensi web..."
                  class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <input
                  type="text"
                  bind:value={newWebUrl}
                  placeholder="https://..."
                  class="w-full px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                />
                <div class="flex justify-end gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onclick={() => (isAddingWebSource = false)}
                    class="px-2 py-0.5 rounded text-[10px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    class="px-2 py-0.5 rounded text-[10px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B]"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            {/if}

            <div class="mt-2 space-y-2 max-h-[150px] overflow-y-auto">
              {#if Array.isArray(currentRoadmap?.webSources) && currentRoadmap.webSources.length > 0}
                {#each currentRoadmap.webSources as web (web.id)}
                  <button
                    type="button"
                    onclick={() => handleOpenWebSource(web.url)}
                    title={web.url}
                    class="group w-full text-left rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent-blue)]/60 px-3 py-2 transition-colors"
                  >
                    <div class="flex items-center justify-between gap-1.5">
                      <span class="text-xs font-mono font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] truncate">
                        {web.title}
                      </span>
                      <ExternalLink class="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--accent-blue)] shrink-0" />
                    </div>
                    <div class="text-[11px] font-mono text-[var(--text-secondary)] truncate mt-0.5">
                      {web.domain || web.url}
                    </div>
                  </button>
                {/each}
              {:else}
                <div class="py-3 text-center text-[11px] font-mono text-[var(--text-muted)]">
                  Belum ada tautan web.
                </div>
              {/if}
            </div>
          </div>
        </div>
      </aside>

      <!-- 2. Area Tengah: Header & Kanvas Svelte Flow DAG -->
      <div class="flex-1 h-full flex flex-col min-w-0 min-h-0 px-6 pt-4 pb-5">
        <div class="flex items-end justify-between gap-4 shrink-0">
          <div class="min-w-0">
            <button
              type="button"
              onclick={closeFieldRoadmap}
              class="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <ArrowLeft class="w-3.5 h-3.5" />
              <span>Kembali</span>
            </button>

            <h1 class="mt-1.5 text-xl font-mono font-semibold text-[var(--text-primary)] tracking-tight truncate">
              {activeField}
            </h1>
          </div>

          <div class="flex items-center gap-3.5 pb-0.5 shrink-0">
            <!-- Legenda Status Ringkas -->
            <div class="hidden sm:flex items-center gap-3 text-[11px] font-mono text-[var(--text-secondary)]">
              <span class="inline-flex items-center gap-1.5">
                <span class="w-2.5 h-2.5 rounded-sm bg-[#245a44] border border-[#358865]"></span>
                <span>Selesai</span>
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="w-2.5 h-2.5 rounded-sm bg-[#465184] border border-[#6b78ba]"></span>
                <span>Belum Selesai</span>
              </span>
            </div>

            <button
              type="button"
              onclick={() => (fieldPendingDelete = activeField)}
              title="Hapus bidang {activeField}"
              aria-label="Hapus bidang {activeField}"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--accent-red)] hover:border-[var(--accent-red)]/40 hover:bg-[var(--accent-red)]/10 transition-colors"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>Hapus Bidang</span>
            </button>
          </div>
        </div>

        <!-- Kanvas Interaktif Svelte Flow -->
        <div class="roadmap-flow-wrapper mt-3.5 flex-1 min-h-0 relative rounded-2xl border border-[var(--border-color)] overflow-hidden">
          {#key activeField}
            <SvelteFlow
              bind:nodes={flowNodes}
              bind:edges={flowEdges}
              {nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.22, maxZoom: 1.08 }}
              minZoom={0.35}
              maxZoom={1.8}
              nodesConnectable={false}
              edgesFocusable={false}
              deleteKey={null}
              proOptions={{ hideAttribution: true }}
              onnodeclick={({ node }) => selectRoadmapNode(node?.id)}
              onnodedragstop={handleNodeDragStop}
              onpaneclick={() => (selectedNodeId = null)}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={22}
                size={1.6}
                patternColor="var(--roadmap-dot-color)"
              />
              <Controls showLock={false} position="bottom-left" />
            </SvelteFlow>
          {/key}

          {#if !selectedNode}
            <div class="pointer-events-none absolute bottom-3.5 right-4 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/85 backdrop-blur-sm text-[11px] font-sans text-[var(--text-secondary)] shadow-sm">
              Klik topik untuk membuka catatan & latihan
            </div>
          {/if}
        </div>
      </div>

      <!-- 3. Sidebar Kanan Detail Subtopik -->
      {#if selectedNode}
        <aside
          aria-label="Detail Subtopik Roadmap"
          class="w-[330px] shrink-0 h-full border-l border-[var(--border-color)] bg-[var(--bg-secondary)]/80 flex flex-col overflow-y-auto"
        >
          <!-- Header Nama Subtopik -->
          <div class="px-5 pt-5 pb-3.5 border-b border-[var(--border-color)]/70 flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="text-sm font-mono font-bold text-[var(--text-primary)] break-words">
                {selectedNode.title}
              </h2>
              <div class="mt-2 flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onclick={() => toggleNodeCompleted(selectedNode.id)}
                  class="inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded border transition-colors {selectedNodeProgress &&
                  selectedNodeProgress.pct >= 100
                    ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-color)] hover:text-[var(--text-primary)]'}"
                >
                  <Check class="w-3 h-3" />
                  <span>
                    {selectedNodeProgress && selectedNodeProgress.pct >= 100
                      ? 'Selesai'
                      : 'Tandai Selesai'}
                  </span>
                </button>
                {#if selectedNodeProgress}
                  <span class="text-[11px] font-mono text-[var(--text-secondary)]">
                    {selectedNodeProgress.completed}/{selectedNodeProgress.total} ({selectedNodeProgress.pct}%)
                  </span>
                {/if}
              </div>
            </div>

            <button
              type="button"
              onclick={() => (selectedNodeId = null)}
              title="Tutup panel subtopik"
              class="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-5 space-y-6 flex-1">
            <!-- SEKSI 1: Catatan -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isNotesSectionOpen = !isNotesSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isNotesSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Catatan</span>
                </button>

                <button
                  type="button"
                  onclick={() => {
                    isNotesSectionOpen = true
                    isAddingNote = !isAddingNote
                  }}
                  title="Tambah catatan untuk subtopik ini"
                  class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                </button>
              </div>

              {#if isNotesSectionOpen}
                {#if isAddingNote}
                  <form onsubmit={handleAddSubtopicNote} class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                    <input
                      type="text"
                      bind:value={newNoteTitle}
                      placeholder="Judul catatan baru..."
                      class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <div class="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onclick={() => (isAddingNote = false)}
                        class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={!newNoteTitle.trim() || isSavingNote}
                        class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] disabled:opacity-50"
                      >
                        {isSavingNote ? 'Menyimpan...' : 'Tambah'}
                      </button>
                    </div>
                  </form>
                {/if}

                <div class="mt-2.5 space-y-1.5">
                  {#if Array.isArray(selectedNode.notes) && selectedNode.notes.length > 0}
                    {#each selectedNode.notes as note (note.id || note.title)}
                      <button
                        type="button"
                        onclick={() =>
                          onOpenNoteInEditor({
                            title: note.title,
                            subtopic: selectedNode.title,
                            field: activeField
                          })}
                        class="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors flex items-center gap-2"
                      >
                        <FileText class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                        <span class="truncate">{note.title}</span>
                      </button>
                    {/each}
                  {:else}
                    <div class="px-2 py-2 text-[11px] font-mono text-[var(--text-muted)]">
                      Belum ada catatan. Klik + untuk membuat catatan.
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <!-- SEKSI 2: Latihan Soal -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isQuestionsSectionOpen = !isQuestionsSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isQuestionsSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Latihan Soal</span>
                </button>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    onclick={() =>
                      onOpenPractice({
                        mode: 'questions',
                        field: activeField || '',
                        subtopic: selectedNode?.title || ''
                      })}
                    title="Buat latihan soal interaktif dengan AI"
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/14 transition-colors"
                  >
                    <Sparkles class="w-3 h-3" />
                    <span>Uji AI</span>
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      isQuestionsSectionOpen = true
                      isAddingQuestion = !isAddingQuestion
                    }}
                    title="Tambah target latihan soal"
                    class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {#if isQuestionsSectionOpen}
                {#if isAddingQuestion}
                  <form onsubmit={handleAddSubtopicQuestion} class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                    <input
                      type="text"
                      bind:value={newQuestionTitle}
                      placeholder="Judul latihan soal..."
                      class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <div class="flex items-center justify-between gap-2">
                      <select
                        bind:value={newQuestionDifficulty}
                        class="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] focus:outline-none"
                      >
                        <option value="Mudah">Mudah</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Sulit">Sulit</option>
                      </select>
                      <div class="flex gap-1.5">
                        <button
                          type="button"
                          onclick={() => (isAddingQuestion = false)}
                          class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B]"
                        >
                          Tambah
                        </button>
                      </div>
                    </div>
                  </form>
                {/if}

                <div class="mt-2.5">
                  <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                    <span>Judul</span>
                    <span class="text-center">Kesulitan</span>
                    <span class="text-right">Selesai</span>
                  </div>

                  {#if Array.isArray(selectedNode.questions) && selectedNode.questions.length > 0}
                    <div class="divide-y divide-[var(--border-color)]/40">
                      {#each selectedNode.questions as q (q.id)}
                        <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 py-2 text-xs font-mono">
                          <span class="text-[var(--text-primary)] truncate" title={q.title}>
                            {q.title}
                          </span>
                          <div class="flex justify-center">
                            <span
                              class="px-2 py-0.5 rounded-full text-[10px] font-mono border {getDifficultyBadgeClass(
                                q.difficulty
                              )}"
                            >
                              {q.difficulty}
                            </span>
                          </div>
                          <div class="flex justify-end pr-1">
                            <button
                              type="button"
                              onclick={() => toggleQuestionCompleted(q.id)}
                              aria-label="Status selesai {q.title}"
                              class="w-4 h-4 rounded border flex items-center justify-center transition-colors {q.completed
                                ? 'bg-[#10b981] border-[#10b981] text-[#052e16]'
                                : 'border-[var(--text-secondary)] bg-transparent hover:border-[var(--accent-blue)]'}"
                            >
                              {#if q.completed}
                                <Check class="w-3 h-3 stroke-[2.5]" />
                              {/if}
                            </button>
                          </div>
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="py-2.5 text-[11px] font-mono text-[var(--text-muted)]">
                      Belum ada latihan soal pada subtopik ini.
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            <!-- SEKSI 3: Latihan Coding -->
            <div>
              <div class="flex items-center justify-between">
                <button
                  type="button"
                  onclick={() => (isCodingSectionOpen = !isCodingSectionOpen)}
                  class="inline-flex items-center gap-1.5 text-xs font-mono font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)] transition-colors"
                >
                  <ChevronDown
                    class="w-3.5 h-3.5 transition-transform duration-150 {isCodingSectionOpen
                      ? 'rotate-0'
                      : '-rotate-90'}"
                  />
                  <span>Latihan Coding</span>
                </button>

                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    onclick={() =>
                      onOpenPractice({
                        mode: 'coding',
                        field: activeField || '',
                        subtopic: selectedNode?.title || ''
                      })}
                    title="Buat latihan coding interaktif dengan AI"
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan)]/14 transition-colors"
                  >
                    <Sparkles class="w-3 h-3" />
                    <span>Uji AI</span>
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      isCodingSectionOpen = true
                      isAddingCoding = !isAddingCoding
                    }}
                    title="Tambah target latihan coding"
                    class="p-1 rounded text-[var(--text-secondary)] hover:text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {#if isCodingSectionOpen}
                {#if isAddingCoding}
                  <form onsubmit={handleAddSubtopicCoding} class="mt-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2">
                    <input
                      type="text"
                      bind:value={newCodingTitle}
                      placeholder="Judul latihan coding..."
                      class="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
                    />
                    <div class="flex items-center justify-between gap-2">
                      <select
                        bind:value={newCodingDifficulty}
                        class="px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[11px] font-mono text-[var(--text-primary)] focus:outline-none"
                      >
                        <option value="Mudah">Mudah</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Sulit">Sulit</option>
                      </select>
                      <div class="flex gap-1.5">
                        <button
                          type="button"
                          onclick={() => (isAddingCoding = false)}
                          class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-blue)] text-[#21252B]"
                        >
                          Tambah
                        </button>
                      </div>
                    </div>
                  </form>
                {/if}

                <div class="mt-2.5">
                  <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 pb-1.5 border-b border-[var(--border-color)] text-[11px] font-mono text-[var(--text-secondary)]">
                    <span>Judul</span>
                    <span class="text-center">Kesulitan</span>
                    <span class="text-right">Selesai</span>
                  </div>

                  {#if Array.isArray(selectedNode.coding) && selectedNode.coding.length > 0}
                    <div class="divide-y divide-[var(--border-color)]/40">
                      {#each selectedNode.coding as c (c.id)}
                        <div class="grid grid-cols-[1fr_76px_52px] items-center gap-2 py-2 text-xs font-mono">
                          <span class="text-[var(--text-primary)] truncate" title={c.title}>
                            {c.title}
                          </span>
                          <div class="flex justify-center">
                            <span
                              class="px-2 py-0.5 rounded-full text-[10px] font-mono border {getDifficultyBadgeClass(
                                c.difficulty
                              )}"
                            >
                              {c.difficulty}
                            </span>
                          </div>
                          <div class="flex justify-end pr-1">
                            <button
                              type="button"
                              onclick={() => toggleCodingCompleted(c.id)}
                              aria-label="Status selesai {c.title}"
                              class="w-4 h-4 rounded border flex items-center justify-center transition-colors {c.completed
                                ? 'bg-[#10b981] border-[#10b981] text-[#052e16]'
                                : 'border-[var(--text-secondary)] bg-transparent hover:border-[var(--accent-blue)]'}"
                            >
                              {#if c.completed}
                                <Check class="w-3 h-3 stroke-[2.5]" />
                              {/if}
                            </button>
                          </div>
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="py-2.5 text-[11px] font-mono text-[var(--text-muted)]">
                      Belum ada latihan coding pada subtopik ini.
                    </div>
                  {/if}
                </div>
              {/if}
            </div>
          </div>
        </aside>
      {/if}
    </div>
  {/if}

  <!-- Modal Tambah Bidang Baru (saat klik Kartu "+") -->
  {#if isNewFieldModalOpen}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => (isNewFieldModalOpen = false)}
      class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onclick={(e) => e.stopPropagation()}
        class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-mono font-semibold text-[var(--text-primary)]">
            Buat Bidang Pembelajaran Baru
          </h3>
          <button
            type="button"
            onclick={() => (isNewFieldModalOpen = false)}
            class="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <p class="text-xs font-sans text-[var(--text-secondary)] mb-4 leading-relaxed">
          Masukkan nama bidang ilmu yang ingin dipelajari. Tutor AI akan membantu menyusun silabus, memetakan pemahaman awal, dan membuat roadmap kurikulumnya.
        </p>
        <form onsubmit={handleNewFieldSubmit} class="space-y-4">
          <input
            type="text"
            bind:value={newFieldInput}
            placeholder="Contoh: Bahasa Pemrograman C++, Sistem Terdistribusi..."
            class="w-full h-10 px-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)]"
          />
          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              onclick={() => (isNewFieldModalOpen = false)}
              class="px-3.5 py-2 rounded-lg text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!newFieldInput.trim()}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-blue)] text-[#21252B] hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles class="w-3.5 h-3.5" />
              <span>Susun Kurikulum & Roadmap</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  <!-- Modal Konfirmasi Hapus Bidang -->
  {#if fieldPendingDelete}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      onclick={() => {
        if (!isDeletingField) fieldPendingDelete = null
      }}
      class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-labelledby="delete-field-modal-title"
        onclick={(e) => e.stopPropagation()}
        class="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div class="flex items-start justify-between gap-3 mb-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-8 h-8 rounded-lg bg-[var(--accent-red)]/15 border border-[var(--accent-red)]/30 flex items-center justify-center text-[var(--accent-red)] shrink-0">
              <Trash2 class="w-4 h-4" />
            </div>
            <h3 id="delete-field-modal-title" class="text-sm font-mono font-semibold text-[var(--text-primary)] truncate">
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
          Tindakan ini akan menghapus bidang <span class="font-mono font-medium text-[var(--text-primary)]">{fieldPendingDelete}</span> beserta seluruh catatan, file sumber belajar, dan data roadmap terkait secara permanen dari workspace.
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
            onclick={confirmDeleteField}
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-sans font-medium bg-[var(--accent-red)] text-[#21252B] hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            <Trash2 class="w-3.5 h-3.5" />
            <span>{isDeletingField ? 'Menghapus...' : 'Hapus Bidang'}</span>
          </button>
        </div>
      </div>
    </div>
  {/if}

</div>

<style>
  .roadmap-flow-wrapper {
    --roadmap-canvas-bg: #f3f4f6;
    --roadmap-dot-color: #cbd5e1;
    --roadmap-edge-color: #94a3b8;
    background-color: var(--roadmap-canvas-bg);
  }

  :global(html.dark) .roadmap-flow-wrapper {
    --roadmap-canvas-bg: #1e2127;
    --roadmap-dot-color: #3a404d;
    --roadmap-edge-color: #6b7280;
  }

  .roadmap-flow-wrapper :global(.svelte-flow) {
    background-color: var(--roadmap-canvas-bg);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls) {
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    overflow: hidden;
    background: var(--bg-secondary);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button) {
    background-color: var(--bg-secondary);
    border-bottom: 1px solid var(--border-color);
    color: var(--text-secondary);
    fill: currentColor;
    width: 28px;
    height: 28px;
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button:hover) {
    background-color: var(--bg-hover);
    color: var(--text-primary);
  }

  .roadmap-flow-wrapper :global(.svelte-flow__controls-button:last-child) {
    border-bottom: none;
  }
</style>

<script>
  import { onDestroy, tick, untrack } from 'svelte'
  import {
    Bold,
    Italic,
    Strikethrough,
    Code,
    Heading1,
    Heading2,
    Heading3,
    List,
    ListOrdered,
    ListTodo,
    Quote,
    FileCode2,
    Sigma,
    Link2,
    Table,
    Minus,
    Eye,
    ExternalLink,
    Paintbrush,
    Pilcrow,
    ListPlus,
    ChevronRight,
    ChevronDown,
    Check,
    Scissors,
    ClipboardPaste,
    ClipboardType,
    SquareDashedMousePointer,
    FileText,
    Code2,
    Plus,
    X,
    MoreHorizontal,
    Trash2,
    Copy,
    FolderSync,
    Tag,
    Hash,
    Terminal,
    AlignLeft,
    Cpu,
    Wrench
  } from 'lucide-svelte'
  import {
    parseNoteDocument,
    serializeNoteDocument,
    markdownToEditorHtml,
    markdownToReadHtml,
    editorDomToMarkdown,
    renderKatexHtml,
    buildCodeBlockHtml,
    buildMermaidBlockHtml,
    buildMathBlockHtml,
    buildInlineMathHtml,
    buildWikilinkHtml,
    computeNoteStats
  } from '$lib/markdown/noteSerializer.js'
  import { renderEnhancedKatexHtml } from '$lib/markdown/mathUtils.js'
  import { isMermaidLanguage, mermaidAction } from '$lib/markdown/mermaidRenderer.js'
  import { embedAction } from '$lib/markdown/embedRenderer.js'
  import { scrollToFootnoteTarget, scrollToNoteFragment } from '$lib/markdown/footnotePlugin.js'
  import { openWorkspaceRelativeTarget } from '$lib/markdown/workspaceLinkPlugin.js'
  import { isSafeMarkdownLink, isSafeWorkspaceRelativeTarget } from '$lib/markdown/safeLink.js'
  import { getCompactInlineMathHover } from '$lib/stores/mathPreferences.svelte.js'
  import { matchesHotkeyEvent } from '$lib/hotkeys.js'
  import { highlightCodeHtml } from '$lib/code/codeHighlight.js'
  import { formatCodeSnippet } from '$lib/code/codeFormatter.js'
  import {
    parseSkillDocumentClient,
    renderStyledMarkdownSourceHtml,
    readSourceDomTextAndOffsets,
    setSourceDomSelectionOffsets
  } from '$lib/markdown/sourceHighlight.js'

  let {
    note,
    docType = 'note',
    workspacePath = '',
    fields = [],
    allNotes = [],
    fileSaveMode = 'onChange',
    saveNoteHotkey = 'Ctrl + S',
    onSaved = () => {},
    onDirtyChange = () => {},
    onDraftChange = () => {},
    initialMode = null,
    onModeChange = () => {},
    onOpenWikilink = () => {},
    onOpenNoteFile = null,
    fragmentRequest = null,
    onFragmentConsumed = () => {},
    onDeleted = () => {},
    onNotify = () => {}
  } = $props()

  // 2 Mode utama ('editor' | 'read') & 3 Mode tampilan editor ('visual' | 'markdown' | 'raw')
  let mainMode = $state('editor')
  let viewMode = $state('visual')
  let editorMode = $derived(
    mainMode === 'read'
      ? 'read'
      : viewMode === 'markdown'
        ? 'source'
        : viewMode === 'raw'
          ? 'raw'
          : 'visual'
  )
  let isViewMenuOpen = $state(false)
  let viewMenuEl = $state(null)
  const VIEW_MODE_OPTIONS = [
    { id: 'visual', label: 'Visual', icon: FileText },
    { id: 'markdown', label: 'Markdown', icon: Code2 },
    { id: 'raw', label: 'Mentah', icon: FileCode2 }
  ]
  let activeViewOption = $derived(
    VIEW_MODE_OPTIONS.find((opt) => opt.id === viewMode) || VIEW_MODE_OPTIONS[0]
  )
  let rawFileText = $state('')
  let isSourceComposing = false

  // State dokumen yang sedang diedit
  let loadedNotePath = $state(null)
  let frontmatter = $state({
    title: '',
    tags: [],
    links: [],
    extraLines: []
  })
  let markdownBody = $state('')
  let skillMeta = $state({
    id: '',
    description: '',
    enabled: true,
    agents: ['TEACHING_AGENT'],
    tools: ['read_file'],
    isBuiltIn: false
  })
  let isSkillDoc = $derived(docType === 'skill')
  let isDirty = $state(false)
  let saveState = $state('saved') // 'saved' | 'saving' | 'dirty' | 'error'
  let lastSavedContent = $state('')

  // Element refs
  let containerEl = $state(null)
  let editorEl = $state(null)
  let editorScrollEl = $state(null)
  let sourceEditorEl = $state(null)
  let titleInputEl = $state(null)
  let tagInputEl = $state(null)

  // State Properti Tags
  let isAddingTag = $state(false)
  let newTagInput = $state('')

  // Menu titik tiga (More Actions)
  let isMoreMenuOpen = $state(false)
  let isConfirmingDelete = $state(false)

  // Floating Bubble Selection Toolbar
  let bubbleMenu = $state({ visible: false, top: 0, left: 0 })

  // Slash Command Palette (/)
  let slashMenu = $state({
    visible: false,
    top: 0,
    left: 0,
    query: '',
    selectedIndex: 0
  })

  // Wikilink Autocomplete ([[)
  let wikiMenu = $state({
    visible: false,
    top: 0,
    left: 0,
    query: '',
    selectedIndex: 0,
    fromToolbar: false
  })
  let wikiSearchInputEl = $state(null)

  // Interactive KaTeX Math Popover (Live Editor)
  let mathPopover = $state({
    visible: false,
    top: 0,
    left: 0,
    latex: '',
    displayMode: false,
    targetEl: null
  })
  let mathPopoverEl = $state(null)
  let mathTextareaEl = $state(null)
  let mathMeasureEl = $state(null)
  let mathBoxWidth = $state(200)

  // Link Insert Popover
  let linkPopover = $state({
    visible: false,
    top: 0,
    left: 0,
    text: '',
    url: ''
  })

  // Obsidian-Style Right-Click Context Menu
  let editorContextMenu = $state({
    visible: false,
    x: 0,
    y: 0,
    clientX: 0,
    clientY: 0,
    flipSubmenuLeft: false,
    flipSubmenuUp: false,
    activeSubmenu: null,
    hasSelection: false,
    inCodeBlock: false
  })
  let editorContextMenuEl = $state(null)

  let savedSelectionRange = null
  let autoSaveTimer = null
  let focusOutTimer = null
  let loadSeq = 0
  let saveSeq = 0

  const SKILL_AGENT_OPTIONS = [
    { id: 'TEACHING_AGENT', label: 'Tutor AI' },
    { id: 'RESEARCH_AGENT', label: 'Riset Referensi' },
    { id: 'CODING_AGENT', label: 'Mentor Coding' },
    { id: 'EVALUATION_AGENT', label: 'Evaluator' }
  ]

  const SKILL_TOOL_OPTIONS = [
    { id: 'read_file', label: 'Baca File' },
    { id: 'write_file', label: 'Tulis File' },
    { id: 'web_search', label: 'Pencarian Web' },
    { id: 'execute_terminal_script', label: 'Eksekusi Terminal' },
    { id: 'create_streamlit_app', label: 'Simulasi Streamlit' }
  ]

  const SLASH_COMMANDS = [
    { id: 'h1', label: 'Heading 1', desc: 'Judul bagian utama', keywords: 'h1 heading judul besar', icon: Heading1 },
    { id: 'h2', label: 'Heading 2', desc: 'Subjudul bagian', keywords: 'h2 heading subjudul', icon: Heading2 },
    { id: 'h3', label: 'Heading 3', desc: 'Subjudul kecil', keywords: 'h3 heading kecil', icon: Heading3 },
    { id: 'bullet', label: 'Daftar Poin', desc: 'Daftar tidak berurutan', keywords: 'bullet list daftar poin ul', icon: List },
    { id: 'ordered', label: 'Daftar Bernomor', desc: 'Daftar berurutan 1, 2, 3', keywords: 'numbered ordered list angka ol', icon: ListOrdered },
    { id: 'task', label: 'Daftar Periksa', desc: 'Checklist tugas interaktif', keywords: 'todo task checklist centang', icon: ListTodo },
    { id: 'quote', label: 'Kutipan', desc: 'Blok kutipan atau catatan penting', keywords: 'quote blockquote kutipan callout', icon: Quote },
    { id: 'code', label: 'Blok Kode', desc: 'Kode dengan pilihan bahasa', keywords: 'code kode snippet program', icon: FileCode2 },
    { id: 'mermaid', label: 'Diagram Mermaid', desc: 'Flowchart, sequence, ERD, state diagram', keywords: 'mermaid diagram flowchart chart grafik alur sequence', icon: Cpu },
    { id: 'math-block', label: 'Rumus Matematika (Blok)', desc: 'Persamaan LaTeX terpusat', keywords: 'math latex rumus persamaan katex', icon: Sigma },
    { id: 'math-inline', label: 'Rumus Inline', desc: 'Persamaan LaTeX di dalam baris', keywords: 'inline math rumus kecil', icon: Sigma },
    { id: 'wikilink', label: 'Tautan Catatan [[...]]', desc: 'Hubungkan ke catatan lain di graf', keywords: 'wikilink link catatan koneksi graf', icon: Link2 },
    { id: 'table', label: 'Tabel', desc: 'Sisipkan tabel 3 kolom', keywords: 'table tabel grid', icon: Table },
    { id: 'divider', label: 'Garis Pemisah', desc: 'Pembatas horizontal antar bagian', keywords: 'divider hr garis pemisah', icon: Minus }
  ]

  let filteredSlashCommands = $derived.by(() => {
    const q = slashMenu.query.trim().toLowerCase()
    if (!q) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.desc.toLowerCase().includes(q) ||
        cmd.keywords.includes(q)
    )
  })

  let filteredWikiNotes = $derived.by(() => {
    const q = wikiMenu.query.trim().toLowerCase()
    const currentPath = note?.path || ''
    const candidates = (allNotes || []).filter((n) => n.path !== currentPath)
    if (!q) return candidates.slice(0, 8)
    return candidates
      .filter(
        (n) =>
          (n.title || '').toLowerCase().includes(q) ||
          (n.field || '').toLowerCase().includes(q) ||
          (Array.isArray(n.aliases) && n.aliases.some((a) => String(a || '').toLowerCase().includes(q)))
      )
      .slice(0, 8)
  })

  let tagSuggestions = $derived.by(() => {
    const existing = new Set((frontmatter.tags || []).map((t) => t.toLowerCase()))
    const q = newTagInput.trim().toLowerCase()
    return (fields || [])
      .map((f) => f.name)
      .filter((name) => !existing.has(name.toLowerCase()) && (!q || name.toLowerCase().includes(q)))
      .slice(0, 6)
  })

  let noteStats = $derived(computeNoteStats(markdownBody))
  let readHtml = $derived(
    editorMode === 'read'
      ? markdownToReadHtml(markdownBody, {
          compactInlineFractions: getCompactInlineMathHover()
        })
      : ''
  )
  let isCanvasEmpty = $derived(!markdownBody.trim())
  let isSourceCanvasEmpty = $derived(editorMode === 'raw' ? !rawFileText : !markdownBody)

  let lastAppliedCompactPref = null
  $effect(() => {
    const compactPref = getCompactInlineMathHover()
    if (compactPref === lastAppliedCompactPref) return
    lastAppliedCompactPref = compactPref
    if (editorMode === 'visual' && editorEl) {
      const inlineNodes = editorEl.querySelectorAll('.wysiwyg-math-inline')
      for (const mathNode of inlineNodes) {
        const rawLatex =
          mathNode.getAttribute('data-latex') || mathNode.getAttribute('data-math-latex') || ''
        if (rawLatex) {
          mathNode.setAttribute('data-math-latex', rawLatex)
          const res = renderEnhancedKatexHtml(rawLatex, {
            displayMode: false,
            compactInlineFractions: compactPref
          })
          if (res.html) {
            mathNode.innerHTML = res.html
            mathNode.classList.toggle('is-compacted-math', Boolean(res.wasCompacted))
          } else {
            mathNode.innerHTML = renderKatexHtml(rawLatex, false, {
              compactInlineFractions: compactPref
            })
            mathNode.classList.remove('is-compacted-math')
          }
        }
      }
    }
  })

  function toggleSkillArrayValue(key, val) {
    if (skillMeta.isBuiltIn && editorMode === 'read') return
    const current = Array.isArray(skillMeta[key]) ? skillMeta[key] : []
    const next = current.includes(val)
      ? current.length > 1
        ? current.filter((item) => item !== val)
        : current
      : [...current, val]
    skillMeta = { ...skillMeta, [key]: next }
    markDirtyAndScheduleSave()
  }

  function buildSkillSnapshot() {
    return JSON.stringify({
      name: (frontmatter.title || skillMeta.id || '').trim(),
      description: String(skillMeta.description || ''),
      enabled: skillMeta.enabled !== false,
      agents: [...(skillMeta.agents || ['TEACHING_AGENT'])],
      tools: [...(skillMeta.tools || ['read_file'])],
      instructions: String(markdownBody || '').trim()
    })
  }

  function buildSerializedMarkdownFromFields() {
    if (isSkillDoc) {
      const agentsYaml = (skillMeta.agents?.length ? skillMeta.agents : ['TEACHING_AGENT'])
        .map((a) => `  - ${a}`)
        .join('\n')
      const toolsYaml = (skillMeta.tools?.length ? skillMeta.tools : ['read_file'])
        .map((t) => `  - ${t}`)
        .join('\n')
      const cleanDesc = String(skillMeta.description || '').replace(/\r?\n/g, ' ').trim()
      const descLine = cleanDesc ? `description: ${cleanDesc}` : 'description:'
      return `---\nname: ${(frontmatter.title || skillMeta.id || '').trim()}\n${descLine}\nenabled: ${skillMeta.enabled !== false}\nagents:\n${agentsYaml}\ntools:\n${toolsYaml}\n---\n\n${(markdownBody || '').trim()}\n`
    }
    return serializeNoteDocument(frontmatter, markdownBody)
  }

  function buildFullMarkdown() {
    if (editorMode === 'raw') {
      return String(rawFileText || '')
    }
    return buildSerializedMarkdownFromFields()
  }

  function syncParsedStateFromRaw(rawTextValue) {
    const normalized = String(rawTextValue ?? '').replace(/\r\n/g, '\n')
    if (isSkillDoc) {
      const parsedSkill = parseSkillDocumentClient(skillMeta.id || note?.skillId || '', normalized)
      skillMeta = {
        ...skillMeta,
        description: parsedSkill.description || '',
        enabled: parsedSkill.enabled !== false,
        agents:
          Array.isArray(parsedSkill.agents) && parsedSkill.agents.length > 0
            ? parsedSkill.agents
            : ['TEACHING_AGENT'],
        tools:
          Array.isArray(parsedSkill.tools) && parsedSkill.tools.length > 0
            ? parsedSkill.tools
            : ['read_file']
      }
      frontmatter = {
        ...frontmatter,
        title: parsedSkill.name || skillMeta.id || 'Skill'
      }
      markdownBody = parsedSkill.instructions || ''
      return
    }
    const fallbackTitle = (note?.fileName || 'Tanpa Judul').replace(/\.md$/i, '')
    const parsed = parseNoteDocument(normalized, fallbackTitle)
    frontmatter = parsed.frontmatter
    markdownBody = parsed.body
  }

  // --- Snapshot Undo/Redo Engine (Visual & Source) ---
  let visualUndoStack = []
  let visualUndoIndex = -1
  let lastVisualEditTime = 0
  let lastVisualEditKind = 'init'

  let sourceUndoStack = []
  let sourceUndoIndex = -1
  let lastSourceEditTime = 0
  let lastSourceEditKind = 'init'

  function getVisualCaretOffset(rootEl) {
    if (!rootEl) return 0
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return 0
    const range = sel.getRangeAt(0)
    if (!rootEl.contains(range.endContainer)) return 0
    try {
      const pre = range.cloneRange()
      pre.selectNodeContents(rootEl)
      pre.setEnd(range.endContainer, range.endOffset)
      return pre.toString().length
    } catch {
      return 0
    }
  }

  function setVisualCaretOffset(rootEl, targetOffset) {
    if (!rootEl) return
    const sel = window.getSelection()
    if (!sel) return
    const clamped = Math.max(0, Number(targetOffset) || 0)
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null)
    let pos = 0
    let node = walker.nextNode()
    while (node) {
      const len = node.nodeValue?.length || 0
      if (pos + len >= clamped) {
        const r = document.createRange()
        r.setStart(node, Math.max(0, Math.min(len, clamped - pos)))
        r.collapse(true)
        sel.removeAllRanges()
        sel.addRange(r)
        return
      }
      pos += len
      node = walker.nextNode()
    }
    const r = document.createRange()
    if (clamped === 0 && rootEl.firstElementChild) {
      r.setStart(rootEl.firstElementChild, 0)
      r.collapse(true)
    } else {
      r.selectNodeContents(rootEl)
      r.collapse(false)
    }
    sel.removeAllRanges()
    sel.addRange(r)
  }

  function resetVisualUndoHistory() {
    const html = editorEl ? editorEl.innerHTML : ''
    visualUndoStack = [{ html, markdown: markdownBody || '', caret: 0 }]
    visualUndoIndex = 0
    lastVisualEditTime = 0
    lastVisualEditKind = 'init'
  }

  function recordVisualUndoSnapshot(kind = 'replace', forceNew = false) {
    if (!editorEl || editorMode !== 'visual') return
    const html = editorEl.innerHTML
    const md = editorDomToMarkdown(editorEl)
    const caret = getVisualCaretOffset(editorEl)
    const cur = visualUndoStack[visualUndoIndex]
    if (cur && cur.html === html && cur.markdown === md) {
      cur.caret = caret
      return
    }
    const now = Date.now()
    if (visualUndoIndex < visualUndoStack.length - 1) {
      visualUndoStack = visualUndoStack.slice(0, visualUndoIndex + 1)
    }
    const canMerge =
      !forceNew &&
      visualUndoIndex > 0 &&
      lastVisualEditKind === kind &&
      (kind === 'insert' || kind === 'delete') &&
      now - lastVisualEditTime < 700
    const snap = { html, markdown: md, caret }
    if (canMerge) {
      visualUndoStack[visualUndoIndex] = snap
    } else {
      visualUndoStack.push(snap)
      if (visualUndoStack.length > 150) {
        visualUndoStack.shift()
      }
      visualUndoIndex = visualUndoStack.length - 1
    }
    lastVisualEditTime = now
    lastVisualEditKind = kind
  }

  function performVisualUndo() {
    flushPendingVisualSync()
    if (!editorEl || visualUndoIndex <= 0) return
    visualUndoIndex -= 1
    const snap = visualUndoStack[visualUndoIndex]
    if (!snap) return
    lastVisualEditKind = 'replace'
    lastVisualEditTime = 0
    editorEl.innerHTML = snap.html
    markdownBody = snap.markdown
    setVisualCaretOffset(editorEl, snap.caret)
    markDirtyAndScheduleSave()
  }

  function performVisualRedo() {
    flushPendingVisualSync()
    if (!editorEl || visualUndoIndex >= visualUndoStack.length - 1) return
    visualUndoIndex += 1
    const snap = visualUndoStack[visualUndoIndex]
    if (!snap) return
    lastVisualEditKind = 'replace'
    lastVisualEditTime = 0
    editorEl.innerHTML = snap.html
    markdownBody = snap.markdown
    setVisualCaretOffset(editorEl, snap.caret)
    markDirtyAndScheduleSave()
  }

  function getActiveSourceText(mode = editorMode) {
    return mode === 'raw' ? rawFileText : markdownBody
  }

  function applySourceTextValue(nextText, { mode = editorMode } = {}) {
    const clean = String(nextText ?? '').replace(/\r\n/g, '\n')
    if (mode === 'raw') {
      rawFileText = clean
      syncParsedStateFromRaw(clean)
    } else {
      markdownBody = clean
    }
  }

  function renderSourceDomFromText(
    text,
    { preserveSelection = false, selStart = null, selEnd = null } = {}
  ) {
    if (!sourceEditorEl) return
    let targetStart = selStart
    let targetEnd = selEnd
    if (preserveSelection && (targetStart === null || targetEnd === null)) {
      const current = readSourceDomTextAndOffsets(sourceEditorEl)
      targetStart = current.selStart
      targetEnd = current.selEnd
    }
    sourceEditorEl.innerHTML = renderStyledMarkdownSourceHtml(String(text ?? ''), {
      isRawDocument: editorMode === 'raw'
    })
    if (targetStart !== null && targetEnd !== null) {
      setSourceDomSelectionOffsets(sourceEditorEl, targetStart, targetEnd)
    }
  }

  async function hydrateSourceDom() {
    await tick()
    if (sourceEditorEl && (editorMode === 'source' || editorMode === 'raw')) {
      renderSourceDomFromText(getActiveSourceText())
    }
  }

  function resetSourceUndoHistory(initialText = getActiveSourceText()) {
    sourceUndoStack = [{ text: String(initialText ?? ''), selStart: 0, selEnd: 0 }]
    sourceUndoIndex = 0
    lastSourceEditTime = 0
    lastSourceEditKind = 'init'
  }

  function recordSourceUndoSnapshot(text, selStart = 0, selEnd = 0, kind = 'replace', forceNew = false) {
    const clean = String(text || '')
    const cur = sourceUndoStack[sourceUndoIndex]
    if (cur && cur.text === clean) {
      cur.selStart = selStart
      cur.selEnd = selEnd
      return
    }
    const now = Date.now()
    if (sourceUndoIndex < sourceUndoStack.length - 1) {
      sourceUndoStack = sourceUndoStack.slice(0, sourceUndoIndex + 1)
    }
    const canMerge =
      !forceNew &&
      sourceUndoIndex > 0 &&
      lastSourceEditKind === kind &&
      (kind === 'insert' || kind === 'delete') &&
      now - lastSourceEditTime < 700
    const snap = { text: clean, selStart, selEnd }
    if (canMerge) {
      sourceUndoStack[sourceUndoIndex] = snap
    } else {
      sourceUndoStack.push(snap)
      if (sourceUndoStack.length > 150) {
        sourceUndoStack.shift()
      }
      sourceUndoIndex = sourceUndoStack.length - 1
    }
    lastSourceEditTime = now
    lastSourceEditKind = kind
  }

  async function performSourceUndo() {
    cancelPendingSourceHighlight()
    if (sourceUndoIndex <= 0) return
    sourceUndoIndex -= 1
    const snap = sourceUndoStack[sourceUndoIndex]
    if (!snap) return
    lastSourceEditKind = 'replace'
    lastSourceEditTime = 0
    applySourceTextValue(snap.text)
    await tick()
    if (sourceEditorEl) {
      renderSourceDomFromText(snap.text, {
        selStart: snap.selStart,
        selEnd: snap.selEnd
      })
    }
    markDirtyAndScheduleSave()
  }

  async function performSourceRedo() {
    cancelPendingSourceHighlight()
    if (sourceUndoIndex >= sourceUndoStack.length - 1) return
    sourceUndoIndex += 1
    const snap = sourceUndoStack[sourceUndoIndex]
    if (!snap) return
    lastSourceEditKind = 'replace'
    lastSourceEditTime = 0
    applySourceTextValue(snap.text)
    await tick()
    if (sourceEditorEl) {
      renderSourceDomFromText(snap.text, {
        selStart: snap.selStart,
        selEnd: snap.selEnd
      })
    }
    markDirtyAndScheduleSave()
  }

  async function hydrateVisualDom() {
    await tick()
    if (editorEl && editorMode === 'visual') {
      editorEl.innerHTML = markdownToEditorHtml(markdownBody, {
        compactInlineFractions: getCompactInlineMathHover()
      })
    }
  }

  async function loadNoteIntoEditor(targetNote) {
    if (!targetNote?.path) return
    const myLoadSeq = ++loadSeq
    clearTimeout(autoSaveTimer)
    clearTimeout(focusOutTimer)
    focusOutTimer = null
    loadedNotePath = targetNote.path
    mainMode = initialMode?.mainMode === 'read' ? 'read' : 'editor'
    viewMode = ['visual', 'markdown', 'raw'].includes(initialMode?.viewMode)
      ? initialMode.viewMode
      : 'visual'
    if (isSkillDoc) {
      const sData = targetNote.skillData || {}
      const sId = sData.id || targetNote.skillId || ''
      const parsedSkill = parseSkillDocumentClient(sId, targetNote.content || '')
      const useParsed = Boolean(targetNote.isDirty || !targetNote.skillData)
      const resolvedInstructions = useParsed
        ? parsedSkill.instructions || ''
        : typeof sData.instructions === 'string'
          ? sData.instructions
          : parsedSkill.instructions || ''
      const rawAgents = useParsed ? parsedSkill.agents : sData.agents
      const rawTools = useParsed ? parsedSkill.tools : sData.tools
      skillMeta = {
        id: sId,
        description: (useParsed ? parsedSkill.description : sData.description) || '',
        enabled: (useParsed ? parsedSkill.enabled : sData.enabled) !== false,
        agents: Array.isArray(rawAgents) && rawAgents.length > 0 ? [...rawAgents] : ['TEACHING_AGENT'],
        tools: Array.isArray(rawTools) && rawTools.length > 0 ? [...rawTools] : ['read_file'],
        isBuiltIn: Boolean(sData.isBuiltIn)
      }
      frontmatter = {
        title: (useParsed ? parsedSkill.name : sData.name) || sId || 'Skill',
        tags: [],
        links: [],
        extraLines: []
      }
      markdownBody = resolvedInstructions
      rawFileText = targetNote.content
        ? String(targetNote.content).replace(/\r\n/g, '\n')
        : buildSerializedMarkdownFromFields()
      lastSavedContent = buildSkillSnapshot()
      isDirty = Boolean(targetNote.isDirty)
      saveState = isDirty ? 'dirty' : 'saved'
      onDirtyChange(targetNote.path, isDirty)
      closeAllPopovers()
      await hydrateVisualDom()
      if (myLoadSeq !== loadSeq) return
      await hydrateSourceDom()
      if (myLoadSeq !== loadSeq) return
      resetVisualUndoHistory()
      resetSourceUndoHistory()
      const isNewStarterSkill = !skillMeta.isBuiltIn && /^skill-baru(?:-\d+)?$/i.test(sId)
      if (isNewStarterSkill && editorMode !== 'read' && editorMode !== 'raw') {
        await tick()
        if (myLoadSeq !== loadSeq) return
        titleInputEl?.focus()
        titleInputEl?.select()
      }
      return
    }

    const fallbackTitle = (targetNote.fileName || 'Tanpa Judul').replace(/\.md$/i, '')
    const parsed = parseNoteDocument(targetNote.content || '', fallbackTitle)
    frontmatter = parsed.frontmatter
    markdownBody = parsed.body
    rawFileText = targetNote.content
      ? String(targetNote.content).replace(/\r\n/g, '\n')
      : buildSerializedMarkdownFromFields()
    lastSavedContent = targetNote.lastSavedContent ?? (targetNote.content || '')
    isDirty = Boolean(targetNote.isDirty)
    saveState = isDirty ? 'dirty' : 'saved'
    onDirtyChange(targetNote.path, isDirty)
    closeAllPopovers()
    await hydrateVisualDom()
    if (myLoadSeq !== loadSeq) return
    await hydrateSourceDom()
    if (myLoadSeq !== loadSeq) return
    resetVisualUndoHistory()
    resetSourceUndoHistory()
    const isUntitledEmpty =
      !parsed.body.trim() && /^Catatan Baru(\s+\d+)?$/i.test(parsed.frontmatter.title || '')
    if (isUntitledEmpty && editorMode !== 'read') {
      await tick()
      if (myLoadSeq !== loadSeq) return
      titleInputEl?.focus()
      titleInputEl?.select()
    }
    if (
      fragmentRequest?.fragment &&
      fragmentRequest?.path &&
      String(fragmentRequest.path).toLowerCase() === String(targetNote.path || '').toLowerCase()
    ) {
      lastHandledFragmentSeq = fragmentRequest.seq
      await tick()
      if (myLoadSeq !== loadSeq) return
      scrollToActiveNoteFragment(fragmentRequest.fragment)
      onFragmentConsumed(fragmentRequest.seq)
    }
  }

  function scrollToActiveNoteFragment(fragment) {
    if (!fragment) return false
    const rootEl = editorMode === 'visual' ? editorEl : editorMode === 'read' ? editorScrollEl : null
    if (!rootEl) return false
    return scrollToNoteFragment(fragment, rootEl)
  }

  let lastHandledFragmentSeq = -1

  $effect(() => {
    const target = note
    if (target?.path && target.path !== loadedNotePath) {
      untrack(() => {
        loadNoteIntoEditor(target)
      })
    }
  })

  $effect(() => {
    const req = fragmentRequest
    if (
      req?.fragment &&
      req?.path &&
      req.seq !== lastHandledFragmentSeq &&
      loadedNotePath &&
      String(req.path).toLowerCase() === String(loadedNotePath).toLowerCase()
    ) {
      lastHandledFragmentSeq = req.seq
      untrack(() => {
        tick().then(() => {
          scrollToActiveNoteFragment(req.fragment)
          onFragmentConsumed(req.seq)
        })
      })
    }
  })

  function closeAllPopovers() {
    if (mathPopover.visible) {
      closeMathEditor({ restoreEditorCaret: false })
    } else {
      mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
    }
    bubbleMenu = { visible: false, top: 0, left: 0 }
    slashMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }
    wikiMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0, fromToolbar: false }
    linkPopover = { visible: false, top: 0, left: 0, text: '', url: '' }
    isViewMenuOpen = false
    isMoreMenuOpen = false
    isConfirmingDelete = false
    closeEditorContextMenu()
  }

  let visualSyncTimer = null
  let sourceHighlightRafId = null

  function cancelPendingSourceHighlight() {
    if (sourceHighlightRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(sourceHighlightRafId)
      sourceHighlightRafId = null
    }
  }

  function flushPendingVisualSync() {
    if (visualSyncTimer) {
      clearTimeout(visualSyncTimer)
      visualSyncTimer = null
      if (editorEl && editorMode === 'visual') {
        syncMarkdownFromDom()
      }
    }
  }

  function scheduleVisualMarkdownSync() {
    if (!editorEl || editorMode !== 'visual') return
    markDirtyAndScheduleSave()
    if (visualSyncTimer) clearTimeout(visualSyncTimer)
    visualSyncTimer = setTimeout(() => {
      visualSyncTimer = null
      if (editorEl && editorMode === 'visual') {
        syncMarkdownFromDom()
      }
    }, 120)
  }

  function markDirtyAndScheduleSave() {
    if (!note?.path) return
    isDirty = true
    saveState = 'dirty'
    onDirtyChange(note.path, true)

    clearTimeout(autoSaveTimer)
    if (fileSaveMode === 'onChange') {
      autoSaveTimer = setTimeout(() => {
        persistNote(false)
      }, 900)
    }
  }

  function handleContainerFocusOut() {
    clearTimeout(focusOutTimer)
    focusOutTimer = setTimeout(() => {
      focusOutTimer = null
      if (
        fileSaveMode === 'onBlur' &&
        isDirty &&
        containerEl &&
        !containerEl.contains(document.activeElement)
      ) {
        persistNote(false)
      }
    }, 0)
  }

  function syncMarkdownFromDom({ editKind = 'replace', forceNewSnapshot = false } = {}) {
    if (visualSyncTimer) {
      clearTimeout(visualSyncTimer)
      visualSyncTimer = null
    }
    if (!editorEl || editorMode !== 'visual') return
    const prevBody = String(markdownBody || '')
    const nextBody = editorDomToMarkdown(editorEl)
    const inferredKind =
      editKind !== 'replace'
        ? editKind
        : nextBody.length >= prevBody.length
          ? 'insert'
          : 'delete'
    markdownBody = nextBody
    recordVisualUndoSnapshot(inferredKind, forceNewSnapshot)
    markDirtyAndScheduleSave()
  }

  export async function flushSave() {
    if (!isDirty) return
    if (fileSaveMode === 'manual') {
      if (editorMode === 'visual' && editorEl) {
        markdownBody = editorDomToMarkdown(editorEl)
      } else if (editorMode === 'raw') {
        syncParsedStateFromRaw(rawFileText)
      }
      if (note?.path) {
        onDraftChange(note.path, buildFullMarkdown(), lastSavedContent)
      }
      return
    }
    await persistNote(false)
  }

  async function persistNote(renameFile = false) {
    const targetNote = note
    const targetPath = targetNote?.path
    const targetWs = workspacePath
    if (!targetPath || !targetWs) return
    const mySaveSeq = ++saveSeq
    clearTimeout(autoSaveTimer)

    if (editorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    } else if (editorMode === 'raw') {
      syncParsedStateFromRaw(rawFileText)
    }

    if (isSkillDoc) {
      const savedSnap = buildSkillSnapshot()
      if (!renameFile && savedSnap === lastSavedContent && !isDirty) {
        saveState = 'saved'
        return
      }
      saveState = 'saving'
      try {
        const plainAgents = (Array.isArray(skillMeta.agents) ? skillMeta.agents : ['TEACHING_AGENT'])
          .map((a) => String(a || '').trim())
          .filter(Boolean)
        const plainTools = (Array.isArray(skillMeta.tools) ? skillMeta.tools : ['read_file'])
          .map((t) => String(t || '').trim())
          .filter(Boolean)
        const res = await window.api?.settings?.saveSkillFile({
          workspacePath: String(targetWs || ''),
          skillId: String(skillMeta.id || targetNote.skillId || ''),
          name: String((frontmatter.title || skillMeta.id || '').trim() || skillMeta.id || ''),
          description: String(skillMeta.description || ''),
          enabled: skillMeta.enabled !== false,
          agents: plainAgents.length > 0 ? plainAgents : ['TEACHING_AGENT'],
          tools: plainTools.length > 0 ? plainTools : ['read_file'],
          instructions: String(markdownBody || ''),
          renameSlug: Boolean(renameFile)
        })
        if (res?.skill) {
          const nextTabPath = `skill:${res.skill.id}`
          const stillActive = note?.path === targetPath && workspacePath === targetWs
          const hasUnflushedEdits = stillActive && buildSkillSnapshot() !== savedSnap
          if (stillActive && mySaveSeq === saveSeq) {
            if (!hasUnflushedEdits) {
              skillMeta = {
                id: res.skill.id,
                description: res.skill.description || '',
                enabled: res.skill.enabled !== false,
                agents: [...(res.skill.agents || ['TEACHING_AGENT'])],
                tools: [...(res.skill.tools || ['read_file'])],
                isBuiltIn: Boolean(res.skill.isBuiltIn)
              }
              frontmatter = { ...frontmatter, title: res.skill.name || res.skill.id }
              loadedNotePath = nextTabPath
              lastSavedContent = buildSkillSnapshot()
              isDirty = false
              saveState = 'saved'
              onDirtyChange(nextTabPath, false)
            } else {
              loadedNotePath = nextTabPath
              lastSavedContent = savedSnap
              isDirty = true
              saveState = 'dirty'
            }
          }
          onSaved({
            previousPath: targetPath,
            note: {
              ...targetNote,
              id: nextTabPath,
              path: nextTabPath,
              skillId: res.skill.id,
              fileName: `/${res.skill.id}`,
              title: res.skill.name || res.skill.id,
              skillData: res.skill,
              content: res.content
            },
            skills: res.skills
          })
          if (renameFile && res.skill.id !== res.previousSkillId) {
            onNotify('Perintah skill diperbarui', `/${res.skill.id}`)
          }
        }
      } catch (err) {
        if (note?.path === targetPath && mySaveSeq === saveSeq) {
          saveState = 'error'
        }
        onNotify('Gagal menyimpan skill', err?.message || 'Tidak dapat menulis perubahan skill.')
      }
      return
    }

    const savedSnap = buildFullMarkdown()
    const savedTitle = String(frontmatter.title || '')
    if (!renameFile && savedSnap === lastSavedContent && !isDirty) {
      saveState = 'saved'
      return
    }

    saveState = 'saving'
    try {
      const res = await window.api?.workspace?.saveNote({
        workspacePath: String(targetWs || ''),
        filePath: String(targetPath || ''),
        content: String(savedSnap || ''),
        newTitle: savedTitle,
        renameFile: Boolean(renameFile)
      })
      if (res?.note) {
        const stillActive = note?.path === targetPath && workspacePath === targetWs
        const currentSnap = stillActive
          ? editorMode === 'visual' && editorEl
            ? serializeNoteDocument(frontmatter, editorDomToMarkdown(editorEl))
            : buildFullMarkdown()
          : savedSnap
        const hasUnflushedEdits = stillActive && currentSnap !== savedSnap
        if (stillActive && mySaveSeq === saveSeq) {
          lastSavedContent = savedSnap
          loadedNotePath = res.note.path
          if (!hasUnflushedEdits) {
            isDirty = false
            saveState = 'saved'
            onDirtyChange(res.note.path, false)
          } else {
            isDirty = true
            saveState = 'dirty'
          }
        }
        onSaved({
          previousPath: targetPath,
          note: {
            ...res.note,
            title: savedTitle
          },
          workspaceData: res
        })
        if (renameFile && res.note.path !== targetPath) {
          onNotify('Nama file disinkronkan', res.note.fileName)
        }
      }
    } catch (err) {
      if (note?.path === targetPath && mySaveSeq === saveSeq) {
        saveState = 'error'
      }
      onNotify('Gagal menyimpan catatan', err?.message || 'Tidak dapat menulis perubahan ke disk.')
    }
  }

  async function finalizeModeTransition(prevEditorMode, prevViewMode) {
    if (prevEditorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    } else if (prevEditorMode === 'raw') {
      syncParsedStateFromRaw(rawFileText)
    }
    closeAllPopovers()
    if (editorMode === 'raw' && prevViewMode !== 'raw') {
      rawFileText = buildSerializedMarkdownFromFields()
    }
    if (editorMode === 'visual') {
      await hydrateVisualDom()
      resetVisualUndoHistory()
    } else if (editorMode === 'source' || editorMode === 'raw') {
      await hydrateSourceDom()
      resetSourceUndoHistory(getActiveSourceText())
    }
  }

  async function switchMainMode(nextMain) {
    if (nextMain === mainMode) return
    const prevEditorMode = editorMode
    const prevViewMode = viewMode
    mainMode = nextMain
    onModeChange(note?.path, { mainMode, viewMode })
    await finalizeModeTransition(prevEditorMode, prevViewMode)
  }

  async function switchViewMode(nextView) {
    isViewMenuOpen = false
    if (nextView === viewMode && mainMode === 'editor') return
    const prevEditorMode = editorMode
    const prevViewMode = viewMode
    viewMode = nextView
    mainMode = 'editor'
    onModeChange(note?.path, { mainMode, viewMode })
    await finalizeModeTransition(prevEditorMode, prevViewMode)
  }

  // =========================================================================
  // Metadata / Properti Handlers (Judul, Topik/Tags)
  // =========================================================================
  function isDefaultUntitledFile() {
    if (isSkillDoc) {
      return !skillMeta.isBuiltIn && /^skill-baru(?:-\d+)?$/i.test(skillMeta.id || '')
    }
    const baseName = (note?.fileName || '').replace(/\.md$/i, '')
    return /^Catatan Baru(\s+\d+)?$/i.test(baseName)
  }

  function handleTitleInput() {
    markDirtyAndScheduleSave()
  }

  function handleTitleBlur() {
    if (fileSaveMode === 'manual') return
    const cleanTitle = (frontmatter.title || '').trim()
    if (
      cleanTitle &&
      isDefaultUntitledFile() &&
      !(isSkillDoc ? /^skill-baru(?:-\d+)?$/i : /^Catatan Baru(\s+\d+)?$/i).test(cleanTitle)
    ) {
      persistNote(true)
    }
  }

  function handleTitleKeydown(e) {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (fileSaveMode !== 'manual') {
        const cleanTitle = (frontmatter.title || '').trim()
        if (
          cleanTitle &&
          isDefaultUntitledFile() &&
          !(isSkillDoc ? /^skill-baru(?:-\d+)?$/i : /^Catatan Baru(\s+\d+)?$/i).test(cleanTitle)
        ) {
          persistNote(true)
        }
      }
      if (editorMode === 'visual' && editorEl) {
        editorEl.focus()
        const range = document.createRange()
        const firstChild = editorEl.firstChild
        if (firstChild) {
          range.setStart(firstChild, 0)
          range.collapse(true)
          const sel = window.getSelection()
          sel?.removeAllRanges()
          sel?.addRange(range)
        }
      }
    }
  }

  async function openAddTagInput() {
    isAddingTag = true
    await tick()
    tagInputEl?.focus()
  }

  function addTag(rawTag) {
    const clean = String(rawTag || '').trim()
    if (!clean) return
    if (!frontmatter.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      frontmatter = {
        ...frontmatter,
        tags: [...frontmatter.tags, clean]
      }
      markDirtyAndScheduleSave()
    }
    newTagInput = ''
    isAddingTag = false
  }

  function removeTag(tagToRemove) {
    frontmatter = {
      ...frontmatter,
      tags: frontmatter.tags.filter((t) => t !== tagToRemove)
    }
    markDirtyAndScheduleSave()
  }

  // =========================================================================
  // Selection, Caret Positioning & Formatting Commands
  // =========================================================================
  function isNonZeroRect(rect) {
    return Boolean(rect && (rect.width > 0 || rect.height > 0 || rect.top > 0 || rect.left > 0))
  }

  function getValidRangeRect(range) {
    if (!range) return null
    const rect = range.getBoundingClientRect()
    if (isNonZeroRect(rect)) return rect

    const clientRects = range.getClientRects?.()
    if (clientRects && clientRects.length > 0) {
      const candidate = clientRects[clientRects.length - 1]
      if (isNonZeroRect(candidate)) return candidate
    }

    let node = range.startContainer
    if (node && editorEl && node === editorEl) {
      const children = editorEl.children
      if (children.length > 0) {
        const idx = Math.min(Math.max(0, range.startOffset), children.length - 1)
        const childRect = children[idx]?.getBoundingClientRect?.()
        if (isNonZeroRect(childRect)) return childRect
      }
    }

    if (node && node.nodeType === Node.TEXT_NODE) {
      node = node.parentElement
    } else if (node && node.nodeType === Node.ELEMENT_NODE && node.childNodes.length > 0) {
      const idx = Math.min(Math.max(0, range.startOffset), node.childNodes.length - 1)
      const childAtOffset = node.childNodes[idx]
      if (childAtOffset && childAtOffset.nodeType === Node.ELEMENT_NODE && childAtOffset.tagName !== 'BR') {
        const childRect = childAtOffset.getBoundingClientRect?.()
        if (isNonZeroRect(childRect)) return childRect
      }
    }

    if (node && node.nodeType === Node.ELEMENT_NODE) {
      const elRect = node.getBoundingClientRect()
      if (isNonZeroRect(elRect)) return elRect
    }

    return null
  }

  function getRelativeCoordsFromRange(range, { popupWidth = 288, popupHeight = 220, fallbackClient = null } = {}) {
    if (!editorScrollEl) return { top: 80, left: 40 }
    const containerRect = editorScrollEl.getBoundingClientRect()
    const rect = getValidRangeRect(range)

    let rawTop
    let rawLeft
    if (rect) {
      rawTop = rect.bottom - containerRect.top + editorScrollEl.scrollTop + 6
      rawLeft = rect.left - containerRect.left
    } else if (fallbackClient && (fallbackClient.x > 0 || fallbackClient.y > 0)) {
      rawTop = fallbackClient.y - containerRect.top + editorScrollEl.scrollTop + 6
      rawLeft = fallbackClient.x - containerRect.left
    } else {
      rawTop = editorScrollEl.scrollTop + 80
      rawLeft = 48
    }

    const minVisibleTop = editorScrollEl.scrollTop + 12
    const maxVisibleTop = editorScrollEl.scrollTop + Math.max(40, editorScrollEl.clientHeight - popupHeight - 12)
    let top = Math.max(minVisibleTop, rawTop)
    if (top > maxVisibleTop) {
      const anchorTop = rect
        ? rect.top - containerRect.top + editorScrollEl.scrollTop
        : fallbackClient
          ? fallbackClient.y - containerRect.top + editorScrollEl.scrollTop
          : rawTop
      const flippedTop = anchorTop - popupHeight - 6
      top = flippedTop >= minVisibleTop ? flippedTop : maxVisibleTop
    }

    const maxLeft = Math.max(16, containerRect.width - popupWidth - 16)
    const left = Math.max(16, Math.min(maxLeft, rawLeft))
    return { top, left }
  }

  function saveCurrentSelection() {
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0)
      if (editorEl && editorEl.contains(r.commonAncestorContainer)) {
        savedSelectionRange = r.cloneRange()
      }
    }
  }

  function restoreSavedSelection() {
    if (!editorEl) return false
    editorEl.focus()
    if (savedSelectionRange && editorEl.contains(savedSelectionRange.commonAncestorContainer)) {
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(savedSelectionRange)
      return true
    }
    return false
  }

  function isSelectionInsideCodeBlock() {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return false
    let node = sel.anchorNode
    while (node && node !== editorEl) {
      if (node.nodeType === Node.ELEMENT_NODE && (node.classList?.contains('wysiwyg-code-block') || node.classList?.contains('wysiwyg-mermaid-block'))) {
        return true
      }
      node = node.parentNode
    }
    return false
  }

  function getActiveBlockElement() {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !editorEl) return null
    let node = sel.anchorNode
    while (node && node !== editorEl) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toLowerCase()
        if (['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote'].includes(tag)) {
          return node
        }
      }
      node = node.parentNode
    }
    return null
  }

  function placeCaretAtEnd(el) {
    if (!el) return
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  function placeCaretAfterNode(node) {
    if (!node || !node.parentNode) return
    const range = document.createRange()
    range.setStartAfter(node)
    range.collapse(true)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  function execFormat(command, value = null) {
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    document.execCommand(command, false, value)
    bubbleMenu = { ...bubbleMenu, visible: false }
    syncMarkdownFromDom()
  }

  function applyHeading(level) {
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    const activeBlock = getActiveBlockElement()
    const targetTag = `h${level}`
    if (activeBlock && activeBlock.tagName.toLowerCase() === targetTag) {
      document.execCommand('formatBlock', false, 'p')
    } else {
      document.execCommand('formatBlock', false, targetTag)
    }
    bubbleMenu = { ...bubbleMenu, visible: false }
    syncMarkdownFromDom()
  }

  function toggleInlineCode() {
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)

    // Cek apakah sudah berada di dalam <code>
    let parent = range.commonAncestorContainer
    if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentNode
    if (parent && parent.nodeType === Node.ELEMENT_NODE && parent.tagName.toLowerCase() === 'code' && !parent.closest('.wysiwyg-code-block')) {
      const textNode = document.createTextNode(parent.textContent || '')
      parent.parentNode.replaceChild(textNode, parent)
      placeCaretAfterNode(textNode)
      syncMarkdownFromDom()
      return
    }

    const selectedText = range.toString()
    const codeEl = document.createElement('code')
    codeEl.textContent = selectedText || 'kode'
    range.deleteContents()
    range.insertNode(codeEl)
    const space = document.createTextNode('\u00A0')
    codeEl.after(space)
    if (selectedText) {
      placeCaretAfterNode(space)
    } else {
      const r = document.createRange()
      r.selectNodeContents(codeEl)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    bubbleMenu = { ...bubbleMenu, visible: false }
    syncMarkdownFromDom()
  }

  function insertHtmlBlockAtSelection(htmlString, focusSelector = null, options = {}) {
    const { focusAfter = true } = options
    if (!editorEl) return
    editorEl.focus()

    const wrapper = document.createElement('div')
    wrapper.innerHTML = htmlString.trim()
    const newNode = wrapper.firstElementChild
    if (!newNode) return

    const activeBlock = getActiveBlockElement()
    if (activeBlock && activeBlock.parentNode === editorEl) {
      const isEmptyBlock = !activeBlock.textContent?.trim()
      if (isEmptyBlock) {
        activeBlock.replaceWith(newNode)
      } else {
        activeBlock.after(newNode)
      }
    } else {
      editorEl.appendChild(newNode)
    }

    // Pastikan selalu ada paragraf sesudah blok non-teks agar user mudah mengetik di bawahnya
    if (!newNode.nextElementSibling) {
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      newNode.after(p)
    }

    if (focusAfter) {
      if (focusSelector) {
        const target = newNode.querySelector(focusSelector)
        if (target) {
          target.focus()
          placeCaretAtEnd(target)
        }
      } else if (newNode.nextElementSibling) {
        placeCaretAtEnd(newNode.nextElementSibling)
      }
    }

    syncMarkdownFromDom()
    return newNode
  }

  function insertCodeBlock(lang = 'plaintext', initialCode = '') {
    if (isMermaidLanguage(lang)) {
      insertMermaidBlock(initialCode)
      return
    }
    insertHtmlBlockAtSelection(buildCodeBlockHtml(lang, initialCode, true), 'pre code')
  }

  function insertMermaidBlock(initialCode = 'flowchart TD\n    A[Mulai] --> B[Proses]\n    B --> C[Selesai]') {
    const node = insertHtmlBlockAtSelection(buildMermaidBlockHtml(initialCode, true), null)
    if (node) {
      node.setAttribute('data-view', 'code')
      const toggleBtn = node.querySelector('[data-action="toggle-mermaid-view"]')
      if (toggleBtn) toggleBtn.textContent = 'Diagram'
      const codeEl = node.querySelector('.wysiwyg-mermaid-source code')
      if (codeEl) {
        codeEl.focus()
        placeCaretAtEnd(codeEl)
      }
    }
  }

  function insertTaskItem(initialText = '') {
    const html = `<ul><li class="wysiwyg-task-item" data-checked="false"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox" /></label><span class="wysiwyg-task-text"><br></span></li></ul>`
    const ul = insertHtmlBlockAtSelection(html, '.wysiwyg-task-text')
    if (ul) {
      const textSpan = ul.querySelector('.wysiwyg-task-text')
      if (textSpan) {
        if (initialText) {
          textSpan.textContent = String(initialText)
          syncMarkdownFromDom()
        }
        placeCaretAtEnd(textSpan)
      }
    }
  }

  function insertTableBlock() {
    const html = `<table><thead><tr><th>Kolom 1</th><th>Kolom 2</th><th>Kolom 3</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table>`
    insertHtmlBlockAtSelection(html, 'tbody td')
  }

  function insertHorizontalRule() {
    insertHtmlBlockAtSelection('<hr />')
  }

  function resizeMathTextarea() {
    if (!mathTextareaEl) return
    const raw = mathPopover.latex || ''
    const lines = raw.split('\n')
    const longestLine = lines.reduce((best, line) => (line.length > best.length ? line : best), '')
    const measureSample = raw ? longestLine : 'x^2 + y^2 = r^2'
    const containerWidth = editorScrollEl?.clientWidth || 720
    const minW = 200
    const maxW = Math.max(minW, Math.min(580, containerWidth - 36))

    if (mathMeasureEl) {
      mathMeasureEl.textContent = measureSample || ' '
      const measuredW = Math.ceil(mathMeasureEl.getBoundingClientRect().width + 32)
      mathBoxWidth = Math.max(minW, Math.min(maxW, measuredW))
    } else {
      mathBoxWidth = minW
    }

    if (mathPopoverEl) {
      mathPopoverEl.style.width = `${mathBoxWidth}px`
    }
    mathTextareaEl.style.height = 'auto'
    const nextH = Math.min(320, Math.max(24, mathTextareaEl.scrollHeight))
    mathTextareaEl.style.height = `${nextH}px`
    mathTextareaEl.style.overflowY = mathTextareaEl.scrollHeight > 320 ? 'auto' : 'hidden'
  }

  function repositionMathPopover() {
    const targetEl = mathPopover.targetEl
    if (!targetEl || !editorScrollEl) return
    const rect = targetEl.getBoundingClientRect()
    const cRect = editorScrollEl.getBoundingClientRect()
    const boxW = mathBoxWidth || 200
    const maxLeft = Math.max(16, cRect.width - boxW - 16)
    const nextTop = rect.bottom - cRect.top + editorScrollEl.scrollTop + 6
    const nextLeft = Math.max(16, Math.min(maxLeft, rect.left - cRect.left))
    if (mathPopover.top !== nextTop || mathPopover.left !== nextLeft) {
      mathPopover = { ...mathPopover, top: nextTop, left: nextLeft }
    }
  }

  function updateTargetMathLive(rawLatex = '') {
    const targetEl = mathPopover.targetEl
    if (!targetEl) return
    const cleanLatex = String(rawLatex || '').trim()
    targetEl.setAttribute('data-latex', cleanLatex)
    targetEl.setAttribute('data-math-latex', cleanLatex)
    if (mathPopover.displayMode) {
      const holder = targetEl.querySelector('.wysiwyg-math-rendered')
      if (holder) {
        holder.innerHTML = renderKatexHtml(cleanLatex, true)
      }
    } else if (!cleanLatex) {
      targetEl.innerHTML = '<span class="wysiwyg-math-empty">rumus</span>'
      targetEl.classList.remove('is-compacted-math')
    } else {
      const res = renderEnhancedKatexHtml(cleanLatex, {
        displayMode: false,
        compactInlineFractions: getCompactInlineMathHover()
      })
      targetEl.innerHTML =
        res.html ||
        renderKatexHtml(cleanLatex, false, {
          compactInlineFractions: getCompactInlineMathHover()
        })
      targetEl.classList.toggle('is-compacted-math', Boolean(res.wasCompacted))
    }
  }

  async function handleMathInput() {
    updateTargetMathLive(mathPopover.latex)
    resizeMathTextarea()
    syncMarkdownFromDom()
    await tick()
    repositionMathPopover()
  }

  function closeMathEditor({ restoreEditorCaret = false } = {}) {
    const targetEl = mathPopover.targetEl
    const cleanLatex = (mathPopover.latex || '').trim()
    if (targetEl) {
      targetEl.classList.remove('is-math-editing')
      if (!cleanLatex) {
        const fallbackSibling = targetEl.nextElementSibling || targetEl.previousElementSibling
        targetEl.remove()
        if (editorEl && !editorEl.innerHTML.trim()) {
          editorEl.innerHTML = '<p><br></p>'
        }
        syncMarkdownFromDom()
        if (restoreEditorCaret && editorEl) {
          editorEl.focus()
          if (fallbackSibling && editorEl.contains(fallbackSibling)) {
            placeCaretAtEnd(fallbackSibling)
          } else if (editorEl.firstElementChild) {
            placeCaretAtEnd(editorEl.firstElementChild)
          }
        }
      } else if (restoreEditorCaret && editorEl && targetEl.isConnected) {
        editorEl.focus()
        if (mathPopover.displayMode) {
          const nextEl = targetEl.nextElementSibling
          if (nextEl) {
            placeCaretAtEnd(nextEl)
          } else {
            placeCaretAfterNode(targetEl)
          }
        } else {
          const nextSib = targetEl.nextSibling
          if (nextSib && nextSib.nodeType === Node.TEXT_NODE) {
            const range = document.createRange()
            const offset = nextSib.nodeValue?.startsWith('\u00A0') ? 1 : 0
            range.setStart(nextSib, offset)
            range.collapse(true)
            const sel = window.getSelection()
            sel?.removeAllRanges()
            sel?.addRange(range)
          } else {
            placeCaretAfterNode(targetEl)
          }
        }
      }
    }
    mathPopover = { visible: false, top: 0, left: 0, latex: '', displayMode: false, targetEl: null }
  }

  function closeEditorContextMenu() {
    if (!editorContextMenu.visible && !editorContextMenu.activeSubmenu) return
    editorContextMenu = {
      visible: false,
      x: 0,
      y: 0,
      clientX: 0,
      clientY: 0,
      flipSubmenuLeft: false,
      flipSubmenuUp: false,
      activeSubmenu: null,
      hasSelection: false,
      inCodeBlock: false
    }
  }

  function handleWindowMouseDown(e) {
    const target = e.target
    if (!(target instanceof Node)) return
    if (isViewMenuOpen && !viewMenuEl?.contains(target)) {
      isViewMenuOpen = false
    }
    if (editorContextMenu.visible && !editorContextMenuEl?.contains(target)) {
      closeEditorContextMenu()
    }
    if (!mathPopover.visible) return
    if (mathPopoverEl?.contains(target)) return
    if (mathPopover.targetEl?.contains(target)) return
    closeMathEditor({ restoreEditorCaret: false })
  }

  function handleWindowKeydown(e) {
    if (matchesHotkeyEvent(e, saveNoteHotkey)) {
      e.preventDefault()
      persistNote(false)
      return
    }
    if (e.key === 'Escape' && isViewMenuOpen) {
      e.preventDefault()
      isViewMenuOpen = false
      return
    }
    if (e.key === 'Escape' && editorContextMenu.visible) {
      e.preventDefault()
      closeEditorContextMenu()
      restoreSavedSelection()
    }
  }

  async function openMathEditor({ displayMode = false, targetEl = null } = {}) {
    if (mathPopover.visible) {
      if (targetEl && mathPopover.targetEl === targetEl) {
        await tick()
        mathTextareaEl?.focus()
        return
      }
      closeMathEditor({ restoreEditorCaret: false })
    }

    saveCurrentSelection()
    let resolvedTarget = targetEl
    const isBlock = targetEl ? targetEl.classList.contains('wysiwyg-math-block') : Boolean(displayMode)
    let initialLatex = targetEl
      ? targetEl.getAttribute('data-latex') || targetEl.getAttribute('data-math-latex') || ''
      : ''

    if (!resolvedTarget) {
      restoreSavedSelection()
      if (isBlock) {
        resolvedTarget = insertHtmlBlockAtSelection(buildMathBlockHtml(initialLatex, true), null, {
          focusAfter: false
        })
      } else {
        const sel = window.getSelection()
        if (sel && sel.rangeCount > 0 && editorEl?.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0)
          const selectedText = range.toString().trim()
          if (selectedText && !selectedText.includes('\n')) {
            initialLatex = selectedText
          }
          const temp = document.createElement('span')
          temp.innerHTML = buildInlineMathHtml(initialLatex, true, getCompactInlineMathHover())
          resolvedTarget = temp.firstElementChild
          range.deleteContents()
          range.insertNode(resolvedTarget)
          const nextSib = resolvedTarget.nextSibling
          if (
            !nextSib ||
            (nextSib.nodeType === Node.TEXT_NODE &&
              !(nextSib.nodeValue || '').startsWith('\u00A0') &&
              !(nextSib.nodeValue || '').startsWith(' '))
          ) {
            const space = document.createTextNode('\u00A0')
            resolvedTarget.after(space)
          }
          syncMarkdownFromDom()
        } else {
          resolvedTarget = insertHtmlBlockAtSelection(
            `<p>${buildInlineMathHtml(initialLatex, true, getCompactInlineMathHover())}\u00A0</p>`,
            null,
            { focusAfter: false }
          )?.querySelector('.wysiwyg-math-inline')
        }
      }
    }

    if (!resolvedTarget) return
    resolvedTarget.classList.add('is-math-editing')

    let coords = { top: 90, left: 48 }
    if (editorScrollEl) {
      const rect = resolvedTarget.getBoundingClientRect()
      const cRect = editorScrollEl.getBoundingClientRect()
      coords = {
        top: rect.bottom - cRect.top + editorScrollEl.scrollTop + 6,
        left: Math.max(16, Math.min(cRect.width - 220, rect.left - cRect.left))
      }
    }

    mathPopover = {
      visible: true,
      top: coords.top,
      left: coords.left,
      latex: initialLatex,
      displayMode: isBlock,
      targetEl: resolvedTarget
    }

    await tick()
    resizeMathTextarea()
    repositionMathPopover()
    await tick()
    mathTextareaEl?.focus()
    if (mathTextareaEl) {
      const len = mathTextareaEl.value.length
      mathTextareaEl.setSelectionRange(len, len)
    }
    mathPopoverEl?.scrollIntoView?.({ block: 'nearest' })
  }

  function openLinkEditor(fallbackClient = null) {
    saveCurrentSelection()
    const selectedText = savedSelectionRange ? savedSelectionRange.toString() : ''
    const validFallback = fallbackClient && typeof fallbackClient.x === 'number' ? fallbackClient : null
    const coords = getRelativeCoordsFromRange(savedSelectionRange, {
      popupWidth: 288,
      popupHeight: 196,
      fallbackClient: validFallback
    })
    linkPopover = {
      visible: true,
      top: coords.top,
      left: coords.left,
      text: selectedText,
      url: ''
    }
    bubbleMenu = { ...bubbleMenu, visible: false }
  }

  function applyLinkPopover(e) {
    e?.preventDefault()
    const rawInput = linkPopover.url.trim()
    if (!rawInput) return
    const looksLikeWorkspaceFile =
      /^(?:\.\.?\/|\/)/.test(rawInput) ||
      (/\.(?:md|markdown|pdf|png|jpe?g|gif|webp|avif|svg|txt|csv|json|py|js|ts|html?)(?:[?#].*)?$/i.test(
        rawInput
      ) &&
        !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawInput))

    const isWorkspaceLink = looksLikeWorkspaceFile && isSafeWorkspaceRelativeTarget(rawInput)
    let cleanUrl = rawInput
    if (!isWorkspaceLink && !cleanUrl.startsWith('#') && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = `https://${cleanUrl}`
    }
    if (!isWorkspaceLink && !isSafeMarkdownLink(cleanUrl)) {
      onNotify('Tautan tidak valid', 'Gunakan URL https/http, anchor #, atau path berkas relatif di workspace.')
      return
    }

    const label = linkPopover.text.trim() || cleanUrl
    restoreSavedSelection()
    const sel = window.getSelection()
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      const a = document.createElement('a')
      if (isWorkspaceLink) {
        a.className = 'wysiwyg-workspace-link'
        a.setAttribute('data-workspace-href', cleanUrl)
        a.title = cleanUrl
        a.setAttribute('role', 'link')
        a.tabIndex = 0
      } else {
        a.href = cleanUrl
        if (!cleanUrl.startsWith('#')) {
          a.target = '_blank'
          a.rel = 'noopener noreferrer'
        }
      }
      a.textContent = label
      range.deleteContents()
      range.insertNode(a)
      const space = document.createTextNode(' ')
      a.after(space)
      placeCaretAfterNode(space)
    }
    linkPopover = { visible: false, top: 0, left: 0, text: '', url: '' }
    syncMarkdownFromDom()
  }

  function insertWikilinkNode(targetTitle, alias = '') {
    const cleanTarget = String(targetTitle || '').trim()
    if (!cleanTarget || !editorEl) return
    restoreSavedSelection()

    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)

    // Hapus teks pemicu [[query bila berasal dari autocomplete
    if (range.startContainer.nodeType === Node.TEXT_NODE) {
      const text = range.startContainer.nodeValue || ''
      const before = text.slice(0, range.startOffset)
      const triggerIdx = before.lastIndexOf('[[')
      if (triggerIdx !== -1) {
        const delRange = document.createRange()
        delRange.setStart(range.startContainer, triggerIdx)
        delRange.setEnd(range.startContainer, range.startOffset)
        delRange.deleteContents()
      }
    }

    const temp = document.createElement('span')
    temp.innerHTML = buildWikilinkHtml(cleanTarget, alias, true)
    const pill = temp.firstElementChild
    const curRange = window.getSelection().getRangeAt(0)
    curRange.insertNode(pill)
    const space = document.createTextNode('\u00A0')
    pill.after(space)
    placeCaretAfterNode(space)

    wikiMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0, fromToolbar: false }
    syncMarkdownFromDom()
  }

  function triggerWikilinkFromToolbar(fallbackClient = null) {
    if (editorMode !== 'visual' || !editorEl) return
    saveCurrentSelection()
    const validFallback = fallbackClient && typeof fallbackClient.x === 'number' ? fallbackClient : null
    const coords = getRelativeCoordsFromRange(savedSelectionRange, {
      popupWidth: 288,
      popupHeight: 260,
      fallbackClient: validFallback
    })
    wikiMenu = {
      visible: true,
      top: coords.top,
      left: coords.left,
      query: '',
      selectedIndex: 0,
      fromToolbar: true
    }
    tick().then(() => {
      wikiSearchInputEl?.focus()
    })
  }

  // =========================================================================
  // Slash Command Execution
  // =========================================================================
  function stripSlashTriggerText() {
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0) return
    const range = sel.getRangeAt(0)
    if (range.startContainer.nodeType === Node.TEXT_NODE) {
      const val = range.startContainer.nodeValue || ''
      const before = val.slice(0, range.startOffset)
      const slashIdx = before.lastIndexOf('/')
      if (slashIdx !== -1) {
        const delRange = document.createRange()
        delRange.setStart(range.startContainer, slashIdx)
        delRange.setEnd(range.startContainer, range.startOffset)
        delRange.deleteContents()
      }
    }
  }

  function executeSlashCommand(cmdId) {
    restoreSavedSelection()
    stripSlashTriggerText()
    slashMenu = { visible: false, top: 0, left: 0, query: '', selectedIndex: 0 }

    if (cmdId === 'h1') applyHeading(1)
    else if (cmdId === 'h2') applyHeading(2)
    else if (cmdId === 'h3') applyHeading(3)
    else if (cmdId === 'bullet') execFormat('insertUnorderedList')
    else if (cmdId === 'ordered') execFormat('insertOrderedList')
    else if (cmdId === 'task') insertTaskItem('')
    else if (cmdId === 'quote') execFormat('formatBlock', 'blockquote')
    else if (cmdId === 'code') insertCodeBlock('plaintext', '')
    else if (cmdId === 'mermaid') insertMermaidBlock()
    else if (cmdId === 'math-block') openMathEditor({ displayMode: true, targetEl: null })
    else if (cmdId === 'math-inline') openMathEditor({ displayMode: false, targetEl: null })
    else if (cmdId === 'wikilink') triggerWikilinkFromToolbar()
    else if (cmdId === 'table') insertTableBlock()
    else if (cmdId === 'divider') insertHorizontalRule()
  }

  // =========================================================================
  // Live Markdown Shortcuts & Editor Input / Keydown Handlers
  // =========================================================================
  function tryApplyBlockMarkdownShortcut() {
    if (isSelectionInsideCodeBlock()) return false
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false

    const block = getActiveBlockElement()
    if (!block || !['p', 'div'].includes(block.tagName.toLowerCase())) return false

    const text = (block.textContent || '').replace(/\u00A0/g, ' ')

    // Heading: # , ## , ### , ####
    const headingMatch = text.match(/^(#{1,4})\s(.*)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const rest = headingMatch[2]
      const h = document.createElement(`h${level}`)
      if (rest) h.textContent = rest
      else h.innerHTML = '<br>'
      block.replaceWith(h)
      placeCaretAtEnd(h)
      return true
    }

    // Task List: - [ ]  or []
    const taskMatch = text.match(/^(?:-\s*\[([ xX]?)\]|\[([ xX]?)\])\s(.*)$/)
    if (taskMatch) {
      const mark = (taskMatch[1] || taskMatch[2] || '').toLowerCase()
      const checked = mark === 'x'
      const rest = taskMatch[3]
      const ul = document.createElement('ul')
      ul.innerHTML = `<li class="wysiwyg-task-item" data-checked="${checked ? 'true' : 'false'}"><label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox"${checked ? ' checked' : ''} /></label><span class="wysiwyg-task-text"><br></span></li>`
      const textSpan = ul.querySelector('.wysiwyg-task-text')
      if (rest && textSpan) textSpan.textContent = rest
      block.replaceWith(ul)
      placeCaretAtEnd(textSpan)
      return true
    }

    // Bullet List: -  or *
    const bulletMatch = text.match(/^[-*]\s(.*)$/)
    if (bulletMatch) {
      const ul = document.createElement('ul')
      const li = document.createElement('li')
      if (bulletMatch[1]) li.textContent = bulletMatch[1]
      else li.innerHTML = '<br>'
      ul.appendChild(li)
      block.replaceWith(ul)
      placeCaretAtEnd(li)
      return true
    }

    // Ordered List: 1.
    const orderedMatch = text.match(/^1\.\s(.*)$/)
    if (orderedMatch) {
      const ol = document.createElement('ol')
      const li = document.createElement('li')
      if (orderedMatch[1]) li.textContent = orderedMatch[1]
      else li.innerHTML = '<br>'
      ol.appendChild(li)
      block.replaceWith(ol)
      placeCaretAtEnd(li)
      return true
    }

    // Blockquote: >
    const quoteMatch = text.match(/^>\s(.*)$/)
    if (quoteMatch) {
      const bq = document.createElement('blockquote')
      const p = document.createElement('p')
      if (quoteMatch[1]) p.textContent = quoteMatch[1]
      else p.innerHTML = '<br>'
      bq.appendChild(p)
      block.replaceWith(bq)
      placeCaretAtEnd(p)
      return true
    }

    // Divider: --- + space
    if (/^---\s$/.test(text)) {
      const hr = document.createElement('hr')
      const p = document.createElement('p')
      p.innerHTML = '<br>'
      block.replaceWith(hr)
      hr.after(p)
      placeCaretAtEnd(p)
      return true
    }

    // Fenced code block: ```lang + space
    const fenceMatch = text.match(/^```([a-zA-Z0-9_+-]*)\s$/)
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'plaintext'
      const wrapper = document.createElement('div')
      if (isMermaidLanguage(lang)) {
        wrapper.innerHTML = buildMermaidBlockHtml('', true)
        const mBlock = wrapper.firstElementChild
        mBlock.setAttribute('data-view', 'code')
        const toggleBtn = mBlock.querySelector('[data-action="toggle-mermaid-view"]')
        if (toggleBtn) toggleBtn.textContent = 'Diagram'
        block.replaceWith(mBlock)
        if (!mBlock.nextElementSibling) {
          const p = document.createElement('p')
          p.innerHTML = '<br>'
          mBlock.after(p)
        }
        const codeEl = mBlock.querySelector('.wysiwyg-mermaid-source code')
        if (codeEl) {
          codeEl.focus()
          placeCaretAtEnd(codeEl)
        }
        return true
      }
      wrapper.innerHTML = buildCodeBlockHtml(lang, '', true)
      const codeBlock = wrapper.firstElementChild
      block.replaceWith(codeBlock)
      if (!codeBlock.nextElementSibling) {
        const p = document.createElement('p')
        p.innerHTML = '<br>'
        codeBlock.after(p)
      }
      const codeEl = codeBlock.querySelector('pre code')
      if (codeEl) {
        codeEl.focus()
        placeCaretAtEnd(codeEl)
      }
      return true
    }

    // Block math: $$ + space
    if (/^\$\$\s$/.test(text)) {
      block.innerHTML = '<br>'
      placeCaretAtEnd(block)
      openMathEditor({ displayMode: true, targetEl: null })
      return true
    }

    return false
  }

  function tryApplyInlineMarkdownShortcut() {
    if (isSelectionInsideCodeBlock()) return false
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false

    const range = sel.getRangeAt(0)
    const textNode = range.startContainer
    if (textNode.nodeType !== Node.TEXT_NODE) return false

    const offset = range.startOffset
    const before = (textNode.nodeValue || '').slice(0, offset)
    const after = (textNode.nodeValue || '').slice(offset)

    const patterns = [
      {
        regex: /\*\*([^*\n]+)\*\*$/,
        build: (m) => {
          const el = document.createElement('strong')
          el.textContent = m[1]
          return el
        }
      },
      {
        regex: /(?<!\*)\*([^*\n]+)\*$/,
        build: (m) => {
          const el = document.createElement('em')
          el.textContent = m[1]
          return el
        }
      },
      {
        regex: /~~([^~\n]+)~~$/,
        build: (m) => {
          const el = document.createElement('del')
          el.textContent = m[1]
          return el
        }
      },
      {
        regex: /`([^`\n]+)`$/,
        build: (m) => {
          const el = document.createElement('code')
          el.textContent = m[1]
          return el
        }
      },
      {
        regex: /(?<!\$)\$([^$\n]+)\$$/,
        build: (m) => {
          const temp = document.createElement('span')
          temp.innerHTML = buildInlineMathHtml(m[1], true, getCompactInlineMathHover())
          return temp.firstElementChild
        }
      },
      {
        regex: /(?<!!)\[\[([^\]\n]+?)\]\]$/,
        build: (m) => {
          const inner = m[1]
          const splitIdx = inner.indexOf('|')
          const rawTarget = splitIdx !== -1 ? inner.slice(0, splitIdx).replace(/\\$/, '') : inner
          const rawAlias = splitIdx !== -1 ? inner.slice(splitIdx + 1) : ''
          if (!rawTarget.trim()) return null
          const temp = document.createElement('span')
          temp.innerHTML = buildWikilinkHtml(rawTarget, rawAlias, true)
          return temp.firstElementChild
        }
      }
    ]

    for (const pat of patterns) {
      const m = before.match(pat.regex)
      if (m) {
        const prefix = before.slice(0, before.length - m[0].length)
        const formattedEl = pat.build(m)
        const parent = textNode.parentNode
        if (!parent || !formattedEl) return false

        const frag = document.createDocumentFragment()
        if (prefix) frag.appendChild(document.createTextNode(prefix))
        frag.appendChild(formattedEl)
        const trailingText = document.createTextNode(after ? after : '\u00A0')
        frag.appendChild(trailingText)
        parent.replaceChild(frag, textNode)

        const newRange = document.createRange()
        newRange.setStart(trailingText, after ? 0 : 1)
        newRange.collapse(true)
        sel.removeAllRanges()
        sel.addRange(newRange)
        return true
      }
    }

    return false
  }

  function detectSlashOrWikiTrigger() {
    if (isSelectionInsideCodeBlock()) {
      slashMenu = { ...slashMenu, visible: false }
      wikiMenu = { ...wikiMenu, visible: false }
      return
    }
    const sel = window.getSelection()
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) {
      slashMenu = { ...slashMenu, visible: false }
      wikiMenu = { ...wikiMenu, visible: false }
      return
    }
    const range = sel.getRangeAt(0)
    if (range.startContainer.nodeType !== Node.TEXT_NODE) {
      slashMenu = { ...slashMenu, visible: false }
      wikiMenu = { ...wikiMenu, visible: false }
      return
    }
    const before = (range.startContainer.nodeValue || '').slice(0, range.startOffset)

    // Deteksi [[wikilink
    const wikiMatch = before.match(/\[\[([^\[\]\n]*)$/)
    if (wikiMatch) {
      saveCurrentSelection()
      const coords = getRelativeCoordsFromRange(range)
      wikiMenu = {
        visible: true,
        top: coords.top,
        left: coords.left,
        query: wikiMatch[1],
        selectedIndex: 0,
        fromToolbar: false
      }
      slashMenu = { ...slashMenu, visible: false }
      return
    }

    // Deteksi /command di awal baris atau setelah spasi
    const slashMatch = before.match(/(?:^|\s)\/([a-zA-Z0-9-]*)$/)
    if (slashMatch) {
      saveCurrentSelection()
      const coords = getRelativeCoordsFromRange(range)
      slashMenu = {
        visible: true,
        top: coords.top,
        left: coords.left,
        query: slashMatch[1],
        selectedIndex: 0
      }
      wikiMenu = { ...wikiMenu, visible: false }
      return
    }

    slashMenu = { ...slashMenu, visible: false }
    wikiMenu = { ...wikiMenu, visible: false }
  }

  function handleEditorInput() {
    if (editorMode !== 'visual' || !editorEl) return
    const didBlock = tryApplyBlockMarkdownShortcut()
    const didInline = !didBlock ? tryApplyInlineMarkdownShortcut() : false
    detectSlashOrWikiTrigger()
    if (didBlock || didInline) {
      syncMarkdownFromDom({ forceNewSnapshot: true })
    } else {
      scheduleVisualMarkdownSync()
    }
  }

  function handleEditorKeydown(e) {
    if (editorMode !== 'visual') return

    // Navigasi keyboard pada Slash Command Menu
    if (slashMenu.visible) {
      const count = filteredSlashCommands.length
      if (e.key === 'ArrowDown' && count > 0) {
        e.preventDefault()
        slashMenu = { ...slashMenu, selectedIndex: (slashMenu.selectedIndex + 1) % count }
        return
      }
      if (e.key === 'ArrowUp' && count > 0) {
        e.preventDefault()
        slashMenu = { ...slashMenu, selectedIndex: (slashMenu.selectedIndex - 1 + count) % count }
        return
      }
      if (e.key === 'Enter' && count > 0) {
        e.preventDefault()
        executeSlashCommand(filteredSlashCommands[slashMenu.selectedIndex]?.id)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        slashMenu = { ...slashMenu, visible: false }
        return
      }
    }

    // Navigasi keyboard pada Wikilink Autocomplete
    if (wikiMenu.visible) {
      const totalItems = filteredWikiNotes.length + (wikiMenu.query.trim() ? 1 : 0)
      if (e.key === 'ArrowDown' && totalItems > 0) {
        e.preventDefault()
        wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex + 1) % totalItems }
        return
      }
      if (e.key === 'ArrowUp' && totalItems > 0) {
        e.preventDefault()
        wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex - 1 + totalItems) % totalItems }
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        if (wikiMenu.selectedIndex < filteredWikiNotes.length) {
          insertWikilinkNode(filteredWikiNotes[wikiMenu.selectedIndex].title)
        } else if (wikiMenu.query.trim()) {
          insertWikilinkNode(wikiMenu.query.trim())
        }
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        wikiMenu = { ...wikiMenu, visible: false }
        return
      }
    }

    // Pintasan keyboard undo/redo & pemformatan
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey && !e.altKey) {
        e.preventDefault()
        performVisualUndo()
        return
      }
      if (((key === 'z' && e.shiftKey) || key === 'y') && !e.altKey) {
        e.preventDefault()
        performVisualRedo()
        return
      }
      if (key === 'b') {
        e.preventDefault()
        execFormat('bold')
        return
      }
      if (key === 'i') {
        e.preventDefault()
        execFormat('italic')
        return
      }
      if (key === 'e') {
        e.preventDefault()
        toggleInlineCode()
        return
      }
      if (key === 'k') {
        e.preventDefault()
        openLinkEditor()
        return
      }
    }

    // Interaksi di dalam Blok Kode
    if (isSelectionInsideCodeBlock()) {
      if (e.shiftKey && e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        const sel = window.getSelection()
        const codeBlock = sel?.anchorNode?.parentElement?.closest?.('.wysiwyg-code-block')
        if (codeBlock) {
          const btn = codeBlock.querySelector('[data-action="format-code"]')
          handleFormatCodeBlock(codeBlock, btn)
        }
        return
      }
      if (e.key === 'Tab') {
        e.preventDefault()
        document.execCommand('insertText', false, '  ')
        syncMarkdownFromDom()
        return
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        e.preventDefault()
        const sel = window.getSelection()
        const codeBlock = sel?.anchorNode?.parentElement?.closest?.('.wysiwyg-code-block')
        if (codeBlock) {
          let nextP = codeBlock.nextElementSibling
          if (!nextP || nextP.tagName.toLowerCase() !== 'p') {
            nextP = document.createElement('p')
            nextP.innerHTML = '<br>'
            codeBlock.after(nextP)
          }
          editorEl?.focus()
          placeCaretAtEnd(nextP)
        }
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        document.execCommand('insertText', false, '\n')
        syncMarkdownFromDom()
        return
      }
      return
    }

    // Enter pada blok shortcut (---, ```lang, $$) atau task item baru
    if (e.key === 'Enter') {
      const block = getActiveBlockElement()
      if (block) {
        const text = (block.textContent || '').trim()

        // --- + Enter -> Divider
        if (['p', 'div'].includes(block.tagName.toLowerCase()) && text === '---') {
          e.preventDefault()
          const hr = document.createElement('hr')
          const p = document.createElement('p')
          p.innerHTML = '<br>'
          block.replaceWith(hr)
          hr.after(p)
          placeCaretAtEnd(p)
          syncMarkdownFromDom()
          return
        }

        // ```lang + Enter -> Code Block
        const fenceEnter = ['p', 'div'].includes(block.tagName.toLowerCase()) && text.match(/^```([a-zA-Z0-9_+-]*)$/)
        if (fenceEnter) {
          e.preventDefault()
          const wrapper = document.createElement('div')
          wrapper.innerHTML = buildCodeBlockHtml(fenceEnter[1] || 'plaintext', '', true)
          const cb = wrapper.firstElementChild
          block.replaceWith(cb)
          if (!cb.nextElementSibling) {
            const p = document.createElement('p')
            p.innerHTML = '<br>'
            cb.after(p)
          }
          const codeEl = cb.querySelector('pre code')
          if (codeEl) {
            codeEl.focus()
            placeCaretAtEnd(codeEl)
          }
          syncMarkdownFromDom()
          return
        }

        // $$ + Enter -> Math Block
        if (['p', 'div'].includes(block.tagName.toLowerCase()) && text === '$$') {
          e.preventDefault()
          block.innerHTML = '<br>'
          placeCaretAtEnd(block)
          openMathEditor({ displayMode: true, targetEl: null })
          return
        }

        // Enter di dalam Task Checklist Item
        const taskLi = block.closest?.('li.wysiwyg-task-item')
        if (taskLi) {
          e.preventDefault()
          const spanText = (taskLi.querySelector('.wysiwyg-task-text')?.textContent || '').trim()
          if (!spanText) {
            // Keluar dari checklist jika baris kosong
            const ul = taskLi.parentElement
            const p = document.createElement('p')
            p.innerHTML = '<br>'
            ul?.after(p)
            taskLi.remove()
            if (ul && ul.children.length === 0) ul.remove()
            placeCaretAtEnd(p)
          } else {
            const nextLi = document.createElement('li')
            nextLi.className = 'wysiwyg-task-item'
            nextLi.setAttribute('data-checked', 'false')
            nextLi.innerHTML = `<label class="wysiwyg-task-check" contenteditable="false"><input type="checkbox" /></label><span class="wysiwyg-task-text"><br></span>`
            taskLi.after(nextLi)
            placeCaretAtEnd(nextLi.querySelector('.wysiwyg-task-text'))
          }
          syncMarkdownFromDom()
          return
        }
      }
    }

    // Tab indent/outdent di dalam list
    if (e.key === 'Tab') {
      const block = getActiveBlockElement()
      if (block && block.tagName.toLowerCase() === 'li') {
        e.preventDefault()
        document.execCommand(e.shiftKey ? 'outdent' : 'indent')
        syncMarkdownFromDom()
      }
    }
  }

  function insertPastedText(plain, { asPlainText = false } = {}) {
    if (!plain || editorMode !== 'visual' || !editorEl) return
    if (asPlainText || isSelectionInsideCodeBlock()) {
      document.execCommand('insertText', false, plain)
      syncMarkdownFromDom()
      return
    }

    const looksLikeMarkdown = /(^#{1,6}\s|^[-*]\s|^\d+\.\s|\*\*[^*]+\*\*|```|\$\$|\[\[[^\]]+\]\])/m.test(plain)
    if (looksLikeMarkdown) {
      const html = markdownToEditorHtml(plain, {
        compactInlineFractions: getCompactInlineMathHover()
      })
      document.execCommand('insertHTML', false, html)
    } else {
      document.execCommand('insertText', false, plain)
    }
    syncMarkdownFromDom()
  }

  function handleEditorPaste(e) {
    if (editorMode !== 'visual') return
    e.preventDefault()
    const plain = e.clipboardData?.getData('text/plain') || ''
    if (!plain) return
    insertPastedText(plain, { asPlainText: false })
  }

  function handleEditorContextMenu(e) {
    if (editorMode !== 'visual' || !editorEl) return
    e.preventDefault()
    e.stopPropagation()

    if (mathPopover.visible) closeMathEditor({ restoreEditorCaret: false })
    bubbleMenu = { ...bubbleMenu, visible: false }
    slashMenu = { ...slashMenu, visible: false }
    wikiMenu = { ...wikiMenu, visible: false }
    linkPopover = { ...linkPopover, visible: false }
    isMoreMenuOpen = false

    const sel = window.getSelection()
    const hasActiveInEditor =
      sel && sel.rangeCount > 0 && editorEl.contains(sel.getRangeAt(0).commonAncestorContainer)

    if (!hasActiveInEditor && document.caretRangeFromPoint) {
      const caretRange = document.caretRangeFromPoint(e.clientX, e.clientY)
      if (caretRange && editorEl.contains(caretRange.startContainer)) {
        sel?.removeAllRanges()
        sel?.addRange(caretRange)
      }
    }

    saveCurrentSelection()
    const updatedSel = window.getSelection()
    const hasSelection = Boolean(
      updatedSel &&
        updatedSel.rangeCount > 0 &&
        !updatedSel.isCollapsed &&
        editorEl.contains(updatedSel.getRangeAt(0).commonAncestorContainer) &&
        updatedSel.toString().length > 0
    )

    const MENU_W = 244
    const MENU_H = 360
    const SUBMENU_W = 212
    const pad = 8
    const x = Math.max(pad, Math.min(window.innerWidth - MENU_W - pad, e.clientX))
    const y = Math.max(pad, Math.min(window.innerHeight - MENU_H - pad, e.clientY))
    const flipSubmenuLeft = x + MENU_W + SUBMENU_W + pad > window.innerWidth
    const flipSubmenuUp = y + 360 > window.innerHeight

    editorContextMenu = {
      visible: true,
      x,
      y,
      clientX: e.clientX,
      clientY: e.clientY,
      flipSubmenuLeft,
      flipSubmenuUp,
      activeSubmenu: null,
      hasSelection,
      inCodeBlock: isSelectionInsideCodeBlock()
    }
  }

  function runContextAction(actionFn) {
    const fallbackClient = editorContextMenu.visible
      ? { x: editorContextMenu.clientX, y: editorContextMenu.clientY }
      : null
    closeEditorContextMenu()
    restoreSavedSelection()
    actionFn(fallbackClient)
  }

  async function handleContextCopy() {
    closeEditorContextMenu()
    restoreSavedSelection()
    const sel = window.getSelection()
    const text = sel?.toString() || ''
    if (!text) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        document.execCommand('copy')
      }
    } catch {
      document.execCommand('copy')
    }
  }

  async function handleContextCut() {
    closeEditorContextMenu()
    restoreSavedSelection()
    const sel = window.getSelection()
    const text = sel?.toString() || ''
    if (!text || !sel || sel.rangeCount === 0) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        document.execCommand('copy')
      }
    } catch {
      document.execCommand('copy')
    }
    const range = sel.getRangeAt(0)
    range.deleteContents()
    if (editorEl && !editorEl.innerHTML.trim()) {
      editorEl.innerHTML = '<p><br></p>'
    }
    syncMarkdownFromDom()
  }

  async function handleContextPaste(asPlainText = false) {
    closeEditorContextMenu()
    restoreSavedSelection()
    try {
      const plain = await navigator.clipboard?.readText?.()
      if (plain) {
        insertPastedText(plain, { asPlainText })
      }
    } catch {
      onNotify('Gagal menempel', 'Gunakan pintasan Ctrl+V untuk menempel teks dari papan klip.')
    }
  }

  function handleContextSelectAll() {
    closeEditorContextMenu()
    if (editorMode !== 'visual' || !editorEl) return
    editorEl.focus()
    const range = document.createRange()
    range.selectNodeContents(editorEl)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    saveCurrentSelection()
    handleSelectionCheck()
  }

  function refreshCodeBlockHighlighting(codeBlock, langOverride = null) {
    if (!codeBlock) return
    const select = codeBlock.querySelector('.wysiwyg-code-lang-select')
    const lang = langOverride || select?.value || codeBlock.getAttribute('data-lang') || 'plaintext'
    const codeEl = codeBlock.querySelector('pre code')
    if (!codeEl) return
    const raw = (codeEl.textContent || '').replace(/\r\n/g, '\n')
    const { html, language } = highlightCodeHtml(raw, lang)
    codeEl.className = `hljs language-${language}`
    codeEl.innerHTML = html
  }

  async function handleFormatCodeBlock(codeBlock, formatBtn = null) {
    if (!codeBlock) return
    const select = codeBlock.querySelector('.wysiwyg-code-lang-select')
    const lang = select?.value || codeBlock.getAttribute('data-lang') || 'plaintext'
    const codeEl = codeBlock.querySelector('pre code')
    if (!codeEl) return
    const raw = (codeEl.textContent || '').replace(/\r\n/g, '\n')
    if (!raw.trim()) return

    if (formatBtn) formatBtn.disabled = true
    try {
      const res = await formatCodeSnippet(raw, lang)
      if (!res.ok) {
        onNotify('Gagal merapikan kode', res.error || 'Periksa kembali sintaks kode pada blok ini.')
        return
      }
      const { html, language } = highlightCodeHtml(res.formatted, lang)
      codeEl.className = `hljs language-${language}`
      codeEl.innerHTML = html
      if (res.changed) {
        syncMarkdownFromDom()
      }
      if (formatBtn) {
        formatBtn.textContent = res.changed ? 'Dirapikan' : 'Sudah Rapi'
        setTimeout(() => {
          if (formatBtn.isConnected) formatBtn.textContent = 'Rapikan'
        }, 1300)
      }
    } finally {
      if (formatBtn) formatBtn.disabled = false
    }
  }

  function handleEditorFocusOut(e) {
    if (editorMode !== 'visual') return
    const target = e.target
    if (!(target instanceof HTMLElement)) return
    const codeEl = target.closest('.wysiwyg-code-block pre code')
    if (codeEl) {
      const codeBlock = codeEl.closest('.wysiwyg-code-block')
      if (codeBlock) refreshCodeBlockHighlighting(codeBlock)
    }
    const mermaidCodeEl = target.closest('.wysiwyg-mermaid-block .wysiwyg-mermaid-source code')
    if (mermaidCodeEl) {
      const mBlock = mermaidCodeEl.closest('.wysiwyg-mermaid-block')
      if (mBlock) {
        const updated = (mermaidCodeEl.textContent || '').replace(/\r\n/g, '\n')
        mBlock.setAttribute('data-mermaid', updated)
        syncMarkdownFromDom()
      }
    }
  }

  function handleEditorClick(e) {
    const target = e.target
    if (!target || !(target instanceof HTMLElement)) return

    // 1. Klik Checkbox Task List
    if (target.tagName.toLowerCase() === 'input' && target.getAttribute('type') === 'checkbox') {
      const li = target.closest('li.wysiwyg-task-item')
      if (li) {
        li.setAttribute('data-checked', target.checked ? 'true' : 'false')
        syncMarkdownFromDom()
      }
      return
    }

    // 2a. Klik Rapikan Kode pada Blok Kode
    const formatBtn = target.closest('[data-action="format-code"]')
    if (formatBtn) {
      e.preventDefault()
      e.stopPropagation()
      const codeBlock = formatBtn.closest('.wysiwyg-code-block')
      handleFormatCodeBlock(codeBlock, formatBtn)
      return
    }

    // 2b. Klik Copy Code pada Blok Kode
    const copyBtn = target.closest('[data-action="copy-code"]')
    if (copyBtn) {
      e.stopPropagation()
      const codeBlock = copyBtn.closest('.wysiwyg-code-block')
      const codeText = codeBlock?.querySelector('pre code')?.textContent || ''
      navigator.clipboard?.writeText(codeText)
      copyBtn.textContent = 'Tersalin'
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = 'Salin'
      }, 1300)
      return
    }

    // 3. Klik Hapus Blok Kode / Diagram Mermaid
    const delMermaidBtn = target.closest('[data-action="delete-mermaid"]')
    if (delMermaidBtn) {
      const mBlock = delMermaidBtn.closest('.wysiwyg-mermaid-block')
      if (mBlock) {
        mBlock.remove()
        if (editorEl && !editorEl.innerHTML.trim()) {
          editorEl.innerHTML = '<p><br></p>'
        }
        syncMarkdownFromDom()
      }
      return
    }

    const delEmbedBtn = target.closest('[data-action="delete-embed"]')
    if (delEmbedBtn && editorMode === 'visual') {
      e.preventDefault()
      e.stopPropagation()
      const embedBlock = delEmbedBtn.closest('.wysiwyg-embed-block')
      if (embedBlock) {
        embedBlock.remove()
        if (editorEl && !editorEl.innerHTML.trim()) {
          editorEl.innerHTML = '<p><br></p>'
        }
        syncMarkdownFromDom()
      }
      return
    }

    const delCodeBtn = target.closest('[data-action="delete-code"]')
    if (delCodeBtn) {
      const codeBlock = delCodeBtn.closest('.wysiwyg-code-block')
      if (codeBlock) {
        codeBlock.remove()
        if (editorEl && !editorEl.innerHTML.trim()) {
          editorEl.innerHTML = '<p><br></p>'
        }
        syncMarkdownFromDom()
      }
      return
    }

    // 4. Klik Widget Rumus KaTeX -> buka popover edit rumus
    const mathEl = target.closest('.wysiwyg-math-inline, .wysiwyg-math-block')
    if (mathEl && editorMode === 'visual') {
      e.preventDefault()
      openMathEditor({
        displayMode: mathEl.classList.contains('wysiwyg-math-block'),
        targetEl: mathEl
      })
      return
    }

    // 5. Klik Wikilink [[Target]] -> lompat ke bagian catatan saat ini atau buka catatan tertaut
    const wikiEl = target.closest('.wysiwyg-wikilink')
    if (wikiEl) {
      e.preventDefault()
      const linkTarget = wikiEl.getAttribute('data-target') || wikiEl.textContent?.trim()
      if (linkTarget) {
        if (linkTarget.startsWith('#')) {
          scrollToActiveNoteFragment(linkTarget.slice(1))
        } else {
          onOpenWikilink(linkTarget, frontmatter.tags?.[0] || null, note?.path || null)
        }
      }
      return
    }

    // 6. Klik tautan internal (catatan kaki, berkas workspace) atau eksternal
    const wsLink = target.closest('.wysiwyg-workspace-link')
    if (wsLink) {
      const wsHref = wsLink.getAttribute('data-workspace-href') || ''
      if (e.ctrlKey || e.metaKey || editorMode === 'read') {
        e.preventDefault()
        e.stopPropagation()
        if (wsHref) {
          void openWorkspaceRelativeTarget({
            workspacePath,
            notePath: note?.path || '',
            targetHref: wsHref,
            onOpenNoteFile,
            onNotify
          })
        }
      }
      return
    }

    const anchor = target.closest('a[href]')
    if (anchor) {
      const href = anchor.getAttribute('href') || ''
      const isFootnoteAnchor =
        anchor.hasAttribute('data-footnote-target') ||
        anchor.classList.contains('wysiwyg-footnote-link') ||
        anchor.classList.contains('wysiwyg-footnote-backref')
      if (href.startsWith('#') || isFootnoteAnchor) {
        if (editorMode === 'read' || e.ctrlKey || e.metaKey || isFootnoteAnchor) {
          e.preventDefault()
          e.stopPropagation()
          scrollToFootnoteTarget(anchor, editorScrollEl)
        }
        return
      }
      if (e.ctrlKey || e.metaKey || editorMode === 'read') {
        e.preventDefault()
        if (href) window.api?.workspace?.openExternalUrl?.(href)
      }
    }
  }

  function handleEditorChange(e) {
    const target = e.target
    if (target instanceof HTMLSelectElement && target.classList.contains('wysiwyg-code-lang-select')) {
      const codeBlock = target.closest('.wysiwyg-code-block')
      if (codeBlock) {
        if (isMermaidLanguage(target.value)) {
          const rawCode = (codeBlock.querySelector('pre code')?.textContent || '').replace(/\r\n/g, '\n')
          const wrapper = document.createElement('div')
          wrapper.innerHTML = buildMermaidBlockHtml(rawCode, true)
          const mBlock = wrapper.firstElementChild
          if (mBlock) {
            codeBlock.replaceWith(mBlock)
            syncMarkdownFromDom()
          }
          return
        }
        codeBlock.setAttribute('data-lang', target.value)
        refreshCodeBlockHighlighting(codeBlock, target.value)
        syncMarkdownFromDom()
      }
    }
  }

  function handleSelectionCheck() {
    if (editorMode !== 'visual' || !editorEl || !editorScrollEl) {
      bubbleMenu = { ...bubbleMenu, visible: false }
      return
    }
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || isSelectionInsideCodeBlock()) {
      bubbleMenu = { ...bubbleMenu, visible: false }
      return
    }
    const range = sel.getRangeAt(0)
    if (!editorEl.contains(range.commonAncestorContainer) || !range.toString().trim()) {
      bubbleMenu = { ...bubbleMenu, visible: false }
      return
    }
    const rect = range.getBoundingClientRect()
    const cRect = editorScrollEl.getBoundingClientRect()
    const top = Math.max(8, rect.top - cRect.top + editorScrollEl.scrollTop - 44)
    const centerLeft = rect.left + rect.width / 2 - cRect.left
    const left = Math.max(120, Math.min(cRect.width - 140, centerLeft))
    bubbleMenu = { visible: true, top, left }
  }

  function handleReadModeClick(e) {
    const target = e.target
    if (!target || !(target instanceof HTMLElement)) return

    const wikiEl = target.closest('.wysiwyg-wikilink')
    if (wikiEl) {
      e.preventDefault()
      const linkTarget = wikiEl.getAttribute('data-target') || wikiEl.textContent?.trim()
      if (linkTarget) {
        if (linkTarget.startsWith('#')) {
          scrollToActiveNoteFragment(linkTarget.slice(1))
        } else {
          onOpenWikilink(linkTarget, frontmatter.tags?.[0] || null, note?.path || null)
        }
      }
      return
    }

    const copyBtn = target.closest('[data-action="copy-code"]')
    if (copyBtn) {
      e.stopPropagation()
      const codeBlock = copyBtn.closest('.wysiwyg-code-block')
      const codeText = codeBlock?.querySelector('pre code')?.textContent || ''
      navigator.clipboard?.writeText(codeText)
      copyBtn.textContent = 'Tersalin'
      setTimeout(() => {
        if (copyBtn.isConnected) copyBtn.textContent = 'Salin'
      }, 1300)
      return
    }

    const wsLink = target.closest('.wysiwyg-workspace-link')
    if (wsLink) {
      e.preventDefault()
      e.stopPropagation()
      const wsHref = wsLink.getAttribute('data-workspace-href') || ''
      if (wsHref) {
        void openWorkspaceRelativeTarget({
          workspacePath,
          notePath: note?.path || '',
          targetHref: wsHref,
          onOpenNoteFile,
          onNotify
        })
      }
      return
    }

    const anchor = target.closest('a[href]')
    if (anchor) {
      const href = anchor.getAttribute('href') || ''
      const isFootnoteAnchor =
        anchor.hasAttribute('data-footnote-target') ||
        anchor.classList.contains('wysiwyg-footnote-link') ||
        anchor.classList.contains('wysiwyg-footnote-backref')
      e.preventDefault()
      if (href.startsWith('#') || isFootnoteAnchor) {
        scrollToFootnoteTarget(anchor, editorScrollEl)
        return
      }
      if (href) window.api?.workspace?.openExternalUrl?.(href)
    }
  }

  function closestMathContainer(node) {
    const el = node instanceof Element ? node : node?.parentElement
    return el?.closest?.('.wysiwyg-math-block, .wysiwyg-math-inline, .katex') || null
  }

  function handleReadModeCopy(e) {
    if (editorMode !== 'read' || !e.clipboardData) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return

    const range = sel.getRangeAt(0).cloneRange()
    const startMath = closestMathContainer(range.startContainer)
    if (startMath) range.setStartBefore(startMath)
    const endMath = closestMathContainer(range.endContainer)
    if (endMath) range.setEndAfter(endMath)

    const fragment = range.cloneContents()
    if (!fragment.querySelector('.wysiwyg-math-block, .wysiwyg-math-inline, .katex-mathml')) {
      return
    }

    const htmlContents = Array.from(fragment.childNodes)
      .map((node) => (node instanceof Text ? node.textContent : node.outerHTML))
      .join('')
    e.clipboardData.setData('text/html', htmlContents)

    fragment.querySelectorAll('.wysiwyg-math-block').forEach((blockEl) => {
      const rawLatex = blockEl.getAttribute('data-latex') || blockEl.querySelector('annotation')?.textContent || ''
      const clean = rawLatex.trim()
      const tex = clean.includes('\n') ? `$$\n${clean}\n$$` : `$$${clean}$$`
      blockEl.replaceWith(document.createTextNode(tex))
    })

    fragment.querySelectorAll('.wysiwyg-math-inline').forEach((inlineEl) => {
      const rawLatex = inlineEl.getAttribute('data-latex') || inlineEl.querySelector('annotation')?.textContent || ''
      const clean = rawLatex.trim()
      inlineEl.replaceWith(document.createTextNode(`$${clean}$`))
    })

    fragment.querySelectorAll('.katex').forEach((katexEl) => {
      const ann = katexEl.querySelector('annotation')?.textContent?.trim() || ''
      const isDisp = Boolean(katexEl.closest('.katex-display'))
      const tex = isDisp ? `$$${ann}$$` : `$${ann}$`
      katexEl.replaceWith(document.createTextNode(tex))
    })

    const scratch = document.createElement('div')
    scratch.style.cssText = 'position:fixed;left:-99999px;top:0;white-space:pre-wrap;pointer-events:none;'
    scratch.appendChild(fragment)
    document.body.appendChild(scratch)
    const plainText = scratch.innerText
    scratch.remove()

    e.clipboardData.setData('text/plain', plainText)
    e.preventDefault()
  }

  function replaceSourceSelectionWithText(insertText, { forceSnapshot = true } = {}) {
    if (!sourceEditorEl) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const normalizedInsert = String(insertText ?? '').replace(/\r\n/g, '\n')
    const nextText = text.slice(0, selStart) + normalizedInsert + text.slice(selEnd)
    const nextCaret = selStart + normalizedInsert.length
    const prev = sourceUndoStack[sourceUndoIndex]?.text ?? ''
    const kind = nextText.length >= prev.length ? 'insert' : 'delete'
    applySourceTextValue(nextText)
    renderSourceDomFromText(nextText, { selStart: nextCaret, selEnd: nextCaret })
    recordSourceUndoSnapshot(nextText, nextCaret, nextCaret, kind, forceSnapshot)
    markDirtyAndScheduleSave()
  }

  function handleSourceDomInput(e) {
    if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
    if (isSourceComposing || e?.isComposing) {
      const { text } = readSourceDomTextAndOffsets(sourceEditorEl)
      applySourceTextValue(text.replace(/\r\n/g, '\n'))
      markDirtyAndScheduleSave()
      return
    }
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const clean = text.replace(/\r\n/g, '\n')
    const prev = sourceUndoStack[sourceUndoIndex]?.text ?? ''
    const kind = clean.length >= prev.length ? 'insert' : 'delete'
    applySourceTextValue(clean)
    recordSourceUndoSnapshot(clean, selStart, selEnd, kind, false)
    markDirtyAndScheduleSave()
    if (clean.length > 3000 && typeof requestAnimationFrame === 'function') {
      cancelPendingSourceHighlight()
      sourceHighlightRafId = requestAnimationFrame(() => {
        sourceHighlightRafId = null
        if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
        const latest = readSourceDomTextAndOffsets(sourceEditorEl)
        const latestClean = latest.text.replace(/\r\n/g, '\n')
        renderSourceDomFromText(latestClean, { selStart: latest.selStart, selEnd: latest.selEnd })
      })
    } else {
      cancelPendingSourceHighlight()
      renderSourceDomFromText(clean, { selStart, selEnd })
    }
  }

  function handleSourceCompositionEnd() {
    isSourceComposing = false
    if (!sourceEditorEl || (editorMode !== 'source' && editorMode !== 'raw')) return
    const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
    const clean = text.replace(/\r\n/g, '\n')
    applySourceTextValue(clean)
    renderSourceDomFromText(clean, { selStart, selEnd })
    recordSourceUndoSnapshot(clean, selStart, selEnd, 'insert', true)
    markDirtyAndScheduleSave()
  }

  function handleSourcePaste(e) {
    if (editorMode !== 'source' && editorMode !== 'raw') return
    e.preventDefault()
    const plain = (e.clipboardData?.getData('text/plain') || '').replace(/\r\n/g, '\n')
    replaceSourceSelectionWithText(plain, { forceSnapshot: true })
  }

  function handleSourceKeydown(e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        performSourceUndo()
        return
      }
      if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault()
        performSourceRedo()
        return
      }
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      replaceSourceSelectionWithText('\n', { forceSnapshot: true })
      return
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && sourceEditorEl) {
      e.preventDefault()
      const { text, selStart, selEnd } = readSourceDomTextAndOffsets(sourceEditorEl)
      if (selStart === selEnd && !e.shiftKey) {
        replaceSourceSelectionWithText('  ', { forceSnapshot: true })
        return
      }
      const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1
      const lineEndIdx = text.indexOf('\n', selEnd)
      const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx
      const block = text.slice(lineStart, blockEnd)
      const lines = block.split('\n')
      let deltaFirst = 0
      let deltaTotal = 0
      const updated = lines.map((ln, idx) => {
        if (!e.shiftKey) {
          if (idx === 0) deltaFirst = 2
          deltaTotal += 2
          return '  ' + ln
        }
        const m = ln.match(/^ {1,2}|^\t/)
        const removed = m ? m[0].length : 0
        if (idx === 0) deltaFirst = -removed
        deltaTotal -= removed
        return ln.slice(removed)
      })
      const nextText = text.slice(0, lineStart) + updated.join('\n') + text.slice(blockEnd)
      const nextStart = Math.max(lineStart, selStart + deltaFirst)
      const nextEnd = Math.max(nextStart, selEnd + deltaTotal)
      applySourceTextValue(nextText)
      renderSourceDomFromText(nextText, { selStart: nextStart, selEnd: nextEnd })
      recordSourceUndoSnapshot(nextText, nextStart, nextEnd, 'replace', true)
      markDirtyAndScheduleSave()
    }
  }

  async function handleCopyFullMarkdown() {
    isMoreMenuOpen = false
    if (editorMode === 'visual' && editorEl) {
      markdownBody = editorDomToMarkdown(editorEl)
    } else if (editorMode === 'raw') {
      syncParsedStateFromRaw(rawFileText)
    }
    await navigator.clipboard?.writeText(buildFullMarkdown())
    onNotify(
      'Markdown disalin',
      isSkillDoc
        ? 'Seluruh definisi skill telah disalin ke papan klip.'
        : 'Seluruh isi catatan telah disalin ke papan klip.'
    )
  }

  async function handleDeleteNote() {
    if (!note?.path || !workspacePath) return
    clearTimeout(autoSaveTimer)
    if (isSkillDoc) {
      if (skillMeta.isBuiltIn) return
      try {
        const skills = await window.api?.settings?.deleteSkill({
          workspacePath,
          skillId: skillMeta.id
        })
        isMoreMenuOpen = false
        isConfirmingDelete = false
        onDeleted({ deletedPath: note.path, skills })
      } catch (err) {
        onNotify('Gagal menghapus skill', err?.message || 'Terjadi kesalahan saat menghapus skill.')
      }
      return
    }
    try {
      const res = await window.api?.workspace?.deleteNote({
        workspacePath,
        filePath: note.path
      })
      if (res) {
        isMoreMenuOpen = false
        isConfirmingDelete = false
        onDeleted({ deletedPath: note.path, workspaceData: res })
      }
    } catch (err) {
      onNotify('Gagal menghapus catatan', err?.message || 'Terjadi kesalahan saat menghapus file.')
    }
  }

  onDestroy(() => {
    clearTimeout(autoSaveTimer)
    clearTimeout(focusOutTimer)
    focusOutTimer = null
    clearTimeout(visualSyncTimer)
    visualSyncTimer = null
    cancelPendingSourceHighlight()
    if (mathPopover.targetEl) {
      mathPopover.targetEl.classList.remove('is-math-editing')
      if (!(mathPopover.latex || '').trim()) {
        mathPopover.targetEl.remove()
      }
    }
    if (isDirty) {
      if (fileSaveMode === 'manual') {
        if (editorMode === 'visual' && editorEl) {
          markdownBody = editorDomToMarkdown(editorEl)
        } else if (editorMode === 'raw') {
          syncParsedStateFromRaw(rawFileText)
        }
        if (note?.path) {
          onDraftChange(note.path, buildFullMarkdown(), lastSavedContent)
        }
      } else {
        persistNote(false)
      }
    }
  })
</script>

<svelte:window onmousedown={handleWindowMouseDown} onkeydown={handleWindowKeydown} />

<div bind:this={containerEl} onfocusout={handleContainerFocusOut} class="flex-1 h-full flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)] min-w-0 min-h-0 relative">
  <!-- 1. Top Mode & Document Action Bar -->
  <div class="h-10 px-3 border-b border-[var(--border-color)]/80 bg-[var(--bg-primary)] flex items-center justify-between gap-2 shrink-0 select-none">
    <!-- Left: Combobox Mode Tampilan (Tanpa border, hover background) -->
    <div bind:this={viewMenuEl} class="relative flex items-center min-w-0">
      <button
        type="button"
        onclick={() => (isViewMenuOpen = !isViewMenuOpen)}
        aria-haspopup="listbox"
        aria-expanded={isViewMenuOpen}
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans transition-colors {isViewMenuOpen
          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
      >
        <span>{activeViewOption.label}</span>
        <ChevronDown class="w-3.5 h-3.5 opacity-70 transition-transform {isViewMenuOpen ? 'rotate-180' : ''}" />
      </button>

      {#if isViewMenuOpen}
        <div
          role="listbox"
          aria-label="Mode Tampilan Editor"
          class="absolute left-0 top-full mt-1 w-44 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-2xl z-40"
        >
          {#each VIEW_MODE_OPTIONS as opt (opt.id)}
            {@const OptionIcon = opt.icon}
            <button
              type="button"
              role="option"
              aria-selected={viewMode === opt.id}
              onclick={() => switchViewMode(opt.id)}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center justify-between gap-2 transition-colors {viewMode === opt.id
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
            >
              <span class="inline-flex items-center gap-2">
                <OptionIcon class="w-3.5 h-3.5 opacity-80" />
                <span>{opt.label}</span>
              </span>
              {#if viewMode === opt.id}
                <Check class="w-3.5 h-3.5 text-[var(--accent-blue)]" />
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Right: Menubar Mode Utama (Editor | Baca) & More Menu -->
    <div class="flex items-center gap-2 shrink-0">
      <div role="menubar" aria-label="Mode Utama" class="inline-flex items-center gap-1 text-xs font-sans">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={mainMode === 'editor'}
          onclick={() => switchMainMode('editor')}
          class="px-2.5 py-1 rounded-md transition-colors {mainMode === 'editor'
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
            : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          Editor
        </button>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={mainMode === 'read'}
          onclick={() => switchMainMode('read')}
          class="px-2.5 py-1 rounded-md transition-colors {mainMode === 'read'
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
            : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
        >
          Baca
        </button>
      </div>

      <!-- More Actions Popover -->
      <div class="relative">
        <button
          type="button"
          onclick={() => {
            isMoreMenuOpen = !isMoreMenuOpen
            isConfirmingDelete = false
          }}
          aria-label={isSkillDoc ? 'Opsi Skill' : 'Opsi Catatan'}
          title={isSkillDoc ? 'Opsi Skill' : 'Opsi Catatan'}
          class="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <MoreHorizontal class="w-4 h-4" />
        </button>

        {#if isMoreMenuOpen}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div onclick={() => (isMoreMenuOpen = false)} class="fixed inset-0 z-30"></div>
          <div class="absolute right-0 top-full mt-1.5 w-56 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl z-40">
            {#if !isSkillDoc || !skillMeta.isBuiltIn}
              <button
                type="button"
                onclick={() => {
                  isMoreMenuOpen = false
                  persistNote(true)
                }}
                class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <FolderSync class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>{isSkillDoc ? 'Samakan Slug & Nama Skill' : 'Samakan Nama File & Judul'}</span>
              </button>
            {/if}
            <button
              type="button"
              onclick={handleCopyFullMarkdown}
              class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>Salin sebagai Markdown</span>
            </button>

            {#if !isSkillDoc || !skillMeta.isBuiltIn}
              <div class="my-1 border-t border-[var(--border-color)]/70"></div>

              {#if !isConfirmingDelete}
                <button
                  type="button"
                  onclick={() => (isConfirmingDelete = true)}
                  class="w-full px-3 py-1.5 text-left text-xs font-sans flex items-center gap-2 text-[var(--accent-red)] hover:bg-[var(--accent-red)]/10 transition-colors"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                  <span>{isSkillDoc ? 'Hapus Skill' : 'Hapus Catatan'}</span>
                </button>
              {:else}
                <div class="px-3 py-2 space-y-2">
                  <p class="text-[11px] font-sans text-[var(--text-secondary)]">
                    {isSkillDoc ? 'Hapus permanen skill ini?' : 'Hapus permanen file catatan ini?'}
                  </p>
                  <div class="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onclick={() => (isConfirmingDelete = false)}
                      class="px-2 py-1 rounded text-[11px] font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onclick={handleDeleteNote}
                      class="px-2.5 py-1 rounded text-[11px] font-sans font-medium bg-[var(--accent-red)] text-white hover:opacity-90"
                    >
                      Ya, Hapus
                    </button>
                  </div>
                </div>
              {/if}
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </div>

  <!-- 2. Main Scrollable Document Surface -->
  <div
    bind:this={editorScrollEl}
    onscroll={() => {
      if (editorContextMenu.visible) closeEditorContextMenu()
    }}
    class="flex-1 overflow-y-auto relative min-h-0 flex flex-col"
  >
    <div class="w-full max-w-[780px] mx-auto px-8 sm:px-12 pt-9 pb-12 flex-1 shrink-0 flex flex-col">
      {#if editorMode !== 'raw'}
      <!-- Document Title (Obsidian-style borderless heading) -->
      {#if editorMode === 'read'}
        <h1 class="text-3xl font-sans font-bold tracking-tight text-[var(--text-primary)] leading-tight select-text">
          {frontmatter.title || 'Tanpa Judul'}
        </h1>
      {:else}
        <input
          bind:this={titleInputEl}
          type="text"
          bind:value={frontmatter.title}
          oninput={handleTitleInput}
          onblur={handleTitleBlur}
          onkeydown={handleTitleKeydown}
          disabled={isSkillDoc && skillMeta.isBuiltIn}
          placeholder={isSkillDoc ? 'Nama Skill...' : 'Judul Catatan...'}
          aria-label={isSkillDoc ? 'Nama Skill' : 'Judul Catatan'}
          class="w-full bg-transparent text-3xl font-sans font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-90 focus:outline-none leading-tight select-text"
        />
      {/if}

      <!-- Obsidian-Style Properties Metadata Block (Bukan YAML mentah) -->
      <div class="mt-4 mb-6 py-3 border-y border-[var(--border-color)]/50 space-y-2 select-none">
        {#if isSkillDoc}
          <!-- Baris Perintah & Status Skill -->
          <div class="flex items-center gap-4 text-xs">
            <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] font-sans">
              <Terminal class="w-3.5 h-3.5" />
              <span>Perintah</span>
            </div>
            <div class="flex-1 flex flex-wrap items-center gap-2 min-w-0">
              <span class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25">
                /{skillMeta.id}
              </span>
              {#if editorMode !== 'read'}
                <button
                  type="button"
                  onclick={() => {
                    skillMeta = { ...skillMeta, enabled: !skillMeta.enabled }
                    markDirtyAndScheduleSave()
                  }}
                  title="Klik untuk mengaktifkan atau menonaktifkan skill"
                  class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border transition-colors {skillMeta.enabled
                    ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'}"
                >
                  {skillMeta.enabled ? 'Aktif' : 'Nonaktif'}
                </button>
              {:else}
                <span class="px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border {skillMeta.enabled
                  ? 'bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-[var(--accent-green)]/30'
                  : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border-[var(--border-color)]'}">
                  {skillMeta.enabled ? 'Aktif' : 'Nonaktif'}
                </span>
              {/if}
              {#if skillMeta.isBuiltIn}
                <span class="px-1.5 py-0.5 rounded text-[10px] font-sans text-[var(--text-muted)] bg-[var(--bg-surface)]">
                  Bawaan
                </span>
              {/if}
            </div>
          </div>

          <!-- Baris Deskripsi Singkat -->
          <div class="flex items-start gap-4 text-xs">
            <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
              <AlignLeft class="w-3.5 h-3.5" />
              <span>Deskripsi</span>
            </div>
            <div class="flex-1 min-w-0">
              {#if editorMode !== 'read'}
                <input
                  type="text"
                  value={skillMeta.description}
                  oninput={(e) => {
                    skillMeta = { ...skillMeta, description: e.currentTarget.value }
                    markDirtyAndScheduleSave()
                  }}
                  placeholder="Jelaskan kapan asisten AI perlu menggunakan skill ini..."
                  class="w-full px-2 py-1 rounded-md bg-transparent hover:bg-[var(--bg-surface)]/70 focus:bg-[var(--bg-surface)] border border-transparent focus:border-[var(--border-color)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text transition-colors"
                />
              {:else}
                <span class="block pt-1 text-xs font-sans text-[var(--text-secondary)]">
                  {skillMeta.description || 'Tanpa deskripsi'}
                </span>
              {/if}
            </div>
          </div>

          <!-- Baris Peran AI Terkait -->
          <div class="flex items-start gap-4 text-xs">
            <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
              <Cpu class="w-3.5 h-3.5" />
              <span>Peran AI</span>
            </div>
            <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
              {#each SKILL_AGENT_OPTIONS as role (role.id)}
                {@const active = skillMeta.agents.includes(role.id)}
                {#if editorMode !== 'read'}
                  <button
                    type="button"
                    onclick={() => toggleSkillArrayValue('agents', role.id)}
                    class="px-2 py-0.5 rounded-md text-[11px] font-sans border transition-colors {active
                      ? 'bg-[var(--accent-purple)]/15 text-[var(--accent-purple)] border-[var(--accent-purple)]/35 font-medium'
                      : 'bg-[var(--bg-surface)]/50 text-[var(--text-muted)] border-[var(--border-color)]/60 hover:text-[var(--text-primary)]'}"
                  >
                    {role.label}
                  </button>
                {:else if active}
                  <span class="px-2 py-0.5 rounded-md text-[11px] font-sans bg-[var(--accent-purple)]/15 text-[var(--accent-purple)] border border-[var(--accent-purple)]/30 font-medium">
                    {role.label}
                  </span>
                {/if}
              {/each}
            </div>
          </div>

          <!-- Baris Kapabilitas Alat -->
          <div class="flex items-start gap-4 text-xs">
            <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
              <Wrench class="w-3.5 h-3.5" />
              <span>Alat</span>
            </div>
            <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
              {#each SKILL_TOOL_OPTIONS as tool (tool.id)}
                {@const active = skillMeta.tools.includes(tool.id)}
                {#if editorMode !== 'read'}
                  <button
                    type="button"
                    onclick={() => toggleSkillArrayValue('tools', tool.id)}
                    class="px-2 py-0.5 rounded-md text-[11px] font-sans border transition-colors {active
                      ? 'bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] border-[var(--accent-cyan)]/35 font-medium'
                      : 'bg-[var(--bg-surface)]/50 text-[var(--text-muted)] border-[var(--border-color)]/60 hover:text-[var(--text-primary)]'}"
                  >
                    {tool.label}
                  </button>
                {:else if active}
                  <span class="px-2 py-0.5 rounded-md text-[11px] font-sans bg-[var(--accent-cyan)]/15 text-[var(--accent-cyan)] border border-[var(--accent-cyan)]/30 font-medium">
                    {tool.label}
                  </span>
                {/if}
              {/each}
            </div>
          </div>
        {:else}
        <!-- Baris Topik / Tags -->
        <div class="flex items-start gap-4 text-xs">
          <div class="w-28 shrink-0 flex items-center gap-1.5 text-[var(--text-muted)] pt-1 font-sans">
            <Tag class="w-3.5 h-3.5" />
            <span>Topik</span>
          </div>

          <div class="flex-1 flex flex-wrap items-center gap-1.5 min-w-0">
            {#each frontmatter.tags as tag (tag)}
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)]/15 text-[var(--accent-blue)] border border-[var(--accent-blue)]/25">
                <span>{tag}</span>
                {#if editorMode !== 'read'}
                  <button
                    type="button"
                    onclick={() => removeTag(tag)}
                    aria-label="Hapus topik {tag}"
                    class="opacity-70 hover:opacity-100 hover:text-[var(--accent-red)] transition-opacity"
                  >
                    <X class="w-3 h-3" />
                  </button>
                {/if}
              </span>
            {/each}

            {#if editorMode !== 'read'}
              {#if isAddingTag}
                <div class="relative">
                  <input
                    bind:this={tagInputEl}
                    type="text"
                    bind:value={newTagInput}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addTag(newTagInput)
                      } else if (e.key === 'Escape') {
                        isAddingTag = false
                        newTagInput = ''
                      }
                    }}
                    onblur={() => {
                      setTimeout(() => {
                        if (newTagInput.trim()) addTag(newTagInput)
                        else isAddingTag = false
                      }, 150)
                    }}
                    placeholder="Nama topik..."
                    class="w-40 px-2 py-0.5 rounded-md border border-[var(--accent-blue)] bg-[var(--bg-secondary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none select-text"
                  />

                  {#if tagSuggestions.length > 0}
                    <div class="absolute left-0 top-full mt-1 w-56 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1 shadow-xl z-30">
                      {#each tagSuggestions as sug (sug)}
                        <button
                          type="button"
                          onmousedown={(e) => {
                            e.preventDefault()
                            addTag(sug)
                          }}
                          class="w-full px-2.5 py-1.5 text-left text-xs font-sans text-[var(--text-primary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-blue)] transition-colors truncate"
                        >
                          {sug}
                        </button>
                      {/each}
                    </div>
                  {/if}
                </div>
              {:else}
                <button
                  type="button"
                  onclick={openAddTagInput}
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-transparent hover:border-[var(--border-color)] transition-colors"
                >
                  <Plus class="w-3 h-3" />
                  <span>Tambah topik</span>
                </button>
              {/if}
            {:else if frontmatter.tags.length === 0}
              <span class="text-xs font-sans text-[var(--text-muted)] italic pt-0.5">Tanpa topik</span>
            {/if}
          </div>
        </div>

        {/if}
      </div>

      {/if}

      <!-- 3. Editor Canvas: Visual WYSIWYG / Markdown Source / Mentah / Read Preview -->
      {#if editorMode === 'visual'}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          bind:this={editorEl}
          use:mermaidAction
          use:embedAction={{ workspacePath, notePath: note?.path || '', onOpenNoteFile }}
          contenteditable="true"
          role="textbox"
          tabindex="0"
          aria-multiline="true"
          aria-label={isSkillDoc ? 'Instruksi skill' : 'Isi catatan'}
          spellcheck="false"
          data-placeholder=""
          oninput={handleEditorInput}
          onkeydown={handleEditorKeydown}
          onpaste={handleEditorPaste}
          onclick={handleEditorClick}
          onchange={handleEditorChange}
          onfocusout={handleEditorFocusOut}
          onmouseup={handleSelectionCheck}
          onkeyup={handleSelectionCheck}
          oncontextmenu={handleEditorContextMenu}
          class="note-wysiwyg-prose is-editor-mode flex-1 min-h-[280px] pb-12 relative focus:outline-none {isCanvasEmpty ? 'is-empty' : ''}"
        ></div>
      {:else if editorMode === 'source' || editorMode === 'raw'}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          bind:this={sourceEditorEl}
          contenteditable="plaintext-only"
          role="textbox"
          tabindex="0"
          aria-multiline="true"
          aria-label={editorMode === 'raw'
            ? 'Editor teks mentah file lengkap'
            : isSkillDoc
              ? 'Instruksi skill dalam format Markdown'
              : 'Isi catatan dalam format Markdown'}
          spellcheck="false"
          data-placeholder={editorMode === 'raw'
            ? 'Tulis seluruh isi file Markdown termasuk properti YAML...'
            : isSkillDoc
              ? 'Tulis pedoman & instruksi skill dalam format Markdown...'
              : 'Tulis isi catatan dalam format Markdown...'}
          oninput={handleSourceDomInput}
          oncompositionstart={() => {
            isSourceComposing = true
          }}
          oncompositionend={handleSourceCompositionEnd}
          onpaste={handleSourcePaste}
          onkeydown={handleSourceKeydown}
          class="md-source-editor w-full flex-1 min-h-[280px] pb-12 relative focus:outline-none {isSourceCanvasEmpty ? 'is-empty' : ''}"
        ></div>
      {:else}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div use:mermaidAction use:embedAction={{ workspacePath, notePath: note?.path || '', onOpenNoteFile }} onclick={handleReadModeClick} oncopy={handleReadModeCopy} class="note-wysiwyg-prose is-read-mode flex-1 min-h-[280px] pb-12">
          {#if readHtml}
            {@html readHtml}
          {:else}
            <p class="text-[var(--text-muted)] italic">{isSkillDoc ? 'Skill ini belum memiliki instruksi.' : 'Catatan ini belum memiliki isi.'}</p>
          {/if}
        </div>
      {/if}
    </div>

    <!-- =================================================================== -->
    <!-- Floating Selection Bubble Toolbar                                   -->
    <!-- =================================================================== -->
    {#if bubbleMenu.visible && editorMode === 'visual'}
      <div
        style="top: {bubbleMenu.top}px; left: {bubbleMenu.left}px"
        class="absolute -translate-x-1/2 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl select-none"
      >
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('bold')}
          title="Tebal"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Bold class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('italic')}
          title="Miring"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Italic class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => execFormat('strikeThrough')}
          title="Coret"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Strikethrough class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={toggleInlineCode}
          title="Kode Inline"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Code class="w-3.5 h-3.5" />
        </button>
        <div class="w-[1px] h-3.5 bg-[var(--border-color)] mx-0.5"></div>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={openLinkEditor}
          title="Tautan URL"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Link2 class="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onmousedown={(e) => e.preventDefault()}
          onclick={() => applyHeading(2)}
          title="Jadikan Heading 2"
          class="p-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Heading2 class="w-3.5 h-3.5" />
        </button>
      </div>
    {/if}

    <!-- =================================================================== -->
    <!-- Slash Command Palette (/)                                           -->
    <!-- =================================================================== -->
    {#if slashMenu.visible && editorMode === 'visual'}
      <div
        style="top: {slashMenu.top}px; left: {slashMenu.left}px"
        class="absolute z-40 w-64 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none"
      >
        <div class="px-3 py-1 text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Sisipkan Blok
        </div>
        {#if filteredSlashCommands.length === 0}
          <div class="px-3 py-2 text-xs font-sans text-[var(--text-muted)]">
            Perintah tidak ditemukan.
          </div>
        {:else}
          {#each filteredSlashCommands as cmd, idx (cmd.id)}
            {@const CmdIcon = cmd.icon}
            <button
              type="button"
              onmousedown={(e) => {
                e.preventDefault()
                executeSlashCommand(cmd.id)
              }}
              onmouseenter={() => (slashMenu = { ...slashMenu, selectedIndex: idx })}
              class="w-full px-3 py-1.5 text-left flex items-center gap-2.5 transition-colors {idx === slashMenu.selectedIndex
                ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
            >
              <CmdIcon class="w-4 h-4 shrink-0 opacity-85" />
              <div class="min-w-0">
                <div class="text-xs font-sans font-medium truncate">{cmd.label}</div>
                <div class="text-[10.5px] font-sans text-[var(--text-muted)] truncate">{cmd.desc}</div>
              </div>
            </button>
          {/each}
        {/if}
      </div>
    {/if}

    <!-- =================================================================== -->
    <!-- Wikilink Autocomplete Popover ([[)                                  -->
    <!-- =================================================================== -->
    {#if wikiMenu.visible && editorMode === 'visual'}
      <div
        style="top: {wikiMenu.top}px; left: {wikiMenu.left}px"
        class="absolute z-40 w-72 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none"
      >
        <div class="px-3 py-1 flex items-center justify-between">
          <span class="text-[10px] font-sans font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tautkan ke Catatan
          </span>
          <button
            type="button"
            onclick={() => (wikiMenu = { ...wikiMenu, visible: false })}
            class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-3 h-3" />
          </button>
        </div>

        {#if wikiMenu.fromToolbar}
          <div class="px-2.5 pb-1.5">
            <input
              bind:this={wikiSearchInputEl}
              type="text"
              bind:value={wikiMenu.query}
              oninput={() => {
                wikiMenu.selectedIndex = 0
              }}
              placeholder="Cari atau ketik judul catatan..."
              onkeydown={(e) => {
                const totalItems = filteredWikiNotes.length + (wikiMenu.query.trim() ? 1 : 0)
                if (e.key === 'ArrowDown' && totalItems > 0) {
                  e.preventDefault()
                  wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex + 1) % totalItems }
                } else if (e.key === 'ArrowUp' && totalItems > 0) {
                  e.preventDefault()
                  wikiMenu = { ...wikiMenu, selectedIndex: (wikiMenu.selectedIndex - 1 + totalItems) % totalItems }
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  if (wikiMenu.selectedIndex < filteredWikiNotes.length) {
                    insertWikilinkNode(filteredWikiNotes[wikiMenu.selectedIndex].title)
                  } else if (wikiMenu.query.trim()) {
                    insertWikilinkNode(wikiMenu.query.trim())
                  }
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  wikiMenu = { ...wikiMenu, visible: false, fromToolbar: false }
                }
              }}
              class="w-full px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
            />
          </div>
        {/if}

        {#each filteredWikiNotes as candidate, idx (candidate.id)}
          <button
            type="button"
            onmousedown={(e) => {
              e.preventDefault()
              insertWikilinkNode(candidate.title)
            }}
            onmouseenter={() => (wikiMenu = { ...wikiMenu, selectedIndex: idx })}
            class="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 transition-colors {idx === wikiMenu.selectedIndex
              ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'}"
          >
            <div class="flex items-center gap-2 min-w-0">
              <Hash class="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span class="text-xs font-sans font-medium truncate">{candidate.title}</span>
            </div>
            {#if candidate.field}
              <span class="text-[10px] font-sans text-[var(--text-muted)] truncate max-w-[100px]">
                {candidate.field}
              </span>
            {/if}
          </button>
        {/each}

        {#if wikiMenu.query.trim()}
          <button
            type="button"
            onmousedown={(e) => {
              e.preventDefault()
              insertWikilinkNode(wikiMenu.query.trim())
            }}
            class="w-full px-3 py-1.5 text-left flex items-center gap-2 text-xs font-sans text-[var(--accent-blue)] hover:bg-[var(--bg-hover)] border-t border-[var(--border-color)]/50 mt-1 pt-1.5"
          >
            <Plus class="w-3.5 h-3.5 shrink-0" />
            <span class="truncate">Tautkan ke "{wikiMenu.query.trim()}"</span>
          </button>
        {:else if filteredWikiNotes.length === 0}
          <div class="px-3 py-2 text-xs font-sans text-[var(--text-muted)]">
            Belum ada catatan lain di workspace.
          </div>
        {/if}
      </div>
    {/if}

    <!-- =================================================================== -->
    <!-- Interactive KaTeX Formula Editor Popover (Live Editor)              -->
    <!-- =================================================================== -->
    {#if mathPopover.visible}
      <div
        bind:this={mathPopoverEl}
        style="top: {mathPopover.top}px; left: {mathPopover.left}px; width: {mathBoxWidth}px"
        class="absolute z-40 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden select-none"
      >
        <div class="px-3 py-2 border-b border-[var(--border-color)] flex items-center">
          <span class="text-xs font-sans font-semibold text-[var(--text-primary)] tracking-tight">
            TeX
          </span>
        </div>

        <div class="relative px-3 py-2">
          <span
            bind:this={mathMeasureEl}
            aria-hidden="true"
            class="invisible fixed -top-[9999px] -left-[9999px] whitespace-pre font-mono text-[13px] leading-relaxed pointer-events-none"
          ></span>
          <textarea
            bind:this={mathTextareaEl}
            bind:value={mathPopover.latex}
            rows="1"
            spellcheck="false"
            placeholder="x^2 + y^2 = r^2"
            oninput={handleMathInput}
            onkeydown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                closeMathEditor({ restoreEditorCaret: true })
              } else if (
                e.key === 'Enter' &&
                ((!mathPopover.displayMode && !e.shiftKey) ||
                  (mathPopover.displayMode && (e.ctrlKey || e.metaKey)))
              ) {
                e.preventDefault()
                closeMathEditor({ restoreEditorCaret: true })
              }
            }}
            class="block w-full bg-transparent font-mono text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none resize-none overflow-hidden select-text"
          ></textarea>
        </div>
      </div>
    {/if}

    <!-- =================================================================== -->
    <!-- Insert URL Link Popover                                             -->
    <!-- =================================================================== -->
    {#if linkPopover.visible}
      <form
        onsubmit={applyLinkPopover}
        style="top: {linkPopover.top}px; left: {linkPopover.left}px"
        class="absolute z-40 w-72 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 shadow-2xl space-y-2 select-none"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-sans font-semibold text-[var(--text-primary)]">Sisipkan Tautan</span>
          <button
            type="button"
            onclick={() => (linkPopover = { ...linkPopover, visible: false })}
            class="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>
        <input
          type="text"
          bind:value={linkPopover.text}
          placeholder="Teks tautan..."
          class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
        />
        <input
          type="text"
          bind:value={linkPopover.url}
          placeholder="https://..."
          class="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs font-sans text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-blue)] select-text"
        />
        <div class="flex justify-end gap-1.5 pt-0.5">
          <button
            type="button"
            onclick={() => (linkPopover = { ...linkPopover, visible: false })}
            class="px-2.5 py-1 rounded-md text-xs font-sans text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={!linkPopover.url.trim()}
            class="px-3 py-1 rounded-md text-xs font-sans font-medium bg-[var(--accent-blue)] text-[var(--on-accent)] disabled:opacity-45"
          >
            Sisipkan
          </button>
        </div>
      </form>
    {/if}
  </div>

  <!-- =================================================================== -->
  <!-- Obsidian-Style Right-Click Context Menu                             -->
  <!-- =================================================================== -->
  {#if editorContextMenu.visible && editorMode === 'visual'}
    <div
      bind:this={editorContextMenuEl}
      role="menu"
      tabindex="-1"
      style="top: {editorContextMenu.y}px; left: {editorContextMenu.x}px"
      oncontextmenu={(e) => e.preventDefault()}
      class="fixed z-50 w-[244px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 shadow-2xl select-none text-xs font-sans"
    >
      <!-- Group 1: Links -->
      <div class="px-1 space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={() => runContextAction(triggerWikilinkFromToolbar)}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <Link2 class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span class="truncate">Tambah tautan catatan</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={() => runContextAction(openLinkEditor)}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ExternalLink class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span class="truncate">Tambah tautan eksternal</span>
        </button>
      </div>

      <div class="my-1.5 border-t border-[var(--border-color)]/75"></div>

      <!-- Group 2: Format, Paragraph, Insert (Cascading Submenus) -->
      <div class="px-1 space-y-0.5">
        <!-- Format Submenu -->
        <div
          role="none"
          class="relative"
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'format' })}
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={editorContextMenu.activeSubmenu === 'format'}
            onmousedown={(e) => e.preventDefault()}
            onclick={() =>
              (editorContextMenu = {
                ...editorContextMenu,
                activeSubmenu: editorContextMenu.activeSubmenu === 'format' ? null : 'format'
              })}
            class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'format'
              ? 'bg-[var(--bg-hover)]'
              : 'hover:bg-[var(--bg-hover)]'}"
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Paintbrush class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <span class="truncate">Format</span>
            </span>
            <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>

          {#if editorContextMenu.activeSubmenu === 'format'}
            <div
              class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
            >
              <div
                role="menu"
                class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('bold'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span class="flex items-center gap-2.5">
                    <Bold class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Tebal</span>
                  </span>
                  <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+B</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('italic'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span class="flex items-center gap-2.5">
                    <Italic class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Miring</span>
                  </span>
                  <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+I</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('strikeThrough'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span class="flex items-center gap-2.5">
                    <Strikethrough class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Coret</span>
                  </span>
                  <span class="text-[10.5px] font-sans text-[var(--text-muted)]">~~teks~~</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(toggleInlineCode)}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span class="flex items-center gap-2.5">
                    <Code class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                    <span>Kode inline</span>
                  </span>
                  <span class="text-[10.5px] font-sans text-[var(--text-muted)]">Ctrl+E</span>
                </button>
              </div>
            </div>
          {/if}
        </div>

        <!-- Paragraph Submenu -->
        <div
          role="none"
          class="relative"
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'paragraph' })}
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={editorContextMenu.activeSubmenu === 'paragraph'}
            onmousedown={(e) => e.preventDefault()}
            onclick={() =>
              (editorContextMenu = {
                ...editorContextMenu,
                activeSubmenu: editorContextMenu.activeSubmenu === 'paragraph' ? null : 'paragraph'
              })}
            class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'paragraph'
              ? 'bg-[var(--bg-hover)]'
              : 'hover:bg-[var(--bg-hover)]'}"
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <Pilcrow class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <span class="truncate">Paragraf</span>
            </span>
            <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>

          {#if editorContextMenu.activeSubmenu === 'paragraph'}
            <div
              class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
            >
              <div
                role="menu"
                class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => applyHeading(1))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Heading1 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Heading 1</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => applyHeading(2))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Heading2 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Heading 2</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => applyHeading(3))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Heading3 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Heading 3</span>
                </button>

                <div class="my-1 border-t border-[var(--border-color)]/75"></div>

                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('insertUnorderedList'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <List class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Daftar poin</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('insertOrderedList'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <ListOrdered class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Daftar bernomor</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => insertTaskItem(''))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <ListTodo class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Daftar periksa</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('formatBlock', 'blockquote'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Quote class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Kutipan</span>
                </button>
              </div>
            </div>
          {/if}
        </div>

        <!-- Insert Submenu -->
        <div
          role="none"
          class="relative"
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: 'insert' })}
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={editorContextMenu.activeSubmenu === 'insert'}
            onmousedown={(e) => e.preventDefault()}
            onclick={() =>
              (editorContextMenu = {
                ...editorContextMenu,
                activeSubmenu: editorContextMenu.activeSubmenu === 'insert' ? null : 'insert'
              })}
            class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-[var(--text-primary)] transition-colors {editorContextMenu.activeSubmenu === 'insert'
              ? 'bg-[var(--bg-hover)]'
              : 'hover:bg-[var(--bg-hover)]'}"
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <ListPlus class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
              <span class="truncate">Sisipkan</span>
            </span>
            <ChevronRight class="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          </button>

          {#if editorContextMenu.activeSubmenu === 'insert'}
            <div
              class="absolute {editorContextMenu.flipSubmenuLeft ? 'right-full pr-1' : 'left-full pl-1'} {editorContextMenu.flipSubmenuUp ? 'bottom-0' : 'top-0'} z-50"
            >
              <div
                role="menu"
                class="w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 px-1 shadow-2xl space-y-0.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(insertTableBlock)}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Table class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Tabel</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => execFormat('formatBlock', 'blockquote'))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Quote class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Kutipan</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(insertHorizontalRule)}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Minus class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Garis pemisah</span>
                </button>

                <div class="my-1 border-t border-[var(--border-color)]/75"></div>

                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => insertCodeBlock('plaintext', ''))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <FileCode2 class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Blok kode</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => openMathEditor({ displayMode: true, targetEl: null }))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Sigma class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Rumus blok</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onmousedown={(e) => e.preventDefault()}
                  onclick={() => runContextAction(() => openMathEditor({ displayMode: false, targetEl: null }))}
                  class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <Sigma class="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>Rumus inline</span>
                </button>
              </div>
            </div>
          {/if}
        </div>
      </div>

      <div class="my-1.5 border-t border-[var(--border-color)]/75"></div>

      <!-- Group 3: Clipboard & Selection -->
      <div class="px-1 space-y-0.5">
        <button
          type="button"
          role="menuitem"
          disabled={!editorContextMenu.hasSelection}
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={handleContextCut}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
        >
          <Scissors class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Potong</span>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!editorContextMenu.hasSelection}
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={handleContextCopy}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
        >
          <Copy class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Salin</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={() => handleContextPaste(false)}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ClipboardPaste class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Tempel</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={() => handleContextPaste(true)}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <ClipboardType class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Tempel sebagai teks polos</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onmousedown={(e) => e.preventDefault()}
          onmouseenter={() => (editorContextMenu = { ...editorContextMenu, activeSubmenu: null })}
          onclick={handleContextSelectAll}
          class="w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
        >
          <SquareDashedMousePointer class="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span>Pilih semua</span>
        </button>
      </div>
    </div>
  {/if}

  <!-- 3. Subtle Bottom Status Bar (Obsidian / Zed Style) -->
  <footer class="h-7 px-3.5 border-t border-[var(--border-color)]/80 bg-[var(--bg-secondary)] flex items-center justify-between gap-4 text-[11px] text-[var(--text-secondary)] shrink-0 select-none">
    <div class="flex items-center gap-2.5 min-w-0">
      {#if isDirty || saveState === 'saving' || saveState === 'error'}
        <span class="inline-flex items-center gap-1.5 shrink-0">
          <span
            class="w-1.5 h-1.5 rounded-full {saveState === 'saving'
              ? 'bg-[var(--accent-yellow)] animate-pulse'
              : saveState === 'error'
                ? 'bg-[var(--accent-red)]'
                : 'bg-[var(--accent-blue)]'}"
          ></span>
          <span class="font-sans">
            {saveState === 'saving'
              ? 'Menyimpan...'
              : saveState === 'error'
                ? 'Gagal menyimpan'
                : 'Belum disimpan'}
          </span>
        </span>
        <span class="text-[var(--border-color)]">·</span>
      {/if}
      <span class="font-sans text-[var(--text-muted)] truncate" title={note?.relativePath || note?.fileName}>
        {note?.relativePath || note?.fileName || ''}
      </span>
    </div>

    <div class="flex items-center gap-3 font-sans text-[10.5px] text-[var(--text-muted)] shrink-0">
      <span>{noteStats.words} kata</span>
      <span>{noteStats.chars} karakter</span>
    </div>
  </footer>
</div>
